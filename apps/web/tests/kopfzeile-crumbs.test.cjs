// Breadcrumb in der Kopfzeile (#1492): eigene Zeile, lange Ebenen gekürzt, voller Pfad im Tooltip.
// Aufruf: node apps/web/tests/kopfzeile-crumbs.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), test = require("node:test");
const WEB = path.join(__dirname, ".."), SHARED = path.join(WEB, "..", "shared");
const darstellung = fs.readFileSync(path.join(SHARED, "s06-darstellung.js"), "utf8");
const css = fs.readFileSync(path.join(WEB, "kopfzeile.css"), "utf8");

function make(S){
  const ctx = {console, Object, Array, String, JSON, Math, RegExp, Date, NodeFilter: {SHOW_TEXT: 4}, document: {createTreeWalker: () => ({nextNode: () => null}), querySelectorAll: () => []}};
  ctx.S = S;
  ctx.$ = id => (id === "crumbs" ? ctx.ziel : null);
  ctx.esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  ctx.ziel = {innerHTML: ""};
  vm.createContext(ctx);
  vm.runInContext(darstellung + "\nthis.crumbs = crumbs; this.bookSeries = bookSeries;", ctx);
  return ctx;
}

test("jede Ebene trägt ihren vollen Text im Tooltip", () => {
  const ctx = make({owner:"chillyconcane", repo:"YAWA",
    lib:{books:[{series:"s1"}], series:[{id:"s1", title:"Barawitzka's Neffe – eine sehr lange Serienreihe mit Zusatz"}]},
    book:{series:"s1", title:"Barawitzkas Neffe", title_short:"Barawitzkas Neffe"}, chap:0, sec:true, secNo:"1.1", view:"chapter"});
  ctx.crumbs();
  const html = ctx.ziel.innerHTML;
  assert.match(html, /title="chillyconcane\/YAWA"/, "Repository im Tooltip");
  assert.match(html, /title="Barawitzka's Neffe – eine sehr lange Serienreihe mit Zusatz"/, "Serie im Tooltip, vollständig");
  assert.match(html, /title="Barawitzkas Neffe"/, "Buch im Tooltip");
  assert.match(html, /title="Kapitel 1"/, "Kapitel im Tooltip");
  assert.match(html, /title="1\.1"/, "Abschnitt im Tooltip");
  assert.equal((html.match(/<button /g) || []).length, 4, "vier anklickbare Ebenen");
});

test("der Pfad steht in einer eigenen Zeile über die volle Breite", () => {
  const block = /\.crumbs\{([^}]*)\}/.exec(css);
  assert.ok(block, "Regel für .crumbs fehlt");
  assert.match(block[1], /width:100%/, "volle Breite");
  assert.match(block[1], /flex:none/, "nimmt nicht am Quetschen der Kopfzeile teil");
  assert.match(block[1], /overflow-x:auto/, "schmale Fenster bleiben erreichbar");
});

test("lange Ebenen werden gekürzt, nicht umgebrochen", () => {
  const regel = /\.crumbs>button\{([^}]*)\}/.exec(css);
  assert.ok(regel, "Regel für die Ebenen fehlt");
  assert.match(regel[1], /text-overflow:ellipsis/, "gekürzt mit …");
  assert.match(regel[1], /max-width:\d+ch/, "mit Obergrenze");
  assert.match(css, /\.crumbs>\*\{[^}]*white-space:nowrap/, "kein Umbruch");
  assert.match(css, /@media \(max-width:600px\)\{[\s\S]*?\.crumbs>button\{max-width:14ch/, "schmal noch enger");
});
