// Bilder eines Abschnitts in der Web-App (#951, view.images; Ablage, Lage und Einfügen #1873 A).
// Aufruf: node apps/web/tests/bilder.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), crypto = require("node:crypto");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const SEC = "---\nid: sec-1\ncharacters: [char-a]\n---\n\n## Manuskript\n\nText ![Hund](bild:img-0001-hund) weiter.\n";
const FILES = {"chapters/01/sections/01.md":SEC, "chapters/01/images/sec-1/img-0001-hund.yml":"id: img-0001-hund\nsection_id: sec-1\ncaption: Der Hund\nstatus: approved\nsource: chat\nwidth_px: 800\nheight_px: 600\nposition: top-left\nwidth_pct: 50\n",
  "chapters/01/images/sec-1/img-0002-katze.yml":"id: img-0002-katze\nsection_id: sec-1\ncaption: Die Katze\nsource: own\n", "matter/widmung.md":"---\nid: mat-widmung\n---\n\n## Manuskript\n\nFür dich\n"};
function make(files, cfg, extra){
  files = Object.assign({}, files);   // jeder Lauf schreibt in eine eigene Kopie
  const calls = [], ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, sec:null, cfg:cfg}, window:{}, esc:String, shortTitle: () => "Kurz", crumbs(){}, busy(){}, errText: e => e.message,
    crypto:crypto.webcrypto, btoa: s => Buffer.from(s, "binary").toString("base64"), createImageBitmap: async () => ({width:800, height:600, close(){}}),
    getFile: async p => { if (!(p in files)) throw {message:"nf"}; return {text:files[p], sha:"sha-" + files[p].length}; }, listDir: async d => Object.keys(files).filter(k => k.startsWith(d + "/")).map(k => ({name:k.slice(d.length + 1), path:k})),
    pool: async (items, n, fn) => Promise.all(items.map(fn)), charItems: () => (cfg.characters || []),
    widget: (n, d, more) => calls.push({n, d, extra:more}), show: (v, a) => calls.push({show:v, a}), GW_PORTS:{}, console, chapters: () => ctx.S.struct || [],
    msgBox: () => "", $: id => id === "img-wo" ? {value:(extra && extra.wo) || "end"} : null,
    prepareWork: async () => "ghostwriter/buch/a", loadBookData: async () => {},
    changed: (f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commit: async (fs_, message, opts) => { calls.push({commit:fs_.map(f => ({path:f.path, text:typeof f.content === "string", b64:typeof f.b64 === "string"})), message, action:opts && opts.action});
      if (!fs_.length) return {nothing:true}; fs_.forEach(f => { files[f.path] = typeof f.content === "string" ? f.content : "binär"; }); return {pr:{number:7, url:"u"}}; },
    savedMsg: (what, r) => r.nothing ? {kind:"info", html:"Keine Änderungen"} : {kind:"ok", html:what}, failMsg: e => ({kind:"err", html:e.message})};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  const s03 = read("shared/s03-abschnittsdateien.js");   // die echten Hilfen (msOf, front, block, setBlock)
  vm.runInContext(/const msOf = .*\n/.exec(s03)[0] + /function front\(t\)\{.*\n/.exec(s03)[0] + /function block\(md, h\)\{[\s\S]*?\n\}\n/.exec(s03)[0] + /function setBlock\(md, h, val\)\{.*\n/.exec(s03)[0], ctx);
  vm.runInContext(read("web/bilder-web.js") + "\nthis.api = {imagesData, imagesView, imgSlug, imgTaken, imgNextId, imgNextRun, imgMetaNew, imgRunMd, imgFileProblem, imgLayoutNext, imgLayoutText, imgPlaceText, imgParas, imgUnits, imgAdd, imgSaveLayout, imgPlaceSave, imgAddCard};", ctx);
  return {ctx, calls, files};
}
const J = x => JSON.parse(JSON.stringify(x));
const PNG = {name:"hund.png", size:8, arrayBuffer:async () => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer};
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
  await ctx.api.imagesView("sec-1"); assert.equal(calls.at(-1).n, "bilder"); assert.match(calls.at(-1).extra, /Bild hinzufügen/, "unter den Bildern steht das Formular zum Ablegen"); assert.equal(ctx.S.imgSec, "sec-1");
  await ctx.api.imagesView("sec-9"); assert.equal(calls.at(-1).show, "project"); assert.equal(ctx.S.msg.kind, "err");
  ctx.S.book = null; await ctx.api.imagesView("sec-1"); assert.equal(calls.at(-1).show, "library");
  ctx.S.book = {branch:"buch/a"};
  ctx.GW_PORTS.actions["view.images"]({section_id:"sec-1"}); assert.deepEqual(calls.at(-1), {show:"images", a:"sec-1"});
  ctx.GW_PORTS.actions["view.images"]({}); assert.equal(calls.at(-1).show, "project");

  // ---------- Kennung und Nummern wie scripts/images.py ----------
  assert.equal(ctx.api.imgSlug("Der große Hund"), "der-grosse-hund");
  assert.equal(ctx.api.imgSlug("Äpfel & Öl im Garten"), "aepfel-oel-im-garten");
  assert.equal(ctx.api.imgSlug("Café"), "cafe");
  assert.equal(ctx.api.imgSlug("   "), "");
  assert.equal(ctx.api.imgSlug("x".repeat(60)), "x".repeat(40));
  assert.deepEqual([...ctx.api.imgTaken(["img-a.yml", "img-a-2.png", "run-001.md", "notiz.txt"])], ["img-a", "img-a-2"]);
  assert.equal(ctx.api.imgNextId(new Set(), "Der Hund", "Anfang"), "img-der-hund");
  assert.equal(ctx.api.imgNextId(ctx.api.imgTaken(["img-der-hund.yml", "img-der-hund-2.png"]), "Der Hund"), "img-der-hund-3");
  assert.equal(ctx.api.imgNextId(new Set(), "", "Anfang"), "img-anfang");
  assert.equal(ctx.api.imgNextRun(["run-001.md", "run-003.md", "img-x.yml"]), "run-004");
  assert.equal(ctx.api.imgNextRun([]), "run-001");

  // ---------- Lage und Breite (layout()) ----------
  const m0 = {id:"img-x", caption:"X", position:"top-left", width_pct:50};
  assert.deepEqual(J(ctx.api.imgLayoutNext(m0, "text", 80)), {id:"img-x", caption:"X", width_pct:80}, "„text“ entfernt die Lage");
  assert.equal(ctx.api.imgLayoutNext(m0, "bottom-center", "").position, "bottom-center");
  assert.equal(ctx.api.imgLayoutNext(m0, "", "").position, "top-left", "ohne Angabe bleibt die Lage");
  assert.throws(() => ctx.api.imgLayoutNext(m0, "mitte", null), e => /Lage: oben links, oben mittig/.test(e.message));
  assert.throws(() => ctx.api.imgLayoutNext(m0, null, 5), e => /Breite in Prozent: 10 bis 100/.test(e.message));
  assert.throws(() => ctx.api.imgLayoutNext(m0, null, 55.5), e => /Breite in Prozent/.test(e.message));
  assert.equal(ctx.api.imgLayoutText({position:"top-left", width_pct:50}), "oben links, 50 % der Seitenbreite");
  assert.equal(ctx.api.imgLayoutText({}), "an der Stelle im Text, 100 % der Seitenbreite");

  // ---------- Einfügen in den Text (placement_problems(), subsection_units()) ----------
  const MS = "Erster Absatz.\n\nZweiter Absatz.\n\nDritter Absatz.";
  assert.equal(ctx.api.imgPlaceText(MS, "img-a", 2, false), "Erster Absatz.\n\nZweiter Absatz.\n\n![](bild:img-a)\n\nDritter Absatz.");
  assert.equal(ctx.api.imgPlaceText(MS, "img-a", "end", false), MS + "\n\n![](bild:img-a)");
  assert.equal(ctx.api.imgPlaceText(MS, "img-a", "start", false), "![](bild:img-a)\n\n" + MS);
  assert.equal(ctx.api.imgPlaceText("", "img-a", "end", false), "![](bild:img-a)");
  assert.equal(ctx.api.imgPlaceText("Nur ein Absatz.", "img-a", 1, false), "Nur ein Absatz.\n\n![](bild:img-a)");
  assert.throws(() => ctx.api.imgPlaceText("Text mit ![A](bild:img-a).", "img-a", "end", false), e => /steht schon im Text/.test(e.message));
  assert.throws(() => ctx.api.imgPlaceText("Text mit ![A](bild:img-b).", "img-a", "end", false), e => /steht schon ein Bild; erlaubt ist eines/.test(e.message));
  assert.throws(() => ctx.api.imgPlaceText(MS, "img-a", 9, false), e => /Stelle im Text wählen/.test(e.message));
  assert.throws(() => ctx.api.imgPlaceText(MS, "img-A", "end", false), e => /ungültig/.test(e.message));
  // Feingliederung (#707): ein Bild je Unterabschnitt statt je Abschnitt
  const SUBS = "### Eins\n\nText A.\n\n![](bild:img-b)\n\n### Zwei\n\nText B.";
  assert.equal(ctx.api.imgPlaceText(SUBS, "img-a", "end", true), SUBS + "\n\n![](bild:img-a)");
  assert.throws(() => ctx.api.imgPlaceText(SUBS, "img-a", 1, true), e => /Im Unterabschnitt steht schon ein Bild/.test(e.message));
  assert.throws(() => ctx.api.imgPlaceText(SUBS, "img-a", "end", false), e => /Im Abschnitt steht schon ein Bild/.test(e.message));
  assert.deepEqual(J(ctx.api.imgUnits("Vor\n\n### Eins\n\nA\n\n## Kapitel\n\nB").map(u => u.title)), [null, "Eins", null]);

  // ---------- Beschreibung und Auftragsprotokoll wie add() in scripts/images.py ----------
  const sha = "a".repeat(64);
  assert.deepEqual(J(ctx.api.imgMetaNew({id:"img-hund", section_id:"sec-1", ext:".png", caption:" Der Hund ", alt:"", source:"chat", prompt:"Ein Hund", credit:"Foto: A", run:"run-001", sha, w:800, h:600, resized:false})),
    {id:"img-hund", section_id:"sec-1", file:"img-hund.png", caption:"Der Hund", alt:"Der Hund", status:"draft", ai_generated:true, source:"chat",
     original_file:"img-hund.png", original_sha256:sha, prompt:"Ein Hund", run:"run-001", credit:"Foto: A", width_px:800, height_px:600});
  const own = ctx.api.imgMetaNew({id:"img-hund", section_id:"sec-1", ext:".jpg", caption:"Der Hund", source:"own", sha, w:10, h:20, resized:true});
  assert.equal(own.ai_generated, false); assert.equal(own.original_file, "originals/img-hund.jpg", "verkleinert: Original bleibt unter originals/");
  const run = ctx.api.imgRunMd({id:"img-hund", ext:".png", run:"run-002", section_id:"sec-1", source:"chat", prompt:"Ein Hund"});
  assert.match(run, /^---\nid: run-002\ntype: illustration\nsection_id: sec-1\nstatus: completed\n/);
  assert.match(run, /selected: img-hund\.png/); assert.match(run, /# Bildauftrag 002/); assert.match(run, /## Prompt\n\nEin Hund/);
  assert.match(ctx.api.imgRunMd({id:"img-x", ext:".png", run:"run-001", section_id:"sec-1", source:"copy"}), /\(nicht festgehalten\)/);
  assert.equal(ctx.api.imgFileProblem(PNG), "");
  assert.match(ctx.api.imgFileProblem(null), /Bitte eine Bilddatei wählen/);
  assert.match(ctx.api.imgFileProblem({name:"hund.gif", size:10}), /Nur PNG oder JPEG/);
  assert.match(ctx.api.imgFileProblem({name:"hund.png", size:20000001}), /größer als 20 MB/);

  // ---------- Bild ablegen (image.add): Bild, Beschreibung und Protokoll in einem Commit ----------
  let r = make(FILES, cfg);
  await r.ctx.api.imgAdd({section_id:"sec-1", file:PNG, caption:"Der Hund im Garten", alt:"", source:"chat", prompt:"Ein Hund im Garten"});
  let c = r.calls.find(x => x.commit);
  assert.deepEqual(J(c.commit), [{path:"chapters/01/images/sec-1/img-der-hund-im-garten.png", text:false, b64:true},
    {path:"chapters/01/images/sec-1/img-der-hund-im-garten.yml", text:true, b64:false}, {path:"chapters/01/images/sec-1/run-001.md", text:true, b64:false}]);
  assert.equal(c.message, "Bild „Der Hund im Garten“ abgelegt"); assert.equal(c.action, "image.add");
  const yml = r.ctx.window.jsyaml.load(r.files["chapters/01/images/sec-1/img-der-hund-im-garten.yml"]);
  assert.equal(yml.id, "img-der-hund-im-garten"); assert.equal(yml.file, "img-der-hund-im-garten.png"); assert.equal(yml.section_id, "sec-1");
  assert.equal(yml.original_file, "img-der-hund-im-garten.png"); assert.match(yml.original_sha256, /^[a-f0-9]{64}$/);
  assert.equal(yml.width_px, 800); assert.equal(yml.height_px, 600); assert.equal(yml.run, "run-001"); assert.equal(yml.status, "draft");
  assert.equal(r.ctx.S.msg.kind, "ok"); assert.deepEqual(J(r.calls.at(-1)), {show:"images", a:"sec-1"});
  // eigenes Bild: kein Auftragsprotokoll, ai_generated false
  r = make(FILES, cfg);
  await r.ctx.api.imgAdd({section_id:"sec-1", file:{name:"foto.JPG", size:8, arrayBuffer:PNG.arrayBuffer}, caption:"Die Katze", source:"own"});
  c = r.calls.find(x => x.commit);
  assert.deepEqual(J(c.commit).map(f => f.path), ["chapters/01/images/sec-1/img-die-katze.jpg", "chapters/01/images/sec-1/img-die-katze.yml"]);
  assert.equal(r.ctx.window.jsyaml.load(r.files["chapters/01/images/sec-1/img-die-katze.yml"]).ai_generated, false);
  // Fehler: Unterschrift fehlt, falsche Dateiart, zu groß ohne Bestätigung – nichts geschrieben
  r = make(FILES, cfg);
  await r.ctx.api.imgAdd({section_id:"sec-1", file:PNG, caption:"  "}); assert.match(r.ctx.S.msg.html, /Bildunterschrift/);
  await r.ctx.api.imgAdd({section_id:"sec-1", file:{name:"a.gif", size:8}, caption:"X"}); assert.match(r.ctx.S.msg.html, /Nur PNG oder JPEG/);
  r.ctx.createImageBitmap = async () => ({width:5000, height:100, close(){}});
  await r.ctx.api.imgAdd({section_id:"sec-1", file:PNG, caption:"X"}); assert.match(r.ctx.S.msg.html, /Verkleinern ausdrücklich bestätigen/);
  assert.equal(r.calls.some(x => x.commit), false, "kein Commit bei Fehlern");

  // ---------- Lage speichern (image.layout) ----------
  r = make(FILES, cfg); r.ctx.S.imgSec = "sec-1";   // wie in der Bilder-Ansicht; das Widget schickt keine Abschnittskennung
  await r.ctx.api.imgSaveLayout({image_id:"img-0001-hund", position:"bottom-center", width:60});
  c = r.calls.find(x => x.commit);
  assert.deepEqual(J(c.commit), [{path:"chapters/01/images/sec-1/img-0001-hund.yml", text:true, b64:false}]);
  assert.equal(c.action, "image.layout"); assert.equal(c.message, "Bild „Der Hund“: Platzierung geändert");
  const lay = r.ctx.window.jsyaml.load(r.files["chapters/01/images/sec-1/img-0001-hund.yml"]);
  assert.equal(lay.position, "bottom-center"); assert.equal(lay.width_pct, 60); assert.equal(lay.caption, "Der Hund", "übrige Felder bleiben");
  assert.match(r.ctx.S.msg.html, /unten mittig, 60 % der Seitenbreite/);
  // ohne Änderung kein Commit; unbekanntes Bild und fehlende Kennung: Meldung statt Absturz
  r = make(FILES, cfg); r.ctx.S.imgSec = "sec-1";
  await r.ctx.api.imgSaveLayout({image_id:"img-0001-hund", position:"top-left", width:50}); assert.equal(r.calls.some(x => x.commit), false); assert.equal(r.ctx.S.msg.kind, "info");
  await r.ctx.api.imgSaveLayout({image_id:"img-fehlt", position:"top-left"}); assert.equal(r.ctx.S.msg.kind, "err");
  await r.ctx.api.imgSaveLayout({}); assert.match(r.ctx.S.msg.html, /Bild-Kennung fehlt/);
  r = make(FILES, cfg);   // ohne Abschnitt: zurück ins Projekt statt in eine leere Bilder-Ansicht
  await r.ctx.api.imgSaveLayout({image_id:"img-0001-hund", position:"top-left"}); assert.match(r.ctx.S.msg.html, /Bild-Kennung|nicht gefunden/); assert.equal(r.calls.at(-1).show, "project");
  await r.ctx.api.imgSaveLayout({image_id:"img-0001-hund", section_id:"sec-9", position:"top-left"}); assert.match(r.ctx.S.msg.html, /nicht gefunden/);

  // ---------- Bild einfügen (image.place) ----------
  const cfg2 = {structure:{chapters:[{id:"ch-2", path:"chapters/02", sections:[{id:"sec-2", title:"Zwei", path:"chapters/02.md"}]}]}};
  r = make({}, cfg2, {wo:"end"});
  r.files["chapters/02.md"] = "---\nid: sec-2\napprovals:\n  section: false\n---\n\n## Manuskript\n\nErster Absatz.\n\nZweiter Absatz.\n";
  await r.ctx.api.imgPlaceSave("img-neu", "sec-2");
  c = r.calls.find(x => x.commit);
  assert.equal(c.action, "image.place"); assert.equal(c.message, "Bild „img-neu“ in Abschnitt „Zwei“ eingefügt", "ohne lesbare Beschreibung steht die Kennung");
  assert.match(r.files["chapters/02.md"], /Zweiter Absatz\.\n\n!\[\]\(bild:img-neu\)\n/, "als eigener Absatz am Ende");
  // abgeschlossener Abschnitt: nichts eingefügt
  r = make({}, cfg2, {wo:"end"});
  r.files["chapters/02.md"] = "---\nid: sec-2\napprovals:\n  section: true\n---\n\n## Manuskript\n\nText.\n";
  await r.ctx.api.imgPlaceSave("img-neu", "sec-2");
  assert.match(r.ctx.S.msg.html, /abgeschlossen/); assert.equal(r.calls.some(x => x.commit), false);
  console.log("bilder.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
