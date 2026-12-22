// Abnahme B1 (#1712, Q499): OpenAI als arbeitende Verbindung, mit nachgebildeten Antworten.
// Geprüft wird, was die Zeile verlangt: alle fünf Auftragsarten bis zur Antwort bzw. bis zum
// Änderungspaket, ohne Schlüssel ändert sich nichts, ehrliche Fähigkeiten, kostenlose Prüfung.
// Kein echter Modellaufruf, kein Provider-Lauf, kein Schlüssel im Repository.
//
// Liefergrenze (bleibt offen, gehört nicht zu B1): Der Schreiber des Änderungspakets ist heute einer für
// alle (`gwAnthropicPaketSchreiben`); die Klebeschicht, die aus einem OpenAI-Lauf den Vorschlag baut,
// fehlt. Der Test zeigt mit dem vorhandenen Schreiber, dass der gelieferte Text dort hineinpasst.
// Aufruf: node apps/web/tests/openai-abnahme-b1.test.cjs
"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const harness = require("./harness-web.cjs");

const KEY = "sk-proj-abnahme-b1-1234567890";
const SCHEMA = {type:"object", properties:{text:{type:"string"}}, required:["text"], additionalProperties:false};
const FILES = ["ai/provider-core-web.js", "ai/connectoren-aufruf-web.js", "ai/executor-web.js",
  "ai/openai-web.js", "ai/anthropic-auftraege-web.js"];

const plain = o => JSON.parse(JSON.stringify(o));
const pause = ms => new Promise(done => setTimeout(done, ms));

function textAntwort(text){
  return {ok:true, status:200, json:async () => ({id:"resp_abnahme", object:"response", status:"completed",
    model:"gpt-4o-mini",
    output:[{type:"message", role:"assistant", status:"completed", content:[{type:"output_text", text}]}],
    usage:{input_tokens:10, output_tokens:4, total_tokens:14}})};
}
function modellListe(ids){
  return {ok:true, status:200, json:async () => ({object:"list",
    data:ids.map(id => ({id, object:"model", created:1700000000, owned_by:"openai"}))})};
}

function make(o){
  o = o || {};
  const calls = [], git = [];
  const speicher = Object.assign({},
    o.speicher === undefined ? {"gw.ki.keys":JSON.stringify({OPENAI_API_KEY:KEY})} : o.speicher);
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    setTimeout, clearTimeout, AbortController,
    store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = String(v); }},
    GW_PORTS:{git:{
      pushFiles:async (branch, files, message, action) => { git.push({art:"push", branch, files, message, action}); },
      createPR:async opts => { git.push({art:"pr", opts}); return {html_url:"https://example.invalid/pr/1"}; }
    }},
    fetch:async (url, init) => {
      calls.push({url:String(url), init:init || {}});
      if (o.fetch) return o.fetch(String(url), init, calls);
      if (/\/v1\/models$/.test(String(url))) return modellListe(["gpt-4o-mini", "gpt-4.1-mini"]);
      return textAntwort("Antwort von OpenAI.");
    }
  };
  harness.run(ctx, FILES);
  vm.runInContext(`this.api = {GW_EXECUTOR_FEHLT, gwExecutorMake, gwExecutorCheck, gwOpenaiExecutor,
    gwOpenaiSend, gwOpenaiCheck, gwOpenaiKey, gwOpenaiAbort, gwAnthropicPaketSchreiben, GW_OPENAI_TASKS};`, ctx);
  return {ctx, api:ctx.api, calls, git, speicher};
}
const body = call => JSON.parse(call.init.body);

(async () => {
  /* 1. Alle fünf Auftragsarten laufen über den Rahmen bis zur Antwort, jede mit ihrem Systemtext. */
  const arten = {
    chat:/Antworte knapp und auf Deutsch/,
    recherche:/Nenne zu jeder Aussage eine Quelle/,
    analyse:/Nenne konkrete Stellen mit kurzem Zitat/,
    kapitel:/Gib ausschließlich den überarbeiteten Text zurück/,
    figur:/antwortest in ihrer Stimme, in der ersten Person/
  };
  assert.deepEqual(plain(make().api.GW_OPENAI_TASKS), ["chat", "analyse", "recherche", "kapitel", "figur"],
    "die fünf Auftragsarten stehen fest");
  for (const [art, system] of Object.entries(arten)){
    const t = make();
    const ex = t.api.gwExecutorMake("openai");
    const id = await ex.start("Ein Auftrag.", {art});
    let st = await ex.status(id);
    for (let i = 0; i < 40 && st.state === "running"; i++){ await pause(5); st = await ex.status(id); }
    assert.equal(st.state, "done", art + ": der Lauf endet sichtbar");
    const res = await ex.result(id);
    assert.equal(res.text, "Antwort von OpenAI.", art + ": Antwort liegt am Lauf");
    assert.equal(res.summary, null, art + ": keine Zusammenfassung zugesagt");
    assert.equal(t.calls.length, 1, art + ": genau eine Anfrage, kein Live-Text");
    assert.equal(t.calls[0].url, "https://api.openai.com/v1/responses", art);
    assert.match(body(t.calls[0]).instructions, system, art + ": eigener Systemtext");
    assert.equal(t.git.length, 0, art + ": die Verbindung schreibt nichts");
  }

  /* 2. Feste Antwortform: der Kapiteltext kommt als JSON zurück und passt in das Änderungspaket. */
  let t = make({fetch:async (url, init) => {
    if (/\/v1\/models$/.test(url)) return modellListe(["gpt-4o-mini"]);
    return textAntwort(JSON.stringify({text:"Überarbeiteter Kapiteltext."}));
  }});
  const lauf = await t.api.gwOpenaiSend({art:"kapitel", text:"Der alte Abschnitt.", schema:SCHEMA});
  assert.equal(lauf.status, "ok");
  assert.deepEqual(plain(lauf.json), {text:"Überarbeiteter Kapiteltext."}, "die feste Form ist geprüft");
  assert.equal(body(t.calls[0]).text.format.type, "json_schema", "die Form geht als json_schema hinaus");
  assert.equal(body(t.calls[0]).text.format.strict, true);
  const vorschlag = {art:"kapitel", pfad:"chapters/ch-01/sections/sec-01.md", titel:"Hafen",
    alt:"Der alte Abschnitt.", neu:lauf.json.text, abgeschnitten:lauf.stop_reason === "max_tokens"};
  await assert.rejects(() => t.api.gwAnthropicPaketSchreiben(vorschlag, {branch:"arbeit/1"}),
    e => /erst nach deiner Bestätigung/.test(e.message), "ohne Bestätigung bleibt das Buch unverändert");
  assert.equal(t.git.length, 0, "ohne Bestätigung wird nichts geschrieben");
  const paket = await t.api.gwAnthropicPaketSchreiben(vorschlag, {bestaetigt:true, branch:"arbeit/1", base:"main"});
  assert.equal(paket.ok, true);
  assert.equal(t.git[0].action, "ai.kapitel.uebernahme", "das Paket trägt die feste Aktion");
  assert.equal(t.git[0].files[0].path, "chapters/ch-01/sections/sec-01.md");
  assert.equal(t.git[0].files[0].content, "Überarbeiteter Kapiteltext.", "der OpenAI-Text ist der Vorschlag");

  /* 2b. Eine abgeschnittene Antwort wird nicht zum Paket. */
  t = make({fetch:async () => ({ok:true, status:200, json:async () => ({status:"incomplete",
    incomplete_details:{reason:"max_output_tokens"},
    output:[{type:"message", content:[{type:"output_text", text:"halb"}]}],
    usage:{input_tokens:1, output_tokens:4096}})})});
  const halb = await t.api.gwOpenaiSend({art:"kapitel", text:"Der alte Abschnitt."});
  assert.equal(halb.stop_reason, "max_tokens");
  await assert.rejects(() => t.api.gwAnthropicPaketSchreiben(
    {art:"kapitel", pfad:"a.md", alt:"alt", neu:halb.text, abgeschnitten:true},
    {bestaetigt:true, branch:"arbeit/1"}), e => /abgeschnitten/.test(e.message),
    "ein halbes Kapitel wird nicht geschrieben");
  assert.equal(t.git.length, 0);

  /* 3. Ohne Schlüssel ändert sich nichts: keine Anfrage, kein Speichereintrag, kein Paket. */
  t = make({speicher:{}});
  const vorher = JSON.stringify(t.speicher);
  assert.equal(t.api.gwOpenaiKey(), "");
  for (const art of Object.keys(arten)){
    const r = await t.api.gwOpenaiSend({art, text:"Ein Auftrag."});
    assert.equal(r.status, "error", art);
    assert.equal(r.error_class, "auth", art);
    assert.match(r.message, /Kein OpenAI-Schlüssel/, art);
    assert.match(r.message, /Einstellungen › KI/, art + ": die Meldung nennt den Weg");
  }
  assert.equal(t.calls.length, 0, "keine Anfrage ohne Schlüssel");
  assert.equal(JSON.stringify(t.speicher), vorher, "der Speicher bleibt unverändert");
  assert.equal(t.git.length, 0, "kein Paket ohne Schlüssel");
  const ex = t.api.gwExecutorMake("openai");
  assert.equal(ex.satisfies("openaiKey"), false);
  const geprueft = t.api.gwExecutorCheck(ex, []);
  assert.ok(geprueft, "die Vorprüfung meldet die fehlende Voraussetzung");
  assert.deepEqual(plain(geprueft.missing), ["openaiKey"]);
  assert.match(geprueft.message, /Gestartet wurde nichts/);
  await assert.rejects(() => ex.start("Ein Auftrag.", {art:"chat"}),
    e => /Kein OpenAI-Schlüssel/.test(e.message), "start bricht selbst ab");
  assert.equal(t.calls.length, 0, "auch der Rahmen schickt nichts");

  /* 4. Ehrliche Fähigkeiten: jede Zusage wird gegen das beobachtete Verhalten geprüft. */
  t = make();
  const impl = t.api.gwOpenaiExecutor();
  assert.deepEqual(plain(impl.capabilities()), {progress:false, cancel:true, cost:false, summary:false,
    repoWrite:false, streaming:false, longRuns:false}, "die Zusagen sind knapp und fest");
  assert.deepEqual(plain(impl.needs()), ["openaiKey"]);
  assert.equal(t.api.GW_EXECUTOR_FEHLT.openaiKey.wort, "der OpenAI-Schlüssel");
  assert.match(t.api.GW_EXECUTOR_FEHLT.openaiKey.hinweis, /Einstellungen › KI/);
  const id = await impl.start("Ein Auftrag.", {art:"chat"});
  let st = await impl.status(id);
  for (let i = 0; i < 40 && st.state === "running"; i++){ await pause(5); st = await impl.status(id); }
  assert.equal(st.progress, null, "kein Fortschritt wird vorgetäuscht");
  assert.equal(st.url, "", "keine Adresse zu einem Lauf");
  const res = await impl.result(id);
  assert.equal("cost_usd" in res, false, "keine Kosten zugesagt");
  assert.equal(res.json, null, "ohne Form kein JSON");
  assert.equal(t.calls.length, 1, "kein Live-Text, keine langen Läufe: eine Anfrage je Lauf");
  assert.equal(t.git.length, 0, "kein Schreibzugriff aufs Repository");
  const nochmal = await impl.cancel(id);
  assert.equal(nochmal.stopped, false, "ein beendeter Lauf lässt sich nicht abbrechen");
  assert.match(nochmal.text, /läuft nicht mehr/);
  assert.equal(t.api.gwOpenaiAbort({id:"gibt-es-nicht"}), false);

  /* 4b. Abbrechen geht wirklich: der laufende Auftrag endet als abgebrochen. */
  t = make({fetch:(url, init) => new Promise((_, rej) => {
    init.signal.addEventListener("abort", () => { const e = new Error("abort"); e.name = "AbortError"; rej(e); });
  })});
  const ex2 = t.api.gwExecutorMake("openai");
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
  const fremd = await t.api.gwOpenaiSend({art:"buchweit", text:"x"});
  assert.equal(fremd.status, "error");
  assert.equal(fremd.error_class, "capability_missing");
  assert.match(fremd.message, /OpenHands/);
  assert.equal(t.calls.length, 0);
  await assert.rejects(() => t.api.gwExecutorMake("openai").start("x", {art:"buchweit"}),
    e => e.error_class === "capability_missing");

  /* 6. Kostenlose Prüfung: nur die Modellliste, kein Modellaufruf, kein Schlüssel in der Meldung. */
  t = make();
  const pruef = await t.api.gwOpenaiCheck();
  assert.equal(pruef.free, true, "die Prüfung nennt sich kostenlos");
  assert.equal(pruef.state, "ok");
  assert.equal(t.calls.length, 1, "genau eine Anfrage");
  assert.equal(t.calls[0].url, "https://api.openai.com/v1/models");
  assert.equal(t.calls[0].init.method, "GET");
  assert.match(pruef.message, /keinen Modellaufruf und kostet nichts/);
  assert.match(pruef.message, /nicht geprüft/, "Fähigkeiten werden nicht erfunden");
  assert.deepEqual(pruef.models, ["gpt-4o-mini", "gpt-4.1-mini"]);
  assert.equal(pruef.message.includes(KEY), false, "der Schlüssel steht in keiner Meldung");
  assert.equal(t.calls.some(c => /\/v1\/responses/.test(c.url)), false, "kein Modellaufruf");

  const unbekannt = await t.api.gwOpenaiCheck({model:"gpt-erfunden"});
  assert.equal(unbekannt.state, "warn", "ein unbekanntes Modell wird benannt, nicht erfunden");
  assert.match(unbekannt.message, /steht nicht in der Liste/);
  assert.equal(unbekannt.free, true);

  t = make({speicher:{}});
  const leer = await t.api.gwOpenaiCheck();
  assert.equal(leer.ok, false);
  assert.equal(leer.state, "missing");
  assert.equal(t.calls.length, 0, "ohne Schlüssel geht nicht einmal die Modellliste hinaus");
  assert.match(leer.message, /keinen Modellaufruf und kostet nichts/);

  t = make({speicher:{"gw.ki.keys":JSON.stringify({OPENAI_API_KEY:"sess-abcd1234"})}});
  const sitzung = await t.api.gwOpenaiCheck();
  assert.equal(sitzung.state, "error", "ein Sitzungs-Token ist kein API-Schlüssel");
  assert.equal(t.calls.length, 0);

  /* 7. Der Schlüssel bleibt in jeder Meldung maskiert, auch wenn der Anbieter ihn zurückspiegelt. */
  t = make({fetch:async () => ({ok:false, status:401, json:async () => ({
    error:{message:"Incorrect API key provided: " + KEY}})})});
  const falsch = await t.api.gwOpenaiSend({art:"chat", text:"x"});
  assert.equal(falsch.error_class, "auth");
  assert.equal(falsch.message.includes(KEY), false);
  assert.match(falsch.message, /\*\*\*/);

  console.log("openai-abnahme-b1.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
