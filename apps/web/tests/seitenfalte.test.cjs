// #1497: Der Einklappknopf der rechten Spalte ist ein Seitenleisten-Symbol, in Buch- und Abschnittsansicht gleich.
// Das Symbol zeichnet das CSS; Titel, aria-label, aria-expanded und der gespeicherte Zustand bleiben wie bisher.
// Aufruf: node apps/web/tests/seitenfalte.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(WEB, "spaltengeruest-web.js"), "utf8") + "\n" + fs.readFileSync(path.join(WEB, "abschnitt-breit-web.js"), "utf8");
const css = fs.readFileSync(path.join(WEB, "abschnitt.css"), "utf8");

assert.equal(/[«»]/.test(src), false, "kein »/« mehr im Modul");
assert.doesNotMatch(src, /ti-arrow-right/, "kein Pfeilsymbol mehr im Modul");
assert.doesNotMatch(src, /gw-fold-i/, "kein Symbol-Element mehr im Knopf");
assert.match(src, /fold\.dataset\.wfold = "1"/, "Abschnittsansicht nutzt den gemeinsamen Klappknopf");
assert.match(src, /fold\.dataset\.bfold = "1"/, "Buchansicht nutzt den gemeinsamen Klappknopf");
assert.match(src, /gw-fold-row/, "Knopf steht in einer eigenen Zeile über den Reitern");

function createElement(tag){
  return {
    tagName: tag, dataset: {}, style: {}, attrs: {}, listeners: {},
    setAttribute(k, v){ this.attrs[k] = v; },
    getAttribute(k){ return this.attrs[k]; },
    addEventListener(name, fn){ this.listeners[name] = fn; },
    appendChild(child){ this.child = child; return child; },
    querySelector(){ return null; }
  };
}
const store = {
  data: {},
  get(k){ return this.data[k] == null ? "" : this.data[k]; },
  set(k, v){ if (v === "") delete this.data[k]; else this.data[k] = v; }
};
const ctx = {GW_PORTS:{}, S:{}, store, esc:String, document:{createElement}, window:{}, console, JSON, Object, Array, String, Number, Map, Set, Promise};
vm.createContext(ctx);
vm.runInContext(src + "\nthis.api = {wideFold, bookFold, foldButton, foldRow};", ctx);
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
  assert.equal(button.innerHTML, undefined, name + ": der Knopf trägt kein Symbol-Element");
  assert.equal(button.className, "gw-fold", name + ": Symbol und Rahmen kommen aus dem CSS");
  const box = frame(button);

  fold(box, false);
  assert.equal(button.title, "Reiterspalte einklappen");
  assert.equal(button.attrs["aria-label"], "Reiterspalte einklappen");
  assert.equal(button.attrs["aria-expanded"], "true");
  assert.equal(box.classList.contains("gw-side-off"), false);

  fold(box, true);
  assert.equal(button.title, "Reiterspalte ausklappen");
  assert.equal(button.attrs["aria-label"], "Reiterspalte ausklappen");
  assert.equal(button.attrs["aria-expanded"], "false");
  assert.equal(box.classList.contains("gw-side-off"), true);
  assert.equal(store.get("gw.wide.sideoff"), "1", name + ": Zustand wird gespeichert");

  // Wiedereinstieg: der gespeicherte Zustand setzt Titel und ARIA erneut.
  const restoredButton = api.foldButton(() => {}), restored = frame(restoredButton);
  fold(restored, store.get("gw.wide.sideoff") === "1");
  assert.equal(restoredButton.attrs["aria-expanded"], "false", name + ": Wiedereinstieg zeigt „ausklappen“");
  assert.equal(restoredButton.title, "Reiterspalte ausklappen");
}

checkView("Abschnittsansicht", "wfold", (box, off) => api.wideFold(box, off));
checkView("Buchansicht", "bfold", (box, off) => api.bookFold(box, off));

// Symbol aus dem CSS: Rahmen mit rechter Leiste, gefüllt bei offener Spalte
assert.match(css, /\.gw-fold::before\{[^}]*border:1\.5px solid currentColor/, "das Symbol ist gezeichnet");
assert.match(css, /\.gw-fold\[aria-expanded=true\]::before\{[^}]*background:linear-gradient\(to left/, "offen ist die Leiste gefüllt");
assert.match(css, /\.gw-fold-row\{display:flex;justify-content:flex-end/, "die Knopfzeile richtet den Knopf rechts aus");
assert.match(css, /\.gw-side-off \.gw-fold\{margin-left:0\}/, "eingeklappt steht der Knopf mittig");

// Eigene Zeile: Knopf liegt im Rahmen, nicht in der Reiterreihe
const row = api.foldRow(api.foldButton(() => {}));
assert.equal(row.className, "gw-fold-row", "Knopfzeile hat ihre eigene Klasse");

console.log("seitenfalte.test.cjs: ok");
