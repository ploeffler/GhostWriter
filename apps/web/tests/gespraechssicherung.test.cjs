// Offene Pakete des Buchs (Gesprächssicherungen #968, Claude-Threads und Sonstige #985, Akkordeon und Verwerfen #1575).
// Aufruf: node apps/web/tests/gespraechssicherung.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
const src14 = read("s14-rueckgabe.js"), src02 = read("s02-dateien.js");
const pick = (src, n) => { const i = src.indexOf(n); let d = 0; for (let j = src.indexOf("{", i); j < src.length; j++){ if (src[j] === "{") d++; else if (src[j] === "}" && --d === 0) return src.slice(i, j + 1); } };
function make(listPRs, opts){
  opts = opts || {};
  const calls = [], states = opts.states || {}, log = opts.log || {closed:[], deleted:[], copied:"", flash:null, openBook:null};
  let fileCalls = 0;
  const git = {listPRs: async q => { calls.push(q); return listPRs(q); }, mergePR: async () => {}};
  if (!opts.noState) git.prState = async n => states[n] || null;
  if (!opts.noFiles) git.prFiles = async n => { fileCalls++; return opts.files || []; };
  if (!opts.noClose){ git.closePR = async n => { log.closed.push(n); }; git.deleteBranch = async b => { log.deleted.push(b); }; }
  const ctx = {S:{book:{branch:"buch/a"}, role:opts.role || null, msg:null}, GW_PORTS:{git}, esc:String, Array, String, Set, Number, navigator:{clipboard:{writeText:async t => { log.copied = t; }}},
    plural:(n, a, b) => `${n} ${n === 1 ? a : b}`, workOf:b => "ghostwriter/" + b.branch, deDate:iso => { const m = /(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? `${m[3]}.${m[2]}.${m[1]}` : ""; },
    pool: async (items, n, fn) => Promise.all(items.map(fn)),
    busy: () => {}, show: () => {}, openBook: async b => { log.openBook = b; }, errText: e => (e && e.message) || String(e),
    flash: (kind, html) => { log.flash = {kind, html}; }, needWrite: () => { if (opts.readOnly) throw {message:"Keine Schreibrechte."}; }};
  vm.createContext(ctx);
  vm.runInContext(`const CHAT_PREFIX = "ghostwriter/chat/", CLAUDE_PREFIX = "claude/";\nconst PR_GROUPS = ${JSON.stringify([["chat", "Gesprächssicherung", "Gesprächssicherungen"], ["claude", "Paket aus einem Claude-Thread", "Pakete aus Claude-Threads"], ["other", "sonstiges Paket", "sonstige Pakete"]])};\n`
    + [[src02, "async function openPRs("], [src02, "function prGroup("], [src14, "async function otherPRs("], [src14, "const prMergeable"], [src14, "const prKind"],
      [src14, "function prSummaryLine("], [src14, "async function chatBackupHint("], [src14, "async function chatBackupFiles("], [src14, "async function discardOther("], [src14, "async function chatAboutOther("]]
      .map(([s, n]) => n.startsWith("const") ? s.slice(s.indexOf(n), s.indexOf("\n", s.indexOf(n))) : pick(s, n)).join("\n")
    + "\nthis.api = {openPRs, prGroup, otherPRs, chatBackupHint, chatBackupFiles, discardOther, chatAboutOther};", ctx);
  return {ctx, calls, log, fileCalls:() => fileCalls};
}
const pr = (n, ref, o) => Object.assign({number:n, html_url:"https://github.com/o/r/pull/" + n, title:"T" + n, user:{login:"ploeffler"}, head:{ref, label:"o:" + ref, sha:"s" + n, repo:{full_name:"o/r"}}, base:{ref:"buch/a", repo:{full_name:"o/r"}}}, o || {});
(async () => {
  // Einteilung: eigener Arbeits-Branch zählt hier nicht; Claude-Threads, Gesprächssicherungen, Sonstige; Fork immer „sonstige“; fremdes Ziel entfällt
  let m = make(() => [pr(1, "ghostwriter/chat/abc"), pr(2, "ghostwriter/buch/a"), pr(3, "claude/project-thread-x"), pr(4, "claude/project-thread-y"), pr(5, "feature/z"), pr(6, "ghostwriter/buch/a", {head:{ref:"ghostwriter/buch/a", repo:{full_name:"fork/r"}}}), pr(7, "claude/q", {base:{ref:"buch/b"}})],
    {states:{3:{mergeable:true, state:"clean", head:"s3"}, 4:{mergeable:true, state:"unstable", head:"s4"}, 5:{mergeable:false, state:"dirty", head:"s5"}, 6:{mergeable:true, state:"clean", head:"s6"}}});
  const l = await m.ctx.api.otherPRs(); assert.equal(l.map(p => p.number + p.group).join(), "1chat,3claude,4claude,5other,6other"); assert.equal(m.calls[0].base, "buch/a"); assert.equal(m.calls[0].perPage, 100);
  let h = await m.ctx.api.chatBackupHint();
  assert.match(h, /1 Gesprächssicherung noch nicht übernommen<\/b>/); assert.match(h, /2 Pakete aus Claude-Threads noch nicht übernommen<\/b>/); assert.match(h, /2 sonstige Pakete noch nicht übernommen<\/b>/);
  assert.match(h, /href="https:\/\/github.com\/o\/r\/pull\/3"/); assert.match(h, /ploeffler · o:claude\/project-thread-x/); assert.match(h, /Session übernehmen/);
  // Zusammenführen nur bei fehlerfrei: #3 ja, #4 (Prüfung offen) und #5 (Konflikt) nein, Gesprächssicherung nie
  assert.equal((h.match(/data-act="prmerge"/g) || []).length, 2); assert.match(h, /data-act="prmerge" data-n="3" data-h="s3"/); assert.match(h, /data-act="prmerge" data-n="6"/);
  assert.doesNotMatch(h, /data-act="prmerge" data-n="[145]"/); assert.match(h, /auf KI warten/);
  // Leser sehen nur die Anzahl
  m = make(() => [pr(3, "claude/x")], {role:{write:false}, states:{3:{mergeable:true, state:"clean"}}}); h = await m.ctx.api.chatBackupHint(); assert.match(h, /1 Paket aus einem Claude-Thread noch nicht übernommen/); assert.doesNotMatch(h, /href=|prmerge|prdiscard|prchat|data-pr=/);
  // ohne prState und ohne closePR (Claude-Web-App): kein Knopf, aber die Zeile bleibt
  m = make(() => [pr(3, "claude/x")], {noState:true, noClose:true, noFiles:true}); h = await m.ctx.api.chatBackupHint(); assert.doesNotMatch(h, /prmerge|prdiscard/); assert.match(h, /data-pr="3"/); assert.match(h, /Im Chat besprechen/);
  // mehrere Seiten: weiter, solange die Seite voll ist; doppelte Antworten (Anschluss ohne Seiten) brechen ab
  const many = Array.from({length:100}, (_, i) => pr(100 + i, "claude/p" + i));
  m = make(q => q.page === 1 ? many : q.page === 2 ? [pr(300, "claude/last")] : []); assert.equal((await m.ctx.api.openPRs({branch:"buch/a"})).length, 101); assert.equal(m.calls.map(c => c.page).join(), "1,2");
  m = make(() => many); assert.equal((await m.ctx.api.openPRs({branch:"buch/a"})).length, 100); assert.equal(m.calls.length, 2);
  // keine: nichts; Lesefehler: Hinweis ausgeblendet; ohne Buch: nichts
  m = make(() => [pr(2, "ghostwriter/buch/a")]); assert.equal(await m.ctx.api.chatBackupHint(), "");
  m = make(() => { throw {code:"offline"}; }); assert.equal(await m.ctx.api.chatBackupHint(), "");
  m = make(() => []); m.ctx.S.book = null; assert.equal(await m.ctx.api.chatBackupHint(), ""); assert.equal(m.calls.length, 0);

  // #1575: Akkordeon je Sicherung; zugeklappt die Zeile, aufgeklappt Zusammenfassung, gekürzte Beschreibung, Verwerfen und „Im Chat besprechen“
  const longBody = "B".repeat(400);
  m = make(() => [pr(3, "claude/x", {body:"Ändert zwei Abschnitte", updated_at:"2026-12-18T10:00:00Z", changed_files:2, additions:5, deletions:1}), pr(8, "ghostwriter/chat/a", {body:longBody})], {states:{3:{mergeable:true, state:"clean", head:"s3"}}});
  h = await m.ctx.api.chatBackupHint();
  assert.match(h, /<details data-pr="3"/); assert.match(h, /<summary[^>]*>.*#3<\/a> T3/);
  assert.match(h, /Letzte Änderung: 18\.12\.2026 · 2 Dateien · \+5 −1/); assert.match(h, /Ändert zwei Abschnitte/);
  assert.match(h, /B{300} …/); assert.doesNotMatch(h, /B{301}/);
  assert.match(h, /data-act="prdiscard" data-n="8" data-h="s8" data-branch="ghostwriter\/chat\/a" data-g="chat" data-fork="0"/);
  assert.match(h, /data-act="prchat" data-n="8"/);
  // ohne Dateiabruf (Claude-Web-App): Anzahl aus den Angaben des Pakets statt „wird geladen“
  m = make(() => [pr(8, "ghostwriter/chat/a", {changed_files:3})], {noFiles:true}); h = await m.ctx.api.chatBackupHint(); assert.match(h, /3 geänderte Dateien/); assert.doesNotMatch(h, /Dateien werden geladen/);

  // Dateiliste beim Aufklappen: Namen und Zeilen, gekappt nach 20; Fehler bleibt sichtbar; nicht doppelt laden
  const box = {dataset:{}, textContent:"", innerHTML:""}, det = {dataset:{pr:"3"}, querySelector:sel => sel === "[data-files]" ? box : null};
  m = make(() => [], {files:[{filename:"manuskript/a.md", additions:3, deletions:1}, {filename:"manuskript/b.md", additions:2, deletions:0}]});
  await m.ctx.api.chatBackupFiles(det);
  assert.match(box.innerHTML, /2 geänderte Dateien · \+5 −1/); assert.match(box.innerHTML, /manuskript\/a\.md <span class="w">\+3 −1<\/span>/); assert.equal(box.dataset.done, "1");
  await m.ctx.api.chatBackupFiles(det); assert.equal(m.fileCalls(), 1);
  m = make(() => [], {files:Array.from({length:25}, (_, i) => ({filename:"f" + i + ".md", additions:0, deletions:0}))});
  const box2 = {dataset:{}, textContent:"", innerHTML:""}; await m.ctx.api.chatBackupFiles({dataset:{pr:"9"}, querySelector:() => box2});
  assert.match(box2.innerHTML, /25 geänderte Dateien/); assert.match(box2.innerHTML, /… und 5 weitere/);
  m = make(() => [], {noFiles:true}); const box3 = {dataset:{}, textContent:"", innerHTML:""}; await m.ctx.api.chatBackupFiles({dataset:{pr:"9"}, querySelector:() => box3});
  assert.equal(box3.innerHTML, "", "ohne prFiles passiert nichts");

  // Verwerfen: erst Rückfrage, dann schließen; Branch löschen nur bei Gesprächssicherung im eigenen Repository ohne anderes Paket
  let log = {closed:[], deleted:[], copied:"", flash:null, openBook:null};
  m = make(() => [pr(8, "ghostwriter/chat/a")], {log});
  const btn = {dataset:{n:"8", h:"s8", branch:"ghostwriter/chat/a", g:"chat", fork:"0"}, textContent:"Verwerfen"};
  await m.ctx.api.discardOther(btn);
  assert.equal(btn.textContent, "Wirklich verwerfen?"); assert.deepEqual(log.closed, []); assert.equal(log.openBook, null);
  await m.ctx.api.discardOther(btn);
  assert.deepEqual(log.closed, [8]); assert.deepEqual(log.deleted, ["ghostwriter/chat/a"]); assert.equal(log.openBook, "buch/a");
  assert.match(m.ctx.S.msg.html, /Verworfen/); assert.match(m.ctx.S.msg.html, /Branch wurde gelöscht/);
  // anderes offenes Paket nutzt den Branch: nur schließen
  log = {closed:[], deleted:[], copied:"", flash:null, openBook:null};
  m = make(q => q.head ? [pr(8, "ghostwriter/chat/a"), pr(9, "ghostwriter/chat/a")] : [pr(8, "ghostwriter/chat/a")], {log});
  const b1 = {dataset:{n:"8", h:"s8", branch:"ghostwriter/chat/a", g:"chat", fork:"0"}, textContent:"Verwerfen"};
  await m.ctx.api.discardOther(b1); await m.ctx.api.discardOther(b1);
  assert.deepEqual(log.closed, [8]); assert.deepEqual(log.deleted, []); assert.match(m.ctx.S.msg.html, /bleibt bestehen/);
  // fremdes Paket, Fork und Claude-Thread: schließen ja, Branch nicht löschen
  for (const ds of [{g:"claude", fork:"0"}, {g:"chat", fork:"1"}, {g:"other", fork:"0"}]){
    log = {closed:[], deleted:[], copied:"", flash:null, openBook:null};
    m = make(() => [pr(8, "claude/x")], {log});
    const b = {dataset:Object.assign({n:"8", h:"s8", branch:"claude/x"}, ds), textContent:"Verwerfen"};
    await m.ctx.api.discardOther(b); await m.ctx.api.discardOther(b);
    assert.deepEqual(log.closed, [8]); assert.deepEqual(log.deleted, []);
  }
  // Kopf inzwischen geändert: nichts geschlossen
  log = {closed:[], deleted:[], copied:"", flash:null, openBook:null};
  m = make(() => [pr(8, "ghostwriter/chat/a")], {log, states:{8:{mergeable:true, state:"clean", head:"neu"}}});
  await m.ctx.api.discardOther({dataset:{n:"8", h:"s8", branch:"ghostwriter/chat/a", g:"chat", fork:"0", sure:"1"}, textContent:"Wirklich verwerfen?"});
  assert.deepEqual(log.closed, []); assert.match(m.ctx.S.msg.html, /inzwischen geändert/);
  // ohne Schreibrecht und ohne closePR: verständliche Meldung, nichts geschlossen
  log = {closed:[], deleted:[], copied:"", flash:null, openBook:null};
  m = make(() => [pr(8, "ghostwriter/chat/a")], {log, readOnly:true});
  await m.ctx.api.discardOther({dataset:{n:"8", h:"s8", branch:"ghostwriter/chat/a", g:"chat", fork:"0", sure:"1"}, textContent:"Wirklich verwerfen?"});
  assert.deepEqual(log.closed, []); assert.match(m.ctx.S.msg.html, /Keine Schreibrechte/);
  m = make(() => [pr(8, "ghostwriter/chat/a")], {log, noClose:true});
  await m.ctx.api.discardOther({dataset:{n:"8", h:"s8", branch:"ghostwriter/chat/a", g:"chat", fork:"0", sure:"1"}, textContent:"Wirklich verwerfen?"});
  assert.match(m.ctx.S.msg.html, /geht in dieser App nicht/);

  // „Im Chat besprechen“: vorbereitete Frage mit Paket, Zusammenfassung, Dateien und Beschreibung in die Zwischenablage; nichts übernommen
  log = {closed:[], deleted:[], copied:"", flash:null, openBook:null};
  m = make(() => [pr(8, "ghostwriter/chat/a", {body:"Zwei Abschnitte\nund ein Kapitel", updated_at:"2026-12-18T10:00:00Z", changed_files:2})], {log, files:[{filename:"manuskript/a.md", additions:1, deletions:0}]});
  await m.ctx.api.chatAboutOther({dataset:{n:"8"}});
  assert.match(log.copied, /^Gesprächssicherung #8 „T8“ von ploeffler, Branch o:ghostwriter\/chat\/a\./);
  assert.match(log.copied, /Letzte Änderung: 18\.12\.2026 · 2 Dateien/); assert.match(log.copied, /Dateien \(1\): manuskript\/a\.md/);
  assert.match(log.copied, /Beschreibung: Zwei Abschnitte und ein Kapitel/); assert.match(log.copied, /Was ändert diese Sicherung, und soll ich sie übernehmen\?$/);
  assert.equal(log.flash.kind, "ok"); assert.match(log.flash.html, /Frage kopiert/); assert.deepEqual(log.closed, []);
  // Kopieren nicht möglich: Frage wird angezeigt; geschlossenes Paket: Meldung statt Frage
  m.ctx.navigator.clipboard.writeText = async () => { throw new Error("gesperrt"); };
  await m.ctx.api.chatAboutOther({dataset:{n:"8"}});
  assert.equal(log.flash.kind, "warn"); assert.match(log.flash.html, /Kopieren nicht möglich/); assert.match(log.flash.html, /manuskript\/a\.md/);
  m = make(() => []); await m.ctx.api.chatAboutOther({dataset:{n:"8"}}); assert.equal(m.log.flash.kind, "err"); assert.match(m.log.flash.html, /nicht mehr offen/);

  // Reihenfolge: Hinweis vor der Durchsicht-Karte, beides über placeReviewCard hinter dem Hinweis auf offene Änderungen
  assert.match(read("s06-darstellung.js"), /rv = \(await chatBackupHint\(\)\) \+ \(await reviewCard\(true\)\)/);
  assert.match(read("s18-ereignisse.js"), /d\.act === "prmerge"\) mergeOther\(t\)/);
  assert.match(read("s18-ereignisse.js"), /d\.act === "prdiscard"\) discardOther\(t\)/);
  assert.match(read("s18-ereignisse.js"), /d\.act === "prchat"\) chatAboutOther\(t\)/);
  assert.match(read("s18-ereignisse.js"), /addEventListener\("toggle"[^\n]*chatBackupFiles\(d\)/);
  console.log("gespraechssicherung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
