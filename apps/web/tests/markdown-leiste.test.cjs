// Markdown-Leiste im Milkdown-Editor (#1307). Aufruf: node apps/web/tests/markdown-leiste.test.cjs
// Die Leiste schreibt Zeichen in den Text; geprüft werden die reinen Funktionen (Wert und Auswahl hinein, Wert und Auswahl heraus).
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const ctx = {console};
vm.createContext(ctx);
vm.runInContext(read("milkdown-editor-web.js") + "\nthis.api = {gwMdInline, gwMdHeading, gwMdHeadingLevel, gwMdList, gwMdQuote, gwMdLink, gwMdRule, gwMdState, GW_MD_INLINE, GW_MD_HEADINGS};", ctx);
const A = ctx.api;

// Fett: Auswahl umschließen, zweiter Klick nimmt die Auszeichnung zurück
let r = A.gwMdInline("Ein Text", 4, 8, "bold");
assert.equal(r.value, "Ein **Text**");
assert.deepEqual([r.from, r.to], [6, 10], "Auswahl bleibt auf dem Wort");
assert.equal(A.gwMdInline(r.value, r.from, r.to, "bold").value, "Ein Text", "zweiter Klick entfernt innen liegende Marker");
// Marker außerhalb der Auswahl werden entfernt
assert.equal(A.gwMdInline("Ein **Text**", 6, 10, "bold").value, "Ein Text");
// ohne Auswahl: Marker setzen, Cursor dazwischen
r = A.gwMdInline("Ein Text", 3, 3, "bold");
assert.equal(r.value, "Ein**** Text");
assert.deepEqual([r.from, r.to], [5, 5], "Cursor steht zwischen den Markern");
// Kursiv in Fett bleibt erhalten: ** wird nicht als Kursiv-Marker gelesen
assert.equal(A.gwMdInline("**x**", 2, 3, "italic").value, "***x***");
// Durchgestrichen und Code
assert.equal(A.gwMdInline("alt", 0, 3, "strike").value, "~~alt~~");
assert.equal(A.gwMdInline("x", 0, 1, "code").value, "`x`");
// Grenzen: Auswahl über das Ende hinaus wird geklemmt
assert.equal(A.gwMdInline("ab", 1, 99, "bold").value, "a**b**");

// Überschrift: setzen, gleiche Ebene hebt auf, andere Ebene ersetzt
assert.equal(A.gwMdHeading("Titel", 0, 0, 2).value, "## Titel");
assert.equal(A.gwMdHeading("## Titel", 4, 4, 2).value, "Titel", "gleiche Ebene hebt die Überschrift auf");
assert.equal(A.gwMdHeading("### Titel", 4, 4, 2).value, "## Titel");
assert.equal(A.gwMdHeading("## Titel", 4, 4, 0).value, "Titel", "Fließtext entfernt die Überschrift");
assert.equal(A.gwMdHeading("## Titel", 0, 0, 1).value, "# Titel");
assert.equal(A.gwMdHeadingLevel("## Titel", 0), 2);
assert.equal(A.gwMdHeadingLevel("Text", 0), 0);
assert.equal(A.gwMdHeadingLevel("#### Tief", 0), 3, "nur 1–3 sind wählbar");

// Listen: Aufzählung und Nummerierung, mehrzeilig, zweiter Klick hebt auf
r = A.gwMdList("a\nb", 0, 3, "ul");
assert.equal(r.value, "- a\n- b");
assert.equal(A.gwMdList(r.value, 0, 6, "ul").value, "a\nb");
assert.equal(A.gwMdList("a\nb", 0, 3, "ol").value, "1. a\n2. b");
assert.equal(A.gwMdList("- a\n- b", 0, 6, "ol").value, "1. a\n2. b", "Wechsel von Aufzählung zu Nummerierung ersetzt das Zeichen");
// Zitat
r = A.gwMdQuote("a\nb", 0, 3);
assert.equal(r.value, "> a\n> b");
assert.equal(A.gwMdQuote(r.value, 0, 7).value, "a\nb");

// Link: mit Auswahl wird der Text verlinkt und die Adresse ausgewählt, ohne Auswahl ein Platzhalter
r = A.gwMdLink("siehe Text", 6, 10);
assert.equal(r.value, "siehe [Text](url)");
assert.deepEqual([r.from, r.to], [13, 16], "Adresse steht zur Eingabe bereit");
assert.equal(r.value.slice(r.from, r.to), "url");
r = A.gwMdLink("Text", 2, 2);
assert.equal(r.value, "Te[Text](url)xt");
assert.equal(r.value.slice(r.from, r.to), "Text", "ohne Auswahl ist der Platzhalter ausgewählt");

// Trennlinie: am Zeilenanfang ohne Leerzeile, mitten im Text mit Umbruch
assert.equal(A.gwMdRule("Text", 0, 0).value, "---\nText");
assert.equal(A.gwMdRule("Text", 2, 2).value, "Te\n---\nxt");

// Zustand für aria-pressed: an der Cursorstelle und bei Auswahl
let st = A.gwMdState("Ein **Text** hier", 7, 7);
assert.equal(st.bold, true, "Cursor in einer fetten Stelle");
st = A.gwMdState("Ein Text hier", 7, 7);
assert.equal(st.bold, false);
assert.equal(A.gwMdState("Ein **Text**", 6, 10).bold, true, "Auswahl mit Markern außen");
assert.equal(A.gwMdState("Ein *Text*", 7, 7).italic, true);
assert.equal(A.gwMdState("Ein **Text**", 7, 7).italic, false, "fett ist nicht kursiv");
assert.equal(A.gwMdState("## Titel", 4, 4).heading, 2);
assert.equal(A.gwMdState("- eins", 3, 3).ul, true);
assert.equal(A.gwMdState("1. eins", 3, 3).ol, true);
assert.equal(A.gwMdState("> Zitat", 3, 3).quote, true);
assert.equal(A.gwMdState("`code`", 2, 2).code, true);
assert.equal(A.gwMdState("~~weg~~", 3, 3).strike, true);

// Leiste: Reihenfolge und Beschriftungen wie im Issue, Kürzel genannt
const src = read("milkdown-editor-web.js");
assert.match(src, /GW_MD_HEADINGS = \["Fließtext", "Überschrift 1", "Überschrift 2", "Überschrift 3"\]/, "Überschrift als Auswahlfeld");
for (const s of ["Fett, Strg+B", "Kursiv, Strg+I", "Durchgestrichen", "Aufzählung", "Nummerierte Liste", "Zitat", "Code", "Link, Strg+K", "Trennlinie"]) assert.ok(src.includes(s), "fehlt: " + s);
assert.match(src, /aria-pressed/, "Zustand je Knopf");
assert.match(src, /addEventListener\("keydown"/, "Kürzel Strg+B/I/K");
const css = read("abschnitt.css");
assert.match(css, /\.gw-md-toolbar\{display:flex;flex-wrap:wrap/, "Leiste in jeder Breite");
assert.match(css, /@media \(max-width:700px\)\{\.gw-md-toolbar\{flex-wrap:nowrap;overflow-x:auto\}\}/, "am Handy waagerecht scrollbar");
assert.match(css, /min-height:36px/, "36-px-Ziele");
assert.match(css, /gw-md-tool\[aria-pressed=true\]/, "gedrückter Knopf sichtbar");
assert.match(css, /\.gw-md-tool:focus-visible/, "sichtbarer Fokusrahmen");
// #1585: Die Leiste entsteht sofort beim Aufbau; der Katalog der Bausteine kommt später dazu und hält sie nie auf.
const ed = read("editor-web.js");
assert.match(ed, /toolbar = typeof gwMdToolbar === "function" \? gwMdToolbar\(md\) : null/, "Leiste wird beim Aufbau erzeugt");
assert.ok(ed.indexOf("md.host.before(toolbar)") < ed.indexOf("bsTool()"), "Leiste wartet nicht auf den Baustein-Katalog");
assert.equal(/await bsTool\(\)/.test(ed), false, "kein Warten auf bsTool vor dem Editor");
assert.match(ed, /if \(a\.toolbar\) a\.toolbar\.remove\(\)/, "Leiste wird beim Aufräumen entfernt");
assert.match(ed, /editorBaustein\(toolbar,/, "Baustein-Knopf kommt in Milkdown später dazu");
assert.match(ed, /editorBaustein\(editor\.gui\.toolbar,/, "Baustein-Knopf kommt in EasyMDE später dazu");
// Die vorhandene Prüfung, dass Milkdown den Text unverändert zurückgibt, bleibt bestehen
assert.match(read("milkdown-editor-web.js"), /milkdownRoundtrip\(source, milkdownValue\(editor\)\)/);
console.log("markdown-leiste: ok");
