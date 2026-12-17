// #1381/#1455: Die Buchansicht wartet auf ihre Daten und zeichnet nach, wenn sie kommen. Deckt den Erstaufbau,
// die Sitemap links, die Reihenfolge Kopf → Schreibziel → Prüfungen → Kapitel, das Prüfungs-Akkordeon und die
// Figurenliste ab. Aufruf: node apps/web/tests/buchansicht-erstaufbau.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(WEB, f), "utf8");

// --- Mini-DOM: nur so viel, wie die Buchansicht braucht
class El {
  constructor(tag){
    this.tagName = tag; this.children = []; this.dataset = {}; this.className = ""; this.style = {}; this.innerHTML = ""; this.textContent = ""; this.parentElement = null;
    this.hidden = false; this.open = false;
  }
  get classList(){
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    return {
      contains: c => list().includes(c),
      add: c => { if (!list().includes(c)) self.className = (self.className + " " + c).trim(); },
      remove: c => { self.className = list().filter(x => x !== c).join(" "); },
      toggle: (c, on) => { on === undefined ? (list().includes(c) ? self.classList.remove(c) : self.classList.add(c)) : on ? self.classList.add(c) : self.classList.remove(c); }
    };
  }
  appendChild(el){ this.children.push(el); el.parentElement = this; return el; }
  insertBefore(el, ref){ const i = this.children.indexOf(ref); this.children.splice(i < 0 ? this.children.length : i, 0, el); el.parentElement = this; return el; }
  insertAdjacentElement(_pos, el){ const p = this.parentElement; if (!p) return null; p.children.splice(p.children.indexOf(this) + 1, 0, el); el.parentElement = p; return el; }
  get nextElementSibling(){ const p = this.parentElement; return p ? p.children[p.children.indexOf(this) + 1] || null : null; }
  remove(){ const p = this.parentElement; if (p){ const i = p.children.indexOf(this); if (i >= 0) p.children.splice(i, 1); } }
  addEventListener(){}
  setAttribute(k, v){ this.attrs = this.attrs || {}; this.attrs[k] = String(v); }
  getAttribute(k){ return this.attrs && this.attrs[k] != null ? this.attrs[k] : null; }
  matches(sel){
    const m = /^([a-z]+)?((?:[.#][\w-]+)*)((?:\[data-[\w-]+\])*)$/.exec(sel);
    if (!m) return false;
    const [, tag, rest, attrs] = m;
    if (tag && this.tagName !== tag) return false;
    for (const part of rest.match(/[.#][\w-]+/g) || []){
      if (part[0] === "." && !this.classList.contains(part.slice(1))) return false;
      if (part[0] === "#" && this.id !== part.slice(1)) return false;
    }
    for (const a of attrs.match(/\[data-[\w-]+\]/g) || []){
      const key = /\[data-([\w-]+)\]/.exec(a)[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      if (this.dataset[key] === undefined) return false;
    }
    return true;
  }
  querySelectorAll(sel){ return descendants(this).filter(el => el.matches && el.matches(sel)); }
  querySelector(sel){ return this.querySelectorAll(sel)[0] || null; }
}
const descendants = root => root.children.flatMap(c => [c, ...descendants(c)]);

function bookContext(port){
  const storeData = {};
  const store = { get:k => storeData[k] || "", set:(k, v) => { if (v === "") delete storeData[k]; else storeData[k] = v; } };
  const document = {
    root: new El("body"),
    createElement: tag => new El(tag),
    querySelector(sel){ return this.root.querySelector(sel); },
    querySelectorAll(sel){ return this.root.querySelectorAll(sel); }
  };
  const ctx = {GW_PORTS: port || {}, S:{struct:[], cfg:{}, files:{}}, store, esc:s => String(s == null ? "" : s),
    ST:s => s, wideDot:s => s, wideOpen(){}, document, window:{}, console, JSON, Object, Array, String, Number, Map, Set, Promise, setTimeout};
  vm.createContext(ctx);
  vm.runInContext(read("abschnitt-breit-web.js") + "\nthis.api = {bookWideRefresh, bookAttachSections, bookWideRows, bookSitemap, bookChecksAcc, bookCharList, bookCurrentChapter, bookOpenMap, bookSubs};", ctx);
  return {ctx, document, storeData, store};
}

function frameWithChapters(ids){
  const frame = new El("div"); frame.dataset = {}; frame.id = "gw-frame";
  const left = new El("div"); left.className = "gw-bw-left"; frame.appendChild(left);
  const main = new El("div"); main.className = "gw-bw-main"; frame.appendChild(main);
  for (const id of ids){
    const holder = new El("div"); const btn = new El("button"); btn.className = "gw-ch"; btn.dataset = {id, number:String(ids.indexOf(id) + 1)};
    holder.appendChild(btn); main.appendChild(holder);
  }
  return {frame, left, main};
}

const structRows = [
  {id:"c1", title:"Eins", sections:[{id:"s1", title:"A", status:"approved", path:"p1"}, {id:"s2", title:"B", status:"planned", path:"p2"}]},
  {id:"c2", title:"Zwei", sections:[{id:"s3", title:"C", status:"writing", path:"p3"}]}
];

(async () => {
// 1) Erstaufbau ohne vorherigen Einstellungswechsel: bookWideApply lief mit leerer Struktur, danach kommen die Daten
{
  const {ctx, document, storeData} = bookContext();
  const {frame, left, main} = frameWithChapters(["c1", "c2"]); document.root.appendChild(frame);
  ctx.cached = () => null; ctx.front = () => ({});
  ctx.S.struct = [];
  assert.equal(ctx.api.bookWideRefresh(), true, "Refresh läuft auch ohne Abschnitte");
  assert.equal(main.querySelectorAll(".gw-bw-secs").length, 0, "ohne Struktur keine Abschnittsliste");

  ctx.S.struct = structRows;
  assert.equal(ctx.api.bookWideRefresh(), true);
  const boxes = main.querySelectorAll(".gw-bw-secs");
  assert.equal(boxes.length, 2, "beide Kapitel bekommen ihre Abschnittsliste");
  assert.equal(boxes[0].parentElement.children.indexOf(boxes[0]), 1, "Abschnitte stehen direkt unter ihrem Kapitel");
  assert.match(boxes[0].innerHTML, /data-bsec="s1"/); assert.match(boxes[0].innerHTML, /data-bsec="s2"/);
  assert.match(boxes[1].innerHTML, /data-bsec="s3"/);
  // Sitemap links: Kapitelüberschriften, Abschnitte darunter
  const nav = left.querySelector(".gw-bw-sn");
  assert.ok(nav, "Sitemap steht links");
  assert.equal(nav.querySelectorAll(".gw-bw-sn-node").length, 2, "beide Kapitel in der Sitemap");
  assert.equal(nav.querySelectorAll(".gw-bw-sn-sec").length, 3, "alle Abschnitte in der Sitemap");
  // zweiter Aufruf (z. B. weitere Daten) hängt nichts doppelt an
  ctx.api.bookWideRefresh();
  assert.equal(main.querySelectorAll(".gw-bw-secs").length, 2, "keine doppelten Listen");
  assert.equal((main.querySelectorAll(".gw-bw-secs")[0].innerHTML.match(/data-bsec=/g) || []).length, 2, "Abschnitte nicht doppelt");
  assert.equal(left.querySelectorAll(".gw-bw-sn").length, 1, "keine doppelte Sitemap");
  assert.equal(storeData["gw.book.open"], undefined, "ohne Klick wird kein Aufklappzustand gespeichert");
}

// 2) Sitemap: aktuelles Kapitel offen und markiert, andere zu; Pfeil steuert nur die Abschnitte
{
  const {ctx} = bookContext();
  ctx.S.struct = structRows; ctx.S.chap = 0;
  const left = new El("div");
  ctx.api.bookSitemap(left, ctx.api.bookWideRows(), []);
  const nodes = left.querySelectorAll(".gw-bw-sn-node");
  assert.equal(nodes[0].querySelector("[data-bchapter]").getAttribute("aria-current"), "page", "aktuelles Kapitel markiert");
  assert.equal(nodes[0].querySelector("[data-btog]").getAttribute("aria-expanded"), "true", "aktuelles Kapitel offen");
  assert.equal(nodes[0].querySelector(".gw-bw-sn-secs").hidden, false, "Abschnitte des aktuellen Kapitels sichtbar");
  assert.equal(nodes[1].querySelector("[data-btog]").getAttribute("aria-expanded"), "false", "anderes Kapitel zugeklappt");
  assert.equal(nodes[1].querySelector(".gw-bw-sn-secs").hidden, true, "Abschnitte des anderen Kapitels verborgen");
  assert.equal(nodes[0].querySelector("[data-bchapter]").tagName, "button", "Kapiteltitel ist ein eigener Knopf");
  assert.equal(nodes[0].querySelector("[data-btog]").tagName, "button", "Pfeil ist ein eigener Knopf");
  assert.equal(nodes[0].querySelector("[data-btog]").getAttribute("aria-controls"), "gw-bw-sn-secs-c1");

  // gespeicherter Zustand je Gerät öffnet ein anderes Kapitel
  const saved = bookContext(); saved.ctx.S.struct = structRows; saved.ctx.S.chap = null; saved.storeData["gw.book.open"] = JSON.stringify({c2:"1"});
  const left2 = new El("div"); saved.ctx.api.bookSitemap(left2, saved.ctx.api.bookWideRows(), []);
  const n2 = left2.querySelectorAll(".gw-bw-sn-node");
  assert.equal(n2[1].querySelector("[data-btog]").getAttribute("aria-expanded"), "true", "gespeicherter Aufklappzustand gilt");
  assert.equal(n2[1].querySelector(".gw-bw-sn-secs").hidden, false);

  // Feingliederung: Unterabschnitte eine Ebene tiefer
  const sub = bookContext(); sub.ctx.S.struct = structRows; sub.ctx.S.cfg.structure = {subsections:true};
  sub.ctx.cached = p => p === "p1" ? {text:"# A\n### Unterpunkt\nText"} : null; sub.ctx.msOf = t => t;
  const left3 = new El("div"); sub.ctx.api.bookSitemap(left3, sub.ctx.api.bookWideRows(), []);
  const subs = left3.querySelectorAll(".gw-bw-sn-subitem");
  assert.equal(subs.length, 1, "Unterabschnitt steht eine Ebene tiefer");
  assert.equal(subs[0].textContent, "Unterpunkt");
  assert.equal(subs[0].dataset.bsec, "s1", "Unterabschnitt öffnet seinen Abschnitt");
}

// 3) Prüfungen als Akkordeon, zugeklappt, Zustand je Gerät
{
  const {ctx, storeData} = bookContext();
  const card = new El("div"); card.className = "card chk-card";
  const acc = ctx.api.bookChecksAcc(card);
  assert.equal(acc.tagName, "details", "Prüfungen sind ein Akkordeon");
  assert.equal(acc.open, false, "zugeklappt als Vorgabe");
  assert.equal(acc.children[0].children[1].textContent, "Prüfungen", "Beschriftung bleibt");
  assert.equal(acc.children[1], card, "Prüfungsinhalt bleibt vollständig im Akkordeon");
  storeData["gw.book.checks"] = "1";
  assert.equal(ctx.api.bookChecksAcc(new El("div")).open, true, "geöffneter Zustand wird wiederhergestellt");
}

// 4) Figuren-Reiter als Liste mit Name, Rolle und Status; leerer Zustand mit Weg zum Anlegen
{
  const {ctx} = bookContext();
  const pane = new El("div"); pane.isConnected = true;
  ctx.charListData = async () => ({CHARACTERS:[{C_ID:"char-a", C_NAME:"Ada", C_ROLE:"Hauptfigur", C_USED:"2 Abschnitte"}]});
  ctx.api.bookCharList(pane);
  await new Promise(done => setTimeout(done, 0));
  assert.match(pane.innerHTML, /data-bfig="char-a"/, "Figur ist eine Zeile");
  assert.match(pane.innerHTML, /Ada/); assert.match(pane.innerHTML, /Hauptfigur/); assert.match(pane.innerHTML, /2 Abschnitte/);

  const empty = new El("div"); empty.isConnected = true;
  ctx.charListData = async () => ({CHARACTERS:[]});
  ctx.api.bookCharList(empty);
  await new Promise(done => setTimeout(done, 0));
  assert.match(empty.innerHTML, /Noch keine Figuren\./, "leerer Zustand");
  assert.match(empty.innerHTML, /data-bfig-open/, "Weg zum Anlegen");
}

// 5) Quellprüfung: Reihenfolge, Umbau nur ab 1400 px, eingeklappte rechte Spalte ohne Rasterspur
{
  const src = read("abschnitt-breit-web.js");
  assert.match(src, /main\.appendChild\(bookChecksAcc\(el\)\)/, "Prüfungen stehen in der Mitte");
  assert.match(src, /chapters\.forEach\(el => main\.appendChild\(el\)\)/, "Kapitelboxen folgen den Prüfungen");
  assert.match(src, /if \(typeof matchMedia === "function" && !matchMedia\("\(min-width:1400px\)"\)\.matches\) return;/, "unter 1400 px kein Umbau");
  const css = read("buch-breit.css");
  assert.match(css, /#gw-frame\.gw-book-wide\.gw-side-off\{grid-template-columns:var\(--gw-list,250px\) 10px minmax\(0,1fr\)\}/, "eingeklappt bleiben drei Rasterspuren");
  assert.match(css, /\.gw-bw-right,\s*\n\s*#gw-frame\.gw-book-wide\.gw-side-off>\.gw-sep\[data-sep="side"\]\{display:none\}/, "rechte Spalte und Trenner entfallen");
  assert.match(read("index.src.html"), /@@include buch-breit\.css@@/, "Buch-CSS wird eingebunden");
}

// 6) Ohne breite Ansicht (Aufbau kam vor den Kapiteln): Ansicht einmal neu zeichnen, nicht in einer Schleife
{
  const shown = [];
  const {ctx, document} = bookContext();
  const frame = new El("div"); frame.id = "gw-frame"; document.root.appendChild(frame);
  ctx.show = view => { shown.push(view); return Promise.resolve(); };
  ctx.S.view = "project"; ctx.S.struct = [{id:"c1", title:"Eins", sections:[]}];
  ctx.api.bookWideRefresh();
  assert.deepEqual(shown, ["project"], "Buchansicht wird neu gezeichnet");
  ctx.api.bookWideRefresh();
  assert.deepEqual(shown, ["project"], "kein zweiter Neuaufbau, solange der erste läuft");
  ctx.S.view = "library";
  ctx.api.bookWideRefresh();
  assert.deepEqual(shown, ["project"], "in anderen Ansichten wird nichts neu gezeichnet");
}

// 7) buildStruct meldet neue Struktur an die Ansicht (#1381), ensureBookStruct lädt sie beim Öffnen
{
  const calls = [], loaded = [];
  const ctx = {GW_PORTS:{onBookStruct:() => calls.push("struct")}, S:{struct:[], idx:{project:{}, chapters:[{id:"c1", title:"Eins", sections:[]}]}, cfg:{}, files:new Map()},
    window:{jsyaml:{load:() => ({})}}, getFile:async () => ({text:"", commit:"x"}), pool:async (i, n, fn) => Promise.all(i.map(fn)),
    store:{set(){}}, JSON, Map, Object, Array, String, Number, Promise};
  vm.createContext(ctx);
  vm.runInContext(read("../shared/s07-laden.js") + "\nthis.api = {buildStruct, ensureBookStruct};", ctx);
  ctx.api.buildStruct();
  assert.equal(ctx.S.struct.length, 1, "Struktur aus dem Index");
  assert.deepEqual(calls, ["struct"], "buildStruct meldet die neue Struktur");

  // ensureBookStruct lädt nur, wenn die Struktur fehlt
  ctx.loadBookData = async ref => { loaded.push(ref); ctx.S.struct = [{id:"k", sections:[]}]; };
  ctx.S.struct = []; ctx.S.book = {branch:"buch/x", work_branch:"ghostwriter/buch/x"}; ctx.S.pr = null;
  return Promise.resolve(ctx.api.ensureBookStruct()).then(() => {
    assert.deepEqual(loaded, ["buch/x"], "fehlende Struktur wird beim Öffnen geladen");
    ctx.S.struct = []; ctx.S.readRef = "ghostwriter/buch/x"; ctx.S.pr = {number:7};
    return ctx.api.ensureBookStruct();
  }).then(() => {
    assert.deepEqual(loaded, ["buch/x", "ghostwriter/buch/x"], "mit offenem PR wird der Arbeits-Branch gelesen");
    ctx.S.struct = [{id:"k", sections:[]}];
    return ctx.api.ensureBookStruct();
  }).then(() => {
    assert.equal(loaded.length, 2, "vorhandene Struktur wird nicht erneut geladen");
    ctx.S.struct = []; ctx.S.book = null;
    return ctx.api.ensureBookStruct();
  }).then(() => {
    assert.equal(loaded.length, 2, "ohne offenes Buch wird nichts geladen");
    // 8) Spalten werden angehängt, bevor sie gefüllt werden: ein Abbruch danach lässt die Kapitel sichtbar
    const src = read("abschnitt-breit-web.js");
    const attach = src.indexOf("frame.appendChild(left); frame.appendChild(main); frame.appendChild(right);");
    const fill = src.indexOf("if (ifv === \"CHAPTERS\")");
    assert.ok(attach > 0 && fill > attach, "Spalten hängen im Dokument, bevor Kapitel hineinwandern");
    assert.match(src, /if \(!left\)\{[\s\S]*show\("project"\)/, "ohne Spalten wird die Ansicht neu gezeichnet");
    console.log("buchansicht-erstaufbau.test.cjs: ok");
  });
}
})().catch(e => { console.error(e); process.exitCode = 1; });
