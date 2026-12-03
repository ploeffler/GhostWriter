// Offene Pakete des Buchs (Gesprächssicherungen #968, Claude-Threads und Sonstige #985) in der Projektübersicht. Aufruf: node apps/web/tests/gespraechssicherung.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
const src14 = read("s14-rueckgabe.js"), src02 = read("s02-dateien.js");
const pick = (src, n) => { const i = src.indexOf(n); let d = 0; for (let j = src.indexOf("{", i); j < src.length; j++){ if (src[j] === "{") d++; else if (src[j] === "}" && --d === 0) return src.slice(i, j + 1); } };
function make(listPRs, opts){
  opts = opts || {}; const calls = [], states = opts.states || {};
  const git = {listPRs: async q => { calls.push(q); return listPRs(q); }, mergePR: async () => {}};
  if (!opts.noState) git.prState = async n => states[n] || null;
  const ctx = {S:{book:{branch:"buch/a"}, role:opts.role || null}, GW_PORTS:{git}, esc:String, Array, String, Set, Number, plural:(n, a, b) => `${n} ${n === 1 ? a : b}`, workOf:b => "ghostwriter/" + b.branch,
    pool: async (items, n, fn) => Promise.all(items.map(fn))};
  vm.createContext(ctx);
  vm.runInContext(`const CHAT_PREFIX = "ghostwriter/chat/", CLAUDE_PREFIX = "claude/";\nconst PR_GROUPS = ${JSON.stringify([["chat", "Gesprächssicherung", "Gesprächssicherungen"], ["claude", "Paket aus einem Claude-Thread", "Pakete aus Claude-Threads"], ["other", "sonstiges Paket", "sonstige Pakete"]])};\n`
    + [[src02, "async function openPRs("], [src02, "function prGroup("], [src14, "async function otherPRs("], [src14, "const prMergeable"], [src14, "async function chatBackupHint("]].map(([s, n]) => n.startsWith("const") ? s.slice(s.indexOf(n), s.indexOf("\n", s.indexOf(n))) : pick(s, n)).join("\n")
    + "\nthis.api = {openPRs, prGroup, otherPRs, chatBackupHint};", ctx);
  return {ctx, calls};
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
  assert.equal((h.match(/data-act="prmerge"/g) || []).length, 2); assert.match(h, /data-n="3" data-h="s3"/); assert.match(h, /data-n="6"/); assert.doesNotMatch(h, /data-n="[145]"/); assert.match(h, /auf KI warten/);
  // Leser sehen nur die Anzahl
  m = make(() => [pr(3, "claude/x")], {role:{write:false}, states:{3:{mergeable:true, state:"clean"}}}); h = await m.ctx.api.chatBackupHint(); assert.match(h, /1 Paket aus einem Claude-Thread noch nicht übernommen/); assert.doesNotMatch(h, /href=|prmerge/);
  // ohne prState (Claude-Web-App): kein Knopf
  m = make(() => [pr(3, "claude/x")], {noState:true}); h = await m.ctx.api.chatBackupHint(); assert.doesNotMatch(h, /prmerge/);
  // mehrere Seiten: weiter, solange die Seite voll ist; doppelte Antworten (Anschluss ohne Seiten) brechen ab
  const many = Array.from({length:100}, (_, i) => pr(100 + i, "claude/p" + i));
  m = make(q => q.page === 1 ? many : q.page === 2 ? [pr(300, "claude/last")] : []); assert.equal((await m.ctx.api.openPRs({branch:"buch/a"})).length, 101); assert.equal(m.calls.map(c => c.page).join(), "1,2");
  m = make(() => many); assert.equal((await m.ctx.api.openPRs({branch:"buch/a"})).length, 100); assert.equal(m.calls.length, 2);
  // keine: nichts; Lesefehler: Hinweis ausgeblendet; ohne Buch: nichts
  m = make(() => [pr(2, "ghostwriter/buch/a")]); assert.equal(await m.ctx.api.chatBackupHint(), "");
  m = make(() => { throw {code:"offline"}; }); assert.equal(await m.ctx.api.chatBackupHint(), "");
  m = make(() => []); m.ctx.S.book = null; assert.equal(await m.ctx.api.chatBackupHint(), ""); assert.equal(m.calls.length, 0);
  // Reihenfolge: Hinweis vor der Durchsicht-Karte, beides über placeReviewCard hinter dem Hinweis auf offene Änderungen
  assert.match(read("s06-darstellung.js"), /rv = \(await chatBackupHint\(\)\) \+ \(await reviewCard\(true\)\)/);
  assert.match(read("s18-ereignisse.js"), /d\.act === "prmerge"\) mergeOther\(t\)/);
  console.log("gespraechssicherung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
