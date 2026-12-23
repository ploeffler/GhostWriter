// Anschlussschicht für Läufe (#1390): Schnittstelle, Umsetzungen, Wiederholung und Fähigkeiten. Aufruf: node apps/web/tests/lauf-anschluss.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const GIT_PROVIDER = "Git provider authentication issue when getting remote URL";

function make(over){
  over = over || {};
  const calls = {starts:0, dispatch:[], cancel:[], adopted:""};
  const S = {owner:"o", repo:"r", book:{branch:"buch/x"}};
  const ctx = {
    S, console, setTimeout, clearTimeout, encodeURIComponent,
    JSON, Object, String, Number, Date, Promise, Array, RegExp, Error,
    store: {get: () => null, set: () => {}},
    ohKey: () => over.key || "", ohConsentOk: () => over.consent !== false,
    ohStart: async (text, opts) => { calls.starts++; if (over.start) return over.start(text, opts, calls); return "conv-1"; },
    ohSandboxKey: () => "o/r",
    ohConsentBook: () => "o/r#buch/x",
    ohPendingGet: () => over.pending || null,
    ohPendingResolve: async () => over.resolved || null,
    ohAnchorGet: () => null,
    ohProfileGet: () => "",
    ohAdoptStart: async run => { calls.adopted = run.id; return run.id; },
    ohSessionRecord: async id => over.record === undefined
      ? {id, execution_status:"running", created_at:new Date().toISOString(), metrics:{accumulated_cost:0.5}, conversation_ui_url:"https://ui/" + id}
      : over.record,
    ohFetch: async () => over.events || null,
    ohHistory: ev => (ev && ev.messages) || [],
    ohEventList: r => r || [],
    ohRunning: st => ["running", "starting", "waiting", "pending", "in_progress"].includes(String(st || "").toLowerCase()),
    ohCostText: () => "Kosten bisher: 0,5000 USD",
    kiResolveRole: () => over.paar === undefined ? {provider:"openhands", model:"deepseek-v4.1-flash"} : over.paar
  };
  vm.createContext(ctx);
  vm.runInContext(read("web/ai/executor-web.js") + "\n" + read("web/ai/lauf-anschluss-web.js") + "\n" + read("web/ports-web.js") +
    "\n;this.api={GW_PORTS, aiLaufOh, aiLaufAction, aiLaufError, aiLaufPlain, aiLaufTransient, aiLaufMitWiederholung, aiLaufOhLanded, aiLaufWaitSet, aiLaufWegSet, aiLaufPaar, aiLaufVorab, aiLaufPaarFehler};", ctx);
  // GitHub nur nachgestellt: der Test prüft die Schicht, nicht den REST-Anschluss
  ctx.api.GW_PORTS.git = {
    listRuns: async () => over.runs || [],
    runJobs: async () => over.jobs || [],
    dispatch: async (f, r, i) => calls.dispatch.push({f, r, i}),
    cancelRun: async id => calls.cancel.push(id)
  };
  return {ctx, calls, api:ctx.api, P:ctx.api.GW_PORTS};
}

(async () => {
  // 1. Schnittstelle: fünf Funktionen, Umsetzung folgt der Einstellung, nicht dem Aufrufer
  let t = make({});
  for (const name of ["start", "status", "result", "cancel", "capabilities"]) assert.equal(typeof t.P.ai[name], "function", "GW_PORTS.ai." + name);
  assert.equal(t.P.ai.provider(), "action", "ohne Schlüssel läuft die Analyse über die Action");
  assert.deepEqual(JSON.parse(JSON.stringify(t.P.ai.capabilities())), {progress:true, cancel:true, cost:false, summary:false, repoWrite:true}, "die Action läuft im Repository (#1869)");
  t.P.ai.use("openhands");
  assert.equal(t.P.ai.provider(), "openhands");
  assert.deepEqual(JSON.parse(JSON.stringify(t.P.ai.capabilities())), {progress:false, cancel:false, cost:true, summary:false, repoWrite:true}, "OpenHands liefert Einheiten-Fortschritt und Abbruch nicht zu");

  // 1b. #1430: der Weg folgt Schlüssel und Zustimmung, nicht einer Konstante (ohne use())
  t = make({key:"sk-test"});
  assert.equal(t.P.ai.provider(), "openhands", "Schlüssel und Zustimmung: OpenHands");
  assert.equal((await t.P.ai.start("Analysiere.", {inputs:{kind:"characters"}})), "conv-1", "Start geht wirklich über den OpenHands-Anschluss");
  assert.equal(t.calls.starts, 1);
  assert.equal(t.calls.dispatch.length, 0, "die Action wird nicht angestoßen");
  t = make({key:"sk-test", consent:false});
  assert.equal(t.P.ai.provider(), "action", "ohne Zustimmung: Action");
  t = make({key:"sk-test"}); t.P.ai.use("action");
  assert.equal(t.P.ai.provider(), "action", "ausdrückliche Wahl geht vor");

  // 2. Action: Formularfelder gehen mit, Start liefert keine Kennung, status nennt Fortschritt aus den Schritten
  t = make({runs:[{id:7, status:"in_progress", conclusion:null, created:new Date().toISOString(), url:"https://run/7"}], jobs:[{status:"completed"}, {status:"in_progress"}]});
  const id = await t.P.ai.start("Analysiere das ganze Buch: Figuren.", {inputs:{kind:"characters", scope:"book"}});
  assert.equal(id, "");
  assert.deepEqual(JSON.parse(JSON.stringify(t.calls.dispatch)), [{f:"analyse.yml", r:"buch/x", i:{kind:"characters", scope:"book"}}]);
  let st = await t.P.ai.status(7);
  assert.equal(st.state, "running");
  assert.deepEqual(JSON.parse(JSON.stringify(st.progress)), {done:1, total:2});
  assert.equal(st.url, "https://run/7");
  const res = await t.P.ai.cancel(7);
  assert.deepEqual(t.calls.cancel, [7], "Abbruch beendet genau den Lauf");
  assert.equal(res.stopped, true);
  assert.match(res.text, /Bereits committete Teile bleiben/);
  await assert.rejects(t.P.ai.start("ohne Felder"), e => /Felder des Formulars/.test(e.message));

  // 3. OpenHands: Start über ohStart, status/result aus der Sitzung, Abbruch sagt die Wahrheit
  t = make({events:{messages:[{kind:"message", from:"du", text:"Frage"}, {kind:"message", from:"Agent", text:"Antwort"}]}});
  const oh = t.api.aiLaufOh();
  assert.equal(await oh.start("  Prompt  "), "conv-1");
  assert.equal(t.calls.starts, 1);
  st = await oh.status("conv-1");
  assert.equal(st.state, "running");
  assert.equal(st.progress, null, "kein Balken, den OpenHands nicht liefern kann");
  assert.equal(st.url, "https://ui/conv-1");
  const ohRes = await oh.result("conv-1");
  assert.equal(ohRes.text, "Antwort");
  assert.equal(ohRes.summary, null);
  const no = await oh.cancel("conv-1");
  assert.equal(no.stopped, false);
  assert.match(no.text, /kann die App nicht anhalten/);
  assert.match(no.text, /Bereits committete Teile bleiben/);
  await assert.rejects(oh.start("   "), e => /Auftrag eintragen/.test(e.message));

  // 4. Wiederholung (#1387): kurz gewartet, genau ein zweiter Versuch, Klartext mit Originaltext
  t = make({start: () => { throw {message:"OpenHands konnte die Sitzung nicht starten (ERROR). Originaltext: " + GIT_PROVIDER}; }});
  t.api.aiLaufWaitSet(0);
  let attempts = 0;
  const run = () => { attempts++; throw {message:GIT_PROVIDER}; };
  await assert.rejects(t.api.aiLaufMitWiederholung(run, () => "", {prompt:"Mein Auftrag"}),
    e => e.code === "ai_lauf" && e.retried === true && /auch der zweite Versuch ist gescheitert/.test(e.message) &&
         /bleibt im Formular stehen/.test(e.message) && e.original === GIT_PROVIDER && e.prompt === "Mein Auftrag");
  assert.equal(attempts, 2, "genau ein Wiederholversuch");

  // 5. Angekommen? Dann keine zweite Konversation
  attempts = 0;
  const landed = () => "conv-9";
  assert.equal(await t.api.aiLaufMitWiederholung(() => { attempts++; throw {message:GIT_PROVIDER}; }, landed), "conv-9");
  assert.equal(attempts, 1, "der erste Versuch ist doch angekommen");

  // 6. aiLaufOhLanded: wartende Start-Task auflösen statt neu starten
  t = make({pending:{task:"task-1", kind:"start"}, resolved:{id:"conv-3", sandbox:"sb-1"}});
  assert.equal(await t.api.aiLaufOhLanded(), "conv-3");
  assert.equal(t.calls.adopted, "conv-3");
  t = make({});
  assert.equal(await t.api.aiLaufOhLanded(), "", "ohne wartenden Start wird nichts übernommen");

  // 7. Klartext und Erkennung: nur die bekannte vorübergehende Meldung wird wiederholt
  t = make({});
  assert.match(t.api.aiLaufPlain(GIT_PROVIDER), /noch nicht bei OpenHands angekommen/);
  assert.equal(t.api.aiLaufTransient({message:GIT_PROVIDER}), true);
  assert.equal(t.api.aiLaufTransient({message:"OpenHands antwortet mit HTTP 503."}), false);
  const err = t.api.aiLaufError({message:GIT_PROVIDER}, {prompt:"P"});
  assert.equal(err.code, "ai_lauf");
  assert.match(err.message, /noch nicht bei OpenHands angekommen/);
  assert.match(err.message, /Originaltext: Git provider authentication issue/);
  assert.equal(err.prompt, "P");

  // 8. Paar aus Verbindung und Modell (#1822): Auflösung, Vorgabemodell, Klartext vor dem Start
  t = make({});
  assert.deepEqual(JSON.parse(JSON.stringify(t.api.aiLaufPaar())), {provider:"openhands", model:"deepseek-v4.1-flash", ok:true});
  t = make({paar:{provider:"openhands", model:""}});
  t.ctx.KI_DEFAULT_MODELS = {openhands:"deepseek-v4.1-flash"};
  assert.equal(t.api.aiLaufPaar().model, "deepseek-v4.1-flash", "das Vorgabemodell des Programms zählt");
  assert.equal(t.api.aiLaufPaar().ok, true);
  delete t.ctx.KI_DEFAULT_MODELS;
  t = make({key:"sk-test", paar:{provider:"", model:""}});
  assert.deepEqual(JSON.parse(JSON.stringify(t.api.aiLaufPaar())), {provider:"", model:"", ok:false});
  const setup = t.api.aiLaufVorab([]);
  assert.equal(setup.code, "ai_setup");
  assert.equal(setup.einstellungen, "ki", "das Formular führt zu Einstellungen › KI");
  assert.match(setup.message, /^Kein Lauf gestartet\. Es ist keine Verbindung gewählt\./);
  assert.match(setup.message, /Für OpenHands fehlt noch die Verbindung mit Modell/);
  assert.doesNotMatch(setup.message, /wirksames Paar/);
  t = make({key:"sk-test", paar:{provider:"openhands", model:""}});
  assert.match(t.api.aiLaufVorab([]).message, /Zur Verbindung „openhands“ ist kein Modell eingetragen/);
  // Mit Paar und ausdrücklichem OpenHands-Weg startet der Lauf wie bisher
  t = make({key:"sk-test"});
  t.P.ai.use("openhands");
  assert.equal(await t.P.ai.start("Analysiere."), "conv-1");
  assert.equal(t.calls.starts, 1, "mit Paar startet OpenHands");
  // Ohne Paar wird nichts gestartet: der Satz kommt vor dem ersten Aufruf
  t = make({key:"sk-test", paar:{provider:"", model:""}});
  t.P.ai.use("openhands");
  await assert.rejects(() => t.P.ai.start("Analysiere."), e => e.code === "ai_setup" && /Einstellungen › KI/.test(e.message));
  assert.equal(t.calls.starts, 0, "kein Start ohne Verbindung und Modell");

  console.log("lauf-anschluss.test.cjs: ok");
})().catch(e => { console.error(e && e.stack ? e.stack : e); process.exit(1); });
