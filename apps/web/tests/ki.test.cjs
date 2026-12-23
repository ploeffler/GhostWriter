// KI-Aktionen der Web-App (#951 Gruppe 3, 1.9.2): Eingaben prüfen, richtige Actions starten. Aufruf: node apps/web/tests/ki.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "ki-web.js"), "utf8");
const calls = [], chapters = [
  {id:"ch-01", title:"Ankunft", sections:[{id:"sec-01", title:"Hafen", path:"chapters/ch-01/sections/sec-01.md", status:"writing"}, {id:"sec-02", title:"Sturm", path:"chapters/ch-01/sections/sec-02.md", status:"planned"}]},
  {id:"ch-02", title:"Abfahrt", sections:[{id:"sec-03", title:"Segel", path:"chapters/ch-02/sections/sec-03.md", status:"approved"}]}
];
const files = {
  "chapters/ch-01/sections/sec-01.md":"---\nstatus: writing\n---\n\nText.",
  "chapters/ch-01/sections/sec-02.md":"---\nstatus: planned\n---\n\nNoch nicht begonnen.",
  "chapters/ch-02/sections/sec-03.md":"---\nstatus: approved\n---\n\nFertig."
};
const bodyEl = {dataset:{}, innerHTML:"", querySelector:() => ({scrollIntoView(){}})};
const accEl = {open:false, dataset:{}, addEventListener(){}};
const ctx = {
  S: {owner:"o", repo:"r", book:{branch:"buch/x"}, cfg:{}, readRef:"buch/x"}, esc: String, chapters: () => chapters,
  allSecs: () => chapters.flatMap(c => c.sections.map(s => ({c, s}))),
  cached: p => files[p] ? {text:files[p]} : null,
  front: t => { const m = /^---\n([\s\S]*?)\n---/.exec(t || ""); const h = {}; (m ? m[1] : "").split("\n").forEach(l => { const x = /^(\w+):\s*(.*)$/.exec(l); if (x) h[x[1]] = x[2]; }); return h; },
  msOf: t => String(t || "").replace(/^---\n[\s\S]*?\n---\n/, ""),
  chkScopeNumber: id => (chapters.findIndex(c => c.id === id) + 1) || "",
  show: () => {}, loadBookData: async () => {}, loadSecFiles: async () => {}, busy: () => {}, crumbs: () => {},
  $: () => null, msgBox: () => "", window: {scrollTo(){}}, errText: e => "Fehler: " + e.message,
  getFile: async () => ({text:""}), webResearch: async () => {}, nowIso: () => "2026-12-16T20:00:00Z",
  document: {addEventListener(){}, getElementById:id => id === "gw-ki-body" ? bodyEl : id === "gw-ki-acc" ? accEl : null},
  GW_PORTS: {git: {dispatch: async (file, ref, inputs) => { calls.push({file, ref, inputs}); }, listDir: async () => []},
    ai: {provider:() => "openhands", start: async (prompt, opts) => { calls.push({file:"analyse.yml", ref:"buch/x", prompt, inputs:(opts || {}).inputs}); return "conv-" + calls.length; }, status: async () => ({state:"running", text:"Lauf läuft"}), result: async () => ({text:""})}, views:{}, actions:{}},
  setTimeout, clearTimeout, Date, JSON, Array, Object, String, Number, Math, Promise, Set
};
vm.runInNewContext(src + "\n;this.__x = {kiAnalysisInputs,kiResearchInputs,kiRevisionInputs,kiRevisionIssues,kiStartAnalysis,kiStartResearch,kiStartRevision,kiView,GW_PORTS,KI};", ctx);
const X = ctx.__x;
const form = (values, checked) => ({
  values, checked,
  querySelector: sel => {
    const m = /^\[name="([^"]+)"\]$/.exec(sel); const k = m && m[1];
    if (!k) return null;
    if (sel.includes(":checked")) return checked.includes(k) ? {checked:true, value:k} : null;
    return {value:values[k] === undefined ? "" : values[k], checked:!!values[k]};
  },
  querySelectorAll: sel => /:checked/.test(sel) ? checked.map(v => ({value:v})) : []
});
(async () => {
  // Arten mit Buchblick laufen immer über das ganze Buch (#1389)
  assert.deepEqual(JSON.parse(JSON.stringify(X.kiAnalysisInputs(form({scope:"2"}, ["characters", "style"])))), {inputs:{kind:"characters,style", scope:"book", prompt_profile:"false", confirm_low_budget:"false"}});
  assert.deepEqual(JSON.parse(JSON.stringify(X.kiAnalysisInputs(form({scope:"2"}, ["language"])))), {inputs:{kind:"language", scope:"2", prompt_profile:"false", confirm_low_budget:"false"}});
  assert.match(X.kiAnalysisInputs(form({scope:"book"}, [])).problem, /mindestens eine Analyse/);
  assert.equal(await X.kiStartAnalysis(form({scope:"book", prompt_profile:"on", confirm_low_budget:"on"}, ["summaries"])), "");
  assert.equal(calls[0].inputs.kind, "summaries");
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].inputs)), {kind:"summaries", scope:"book", prompt_profile:"true", confirm_low_budget:"true"});
  assert.match(calls[0].prompt, /Geh in das Buch „r“ \(o\/r, Branch buch\/x\)/);
  assert.match(calls[0].prompt, /Umfang „das ganze Buch“/);
  assert.match(calls[0].prompt, /Lauf „Kurzbeschreibungen“ \(summaries\)/);
  assert.match(calls[0].prompt, /scripts\/analyze\.py \. run --kind summaries --scope book/);
  assert.match(calls[0].prompt, /```json-Block mit den Schlüsseln kind, scope, blocks, findings, sections, duration_s, commit/);
  assert.equal(X.KI.runs.length, 1, "ein Lauf je Art");
  // zwei Arten: zwei Aufträge, je ein Satz (#1389)
  assert.equal(await X.kiStartAnalysis(form({scope:"2"}, ["language", "tension"])), "");
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.slice(1).map(c => c.inputs.kind), ["language", "tension"]);
  assert.match(calls[1].prompt, /Umfang „Kapitel 2“/);
  assert.equal(X.KI.runs.length, 3);

  assert.deepEqual(JSON.parse(JSON.stringify(X.kiResearchInputs(form({section:"sec-01", question:" Was ist ein Hafen? ", provider:"openai", model:"gpt-x"})))), {inputs:{section:"sec-01", question:"Was ist ein Hafen?", provider:"openai", model:"gpt-x", weg:"connector", verbindung:"", confirm_low_budget:"false"}});
  assert.match(X.kiResearchInputs(form({})).problem, /Abschnitt/);
  assert.equal(await X.kiStartResearch(form({section:"sec-01", provider:"anthropic"})), "");
  assert.deepEqual(JSON.parse(JSON.stringify(calls[calls.length - 1])), {file:"research.yml", ref:"buch/x", inputs:{section:"sec-01", question:"", provider:"anthropic", model:"", confirm_low_budget:"false"}});

  // Weg „Connector“: die Form nutzt den Connector der gewählten Verbindung; Treffer sind Hinweise (#1717)
  ctx.kiAccessList = () => [{id:"anthropic", name:"Claude (Anthropic)", enabled:true, model:"claude-x"}];
  let gesehen = null;
  ctx.connectorRechercheLauf = async (row, frage) => {
    gesehen = {row, frage};
    return {ok:true, herkunft:"Connector", connector:"tavily", frage,
      treffer:[{titel:"Seite A", url:"https://example.org/a", auszug:"Auszug A"}],
      volltexte:[{url:"https://example.org/a", titel:"Seite A", text:"Volltext A"}], protokoll:[], hinweis:""};
  };
  assert.equal(await X.kiStartResearch(form({section:"sec-01", weg:"connector", verbindung:"anthropic"})), "");
  assert.equal(gesehen.row.id, "anthropic", "die gewählte Verbindung geht an den Connector-Lauf");
  assert.equal(gesehen.frage, "Hafen", "ohne Frage gilt der Titel des Abschnitts");
  assert.equal(X.KI.recherche.connector, "tavily");
  assert.equal(X.KI.recherche.treffer.length, 1);
  assert.equal(X.KI.recherche.einheit.abschnitt, "sec-01");
  assert.match(X.KI.msg, /Treffer allein sind nur Hinweise/);

  const issues = X.kiRevisionIssues(chapters[0]);
  assert.equal(issues.length, 2); assert.match(issues[0], /Status „planned“/); assert.match(issues[1], /Manuskript fehlt/);
  assert.deepEqual(JSON.parse(JSON.stringify(X.kiRevisionIssues(chapters[1]))), []);
  assert.match(X.kiRevisionInputs(form({chapter:"x"})).problem, /Kapitel/);
  assert.deepEqual(JSON.parse(JSON.stringify(X.kiRevisionInputs(form({chapter:"2"})))), {inputs:{review:"2"}});
  assert.equal(await X.kiStartRevision(form({chapter:"2"})), "");
  assert.deepEqual(JSON.parse(JSON.stringify(calls[calls.length - 1])), {file:"analyse.yml", ref:"buch/x", inputs:{review:"2"}});

  for (const a of ["analysis.open", "analysis.start", "chapter.research.open", "chapter.research.start", "chapter.revision.start"]) assert.equal(typeof X.GW_PORTS.actions[a], "function", a);
  assert.equal(X.GW_PORTS.views.ki, undefined, "keine eigene KI-Route mehr");
  const inline = await X.kiView();
  assert.match(inline, /data-gw-ki-panel/);
  assert.doesNotMatch(inline, /data-act="ki-back"/);
  assert.match(inline, /Analyse starten/);
  assert.equal(accEl.open, true, "das Akkordeon wird geöffnet");
  assert.equal(bodyEl.dataset.kiLoaded, "1");
  await X.GW_PORTS.actions["chapter.research.open"]({section_id:"sec-01"});
  assert.equal(X.KI.tab, "research"); assert.match(bodyEl.innerHTML, /Recherche starten/);
  await X.GW_PORTS.actions["chapter.revision.start"]({chapter_id:"ch-01"});
  assert.equal(X.KI.tab, "revision"); assert.match(bodyEl.innerHTML, /Kapitelüberarbeitung vorbereiten/);
  console.log("ki.test.cjs: ok");
})();
