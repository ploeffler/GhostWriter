// Startkarte „Deine Idee“ im Bücherregal (#1680). Aufruf: node apps/web/tests/ideen-start.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
function make(lang){
  const opened = [], listeners = {}, hint = {textContent:""}, area = {value:"", focus(){ area.focused = true; }};
  const card = {querySelector: sel => sel === "#gw-idea-start" ? area : sel === "#gw-idea-hint" ? hint : {addEventListener:(ev, fn) => { listeners[ev] = fn; }}};
  const head = {parentNode:{inserted:null, insertBefore(c, ref){ this.inserted = {c, ref}; }}, nextSibling:"after"};
  const frame = {id:"gw-regal", querySelector: sel => sel === "[data-gw-head]" ? head : sel === "[data-idee-start]" ? null : null, insertBefore(){}, firstChild:null};
  const ctx = {S:{}, esc:String, GW_PORTS:{}, wizLang: () => lang, bookIdeaTitle: t => t.split(" ").slice(0, 3).join(" "), bookCreateOpen: d => opened.push(d),
    document:{createElement: () => ({set innerHTML(h){ this.html = h; this.firstElementChild = card; ctx.html = h; }})}, console};
  vm.createContext(ctx);
  // gemeinsame Helfer (ideeLang) stehen in buch-anlegen-web.js; hier nur der nötige Teil
  vm.runInContext('const ideeLang = () => (typeof wizLang === "function" && wizLang() === "en") ? "en" : "de";' + read("ideen-start-web.js") + "\nthis.api = {ideenKarte, ideenKarteHtml};", ctx);
  return {ctx, opened, listeners, hint, area, head, frame};
}
{
  const m = make("de"); m.ctx.GW_PORTS.afterRender("buecherregal", m.frame);
  assert.match(m.ctx.html, /Neues Buch beginnen/); assert.match(m.ctx.html, /id="gw-idea-start"/); assert.equal(m.head.parentNode.inserted.ref, "after", "Karte steht unter der Kopfzeile des Regals");
  m.listeners.click(); assert.equal(m.opened.length, 0, "ohne Text nichts öffnen"); assert.match(m.hint.textContent, /Schreib zuerst/); assert.equal(m.area.focused, true);
  m.area.value = "  Zwei Schwestern am Meer  "; m.listeners.click(); assert.equal(JSON.stringify(m.opened[0]), JSON.stringify({idea:"Zwei Schwestern am Meer", working_title:"Zwei Schwestern am"}));
  m.ctx.GW_PORTS.afterRender("anderes", m.frame);
}
{ const m = make("en"); m.ctx.GW_PORTS.afterRender("buecherregal", m.frame); assert.match(m.ctx.html, /Start a new book/); assert.match(m.ctx.html, /Start the book/); m.listeners.click(); assert.match(m.hint.textContent, /Write a few words/); }
console.log("ideen-start.test.cjs: ok");
