// Bücherregal der Web-App: Links zu Auflagen und Vorabfassungen je Buch. Aufruf: node apps/web/tests/regal.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "regal-web.js"), "utf8");
const ctx = {S:{owner:"o", repo:"r", lib:{books:[]}}, GW_PORTS:{}, store:{get(){}, set(){}}, esc:String, deDate:iso => { const m = /(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? `${m[3]}.${m[2]}.${m[1]}` : ""; },
  runRelOfBook:(r, b) => (r.tag || "").startsWith(b.branch.replace("buch/", "") + "-"), document:{}, Set, Array, JSON, String, Promise, encodeURIComponent};
vm.runInNewContext(src + "\n;this.__x = {regalLinks, regalButtons, regalCollections};", ctx);
const book = {branch:"buch/malta", editions:[{number:1, date:"2026-11-20", tag:"malta-auflage-1"}, {number:2}]};
const rels = [{tag:"malta-vorab-3", name:"Malta Vorabfassung 3", pre:true, date:"2026-11-26T10:00:00Z", url:"https://x/vorab3"},
  {tag:"malta-auflage-1", name:"Auflage 1", pre:false, date:"2026-11-20T10:00:00Z", url:"https://x/a1"}, {tag:"anderes-vorab-1", name:"Anderes", pre:true, date:"2026-11-25T10:00:00Z", url:"https://x/o"}];
let l = ctx.__x.regalLinks(book, null);
assert.deepEqual(l.map(x => x.text), ["Auflage 1", "Auflage 2"]);
assert.equal(l[0].url, "https://github.com/o/r/releases/tag/malta-auflage-1"); assert.equal(l[0].date, "20.11.2026"); assert.equal(l[1].url, "");   // ohne Tag kein Link
l = ctx.__x.regalLinks(book, rels);
assert.deepEqual(l.map(x => x.text), ["Auflage 1", "Auflage 2", "Malta Vorabfassung 3 (Vorabfassung)"]);   // nur Pre-Releases dieses Buchs, Auflage nicht doppelt
assert.equal(l[2].url, "https://x/vorab3"); assert.equal(l[2].date, "26.11.2026");
assert.equal(ctx.__x.regalLinks({branch:"buch/leer"}, rels).length, 0);

const dataSrc = fs.readFileSync(path.join(__dirname, "..", "..", "shared", "s05-daten-vorlagen.js"), "utf8");
const dataCtx = {S:{owner:"o", repo:"r", lib:{books:[
  {branch:"buch/a", title:"A"}, {branch:"buch/b", title:"B"},
  {branch:"buch/solo", title:"Einzelbuch"}, {branch:"buch/a", title:"A doppelt"}, {branch:"buch/solo", title:"Einzelbuch doppelt"}
], series:[
  {id:"serie-1", title:"Serie 1", volumes:["buch/a", "buch/b"]},
  {id:"serie-2", title:"Serie 2", volumes:["buch/b"]}
]}}, plural:(n, one, many) => `${n} ${n === 1 ? one : many}`, deDate:() => "", Map, Set, Array, Math, JSON, String};
vm.runInNewContext(dataSrc + "\n;this.__libraryData = libraryData;", dataCtx);
const library = dataCtx.__libraryData();
assert.deepEqual(Array.from(library.BOOKS, row => [row.BOOK_BRANCH, row.BOOK_SERIES]), [
  ["buch/a", "serie-1"], ["buch/b", "serie-1"], ["buch/solo", ""]
]);
assert.equal(library.BOOK_COUNT_TEXT, "3 Bücher · 2 Serien");

// Kopfknöpfe (#1323): gleiche Bauform, Neues Buch primär, Bibliothek-Einstellungen wandert in den Regal-Kopf
function fakeButton(id, classes){
  const set = new Set(classes || []), attrs = {};
  return {id, attrs, classList:{add: (...xs) => xs.forEach(x => set.add(x)), remove: (...xs) => xs.forEach(x => set.delete(x)), contains: x => set.has(x)}, setAttribute:(k, v) => { attrs[k] = v; }};
}
const data = fakeButton("gw-data", ["gw-btn"]), series = fakeButton("gw-newseries", ["gw-btn"]), bookBtn = fakeButton("gw-newbook", ["gw-btn"]), settings = fakeButton("", ["btn"]);
const bar = {removed:false, remove(){ this.removed = true; }};
settings.closest = sel => sel === ".row" ? bar : null;
const head = {children:[data, series, bookBtn], contains:() => false,
  querySelectorAll: sel => sel === ".gw-btn" ? [data, series, bookBtn] : [],
  querySelector: sel => sel === "#gw-data" ? data : null,
  appendChild: el => { head.children.push(el); }, insertBefore:(el, ref) => { const i = head.children.indexOf(ref); head.children.splice(i < 0 ? head.children.length : i, 0, el); }};
const frame = {id:"gw-regal", querySelector: sel => sel === "[data-gw-head]" ? head : null};
const root = {querySelector: sel => sel === "#gw-regal" ? frame : sel === '[data-act="library-settings-open"]' ? settings : null};
ctx.__x.regalButtons(root);
assert.equal([data, series, bookBtn].every(b => b.classList.contains("gw-regal-btn")), true, "alle drei Regal-Aktionen tragen die gemeinsame Klasse");
assert.equal(bookBtn.classList.contains("gw-regal-primary"), true, "Neues Buch ist die Primäraktion");
assert.equal(data.classList.contains("gw-regal-primary") || series.classList.contains("gw-regal-primary"), false);
assert.equal(settings.classList.contains("btn"), false, "die allgemeine .btn-Klasse wird ersetzt");
assert.equal(settings.classList.contains("gw-regal-btn"), true);
assert.equal(settings.attrs["aria-label"], "Bibliothek-Einstellungen");
assert.equal(head.children[0], settings, "Bibliothek-Einstellungen steht im Regal-Kopf vor Daten");
assert.equal(bar.removed, true, "die alte Leiste außerhalb des Rahmens entfällt");
// Bleibt die Suche im Wurzelelement leer, sucht regalButtons im Dokument (#1385)
function rig(opts){
  const o = opts || {}, data = fakeButton("gw-data", ["gw-btn"]), series = fakeButton("gw-newseries", ["gw-btn"]), book = fakeButton("gw-newbook", ["gw-btn"]);
  const settings = fakeButton("", ["btn"]), bar = {removed:false, remove(){ this.removed = true; }};
  settings.closest = sel => sel === ".row" ? bar : null;
  const head = {children:[data, series, book], contains: el => o.inHead === true && el === settings,
    querySelectorAll: sel => sel === ".gw-btn" ? [data, series, book] : [],
    querySelector: sel => sel === "#gw-data" ? data : null,
    appendChild: el => { head.children.push(el); }, insertBefore:(el, ref) => { const i = head.children.indexOf(ref); head.children.splice(i < 0 ? head.children.length : i, 0, el); }};
  const frame = {id:"gw-regal", querySelector: sel => sel === "[data-gw-head]" ? head : null};
  const root = {querySelector: sel => sel === "#gw-regal" ? frame : (o.inRoot === false ? null : sel === '[data-act="library-settings-open"]' ? settings : null)};
  return {root, head, settings, bar, data, series, book};
}
const aussen = rig({inRoot:false});
ctx.document = {querySelector: sel => sel === '[data-act="library-settings-open"]' ? aussen.settings : null};
ctx.__x.regalButtons(aussen.root);
assert.equal(aussen.head.children[0], aussen.settings, "Knopf von außerhalb wandert in den Regal-Kopf");
assert.equal(aussen.bar.removed, true, "die Leiste außerhalb des Rahmens entfällt");
assert.equal(aussen.settings.classList.contains("gw-regal-btn"), true);
assert.equal(aussen.settings.classList.contains("gw-regal-primary"), false, "Bibliothek-Einstellungen bleibt Nebenaktion");
const drin = rig({inRoot:true, inHead:true});
ctx.document = {querySelector: () => { throw new Error("im Kopf gefunden, kein Rückfall aufs Dokument"); }};
ctx.__x.regalButtons(drin.root);
assert.deepEqual(drin.head.children.map(b => b.id), ["gw-data", "gw-newseries", "gw-newbook"], "Knopf im Kopf wird nicht verschoben oder doppelt angelegt");
assert.equal(drin.bar.removed, false);
assert.equal(drin.settings.classList.contains("gw-regal-btn") && drin.settings.classList.contains("gw-regal-settings"), true, "auch ein Knopf im Kopf bekommt die Bauform");
assert.equal(drin.settings.classList.contains("btn"), false);

// Sammelbände im Regal (#1579): nur mit library.json.collections, Karte nennt Teile, Stand und Auflagen
function fakeEl(tag){
  return {tagName:tag || "div", className:"", dataset:{}, innerHTML:"", children:[], appended:[],
    appendChild(el){ this.appended.push(el); }, querySelector(){ return null; }};
}
ctx.document = {createElement: t => fakeEl(t)};
ctx.S.lib = {books:[], collections:[
  {slug:"nordadria", title:"Nordadria", subtitle:"Golf von Venedig", source:"edition", parts:2, sections:3,
   editions:[{number:1, tag:"nordadria-auflage-1"}], problems:[]},
  {slug:"kaputt", title:"Kaputt", source:"latest", parts:1, sections:1, editions:[], problems:["x"]}
]};
const colShelf = fakeEl("div");
const colRoot = {querySelector: sel => sel === ".gw-shelf" ? colShelf : null};
ctx.__x.regalCollections(colRoot);
const box = colShelf.appended[0];
assert.equal(box.dataset.collections, "1");
assert.match(box.innerHTML, /Sammelbände/);
assert.equal(box.appended[0].appended.length, 2, "je Sammelband eine Karte");
assert.match(box.appended[0].appended[0].innerHTML, /Nordadria/);
assert.match(box.appended[0].appended[0].innerHTML, /2 Teile · 3 Abschnitte/);
assert.match(box.appended[0].appended[0].innerHTML, /letzte Auflage der Quellbücher · Auflage 1/);
assert.match(box.appended[0].appended[1].innerHTML, /1 Verweisproblem/);
// ohne collections bleibt das Regal unverändert
ctx.S.lib = {books:[]};
const leer = fakeEl("div");
ctx.__x.regalCollections({querySelector: sel => sel === ".gw-shelf" ? leer : null});
assert.equal(leer.appended.length, 0);

const css = fs.readFileSync(path.join(__dirname, "..", "regal.css"), "utf8");
assert.match(css, /#gw-regal \[data-gw-head\] \.gw-regal-btn/);
assert.match(css, /#gw-regal \[data-gw-head\] \.gw-regal-primary/);
assert.match(css, /@media \(max-width:600px\).*gw-regal-btn/s);
assert.match(css, /#gw-regal \[data-gw-head\] \.gw-regal-settings\{flex:0 0 auto\}/);
console.log("regal ok");
