// Figurenbilder in der Web-App: gezielte Änderung bleibt im Chat (#1873, figurenbild.change; Q560).
// Aufruf: node apps/web/tests/figurenbild-aenderung.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
function make(cfg){
  cfg = cfg || {characters:[{id:"char-anna", name:"Anna", path:"characters/char-anna/figur.md"}], structure:{chapters:[]}};
  const files = {"characters/char-anna/bilder.yml":"bilder:\n- id: bild-001\n  datei: bilder/bild-001.png\n  prompt: Anna am Meer\n  status: idee\n", "images/stil.yml":"medium: aquarell\n"};
  const ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, cfg}, window:{}, esc:String, console, KI:{tab:"figurenbild", msg:""},
    getFile: async p => { if (!(p in files)) throw {message:"nf"}; return {text:files[p], sha:"s"}; },
    charItems: () => (cfg.characters || []), kiOptions: (list, cur) => list.map(([v, l]) => `<option value="${v}"${v === cur ? " selected" : ""}>${l}</option>`).join(""),
    widget(){}, show(){}, GW_PORTS:{}, document:{addEventListener(){}}};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("web/figurenbild-web.js") + "\nthis.api = {kiFigurenPanel, kiFigurenData};", ctx);
  return {ctx};
}
(async () => {
  const {ctx} = make();
  const html = await ctx.api.kiFigurenPanel();
  // Die Ansicht sagt an der Stelle, warum die gezielte Änderung nicht hier passiert – statt eines grauen Knopfs
  assert.match(html, /figurenbild\.change/); assert.match(html, /nur im Chat/); assert.match(html, /Bilddienst/);
  assert.match(html, /neue Variante mit dem bisherigen Bild als Eingabe/);
  // Kein Eintrag in GW_PORTS.actions: der Zustand im Knopf-Inventar bleibt „chat“
  assert.equal(ctx.GW_PORTS.actions && ctx.GW_PORTS.actions["figurenbild.change"], undefined);
  // Gewählt und Idee gehen weiter in der App; die Referenzfreigabe bleibt ein eigener Schritt
  assert.equal(typeof ctx.GW_PORTS.actions["figurenbild.pick"], "function");
  const d = await ctx.api.kiFigurenData(); assert.equal(d.length, 1); assert.equal(d[0].bilder[0].id, "bild-001");
  // Buch ohne Figuren: Hinweis, keine leere Liste
  const leer = make({characters:[], structure:{chapters:[]}});
  assert.match(await leer.ctx.api.kiFigurenPanel(), /Keine Figuren im Buch/);
  console.log("figurenbild-aenderung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
