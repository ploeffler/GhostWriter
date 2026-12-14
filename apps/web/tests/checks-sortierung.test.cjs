// #984: echte YAML-Daten beim Laden vereinheitlichen; Karte und Verlauf jüngste zuerst.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const yaml = `checks:
  - {id: alt, kind: language, result: passed, scope: [s1], date: 2026-11-30}
  - {id: ohne1, kind: language, result: passed, scope: [s1], date: "2026-12-03"}
  - {id: frueh, kind: language, result: passed, scope: [s1], date: 2026-12-03, time: "09:10"}
  - {id: spaet1, kind: language, result: passed, scope: [s1], date: "2026-12-03", time: "17:30"}
  - {id: spaet2, kind: language, result: passed, scope: [s1], date: 2026-12-03, time: "17:30"}
  - {id: ohne2, kind: language, result: passed, scope: [s1], date: "2026-12-03"}
  - {id: neu, kind: language, result: passed, scope: [s1], date: "2026-12-04", time: "08:00"}
`;
const ctx = {window:{}, console, GW_PORTS:{}, chapters:() => [],
  allSecs:() => [{c:{id:"c1"}, s:{id:"s1"}}], cached:() => null,
  getFile:async p => ({text:p === "editorial/checks.yml" ? yaml : p === "ghostwriter.yml" ? "structure: {chapters: []}" : p === "ghostwriter-index.json" ? '{"project":{},"chapters":[]}' : ""})};
vm.createContext(ctx);
vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx);
ctx.window.jsyaml = ctx.jsyaml;
vm.runInContext(["s01-kern.js", "s04-pruefprotokoll.js", "s06-darstellung.js", "s07-laden.js"].map(f => read("shared/" + f)).join("\n") +
  "\nthis.X = {S, loadBookData, checksCard, recentText, historyFor, rankOf};", ctx);
const X = ctx.X;
(async () => {
  const parsed = ctx.window.jsyaml.load(yaml);
  assert.equal(Object.prototype.toString.call(parsed.checks[0].date), "[object Date]", "reale YAML-Datumserkennung im Test");
  await X.loadBookData("buch/test");
  assert.equal(X.S.checks[0].date, "2026-11-30", "unquotiertes YAML-Datum wird als ISO-Text geladen");
  assert.ok(X.S.checks.every(e => typeof e.date === "string"));
  X.S.checks.forEach(e => { e.report = e.id; });
  const expected = ["neu", "spaet2", "spaet1", "frueh", "ohne2", "ohne1", "alt"];
  const card = await X.checksCard();
  assert.match(card, /chk-table/, "Prüfungen stehen in der Tabelle");
  assert.match(card, /data-report="neu"/, "neueste Prüfung je Art steht in der Tabelle");
  assert.doesNotMatch(card, /data-report="alt"/, "ältere Prüfungen derselben Art stehen nicht in der Tabelle");
  assert.match(card, /04\.12\.2026/, "Datum der neuesten Prüfung sichtbar");
  assert.match(card, /Sprachlektorat/);
  assert.match(X.recentText(), /2026-12-04/);
  assert.deepEqual(Array.from(X.historyFor(["s1"]), e => e.CK_ID), expected.slice(1), "Abschnittsverlauf nutzt dieselbe Reihenfolge");
  // Gleiches Datum ohne Uhrzeiten: Liste gibt die Reihenfolge vor, jüngster Eintrag oben.
  X.S.checks = [{id:"eins", date:"2026-12-03"}, {id:"zwei", date:"2026-12-03"}];
  assert.ok(X.rankOf(X.S.checks[1], 1) > X.rankOf(X.S.checks[0], 0));
  X.S.checks = [{id:"tension1", kind:"analysis:tension", result:"passed_with_notes", scope:["s1"], date:"2026-12-05", report:"analysis/tension/run-001.md"}];
  const tensionCard = await X.checksCard();
  assert.match(tensionCard, /Spannung und Tempo/, "Spannungsanalyse hat einen lesbaren Namen");
  assert.match(tensionCard, /ASPK/, "Spannungsanalyse hat ein Kürzel");
  assert.match(tensionCard, /data-kind="analysis:tension"/, "Spannungsanalyse steht in der Prüfungstabelle");
  console.log("checks-sortierung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
