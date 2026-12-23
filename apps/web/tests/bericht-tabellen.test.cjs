// Tabellen in Berichten (#1817): der Lektoratsbericht zeigt Befund-Tabellen als echte Tabelle.
// Geprüft wird `mdDoc()` aus apps/shared/s06-darstellung.js: Kopfzeile, Trennzeile mit Ausrichtung,
// leere Zelle, maskiertes `\|`, HTML in einer Zelle (bleibt Text), Fett/Kursiv/Code in Zellen.
// Der Buchtext (Leseansicht, Figurengespräch) ruft `mdDoc()` ohne Angabe und bleibt unverändert;
// die drei Nebenpunkte gelten nur für Berichte. Aufruf: node apps/web/tests/bericht-tabellen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");

const ctx = {window: {}, console, GW_PORTS: {}, document: {getElementById: () => null, addEventListener() {}},
  localStorage: {getItem: () => null, setItem() {}}};
vm.createContext(ctx);
vm.runInContext(["s01-kern.js", "s06-darstellung.js"].map(f => read("shared/" + f)).join("\n")
  + "\nthis.X = {mdDoc};", ctx);
const X = ctx.X, md = (t, o) => X.mdDoc(t, o);

/* 1. Befund-Tabelle wie in einem Strukturlektorat: Kopfzeile, Ausrichtung, leere Zelle, `\|`, HTML. */
const TAB = [
  "## Befund",
  "",
  "| Stelle | Befund | Schwere |",
  "|:---|---:|:---:|",
  "| **1.1** | Der Absatz springt. | hoch |",
  "| 1.2 | Zelle mit `code`, *kursiv* und leerer Nachbarzelle |  |",
  "| 1.3 | Ein `\\|` bleibt Text | gering |",
  "| 1.4 | <b>fett</b> bleibt Text | – |",
  "",
  "Nach der Tabelle geht der Text weiter."].join("\n");
const html = md(TAB, {report: true});
assert.match(html, /<div class="md-tab"><table><thead><tr>/, "die Tabelle steht in einem eigenen Rahmen");
assert.match(html, /<th style="text-align:left">Stelle<\/th>/, "Kopfzeile als th");
assert.match(html, /<th style="text-align:right">Befund<\/th>/, "rechtsbündige Spalte aus der Trennzeile");
assert.match(html, /<th style="text-align:center">Schwere<\/th>/, "mittige Spalte aus der Trennzeile");
assert.match(html, /<td style="text-align:left"><b>1\.1<\/b><\/td>/, "Fettdruck in der Zelle bleibt");
assert.match(html, /<code>code<\/code>/, "Code in der Zelle bleibt");
assert.match(html, /<i>kursiv<\/i>/, "Kursiv in der Zelle bleibt");
assert.match(html, /<td style="text-align:center"><\/td>/, "leere Zelle bleibt leer und behält die Ausrichtung");
assert.match(html, /Ein <code>\|<\/code> bleibt Text/, "maskiertes \\| wird zu einem senkrechten Strich");
assert.match(html, /<td style="text-align:right">&lt;b&gt;fett&lt;\/b&gt; bleibt Text<\/td>/, "HTML in einer Zelle bleibt Text");
assert.doesNotMatch(html, /<p><code>\|/, "keine Rohtext-Zeile mehr für Tabellenzeilen");
assert.match(html, /<p>Nach der Tabelle geht der Text weiter\.<\/p>/, "der Text nach der Tabelle steht wieder als Absatz");

/* 2. Ohne Trennzeile ist es keine Tabelle: eine Zeile mit | bleibt Rohtext (unverändert). */
const keinTab = md("Ein Satz\n| nur eine Zeile\nEnde");
assert.match(keinTab, /<p><code>\| nur eine Zeile<\/code><\/p>/, "ohne Trennzeile bleibt die Zeile Rohtext");

/* 3. Bericht: nur https verlinken, eingerückte Punkte verschachteln, Zeilenumbrüche als <br>. */
const bericht = md([
  "Erste Zeile mit [Quelle](https://example.org/a).",
  "Zweite Zeile mit [unverschlüsselt](http://example.org/b).",
  "",
  "- Punkt eins",
  "  - Unterpunkt",
  "- Punkt zwei"].join("\n"), {report: true});
assert.match(bericht, /<a class="link" href="https:\/\/example\.org\/a" target="_blank" rel="noopener">Quelle<\/a>/, "https wird verlinkt");
assert.match(bericht, /\[unverschlüsselt\]\(http:\/\/example\.org\/b\)/, "http bleibt Text");
assert.match(bericht, /<p>Erste Zeile[^]*<br>Zweite Zeile/, "ein Zeilenumbruch trennt Absätze nicht");
assert.match(bericht, /<ul><li>Punkt eins<ul><li>Unterpunkt<\/li><\/ul><\/li><li>Punkt zwei<\/li><\/ul>/, "eingerückter Punkt steht eine Ebene tiefer");

/* 4. Buchtext bleibt, wie er war: keine Links, je Zeile ein Absatz, eine Ebene für Listen. */
const buch = md("Erste Zeile mit [Quelle](https://example.org/a).\nZweite Zeile.\n\n- Punkt eins\n  - Unterpunkt");
assert.doesNotMatch(buch, /<a /, "im Buchtext wird nichts verlinkt");
assert.match(buch, /<p>Erste Zeile mit \[Quelle\]\(https:\/\/example\.org\/a\)\.<\/p><p>Zweite Zeile\.<\/p>/, "je Zeile ein Absatz wie bisher");
assert.match(buch, /<ul><li>Punkt eins<\/li><li>Unterpunkt<\/li><\/ul>/, "Liste wie bisher auf einer Ebene");

/* 5. Kopfbereich fällt weg, Überschriften und Zitate bleiben. */
const kopf = md("---\nid: struktur-1\nstatus: draft\n---\n## Befund\n> Zitat");
assert.doesNotMatch(kopf, /struktur-1/, "der Kopfbereich wird nicht gezeigt");
assert.match(kopf, /<h2>Befund<\/h2>/);
assert.match(kopf, /<blockquote>Zitat<\/blockquote>/);

/* 6. Leseansicht: der Text der Tabelle steht in der Reihenfolge der Quelle, die Zuordnung findet die Stelle. */
vm.runInContext(read("web/lesen-web.js") + "\nthis.L = {lesenPlain, lesenMapTok, lesenOrig};", ctx);
const quelle = "| Stelle | Befund |\n|---|---|\n| 1.1 | Der Absatz springt. |\n| 1.2 | Zweiter Befund. |";
const gelesen = md(quelle).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const tok = ctx.L.lesenMapTok(gelesen, quelle);
const stelle = gelesen.indexOf("Zweiter");
assert.ok(stelle >= 0, "der Zellentext steht im Lesetext");
assert.equal(ctx.L.lesenOrig([], tok[stelle]), quelle.indexOf("Zweiter"), "die Stelle führt auf denselben Text in der Quelle");
/* Auswahl über zwei Zellen hinweg: die Striche der Quelle zählen nicht mit. */
assert.equal(ctx.L.lesenPlain("| 1.2 | Zweiter Befund. |"), "1.2 Zweiter Befund.", "Zellenstriche zählen beim Markieren nicht mit");

/* 7. Stil: die Tabelle nutzt die Kartenbreite und verschiebt sich am Handy für sich. */
const css = read("shared/app.css");
assert.match(css, /\.md-tab\{overflow-x:auto/, "die Tabelle bekommt einen eigenen waagrechten Lauf");
assert.match(css, /\.md-tab table\{[^}]*width:max-content;min-width:100%/, "volle Kartenbreite, breiter nur die Tabelle");
assert.match(css, /\.report p,\.report li\{max-width:76ch\}/, "der Fließtext bleibt bei 76 Zeichen begrenzt");
assert.doesNotMatch(css, /\.md-tab\s*\{[^}]*overflow-x:auto[^}]*\}\s*\.report\s*\{[^}]*overflow/, "die Seite selbst läuft nicht waagrecht");

console.log("bericht-tabellen.test.cjs: ok");
