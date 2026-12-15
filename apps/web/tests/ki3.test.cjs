// KI-Aktionen Teil 2 (#951 Gruppe 3, 1.9.4): Import, Figurenbilder und Anekdoten prüfen.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const dir = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(dir, name), "utf8");
const calls = [], files = {};
const chapters = [{id:"ch-01", title:"Ankunft", sections:[{id:"sec-01", title:"Hafen", path:"chapters/ch-01/sections/sec-01.md", status:"writing"}]}];
const ctx = {
  S: {owner:"o", repo:"r", book:{branch:"buch/x"}, cfg:{characters:[{id:"char-01", name:"Mara", path:"characters/char-01.md"}]}, readRef:"buch/x", login:"peter", files:new Map()},
  esc: String, chapters: () => chapters, charItems: () => ctx.S.cfg.characters, allSecs: () => chapters.flatMap(c => c.sections.map(s => ({c, s}))),
  cached: p => files[p] ? {text:files[p]} : null,
  front: () => ({}), msOf: t => String(t || ""),
  chkScopeNumber: id => (chapters.findIndex(c => c.id === id) + 1) || "", workOf: b => b.work_branch || "ghostwriter/" + b.branch,
  show: () => {}, loadBookData: async () => {}, loadSecFiles: async () => {}, busy: () => {}, crumbs: () => {},
  $: () => null, msgBox: () => "", window: {scrollTo(){}, jsyaml:{load: () => ({}), dump: () => "yaml"}},
  errText: e => "Fehler: " + e.message,
  getFile: async p => ({text:files[p] || ""}), listDir: async () => [],
  commit: async (fs, message, opts) => { calls.push({fs, message, opts}); },
  document: {addEventListener(){}, querySelector(){return null;}},
  GW_PORTS: {git: {dispatch: async (file, ref, inputs) => { calls.push({file, ref, inputs}); }, listDir: async () => []}, views:{}, actions:{}},
  setTimeout, clearTimeout, Date, JSON, Array, Object, String, Number, Math, Promise, Set
};
vm.runInNewContext([read("ki-web.js"), read("import-web.js"), read("figurenbild-web.js"), read("anekdoten-web.js")].join("\n") +
  "\n;this.__x = {kiImportName,kiImportStepInputs,kiImportPanel,kiFigurenPickInputs,kiFigurenStyleInputs,kiFigurenPanel,kiAnekdotenNextId,kiAnekdotenInputs,kiAnekdotenMarkers,kiAnekdotenPanel,kiView,KI,GW_PORTS};", ctx);
const X = ctx.__x;
const form = values => ({
  values,
  querySelector: sel => { const m = /^\[name="([^"]+)"\]$/.exec(sel); const k = m && m[1]; if (!k) return null; return {value:values[k] === undefined ? "" : values[k], checked:!!values[k]}; }
});
(async () => {
  assert.equal(X.kiImportName("Mein Roman.docx"), "Mein-Roman.docx");
  assert.equal(X.kiImportName("roman"), "roman.md");
  assert.match(X.kiImportStepInputs("convert", form({file:"roman.md"})).problem, /import\/original/);
  assert.deepEqual(JSON.parse(JSON.stringify(X.kiImportStepInputs("convert", form({file:"import/original/roman.md"})))), {inputs:{step:"convert", file:"import/original/roman.md", ops:"[]", writing_approval:"false", by:"", prompt_profile:"false", confirm_low_budget:"false"}});
  assert.match(X.kiImportStepInputs("edit", form({ops:"{}"})).problem, /JSON-Liste/);
  assert.deepEqual(JSON.parse(JSON.stringify(X.kiImportStepInputs("apply", form({writing_approval:"on"})).inputs)), {step:"apply", file:"", ops:"[]", writing_approval:"true", by:"peter", prompt_profile:"false", confirm_low_budget:"false"});

  assert.match(X.kiFigurenPickInputs("char-01", "bild-001", "referenz").problem, /Referenzfreigabe/);
  assert.deepEqual(JSON.parse(JSON.stringify(X.kiFigurenPickInputs("char-01", "bild-001", "gewaehlt"))), {figure:"char-01", image:"bild-001", status:"gewaehlt"});
  assert.deepEqual(JSON.parse(JSON.stringify(X.kiFigurenStyleInputs(form({medium:"comic", merkmale:"Hut, Mantel", ausschluesse:"Logo"})))), {style:{medium:"comic", merkmale:["Hut","Mantel"], ausschluesse:["Logo"]}});
  assert.match(X.kiFigurenStyleInputs(form({})).problem, /Mindestens ein Stilfeld/);

  assert.equal(X.kiAnekdotenNextId([{id:"anek-001"}, {id:"anek-007"}]), "anek-008");
  assert.deepEqual(JSON.parse(JSON.stringify(X.kiAnekdotenInputs(form({titel:"Hafen", text:"Es war kalt.", personen:"Mara: Freundin", themen:"Mut, Meer"}), "anek-008").data)), {id:"anek-008", titel:"Hafen", text:"Es war kalt.", erfasst_am:new Date().toISOString().slice(0, 10), von:"peter", personen:[{name:"Mara", rolle:"Freundin"}], themen:["Mut","Meer"]});
  assert.match(X.kiAnekdotenInputs(form({titel:"Hafen"}), "anek-008").problem, /Originaltext/);

  files["chapters/ch-01/sections/sec-01.md"] = "---\nstatus: writing\n---\n\n[PLATZHALTER-ANEKDOTE: Hafen]";
  assert.deepEqual(JSON.parse(JSON.stringify(await X.kiAnekdotenMarkers())), [{section:"sec-01", title:"Hafen", hint:"Hafen"}]);

  assert.match(await X.kiImportPanel(), /Manuskript importieren/);
  assert.match(await X.kiFigurenPanel(), /Figurenbilder/);
  assert.match(await X.kiAnekdotenPanel(), /Anekdoten/);

  for (const a of ["import.outline.open", "import.outline.start", "import.edit", "import.apply", "import.outline.apply", "figurenbild.pick", "figurenbild.stil.save", "anecdote.capture", "anecdote.show", "anecdote.plan", "anecdote.suggest"]) assert.equal(typeof X.GW_PORTS.actions[a], "function", a);
  assert.equal(X.GW_PORTS.views.ki, undefined, "keine eigene KI-Route mehr");
  console.log("ki3.test.cjs: ok");
})();
