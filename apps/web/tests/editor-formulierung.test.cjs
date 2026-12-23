// Formulierungshilfe im Editor (#1366, Q410): Knopf in der Leiste, Absatz oder Auswahl, Vergleich im Panel,
// Übernehmen nur nach Klick. Aufruf: node apps/web/tests/editor-formulierung.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");
const escHtml = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

// Kleiner DOM-Ersatz: nur was Panel, Knopf und Auswahl brauchen.
function el(tag){
  const e = {tagName:tag, children:[], listeners:{}, attrs:{}, dataset:{}, className:"", textContent:"", _html:"", parentNode:null, nextSibling:null,
    appendChild(c){ this.children.push(c); c.parentNode = this; return c; },
    insertBefore(c, ref){ const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); c.parentNode = this; return c; },
    remove(){ const p = this.parentNode; if (!p) return; const i = p.children.indexOf(this); if (i >= 0) p.children.splice(i, 1); this.parentNode = null; },
    setAttribute(k, v){ this.attrs[k] = v; }, getAttribute(k){ return this.attrs[k]; },
    addEventListener(t, fn){ (this.listeners[t] = this.listeners[t] || []).push(fn); },
    querySelector(sel){ return sel === "#frme-stand" ? (this.stand = this.stand || {textContent:""}) : null; }};
  Object.defineProperty(e, "innerHTML", {get(){ return this._html; }, set(v){ this._html = String(v); }});
  return e;
}

const clock = {t:0}, perf = {now:() => clock.t};
const ctx = {store:{d:{}, set(k, v){ this.d[k] = v; }, get(k){ return this.d[k] || ""; }}, GW_PORTS:{}, $:() => null,
  esc:escHtml, window:{scrollTo(){}}, console, S:{view:"model"}, navigator:{}, document:{addEventListener(){}, createElement:el, visibilityState:"visible"},
  setTimeout, Date, performance:perf, Promise, MDL:{pipe:null, lastGen:null, abort:null, probe:{}, timing:{}, fail:{}},
  kiAusFormulierung:(art, text) => ({section:"sec-1", text, model:"lokal-qwen35-08b", art:art === "rechtschreibung" ? "korrektur" : "sprache"})};
vm.createContext(ctx);
const mdl = harness.read("modelle-web.js");
for (const name of ["function mdlGenStats", "async function mdlGenerate", "function mdlLastFail"]) {
  const m = mdl.match(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\\s\\S]*?\\n}\\n")); assert.ok(m, name);
  vm.runInContext(m[0], ctx);
}
harness.run(ctx, ["formulierung-web.js", "editor-formulierung-web.js"]);
vm.runInContext("this.api = {FRME, frmEdAbsatz, frmEdBereich, frmEdErsetzen, frmEdPanelHtml, frmEdKnopf, frmEdOeffnen, frmEdLauf, frmEdKlick, frmEdSchliessen, frmLauf, frmUebernehmen};", ctx);
const api = ctx.api, FRME = api.FRME;

// Modell-Attrappe wie in formulierung.test.cjs: derselbe Lauf wie auf dem Gerät, Ausgabe vorgegeben.
ctx.mdlRuntime = async () => ({InterruptableStoppingCriteria: class { interrupt(){ this.done = true; } }, TextStreamer: class { constructor(tok, o){ this.cb = o.callback_function; } }});
const proc = Object.assign(async () => ({input_ids:{dims:[1, 3]}}), {tokenizer:{encode: s => Array.from(String(s))}, apply_chat_template: () => "P"});
const mock = out => { ctx.MDL.pipe = {m:{id:"qwen35-08b", thinking:false}, proc, model:{generate: async o => { clock.t += 40; o.streamer.cb(out); clock.t += 60; return {dims:[1, 40]}; }}}; };

const ABS1 = "Er ging langsam über den Hof und dachte über den Satz nach, den sie ihm gesagt hatte.";
const ABS2 = "Dann blieb er stehen und sah zurück.";
const NEU = "Er überquerte den Hof und dachte an ihren Satz.";

// 1) Absatz am Cursor, nicht das ganze Manuskript
let d = api.frmEdAbsatz(ABS1 + "\n\n" + ABS2, 10);
assert.equal(d.text, ABS1, "Absatz um die Stelle");
assert.equal(d.from, 0); assert.equal(d.to, ABS1.length);
d = api.frmEdAbsatz(ABS1 + "\n\n" + ABS2, ABS1.length + 5);
assert.equal(d.text, ABS2, "zweiter Absatz");
assert.equal(d.from, ABS1.length + 2);
assert.equal(api.frmEdAbsatz("\n\n" + ABS1, 0).text, ABS1, "führende Leerzeilen zählen nicht");
assert.equal(api.frmEdAbsatz(ABS1 + "\n\n" + ABS2, ABS1.length).text, ABS1, "Cursor am Absatzende gehört zum Absatz");
assert.equal(api.frmEdAbsatz(ABS1 + "\n\n" + ABS2, ABS1.length + 1).text, ABS2, "Stelle in der Leerzeile: der nächste Absatz");
assert.equal(api.frmEdAbsatz("", 0).text, "", "leerer Text");
assert.equal(api.frmEdAbsatz(ABS1 + "   ", 0).to, ABS1.length, "Leerraum am Rand fällt weg");

// 2) Auswahl hat Vorrang vor dem Absatz
function fakeMd(value, from, to, opts){
  const o = opts || {}, calls = {replace:[], edit:[]}, wrap = el("div"), parent = el("div");
  parent.appendChild(wrap);
  const cm = {getValue:() => value, indexFromPos:p => p, posFromIndex:i => i, getCursor:which => which === "to" ? to : from,
    getWrapperElement:() => wrap,
    replaceRange(t, a, b){ calls.replace.push({t, a, b}); value = value.slice(0, a) + t + value.slice(b); },
    setSelection(a, b){ calls.sel = {a, b}; }};
  if (o.milkdown) cm.edit = (next, a, b) => { calls.edit.push({next, a, b}); value = next; };
  return {md:{codemirror:cm}, calls, value:() => value, parent, wrap};
}
let f = fakeMd(ABS1 + "\n\n" + ABS2, 3, 12);
let b = api.frmEdBereich(f.md);
assert.deepEqual([b.auswahl, b.text, b.from, b.to], [true, ABS1.slice(3, 12), 3, 12], "Auswahl wird genommen");
f = fakeMd(ABS1 + "\n\n" + ABS2, 4, 4);
b = api.frmEdBereich(f.md);
assert.deepEqual([b.auswahl, b.text], [false, ABS1], "ohne Auswahl der Absatz am Cursor");

// 3) Einsetzen: EasyMDE ersetzt die Spanne, Milkdown setzt den Text und die Auswahl
f = fakeMd(ABS1 + "\n\n" + ABS2, 0, 0);
assert.equal(api.frmEdErsetzen(f.md, NEU, 0, ABS1.length), true);
assert.equal(f.value(), NEU + "\n\n" + ABS2);
assert.deepEqual(f.calls.replace[0], {t:NEU, a:0, b:ABS1.length});
assert.deepEqual(f.calls.sel, {a:0, b:NEU.length}, "Auswahl steht auf dem neuen Text");
f = fakeMd(ABS1, 0, 0, {milkdown:true});
assert.equal(api.frmEdErsetzen(f.md, NEU, 0, ABS1.length), true);
assert.deepEqual(f.calls.edit[0], {next:NEU, a:0, b:NEU.length}, "Milkdown baut über edit neu auf");
assert.equal(api.frmEdErsetzen({}, NEU, 0, 1), false, "ohne Editor kein Einsetzen");

// 4) Knopf und Panel: eigene Marke, kein Zusammenstoß mit der eigenen Seite
const host = el("div"), fm = fakeMd(ABS1 + "\n\n" + ABS2, 5, 5);
const knopf = api.frmEdKnopf(host, fm.md);
assert.equal(host.children.length, 1, "Knopf steht in der Leiste");
assert.equal(knopf.textContent, "Formulierungshilfe");
assert.match(knopf.title, /Modell auf diesem Gerät/);
assert.equal(api.frmEdOeffnen(fm.md), true, "Klick öffnet das Panel");
assert.equal(fm.parent.children.length, 2, "Panel steht unter dem Editor");
const panel = FRME.panel;
assert.match(panel.innerHTML, /Formulierungshilfe/);
assert.match(panel.innerHTML, /data-frme="go"/);
assert.match(panel.innerHTML, /data-frme="close"/);
assert.equal(/data-frm=/.test(panel.innerHTML), false, "die eigene Seite hört nur auf data-frm");
assert.equal((panel.innerHTML.match(/data-frme="art"/g) || []).length, 4, "vier Arten");
assert.match(panel.innerHTML, /aria-pressed="true"/);
assert.equal(FRME.to, ABS1.length, "Bereich ist der Absatz am Cursor");

(async () => {
// 5) Ohne Modell: klarer Hinweis, nichts passiert
const ohne = api.frmEdPanelHtml();
assert.match(ohne, /Vorschlag holen/);
delete ctx.MDL.pipe;
let ok = await api.frmEdLauf();
assert.equal(ok, false, "ohne Modell kein Vorschlag");
assert.match(FRME.hinweis, /Modell/, "der Hinweis nennt das Modell");
assert.equal(FRME.laeuft, false);

// 6) Lauf mit Modell: Vergleich im Panel, der Editor bleibt unverändert
mock(NEU);
ok = await api.frmEdLauf();
assert.equal(ok, true, "Lauf liefert einen Vorschlag");
assert.equal(fm.value(), ABS1 + "\n\n" + ABS2, "vor dem Übernehmen bleibt der Editor unverändert");
assert.ok(FRME.karte, "Vergleich liegt vor");
assert.match(panel.innerHTML, /data-frme="take"/);
assert.match(panel.innerHTML, /data-frme="drop"/);
assert.match(panel.innerHTML, /<del>/, "alt steht als gelöscht");
assert.match(panel.innerHTML, /<ins>/, "Vorschlag steht als eingefügt");
assert.equal(FRME.from, 0); assert.equal(FRME.to, ABS1.length);

// 7) Verwerfen: nichts eingesetzt
api.frmEdKlick({target:{closest:() => ({dataset:{frme:"drop"}})}, preventDefault(){}});
assert.equal(fm.value(), ABS1 + "\n\n" + ABS2, "Verwerfen lässt den Absatz stehen");
assert.equal(FRME.karte, null);
assert.match(FRME.hinweis, /Verworfen/);

// 8) Übernehmen: nur nach diesem Klick, und nur der Absatz
mock(NEU);
assert.equal(await api.frmEdLauf(), true);
assert.equal(fm.value(), ABS1 + "\n\n" + ABS2);
api.frmEdKlick({target:{closest:() => ({dataset:{frme:"take"}})}, preventDefault(){}});
assert.equal(fm.value(), NEU + "\n\n" + ABS2, "nur der gewählte Absatz wird ersetzt");
assert.match(FRME.hinweis, /Übernommen/);
assert.equal(FRME.karte, null, "nach dem Übernehmen kein zweiter Klick nötig");
assert.equal(FRME.uebernommen.model, "lokal-qwen35-08b", "Modell des Laufs für den nächsten Commit");
assert.equal(FRME.uebernommen.art, "sprache", "Umformulieren ist eine Sprachänderung");
assert.equal(FRME.uebernommen.text, NEU);

// 9) Schließen räumt Panel und Zustand ab
assert.equal(api.frmEdSchliessen(), true);
assert.equal(fm.parent.children.length, 1, "Panel entfernt");
assert.deepEqual([FRME.panel, FRME.offen, FRME.karte, FRME.hinweis], [null, false, null, ""]);

// 10) Art wechseln setzt den Vorschlag zurück
const f2 = fakeMd(ABS1, 2, 2);
api.frmEdOeffnen(f2.md);
mock(NEU);
assert.equal(await api.frmEdLauf(), true);
api.frmEdKlick({target:{closest:() => ({dataset:{frme:"art", id:"kuerzen"}})}, preventDefault(){}});
assert.equal(FRME.art, "kuerzen");
assert.equal(FRME.karte, null, "andere Art, neuer Vorschlag");
assert.match(api.frmEdPanelHtml(), /data-frme="go"/);
api.frmEdSchliessen();

console.log("editor-formulierung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
