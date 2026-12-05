// Ansicht „Bevollmächtigungen“ (#924): Text, Zielkonto, Prüfung wie approval_authority.py (REST), Lauf mit einem Träger-PR. Aufruf: node apps/web/tests/bevollmaechtigung.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "bevollmaechtigung-web.js"), "utf8");

function load(handlers){
  const calls = [];
  const ctx = {S:{owner:"o", repo:"r", lib:{books:[]}}, GW_PORTS:{agent:"GhostWriter Web-App"}, document:{addEventListener(){}}, $:() => null, store:{get(){}, set(){}}, crumbs(){}, busy(){}, esc:String,
    token:() => "t", repoBase:() => "/repos/o/r", encPath:p => p, forgetCommits(){}, errText:e => (e && e.message) || String(e), deDate:x => x, msgBox:() => "", window:{}, JSON, Date, Set, Object, Array, String, Number, Promise, encodeURIComponent, Number, RegExp,
    rest: async (method, p, body) => { calls.push({method, p, body}); for (const [m, re, fn] of handlers){ if (m === method && re.test(p)) return fn(p, body); } throw {status:404, code:"http_404", message:"nicht gefunden"}; }};
  vm.runInNewContext(src + "\n;this.__x = {dlgBody, dlgResolve, dlgCheck, dlgRun, dlgIsOwner, dlgExisting, dlgAttach, DLG};", ctx);
  return {x:ctx.__x, calls};
}
const info = {id:42, default_branch:"main", owner:{type:"User", id:1, login:"eig"}};
const eig = {type:"User", id:1, login:"eig"}, bea = {type:"User", id:7, login:"bea"};
const T = "2026-12-03T10:00:00Z";
const mkReview = (over, body) => Object.assign({id:5, state:"COMMENTED", submitted_at:T, updated_at:T, user:eig, commit_id:"a".repeat(40), pull_request_url:"https://api.github.com/repos/o/r/pulls/9", body}, over);

(async () => {
  // 1. Text wie `delegate` (feste Schlüsselfolge, Einrückung 2)
  let {x} = load([]);
  const body = x.dlgBody(42, bea, "buch/malta");
  assert.deepEqual(JSON.parse(body), {ghostwriter_delegation:1, repository_id:42, delegate_id:7, delegate_login:"bea", book_branch:"buch/malta", permission:"approve"});
  assert.equal(body.split("\n")[1], '  "ghostwriter_delegation": 1,');
  assert.equal(x.dlgAttach({pr:9, review:5}), "--delegation-pull-request 9 --delegation-review-id 5");

  // 2. Zielkonto: /users, sonst Collaborator-Weg; Eigentümer und Bot abgelehnt; ungültiger Login
  ({x} = load([["GET", /^\/users\/bea$/i, () => bea]]));
  assert.deepEqual(JSON.parse(JSON.stringify(await x.dlgResolve(" @Bea ", info))), {id:7, login:"bea", type:"User"});
  ({x} = load([["GET", /collaborators\/bea\/permission/, () => ({permission:"write", user:bea})]]));
  assert.equal((await x.dlgResolve("bea", info)).id, 7, "Rückfall ohne /users");
  ({x} = load([["GET", /^\/users\/eig$/, () => eig]]));
  await assert.rejects(x.dlgResolve("eig", info), e => /Eigentümer/.test(e.message));
  ({x} = load([["GET", /^\/users\/bot$/, () => ({type:"Bot", id:3, login:"bot"})]]));
  await assert.rejects(x.dlgResolve("bot", info), e => /nicht gefunden|Bot/.test(e.message));
  await assert.rejects(x.dlgResolve("a/../b", info), e => /gültiger/.test(e.message));
  await assert.rejects(load([]).x.dlgResolve("niemand", info), e => /gefunden/.test(e.message));

  // 3. Eigentümer: Benutzerkonto, Organisation nur als aktiver Inhaber
  assert.equal(await load([]).x.dlgIsOwner(info, eig), true);
  assert.equal(await load([]).x.dlgIsOwner(info, bea), false);
  const org = {id:42, owner:{type:"Organization", id:9, login:"org"}};
  assert.equal(await load([["GET", /memberships\/eig$/, () => ({state:"active", role:"admin", user:{id:1}})]]).x.dlgIsOwner(org, eig), true);
  assert.equal(await load([["GET", /memberships\/eig$/, () => ({state:"active", role:"member", user:{id:1}})]]).x.dlgIsOwner(org, eig), false);
  assert.equal(await load([]).x.dlgIsOwner(org, eig), false, "Mitgliedschaft nicht abrufbar = kein Eigentümer");

  // 4. Prüfung: gültig, zurückgenommen, bearbeitet, anderes Buch/Repository, falscher Verfasser, fremder Text
  const exp = JSON.parse(body), get = r => load([["GET", /pulls\/9\/reviews\/5$/, () => r]]).x.dlgCheck(info, 9, 5, exp);
  assert.equal((await get(mkReview({}, body))).ok, true);
  assert.match((await get(mkReview({state:"DISMISSED"}, body))).grund, /zurückgenommen/);
  assert.match((await get(mkReview({updated_at:"2026-12-03T11:00:00Z"}, body))).grund, /bearbeitet/);
  assert.match((await get(mkReview({updated_at:undefined}, body))).grund, /Änderungszeit/);
  assert.match((await get(mkReview({}, x.dlgBody(42, bea, "buch/anderes")))).grund, /Text/);
  assert.match((await get(mkReview({}, x.dlgBody(41, bea, "buch/malta")))).grund, /Text/);
  assert.match((await get(mkReview({user:bea}, body))).grund, /Eigentümer/);
  assert.match((await get(mkReview({pull_request_url:"https://api.github.com/repos/o/r/pulls/10"}, body))).grund, /Träger-PR/);
  // #983: GitHub liefert die kanonische Schreibweise des Repositorys (Portolan statt portolan)
  assert.equal((await get(mkReview({pull_request_url:"https://api.github.com/repos/O/R/pulls/9"}, body))).ok, true, "Schreibweise des Repository-Namens egal");
  assert.match((await get(mkReview({}, "kein json"))).grund, /Nachweis/);
  assert.match((await get(mkReview({}, body.replace('"approve"', '"approve", "x": 1')))).grund, /Text/);
  assert.match((await load([]).x.dlgCheck(info, 9, 5, exp)).grund, /nicht mehr vorhanden/);

  // 5. Lauf: ein Träger-PR, je Buch ein COMMENT-Review auf dem Träger-Commit, nichts am Buch
  const store = {reviews:{}};
  const h = [
    ["GET", /git\/ref\/heads\/main$/, () => ({object:{sha:"b".repeat(40)}})],
    ["GET", /git\/commits\//, () => ({tree:{sha:"t".repeat(40)}})],
    ["POST", /git\/commits$/, () => ({sha:"c".repeat(40)})],
    ["POST", /git\/refs$/, () => ({})],
    ["POST", /\/pulls$/, () => ({number:9, html_url:"https://github.com/o/r/pull/9"})],
    ["POST", /pulls\/9\/reviews$/, (p, b) => { const id = 100 + Object.keys(store.reviews).length; store.reviews[id] = b; return {id}; }],
    ["GET", /pulls\/9\/reviews\/(\d+)$/, p => mkReview({id:+/(\d+)$/.exec(p)[1]}, store.reviews[/(\d+)$/.exec(p)[1]].body)]
  ];
  const run = load(h), res = await run.x.dlgRun(info, {id:7, login:"bea", type:"User"}, ["buch/a", "buch/b"]);
  // Der Test-Review liefert immer id aus store; Prüfung erwartet id passend
  assert.equal(res.pr, 9); assert.equal(res.rows.length, 2);
  assert.equal(JSON.stringify(res.rows.map(r => r.ok)), "[true,true]", JSON.stringify(res.rows));
  const create = run.calls.find(c => c.method === "POST" && /git\/commits$/.test(c.p));
  assert.equal(create.body.parents.join(), "b".repeat(40)); assert.equal(create.body.tree, "t".repeat(40), "leerer Commit: Baum unverändert");
  const prs = run.calls.filter(c => c.method === "POST" && /\/pulls$/.test(c.p)); assert.equal(prs.length, 1, "ein gemeinsamer Träger-PR");
  assert.match(prs[0].body.title, /^GhostWriter: Bevollmächtigung bea/); assert.equal(prs[0].body.base, "main"); assert.match(prs[0].body.head, /^ghostwriter\/bevollmaechtigung-bea-\d{14}$/);
  const revs = Object.values(store.reviews); assert.equal(revs.length, 2);
  revs.forEach((r, i) => { assert.equal(r.event, "COMMENT"); assert.equal(r.commit_id, "c".repeat(40)); assert.equal(JSON.parse(r.body).book_branch, ["buch/a", "buch/b"][i]); });
  assert(!run.calls.some(c => /\/merge$|contents\//.test(c.p)), "nichts gemergt, nichts am Buch geändert");

  // 6. Entwurf nicht möglich (422): zweiter Versuch ohne Entwurf
  let n = 0;
  const h2 = h.map(e => e[1].test("/repos/o/r/pulls") && e[0] === "POST" ? ["POST", e[1], (p, b) => { n++; if (b.draft) throw {status:422, message:"Draft pull requests are not supported"}; return {number:9, html_url:"u"}; }] : e);
  await load(h2).x.dlgRun(info, bea, ["buch/a"]); assert.equal(n, 2);

  // 7. Fehler beim Review: Zeile ungültig, Lauf bricht nicht ab
  const h3 = h.map(e => e[1].test("pulls/9/reviews") && e[0] === "POST" ? ["POST", e[1], () => { throw {status:403, code:"http_403", message:"x"}; }] : e);
  const bad = await load(h3).x.dlgRun(info, bea, ["buch/a", "buch/b"]); assert.equal(JSON.stringify(bad.rows.map(r => r.ok)), "[false,false]"); assert.match(bad.rows[0].grund, /nicht abgegeben/);

  // 8. Bestehende: aus Träger-PRs gelesen und geprüft, Widerruf erkannt
  const rv = [mkReview({id:5}, body), mkReview({id:6, state:"DISMISSED"}, x.dlgBody(42, {id:8, login:"cy"}, "buch/b")), {id:7, state:"COMMENTED", body:"Hallo"}];
  const ex = await load([
    ["GET", /pulls\?state=all/, () => [{number:9, title:"GhostWriter: Bevollmächtigung bea (1 Buch)"}, {number:3, title:"Anderes"}]],
    ["GET", /pulls\/9\/reviews\?per_page/, () => rv],
    ["GET", /pulls\/9\/reviews\/5$/, () => rv[0]]
  ]).x.dlgExisting(info);
  assert.equal(JSON.stringify(ex.map(e => [e.login, e.branch, e.ok])), JSON.stringify([["bea", "buch/malta", true], ["cy", "buch/b", false]])); assert.match(ex[1].grund, /zurückgenommen/);

  console.log("bevollmaechtigung ok");
})().catch(e => { console.error(e); process.exit(1); });
