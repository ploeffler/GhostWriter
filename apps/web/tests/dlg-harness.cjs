// Gemeinsamer Aufbau für die Bevollmächtigungs-Tests (#1025–#1037): lädt bevollmaechtigung-web.js in einen vm-Kontext mit Attrappen.
"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "bevollmaechtigung-web.js"), "utf8");
const clone = x => JSON.parse(JSON.stringify(x));
const owner = {id:1, login:"eig", type:"User"}, bea = {id:7, login:"bea", type:"User"};
const info = {id:42, default_branch:"main", owner, permissions:{push:true}};
const T = "2026-12-03T10:00:00Z", SHA = "a".repeat(40);
/* opts.rest(method, path, body, ctx) liefert die Antwort oder wirft; opts.libBooks: Branches der library.json; opts.timers sammelt die Wartezeiten (ms) */
function load(opts){
  opts = opts || {}; const calls = [], timers = [], elements = {app:{}}, state = {confirm:true, confirmations:[], msg:null};
  const ctx = {S:{owner:"o", repo:"r", lib:{books:(opts.shelf || opts.libBooks || []).map(branch => ({branch, title:branch}))}, view:"library"},
    GW_PORTS:{agent:"Web", git:{repoInfo:async () => info, getFile:async () => ({text:JSON.stringify({books:(opts.libBooks || []).map(branch => ({branch}))})}),
      account:async () => ({login:"eig", user_id:1}), withAccount:async (a, run) => run(() => { if (opts.guard) opts.guard(); })}},
    document:{addEventListener(){}}, $:id => elements[id] || null, token:() => "t", repoBase:() => "/repos/o/r", encPath:p => p, forgetCommits(){}, errText:e => (e && e.message) || String(e),
    esc:String, deDate:String, msgBox:() => "", crumbs(){}, busy:m => { state.msg = m; }, show(){}, window:{scrollTo(){}}, confirm:m => { state.confirmations.push(m); return state.confirm; },
    setTimeout:(fn, ms) => { timers.push(ms); fn(); return 0; }, JSON, Date, Set, Object, Array, String, Number, Promise, encodeURIComponent, RegExp, Math,
    rest:async (method, p, body) => { calls.push({method, p, body:body && clone(body)}); const r = await opts.rest(method, p, body, ctx); return r === undefined ? null : clone(r); }};
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api={DLG,dlgCheck,dlgRun,dlgExisting,dlgScanNew,dlgScanStep,dlgValidateBooks,dlgSplit,dlgCreateRequest,dlgGrant,dlgView,dlgFinishRequest,dlgRequestBody,dlgState,DLG_STATE};", ctx);
  return {X:ctx.api, ctx, calls, timers, state, elements};
}
const review = (over, body) => Object.assign({id:5, state:"COMMENTED", submitted_at:T, updated_at:T, user:owner, commit_id:SHA, pull_request_url:"https://api.github.com/repos/o/r/pulls/9", body, node_id:"PRR_5"}, over);
const gqlNode = (over, rv) => ({data:{node:Object.assign({id:rv.node_id, state:rv.state, body:rv.body, lastEditedAt:null, editor:null, author:{login:rv.user.login, databaseId:rv.user.id}, commit:{oid:rv.commit_id},
  pullRequest:{number:9, repository:{databaseId:42, nameWithOwner:"o/r"}}}, over)}});
const bodyOf = (user, branch) => JSON.stringify({ghostwriter_delegation:1, repository_id:42, delegate_id:user.id, delegate_login:user.login, book_branch:branch, permission:"approve"}, null, 2);
module.exports = {load, clone, owner, bea, info, T, SHA, review, gqlNode, bodyOf};
