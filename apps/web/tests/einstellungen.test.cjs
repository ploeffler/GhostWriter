// Geräte-Einstellungen als fünf Reiter (#1582, Q396; seit #1773, Q485 ohne KI, Verbindungen und Connectoren,
// die in den Bibliothek-Einstellungen stehen). Dazu die Teile dieser Datei, die ohne geöffnetes Buch gelten
// (#1788 Seiten-Repo-Karte, #1748 Fehlerbremse, #1749 Zustandsrückfall, #1751 Gesundheitsblock, #1752 Cloud-Haken).
// Aufruf: node apps/web/tests/einstellungen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const harness = require("./harness-web.cjs");
const SCHEMA_AI = fs.readFileSync(path.join(__dirname, "..", "..", "..", "schemas", "ai.schema.json"), "utf8");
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
const base = {conn:{login:"p", repo:"o/r", perms:{pull:true, push:true}, expires:""}, st:{unsaved:0, storageUsed:1048576}, errs:[], ans:{state:"ok", style:"standard"}, ver:{warn:false, text:"App 1.0"}};

/* Eigener Kontext für alles, was ohne geöffnetes Buch gilt: Netzantworten, Dateien und Commits werden gestellt,
   die Funktionen kommen unverändert aus einstellungen-web.js (#1788, #1748, #1749, #1751, #1752). */
function makeSandbox(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {"gw.ki.openhands":"oh-test"})), seen = [], renders = [], calls = [];
  const files = Object.assign({"ai.yml":"ai:\n  default_provider: openhands\n"}, o.files || {});
  const routes = Object.assign({}, o.routes || {});
  const ctx2 = {
    S: o.S || {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a"}},
    store:{get:k => mem.has(k) ? mem.get(k) : null, set:(k, v) => { mem.set(k, String(v)); }},
    $:() => null, esc:s => String(s), busy(){}, crumbs(){}, msgBox:() => "",
    document:{addEventListener(){}, getElementById:() => null, querySelectorAll:() => []},
    window:{scrollTo(){}, jsyaml:null}, console, confirm:() => true, needWrite(){}, roleWhy:() => "",
    SW:{daten:null, msg:"", laeuft:false, at:0}, GW_PORTS:{actions:{}, views:{}, git:{}},
    defaultBranch:async () => "main",
    getFile:async p => {
      calls.push({gelesen:p});
      if (p === "schemas/ai.schema.json") return {text:SCHEMA_AI};
      if (!(p in files)) throw {message:"nf " + p};
      return {text:files[p], sha:"sha-" + files[p].length};
    },
    changed:(f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commitDefault:async (list, message, action) => { calls.push({files:list.map(f => f.path), message, action}); list.forEach(f => { files[f.path] = f.content; }); return {}; },
    librarySettingsView:() => calls.push({library:true}), settingsView:v => calls.push({settings:v}),
    fmtTime:() => "22.12.2026, 12:00", errText:e => (e && (e.message || String(e))) || "Fehler",
    kiHeaderRender:() => renders.push(1),
    fetch:async (u, opts) => {
      seen.push({url:u, method:(opts && opts.method) || "GET"});
      const r = routes[u] || (Object.entries(routes).find(([k]) => u.startsWith(k)) || [])[1];
      if (typeof r === "function") return r(u, opts);
      if (r) return r;
      throw new TypeError("unerwartet: " + u);
    },
    setTimeout:f => { f(); return 0; }, Date, JSON, Object, Set, Number, String, Array, Math
  };
  harness.run(ctx2, ["vendor/js-yaml.min.js"]);
  ctx2.window.jsyaml = vm.runInContext("jsyaml", ctx2);
  ctx2.api = harness.settings(ctx2,
    "SET, siteRepoState, ohAutoConnect, ohGesundheitLaden, ohBody, ohCheckGet, libCloudConsentCard, libCloudConsentSave, get OH_AUTO(){ return OH_AUTO; }",
    ["projekt-einstellungen-web.js"].concat(o.before || []), o.after || []);
  ctx2.librarySettingsView = () => calls.push({library:true});   // ersetzt die Funktion der Quelle im Test
  ctx2.api.SET.aiLib = o.consent === false ? {} : {cloud_consent:{granted:true}};
  ctx2.api.SET.aiLibFor = "ploeffler/GhostWriter";
  return {ctx:ctx2, mem, seen, renders, calls, files, api:ctx2.api};
}
const OH_URL = "https://app.all-hands.dev", OH_JSON = (body, status) => ({status:status || 200, ok:(status || 200) < 400, json:async () => body});
const OH_SEARCH = OH_URL + "/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter";
const ohAnchor = (id, sb) => ({id, app_conversation_id:id, sandbox_id:sb, title:"Anker: ploeffler/GhostWriter",
  selected_repository:"ploeffler/GhostWriter", created_at:"2026-12-18T09:00:00Z", execution_status:"idle"});

// Fünf Geräte-Reiter in der Reihenfolge laut #1582; KI, Verbindungen und Connectoren stehen seit #1773 in den
// Bibliothek-Einstellungen (bibliothek-reiter.test.cjs).
assert.equal(A.SET_TABS.map(t => t.key).join(","), "konto,darstellung,geraet,erweitert,fehler");
assert.equal(A.SET_TABS.map(t => t.title).join("|"), "Konto|Darstellung|App und Gerät|Erweitert|Fehlermeldungen");
assert.equal(A.SET_TAB_KEY, "gw.set.tab");
// Alte Sprungziele der Geräte-Einstellungen öffnen den passenden Reiter
assert.equal(A.setTabFrom("geraet"), "geraet");
assert.equal(A.setTabFrom("aktualisieren"), "geraet");
assert.equal(A.setTabFrom("antworten"), "darstellung");
assert.equal(A.setTabFrom("fachleute"), "erweitert");
assert.equal(A.setTabFrom("gibtsnicht"), "");
assert.equal(A.setTabFrom(null), "");
// Die repo-weiten Sprungziele gehören nicht mehr hierher; settingsView leitet sie in die Bibliothek (#1773).
for (const k of ["ki", "zugang", "modelle", "connectoren", "website"]) assert.equal(A.setTabFrom(k), "", k + " ist kein Geräte-Reiter");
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
assert.equal("ki" in A.setStatus(base), false, "die KI-Ampel steht in der Bibliothek (#1773)");
assert.equal("zugang" in A.setStatus(base), false, "die Schlüssel-Ampel steht in der Bibliothek (#1773)");
assert.equal("connectoren" in A.setStatus(base), false, "die Connectoren-Ampel steht in der Bibliothek (#1773)");
assert.equal(A.setStatus({...base, errs:[{fp:"a"}, {fp:"b"}]}).fehler.state, "err");
assert.equal(A.setStatus(base).darstellung.state, "none", "Standard ist der ruhige Zustand");
assert.equal(A.setStatus(base).darstellung.text, "Antwortstil: Standard");
assert.equal(A.setStatus({...base, ans:{state:"ok", style:"kurz-und-klar"}}).darstellung.text, "Antwortstil: Kurz und klar");
assert.equal(A.setStatus({...base, ans:{state:"ok", style:"vorlesbar"}}).darstellung.text, "Antwortstil: Vorlesbar");
assert.equal(A.setStatus({...base, ans:{state:"ok", style:"vorlesbar"}}).darstellung.state, "ok");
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
  // alle fünf Reiter erscheinen, genau einer ist offen, keiner klappt sonst auf
  await A.settingsView();
  assert.equal((app.innerHTML.match(/role="tabpanel"/g) || []).length, 5);
  assert.equal((app.innerHTML.match(/data-act="set-tab"/g) || []).length, 5);
  assert.equal((app.innerHTML.match(/ hidden>/g) || []).length, 4, "vier Reiter sind zu");
  const keys = [...app.innerHTML.matchAll(/data-tab="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(keys, ["konto", "darstellung", "geraet", "erweitert", "fehler"]);
  assert.match(app.innerHTML, /id="set-konto"(?![^>]* hidden)/, "Konto ist der erste offene Reiter");
  assert.equal(mem["gw.set.tab"], "konto", "der offene Reiter wird gemerkt");
  // Inhalt je Reiter: jeder Block steht in genau einem Reiter
  const at = k => app.innerHTML.indexOf(`id="set-${k}"`);
  const slice = k => { const a = at(k), next = A.SET_TABS.map(t => at(t.key)).filter(i => i > a).sort((x, y) => x - y)[0]; return app.innerHTML.slice(a, next == null ? app.innerHTML.length : next); };
  assert.match(slice("konto"), /GitHub/);
  assert.match(slice("konto"), /Repo backup/, "Gesamtsicherung steht bei Konto");
  assert.doesNotMatch(slice("konto"), /Repo update/);
  assert.doesNotMatch(slice("konto"), /Bekannte Repositories/, "die Repository-Karte steht in der Bibliothek (#1773)");
  assert.match(slice("darstellung"), /data-act="set-editor"/);
  assert.match(slice("darstellung"), /Seitenspalten ausblenden/);
  assert.match(slice("darstellung"), /Abstand zum Fensterrand/);
  assert.match(slice("geraet"), /Repo update/, "Bibliothek aktualisieren steht bei App und Gerät");
  assert.match(slice("geraet"), /Modell auf diesem Gerät/, "das Browser-Modell bleibt bei App und Gerät (F3)");
  assert.match(slice("geraet"), /Gerät und Fähigkeiten/);
  assert.doesNotMatch(slice("erweitert"), /OpenAI-kompatible Schnittstelle/, "die alte Server-Karte ist entfernt (#1815); eigene Server stehen bei den Verbindungen");
  assert.match(slice("erweitert"), /Herkunft dieser App/);
  assert.match(slice("erweitert"), /Speicher auf diesem Gerät/);
  assert.match(slice("erweitert"), /Sitzung beobachten/);
  assert.match(slice("fehler"), /Fehlermeldungen/);
  assert.match(slice("fehler"), /data-act="err-report-free"/, "vorbereiteter Fehler-Link ohne Eintrag (#963, Q400)");
  assert.match(slice("fehler"), /Fehler ohne Eintrag melden/);
  for (const block of ["Speicher auf diesem Gerät", "Modell auf diesem Gerät"]){
    assert.equal((app.innerHTML.match(new RegExp(block, "g")) || []).length, 1, block + " steht nur einmal");
  }
  // die repo-weiten Reiter sind hier weg (#1773)
  for (const k of ["ki", "zugang", "connectoren"]) assert.equal(app.innerHTML.includes(`id="set-${k}"`), false, "kein Reiter " + k);
  assert.doesNotMatch(app.innerHTML, /Wer arbeitet für mich\?/, "die KI-Karten stehen in der Bibliothek");
  assert.doesNotMatch(app.innerHTML, /Schlüssel im Browser/, "die Schlüssel stehen in der Bibliothek");
  assert.doesNotMatch(app.innerHTML, /id="gw-connectoren"/, "die Connectoren stehen in der Bibliothek");
  assert.doesNotMatch(app.innerHTML, /id="set-plugins"/, "Plugins haben auf der App-Seite keinen Reiter");
  // gemerkter Reiter gilt nach dem Neuladen
  mem["gw.set.tab"] = "fehler";
  await A.settingsView();
  assert.match(app.innerHTML, /id="set-fehler"(?![^>]* hidden)/);
  assert.match(app.innerHTML, /id="set-konto"[^>]* hidden>/);
  // ein alter, aufgewerteter Reitername führt nicht in einen leeren Reiter
  mem["gw.set.tab"] = "ki";
  await A.settingsView();
  assert.match(app.innerHTML, /id="set-(konto|darstellung|geraet|erweitert|fehler)"(?![^>]* hidden)/);
  assert.notEqual(mem["gw.set.tab"], "ki", "der alte Name wird durch einen Geräte-Reiter ersetzt");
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

  // #1788: Die Karte „Seiten-Repo einrichten“ prüft die Rohform; führende und folgende Leerzeichen sind ein Fehler
  {
    const m = makeSandbox({after:["website-einstellungen-web.js"]});
    for (const rand of [" owner/seite", "owner/seite ", " owner/seite ", "owner/seite\n"]){
      const st = m.api.siteRepoState({public:{site:true, site_repo:rand}});
      assert.equal(st.kind, "fehler", JSON.stringify(rand) + " gilt nicht als eingerichtet");
      assert.match(st.message, /hat Leerzeichen am Rand; die Form ist owner\/name ohne Leerzeichen/, JSON.stringify(rand));
    }
    assert.equal(m.api.siteRepoState({public:{site:true, site_repo:"owner/seite"}}).kind, "gueltig");
    assert.equal(m.api.siteRepoState({public:{site_repo:"owner/seite"}}).kind, "ohne-site");
    assert.equal(m.api.siteRepoState({}).kind, "fehlt");
    // Eine Prüfung für Karte und Reiter „Website“: die Karte ruft websiteSiteRepoState, sobald das Modul geladen ist
    vm.runInContext("websiteSiteRepoState = () => ({kind:'delegiert', repo:''});", m.ctx);
    assert.equal(m.api.siteRepoState({public:{site:true, site_repo:"owner/seite"}}).kind, "delegiert");
    // Ohne Website-Modul bleibt derselbe Guard im eigenen Zweig (seiten-repo.test.cjs prüft ihn im Bau)
    const ohne = makeSandbox();
    assert.equal(ohne.api.siteRepoState({public:{site:true, site_repo:"owner/seite "}}).kind, "fehler");
  }

  // #1748: Ein Fehler sperrt den nächsten Versuch 60 s; ohne Bremse startet jedes Rendern eine neue Anfragenserie
  {
    const m = makeSandbox({routes:{[OH_SEARCH]: OH_JSON({}, 500)}});
    assert.equal((await m.api.ohAutoConnect()).state, "error");
    const nachFehler = m.seen.length;
    assert.ok(nachFehler >= 1, "der erste Lauf fragt an");
    assert.equal((await m.api.ohAutoConnect()).state, "error", "der gemerkte Fehler bleibt stehen");
    assert.equal(m.seen.length, nachFehler, "binnen 60 s startet kein neuer Lauf");
    assert.equal((await m.api.ohAutoConnect()).state, "error");
    assert.equal(m.seen.length, nachFehler, "auch ein drittes Rendern schweigt");
    m.api.OH_AUTO.at -= 61000;   // die Minute ist um
    await m.api.ohAutoConnect();
    assert.ok(m.seen.length > nachFehler, "nach 60 s wird es erneut versucht");
    const vorForce = m.seen.length;
    await m.api.ohAutoConnect({force:true});
    assert.ok(m.seen.length > vorForce, "„force“ versucht es sofort wieder");
  }

  // #1749: Scheitert das Fortsetzen, fällt die Lampe auf den Stand vor dem Lauf zurück und die Kopfzeile wird neu gezeichnet
  {
    const m = makeSandbox({routes:{
      [OH_SEARCH]: OH_JSON({items:[ohAnchor("anchor-z", "sb-z")]}),
      [OH_URL + "/api/v1/sandboxes?id=sb-z"]: OH_JSON({id:"sb-z", status:"PAUSED"}),
      [OH_URL + "/api/v1/sandboxes/sb-z/resume"]: OH_JSON({}, 500)}});
    const r = await m.api.ohAutoConnect();
    assert.equal(r.state, "error");
    assert.match(r.text, /Bibliothek bleibt nutzbar/);
    const chk = m.api.ohCheckGet();
    assert.equal(chk.sandbox, "paused", "die Lampe bleibt nicht auf „startet“ stehen");
    assert.notEqual(chk.sandbox, "starting");
    assert.ok(m.renders.length >= 3, "die Kopfzeile wird beim Start, beim Fehler und danach neu gezeichnet");
  }

  // #1751: Ohne geöffnetes Buch gibt es keinen Gesundheitsblock – kein Netzaufruf, kein Rot, sondern „Buch öffnen“
  {
    const m = makeSandbox({S:{owner:"ploeffler", repo:"GhostWriter"}});
    assert.equal(await m.api.ohGesundheitLaden(), null, "ohne Buch wird nichts geladen");
    assert.equal(m.seen.length, 0, "ohne Buch kein Netzaufruf");
    assert.equal(m.ctx.SW.daten, null);
    assert.equal(m.ctx.SW.laeuft, false);
    const body = m.api.ohBody();
    assert.match(body, /Der Gesundheitsblock gehört zum geöffneten Buch/);
    assert.match(body, /data-act="set-open-library"/);
    assert.doesNotMatch(body, /Es gibt keine Sandbox für diese Bibliothek/, "kein Fehlbild ohne Fehler");
    // Mit Buch lädt der Block weiter
    const mit = makeSandbox({routes:{[OH_SEARCH]: OH_JSON({items:[]})}});
    await mit.api.ohGesundheitLaden();
    assert.ok(mit.seen.some(s => s.url.includes("/api/v1/app-conversations/search")), "mit Buch wird geprüft");
  }

  // #1752: Der Cloud-Haken der Bibliothek steht auch ohne geöffnetes Buch da und lässt sich erteilen
  {
    const m = makeSandbox({S:{owner:"ploeffler", repo:"GhostWriter"}, consent:false});
    const karte = m.api.libCloudConsentCard();
    assert.match(karte, /data-act="lib-cloud-consent"/, "der Haken steht in den Bibliothek-Einstellungen");
    assert.doesNotMatch(karte, /data-act="lib-cloud-consent"[^>]* disabled/, "ohne Buch nicht gesperrt");
    assert.match(karte, /auch ohne geöffnetes Buch/);
    await m.api.libCloudConsentSave(true);
    const sent = m.calls.find(c => c.files);
    assert.deepEqual(sent.files, ["ai.yml"], "die Zustimmung gilt der Bibliothek, nicht einem Buch");
    assert.equal(sent.message, "Cloud-Zustimmung der Bibliothek erteilt");
    assert.equal(m.ctx.window.jsyaml.load(m.files["ai.yml"]).ai.cloud_consent.granted, true);
    assert.equal(m.calls.filter(c => c.library).length, 1, "zurück in die Bibliothek-Einstellungen");
    assert.match(m.api.libCloudConsentCard(), /data-act="lib-cloud-consent" checked/, "der Haken zeigt den neuen Stand");
  }

  console.log("einstellungen.test.cjs: ok");
})();
