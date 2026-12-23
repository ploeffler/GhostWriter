// KI-Kennzeichnung am Commit (#1828): zwei Zeilen aus dem Lauf, keine für Handänderungen.
// Aufruf: node apps/web/tests/ki-kennzeichnung.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const HEAD = "---\nid: sec-1\n---\n";
const BASE = HEAD + "\n## Ziel des Abschnitts\n\nZiel\n\n## Kurzbeschreibung\n\nKurz\n\n## Manuskript\n\nAbsatz eins.\n\n";
const blockFn = (md, h) => { const re = new RegExp("^## " + h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[ \\t]*\\n", "m"), m = re.exec(md); if (!m) return null; const start = m.index + m[0].length, n = /^## /m.exec(md.slice(start)); return {start, end:n ? start + n.index : md.length}; };

function make(){
  const pushed = [];
  const S = {struct:[{id:"ch", path:"chapters/01", sections:[{id:"sec-1", title:"Anfang", path:"chapters/01/sections/01.md"}]}],
    files:new Map(), book:{branch:"buch/a", work_branch:"ghostwriter/buch/a"}, readRef:"ghostwriter/buch/a", secNo:"1.1",
    secFile:{text:BASE, sha:"sha-a"}, msg:null, chat:[]};
  const ctx = {
    S, esc:String, busy(){}, $:() => null, document:{createElement:() => ({style:{}, setAttribute(){}, innerHTML:"", className:""})},
    GW_PORTS:{git:{pushFiles:async (work, files, message, action) => { pushed.push({work, files, message, action}); }}},
    errText:e => (e && e.message) || String(e), charItems:() => [],
    front:() => ({status:"writing", approvals:{}}), msOf:t => { const k = "\n## Manuskript\n", i = t.indexOf(k); return i < 0 ? "" : t.slice(i + k.length).trim(); },
    block:blockFn, setBlock(md, h, val){ const b = blockFn(md, h); if (!b) return md; const tail = md.slice(b.end); return md.slice(0, b.start) + "\n" + (val.replace(/\s+$/, "") || "Offen.") + "\n" + (tail ? "\n" : "") + tail; },
    setFact:md => md, workOf:b => b.work_branch || "ghostwriter/" + b.branch,
    getFile:async () => ({text:S.secFile.text, sha:S.secFile.sha}),
    prepareWork:async () => "ghostwriter/buch/a", openPR:async () => null, prCommits:async () => {}, loadBookData:async () => {},
    needWrite(){}, show:async () => {}, nowIso:() => "2026-12-23T12:00:00+01:00", chapters:() => S.struct,
    allSecs:() => [{c:{id:"ch", path:"chapters/01"}, s:{id:"sec-1", title:"Anfang", path:"chapters/01/sections/01.md"}}],
    runFiles:async () => { const o = []; o.count = 0; o.max = 0; return o; }, renumber:async () => {}, words:() => 2,
    savedMsg:() => ({}), failMsg:e => ({kind:"err", html:String(e)}), EMPTY_MS:["", "Noch nicht begonnen.", "Offen."],
    MARKER_RE:/\[(PLATZHALTER-ANEKDOTE|QUELLE PRÜFEN)\]/g, PROPOSAL:/<<<MANUSKRIPT\n?([\s\S]*?)MANUSKRIPT>>>/, MDL:{pipe:null}
  };
  vm.createContext(ctx);
  vm.runInContext(read("shared/s09-schreiben.js") + "\n" + read("shared/s15-ki-laeufe.js") +
    "\nthis.api={kiWert,kiZeilen,kiAusFormulierung,kiFuerAbschnitt,commit,saveSection,saveRun};", ctx);
  ctx.prepareWork = async () => "ghostwriter/buch/a";
  ctx.renumber = async () => {};
  ctx.runFiles = async () => { const o = []; o.count = 0; o.max = 0; return o; };
  ctx.chapters = () => S.struct;
  ctx.allSecs = () => S.struct.flatMap(c => (c.sections || []).map(sec => ({c, s:sec})));
  return {ctx, S, pushed, api:ctx.api};
}

(async () => {
  const t = make();
  // 1) Werte und Zeilen: Modell aus dem Lauf, Handänderung „keine“, fehlendes Modell „unbekannt“
  assert.equal(t.api.kiWert("Qwen3.5 0.8B"), "qwen3.5-0.8b", "Modellname wird kleingeschrieben und lesbar");
  assert.equal(t.api.kiWert(""), "unbekannt", "ohne Modell nicht raten");
  assert.equal(t.api.kiZeilen({model:"keine"}), "\n\nKI: keine", "Handänderung ohne KI-Art");
  assert.equal(t.api.kiZeilen({model:"lokal-qwen35-08b", art:"sprache"}), "\n\nKI: lokal-qwen35-08b\nKI-Art: sprache");

  // 2) commit hängt die Zeilen an die Nachricht, bevor der Anschluss speichert
  await t.api.commit([{path:"a.md", content:"x"}], "Abschnitt 1.1 gespeichert", {action:"section.update", ki:{model:"lokal-qwen35-08b", art:"sprache"}});
  assert.equal(t.pushed[0].message, "Abschnitt 1.1 gespeichert\n\nKI: lokal-qwen35-08b\nKI-Art: sprache");

  // 3) Handänderung im Abschnitt: KI: keine, keine KI-Art
  await t.api.saveSection({section_id:"sec-1", goal:"Ziel", summary:"Kurz", manuscript:"Absatz eins, von Hand."});
  assert.match(t.pushed.at(-1).message, /Abschnitt 1\.1 „Anfang“ gespeichert\n\nKI: keine$/);
  assert.equal(/KI-Art:/.test(t.pushed.at(-1).message), false);

  // 4) Nach „Übernehmen“ der Formulierungshilfe: Modell des Laufs und Art im Commit, Marke danach verbraucht
  t.S.secFile = {text:BASE, sha:"sha-b"};
  t.ctx.FRME = {uebernommen:{section:"sec-1", text:"Absatz eins, mit KI.", model:"lokal-qwen35-08b", art:"sprache"}};
  await t.api.saveSection({section_id:"sec-1", goal:"Ziel", summary:"Kurz", manuscript:"Absatz eins, mit KI."});
  assert.match(t.pushed.at(-1).message, /Abschnitt 1\.1 „Anfang“ gespeichert\n\nKI: lokal-qwen35-08b\nKI-Art: sprache$/);
  assert.equal(t.ctx.FRME.uebernommen, null, "Marke gilt nur für den nächsten Speichervorgang");

  // 5) KI-Entwurf: Modell aus dem Lauf statt festem „claude“, Art inhalt, auch in der Lauf-Datei
  const e = make();
  e.S.chat = [{role:"assistant", content:"<<<MANUSKRIPT\nNeuer Absatz.\nMANUSKRIPT>>>", run:{task:"writing", section_id:"sec-1", model:"claude-sonnet-5-5"}}];
  await e.api.saveRun(0);
  const c = e.pushed.at(-1);
  assert.equal(c.message, "Entwurf für Abschnitt 1.1\n\nKI: claude-sonnet-5-5\nKI-Art: inhalt");
  const runFile = c.files.find(f => /writing\/sec-1\/run-001\.md$/.test(f.path));
  assert.ok(runFile, "Lauf-Datei gehört zum Commit");
  assert.match(runFile.content, /model: claude-sonnet-5-5\n/, "Lauf-Datei nennt das Modell des Laufs");
  assert.equal(/model: claude\n/.test(runFile.content), false, "kein fester Modellname mehr");

  console.log("ki-kennzeichnung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
