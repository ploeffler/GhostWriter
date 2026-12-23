// #1035 Stufe 1: Die Projektübersicht der Web-App nennt denselben Handlungsbedarf wie die Textfassung
// (checks.py: chapter_need_parts, todo_items, open_notes, book_stale). Aufruf: node apps/web/tests/projekt-handlungsbedarf.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const c1 = {id:"c1", title:"Kapitel 1", status:"writing", sections:[
  {id:"s1", path:"chapters/c1/s1.md", title:"Anfang", status:"writing"},
  {id:"s2", path:"chapters/c1/s2.md", title:"Ende", status:"writing"}]};
const texts = {"chapters/c1/s1.md":"---\nstatus: writing\n---\n\n# Anfang\n\nText eins.", "chapters/c1/s2.md":"---\nstatus: writing\n---\n\n# Ende\n\nText zwei."};
const ctx = {
  S:{cfg:{project:{title:"Buch", title_short:"Buch"}, structure:{chapters:[c1]}}, idx:{project:{}}, lib:{books:[]}, book:{title:"Buch", progress:null}, checks:[], readRef:"buch/x", pr:null},
  chapters:() => [c1],
  allSecs:() => c1.sections.map(s => ({c:c1, s})),
  cached:p => ({text:texts[p], dg:p.endsWith("s1.md") ? "a" : "b"}),
  getFile:async p => { if (p === "story/chronology.yml") return {text:"entries: []"}; throw {message:"nicht im Test"}; },
  loadSecFiles:async () => {},
  front:() => ({status:"writing"}), msOf:t => String(t || ""), words:t => String(t || "").trim().split(/\s+/).filter(Boolean).length,
  staleMarks:() => ["", ""], staleOf:() => null, staleHint:() => "", fmtNum:n => String(n), charItems:() => [],
  window:{jsyaml:{load:() => ({entries:[]})}}, console, Date, JSON, Array, Set, Object, String, Number, Math, Promise,
  plural:(n, one, many) => `${n} ${n === 1 ? one : many}`,
  rankOf:(e, i) => String(e.date || "") + "|" + String(e.time || "").padEnd(5, " ") + "|" + String(i).padStart(12, "0")
};
vm.createContext(ctx);
vm.runInContext(read("shared/s01-kern.js").split("const S = ")[0] + "\n" + read("shared/s04-pruefprotokoll.js") + "\n" + read("shared/s05-daten-vorlagen.js") +
  "\nthis.X = {projectData, openNotes, bookStale, chapterNeedParts, todoItems};", ctx);
const X = ctx.X, entry = (id, kind, result, date, extra) => Object.assign({id, kind, result, date, scope:["c1"], digests:{s1:"a", s2:"b"}}, extra || {});

(async () => {
  // Bestanden, nicht bestanden, seit der Prüfung geändert, offene Hinweise – wie in checks.py.
  ctx.S.checks = [
    entry("pr-1", "language", "failed", "2026-12-01"),
    entry("pr-2", "structure", "passed", "2026-12-02", {digests:{s1:"alt", s2:"b"}}),
    entry("pr-3", "proofreading", "passed_with_notes", "2026-12-03", {notes:3, report:"editorial/lektorat.md"})
  ];
  assert.equal(X.openNotes(["s1", "s2"]), 3, "offene Hinweise aus dem neuesten Eintrag je Art");
  assert.deepEqual(Array.from(X.chapterNeedParts([{CK_KIND:"language", CK_RESULT:"failed", CK_LABEL:"Sprache", CK_STATE:"current"}], 3)),
    ["Sprache nicht bestanden", "3 offene Hinweise"]);

  let d = await X.projectData(), row = d.CHAPTERS[0];
  assert.equal(row.CHAPTER_NOTES, 3);
  assert.equal(row.CHAPTER_NOTES_TEXT, "3 offene Hinweise");
  assert.match(row.CHAPTER_CHECK_DETAILS, /Sprache nicht bestanden/);
  assert.match(row.CHAPTER_CHECK_DETAILS, /Struktur: Text seit der Prüfung geändert, neu prüfen/);
  assert.ok(d.TODO.some(t => /^Kapitel 1: .*Sprache nicht bestanden/.test(t.TODO_TEXT)), "TODO nennt das Kapitel");
  assert.ok(d.TODO.some(t => t.TODO_ACTION === "view.chapter" && t.TODO_ARGS === '{"chapter_id":"c1"}'), "TODO öffnet das Kapitel");
  assert.ok(d.TODO.some(t => t.TODO_ACTION2 === "view.notes_review"), "TODO bietet die Hinweisdurchsicht an");

  // Ein Bericht mit mehreren Prüfarten zählt nur einmal (#437).
  ctx.S.checks = [
    entry("pr-1", "language", "passed_with_notes", "2026-12-01", {notes:2, report:"editorial/lektorat.md"}),
    entry("pr-2", "structure", "passed_with_notes", "2026-12-02", {notes:2, report:"editorial/lektorat.md"})
  ];
  assert.equal(X.openNotes(["s1", "s2"]), 2, "derselbe Bericht zählt nur einmal");

  // Ohne `notes` keine Zahl und kein Knopf „Hinweise durchsehen“ – nicht raten.
  ctx.S.checks = [entry("pr-1", "language", "passed", "2026-12-01")];
  d = await X.projectData(); row = d.CHAPTERS[0];
  assert.equal(row.CHAPTER_NOTES, "");
  assert.equal(row.CHAPTER_NOTES_TEXT, "");
  assert.ok(!d.TODO || d.TODO.every(t => t.TODO_ACTION2 === ""), "ohne Hinweise kein Durchsicht-Knopf");

  // Buchweite Prüfung mit geändertem Text erscheint zuerst als „Buch neu prüfen“.
  ctx.S.checks = [Object.assign(entry("pr-9", "quality_correction", "passed", "2026-12-04", {scope:["book"], digests:{s1:"alt", s2:"b"}}))];
  assert.deepEqual(Array.from(X.bookStale(), b => b.label), ["Qualität"]);
  d = await X.projectData();
  assert.match(d.TODO[0].TODO_TEXT, /^Buch neu prüfen \(Qualität\)$/, "buchweiter Bedarf steht zuerst");
  assert.equal(d.TODO[0].TODO_ACTION, "", "buchweiter Eintrag öffnet kein Kapitel");

  console.log("projekt-handlungsbedarf.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
