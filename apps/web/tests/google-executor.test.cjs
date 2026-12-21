// Google als Ausführer im Rahmen (#1264, B2 zu #1707): ehrliche Zusagen, Pflicht vor dem Start, Lauf, Abbruch, Grenzen.
// Aufruf: node apps/web/tests/google-executor.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const KEY = "AIzaSyTestKey1234567890abcdefghijklmno";

function make(over){
  over = over || {};
  const calls = {requests: []};
  const stored = Object.assign({}, over.stored === undefined ? {gw_google_key: KEY} : over.stored);
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    AbortController, setTimeout, URIError,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      if (over.fetch) return over.fetch(url, init, calls);
      return {ok:true, status:200, json: async () => ({modelVersion:"gemini-2.0-flash",
        candidates:[{content:{parts:[{text:"Antwort"}]}, finishReason:"STOP"}],
        usageMetadata:{promptTokenCount:12, candidatesTokenCount:3}})};
    }
  };
  vm.createContext(ctx);
  vm.runInContext([read("ai/provider-core-web.js"), read("ai/executor-web.js"), read("ai/google-web.js")].join("\n") +
    "\nthis.api={GW_AI, GW_EXECUTORS, gwExecutorMake, gwExecutorCaps, gwExecutorWrap, gwExecutorCheck, gwGoogleExecutor," +
    " gwGoogleSend, gwGoogleKey, GW_EXECUTOR_FEHLT};", ctx);
  return {ctx, calls, api: ctx.api};
}
const plain = o => JSON.parse(JSON.stringify(o));

(async () => {
  // 1. Registriert, Vorgaben im Klartext, Zusagen ehrlich (nur Abbrechen ist zugesagt)
  let t = make();
  assert.equal(t.api.GW_EXECUTORS.names().includes("google"), true, "der Anschluss meldet sich mit einer Zeile an");
  const impl = t.api.gwGoogleExecutor();
  assert.deepEqual(plain(impl.capabilities()), {progress:false, cancel:true, cost:false, summary:false,
    repoWrite:false, streaming:false, longRuns:false});
  assert.deepEqual(plain(impl.needs()), ["googleKey"]);
  assert.equal(impl.satisfies("googleKey"), true);
  assert.equal(impl.satisfies("sandbox"), false);
  assert.match(t.api.GW_EXECUTOR_FEHLT.googleKey.hinweis, /Einstellungen › KI/);

  // 2. Vor dem Start: ohne Schlüssel Klartext, nichts wird gestartet
  t = make({stored:{}});
  assert.equal(t.api.gwGoogleExecutor().satisfies("googleKey"), false);
  const bad = t.api.gwExecutorCheck(t.api.gwGoogleExecutor(), []);
  assert.ok(bad, "die Vorprüfung meldet die fehlende Voraussetzung");
  assert.deepEqual(plain(bad.missing), ["googleKey"]);
  assert.match(bad.message, /der Google-Schlüssel/);
  assert.match(bad.message, /Gestartet wurde nichts/);
  const startOhne = await t.api.gwGoogleExecutor().start("Prüfe").then(() => null, e => e);
  assert.ok(startOhne && /Kein Google-Schlüssel/.test(startOhne.message), "start bricht selbst ab");
  assert.equal(t.calls.requests.length, 0, "ohne Schlüssel geht keine Anfrage hinaus");

  // 3. Über den Rahmen: die Pflichtprüfung greift vor dem Start
  t = make({stored:{}});
  const wrapped = t.api.gwExecutorWrap(t.api.gwGoogleExecutor());
  const vorher = await wrapped.start("Prüfe", {needs:[]}).then(() => null, e => e);
  assert.ok(vorher && /Google-Schlüssel/.test(vorher.message));
  assert.equal(t.calls.requests.length, 0);

  // 4. Mit Schlüssel: ein Lauf von Anfang bis Ergebnis
  t = make();
  const run = await t.api.gwGoogleSend({art:"analyse", text:"Prüfe das Kapitel", system:"Sei knapp."});
  assert.equal(run.status, "ok");
  assert.equal(run.text, "Antwort");
  assert.equal(run.provider, "google");
  assert.deepEqual(plain(run.usage), {input_tokens:12, output_tokens:3});
  const sent = JSON.parse(t.calls.requests[0].init.body);
  assert.deepEqual(plain(sent.systemInstruction), {parts:[{text:"Sei knapp."}]});

  // 5. Der Rahmen führt denselben Lauf: start → status → result
  t = make();
  const ex = t.api.gwExecutorMake("google");
  const id = await ex.start("Prüfe", {art:"chat"});
  assert.equal(typeof id, "string");
  assert.match(id, /^goog-/);
  let st = await ex.status(id);
  for (let i = 0; i < 20 && st.state === "running"; i++){ await new Promise(r => setTimeout(r, 5)); st = await ex.status(id); }
  assert.equal(st.state, "done", "der Lauf endet sichtbar, ohne Einheitenfortschritt");
  assert.equal(st.progress, null, "kein Fortschritt wird vorgetäuscht");
  const res = await ex.result(id);
  assert.equal(res.text, "Antwort");
  assert.equal(res.summary, null, "keine Zusammenfassung zugesagt");
  const none = await ex.status("gibt-es-nicht");
  assert.equal(none.state, "none");
  assert.match(none.text, /Kein Lauf gestartet/);

  // 6. Grenzen: unbekannte Auftragsart und leerer Auftrag, jeweils vor der Anfrage
  t = make();
  const art = await t.api.gwGoogleExecutor().start("Text", {art:"buchweit"}).then(() => null, e => e);
  assert.ok(art);
  assert.equal(art.error_class, "capability_missing");
  assert.match(art.message, /nimm OpenHands/);
  assert.equal(t.calls.requests.length, 0);
  const leer = await t.api.gwGoogleExecutor().start("   ").then(() => null, e => e);
  assert.equal(leer.error_class, "invalid");
  assert.match(leer.message, /Bitte den Auftrag eintragen/);

  // 7. Abbruch: ein laufender Auftrag wird abgebrochen, ein beendeter meldet sich ehrlich
  t = make({fetch: (url, init) => new Promise((_, rej) => {
    init.signal.addEventListener("abort", () => { const e = new Error("abort"); e.name = "AbortError"; rej(e); });
  })});
  const ext = t.api.gwExecutorMake("google");
  const lauf = await ext.start("lange", {art:"chat"});
  const ab = await ext.cancel(lauf);
  assert.equal(ab.stopped, true);
  assert.match(ab.text, /abgebrochen/);
  await new Promise(r => setTimeout(r, 10));
  const weg = await ext.status(lauf);
  assert.equal(weg.state, "err");
  assert.match(weg.text, /abgebrochen/);
  const nochmal = await ext.cancel(lauf);
  assert.equal(nochmal.stopped, false, "ein beendeter Lauf lässt sich nicht abbrechen");
  assert.match(nochmal.text, /läuft nicht mehr/);

  // 8. Kein Schreibzugriff, kein Live-Text: die Zusagen bleiben knapp
  t = make();
  const caps = t.api.gwExecutorCaps(t.api.gwGoogleExecutor());
  for (const name of ["progress", "repoWrite", "streaming", "longRuns", "cost", "summary"])
    assert.equal(caps[name], false, name + " ist nicht zugesagt");

  console.log("google-executor.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
