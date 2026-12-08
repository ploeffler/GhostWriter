// Figuren in der Abschnittsansicht der Web-App (#1049): sectionData() füllt CHARACTERS_ENABLED/ALL_CHARACTERS wie scripts/render_view.py,
// saveSection() schreibt die Auswahl in `characters:` des Abschnittskopfs (nur bei Änderung). Aufruf: node apps/web/tests/figuren-abschnitt.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const grab = (src, re) => { const m = re.exec(src); assert.ok(m, "nicht gefunden: " + re); return m[0]; };
const s05 = read("shared/s05-daten-vorlagen.js"), s09 = read("shared/s09-schreiben.js"), s12 = read("shared/s12-figuren.js");
const HEAD = (chars, extra) => "---\nid: sec-1\ntitle: Anfang\nstatus: draft\n" + (chars || "") + "approvals:\n  writing: true\n  section: false\n" + (extra || "") + "---\n\n## Ziel des Abschnitts\n\nZ.\n\n## Kurzbeschreibung\n\nK.\n\n## Manuskript\n\nText.\n";
function make(text, cfgChars){
  const files = {"sec.md":text}, calls = [], sec = {id:"sec-1", title:"Anfang", path:"sec.md", status:"draft"}, ch = {id:"ch-1", title:"Eins", sections:[sec]};
  const ctx = {S:{cfg:{characters:cfgChars}, secNo:"1.1", checks:[], book:{branch:"b"}, readRef:"b"}, window:{jsyaml:require(path.join(__dirname, "..", "vendor", "js-yaml.min.js"))}, console,
    allSecs: () => [{c:ch, s:sec}], chapters: () => [ch], getFile: async p => ({text:files[p], sha:"s" + files[p].length}), sha16: async () => "x",
    front: t => { const m = /^---\n([\s\S]*?)\n---\n/.exec(t); return (m && ctx.window.jsyaml.load(m[1])) || {}; }, msOf: () => "Text.", MARKER_RE: /$^/g, MK:{}, MK_LABEL:{},
    base: () => ({}), shortTitle: () => "K", part: () => "", costShown: () => "", costTip: () => "", projectOnlyCosts: () => false, tagsFor: () => [], historyFor: () => [], pick: x => x, J_FULL:0, J_HIST:0,
    staleOf: () => null, staleHint: () => "", busy(){}, workOf: () => "w", prepareWork: async () => "w", setBlock: (md, n, v) => md, setFact: md => md,
    commit: async (fs_, message, o) => { calls.push({files:fs_.map(f => f.path), action:o.action}); fs_.forEach(f => { files[f.path] = f.content; }); return {}; },
    savedMsg: w => ({kind:"ok", html:w}), failMsg: e => ({kind:"err", html:e.message}), show: () => {}, GW_PORTS:{}};
  vm.createContext(ctx);
  vm.runInContext([grab(s12, /const charItems = .*\n/), grab(s12, /function setSecChars\(text, ids\)\{[\s\S]*?\n\}\n/), grab(s05, /async function sectionData\(id\)\{[\s\S]*?\n\}\n/), grab(s09, /async function saveSection\(data\)\{[\s\S]*?\n\}\n/),
    "this.api = {sectionData, saveSection, setSecChars};"].join("\n"), ctx);
  return {ctx, files, calls};
}
const J = x => JSON.parse(JSON.stringify(x));
const CFG = [{id:"char-anna", name:"Anna"}, {id:"char-bernd", name:"Bernd"}, {id:"char-cora", name:"Cora"}];
(async () => {
  // Darstellung: alle Figuren des Buchs, die im Abschnittskopf stehenden angehakt (wie render_view.py)
  let {ctx, files, calls} = make(HEAD("characters: [char-anna, char-cora]\n"), CFG);
  let {d} = await ctx.api.sectionData("sec-1");
  assert.equal(d.CHARACTERS_ENABLED, "1");
  assert.deepEqual(J(d.ALL_CHARACTERS), [{C_ID:"char-anna", C_NAME:"Anna", C_ON:"1"}, {C_ID:"char-bernd", C_NAME:"Bernd", C_ON:""}, {C_ID:"char-cora", C_NAME:"Cora", C_ON:"1"}]);
  // Blockliste im Kopf wird ebenso gelesen
  ({ctx} = make(HEAD("characters:\n- char-bernd\n"), CFG)); ({d} = await ctx.api.sectionData("sec-1")); assert.equal(d.ALL_CHARACTERS[1].C_ON, "1");
  // Buch ohne Figuren: Block entfällt (Leertext bleibt)
  ({ctx} = make(HEAD(""), [])); ({d} = await ctx.api.sectionData("sec-1")); assert.equal(d.CHARACTERS_ENABLED, undefined); assert.equal(d.ALL_CHARACTERS, undefined);
  // Speichern ohne Änderung der Auswahl: nichts geschrieben
  ({ctx, files, calls} = make(HEAD("characters: [char-anna, char-cora]\n"), CFG)); const orig = files["sec.md"];
  await ctx.api.saveSection({section_id:"sec-1", goal:"Z.", summary:"K.", manuscript:"Text.", characters:["char-cora", "char-anna"]});
  assert.deepEqual(J(calls), [{files:[], action:"section.update"}]); assert.equal(files["sec.md"], orig);
  // Auswahl geändert: genau `characters:` im Kopf, vor approvals, sonst nichts
  ({ctx, files, calls} = make(HEAD("characters: [char-anna]\n"), CFG));
  await ctx.api.saveSection({section_id:"sec-1", goal:"Z.", summary:"K.", manuscript:"Text.", characters:["char-anna", "char-bernd"]});
  assert.deepEqual(J(calls), [{files:["sec.md"], action:"section.update"}]); assert.equal(files["sec.md"], HEAD("characters: [char-anna, char-bernd]\n"));
  // Alle abgewählt: Zeile entfällt; Blockliste wird vollständig ersetzt; unbekannte Kennungen im Kopf bleiben
  ({ctx, files, calls} = make(HEAD("characters:\n- char-anna\n- char-bernd\n"), CFG)); await ctx.api.saveSection({section_id:"sec-1", goal:"Z.", summary:"K.", manuscript:"Text.", characters:[]});
  assert.equal(files["sec.md"], HEAD(""));
  ({ctx, files, calls} = make(HEAD("characters: [char-alt, char-anna]\n"), CFG)); await ctx.api.saveSection({section_id:"sec-1", goal:"Z.", summary:"K.", manuscript:"Text.", characters:["char-cora"]});
  assert.equal(files["sec.md"], HEAD("characters: [char-alt, char-cora]\n"));
  // Ohne Figurenfeld (Buch ohne Figuren): Kopf unberührt
  ({ctx, files, calls} = make(HEAD("characters: [char-x]\n"), [])); await ctx.api.saveSection({section_id:"sec-1", goal:"Z.", summary:"K.", manuscript:"Text."}); assert.equal(files["sec.md"], HEAD("characters: [char-x]\n"));
  console.log("figuren-abschnitt.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
