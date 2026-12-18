// Beziehungen als Chips im Figurenkopf (#1499, Q370): eigene und eingehende Angaben,
// gleiche Bedeutung eine Zeile, Widerspruch „?“, unbekannte Arten, +n mehr, Link zur Figur.
// Aufruf: node apps/web/tests/beziehungen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const web = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const YAML = fs.readFileSync(path.join(__dirname, "..", "..", "..", "templates/figuren/beziehungsarten.yml"), "utf8");

function make(){
  const acts = [];
  const ctx = {
    S:{book:{branch:"buch/a"}, readRef:""},
    esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    getFile:async () => ({text:YAML}),
    allChars:async () => ({items:[]}),
    charFile:async () => ({text:""}),
    charParts:() => ({head:{}}),
    act:o => acts.push(o),
    GW_PORTS:{afterRender:null},
    window:{jsyaml:null},
    document:{createElement:tag => {
      const el = {tagName:tag, dataset:{}, className:"", innerHTML:"", isConnected:false, attrs:{}, listeners:{},
        setAttribute(k, v){ el.attrs[k] = v; }, addEventListener(n, fn){ el.listeners[n] = fn; }};
      return el;
    }},
    console, Promise, JSON, Math, Object, Array, String, Number, RegExp, Map, Set, Error, Date,
    encodeURIComponent, decodeURIComponent, parseInt
  };
  vm.createContext(ctx);
  vm.runInContext(web("vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = ctx.jsyaml || vm.runInContext("this.jsyaml || jsyaml", ctx);
  vm.runInContext(web("beziehungen-web.js"), ctx);
  return {ctx, acts};
}

function fakeBox(id){
  const kids = [];
  return {
    dataset:{id}, isConnected:true, firstElementChild:null, kids,
    querySelector(sel){ return sel === "[data-bezblock]" ? (kids.find(k => k.dataset && k.dataset.bezblock) || null) : null; },
    insertBefore(node){ kids.push(node); },
    appendChild(node){ kids.push(node); }
  };
}

const flush = async () => { for (let i = 0; i < 5; i++) await new Promise(done => setTimeout(done, 0)); };
const rel = (to, kind) => ({to, kind});

(async () => {
  const {ctx, acts} = make();
  const table = await ctx.bezTable();
  assert.equal(Object.keys(table).length, 32, "Arten aus templates/figuren/beziehungsarten.yml");
  assert.equal(table["mutter von"].gegen, "Kind von");

  // Eigene Angabe: ein Chip mit Art und Name.
  const own = ctx.bezChips("anna", {anna:{name:"Anna", relations:[rel("willi", "Mutter von")]}, willi:{name:"Willi", relations:[]}}, table);
  assert.equal(own.length, 1);
  assert.equal(own[0].label, "Mutter von");
  assert.equal(own[0].derived, false);
  assert.equal(own[0].conflict, false);
  assert.equal(own[0].aria, "Mutter von Willi, Figur öffnen");

  // Gegenrichtung aus dem Profil der anderen Figur: abgeleitet und gekennzeichnet.
  const derived = ctx.bezChips("anna", {anna:{name:"Anna", relations:[]}, willi:{name:"Willi", relations:[rel("anna", "Kind von")]}}, table);
  assert.equal(derived.length, 1);
  assert.equal(derived[0].label, "Elternteil von");
  assert.equal(derived[0].derived, true);
  assert.match(derived[0].title, /abgeleitet/);

  // Gleiche Bedeutung: eine Zeile, nicht abgeleitet.
  const same = ctx.bezChips("anna", {anna:{name:"Anna", relations:[rel("willi", "Mutter von")]}, willi:{name:"Willi", relations:[rel("anna", "Kind von")]}}, table);
  assert.equal(same.length, 1);
  assert.equal(same[0].label, "Mutter von");
  assert.equal(same[0].derived, false);
  assert.equal(same[0].conflict, false);

  // Widerspruch: beide Angaben mit „?“ vorn und hinten, Tooltip erklärt es.
  const bad = ctx.bezChips("anna", {anna:{name:"Anna", relations:[rel("willi", "Mutter von")]}, willi:{name:"Willi", relations:[rel("anna", "Vater von")]}}, table);
  assert.equal(bad.length, 2);
  assert.ok(bad.every(c => c.conflict));
  assert.ok(bad.every(c => c.aria.startsWith("?")));
  assert.match(bad[0].title, /Widersprüchliche Angaben/);
  assert.match(ctx.bezHtml(bad), /Widersprüchliche Angaben/);

  // Unbekannte Art bleibt „Beziehung zu …“.
  const unknown = ctx.bezChips("anna", {anna:{name:"Anna", relations:[rel("willi", "Rivale von")]}, willi:{name:"Willi", relations:[]}}, table);
  assert.equal(unknown.length, 1);
  assert.equal(unknown[0].label, "Beziehung zu Willi");

  // Zwei eigene Angaben gleicher Bedeutung: eine Zeile.
  const twice = ctx.bezChips("anna", {anna:{name:"Anna", relations:[rel("willi", "Mutter von"), rel("willi", "Elternteil von")]}, willi:{name:"Willi", relations:[]}}, table);
  assert.equal(twice.length, 1);

  // Ab sechs Chips: fünf sichtbar, der Rest hinter „+n mehr“.
  const many = {anna:{name:"Anna", relations:["a", "b", "c", "d", "e", "f"].map(x => rel(x, "Kollege von"))}};
  ["a", "b", "c", "d", "e", "f"].forEach(x => { many[x] = {name:x.toUpperCase(), relations:[]}; });
  const chips = ctx.bezChips("anna", many, table), html = ctx.bezHtml(chips);
  assert.equal(chips.length, 6);
  assert.match(html, /\+1 mehr/);
  assert.equal((html.match(/class="gw-bez-chip/g) || []).length, 6);
  assert.match(html, /aria-label="Kollege von A, Figur öffnen"/);

  // Ohne Beziehungen: Hinweis mit Link zum Eintragen.
  const empty = ctx.bezHtml([]);
  assert.match(empty, /Noch keine Beziehungen/);
  assert.match(empty, /href="#gw-rels"/);

  // Anschluss an die Figurenseite: Chips im Kopf, Klick öffnet die andere Figur.
  ctx.bezHeads = async () => ({anna:{name:"Anna", relations:[rel("willi", "Mutter von")]}, willi:{name:"Willi", relations:[]}});
  const box = fakeBox("anna"), root = {querySelector:sel => sel === "#gw-figur" ? box : null};
  ctx.GW_PORTS.afterRender("figur-bearbeiten", root);
  await flush();
  assert.equal(box.kids.length, 1, "Chipblock im Kopf");
  assert.match(box.kids[0].innerHTML, /Mutter von · Willi/);
  box.kids[0].listeners.click({target:{closest:() => ({dataset:{bez:"willi"}})}, preventDefault(){}});
  assert.equal(acts[0].action, "view.character");
  assert.equal(acts[0].data.character_id, "willi");
  assert.equal(acts[0].text, "Figur öffnen");

  // Andere Ansichten legen keinen Chipblock an.
  const other = fakeBox("anna");
  ctx.GW_PORTS.afterRender("figuren", {querySelector:sel => sel === "#gw-figur" ? other : null});
  await flush();
  assert.equal(other.kids.length, 0);

  console.log("beziehungen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
