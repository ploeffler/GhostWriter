// Bilder eines Abschnitts in der Web-App (#951, view.images). Aufruf: node apps/web/tests/bilder.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const SEC = "---\nid: sec-1\ncharacters: [char-a]\n---\n\n## Manuskript\n\nText ![Hund](bild:img-0001-hund) weiter.\n";
const FILES = {"chapters/01/sections/01.md":SEC, "chapters/01/images/sec-1/img-0001-hund.yml":"id: img-0001-hund\nsection_id: sec-1\ncaption: Der Hund\nstatus: approved\nsource: chat\nwidth_px: 800\nheight_px: 600\nposition: top-left\nwidth_pct: 50\n",
  "chapters/01/images/sec-1/img-0002-katze.yml":"id: img-0002-katze\nsection_id: sec-1\ncaption: Die Katze\nsource: own\n", "matter/widmung.md":"---\nid: mat-widmung\n---\n\n## Manuskript\n\nFür dich\n"};
function make(files, cfg){
  const calls = [], ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, sec:null, cfg:cfg}, window:{}, esc:String, shortTitle: () => "Kurz", crumbs(){}, busy(){}, errText: e => e.message,
    getFile: async p => { if (!(p in files)) throw {message:"nf"}; return {text:files[p]}; }, listDir: async d => Object.keys(files).filter(k => k.startsWith(d + "/")).map(k => ({name:k.slice(d.length + 1), path:k})),
    pool: async (items, n, fn) => Promise.all(items.map(fn)), charItems: () => (cfg.characters || []), front: t => { const m = /^---\n([\s\S]*?)\n---/.exec(t); return m ? ctx.window.jsyaml.load(m[1]) : {}; },
    msOf: t => { const k = "\n## Manuskript\n", i = t.indexOf(k); return i < 0 ? "" : t.slice(i + k.length).trim(); },
    widget: (n, d) => calls.push({n, d}), show: (v, a) => calls.push({show:v, a}), GW_PORTS:{}, console, chapters: () => ctx.S.struct || []};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("web/bilder-web.js") + "\nthis.api = {imagesData, imagesView};", ctx);
  return {ctx, calls};
}
(async () => {
  const cfg = {characters:[{id:"char-a", name:"Anna"}], images:{style:"Aquarell"}, structure:{chapters:[{id:"ch-1", path:"chapters/01", sections:[{id:"sec-1", title:"Anfang", path:"chapters/01/sections/01.md"}]}], front_matter:[{id:"mat-widmung", title:"Widmung", path:"matter/widmung.md"}]}};
  let {ctx, calls} = make(FILES, cfg);
  const d = await ctx.api.imagesData("sec-1");
  assert.equal(d.TARGET_ID, "sec-1"); assert.equal(d.TARGET_TITLE, "Anfang"); assert.equal(d.IMAGE_STYLE, "Aquarell"); assert.equal(d.TARGET_CHARACTERS, "Anna"); assert.equal(d.IMAGES.length, 2);
  const a = d.IMAGES[0], b = d.IMAGES[1];
  assert.equal(a.I_ID, "img-0001-hund"); assert.equal(a.I_CAPTION, "Der Hund"); assert.equal(a.I_STATE, "approved"); assert.equal(a.I_SOURCE, "im Chat erzeugt"); assert.equal(a.I_SIZE, "800 × 600 px"); assert.equal(a.I_IN_TEXT, "1"); assert.equal(a.I_POSITION, "top-left"); assert.equal(a.I_WIDTH, 50);
  assert.equal(b.I_STATE, "draft"); assert.equal(b.I_SOURCE, "eigenes Bild"); assert.equal(b.I_SIZE, ""); assert.equal(b.I_IN_TEXT, ""); assert.equal(b.I_POSITION, ""); assert.equal(b.I_WIDTH, 100);
  // Teil von Vor- und Nachspann: Ordner unter matter/images, leer ohne Bilder
  const m = await ctx.api.imagesData("mat-widmung"); assert.equal(m.TARGET_TITLE, "Widmung"); assert.equal(m.IMAGES.length, 0);
  await assert.rejects(ctx.api.imagesData("sec-9"), e => /nicht gefunden/.test(e.message));
  // #1024: Abschnitt, den die Abschnittsansicht aus dem Index (S.struct) kennt, obwohl ghostwriter.yml keine structure.chapters enthält
  const idxOnly = make(FILES, Object.assign({}, cfg, {structure:{front_matter:cfg.structure.front_matter}}));
  idxOnly.ctx.S.struct = [{id:"ch-1", path:"chapters/01", sections:[{id:"sec-1", title:"Anfang", path:"chapters/01/sections/01.md"}]}];
  const di = await idxOnly.ctx.api.imagesData("sec-1"); assert.equal(di.TARGET_ID, "sec-1"); assert.equal(di.IMAGES.length, 2);
  assert.equal((await idxOnly.ctx.api.imagesData("mat-widmung")).TARGET_TITLE, "Widmung", "Vor-/Nachspann weiter aus cfg.structure");
  // falsches oder veraltetes Ziel: keine Ratekennung, anonymisierte Diagnose (Art und Mengen), Rückkehr statt Fehlerschleife
  for (const bad of ["sec-9", "mat-fehlt", "", undefined]) await assert.rejects(ctx.api.imagesData(bad), e => /nicht gefunden \(Ziel: (Abschnitt|Vor-\/Nachspann|ohne Kennung); geladen: 0 Kapitel, 0 Abschnitte, 1 Teile\)/.test(e.message) && !/sec-9|mat-fehlt/.test(e.message.replace(/„[^“]*“/, "")));
  // Buchwechsel: der neue Stand zeigt nie Abschnitte des vorherigen Buchs
  const other = make({}, {structure:{chapters:[{id:"ch-9", path:"chapters/09", sections:[{id:"sec-9", title:"Neu", path:"chapters/09/sections/01.md"}]}]}});
  await assert.rejects(other.ctx.api.imagesData("sec-1"), e => /nicht gefunden/.test(e.message));
  await ctx.api.imagesView("sec-1"); assert.equal(calls.at(-1).n, "bilder");
  await ctx.api.imagesView("sec-9"); assert.equal(calls.at(-1).show, "project"); assert.equal(ctx.S.msg.kind, "err");
  ctx.S.book = null; await ctx.api.imagesView("sec-1"); assert.equal(calls.at(-1).show, "library");
  ctx.GW_PORTS.actions["view.images"]({section_id:"sec-1"}); assert.deepEqual(calls.at(-1), {show:"images", a:"sec-1"});
  ctx.GW_PORTS.actions["view.images"]({}); assert.equal(calls.at(-1).show, "project");
  console.log("bilder.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
