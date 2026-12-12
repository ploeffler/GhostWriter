// Chronologie in der Buchansicht (#951): Zeile „Chronologie: N Einträge“ wie in der Chat-Übersicht.
// Aufruf: node apps/web/tests/chronologie-buchansicht.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");

function make(file){
  const ctx = {
    S:{readRef:"buch/a"}, window:{}, plural:(n, one, many) => `${n} ${n === 1 ? one : many}`,
    getFile:async p => { if (p !== "story/chronology.yml" || file == null) throw {message:"nf"}; return {text:file}; }
  };
  vm.createContext(ctx);
  vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("shared/s05-daten-vorlagen.js") + "\nthis.api = {chronologyText};", ctx);
  return ctx.api;
}

(async () => {
  assert.equal(await make(null).chronologyText(), "");
  assert.equal(await make("entries: []\n").chronologyText(), "");
  assert.equal(await make("entries:\n  - id: chr-001\n    what: Ankunft\n").chronologyText(), "Chronologie: 1 Eintrag");
  assert.equal(await make("entries:\n  - id: chr-001\n  - id: chr-002\n").chronologyText(), "Chronologie: 2 Einträge");
  assert.equal(await make("entries: [\n").chronologyText(), "", "kaputtes YAML darf die Übersicht nicht brechen");
  console.log("chronologie-buchansicht.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
