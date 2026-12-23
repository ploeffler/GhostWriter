// KI-Symbol neben „Beschreibung“ (#1578, Q399): Vorschlag aus dem Buchinhalt, Übernahme nur nach Klick.
// #1870 Teil C: jede eingerichtete KI-Verbindung arbeitet; der Buchkontext geht im Auftrag mit.
// Aufruf: node apps/web/tests/ki-beschreibung.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const lies = f => fs.readFileSync(path.join(WEB, "..", f), "utf8");
const s09 = lies("shared/s09-schreiben.js"), s11 = lies("shared/s11-projekt-kapitel.js"), modul = lies("web/projekt-einstellungen-web.js");

const YML = [
  "project:",
  '  title: "Der Gallische Krieg"',
  '  description: "Alte Beschreibung aus dem Buch."',
  '  description_short: "Ein Satz von früher."',
  "structure:",
  "  chapters: []",
  "characters:",
  '  - id: "vercingetorix"',
  '    name: "Vercingetorix"',
  ""
].join("\n");
const RUECK = "# Rückseite des Umschlags\n\n## Klappentext\n\nAlter Klappentext.\n\n## Über die Autorin\n\nKurz.\n";

const VORSCHLAG = {description:"Neue Beschreibung.", description_short:"Neuer Satz.", blurb:"Neuer Klappentext."};
function vorschlagFuer(art){
  if (art === "klappentext") return {blurb:VORSCHLAG.blurb};
  if (art === "beide") return VORSCHLAG;
  return {description:VORSCHLAG.description, description_short:VORSCHLAG.description_short};
}
function make(o){
  o = o || {};
  const repo = {"ghostwriter.yml":YML, "cover/rueckseite.md":RUECK}, commits = [], shows = [], starts = [], busyTexte = [];
  let statusFolge = (o.status || []).slice();
  const felder = {feld:"gw-desc", value:o.desc === undefined ? "Alte Beschreibung aus dem Buch." : o.desc, feld2:"gw-dshort", value2:o.short === undefined ? "Ein Satz von früher." : o.short};
  const box = {innerHTML:""};
  const label = {innerHTML:"", eingefuegt:"", insertAdjacentHTML(wo, html){ label.eingefuegt = html; label.innerHTML += html; }};
  const doc = {
    addEventListener(){},
    getElementById(id){
      if (id === "gw-desc") return {value:felder.value};
      if (id === "gw-dshort") return {value:felder.value2};
      if (id === "psk-box") return box;
      return null;
    }
  };
  const stubs = {
    S:{owner:"ploeffler", repo:"buch-repo", readRef:"buch/x", from:null, msg:null, book:{branch:"buch/x", title:"Der Gallische Krieg"},
      cfg:{project:{title:"Der Gallische Krieg", author:"Asterix", language:"de"}, characters:[{id:"vercingetorix", name:"Vercingetorix"}]}},
    esc:s => String(s), document:doc, console, setTimeout, clearTimeout, Date, JSON, Object, Array, String, Number, Math, Promise, Set, RegExp, Error,
    getFile:async p => { if (!(p in repo)) throw {status:404, message:"fehlt: " + p}; return {text:repo[p], sha:"sha-" + p}; },
    prepareWork:async () => "arbeit/x",
    commit:async (files, message, opts) => { commits.push({files, message, opts}); return {pr:{number:7, url:"https://example/pr/7"}}; },
    savedMsg:(what) => ({kind:"ok", html:what}), failMsg:e => ({kind:"err", html:"Fehler: " + (e && e.message || e)}), errText:e => String(e && e.message || e),
    busy:t => busyTexte.push(t), show:v => shows.push(v), $:() => null,
    ohKey:() => (o.key === undefined ? "oh-key" : o.key),
    ohConsentOk:() => (o.consent === undefined ? true : o.consent),
    kiAccessList:() => (o.verbindungen === undefined ? [] : o.verbindungen),
    budgetEigener:row => String((row && row.type) || "") === "openai_compatible",
    chapters:() => [{title:"Erstes Kapitel", sections:[{title:"Der Brief", short_description:"Ein Brief liegt herum."}]}],
    roleWhy:() => o.rolleGrund || "",
    GW_PORTS:{
      actions:{}, afterRender:undefined,
      ai:{
        provider:() => "openhands",
        capabilities:() => ({progress:false, cancel:false, cost:true, summary:false}),
        start:async (prompt, opts) => { starts.push({prompt, opts}); return o.id === undefined ? "conv-1" : o.id; },
        status:async () => statusFolge.length ? statusFolge.shift() : {state:"done", text:"Lauf beendet"},
        result:async () => ({text:o.result === undefined ? 'Fertig.\n\n```json\n' + JSON.stringify(vorschlagFuer((starts[starts.length - 1] || {opts:{}}).opts.inputs.art)) + '\n```' : o.result}),
        cancel:async () => ({stopped:false, text:""})
      }
    },
    window:{scrollTo(){}}, jsyaml:null
  };
  const ctx = {console, setTimeout, clearTimeout, Date, JSON, Object, Array, String, Number, Math, Promise, Set, RegExp, Error};
  vm.createContext(ctx);
  vm.runInContext(s09, ctx); vm.runInContext(s11, ctx);
  Object.assign(ctx, stubs);
  vm.runInContext(modul, ctx);
  vm.runInContext("this.api = {pskGrund, pskAuftrag, pskFelder, pskParse, pskStart, pskUebernehmen, pskVerwerfen, pskHtml, pskEinbau, pskGeaendert, pskBuchinhalt, pskKurz, PSK, PSK_KONTEXT_MAX, setWarte:ms => { PSK_WARTE_MS = ms; }};", ctx);
  ctx.api.setWarte(1);
  return {api:ctx.api, ctx, repo, commits, shows, starts, busyTexte, felder, label, box,
    root:(o.mitLabel === false ? {querySelector:() => null} : {querySelector:sel => sel === 'label[for="gw-desc"]' ? label : sel === "#psk-box" && label.eingefuegt ? {} : null})};
}

(async () => {
  // 1. Ohne Verbindung, ohne Zustimmung (bei fremdem Dienst), ohne Schreibrecht: kein Symbol, keine Erklärung im Formular.
  for (const [o, wort] of [[{key:""}, "KI-Verbindung"], [{consent:false}, "Zustimmung"],
    [{rolleGrund:"Du hast in diesem Buch nur Leserechte (Rolle Leser)."}, "Leserechte"]]){
    const m = make(o);
    assert.match(m.api.pskGrund(), new RegExp(wort), "Grund fehlt: " + wort);
    assert.equal(m.api.pskEinbau("projektdaten-bearbeiten", m.root), false, "ohne Voraussetzung kein Einbau");
    assert.equal(m.label.eingefuegt, "");
    const r = await m.api.pskStart("beide");
    assert.equal(r.ok, false); assert.equal(m.starts.length, 0, "ohne Voraussetzung startet nichts");
  }

  // 1b. #1870: Eine eingerichtete Verbindung genügt – ganz ohne OpenHands-Schlüssel. Ein eigener Server
  // braucht keine Cloud-Zustimmung; der fremde Dienst schon.
  const ohneOh = make({key:"", verbindungen:[{id:"anthropic", enabled:true, type:"anthropic"}]});
  assert.equal(ohneOh.api.pskGrund(), "", "die Verbindung ersetzt den OpenHands-Schlüssel");
  assert.equal(ohneOh.api.pskEinbau("projektdaten-bearbeiten", ohneOh.root), true, "mit Verbindung gibt es das Symbol");
  const eigener = make({key:"", consent:false, verbindungen:[{id:"compat-2", enabled:true, type:"openai_compatible"}]});
  assert.equal(eigener.api.pskGrund(), "", "ein eigener Server braucht die Cloud-Zustimmung nicht");
  const fremd = make({key:"", consent:false, verbindungen:[{id:"anthropic", enabled:true, type:"anthropic"}]});
  assert.match(fremd.api.pskGrund(), /Zustimmung/, "ohne Zustimmung kein fremder Dienst");
  const aus = make({key:"", verbindungen:[{id:"anthropic", enabled:false, type:"anthropic"}]});
  assert.match(aus.api.pskGrund(), /KI-Verbindung/, "eine ausgeschaltete Verbindung zählt nicht");

  // 2. Einbau nur im Formular „Projektdaten bearbeiten“, direkt hinter der Bezeichnung, genau einmal.
  const m = make();
  assert.equal(m.api.pskGrund(), "");
  assert.equal(m.api.pskEinbau("projektdaten-bearbeiten", m.root), true);
  assert.match(m.label.eingefuegt, /data-psk="start"/); assert.match(m.label.eingefuegt, /ti-sparkles/);
  assert.match(m.label.eingefuegt, /Beschreibung aus dem Buchinhalt erstellen \(KI\)/);
  assert.equal(m.api.pskEinbau("projektdaten-bearbeiten", m.root), false, "kein zweiter Einbau");
  assert.equal(m.api.pskEinbau("projektuebersicht", m.root), false, "andere Seiten bekommen kein Symbol");
  assert.equal(m.api.pskEinbau("projektdaten-bearbeiten", make({mitLabel:false}).root), false, "ohne Feld kein Symbol");

  // 3. Der Auftragssatz nennt Buch, Umfang, Grenzen und die erwarteten Schlüssel und trägt den Buchinhalt mit.
  const p = m.api.pskAuftrag("beide");
  for (const teil of ["Der Gallische Krieg", "Beschreibung", "Kurzbeschreibung", "Klappentext",
    "Speichere nichts", "description, description_short, blurb", "--- Buchinhalt ---",
    "Erstes Kapitel", "1.1 Der Brief – Ein Brief liegt herum.", "Figuren: Vercingetorix", "Sprache de"]) assert.ok(p.includes(teil), "Auftrag ohne: " + teil);
  assert.ok(p.includes("lies keine Dateien"), "der Dienst braucht keinen Lesezugriff aufs Repository");
  assert.ok(!p.includes("Lies dafür"), "die alte Anweisung, im Repository zu lesen, ist weg");
  // Der Kontext ist gedeckelt, damit der Auftrag nicht unbegrenzt wächst.
  const lang = make();
  lang.ctx.S.cfg.structure = {chapters:Array.from({length:400}, (_, i) => ({title:"Kapitel " + i, sections:[{title:"Abschnitt mit einem sehr langen Titel " + i}]}))};
  const kontext = lang.api.pskBuchinhalt();
  assert.ok(kontext.length <= lang.api.PSK_KONTEXT_MAX + 20, "Kontext bleibt im Deckel: " + kontext.length);
  assert.equal(lang.api.pskKurz("  a   b  ", 40), "a b", "Leerraum wird zusammengezogen");
  assert.deepEqual([...m.api.pskFelder("beschreibung")], ["description", "description_short"]);
  assert.deepEqual([...m.api.pskFelder("klappentext")], ["blurb"]);

  // 4. Antwort lesen: JSON-Block, auch ohne schließende Marke; ohne Block kein Vorschlag.
  assert.deepEqual({...m.api.pskParse('Text\n```json\n{"description":"A","blurb":"B"}\n```\nEnde').felder}, {description:"A", blurb:"B"});
  assert.deepEqual({...m.api.pskParse('```json\n{"description":"A"}').felder}, {description:"A"});
  assert.equal(m.api.pskParse("Nur Prosa ohne Block.").ok, false);
  assert.equal(m.api.pskParse("```json\n{}\n```").ok, false, "leerer Vorschlag zählt nicht");

  // 5. Lauf: erst „läuft“, dann Vorschlag – gespeichert wird nichts.
  const l = make({status:[{state:"running", text:"Lauf läuft"}]});
  const r = await l.api.pskStart("beide");
  assert.equal(r.ok, true);
  assert.equal(l.starts.length, 1);
  assert.equal(l.starts[0].opts.inputs.art, "beide");
  assert.deepEqual([...Object.keys(l.api.PSK.vorschlag)], ["description", "description_short", "blurb"]);
  assert.equal(l.commits.length, 0, "ohne Klick wird nichts geschrieben");
  const html = l.api.pskHtml();
  for (const teil of ["bisher: Alte Beschreibung aus dem Buch.", "bisher: Alter Klappentext.", "Neue Beschreibung.", "Übernehmen", "Verwerfen",
    "Gespeichert wird erst mit „Übernehmen“"]) assert.ok(html.includes(teil), "Vorschlag ohne: " + teil);

  // 6. Übernehmen schreibt Beschreibung in ghostwriter.yml und den Klappentext in cover/rueckseite.md.
  const u = await l.api.pskUebernehmen();
  assert.equal(u.ok, true);
  assert.equal(l.commits.length, 1);
  const dateien = Object.fromEntries(l.commits[0].files.map(f => [f.path, f.content]));
  assert.match(dateien["ghostwriter.yml"], /description: "Neue Beschreibung\."/);
  assert.match(dateien["ghostwriter.yml"], /description_short: "Neuer Satz\."/);
  assert.match(dateien["ghostwriter.yml"], /title: "Der Gallische Krieg"/, "andere Felder bleiben");
  assert.match(dateien["cover/rueckseite.md"], /## Klappentext\n\nNeuer Klappentext\./);
  assert.match(dateien["cover/rueckseite.md"], /## Über die Autorin\n\nKurz\./, "anderer Abschnitt bleibt");
  assert.equal((dateien["cover/rueckseite.md"].match(/## Klappentext/g) || []).length, 1, "kein zweiter Klappentext");
  assert.equal(l.api.PSK.vorschlag, null);
  assert.equal(l.commits[0].opts.action, "project.update");

  // 7. Verwerfen schreibt nichts.
  const w = make();
  await w.api.pskStart("beschreibung");
  assert.deepEqual([...Object.keys(w.api.PSK.vorschlag)], ["description", "description_short"]);
  assert.equal(w.api.pskVerwerfen().ok, true);
  assert.equal(w.api.PSK.vorschlag, null);
  assert.equal(w.commits.length, 0);
  assert.match(w.api.PSK.hinweis, /nichts wurde gespeichert/);

  // 8. Ungespeicherte Änderungen im Formular verhindern das Übernehmen.
  const g = make();
  await g.api.pskStart("beschreibung");
  g.felder.value = "Selbst getippte Beschreibung.";
  const gr = await g.api.pskUebernehmen();
  assert.equal(gr.ok, false);
  assert.match(gr.grund, /ungespeicherte Änderungen/);
  assert.equal(g.commits.length, 0, "nichts überschrieben");

  // 9. Gescheiterter Lauf und Anschluss ohne Kennung: Meldung, kein Vorschlag, keine Schreibaktion.
  const f = make({status:[{state:"err", text:"Fehler im Lauf"}]});
  const fr = await f.api.pskStart("beide");
  assert.equal(fr.ok, false); assert.match(f.api.PSK.hinweis, /nicht durchgelaufen/);
  assert.equal(f.commits.length, 0);
  const ohne = make({id:""});
  const or = await ohne.api.pskStart("beide");
  assert.equal(or.ok, false); assert.match(ohne.api.PSK.hinweis, /keine Kennung/);
  assert.equal(ohne.commits.length, 0);
  const kaputt = make({result:"Kein JSON."});
  const kr = await kaputt.api.pskStart("beide");
  assert.equal(kr.ok, false); assert.match(kaputt.api.PSK.hinweis, /JSON-Block fehlt/);

  console.log("ki-beschreibung: alle Prüfungen bestanden");
})().catch(e => { console.error(e); process.exit(1); });
