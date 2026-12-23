// Breite Abschnittsseite (#756 B1, Q90) und Buchansicht (#1300): Blockfolge des Widgets „abschnitt-bearbeiten“, Erkennung der Blöcke und breite Buchansicht.
// Aufruf: node apps/web/tests/abschnitt-breit.test.cjs. Ändert ghostwriter-ui die Blockfolge, bricht dieser Test (die Seite fällt dann einspaltig zurück).
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const css = ["web.css","kopfzeile.css","lampen.css","konten.css","einstellungen.css","regal.css","abschnitt.css","kapitel.css","buch.css","figuren.css","laeufe.css","dialoge.css","spaltengeruest.css","kapitel-tags.css","figur-kopf.css","figur-breit.css","beziehungen.css","figuren-chips.css","buch-chronologie.css","sandbox-wach.css","gespraeche-aufraeumen.css","fortschritt.css"].map(read).join("\n");
// Vorlage aus der Laufzeit holen (ein JS-Zeichenfolgenliteral)
// #1308: kein „Nur Text“-Knopf mehr über dem Manuskript; der Zustand kommt aus den Einstellungen
const breitSrc = read("spaltengeruest-web.js") + "\n" + read("abschnitt-breit-web.js");
assert.equal(/data-wtext|Nur Text/.test(breitSrc), false, "kein Nur-Text-Knopf auf der Abschnittsseite");
assert.match(breitSrc, /gw-texton", store\.get\("gw\.wide\.text"\) === "1"/, "beim Aufbau aus dem gemerkten Zustand");
assert.equal(/\.gw-textbar/.test(css), false, "keine Leiste über dem Text mehr");
// #1306: Seite nutzt den Platz abzüglich des gewählten Rands; Griff sichtbar; zu breite Altwerte fallen zurück
// #1383: äußerer Abstand an der Wurzel, beide Seiten gleich, mindestens 15 px; Lesebreite 48rem entfällt
assert.match(css, /:root\{--gw-margin:var\(--space-24\)\}/, "Rand-Vorgabe steht an der Wurzel");
assert.match(css, /\.one\{max-width:none;padding-inline:var\(--gw-margin,var\(--space-24\)\)\}/, "Inhaltsblock ohne Deckel, Rand auf beiden Seiten");
assert.match(css, /main:has\(>\.one\)\{max-width:none;padding-inline:var\(--space-0\)\}/, "main gibt Deckel und Querrand ab, wenn .one darin liegt (#1426)");
// #1445: Skala an einer Stelle; die Randlogik und die Kapitelzeile nutzen sie
assert.match(css, /--space-0:0px/, "Abstand 0 als Token");
assert.match(css, /--space-24:24px/, "Abstand 24 als Token");
assert.match(css, /--gw-chapter-title-grow:12ch/, "Kapitelwachstum als Token");
assert.match(css, /--gw-chapter-title-min:8ch/, "Kapitelminimum als Token");
// #1431: kein fest geschriebener Anbietername im Markup der Chats
for (const f of ["abschnitt-breit-web.js", "figuren-chat-web.js"]) assert.equal(/>\s*OpenHands\s*</.test(read(f)) || /Nachricht an OpenHands/.test(read(f)), false, "kein Anbieter-Literal in " + f);
assert.match(css, /\.gw-ch \.gw-r>span:nth-child\(2\)\{flex:1 1 var\(--gw-chapter-title-grow\)!important;min-width:var\(--gw-chapter-title-min\)!important;overflow-wrap:break-word!important\}/, "Kapiteltitel bleibt lesbar (#1429)");
assert.equal(/max-width:48rem/.test(css), false, "Lesebreite 48rem entfällt");
assert.match(css, /\.gw-sep::after\{content:"⋯"/, "sichtbarer Griff am Trenner");
assert.match(css, /\.gw-sep:hover::after/, "Griff hebt sich beim Überfahren hervor");
assert.match(breitSrc, /function wideMargin\(\)/, "Rand kommt je Gerät aus dem Speicher");
assert.equal(/setProperty\("--gw-margin"/.test(breitSrc), false, "der Buchaufbau setzt den Rand nicht selbst (#1383)");
assert.match(breitSrc, /WIDE_MARGIN_MIN = 15/, "mindestens 15 px");
assert.match(breitSrc, /Spalten lassen sich ziehen\./, "einmaliger Hinweis auf das Ziehen");
const lite = read("vendor/gw-lite.js"), m = /\["abschnitt-bearbeiten"\]\s*=\s*\{html:("(?:[^"\\]|\\.)*")/.exec(lite);
assert.ok(m, "Vorlage abschnitt-bearbeiten nicht in vendor/gw-lite.js gefunden");
const html = JSON.parse(m[1]), at = s => { const i = html.indexOf(s); assert.ok(i >= 0, "fehlt im Widget: " + s); return i; };
// Blockfolge: Ziel → Marker → Prüfungen → Hinweise → Figuren → Manuskript → Faktenprüfung/Freigaben → Steuerung → Speichern, alle in .gw-lockable
const folge = ['class="gw-lockable"', 'id="gw-goal"', 'data-gw-if="MARKERS"', 'data-gw-if="CHECKS_JSON"', 'data-gw-if="HINTS"', 'data-gw-if="CHARACTERS_ENABLED"', 'id="gw-ms"', 'id="gw-fc"', 'data-task="Recherche"', 'id="gw-save"'].map(at);
assert.deepEqual(folge.slice().sort((a, b) => a - b), folge, "Blockfolge des Widgets hat sich geändert: apps/web/abschnitt-breit-web.js und WIDE_ORDER anpassen");
for (const s of ['id="gw-abschnitt"', 'id="gw-chars"', 'data-gw-checks=', 'class="gw-mk gw-mk-', 'id="gw-lock"', 'ti-text-spellcheck']) at(s);
assert.equal((html.match(/class="gw-lockable"/g) || []).length, 1, "genau eine .gw-lockable erwartet");
// der Block der Hinweise zählt seine Zeilen über .ti-text-spellcheck, der Block der Figuren über #gw-chars label
assert.match(html, /id="gw-chars">\s*\{\{#ALL_CHARACTERS\}\}\s*<label/);

// Erkennung mit einfachen Knoten
const ctx = {GW_PORTS:{}, S:{}, store:{get(){ return ""; }, set(){}}, esc:String, document:{}, window:{}, console};
vm.createContext(ctx); vm.runInContext(read("spaltengeruest-web.js") + "\n" + read("abschnitt-breit-web.js") + "\nthis.api = {wideRole, wideClassify, wideNavData, wideDot, WIDE_ORDER, widePara, wideClip, wideChronRows, wideChatContext, wideChatPrompt, wideChatProposal, wideChatClip, wideFit, wideMargin, bookWideRows, BOOK_TABS, bookFigureInitials, bookFigureAvatar};", ctx);
const node = (sels, attr) => ({getAttribute: a => a === "data-gw-if" ? (attr || null) : null, querySelector: s => sels.includes(s) ? {} : null});
const R = {goal:node(["#gw-goal"]), marker:node([], "MARKERS"), markerOhneAttr:node([".gw-mk"]), checks:node([], "CHECKS_JSON"), checksInhalt:node(["[data-gw-checks]"]), hints:node([], "HINTS"), chars:node([], "CHARACTERS_ENABLED"), charsInhalt:node(["#gw-chars"]),
  ms:node(["#gw-ms"]), fc:node(["#gw-fc"]), steer:node(["[data-task]"]), save:node(["#gw-save"]), fremd:node([])};
const role = k => ctx.api.wideRole(R[k]);
// Gespeicherte Breiten fallen auf die Vorgaben zurück, wenn der Text unter 560 px rutscht (#1306)
assert.equal(ctx.api.wideFit(1920 - 48, 360, 520), true, "breiter Schirm: gezogene Spalten bleiben");
assert.equal(ctx.api.wideFit(1400 - 48, 360, 520), false, "zu breite Altwerte: Textspalte zu schmal");
assert.equal(ctx.api.wideFit(1400 - 48, 250, 360), true, "Vorgabebreiten passen auch bei 1400 px");
assert.equal(ctx.api.wideMargin(), 24, "ohne Angabe 24 px");
// #1383: gespeicherte 0 px werden auf 15 px angehoben; neue Werte gelten, alte Schlüssel werden weiter gelesen
const marginStore = v => ({get(k){ return v[k] == null ? "" : String(v[k]); }, set(){}});
ctx.store = marginStore({ "gw.wide.margin": 0 });
assert.equal(ctx.api.wideMargin(), 15, "alter Wert 0 wird auf 15 px angehoben");
ctx.store = marginStore({ "gw.margin": 64 });
assert.equal(ctx.api.wideMargin(), 64, "neuer Wert gilt");
ctx.store = marginStore({ "gw.margin": 4, "gw.wide.margin": 48 });
assert.equal(ctx.api.wideMargin(), 15, "zu kleine Werte werden angehoben");
ctx.store = marginStore({ "gw.margin": "abc" });
assert.equal(ctx.api.wideMargin(), 24, "unbekannter Wert fällt auf die Vorgabe zurück");
ctx.store = marginStore({});
assert.deepEqual(["goal", "marker", "marker", "checks", "checks", "hints", "chars", "chars", "ms", "fc", "steer", "save", "other"].join(), Object.keys(R).map(role).join());
const lock = kids => ({children:kids}), full = ["goal", "marker", "checks", "hints", "chars", "ms", "fc", "steer", "save"].map(k => R[k]);
assert.equal(ctx.api.wideClassify(lock(full)).ok, true, "vollständige Folge");
assert.equal(ctx.api.wideClassify(lock([R.goal, R.ms, R.fc, R.steer, R.save])).ok, true, "optionale Blöcke dürfen fehlen");
assert.equal(ctx.api.wideClassify(lock([R.goal, R.ms, R.steer, R.save])).ok, false, "Faktenprüfung/Freigaben sind Pflicht");
assert.equal(ctx.api.wideClassify(lock([R.ms, R.goal, R.fc, R.steer, R.save])).ok, false, "vertauschte Folge");
assert.equal(ctx.api.wideClassify(lock(full.concat([R.fremd]))).ok, false, "unbekannter Block");
assert.equal(ctx.api.wideClassify(lock(full.concat([R.save]))).ok, false, "doppelter Block");
assert.equal(ctx.api.wideClassify(lock([])).ok, false, "leer");

// Daten der Abschnittsliste: Status aus der Datei, sonst aus dem Index
ctx.chapters = () => ctx.S.struct; ctx.front = t => ({status:/status: (\w+)/.exec(t || "")?.[1]}); ctx.cached = p => ctx.S.files[p] || null; ctx.S.files = {p3:{text:"status: approved"}};
vm.runInContext("S.files = this.S.files", ctx);
ctx.S.struct = [{id:"c0", title:"Null", sections:[{id:"a", title:"X", path:"p0", status:"planned"}]}, {id:"c1", title:"Eins", sections:[{id:"s1", title:"A", path:"p1", status:"approved"}, {id:"s2", title:"B", path:"p2", status:"planned"}, {id:"s3", title:"C", path:"p3", status:"writing"}, {id:"s4", title:"D", path:"p4", status:"ready_for_approval"}]}];
ctx.S.chap = 1; ctx.S.sec = ctx.S.struct[1].sections[1]; ctx.S.secFile = {text:"status: writing"};
const vmApi = vm.runInContext("({wideNavData})", Object.assign(ctx, {cached:p => ctx.S.files[p] || null})).wideNavData;
const nd = JSON.parse(JSON.stringify(vmApi()));
assert.equal(nd.chapterNo, 2); assert.equal(nd.chapterTitle, "Eins"); assert.equal(nd.total, 4);
assert.deepEqual(nd.secs.map(s => [s.no, s.status, s.current]), [["2.1", "approved", false], ["2.2", "writing", true], ["2.3", "approved", false], ["2.4", "ready_for_approval", false]], "aktueller Abschnitt: Status der geladenen Datei, andere: gelesene Datei oder Index");
assert.equal(nd.done, 2); assert.equal(nd.pct, 50); assert.equal(nd.prev.id, "s1"); assert.equal(nd.next.id, "s3");
ctx.S.sec = ctx.S.struct[1].sections[0]; ctx.S.secFile = {text:"status: approved"}; const first = JSON.parse(JSON.stringify(vmApi())); assert.equal(first.prev, null); assert.equal(first.next.id, "s2");
ctx.S.chap = null; assert.equal(vmApi(), null, "ohne Kapitel keine Liste");
assert.deepEqual(["approved", "ready_for_approval", "writing", "planned", "x"].map(ctx.api.wideDot), ["ok", "ready", "work", "plan", "plan"]);

// B2 (Q91): Nachbarabsätze und Chronologie
const P = ctx.api.widePara;
assert.equal(P("Eins.\n\nZwei.\n\nDrei.", false), "Eins."); assert.equal(P("Eins.\n\nZwei.\n\nDrei.", true), "Drei."); assert.equal(P("A\nB\n  \nC", false), "A\nB", "Absatz = bis zur Leerzeile");
assert.equal(P("", true), ""); assert.equal(P("Offen.", false), "", "leere Abschnittsdatei"); assert.equal(P("<!-- x -->\n\nText", false), "Text", "Kommentare zählen nicht"); assert.equal(P("<!-- nur -->", true), "");
assert.equal(ctx.api.wideClip("kurz", true, 50), "kurz"); assert.equal(ctx.api.wideClip("eins zwei drei vier fünf", false, 12), "eins zwei …"); assert.equal(ctx.api.wideClip("eins zwei drei vier fünf", true, 12), "… drei vier fünf".replace("… drei vier fünf", "… vier fünf"));
ctx.tlSort = (a, b) => String(a.date) < String(b.date) ? -1 : 1; ctx.tlLabel = e => String(e.date);
const rows = ctx.api.wideChronRows([{id:"a", date:"1950", what:"A", chapter:"k2", characters:["c2"]}, {id:"b", date:"1940", what:"B", chapter:"k1", characters:["c1", "cx"], place:"p1"}, {id:"c", date:"1945", what:"C", chapter:"k9", characters:["c1"]}, {id:"d", date:"1946", what:"D", chapter:"k9", characters:["c2"]}, {what:"ohne ID"}, null],
  "k1", new Set(["c1"]), new Map([["c1", "Anna"]]), new Map([["p1", "Wien"]]));
assert.deepEqual(JSON.parse(JSON.stringify(rows)).map(r => [r.id, r.label, r.people, r.place, r.here]), [["b", "1940", "Anna, cx", "Wien", true], ["c", "1945", "Anna", "", false]], "Kapitel oder Figur, nach Zeit geordnet");
assert.equal(ctx.api.wideChronRows(null, "k", new Set(), new Map(), new Map()).length, 0);

// Q244 (#1052): Chat-Kontext nur Abschnitt und Nachbarn, Vorschlag alt/neu
const C = ctx.api.wideChatContext({no:"2.2", title:"B"}, {no:"2.1", title:"A", text:"Ende A"}, {no:"2.3", title:"C", text:"Anfang C"}, "Text B");
assert.equal(C.label, "Abschnitt 2.2 „B“ und Nachbarn");
assert.match(C.text, /Abschnitt 2\.2 „B“:\nText B/); assert.match(C.text, /Ende A/); assert.match(C.text, /Anfang C/);
assert.doesNotMatch(C.text, /ganzes Buch/i);
const only = ctx.api.wideChatContext({no:"2.2", title:"B"}, null, null, "Nur B");
assert.equal(only.label, "Abschnitt 2.2 „B“"); assert.equal(only.text, "Abschnitt 2.2 „B“:\nNur B");
assert.equal(ctx.api.wideChatClip("eins zwei drei vier", 10), "eins zwei …");
const prop = ctx.api.wideChatProposal("Erklärung\n<<<ALT\nalte Stelle\nALT>>>\n<<<NEU\nneue Stelle\nNEU>>>");
assert.deepEqual(JSON.parse(JSON.stringify(prop)), {alt:"alte Stelle", neu:"neue Stelle"});
assert.equal(ctx.api.wideChatProposal("nur eine Erklärung"), null);
const prompt = ctx.api.wideChatPrompt("Kontext", "Kürzer bitte");
assert.match(prompt, /Kontext/); assert.match(prompt, /Kürzer bitte/); assert.match(prompt, /<<<ALT/); assert.match(prompt, /<<<NEU/);
// Q244: das Panel wird in der mittleren Spalte eingehängt und bietet Senden, Kontext und Vorschlag
const src = read("abschnitt-breit-web.js");
assert.match(src, /wideChat\(main, nd, byRole\.ms\)/);
assert.match(src, /data-wchat="send"/); assert.match(src, /Kontext: /); assert.match(src, /data-wchat-prop/);
// A1: Quota sperrt im Abschnitts-Chat nur die Neuanlage, nicht das Senden in bestehender Sandbox
// (#1870: dieselbe Regel steht jetzt in kann(), weil der direkte Weg ohne Sandbox sendet)
assert.match(src, /const kann = \(\) => weg\(\) === "direkt" \? true : weg\(\) === "openhands" && !!ohKey\(\) && ohConsentOk\(\) && !ohQuotaBlocksStart\(\)/);
assert.doesNotMatch(src, /const kann = .*ohQuotaBlocked\(\)/);
// #1491: Figurenreiter zeigt ein Foto (28 px, 70 % der 40 px der Gesamtliste) oder Initialen
assert.equal(ctx.api.bookFigureInitials("Anna Maria"), "AM");
assert.equal(ctx.api.bookFigureInitials("  "), "?");
assert.match(ctx.api.bookFigureAvatar({C_NAME:"Anna", C_PORTRAIT:"bild:anna.jpg"}), /<img class="gw-bw-fig-av" src="bild:anna.jpg" alt=""/);
const ohneBild = ctx.api.bookFigureAvatar({C_NAME:"Anna Maria"});
assert.match(ohneBild, /gw-bw-fig-av-ph/); assert.match(ohneBild, />AM</); assert.match(ohneBild, /aria-hidden="true"/);
assert.match(src, /\$\{bookFigureAvatar\(r\)\}/);
assert.match(read("buch-breit.css"), /\.gw-bw-fig-av\{width:28px;height:28px/);
assert.doesNotMatch(src, /send\.disabled = .*ohQuotaBlocked\(\)/);
assert.match(src, /bestehende Sandbox wird weiter genutzt/);
// #1300: breite Buchansicht mit Kapiteln/Abschnitten links und Reitern rechts
const bwCss = read("buch.css");
assert.match(bwCss, /#gw-frame\.gw-book-wide\{display:grid!important;grid-template-columns:var\(--gw-list,250px\) 10px minmax\(0,1fr\) 10px var\(--gw-side,360px\)/);
assert.match(bwCss, /#gw-frame\.gw-book-wide>\.gw-bw-left\{grid-column:1/);
assert.match(bwCss, /#gw-frame\.gw-book-wide>\.gw-bw-right\{grid-column:5/);
assert.match(bwCss, /#gw-frame\.gw-book-wide\.gw-texton\{grid-template-columns:minmax\(0,1fr\)\}/);
assert.match(bwCss, /#gw-frame\.gw-book-wide\.gw-side-off\{grid-template-columns:var\(--gw-list,250px\) 10px minmax\(0,1fr\) 10px 48px\}/);
assert.doesNotMatch(bwCss, /\.gw-bw-secs[ {,]/, "CSS-Reste der Abschnittsliste sind weg (#1490)");
assert.match(breitSrc, /name === "projektuebersicht"[\s\S]*bookWideApply\(root\)/, "Projektübersicht wird breit aufgebaut");
assert.match(breitSrc, /ifv === "CHAPTERS"[\s\S]*left/, "Kapitel kommen in die linke Spalte");
assert.match(breitSrc, /bookTabs\(frame, right\)/, "rechte Spalte bekommt Reiter");
assert.doesNotMatch(breitSrc, /bookAttachSections|bookSectionList/, "keine Abschnittsliste in der Mitte (#1490)");
assert.doesNotMatch(breitSrc, /gw-bw-secs/, "keine Reste der Abschnittsliste im Aufbau");
assert.match(breitSrc, /dataset\.bsec = s\.id/, "Abschnittsknöpfe stehen in der Sitemap");
assert.match(breitSrc, /dataset\.btab/, "Reiterknöpfe rechts");
assert.match(breitSrc, /dataset\.bfold/, "Reiterspalte lässt sich einklappen");
// #1497: Einklappknopf als Seitenleisten-Symbol, sichtbar und ganz rechts; Zustand und Tooltip bleiben
assert.doesNotMatch(breitSrc, /ti-arrow-right/, "kein Pfeil mehr am Reiterende (#1497)");
assert.match(breitSrc, /button\.title = l; button\.setAttribute\("aria-label", l\); button\.setAttribute\("aria-expanded", String\(!off\)\)/, "Knopf nennt Tooltip, Beschriftung und Zustand");
assert.match(breitSrc, /store\.set\("gw\.wide\.sideoff"/, "Zustand der Reiterspalte bleibt gespeichert");
assert.match(css, /\.gw-fold\{[^}]*margin-left:auto/, "Knopf steht ganz rechts in der Reiterzeile");
assert.match(css, /\.gw-fold\{[^}]*border:\.5px solid var\(--border-strong\)/, "Knopf ist sichtbar umrandet");
assert.match(css, /\.gw-fold::before\{content:""/, "Seitenleisten-Symbol wird gezeichnet");
assert.match(css, /\.gw-fold\[aria-expanded=true\]::before\{background:linear-gradient\(to left/, "offene Leiste ist im Symbol gefüllt");
assert.match(css, /\.gw-fold-row\{display:flex;justify-content:flex-end/, "Knopf steht in eigener Zeile am rechten Rand");
assert.match(css, /\.gw-side-off \.gw-fold-row\{justify-content:center\}/, "eingeklappt steht der Knopf mittig oben im Eck");
assert.match(breitSrc, /side\.appendChild\(foldRow\(fold\)\)/, "Abschnittsseite baut die Knopfzeile über den Reitern");
assert.match(breitSrc, /BOOK_WIDE\.foldRow = foldRow\(fold\)/, "Buchansicht baut die Knopfzeile über den Reitern");
assert.match(breitSrc, /bookSep\(frame, left, right, "list"/, "Trenngriff links");
assert.match(breitSrc, /bookSep\(frame, left, right, "side"/, "Trenngriff rechts");
assert.match(breitSrc, /one\.classList\.add\("one-wide"\)/, "Buchseite nutzt die volle Breite");
assert.deepEqual(JSON.parse(JSON.stringify(ctx.api.BOOK_TABS.map(t => t[1]))), ["Chronologie", "Figuren", "Warteschlange", "Rückgaben", "Stil", "Verlauf"]);
// #1492: Info-Bereich entfällt; Ziel und Freigaben stehen neben dem Text, Prüfungen und Warnungen im Reiter Hinweise
assert.equal(/wideInfo|bookSources|gw-info/.test(src), false, "Info-Bereich ist entfernt");
assert.match(src, /const WIDE_TABS = \[\["hints", "Hinweise", \["checks", "marker", "hints"\]\], \["chars", "Figuren & Orte", \["chars"\]\]\]/);
assert.match(src, /const WIDE_MAIN = \["goal", "ms", "fc", "steer", "save"\]/);
// Kapitel/Abschnitte: Status aus der Datei, sonst aus dem Index; Fortschritt je Kapitel
ctx.S.struct = [{id:"c1", title:"Eins", sections:[{id:"a", title:"A", path:"pa", status:"planned"}, {id:"b", title:"B", path:"pb", status:"writing"}, {id:"c", title:"C", path:"pc", status:"approved"}]}];
ctx.cached = p => ({pa:{text:"status: approved"}, pb:{text:"status: ready_for_approval"}}[p] || null);
ctx.front = t => ({status:/status: (\w+)/.exec(t || "")?.[1]});
const bw = JSON.parse(JSON.stringify(ctx.api.bookWideRows()));
assert.equal(bw.length, 1); assert.equal(bw[0].no, 1); assert.equal(bw[0].done, 2); assert.equal(bw[0].pct, 67);
assert.deepEqual(bw[0].secs.map(x => [x.no, x.status]), [["1.1", "approved"], ["1.2", "ready_for_approval"], ["1.3", "approved"]], "Dateistatus vor Index");
// #1577: Überschrift „Gliederung“ oben in der linken Spalte, in Buch-, Kapitel- und Abschnittsansicht gleich, sticky
assert.match(breitSrc, /class="gw-side-h gw-side-head">Gliederung</, "Abschnittsansicht setzt die Überschrift");
assert.match(breitSrc, /bookSitemap\(left, rows, matter\); gwSideHead\(left\)/, "Buchansicht setzt die Überschrift");
const kapSrc = read("kapitel-breit-web.js");
assert.match(kapSrc, /bookSitemap\(left, bookWideRows\(\), \[\]\); gwSideHead\(left\)/, "Kapitelansicht setzt die Überschrift");
const spalt = read("spaltengeruest-web.js");
assert.match(spalt, /function gwSideHead\(left\)/, "Helfer für die Überschrift");
assert.match(spalt, /className = "gw-side-h gw-side-head"/, "eine gemeinsame Überschrift für alle Ansichten");
assert.match(read("spaltengeruest.css"), /\.gw-side-head\{position:sticky;top:0/, "Überschrift bleibt beim Scrollen oben stehen");
console.log("abschnitt-breit.test.cjs: ok");
