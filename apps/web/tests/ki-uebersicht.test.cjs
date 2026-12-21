// Übersicht der Verbindungen (#1710, A3): Status je Zeile, kostenlose Prüfung ohne Modellaufruf, kein Schlüssel in Ausgaben.
// Aufruf: node apps/web/tests/ki-uebersicht.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");

// Zusammengesetzt, damit kein fertiger Schlüssel im Repository steht; die Form bleibt dieselbe.
const KEY = "sk-ant-" + "api03-test-key-1234567890";
function make(o){
  o = o || {};
  const calls = [];
  const ctx = {
    S: {cfg:{ai_providers:{}}}, SET: {}, console,
    store: {get: k => (k === "gw_anthropic_key" ? (o.key === undefined ? KEY : o.key) : null), set(){}},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    fetch: async (url, opts) => { calls.push({url, opts}); return o.res || {ok:true, status:200, json: async () => ({data:[]})}; }
  };
  harness.run(ctx, ["ai/provider-core-web.js", "ai/anthropic-web.js", "ki-uebersicht-web.js"]);
  return {ctx, calls};
}
const ROW = (x) => Object.assign({id:"anthropic", name:"Claude (Anthropic)", type:"anthropic", model:"claude-sonnet-4", key_name:"ANTHROPIC_API_KEY", enabled:true, platz:1}, x);

(async () => {
  // 1. Schlüsselart: nur die Form, nie der Wert
  let {ctx, calls} = make();
  assert.equal(ctx.gwAnthropicKeyKind(KEY), "API-Schlüssel");
  assert.equal(ctx.gwAnthropicKeyKind("sk-ant-admin01-x"), "Admin-Schlüssel");
  assert.equal(ctx.gwAnthropicKeyKind("sk-ant-oat01-x"), "Abo-Token (OAuth), kein API-Schlüssel");
  assert.equal(ctx.gwAnthropicKeyKind("abc"), "unbekannte Schlüsselform");
  assert.equal(ctx.gwAnthropicKeyKind(""), "kein Schlüssel");

  // 2. Kostenlose Prüfung: GET auf die Modellliste, kein Modellaufruf
  ({ctx} = make({res:{ok:true, status:200, json: async () => ({data:[{id:"claude-sonnet-4", display_name:"Claude Sonnet 4", created_at:"2026-01-01"}]})}}));
  let r = await ctx.gwAnthropicCheck({model:"claude-sonnet-4"});
  assert.equal(r.ok, true);
  assert.equal(r.free, true);
  assert.equal(r.model_listed, true);
  assert.equal(r.key_kind, "API-Schlüssel");
  assert.equal(r.models.length, 1);
  assert.ok(r.duration_ms >= 0, "Antwortzeit wird gemessen");
  assert.match(r.message, /Schlüsselart: API-Schlüssel/);
  assert.match(r.message, /steht in der Liste/);
  assert.match(r.message, /kostet nichts/);
  assert.ok(!r.message.includes(KEY), "der Schlüssel steht nicht im Klartext");
  assert.equal(r.deprecated_at, "");

  // 3. Abkündigungsdatum wird genannt, wenn die Liste eines führt
  ({ctx} = make({res:{ok:true, status:200, json: async () => ({data:[{id:"claude-sonnet-4", deprecated_at:"2027-03-01"}]})}}));
  r = await ctx.gwAnthropicCheck({model:"claude-sonnet-4"});
  assert.equal(r.deprecated_at, "2027-03-01");
  assert.match(r.message, /Abkündigung: 2027-03-01/);

  // 4. Falscher Schlüssel: Fehler mit Klartext, kein Schlüssel darin – auch wenn der Anbieter ihn zurückspiegelt
  ({ctx} = make({res:{ok:false, status:401, json: async () => ({error:{message:"invalid x-api-key " + KEY}})}}));
  r = await ctx.gwAnthropicCheck({});
  assert.equal(r.ok, false);
  assert.equal(r.error_class, "auth");
  assert.match(r.message, /abgelehnt/);
  assert.ok(!r.message.includes(KEY), "kein Schlüssel im Fehlertext");
  assert.match(r.original, /\*\*\*/);

  // 5. Kein Schlüssel: kein Netzverkehr, „nicht eingerichtet“ im Klartext
  ({ctx, calls} = make({key:""}));
  r = await ctx.gwAnthropicCheck({});
  assert.equal(r.ok, false);
  assert.equal(calls.length, 0, "ohne Schlüssel geht keine Anfrage hinaus");
  assert.match(r.message, /Kein Anthropic-Schlüssel hinterlegt/);

  // 6. Status je Zeile: aus, nicht eingerichtet, nicht geprüft, nicht prüfbar
  ({ctx} = make());
  ctx.kiuLeeren();
  assert.equal(ctx.kiuZustand(ROW({enabled:false}), {keySet:() => true}).state, "aus");
  assert.equal(ctx.kiuZustand(ROW(), {keySet:() => false}).state, "nicht eingerichtet");
  assert.equal(ctx.kiuZustand(ROW(), {keySet:() => true}).state, "nicht geprüft");
  const google = ctx.kiuZustand(ROW({id:"google", type:"google"}), {keySet:() => true});
  assert.equal(google.state, "nicht prüfbar");
  assert.match(google.why, /B2 \(#1713\)/);
  assert.match(ctx.kiuZustand(ROW({id:"openhands", type:"openhands"}), {keySet:() => true}).why, /Sandbox-Block/);

  // 7. Prüfen füllt Stand und Tabelle: ok mit Modell und Antwortzeit
  ({ctx} = make());
  ctx.kiuLeeren();
  const ok = await ctx.kiuPruefen(ROW(), {keySet:() => true, check: async () => ({ok:true, message:"Schlüsselart: API-Schlüssel. Modell claude-sonnet-4 steht in der Liste.", model:"claude-sonnet-4", duration_ms:42})});
  assert.equal(ok.state, "ok");
  assert.equal(ok.ms, 42);
  const html = ctx.kiuTabelle({rows:[ROW()], aktiv:"anthropic", keySet:() => true});
  assert.match(html, /Claude \(Anthropic\)/);
  assert.match(html, /claude-sonnet-4/);
  assert.match(html, /Antwortzeit 42 ms/);
  assert.match(html, /· aktiv/);
  assert.match(html, /data-act="kiu-check" data-id="anthropic"/);
  assert.match(html, /Guthaben oder Limit/);

  // 8. Fehler: Klartext in der Zeile, kein Schlüssel
  ctx.kiuLeeren();
  const bad = await ctx.kiuPruefen(ROW(), {keySet: () => true, check: async () => ({ok:false, message:"Anthropic hat den Schlüssel abgelehnt. Originaltext: ***", duration_ms:7})});
  assert.equal(bad.state, "Fehler");
  const badHtml = ctx.kiuTabelle({rows:[ROW()], keySet:() => true});
  assert.match(badHtml, /Anthropic hat den Schlüssel abgelehnt/);
  assert.ok(!badHtml.includes(KEY), "keine Spur des Schlüssels in der Tabelle");

  // 9. Alle prüfen: nur prüfbare Arten, nicht prüfbare bekommen ihren Klartext
  ({ctx} = make());
  ctx.kiuLeeren();
  let n = 0;
  const out = await ctx.kiuAlle([ROW(), ROW({id:"openai", type:"openai"})], {keySet:() => true, check: async () => { n++; return {ok:true, message:"ok"}; }});
  assert.equal(n, 1, "nur Anthropic wird geprüft");
  assert.equal(out.length, 2);
  assert.equal(out[1].stand.state, "nicht prüfbar");
  assert.match(out[1].stand.text, /B1 \(#1712\)/);

  // 10. Karte: Spalten, „Alle prüfen“, Satz zur kostenlosen Prüfung
  const card = ctx.kiuCard({rows:[ROW()], keySet:() => true});
  for (const t of ["Verbindung", "Status", "Modell und Antwortzeit", "Guthaben oder Limit", "Letzter Fehler", "Aktionen"]) assert.match(card, new RegExp(t));
  assert.match(card, /data-act="kiu-check-all"/);
  assert.match(card, /Prüfen kostet nichts/);
  assert.match(card, /ruft kein Modell auf/);
  console.log("ki-uebersicht: 10 Abschnitte grün");
})().catch(e => { console.error(e); process.exit(1); });
