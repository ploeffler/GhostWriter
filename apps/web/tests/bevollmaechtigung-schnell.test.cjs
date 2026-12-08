// #1055/#1058: Bevollmächtigen schneller (erst alle Reviews schreiben, dann gesammelt und begrenzt parallel prüfen), Lesen über Suche und gebündeltes GraphQL, Baum nach Serien.
// Aufruf: node apps/web/tests/bevollmaechtigung-schnell.test.cjs
"use strict";
const assert = require("node:assert/strict");
const {load, owner, bea, info, review, gqlNode, bodyOf, T} = require("./dlg-harness.cjs");
const books = n => Array.from({length:n}, (_, i) => "buch/b" + String(i).padStart(3, "0"));
const TITLE = "GhostWriter: Bevollmächtigung bea (1 Buch)";
const tick = () => new Promise(r => setImmediate(r));

/* Server-Attrappe für den Schreiblauf; `log` hält die Reihenfolge aller Aufrufe, `flight` die gleichzeitig offenen Leseaufrufe */
function server(all, extra){
  extra = extra || {}; const st = {reviews:{}, reviewCalls:0, log:[], flight:0, maxFlight:0, memberCalls:0, graphql:0};
  const t = load({libBooks:all, shelf:all, rest:async (m, p, b) => {
    const read = m === "GET" && /\/pulls\/9\/reviews\/\d+$/.test(p) || p === "/graphql" || /\/memberships\//.test(p);
    st.log.push(m + " " + p);
    if (extra.hook) await extra.hook(m, p, b, st);
    if (read){ st.flight++; st.maxFlight = Math.max(st.maxFlight, st.flight); await tick(); await tick(); }
    try {
      if (m === "GET" && p === "/user") return owner;
      if (m === "GET" && /^\/users\//.test(p)) return bea;
      if (m === "GET" && /\/git\/ref\/heads\/(.+)$/.test(p)) return {object:{sha:"a".repeat(40)}};
      if (m === "GET" && /\/git\/commits\//.test(p)) return {tree:{sha:"b".repeat(40)}};
      if (m === "POST" && p.endsWith("/git/commits")) return {sha:"c".repeat(40)};
      if (m === "POST" && p.endsWith("/git/refs")) return {};
      if (m === "POST" && p.endsWith("/pulls")) return {number:9, html_url:"https://github.com/o/r/pull/9"};
      if (m === "POST" && /\/pulls\/9\/reviews$/.test(p)){ st.reviewCalls++; const id = 1000 + st.reviewCalls; st.reviews[id] = review({id, node_id:"PRR_" + id, body:b.body, commit_id:b.commit_id}, b.body); return {id}; }
      if (m === "GET" && /\/pulls\/9\/reviews\/(\d+)$/.test(p)) return st.reviews[p.split("/").at(-1)];
      if (m === "POST" && p === "/graphql"){ st.graphql++; const rv = Object.values(st.reviews).find(r => r.node_id === b.variables.id); return gqlNode({}, rv); }
      if (m === "GET" && /\/memberships\//.test(p)){ st.memberCalls++; return {state:"active", role:"admin", user:{id:1}}; }
      throw {status:404, code:"http_404", message:"unbekannt: " + p};
    } finally { if (read) st.flight--; }
  }});
  return {t, st};
}
const order = log => { const w = log.map((l, i) => /^POST .*\/pulls\/9\/reviews$/.test(l) ? i : -1).filter(i => i >= 0), r = log.map((l, i) => /\/pulls\/9\/reviews\/\d+$|graphql/.test(l) ? i : -1).filter(i => i >= 0); return {lastWrite:Math.max(...w), firstRead:Math.min(...r), writes:w.length, reads:r.length}; };

(async () => {
  const all = books(140);
  // 1. Reihenfolge: alle 140 Schreibaufrufe vor der ersten Prüfung; Pause je Schreibaufruf bleibt; höchstens 6 Prüfungen gleichzeitig, aber mehr als eine
  let {t, st} = server(all); t.X.DLG.target = bea; t.X.DLG.sel = new Set(all);
  await t.X.dlgGrant(); let res = t.X.DLG.result, o = order(st.log);
  assert.equal(o.writes, 140); assert(o.lastWrite < o.firstRead, "erst alle Reviews schreiben, dann prüfen"); assert(o.reads >= 140);
  assert(st.maxFlight > 1 && st.maxFlight <= 6, "begrenzte Parallelität: " + st.maxFlight);
  assert(res.rows.every(r => r.ok && r.state === "valid")); assert.equal(res.written, 140); assert.equal(res.checked, 140); assert.equal(res.phase, "done");
  assert(t.timers.filter(ms => ms >= 1000).length >= 140, "Pause vor jedem Schreibaufruf");
  assert.equal(JSON.stringify(res.rows.map(r => r.branch)), JSON.stringify(all), "Reihenfolge der Ergebnisliste bleibt");

  // 2. Abbruch während des Schreibens: nichts geprüft, nichts weiter geschrieben, Meldung nennt abgegeben/geprüft
  ({t, st} = server(all)); t.ctx.GW_PORTS.git.withAccount = async (a, run) => run(() => { if (st.reviewCalls >= 10) throw {message:"Konto geändert."}; });
  t.X.DLG.target = bea; t.X.DLG.sel = new Set(all);
  await assert.rejects(t.X.dlgGrant(), e => /Konto geändert\. Es wurden 10 von 140 Bevollmächtigungen abgegeben, geprüft sind 0; die übrigen 130 wurden nicht begonnen\./.test(e.message));
  assert.equal(st.reviewCalls, 10); assert.equal(st.log.filter(l => /pulls\/9\/reviews\/\d+$|graphql/.test(l)).length, 0, "vor dem Abbruch keine Prüfung");
  assert.equal(t.X.DLG.result.written, 10);

  // 3. Abbruch während der Prüfung: alles abgegeben, Prüfung endet, kein weiterer Schreibaufruf
  ({t, st} = server(all)); let reads = 0;
  t.ctx.GW_PORTS.git.withAccount = async (a, run) => run(() => { if (st.reviewCalls >= 140 && ++reads > 30) throw {message:"Konto geändert."}; });
  t.X.DLG.target = bea; t.X.DLG.sel = new Set(all);
  await assert.rejects(t.X.dlgGrant(), e => /Konto geändert\. Es wurden 140 von 140 Bevollmächtigungen abgegeben, geprüft sind \d+\./.test(e.message) && !/nicht begonnen/.test(e.message));
  assert.equal(st.reviewCalls, 140); res = t.X.DLG.result; assert(res.checked >= 1 && res.checked < 140, "teilweise geprüft: " + res.checked);
  assert(res.rows.filter(r => !r.ok).every(r => /Prüfung steht noch aus/.test(r.grund)), "Ungeprüftes ist gekennzeichnet, nicht „gültig“");

  // 4. Rate-Limit mit Retry-After beim Schreiben: einmal warten; bleibt es begrenzt, endet das Schreiben, Geschriebenes wird geprüft, Rest nicht begonnen
  let lim = 0;
  ({t, st} = server(books(20), {hook:(m, p, b, s) => { if (m === "POST" && /\/reviews$/.test(p) && s.reviewCalls === 5 && lim++ < 1) throw {status:403, code:"http_403", message:"secondary rate limit", retryAfter:9}; }}));
  t.X.DLG.target = bea; t.X.DLG.sel = new Set(books(20)); await t.X.dlgGrant(); assert(t.timers.includes(9000)); assert.equal(st.reviewCalls, 20, "nach Retry-After weitergeschrieben, nichts doppelt");
  lim = -100;
  ({t, st} = server(books(20), {hook:(m, p, b, s) => { if (m === "POST" && /\/reviews$/.test(p) && s.reviewCalls === 5) throw {status:429, code:"http_429", message:"zu viele", retryAfter:3600}; }}));
  t.X.DLG.target = bea; t.X.DLG.sel = new Set(books(20));
  await assert.rejects(t.X.dlgRun(info, bea, books(20), null), e => e.code === "rate_limit" && /Es wurden 5 von 20 Bevollmächtigungen abgegeben, geprüft sind 5; die übrigen 15 wurden nicht abgegeben/.test(e.message));
  assert.equal(st.reviewCalls, 5); assert(t.X.DLG.result.rows.slice(0, 5).every(r => r.ok)); assert.equal(t.X.DLG.result.rows.length, 6);

  // 5. Mitgliedschaft einer Organisation: einmal je Lauf, nicht je Buch
  const org = Object.assign({}, info, {owner:{id:50, login:"org", type:"Organization"}});
  ({t, st} = server(books(30))); await t.X.dlgRun(org, bea, books(30), null); assert.equal(st.memberCalls, 1, "Mitgliedschaft einmal gelesen: " + st.memberCalls); assert(t.X.DLG.result.rows.every(r => r.ok));

  // 6. Lesen: Suche statt Durchblättern, Reviews aus der Liste, GraphQL gebündelt (100 je Abfrage), Mitgliedschaft einmal
  const mkRv = i => review({id:5000 + i, node_id:"PRR_" + i}, bodyOf(bea, "buch/b" + String(i).padStart(3, "0")));
  function reader(n, extra){
    extra = extra || {}; const lg = [], rvs = Array.from({length:n}, (_, i) => mkRv(i));
    const t = load({rest:async (m, p, b) => {
      lg.push(m + " " + p); let g;
      if (extra.hook) await extra.hook(m, p, b, lg);
      if (m === "GET" && /^\/search\/issues\?/.test(p)){ if (extra.noSearch) throw {status:422, code:"http_422", message:"Validation Failed"}; const q = decodeURIComponent(p); assert.match(q, /repo:o\/r is:pr in:title "GhostWriter: Bevollmächtigung"/); return extra.search || {total_count:2, incomplete_results:false, items:[{number:9, title:TITLE, pull_request:{}}, {number:3, title:"GhostWriter: Bevollmächtigung anfragen", pull_request:{}}, {number:4, title:"Bevollmächtigung ohne Präfix", pull_request:{}}]}; }
      if (m === "GET" && /\/pulls\?state=all/.test(p)){ return [{number:9, title:TITLE}]; }
      if (m === "GET" && (g = /\/pulls\/(\d+)\/reviews\?per_page=100&page=(\d+)$/.exec(p))){ const k = (+g[2] - 1) * 100; return +g[1] === 9 ? rvs.slice(k, k + 100) : []; }
      if (m === "POST" && p === "/graphql"){
        if (b.variables.ids){ if (extra.gqlDown) throw {status:502, code:"server_unavailable", message:"bad"}; const nodes = b.variables.ids.map(id => extra.nullIds && extra.nullIds.includes(id) ? null : gqlNode({}, rvs.find(r => r.node_id === id)).data.node); return extra.partial ? {data:{nodes}, errors:[{message:"teilweise"}]} : {data:{nodes}}; }
        const rv = rvs.find(r => r.node_id === b.variables.id); return gqlNode({}, rv);
      }
      if (m === "GET" && /\/memberships\//.test(p)) return {state:"active", role:"admin", user:{id:1}};
      throw {status:404, code:"http_404", message:"unbekannt " + p};
    }});
    return {t, lg};
  }
  let r = reader(141); let ex = await r.t.X.dlgExisting(org);
  assert.equal(ex.length, 141); assert(ex.every(x => x.ok && x.state === "valid")); assert.equal(ex.complete, true); assert.equal(ex.error, ""); assert.equal(ex.scan.mode, "search");
  assert.equal(r.lg.filter(l => /\/pulls\?state=all/.test(l)).length, 0, "kein Durchblättern aller PRs"); assert.equal(r.lg.filter(l => /\/pulls\/\d+\/reviews\/\d+$/.test(l)).length, 0, "kein GET je Review");
  assert.equal(r.lg.filter(l => l === "POST /graphql").length, 2, "141 Reviews in 2 gebündelten Abfragen (100 + 41)"); assert.equal(r.lg.filter(l => /memberships/.test(l)).length, 1);
  assert.equal(ex.scan.queue.length, 0); assert.equal(ex.scan.carriers, 2, "nur Treffer, deren Titel wirklich mit dem Titelanfang beginnt (der Treffer „Bevollmächtigung ohne Präfix“ fällt heraus)");
  // 6b. Suche nicht verfügbar → Rückfall aufs Blättern, gleiches Ergebnis
  r = reader(5, {noSearch:true}); ex = await r.t.X.dlgExisting(info); assert.equal(ex.length, 5); assert.equal(ex.scan.mode, "paging"); assert(r.lg.some(l => /\/pulls\?state=all/.test(l)));
  // 6c. unvollständige / zu große / leere Suche → Rückfall
  for (const search of [{total_count:1, incomplete_results:true, items:[{number:9, title:TITLE, pull_request:{}}]}, {total_count:1500, incomplete_results:false, items:[]}, {total_count:0, incomplete_results:false, items:[]}]){
    r = reader(3, {search}); ex = await r.t.X.dlgExisting(info); assert.equal(ex.scan.mode, "paging"); assert.equal(ex.length, 3);
  }
  // 6d. frisch angelegter Träger-PR, den die Suche noch nicht kennt, wird trotzdem gelesen
  ({t, st} = server(books(2))); await t.X.dlgRun(info, bea, books(2), null);
  r = reader(2, {search:{total_count:1, incomplete_results:false, items:[{number:77, title:TITLE, pull_request:{}}]}}); ex = await r.t.X.dlgExisting(info); assert.equal(ex.scan.carriers, 1);
  // 6e. gebündelte GraphQL-Antwort mit Teilfehler / fehlendem Knoten / ausgefallen → einzeln nachgeprüft, gleiches Ergebnis; nie „gültig“ ohne Nachweis
  for (const extra of [{partial:true}, {nullIds:["PRR_1"]}, {gqlDown:true}]){
    r = reader(4, extra); ex = await r.t.X.dlgExisting(info); assert.equal(ex.length, 4); assert(ex.every(x => x.ok), JSON.stringify(extra));
    assert(r.lg.filter(l => l === "POST /graphql").length > (extra.nullIds ? 2 : 1) - 1, "Einzelabfragen als Rückfall");
  }
  // Knoten mit abweichendem Inhalt (bearbeitet) wird in der gebündelten Antwort als ungültig erkannt
  r = reader(3, {hook:async () => {}}); const orig = r.t.ctx.rest; r.t.ctx.rest = async (m, p, b) => { const x = await orig(m, p, b); if (b && b.variables && b.variables.ids){ x.data.nodes[1].lastEditedAt = "2027-01-01T00:00:00Z"; x.data.nodes[1].editor = {login:"x", databaseId:99}; } return x; };
  ex = await r.t.X.dlgExisting(info); assert.equal(ex.map(x => x.state).join(), "valid,invalid,valid"); assert.match(ex[1].grund, /bearbeitet/);
  // zurückgenommenes Review bleibt ungültig, Reihenfolge der Funde bleibt die der Review-Liste
  r = reader(3); const o2 = r.t.ctx.rest; r.t.ctx.rest = async (m, p, b) => { const x = await o2(m, p, b); if (Array.isArray(x) && /reviews\?/.test(p) && x[0]) x[0].state = "DISMISSED"; return x; };
  ex = await r.t.X.dlgExisting(info); assert.equal(ex[0].state, "invalid"); assert.equal(ex.map(x => x.branch).join(), "buch/b000,buch/b001,buch/b002");

  // 7. Baum nach Serien: Gruppen, Reihenfolge, Ordner-Haken (keins/einige/alle), Zähler
  const lib = {books:[{branch:"buch/a1", title:"A eins", series:"ser-a"}, {branch:"buch/a2", title:"A zwei", series:"ser-a"}, {branch:"buch/b1", title:"B eins", series:"ser-b"}, {branch:"buch/solo", title:"Solo"}],
    series:[{id:"ser-a", title:"Serie A", volumes:["buch/a2", "buch/a1"]}, {id:"ser-b", title:"Serie B", volumes:["buch/b1"]}]};
  const L = load({libBooks:[], rest:async () => null}); L.ctx.S.lib = lib;
  const ctx = L.ctx;
  const run = code => require("node:vm").runInContext(code, ctx);
  run("this.apiB = {dlgGroups, dlgSelTree, dlgSelRefresh, dlgSelect, dlgBooks, DLG, dlgDoneSet}");
  const B = ctx.apiB; B.DLG.books = B.dlgBooks();
  const groups = B.dlgGroups([...B.DLG.books, {branch:"buch/alt", title:"Alt"}]);
  assert.equal(groups.map(g => g.id + ":" + g.items.map(i => i.branch).join("|")).join(), ["ser-a:buch/a2|buch/a1", "ser-b:buch/b1", "_einzeln:buch/solo", "_alt:buch/alt"].join(), "Serienreihenfolge, Bände in Serienreihenfolge, Einzelne, nicht mehr im Regal");
  assert.equal(groups[2].title, "Einzelne Bücher");
  B.DLG.sel = new Set(["buch/a1"]); let html = B.dlgSelTree();
  assert.match(html, /Serie A<\/b> <span class="dim" data-dlg-n="ser-a">1 \/ 2 gewählt/); assert.match(html, /data-act="dlg-folder" data-f="ser-a"\s+aria-label/); assert.match(html, /Einzelne Bücher/); assert.doesNotMatch(html, /<details[^>]*\sopen[\s>]/, "Ordner anfangs zu");
  assert.match(html, /id="dlgFilter"/);
  // Fake-DOM: Haken am Ordner dreistufig, Zähler, Knopf; kein Neuaufbau (dlgView nicht aufgerufen)
  const mk = (data, extra) => Object.assign({dataset:data, checked:false, indeterminate:false, disabled:false, textContent:"", innerHTML:""}, extra || {});
  const bookIn = B.DLG.books.map(b => mk({b:b.branch})), folders = [mk({f:"ser-a"}), mk({f:"ser-b"}), mk({f:"_einzeln"})], counts = ["ser-a", "ser-b", "_einzeln"].map(id => mk({dlgN:id})), total = mk({}), go = mk({}), req = mk({});
  ctx.$ = id => id === "app" ? {querySelectorAll:sel => sel === 'input[data-act="dlg-book"]' ? bookIn : sel === 'input[data-act="dlg-folder"]' ? folders : sel === "[data-dlg-n]" ? counts : sel === "[data-dlg-count]" ? [total] : sel === '[data-act="dlg-go"]' ? [go] : sel === '[data-act="dlg-request"]' ? [req] : []} : null;
  B.DLG.target = bea; B.dlgSelect(["buch/a1", "buch/a2"], true);
  assert.equal(folders[0].checked, true); assert.equal(folders[0].indeterminate, false); assert.equal(folders[1].checked, false); assert.equal(counts[0].textContent, "2 / 2 gewählt"); assert.equal(total.textContent, "2 Bücher gewählt"); assert.equal(go.disabled, false);
  B.dlgSelect(["buch/a2"], false); assert.equal(folders[0].checked, false); assert.equal(folders[0].indeterminate, true); assert.equal(counts[0].textContent, "1 / 2 gewählt"); assert.equal(total.textContent, "1 Buch gewählt");
  B.dlgSelect(["buch/a1"], false); assert.equal(folders[0].indeterminate, false); assert.equal(total.textContent, "Kein Buch gewählt"); assert.equal(go.disabled, true); assert.equal(req.disabled, true);
  assert.equal(bookIn.filter(i => i.checked).length, 0);
  // „schon bevollmächtigt“ für das gewählte Zielkonto
  B.DLG.existing = [{login:"Bea", branch:"buch/a1", ok:true}, {login:"bea", branch:"buch/b1", ok:false}, {login:"anna", branch:"buch/solo", ok:true}];
  html = B.dlgSelTree(); assert.match(html, /A eins[\s\S]*?✓ schon bevollmächtigt/); assert.equal((html.match(/schon bevollmächtigt/g) || []).length, 1);

  // 8. Ansicht: Ergebnis und bestehende Bevollmächtigungen als Baum (Serie › Buch bzw. Konto › Serie › Buch), Ordner mit Problemen offen, übrige zu
  {
    r = reader(4); const V = r.t, orig = V.ctx.rest;
    V.ctx.S.lib = lib; V.ctx.rest = async (m, p, b) => p === "/user" ? owner : /\/issues\?/.test(p) ? [] : orig(m, p, b);
    V.ctx.GW_PORTS.git.repoInfo = async () => info; V.X.DLG.owner = {key:"o/r", token:"t", info, me:owner, owner:true};
    V.X.DLG.existing = [{login:"bea", branch:"buch/a1", pr:9, review:1, ok:true, state:"valid", grund:"", date:"2026-12-08"}, {login:"bea", branch:"buch/b1", pr:9, review:2, ok:false, state:"invalid", grund:"Review zurückgenommen", date:"2026-12-08"}, {login:"bea", branch:"buch/solo", pr:9, review:3, ok:true, state:"valid", grund:"", date:"2026-12-08"}];
    V.X.DLG.scan = {complete:true, error:"", mode:"search", carriers:1, prsRead:0, items:[]};
    V.X.DLG.result = {user:bea, pr:9, url:"u", total:3, written:3, checked:3, phase:"done", rows:[{branch:"buch/a1", review:1, ok:true, state:"valid", grund:""}, {branch:"buch/b1", review:2, ok:false, state:"invalid", grund:"zurückgenommen"}, {branch:"buch/solo", review:3, ok:true, state:"valid", grund:""}]};
    await V.X.dlgView(); const h = V.elements.app.innerHTML;
    assert.match(h, /3 von 3 abgegeben · 3 von 3 geprüft/);
    assert.match(h, /<details data-dlg-f="res\.ser-b"[^>]*open[^>]*>/, "Ergebnisordner mit Problem offen"); assert.doesNotMatch(h, /<details data-dlg-f="res\.ser-a"[^>]*\sopen/, "Ordner ohne Problem zu"); assert.match(h, /1 mit Problem/);
    assert.match(h, /<details data-dlg-f="ex\.bea"[^>]*open/); assert.match(h, /data-dlg-f="ex\.bea\.ser-b"[^>]*open/); assert.doesNotMatch(h, /data-dlg-f="ex\.bea\.ser-a"[^>]*\sopen/);
  }
  console.log("bevollmaechtigung-schnell.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
