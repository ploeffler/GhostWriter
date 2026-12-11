// Abschnitt speichern (#932): Fehlalarm vom echten Konflikt trennen. Aufruf: node apps/web/tests/speichern.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const HEAD = "---\nid: sec-1\n---\n";
const BASE = HEAD + "\n## Ziel des Abschnitts\n\nZiel\n\n## Kurzbeschreibung\n\nKurz\n\n## Manuskript\n\nAbsatz eins.\n\nAbsatz zwei.\n\nAbsatz drei.\n";
const blockFn = (md, h) => { const re = new RegExp("^## " + h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[ \\t]*\\n", "m"), m = re.exec(md); if (!m) return null; const start = m.index + m[0].length, n = /^## /m.exec(md.slice(start)); return {start, end:n ? start + n.index : md.length}; };
const els = {app:{innerHTML:"", querySelector(){ return null; }, firstElementChild:{prepend(b){ els.app.banner = b; }}}, "gw-goal":{value:""}, "gw-summary":{value:""}, "gw-ms":{value:""}};
const committed = [], shown = [];
let remote = {text:BASE, sha:"sha-a"}, commitResult = {pr:{number:1, url:"https://x/1"}, note:""};
function commitStub(files, msg, opts){ committed.push({files, msg, opts}); if (files.length) remote = {text:files[0].content, sha:"sha-b"}; return commitResult; }
const ctx = {
  S:{struct:[{id:"ch", path:"chapters/01", sections:[{id:"sec-1", title:"Anfang", path:"chapters/01/sections/01.md"}]}],
     files:new Map(), book:{branch:"buch/a", work_branch:"ghostwriter/buch/a"}, readRef:"ghostwriter/buch/a", secNo:"1.1",
     secFile:{text:BASE, sha:"sha-a"}, msg:null},
  esc:String, busy(){}, $:id => els[id] || null, document:{createElement:() => ({style:{}, setAttribute(){}, innerHTML:"", className:""})},
  GW_PORTS:{}, errText:e => e.message, charItems:() => [],
  front:() => ({approvals:{}}), msOf:t => { const k = "\n## Manuskript\n", i = t.indexOf(k); return i < 0 ? "" : t.slice(i + k.length).trim(); },
  block:blockFn, setBlock(md, h, val){ const b = blockFn(md, h); if (!b) return md; const tail = md.slice(b.end); return md.slice(0, b.start) + "\n" + (val.replace(/\s+$/, "") || "Offen.") + "\n" + (tail ? "\n" : "") + tail; },
  allSecs:() => [{c:{id:"ch", path:"chapters/01"}, s:{id:"sec-1", title:"Anfang", path:"chapters/01/sections/01.md"}}],
  workOf:b => b.work_branch || "ghostwriter/" + b.branch, getFile:async () => remote,
  show:async (v, a) => { shown.push([v, a]); }
};
vm.createContext(ctx);
vm.runInContext(read("web/merge3.js") + "\n" + read("shared/s09-schreiben.js") + "\nthis.api = {saveSection, prepareWork};", ctx);
const A = ctx.api, realPrepare = ctx.prepareWork;
ctx.prepareWork = async () => "ghostwriter/buch/a";
ctx.commit = commitStub;
const data = {section_id:"sec-1", goal:"Ziel", summary:"Kurz", manuscript:"Absatz eins, geändert.\n\nAbsatz zwei.\n\nAbsatz drei."};
(async () => {
  // 1) fremde Änderung an anderer Stelle: zusammenführen statt abbrechen
  remote = {text:BASE.replace("Absatz drei.", "Absatz drei, ergänzt."), sha:"sha-fremd"};
  await A.saveSection(data);
  assert.equal(committed.length, 1, "ein Speichervorgang");
  const out = committed[0].files[0].content;
  assert.match(out, /Absatz eins, geändert\./, "eigene Änderung bleibt");
  assert.match(out, /Absatz drei, ergänzt\./, "fremde Änderung kommt mit");
  assert.equal(ctx.S.msg.kind, "ok");
  assert.equal(ctx.S.secFile.sha, "sha-b", "Stand nach dem Speichern neu gemerkt");
  // 2) zweiter Speichervorgang auf dem neuen Stand: kein Fehlalarm
  await A.saveSection({...data, manuscript:"Absatz eins, geändert.\n\nAbsatz zwei.\n\nAbsatz drei, ergänzt."});
  assert.equal(committed.filter(c => c.files.length).length, 1, "nichts zu speichern, kein Fehlalarm");
  // 3) echte Überschneidung: abbrechen, Eingaben behalten, „Neu laden“ anbieten
  const base2 = remote.text;
  remote = {text:base2.replace("Absatz zwei.", "Absatz zwei, fremd."), sha:"sha-c"};
  const my = {...data, manuscript:"Absatz eins.\n\nAbsatz zwei, meins.\n\nAbsatz drei."};
  await A.saveSection(my);
  assert.equal(committed.filter(c => c.files.length).length, 1, "kein Commit beim echten Konflikt");
  assert.deepEqual(shown.at(-1), ["section", "sec-1"]);
  assert.equal(els["gw-ms"].value, my.manuscript, "Eingaben bleiben stehen");
  assert.match(els.app.banner.innerHTML, /data-act="sec-reload"/);
  assert.match(els.app.banner.innerHTML, /Neu laden/);
  // 4) Arbeits-Branch ohne offenes Paket auf den Buchstand bringen (prepareWork)
  let created = null, merged = null;
  ctx.prepareWork = realPrepare; ctx.openPR = async () => null;
  ctx.GW_PORTS.git = {
    createPR:async p => { created = p; }, listPRs:async () => [{number:7}], mergePR:async (n, o) => { merged = {n, o}; },
    getFile:async (p, ref) => ({text:"version: 1\n", commit:ref === "buch/a" ? "neu" : "alt"})
  };
  const work = await A.prepareWork({branch:"buch/a"});
  assert.equal(work, "ghostwriter/buch/a");
  assert.equal(created.head, "buch/a"); assert.equal(created.base, "ghostwriter/buch/a");
  assert.equal(merged.n, 7);
  console.log("speichern.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
