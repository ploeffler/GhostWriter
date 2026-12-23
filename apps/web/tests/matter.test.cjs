// Vor- und Nachspann in der Web-App (#951, view.matter). Aufruf: node apps/web/tests/matter.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const GLOS = "---\nid: mat-glossar\nstatus: draft\napprovals:\n  writing: true\n  section: false\n---\n\n## Ziel\n\n<Platzhalter>\n\n## Manuskript\n\nEinleitung.\n\n- **Zebra**: Gestreift\n  und schnell\n- Ärger: Streit\n- Apfel: Obst\n[QUELLE PRÜFEN: Apfel]\n";
const FORE = "---\nid: mat-vorwort\nstatus: approved\nbyline: Dr. X\nplace_date: Wien, 1.1.2027\nstale:\n  since: 2026-12-01\n  reason: Kapitel geändert\napprovals:\n  writing: false\n  section: true\n---\n\n## Ziel\n\nEin Vorwort.\n\n## Manuskript\n\nNoch nicht begonnen.\n";
const FILES = {"matter/glossar.md":GLOS, "matter/vorwort.md":FORE};
function make(cfg, opts){
  const calls = [], ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, sec:null, chap:null, cfg}, window:{}, esc:String, shortTitle: () => "Kurz", crumbs(){}, busy(){}, errText: e => e.message,
    getFile: async p => { if (!(p in FILES)) throw {message:"nf"}; return {text:FILES[p]}; },
    EMPTY_MS:["", "Noch nicht begonnen.", "Offen."], MARKER_RE:/\[(PLATZHALTER-ANEKDOTE|QUELLE PRÜFEN|MEDIZIN PRÜFEN|RECHT PRÜFEN|KONTINUITÄT PRÜFEN)(?::\s*([^\]]*))?\]/g,
    MK:{"QUELLE PRÜFEN":"quelle"}, MK_LABEL:{quelle:"Quelle prüfen"}, staleOf: t => { const s = ctx.front(t).stale; return s ? {since:"2026-12-01", reason:s.reason} : null; }, staleHint: s => `Als veraltet markiert seit ${s.since}: ${s.reason}`,
    front: t => { const m = /^---\n([\s\S]*?)\n---/.exec(t); return m ? ctx.window.jsyaml.load(m[1]) : {}; },
    msOf: t => { const k = "\n## Manuskript\n", i = t.indexOf(k); return i < 0 ? "" : t.slice(i + k.length).trim(); },
    widget: (n, d) => calls.push({n, d}), show: (v, a) => calls.push({show:v, a}), GW_PORTS:{}, console,
    serKnown: async () => (opts && opts.series) || [], serYaml: async () => (opts && opts.seriesGlossary) || null};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("web/matter-web.js") + "\n" + read("web/matter-glossar-web.js") + "\nthis.api = {matterListData, matterPartData, matterView, matterFind, glossaryEntries};", ctx);
  return {ctx, calls};
}
(async () => {
  const cfg = {structure:{front_matter:[{id:"mat-vorwort", kind:"foreword", title:"Vorwort", path:"matter/vorwort.md"}], back_matter:[{id:"mat-glossar", kind:"glossary", title:"Glossar", path:"matter/glossar.md"}]}};
  const {ctx, calls} = make(cfg);
  // Liste: alle sieben Arten in Buchreihenfolge, vorhandene mit ID und Status, fehlende ohne
  const l = await ctx.api.matterListData(); assert.equal(l.PARTS.map(p => p.PART_KIND).join(), "dedication,foreword,prologue,epilogue,afterword,glossary,acknowledgments");
  const fw = l.PARTS[1], gl = l.PARTS[5], ded = l.PARTS[0];
  assert.equal(fw.PART_ID, "mat-vorwort"); assert.equal(fw.PART_STATUS, "approved"); assert.match(fw.PART_TITLE, /Vorwort ⚠ veraltet/); assert.equal(fw.PART_AREA, "front"); assert.equal(gl.PART_STATUS, "draft"); assert.equal(gl.PART_AREA, "back");
  assert.equal(ded.PART_ID, ""); assert.equal(ded.PART_STATUS, ""); assert.equal(ded.PART_TITLE, "Widmung"); assert.match(ded.PART_HINT, /Titelei/);
  // Vorwort: unterzeichnet, Ziel, leeres Manuskript, Veraltet-Vermerk, keine Schreibfreigabe
  const f = await ctx.api.matterPartData(cfg.structure.front_matter[0]);
  assert.equal(f.MATTER_KIND, "foreword"); assert.equal(f.MATTER_AREA_TEXT, "Vorspann"); assert.equal(f.MATTER_GOAL, "Ein Vorwort."); assert.equal(f.MATTER_MANUSCRIPT, ""); assert.equal(f.SIGNED, "1"); assert.equal(f.BYLINE, "Dr. X");
  assert.equal(f.PLACE_DATE, "Wien, 1.1.2027"); assert.equal(f.APPROVAL_WRITING, "false"); assert.equal(f.APPROVAL_SECTION, "true"); assert.equal(f.GHOSTWRITING, "1"); assert.equal(f.RESEARCH, "1"); assert.equal(f.GLOSSARY, "");
  assert.match(f.STALE_TEXT, /seit 2026-12-01: Kapitel geändert/); assert.equal(f.STALE_NONE, ""); assert.equal(f.MARKER_COUNT_TEXT, "keine offenen Marker");
  // Glossar: Einleitung, Einträge nach DIN 5007-1 (Ärger bei A), Folgezeile gehört zur Erklärung, Platzhalter-Ziel leer, Marker
  const g = await ctx.api.matterPartData(cfg.structure.back_matter[0]);
  assert.equal(g.GLOSSARY, "1"); assert.equal(g.GLOSSARY_INTRO, "Einleitung.\n\n[QUELLE PRÜFEN: Apfel]", "wie glossary_entries() in Python: Zeilen ohne Listenform zählen zur Einleitung"); assert.equal(g.MATTER_MANUSCRIPT, ""); assert.equal(g.MATTER_GOAL, ""); assert.equal(g.MATTER_AREA_TEXT, "Nachspann");
  assert.equal(g.GLOSSARY_ENTRIES.map(e => e.G_TERM).join(), "Apfel,Ärger,Zebra"); assert.equal(g.GLOSSARY_ENTRIES[2].G_TEXT, "Gestreift und schnell");
  assert.equal(g.APPROVAL_WRITING, "true"); assert.equal(g.MARKER_COUNT_TEXT, "1 offener Marker"); assert.equal(g.MARKERS[0].MARKER_TYPE, "quelle"); assert.equal(g.STALE_NONE, "1"); assert.equal(g.SIGNED, "");
  assert.equal(g.SERIES_TERMS, undefined, "ohne Serie kein Vergleich"); assert.equal(g.SERIES_ID, undefined);
  // Band einer Serie mit Begriffen (#116, #951): nur in der Serie, gleich, abweichend, nur im Buch; Texte der Serie, sonst des Buchs
  const withSer = make(cfg, {series:[{id:"ser-a", dir:"ser-a", title:"Die Reihe", data:{volumes:["buch/a"]}}], seriesGlossary:{terms:[{term:"Nebel", text:"Dunst"}, {term:"apfel", text:"Obst"}, {term:"Ärger", text:"Anders"}]}});
  const gs = await withSer.ctx.api.matterPartData(cfg.structure.back_matter[0]);
  assert.equal(gs.SERIES_ID, "ser-a"); assert.equal(gs.SERIES_TITLE, "Die Reihe");
  assert.deepEqual(JSON.parse(JSON.stringify(gs.SERIES_TERMS.map(x => [x.T_TERM, x.T_STATE, x.T_TEXT, x.T_BOOK_TEXT]))), [["Nebel", "missing", "Dunst", ""], ["apfel", "same", "Obst", "Obst"], ["Ärger", "differs", "Anders", "Streit"], ["Zebra", "own", "Gestreift und schnell", "Gestreift und schnell"]]);
  assert.equal(gs.SERIES_TERMS[0].T_STATE_TEXT, "nur in der Serie (gilt per Verweis)"); assert.equal(gs.SERIES_TERMS[2].T_STATE_TEXT, "im Buch, weicht von der Serie ab");
  const noTerms = make(cfg, {series:[{id:"ser-a", dir:"ser-a", title:"Die Reihe", data:{volumes:["buch/a"]}}], seriesGlossary:{terms:[]}}); assert.equal((await noTerms.ctx.api.matterPartData(cfg.structure.back_matter[0])).SERIES_TERMS, undefined, "Serie ohne Begriffe: kein Block");
  const otherBook = make(cfg, {series:[{id:"ser-a", dir:"ser-a", title:"Die Reihe", data:{volumes:["buch/x"]}}], seriesGlossary:{terms:[{term:"Nebel", text:"Dunst"}]}}); assert.equal((await otherBook.ctx.api.matterPartData(cfg.structure.back_matter[0])).SERIES_TERMS, undefined, "Buch gehört nicht zur Serie");
  // Suche nach Art, ID, Dateiname, Titel
  for (const k of ["foreword", "mat-vorwort", "vorwort", "Vorwort"]) assert.equal(ctx.api.matterFind(k).id, "mat-vorwort");
  // Ansicht: Liste, Teil, unbekannter Teil → Liste mit Hinweis, ohne Buch → Regal
  await ctx.api.matterView(); assert.equal(calls.at(-1).n, "vor-nachspann");
  await ctx.api.matterView("glossary"); assert.equal(calls.at(-1).n, "teil-bearbeiten");
  await ctx.api.matterView("prologue"); assert.equal(calls.at(-1).show, "matter"); assert.equal(ctx.S.msg.kind, "err");
  ctx.S.book = null; await ctx.api.matterView(); assert.equal(calls.at(-1).show, "library");
  ctx.GW_PORTS.actions["view.matter"]({matter_id:"glossary"}); assert.deepEqual(calls.at(-1), {show:"matter", a:"glossary"});
  // Teil eines Plugins (#1825): in der Liste, ohne Datei; die Ansicht erklärt, dass das Plugin den Text liefert
  const pc = {structure:{back_matter:[{id:"mat-index-psm", kind:"plugin", plugin:"index", part:"psm", title:"PSM-Index"}]}};
  const pl = make(pc);
  const plist = await pl.ctx.api.matterListData();
  assert.equal(plist.PARTS.length, 8, "sieben Arten und der Plugin-Teil");
  const pp = plist.PARTS[7];
  assert.deepEqual([pp.PART_KIND, pp.PART_ID, pp.PART_STATUS, pp.PART_AREA, pp.PART_TITLE], ["plugin", "mat-index-psm", "plugin", "back", "PSM-Index"]);
  assert.match(pp.PART_HINT, /Teil des Plugins „index“ \(Teil „psm“\)/);
  assert.equal(pl.calls.length, 0, "kein Lesen einer Manuskriptdatei für Plugin-Teile");
  await pl.ctx.api.matterView("mat-index-psm"); assert.equal(pl.calls.at(-1).show, "matter");
  assert.match(pl.ctx.S.msg.html, /Einstellungen des Plugins/); assert.equal(pl.ctx.S.msg.kind, "info");
  assert.equal(pl.ctx.api.matterFind("mat-index-psm").part, "psm");
  console.log("matter.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
