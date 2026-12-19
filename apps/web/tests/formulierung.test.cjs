// Formulierungshilfe mit dem Modell im Browser (#1366, Q409): ein Absatz rein, Text raus, Textvergleich vor dem
// Übernehmen, Abbruch. Aufruf: node apps/web/tests/formulierung.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");
const escHtml = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const clock = {t:0}, perf = {now:() => clock.t};
const ctx = {store:{d:{}, set(k, v){ this.d[k] = v; }, get(k){ return this.d[k] || ""; }}, GW_PORTS:{}, $: () => null,
  esc:escHtml, window:{scrollTo(){}}, console, S:{view:"model"}, navigator:{}, document:{addEventListener(){}, visibilityState:"visible"},
  setTimeout, Date, performance:perf, Promise, MDL:{pipe:null, lastGen:null, abort:null, probe:{}, timing:{}, fail:{}}};
vm.createContext(ctx);
// Nur die Teile aus modelle-web.js, die die Hilfe braucht: mdlGenerate und mdlGenStats.
const mdl = harness.read("modelle-web.js");
for (const name of ["function mdlGenStats", "async function mdlGenerate", "function mdlLastFail"]) {
  const m = mdl.match(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\\s\\S]*?\\n}\\n")); assert.ok(m, name);
  vm.runInContext(m[0], ctx);
}
vm.runInContext(harness.read("formulierung-web.js") + "\nthis.api = {FRM, FRM_ARTEN, FRM_MAX, frmArt, frmPruef, frmMessages, frmSaeubern, frmZahlen, frmVergleich, frmLauf, frmStop, frmUebernehmen, frmVerwerfen, frmKarte, formulierungView, mdlGenerate};", ctx);
const api = ctx.api, FRM = api.FRM, J = v => JSON.parse(JSON.stringify(v));

// Aufbau der Attrappe: dasselbe Modell wie in den Messseiten-Tests, Ausgabe je Aufruf vorgegeben
ctx.mdlRuntime = async () => ({InterruptableStoppingCriteria: class { interrupt(){ this.done = true; } }, TextStreamer: class { constructor(tok, o){ this.cb = o.callback_function; } }});
const proc = Object.assign(async () => ({input_ids:{dims:[1, 3]}}), {tokenizer:{encode: s => Array.from(String(s))}, apply_chat_template: () => "P"});
const ALT = "Er ging langsam über den Hof und dachte über den Satz nach, den sie ihm gesagt hatte.";
const mock = out => { ctx.MDL.pipe = {m:{id:"qwen35-08b", thinking:false}, proc, model:{generate: async o => { clock.t += 40; o.streamer.cb(out); clock.t += 60; return {dims:[1, 40]}; }}}; };

// 1) Eingang: genau ein Absatz
assert.deepEqual(J([api.frmPruef("").ok, /leer/.test(api.frmPruef("   ").grund)]), [false, true], "leerer Absatz wird abgelehnt");
assert.match(api.frmPruef("Eins.\n\nZwei.").grund, /Leerzeile/, "zwei Absätze werden abgelehnt");
assert.match(api.frmPruef("x".repeat(api.FRM_MAX + 1)).grund, /nur einen Absatz/, "zu lang wird abgelehnt");
assert.equal(api.frmPruef("  Ein Absatz.  ").text, "Ein Absatz.", "Leerraum am Rand fällt weg");
assert.deepEqual(J(api.FRM_ARTEN.map(a => a.id)), ["umformulieren", "kuerzen", "rechtschreibung", "zusammenfassen"]);
assert.equal(api.frmArt("gibtsnicht").id, "umformulieren", "unbekannte Art fällt auf Umformulieren zurück");
const msgs = api.frmMessages(ALT, "kuerzen");
assert.equal(msgs.length, 2); assert.match(msgs[0].content, /genau einen Absatz/); assert.match(msgs[1].content, /^AUFGABE: Kürzen/);
assert.match(msgs[1].content, new RegExp(ALT.slice(0, 20)));

// 2) Ausgabe säubern: Blockmarken, Etikett, Anführungszeichen
assert.equal(api.frmSaeubern("  Neu: Der Satz.  "), "Der Satz.");
assert.equal(api.frmSaeubern("<<<NEU Er ging schneller.NEU>>>"), "Er ging schneller.");
assert.equal(api.frmSaeubern("„Er ging schneller.“"), "Er ging schneller.");
assert.equal(api.frmSaeubern(""), "");

// 3) Textvergleich: gleicher Anfang und Schluss bleiben, die Mitte wird ersetzt
const v = api.frmVergleich("Er ging langsam über den Hof.", "Er ging schnell über den Hof.");
assert.deepEqual(J(v.teile.map(t => t.t)), ["gleich", "weg", "neu", "gleich"]);
assert.deepEqual(J(v.teile.map(t => t.s)), ["Er ging", "langsam", "schnell", "über den Hof."]);
assert.deepEqual(J([v.alt.woerter, v.neu.woerter, v.alt.saetze, v.neu.saetze]), [6, 6, 1, 1]);
assert.equal(v.gleich, false);
assert.equal(api.frmVergleich(ALT, ALT).gleich, true, "gleicher Text ist als solcher erkennbar");
assert.deepEqual(J(api.frmVergleich("", "Neu.").teile.map(t => t.t)), ["neu"]);
assert.deepEqual(J(api.frmVergleich("Alt.", "").teile.map(t => t.t)), ["weg"]);
assert.deepEqual(J([api.frmZahlen("Eins. Zwei! Drei?").saetze, api.frmZahlen("Eins. Zwei! Drei?").woerter]), [3, 3]);

// 4) Lauf mit Attrappe: Absatz rein, geprüfter Vorschlag raus, nichts übernommen
(async () => {
  let r = await api.frmLauf(ALT, "umformulieren");
  assert.equal(r.ok, false); assert.match(r.grund, /kein Modell geladen/, "ohne geladenes Modell kein Vorschlag");
  ctx.MDL.pipe = {m:{id:"x"}, proc, model:{generate: async () => undefined}};
  const ohneLauf = api.frmLauf(ALT, "kuerzen"); ctx.MDL.pipe = null; await ohneLauf;
  assert.equal(FRM.neu, "", "ein gescheiterter Lauf hinterlässt keinen Vorschlag");

  mock("Neu: Er ging schnell über den Hof und dachte an ihren Satz.");
  r = await api.frmLauf(ALT, "kuerzen");
  assert.equal(r.ok, true); assert.equal(r.neu, "Er ging schnell über den Hof und dachte an ihren Satz.", "Etikett fällt weg");
  assert.equal(r.alt, ALT); assert.equal(r.abgebrochen, false);
  assert.ok(r.gen && r.gen.totalSec > 0, "Laufzeiten aus derselben Messung");
  assert.deepEqual(J([r.vergleich.alt.woerter > r.vergleich.neu.woerter, r.vergleich.gleich]), [true, false], "Vergleich zeigt die Kürzung");
  assert.equal(FRM.neu, r.neu, "Vorschlag liegt bereit, ist aber nicht übernommen");
  assert.equal(FRM.text, "", "der Absatz im Feld bleibt unverändert, bis übernommen wird");
  assert.match(api.frmKarte(), /Textvergleich vor dem Übernehmen/); assert.match(api.frmKarte(), /<del>|langsam/);
  assert.match(api.frmKarte(), /data-frm="take"/);

  // 5) Übernehmen und Verwerfen nur auf Aufruf
  const t = api.frmUebernehmen();
  assert.equal(t, r.neu, "Übernehmen liefert den neuen Text");
  assert.equal(FRM.text, t); assert.equal(FRM.neu, "", "nach dem Übernehmen ist der Vorschlag verbraucht");
  assert.equal(api.frmUebernehmen(), null, "ohne Vorschlag gibt es nichts zu übernehmen");
  mock("Er ging schneller.");
  await api.frmLauf(ALT, "kuerzen");
  assert.equal(api.frmVerwerfen(), true); assert.equal(FRM.neu, "", "Verwerfen räumt den Vorschlag weg");
  assert.equal(api.frmUebernehmen(), null);

  // 6) Unveränderter Vorschlag gilt als „nichts zu übernehmen“
  mock(ALT);
  r = await api.frmLauf(ALT, "rechtschreibung");
  assert.equal(r.ok, false); assert.equal(r.gleich, true); assert.match(r.grund, /gleich dem Absatz/); assert.equal(FRM.neu, "");

  // 7) Abbruch: Anhalten beendet den Lauf, ohne Vorschlag
  let abgebrochen = false;
  ctx.MDL.pipe = {m:{id:"x", thinking:false}, proc, model:{generate: async o => {
    o.streamer.cb("Er ging "); api.frmStop(); abgebrochen = FRM.stop; throw new Error("angehalten");
  }}};
  r = await api.frmLauf(ALT, "kuerzen");
  assert.equal(abgebrochen, true, "Anhalten setzt die Marke");
  assert.deepEqual(J([r.ok, r.abgebrochen, r.grund]), [false, true, "Angehalten."]);
  assert.equal(FRM.neu, "", "kein Vorschlag nach Abbruch"); assert.equal(FRM.laeuft, false);
  assert.equal(api.frmStop(), false, "ohne laufenden Auftrag gibt es nichts anzuhalten");

  // 8) Die Ansicht zeigt Feld, Arten und den Vergleich; Übernehmen bleibt ein eigener Klick
  ctx.MDL.pipe = {m:{id:"x", thinking:false}, proc, model:{generate: async o => { o.streamer.cb("Er ging schnell."); return {dims:[1, 4]}; }}};
  FRM.text = ALT; await api.frmLauf(ALT, "kuerzen");
  const el = {innerHTML:""}; ctx.$ = () => el;
  api.formulierungView();
  assert.match(el.innerHTML, /Formulierungshilfe/); assert.match(el.innerHTML, /data-frm="go"/);
  assert.match(el.innerHTML, /Textvergleich vor dem Übernehmen/); assert.match(el.innerHTML, /data-frm="take"/);
  assert.match(el.innerHTML, /data-frm="art" data-id="kuerzen"/);
  assert.ok(ctx.GW_PORTS.views.formulierung, "Ansicht ist angemeldet");
  console.log("formulierung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
