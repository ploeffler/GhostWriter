// Gebündelte Nachprüfungsgruppen (#1035, Stufe 2): Fälligkeit aus dem Prüfprotokoll, Bündelung, Handliste, und dass nichts eingetragen wird.
// Aufruf: node apps/web/tests/nachpruefung.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8"), shared = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
const ctx = {console, document:{}, esc:String, GW_PORTS:{}, crypto:require("node:crypto").webcrypto, TextEncoder, setTimeout, clearTimeout};
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(shared("s01-kern.js") + "\n" + shared("s03-abschnittsdateien.js") + "\n" + shared("s04-pruefprotokoll.js") + "\n" + read("nachpruefung-web.js") + `
const MEM = [];
function memOpen(pre){ MEM.push(pre); }
this.api = {npArten, npGruppe, npText, npMerkText, npMerken, npName, npList, S, MEM};
`, ctx);
const X = ctx.api, clone = x => JSON.parse(JSON.stringify(x));
const art = (kind, state, result, sections) => ({kind, name:X.npName({kind}), state, result:result || "passed", sections:sections || []});

// 1. Nichts fällig: keine Gruppe, keine Nachprüfung ohne Prüfung
assert.equal(X.npGruppe([]), null, "ohne Prüfung keine Nachprüfung");
assert.equal(X.npGruppe([art("language", "current"), art("proofreading", "current")]), null, "alles aktuell: nichts zu tun");
assert.equal(X.npGruppe([art("language", "unknown"), art("structure", "unknown")]), null, "Stand unbekannt ist keine Fälligkeit");
assert.equal(X.npGruppe([art("language", "current", "passed_with_notes")]), null, "bestanden mit Hinweisen ist keine Fälligkeit");

// 2. Gebündelt: ein Durchgang, je Prüfart ein Eintrag; die Abschnitte sind vereinigt und sortiert
let g = X.npGruppe([art("language", "changed", "passed", ["sec-01-02"]), art("proofreading", "changed", "passed", ["sec-01-01", "sec-01-02"]), art("quality_correction", "changed", "passed", ["sec-01-02"])]);
assert.deepEqual(clone(g.arten.map(a => a.kind)), ["language", "proofreading", "quality_correction"]);
assert.deepEqual(clone(g.eigen), [], "nichts Eigenes");
assert.deepEqual(clone(g.abschnitte), ["sec-01-01", "sec-01-02"]);
assert.match(X.npText(g, {labels:{"sec-01-01":"1.1", "sec-01-02":"1.2"}}), /Nachprüfung als Gruppe: Sprachlektorat, Schlusskorrektur und Qualitätsprüfung in einem Durchgang für Abschnitte 1\.1, 1\.2 \(Text seit der Prüfung geändert\)\./);
assert.equal(X.npText(g).match(/\(/g).length, 1, "ein Grund, keine Wiederholung");

// 3. Nicht bestanden zählt, auch ohne Änderung; der Grund wird getrennt genannt
g = X.npGruppe([art("quality_correction", "current", "failed", [])]);
assert.deepEqual(clone(g.arten.map(a => a.kind)), ["quality_correction"]);
assert.match(X.npText(g), /\(nicht bestanden\)\.$/);
g = X.npGruppe([art("language", "changed", "passed", ["s1"]), art("quality_correction", "current", "failed", [])]);
assert.deepEqual(clone(g.arten.map(a => a.kind)), ["language", "proofreading", "quality_correction"], "Schlusskorrektur kommt nach einer Textänderung dazu");
assert.match(X.npText(g), /\(Text seit der Prüfung geändert, nicht bestanden\)\./);

// 4. Eigener Schritt bleibt eigen: Struktur und Analysen werden nicht mitgezählt und nicht ersetzt
g = X.npGruppe([art("proofreading", "changed", "passed", ["s1"]), art("structure", "changed", "passed", ["s2"]), art("analysis:continuity", "changed", "passed", ["s1"])]);
assert.deepEqual(clone(g.arten.map(a => a.kind)), ["proofreading", "quality_correction"], "ein Durchgang, Qualität ergänzt");
assert.deepEqual(clone(g.eigen.map(a => a.kind)), ["structure", "analysis:continuity"]);
assert.match(X.npText(g), /Eigene Prüfung nötig: Strukturlektorat und Analyse Widersprüche \(Text seit der Prüfung geändert\)\./);
assert.deepEqual(clone(X.npGruppe([art("structure", "changed")]).arten.map(a => a.kind)), ["proofreading", "quality_correction"], "geänderter Text: die beiden Nachprüfungen dazu");
assert.match(X.npText(X.npGruppe([art("structure", "changed")])), /^Nachprüfung als Gruppe: Schlusskorrektur und Qualitätsprüfung in einem Durchgang \(Text seit der Prüfung geändert\)\. Eigene Prüfung nötig: Strukturlektorat \(Text seit der Prüfung geändert\)\.$/);
g = X.npGruppe([art("structure", "current", "failed", [])]);
assert.deepEqual(clone(g.arten), [], "nicht bestanden ohne Textänderung: keine Schlusskorrektur");
assert.match(X.npText(g), /^Eigene Prüfung nötig: Strukturlektorat \(nicht bestanden\)\.$/, "ohne Bündel nur der eigene Schritt");

// 5. Handliste für die Merkliste: Kennungen, Grund und der ausdrückliche Hinweis, dass nichts automatisch eingetragen wird
g = X.npGruppe([art("language", "changed", "passed", ["sec-01-02"]), art("proofreading", "changed", "passed", ["sec-01-02"]), art("structure", "changed", "passed", ["sec-01-01"])]);
const merk = X.npMerkText(g, {chapter:"Kapitel 1 „Der Hafen“", labels:{"sec-01-01":"1.1", "sec-01-02":"1.2"}});
assert.match(merk, /^Kapitel 1 „Der Hafen“: Nachprüfung in einem Durchgang: Sprachlektorat \(language\), Schlusskorrektur \(proofreading\) und Qualitätsprüfung \(quality_correction\) für Abschnitte 1\.1, 1\.2\./);
assert.match(merk, /Grund: Text seit der Prüfung geändert: Sprachlektorat, Schlusskorrektur, Qualitätsprüfung und Strukturlektorat\./);
assert.match(merk, /Eigene Prüfung: Strukturlektorat \(structure\)\./);
assert.match(merk, /nichts wird automatisch eingetragen\.$/);
assert.equal(X.npMerkText(null), "");

// 6. Der Klick merkt nur vor; eingetragen wird nichts
X.MEM.length = 0;
assert.equal(X.npMerken(g, {chapter:"Kapitel 1"}), true);
assert.equal(X.MEM.length, 1, "genau ein Merkzettel");
assert.equal(X.MEM[0].scope, "chapter");
assert.match(X.MEM[0].text, /Kapitel 1: Nachprüfung/);
assert.equal(X.npMerken(null), false, "ohne Gruppe nichts merken");

// 7. Das Modul schreibt nie selbst: kein Commit, kein Prüfeintrag
const src = read("nachpruefung-web.js");
assert.ok(!/\bcommit\s*\(/.test(src) && !/\blocalCommit\s*\(/.test(src), "kein Schreiben aus der Nachprüfungsgruppe");
assert.ok(!/checks\.(record|set)/.test(src), "kein Prüfeintrag aus der Nachprüfungsgruppe");

// 8. npArten: neuester Eintrag je Prüfart, geänderte Abschnitte aus den Fingerabdrücken
X.S.readRef = "main"; X.S.chap = 0;
X.S.struct = [{id:"ch-01", title:"Der Hafen", sections:[{id:"sec-01-01", path:"chapters/01/sections/01.md"}, {id:"sec-01-02", path:"chapters/01/sections/02.md"}]}];
const setText = (p, dg) => X.S.files.set("main|" + p, {dg});
X.S.files = new Map(); setText("chapters/01/sections/01.md", "a1"); setText("chapters/01/sections/02.md", "b1");
X.S.checks = [
  {id:"pr-1", kind:"language", scope:["ch-01"], result:"passed", date:"2026-12-01", time:"10:00", notes:0, digests:{"sec-01-01":"a1", "sec-01-02":"b1"}},
  {id:"pr-2", kind:"structure", scope:["ch-01"], result:"passed", date:"2026-12-01", time:"11:00", notes:0, digests:{"sec-01-01":"a1", "sec-01-02":"b1"}}];
let arten = X.npArten(["sec-01-01", "sec-01-02"]);
assert.deepEqual(clone(arten.map(a => [a.kind, a.state])), [["structure", "current"], ["language", "current"]], "Reihenfolge nach Prüfarten");
assert.equal(X.npGruppe(arten), null);
setText("chapters/01/sections/02.md", "b2");   // Text von 1.2 geändert
arten = X.npArten(["sec-01-01", "sec-01-02"]);
const sprache = arten.find(a => a.kind === "language");
assert.equal(sprache.state, "changed"); assert.deepEqual(clone(sprache.sections), ["sec-01-02"], "nur der geänderte Abschnitt");
g = X.npGruppe(arten);
assert.deepEqual(clone(g.arten.map(a => a.kind)), ["language", "proofreading", "quality_correction"]); assert.deepEqual(clone(g.eigen.map(a => a.kind)), ["structure"]);
// ein älterer Eintrag derselben Art zählt nicht, wenn ein neuerer ihn ersetzt
X.S.checks.push({id:"pr-3", kind:"language", scope:["ch-01"], result:"passed", date:"2026-12-02", time:"09:00", notes:0, digests:{"sec-01-01":"a1", "sec-01-02":"b2"}});
arten = X.npArten(["sec-01-01", "sec-01-02"]);
assert.equal(arten.find(a => a.kind === "language").state, "current", "der neuere Eintrag gilt");
assert.deepEqual(clone(X.npGruppe(arten).arten.map(a => a.kind)), ["proofreading", "quality_correction"], "Sprache ist aktuell, der geänderte Text braucht die beiden Nachprüfungen");
// ohne Fingerabdruck keine Behauptung
X.S.checks = [{id:"pr-4", kind:"language", scope:["ch-01"], result:"passed", date:"2026-12-01"}];
assert.equal(X.npArten(["sec-01-01"])[0].state, "unknown"); assert.equal(X.npGruppe(X.npArten(["sec-01-01"])), null);

console.log("nachpruefung.test.cjs: ok");
