// Persönliche Anfragen: feste Vorlage, keine fremde Identität, keine Reviews ohne Eigentümerbestätigung (#924/Q89).
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "bevollmaechtigung-web.js"), "utf8");
const owner = {id:1, login:"eig", type:"User"}, editor = {id:7, login:"bea", type:"User"}, other = {id:8, login:"cy", type:"User"};
const books = ["buch/a", "buch/b"], LABEL = "ghostwriter:bevollmaechtigung", T = "2026-12-03T10:00:00Z";
const clone = x => JSON.parse(JSON.stringify(x));
function load(){
  const calls = [], handlers = {}, elements = {app:{}, delegbtn:{hidden:true, setAttribute(k,v){ this[k] = v; }}}, state = {actor:editor, token:"token-7", books:books.slice(), issues:[], reviews:{}, comments:[], confirm:true, confirmations:[], label:false};
  const info = {id:42, default_branch:"main", owner, permissions:{push:true}};
  let guard;
  const ctx = {S:{owner:"o", repo:"r", lib:{books:books.map(branch => ({branch, title:branch}))}, view:"library"}, GW_PORTS:{agent:"Web", git:{
    repoInfo:async () => info, getFile:async () => ({text:JSON.stringify({books:state.books.map(branch => ({branch}))})}),
    account:async () => ({login:state.actor.login, user_id:state.actor.id}), withAccount:async (a, run) => { const t = state.token; guard = () => { if (state.token !== t) throw {message:"Konto geändert"}; }; try { return await run(guard); } finally { guard = null; } }
  }}, document:{addEventListener:(k, fn) => { handlers[k] = fn; }}, $:id => elements[id] || null, token:() => state.token,
  repoBase:() => `/repos/${ctx.S.owner}/${ctx.S.repo}`, encPath:p => p, forgetCommits:() => {}, errText:e => e.message || String(e), esc:String, deDate:String, msgBox:() => ctx.S.msg?.html || "", crumbs:() => {}, busy:() => {}, show:() => {}, window:{scrollTo:() => {}},
  confirm:message => { state.confirmations.push(message); return state.confirm; }, JSON, Date, Set, Object, Array, String, Number, Promise, encodeURIComponent, RegExp,
  rest:async (method, p, body) => {
    if (guard) guard(); calls.push({method, p, body:body && clone(body)});
    if (state.onCall) await state.onCall(method, p, body, ctx);
    if (state.forbidIssues && /\/issues(?:\/|\?)/.test(p) || state.forbidIssues && /\/issues$/.test(p)) throw {status:403, message:"Issues verweigert"};
    let r;
    if (method === "GET" && p === "/user") r = state.actor;
    else if (method === "GET" && /^\/users\//.test(p)){ r = [owner, editor, other].find(x => x.login === p.split("/").at(-1)); if (!r) throw {status:404}; }
    else if (method === "GET" && /\/git\/ref\/heads\//.test(p)){ const branch = p.split("/heads/")[1]; if (state.missingRef === branch || branch !== "main" && !state.books.includes(branch)) throw {status:404, message:"Branch fehlt"}; r = {object:{sha:"a".repeat(40)}}; }
    else if (method === "GET" && /\/labels\//.test(p)){ if (!state.label) throw {status:404}; r = {name:LABEL}; }
    else if (method === "POST" && p.endsWith("/labels")){ state.label = true; r = {name:LABEL}; }
    else if (method === "POST" && p.endsWith("/issues")){ r = {number:5, state:"open", user:state.actor, ...body, html_url:"https://github.com/o/r/issues/5"}; state.issues.push(clone(r)); }
    else if (method === "GET" && /\/issues\?/.test(p)) r = state.issues;
    else if (method === "GET" && /\/issues\/\d+$/.test(p)){ r = state.issues.find(x => x.number === +p.split("/").at(-1)); if (!r) throw {status:404}; }
    else if (method === "GET" && /\/issues\/\d+\/comments\?/.test(p)) r = state.comments;
    else if (method === "POST" && /\/issues\/\d+\/comments$/.test(p)){ r = {user:state.actor, ...body}; state.comments.push(clone(r)); }
    else if (method === "PATCH" && /\/issues\/\d+$/.test(p)){ if (state.closeError) throw {status:403, message:"Schließen verweigert"}; Object.assign(state.issues.find(x => x.number === +p.split("/").at(-1)), body); r = {}; }
    else if (method === "GET" && /\/git\/commits\//.test(p)) r = {tree:{sha:"b".repeat(40)}};
    else if (method === "POST" && p.endsWith("/git/commits")) r = {sha:"c".repeat(40)};
    else if (method === "POST" && p.endsWith("/git/refs")) r = {};
    else if (method === "POST" && p.endsWith("/pulls")) r = {number:9, html_url:"https://github.com/o/r/pull/9"};
    else if (method === "POST" && /\/pulls\/9\/reviews$/.test(p)){
      if (state.reviewError) throw {status:403, message:"Review verweigert"};
      const id = 100 + Object.keys(state.reviews).length; r = {id};
      state.reviews[id] = {id, user:state.actor, state:"COMMENTED", submitted_at:T, updated_at:T, commit_id:body.commit_id, pull_request_url:"https://api.github.com/repos/o/r/pulls/9", body:body.body};
    }
    else if (method === "GET" && /\/pulls\/9\/reviews\/\d+$/.test(p)) r = state.reviews[p.split("/").at(-1)];
    else if (method === "GET" && /\/pulls\?/.test(p)) r = [];
    else throw {status:404, message:"Unbekannter Weg: " + p};
    if (guard) guard(); return clone(r);
  }};
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api={DLG,dlgRequestBody,dlgRequestParse,dlgCreateRequest,dlgRequests,dlgUseRequest,dlgGrant,dlgFinishRequest,dlgState,dlgSync,dlgView,dlgIssuesError};", ctx);
  const X = ctx.api;
  const request = () => { const issue = {number:5, state:"open", user:editor, labels:[{name:LABEL}], body:X.dlgRequestBody(info, editor, books), html_url:"https://github.com/o/r/issues/5"}; state.issues = [clone(issue)]; return issue; };
  const own = () => { state.actor = owner; state.token = "token-1"; };
  return {ctx, X, state, info, calls, handlers, elements, request, own};
}
const writes = t => t.calls.filter(c => c.method !== "GET");
(async () => {
  // Bearbeiter-Einstieg und eigene Anfrage: Konto aus /user, Buchbranches frisch geprüft, nur Label und Issue schreiben.
  let t = load(); await t.X.dlgSync(); assert.equal(t.elements.delegbtn.hidden, false); assert.equal(t.elements.delegbtn.title, "Bevollmächtigung anfragen");
  await t.X.dlgView(); assert.match(t.elements.app.innerHTML, /Anfrage an den Eigentümer senden/); assert.doesNotMatch(t.elements.app.innerHTML, /data-act="dlg-go"/);
  t.X.DLG.sel = new Set(books); const [req] = await t.X.dlgCreateRequest();
  assert.equal(req.user.id, editor.id); const post = writes(t).find(c => c.p.endsWith("/issues"));
  assert.equal(post.body.body, t.X.dlgRequestBody(t.info, editor, books)); assert.deepEqual(post.body.labels, [LABEL]);
  assert(writes(t).every(c => /\/issues$|\/labels$/.test(c.p)), "Anfrage erstellt keine Reviews, Branches oder Manuskripte");
  // Gefälschte fremde Kennung, Bots, anderes Repository und fremde Texte nicht übernehmen.
  for (const change of [i => { i.user = other; }, i => { i.body = i.body.replace('"requester_id": 7', '"requester_id": 8'); }, i => { i.body = i.body.replace('"requester_login": "bea"', '"requester_login": "cy"'); }, i => { i.user.type = "Bot"; }, i => { i.body = i.body.replace('"repository_id": 42', '"repository_id": 43'); }, i => { i.body += "fremd"; }, i => { i.pull_request = {}; }]){
    const i = clone(req); change(i); assert.throws(() => t.X.dlgRequestParse(t.info, i));
  }
  // Ausgelistete Buchbranches sowie unberechtigte persönliche Konten erzeugen kein Issue.
  t = load(); t.X.DLG.sel = new Set(["buch/fremd"]); await assert.rejects(t.X.dlgCreateRequest()); assert.equal(writes(t).length, 0);
  t = load(); t.info.permissions.push = false; t.X.DLG.sel = new Set(books); await assert.rejects(t.X.dlgCreateRequest()); assert.equal(writes(t).length, 0);
  // Eigentümer übernimmt nur lesend; Abbruch der ausdrücklichen Bestätigung schreibt nichts.
  t = load(); t.request(); t.own(); await t.X.dlgUseRequest(5); assert.equal(writes(t).length, 0);
  assert.equal(t.X.DLG.target.id, editor.id); assert.deepEqual([...t.X.DLG.sel], books);
  t.state.confirm = false; await t.X.dlgGrant(); assert.equal(writes(t).length, 0);
  // Vollständiger Lauf: COMMENT-Reviews, jeder frisch geprüft, dann ein Ergebniskommentar und geschlossen.
  t.state.confirm = true; await t.X.dlgGrant();
  assert.equal(t.state.issues[0].state, "closed"); assert.equal(t.state.comments.length, 1);
  assert.match(t.state.comments[0].body, /pullrequestreview-100/); assert.match(t.state.comments[0].body, /pullrequestreview-101/);
  assert(writes(t).filter(c => /\/reviews$/.test(c.p)).every(c => c.body.event === "COMMENT"));
  assert(!writes(t).some(c => /contents|\/merge$/.test(c.p)));
  // Ein später zurückgenommener Nachweis genügt trotz früher grünem Ergebnis nicht zum Schließen.
  const completed = t.X.DLG.result; t.state.issues[0].state = "open"; t.state.comments = []; t.state.reviews[100].state = "DISMISSED";
  await assert.rejects(t.X.dlgFinishRequest(t.info, t.X.dlgRequestParse(t.info, t.state.issues[0]), completed, owner));
  assert.equal(t.state.issues[0].state, "open"); assert.equal(t.state.comments.length, 0);
  // Eine Teilmenge bzw. nicht gültige Reviews schließen und kommentieren die Anfrage nicht.
  for (const mode of ["partial", "invalid"]){
    t = load(); t.request(); t.own(); await t.X.dlgUseRequest(5); if (mode === "partial") t.X.DLG.sel = new Set([books[0]]); else t.state.reviewError = true;
    await t.X.dlgGrant(); assert.equal(t.state.issues[0].state, "open"); assert.equal(t.state.comments.length, 0); assert.match(t.ctx.S.msg.html, /Anfrage bleibt offen/);
  }
  // Änderung der Anfrage vor oder während des bestätigten Laufs: kein Kommentar/Schließen.
  t = load(); t.request(); t.own(); await t.X.dlgUseRequest(5); t.state.issues[0].body += "geändert";
  await assert.rejects(t.X.dlgGrant()); assert.equal(writes(t).length, 0);
  t = load(); t.request(); t.own(); await t.X.dlgUseRequest(5);
  t.state.onCall = (m,p) => { if (m === "POST" && /\/reviews$/.test(p)) t.state.issues[0].body += "geändert"; };
  await assert.rejects(t.X.dlgGrant()); assert.equal(t.state.comments.length, 0); assert.equal(t.state.issues[0].state, "open");
  // Änderung nach dem Ergebniskommentar, aber vor dem Schließen: die Anfrage bleibt offen.
  t = load(); t.request(); t.own(); await t.X.dlgUseRequest(5);
  t.state.onCall = (m,p) => { if (m === "POST" && /\/comments$/.test(p)) t.state.issues[0].body += "geändert"; };
  await assert.rejects(t.X.dlgGrant()); assert.equal(t.state.comments.length, 1); assert.equal(t.state.issues[0].state, "open");
  // Widerruf während Kommentarliste oder Kommentar-POST: direkt vor dem Schließen erneut prüfen.
  for (const phase of ["read", "post"]){
    t = load(); t.request(); t.own(); await t.X.dlgUseRequest(5);
    t.state.onCall = (m,p) => {
      if (phase === "read" ? m === "GET" && /\/comments\?/.test(p) : m === "POST" && /\/comments$/.test(p))
        t.state.reviews[100].state = "DISMISSED";
    };
    await assert.rejects(t.X.dlgGrant(), e => /Anfrage bleibt offen.*zurückgenommen/.test(e.message));
    assert.equal(t.state.issues[0].state, "open", "widerrufener Nachweis schließt die Anfrage nicht");
    assert(!writes(t).some(c => c.method === "PATCH" && /\/issues\/5$/.test(c.p)));
  }
  // Bibliotheksliste allein genügt nicht: ein inzwischen entfernter Branch wird frisch abgelehnt.
  t = load(); t.request(); t.own(); t.state.missingRef = "buch/b";
  await assert.rejects(t.X.dlgUseRequest(5)); assert.equal(writes(t).length, 0); assert.equal(t.X.DLG.target, null);
  // Die bisherige direkte Bevollmächtigung benötigt weiterhin keine Issues-Rechte.
  t = load(); t.own(); t.state.forbidIssues = true; t.X.DLG.target = editor; t.X.DLG.sel = new Set(books);
  await t.X.dlgGrant(); assert.equal(t.X.DLG.result.rows.every(r => r.ok), true); assert(!t.calls.some(c => /\/issues/.test(c.p)));
  // Frischer Eigentümernachweis: alter Cache und altes S.login nach Kontowechsel erteilen nichts.
  t = load(); t.request(); t.own(); await t.X.dlgUseRequest(5); t.state.actor = other; t.state.token = "token-8"; t.ctx.S.login = owner.login;
  await assert.rejects(t.X.dlgGrant()); assert.equal(writes(t).length, 0); assert.equal(t.X.DLG.target, null);
  // Dasselbe Token, anderes Repository während einer Anfrage oder eines Reviews: kein weiterer Schritt ins neue Repo.
  for (const mode of ["request", "review"]){
    t = load();
    if (mode === "review"){ t.request(); t.own(); await t.X.dlgUseRequest(5); } else t.X.DLG.sel = new Set(books);
    t.state.onCall = (m,p,b,ctx) => { if (m === "POST" && (mode === "request" ? p.endsWith("/labels") : /\/reviews$/.test(p))) ctx.S.repo = "fremd"; };
    await assert.rejects(mode === "request" ? t.X.dlgCreateRequest() : t.X.dlgGrant());
    assert(!t.calls.some(c => c.p.startsWith("/repos/o/fremd"))); assert(!writes(t).some(c => /\/issues(?:\/\d+)?$/.test(c.p)));
  }
  // Auch ein Tokenwechsel mitten in einem Teilaufruf stoppt vor jedem weiteren Schreibschritt.
  for (const mode of ["request", "review"]){
    t = load(); if (mode === "review"){ t.request(); t.own(); await t.X.dlgUseRequest(5); } else t.X.DLG.sel = new Set(books);
    t.state.onCall = (m,p) => { if (m === "POST" && (mode === "request" ? p.endsWith("/labels") : /\/reviews$/.test(p))) t.state.token = "token-neu"; };
    await assert.rejects(mode === "request" ? t.X.dlgCreateRequest() : t.X.dlgGrant());
    assert(!writes(t).some(c => /\/issues(?:\/\d+)?$/.test(c.p)));
  }
  // Fehlende Issues-Rechte liefern einen konkreten Hinweis und keine stille Erfolgsmeldung.
  t = load(); t.X.DLG.sel = new Set(books); t.state.forbidIssues = true;
  let denied; try { await t.X.dlgCreateRequest(); } catch (e) { denied = t.X.dlgIssuesError(e); }
  assert.match(denied, /Issues mit Lesen und Schreiben/); assert.equal(t.state.issues.length, 0);
  // Kommentar erfolgreich, Schließen fehlgeschlagen: sicher wiederholbar ohne zweiten Ergebniskommentar.
  t = load(); const issue = t.request(); t.own(); await t.X.dlgUseRequest(5); t.state.closeError = true;
  await assert.rejects(t.X.dlgGrant()); assert.equal(t.state.comments.length, 1); assert.equal(t.state.issues[0].state, "open");
  t.state.closeError = false; await t.X.dlgFinishRequest(t.info, t.X.dlgRequestParse(t.info, issue), t.X.DLG.result, owner);
  assert.equal(t.state.comments.length, 1); assert.equal(t.state.issues[0].state, "closed");
  console.log("bevollmaechtigung-anfragen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
