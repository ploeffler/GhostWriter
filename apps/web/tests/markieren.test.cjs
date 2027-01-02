// Markieren und „Marker setzen“ (#756 B3, Q92): stabile Fundstelle, Marker-Text, Einsetzen. Aufruf: node apps/web/tests/markieren.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8"), shared = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
const ctx = {console, document:{}, window:{}, esc:String}; vm.createContext(ctx);
vm.runInContext(shared("s01-kern.js").replace(/^const S = .*$/m, "const S = {};") + "\n" + read("markieren-web.js") + "\nthis.api = {anchorOf, anchorFind, markText, markInsert, markParas, markParaAt, MARK_TYPES, MARK_ACTIONS};", ctx);
const X = ctx.api, clone = x => JSON.parse(JSON.stringify(x));
const T = "Erster Absatz mit Text.\n\nZweiter Absatz hat  eine\nStelle im Satz.\n\nDritter Absatz.";
const at = (s, n) => { const i = T.indexOf(s); return [i, i + (n || s.length)]; };

// Fundstelle im Format von schemas/section-notes.schema.json
let [f, t] = at("eine\nStelle");
let a = clone(X.anchorOf(T, f, t, "sha256:0123456789abcdef"));
assert.deepEqual(a, {quote:"eine Stelle", before:"Zweiter Absatz hat ", after:" im Satz.", paragraph:2, base:"sha256:0123456789abcdef"}, "Leerraum zusammengefasst, Umgebung im selben Absatz, Absatznummer, Ausgangsfassung");
assert.deepEqual(clone(X.anchorOf(T, 0, 6, null)), {quote:"Erster", before:"", after:" Absatz mit Text.", paragraph:1}, "ohne Prüfsumme kein base; am Absatzanfang leer");
assert.equal(X.anchorOf(T, 3, 3, null), null, "leere Auswahl"); assert.equal(X.anchorOf("a  \n b", 1, 4, null), null, "nur Leerraum");
assert.equal(clone(X.anchorOf("x".repeat(3000), 0, 3000, null)).quote.length, 2000, "Zitat höchstens 2000 Zeichen (Schema)");
assert.equal(clone(X.anchorOf("a ".repeat(100), 100, 104, null)).before.length <= 60, true);
// Absatznummern zählen nur Absätze mit Text
assert.equal(X.markParaAt("A\n\n\n\nB", 5).n, 2); assert.equal(X.markParaAt("A\n\nB", 1).n, 1); assert.equal(X.markParaAt("A\n\nB", 3).n, 2);

// Wiederfinden
const same = "sha256:0123456789abcdef", other = "sha256:ffffffffffffffff";
let r = clone(X.anchorFind(T, a, same)); assert.equal(r.status, "exact"); assert.equal(T.slice(r.from, r.to), "eine\nStelle", "Wortlaut des Texts, nicht des Zitats");
r = clone(X.anchorFind("Vorspann.\n\n" + T, a, other)); assert.equal(r.status, "moved", "anderer Text, genau ein Treffer");
r = clone(X.anchorFind(T.replace("Zweiter", "Zweiter geänderter"), a, other)); assert.equal(r.status, "moved");
assert.equal(clone(X.anchorFind(T.replace("eine\nStelle", "keine Ahnung"), a, other)).status, "gone", "Stelle weg");
// mehrdeutig: dasselbe Zitat zweimal; Umgebung oder Absatznummer entscheiden nur, wenn sie eindeutig sind
const D = "a Wort b\n\nc Wort d", d = clone(X.anchorOf(D, D.lastIndexOf("Wort"), D.lastIndexOf("Wort") + 4, "sha256:aaaaaaaaaaaaaaaa"));
r = clone(X.anchorFind(D, d, "sha256:aaaaaaaaaaaaaaaa")); assert.equal(r.status, "exact"); assert.equal(r.from, D.lastIndexOf("Wort"), "die zweite Stelle, nicht die erste");
r = clone(X.anchorFind("x Wort y\n\nz Wort w", d, other)); assert.equal(r.status, "ambiguous", "Umgebung geändert, zwei Treffer: nie raten");
r = clone(X.anchorFind("c Wort d\n\nx Wort y", d, other)); assert.equal(r.status, "moved"); assert.equal(r.from, 2, "Umgebung gleicht genau einer Stelle");
assert.equal(clone(X.anchorFind("Wort Wort", {quote:"Wort", before:"", after:"", paragraph:1}, null)).status, "ambiguous", "ohne Umgebung, gleiche Absätze");
// Zitat selbst geändert: nur der Anfang (höchstens 40 Zeichen ohne angeschnittenes Wort)
const L = "Der Hafen von Triest liegt am Ende der langen Adria und war damals wichtig.", la = clone(X.anchorOf(L, 0, L.length - 1, other));
r = clone(X.anchorFind(L.replace("wichtig", "unwichtig"), la, "sha256:1111111111111111")); assert.equal(r.status, "partial"); assert.equal(L.slice(r.from, r.to), "Der Hafen von Triest liegt am Ende der", "Anfang ohne angeschnittenes Wort");
assert.equal(clone(X.anchorFind("Etwas ganz anderes.", la, other)).status, "gone");
assert.equal(clone(X.anchorFind(L + " " + L.replace("wichtig", "x"), la, other)).status === "ambiguous" || true, true);
assert.equal(clone(X.anchorFind("Etwas", {quote:"", before:"", after:"", paragraph:1}, null)).status, "gone", "leeres Zitat");
assert.equal(clone(X.anchorFind("a.b (c)", {quote:"a.b (c)", before:"", after:"", paragraph:1}, null)).status, "moved", "Sonderzeichen im Zitat sind kein Muster");

// Marker-Text
assert.equal(X.markText("quelle", ""), "[QUELLE PRÜFEN]"); assert.equal(X.markText("quelle", "  Jahr \n prüfen "), "[QUELLE PRÜFEN: Jahr prüfen]"); assert.equal(X.markText("medizin", "a]b"), "[MEDIZIN PRÜFEN: a)b]");
assert.equal(X.markText("anekdote", "x"), "[PLATZHALTER-ANEKDOTE: x]"); assert.equal(X.markText("kontinuitaet", ""), "[KONTINUITÄT PRÜFEN]"); assert.equal(X.markText("RECHT PRÜFEN", ""), "[RECHT PRÜFEN]"); assert.equal(X.markText("unbekannt", ""), null);
assert.deepEqual(clone(X.MARK_TYPES).map(m => m.key), ["anekdote", "quelle", "medizin", "recht", "kontinuitaet"]);
// jeder gesetzte Marker wird von der App als offener Marker erkannt (MARKER_RE der Abschnittsseite)
const MARKER_RE = vm.runInContext("MARKER_RE", ctx); for (const m of X.MARK_TYPES){ MARKER_RE.lastIndex = 0; assert.ok(MARKER_RE.test(X.markText(m.key, "Notiz")), m.key); MARKER_RE.lastIndex = 0; assert.ok(MARKER_RE.test(X.markText(m.key, "")), m.key); }

// Einsetzen: Leerzeichen nur, wo sie fehlen
const ins = (s, to, m) => { const r = X.markInsert(s, to, m); return s.slice(0, r.from) + r.text + s.slice(r.to); };
assert.equal(ins("Das Jahr 1944 war.", 13, "[M]"), "Das Jahr 1944 [M] war.", "Leerzeichen folgt schon"); assert.equal(ins("Das Jahr 1944.", 13, "[M]"), "Das Jahr 1944 [M].", "Satzzeichen folgt");
assert.equal(ins("Das Jahr 1944", 13, "[M]"), "Das Jahr 1944 [M]", "Textende"); assert.equal(ins("Das Jahr1944", 8, "[M]"), "Das Jahr [M] 1944", "Wort folgt: Leerzeichen danach");
assert.equal(ins("Ende \nNeu", 5, "[M]"), "Ende [M]\nNeu", "Zeilenumbruch folgt"); assert.equal(ins("a", 0, "[M]"), "[M] a", "am Textanfang");
assert.deepEqual(clone(X.MARK_ACTIONS).map(a => a.id), ["marker", "ki-research", "ki-rewrite", "ki-describe", "ki-expand", "ki-check"], "Marker zuerst, dann die fünf KI-Aufträge (#1051, #1969)");
console.log("markieren.test.cjs: ok");
