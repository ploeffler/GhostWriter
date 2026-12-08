// #1037: Drei Prüfzustände (gültig / ungültig / nicht prüfbar) mit GraphQL-Originalprüfung wie ReviewAuthority; Anzeige und Abschluss nutzen denselben Zustand.
"use strict";
const assert = require("node:assert/strict");
const {load, owner, bea, info, review, gqlNode, bodyOf} = require("./dlg-harness.cjs");
const body = bodyOf(bea, "buch/a"), exp = JSON.parse(body);
const mk = (rv, gql) => load({rest:async (m, p) => {
  if (m === "GET" && /pulls\/9\/reviews\/5$/.test(p)) return rv;
  if (m === "POST" && p === "/graphql"){ if (gql instanceof Error || gql && gql.throw) throw gql.throw; return typeof gql === "function" ? gql() : gql; }
  throw {status:404, code:"http_404", message:"nf"};
}});
const check = async (rv, gql) => { const t = mk(rv, gql); const c = await t.X.dlgCheck(info, 9, 5, exp); t.c = c; return c; };
(async () => {
  // Kern des Fehlers: REST-Review OHNE updated_at, mit node_id; GraphQL unverändert → gültig
  let rv = review({updated_at:undefined}, body);
  let c = await check(rv, gqlNode({}, rv)); assert.equal(c.state, "valid"); assert.equal(c.ok, true);
  // dieselbe Antwort ohne erreichbares GraphQL: nicht prüfbar, weder gültig noch ungültig
  c = await check(rv, {throw:{status:404, code:"http_404", message:"x"}}); assert.equal(c.state, "unverifiable"); assert.equal(c.ok, false); assert.match(c.grund, /Änderungszeit.*GraphQL/);
  c = await check(rv, {throw:{code:"offline", message:"Keine Verbindung"}}); assert.equal(c.state, "unverifiable");
  // ohne node_id und ohne updated_at: ebenfalls nicht prüfbar
  c = await check(review({updated_at:undefined, node_id:undefined}, body), null); assert.equal(c.state, "unverifiable");
  // GraphQL nicht erreichbar, aber REST-Änderungszeit vorhanden: wie bisher gültig bzw. ungültig
  rv = review({}, body); c = await check(rv, {throw:{status:502, code:"server_unavailable", message:"x"}}); assert.equal(c.state, "valid");
  c = await check(review({updated_at:"2026-12-03T11:00:00Z"}, body), {throw:{status:404, code:"x", message:"x"}}); assert.equal(c.state, "invalid"); assert.match(c.grund, /bearbeitet/);
  // nachträglich oder fremd bearbeitet → ungültig; eigene Entwurfskorrektur vor dem Absenden zulässig
  rv = review({}, body);
  c = await check(rv, gqlNode({lastEditedAt:"2026-12-03T11:00:00Z", editor:{login:"eig", databaseId:1}}, rv)); assert.equal(c.state, "invalid"); assert.match(c.grund, /bearbeitet/);
  c = await check(rv, gqlNode({lastEditedAt:"2026-12-03T09:00:00Z", editor:{login:"fremd", databaseId:99}}, rv)); assert.equal(c.state, "invalid");
  c = await check(rv, gqlNode({lastEditedAt:"2026-12-03T09:00:00Z", editor:{login:"eig", databaseId:1}}, rv)); assert.equal(c.state, "valid", "eigene Entwurfskorrektur vor dem Absenden");
  // abweichender Originalreview (Text, Autor, Commit, PR, Repository, Zustand) → ungültig
  for (const over of [{body:"anderer Text"}, {author:{login:"cy", databaseId:8}}, {commit:{oid:"b".repeat(40)}}, {pullRequest:{number:10, repository:{databaseId:42, nameWithOwner:"o/r"}}},
    {pullRequest:{number:9, repository:{databaseId:43, nameWithOwner:"o/r"}}}, {pullRequest:{number:9, repository:{databaseId:42, nameWithOwner:"o/x"}}}, {state:"APPROVED"}, {id:"PRR_fremd"}]){
    c = await check(rv, gqlNode(over, rv)); assert.equal(c.state, "invalid", JSON.stringify(over));
  }
  // Fehler, Teilantworten, fehlende Felder, fehlender Knoten → nicht prüfbar, nie gültig
  c = await check(rv, {data:{node:null}}); assert.equal(c.state, "unverifiable");
  c = await check(rv, {errors:[{message:"x"}], data:null}); assert.equal(c.state, "unverifiable");
  const partial = gqlNode({}, rv); partial.errors = [{message:"teilweise"}]; c = await check(rv, partial); assert.equal(c.state, "unverifiable");
  const noEdit = gqlNode({}, rv); delete noEdit.data.node.editor; c = await check(rv, noEdit); assert.equal(c.state, "unverifiable", "fehlendes Feld ≠ explizites null");
  c = await check(rv, {}); assert.equal(c.state, "unverifiable");
  // zurückgenommen, gelöscht → ungültig; Abruffehler des Reviews → nicht prüfbar
  c = await check(review({state:"DISMISSED"}, body), null); assert.equal(c.state, "invalid"); assert.match(c.grund, /zurückgenommen/);
  let t = load({rest:async () => { throw {status:404, code:"http_404", message:"nf"}; }}); c = await t.X.dlgCheck(info, 9, 5, exp); assert.equal(c.state, "invalid");
  t = load({rest:async () => { throw {status:403, code:"http_403", message:"Resource not accessible"}; }}); c = await t.X.dlgCheck(info, 9, 5, exp); assert.equal(c.state, "unverifiable"); assert.match(c.grund, /nicht abrufbar/);
  t = load({rest:async () => { throw {code:"offline", message:"Keine Verbindung"}; }}); c = await t.X.dlgCheck(info, 9, 5, exp); assert.equal(c.state, "unverifiable");
  // GraphQL gültig, aber Text/Verfasser falsch: weiterhin ungültig (Prüfgrenzen nicht gelockert)
  rv = review({user:bea}, body); c = await check(rv, gqlNode({}, rv)); assert.equal(c.state, "invalid"); assert.match(c.grund, /Eigentümer/);
  rv = review({}, bodyOf(bea, "buch/anderes")); c = await check(rv, gqlNode({}, rv)); assert.equal(c.state, "invalid"); assert.match(c.grund, /Text/);

  // Anzeige und Lauf: dieselben Zustände. Bestandsliste, Ergebnistabelle, Anfrage bleibt bei „nicht prüfbar“ offen und erzeugt keine neuen Reviews.
  const rvA = review({id:5, updated_at:undefined}, body), rvB = review({id:6}, bodyOf({id:8, login:"cy"}, "buch/b")), rvC = review({id:7, state:"DISMISSED"}, bodyOf({id:9, login:"dd"}, "buch/c"));
  let gqlOn = false;
  t = load({libBooks:["buch/a", "buch/b", "buch/c"], rest:async (m, p) => {
    if (m === "GET" && /pulls\?state=all/.test(p)) return [{number:9, title:"GhostWriter: Bevollmächtigung x"}];
    if (m === "GET" && /pulls\/9\/reviews\?/.test(p)) return [rvA, rvB, rvC];
    if (m === "GET" && /pulls\/9\/reviews\/(\d+)$/.test(p)) return [rvA, rvB].find(x => String(x.id) === p.split("/").at(-1));
    if (m === "POST" && p === "/graphql"){ if (!gqlOn) throw {status:404, code:"http_404", message:"x"}; return gqlNode({}, rvA); }
    throw {status:404, code:"http_404", message:"nf"};
  }});
  let ex = await t.X.dlgExisting(info);
  assert.equal(ex.map(e => e.state).join(), "unverifiable,valid,invalid"); assert.equal(ex[0].ok, false);
  assert.equal(t.calls.filter(c => c.method === "POST" && c.p !== "/graphql").length, 0, "Prüfen schreibt nichts");
  gqlOn = true; t.calls.length = 0; ex = await t.X.dlgExisting(info); assert.equal(ex[0].state, "valid", "mit erreichbarem GraphQL gültig");
  console.log("bevollmaechtigung-pruefung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
