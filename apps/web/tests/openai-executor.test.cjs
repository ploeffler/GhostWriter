// OpenAI als Ausführer im Rahmen (#1712, B1) und kostenlose Prüfung für die Übersicht (#1710).
// Aufruf: node apps/web/tests/openai-executor.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const KEY = "sk-proj-secret-1234567890";

function make(over){
  over = over || {};
  const calls = {requests: []};
  const stored = Object.assign({}, over.stored === undefined ? {"gw.ki.keys": JSON.stringify({OPENAI_API_KEY: KEY})} : over.stored);
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, AbortController, setTimeout,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      if (over.fetch) return over.fetch(url, init, calls);
      if (String(url).endsWith("/v1/models"))
        return {ok:true, status:200, json: async () => ({object:"list", data:[
          {id:"gpt-4o-mini", object:"model", created:1721172741, owned_by:"system"},
          {id:"gpt-4o", object:"model", created:1715367049, owned_by:"system", shutdown_date:"2026-06-01"}]})};
      return {ok:true, status:200, json: async () => ({id:"resp_1", status:"completed", model:"gpt-4o-mini",
        output:[{type:"message", role:"assistant", content:[{type:"output_text", text:"Antwort"}]}],
        usage:{input_tokens:5, output_tokens:2, total_tokens:7}})};
    }
  };
  vm.createContext(ctx);
  vm.runInContext([read("ai/provider-core-web.js"), read("ai/executor-web.js"), read("ai/openai-web.js")].join("\n") +
    "\nthis.api={GW_AI, GW_EXECUTORS, GW_EXECUTOR_FEHLT, gwExecutorMake, gwExecutorCaps, gwExecutorWrap," +
    " gwOpenaiExecutor, gwOpenaiCheck, gwOpenaiSend, gwOpenaiAbort};", ctx);
  return {ctx, calls, api: ctx.api};
}
const plain = o => JSON.parse(JSON.stringify(o));
const warte = ms => new Promise(done => setTimeout(done, ms));

(async () => {
  // 1. Der Rahmen kennt den Ausführer; OpenHands bleibt der Standard
  let t = make();
  assert.ok(t.api.GW_EXECUTORS.names().includes("openai"), "openai ist angemeldet");
  assert.equal(t.api.GW_EXECUTORS.names()[0], "openhands", "OpenHands steht vorn und bleibt der Standard");
  const impl = t.api.GW_EXECUTORS.make("openai");
  assert.equal(impl.name, "openai");
  for (const fn of ["capabilities", "start", "status", "result", "cancel"])
    assert.equal(typeof impl[fn], "function", "Executor-Form: " + fn);

  // 2. Zusagen ehrlich und knapp – kein Fortschritt, kein Live-Text, keine langen Läufe, kein Schreibzugriff
  assert.deepEqual(plain(t.api.gwExecutorCaps(impl)), {progress:false, cancel:true, cost:false, summary:false,
    repoWrite:false, streaming:false, longRuns:false});
  const wrap = t.api.gwExecutorWrap(impl);
  assert.equal(wrap.check(["cancel"]), null, "Abbrechen ist zugesagt");
  assert.deepEqual(wrap.check(["progress"]).missing, ["progress"], "Fortschritt ist nicht zugesagt");
  assert.deepEqual(wrap.check(["streaming"]).missing, ["streaming"], "kein Live-Text");
  assert.deepEqual(wrap.check(["longRuns"]).missing, ["longRuns"], "keine langen Läufe");
  assert.deepEqual(wrap.check(["repoWrite"]).missing, ["repoWrite"], "kein Schreibzugriff");

  // 3. Ohne Schlüssel startet nichts, und der Rahmen nennt die Lage vorher (Q429)
  t = make({stored:{}});
  const ohne = t.api.gwExecutorWrap(t.api.GW_EXECUTORS.make("openai"));
  await assert.rejects(() => ohne.start("Sag Hallo."),
    e => e.code === "ai_lauf" && /fehlt der OpenAI-Schlüssel/.test(e.message) &&
      /Einstellungen › KI/.test(e.message) && /Gestartet wurde nichts/.test(e.message));
  assert.equal(t.calls.requests.length, 0, "ohne Schlüssel geht keine Anfrage hinaus");

  // 4. Lauf über den Rahmen: Kennung, Zustand, Ergebnis, Werkzeuge aus
  t = make();
  const weg = t.api.gwExecutorWrap(t.api.GW_EXECUTORS.make("openai"));
  const id = await weg.start("Schreib einen Satz.", {art:"chat"});
  assert.equal(typeof id, "string");
  const ergebnis = await warte(5).then(() => weg.result(id));
  assert.equal(ergebnis.text, "Antwort");
  assert.equal(ergebnis.model, "gpt-4o-mini");
  assert.equal(ergebnis.tools_off, true, "Lauf hält fest: ohne Werkzeuge (#1716)");
  assert.deepEqual(plain(ergebnis.usage), {input_tokens:5, output_tokens:2, total_tokens:7});
  const stand = await weg.status(id);
  assert.equal(stand.state, "done");
  assert.equal(stand.text, "Antwort ist da.");
  const body = JSON.parse(t.calls.requests[0].init.body);
  assert.equal("tools" in body, false, "keine Werkzeuge in der Anfrage");

  // 5. Unbekannte Kennung und unmögliche Auftragsart im Klartext
  const leer = await weg.status("gibt-es-nicht");
  assert.equal(leer.state, "none");
  await assert.rejects(() => weg.start("Text", {art:"buchweit"}),
    e => e.error_class === "capability_missing" && /OpenHands/.test(e.message));

  // 6. Abbrechen: der Lauf endet mit Klartext, keine Antwort mehr
  let offen = null;
  t = make({fetch: (url, init) => new Promise((done, fail) => {
    offen = () => { const e = new Error("abort"); e.name = "AbortError"; fail(e); };
    init.signal.addEventListener("abort", offen);
  })});
  const weg2 = t.api.gwExecutorWrap(t.api.GW_EXECUTORS.make("openai"));
  const id2 = await weg2.start("Langer Auftrag", {art:"chat"});
  await warte(5);
  assert.equal((await weg2.status(id2)).state, "running");
  const abbruch = await weg2.cancel(id2);
  assert.equal(abbruch.stopped, true);
  for (let i = 0; i < 40 && (await weg2.status(id2)).state === "running"; i++) await warte(10);
  const danach = await weg2.result(id2);
  assert.equal(danach.error_class, "unknown", "Abbruch hat keine eigene Fehlerklasse – wie bei Claude");
  assert.match((await weg2.status(id2)).text, /abgebrochen/);
  const nochmal = await weg2.cancel(id2);
  assert.equal(nochmal.stopped, false, "ein beendeter Lauf lässt sich nicht erneut abbrechen");

  // 7. Kostenlose Prüfung: ohne Schlüssel „nicht eingerichtet“, ohne Modellaufruf
  t = make({stored:{}});
  const pruefLeer = await t.api.gwOpenaiCheck();
  assert.equal(pruefLeer.ok, false);
  assert.equal(pruefLeer.state, "missing");
  assert.equal(pruefLeer.free, true);
  assert.match(pruefLeer.message, /kostet nichts/);
  assert.equal(t.calls.requests.length, 0, "ohne Schlüssel geht keine Anfrage hinaus");

  // 8. Kostenlose Prüfung mit gültigem Schlüssel: liest nur die Liste, nennt Schlüsselart und Modell
  t = make();
  const pruef = await t.api.gwOpenaiCheck();
  assert.equal(pruef.ok, true, pruef.message);
  assert.equal(pruef.state, "ok");
  assert.equal(pruef.kind, "Projekt-Schlüssel");
  assert.deepEqual(plain(pruef.models), ["gpt-4o-mini", "gpt-4o"]);
  assert.match(pruef.message, /Projekt-Schlüssel erkannt/);
  assert.match(pruef.message, /steht in der Liste/);
  assert.match(pruef.message, /keinen Modellaufruf/);
  assert.match(pruef.message, /nicht geprüft/, "Fähigkeiten kommen nur aus GW_AI_DEFAULT_MODELS");
  assert.equal(t.calls.requests.length, 1, "genau eine Leseanfrage");
  assert.equal(t.calls.requests[0].url, "https://api.openai.com/v1/models");
  assert.equal(t.calls.requests[0].init.method, "GET");
  assert.equal(JSON.stringify(pruef).includes(KEY), false, "kein Schlüssel in der Prüfung");

  // 9. Modell nicht in der Liste: Warnung, kein ok
  t = make();
  const unbekannt = await t.api.gwOpenaiCheck({model:"gpt-erfunden"});
  assert.equal(unbekannt.ok, false);
  assert.equal(unbekannt.state, "warn");
  assert.match(unbekannt.message, /steht nicht in der Liste/);

  // 10. Abkündigungsdatum wird genannt, wenn die Liste es führt
  t = make();
  const alt = await t.api.gwOpenaiCheck({model:"gpt-4o"});
  assert.equal(alt.shutdown_date, "2026-06-01");
  assert.match(alt.message, /Abkündigung: 2026-06-01/);

  // 11. Falscher Schlüssel: Fehler im Klartext, nichts vom Schlüssel zu sehen, keine Kosten
  t = make({fetch: async () => ({ok:false, status:401,
    json: async () => ({error:{message:"Incorrect API key provided: " + KEY}})})});
  const falsch = await t.api.gwOpenaiCheck();
  assert.equal(falsch.ok, false);
  assert.equal(falsch.state, "error");
  assert.equal(falsch.error_class, "auth");
  assert.match(falsch.message, /abgelehnt/);
  assert.match(falsch.message, /keine Kosten/);
  assert.equal(JSON.stringify(falsch).includes(KEY), false);

  // 12. Sitzungs-Token statt API-Schlüssel: Klartext schon vor der Anfrage
  t = make({stored:{gw_openai_key:"sess-abc123456789"}});
  const sitzung = await t.api.gwOpenaiCheck();
  assert.equal(sitzung.state, "error");
  assert.match(sitzung.message, /Sitzungs-Token/);
  assert.equal(t.calls.requests.length, 0, "kein Versuch mit einem Sitzungs-Token");

  // 13. Antwortzeit wird gemessen (Platzhalter bis A4)
  t = make();
  const zeit = await t.api.gwOpenaiCheck();
  assert.equal(typeof zeit.elapsed_ms, "number");
  assert.ok(zeit.elapsed_ms >= 0);

  console.log("✓ openai-executor.test.cjs: alle Prüfungen bestanden");
})().catch(e => { console.error(e); process.exit(1); });
