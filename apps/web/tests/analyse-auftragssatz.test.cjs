// Q329 / #1389 Teil A: „Analyse starten“ schickt einen Auftragssatz über die Verbindung; die Karte zeigt
// „N Befunde in M Abschnitten“ und den Stand nach Neuladen aus dem Repository. Aufruf: node apps/web/tests/analyse-auftragssatz.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const s15 = fs.readFileSync(path.join(WEB, "..", "shared", "s15-ki-laeufe.js"), "utf8");
const ki = fs.readFileSync(path.join(WEB, "ki-web.js"), "utf8");

const chapters = [
  {id:"ch-01", title:"Ankunft", sections:[{id:"sec-01", title:"Hafen", path:"chapters/ch-01/sections/sec-01.md", status:"writing"}]},
  {id:"ch-02", title:"Abfahrt", sections:[{id:"sec-02", title:"Segel", path:"chapters/ch-02/sections/sec-02.md", status:"approved"}]}
];
/* Repository-Stand: zwei Läufe, einer mit Laufprotokoll und Vorschlagsdatei, einer nur mit Vorschlagsdatei. */
const repo = {
  "analysis/language/run-003.md": "---\nid: run-003\ntype: analysis\nkind: language\nscope: book\ncreated_at: 2026-12-16T18:00:00Z\nblocks_analysed: 403\nsuggestions: 768\ncost: 1.2\n---\n\n# Sprache-Analyse 003\n",
  "analysis/language/run-003.json": JSON.stringify({kind:"language", scope:"book", items:[{where:"1.1"},{where:"1.2"},{where:"3.1"}]}),
  "analysis/tension/run-001.json": JSON.stringify({kind:"tension", items:[{where:"2.1"},{sections:["2.1"]}]}),
  "editorial/durchsicht-2026-12-16.yml": "erstellt: 2026-12-16\n"
};
const dirs = { "analysis/language":["run-003.md", "run-003.json"], "analysis/tension":["run-001.json"], "editorial":["durchsicht-2026-12-16.yml"] };

function front(t){
  const m = /^---\n([\s\S]*?)\n---/.exec(String(t || "")), h = {};
  (m ? m[1] : "").split("\n").forEach(l => { const x = /^([\w_]+):\s*(.*)$/.exec(l); if (x) h[x[1]] = x[2]; });
  return h;
}
function make(opts){
  opts = opts || {};
  const calls = [], aiCalls = [];
  const ctx = {
    S: {owner:"o", repo:"r", book:{branch:"buch/x", title:"Der Gallische Krieg"}, cfg:{}, readRef:"buch/x"}, esc: String,
    chapters: () => chapters, allSecs: () => chapters.flatMap(c => c.sections.map(s => ({c, s}))),
    cached: () => null, front, msOf: t => String(t || "").replace(/^---\n[\s\S]*?\n---\n/, ""),
    chkScopeNumber: id => (chapters.findIndex(c => c.id === id) + 1) || "", kiSectionOptions: () => [["sec-01", "1.1 Hafen"]],
    show: () => {}, loadBookData: async () => {}, loadSecFiles: async () => {}, busy: () => {}, crumbs: () => {},
    $: () => null, msgBox: () => "", window: {scrollTo(){}}, errText: e => "Fehler: " + (e && e.message || e),
    getFile: async p => ({text:repo[p] || ""}), webResearch: async () => {}, nowIso: () => "2026-12-16T20:00:00Z",
    document: {addEventListener(){}, getElementById:() => null},
    GW_PORTS: {
      git: { dispatch: async (file, ref, inputs) => { calls.push({file, ref, inputs}); }, listDir: async dir => (dirs[dir] || []).map(n => ({name:n, path:dir + "/" + n, size:(repo[dir + "/" + n] || "").length})) },
      ai: {
        provider: () => opts.provider || "openhands",
        capabilities: () => ({progress:false, cancel:false, cost:true, summary:false}),
        start: async (prompt, o) => { aiCalls.push({prompt, inputs:(o || {}).inputs}); return "conv-" + aiCalls.length; },
        status: async () => opts.status || {state:"running", text:"Lauf läuft"},
        result: async () => ({text:opts.resultText || ""}),
        cancel: async () => ({stopped:false, text:""})
      },
      views: {}, actions:{}, afterRender: undefined
    },
    setTimeout, clearTimeout, Date, JSON, Array, Object, String, Number, Math, Promise, Set, RegExp
  };
  vm.createContext(ctx);
  vm.runInContext(s15 + "\n" + ki + "\n;this.X = {kiAnalysisPrompt,kiAnalysisInputs,kiStartAnalysis,kiAnalysisResults,kiPanel,kiRunRefresh,kiRunSummaries,kiRunCountText,kiSessionRunsHtml,kiRunJsonBlock,kiAiPath,KI,KW:null};", ctx);
  return {X:ctx.X, calls, aiCalls, ctx};
}
const form = (values, checked) => ({
  querySelector: sel => { const m = /^\[name="([^"]+)"\]$/.exec(sel); if (!m) return null; return {value:values[m[1]] === undefined ? "" : values[m[1]], checked:!!values[m[1]]}; },
  querySelectorAll: sel => /:checked/.test(sel) ? checked.map(v => ({value:v})) : []
});

(async () => {
  // 1) Auftragssatz je Formularstand
  let {X, aiCalls} = make();
  const bookOrder = X.kiAnalysisPrompt({kind:"characters", scope:"book"});
  assert.match(bookOrder, /Geh in das Buch „Der Gallische Krieg“ \(o\/r, Branch buch\/x\)/);
  assert.match(bookOrder, /Umfang „das ganze Buch“/);
  assert.match(bookOrder, /Lauf „Figuren“ \(characters\)/);
  assert.match(bookOrder, /python3 scripts\/analyze\.py \. run --kind characters --scope book/);
  assert.match(bookOrder, /analysis\/characters\//);
  assert.match(bookOrder, /Das Manuskript bleibt unverändert/);
  assert.match(bookOrder, /```json-Block mit den Schlüsseln kind, scope, blocks, findings, sections, duration_s, commit/);
  assert.match(X.kiAnalysisPrompt({kind:"language", scope:"3"}), /Umfang „Kapitel 3“/);
  assert.match(X.kiAnalysisPrompt({kind:"language", scope:"3"}), /--scope 3/);

  // Buchblick-Arten: Kapitelwahl wird nicht übernommen
  assert.equal(X.kiAnalysisInputs(form({scope:"2"}, ["style"])).inputs.scope, "book");
  assert.equal(X.kiAnalysisInputs(form({scope:"2"}, ["language"])).inputs.scope, "2");
  assert.match(X.kiAnalysisInputs(form({}, [])).problem, /mindestens eine Analyse/);

  // Eine Art je Auftrag: zwei Arten, zwei Sätze
  assert.equal(await X.kiStartAnalysis(form({scope:"2"}, ["language", "tension"])), "");
  assert.equal(aiCalls.length, 2);
  assert.deepEqual(aiCalls.map(c => c.inputs.kind), ["language", "tension"]);
  assert.match(aiCalls[0].prompt, /Lauf „Sprache“ \(language\)/);
  assert.match(aiCalls[1].prompt, /Lauf „Spannung und Tempo“ \(tension\)/);
  assert.equal(X.KI.runs.length, 2, "je Auftrag ein Lauf");
  assert.match(X.KI.msg, /über die OpenHands-Verbindung gestartet/);

  // 2) Zähler aus dem Repository: „N Befunde in M Abschnitten“
  const res = await X.kiAnalysisResults();
  const lang = res.runs.find(r => r.kind === "language"), tension = res.runs.find(r => r.kind === "tension");
  assert.equal(lang.label, "Sprache"); assert.equal(lang.findings, 768); assert.equal(lang.sections, 3);
  assert.equal(lang.name, "run-003"); assert.equal(lang.scope, "book");
  assert.equal(tension.findings, 2, "ohne Laufprotokoll zählen die Vorschläge");
  assert.equal(tension.sections, 1);
  assert.equal(X.kiRunCountText(lang), "768 Befunde in 3 Abschnitten");
  assert.equal(X.kiRunCountText({findings:1, sections:1}), "1 Befund in 1 Abschnitt");
  assert.equal(res.review, "editorial/durchsicht-2026-12-16.yml");

  const html = await X.kiPanel();
  assert.match(html, /768 Befunde in 3 Abschnitten/);
  assert.match(html, /2 Befunde in 1 Abschnitt/);
  assert.match(html, /data-act="review" data-f="editorial\/durchsicht-2026-12-16.yml"/);
  assert.match(html, /run-003/);
  assert.match(html, /Der Zähler kommt aus dem neuesten Lauf im Repository/);

  // 3) Stand nach Neuladen: frische Sitzung, keine Gesprächsdaten – dieselben Zähler
  const reloaded = make();
  assert.equal(reloaded.X.KI.runs.length, 0, "nach dem Neuladen ist nichts aus dem Gespräch da");
  const html2 = await reloaded.X.kiPanel();
  assert.match(html2, /768 Befunde in 3 Abschnitten/);
  assert.doesNotMatch(html2, /Gestartete Läufe/);

  // 4) Zähler aus der JSON-Meldung des Laufs, Rückfall auf das Repository
  const block = "Fertig.\n```json\n{\"kind\":\"language\",\"findings\":5,\"sections\":2}\n```\n";
  assert.deepEqual(JSON.parse(JSON.stringify(X.kiRunJsonBlock(block))), {kind:"language", findings:5, sections:2});
  assert.equal(X.kiRunJsonBlock("```json\n{kaputt\n```\n```json\n{\"findings\":4}\n```").findings, 4, "ein kaputter Block wird übersprungen");
  assert.equal(X.kiRunJsonBlock("```json\n{\"findings\":4,\"sections\":2}\n```\n```json\n{\"findings\":9}\n```").findings, 9, "der letzte Block zählt");
  assert.equal(X.kiRunJsonBlock("keine Meldung"), null);
  assert.equal(X.kiRunJsonBlock("```json\n[1,2]\n```"), null, "Listen sind keine Meldung");

  const withResult = make({resultText:block, status:{state:"done", text:"Lauf beendet"}});
  await withResult.X.kiStartAnalysis(form({scope:"book"}, ["language"]));
  await withResult.X.kiRunRefresh();
  const session = withResult.X.kiSessionRunsHtml();
  assert.match(session, /5 Befunde in 2 Abschnitten \(Meldung des Laufs\)/);
  assert.match(session, /Lauf beendet/);
  assert.match(session, /data-act="ki-run-refresh"/);
  const noJson = make({resultText:"Fertig, ohne Meldung.", status:{state:"done", text:"Lauf beendet"}});
  await noJson.X.kiStartAnalysis(form({scope:"book"}, ["language"]));
  await noJson.X.kiRunRefresh();
  assert.match(noJson.X.kiSessionRunsHtml(), /Zähler kommt aus dem Repository/, "ohne JSON zählt das Repository");

  // 5) Rückfall ohne Verbindung: die Action mit Hinweis auf den fehlenden Schlüssel
  const action = make({provider:"action"});
  assert.equal(action.X.kiAiPath(), "action");
  assert.match(await action.X.kiPanel(), /ANTHROPIC_API_KEY<\/code> oder <code>OPENAI_API_KEY<\/code> als Repository-Secret/);
  assert.equal(await action.X.kiStartAnalysis(form({scope:"book"}, ["language"])), "");
  assert.equal(action.aiCalls.length, 1, "der Satz geht an denselben Anschluss; dort entscheidet der Weg");
  assert.match(action.X.KI.msg, /über die GitHub-Action gestartet/);
  assert.match(action.X.KI.msg, /ANTHROPIC_API_KEY oder OPENAI_API_KEY/);

  console.log("analyse-auftragssatz.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
