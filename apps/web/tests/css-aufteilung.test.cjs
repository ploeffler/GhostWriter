// CSS nach Ansicht aufgeteilt (#1408, Q352): Die Regelmenge des zusammengebauten CSS bleibt gleich.
// Aufruf: node apps/web/tests/css-aufteilung.test.cjs
// Die Erwartung steht als Momentaufnahme je Datei unter css-regeln/ (eine Regel je Zeile, sortiert). Neue Regeln
// gehören dort hinein: node apps/web/tests/css-aufteilung.test.cjs --neu. Bewusst keine feste Zahl und keine Kennung
// im Test selbst, und eine Momentaufnahme je Ansicht statt einer gemeinsamen Datei – zwei Aufträge, die verschiedene
// Ansichten ändern, berühren so keine gemeinsame Datei mehr (#1408).
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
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

const jeTeil = new Map(teile.map(f => [f, rules(read(f)).map(r => norm(r.context) + "|" + norm(r.selector) + "{" + norm(r.body) + "}").sort()]));
const regeln = [...jeTeil.values()].flat().sort();
const MOMENT = path.join(__dirname, "css-regeln");
const momentDatei = f => path.join(MOMENT, f.replace(/\.css$/, ".txt"));

if (process.argv.includes("--neu")) {
  fs.rmSync(MOMENT, { recursive: true, force: true });
  fs.mkdirSync(MOMENT, { recursive: true });
  let summe = 0;
  for (const [f, regeln_] of jeTeil) {
    fs.writeFileSync(momentDatei(f), regeln_.join("\n") + "\n");
    summe += regeln_.length;
  }
  console.log("css-regeln/ neu geschrieben:", summe, "Regeln in", jeTeil.size, "Dateien");
  process.exit(0);
}

// Momentaufnahme vergleichen: keine Regel darf verschwinden oder doppelt vorkommen. Neue Regeln sind erlaubt,
// aber sie gehören in die Momentaufnahme ihrer Datei, sonst prüft der Test später nur noch die halbe Wahrheit.
const doppelt = regeln.filter((r, i) => i && regeln[i - 1] === r);
assert.deepEqual(doppelt, [], "Regel doppelt im zusammengebauten CSS: " + doppelt.slice(0, 3).join(" / "));
assert.ok(fs.existsSync(MOMENT), "css-regeln/ fehlt; mit --neu erzeugen");
const teileMitMoment = fs.readdirSync(MOMENT).filter(f => f.endsWith(".txt")).sort();
assert.deepEqual(
  teileMitMoment,
  teile.map(f => path.basename(momentDatei(f))).sort(),
  "css-regeln/ passt nicht zu den eingebundenen CSS-Dateien; mit --neu neu erzeugen",
);
for (const f of teile) {
  const moment = fs.readFileSync(momentDatei(f), "utf8").split("\n").map(x => x.trim()).filter(Boolean);
  const jetzt = jeTeil.get(f), vorher = new Set(moment), jetztSet = new Set(jetzt);
  const fehlt = moment.filter(r => !jetztSet.has(r)), dazu = jetzt.filter(r => !vorher.has(r));
  assert.deepEqual(fehlt, [], "Regeln fehlen in " + f + " gegenüber css-regeln/" + path.basename(momentDatei(f)) +
    " (" + fehlt.length + "): " + fehlt.slice(0, 3).join(" / "));
  assert.deepEqual(dazu, [], "Neue Regeln in " + f + " stehen noch nicht in css-regeln/" + path.basename(momentDatei(f)) +
    " (" + dazu.length + "): " + dazu.slice(0, 3).join(" / ") + " – mit --neu aufnehmen, wenn die Änderung gewollt ist");
}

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
