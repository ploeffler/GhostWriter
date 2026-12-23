// Leseansicht (#1034, Q497): Kapitel als ein Dokument, Abschnitt allein, Bilder an ihrer Stelle, Fassung benannt,
// Teilfehler ehrlich, Zuordnung einer Markierung zum gespeicherten Text. Aufruf: node apps/web/tests/lesen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

const SEC1 = "---\nid: sec-1\nstatus: writing\n---\n\n## Manuskript\n\nErster Absatz mit **fettem** Wort.\n\n![Der Hund](bild:img-0001-hund)\n\nZweiter Absatz. Derselbe Satz steht doppelt. Derselbe Satz steht doppelt.\n";
const SEC2 = "---\nid: sec-2\n---\n\n## Manuskript\n\n### Ansteuerung\n\nText mit Bild in der Zeile ![](bild:img-0002-plan) und weiter.\n";
const SEC3 = "---\nid: sec-3\n---\n\n## Manuskript\n\nDritter Abschnitt.\n";
const IMG1 = "id: img-0001-hund\nsection_id: sec-1\nfile: img-0001-hund.png\ncaption: Hund am Kai\nstatus: approved\nai_generated: true\nsource: chat\nposition: top-center\nwidth_pct: 60\n";
const IMG2 = "id: img-0002-plan\nsection_id: sec-2\nfile: img-0002-plan.jpg\ncaption: Plan der Bucht\nstatus: draft\nai_generated: false\nsource: own\n";
const IMG3 = "id: img-0003-nirgends\nsection_id: sec-1\nfile: img-0003-nirgends.png\ncaption: Nicht im Text\nstatus: draft\nai_generated: false\nsource: own\n";
const NOTE = "format: 1\nsection: sec-2\nnotes:\n- id: hw-0a1b2c3d\n  kind: question\n  text: Ist die Bucht gemeint?\n  state: open\n  created: 2026-12-01T10:00:00Z\n";

function make(files, opt){
  opt = opt || {};
  const calls = [];
  const ctx = {
    S:{owner:"o", repo:"r", readRef:"ghostwriter/buch/x", book:{branch:"buch/x"}, head:"abcdef1234567890", pr:opt.pr || null, stale:opt.stale || 0, sec:null, cfg:{}},
    window:{}, esc:String, plural:(n, one, many) => `${n} ${n === 1 ? one : many}`,
    errText:e => (e && e.message) || String(e), gwNetErr:e => !!(e && (e.code === "offline" || e.code === "server_unavailable")),
    stamp:() => "1.12.2026, 10:00 Uhr", crumbs(){}, busy(){}, show:(v, a) => calls.push({show:v, a}), $:() => null,
    workOf:b => b.work_branch || "ghostwriter/" + b.branch, chapters:() => ctx.S.struct || [], allSecs:() => (ctx.S.struct || []).flatMap(c => (c.sections || []).map(s => ({c, s}))),
    getFile:async (p, ref) => { const f = files[p]; if (f == null) throw {status:404, code:"http_404", message:"Not Found"}; return {text:f}; },
    listDir:async (d, ref) => Object.keys(files).filter(k => k.startsWith(d + "/")).map(k => ({name:k.slice(d.length + 1), path:k})),
    msOf:t => { const k = "\n## Manuskript\n", i = t.indexOf(k); return i < 0 ? "" : t.slice(i + k.length).trim(); },
    hwPath:sid => "hinweisliste/" + sid + ".yml",
    hwParse:text => { const m = /^format: 1\nsection: (\S+)\nnotes:\n([\s\S]*)$/.exec(String(text)); if (!m) return {error:"Die Datei ist keine Hinweisliste."};
      const notes = [...m[2].matchAll(/- id: (\S+)\n  kind: (\S+)\n  text: (.*)\n  state: (\S+)/g)].map(x => ({id:x[1], kind:x[2], text:x[3], state:x[4]}));
      return {notes, section:m[1]}; },
    hwBase:async () => "sha256:0123456789abcdef",
    hwSave:async () => ({pr:{number:3}}), hwNew:(kind, text, anchor) => ({id:"hw-11223344", kind, text, anchor, state:"open"}), hwAnchorFor:() => ({anchor:{quote:"Stelle"}}), anchorOf:() => ({quote:"Stelle"}),
    hwResolve:() => ({status:"found", from:0, to:5}), hwDescribe:() => "", HW:{sid:"", path:"", error:""}, needWrite(){},
    GW_PORTS:{git:{getBlob:async (p, ref) => { if (/fehlt|0003/.test(p)) throw {message:"nicht ladbar"}; return {b64:"iVBORw0KGgo=", mime:"image/png"}; }}, afterRender:null},
    console, setTimeout, clearTimeout
  };
  vm.createContext(ctx); vm.runInContext(read("vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("lesen-web.js") + `
this.api = {lesenTarget, lesenLoad, lesenKopf, lesenTokenize, lesenMapTok, lesenOrig, lesenFind, lesenPlain, lesenSavedText, lesenKurz, LESEN, LESEN_TOK, LESEN_BILD};`, ctx);
  return {ctx, calls};
}
const GLIEDERUNG = {chapters:[
  {id:"ch-1", path:"chapters/01", title:"Ankunft", sections:[{id:"sec-1", title:"Am Hafen", path:"chapters/01/sections/01.md"}, {id:"sec-2", title:"Die Bucht", path:"chapters/01/sections/02.md"}, {id:"sec-3", title:"Am Abend", path:"chapters/01/sections/03.md"}]},
  {id:"ch-2", path:"chapters/02", title:"Abschied", sections:[{id:"sec-9", title:"Abfahrt", path:"chapters/02/sections/01.md"}]}]};
const FILES = {"chapters/01/sections/01.md":SEC1, "chapters/01/sections/02.md":SEC2, "chapters/01/sections/03.md":SEC3,
  "chapters/01/images/sec-1/img-0001-hund.yml":IMG1, "chapters/01/images/sec-1/img-0003-nirgends.yml":IMG3,
  "chapters/01/images/sec-2/img-0002-plan.yml":IMG2, "hinweisliste/sec-2.yml":NOTE};

(async () => {
  // Ziel: Kapitel vollständig und in Buchreihenfolge, Abschnitt nur sein Abschnitt
  let {ctx, calls} = make(FILES);
  ctx.S.struct = GLIEDERUNG.chapters;
  const kap = ctx.api.lesenTarget({kind:"chapter", id:"ch-1"});
  assert.equal(kap.kind, "chapter"); assert.equal(kap.chapterNo, 1); assert.equal(kap.chapterTitle, "Ankunft");
  assert.equal(JSON.stringify(kap.secs.map(s => s.no + " " + s.title)), JSON.stringify(["1.1 Am Hafen", "1.2 Die Bucht", "1.3 Am Abend"]));
  const ein = ctx.api.lesenTarget({kind:"section", id:"sec-2"});
  assert.equal(ein.kind, "section"); assert.equal(ein.no, "1.2"); assert.equal(ein.secs.length, 1); assert.equal(ein.secs[0].id, "sec-2");
  assert.equal(JSON.stringify(ein.back), JSON.stringify({view:"section", arg:"sec-2"}));
  assert.equal(ctx.api.lesenTarget({kind:"chapter", id:"ch-9"}), null);
  assert.equal(ctx.api.lesenTarget({kind:"section", id:"sec-77"}), null, "unbekannter Abschnitt");

  // Laden: Reihenfolge, Bilder mit Unterschrift und Position, Fassung, Teilfehler
  const d = await ctx.api.lesenLoad(kap);
  assert.equal(JSON.stringify(d.secs.map(r => r.id)), JSON.stringify(["sec-1", "sec-2", "sec-3"]), "Buchreihenfolge");
  assert.equal(d.ref, "ghostwriter/buch/x"); assert.equal(d.head, "abcdef1234567890"); assert.equal(d.pr, null);
  const [r1, r2, r3] = d.secs;
  assert.match(r1.text, /Erster Absatz/, "nur das Manuskript, ohne Kopfbereich");
  assert.equal(r1.figures.length, 1);
  assert.equal(r1.figures[0].id, "img-0001-hund"); assert.equal(r1.figures[0].caption, "Der Hund", "Unterschrift aus dem Verweis, nicht aus der Beschreibung");
  assert.equal(r1.figures[0].position, "top-center"); assert.equal(r1.figures[0].width, 60);
  assert.match(r1.figures[0].url, /^data:image\/png;base64,/, "Bild über den angemeldeten Zugriff als Daten-URL");
  assert.equal(JSON.stringify(r1.extra), JSON.stringify(["img-0003-nirgends"]), "nicht eingebundenes Bild wird nicht gezeigt");
  assert.ok(d.problems.some(p => /img-0003-nirgends/.test(p) && /nicht im Text eingebunden/.test(p)));
  assert.equal(r2.figures[0].caption, "Plan der Bucht", "ohne Unterschrift im Verweis gilt die Bildbeschreibung");
  assert.equal(r2.figures[0].position, "", "ohne Position steht das Bild im Text");
  assert.equal(r2.notes.length, 1); assert.equal(r2.notes[0].id, "hw-0a1b2c3d");
  assert.equal(r3.notes.length, 0);
  // Fassung wird benannt; Änderungspaket und älterer Stand stehen im Kopf
  const kopf = ctx.api.lesenKopf(kap, d);
  assert.match(kopf, /Gelesene Fassung: Arbeitsstand <code>ghostwriter\/buch\/x<\/code>, Commit <code>abcdef1<\/code>/);
  assert.match(kopf, /3 Abschnitte/); assert.match(kopf, /2 Bilder/); assert.match(kopf, /1 offener Hinweis/);
  assert.match(kopf, /Kapitel 1: Ankunft/);
  assert.match(ctx.api.lesenKopf(kap, Object.assign({}, d, {pr:{number:7, url:"https://example.test/7"}, stale:Date.parse("2026-12-20T08:00:00Z")})), /Änderungspaket <a href="https:\/\/example.test\/7"[^>]*>#7<\/a>, Arbeitsstand <code>ghostwriter\/buch\/x<\/code>/);
  assert.match(ctx.api.lesenKopf(kap, Object.assign({}, d, {stale:Date.parse("2026-12-20T08:00:00Z")})), /älterer Stand vom 1\.12\.2026, 10:00 Uhr/);

  // Teilfehler: ein fehlender Abschnitt und ein nicht ladbares Bild stehen sichtbar, der Rest bleibt
  const kap2 = ctx.api.lesenTarget({kind:"chapter", id:"ch-2"});
  ctx.S.struct = GLIEDERUNG.chapters;
  const mitFehler = make({"chapters/02/sections/01.md":SEC3, "chapters/02/images/sec-9/img-0009.yml":"id: img-0009\nsection_id: sec-9\nfile: img-0009.png\ncaption: Weg\nai_generated: false\nsource: own\nstatus: draft\n"});
  mitFehler.ctx.S.struct = GLIEDERUNG.chapters;
  const d2 = await mitFehler.ctx.api.lesenLoad(kap2);
  assert.equal(d2.secs.length, 1); assert.equal(d2.secs[0].err, "");
  const ohne = make({});
  ohne.ctx.S.struct = GLIEDERUNG.chapters;
  const d3 = await ohne.ctx.api.lesenLoad(kap2);
  assert.equal(d3.secs[0].err, "nicht gefunden");
  assert.ok(d3.problems.some(p => /Abschnitt 2\.1 „Abfahrt“: nicht gefunden/.test(p)), "fehlender Abschnitt mit Nummer und Titel");
  assert.match(ohne.ctx.api.lesenKopf(kap2, d3), /Nicht vollständig/);
  assert.match(ohne.ctx.api.lesenKopf(kap2, d3), /1 Abschnitt nicht ladbar/);

  // Lesetext mit Platzhaltern: Bild ohne Position an seiner Stelle, oben/unten gestelltes entfernt
  const t1 = ctx.api.lesenTokenize(r1.text, r1.figures);
  assert.equal(t1.src.indexOf(ctx.api.LESEN_TOK), -1, "oben gestelltes Bild bekommt keinen Platzhalter im Text");
  assert.equal(t1.reps.length, 1); assert.equal(t1.reps[0].tStart, t1.reps[0].tEnd);
  const t2 = ctx.api.lesenTokenize(r2.text, r2.figures);
  assert.ok(t2.src.includes(ctx.api.LESEN_TOK + "0" + ctx.api.LESEN_TOK), "Bild im Text bekommt seinen Platzhalter");

  // Zuordnung: gerenderter Text → gespeicherter Text (Markdown-Zeichen fallen weg, Bildverweise haben andere Länge)
  const ohneBild = t2.src.replace(ctx.api.LESEN_TOK + "0" + ctx.api.LESEN_TOK, "");
  const plain = ctx.api.lesenPlain(ohneBild), tok = ctx.api.lesenMapTok(plain, t2.src);
  assert.equal(ctx.api.lesenOrig(t2.reps, t2.reps[0].tStart), r2.text.indexOf("![](bild:"), "Anfang des Bildverweises im gespeicherten Text");
  assert.equal(ctx.api.lesenOrig(t2.reps, tok[plain.indexOf("Text mit")]), r2.text.indexOf("Text mit"));
  assert.equal(ctx.api.lesenOrig(t2.reps, tok[plain.indexOf("und weiter")]), r2.text.indexOf("und weiter"), "nach dem Bild stimmt die Stelle wieder");
  // Überschrift, Liste und Betonung: die Stelle bleibt auffindbar
  const s1 = ctx.api.lesenPlain("Erster Absatz mit fettem Wort."), tok1 = ctx.api.lesenMapTok(s1, r1.text);
  assert.equal(ctx.api.lesenOrig(t1.reps, tok1[0]), r1.text.indexOf("Erster Absatz"));
  const liste = "### Ansteuerung\n\n- erster Punkt\n- zweiter Punkt";
  const lplain = ctx.api.lesenPlain("Ansteuerung erster Punkt zweiter Punkt"), ltok = ctx.api.lesenMapTok(lplain, liste);
  assert.equal(ctx.api.lesenOrig([], ltok[lplain.indexOf("zweiter")]), liste.indexOf("zweiter"));

  // Stelle suchen: Marken stören nicht, Mehrdeutiges wird abgelehnt
  const found = ctx.api.lesenFind(r1.text, "fettem Wort", r1.text.indexOf("Erster"));
  assert.equal(ctx.api.lesenPlain(r1.text.slice(found.from, found.to)), "fettem Wort");
  assert.equal(found.from, r1.text.indexOf("**fettem"), "die Stelle beginnt an der Betonung, nicht im Leerraum");
  const fett = ctx.api.lesenFind(r1.text, "**fettem** Wort", 0);
  assert.equal(ctx.api.lesenPlain(r1.text.slice(fett.from, fett.to)), "fettem Wort", "Marken des Renderers stören nicht");
  assert.equal(ctx.api.lesenFind(r1.text, "Derselbe Satz steht doppelt.", 0), null, "zweimal vorhanden: nicht zuordnen");
  assert.equal(ctx.api.lesenFind(r1.text, "gibt es nicht", 0), null);
  assert.equal(ctx.api.lesenFind(r1.text, "", 0), null);
  assert.equal(ctx.api.lesenFind(SEC3, "Dritter Abschnitt.", 0).from, SEC3.indexOf("Dritter"));

  // Tabelle im Buchtext (#1817): die Zuordnung überspringt Striche und Trennzeile, die Zellentexte bleiben auffindbar
  const tabelle = "| Name | Wert |\n|---|---:|\n| Albert | 4 |\n| Berta | 12 |";
  const tplain = "Name Wert Albert 4 Berta 12", ttok = ctx.api.lesenMapTok(tplain, tabelle);
  assert.equal(ctx.api.lesenOrig([], ttok[tplain.indexOf("Albert")]), tabelle.indexOf("Albert"));
  assert.equal(ctx.api.lesenOrig([], ttok[tplain.indexOf("Berta")]), tabelle.indexOf("Berta"), "nach der Trennzeile stimmt die Stelle wieder");

  // Meldungen zum Speichern
  assert.equal(ctx.api.lesenSavedText({nothing:true}, "Gespeichert.").kind, "info");
  assert.match(ctx.api.lesenSavedText({local:true}, "Hinweis gespeichert.").text, /Nur auf diesem Gerät gespeichert/);
  assert.match(ctx.api.lesenSavedText({pr:{number:5}}, "Hinweis gespeichert.").text, /Änderungspaket #5/);

  console.log("lesen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
