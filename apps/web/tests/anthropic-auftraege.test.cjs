// Auftragsanbindung für Anthropic (#1584, Q413): Chat, Recherche und Analyse eines Abschnitts.
// Netz und Schlüsselspeicher sind gestellt, alles andere ist der echte Code aus ai/ (A1, A2, Rahmen).
// Aufruf: node apps/web/tests/anthropic-auftraege.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const KEY = "sk-ant-auftrag-123456789";

function make(over){
  over = over || {};
  const calls = {requests: []};
  const stored = Object.assign({}, over.stored || {gw_anthropic_key: KEY});
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, AbortController, setTimeout,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      if (over.fetch) return over.fetch(url, init, calls);
      return {ok:true, status:200, json: async () => ({id:"msg_1", model:"claude-haiku-5-5", stop_reason:"end_turn",
        content:[{type:"text", text:"Antwort aus dem Modell"}], usage:{input_tokens:120, output_tokens:45}})};
    }
  };
  vm.createContext(ctx);
  vm.runInContext(read("ai/provider-core-web.js") + "\n" + read("ai/executor-web.js") + "\n" +
    read("ai/anthropic-web.js") + "\n" + read("merge3.js") + "\n" + read("ai/anthropic-auftraege-web.js") +
    "\nthis.api={GW_ANTHROPIC_SYSTEM, gwAnthropicAufgabe, gwAnthropicKontext, gwAnthropicAuftragStart," +
    " gwExecutorMake, gwExecutorWrap, GW_EXECUTORS, gwAnthropicKapitelStart, gwAnthropicPaketVorschlag," +
    " gwAnthropicPaketSchreiben, gwAnthropicFigurVerlauf, gwAnthropicVerlaufKuerzen};", ctx);
  return {ctx, calls, api: ctx.api, body: i => JSON.parse(calls.requests[i].init.body)};
}
const plain = v => JSON.parse(JSON.stringify(v));
const wait = () => new Promise(r => setTimeout(r, 20));
/* Status abwarten: der Lauf ist eine Anfrage, also nach kurzer Zeit fertig oder rot. */
async function fertig(impl, id){
  for (let i = 0; i < 50; i++){ const st = await impl.status(id); if (st.state !== "running") return st; await wait(); }
  return impl.status(id);
}

(async () => {
  // 1. Chat: Frage geht als Auftrag hinaus, Systemtext gehört zur Art
  let t = make();
  const weg = t.api.gwExecutorMake("anthropic");
  let id = await t.api.gwAnthropicAuftragStart("Wie klingt der Einstieg zu erklärend?", {});
  let st = await fertig(weg, id);
  assert.equal(st.state, "done", "Chat endet sauber: " + st.text);
  let b = t.body(0);
  assert.equal(t.calls.requests[0].url, "https://api.anthropic.com/v1/messages");
  assert.equal(b.messages[0].content, "Wie klingt der Einstieg zu erklärend?");
  assert.equal(b.system, t.api.GW_ANTHROPIC_SYSTEM.chat);
  assert.equal(b.model, "claude-haiku-5-5", "Modell kommt aus GW_AI_DEFAULT_MODELS");
  assert.equal((await weg.result(id)).text, "Antwort aus dem Modell");

  // 2. Recherche: eigener Systemtext mit Quellenpflicht
  t = make();
  id = await t.api.gwAnthropicAuftragStart("Welche Quellen belegen den Salzhunger der Lagune?", {art:"recherche"});
  await fertig(t.api.gwExecutorMake("anthropic"), id);
  b = t.body(0);
  assert.equal(b.system, t.api.GW_ANTHROPIC_SYSTEM.recherche);
  assert.match(b.system, /Quelle/);
  assert.match(b.messages[0].content, /^Welche Quellen/);

  // 3. Analyse: Abschnitt und Titel gehen als Zusammenhang mit
  t = make();
  id = await t.api.gwAnthropicAuftragStart("Wo stockt der Abschnitt?", {art:"analyse", titel:"Hafen bei Nacht",
    abschnitt:"Der Kran stand still.\n\nDann kam der Regen."});
  await fertig(t.api.gwExecutorMake("anthropic"), id);
  b = t.body(0);
  assert.equal(b.system, t.api.GW_ANTHROPIC_SYSTEM.analyse);
  assert.match(b.messages[0].content, /Wo stockt der Abschnitt\?/);
  assert.match(b.messages[0].content, /Abschnitt „Hafen bei Nacht“:/);
  assert.match(b.messages[0].content, /Der Kran stand still\./);

  // 4. Analyse ohne Frage: der Abschnitt allein ist der Auftrag
  assert.equal(t.api.gwAnthropicAufgabe("", {art:"analyse", abschnitt:"Nur der Abschnitt."}).text,
    "Abschnitt:\nNur der Abschnitt.");
  // 5. Ohne Frage und ohne Abschnitt: kein Auftrag, keine Anfrage
  await assert.rejects(() => t.api.gwAnthropicAuftragStart("   ", {}),
    e => /Bitte den Auftrag eintragen/.test(e.message), "leerer Auftrag wird abgelehnt");
  assert.equal(t.calls.requests.length, 1, "nur die Anfrage aus Fall 3 ging hinaus");

  // 6. Unbekannte Art: Klartext, keine Anfrage
  t = make();
  await assert.rejects(() => t.api.gwAnthropicAuftragStart("Das ganze Buch umbauen", {art:"buchweit"}),
    e => e.error_class === "capability_missing" && /OpenHands/.test(e.message), "Kapitel meldet die Grenze");
  assert.equal(t.calls.requests.length, 0, "keine Anfrage für eine nicht angebundene Art");

  // 7. Fehler 429: Klartext im Lauf, kein Schlüssel in der Meldung
  t = make({fetch: async () => ({ok:false, status:429, json: async () => ({error:{message:"rate limited for " + KEY}})})});
  id = await t.api.gwAnthropicAuftragStart("Frage", {});
  st = await fertig(t.api.gwExecutorMake("anthropic"), id);
  assert.equal(st.state, "err");
  assert.match(st.text, /bremst gerade/);
  assert.equal(st.text.includes(KEY), false, "der Schlüssel steht nicht in der Meldung");

  // 8. Ohne Schlüssel: Klartext vor dem Start, keine Anfrage
  t = make({stored:{}});
  await assert.rejects(() => t.api.gwAnthropicAuftragStart("Frage", {}),
    e => /fehlt der Anthropic-Schlüssel/.test(e.message) && /Gestartet wurde nichts/.test(e.message),
    "fehlender Schlüssel kommt vor dem Start");
  assert.equal(t.calls.requests.length, 0);

  // 9. Der Abschnitt allein bleibt Kontext: ohne Titel kein „“ im Text
  assert.equal(t.api.gwAnthropicKontext({abschnitt:"Nur Text."}), "Abschnitt:\nNur Text.");
  assert.equal(t.api.gwAnthropicKontext({}), "");

  // 10. Figur über den allgemeinen Weg: Name, Rolle und Wissen stehen im Systemtext
  const figur = t.api.gwAnthropicAufgabe("Wer bist du?", {art:"figur", figur:"Mira", rolle:"Wirtin",
    wissen:"Sie kennt den Hafen und den alten Kran."});
  assert.equal(figur.art, "figur");
  assert.match(figur.system, /Mira \(Wirtin\)/, "Name und Rolle der Figur stehen im Systemtext");
  assert.match(figur.system, /alten Kran/, "das Wissen der Figur geht mit");
  assert.equal(t.api.gwAnthropicAufgabe("Wer bist du?", {art:"figur"}).system,
    t.api.GW_ANTHROPIC_SYSTEM.figur, "ohne Angaben bleibt der allgemeine Figurentext");

  // 11. Abgeschnittene Antwort: kein Vorschlag, nichts wird geschrieben
  const abgeschnitten = async () => ({ok:true, status:200, json: async () => ({id:"msg_2",
    model:"claude-haiku-5-5", stop_reason:"max_tokens",
    content:[{type:"text", text:"Der Kran stand still und dann"}], usage:{}})});
  t = make({fetch: abgeschnitten});
  const kapitelId = await t.api.gwAnthropicKapitelStart("Glätte die Übergänge.", {abschnitt:"Der Kran stand still."});
  await fertig(t.api.gwExecutorMake("anthropic"), kapitelId);
  const vorschlag = await t.api.gwAnthropicPaketVorschlag(kapitelId, {abschnitt:"Der Kran stand still.", pfad:"buch/kapitel-3.md"});
  assert.equal(vorschlag.abgeschnitten, true, "die Ausgabegrenze wird erkannt");
  assert.match(vorschlag.hinweis, /abgeschnitten/, "der Hinweis sagt es im Klartext");
  await assert.rejects(() => t.api.gwAnthropicPaketSchreiben(vorschlag, {bestaetigt:true, branch:"arbeit/3"}),
    e => /abgeschnitten/.test(e.message), "ein halbes Kapitel wird nicht geschrieben");

  // 12. Veralteter Vorschlag: die Datei auf dem Branch ist inzwischen anders -> nichts wird geschrieben
  const ALT = "Der Regen fiel. Sie ging zum Fenster.";
  const vorschlagAlt = {art:"kapitel", pfad:"buch/kapitel-3.md", titel:"Kapitel 3", alt:ALT,
    neu:ALT + " Dann schwieg sie.", abgeschnitten:false};
  const gitCalls = [];
  const gitMit = text => ({async getFile(pfad, branch){ gitCalls.push({pfad, branch}); return text === null ? null : {text}; },
    async pushFiles(branch, files, message, action){ gitCalls.push({branch, files, message, action}); }});
  t = make();
  t.ctx.GW_PORTS = {git: gitMit(ALT + " Und dann kam der Sturm.")};
  await assert.rejects(() => t.api.gwAnthropicPaketSchreiben(vorschlagAlt, {bestaetigt:true, branch:"arbeit/3"}),
    e => /hat sich seit dem Vorschlag geändert/.test(e.message), "geänderter Abschnitt wird nicht überschrieben");
  assert.equal(gitCalls.filter(c => c.files).length, 0, "kein Schreibaufruf bei geändertem Abschnitt");

  // 13. Unveränderter Abschnitt: der Vorschlag darf geschrieben werden
  gitCalls.length = 0;
  t.ctx.GW_PORTS = {git: gitMit(ALT)};
  await t.api.gwAnthropicPaketSchreiben(vorschlagAlt, {bestaetigt:true, branch:"arbeit/3"});
  assert.equal(gitCalls.filter(c => c.files).length, 1, "bei unverändertem Abschnitt wird geschrieben");

  // 14. Neue Datei auf dem Branch (noch nicht vorhanden): der Vorschlag darf geschrieben werden
  gitCalls.length = 0;
  t.ctx.GW_PORTS = {git: gitMit(null)};
  await t.api.gwAnthropicPaketSchreiben(vorschlagAlt, {bestaetigt:true, branch:"arbeit/3"});
  assert.equal(gitCalls.filter(c => c.files).length, 1, "eine neue Datei wird angelegt");

  // 15. Anschluss ohne Lesen (nur Schreiben): wie bisher, keine Verweigerung
  gitCalls.length = 0;
  t.ctx.GW_PORTS = {git: {async pushFiles(branch, files, message, action){ gitCalls.push({branch, files}); }}};
  await t.api.gwAnthropicPaketSchreiben(vorschlagAlt, {bestaetigt:true, branch:"arbeit/3"});
  assert.equal(gitCalls.length, 1, "ohne Lesefunktion bleibt es beim Schreiben");

  // 16. Nach einer erfolglosen Antwort: keine zwei Fragen hintereinander (Anthropic verlangt Abwechslung)
  const verlaufOffen = [{role:"user", content:"Wer bist du?"}];
  const zug = t.api.gwAnthropicFigurVerlauf(verlaufOffen, "Und dann?");
  assert.equal(zug.length, 1, "die neue Frage hängt an der offenen an");
  assert.equal(zug[0].role, "user");
  assert.match(zug[0].content, /Wer bist du\?\n\nUnd dann\?/);
  assert.equal(t.api.gwAnthropicFigurVerlauf(verlaufOffen, "").length, 1, "ohne Frage bleibt der Verlauf");
  const zug2 = t.api.gwAnthropicFigurVerlauf([{role:"user", content:"A"}, {role:"assistant", content:"B"}], "C");
  assert.deepEqual(zug2.map(z => z.role), ["user", "assistant", "user"], "nach einer Antwort kommt eine neue Frage");

  // 17. Langer Verlauf: die Anfrage nimmt nur den jüngsten Teil und beginnt mit einer Frage
  const langerVerlauf = [];
  for (let i = 0; i < 20; i++){
    langerVerlauf.push({role:"user", content:"Frage " + i});
    langerVerlauf.push({role:"assistant", content:"Antwort " + i});
  }
  const gekuerzt = t.api.gwAnthropicVerlaufKuerzen(langerVerlauf, {});
  assert.equal(gekuerzt.length, 12, "höchstens zwölf Nachrichten gehen hinaus");
  assert.equal(gekuerzt[0].role, "user", "die erste Nachricht ist eine Frage");
  assert.equal(gekuerzt[gekuerzt.length - 1].content, "Antwort 19", "der jüngste Teil bleibt");
  const eng = t.api.gwAnthropicVerlaufKuerzen(langerVerlauf, {maxNachrichten:3});
  assert.ok(eng.length <= 3 && eng[0].role === "user", "die Grenze ist einstellbar und beginnt mit einer Frage");
  const kurz = t.api.gwAnthropicVerlaufKuerzen([{role:"user", content:"A"}, {role:"assistant", content:"B"}], {});
  assert.equal(kurz.length, 2, "ein kurzer Verlauf bleibt vollständig");

  // 18. Zwischenzeitliche Änderung an anderer Stelle: Vorschlag und Arbeit werden zusammengeführt
  const BASIS = "Der Regen fiel.\n\nDer Kran stand still.\n\nSie ging zum Fenster.";
  const AUTOR = "Der Regen fiel.\n\nDer Kran stand still.\n\nSie ging zum Fenster und blieb dort stehen.";
  const MODELL = "Der Regen fiel ununterbrochen.\n\nDer Kran stand still.\n\nSie ging zum Fenster.";
  const geschrieben = [];
  t.ctx.GW_PORTS = {git: {async getFile(){ return {text:AUTOR}; },
    async pushFiles(branch, files){ geschrieben.push({branch, files}); }}};
  await t.api.gwAnthropicPaketSchreiben({art:"kapitel", pfad:"buch/kapitel-3.md", alt:BASIS, neu:MODELL,
    abgeschnitten:false}, {bestaetigt:true, branch:"arbeit/3"});
  assert.equal(geschrieben.length, 1, "bei Änderung an anderer Stelle wird geschrieben");
  assert.equal(geschrieben[0].files[0].content,
    "Der Regen fiel ununterbrochen.\n\nDer Kran stand still.\n\nSie ging zum Fenster und blieb dort stehen.",
    "beide Änderungen stehen im Text");

  // 19. Zu langer Abschnitt: Klartext statt Fehler des Anschlusses, keine Anfrage
  const zuLang = "x".repeat(24001);
  assert.throws(() => t.api.gwAnthropicAufgabe("Frage", {art:"analyse", abschnitt:zuLang}),
    e => /zu lang für eine Anfrage/.test(e.message) && /24001/.test(e.message), "die Meldung nennt Umfang und Grenze");
  const gerade = t.api.gwAnthropicAufgabe("Frage", {art:"analyse", abschnitt:"x".repeat(24000)});
  assert.ok(gerade.text.length > 24000, "genau an der Grenze geht es noch");

  console.log("anthropic-auftraege.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
