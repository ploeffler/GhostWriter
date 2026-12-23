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
    store: (() => { const s = {}; return {
      get: k => (k === "gw_anthropic_key" ? (o.key === undefined ? KEY : o.key) : (k in s ? s[k] : null)),
      set: (k, v) => { s[k] = v; }}; })(),
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    fetch: async (url, opts) => { calls.push({url, opts}); return o.res || {ok:true, status:200, json: async () => ({data:[]})}; }
  };
  harness.run(ctx, ["ai/provider-core-web.js", "ai/anthropic-web.js", "ai/budget-web.js", "ki-uebersicht-web.js"]);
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
  // seit B1–B3 sind alle drei Modellarten prüfbar; nur OpenHands hat keine Modellprüfung
  assert.equal(ctx.kiuPruefArt("google"), "models");
  assert.equal(ctx.kiuPruefArt("openai"), "models");
  assert.equal(ctx.kiuPruefArt("openai_compatible"), "models");
  assert.equal(ctx.kiuZustand(ROW({id:"google", type:"google"}), {keySet:() => true}).state, "nicht geprüft");
  const oh = ctx.kiuZustand(ROW({id:"openhands", type:"openhands"}), {keySet:() => true});
  assert.equal(oh.state, "nicht prüfbar");
  assert.match(oh.why, /Sandbox-Block/);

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
  assert.match(html, /Nutzung heute und Limit/);

  // 7b. Nutzung heute und Tageslimit je Verbindung (#1711): Text aus budget-web.js, bei erreichtem Limit der Klartext
  const MIT_LIMIT = ctx.kiuTabelle({rows:[Object.assign(ROW(), {limit_runs:5})], keySet:() => true, jetzt:"2026-12-21T09:00:00"});
  assert.match(MIT_LIMIT, /Nutzung heute: 0 von 5 Läufen/);
  ctx.budgetVerbuchen(ctx.budgetReservieren(Object.assign({}, ROW(), {limit_runs:1}), {jetzt:"2026-12-21T09:00:00"}), {jetzt:"2026-12-21T09:00:00"});
  const VOLL = ctx.kiuTabelle({rows:[Object.assign(ROW(), {limit_runs:1})], keySet:() => true, jetzt:"2026-12-21T09:00:00"});
  assert.match(VOLL, /Limit erreicht, wieder ab 0:00/);

  // 8. Fehler: Klartext in der Zeile, kein Schlüssel
  ctx.kiuLeeren();
  const bad = await ctx.kiuPruefen(ROW(), {keySet: () => true, check: async () => ({ok:false, message:"Anthropic hat den Schlüssel abgelehnt. Originaltext: ***", duration_ms:7})});
  assert.equal(bad.state, "Fehler");
  const badHtml = ctx.kiuTabelle({rows:[ROW()], keySet:() => true});
  assert.match(badHtml, /Anthropic hat den Schlüssel abgelehnt/);
  assert.ok(!badHtml.includes(KEY), "keine Spur des Schlüssels in der Tabelle");

  // 9. Alle prüfen: die Modellarten werden geprüft, OpenHands nicht
  ({ctx} = make());
  ctx.kiuLeeren();
  let n = 0;
  const out = await ctx.kiuAlle([ROW(), ROW({id:"openhands", type:"openhands"})], {keySet:() => true, check: async () => { n++; return {ok:true, message:"ok"}; }});
  assert.equal(n, 1, "nur die Modellart wird geprüft");
  assert.equal(out.length, 2);
  assert.equal(out[1].stand.state, "nicht prüfbar");
  assert.match(out[1].stand.text, /Sandbox-Block/);

  // 10. Karte: Spalten, „Alle prüfen“, Satz zur kostenlosen Prüfung
  const card = ctx.kiuCard({rows:[ROW()], keySet:() => true});
  for (const t of ["Verbindung", "Status", "Modell und Antwortzeit", "Nutzung heute und Limit", "Letzter Fehler", "Aktionen"]) assert.match(card, new RegExp(t));
  assert.match(card, /data-act="kiu-check-all"/);
  assert.match(card, /Prüfen kostet nichts/);
  assert.match(card, /ruft kein Modell auf/);

  // 11. Anschluss der B1–B3-Prüfungen: gleiche Form, verschiedene Antwortformen
  ({ctx} = make());
  ctx.kiuLeeren();
  const oa = await ctx.kiuPruefen(ROW({id:"openai", type:"openai", model:"gpt-5"}), {keySet:() => true,
    check: async () => ({ok:true, state:"ok", kind:"API-Schlüssel", model:"gpt-5", models:["gpt-5","gpt-4"], elapsed_ms:31, message:"Das gesetzte Modell gpt-5 steht in der Liste."})});
  assert.equal(oa.state, "ok");
  assert.equal(oa.ms, 31, "elapsed_ms wird zur Antwortzeit");
  assert.equal(oa.models_count, 2);
  const go = await ctx.kiuPruefen(ROW({id:"google", type:"google", model:"gemini-3"}), {keySet:() => true,
    check: async () => ({ok:true, state:"ok", latency_ms:18, key_kind:"API-Schlüssel", models:[{id:"gemini-3"}], count:1, message:"Google antwortet in 18 ms."})});
  assert.equal(go.ms, 18);
  assert.equal(go.key_kind, "API-Schlüssel");
  const kompat = await ctx.kiuPruefen(ROW({id:"local", type:"openai_compatible", key_name:"", base_url:"http://127.0.0.1:3000", model:"qwen3"}), {keySet:() => false,
    check: async () => ({ok:true, models:["qwen3"], count:1, message:"Der Server: 1 Modell gemeldet."})});
  assert.equal(kompat.state, "ok", "ohne Schlüssel prüfbar, die Adresse entscheidet");
  assert.ok(kompat.ms != null, "ohne Angabe des Anschlusses misst die Übersicht selbst");

  // 12. „missing“ heißt nicht eingerichtet, nicht Fehler
  ctx.kiuLeeren();
  const fehlt = await ctx.kiuPruefen(ROW({id:"openai", type:"openai"}), {keySet:() => false,
    check: async () => ({ok:false, state:"missing", error_class:"auth", message:"Kein OpenAI-Schlüssel hinterlegt."})});
  assert.equal(fehlt.state, "nicht eingerichtet");
  assert.equal(ctx.kiuZustand(ROW({id:"openai", type:"openai"}), {keySet:() => false}).state, "nicht eingerichtet");

  // 13. Fehler der Prüfung landet als Klartext im letzten Fehler, ohne Schlüssel
  ctx.kiuLeeren();
  const kaputt = await ctx.kiuPruefen(ROW({id:"google", type:"google"}), {keySet:() => true,
    check: async () => ({ok:false, state:"error", error_class:"auth", message:"Google hat den Schlüssel abgelehnt. Originaltext: ***"})});
  assert.equal(kaputt.state, "Fehler");
  const kaputtHtml = ctx.kiuTabelle({rows:[ROW({id:"google", type:"google"})], keySet:() => true});
  assert.match(kaputtHtml, /Google hat den Schlüssel abgelehnt/);
  assert.ok(!kaputtHtml.includes(KEY));

  // 14. Antwortzeit erst mit einer Messung (#1815): 0 ms heißt „noch keine Antwortzeit“
  ctx.kiuLeeren();
  ctx.kiuMerken("anthropic", {state:"ok", text:"Verbindung in Ordnung", ms:0});
  const zeit0 = ctx.kiuTabelle({rows:[ROW()], keySet: () => true});
  assert.match(zeit0, /noch keine Antwortzeit/);
  assert.equal(/Antwortzeit 0 ms/.test(zeit0), false, "0 ms ist keine Messung");
  ctx.kiuMerken("anthropic", {state:"ok", text:"Verbindung in Ordnung", ms:42});
  assert.match(ctx.kiuTabelle({rows:[ROW()], keySet: () => true}), /Antwortzeit 42 ms/);

  // 15. Jede Zeile führt zu ihren Einstellungen (#1815), auch OpenHands und nicht prüfbare Arten
  const linkCard = ctx.kiuTabelle({rows:[ROW(), ROW({id:"openhands", type:"openhands", name:"OpenHands"}), ROW({id:"eigen", type:"sonstiges"})], keySet: () => true});
  assert.equal((linkCard.match(/data-act="kiu-open-access"/g) || []).length, 3, "drei Zeilen, drei Wege");
  assert.match(linkCard, /data-act="kiu-open-access" data-id="anthropic">Einstellungen</);
  assert.match(linkCard, /<a class="btn" href="#setohcheck" data-act="set-oh-check" style="white-space:nowrap">Sandbox-Block<\/a><button class="link" data-act="kiu-open-access" data-id="openhands">/);

  // 16. #1815: Übersicht und Verbindungsliste lesen dieselbe Quelle (ai.yml), nicht nur die Vorgaben
  {
    const ic = {
      S:{owner:"ploeffler", repo:"GhostWriter", cfg:{}}, SET:{}, console,
      store:{get:() => null, set(){}}, esc:s => String(s),
      document:{addEventListener(){}, getElementById:() => null}, window:{addEventListener(){}, scrollTo(){}},
      GW_PORTS:{}, $:() => null, fetch:async () => { throw new Error("kein Netz"); }
    };
    const ia = harness.settings(ic, "SET, kiuZeilen, kiuTabelle, kiuZuEinstellungen, kiAccessList, kiAccessCard", null, ["kontingent-web.js", "ai/budget-web.js"]);
    ia.SET.aiLib = {default_provider:"openhands", accesses:{
      openhands:{enabled:true, boss:true, position:1, limit_runs:10, limit_eur:20},
      google:{enabled:true, position:2, limit_runs:5, limit_eur:20}}};
    const zeilen = ia.kiuZeilen();
    const oh = zeilen.find(z => z.id === "openhands");
    assert.equal(oh.enabled, true, "eingeschaltete Verbindung ist an, nicht aus");
    assert.equal(oh.limit_runs, 10, "Läufe je Tag kommen aus ai.yml");
    assert.equal(oh.limit_eur, 20, "Euro-Limit kommt aus ai.yml");
    assert.equal(zeilen.find(z => z.id === "google").limit_runs, 5);
    assert.equal(zeilen.find(z => z.id === "local").enabled, false, "nicht eingeschaltete bleibt aus");
    const h2 = ia.kiuTabelle({rows:zeilen, aktiv:"openhands", keySet:() => true});
    assert.equal((h2.match(/●<\/span> aus/g) || []).length, zeilen.filter(z => !z.enabled).length, "nur ausgeschaltete Zeilen zeigen „aus“");
    assert.equal((h2.match(/●<\/span> aus/g) || []).length > 0, true, "ausgeschaltete Zeilen sind als „aus“ erkennbar");
    const zeile = id => h2.split("<tr>").find(r => r.includes('data-id="' + id + '"')) || "";
    assert.equal(zeile("openhands").includes("kein Limit gesetzt"), false, "ein gesetztes Limit steht in der Zeile");
    assert.equal(zeile("google").includes("kein Limit gesetzt"), false);
    assert.match(zeile("openhands"), /von 10 Läufen/, "das Limit erscheint als Grenze");
    assert.match(zeile("google"), /von 5 Läufen/);
    assert.match(ia.kiAccessCard(), /id="ki-access-row-openhands"/, "die Liste hat dieselbe Kennung als Ziel");
    const ziel = {id:"", style:{}, scroll:0, scrollIntoView(){ this.scroll++; }};
    ic.document.getElementById = id => id === "ki-access-row-openhands" ? ziel : null;
    ia.kiuZuEinstellungen("openhands");
    assert.equal(ziel.scroll, 1, "der Sprung holt die Zeile ins Bild");
    assert.equal(ziel.style.backgroundColor, "rgba(255, 214, 102, .28)", "die Zeile wird hervorgehoben");
    assert.equal(ia.kiuZuEinstellungen(""), null, "ohne Kennung kein Sprung");
  }

  console.log("ki-uebersicht: 16 Abschnitte grün");
})().catch(e => { console.error(e); process.exit(1); });
