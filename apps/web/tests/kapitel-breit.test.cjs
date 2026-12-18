// Kapitel- und Figurenseite (#1488, Q363): Seitenspalten ab 1400 px, Sitemap links, Reiter rechts.
// Aufruf: node apps/web/tests/kapitel-breit.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

const ctx = {GW_PORTS:{}, S:{chap:0, cfg:{characters:[{id:"c1", name:"Anna"}]}}, store:{get(){ return ""; }, set(){}}, esc:String, console};
vm.createContext(ctx);
vm.runInContext(read("spaltengeruest-web.js") + "\n" + read("abschnitt-breit-web.js") + "\n" + read("kapitel-breit-web.js") + "\nthis.api = {kapFigureIds, kapitelWideApply, figureWideApply, KAP_WIDE};", ctx);
const api = ctx.api;
ctx.cached = p => ({text: p === "a" ? "characters:\n  - c1\n" : p === "b" ? "characters:\n  - c2\n" : ""});
ctx.front = t => ({characters: (String(t).match(/- (c\d+)/g) || []).map(s => s.slice(2))});
const ids = api.kapFigureIds({sections:[{path:"a"}, {path:"b"}, {path:"x"}]});
assert.deepEqual(Array.from(ids).sort(), ["c1", "c2"]);
assert.deepEqual(Array.from(api.kapFigureIds({sections:[]})), []);

const src = read("kapitel-breit-web.js");
assert.match(src, /name === "kapitelansicht"[\s\S]*kapitelWideApply/, "Kapitelansicht wird breit aufgebaut");
assert.match(src, /name === "figur-bearbeiten"[\s\S]*figureWideApply/, "Figurenseite wird breit aufgebaut");
assert.match(src, /gwSideGrid\(wrap, left, main, right/, "gemeinsames Spaltengerüst");
assert.match(src, /bookSitemap\(left, bookWideRows\(\), \[\]\)/, "Sitemap links");
assert.match(src, /gwSideFold\(wrap, tabs\)/, "Reiterspalte lässt sich einklappen");
assert.match(src, /Chronologie der Figur|Chronologie/, "Chronologie rechts");
assert.match(src, /Orte/, "Orte links");

const css = read("spaltengeruest.css");
assert.match(css, /\.gw-side-grid\{[^}]*grid-template-columns:var\(--gw-list,250px\) 10px minmax\(0,1fr\) 10px var\(--gw-side,360px\)/);
assert.match(css, /\.gw-side-grid\.gw-side-off\{[^}]*grid-template-columns:var\(--gw-list,250px\) 10px minmax\(0,1fr\)/);
assert.match(css, /\.gw-side-grid\.gw-texton\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
assert.match(read("kapitel.css"), /#gw-kapitel\.gw-side-grid/);
assert.match(read("figur-breit.css"), /#gw-figur\.gw-side-grid/);

console.log("kapitel-breit.test.cjs: ok");
