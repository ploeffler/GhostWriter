// Berichte (#1817, Q510): Tabellen mit Kopfzeile, Ausrichtung, Fett/Kursiv/Code in den Zellen, verschiebbar am Handy;
// Links nur für https, eingerückte Listen bleiben eine Ebene, Zeilenumbrüche werden eigene Absätze.
// Aufruf: node apps/web/tests/md-tabellen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const here = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(here, f), "utf8");

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const ctx = {esc, console};
vm.createContext(ctx);
const quelle = read("../shared/s06-darstellung.js");
vm.runInContext(quelle + "\nthis.mdDoc = mdDoc; this.mdCells = mdCells;", ctx);
const mdDoc = ctx.mdDoc;
const noReport = t => mdDoc(t, {links:true});

// --- Tabelle: Kopfzeile, Trennzeile mit Ausrichtung, Zellen mit Auszeichnung, leere Zelle, maskierter Strich, HTML bleibt Text
const tabelle = [
  "Vor dem Bericht.",
  "",
  "| Prüfung | Ergebnis | Ort |",
  "|:---|:---:|---:|",
  "| Aufbau | **gut** | *hier* |",
  "| Sprache | `a\\|b` |  |",
  "| Fremd | <b>fett</b> | Text |",
  "",
  "Danach.",
].join("\n");
const html = noReport(tabelle);
assert.match(html, /^<p>Vor dem Bericht\.<\/p><div class="md-table"><table>/, "Tabelle steht als eigener Block im Text");
assert.match(html, /<thead><tr><th>Prüfung<\/th><th style="text-align:center">Ergebnis<\/th><th style="text-align:right">Ort<\/th><\/tr><\/thead>/, "Kopfzeile mit Ausrichtung aus der Trennzeile");
assert.match(html, /<td style="text-align:center"><b>gut<\/b><\/td>/, "Fett in der Zelle");
assert.match(html, /<td style="text-align:right"><i>hier<\/i><\/td>/, "Kursiv in der Zelle, Ausrichtung der Spalte");
assert.match(html, /<td style="text-align:center"><code>a\|b<\/code><\/td>/, "maskierter Strich bleibt im Code");
assert.match(html, /<td style="text-align:right"><\/td>/, "leere Zelle bleibt leer");
assert.match(html, /&lt;b&gt;fett&lt;\/b&gt;/, "HTML in einer Zelle wird als Text gezeigt");
assert.ok(!html.includes("<b>fett</b>"), "HTML aus der Zelle wird nicht ausgeführt");
assert.match(html, /<\/table><\/div><p>Danach\.<\/p>$/, "nach der Tabelle geht der Text weiter");
assert.ok(!html.includes("|---"), "Trennzeile erscheint nicht als Text");

// Rahmen für das waagrechte Verschieben am Handy, Tabelle ohne führende Striche
const ohneRand = mdDoc("Name | Wert\n--- | ---:\nAlbert | 4");
assert.match(ohneRand, /<div class="md-table"><table><thead><tr><th>Name<\/th><th style="text-align:right">Wert<\/th><\/tr><\/thead>/);
assert.match(ohneRand, /<tbody><tr><td>Albert<\/td><td style="text-align:right">4<\/td><\/tr><\/tbody>/);
assert.equal(ctx.mdCells("| a | b |")[0], "a");

// Eine Zeile mit Strichen ohne Kopfzeile bleibt Rohtext wie bisher
assert.match(mdDoc("| nur eine Zeile |"), /^<p><code>\| nur eine Zeile \|<\/code><\/p>$/);

// --- CSS: eigener Rahmen, waagrecht verschiebbar, volle Kartenbreite, im Bau eingebunden
const css = read("tabellen.css");
assert.match(css, /\.md-table\{[^}]*overflow-x:auto/, "am Handy verschiebt sich die Tabelle, nicht die Seite");
assert.match(css, /\.md-table>table\{[^}]*min-width:max-content/, "Spalten bleiben lesbar statt zu quetschen");
assert.match(css, /\.report \.md-table\{max-width:none\}/, "Tabelle nutzt die volle Breite der Karte");
assert.match(read("index.src.html"), /^@@include tabellen\.css@@$/m, "Tabellen-CSS wird in die Web-App gebaut");

// --- Links: nur https, nur im Bericht; Leseansicht und Figurengespräch behalten den Buchtext
assert.equal(mdDoc("Siehe [Plan](https://example.test/a)."), "<p>Siehe [Plan](https://example.test/a).</p>", "ohne Angabe bleibt der Link Rohtext");
assert.equal(
  noReport("Siehe [Plan](https://example.test/a)."),
  '<p>Siehe <a href="https://example.test/a" target="_blank" rel="noopener noreferrer">Plan</a>.</p>',
  "https wird im Bericht verlinkt und öffnet nicht im selben Fenster",
);
assert.equal(noReport("[Datei](http://example.test/b)"), "<p>[Datei](http://example.test/b)</p>", "nur https wird verlinkt");
assert.equal(noReport("[Klick](javascript:alert(1))"), "<p>[Klick](javascript:alert(1))</p>", "kein anderer Schemawert wird verlinkt");
assert.match(quelle, /mdDoc\(S\.report\.text, \{links:true\}\)/, "die Berichtsansicht schaltet die Links ein");

// --- Eingerückte Listenpunkte bleiben eine Ebene, einfache Zeilenumbrüche werden eigene Absätze
assert.equal(mdDoc("- a\n  - b\n    - c"), "<ul><li>a</li><li>b</li><li>c</li></ul>");
assert.equal(mdDoc("1. a\n   1. b"), "<ol><li>a</li><li>b</li></ol>");
assert.equal(mdDoc("Zeile eins\nZeile zwei"), "<p>Zeile eins</p><p>Zeile zwei</p>");

// --- Kopfbereich des Berichts wird weiterhin entfernt
assert.equal(mdDoc("---\ntitle: x\n---\n\nText"), "<p>Text</p>");

console.log("md-tabellen.test.cjs: ok");
