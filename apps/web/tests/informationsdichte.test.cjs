// Informationsdichte (#1450): zwei Ansichten je Gerät, nur markierte Zusatzhilfe verschwindet,
// Fehler/Freigaben/Risiken/Outbox bleiben sichtbar, keine leeren Tabstopps.
// Aufruf: node apps/web/tests/informationsdichte.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "informationsdichte-web.js"), "utf8");
const settingsSrc = fs.readFileSync(path.join(__dirname, "..", "einstellungen-web.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "informationsdichte.css"), "utf8").replace(/\s+/g, " ");

function matches(el, sel){
  return String(sel).split(",").some(part => {
    const s = part.trim(), attr = s.match(/^\[([\w-]+)\]$/);
    if (attr) return el.hasAttribute(attr[1]);
    if (s.startsWith(".")) { const cs = String(el.getAttribute("class") || "").split(/\s+/); return s.slice(1).split(".").every(c => cs.includes(c)); }
    return el.tagName === s.toUpperCase();
  });
}
function walk(root, fn){ (root.childNodes || []).forEach(n => { fn(n); walk(n, fn); }); }
function makeEl(tag, cls, kids){
  const el = {
    nodeType:1, tagName:String(tag).toUpperCase(), attrs:{}, childNodes:[],
    setAttribute(k, v){ this.attrs[k] = String(v); },
    getAttribute(k){ return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    hasAttribute(k){ return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    append(...cs){ cs.forEach(c => { c.parentNode = this; this.childNodes.push(c); }); return this; },
    matches(sel){ return matches(this, sel); },
    closest(sel){ let n = this; while (n) { if (matches(n, sel)) return n; n = n.parentNode; } return null; },
    querySelector(sel){ return this.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel){ const out = []; walk(this, n => { if (matches(n, sel)) out.push(n); }); return out; }
  };
  if (cls) el.setAttribute("class", cls);
  if (kids) el.append(...kids);
  return el;
}
function makeDoc(){
  const html = makeEl("html"), body = makeEl("body"), listeners = {};
  html.append(body);
  html.body = body; html.documentElement = html; html.listeners = listeners;
  html.addEventListener = (type, fn) => { listeners[type] = fn; };
  html.querySelectorAll = function(sel){ const out = []; walk(this, n => { if (matches(n, sel)) out.push(n); }); return out; };
  return html;
}
function makeStore(init){
  const m = new Map(Object.entries(init || {}));
  return {get:k => m.has(k) ? m.get(k) : null, set:(k, v) => m.set(k, String(v)), has:k => m.has(k), map:m};
}
function load(store, doc){
  const ctx = {store, document:doc, console, GW_PORTS:{}, accActiveId:() => "konto-a"};
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {gwDichteOn, gwDichteApply, gwDichteSet, gwDichteMark, gwDichteStart, gwDichteEinstellungHtml, gwDichteFrei, GW_DICHTE_KEY, GW_DICHTE_HILFE};", ctx);
  return ctx;
}

(async () => {
  assert.match(css, /html\[data-gw-dichte="ruhig"\] \[data-gw-hilfe="1"\]\s*\{\s*display:\s*none\s*\}/);
  assert.doesNotMatch(css, /\.note|\.unsavedbar|outbox|button|input|\[tabindex\]/i);

  const store = makeStore(), doc = makeDoc(), ctx = load(store, doc);
  assert.equal(ctx.api.gwDichteOn(), "voll", "bisherige Ansicht ist der Startwert");
  ctx.api.gwDichteStart();
  assert.equal(doc.getAttribute("data-gw-dichte"), "voll");
  assert.equal(ctx.api.gwDichteSet("ruhig"), "ruhig");
  assert.equal(store.get("gw.dichte"), "ruhig");
  assert.equal(doc.getAttribute("data-gw-dichte"), "ruhig");
  assert.equal(ctx.api.gwDichteSet("quatsch"), "voll");
  assert.equal(store.get("gw.dichte"), "voll");

  const hint = makeEl("span", "gw-hint"), bsHint = makeEl("span", "gw-bs-hint"), note = makeEl("p", "gw-bs-card-note"),
    err = makeEl("div", "note err"), warn = makeEl("div", "note warn"), unsaved = makeEl("div", "unsavedbar"),
    outbox = makeEl("div", "outbox-item"), button = makeEl("button", "gw-hint"), label = makeEl("label", "gw-hint", [makeEl("input")]),
    errHint = makeEl("span", "gw-hint"), errWrap = makeEl("div", "note err", [errHint]),
    app = makeEl("div", "", [hint, bsHint, note, err, warn, unsaved, outbox, button, label, errWrap]);
  doc.body.append(app);
  assert.equal(ctx.api.gwDichteMark(app), 3);
  assert.equal(hint.getAttribute("data-gw-hilfe"), "1");
  assert.equal(bsHint.getAttribute("data-gw-hilfe"), "1");
  assert.equal(note.getAttribute("data-gw-hilfe"), "1");
  [err, warn, unsaved, outbox, button, label, errHint].forEach(el => assert.equal(el.getAttribute("data-gw-hilfe"), null));
  assert.equal(ctx.api.gwDichteFrei(button), false);
  assert.equal(ctx.api.gwDichteFrei(label), false);

  const late = makeEl("span", "gw-hint"), view = makeEl("div", "", [late]);
  ctx.GW_PORTS.afterRender("figur", view);
  assert.equal(late.getAttribute("data-gw-hilfe"), "1");
  assert.match(settingsSrc, /antworten:[^\n]*setMarginCard\(\)\s*\+\s*\(typeof gwDichteEinstellungHtml === "function" \? gwDichteEinstellungHtml\(\) : ""\)/, "Einstellungszeile hängt in der Gruppe Darstellung und Antworten");
  const line = ctx.api.gwDichteEinstellungHtml();
  assert.match(line, /data-gw-dichte-einstellung="1"/);
  assert.match(line, /<b>Informationsdichte<\/b>/);
  assert.match(line, /value="voll"/);
  assert.match(line, /value="ruhig"/);
  assert.match(line, /data-act="gw-dichte"/);
  assert.match(line, /value="voll" data-act="gw-dichte" checked/, "Startwert voll ist markiert");

  doc.listeners.change({target:{closest:() => ({value:"ruhig"})}});
  assert.equal(store.get("gw.dichte"), "ruhig");
  assert.equal(doc.getAttribute("data-gw-dichte"), "ruhig");
  assert.match(ctx.api.gwDichteEinstellungHtml(), /value="ruhig" data-act="gw-dichte" checked/, "Umschalten markiert ruhig");

  doc.setAttribute("data-theme", "dark");
  assert.equal(ctx.api.gwDichteSet("voll"), "voll");
  assert.equal(doc.getAttribute("data-theme"), "dark");
  assert.equal(ctx.api.gwDichteSet("ruhig"), "ruhig");
  assert.equal(doc.getAttribute("data-theme"), "dark");
  ctx.accActiveId = () => "konto-b";
  assert.equal(ctx.api.gwDichteOn(), "ruhig");
  assert.equal(store.map.size, 1);
  assert.ok(store.has("gw.dichte"));

  const doc2 = makeDoc(), ctx2 = load(store, doc2);
  ctx2.api.gwDichteStart();
  assert.equal(doc2.getAttribute("data-gw-dichte"), "ruhig");
  assert.equal(ctx2.api.gwDichteOn(), "ruhig");
  assert.match(ctx2.api.gwDichteEinstellungHtml(), /value="ruhig" data-act="gw-dichte" checked/, "Neustart zeigt den gespeicherten Wert");
  console.log("informationsdichte.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
