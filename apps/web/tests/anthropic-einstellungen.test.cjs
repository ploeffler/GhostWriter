// Schlüsselfeld und „Verbindung testen“ für Claude (Anthropic) im Reiter „Modelle und Zugänge“ (#1584, Q415).
// Aufruf: node apps/web/tests/anthropic-einstellungen.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const KEY = "sk-ant-geheim-1234567890";

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), calls = [];
  const ctx = {
    S: {}, store: {get: k => (mem.has(k) ? mem.get(k) : null), set: (k, v) => mem.set(k, String(v))},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    $: id => (o.elements || {})[id] || null,
    document: {addEventListener(){}, getElementById: () => null}, window: {scrollTo(){}}, navigator: {},
    settingsView: () => {}, librarySettingsView: () => {}, GW_PORTS: {}, console,
    fetch: async (url, init) => { calls.push({url, init}); return (o.fetch || (async () => ({ok:true, status:200,
      json: async () => ({id:"msg_1", model:"claude-haiku-5-5", stop_reason:"end_turn",
        content:[{type:"text", text:"bereit"}], usage:{input_tokens:9, output_tokens:2}})})))(url, init); }
  };
  harness.settings(ctx, "kiZugangBody, anthropicKeyCard, anthropicKeyStored, anthropicTestText, anthropicConnectFn, kiKeys, GW_ANTHROPIC_KEY",
    null, ["kontingent-web.js"]);
  return {ctx, api: ctx.api, mem, calls};
}

(async () => {
  // 1. Ohne Schlüssel: Feld, Knöpfe, Hinweis „nur in diesem Browser“, Weg zu den Zugängen der Bibliothek
  let t = make();
  let html = t.api.kiZugangBody();
  assert.match(html, /<b>Claude \(Anthropic\)<\/b>/);
  assert.match(html, /nur in diesem Browser/, "der Hinweis nennt den Speicherort");
  assert.match(html, /nicht im Repository/);
  assert.match(html, /id="set-anth-key"[^>]*type="password"|type="password"[^>]*id="set-anth-key"/);
  assert.match(html, /data-act="set-anth-key-save"/);
  assert.match(html, /data-act="set-anth-key-del"/);
  assert.match(html, /data-act="set-anth-test"/);
  assert.match(html, /Verbindung testen/);
  assert.match(html, /kein Schlüssel/);
  assert.match(html, /data-act="library-settings-open"/, "der Weg zu den Zugängen der Bibliothek bleibt");
  assert.match(html, /id="setanth"[^>]*role="status"/);

  // 2. Gespeicherter Schlüssel: Zustand „gespeichert“, der Wert steht nie im HTML
  t = make();
  assert.equal(t.ctx.gwAnthropicKeyWrite(KEY), true);
  assert.equal(JSON.parse(t.mem.get("gw.ki.keys")).ANTHROPIC_API_KEY, KEY, "der Schlüssel liegt nur gemeinsam im Speicher dieses Browsers");
  assert.equal(t.mem.get(t.api.GW_ANTHROPIC_KEY), "", "das alte Feld bleibt leer");
  html = t.api.kiZugangBody();
  assert.match(html, /gespeichert/);
  assert.doesNotMatch(html, /kein Schlüssel/);
  assert.equal(html.includes(KEY), false, "der gespeicherte Schlüssel darf nie im HTML stehen");
  assert.equal(t.api.anthropicKeyStored(), true);
  t.ctx.gwAnthropicKeyWrite("");
  assert.equal(t.api.anthropicKeyStored(), false, "leerer Wert löscht den Schlüssel");
  assert.equal(t.mem.get(t.api.GW_ANTHROPIC_KEY), "");

  // 3. Verbindungstest: winzige Anfrage ohne Buchinhalt, Antwort als Klartext mit Modell
  t = make();
  t.ctx.gwAnthropicKeyWrite(KEY);
  let text = await t.api.anthropicTestText();
  assert.equal(t.calls.length, 1);
  assert.equal(t.calls[0].url, "https://api.anthropic.com/v1/messages");
  assert.equal(t.calls[0].init.headers["x-api-key"], KEY);
  const body = JSON.parse(t.calls[0].init.body);
  assert.deepEqual(JSON.parse(JSON.stringify(body.messages)), [{role:"user", content:"Antworte mit einem einzigen Wort: bereit."}], "kein Buchinhalt im Test");
  assert.ok(body.max_tokens <= 64, "der Test bleibt winzig");
  assert.match(text, /Verbindung in Ordnung/);
  assert.match(text, /claude-haiku-5-5/);
  assert.match(text, /bereit/);
  assert.equal(text.includes(KEY), false);

  // 4. Ohne Schlüssel: Klartext statt Anfrage
  t = make();
  text = await t.api.anthropicTestText();
  assert.match(text, /Kein Anthropic-Schlüssel hinterlegt/);
  assert.match(text, /nur in diesem Browser/);
  assert.equal(t.calls.length, 0, "ohne Schlüssel geht keine Anfrage hinaus");

  // 5. Abgelehnter Schlüssel: Klartext, Originaltext als Zusatz, der Schlüssel wird maskiert
  t = make({fetch: async () => ({ok:false, status:401, json: async () => ({error:{message:"invalid x-api-key " + KEY}})})});
  t.ctx.gwAnthropicKeyWrite(KEY);
  text = await t.api.anthropicTestText();
  assert.match(text, /Schlüssel abgelehnt/);
  assert.match(text, /Originaltext: invalid x-api-key \*\*\*/);
  assert.equal(text.includes(KEY), false, "der Anbieter darf den Schlüssel nicht zurückspiegeln");

  // 6. Netz weg: Klartext, kein Absturz
  t = make({fetch: async () => { throw new TypeError("Failed to fetch"); }});
  t.ctx.gwAnthropicKeyWrite(KEY);
  text = await t.api.anthropicTestText();
  assert.match(text, /Keine Verbindung zu Anthropic/);
  assert.equal(text.includes(KEY), false);

  // 7. Alte Hülle ohne Anschlussmodul: klare Meldung statt Absturz
  t = make();
  t.ctx.gwAnthropicConnect = undefined;
  t.ctx.gwAnthropicTest = undefined;
  text = await t.api.anthropicTestText();
  assert.match(text, /nicht geladen/);

  // 8. Schnittstelle A1 (#1643): gwAnthropicConnect hat Vorrang vor dem alten gwAnthropicTest
  t = make();
  let called = 0;
  t.ctx.gwAnthropicConnect = async () => { called++; return {ok:true, model:"claude-sonnet-5-5", text:"bereit"}; };
  t.ctx.gwAnthropicTest = async () => { throw new Error("alter Name darf nicht mehr laufen"); };
  text = await t.api.anthropicTestText();
  assert.equal(called, 1, "die Schnittstelle A1 wird benutzt");
  assert.match(text, /Verbindung in Ordnung/);
  assert.match(text, /claude-sonnet-5-5/);
  assert.equal(t.calls.length, 0, "der Test selbst stellt keine zweite Anfrage");
  assert.equal(typeof t.api.anthropicConnectFn(), "function");

  console.log("anthropic-einstellungen: alle Prüfungen bestanden");
})();
