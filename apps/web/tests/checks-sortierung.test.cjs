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
const ids = html => Array.from(html.matchAll(/data-report="([^\"]+)"/g), m => m[1]);
(async () => {
  const parsed = ctx.window.jsyaml.load(yaml);
  assert.equal(Object.prototype.toString.call(parsed.checks[0].date), "[object Date]", "reale YAML-Datumserkennung im Test");
  await X.loadBookData("buch/test");
  assert.equal(X.S.checks[0].date, "2026-11-30", "unquotiertes YAML-Datum wird als ISO-Text geladen");
  assert.ok(X.S.checks.every(e => typeof e.date === "string"));
  X.S.checks.forEach(e => { e.report = e.id; });
  const expected = ["neu", "spaet2", "spaet1", "frueh", "ohne2", "ohne1", "alt"];
  assert.deepEqual(ids(X.checksCard()), expected.slice(0, 5), "erste fünf: Datum, Uhrzeit und zuletzt eingetragen zuerst");
  X.S.showAll = true;
  const all = X.checksCard();
  assert.deepEqual(ids(all), expected, "Alle Prüfungen behält dieselbe Reihenfolge");
  assert.equal((all.match(/03\.12\.2026/g) || []).length, 5, "Datum jedes gemischten Eintrags sichtbar");
  assert.match(all, /30\.11\.2026/); assert.match(all, /04\.12\.2026/);
  assert.match(X.recentText(), /2026-12-04/);
  assert.deepEqual(Array.from(X.historyFor(["s1"]), e => e.CK_ID), expected.slice(1), "Abschnittsverlauf nutzt dieselbe Reihenfolge");
  // Gleiches Datum ohne Uhrzeiten: Liste gibt die Reihenfolge vor, jüngster Eintrag oben.
  X.S.checks = [{id:"eins", date:"2026-12-03"}, {id:"zwei", date:"2026-12-03"}];
  assert.ok(X.rankOf(X.S.checks[1], 1) > X.rankOf(X.S.checks[0], 0));
  console.log("checks-sortierung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
