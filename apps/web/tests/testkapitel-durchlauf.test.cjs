// Durchgehender Testkapitel-Durchlauf (#1035, Stufe 2): Recherche, Manuskript, Prüfungen, Hinweisbearbeitung, Nachprüfung als Gruppe bis zur Entscheidung.
// Der Ablauf steht in docs/QUALITAETSSICHERUNG.md, „Testkapitel-Durchlauf“; dieser Test geht ihn Schritt für Schritt durch.
// Aufruf: node apps/web/tests/testkapitel-durchlauf.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8"), shared = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
const ctx = {console, document:{}, esc:String, GW_PORTS:{}, crypto:require("node:crypto").webcrypto, TextEncoder, setTimeout, clearTimeout};
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(shared("s01-kern.js") + "\n" + shared("s03-abschnittsdateien.js") + "\n" + shared("s04-pruefprotokoll.js") + "\n" + read("nachpruefung-web.js") + `
const MEM = [];
function memOpen(pre){ MEM.push(pre); }
this.api = {npArten, npGruppe, npText, npMerkText, npMerken, S, MEM};
`, ctx);
const X = ctx.api, clone = x => JSON.parse(JSON.stringify(x));
const P1 = "chapters/01-der-hafen/sections/01-anfahrt.md", P2 = "chapters/01-der-hafen/sections/02-sturm.md";
const LABELS = {"sec-01-01":"1.1", "sec-01-02":"1.2"};
let n = 0;
const step = (name, fn) => { fn(); n++; console.log(`  ${n}. ${name}`); };
const text = (p, dg) => X.S.files.set("main|" + p, {dg});
const dg = p => (X.S.files.get("main|" + p) || {}).dg;
const record = (kind, result, secs, extra) => X.S.checks.push(Object.assign({id:"pr-" + (X.S.checks.length + 1), kind, scope:["ch-01"], result,
  date:"2026-12-24", time:String(10 + X.S.checks.length).padStart(2, "0") + ":00", notes:0,
  digests:Object.fromEntries(secs.map(s => [s, dg(s === "sec-01-01" ? P1 : P2)]))}, extra || {}));
const gruppe = () => X.npGruppe(X.npArten(["sec-01-01", "sec-01-02"]));
const kinds = g => clone((g ? g.arten : []).map(a => a.kind));

console.log("Testkapitel-Durchlauf (#1035, Stufe 2):");
X.S.readRef = "main"; X.S.chap = 0;
X.S.struct = [{id:"ch-01", title:"Der Hafen", sections:[{id:"sec-01-01", path:P1}, {id:"sec-01-02", path:P2}]}];
X.S.files = new Map(); text(P1, "a1"); text(P2, "b1"); X.S.checks = [];

step("Recherche und Manuskript stehen, geprüft ist noch nichts: keine Nachprüfung, kein erfundener Bedarf", () => {
  assert.equal(gruppe(), null, "ohne Prüfung gibt es keine Nachprüfung");
  assert.equal(X.npText(null), "");
});

step("Struktur- und Sprachlektorat sind eingetragen und aktuell: nichts zu tun", () => {
  record("structure", "passed", ["sec-01-01", "sec-01-02"]);
  record("language", "passed", ["sec-01-01", "sec-01-02"]);
  assert.equal(gruppe(), null);
});

step("Ein Hinweis ist erledigt, dabei ändert sich der Text in 1.2: die Gruppe nennt einen Durchgang", () => {
  text(P2, "b2");
  const g = gruppe();
  assert.deepEqual(kinds(g), ["language", "proofreading", "quality_correction"], "geänderte Sprache plus die beiden Nachprüfungen nach der Korrektur");
  assert.deepEqual(clone(g.abschnitte), ["sec-01-02"], "nur der geänderte Abschnitt");
  assert.deepEqual(clone(g.eigen.map(a => a.kind)), ["structure"], "die Strukturprüfung ist ebenfalls überholt und bleibt ein eigener Schritt");
  assert.equal(X.npText(g, {labels:LABELS}), "Nachprüfung als Gruppe: Sprachlektorat, Schlusskorrektur und Qualitätsprüfung in einem Durchgang für Abschnitt 1.2 (Text seit der Prüfung geändert). "
    + "Eigene Prüfung nötig: Strukturlektorat (Text seit der Prüfung geändert).");
});

step("„Für den Chat merken“ füllt nur die Merkliste vor; kein Prüfeintrag entsteht", () => {
  const before = X.S.checks.length; X.MEM.length = 0;
  assert.equal(X.npMerken(gruppe(), {chapter:"Kapitel 1 „Der Hafen“", labels:LABELS}), true);
  assert.equal(X.S.checks.length, before, "die Gruppe trägt nichts ins Prüfprotokoll ein");
  assert.equal(X.MEM.length, 1, "genau ein Merkzettel");
  assert.equal(X.MEM[0].text, "Kapitel 1 „Der Hafen“: Nachprüfung in einem Durchgang: Sprachlektorat (language), Schlusskorrektur (proofreading) und Qualitätsprüfung (quality_correction) für Abschnitt 1.2. "
    + "Grund: Text seit der Prüfung geändert: Sprachlektorat, Schlusskorrektur, Qualitätsprüfung und Strukturlektorat. "
    + "Eigene Prüfung: Strukturlektorat (structure). "
    + "Einträge erst nach dem Lesen im Prüfprotokoll (checks.py record); nichts wird automatisch eingetragen.");
});

step("Nachprüfung im Zusammenhang gelesen und eingetragen: der Durchgang ist erledigt, nichts wird wiederholt", () => {
  record("language", "passed", ["sec-01-01", "sec-01-02"]);
  record("proofreading", "passed_with_notes", ["sec-01-01", "sec-01-02"]);
  record("quality_correction", "passed", ["sec-01-01", "sec-01-02"]);
  const g = gruppe();
  assert.deepEqual(kinds(g), [], "Schlusskorrektur und Qualität sind aktuell und werden nicht erneut verlangt");
  assert.deepEqual(clone(g.eigen.map(a => a.kind)), ["structure"], "die überholte Strukturprüfung bleibt sichtbar");
  assert.equal(X.npText(g), "Eigene Prüfung nötig: Strukturlektorat (Text seit der Prüfung geändert).");
});

step("Eine Prüfung fällt durch: sie steht als eigener Schritt, nicht im Durchgang", () => {
  record("structure", "failed", ["sec-01-01", "sec-01-02"]);
  const g = gruppe();
  assert.deepEqual(kinds(g), [], "nichts zu bündeln");
  assert.deepEqual(clone(g.eigen.map(a => a.kind)), ["structure"]);
  assert.equal(X.npText(g), "Eigene Prüfung nötig: Strukturlektorat (nicht bestanden).");
});

step("Nach dem Strukturlektorat ist alles aktuell", () => {
  record("structure", "passed", ["sec-01-01", "sec-01-02"]);
  assert.equal(gruppe(), null);
});

step("Ältere Bücher ohne Fingerabdruck: Stand unbekannt, keine Behauptung und kein Bedarf", () => {
  X.S.checks = [{id:"pr-alt", kind:"language", scope:["ch-01"], result:"passed", date:"2026-11-01"}];
  const arten = X.npArten(["sec-01-01", "sec-01-02"]);
  assert.equal(arten[0].state, "unknown");
  assert.equal(X.npGruppe(arten), null, "„Stand unbekannt“ zählt nicht als fällig");
});

console.log("testkapitel-durchlauf.test.cjs: ok");
