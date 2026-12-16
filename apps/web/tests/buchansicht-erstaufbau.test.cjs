// #1381: Die Buchansicht wartet auf ihre Daten und zeichnet nach, wenn sie kommen. Deckt den Erstaufbau ohne
// vorherigen Einstellungswechsel ab. Aufruf: node apps/web/tests/buchansicht-erstaufbau.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(WEB, f), "utf8");

// --- Mini-DOM: nur so viel, wie bookAttachSections und bookWideRefresh brauchen
class El {
  constructor(tag){
    this.tagName = tag; this.children = []; this.dataset = {}; this.className = ""; this.style = {}; this.innerHTML = ""; this.parentElement = null;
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
  const document = {
    root: new El("body"),
    createElement: tag => new El(tag),
    querySelector(sel){ return this.root.querySelector(sel); },
    querySelectorAll(sel){ return this.root.querySelectorAll(sel); }
  };
  const ctx = {GW_PORTS: port || {}, S:{struct:[], cfg:{}, files:{}}, store:{get(){ return ""; }, set(){}}, esc:s => String(s == null ? "" : s),
    ST:s => s, wideDot:s => s, wideOpen(){}, document, window:{}, console, JSON, Object, Array, String, Number, Map, Set, Promise};
  vm.createContext(ctx);
  vm.runInContext(read("abschnitt-breit-web.js") + "\nthis.api = {bookWideRefresh, bookAttachSections, bookWideRows};", ctx);
  return {ctx, document};
}

// Erstaufbau: Kapitel stehen im Dokument, Abschnitte fehlen noch
function frameWithChapters(ids){
  const frame = new El("div"); frame.dataset = {}; frame.id = "gw-frame";
  const left = new El("div"); left.className = "gw-bw-left"; frame.appendChild(left);
  for (const id of ids){
    const holder = new El("div"); const btn = new El("button"); btn.className = "gw-ch"; btn.dataset = {id, number:String(ids.indexOf(id) + 1)};
    holder.appendChild(btn); left.appendChild(holder);
  }
  return {frame, left};
}

// 1) Erstaufbau ohne vorherigen Einstellungswechsel: bookWideApply lief mit leerer Struktur, danach kommen die Daten
{
  const {ctx, document} = bookContext();
  const {frame, left} = frameWithChapters(["c1", "c2"]); document.root.appendChild(frame);
  ctx.cached = () => null; ctx.front = () => ({});
  ctx.S.struct = [];
  assert.equal(ctx.api.bookWideRefresh(), true, "Refresh läuft auch ohne Abschnitte");
  assert.equal(left.querySelectorAll(".gw-bw-secs").length, 0, "ohne Struktur keine Abschnittsliste");

  ctx.S.struct = [{id:"c1", title:"Eins", sections:[{id:"s1", title:"A", path:"p1"}, {id:"s2", title:"B", path:"p2"}]},
                  {id:"c2", title:"Zwei", sections:[{id:"s3", title:"C", path:"p3"}]}];
  assert.equal(ctx.api.bookWideRefresh(), true);
  const boxes = left.querySelectorAll(".gw-bw-secs");
  assert.equal(boxes.length, 2, "beide Kapitel bekommen ihre Abschnittsliste");
  assert.equal(boxes[0].parentElement.children.indexOf(boxes[0]), 1, "Abschnitte stehen direkt unter ihrem Kapitel");
  assert.match(boxes[0].innerHTML, /data-bsec="s1"/); assert.match(boxes[0].innerHTML, /data-bsec="s2"/);
  assert.match(boxes[1].innerHTML, /data-bsec="s3"/);
  // zweiter Aufruf (z. B. weitere Daten) hängt nichts doppelt an
  ctx.api.bookWideRefresh();
  assert.equal(left.querySelectorAll(".gw-bw-secs").length, 2, "keine doppelten Listen");
  assert.equal((left.querySelectorAll(".gw-bw-secs")[0].innerHTML.match(/data-bsec=/g) || []).length, 2, "Abschnitte nicht doppelt");
}

// 2) Ohne breite Ansicht (Aufbau kam vor den Kapiteln): Ansicht einmal neu zeichnen, nicht in einer Schleife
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

// 3) buildStruct meldet neue Struktur an die Ansicht (#1381), ensureBookStruct lädt sie beim Öffnen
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
    // 4) Spalten werden angehängt, bevor sie gefüllt werden: ein Abbruch danach lässt die Kapitel sichtbar
    const src = read("abschnitt-breit-web.js");
    const attach = src.indexOf("frame.appendChild(left); frame.appendChild(main); frame.appendChild(right);");
    const fill = src.indexOf("(ifv === \"CHAPTERS\"");
    assert.ok(attach > 0 && fill > attach, "Spalten hängen im Dokument, bevor Kapitel hineinwandern");
    assert.match(src, /if \(!left\)\{[\s\S]*show\("project"\)/, "ohne Spalten wird die Ansicht neu gezeichnet");
    console.log("buchansicht-erstaufbau.test.cjs: ok");
  });
}
