// PDF-Stil wählen (Q148): Katalog, Pin schreiben, Erben, keine Änderung ohne Unterschied.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const ROOT = path.join(__dirname, "../../.."), read = p => fs.readFileSync(path.join(ROOT, p), "utf8"), plain = v => JSON.parse(JSON.stringify(v));
const COMMIT = "b".repeat(40), GY = "project:\n  title: Test\n  language: de\n  author: Autor\ntypesetting:\n  font: termes\n";
const PLUGIN = "name: pdf-gestaltung\nversion: 0.1.0\nkinds: [data]\npdf_styles:\n  modern: styles/modern.yml\n  klassisch: styles/klassisch.yml\n";
const STATE = `plugins:\n  pdf-gestaltung:\n    version: 0.1.0\n    commit: ${COMMIT}\n`;
function make(opts = {}){
  const files = {"ghostwriter.yml":GY, ".ghostwriter/plugins/pdf-gestaltung/plugin.yml":PLUGIN, ".ghostwriter/plugins.yml":STATE, ...(opts.files || {})};
  const calls = [];
  const c = {S:{readRef:"buch/a", msg:null}, window:{}, console, Date, JSON, Object, Array, String, RegExp, Number, esc:String, busy(){}, errText:e => e.message || String(e),
    failMsg:e => ({kind:"err", html:e.message || String(e)}), savedMsg:(t) => ({kind:"ok", html:t}), here:() => ({view:"project"}), back(){ calls.push("back"); }, crumbs(){},
    $:() => ({set innerHTML(v){ calls.push({html:v}); }, get innerHTML(){ return ""; }}), msgBox:() => "", show:v => calls.push({show:v}),
    getFile:async p => { if (!(p in files)) throw {status:404}; return {text:files[p], sha:"s" + files[p].length}; },
    changed:(f, o) => Object.entries(f).filter(([p, v]) => v !== o[p]).map(([path, content]) => ({path, content})),
    commit:async (f, m, o) => { calls.push({files:f, message:m, opts:o}); f.forEach(x => { files[x.path] = x.content; }); return {}; },
    GW_PORTS:{}, document:{addEventListener(){}}};
  vm.createContext(c); vm.runInContext(read("apps/web/vendor/js-yaml.min.js"), c); c.window.jsyaml = vm.runInContext("jsyaml", c);
  vm.runInContext(read("apps/web/pdfstil-web.js") + "\nthis.x={pdsCatalog,pdsStyleText,pdsOrigin,pdsData,pdsWrite,styleCard};", c);
  return {c, files, calls};
}
(async () => {
  let t = make();
  assert.deepEqual(plain(t.c.x.pdsCatalog(PLUGIN, STATE)), {styles:["klassisch", "modern"], version:"0.1.0", commit:COMMIT});
  assert.throws(() => t.c.x.pdsCatalog("name: x\n", STATE));
  assert.throws(() => t.c.x.pdsCatalog(PLUGIN, "plugins:\n  pdf-gestaltung:\n    version: 0.1.0\n"));
  assert.equal(t.c.x.pdsOrigin({source:"book"}), "im Buch gewählt");
  assert.equal(t.c.x.pdsOrigin({source:"inherited"}), "geerbt von Bibliothek oder Serie");

  t = make();
  let d = await t.c.x.pdsData();
  assert.equal(d.source, "inherited"); assert.equal(d.chosen, ""); assert.deepEqual(plain(d.cat.styles), ["klassisch", "modern"]);
  await t.c.x.pdsWrite("klassisch");
  assert.equal(t.c.S.msg.kind, "ok");
  assert.match(t.files["plugins/pdf-gestaltung/style.yml"], new RegExp("style:\\s+plugin: pdf-gestaltung\\s+style: klassisch\\s+version: 0\\.1\\.0\\s+commit: " + COMMIT));
  assert.equal(t.calls.find(x => x.files).opts.action, "project.style.update");
  assert.equal(t.files["ghostwriter.yml"], GY);

  // Eigene Werte bleiben beim Wechsel und beim Erben stehen.
  t = make({files:{"plugins/pdf-gestaltung/style.yml":"values:\n  font: sans\n"}});
  await t.c.x.pdsWrite("modern");
  assert.match(t.files["plugins/pdf-gestaltung/style.yml"], /font: sans/);
  d = await t.c.x.pdsData(); assert.equal(d.source, "book"); assert.equal(d.chosen, "modern");
  await t.c.x.pdsWrite("");
  assert.equal(t.files["plugins/pdf-gestaltung/style.yml"], "values:\n  font: sans\n");
  d = await t.c.x.pdsData(); assert.equal(d.source, "inherited");

  // Kein Schreiben ohne Unterschied.
  t = make();
  await t.c.x.pdsWrite("");
  assert.equal(t.c.S.msg.kind, "info"); assert.equal(t.calls.some(x => x.files), false);

  // Ohne Plugin-Zustand: klare Meldung, kein Schreiben.
  t = make({files:{".ghostwriter/plugins.yml":"plugins: {}\n"}});
  await assert.rejects(t.c.x.pdsData(), e => /Quellcommit/.test(e.message));
  const card = await t.c.x.styleCard();
  assert.equal(card, "");
  console.log("pdfstil ok");
})().catch(e => { console.error(e); process.exit(1); });
