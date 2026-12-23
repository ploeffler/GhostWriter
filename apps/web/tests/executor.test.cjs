// Executor-Rahmen (#1264): einheitliche Form, Fähigkeitsprüfung vor dem Start, OpenHands als Standard.
// Aufruf: node apps/web/tests/executor.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");

/* Nur der Rahmen mit nachgestellten OpenHands-Funktionen: der Test prüft die Schnittstelle, nicht den Anschluss. */
function frame(over){
  over = over || {};
  const calls = {starts: 0};
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, setTimeout, clearTimeout, encodeURIComponent,
    ohStart: async (text, opts) => { calls.starts++; return over.start ? over.start(text, opts) : "conv-1"; },
    ohAnchorGet: () => over.anker === undefined ? {sandbox_id:"sb-1"} : over.anker,
    ohSandboxKey: () => "o/r",
    ohSessionRecord: async () => null, ohRunning: () => false, ohCostText: () => "", ohFetch: async () => null,
    ohHistory: () => [], ohEventList: r => r || [], aiLaufStateText: st => String(st || "")
  };
  vm.createContext(ctx);
  vm.runInContext(read("ai/executor-web.js") + "\nthis.api={GW_EXECUTORS, gwExecutorMake, gwExecutorCaps, gwExecutorCan," +
    " gwExecutorMissing, gwExecutorCheck, gwExecutorWrap, aiLaufOh};", ctx);
  return {ctx, calls, api: ctx.api};
}

/* Rahmen, Anschluss und Ports wie im Betrieb: der Weg zu GW_PORTS.ai. */
function ports(over){
  over = over || {};
  const calls = {starts: 0};
  const ctx = {
    S: {owner:"o", repo:"r", book:{branch:"buch/x"}},
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, setTimeout, clearTimeout, encodeURIComponent,
    store: {get: () => null, set: () => {}},
    ohKey: () => over.key === undefined ? "sk-test" : over.key,
    ohConsentOk: () => over.consent !== false,
    ohStart: async () => { calls.starts++; return "conv-1"; },
    ohSandboxKey: () => "o/r", ohConsentBook: () => "o/r#buch/x", ohPendingGet: () => null,
    ohPendingResolve: async () => null, ohProfileGet: () => "", ohAdoptStart: async r => r.id,
    ohAnchorGet: () => over.ohneSandbox ? null : {sandbox_id:"sb-1"},
    ohSessionRecord: async id => ({id, execution_status:"running", created_at:new Date().toISOString(), metrics:{accumulated_cost:0.5}, conversation_ui_url:""}),
    ohFetch: async () => null, ohHistory: () => [], ohEventList: r => r || [],
    ohRunning: st => ["running", "starting", "waiting", "pending", "in_progress"].includes(String(st || "").toLowerCase()),
    ohCostText: () => "Kosten bisher: 0,5000 USD",
    kiResolveRole: () => over.paar || {provider:"openhands", model:"deepseek-v4.1-flash"}
  };
  vm.createContext(ctx);
  vm.runInContext(["ai/executor-web.js", "ai/lauf-anschluss-web.js", "ports-web.js"].map(read).join("\n") +
    "\nthis.api={GW_PORTS, gwExecutorCheck};", ctx);
  ctx.api.GW_PORTS.git = {listRuns: async () => [], runJobs: async () => [], dispatch: async () => {}, cancelRun: async () => {}};
  return {ctx, calls, P: ctx.api.GW_PORTS, api: ctx.api};
}

(async () => {
  // 1. Registry: OpenHands ist der Standard und meldet sich in der einheitlichen Form
  let t = frame({});
  assert.deepEqual(JSON.parse(JSON.stringify(t.api.GW_EXECUTORS.names())), ["openhands"], "OpenHands ist eingetragen");
  assert.equal(t.api.GW_EXECUTORS.has("openhands"), true);
  const impl = t.api.gwExecutorMake("openhands");
  for (const fn of ["capabilities", "start", "status", "result", "cancel"]) assert.equal(typeof impl[fn], "function", fn);
  assert.equal(impl.name, "openhands");
  assert.deepEqual(JSON.parse(JSON.stringify(impl.capabilities())), {progress:false, cancel:false, cost:true, summary:false, repoWrite:true},
    "die vier Fähigkeiten der Oberfläche bleiben der Vertrag");

  // 2. Unbekannter Executor: Klartext mit den bekannten Namen, kein Absturz
  assert.throws(() => t.api.gwExecutorMake("claude-code"), e => e.code === "ai_lauf" && /Diesen Executor gibt es nicht/.test(e.message) && /openhands/.test(e.message));
  assert.throws(() => t.api.gwExecutorMake(""), e => /\(leer\)/.test(e.message));

  // 3. Doppeltes Eintragen und leere Fabrik werden abgewiesen
  assert.throws(() => t.api.GW_EXECUTORS.register("openhands", () => ({})), e => /gibt es schon/.test(e.message));
  assert.throws(() => t.api.GW_EXECUTORS.register("x", null), e => /Namen und eine Fabrik/.test(e.message));

  // 4. Fähigkeitsprüfung vor dem Start: fehlt etwas, steht es im Klartext und der Start unterbleibt
  assert.equal(t.api.gwExecutorCheck(impl, ["cost"]), null, "Kosten sind zugesagt");
  const bad = t.api.gwExecutorCheck(impl, ["progress", "cancel"]);
  assert.equal(bad.code, "ai_lauf");
  assert.match(bad.message, /Einheiten-Fortschritt, Abbrechen/);
  assert.deepEqual(JSON.parse(JSON.stringify(bad.missing)), ["progress", "cancel"]);
  assert.equal(t.api.gwExecutorCheck(impl, ["repoWrite"]), null, "OpenHands schreibt im Repository (#1869)");
  assert.equal(t.api.gwExecutorCheck(impl, ["streaming"]).message.includes("Live-Ausgabe"), true,
    "unbekannte Zusagen gelten als nicht vorhanden, solange sie niemand zusagt");

  await assert.rejects(() => t.api.gwExecutorWrap(impl).start("Analysiere.", {needs:["progress"]}),
    e => e.code === "ai_lauf" && /Einheiten-Fortschritt/.test(e.message));
  assert.equal(t.calls.starts, 0, "ohne zugesagte Fähigkeit wird nicht gestartet");

  // 5. Ohne Anforderung startet der Rahmen wie bisher
  assert.equal(await t.api.gwExecutorWrap(impl).start("Analysiere."), "conv-1");
  assert.equal(t.calls.starts, 1);

  // 6. Ein unvollständiger Executor fällt beim Umhüllen auf, nicht mitten im Lauf
  assert.throws(() => t.api.gwExecutorWrap({name:"halb", capabilities: () => ({})}),
    e => e.code === "ai_lauf" && /unvollständig: start fehlt/.test(e.message));

  // 7. Über GW_PORTS.ai: gleiche Fassade wie bisher, Prüfung nur, wenn ein Formular etwas verlangt
  t = ports({});
  assert.equal(t.P.ai.provider(), "openhands", "Schlüssel und Zustimmung: OpenHands");
  assert.deepEqual(JSON.parse(JSON.stringify(t.P.ai.capabilities())), {progress:false, cancel:false, cost:true, summary:false, repoWrite:true});
  await assert.rejects(() => t.P.ai.start("Analysiere.", {needs:["cancel"]}), e => e.code === "ai_lauf" && /Abbrechen/.test(e.message));
  assert.equal(t.calls.starts, 0, "kein Start, wenn das Formular Abbrechen verlangt");
  assert.equal(await t.P.ai.start("Analysiere."), "conv-1");
  assert.equal(t.calls.starts, 1);
  assert.equal(await t.P.ai.status("conv-1").then(s => s.state), "running", "Zustand kommt weiter aus dem Executor");
  await t.P.ai.cancel("conv-1");

  // 8. Rückfall ohne Schlüssel bleibt die Action, ebenfalls hinter dem Rahmen
  t = ports({key:""});
  assert.equal(t.P.ai.provider(), "action");
  assert.deepEqual(JSON.parse(JSON.stringify(t.P.ai.capabilities())), {progress:true, cancel:true, cost:false, summary:false, repoWrite:true}, "die Action läuft im Repository (#1869)");
  await assert.rejects(() => t.P.ai.start("Analysiere.", {needs:["cost"]}), e => /Kostenanzeige/.test(e.message));

  console.log("executor.test.cjs: ok");
})();
