// Feingliederung in der breiten Abschnittsseite (#1086, Q180): Einheiten, Bildzähler, Sprungziele, Einfügen und Medienwarnung.
// Aufruf: node apps/web/tests/unterabschnitte.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

const ta = {value:"", selectionStart:0, selectionEnd:0, focus(){}, setSelectionRange(a, b){ this.selectionStart = a; this.selectionEnd = b; }, dispatchEvent(){ this.fired = (this.fired || 0) + 1; }};
const ctx = {GW_PORTS:{}, S:{cfg:{structure:{subsections:true}}}, store:{get(){ return ""; }, set(){}}, esc:String,
  document:{getElementById:() => ta}, window:{}, console, Event:class{ constructor(t){ this.type = t; } }, GW_EDITOR:{active:null}};
vm.createContext(ctx);
vm.runInContext(read("spaltengeruest-web.js") + "\n" + read("abschnitt-breit-web.js") + "\nthis.api = {wsubUnits, wsubMedia, wsubLabel, wideSubs, wsubList, wsubWarnings, wsubInsert, WSUB_ON};", ctx);
const A = ctx.api;

// Einheiten wie images.subsection_units(): Überschriften 1–2 beenden einen Unterabschnitt, Text davor ist eine eigene Einheit
const text = ["# Kapitel", "", "Vorlauf", "", "### Erster", "Text ![b](bild:img-a)", "", "### Zweiter",
  "![b](bild:img-b)", "![b](bild:img-c)", "", "## Manuskript", "Schluss", ""].join("\n");
const units = A.wsubUnits(text);
assert.deepEqual(Array.from(units, u => u.title), [null, null, "Erster", "Zweiter", null], "Einheiten der Feingliederung");
assert.equal(A.wsubMedia(text, units[2]), 1, "ein Medium im ersten Unterabschnitt");
assert.equal(A.wsubMedia(text, units[3]), 2, "zwei Medien im zweiten Unterabschnitt");
assert.equal(A.wsubMedia(text, units[0]), 0, "vor der ersten Überschrift kein Medium");

// Zähler: 0/1 ohne Medium, 1 mit einem, Zahl mit Warnung bei mehr als einem (images.placement_problems)
assert.deepEqual([A.wsubLabel(0), A.wsubLabel(1), A.wsubLabel(2)], ["0/1", "1", "2"]);

const subs = A.wideSubs(text);
assert.deepEqual(Array.from(subs, s => [s.title, s.media]), [["Erster", 1], ["Zweiter", 2]], "Unterabschnitte mit Zähler");
assert.equal(subs[0].head, text.indexOf("### Erster"), "Sprungziel ist die Überschrift");
assert.equal(subs[0].end, text.indexOf("### Erster") + "### Erster".length, "Sprungziel endet am Zeilenende");
assert.match(A.wsubList(subs), /gw-sn-subitem warn[^]*img-c|gw-sn-subitem warn/, "Warnung am zweiten Unterabschnitt");
assert.equal((A.wsubList(subs).match(/gw-sn-subm warn/g) || []).length, 1, "genau ein Warnzähler");
assert.match(A.wsubList(subs), />1<\/span>/, "Zähler 1 ohne Warnung");

// Medienwarnung im Editor: gleiche Regel wie images.placement_problems(), Text vor der ersten ### als eigene Einheit
assert.deepEqual(Array.from(A.wsubWarnings(text)), ["Unterabschnitt „Zweiter“: 2 Medien, erlaubt ist eines."]);
assert.deepEqual(Array.from(A.wsubWarnings("Vorlauf ![b](bild:img-a) ![b](bild:img-b)")), ["Vor dem ersten Unterabschnitt: 2 Medien, erlaubt ist eines."]);
assert.deepEqual(Array.from(A.wsubWarnings("### A\n![b](bild:img-a)")), []);

// ohne Feingliederung bleibt die Spalte unverändert
ctx.S.cfg.structure.subsections = false;
assert.equal(A.WSUB_ON(), false);
assert.deepEqual(Array.from(A.wideSubs(text)), []);
ctx.S.cfg.structure.subsections = true;

// Einfügen: ### Titel an der Cursorstelle, danach steht der Cursor hinter der Überschrift
ta.value = "Absatz eins\n\nAbsatz zwei"; ta.selectionStart = ta.value.length; ta.fired = 0;
assert.equal(A.wsubInsert("  Neuer   Teil "), true);
assert.equal(ta.value, "Absatz eins\n\nAbsatz zwei\n### Neuer Teil", "Überschrift am Ende angehängt");
assert.equal(ta.selectionStart, ta.value.length, "Cursor hinter der Überschrift");
assert.equal(ta.fired, 1, "Änderung wird gemeldet");
ta.value = "Absatz eins"; ta.selectionStart = 0;
assert.equal(A.wsubInsert("Anfang"), true);
assert.equal(ta.value, "### Anfang\nAbsatz eins", "Überschrift an der Cursorstelle");
assert.equal(ta.selectionStart, "### Anfang".length);
assert.equal(A.wsubInsert("   "), false, "leerer Titel fügt nichts ein");
console.log("unterabschnitte ok");
