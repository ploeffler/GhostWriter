// Wortwahl „Buch“ statt „Projekt“ in sichtbaren Texten (#1459). Aufruf: node apps/web/tests/buch-wortwahl.test.cjs
// Technische Namen bleiben (S.view === "project", Widget projektuebersicht/projekteinstellungen, Datei s11-projekt-kapitel.js,
// ghostwriter.yml, Aktionen project.*); geprüft werden nur sichtbare Beschriftungen. Die Vorlagen von ghostwriter-ui
// („Projektübersicht“, „Projektdaten bearbeiten“ als Beschriftung) folgen mit ghostwriter-ui#118.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const root = path.join(__dirname, "..", "..", ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");
/* Kommentare sind Entwicklertexte und bleiben; geprüft wird der Code. */
const ohneKommentare = s => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\w])\/\/[^\n]*/g, "$1");

const geaendert = {
  "apps/shared/s05-daten-vorlagen.js": [["Projektübersicht wird geladen", "Buchübersicht wird geladen"], ["siehe Projektübersicht", "siehe Buchübersicht"]],
  "apps/shared/s06-darstellung.js": [["Projektübersicht wird geladen …", "Die Daten zum Buch werden geladen …"]],
  "apps/shared/s09-schreiben.js": [["in der Projektübersicht", "in der Buchübersicht"]],
  "apps/shared/s11-projekt-kapitel.js": [["Projektdaten geändert", "Buchdaten geändert"], ["Projektdaten gespeichert.", "Buchdaten gespeichert."]],
  "apps/shared/s15-ki-laeufe.js": [["in der Projektübersicht", "in der Buchübersicht"]],
  "apps/shared/s17-claude-chat.js": [["gegen die Projektvorgaben", "gegen die Vorgaben des Buchs"]],
  "apps/web/zeitleiste-web.js": [["in der Projektübersicht", "in der Buchübersicht"]],
  "apps/web/figurenbild-web.js": [["Bildstil des Projekts gespeichert", "Bildstil des Buchs gespeichert"]],
  "apps/web/projekt-einstellungen-web.js": [["\"Projekteinstellungen\"", "\"Bucheinstellungen\""], ["(Projektwährung)", "(Buchwährung)"]],
  "scripts/render_view.py": [["'Projektdaten bearbeiten'", "'Buchdaten bearbeiten'"], ["### 📝 Projektdaten bearbeiten", "### 📝 Buchdaten bearbeiten"]]
};

for (const [datei, paare] of Object.entries(geaendert)){
  const src = ohneKommentare(read(datei));
  for (const [alt, neu] of paare){
    assert.ok(src.includes(neu), `${datei}: „${neu}“ fehlt`);
    assert.ok(!src.includes(alt), `${datei}: „${alt}“ steht noch im Code`);
  }
}

// Geladene App: derselbe Stand, keine sichtbare „Projekt“-Beschriftung mehr
const app = ohneKommentare(read("apps/web/index.html"));
for (const alt of ["Projektübersicht", "Projektdaten", "Projekteinstellungen", "Projektwährung", "Bildstil des Projekts", "Projektvorgaben"])
  assert.ok(!app.includes(alt), `geladene App nennt das Buch noch „${alt}“`);
for (const neu of ["Die Daten zum Buch werden geladen …", "Buchübersicht wird geladen", "Buchdaten geändert", "Buchdaten gespeichert.",
  "Bildstil des Buchs gespeichert", "Bucheinstellungen", "(Buchwährung)", "in der Buchübersicht", "gegen die Vorgaben des Buchs"])
  assert.ok(app.includes(neu), `geladene App: „${neu}“ fehlt`);

// Ladehinweis beim Öffnen: Text der Aufrufstelle durch das geladene busy() schicken
const busySrc = app.match(/function busy\(t\)\{[^\n]*\}/);
assert.ok(busySrc, "busy() fehlt in der geladenen App");
const projektZweig = app.match(/view === "project"\)\{[^\n]*busy\("([^"]+)"\)/);
assert.ok(projektZweig, "Ladehinweis der Projektansicht fehlt");
assert.equal(projektZweig[1], "Die Daten zum Buch werden geladen …");
const ziel = {innerHTML:""};
const ctx = {esc: s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[c]), $: () => ziel, document:{}};
vm.createContext(ctx);
vm.runInContext(busySrc[0], ctx);
ctx.busy(projektZweig[1]);
assert.match(ziel.innerHTML, /Die Daten zum Buch werden geladen …/, "der Ladehinweis erscheint so nicht");
assert.doesNotMatch(ziel.innerHTML, /Projekt/, "der Ladehinweis nennt das Buch noch „Projekt“");

// Technische Namen unverändert
for (const technisch of ['view === "project"', '"projektuebersicht"', 'psOpen("projekteinstellungen"', '"project.settings.update"', '"ghostwriter.yml"'])
  assert.ok(app.includes(technisch), `technischer Name fehlt: ${technisch}`);
assert.ok(fs.existsSync(path.join(root, "apps/shared/s11-projekt-kapitel.js")), "Dateiname s11-projekt-kapitel.js bleibt");

// Englische Sichttexte der Textansichten (Chat-Fallback)
const en = JSON.parse(read("templates/i18n/views/en.json")), de = JSON.parse(read("templates/i18n/views/de.json"));
assert.equal(en["settings.heading"], "### ⚙️ Book settings");
assert.match(en["settings.budget_row"], /Amount in book currency/);
assert.match(en["wizard.4.note"], /later in book details/);
assert.match(en["wizard.12.note"], /later in book settings/);
assert.match(en["cost.project_only"], /see the book overview/);
assert.equal(de["settings.heading"], "### ⚙️ Bucheinstellungen");
assert.match(de["settings.budget_row"], /Betrag in Buchwährung/);
assert.match(de["wizard.4.note"], /in den Buchdaten/);
assert.match(de["wizard.12.note"], /in den Bucheinstellungen/);
assert.match(de["cost.project_only"], /siehe Buchübersicht/);
for (const [sprache, texte] of [["de", de], ["en", en]])
  for (const [schluessel, text] of Object.entries(texte))
    assert.doesNotMatch(text, /Projekt|project (?:details|settings|overview|currency)/, `${sprache}.json ${schluessel} nennt das Buch noch „Projekt“`);

console.log("buch-wortwahl.test.cjs: ok");
