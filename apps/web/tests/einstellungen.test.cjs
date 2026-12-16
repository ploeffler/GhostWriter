// Einstellungen als Akkordeon (#1057). Aufruf: node apps/web/tests/einstellungen.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const mem = {}, app = {innerHTML:""}, listeners = {}, vars = {};
const ctx = {
  S:{view:"connect"}, esc:s => String(s), $:id => id === "app" ? app : null,
  store:{get:k => k in mem ? mem[k] : null, set:(k, v) => { mem[k] = v; }},
  crumbs(){}, busy(){}, msgBox:() => "", errList:() => [], token:() => "t",
  setConn:async() => ({login:"p", repo:"o/r", perms:{pull:true, push:true}, rate:null, expires:""}),
  setDevice:async() => ({storageUsed:1048576, storageQuota:10485760, persisted:true}),
  setStore:async() => ({unsaved:0, bytes:0, hull:0}),
  fetch:async() => ({json:async() => ({functions:[]})}),
  ansData:async() => ({state:"ok", on:false}), ansCard:() => '<section class="card">Antworten</section>',
  verText:() => ({warn:false, text:"App 1.0"}), VER:{ver:null, repo:""}, APP_VERSION:"1.0",
  RUN:{repoMsg:null, focus:null}, runRepoForms:(open, only) => `<section class="card">Repo ${only || "all"}</section>`,
  errBrowser:() => "X · Y", NET:{online:true, github:true}, location:{origin:"https://x"},
  window:{scrollTo(){}}, document:{addEventListener:(n, f) => { listeners[n] = f; }, getElementById:() => null, documentElement:{style:{setProperty:(k, v) => { vars[k] = v; }}}},
  GW_PORTS:{}
};
const A = harness.settings(ctx, "SET_GROUPS, setOpenParse, setOpenJoin, setStatus, setAcc, settingsView, SET_OPEN_KEY, setColumnsCard, setColumnsOn, setColumnsToggle, setMarginCard, setMarginOn, setMarginToggle");
// Die Datei definiert setConn/setDevice/setStore selbst; für die Ansicht ersetzen.
ctx.setConn = async () => ({login:"p", repo:"o/r", perms:{pull:true, push:true}, rate:null, expires:""});
ctx.setDevice = async () => ({storageUsed:1048576, storageQuota:10485760, persisted:true});
ctx.setStore = async () => ({unsaved:0, bytes:0, hull:0});
const base = {conn:{login:"p", repo:"o/r", perms:{pull:true, push:true}, expires:""}, st:{unsaved:0, storageUsed:1048576}, errs:[], ans:{state:"ok", on:false}, ver:{warn:false, text:"App 1.0"}};

// Reihenfolge nach Zweck
assert.deepEqual([...A.SET_GROUPS].map(g => g.key), ["konto", "aktualisieren", "antworten", "ki", "geraet", "fachleute", "fehler"]);
assert.equal(A.SET_GROUPS.find(g => g.key === "antworten").title, "Darstellung und Antworten");
// Zustand der offenen Gruppen: lesen, schreiben in fester Reihenfolge
assert.deepEqual([...A.setOpenParse("konto, fehler")], ["konto", "fehler"]);
assert.deepEqual([...A.setOpenParse(null)], []);
assert.equal(A.setOpenJoin(new Set(["fehler", "konto"])), "konto,fehler");
// Kurzstatus je Gruppe
assert.equal(A.setStatus(base).konto.state, "ok");
assert.match(A.setStatus(base).konto.text, /angemeldet als p · Lesen, Schreiben/);
const soon = {...base, conn:{...base.conn, expires:new Date(Date.now() + 3 * 86400000).toISOString()}};
assert.equal(A.setStatus(soon).konto.state, "warn");
assert.match(A.setStatus(soon).konto.text, /Token läuft am/);
assert.equal(A.setStatus({...base, st:{unsaved:2, storageUsed:0}}).geraet.state, "warn");
assert.match(A.setStatus({...base, st:{unsaved:2, storageUsed:0}}).geraet.text, /2 nicht hochgeladen/);
assert.equal(A.setStatus({...base, errs:[{fp:"a"}, {fp:"b"}]}).fehler.state, "err");
assert.equal(A.setStatus({...base, ans:{state:"ok", on:true}}).antworten.text, "Kurz und klar: an");
assert.equal(A.setStatus({...base, ans:{state:"none"}}).antworten.state, "none");
assert.equal(A.setStatus({...base, ver:{warn:true, text:""}}).aktualisieren.state, "warn");
// „Seitenspalten ausblenden“ (#1308): Schalter je Gerät, alter Knopf über dem Manuskript entfällt
assert.match(A.setColumnsCard(), /<b>Seitenspalten ausblenden<\/b>/);
assert.match(A.setColumnsCard(), /data-act="set-columns-off"/);
assert.equal(/data-act="set-columns-off" checked/.test(A.setColumnsCard()), false, "ohne gespeicherten Zustand aus");
mem["gw.wide.text"] = "1";
assert.equal(A.setColumnsOn(), true);
assert.match(A.setColumnsCard(), /data-act="set-columns-off" checked/);
const page = {cls:new Set(), classList:{toggle(c, on){ on ? page.cls.add(c) : page.cls.delete(c); }}};
ctx.document.querySelectorAll = () => [page];
assert.equal(A.setColumnsToggle(false), false);
assert.equal(mem["gw.wide.text"], "", "aus wird gemerkt");
assert.equal(page.cls.has("gw-texton"), false);
assert.equal(A.setColumnsToggle(true), true);
assert.equal(mem["gw.wide.text"], "1", "an wird gemerkt");
assert.equal(page.cls.has("gw-texton"), true, "gilt sofort für die offene Seite");
delete ctx.document.querySelectorAll; mem["gw.wide.text"] = "";
// Äußerer Abstand des Buchinhalts (#1383): Schieberegler, beide Seiten gleich, mindestens 15 px, je Gerät, sofort an der Wurzel
assert.match(A.setMarginCard(), /<b>Abstand zum Fensterrand<\/b>/);
assert.match(A.setMarginCard(), /<input type="range" id="setmargin" data-act="set-margin" min="15" max="240" step="1" value="24"/, "Schieberegler ab 15 px, Vorgabe 24 px");
assert.match(A.setMarginCard(), /Gilt für Buch, Abschnitt und Einstellungen/);
assert.equal(vars["--gw-margin"], "24px", "beim Laden gilt die Vorgabe an der Wurzel");
assert.equal(A.setMarginOn(), 24);
mem["gw.wide.margin"] = "48";
assert.equal(A.setMarginOn(), 48, "alter Gerätewert wird weiter gelesen");
mem["gw.wide.margin"] = "0";
assert.equal(A.setMarginOn(), 15, "gespeicherte 0 px werden auf 15 px angehoben");
delete mem["gw.wide.margin"];
mem["gw.margin"] = "100";
assert.equal(A.setMarginOn(), 100);
assert.match(A.setMarginCard(), /value="100"/);
mem["gw.margin"] = "999";
assert.equal(A.setMarginOn(), 240, "zu große Werte enden am oberen Anschlag");
mem["gw.margin"] = "abc";
assert.equal(A.setMarginOn(), 24, "unbekannter Wert fällt auf die Vorgabe zurück");
assert.equal(A.setMarginToggle("0"), 15, "0 px ist nicht mehr erlaubt");
assert.equal(mem["gw.margin"], "15", "gewählter Rand wird gemerkt");
assert.equal(vars["--gw-margin"], "15px", "gilt sofort für alle Ansichten");
assert.equal(A.setMarginToggle("77"), 77);
assert.equal(vars["--gw-margin"], "77px");
delete mem["gw.margin"];
// Kopfzeile: Kurzstatus, Symbol, Zustandsklasse
const acc = A.setAcc({key:"fehler", icon:"ti-alert-triangle", title:"Fehlermeldungen", state:"err", text:"3 gemerkt", body:"<p>x</p>"}, true);
assert.match(acc, /<details class="gw-acc set-acc" id="set-fehler" data-set="fehler" open>/);
assert.match(acc, /<span class="set-st err"><span class="set-dot"><\/span>3 gemerkt<\/span>/);
assert.match(acc, /<i class="ti ti-alert-triangle set-ic" aria-hidden="true"><\/i>/);
// Gruppen-Symbole kommen aus dem geprüften App-Satz, nicht als Emoji
const iconCss = harness.read("vendor/icons.css");
for (const g of A.SET_GROUPS){
  assert.match(g.icon, /^ti-[a-z0-9-]+$/);
  assert.match(iconCss, new RegExp("\\." + g.icon + "\\{"));
}

(async () => {
  ctx.S.owner = "o"; ctx.S.repo = "r";
  // alle Gruppen erscheinen, nichts klappt ohne Handlungsbedarf auf
  await A.settingsView();
  assert.match(app.innerHTML, /data-act="set-columns-off"/, "der Schalter steht in den Einstellungen");
  assert.match(app.innerHTML, /Seitenspalten ausblenden/);
  const keys = [...app.innerHTML.matchAll(/data-set="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(keys, ["konto", "aktualisieren", "antworten", "ki", "geraet", "fachleute", "fehler"]);
  assert.doesNotMatch(app.innerHTML, /id="set-plugins"/, "Plugins haben auf der App-Seite keine Gruppe mehr");
  assert.match(app.innerHTML, /Repo backup/, "Gesamtsicherung steht bei Konto und Repository");
  assert.match(app.innerHTML, /Repo update/, "Bibliothek aktualisieren steht bei Aktualisieren");
  assert.doesNotMatch(app.innerHTML, /id="ki-key-anthropic"/, "Anbieter-Schlüssel stehen nicht mehr auf der App-Seite");
  assert.equal((app.innerHTML.match(/Speicher auf diesem Gerät/g) || []).length, 1, "Speicher steht nur einmal");
  assert.equal((app.innerHTML.match(/Modell auf diesem Gerät/g) || []).length, 1, "Modell steht nur einmal");
  assert.match(app.innerHTML, /Sitzung beobachten/, "Sitzung beobachten bleibt erreichbar");
  assert.match(app.innerHTML, /id="set-antworten"[\s\S]*data-act="set-editor"/, "Editor-Auswahl steht in Darstellung und Antworten");
  assert.match(app.innerHTML, /id="set-geraet"[\s\S]*Modell auf diesem Gerät/, "Modell steht bei Dieses Gerät");
  assert.match(app.innerHTML, /id="set-fachleute"[\s\S]*Sitzung beobachten/, "Sitzung beobachten steht bei Für Fachleute");
  // #1382: keine buchbezogenen Felder in den allgemeinen Einstellungen, nur der Weg in die Bucheinstellungen
  ctx.S.book = {branch:"buch/a", title:"Test"};
  ctx.S.cfg = {ai_providers:{default:{provider:"anthropic", model:"claude-x"}}, cloud_consent:false};
  await A.settingsView();
  assert.equal(/id="ki-prov"/.test(app.innerHTML), false, "kein Anbieterfeld des Buchs");
  assert.equal(/id="ki-model"/.test(app.innerHTML), false, "kein Modellfeld des Buchs");
  assert.equal(/data-act="set-ki-prov-save"/.test(app.innerHTML), false, "kein Speicherknopf für den Buchwert");
  assert.equal(/data-act="set-oh-book-optout"/.test(app.innerHTML), false, "kein Widerspruchs-Schalter des Buchs");
  assert.equal(/<input type="checkbox"[^>]*widerspricht/.test(app.innerHTML), false, "Widerspruch nicht als Feld");
  assert.match(app.innerHTML, /data-act="ps-open-provider"/, "Weg zu „Modellanbieter (Buch)“");
  assert.match(app.innerHTML, /data-act="ps-open-consent"/, "Weg zu „Cloud-Übertragung (Buch)“");
  assert.match(app.innerHTML, /Dieses Buch widerspricht der Cloud-Übertragung, für das offene Buch startet nichts/, "Zustand des Buchs wird genannt");
  delete ctx.S.book; delete ctx.S.cfg;
  assert.equal((app.innerHTML.match(/ open>/g) || []).length, 0);
  // gemerkter Zustand gilt
  mem["gw.set.open"] = "fehler";
  await A.settingsView();
  assert.match(app.innerHTML, /id="set-fehler"[^>]* open>/);
  assert.doesNotMatch(app.innerHTML, /id="set-konto"[^>]* open>/);
  // Sprung in eine Gruppe klappt sie auf und merkt sie
  await A.settingsView("geraet");
  assert.match(app.innerHTML, /id="set-geraet"[^>]* open>/);
  assert.match(mem["gw.set.open"], /geraet/);
  // Handlungsbedarf klappt beim ersten Besuch von selbst auf
  delete mem["gw.set.open"];
  ctx.setStore = async () => ({unsaved:1, bytes:10, hull:0});
  await A.settingsView();
  assert.match(app.innerHTML, /id="set-geraet"[^>]* open>/);
  // Auf- und Zuklappen wird gemerkt
  listeners.toggle({target:{classList:{contains:c => c === "set-acc"}, dataset:{set:"konto"}, open:true}});
  assert.match(mem["gw.set.open"], /konto/);
  listeners.toggle({target:{classList:{contains:c => c === "set-acc"}, dataset:{set:"konto"}, open:false}});
  assert.doesNotMatch(mem["gw.set.open"], /konto/);
  console.log("einstellungen.test.cjs: ok");
})();
