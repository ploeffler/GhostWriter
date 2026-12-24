// Material einbringen in der Web-App (#1873 A, material.add). Aufruf: node apps/web/tests/material.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const FILES = {"quellen/2024-05-01-opa/material.yml":"art: foto\nname: Opa\ndatum: 2024-05-01\noriginal: original.jpg\nminderjaehrige: false\n",
  "quellen/2024-05-01-opa/original.jpg":"binär", "quellen/verzeichnis.md":"# Verzeichnis\n"};
function make(files, extra){
  files = Object.assign({}, files);
  const calls = [], ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, cfg:{}}, window:{scrollTo(){}}, esc:String, crumbs(){}, busy(){}, errText: e => e.message,
    msgBox: () => "", $: () => ({innerHTML:""}), console, show: (v, a) => calls.push({show:v, a}),
    getFile: async p => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p]}; },
    listDir: async d => { const m = new Map(); Object.keys(files).filter(k => k.startsWith(d + "/")).forEach(k => { const rest = k.slice(d.length + 1), first = rest.split("/")[0]; m.set(first, {name:first, type:rest.includes("/") ? "dir" : "file"}); }); return [...m.values()]; },
    prepareWork: async () => "ghostwriter/buch/a",
    commit: async (fs_, message, opts) => { calls.push({commit:fs_.map(f => ({path:f.path, text:typeof f.content === "string", b64:typeof f.b64 === "string"})), message, action:opts && opts.action});
      if (!fs_.length) return {nothing:true}; fs_.forEach(f => { files[f.path] = typeof f.content === "string" ? f.content : "binär"; }); return {pr:{number:7, url:"u"}}; },
    savedMsg: (what, r) => r.nothing ? {kind:"info", html:"Keine Änderungen"} : {kind:"ok", html:what}, failMsg: e => ({kind:"err", html:e.message}),
    imgB64: bytes => Buffer.from(bytes).toString("base64"), GW_PORTS:{}};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("web/material-web.js") + "\nthis.api = {matSlug, matDatum, matFolder, matMeta, matFileProblem, matArtProblem, matOriginal, matAdd, materialList, materialView};", ctx);
  return {ctx, calls, files};
}
const J = x => JSON.parse(JSON.stringify(x));
const FOTO = {name:"Opa 1962.JPG", size:12, arrayBuffer:async () => new Uint8Array([1, 2, 3]).buffer};
(async () => {
  let {ctx, calls, files} = make(FILES);
  // Kurzname und Ordner wie scripts/material.py (slug(), quellen/<datum>-<kurzname>)
  assert.equal(ctx.api.matSlug("Opa am See"), "opa-am-see");
  assert.equal(ctx.api.matSlug("Foto vom Ölbild"), "foto-vom-oelbild");
  assert.equal(ctx.api.matSlug("  Rückgabe  "), "rueckgabe");
  assert.equal(ctx.api.matFolder("2024-05-01", "Opa am See"), "quellen/2024-05-01-opa-am-see");
  // Datum: JJJJ-MM-TT, leer = heute, unmögliches Datum abgelehnt
  assert.equal(ctx.api.matDatum("1962-07-14"), "1962-07-14");
  assert.equal(ctx.api.matDatum(""), new Date().toISOString().slice(0, 10));
  assert.throws(() => ctx.api.matDatum("14.07.1962"), e => /JJJJ-MM-TT/.test(e.message));
  assert.throws(() => ctx.api.matDatum("1962-02-31"), e => /JJJJ-MM-TT/.test(e.message));
  // material.yml wie add() in scripts/material.py: Art, Name, Datum, Original, Minderjährige, leere Listen
  assert.deepEqual(J(ctx.api.matMeta({art:"foto", name:"Opa", datum:"1962-07-14", original:"original.jpg", minors:true})),
    {art:"foto", name:"Opa", datum:"1962-07-14", original:"original.jpg", minderjaehrige:true, beschreibung:"", offen:[], bearbeitung:[], personen:[]});
  assert.equal(ctx.api.matOriginal("Opa.JPG"), "original.jpg"); assert.equal(ctx.api.matOriginal("brief.pdf"), "original.pdf");
  // Datei und Art prüfen
  assert.equal(ctx.api.matFileProblem(FOTO), "");
  assert.match(ctx.api.matFileProblem(null), /Bitte eine Datei wählen/);
  assert.match(ctx.api.matFileProblem({name:"schreiben.exe", size:10}), /Nur PNG, JPEG/);
  assert.match(ctx.api.matFileProblem({name:"brief.pdf", size:50000001}), /größer als 50 MB/);
  assert.equal(ctx.api.matArtProblem("foto"), "");
  assert.match(ctx.api.matArtProblem("film"), /Art: foto \(Foto\), foto-vom-foto/);

  // Ablegen: Original unverändert und material.yml in einem Commit
  ({ctx, calls, files} = make(FILES));
  await ctx.api.matAdd({file:FOTO, art:"foto", name:"Opa am See", datum:"1962-07-14", minors:true});
  const c = calls.find(x => x.commit);
  assert.deepEqual(J(c.commit), [{path:"quellen/1962-07-14-opa-am-see/original.jpg", text:false, b64:true},
    {path:"quellen/1962-07-14-opa-am-see/material.yml", text:true, b64:false}]);
  assert.equal(c.message, "Material „Opa am See“ abgelegt"); assert.equal(c.action, "material.add");
  assert.equal(ctx.window.jsyaml.load(files["quellen/1962-07-14-opa-am-see/material.yml"]).original, "original.jpg");
  assert.equal(ctx.window.jsyaml.load(files["quellen/1962-07-14-opa-am-see/material.yml"]).minderjaehrige, true);
  assert.equal(ctx.S.msg.kind, "ok"); assert.match(ctx.S.msg.html, /quellen\/1962-07-14-opa-am-see/);

  // Vorhandener Ordner wird nie überschrieben
  ({ctx, calls, files} = make(FILES));
  await ctx.api.matAdd({file:FOTO, art:"foto", name:"Opa", datum:"2024-05-01"});
  assert.equal(calls.some(x => x.commit), false); assert.match(ctx.S.msg.html, /gibt es schon/);
  // Fehler: Art, Kurzname, Datum, Datei – nichts geschrieben
  for (const [d, re] of [[{file:FOTO, art:"film", name:"X"}, /Art: foto/], [{file:FOTO, art:"foto", name:" "}, /Kurznamen/],
    [{file:FOTO, art:"foto", name:"X", datum:"31.12.2020"}, /JJJJ-MM-TT/], [{file:{name:"a.exe", size:1}, art:"foto", name:"X"}, /Nur PNG, JPEG/]])
  { const r = make(FILES); await r.ctx.api.matAdd(d); assert.match(r.ctx.S.msg.html, re); assert.equal(r.calls.some(x => x.commit), false); }

  // Liste und Ansicht: vorhandene Einträge mit Art und Zustand, Formular zum Ablegen
  ({ctx, calls, files} = make(FILES));
  const list = await ctx.api.materialList();
  assert.deepEqual(J(list.map(m => [m.folder, m.art, m.name])), [["2024-05-01-opa", "foto", "Opa"]]);
  await ctx.api.materialView();
  assert.equal(ctx.S.view, "material");
  ctx.GW_PORTS.actions["material.add"](); assert.equal(ctx.S.view, "material");
  ctx.S.book = null; await ctx.api.materialView(); assert.equal(calls.at(-1).show, "library");
  console.log("material.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
