// #1026: bestehende Bevollmächtigungen vollständig lesen (alle PR- und Review-Seiten), unvollständig ehrlich anzeigen, Fehler ≠ leer, historische Branches kennzeichnen.
"use strict";
const assert = require("node:assert/strict");
const {load, owner, bea, info, review, gqlNode, bodyOf, T} = require("./dlg-harness.cjs");
const TITLE = "GhostWriter: Bevollmächtigung bea (1 Buch)";
const mkRv = (id, branch) => review({id, node_id:undefined}, bodyOf(bea, branch));
/* Repository mit `n` PRs (neueste zuerst); Träger an den Positionen `carriers` (1-basiert) mit je `perCarrier` Reviews */
function repo(n, carriers, perCarrier, extra){
  extra = extra || {}; const prs = Array.from({length:n}, (_, i) => ({number:n - i, title:carriers[i + 1] ? TITLE : "Anderes " + (n - i)})), reviews = {}, log = {pr:[], rv:[]};
  const t = load({libBooks:["buch/neu"], shelf:["buch/neu"], rest:async (m, p) => {
    let g;
    if (m === "GET" && (g = /\/pulls\?state=all&per_page=100&page=(\d+)$/.exec(p))){ log.pr.push(+g[1]); if (extra.failPrPage === +g[1] && !extra.fixed) throw {status:502, code:"server_unavailable", message:"Bad Gateway"}; const k = (+g[1] - 1) * 100; return prs.slice(k, k + 100); }
    if (m === "GET" && (g = /\/pulls\/(\d+)\/reviews\?per_page=100&page=(\d+)$/.exec(p))){
      log.rv.push(`${g[1]}:${g[2]}`); if (extra.failReviews === +g[1] && !extra.fixed) throw {status:403, code:"http_403", message:"Resource not accessible"};
      const all = reviews[g[1]] || (reviews[g[1]] = Array.from({length:perCarrier}, (_, i) => mkRv(+g[1] * 1000 + i, i % 2 ? "buch/alt" + i : "buch/neu"))), k = (+g[2] - 1) * 100; return all.slice(k, k + 100);
    }
    if (m === "GET" && (g = /\/pulls\/(\d+)\/reviews\/(\d+)$/.exec(p))) return (reviews[g[1]] || []).find(x => String(x.id) === g[2]);
    throw {status:404, code:"http_404", message:"nf " + p};
  }});
  return {t, log, extra};
}
(async () => {
  // Träger erst auf Seite 3 (PR 133 hinter über 200 neueren PRs): wird gefunden, vollständig, kein Limit von 50 PRs oder 12 Trägern
  let {t, log} = repo(250, {230:1}, 2); let ex = await t.X.dlgExisting(info);
  assert.equal(ex.length, 2); assert.equal(ex.complete, true); assert.equal(ex.error, ""); assert.equal(log.pr.join(), "1,2,3"); assert.equal(ex.scan.prsRead, 250);
  // leere Treffer auf Seite 1 und 2, Treffer erst auf Seite 3 sind dasselbe Ergebnis; ohne jeden Treffer erst nach vollständigem Lauf „leer, vollständig“
  ({t, log} = repo(250, {}, 0)); ex = await t.X.dlgExisting(info); assert.equal(ex.length, 0); assert.equal(ex.complete, true); assert.equal(log.pr.join(), "1,2,3");
  // genau 100 PRs: eine Folgeseite bestätigt das Ende
  ({t, log} = repo(100, {1:1}, 1)); ex = await t.X.dlgExisting(info); assert.equal(ex.complete, true); assert.equal(log.pr.join(), "1,2");
  // mehr als 12 Träger, mehr als 100 Reviews je Träger (zweite Review-Seite), mehr als 60 Nachweise
  const many = {}; for (let i = 1; i <= 15; i++) many[i * 3] = 1;
  ({t, log} = repo(60, many, 130)); ex = await t.X.dlgExisting(info);
  assert.equal(ex.scan.carriers, 15); assert.equal(ex.length, 15 * 130); assert(log.rv.includes("58:2"), "zweite Review-Seite gelesen"); assert.equal(ex.complete, true);
  // Arbeitsschritte: bei vielen PRs endet ein Schritt nach 5 Seiten als „unvollständig“, Weiterladen setzt fort ohne Wiederholung
  ({t, log} = repo(1250, {1200:1}, 1)); let sc = t.X.dlgScanNew(); await t.X.dlgScanStep(info, sc);
  assert.equal(sc.complete, false); assert.equal(sc.error, ""); assert.equal(sc.prsRead, 500); assert.equal(sc.items.length, 0);
  await t.X.dlgScanStep(info, sc); assert.equal(sc.complete, false); await t.X.dlgScanStep(info, sc);
  assert.equal(sc.complete, true); assert.equal(sc.items.length, 1); assert.equal(log.pr.join(), "1,2,3,4,5,6,7,8,9,10,11,12,13", "keine Seite doppelt gelesen");
  // Fehler auf einer späteren PR-Seite: bisherige Funde bleiben, Ergebnis unvollständig MIT Fehler (nicht leer); Weiterladen holt nach
  const e1 = repo(250, {10:1, 240:1}, 1, {failPrPage:3}); ex = await e1.t.X.dlgExisting(info); assert.equal(ex.complete, false); assert.match(ex.error, /Bad Gateway|502|erreichbar|GitHub/i); assert.equal(ex.length, 1);
  e1.extra.fixed = true; await e1.t.X.dlgScanStep(info, ex.scan); assert.equal(ex.scan.complete, true); assert.equal(ex.scan.items.length, 2); assert.equal(e1.log.pr.filter(p => p === 1).length, 1, "Seite 1 nicht erneut");
  // Fehler beim Review-Abruf wird nicht als leere Liste verschluckt
  const e2 = repo(10, {5:1}, 3, {failReviews:6}); ex = await e2.t.X.dlgExisting(info); assert.equal(ex.complete, false); assert.match(ex.error, /Resource not accessible/); assert.equal(ex.length, 0);
  e2.extra.fixed = true; await e2.t.X.dlgScanStep(info, ex.scan); assert.equal(ex.scan.complete, true); assert.equal(ex.scan.items.length, 3);
  // zurückgenommenes Review wird gekennzeichnet; Nicht-Nachweise werden übersprungen
  const dis = load({rest:async (m, p) => /\/pulls\?state=all/.test(p) ? [{number:4, title:TITLE}] : /reviews\?per_page/.test(p) ? [Object.assign(mkRv(77, "buch/neu"), {state:"DISMISSED"}), {id:78, state:"COMMENTED", body:"Hallo"}] : null});
  ex = await dis.X.dlgExisting(info); assert.equal(ex.length, 1); assert.equal(ex[0].state, "invalid"); assert.match(ex[0].grund, /zurückgenommen/); assert.equal(ex.complete, true);
  // Anzeige: Ansicht zeigt „unvollständig“ statt „keine vorhanden“, historische Branches gekennzeichnet, Weiterladen-Knopf; Aufruf nur lesend
  const v = repo(250, {230:1}, 2, {failPrPage:3}); v.t.X.DLG.owner = null;
  const st = {key:"o/r", token:"t", info, me:owner, owner:true}; v.t.X.DLG.owner = st;
  v.t.ctx.GW_PORTS.git.repoInfo = async () => info;
  const origRest = v.t.ctx.rest; v.t.ctx.rest = async (m, p, b) => p === "/user" ? owner : /\/issues\?/.test(p) ? [] : origRest(m, p, b);
  await v.t.X.dlgView(); let html = v.t.elements.app.innerHTML;
  assert.match(html, /Unvollständig: /); assert.match(html, /data-act="dlg-more"/); assert.doesNotMatch(html, /Keine Bevollmächtigungen gefunden/); assert.match(html, /nicht vollständig gelesen/);
  v.extra.fixed = true; v.t.X.DLG.owner = st; await v.t.X.dlgScanStep(info, v.t.X.DLG.scan); v.t.X.DLG.existing = v.t.X.DLG.scan.items.slice(); await v.t.X.dlgView(); html = v.t.elements.app.innerHTML;
  assert.doesNotMatch(html, /data-act="dlg-more"/); assert.match(html, /Historischer Buchbranch, nicht im aktuellen Regal/); assert.equal((html.match(/Historischer Buchbranch/g) || []).length, 1, "nur der Branch außerhalb des Regals");
  assert(v.t.calls.filter(c => c.method !== "GET" && c.p !== "/graphql").length === 0, "Lesen schreibt nichts");
  console.log("bevollmaechtigung-bestand.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
