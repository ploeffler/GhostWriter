// CSS nach Ansicht aufgeteilt (#1408, Q352): Die Regelmenge des zusammengebauten CSS bleibt gleich.
// Aufruf: node apps/web/tests/css-aufteilung.test.cjs
// Nach einer gewollten Regeländerung den Prüfwert neu erzeugen: node apps/web/tests/css-aufteilung.test.cjs --neu
"use strict";
const assert = require("node:assert/strict"), crypto = require("node:crypto"), fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

// Gemeinsame und unveränderte Dateien bleiben außen vor; geprüft wird der aus web.css entstandene Teil.
const UNVERAENDERT = new Set(["../shared/app.css", "buch-breit.css", "design-varianten.css", "informationsdichte.css"]);
const src = read("index.src.html");
const includes = [...src.matchAll(/^@@include (\S+\.css)@@$/gm)].map(m => m[1]);
const teile = includes.filter(f => !UNVERAENDERT.has(f));

// Platzhalter aus Q352: je neues Modul eine JS-Datei mit Kopfkommentar und eine eingebundene CSS-Datei.
const MODULE = {
  "buch-baustein-web.js": "buch-baustein.css",
  "spaltengeruest-web.js": "spaltengeruest.css",
  "kapitel-breit-web.js": "kapitel.css",
  "kapitel-tags-web.js": "kapitel-tags.css",
  "figur-kopf-web.js": "figur-kopf.css",
  "figur-breit-web.js": "figur-breit.css",
  "beziehungen-web.js": "beziehungen.css",
  "figuren-chips-web.js": "figuren-chips.css",
  "buch-chronologie-web.js": "buch-chronologie.css",
  "sandbox-wach-web.js": "sandbox-wach.css",
  "gespraeche-aufraeumen-web.js": "gespraeche-aufraeumen.css",
  "fortschritt-web.js": "fortschritt.css",
};

const norm = s => s.replace(/\s+/g, " ").trim();

// Zerlegt CSS in Regeln und merkt sich den umgebenden Block (@media), damit Verschiebungen auffallen.
function rules(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = [], stack = [];
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "{") { stack.push(css.slice(start, i).trim()); start = i + 1; }
    else if (c === "}") {
      const prelude = stack.pop(), body = css.slice(start, i);
      if (prelude && !prelude.startsWith("@")) out.push({ context: stack.join(" "), selector: prelude, body });
      start = i + 1;
    } else if (c === ";" && stack.length === 0) start = i + 1;
  }
  return out;
}

const regeln = teile.flatMap(f => rules(read(f))).map(r => norm(r.context) + "|" + norm(r.selector) + "{" + norm(r.body) + "}").sort();
const kennung = crypto.createHash("sha256").update(regeln.join("\n")).digest("hex").slice(0, 16);

if (process.argv.includes("--neu")) {
  console.log(kennung, regeln.length);
  process.exit(0);
}

// Prüfwert aus web.css vor der Aufteilung (main, 28448fc): 302 Regeln; #1490 entfernt die drei
// Regeln der Abschnittsliste (.gw-bw-secs), daher 299; #1426 ergänzt zwei Grundlagenregeln für .desk, daher 301;
// #1492 entfernt den Info-Bereich und benennt die Listenklasse um (.gw-info-l → .gw-list), Regelzahl bleibt;
// #1499 ergänzt die Chips der Beziehungen (beziehungen.css), daher 313.
// #1497 ergänzt neun Regeln für Knopfzeile, Seitenleisten-Symbol und die Lage in der Buchansicht, daher 322.
// #1486 ergänzt zwei Kopfzeilen-Regeln (header .gear, header .gear>span), daher 324;
// #1494 verschlankt die Titelzeile des Figurengesprächs und ergänzt Bild und Vorkommen-Chips, daher 327;
// #1487 ändert nur eine Deklaration (.kistatus ohne max-width), Regelzahl bleibt 327.
// #1493 ergänzt die Warte-Bewegung (Lampe atmet, drei Punkte) mit Keyframes und der Ruhigstellung, daher 339;
// danach nur Deklarationen (Abschneiden des Zustandstexts, Kontrastfarben), Regelzahl bleibt 339.
// #1395 ergänzt Fortschrittsseite und Release-Karte.
// #1395 ergänzt Fortschrittsseite und Release-Karte.
// #1489 ergänzt drei Regeln für die Tag-Erklärung.
// #1488 ergänzt einundzwanzig Regeln für das Spaltengerüst von Kapitel und Figur.
// #1498 ergänzt vierzehn Regeln für Figuren-Chips, zwei für den Ortsblock mit Suchfeld.
// #1501 legt den Titelblock ins Raster, blendet die Manuskript-Beschriftung visuell aus und dimmt gesperrte Spalten.
// #1492 (Q359) setzt den Pfad in eine eigene Zeile unter dem Kopf: vier Regeln in kopfzeile.css, drei Handy-Regeln werden zu einer, daher 450.
// #1582 (Q396) ersetzt die Akkordeon-Gruppen durch sieben Reiter: drei Regeln mehr, daher 453.
// #1577 (Q387) ergänzt eine Regel für die Überschrift „Gliederung“ in der linken Spalte.
// #1572 (Q386) fasst die rechte Symbolgruppe in einen eigenen Block (.tools) und hält die Kopfzeile bis 760 px
// einzeilig: fünf Regeln mehr, daher 459.
// #1580 (Q394) ergänzt den Baustein „Gesprächssicherung und Buch-Gespräch“ (buch-baustein.css):
// Rahmen, Kopfzeile, zwei Abschnitte und die Vollbild-Ebene unter 700 px, acht Regeln mehr, daher 467.
assert.equal(regeln.length, 467, "Regelzahl des zusammengebauten CSS hat sich geändert");
assert.equal(kennung, "4af1ce94c9f1066f",
  "Regelmenge des zusammengebauten CSS weicht von web.css vor der Aufteilung ab. " +
  "Bei einer gewollten Änderung den Wert mit --neu erzeugen und hier eintragen.");

// Jede Ansicht hat ihre Datei; web.css trägt nur noch Grundlagen und wird genau einmal eingebunden.
assert.equal(includes.filter(f => f === "web.css").length, 1, "web.css genau einmal einbinden");
const grundlagen = rules(read("web.css"));
assert.ok(grundlagen.length <= 10, "web.css enthält nur noch Grundlagen, gefunden: " + grundlagen.length + " Regeln");
const nurGrundlagen = /^(:root|\.one|\.desk|main:has\(>\.(one|desk)\))/;
for (const r of grundlagen) assert.match(norm(r.selector), nurGrundlagen, "Ansichtsregel gehört nicht in web.css: " + r.selector);
for (const f of teile) {
  assert.ok(fs.existsSync(path.join(root, f)), "eingebundene CSS-Datei fehlt: " + f);
  assert.equal(includes.filter(x => x === f).length, 1, f + " genau einmal einbinden");
  assert.match(read(f).trimStart(), /^\/\*/, f + " braucht einen Kopfkommentar");
}

// Die Plätze für 1.9.20 stehen: Modul und CSS vorhanden, JS eingebunden.
const js = [...src.matchAll(/^@@include (\S+\.js)@@$/gm)].map(m => m[1]);
for (const [modul, css] of Object.entries(MODULE)) {
  assert.ok(js.includes(modul), "JS-Modul nicht in index.src.html: " + modul);
  assert.ok(includes.includes(css), "CSS-Datei nicht in index.src.html: " + css);
  assert.match(read(modul).trimStart(), /^\/\*/, modul + " braucht einen Kopfkommentar");
}
