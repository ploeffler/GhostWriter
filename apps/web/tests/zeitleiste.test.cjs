// Zeitleiste in der Web-App (#951, view.timeline). Aufruf: node apps/web/tests/zeitleiste.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
function make(files, cfg){
  const calls = [], ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, cfg:cfg || {}}, window:{}, document:{}, esc:String, plural:(n, a, b) => `${n} ${n === 1 ? a : b}`,
    shortTitle: () => "Kurz", crumbs(){}, busy(){}, errText: e => e.message, getFile: async p => { if (!(p in files)) throw {message:"nf"}; return {text:files[p]}; },
    widget: (n, d, extra) => calls.push({n, d, extra}), show: (v, a) => calls.push({show:v, a}), GW_PORTS:{}, console};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = ctx.jsyaml || vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("web/zeitleiste-web.js") + "\nthis.api = {timelineData, timelineView, tlInterval, tlLabel, tlDayMinutes};", ctx);
  return {ctx, calls};
}
const CHR = `entries:
  - {id: chr-1, kind: point, date: 1944-05-12, what: Ankunft, status: documented, characters: [char-a], place: pl-1, chapter: ch-1}
  - {id: chr-2, kind: span, from: "1940", to: "1945-03", what: Krieg, status: reported, characters: [char-a, char-b], estimated: true}
  - {id: chr-3, kind: point, what: Ohne Datum, status: uncertain}
  - {id: chr-4, kind: point, date: "1944", what: Jahr, status: reported, characters: [char-b], date_text: Sommer 1944}
`;
const CFG = {characters:[{id:"char-a", name:"Anna"}, {id:"char-b", name:"Bernd"}], structure:{chapters:[{id:"ch-1", title:"Anfang"}]}};
(async () => {
  let {ctx, calls} = make({"story/chronology.yml":CHR, "story/places.yml":"places:\n  - {id: pl-1, name: Wien}\n"}, CFG);
  const d = await ctx.api.timelineData(), j = JSON.parse(d.TIMELINE_JSON);
  assert.equal(d.COUNT_TEXT, "4 Einträge"); assert.equal(d.EMPTY_TEXT, "");
  assert.equal(j.entries.map(e => e.id).join(), "chr-2,chr-4,chr-1,chr-3", "nach Beginn geordnet, ohne Datum am Ende");
  const e1 = j.entries.find(e => e.id === "chr-1"); assert.equal(e1.lo, "1944-05-12"); assert.equal(e1.hi, "1944-05-12"); assert.equal(e1.label, "1944-05-12");
  assert.equal(e1.people, "Anna"); assert.equal(e1.place, "Wien"); assert.equal(e1.chapter, "1: Anfang"); assert.equal(e1.flag, false);
  const e2 = j.entries.find(e => e.id === "chr-2"); assert.equal(e2.lo, "1940-01-01"); assert.equal(e2.hi, "1940-12-31"); assert.equal(e2.end_lo, "1945-03-01"); assert.equal(e2.end_hi, "1945-03-31"); assert.equal(e2.label, "~1940–1945-03"); assert.equal(e2.open, false);
  assert.equal(j.entries.find(e => e.id === "chr-4").label, "Sommer 1944"); assert.equal(j.entries.find(e => e.id === "chr-3").lo, ""); assert.equal(j.entries.find(e => e.id === "chr-3").label, "ohne Datum");
  assert.equal(j.lanes.map(l => l.key + "=" + l.label).join(), "char-a=Anna,char-b=Bernd,@none=Ohne Figur"); assert.equal(j.chapters.map(c => c.label + c.lo + c.hi).join(), "K11944-05-121944-05-12");
  assert.equal(j.epoch, undefined);
  // Erzählzeit: Tag N, Uhrzeit, Lage im Tag ohne Uhrzeit zwischen den Nachbarn
  const REL = `epoch: {label: Ankunft}
entries:
  - {id: chr-1, kind: point, day: 0, time: "08:00", what: A}
  - {id: chr-2, kind: point, day: 0, what: B}
  - {id: chr-3, kind: point, day: 0, time: "12:00", what: C}
  - {id: chr-4, kind: span, day: 1, day_to: 3, what: D}
  - {id: chr-5, kind: span, day: -2, what: E}
`;
  ({ctx} = make({"story/chronology.yml":REL}, {}));
  const r = JSON.parse((await ctx.api.timelineData()).TIMELINE_JSON), by = Object.fromEntries(r.entries.map(e => [e.id, e]));
  assert.deepEqual(JSON.parse(JSON.stringify(r.epoch)), {base:"2001-01-01", label:"Ankunft"}); assert.equal(by["chr-1"].label, "Tag 0, 08:00"); assert.equal(by["chr-4"].label, "Tag +1–+3"); assert.equal(by["chr-5"].label, "Tag −2");
  assert.equal(by["chr-1"].minutes, 480); assert.equal(by["chr-2"].minutes, 600); assert.equal(by["chr-3"].minutes, 720); assert.equal(by["chr-4"].minutes, undefined);
  assert.equal(by["chr-5"].open, true); assert.equal(by["chr-5"].lo, "2000-12-30"); assert.equal(by["chr-4"].end_lo, "2001-01-04");
  // ohne Chronologie: leere Ansicht mit Text, kein Fehler
  ({ctx, calls} = make({}, {})); const e = await ctx.api.timelineData(); assert.equal(e.COUNT_TEXT, "0 Einträge"); assert.match(e.EMPTY_TEXT, /Noch keine Chronologie/); assert.equal(JSON.parse(e.TIMELINE_JSON).entries.length, 0);
  await ctx.api.timelineView(); assert.equal(calls.at(-1).n, "zeitleiste"); assert.match(calls.at(-1).extra, /Chronologie prüfen/);
  // ohne Buch: zurück ins Regal; Aktion und Ansicht sind angemeldet
  ctx.S.book = null; await ctx.api.timelineView(); assert.equal(calls.at(-1).show, "library");
  assert.equal(typeof ctx.GW_PORTS.views.timeline, "function"); ctx.GW_PORTS.actions["view.timeline"](); assert.equal(calls.at(-1).show, "timeline");
  console.log("zeitleiste.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
