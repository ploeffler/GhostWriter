// Prüfungen als Akkordeon in Kapitel und Abschnitt (#1818, Q511).
// Eine Karte (checksCard), drei Einbauorte: Buch, Kapitel, Abschnitt; Bereich und auf/zu getrennt.
// Aufruf: node apps/web/tests/pruefungen-akkordeon.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

/* ---------- eine Karte für alle drei Ansichten ---------- */
const kapitel = [
  {id:"k1", title:"Ankunft", sections:[{id:"s11", path:"chapters/01/sections/01.md"}, {id:"s12", path:"chapters/01/sections/02.md"}]},
  {id:"k2", title:"Sturm", sections:[{id:"s21", path:"chapters/02/sections/01.md"}]}
];
const alle = kapitel.flatMap(c => c.sections.map(s => ({c, s})));
const ctx = {
  GW_PORTS:{}, console, esc:s => String(s), document:{getElementById:() => null, addEventListener(){}},
  S:{view:"project", checkScope:"book", checks:[], struct:kapitel, book:{}},
  chapters:() => kapitel, allSecs:() => alle, bookSeries:() => null,
  deDate:s => s, localize:d => d, queueJobs:async () => ({jobs:[]}), nowIso:() => "2026-01-01T00:00:00Z", yq:s => JSON.stringify(s),
  busy(){}, show:async () => {}
};
vm.createContext(ctx);
vm.runInContext([read("../shared/s01-kern.js"), read("../shared/s04-pruefprotokoll.js"), read("../shared/s06-darstellung.js"),
  "\nthis.api = {checksCard, chkScopesKapitel, chkZurueck, chkUnit};"].join("\n"), ctx);
const api = ctx.api;

(async () => {

// Bereiche der Kapitelansicht: das Kapitel und seine Abschnitte, nichts sonst
assert.deepEqual(Array.from(api.chkScopesKapitel("k1"), s => s.id), ["k1", "s11", "s12"], "Kapitel mit seinen Abschnitten");
assert.deepEqual(Array.from(api.chkScopesKapitel("k2"), s => s.id), ["k2", "s21"]);
assert.deepEqual(Array.from(api.chkScopesKapitel("gibtsnicht"), s => s.id), ["book"], "unbekanntes Kapitel fällt aufs Buch zurück");

// Kapitel: Bereich vorgegeben, Auswahl bleibt in der Karte (data-chk-local), S.checkScope unberührt
const kapHtml = await api.checksCard({scope:"k1", scopes:api.chkScopesKapitel("k1"), local:true, id:"gw-chk-chapter-card"});
assert.match(kapHtml, /id="gw-chk-chapter-card"/, "eigene Kennung der Kapitelkarte");
assert.match(kapHtml, /<select id="chk-scope"[^>]*data-chk-local="1"/, "Auswahl wechselt nur diese Karte");
assert.match(kapHtml, /<option value="k1" selected>Kapitel 1<\/option>/, "Bereich ist dieses Kapitel");
assert.match(kapHtml, /<option value="s12">Abschnitt 1\.2<\/option>/, "die Abschnitte stehen zur Auswahl");
assert.doesNotMatch(kapHtml, /<option value="k2"/, "fremde Kapitel stehen nicht zur Auswahl");
assert.equal(vm.runInContext("S.checkScope", ctx), "book", "die Kapitelkarte lässt den Bereich der Buchansicht stehen");

// Abschnitt: keine Auswahl, Bereich fest, Zeile des Abschnitts
const secHtml = await api.checksCard({scope:"s12", scopes:[{id:"s12", label:"Abschnitt 1.2"}], fixed:true, id:"gw-chk-section-card"});
assert.doesNotMatch(secHtml, /<select/, "im Abschnitt entfällt die Auswahl");
assert.match(secHtml, /id="chk-scope-fixed"[^>]*>Abschnitt 1\.2</, "der Bereich steht als Text");
assert.match(secHtml, /<tr id="chk-row-language"/, "dieselben Prüfungen wie in der Buchansicht");
assert.equal(vm.runInContext("S.checkScope", ctx), "book", "die Abschnittskarte lässt den Bereich der Buchansicht stehen");

// Buch: wie bisher eine Auswahl ohne lokale Kennung
const buchHtml = await api.checksCard();
assert.match(buchHtml, /id="gw-chk-card"/, "die Buchkarte behält ihre Kennung");
assert.match(buchHtml, /<select id="chk-scope"[^>]*>/, "Auswahl im Buch");
assert.doesNotMatch(buchHtml, /data-chk-local/, "die Buchauswahl wechselt die Ansicht wie bisher");

// Rücksprung: aus Kapitel und Abschnitt dorthin zurück, sonst ins Buch
const setS = code => vm.runInContext(code, ctx);
setS('S.view = "chapter"; S.chap = 0;');
assert.deepEqual(Array.from(api.chkZurueck()), ["chapter", 0], "Kapitel bleibt Kapitel");
setS('S.view = "section"; S.sec = {id:"s12"};');
assert.deepEqual(Array.from(api.chkZurueck()), ["section", "s12"], "Abschnitt bleibt Abschnitt");
setS('S.view = "project"; S.sec = null;');
assert.equal(api.chkZurueck(), null, "aus dem Buch wie bisher");

/* ---------- Einbau in Kapitel und Abschnitt ---------- */
const srcK = read("kapitel-breit-web.js"), srcA = read("abschnitt-breit-web.js"), srcS = read("../shared/s06-darstellung.js");
const srcKi = read("ki-web.js"), css = read("buch-breit.css");

assert.match(srcK, /function kapitelChecksApply/, "Kapitelansicht setzt das Akkordeon ein");
assert.match(srcK, /querySelector\("#gw-kapitel"\)/, "Einbauort ist die Kapitelkarte");
assert.match(srcK, /querySelector\("\[data-gw-head\]"\)/, "unter dem Kopf");
assert.match(srcK, /key: "gw\.chapter\.checks"/, "auf/zu getrennt fürs Kapitel");
assert.match(srcK, /name === "kapitelansicht"[\s\S]*kapitelChecksApply\(root\)/, "läuft nach dem Zeichnen der Kapitelansicht");
assert.match(srcA, /function abschnittChecksApply/, "Abschnittsansicht setzt das Akkordeon ein");
assert.match(srcA, /querySelector\("#gw-abschnitt"\)/, "Einbauort ist die Abschnittskarte");
assert.match(srcA, /querySelector\("#gw-ms"\)[\s\S]*pruefungenEinsetzen\(box, holder, ziel, true\)/, "vor dem Text");
assert.match(srcA, /key: "gw\.section\.checks"/, "auf/zu getrennt für den Abschnitt");
assert.match(srcA, /fixed: true/, "im Abschnitt ohne Auswahl");
assert.match(srcA, /name === "abschnitt-bearbeiten"[\s\S]*abschnittChecksApply\(root\)/, "läuft nach dem Zeichnen der Abschnittsansicht");
assert.match(srcA, /Ungespeicherte Änderungen: Eine Prüfung liest den gespeicherten Stand\./, "Hinweis auf ungespeicherten Text");
assert.match(srcA, /ms\.addEventListener\("input"/, "der Hinweis erscheint beim Ändern");

// Eine Karte, kein zweiter Bau: die Ansichtsdateien erzeugen keine eigene Prüfungstabelle
assert.doesNotMatch(srcK, /chk-table/, "kein zweiter Bau der Tabelle im Kapitel");
assert.doesNotMatch(srcA, /chk-table/, "kein zweiter Bau der Tabelle im Abschnitt");
assert.match(srcA, /checksCard\(opt\)/, "die Karte kommt aus checksCard()");
assert.match(srcA, /bookChecksAcc\(karte, \{key: opt\.key/, "dasselbe Akkordeon wie im Buch");

// Klick auf ein Prüf-Tag bleibt in der Ansicht
assert.match(srcS, /GW_PORTS\.checkTags && GW_PORTS\.checkTags\(scope, kind\)/, "Prüf-Tag fragt zuerst die Ansicht");
assert.match(srcA, /GW_PORTS\.checkTags = \(scope, kind\) =>/, "Kapitel und Abschnitt beantworten den Klick");
assert.match(srcA, /document\.getElementById\("gw-chk-chapter"\) \|\| document\.getElementById\("gw-chk-section"\)/, "beide Einbauorte");
assert.match(srcS, /zurueck \? show\(zurueck\[0\], zurueck\[1\]\) : show\("project"\)/, "Einreihen springt dorthin zurück, wo man war");

// KI-Aktionen springen nicht mehr ins Buch, wenn die Karte da ist
assert.match(srcKi, /const hier = !!\(doc && doc\.getElementById && doc\.getElementById\("gw-ki-body"\)\)/, "KI-Aktionen erkennen ihren Platz");
assert.match(srcKi, /if \(!hier && S\.view !== "project"\)/, "nur ohne Platz wird die Buchansicht geöffnet");
assert.match(srcKi, /name !== "kapitelansicht" && name !== "abschnitt-bearbeiten"/, "KI-Aktionen werden auch dort verdrahtet");

// Akkordeon-Aussehen gilt für alle drei Ansichten, auch am Handy (außerhalb der 1400-px-Regel)
const breit = css.slice(css.indexOf("@media (min-width:1400px)"));
assert.match(css, /\.gw-bw-checkacc,\.gw-chk-acc\{margin:0\}/, "gemeinsames Akkordeon-Aussehen");
assert.match(css, /\.gw-chk-acc>summary\{display:flex/, "Kapitel und Abschnitt gestalten die Zusammenfassung");
assert.doesNotMatch(breit, /\.gw-chk-acc>summary/, "nicht erst ab 1400 px");

/* ---------- Einbauort: unter dem Kopf bzw. vor dem Text ---------- */
const ctx2 = {GW_PORTS:{}, S:{}, store:{get(){ return ""; }, set(){}}, esc:String, console,
  document:{createElement(){ return {appendChild(){}, setAttribute(){}, addEventListener(){}}; }}};
vm.createContext(ctx2);
vm.runInContext([read("spaltengeruest-web.js"), read("abschnitt-breit-web.js"), "\nthis.api = {pruefungenEinsetzen};"].join("\n"), ctx2);
const platz = [];
const ziel = {after:() => platz.push("danach"), before:() => platz.push("davor")};
const box = {insertBefore:() => platz.push("anfang")};
ctx2.api.pruefungenEinsetzen(box, {}, ziel, false);
assert.deepEqual(platz, ["danach"], "Kapitel: unter dem Kopf");
platz.length = 0;
ctx2.api.pruefungenEinsetzen(box, {}, ziel, true);
assert.deepEqual(platz, ["davor"], "Abschnitt: vor dem Text");
platz.length = 0;
ctx2.api.pruefungenEinsetzen(box, {}, null, true);
assert.deepEqual(platz, ["anfang"], "ohne Ziel an den Anfang der Karte");

/* ---------- ohne Prüf-Karte (s04/s06 fehlen) bricht die Ansicht nicht ---------- */
const ctx3 = {GW_PORTS:{}, S:{}, store:{get(){ return ""; }, set(){}}, esc:String, console,
  document:{createElement(){ return {appendChild(){}, setAttribute(){}, addEventListener(){}}; }}};
vm.createContext(ctx3);
vm.runInContext([read("spaltengeruest-web.js"), read("abschnitt-breit-web.js"), read("kapitel-breit-web.js"),
  "\nthis.api = {abschnittChecksApply, kapitelChecksApply};"].join("\n"), ctx3);
const leer = {querySelector(){ return {dataset:{sectionId:"s12", chapterId:"k1"}, querySelector(){ return null; }}; }};
assert.equal(ctx3.api.abschnittChecksApply(leer), false, "ohne Prüf-Karte kein Einsatz im Abschnitt");
assert.equal(ctx3.api.kapitelChecksApply(leer), false, "ohne Prüf-Karte kein Einsatz im Kapitel");

/* ---------- ungespeicherter Text im Abschnitt bleibt über Bericht und Lauf stehen ---------- */
const klicks = [];
const ms = {value:"Neuer Text", dispatchEvent(){ klicks.push("input"); }};
const knoten = {tag:"ansicht"};
const app = {firstElementChild:knoten, innerHTML:"", appendChild(){}};
const ctx4 = {GW_PORTS:{}, console, esc:String, Event:function(t){ this.type = t; },
  document:{getElementById:id => id === "gw-ms" ? ms : id === "app" ? app : null,
    addEventListener:(t, h) => { if (t === "click") ctx4.klick = h; }},
  S:{view:"section", sec:{id:"s12"}}, crumbs(){}, window:{scrollTo(){}}};
vm.createContext(ctx4);
vm.runInContext([read("../shared/s01-kern.js"), read("../shared/s06-darstellung.js"),
  "\nS.view = \"section\"; S.sec = {id:\"s12\"};\nthis.api = {secKeepSet, secKeepTake, secDraftSet, secDraftTake};"].join("\n"), ctx4);

// Bericht öffnen: die Ansicht wird gemerkt und beim Zurück wieder eingesetzt
ctx4.api.secKeepSet();
assert.equal(ctx4.api.secKeepTake("s11"), null, "anderer Abschnitt bekommt die gemerkte Ansicht nicht");
ctx4.api.secKeepSet();
assert.equal(ctx4.api.secKeepTake("s12"), knoten, "derselbe Abschnitt bekommt seine Ansicht zurück");
assert.equal(ctx4.api.secKeepTake("s12"), null, "die Ansicht wird nur einmal zurückgegeben");

// Lauf starten: nur der Text wird gemerkt und nach dem Neuzeichnen zurückgeholt
const knopf = (data) => ({dataset:data, hasAttribute:n => n in data, closest:() => ({dataset:data, hasAttribute:n => n in data})});
ctx4.klick({target:{closest:() => knopf({act:"run"})}});
assert.equal(ctx4.api.secDraftTake("s12"), "Neuer Text", "Text nach „Prüfung starten“ gemerkt");
assert.equal(ctx4.api.secDraftTake("s12"), null, "der gemerkte Text wird nur einmal genutzt");
ctx4.klick({target:{closest:() => knopf({a:"analysis.queue"})}});
assert.equal(ctx4.api.secDraftTake("s12"), "Neuer Text", "Text nach dem Einreihen gemerkt");
ctx4.klick({target:{closest:() => knopf({act:"save"})}});
assert.equal(ctx4.api.secDraftTake("s12"), null, "Speichern verwirft den gemerkten Text");
ctx4.klick({target:{closest:() => knopf({"data-report":"editorial/x.md"})}});
assert.equal(ctx4.api.secDraftTake("s12"), null, "Bericht merkt die Ansicht, nicht den Text");
assert.equal(ctx4.api.secKeepTake("s12"), knoten, "Bericht merkt die Ansicht des Abschnitts");

console.log("pruefungen-akkordeon.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
