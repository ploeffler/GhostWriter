// Schnittstelle des Anthropic-Anschlusses (Schritt A1, #1584): feste Namen, Formen, Fehlerformat.
// Aufruf: node apps/web/tests/anthropic-schnittstelle.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const KEY = "sk-ant-secret-123456";

function make(over){
  over = over || {};
  const calls = {requests: []};
  const stored = Object.assign({}, over.stored || {[("gw_anthropic_key")]: KEY});
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, AbortController, setTimeout,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      if (over.fetch) return over.fetch(url, init, calls);
      return {ok:true, status:200, json: async () => ({id:"msg_1", model:"claude-haiku-5-5", stop_reason:"end_turn",
        content:[{type:"text", text:"bereit"}], usage:{input_tokens:9, output_tokens:2}})};
    }
  };
  vm.createContext(ctx);
  vm.runInContext(read("ai/provider-core-web.js") + "\n" + read("ai/anthropic-web.js") +
    "\nthis.api={GW_AI, GW_ANTHROPIC_TASKS, GW_ANTHROPIC_PROVIDER, gwAnthropicConnect, gwAnthropicSend," +
    " gwAnthropicAbort, gwAnthropicError, gwAnthropicRequest, gwAnthropicTest, GW_ANTHROPIC_RUNS};", ctx);
  return {ctx, calls, api: ctx.api};
}
const plain = o => JSON.parse(JSON.stringify(o));

(async () => {
  // 1. Feste Namen und Stelligkeiten – andere bauen dagegen
  let t = make();
  for (const name of ["gwAnthropicConnect", "gwAnthropicSend", "gwAnthropicAbort"])
    assert.equal(typeof t.api[name], "function", name + " ist eine Funktion");
  assert.equal(t.api.gwAnthropicConnect.length, 1, "connect(opts)");
  assert.equal(t.api.gwAnthropicSend.length, 2, "send(task, opts)");
  assert.equal(t.api.gwAnthropicAbort.length, 1, "abort(run)");
  assert.deepEqual(plain(t.api.GW_ANTHROPIC_TASKS), ["chat", "analyse", "recherche", "kapitel", "figur"],
    "je Auftragsart eine Anfrage; buchweite Läufe fehlen noch (Q421)");
  assert.equal(t.api.GW_ANTHROPIC_PROVIDER, "anthropic");

  // 2. Verbindungstest: ok oder Klartext, immer dieselben Felder
  const ok = await t.api.gwAnthropicConnect({});
  assert.deepEqual(plain({ok:ok.ok, model:ok.model, text:ok.text}), {ok:true, model:"claude-haiku-5-5", text:"bereit"});
  t = make({fetch: async () => ({ok:false, status:401, json: async () => ({error:{message:"invalid x-api-key"}})})});
  const bad = await t.api.gwAnthropicConnect({});
  assert.equal(bad.ok, false);
  assert.equal(bad.error_class, "auth");
  assert.match(bad.message, /Schlüssel abgelehnt/);
  assert.deepEqual(Object.keys(plain(bad)).sort(), ["error_class", "message", "ok"]);

  // 3. Ein Auftrag, ein Lauf: die Form aus dem Dateikopf
  t = make();
  const run = await t.api.gwAnthropicSend({art:"analyse", text:"Prüfe den Abschnitt."});
  assert.deepEqual(Object.keys(plain(run)).sort(),
    ["duration_ms", "error_class", "hinweis", "id", "json", "message", "model", "ohne_werkzeuge",
      "protokoll", "provider", "server", "started_at", "status", "stop_reason", "text", "usage",
      "werkzeug_grund"]);
  assert.equal(run.status, "ok");
  assert.equal(run.provider, "anthropic");
  assert.equal(run.model, "claude-haiku-5-5");
  assert.equal(run.text, "bereit");
  assert.deepEqual(plain(run.usage), {input_tokens:9, output_tokens:2});
  assert.equal(typeof run.duration_ms, "number");
  assert.equal(run.error_class, "");
  assert.match(run.id, /^ant-/);
  assert.deepEqual(plain(JSON.parse(t.calls.requests[0].init.body).messages), [{role:"user", content:"Prüfe den Abschnitt."}]);
  const second = await t.api.gwAnthropicSend({art:"chat", text:"Hallo"});
  assert.notEqual(second.id, run.id, "jeder Lauf bekommt eine eigene Kennung");

  // 4. Nicht angebundene Auftragsart: Klartext, keine Anfrage
  t = make();
  const later = await t.api.gwAnthropicSend({art:"buchweit", text:"Überarbeite das ganze Buch."});
  assert.equal(later.status, "error");
  assert.equal(later.error_class, "capability_missing");
  assert.match(later.message, /noch nicht angebunden/);
  assert.equal(t.calls.requests.length, 0, "es geht keine Anfrage hinaus");

  // 5. Fehler im Lauf: Klartext, Klasse, kein Schlüssel
  t = make({fetch: async () => ({ok:false, status:429, json: async () => ({error:{message:"rate limit for " + KEY}})})});
  const slow = await t.api.gwAnthropicSend({art:"recherche", text:"Suche."});
  assert.equal(slow.status, "error");
  assert.equal(slow.error_class, "rate_limit");
  assert.match(slow.message, /bremst/);
  assert.equal(slow.message.includes(KEY), false, "Schlüssel nie in der Meldung");

  // 6. Abbruch: wahr, solange der Lauf läuft; danach falsch
  let abortSeen = null;
  t = make({fetch: (url, init) => new Promise((resolve, reject) => {
    abortSeen = init.signal;
    init.signal.addEventListener("abort", () => { const e = new Error("aborted"); e.name = "AbortError"; reject(e); });
  })});
  const running = t.api.gwAnthropicSend({art:"chat", text:"Lange Antwort bitte."});
  await new Promise(r => setTimeout(r, 10));
  const ids = Object.keys(t.api.GW_ANTHROPIC_RUNS);
  assert.equal(ids.length, 1, "ein laufender Auftrag steht in der Liste");
  assert.equal(typeof abortSeen, "object", "der Lauf hat ein Abbruchsignal");
  assert.equal(t.api.gwAnthropicAbort({id:ids[0]}), true, "ein laufender Auftrag lässt sich abbrechen");
  const stopped = await running;
  assert.equal(stopped.status, "error");
  assert.match(stopped.message, /abgebrochen/i);
  assert.deepEqual(Object.keys(t.api.GW_ANTHROPIC_RUNS), [], "nach dem Ende ist der Lauf ausgetragen");
  assert.equal(t.api.gwAnthropicAbort({id:ids[0]}), false, "ein beendeter Lauf lässt sich nicht abbrechen");
  assert.equal(t.api.gwAnthropicAbort(null), false, "ohne Lauf kein Abbruch");

  // 7. Fehlerformat: überall dieselben fünf Felder
  const failure = t.api.gwAnthropicError(413, {error:{message:"request too large"}}, {key:KEY});
  assert.deepEqual(Object.keys(plain(failure)).sort(), ["code", "error_class", "message", "original", "status"]);
  assert.equal(failure.code, "ai_lauf");
  assert.equal(failure.status, 413);
  assert.equal(failure.error_class, "invalid");

  console.log("anthropic-schnittstelle.test.cjs: ok");
})();
