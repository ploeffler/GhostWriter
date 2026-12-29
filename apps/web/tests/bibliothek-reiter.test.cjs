// Reiter der Bibliothek-Einstellungen (#1773, Q485): Bibliothek, KI, Verbindungen, Connectoren, Website.
// Die repo-weiten KI-Dinge stehen hier statt in den Geräte-Einstellungen; alte Sprungziele (settingsView("ki")
// usw.) und alle Rücksprünge öffnen den passenden Reiter. Aufruf: node apps/web/tests/bibliothek-reiter.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");

const FILE_DEFAULTS = {
  "ai.yml": "ai:\n  default_provider: anthropic\n  default_model: claude-x\n",
  "assistant.yml": "format: 1\nrepo: o/r\nskill: a-auf-r\ngit:\n  name: A\n  email: a@b.c\nvoice:\n  text: Stimme\n",
  "providers.yml": "version: \"1.0\"\nproviders:\n  anthropic:\n    kind: llm\n",
  "ghostwriter-plugins.yml": "plugins: {}\n",
  "schemas/assistant.schema.json": JSON.stringify({type:"object"})
};

function make(o){
  o = o || {};
  const files = Object.assign({}, FILE_DEFAULTS, o.files || {});
  const mem = new Map(Object.entries(o.store || {})), app = {innerHTML:""}, calls = [], elements = Object.assign({}, o.elements || {});
  const listeners = [], dom = Object.assign({}, o.dom || {});
  const yaml = {
    load: t => {
      const s = String(t || "").trim();
      if (!s) return null;
      if (s.startsWith("{")) return JSON.parse(s);
      if (/^version:/.test(s)) return {version:"1.0", providers:{}};
      if (/^plugins:/.test(s)) return {plugins:{}};
      return {format:1, repo:"o/r", skill:"a-auf-r", git:{name:"A", email:"a@b.c"}, voice:{text:"Stimme"}};
    },
    dump: v => JSON.stringify(v)
  };
  const ctx = {
    S: o.S || {owner:"o", repo:"r", lib:{books:[{},{}]}, cfg:{ai_providers:{}}},
    SET: {aiLib:{}, assistant:{}},
    store: {get:k => (mem.has(k) ? mem.get(k) : null), set:(k, v) => mem.set(k, String(v))},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    $: id => (id === "app" ? app : (elements[id] || null)),
    document: {
      addEventListener:(n, f) => listeners.push({n, f}),
      getElementById: id => dom[id] || (id === "app" ? app : null),
      querySelectorAll: () => []
    },
    window: {scrollTo(){}, jsyaml:yaml},
    GW_PORTS: {git:{repoInfo: async (owner, name) => ({full_name: owner + "/" + name})}},
    console, confirm: () => (o.confirm !== false), token: () => "t",
    needWrite(){}, roleWhy: () => "",
    crumbs(){}, busy(){}, msgBox: () => "", errText: e => (e && e.message) || String(e),
    getFile: async path => { if (!(path in files)) throw {status:404, code:"http_404"}; return {text:files[path]}; },
    defaultBranch: async () => "main",
    changed: (next, old) => Object.entries(next).filter(([p, c]) => c !== old[p]).map(([path, content]) => ({path, content})),
    commitDefault: async (diff, message, action) => calls.push({diff, message, action}),
    psCheck: () => {},
    kiReadYaml: async (path) => ({ai:yaml.load(files[path] || "") || {}}),
    show: v => { ctx.shown = v; },
    /* Geräte-Einstellungen (Sprungziel Zahnrad) brauchen diese Werte. */
    setConn: async () => ({login:"p", repo:"o/r", perms:{pull:true, push:true}, rate:null, expires:""}),
    setDevice: async () => ({storageUsed:1048576, storageQuota:10485760, persisted:true}),
    setStore: async () => ({unsaved:0, bytes:0, hull:0}),
    fetch: async () => ({json:async () => ({functions:[]})}),
    ansData: async () => ({state:"ok", on:false}), ansCard: () => '<section class="card">Antworten</section>',
    errList: () => [], runRepoForms: (open, only) => `<section class="card">Repo ${only || "all"}</section>`,
    verText: () => ({warn:false, text:"App 1.0"}), VER:{ver:null, repo:""}, APP_VERSION:"1.0",
    RUN:{repoMsg:null, focus:null}, errBrowser: () => "X · Y", NET:{online:true, github:true}, location:{origin:"https://x"}
  };
  const api = harness.settings(ctx, "LIBSET_TABS, LIBSET_TAB_KEY, LIBSET_ALIAS, libsetTabs, libsetTabFrom, libsetStatus, libsetTabButton, libsetPanel, libsetTabsHtml, libsetPanelsHtml, libsetShow, libsetTabKlick, libsetRepoKlick, librarySettingsView, librarySettingsButton, SET_TABS, setTabFrom, setStatus, settingsView, kiBody, kiZugangBody, kiKeysBack, kiSaveBack, libConsentBack, libFileSave, libAssistantSave, libReadFile, libPluginsCard, libPluginsCardHtml, libPluginsData, libPluginToggle, libPluginYaml, libTargetStatus, libTargetStateText, libTargetCommand, libTargetFieldHtml, libTargetCardHtml, libTargetYaml, libTargetRun, LIB_TARGET_WORKFLOW, GW_PORTS, SET, S",
    ["ai/budget-web.js", "ai/connectoren-katalog-web.js", "ai/connectoren-web.js", "connectoren-ansicht-web.js"],
    ["kontingent-web.js", "konten-web.js"]);
  /* Nach dem Laden überschreiben die echten Funktionen die Platzhalter; hier gelten die Testwerte. */
  ctx.setConn = async () => ({login:"p", repo:"o/r", perms:{pull:true, push:true}, rate:null, expires:""});
  ctx.setDevice = async () => ({storageUsed:1048576, storageQuota:10485760, persisted:true});
  ctx.setStore = async () => ({unsaved:0, bytes:0, hull:0});
  return {ctx, api, mem, app, calls, elements, listeners, files};
}
const slice = (html, key, tabs) => {
  const at = k => html.indexOf(`id="libset-${k}"`);
  const a = at(key), next = tabs.map(t => at(t.key)).filter(i => i > a).sort((x, y) => x - y)[0];
  return html.slice(a, next == null ? html.length : next);
};

(async () => {
  // Reiterliste: vier Reiter jetzt, „Website“ hängt sich mit der Seiten-Karte ein (#1773, Q479)
  let m = make();
  assert.equal(m.api.LIBSET_TAB_KEY, "gw.libset.tab");
  assert.equal(m.api.LIBSET_TABS.map(t => t.key).join(","), "bibliothek,ki,zugang,connectoren,website");
  assert.equal(m.api.LIBSET_TABS.map(t => t.title).join("|"), "Bibliothek|KI|Verbindungen|Connectoren|Website");
  assert.equal(m.api.libsetTabs().map(t => t.key).join(","), "bibliothek,ki,zugang,connectoren", "ohne Seiten-Karte kein Website-Reiter");
  const iconCss = harness.read("vendor/icons.css");
  for (const t of m.api.LIBSET_TABS){
    assert.match(t.icon, /^ti-[a-z0-9-]+$/);
    assert.match(iconCss, new RegExp("\\." + t.icon + "\\{"), t.icon + " fehlt im Symbolsatz");
  }
  m.ctx.websiteTabHtml = () => '<section class="card" id="website-karte">Seite</section>';
  assert.equal(m.api.libsetTabs().map(t => t.key).join(","), "bibliothek,ki,zugang,connectoren,website", "mit Seiten-Karte erscheint Website");
  assert.equal(m.api.libsetTabFrom("website"), "website");
  delete m.ctx.websiteTabHtml;
  assert.equal(m.api.libsetTabFrom("website"), "", "ohne Seiten-Karte führt der Name ins Leere");

  // Alias: alle bisherigen Sprungnamen öffnen den passenden neuen Reiter
  for (const [alt, neu] of [["ki","ki"], ["zugang","zugang"], ["verbindungen","zugang"], ["modelle","zugang"],
    ["connectoren","connectoren"], ["bibliothek","bibliothek"], ["plugins","bibliothek"]]) assert.equal(m.api.libsetTabFrom(alt), neu, alt + " → " + neu);
  assert.equal(m.api.libsetTabFrom("gibtsnicht"), "");
  assert.equal(m.api.libsetTabFrom(null), "");
  assert.equal(m.api.libsetTabFrom("geraet"), "", "Geräte-Reiter sind kein Bibliothek-Reiter");
  // Die Geräte-Einstellungen kennen die alten Namen nicht mehr (#1773)
  for (const k of ["ki", "zugang", "connectoren"]) assert.equal(m.api.setTabFrom(k), "", k + " ist kein Geräte-Reiter");

  // Ampel je Reiter
  let st = m.api.libsetStatus({repo:"o/r", books:2});
  assert.equal(JSON.stringify(st.bibliothek), JSON.stringify({state:"ok", text:"o/r · 2 Bücher"}));
  assert.equal(JSON.stringify(m.api.libsetStatus({repo:"o/r", books:0}).bibliothek), JSON.stringify({state:"ok", text:"o/r · kein Buch"}));
  assert.equal(JSON.stringify(m.api.libsetStatus({}).bibliothek), JSON.stringify({state:"none", text:"kein Repository verbunden"}));
  assert.equal(st.ki.state, "none", "ohne Schlüssel keine KI");
  assert.equal(JSON.stringify(st.zugang), JSON.stringify({state:"none", text:"keine Schlüssel · nur auf diesem Gerät"}));
  m.mem.set("gw.ki.keys", JSON.stringify({anthropic:"x"}));
  assert.equal(JSON.stringify(m.api.libsetStatus({repo:"o/r"}).zugang), JSON.stringify({state:"ok", text:"1 Schlüssel gespeichert · nur auf diesem Gerät"}));
  assert.equal(JSON.stringify(st.connectoren), JSON.stringify({state:"none", text:"Standard aus"}));
  assert.equal(st.website.state, "none");

  // Reiterknopf und Panel: eigene Kennungen, derselbe Ampelpunkt
  const btn = m.api.libsetTabButton({key:"ki", icon:"ti-robot", title:"KI"}, {state:"ok", text:"Anthropic"}, true);
  assert.match(btn, /class="set-tab libset-tab on"/);
  assert.match(btn, /id="libsettab-ki"/);
  assert.match(btn, /data-act="libset-tab" data-tab="ki"/);
  assert.match(btn, /aria-controls="libset-ki"/);
  assert.match(btn, /title="KI: Anthropic"/);
  assert.match(btn, /<span class="set-st ok"/);
  const panel = m.api.libsetPanel({key:"ki", title:"KI"}, {state:"ok", text:"Anthropic"}, false, "<p>x</p>");
  assert.match(panel, /id="libset-ki"[^>]* role="tabpanel"[^>]* hidden>/);
  assert.match(panel, /3 gemerkt|Anthropic/);

  // Die Seite: Reiter statt langer Liste, „Bibliothek“ zuerst, ohne geöffnetes Buch
  m.ctx.S.book = undefined;
  await m.api.librarySettingsView();
  assert.match(m.app.innerHTML, /<b>Bibliothek-Einstellungen<\/b>/);
  assert.match(m.app.innerHTML, /aria-label="Bibliothek-Einstellungen"/);
  assert.equal((m.app.innerHTML.match(/role="tabpanel"/g) || []).length, 4);
  assert.equal((m.app.innerHTML.match(/data-act="libset-tab"/g) || []).length, 4);
  assert.equal(m.mem.get("gw.libset.tab"), "bibliothek", "der offene Reiter wird gemerkt");
  assert.match(m.app.innerHTML, /id="libset-bibliothek"(?![^>]* hidden)/, "Bibliothek ist der erste offene Reiter");
  assert.match(m.app.innerHTML, /data-act="lib-set-back"/, "der Weg zurück ins Regal bleibt");
  assert.match(slice(m.app.innerHTML, "ki", m.api.LIBSET_TABS), /data-act="libset-zugang"/, "die Zustimmung führt in den Reiter Verbindungen");

  const tabs = m.api.LIBSET_TABS;
  const bib = slice(m.app.innerHTML, "bibliothek", tabs);
  assert.match(bib, /<b>Überblick<\/b>/);
  assert.match(bib, /o\/r/);
  assert.match(bib, /<b>Assistenten-Profil<\/b>/);
  assert.match(bib, /Plugin-Quelle und Stand/);
  assert.match(bib, /id="lib-file-plugins"/);
  assert.match(bib, /Bekannte Repositories/, "die Repository-Karte kommt aus „Konto“ (#1773)");
  assert.doesNotMatch(bib, /Verbindungen und Preise/, "providers.yml steht bei den Verbindungen");

  const ki = slice(m.app.innerHTML, "ki", tabs);
  assert.match(ki, /Wer arbeitet für mich\?/);
  assert.match(ki, /OpenHands \(Cloud\)/, "Schlüssel, Sandbox und Anker stehen im Reiter KI");
  assert.doesNotMatch(ki, /data-act="library-settings-open"/, "im Reiter KI führt kein Weg mehr in die Bibliothek-Einstellungen");
  assert.doesNotMatch(ki, /Modell auf diesem Gerät/, "das Browser-Modell bleibt bei App und Gerät");

  const zu = slice(m.app.innerHTML, "zugang", tabs);
  assert.match(zu, /KI-Verbindungen/);
  assert.match(zu, /Schlüssel im Browser/, "die Schlüssel stehen im Reiter Verbindungen");
  assert.match(zu, /data-ki-key-field="claude"/, "Claude hat ein eigenes Feld (#1868)");
  assert.match(zu, /Verbindungen und Preise/, "providers.yml steht hier");
  assert.match(zu, /Zustimmung zur Cloud-Übertragung/, "die Zustimmung steht hier");
  assert.match(zu, /nur auf diesem Gerät/, "die Schlüssel sind als „nur auf diesem Gerät“ markiert (F3)");
  assert.doesNotMatch(zu, /data-act="library-settings-open"/);

  assert.match(slice(m.app.innerHTML, "connectoren", tabs), /id="gw-connectoren"/, "die Connectoren stehen hier (#1715)");
  assert.doesNotMatch(m.app.innerHTML, /<b>KI-Verbindungen \(Bibliothek\)<\/b>[\s\S]*<b>KI-Verbindungen \(Bibliothek\)<\/b>/, "keine Karte doppelt");

  // Alter Sprungname öffnet den neuen Reiter (#1773)
  await m.api.settingsView("ki");
  assert.match(m.app.innerHTML, /<b>Bibliothek-Einstellungen<\/b>/, "settingsView(\"ki\") landet in der Bibliothek");
  assert.match(m.app.innerHTML, /id="libset-ki"(?![^>]* hidden)/);
  assert.equal(m.mem.get("gw.libset.tab"), "ki");
  await m.api.settingsView("connectoren");
  assert.match(m.app.innerHTML, /id="libset-connectoren"(?![^>]* hidden)/);
  await m.api.settingsView("zugang");
  assert.match(m.app.innerHTML, /id="libset-zugang"(?![^>]* hidden)/);
  // Das Zahnrad bleibt bei den Geräte-Einstellungen
  await m.api.settingsView("aktualisieren");
  assert.doesNotMatch(m.app.innerHTML, /Bibliothek-Einstellungen/);
  assert.match(m.app.innerHTML, /id="set-geraet"(?![^>]* hidden)/);
  assert.equal(m.mem.get("gw.set.tab"), "geraet");
  assert.equal(m.api.SET_TABS.some(t => t.key === "ki"), false, "KI ist kein Geräte-Reiter mehr");

  // Rücksprünge der KI-Karten öffnen den passenden Reiter
  await m.api.librarySettingsView("ki");
  await m.api.kiKeysBack();
  assert.match(m.app.innerHTML, /id="libset-zugang"(?![^>]* hidden)/, "kiKeysBack → Verbindungen");
  await m.api.librarySettingsView("ki");
  await m.api.kiSaveBack();
  assert.match(m.app.innerHTML, /id="libset-zugang"(?![^>]* hidden)/, "kiSaveBack → Verbindungen");
  await m.api.librarySettingsView("ki");
  m.ctx.S.psExtra = null;
  await m.api.libConsentBack();
  assert.match(m.app.innerHTML, /id="libset-zugang"(?![^>]* hidden)/, "Zustimmung → Verbindungen");

  // Dateien und Profil kehren in ihren Reiter zurück
  const f = make({elements:{"lib-file-providers":{value:'{"version":"2.0","providers":{}}'}}});
  await f.api.librarySettingsView("ki");
  await f.api.libFileSave("providers");
  assert.equal(f.mem.get("gw.libset.tab"), "zugang", "providers.yml → Verbindungen");
  const g = make({elements:{"lib-file-plugins":{value:'{"plugins":{}}'}}});
  await g.api.librarySettingsView("ki");
  await g.api.libFileSave("plugins");
  assert.equal(g.mem.get("gw.libset.tab"), "bibliothek", "ghostwriter-plugins.yml → Bibliothek");
  const a = make({elements:{
    "lib-a-git-name":{value:"A"}, "lib-a-git-email":{value:"a@b.c"}, "lib-a-author":{value:"Autor"},
    "lib-a-skill":{value:"a-auf-r"}, "lib-a-voice":{value:"Stimme"}, "lib-a-perspective":{value:"ich"},
    "lib-a-tense":{value:"Präteritum"}, "lib-a-address":{value:"du"}, "lib-a-register":{value:"neutral"},
    "lib-a-tone":{value:"leise"}, "lib-a-features":{value:"Bild"}, "lib-a-display":{value:"erweitert"},
    "lib-a-answers":{value:"erweitert"}, "lib-a-work-modes":{value:"auto"}, "lib-a-answer-backup":{value:"hintergrund"},
    "lib-a-interface":{value:"de"}
  }});
  await a.api.librarySettingsView("ki");
  await a.api.libAssistantSave();
  assert.equal(a.mem.get("gw.libset.tab"), "bibliothek", "Assistenten-Profil → Bibliothek");

  // Umschalten ohne Neuladen merkt sich die Wahl
  const show = make({dom:{"libset-ki":{hidden:false}, "libset-zugang":{hidden:true}}});
  assert.equal(show.api.libsetShow("zugang"), true);
  assert.equal(show.mem.get("gw.libset.tab"), "zugang");
  assert.equal(show.ctx.document.getElementById("libset-zugang").hidden, false);
  assert.equal(show.ctx.document.getElementById("libset-ki").hidden, true);
  assert.equal(show.api.libsetShow("gibtsnicht"), false, "unbekannte Reiter werden nicht geöffnet");
  let prevented = false;
  assert.equal(show.api.libsetTabKlick({target:{closest: () => ({dataset:{act:"libset-tab", tab:"ki"}})}, preventDefault(){ prevented = true; }}), true);
  assert.equal(prevented, true);
  assert.equal(show.mem.get("gw.libset.tab"), "ki");

  // Repository-Karte: Eintragen und Entfernen bleiben im Reiter „Bibliothek“ (#1773)
  const repo = make({store:{"gw.accounts":JSON.stringify([{user_id:1, login:"o", token:"t", added:1}])},
    elements:{"accRepoIn":{value:"o/neu"}}});
  await repo.api.librarySettingsView("ki");
  assert.equal(await repo.api.libsetRepoKlick({target:{closest:()=>({dataset:{act:"acc-repo-add"}})}, preventDefault(){}, stopPropagation(){}}), undefined);
  assert.equal(repo.mem.get("gw.libset.tab"), "bibliothek", "nach dem Eintragen steht wieder der Reiter Bibliothek");
  assert.match(repo.mem.get("gw.repos.1"), /o\/neu/);
  await repo.api.librarySettingsView("ki");
  await repo.api.libsetRepoKlick({target:{closest:()=>({dataset:{act:"acc-repo-del", repo:"o/neu"}})}, preventDefault(){}, stopPropagation(){}});
  assert.equal(repo.mem.get("gw.libset.tab"), "bibliothek", "nach dem Entfernen ebenfalls");
  assert.doesNotMatch(String(repo.mem.get("gw.repos.1") || ""), /o\/neu/);
  // außerhalb der Bibliothek-Einstellungen fasst der Wächter nichts an
  const fremd = make();
  fremd.ctx.S.view = "settings";
  assert.equal(await fremd.api.libsetRepoKlick({target:{closest:()=>({dataset:{act:"acc-repo-add"}})}, preventDefault(){}, stopPropagation(){}}), false);

  // Bibliotheksweite Plugins (#1579): Karte, Zustände und Umschalten per Klick
  const rows = [
    {name:"sammelband", installed:true, level:"library", version:"0.1.1", title:"Sammelband", enabled:false, allowed:true},
    {name:"alt", installed:true, level:"book", version:"1.0", title:"Alt", enabled:false, allowed:false},
    {name:"neu", installed:false, level:"library", version:"", title:"Neu", enabled:true, allowed:true}
  ];
  const card = m.api.libPluginsCardHtml(rows, {text:"plugins: {}\n"});
  assert.match(card, /Plugins der Bibliothek/);
  assert.match(card, /data-act="lib-plugin-toggle" data-name="sammelband"/);
  assert.match(card, /wird beim nächsten Update-Lauf eingespielt/, "ein eingetragenes, aber nicht eingespieltes Plugin wird genannt");
  assert.match(card, /kein bibliotheksweites Plugin \(level: book\)/, "Buch-Plugins lassen sich hier nicht einschalten");
  assert.doesNotMatch(card, /data-name="alt"/, "ein Buch-Plugin bekommt keinen Schalter");
  assert.doesNotMatch(card, /ghostwriter-plugins\.yml/, "mit vorhandener Datei kein Hinweis darauf");

  // Leerfall (#1918, Q575): Bibliothek ohne Eintrag, ohne Ordner und ohne ghostwriter-plugins.yml.
  // sammelband steht fest im Programm und lässt sich hier einschalten; der Hinweis nennt den Update-Lauf.
  const leer = make();
  const leerData = await leer.api.libPluginsData();
  assert.equal(leerData.map(r => r.name).join(","), "publish,sammelband", "die bekannten Plugins stehen auch ohne Eintrag da");
  assert.equal(leerData.find(r => r.name === "sammelband").title, "Sammelband");
  assert.equal(leerData.find(r => r.name === "sammelband").allowed, true, "sammelband ist bibliotheksweit");
  assert.equal(leerData.find(r => r.name === "sammelband").installed, false);
  assert.equal(leerData.find(r => r.name === "sammelband").enabled, false);
  const leerCard = leer.api.libPluginsCardHtml(leerData, null);
  assert.match(leerCard, /data-act="lib-plugin-toggle" data-name="sammelband"/, "das Kästchen „Einschalten“ steht da");
  assert.doesNotMatch(leerCard, /checked/, "eingeschaltet ist es noch nicht");
  assert.match(leerCard, /fehlt noch – wird beim nächsten Update-Lauf eingespielt/);
  assert.match(leerCard, /ghostwriter-plugins\.yml<\/code> \(Karte „Plugin-Quelle und Stand“\) entsteht erst beim ersten Update-Lauf/,
    "die fehlende Datei wird erklärt");
  // Einschalten schreibt plugins.sammelband.enabled in assistant.yml – auch ohne eingespieltes Plugin
  await leer.api.libPluginToggle("sammelband", true);
  assert.equal(leer.calls.length, 1);
  assert.equal(leer.calls[0].diff[0].path, "assistant.yml");
  assert.equal(JSON.parse(leer.calls[0].diff[0].content).plugins.sammelband.enabled, true);
  // Ist die Datei da, entfällt der Hinweis
  assert.doesNotMatch(leer.api.libPluginsCardHtml(leerData, {text:"plugins: {}\n"}), /ghostwriter-plugins\.yml/);
  const pl = make({files:{
    "assistant.yml":JSON.stringify({format:1, plugins:{sammelband:{enabled:false}}}),
    ".ghostwriter/plugins/sammelband/plugin.yml":JSON.stringify({name:"sammelband", level:"library", version:"0.1.1", title:{de:"Sammelband"}})
  }});
  pl.ctx.GW_PORTS.git.listDir = async () => [{name:"sammelband", type:"dir"}];
  pl.api.SET.assistant = {format:1, plugins:{sammelband:{enabled:false}}};
  const data = await pl.api.libPluginsData();
  const band = data.find(r => r.name === "sammelband");
  assert.equal(band.name, "sammelband", "publish steht daneben als bekanntes Plugin ohne Ordner");
  assert.equal(band.allowed, true);
  assert.equal(band.installed, true);
  assert.equal(band.enabled, false);
  await pl.api.libPluginToggle("sammelband", true);
  assert.equal(pl.calls.length, 1);
  assert.equal(pl.calls[0].action, "assistant.profile.save");
  assert.equal(pl.calls[0].diff[0].path, "assistant.yml");
  assert.equal(JSON.parse(pl.calls[0].diff[0].content).plugins.sammelband.enabled, true);
  assert.equal(pl.api.SET.assistant.plugins.sammelband.enabled, true);
  let bad = ""; try { await pl.api.libPluginToggle("../böse", true); } catch (e) { bad = (e && e.message) || String(e); }
  assert.match(bad, /Unbekannter Plugin-Name/);
  const yml = pl.api.libPluginYaml(JSON.stringify({format:1, plugins:{sammelband:{enabled:true}}}), "sammelband", false);
  assert.equal(JSON.parse(yml).plugins.sammelband.enabled, false);


  // Ziele bibliotheksweiter Plugins (#1329, Q586): je Ziel eine Karte mit Einstellungen, Secret-Name, Stand,
  // Probelauf und „Jetzt veröffentlichen“; ein Ziel blockiert die anderen nie.
  const ziel = make({files:{
    "assistant.yml":JSON.stringify({format:1, plugins:{publish:{enabled:true, config:{targets:{
      website:{enabled:true, site_repo:"o/pages", secret:"SITE_TOKEN"}, sftp:{enabled:false}}}}}}),
    ".ghostwriter/plugins/publish/plugin.yml":JSON.stringify({name:"publish", level:"library", version:"0.1.0",
      title:{de:"Veröffentlichen"}, secrets:["SITE_TOKEN"],
      targets:{website:{title:{de:"Website/PWA"}, description:{de:"Seite aus freigegebenen Abschnitten"},
        script:"targets/website.py", secrets:["SITE_TOKEN"],
        fields:{type:"object", properties:{site_repo:{type:"string", title:"Seiten-Repo"},
          secret:{enum:["SITE_TOKEN"]}, trocken:{type:"boolean", title:"Trocken"}}}},
        sftp:{title:{de:"SFTP"}, script:"targets/sftp.py"}}}),
    "plugins/publish/status.yml":JSON.stringify({version:1, targets:{
      website:{state:"warnung", message:"Kein Schlüssel hinterlegt", dry_run:true, at:"2026-12-29T06:00:00Z"}}})
  }});
  ziel.ctx.GW_PORTS.git.listDir = async () => [{name:"publish", type:"dir"}];
  ziel.api.SET.assistant = {format:1, plugins:{publish:{enabled:true, config:{targets:{
    website:{enabled:true, site_repo:"o/pages", secret:"SITE_TOKEN"}, sftp:{enabled:false}}}}}};
  const zielData = await ziel.api.libPluginsData();
  const pub = zielData.find(r => r.name === "publish");
  assert.equal(pub.name, "publish");
  assert.equal(pub.targets.map(t => t.name).join(","), "sftp,website");
  const web = pub.targets.find(t => t.name === "website");
  assert.equal(web.title, "Website/PWA");
  assert.equal(web.enabled, true);
  assert.equal(web.state, "warnung");
  assert.equal(web.message, "Kein Schlüssel hinterlegt");
  assert.equal(web.dryRun, true);
  assert.equal(web.config.site_repo, "o/pages");
  assert.equal(web.secrets.join(","), "SITE_TOKEN");
  assert.equal(pub.targets.find(t => t.name === "sftp").state, "aus", "ohne Einschalten grau");
  // Karte: nur das eingeschaltete Ziel, mit Stand, Secret-Namen, Feldern und beiden Knöpfen
  const zielCard = await ziel.api.libPluginsCard();
  assert.match(zielCard, /data-target-card="publish\/website"/);
  assert.match(zielCard, /Website\/PWA/);
  assert.match(zielCard, /Seite aus freigegebenen Abschnitten/);
  assert.match(zielCard, /<b>Stand:<\/b> gelb · 2026-12-29T06:00:00Z \(Probelauf\) · Kein Schlüssel hinterlegt/);
  assert.match(zielCard, /<code>SITE_TOKEN<\/code>/, "nur der Secret-Name, nie der Wert");
  assert.match(zielCard, /data-target-field="site_repo" value="o\/pages"/);
  assert.match(zielCard, /Probelauf<\/button>/);
  assert.match(zielCard, /Jetzt veröffentlichen<\/button>/);
  assert.match(zielCard, /data-target-card="publish\/sftp"/, "auch ein abgeschaltetes Ziel behält seine Karte, damit es sich einschalten lässt");
  assert.match(zielCard, /<b>Stand:<\/b> aus(?! ·)/, "ein abgeschaltetes Ziel ist grau");
  // Befehl für den Chat: mit --apply wird veröffentlicht, ohne ist es ein Probelauf
  assert.equal(ziel.api.libTargetCommand("publish", "website", false), "python scripts/plugins.py library-run publish . --target website");
  assert.equal(ziel.api.libTargetCommand("publish", "website", true), "python scripts/plugins.py library-run publish . --target website --apply");
  assert.match(zielCard, /Action <code>publish\.yml<\/code>/, "die Karte nennt die Action, nicht nur den Befehl");
  assert.equal(ziel.api.libTargetStateText("fehler"), "rot");
  assert.equal(ziel.api.libTargetStateText("unbekannt"), "noch kein Lauf");
  // Einstellungen schreiben: Feld ändern, leeres Feld fällt weg, andere Ziele bleiben, enabled kommt mit
  const ymlText = ziel.api.libTargetYaml(JSON.stringify({format:1, plugins:{publish:{enabled:true, config:{targets:{
    website:{enabled:true, site_repo:"o/alt", secret:"SITE_TOKEN"}, sftp:{enabled:true}}}},
    sammelband:{enabled:true}}}), "publish", "website", {site_repo:"o/neu", secret:""}, false);
  const written = JSON.parse(ymlText);
  assert.equal(written.plugins.publish.config.targets.website.site_repo, "o/neu");
  assert.equal(written.plugins.publish.config.targets.website.enabled, false);
  assert.equal(written.plugins.publish.config.targets.website.secret, undefined, "leeres Feld wird entfernt");
  assert.equal(written.plugins.publish.config.targets.sftp.enabled, true, "andere Ziele bleiben");
  assert.equal(written.plugins.sammelband.enabled, true, "andere Plugins bleiben");
  assert.equal(written.plugins.publish.enabled, true, "der Plugin-Schalter bleibt");
  // Knöpfe starten die Action publish.yml (Q586): dispatch mit Ziel und apply, „Jetzt veröffentlichen“ fragt vorher.
  const dispatch = [], clip = [];
  ziel.ctx.navigator = {clipboard:{writeText: async t => clip.push(t)}};
  ziel.ctx.GW_PORTS.git.dispatch = async (file, ref, inputs) => { dispatch.push({file, ref, inputs}); };
  const cardEl = {dataset:{plugin:"publish", target:"website"}};
  let res = await ziel.api.libTargetRun(cardEl, false);
  assert.equal(res.started, true);
  assert.deepEqual(JSON.parse(JSON.stringify(dispatch[0])), {file:"publish.yml", ref:"main", inputs:{target:"website", apply:"false"}});
  assert.equal(clip.length, 0, "bei gestarteter Action wird nichts kopiert");
  res = await ziel.api.libTargetRun(cardEl, true);
  assert.equal(res.started, true);
  assert.equal(dispatch[1].inputs.apply, "true");
  ziel.ctx.confirm = () => false;
  res = await ziel.api.libTargetRun(cardEl, true);
  assert.equal(res.cancelled, true, "ohne Rückfrage wird nichts veröffentlicht");
  assert.equal(dispatch.length, 2);
  ziel.ctx.confirm = () => true;
  // Lässt sich die Action nicht starten (fehlt oder kein Recht „Actions“), bleibt der Befehl als Rückfall.
  ziel.ctx.GW_PORTS.git.dispatch = async () => { throw {status:404, message:"Not Found"}; };
  res = await ziel.api.libTargetRun(cardEl, false);
  assert.equal(res.started, undefined);
  assert.match(res.command, /library-run publish \. --target website/);
  assert.equal(res.copied, true);
  assert.equal(clip.length, 1, "der Befehl landet in der Zwischenablage");
  res = await ziel.api.libTargetRun(cardEl, true);
  assert.match(clip[1], /--apply$/, "Rückfall veröffentlicht mit --apply");

  console.log("bibliothek-reiter.test.cjs: ok");
})();
