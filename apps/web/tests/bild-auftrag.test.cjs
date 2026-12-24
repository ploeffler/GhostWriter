// Bild-Auftrag in der Web-App (#1873, image.prompt; Q560). Aufruf: node apps/web/tests/bild-auftrag.test.cjs
// Erwartete Texte stammen aus scripts/images.py prompt: gleicher Abschnitt, gleiche Figuren, gleicher Stil.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8"), J = x => JSON.parse(JSON.stringify(x));
const SEC = "---\nid: sec-1\ntitle: Anfang\ncharacters: [char-anna]\n---\n\n## Manuskript\n\nDer Hund läuft am Meer.\n";
const ANNA = "---\nid: char-anna\nname: Anna\nvisual: \"kurze rote Haare, Sommersprossen\"\n---\n\n## Beschreibung\n\nAnna ist Fischerin.\n";
const FILES = {"chapters/01/sections/01.md":SEC, "characters/char-anna/figur.md":ANNA};
const P1 = "Stil: Aquarell, weiche Kanten\n\nSzene: Der Hund läuft am Meer\n\nFiguren (immer genau so darstellen):\n- Anna: kurze rote Haare, Sommersprossen\n\nOhne Schrift, Buchstaben oder Logos im Bild. Hochformat oder Querformat passend zur Szene.";
const P2 = "Stil: Aquarell, weiche Kanten\n\nGrafik: Wege am Deich\n\nFiguren (immer genau so darstellen):\n- Anna: kurze rote Haare, Sommersprossen\n\nBeschriftungen genau so und gut lesbar (keine weiteren Texte, keine Logos):\n- „Nordsee“\n- „Deich“\n\nKlare, sachliche Darstellung. Hochformat oder Querformat passend zum Inhalt.";
function make(cfg){
  cfg = cfg || {characters:[{id:"char-anna", name:"Anna", path:"characters/char-anna/figur.md"}], images:{style:"Aquarell, weiche Kanten"},
    structure:{chapters:[{id:"ch-01", title:"Eins", path:"chapters/01", sections:[{id:"sec-1", title:"Anfang", path:"chapters/01/sections/01.md"}]}]}};
  const calls = [], files = Object.assign({}, FILES);
  const ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, cfg, sec:null}, window:{}, esc:String, shortTitle:() => "Kurz", crumbs(){}, busy(){}, errText:e => e.message,
    getFile: async p => { if (!(p in files)) throw {message:"nf"}; return {text:files[p], sha:"s"}; }, listDir: async () => [], pool: async (i, n, fn) => Promise.all(i.map(fn)),
    charItems: () => (cfg.characters || []), chapters: () => cfg.structure.chapters || [],
    widget: (n, d, more) => calls.push({n, d, extra:more}), show: (v, a) => calls.push({show:v, a}), GW_PORTS:{}, console,
    prepareWork: async () => "ghostwriter/buch/a", loadBookData: async () => {},
    commit: async () => { calls.push({commit:true}); return {pr:{number:1, url:"u"}}; }, changed: () => [], savedMsg: (w, r) => ({kind:"ok", html:w}), failMsg: e => ({kind:"err", html:e.message})};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  const s03 = read("shared/s03-abschnittsdateien.js"), s12 = read("shared/s12-figuren.js");
  vm.runInContext(/const msOf = .*\n/.exec(s03)[0] + /function front\(t\)\{.*\n/.exec(s03)[0] + /function charParts\(text\)\{[\s\S]*?\n\}\n/.exec(s12)[0], ctx);
  ctx.charFile = async it => (files[it.path] || "");
  vm.runInContext(read("web/bilder-web.js") + "\nthis.api = {imgPromptText, imgPromptData, imgPromptSeed, imgPromptResolve, imagesView};", ctx);
  return {ctx, calls, files};
}
(async () => {
  let {ctx, calls} = make();
  // Wortlaut wie scripts/images.py prompt: Stil, Szene, Figuren, Vorgaben der Art
  assert.equal(ctx.api.imgPromptText({style:"Aquarell, weiche Kanten", scene:"Der Hund läuft am Meer", characters:[{name:"Anna", look:"kurze rote Haare, Sommersprossen"}]}), P1);
  assert.equal(ctx.api.imgPromptText({style:"Aquarell, weiche Kanten", scene:"Wege am Deich", kind:"graphic", labels:"Nordsee, Deich",
    characters:[{name:"Anna", look:"kurze rote Haare, Sommersprossen"}]}), P2);
  // Grafik ohne Beschriftungen: der Satz aus dem Skript; ohne Stil beginnt der Auftrag mit der Szene
  assert.match(ctx.api.imgPromptText({scene:"Karte", kind:"graphic"}), /^Grafik: Karte\n\nBeschriftungen nur, wo sie zum Verständnis nötig sind/);
  assert.match(ctx.api.imgPromptText({scene:"Nur Szene"}), /^Szene: Nur Szene\n\nOhne Schrift/);
  // Figur ohne Bildbeschreibung: nur der Name, wie im Skript („- Anna“)
  assert.match(ctx.api.imgPromptText({scene:"x", characters:[{name:"Anna", look:""}]}), /Figuren \(immer genau so darstellen\):\n- Anna\n/);
  // Fehler wie im Skript: Beschriftungen nur bei Grafiken, Szene Pflicht
  assert.throws(() => ctx.api.imgPromptText({scene:"x", labels:"A"}), e => /Beschriftungen gibt es nur bei Grafiken/.test(e.message));
  assert.throws(() => ctx.api.imgPromptText({scene:"  "}), e => /Bitte die Szene beschreiben/.test(e.message));
  // Figuren auflösen: Kennung, Name, Name mit anderer Schreibung; unbekannt ist ein Fehler
  assert.deepEqual(J(ctx.api.imgPromptResolve(["Anna"])), ["char-anna"]);
  assert.deepEqual(J(ctx.api.imgPromptResolve(["char-anna", "anna"])), ["char-anna", "char-anna"]);
  assert.throws(() => ctx.api.imgPromptResolve(["Bea"]), e => /Figur „Bea“ nicht gefunden/.test(e.message));
  // Angaben des Abschnitts: Stil aus dem Buch, Figuren aus dem Kopf der Abschnittsdatei samt fester Bildbeschreibung
  const d = await ctx.api.imgPromptData("sec-1", {scene:"Der Hund läuft am Meer"});
  assert.equal(d.style, "Aquarell, weiche Kanten"); assert.deepEqual(J(d.names), ["Anna"]); assert.equal(d.characters[0].look, "kurze rote Haare, Sommersprossen");
  assert.equal(ctx.api.imgPromptText(d), P1);
  // Der Auftrag kann Figuren ausdrücklich setzen (image.prompt mit characters)
  const d2 = await ctx.api.imgPromptData("sec-1", {scene:"x", characters:["char-anna"]}); assert.deepEqual(J(d2.names), ["Anna"]);
  // Vorgaben für das Formular: Figuren des Abschnitts, Szene und Art aus dem Auftrag
  ctx.S.imgPromptArgs = {section_id:"sec-1", scene:"Aus dem Widget", kind:"graphic", labels:["A", "B"]};
  const seed = ctx.api.imgPromptSeed("sec-1", {TARGET_CHARACTERS:"Anna"});
  assert.equal(seed.scene, "Aus dem Widget"); assert.equal(seed.kind, "graphic"); assert.equal(seed.labels, "A, B"); assert.deepEqual(J(seed.names), ["Anna"]);
  assert.equal(ctx.api.imgPromptSeed("sec-9", {TARGET_CHARACTERS:"Anna"}).scene, "", "Auftrag eines anderen Abschnitts gilt nicht");
  // Ansicht: Bilder, Formular zum Ablegen und der Bild-Auftrag; image.prompt öffnet sie und schreibt nichts
  ctx.S.imgPromptArgs = null;
  await ctx.api.imagesView("sec-1");
  const view = calls.at(-1); assert.equal(view.n, "bilder"); assert.match(view.extra, /Bild hinzufügen/); assert.match(view.extra, /Bild-Auftrag/);
  assert.match(view.extra, /data-img-prompt-build/); assert.match(view.extra, /data-img-prompt-copy/); assert.match(view.extra, /data-img-prompt-use/);
  assert.match(view.extra, /Die App erzeugt kein Bild/);
  assert.equal(typeof ctx.GW_PORTS.actions["image.prompt"], "function");
  await ctx.GW_PORTS.actions["image.prompt"]({section_id:"sec-1", scene:"Der Hund läuft am Meer"});
  assert.deepEqual(J(calls.at(-1)), {show:"images", a:"sec-1"}); assert.equal(ctx.S.imgPromptArgs.scene, "Der Hund läuft am Meer");
  assert.equal(calls.filter(c => c.commit).length, 0, "der Auftrag schreibt nichts ins Repository");
  // Ohne Abschnitt: Hinweis statt Fehler
  ctx.S.sec = null; ctx.S.imgSec = null;
  await ctx.GW_PORTS.actions["image.prompt"]({});
  assert.equal(calls.at(-1).show, "project"); assert.equal(ctx.S.msg.kind, "info");
  console.log("bild-auftrag.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
