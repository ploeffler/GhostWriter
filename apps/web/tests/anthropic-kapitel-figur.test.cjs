// Kapitelüberarbeitung und Figurengespräch (Q414 zu #1584): Vorschlag ja, Änderungspaket erst nach Bestätigung.
// Aufruf: node apps/web/tests/anthropic-kapitel-figur.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const KEY = "sk-ant-secret-123456";
const KAPITEL = "Der Regen fiel seit dem Morgen. Sie ging zum Fenster und schwieg.";

function make(over){
  over = over || {};
  const calls = {requests: [], pushed: [], prs: []};
  const stored = Object.assign({}, over.stored === undefined ? {[("gw_anthropic_key")]: KEY} : over.stored);
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, AbortController, setTimeout,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      if (over.fetch) return over.fetch(url, init, calls);
      const antwort = over.antwort || "Der Regen fiel. Sie blieb am Fenster stehen und sagte nichts.";
      return {ok:true, status:200, json: async () => ({id:"msg_1", model:"claude-haiku-5-5", stop_reason:"end_turn",
        content:[{type:"text", text:antwort}], usage:{input_tokens:20, output_tokens:12}})};
    }
  };
  ctx.GW_PORTS = {
    git: {
      async pushFiles(branch, files, message, action){ calls.pushed.push({branch, files, message, action}); },
      async createPR(o){ calls.prs.push(o); return {html_url:"https://github.com/x/y/pull/1"}; }
    }
  };
  vm.createContext(ctx);
  vm.runInContext([read("ai/provider-core-web.js"), read("ai/executor-web.js"), read("ai/anthropic-web.js"),
    read("ai/anthropic-auftraege-web.js")].join("\n") +
    "\nthis.api={GW_ANTHROPIC_SYSTEM, gwAnthropicKapitelStart, gwAnthropicPaketVorschlag, gwAnthropicPaketSchreiben," +
    " gwAnthropicFigurStart, gwAnthropicFigurWeiter, gwAnthropicFigurAntwort, gwAnthropicFigurSystem," +
    " gwExecutorMake};", ctx);
  return {ctx, calls, api: ctx.api};
}
const fertig = async (impl, id) => { for (let i = 0; i < 40; i++){ const st = await impl.status(id); if (st.state !== "running") return st; await new Promise(r => setTimeout(r, 5)); } return impl.status(id); };
const body = call => JSON.parse(call.init.body);
const plain = o => JSON.parse(JSON.stringify(o));

(async () => {
  // 1. Kapitel: eine Anfrage, der Kapiteltext geht als Zusammenhang mit, der Systemtext verlangt nur den Text
  let t = make();
  const impl = t.api.gwExecutorMake("anthropic");
  const id = await t.api.gwAnthropicKapitelStart("Glätte die Übergänge.", {abschnitt:KAPITEL, titel:"Kapitel 3"});
  await fertig(impl, id);
  const req = body(t.calls.requests[0]);
  assert.equal(req.model, "claude-haiku-5-5");
  assert.match(req.system, /ausschließlich den überarbeiteten Text/);
  assert.match(req.system, /Erfinde nichts hinzu/);
  assert.match(req.messages[0].content, /Glätte die Übergänge/);
  assert.match(req.messages[0].content, /Der Regen fiel seit dem Morgen/);
  assert.equal(t.calls.pushed.length, 0, "der Lauf allein schreibt nichts");

  // 2. Der Vorschlag: alt und neu, Pfad und Titel – noch immer nichts geschrieben
  const vorschlag = await t.api.gwAnthropicPaketVorschlag(id, {pfad:"buch/kapitel/03.md", titel:"Kapitel 3", abschnitt:KAPITEL});
  assert.deepEqual(plain({art:vorschlag.art, pfad:vorschlag.pfad, titel:vorschlag.titel}),
    {art:"kapitel", pfad:"buch/kapitel/03.md", titel:"Kapitel 3"});
  assert.equal(vorschlag.alt, KAPITEL);
  assert.match(vorschlag.neu, /Sie blieb am Fenster/);
  assert.equal(vorschlag.hinweis, "");
  assert.equal(t.calls.pushed.length, 0, "auch der Vorschlag schreibt nichts");

  // 3. Ohne Bestätigung: Klartext, kein Schreiben, kein Paket
  await assert.rejects(() => t.api.gwAnthropicPaketSchreiben(vorschlag, {branch:"arbeit"}),
    e => e.error_class === "invalid" && /erst nach deiner Bestätigung/.test(e.message));
  await assert.rejects(() => t.api.gwAnthropicPaketSchreiben(vorschlag, {branch:"arbeit", bestaetigt:"ja"}),
    e => /erst nach deiner Bestätigung/.test(e.message), "nur echtes Ja zählt");
  assert.equal(t.calls.pushed.length, 0);
  assert.equal(t.calls.prs.length, 0);

  // 4. Bestätigt, aber ohne Branch oder ohne Datei: Klartext, kein Schreiben
  await assert.rejects(() => t.api.gwAnthropicPaketSchreiben(vorschlag, {bestaetigt:true}),
    e => /Arbeits-Branch/.test(e.message));
  await assert.rejects(() => t.api.gwAnthropicPaketSchreiben(Object.assign({}, vorschlag, {pfad:""}), {bestaetigt:true, branch:"arbeit"}),
    e => /fehlt die Datei/.test(e.message));
  await assert.rejects(() => t.api.gwAnthropicPaketSchreiben(Object.assign({}, vorschlag, {neu:"  "}), {bestaetigt:true, branch:"arbeit"}),
    e => /Vorschlag ist leer/.test(e.message));
  assert.equal(t.calls.pushed.length, 0);

  // 5. Nach Bestätigung: eine Datei auf dem Arbeits-Branch und ein Paket
  const geschrieben = await t.api.gwAnthropicPaketSchreiben(vorschlag, {bestaetigt:true, branch:"arbeit", base:"main"});
  assert.equal(geschrieben.ok, true);
  assert.equal(geschrieben.branch, "arbeit");
  assert.equal(geschrieben.pfad, "buch/kapitel/03.md");
  assert.equal(geschrieben.url, "https://github.com/x/y/pull/1");
  assert.equal(t.calls.pushed.length, 1, "genau ein Schreibvorgang");
  assert.equal(t.calls.pushed[0].branch, "arbeit");
  assert.equal(t.calls.pushed[0].files.length, 1, "nur die eine Kapiteldatei");
  assert.equal(t.calls.pushed[0].files[0].path, "buch/kapitel/03.md");
  assert.match(t.calls.pushed[0].files[0].content, /Sie blieb am Fenster/);
  assert.equal(t.calls.pushed[0].action, "ai.kapitel.uebernahme");
  assert.match(t.calls.pushed[0].message, /Kapitel überarbeitet/);
  assert.equal(t.calls.prs.length, 1);
  assert.equal(t.calls.prs[0].head, "arbeit");
  assert.match(t.calls.prs[0].body, /erst mit dem Merge/);

  // 6. Vorschlag ohne Text oder gleich dem Abschnitt: Hinweis statt Aktion
  t = make({antwort:"   "});
  const leerId = await t.api.gwAnthropicKapitelStart("Kürzen.", {abschnitt:KAPITEL});
  await fertig(t.api.gwExecutorMake("anthropic"), leerId);
  const leer = await t.api.gwAnthropicPaketVorschlag(leerId, {pfad:"a.md", abschnitt:KAPITEL});
  assert.equal(leer.neu, "");
  assert.match(leer.hinweis, /keinen Text geliefert/);
  t = make({antwort:KAPITEL});
  const gleichId = await t.api.gwAnthropicKapitelStart("Prüfen.", {abschnitt:KAPITEL});
  await fertig(t.api.gwExecutorMake("anthropic"), gleichId);
  assert.match((await t.api.gwAnthropicPaketVorschlag(gleichId, {pfad:"a.md", abschnitt:KAPITEL})).hinweis, /nichts zu ändern/);

  // 7. Figurengespräch: Stimme, Verlauf, mehrere Züge – und kein Schreiben
  t = make({antwort:"Ich heiße Anna und warte seit dem Morgen."});
  const figur = t.api.gwExecutorMake("anthropic");
  const figurId = await t.api.gwAnthropicFigurStart("Wer bist du?", {figur:"Anna", rolle:"Wirtin", wissen:"nur das Dorf"});
  await fertig(figur, figurId);
  const figurReq = body(t.calls.requests[0]);
  assert.match(figurReq.system, /ersten Person/);
  assert.match(figurReq.system, /Figur: Anna \(Wirtin\)/);
  assert.match(figurReq.system, /nur das Dorf/);
  assert.deepEqual(plain(figurReq.messages), [{role:"user", content:"Wer bist du?"}]);
  const ersteAntwort = await t.api.gwAnthropicFigurAntwort(figurId, [], "Wer bist du?");
  assert.match(ersteAntwort.text, /Anna/);
  assert.deepEqual(plain(ersteAntwort.verlauf), [
    {role:"user", content:"Wer bist du?"},
    {role:"assistant", content:"Ich heiße Anna und warte seit dem Morgen."}]);

  const zweiterZug = await t.api.gwAnthropicFigurWeiter(ersteAntwort.verlauf, "Und dann?", {figur:"Anna"});
  await fertig(figur, zweiterZug);
  const zweiterReq = body(t.calls.requests[1]);
  assert.deepEqual(plain(zweiterReq.messages), [
    {role:"user", content:"Wer bist du?"},
    {role:"assistant", content:"Ich heiße Anna und warte seit dem Morgen."},
    {role:"user", content:"Und dann?"}], "die Figur kennt ihre eigenen Worte");
  const zweiteAntwort = await t.api.gwAnthropicFigurAntwort(zweiterZug, ersteAntwort.verlauf, "Und dann?");
  assert.equal(zweiteAntwort.verlauf.length, 4);
  assert.equal(t.calls.pushed.length, 0, "ein Figurengespräch schreibt nichts");
  assert.equal(t.calls.prs.length, 0);

  // 8. Leere Frage an die Figur: Klartext, keine Anfrage
  t = make();
  await assert.rejects(() => t.api.gwAnthropicFigurStart("   ", {}),
    e => /Bitte eine Frage an die Figur/.test(e.message));
  assert.equal(t.calls.requests.length, 0);

  // 11. Abgeschnittene Figurenantwort: bleibt im Verlauf, wird aber gemeldet
  t = make({fetch: async (url, init, calls) => ({ok:true, status:200, json: async () => ({id:"msg_x",
    model:"claude-haiku-5-5", stop_reason:"max_tokens",
    content:[{type:"text", text:"Ich heiße Anna und wart"}], usage:{input_tokens:20, output_tokens:12}})})});
  const halbFigur = t.api.gwExecutorMake("anthropic");
  const halbId = await t.api.gwAnthropicFigurStart("Wer bist du?", {figur:"Anna"});
  await fertig(halbFigur, halbId);
  const halbeAntwort = await t.api.gwAnthropicFigurAntwort(halbId, [], "Wer bist du?");
  assert.equal(halbeAntwort.abgeschnitten, true, "die abgeschnittene Antwort ist markiert");
  assert.match(halbeAntwort.hinweis, /abgeschnitten/, "der Hinweis sagt es im Klartext");
  assert.equal(halbeAntwort.verlauf[halbeAntwort.verlauf.length - 1].role, "assistant",
    "sie bleibt als Gesprächsbeitrag im Verlauf");
  const volleAntwort = await t.api.gwAnthropicFigurAntwort(halbId, [], "Wer bist du?");
  assert.equal(volleAntwort.verlauf.length, 2, "kein zweiter Eintrag für dieselbe Frage");

  console.log("anthropic-kapitel-figur.test.cjs: ok");
})();
