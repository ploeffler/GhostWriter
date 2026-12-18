// #1456: Einklapp-Symbol der rechten Spalte zeigt in Buch- und Abschnittsansicht eindeutig „einklappen“ bzw.
// „ausklappen“. Titel, aria-label, aria-expanded und der gespeicherte Zustand bleiben wie bisher.
// Aufruf: node apps/web/tests/seitenfalte.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(WEB, "spaltengeruest-web.js"), "utf8") + "\n" + fs.readFileSync(path.join(WEB, "abschnitt-breit-web.js"), "utf8");

assert.equal(/[«»]/.test(src), false, "kein »/« mehr im Modul");
assert.match(src, /fold\.dataset\.wfold = "1"/, "Abschnittsansicht nutzt den gemeinsamen Klappknopf");
assert.match(src, /fold\.dataset\.bfold = "1"/, "Buchansicht nutzt den gemeinsamen Klappknopf");

function createElement(tag){
  const el = {
    tagName: tag, dataset: {}, style: {}, attrs: {}, listeners: {},
    setAttribute(k, v){ this.attrs[k] = v; },
    getAttribute(k){ return this.attrs[k]; },
    addEventListener(name, fn){ this.listeners[name] = fn; },
    querySelector(sel){ return sel === ".gw-fold-i" ? (this.icon || (this.icon = { className: "", style: {} })) : null; }
  };
  Object.defineProperty(el, "innerHTML", {
    get(){ return this._html || ""; },
    set(v){ this._html = v; this.icon = { className: "ti gw-fold-i ti-arrow-right", style: {} }; }
  });
  return el;
}
const store = {
  data: {},
  get(k){ return this.data[k] == null ? "" : this.data[k]; },
  set(k, v){ if (v === "") delete this.data[k]; else this.data[k] = v; }
};
const ctx = {GW_PORTS:{}, S:{}, store, esc:String, document:{createElement}, window:{}, console, JSON, Object, Array, String, Number, Map, Set, Promise};
vm.createContext(ctx);
vm.runInContext(src + "\nthis.api = {wideFold, bookFold, foldButton};", ctx);
const api = ctx.api;

function frame(button){
  const classes = new Set();
  return {
    classList: {
      contains: c => classes.has(c),
      toggle(c, on){ if (on) classes.add(c); else classes.delete(c); }
    },
    querySelector(sel){ return sel === "[data-wfold]" || sel === "[data-bfold]" ? button : null; }
  };
}

function checkView(name, key, fold){
  const button = api.foldButton(() => {});
  button.dataset[key] = "1";
  assert.equal(button.dataset[key], "1", name + ": Klappknopf trägt sein Kennzeichen");
  assert.match(button.innerHTML, /class="ti gw-fold-i ti-arrow-right"/, name + ": Start zeigt den Pfeil nach rechts");
  assert.match(button.innerHTML, /aria-hidden="true"/, name + ": Symbol ist für Vorleser ausgeblendet");
  assert.equal(button.style.border, ".5px solid var(--border)", name + ": Pfeil hat einen Rand");
  const box = frame(button);

  fold(box, false);
  assert.equal(button.icon.className, "ti gw-fold-i ti-arrow-right", name + ": Pfeil bleibt der gemeinsame");
  assert.equal(button.icon.style.transform, "", name + ": offen zeigt nach rechts");
  assert.equal(button.title, "Reiterspalte einklappen");
  assert.equal(button.attrs["aria-label"], "Reiterspalte einklappen");
  assert.equal(button.attrs["aria-expanded"], "true");
  assert.equal(box.classList.contains("gw-side-off"), false);
  const openIcon = button.icon.style.transform;

  fold(box, true);
  assert.equal(button.icon.className, "ti gw-fold-i ti-arrow-right", name + ": Pfeil bleibt der gemeinsame");
  assert.equal(button.icon.style.transform, "rotate(180deg)", name + ": zu zeigt nach links");
  assert.equal(button.title, "Reiterspalte ausklappen");
  assert.equal(button.attrs["aria-label"], "Reiterspalte ausklappen");
  assert.equal(button.attrs["aria-expanded"], "false");
  assert.equal(box.classList.contains("gw-side-off"), true);
  assert.equal(store.get("gw.wide.sideoff"), "1", name + ": Zustand wird gespeichert");
  const offIcon = button.icon.style.transform;
  assert.notEqual(openIcon, offIcon, name + ": Pfeilrichtung wechselt mit dem Zustand");

  // Wiedereinstieg: der gespeicherte Zustand setzt Pfeilrichtung und ARIA erneut.
  const restoredButton = api.foldButton(() => {}), restored = frame(restoredButton);
  fold(restored, store.get("gw.wide.sideoff") === "1");
  assert.equal(restoredButton.icon.style.transform, offIcon, name + ": Wiedereinstieg zeigt „ausklappen“");
  assert.equal(restoredButton.attrs["aria-expanded"], "false");
  assert.equal(restoredButton.title, "Reiterspalte ausklappen");

  return {openIcon, offIcon};
}

const wide = checkView("Abschnittsansicht", "wfold", (box, off) => api.wideFold(box, off));
const book = checkView("Buchansicht", "bfold", (box, off) => api.bookFold(box, off));
assert.deepEqual(wide, book, "beide Ansichten zeigen dasselbe Symbolpaar");

console.log("seitenfalte.test.cjs: ok");
