// #1586 (Q428): „Cannot read properties of null (reading 'title_short')“ im Schritt characters.
// Ohne geöffnetes Buch (z. B. nach der Datenansicht oder über den Zurück-Knopf) darf die Figurenliste
// nicht abstürzen, sondern sagt im Klartext, dass ein Buch geöffnet werden muss.
// Aufruf: node apps/web/tests/figuren-ohne-buch.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const grab = (src, re) => { const m = re.exec(src); assert.ok(m, "nicht gefunden: " + re); return m[0]; };
const s05 = read("shared/s05-daten-vorlagen.js"), s12 = read("shared/s12-figuren.js");

function make(S){
  const ctx = {S, console, window:{jsyaml:require(path.join(__dirname, "..", "vendor", "js-yaml.min.js"))},
    loadSecFiles:async () => {}, allSecs:() => [], chapters:() => [], cached:() => null, front:() => ({}),
    getFile:async () => ({text:""}), listDir:async () => [], pool:(items, n, fn) => Promise.all(items.map(fn)),
    refImages:async () => [], portraitOf:() => null, portraitData:async () => "", base:() => ({}), charUsage:() => ({}),
    charFile:async () => "", charParts:() => ({head:{}}), ROLE_DE:{main:"Hauptfigur"}, SOURCE_DE:{}, loadSeries:async () => null, GW_PORTS:{}};
  vm.createContext(ctx);
  vm.runInContext([grab(s05, /const shortTitle = .*\n/), grab(s12, /const charItems = .*\n/), grab(s12, /const charSource = .*\n/),
    grab(s12, /async function charListData\(\)\{[\s\S]*?\n\}\n/), grab(s12, /async function allChars\(\)\{[\s\S]*?\n\}\n/),
    "this.api = {shortTitle, charItems, charListData};"].join("\n"), ctx);
  return ctx.api;
}

(async () => {
  // 1) Ohne Buch und ohne title_short in der Konfiguration: shortTitle() wirft nicht mehr (das war der Absturz)
  let api = make({cfg:{project:{}}, book:null, readRef:"buch/a"});
  assert.equal(api.shortTitle(), "", "ohne Buch leerer Kurztitel statt TypeError");
  api = make({cfg:null, book:null, readRef:"buch/a"});
  assert.equal(api.shortTitle(), "", "auch ohne Konfiguration kein TypeError");
  api = make({cfg:{project:{title_short:"Kurz"}}, book:null, readRef:"buch/a"});
  assert.equal(api.shortTitle(), "Kurz", "der Kurztitel aus der Konfiguration bleibt");
  api = make({cfg:null, book:{branch:"buch/a", title:"Ganz", title_short:"Kurz"}, readRef:"buch/a"});
  assert.equal(api.shortTitle(), "Kurz", "Buch ohne geladene Konfiguration: Kurztitel aus dem Buch");

  // 2) Ohne Buch: die Figurenliste sagt es im Klartext und nennt keinen JavaScript-Fehler
  api = make({cfg:{project:{}, characters:[]}, book:null, readRef:"buch/a"});
  await assert.rejects(api.charListData(), e => {
    assert.match(String(e && e.message), /geöffnetes Buch/, "Klartext statt Absturz");
    assert.doesNotMatch(String(e && e.message), /title_short|Cannot read/, "kein JavaScript-Fehler mehr");
    return true;
  });
  // 3) Buch offen, aber Konfiguration (noch) nicht geladen: charItems() wirft nicht, die Liste sagt es ebenso
  api = make({cfg:null, book:{branch:"buch/a"}, readRef:"buch/a"});
  assert.deepEqual(Array.from(api.charItems()), [], "ohne Konfiguration keine Figuren statt Absturz");
  await assert.rejects(api.charListData(), e => { assert.match(String(e && e.message), /noch nicht geladen/, "offenes Buch ohne Daten sagt das im Klartext"); return true; });

  // 4) Normalfall bleibt: Figuren und Kurztitel kommen wie bisher
  api = make({cfg:{project:{title_short:"Kurz"}, characters:[{id:"char-anna", name:"Anna"}]}, book:{branch:"buch/a", title:"Ganz"}, readRef:"buch/a"});
  const d = await api.charListData();
  assert.equal(d.PROJECT_TITLE_SHORT, "Kurz");
  assert.equal(d.CHARACTERS.length, 1);
  assert.equal(d.CHARACTERS[0].C_NAME, "Anna");

  console.log("figuren-ohne-buch.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
