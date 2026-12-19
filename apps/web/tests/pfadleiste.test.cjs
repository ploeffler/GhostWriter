// Pfadleiste der Web-App (#1064): Die Serie steht auch dann drin, wenn das Buch aus dem Regal geöffnet wurde.
// Aufruf: node apps/web/tests/pfadleiste.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const shared = path.join(__dirname, "..", "..", "shared");
const el = {innerHTML:""};
const ctx = {S:{}, esc:String, $:() => el, document:{}, window:{}, GW_PORTS:{}, Set, Map, Array, Object, JSON, String, Promise, Math};
vm.runInNewContext(fs.readFileSync(path.join(shared, "s06-darstellung.js"), "utf8") + "\n;this.__x = {crumbs, bookSeries};", ctx);
const {crumbs, bookSeries} = ctx.__x;
const S = ctx.S;
const lib = {books:[{branch:"buch/portolan-1", title:"Band 1", title_short:"Band 1", series:"serie-portolan"},
                   {branch:"buch/solo", title:"Einzelbuch", title_short:"Einzelbuch"}],
             series:[{id:"serie-portolan", title:"Portolan", volumes:["buch/portolan-1"]}]};
const draw = () => { crumbs(); return el.innerHTML; };

// Buch einer Serie, aus dem Regal geöffnet: Serie kommt aus library.json, Klick trägt ihre ID
Object.assign(S, {owner:"o", repo:"r", lib, view:"project", book:lib.books[0], series:null, chap:null, sec:null});
assert.equal(JSON.stringify(bookSeries()), JSON.stringify({id:"serie-portolan", title:"Portolan"}));
let html = draw();
assert.match(html, /data-go="series" data-series="serie-portolan"/, html);
assert.match(html, />Portolan</, html);
assert.match(html, /data-go="project"/, html);

// Buch ohne Serie: keine Serienstufe, sonst unverändert
S.book = lib.books[1]; S.series = null;
assert.equal(bookSeries(), null);
html = draw();
assert.doesNotMatch(html, /data-go="series"/, html);
assert.match(html, /data-go="library"/, html);

// Veraltete Serie eines anderen Buchs zählt nicht, solange ein Buch offen ist
S.book = lib.books[0]; S.series = {id:"serie-alt", title:"Alte Serie"};
assert.doesNotMatch(draw(), /serie-alt/, el.innerHTML);

// Serienansicht ohne Buch: die geöffnete Serie bleibt sichtbar
Object.assign(S, {book:null, series:{id:"serie-portolan", title:"Portolan"}, view:"series"});
html = draw();
assert.match(html, /data-series="serie-portolan"/, html);
assert.match(html, />Portolan</, html);

// Kapitel und Abschnitt: Serie bleibt vor dem Buch
Object.assign(S, {view:"section", book:lib.books[0], series:null, chap:0, secNo:"1.2", sec:{id:"s1"}});
html = draw();
assert.ok(html.indexOf("Portolan") < html.indexOf("Kapitel 1"), html);
assert.match(html, /1\.2/, html);

// Klick auf die Serie öffnet die Serienansicht (#1064), auch ohne gesetztes S.series
const listeners = {};
const click = {S:{book:lib.books[0], series:null}, esc:String, show:(v, a) => { click.view = v; click.arg = a; }};
vm.runInNewContext(fs.readFileSync(path.join(shared, "s18-ereignisse.js"), "utf8"), {
  S:click.S, esc:String, show:click.show, document:{addEventListener:(t, f) => { listeners[t] = f; }}, window:{}, GW_PORTS:{}, Set, Map, Array, Object, JSON, String, Promise, Math});
const target = {id:"", dataset:{go:"series", series:"serie-portolan"}};
listeners.click({target:{closest:() => target}});
assert.equal(click.view, "series");
assert.equal(click.arg, "serie-portolan");

// #1492 (Q359): Der Pfad steht in eigener Zeile unter dem Kopf, nutzt die volle Breite, bleibt einzeilig und
// rollt waagrecht; nach jedem Aufbau springt er ans Ende, damit das aktuelle Glied sichtbar ist.
const seite = fs.readFileSync(path.join(__dirname, "..", "index.src.html"), "utf8");
const kopf = seite.slice(seite.indexOf("<header"), seite.indexOf("</header>") + 9);
assert.ok(kopf.length > 100 && !kopf.includes('class="crumbs"'), "der Pfad steht nicht im Kopf");
assert.ok(seite.indexOf("</header>") < seite.indexOf('<nav class="crumbs"'), "der Pfad steht nach dem Kopf");
const css = fs.readFileSync(path.join(__dirname, "..", "kopfzeile.css"), "utf8");
const regel = (css.match(/\.crumbs\{[^}]*\}/) || [""])[0];
for (const teil of ["width:100%", "flex-wrap:nowrap", "overflow-x:auto", "white-space:nowrap"]) assert.ok(regel.includes(teil), teil + " fehlt in " + regel);
assert.match(css, /\.crumbs:empty\{display:none\}/, "ohne Pfad keine leere Zeile");
const version = fs.readFileSync(path.join(__dirname, "..", "version-web.js"), "utf8");
assert.match(version, /c\.scrollLeft = c\.scrollWidth/, "der Pfad springt nach dem Aufbau ans Ende");

console.log("pfadleiste ok");
