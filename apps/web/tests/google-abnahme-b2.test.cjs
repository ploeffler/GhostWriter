// Abnahme B2 (#1713, Q499): Google (Gemini) als arbeitende Verbindung, mit nachgebildeten Antworten.
// Geprüft wird, was die Zeile verlangt: alle fünf Auftragsarten bis zur Antwort bzw. bis zum
// Änderungspaket, ohne Schlüssel ändert sich nichts, ehrliche Fähigkeiten, kostenlose Prüfung.
// Kein echter Modellaufruf, kein Provider-Lauf, kein Schlüssel im Repository.
//
// Lücken, die dieser Test festhält (bleiben offen, keine Produktionsänderung in Q499):
// - Google hat im Anschluss keine feste Antwortform: ein mitgegebenes `schema` wird nicht als
//   `responseSchema`/`responseMimeType` gesendet, der Lauf trägt kein `json`. Die anderen Anschlüsse
//   (Claude, OpenAI) können das; für B2 fehlt es.
// - Der Anschluss setzt keinen eigenen Systemtext je Auftragsart; `system` kommt vom Aufrufer.
// - Der Schreiber des Änderungspakets ist heute einer für alle (`gwAnthropicPaketSchreiben`); die
//   Klebeschicht, die aus einem Google-Lauf den Vorschlag baut, fehlt. Der Test zeigt mit dem
//   vorhandenen Schreiber, dass der gelieferte Text dort hineinpasst.
// Aufruf: node apps/web/tests/google-abnahme-b2.test.cjs
"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const harness = require("./harness-web.cjs");

const KEY = "AIzaSyAbnahmeB2TestKey1234567890abc";
const SCHEMA = {type:"object", properties:{text:{type:"string"}}, required:["text"], additionalProperties:false};
const FILES = ["ai/provider-core-web.js", "ai/executor-web.js", "ai/google-web.js", "ai/anthropic-auftraege-web.js"];

const plain = o => JSON.parse(JSON.stringify(o));
const pause = ms => new Promise(done => setTimeout(done, ms));

function textAntwort(text){
  return {ok:true, status:200, json:async () => ({modelVersion:"gemini-2.0-flash",
    candidates:[{content:{parts:[{text}]}, finishReason:"STOP"}],
    usageMetadata:{promptTokenCount:12, candidatesTokenCount:4}})};
}
function modellListe(ids){
  return {ok:true, status:200, json:async () => ({models:ids.map(id => ({name:"models/" + id,
    displayName:id, inputTokenLimit:1000000, outputTokenLimit:8192,
    supportedGenerationMethods:["generateContent", "countTokens"]}))})};
}

function make(o){
  o = o || {};
  const calls = [], git = [];
  const speicher = Object.assign({},
    o.speicher === undefined ? {"gw.ki.keys":JSON.stringify({GEMINI_API_KEY:KEY})} : o.speicher);
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    URIError, setTimeout, clearTimeout, AbortController,
    store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = String(v); }},
    GW_PORTS:{git:{
      pushFiles:async (branch, files, message, action) => { git.push({art:"push", branch, files, message, action}); },
      createPR:async opts => { git.push({art:"pr", opts}); return {html_url:"https://example.invalid/pr/1"}; }
    }},
    fetch:async (url, init) => {
      calls.push({url:String(url), init:init || {}});
      if (o.fetch) return o.fetch(String(url), init, calls);
      if (/\/models\?pageSize=/.test(String(url))) return modellListe(["gemini-2.0-flash", "gemini-2.5-pro"]);
      return textAntwort("Antwort von Google.");
    }
  };
  harness.run(ctx, FILES);
  vm.runInContext(`this.api = {GW_EXECUTOR_FEHLT, gwExecutorMake, gwExecutorCheck, gwGoogleExecutor,
    gwGoogleSend, gwGoogleCheck, gwGoogleKey, gwGoogleAbort, gwAnthropicPaketSchreiben,
    GW_GOOGLE_TASKS, GW_GOOGLE_HINWEIS};`, ctx);
  return {ctx, api:ctx.api, calls, git, speicher};
}
const body = call => JSON.parse(call.init.body);
const arten = ["chat", "analyse", "recherche", "kapitel", "figur"];

(async () => {
  /* 1. Alle fünf Auftragsarten laufen über den Rahmen bis zur Antwort. */
  assert.deepEqual(plain(make().api.GW_GOOGLE_TASKS), ["chat", "analyse", "recherche", "kapitel", "figur"],
    "die fünf Auftragsarten stehen fest");
  for (const art of arten){
    const t = make();
    const ex = t.api.gwExecutorMake("google");
    const id = await ex.start("Ein Auftrag.", {art});
    let st = await ex.status(id);
    for (let i = 0; i < 40 && st.state === "running"; i++){ await pause(5); st = await ex.status(id); }
    assert.equal(st.state, "done", art + ": der Lauf endet sichtbar");
    assert.equal(st.progress, null, art + ": kein Fortschritt wird vorgetäuscht");
    const res = await ex.result(id);
    assert.equal(res.text, "Antwort von Google.", art + ": Antwort liegt am Lauf");
    assert.equal(res.summary, null, art + ": keine Zusammenfassung zugesagt");
    assert.equal(t.calls.length, 1, art + ": genau eine Anfrage, kein Live-Text");
    assert.match(t.calls[0].url,
      /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-2\.0-flash:generateContent$/, art);
    assert.equal(t.calls[0].init.headers["x-goog-api-key"], KEY, art);
    assert.equal(t.calls[0].init.body.includes(KEY), false, art + ": der Schlüssel steht nie im Rumpf");
    assert.equal(t.git.length, 0, art + ": die Verbindung schreibt nichts");
  }

  /* 1b. Lücke: der Anschluss setzt keinen eigenen Systemtext je Auftragsart. Er reicht nur durch,
     was der Aufrufer mitgibt. Festgehalten, nicht behoben (keine Produktionsänderung in Q499). */
  let t = make();
  await t.api.gwGoogleSend({art:"figur", text:"Wer bist du?"});
  assert.equal("systemInstruction" in body(t.calls[0]), false,
    "ohne Vorgabe des Aufrufers geht kein Systemtext hinaus (Lücke: kein Text je Auftragsart)");
  t = make();
  await t.api.gwGoogleSend({art:"figur", text:"Wer bist du?", system:"Figur: Hafenmeister."});
  assert.deepEqual(plain(body(t.calls[0]).systemInstruction), {parts:[{text:"Figur: Hafenmeister."}]},
    "ein Systemtext des Aufrufers kommt an");

  /* 2. Lücke: keine feste Antwortform. Das Schema wird nicht gesendet, der Lauf trägt kein JSON. */
  t = make({fetch:async (url) => /\/models\?pageSize=/.test(url) ? modellListe(["gemini-2.0-flash"])
    : textAntwort("Überarbeiteter Kapiteltext.")});
  const ohneForm = await t.api.gwGoogleSend({art:"kapitel", text:"Der alte Abschnitt.", schema:SCHEMA});
  assert.equal(ohneForm.status, "ok");
  const gesendet = body(t.calls[0]);
  assert.equal("responseSchema" in gesendet, false, "kein responseSchema im Rumpf (Lücke)");
  assert.equal("responseMimeType" in gesendet, false, "kein responseMimeType im Rumpf (Lücke)");
  assert.equal("json" in ohneForm, false, "der Lauf trägt kein geprüftes JSON (Lücke)");

  /* 2b. Der gelieferte Text passt trotzdem in das vorhandene Änderungspaket: erst nach Bestätigung. */
  const vorschlag = {art:"kapitel", pfad:"chapters/ch-01/sections/sec-01.md", titel:"Hafen",
    alt:"Der alte Abschnitt.", neu:ohneForm.text, abgeschnitten:ohneForm.stop_reason === "max_tokens"};
  await assert.rejects(() => t.api.gwAnthropicPaketSchreiben(vorschlag, {branch:"arbeit/1"}),
    e => /erst nach deiner Bestätigung/.test(e.message), "ohne Bestätigung bleibt das Buch unverändert");
  assert.equal(t.git.length, 0, "ohne Bestätigung wird nichts geschrieben");
  const paket = await t.api.gwAnthropicPaketSchreiben(vorschlag, {bestaetigt:true, branch:"arbeit/1", base:"main"});
  assert.equal(paket.ok, true);
  assert.equal(t.git[0].action, "ai.kapitel.uebernahme", "das Paket trägt die feste Aktion");
  assert.equal(t.git[0].files[0].path, "chapters/ch-01/sections/sec-01.md");
  assert.equal(t.git[0].files[0].content, "Überarbeiteter Kapiteltext.", "der Google-Text ist der Vorschlag");

  /* 2c. Eine an der Ausgabegrenze abgeschnittene Antwort wird nicht zum Paket. */
  t = make({fetch:async () => ({ok:true, status:200, json:async () => ({modelVersion:"gemini-2.0-flash",
    candidates:[{content:{parts:[{text:"halb"}]}, finishReason:"MAX_TOKENS"}],
    usageMetadata:{promptTokenCount:1, candidatesTokenCount:4096}})})});
  const halb = await t.api.gwGoogleSend({art:"kapitel", text:"Der alte Abschnitt."});
  assert.equal(halb.stop_reason, "MAX_TOKENS");
  await assert.rejects(() => t.api.gwAnthropicPaketSchreiben(
    {art:"kapitel", pfad:"a.md", alt:"alt", neu:halb.text, abgeschnitten:true},
    {bestaetigt:true, branch:"arbeit/1"}), e => /abgeschnitten/.test(e.message),
    "ein halbes Kapitel wird nicht geschrieben");
  assert.equal(t.git.length, 0);

  /* 3. Ohne Schlüssel ändert sich nichts: keine Anfrage, kein Speichereintrag, kein Paket. */
  t = make({speicher:{}});
  const vorher = JSON.stringify(t.speicher);
  assert.equal(t.api.gwGoogleKey(), "");
  for (const art of arten){
    const r = await t.api.gwGoogleSend({art, text:"Ein Auftrag."});
    assert.equal(r.status, "error", art);
    assert.equal(r.error_class, "auth", art);
    assert.match(r.message, /Kein Google-Schlüssel/, art);
    assert.match(r.message, /Einstellungen › KI/, art + ": die Meldung nennt den Weg");
  }
  assert.equal(t.calls.length, 0, "keine Anfrage ohne Schlüssel");
  assert.equal(JSON.stringify(t.speicher), vorher, "der Speicher bleibt unverändert");
  assert.equal(t.git.length, 0, "kein Paket ohne Schlüssel");
  const ex = t.api.gwExecutorMake("google");
  assert.equal(ex.satisfies("googleKey"), false);
  const geprueft = t.api.gwExecutorCheck(ex, []);
  assert.ok(geprueft, "die Vorprüfung meldet die fehlende Voraussetzung");
  assert.deepEqual(plain(geprueft.missing), ["googleKey"]);
  assert.match(geprueft.message, /Gestartet wurde nichts/);
  await assert.rejects(() => ex.start("Ein Auftrag.", {art:"chat"}),
    e => /Kein Google-Schlüssel/.test(e.message), "start bricht selbst ab");
  assert.equal(t.calls.length, 0, "auch der Rahmen schickt nichts");

  /* 4. Ehrliche Fähigkeiten: jede Zusage wird gegen das beobachtete Verhalten geprüft. */
  t = make();
  const impl = t.api.gwGoogleExecutor();
  assert.deepEqual(plain(impl.capabilities()), {progress:false, cancel:true, cost:false, summary:false,
    repoWrite:false, streaming:false, longRuns:false}, "die Zusagen sind knapp und fest");
  assert.deepEqual(plain(impl.needs()), ["googleKey"]);
  assert.equal(t.api.GW_EXECUTOR_FEHLT.googleKey.wort, "der Google-Schlüssel");
  assert.match(t.api.GW_EXECUTOR_FEHLT.googleKey.hinweis, /Einstellungen › KI/);
  assert.match(t.api.GW_GOOGLE_HINWEIS, /serverseitige Schlüssel/, "der Vorbehalt des Anbieters steht in der App");
  const id = await impl.start("Ein Auftrag.", {art:"chat"});
  let st = await impl.status(id);
  for (let i = 0; i < 40 && st.state === "running"; i++){ await pause(5); st = await impl.status(id); }
  assert.equal(st.url, "", "keine Adresse zu einem Lauf");
  const res = await impl.result(id);
  assert.equal("cost_usd" in res, false, "keine Kosten zugesagt");
  assert.equal(t.calls.length, 1, "kein Live-Text, keine langen Läufe: eine Anfrage je Lauf");
  assert.equal(t.git.length, 0, "kein Schreibzugriff aufs Repository");
  const nochmal = await impl.cancel(id);
  assert.equal(nochmal.stopped, false, "ein beendeter Lauf lässt sich nicht abbrechen");
  assert.match(nochmal.text, /läuft nicht mehr/);
  assert.equal(t.api.gwGoogleAbort({id:"gibt-es-nicht"}), false);

  /* 4b. Abbrechen geht wirklich: der laufende Auftrag endet als abgebrochen. */
  t = make({fetch:(url, init) => new Promise((_, rej) => {
    init.signal.addEventListener("abort", () => { const e = new Error("abort"); e.name = "AbortError"; rej(e); });
  })});
  const ex2 = t.api.gwExecutorMake("google");
  const laufId = await ex2.start("lange", {art:"chat"});
  const ab = await ex2.cancel(laufId);
  assert.equal(ab.stopped, true);
  assert.match(ab.text, /abgebrochen/);
  await pause(10);
  const weg = await ex2.status(laufId);
  assert.equal(weg.state, "err");
  assert.match(weg.text, /abgebrochen/);

  /* 5. Grenzen: eine Auftragsart außerhalb der Liste meldet sich, bevor etwas hinausgeht. */
  t = make();
  const fremd = await t.api.gwGoogleSend({art:"buchweit", text:"x"});
  assert.equal(fremd.status, "error");
  assert.equal(fremd.error_class, "capability_missing");
  assert.match(fremd.message, /nicht angebunden/);
  assert.equal(t.calls.length, 0);
  await assert.rejects(() => t.api.gwExecutorMake("google").start("x", {art:"buchweit"}),
    e => e.error_class === "capability_missing");

  /* 6. Kostenlose Prüfung: nur die Modellliste, kein Modellaufruf, ehrliche Angaben. */
  t = make();
  const pruef = await t.api.gwGoogleCheck();
  assert.equal(pruef.state, "ok");
  assert.equal(t.calls.length, 1, "genau eine Anfrage");
  assert.match(t.calls[0].url, /\/v1beta\/models\?pageSize=200$/);
  assert.equal(t.calls[0].init.method, "GET");
  assert.equal(t.calls.some(c => /:generateContent$/.test(c.url)), false, "kein Modellaufruf");
  assert.deepEqual(pruef.models.map(m => m.id), ["gemini-2.0-flash", "gemini-2.5-pro"]);
  assert.equal(pruef.model_ok, true, "das gesetzte Modell steht in der Liste");
  assert.equal(pruef.count, 2);
  assert.match(pruef.message, /steht in der Liste/);
  assert.match(pruef.message, /Abkündigungsdaten nennt die Modellliste nicht/,
    "was die Liste nicht sagt, wird gesagt");
  assert.equal(pruef.message.includes(KEY), false, "der Schlüssel steht in keiner Meldung");
  assert.equal(t.calls[0].url.includes(KEY), false, "der Schlüssel steht nicht in der Adresse");

  const unbekannt = await t.api.gwGoogleCheck({model:"gemini-erfunden"});
  assert.equal(unbekannt.model_ok, false, "ein unbekanntes Modell wird benannt, nicht erfunden");
  assert.match(unbekannt.message, /steht nicht in der Liste/);

  t = make({speicher:{}});
  const leer = await t.api.gwGoogleCheck();
  assert.equal(leer.ok, false);
  assert.equal(leer.state, "missing");
  assert.equal(t.calls.length, 0, "ohne Schlüssel geht nicht einmal die Modellliste hinaus");
  assert.match(leer.message, /kein Google-Schlüssel/);
  assert.match(leer.message, /serverseitige Schlüssel/, "der Vorbehalt steht auch hier");

  /* 7. Der Schlüssel bleibt in jeder Meldung maskiert, auch wenn der Anbieter ihn zurückspiegelt. */
  t = make({fetch:async () => ({ok:false, status:400, json:async () => ({
    error:{code:400, status:"INVALID_ARGUMENT", message:"API key not valid. " + KEY}})})});
  const falsch = await t.api.gwGoogleSend({art:"chat", text:"x"});
  assert.equal(falsch.error_class, "auth");
  assert.equal(falsch.message.includes(KEY), false);
  assert.match(falsch.message, /\*\*\*/);

  console.log("google-abnahme-b2.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
