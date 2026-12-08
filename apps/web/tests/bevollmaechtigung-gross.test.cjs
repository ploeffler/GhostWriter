// #1025: Bevollmächtigen für große Bibliotheken: keine versteckte Grenze 100, Aufteilung persönlicher Anfragen, serieller Eigentümerlauf mit Pause, Teilfehler.
"use strict";
const assert = require("node:assert/strict");
const {load, owner, bea, info, review, bodyOf, T} = require("./dlg-harness.cjs");
const books = n => Array.from({length:n}, (_, i) => "buch/b" + String(i).padStart(3, "0"));
const LABEL = "ghostwriter:bevollmaechtigung";
/* Server-Attrappe: Branches, Issues, ein Träger-PR mit Reviews */
function server(all, extra){
  extra = extra || {}; const st = {issues:[], reviews:{}, label:false, actor:extra.actor || owner, reviewCalls:0, issueCalls:0};
  const t = load({libBooks:all, shelf:all, rest:async (m, p, b) => {
    if (extra.hook) await extra.hook(m, p, b, st);
    if (m === "GET" && p === "/user") return st.actor;
    if (m === "GET" && /^\/users\//.test(p)) return bea;
    if (m === "GET" && /\/git\/ref\/heads\/(.+)$/.test(p)){ const br = p.split("/heads/")[1]; if (br === "main" || all.includes(br)) return {object:{sha:"a".repeat(40)}}; throw {status:404, code:"http_404", message:"nf"}; }
    if (m === "GET" && /\/labels\//.test(p)){ if (!st.label) throw {status:404, code:"http_404", message:"nf"}; return {name:LABEL}; }
    if (m === "POST" && p.endsWith("/labels")){ st.label = true; return {name:LABEL}; }
    if (m === "POST" && p.endsWith("/issues")){ st.issueCalls++; const r = {number:100 + st.issues.length, state:"open", user:st.actor, ...b, html_url:"https://github.com/o/r/issues/" + (100 + st.issues.length)}; st.issues.push(r); return r; }
    if (m === "GET" && /\/git\/commits\//.test(p)) return {tree:{sha:"b".repeat(40)}};
    if (m === "POST" && p.endsWith("/git/commits")) return {sha:"c".repeat(40)};
    if (m === "POST" && p.endsWith("/git/refs")) return {};
    if (m === "POST" && p.endsWith("/pulls")) return {number:9, html_url:"https://github.com/o/r/pull/9"};
    if (m === "POST" && /\/pulls\/9\/reviews$/.test(p)){ st.reviewCalls++; const id = 1000 + st.reviewCalls; st.reviews[id] = review({id, updated_at:T, node_id:undefined, body:b.body, commit_id:b.commit_id}, b.body); return {id}; }
    if (m === "GET" && /\/pulls\/9\/reviews\/(\d+)$/.test(p)) return st.reviews[p.split("/").at(-1)];
    throw {status:404, code:"http_404", message:"unbekannt: " + p};
  }});
  t.ctx.GW_PORTS.git.account = async () => ({login:st.actor.login, user_id:st.actor.id});
  return {t, st};
}
(async () => {
  // Aufteilung: 0/1/100/101/140/250, disjunkt und lückenlos, Reihenfolge erhalten
  const {t:s0} = server(books(3)); const sp = s0.X.dlgSplit;
  for (const n of [1, 100, 101, 140, 250]){
    const all = books(n), groups = sp(all); assert(groups.every(g => g.length <= 100 && g.length > 0));
    assert.equal(groups.flat().join(), all.join()); assert.equal(new Set(groups.flat()).size, n);
  }
  assert.equal(sp(books(140)).map(g => g.length).join("+"), "100+40"); assert.equal(sp([]).length, 0);

  // Persönliche Anfrage für 140 Bücher: zwei Issues 100 + 40, je mit festem Vertrag; Bestätigung zeigt die Aufteilung; Pause zwischen den Schreibaufrufen
  let all = books(140), {t, st} = server(all, {actor:bea});
  t.X.DLG.sel = new Set(all); let made = await t.X.dlgCreateRequest();
  assert.equal(made.length, 2); assert.equal(st.issues.length, 2); assert.match(t.state.confirmations[0], /2 getrennte Anfragen angelegt \(100 \+ 40 Bücher\)/);
  const parsed = st.issues.map(i => JSON.parse(/```json\n([\s\S]+)\n```/.exec(i.body)[1]).book_branches); assert.equal(parsed.map(p => p.length).join("+"), "100+40");
  assert.equal(parsed.flat().join(), all.join()); assert.equal(st.issues[0].body, t.X.dlgRequestBody(info, bea, parsed[0]));
  assert(t.timers.filter(ms => ms >= 1000).length >= 2, "mindestens 1 s zwischen schreibenden Aufrufen: " + t.timers);
  // 100 Bücher: ein Issue ohne Rückfrage; 101: zwei; 0: Meldung statt „kein vorhandenes Buch“
  for (const [n, issues, asks] of [[100, 1, 0], [101, 2, 1]]){
    ({t, st} = server(books(n), {actor:bea})); t.X.DLG.sel = new Set(books(n)); await t.X.dlgCreateRequest(); assert.equal(st.issues.length, issues); assert.equal(t.state.confirmations.length, asks);
  }
  ({t, st} = server(books(3), {actor:bea})); t.X.DLG.sel = new Set(); await assert.rejects(t.X.dlgCreateRequest(), e => /kein Buch gewählt/.test(e.message)); assert.equal(st.issueCalls, 0);
  // Rückfrage abgelehnt: nichts geschrieben
  ({t, st} = server(all, {actor:bea})); t.state.confirm = false; t.X.DLG.sel = new Set(all); assert.equal((await t.X.dlgCreateRequest()).length, 0); assert.equal(st.issueCalls, 0); assert.equal(st.label, false);
  // Teilfehler: erste Gruppe angelegt, zweite scheitert → Meldung nennt das Angelegte, Auswahl = verbleibende 40, keine Wiederholung der ersten
  ({t, st} = server(all, {actor:bea, hook:(m, p, b, s) => { if (m === "POST" && p.endsWith("/issues") && s.issueCalls === 1) throw {status:500, code:"server_unavailable", message:"Serverfehler"}; }}));
  t.X.DLG.sel = new Set(all); await assert.rejects(t.X.dlgCreateRequest(), e => /Anfrage 2 von 2 gescheitert.*Angelegt: #100.*Noch offen: 40 Bücher/.test(e.message));
  assert.equal(st.issues.length, 1); assert.equal(t.X.DLG.sel.size, 40); assert.equal([...t.X.DLG.sel][0], "buch/b100");
  // Fehler bei der ersten Gruppe: nichts angelegt, Auswahl unverändert
  ({t, st} = server(all, {actor:bea, hook:(m, p) => { if (m === "POST" && p.endsWith("/issues")) throw {status:403, code:"http_403", message:"verweigert"}; }}));
  t.X.DLG.sel = new Set(all); await assert.rejects(t.X.dlgCreateRequest()); assert.equal(t.X.DLG.sel.size, 140);
  // Rate-Limit mit Retry-After: einmal warten und wiederholen, nichts doppelt
  let limited = 0;
  ({t, st} = server(books(3), {actor:bea, hook:(m, p) => { if (m === "POST" && p.endsWith("/issues") && !limited++) throw {status:403, code:"http_403", message:"You have exceeded a secondary rate limit", retryAfter:7}; }}));
  t.X.DLG.sel = new Set(books(3)); await t.X.dlgCreateRequest(); assert.equal(st.issues.length, 1); assert(t.timers.includes(7000), "wartet Retry-After ab: " + t.timers);
  ({t, st} = server(books(3), {actor:bea, hook:(m, p) => { if (m === "POST" && p.endsWith("/issues")) throw {status:429, code:"http_429", message:"zu viele", retryAfter:3600}; }}));
  t.X.DLG.sel = new Set(books(3)); await assert.rejects(t.X.dlgCreateRequest(), e => /begrenzt/.test(e.message)); assert.equal(st.issues.length, 0);

  // Direkter Eigentümerlauf: alle 140 Bücher ohne Grenze, ein Träger-PR, Reviews seriell mit Pause, alle bestätigt gültig
  ({t, st} = server(all)); t.X.DLG.target = bea; t.X.DLG.sel = new Set(all);
  await t.X.dlgGrant(); const res = t.X.DLG.result;
  assert.equal(res.rows.length, 140); assert(res.rows.every(r => r.ok && r.state === "valid")); assert.equal(st.reviewCalls, 140);
  assert.equal(t.calls.filter(c => c.method === "POST" && c.p.endsWith("/pulls")).length, 1, "ein Träger-PR");
  assert(t.timers.filter(ms => ms >= 1000).length >= 140, "Pause vor jedem schreibenden Aufruf nach dem ersten: " + t.timers.length);
  assert.match(t.state.confirmations[0], /… und 130 weitere/);
  // Fehler nach dem ersten Teil: Review 51 scheitert, die übrigen laufen weiter, nichts doppelt
  ({t, st} = server(all, {hook:(m, p, b, s) => { if (m === "POST" && /\/reviews$/.test(p) && s.reviewCalls === 50 && !s.failed){ s.failed = true; throw {status:500, code:"server_unavailable", message:"Serverfehler"}; } }}));
  t.X.DLG.target = bea; t.X.DLG.sel = new Set(all); await t.X.dlgGrant();
  const rows = t.X.DLG.result.rows; assert.equal(rows.filter(r => !r.ok).length, 1); assert.match(rows[50].grund, /nicht abgegeben/); assert.equal(rows.filter(r => r.ok).length, 139); assert.equal(st.reviewCalls, 139, "das gescheiterte Review wurde nicht gezählt, kein Review doppelt");
  // Kontowechsel mitten im Lauf: kein weiterer Schreibaufruf, schon Erledigtes bleibt sichtbar
  const srv = server(all); srv.t.ctx.GW_PORTS.git.withAccount = async (a, run) => run(() => { if (srv.st.reviewCalls >= 60) throw {message:"Konto geändert."}; });
  srv.t.X.DLG.target = bea; srv.t.X.DLG.sel = new Set(all);
  await assert.rejects(srv.t.X.dlgGrant(), e => /Konto geändert\. Es wurden 60 von 140 Bevollmächtigungen abgegeben, geprüft sind 0; die übrigen 80 wurden nicht begonnen/.test(e.message));
  assert.equal(srv.st.reviewCalls, 60); assert.equal(srv.t.X.DLG.result.rows.length, 60);
  console.log("bevollmaechtigung-gross.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
