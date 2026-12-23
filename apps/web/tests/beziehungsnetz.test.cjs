// Beziehungsnetz der Buchseite (#645, #1500): Einteilung, Zusammenfassen, SVG/Tabelle und Filter.
// Aufruf: node apps/web/tests/beziehungsnetz.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", "..", f), "utf8");
const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

function make(){
  const ctx = {
    console, esc, BOOK_TABS: [], GW_PORTS: {afterRender: null},
    S: {struct: [{id: "ch-1", title: "Anfang"}]},
    GW_CHRONO: {
      interval: t => { const y = Number(String(t).slice(0, 4)); return [y * 10000, y * 10000 + 9999]; },
      bounds: e => { if (!e || !e.date) return [null, null]; const y = Number(String(e.date).slice(0, 4)); const v = [y * 10000, y * 10000 + 9999]; return [v, v]; }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(read("apps/web/beziehungen-web.js") + "\nthis.api={bezNetCategory,bezNetGraph,bezNetSvg,bezNetTable,bezNetFilter};", ctx);
  return {ctx, api: ctx.api};
}

const table = {
  "mutter von": {art:"Mutter von", gegen:"Kind von", bedeutung:"elternteil"},
  "vater von": {art:"Vater von", gegen:"Kind von", bedeutung:"elternteil"},
  "sohn von": {art:"Sohn von", gegen:"Elternteil von", bedeutung:"kind"},
  "freund von": {art:"Freund von", gegen:"Freund von", bedeutung:"freundschaft"}
};
const heads = {
  "char-a": {name:"Anna", role:"main", relations:[{to:"char-b", kind:"Vater von"}]},
  "char-b": {name:"Bert", role:"supporting", relations:[{to:"char-a", kind:"Sohn von"}, {to:"char-a", kind:"vermutlich Freund von"}]},
  "char-c": {name:"Clara", role:"minor", relations:[]}
};

const {ctx, api} = make();

// 1) Einteilung wie scripts/family_tree.py, auch mit Unsicherheitswort
assert.equal(api.bezNetCategory("Mutter von", table).category, "elternteil");
assert.equal(api.bezNetCategory("Mutter von", table).directed, true);
assert.equal(api.bezNetCategory("Freund von", table).category, "freundschaft");
assert.equal(api.bezNetCategory("Freund von", table).directed, false);
assert.equal(api.bezNetCategory("vermutlich Freund von", table).category, "freundschaft");
assert.equal(api.bezNetCategory("erfunden", table).category, "sonstig");

// 2) Gegenrichtungen werden eine Linie; Beschriftungen sammeln sich, unsicher bleibt sichtbar
const graph = api.bezNetGraph(heads, table, Object.keys(heads), {entries:[]});
assert.equal(graph.edges.length, 2);
const eltern = graph.edges.find(e => e.category === "elternteil");
assert.deepEqual(Array.from(eltern.labels).sort(), ["Sohn von", "Vater von"]);
assert.equal(graph.edges.find(e => e.category === "freundschaft").unsure, true);
assert.deepEqual(Array.from(graph.nodes).sort(), ["char-a", "char-b"]);
assert.deepEqual(Array.from(graph.isolated), ["Clara"]);

// 3) SVG und Tabelle nennen Figuren, Beziehung und Unsicherheit
const svg = api.bezNetSvg(graph, heads);
assert.match(svg, /<svg/);
assert.match(svg, /Anna/);
assert.match(svg, /Vater von · Sohn von/);
assert.match(svg, /stroke-dasharray="5 4"/);
const tab = api.bezNetTable(graph, heads);
assert.match(tab, /Vater von · Sohn von/);
assert.match(tab, /Ohne Beziehung: Clara/);

// 4) Filter nach Kapitel und Jahr nutzt die Chronologie
const chron = {entries:[
  {kind:"birth", date:"1900", chapter:"ch-1", characters:["char-a"]},
  {kind:"event", date:"1950", chapter:"ch-2", characters:["char-b"]}
]};
assert.deepEqual(Array.from(api.bezNetFilter(heads, chron, "ch-1", "", "")), ["char-a"]);
assert.deepEqual(Array.from(api.bezNetFilter(heads, chron, "", "1945", "1960")), ["char-b"]);
assert.deepEqual(Array.from(api.bezNetFilter(heads, chron, "", "", "")), ["char-a", "char-b", "char-c"]);

// 5) Der Reiter ist angemeldet
assert.ok(ctx.BOOK_TABS.some(t => t[0] === "rel"), "Beziehungen fehlt in BOOK_TABS");
console.log("beziehungsnetz.test.cjs: ok");
