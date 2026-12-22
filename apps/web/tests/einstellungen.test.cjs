// Einstellungen als acht Reiter (#1582, Q396). Aufruf: node apps/web/tests/einstellungen.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const mem = {}, app = {innerHTML:""}, listeners = {}, vars = {};
const ctx = {
  S:{view:"connect"}, esc:s => String(s), $:id => id === "app" ? app : null,
  store:{get:k => k in mem ? mem[k] : null, set:(k, v) => { mem[k] = v; }},
  crumbs(){}, busy(){}, msgBox:() => "", errList:() => [], token:() => "t",
  setConn:async () => ({login:"p", repo:"o/r", perms:{pull:true, push:true}, rate:null, expires:""}),
  setDevice:async () => ({storageUsed:1048576, storageQuota:10485760, persisted:true}),
  setStore:async () => ({unsaved:0, bytes:0, hull:0}),
  fetch:async () => ({json:async () => ({functions:[]})}),
  ansData:async () => ({state:"ok", on:false}), ansCard:() => '<section class="card">Antworten</section>',
  verText:() => ({warn:false, text:"App 1.0"}), VER:{ver:null, repo:""}, APP_VERSION:"1.0",
  RUN:{repoMsg:null, focus:null}, runRepoForms:(open, only) => `<section class="card">Repo ${only || "all"}</section>`,
  errBrowser:() => "X · Y", NET:{online:true, github:true}, location:{origin:"https://x"},
  window:{scrollTo(){}}, document:{addEventListener:(n, f) => { listeners[n] = f; }, getElementById:() => null, documentElement:{style:{setProperty:(k, v) => { vars[k] = v; }}}},
  GW_PORTS:{}
};
const A = harness.settings(ctx, "SET_TABS, SET_TAB_KEY, setTabFrom, setStatus, setTabButton, setPanel, settingsView, setColumnsCard, setColumnsOn, setColumnsToggle, setMarginCard, setMarginOn, setMarginToggle",
  ["ai/budget-web.js", "ai/connectoren-katalog-web.js", "ai/connectoren-web.js", "connectoren-ansicht-web.js"]);
ctx.setConn = async () => ({login:"p", repo:"o/r", perms:{pull:true, push:true}, rate:null, expires:""});
ctx.setDevice = async () => ({storageUsed:1048576, storageQuota:10485760, persisted:true});
ctx.setStore = async () => ({unsaved:0, bytes:0, hull:0});
const base = {conn:{login:"p", repo:"o/r", perms:{pull:true, push:true}, expires:""}, st:{unsaved:0, storageUsed:1048576}, errs:[], ans:{state:"ok", on:false}, ver:{warn:false, text:"App 1.0"}};

// Sieben Reiter in der Reihenfolge laut #1582
assert.equal(A.SET_TABS.map(t => t.key).join(","), "konto,ki,zugang,connectoren,darstellung,geraet,erweitert,fehler");
assert.equal(A.SET_TABS.map(t => t.title).join("|"), "Konto|KI|Modelle und Verbindungen|Connectoren|Darstellung|App und Gerät|Erweitert|Fehlermeldungen");
assert.equal(A.SET_TAB_KEY, "gw.set.tab");
// Alte Sprungziele öffnen den passenden Reiter
assert.equal(A.setTabFrom("ki"), "ki");
assert.equal(A.setTabFrom("aktualisieren"), "geraet");
assert.equal(A.setTabFrom("antworten"), "darstellung");
assert.equal(A.setTabFrom("fachleute"), "erweitert");
assert.equal(A.setTabFrom("gibtsnicht"), "");
assert.equal(A.setTabFrom(null), "");
// Ampel je Reiter
assert.equal(A.setStatus(base).konto.state, "ok");
assert.match(A.setStatus(base).konto.text, /angemeldet als p · Lesen, Schreiben/);
const soon = {...base, conn:{...base.conn, expires:new Date(Date.now() + 3 * 86400000).toISOString()}};
assert.equal(A.setStatus(soon).konto.state, "warn");
assert.match(A.setStatus(soon).konto.text, /Token läuft am/);
assert.equal(A.setStatus({...base, st:{unsaved:2, storageUsed:0}}).geraet.state, "warn");
assert.match(A.setStatus({...base, st:{unsaved:2, storageUsed:0}}).geraet.text, /2 nicht hochgeladen/);
assert.equal(A.setStatus({...base, ver:{warn:true, text:""}}).geraet.state, "warn");
assert.match(A.setStatus({...base, ver:{warn:true, text:""}}).geraet.text, /Repository weicht ab/);
assert.equal(A.setStatus(base).zugang.state, "none");
assert.equal(A.setStatus(base).connectoren.state, "none");
assert.match(A.setStatus(base).connectoren.text, /Standard aus/);
assert.match(A.setStatus(base).zugang.text, /keine Schlüssel/);
mem["gw.ki.keys"] = JSON.stringify({anthropic:"x", openhands:"y"});
assert.equal(A.setStatus(base).zugang.state, "ok");
assert.match(A.setStatus(base).zugang.text, /2 Schlüssel gespeichert/);
delete mem["gw.ki.keys"];
assert.equal(A.setStatus({...base, errs:[{fp:"a"}, {fp:"b"}]}).fehler.state, "err");
assert.equal(A.setStatus({...base, ans:{state:"ok", on:true}}).darstellung.text, "Kurz und klar: an");
assert.equal(A.setStatus({...base, ans:{state:"none"}}).darstellung.state, "none");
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
// Reiterknopf: Ampelpunkt, Beschriftung, Symbol aus dem geprüften App-Satz
const tab = A.setTabButton({key:"fehler", icon:"ti-alert-triangle", title:"Fehlermeldungen"}, {state:"err", text:"3 gemerkt"}, true);
assert.match(tab, /class="set-tab on"/);
assert.match(tab, /data-act="set-tab" data-tab="fehler"/);
assert.match(tab, /aria-selected="true"/);
assert.match(tab, /title="Fehlermeldungen: 3 gemerkt"/);
assert.match(tab, /<span class="set-st err" aria-hidden="true"><span class="set-dot"><\/span><\/span>/);
assert.match(tab, /<i class="ti ti-alert-triangle" aria-hidden="true"><\/i>/);
assert.match(A.setPanel({key:"fehler", title:"Fehlermeldungen"}, {state:"err", text:"3 gemerkt"}, false, "<p>x</p>"), /id="set-fehler"[^>]* hidden>[\s\S]*3 gemerkt[\s\S]*<p>x<\/p>/);
const iconCss = harness.read("vendor/icons.css");
for (const t of A.SET_TABS){
  assert.match(t.icon, /^ti-[a-z0-9-]+$/);
  assert.match(iconCss, new RegExp("\\." + t.icon + "\\{"));
}

(async () => {
  ctx.S.owner = "o"; ctx.S.repo = "r";
  // alle acht Reiter erscheinen, genau einer ist offen, keiner klappt sonst auf
  await A.settingsView();
  assert.equal((app.innerHTML.match(/role="tabpanel"/g) || []).length, 8);
  assert.equal((app.innerHTML.match(/data-act="set-tab"/g) || []).length, 8);
  assert.equal((app.innerHTML.match(/ hidden>/g) || []).length, 7, "sieben Reiter sind zu");
  const keys = [...app.innerHTML.matchAll(/data-tab="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(keys, ["konto", "ki", "zugang", "connectoren", "darstellung", "geraet", "erweitert", "fehler"]);
  assert.match(app.innerHTML, /id="set-konto"(?![^>]* hidden)/, "Konto ist der erste offene Reiter");
  assert.equal(mem["gw.set.tab"], "konto", "der offene Reiter wird gemerkt");
  // Inhalt je Reiter: jeder Block steht in genau einem Reiter
  const at = k => app.innerHTML.indexOf(`id="set-${k}"`);
  const slice = k => { const a = at(k), next = A.SET_TABS.map(t => at(t.key)).filter(i => i > a).sort((x, y) => x - y)[0]; return app.innerHTML.slice(a, next == null ? app.innerHTML.length : next); };
  assert.match(slice("konto"), /GitHub/);
  assert.match(slice("konto"), /Repo backup/, "Gesamtsicherung steht bei Konto");
  assert.doesNotMatch(slice("konto"), /Repo update/);
  assert.match(slice("ki"), /Wer arbeitet für mich\?/, "die Wahl steht im Reiter KI (#1582, Q416)");
  assert.doesNotMatch(slice("ki"), /Ausführender Dienst/, "Fachwörter erst in der Darstellung „erweitert“");
  assert.doesNotMatch(slice("ki"), /OpenAI-kompatible Schnittstelle/, "eigener Server steht in Erweitert");
  assert.match(slice("zugang"), /KI-Verbindungen/);
  assert.match(slice("connectoren"), /id="gw-connectoren"/, "der Reiter Connectoren steht bereit (#1715, Q466)");
  assert.match(slice("connectoren"), /Tavily/);
  assert.match(slice("connectoren"), /Externe Dienste/);
  assert.match(slice("darstellung"), /data-act="set-editor"/);
  assert.match(slice("darstellung"), /Seitenspalten ausblenden/);
  assert.match(slice("darstellung"), /Abstand zum Fensterrand/);
  assert.match(slice("geraet"), /Repo update/, "Bibliothek aktualisieren steht bei App und Gerät");
  assert.match(slice("geraet"), /Modell auf diesem Gerät/);
  assert.match(slice("geraet"), /Gerät und Fähigkeiten/);
  assert.match(slice("erweitert"), /OpenAI-kompatible Schnittstelle/);
  assert.match(slice("erweitert"), /Herkunft dieser App/);
  assert.match(slice("erweitert"), /Speicher auf diesem Gerät/);
  assert.match(slice("erweitert"), /Sitzung beobachten/);
  assert.match(slice("fehler"), /Fehlermeldungen/);
  assert.match(slice("fehler"), /data-act="err-report-free"/, "vorbereiteter Fehler-Link ohne Eintrag (#963, Q400)");
  assert.match(slice("fehler"), /Fehler ohne Eintrag melden/);
  for (const block of ["Speicher auf diesem Gerät", "Modell auf diesem Gerät", "OpenAI-kompatible Schnittstelle"]){
    assert.equal((app.innerHTML.match(new RegExp(block, "g")) || []).length, 1, block + " steht nur einmal");
  }
  assert.doesNotMatch(app.innerHTML, /id="set-plugins"/, "Plugins haben auf der App-Seite keinen Reiter");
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
  // gemerkter Reiter gilt nach dem Neuladen
  mem["gw.set.tab"] = "fehler";
  await A.settingsView();
  assert.match(app.innerHTML, /id="set-fehler"(?![^>]* hidden)/);
  assert.match(app.innerHTML, /id="set-konto"[^>]* hidden>/);
  // Sprungziel öffnet den passenden Reiter und merkt ihn
  await A.settingsView("geraet");
  assert.match(app.innerHTML, /id="set-geraet"(?![^>]* hidden)/);
  assert.equal(mem["gw.set.tab"], "geraet");
  await A.settingsView("aktualisieren");
  assert.match(app.innerHTML, /id="set-geraet"(?![^>]* hidden)/, "altes Sprungziel „aktualisieren“ landet auf App und Gerät");
  // Handlungsbedarf öffnet beim ersten Besuch den betroffenen Reiter
  delete mem["gw.set.tab"];
  ctx.setStore = async () => ({unsaved:1, bytes:10, hull:0});
  await A.settingsView();
  assert.match(app.innerHTML, /id="set-geraet"(?![^>]* hidden)/);
  assert.equal(mem["gw.set.tab"], "geraet");
  // Klick auf einen Reiter wechselt ohne Neuladen und merkt sich die Wahl
  const panels = {};
  for (const t of A.SET_TABS) panels["set-" + t.key] = {hidden:t.key !== "geraet"};
  ctx.document.getElementById = id => panels[id] || (id === "app" ? app : null);
  ctx.document.querySelectorAll = () => [];
  const btn = {dataset:{act:"set-tab", tab:"fehler"}};
  await listeners.click({target:{closest:sel => sel === "[data-act]" ? btn : null}, preventDefault(){}});
  assert.equal(mem["gw.set.tab"], "fehler");
  assert.equal(panels["set-fehler"].hidden, false);
  assert.equal(panels["set-geraet"].hidden, true);
  console.log("einstellungen.test.cjs: ok");
})();
