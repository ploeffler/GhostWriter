// Anthropic als Ausführer im Rahmen (#1264, A2 zu #1584): Anmeldung, Zusagen, Lauf, Abbruch, Grenzen.
// Aufruf: node apps/web/tests/anthropic-executor.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const KEY = "sk-ant-secret-123456";

function make(over){
  over = over || {};
  const calls = {requests: []};
  const stored = Object.assign({}, over.stored === undefined ? {[("gw_anthropic_key")]: KEY} : over.stored);
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, AbortController, setTimeout,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      if (over.fetch) return over.fetch(url, init, calls);
      return {ok:true, status:200, json: async () => ({id:"msg_1", model:"claude-haiku-5-5", stop_reason:"end_turn",
        content:[{type:"text", text:"Antwort"}], usage:{input_tokens:12, output_tokens:3}})};
    }
  };
  vm.createContext(ctx);
  vm.runInContext([read("ai/provider-core-web.js"), read("ai/executor-web.js"), read("ai/anthropic-web.js")].join("\n") +
    "\nthis.api={GW_AI, GW_EXECUTORS, gwExecutorMake, gwExecutorCaps, gwExecutorWrap, gwAnthropicExecutor," +
    " gwAnthropicSend, gwAnthropicAbort, gwAnthropicKey};", ctx);
  return {ctx, calls, api: ctx.api};
}
const plain = o => JSON.parse(JSON.stringify(o));

(async () => {
  // 1. Der Rahmen kennt den Anschluss; OpenHands bleibt der Standard
  let t = make();
  assert.ok(t.api.GW_EXECUTORS.names().includes("anthropic"), "anthropic ist angemeldet");
  assert.ok(t.api.GW_EXECUTORS.names().includes("openhands"), "openhands bleibt angemeldet");
  assert.equal(t.api.GW_EXECUTORS.names()[0], "openhands", "OpenHands steht vorn und bleibt der Standard");
  const impl = t.api.GW_EXECUTORS.make("anthropic");
  for (const fn of ["capabilities", "start", "status", "result", "cancel"])
    assert.equal(typeof impl[fn], "function", "Executor-Form: " + fn);
  assert.equal(impl.name, "anthropic");

  // 2. Zusagen sind ehrlich und knapp
  const caps = t.api.gwExecutorCaps(impl);
  assert.deepEqual(plain(caps), {progress:false, cancel:true, cost:false, summary:false,
    repoWrite:false, streaming:false, longRuns:false});
  const check = t.api.gwExecutorWrap(impl).check(["cancel"]);
  assert.equal(check, null, "Abbrechen ist zugesagt");
  assert.deepEqual(t.api.gwExecutorWrap(impl).check(["progress"]).missing, ["progress"], "Fortschritt ist nicht zugesagt");
  assert.deepEqual(t.api.gwExecutorWrap(impl).check(["repoWrite"]).missing, ["repoWrite"], "kein Schreibzugriff");
  assert.deepEqual(t.api.gwExecutorWrap(impl).check(["cost"]).missing, ["cost"], "Kosten noch nicht");

  // 3. Ohne Schlüssel startet nichts – der Rahmen nennt die fehlende Voraussetzung vorher (Q429)
  t = make({stored:{}});
  await assert.rejects(() => t.api.gwExecutorWrap(t.api.GW_EXECUTORS.make("anthropic")).start("Sag Hallo."),
    e => e.code === "ai_lauf" && /fehlt der Anthropic-Schlüssel/.test(e.message) &&
      /Einstellungen › KI/.test(e.message) && /Gestartet wurde nichts/.test(e.message));
  assert.equal(t.calls.requests.length, 0, "ohne Schlüssel geht keine Anfrage hinaus");

  // 4. Lauf über den Rahmen: start gibt die Kennung, status meldet, result liefert den Text
  t = make();
  const wrapped = t.api.gwExecutorWrap(t.api.GW_EXECUTORS.make("anthropic"));
  const id = await wrapped.start("Fasse den Abschnitt zusammen.", {art:"analyse"});
  assert.equal(typeof id, "string");
  assert.match(id, /^ant-/);
  await new Promise(r => setTimeout(r, 10));
  let st = await wrapped.status(id);
  assert.equal(st.state, "done", "nach der nachgebildeten Antwort ist der Lauf fertig");
  assert.equal(st.text, "Antwort ist da.");
  assert.equal(st.progress, null, "kein Fortschritt zugesagt");
  assert.equal(typeof st.elapsed, "number");
  const res = await wrapped.result(id);
  assert.equal(res.text, "Antwort");
  assert.equal(res.model, "claude-haiku-5-5");
  assert.deepEqual(plain(res.usage), {input_tokens:12, output_tokens:3});
  assert.equal(res.error_class, "");
  assert.equal((await wrapped.status("gibt-es-nicht")).state, "none", "unbekannte Kennung");

  // 5. Fehler im Lauf: status err, result nennt Klasse und Klartext
  t = make({fetch: async () => ({ok:false, status:429, json: async () => ({error:{message:"rate limit"}})})});
  const bad = t.api.gwExecutorWrap(t.api.GW_EXECUTORS.make("anthropic"));
  const badId = await bad.start("Prüfe.", {art:"chat"});
  await new Promise(r => setTimeout(r, 10));
  const badStatus = await bad.status(badId);
  assert.equal(badStatus.state, "err");
  assert.match(badStatus.text, /bremst/);
  const badResult = await bad.result(badId);
  assert.equal(badResult.error_class, "rate_limit");

  // 6. Grenze: Auftragsarten ohne Anbindung werden vor dem Start abgelehnt, ohne Anfrage
  t = make();
  await assert.rejects(() => t.api.gwExecutorWrap(t.api.GW_EXECUTORS.make("anthropic")).start("Das ganze Buch.", {art:"buchweit"}),
    e => e.error_class === "capability_missing" && /OpenHands/.test(e.message));
  assert.equal(t.calls.requests.length, 0);

  // 7. Leerer Auftrag wird abgelehnt
  await assert.rejects(() => t.api.gwExecutorWrap(t.api.GW_EXECUTORS.make("anthropic")).start("   "),
    e => e.error_class === "invalid");

  // 8. Abbrechen: laufender Auftrag wird gestoppt, danach meldet status err
  let abortSeen = null;
  t = make({fetch: (url, init) => new Promise((resolve, reject) => {
    abortSeen = init.signal;
    init.signal.addEventListener("abort", () => { const e = new Error("aborted"); e.name = "AbortError"; reject(e); });
  })});
  const running = t.api.gwExecutorWrap(t.api.GW_EXECUTORS.make("anthropic"));
  const runId = await running.start("Lange Antwort bitte.", {art:"chat"});
  assert.equal((await running.status(runId)).state, "running", "während der Anfrage läuft der Auftrag");
  assert.equal(typeof abortSeen, "object");
  const stopped = await running.cancel(runId);
  assert.equal(stopped.stopped, true);
  assert.match(stopped.text, /abgebrochen/i);
  await new Promise(r => setTimeout(r, 20));
  const afterStop = await running.status(runId);
  assert.equal(afterStop.state, "err");
  assert.match(afterStop.text, /abgebrochen/i);
  assert.equal((await running.cancel(runId)).stopped, false, "ein beendeter Lauf lässt sich nicht abbrechen");
  assert.equal((await running.cancel("gibt-es-nicht")).stopped, false);

  console.log("anthropic-executor.test.cjs: ok");
})();
