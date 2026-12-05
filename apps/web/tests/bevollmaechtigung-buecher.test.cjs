// #1019: Bevollmächtigung für ein neu angelegtes Buch (noch nicht in library.json). Aufruf: node apps/web/tests/bevollmaechtigung-buecher.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "bevollmaechtigung-web.js"), "utf8");
const SHA = "a".repeat(40);
function load(libBooks, refs){
  const ctx = {S:{owner:"o", repo:"r", lib:{books:[]}}, GW_PORTS:{agent:"x", git:{getFile: async () => ({text:JSON.stringify({books:libBooks.map(branch => ({branch}))})})}}, document:{addEventListener(){}}, $:() => null, store:{get(){}, set(){}}, crumbs(){}, busy(){}, esc:String,
    token:() => "t", repoBase:() => "/repos/o/r", encPath:p => p, forgetCommits(){}, errText:e => (e && e.message) || String(e), deDate:x => x, msgBox:() => "", window:{}, JSON, Date, Set, Object, Array, String, Number, Promise, encodeURIComponent, RegExp,
    rest: async (method, p) => { const m = /git\/ref\/heads\/(.+)$/.exec(p); if (m && refs.includes(m[1])) return {object:{sha:SHA}}; throw {status:404, message:"nicht gefunden"}; }};
  vm.runInNewContext(src + "\n;this.__x = {dlgValidateBooks};", ctx);
  return ctx.__x;
}
const info = {default_branch:"main"};
(async () => {
  let x = load(["buch/alt"], ["buch/alt", "buch/neu"]);
  await x.dlgValidateBooks(info, ["buch/alt"]);
  await x.dlgValidateBooks(info, ["buch/alt", "buch/neu"]); // neu angelegt, library.json noch nicht aktualisiert
  await assert.rejects(x.dlgValidateBooks(info, ["buch/alt", "buch/weg"]), e => /nicht mehr vorhanden: buch\/weg/.test(e.message)); // gelöscht
  await assert.rejects(x.dlgValidateBooks(info, ["main"]), e => /Kein vorhandenes Buch: main/.test(e.message));
  await assert.rejects(x.dlgValidateBooks(info, []), e => /kein vorhandenes Buch/.test(e.message));
  console.log("bevollmaechtigung-buecher ok");
})().catch(e => { console.error(e); process.exit(1); });
