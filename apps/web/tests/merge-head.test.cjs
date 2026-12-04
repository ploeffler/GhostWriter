// Gekürzte Widget-SHA prüfen, aber den vollständigen Stand an GitHub und ins Protokoll geben (#994).
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
const head = "1234567890abcdef1234567890abcdef12345678", other = "abcdef1234567890abcdef1234567890abcdef12";
const merges = [], commits = [], loads = [];
const S = {pr:{number:23, head}, book:{branch:"buch/test"}, head, login:"test"};
const ctx = {S, busy:() => {}, back:() => {}, show:() => {}, esc:String, errText:e => e.message,
  GW_PORTS:{git:{mergePR:async (n, opts) => merges.push({n, opts})}},
  prepareWork:async () => "ghostwriter/buch/test", loadBookData:async ref => { loads.push(ref); S.head = ctx.nextHead; },
  getFile:async p => ({text:p === "approvals.yml" ? "entries: []\n" : "structure:\n"}),
  splitStructure:() => ({chs:[{head:[]}]}), setLine:() => {}, joinStructure:() => "structure: changed\n",
  changed:files => Object.entries(files).map(([path, content]) => ({path, content})),
  commit:async files => { commits.push(files); return {}; }, savedMsg:() => ({kind:"ok"}), failMsg:e => ({kind:"err", html:e.message}), yq:JSON.stringify,
  nextHead:head, Date, String, Number, Object, Array};
vm.createContext(ctx);
vm.runInContext(read("s10-freigaben.js") + "\n" + read("s15-ki-laeufe.js") + `
  approvalState = async () => ({v:{c:{id:"ch-1"}, ci:0}, checks:[], kind:"chapter", revoke:false});
  this.api = {merge, approve, confirmedHead};`, ctx);
(async () => {
  for (const seen of [head.slice(0, 12), head, undefined]) {
    S.pr = {number:23, head}; await ctx.api.merge({pull_request:23, expected_head_sha:seen});
    assert.equal(merges.at(-1).opts.expectedHeadSha, head); assert.equal(S.pr, null); assert.equal(S.msg.kind, "ok");
  }
  const n = merges.length;
  for (const seen of [other.slice(0, 12), "not-a-sha", "123", head + "0"]) {
    S.pr = {number:23, head}; await ctx.api.merge({pull_request:23, expected_head_sha:seen});
    assert.equal(S.msg.kind, "err"); assert.match(S.msg.html, /Stand hat sich geändert/); assert.equal(S.pr.number, 23);
  }
  S.pr = {number:23, head:head.slice(0, 12)}; await ctx.api.merge({pull_request:23, expected_head_sha:head.slice(0, 12)});
  assert.equal(merges.length, n, "ungültige oder abweichende Stände werden nicht übernommen");
  S.pr = {number:23, head}; await ctx.api.merge({pull_request:24, expected_head_sha:head}); assert.equal(merges.length, n);
  // Freigabe: die Aktion darf kurz sein, der protokollierte Commit muss vollständig sein.
  await ctx.api.approve({expected_head_sha:head.slice(0, 12)});
  assert.equal(commits.length, 1); assert.match(commits[0].find(f => f.path === "approvals.yml").content, new RegExp("commit: " + head + "\\n"));
  // Nach dem frischen Laden weicht der Stand ab: keine Freigabe speichern.
  ctx.nextHead = other; await ctx.api.approve({expected_head_sha:head.slice(0, 12)});
  assert.equal(commits.length, 1); assert.equal(S.msg.kind, "err"); assert.match(S.msg.html, /Stand hat sich geändert/);
  for (const [current, seen] of [[head.slice(0, 12), head.slice(0, 12)], [null, head.slice(0, 12)], [head, "not-a-sha"]]) {
    ctx.nextHead = current; await ctx.api.approve({expected_head_sha:seen});
    assert.equal(commits.length, 1); assert.equal(S.msg.kind, "err");
  }
  console.log("merge-head.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
