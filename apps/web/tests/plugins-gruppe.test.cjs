// Plugins-Gruppe in den Einstellungen (#816, Q30): je Buch ein- und ausschalten, Herkunft und Stand zeigen.
// Aufruf: node apps/web/tests/plugins-gruppe.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");

const GY = "# Kommentar bleibt\nproject:\n  book_type: Reiseführer\nplugins:\n  film:\n    use_library: true   # gemeinsamer Bestand\n    # Region folgt unten\nstructure:\n  chapters: []\n";
const MANIFEST = "plugins:\n  defaults:\n    base: [leserunde, veroeffentlichen]\n    book_types:\n      guide: [reiseführer, wanderführer]\n    meta:\n      leserunde:\n        title: {de: Leserunde, en: Reading round}\n        description: {de: Testleser-Runden, en: Test-reader rounds}\n      erinnerung:\n        title: {de: Erinnerung}\n        description: {de: Nur auf Deutsch}\n";
const FILM = "name: film\ntitle: {de: Film, en: Film}\nversion: 0.1.0\ndescription: {de: Teaser und Kurzfilm, en: Teaser}\nsettings:\n  type: object\n  required: [region]\n  properties:\n    region:\n      type: string\n      title: {de: Region, en: Region}\n      description: {de: Zielgebiet des Films, en: Film region}\n    level:\n      type: string\n      title: {de: Stufe}\n      enum: [leicht, streng]\n    count:\n      type: integer\n      minimum: 1\n    strict:\n      type: boolean\n    options:\n      type: object\n";
const GUIDE = "name: guide\ntitle: {de: Guide, en: Guide}\nversion: 0.2.0\ndescription: {de: Revierführer, en: Guide}\n";

function make(o){
  o = o || {};
  const files = Object.assign({"ghostwriter.yml":GY, "ghostwriter-manifest.yml":MANIFEST,
    ".ghostwriter/plugins/film/plugin.yml":FILM, ".ghostwriter/plugins/guide/plugin.yml":GUIDE}, o.files || {}), calls = [];
  const ctx = {
    S:o.S || {book:{branch:"buch/a"}, readRef:"buch/a", cfg:{project:{book_type:"Reiseführer"}, plugins:{film:{use_library:true}}}},
    window:{}, document:{addEventListener(){}, querySelectorAll:sel => /data-plugin-field/.test(sel) ? (o.fields || []) : (o.boxes || []), getElementById(){ return null; }},
    esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    $:() => null, store:{get:k => k === "gw.lang" ? (o.lang || "de") : null, set(){}}, fetch:async () => ({json:async () => ({functions:[]})}), console, busy(){},
    confirm:() => o.confirm !== false, roleWhy:() => o.roleWhy || "", prepareWork:async () => "ghostwriter/buch/a",
    getFile:async p => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p], sha:"sha-" + files[p].length}; },
    changed:(f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commit:async (list, message, opts) => { calls.push({files:list.map(f => f.path), message, action:opts.action}); list.forEach(f => { files[f.path] = f.content; }); return {}; },
    savedMsg:w => ({kind:"ok", html:w}), failMsg:e => ({kind:"err", html:e.message}),
    GW_PORTS:{git:{listDir:async dir => {
      if (dir === ".ghostwriter/plugins") return [{name:"film", type:"dir"}, {name:"guide", type:"dir"}];
      if (dir === "plugins") return [{name:"erinnerung", type:"dir"}];
      throw {status:404};
    }}}
  };
  harness.run(ctx, ["vendor/js-yaml.min.js"]);
  ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  harness.settings(ctx, "pluginStatus, pluginNames, pluginData, pluginBody, pluginSettingSet, savePlugins, savePluginSettings, SET_GROUPS", ["projekt-einstellungen-web.js"]);
  ctx.settingsView = () => { calls.push({settings:true}); };
  return {ctx, files, calls, api:ctx.api};
}

(async () => {
  // Ohne Buch: nur ein Hinweis, kein Plugin-Zugriff
  let m = make({S:{}});
  assert.equal(JSON.stringify(m.api.pluginStatus()), JSON.stringify({state:"none", text:"nur im Buch"}));
  assert.match(m.api.pluginBody({book:false, rows:[]}), /Öffne zuerst ein Buch/);

  // Mit Buch: eingeschaltet, vorgeschlagen, eingespielt und eigene Daten zusammenführen
  m = make();
  assert.equal(JSON.stringify(m.api.pluginStatus()), JSON.stringify({state:"ok", text:"1 eingeschaltet"}));
  const pd = await m.api.pluginData();
  assert.equal(JSON.stringify(pd.rows.map(r => r.name)), JSON.stringify(["erinnerung", "film", "guide", "leserunde", "veroeffentlichen"]));
  const film = pd.rows.find(r => r.name === "film"), guide = pd.rows.find(r => r.name === "guide"), erinnerung = pd.rows.find(r => r.name === "erinnerung"), leserunde = pd.rows.find(r => r.name === "leserunde"), veroeffentlichen = pd.rows.find(r => r.name === "veroeffentlichen");
  assert.equal(JSON.stringify({enabled:film.enabled, installed:film.installed, title:film.title, version:film.version, own:film.own}), JSON.stringify({enabled:true, installed:true, title:"Film", version:"0.1.0", own:["use_library"]}));
  assert.equal(film.description, "Teaser und Kurzfilm", "eingespielte Beschreibung");
  assert.equal(JSON.stringify({enabled:guide.enabled, origin:guide.origin, reason:guide.reason, installed:guide.installed}), JSON.stringify({enabled:false, origin:"default", reason:"book_type", installed:true}));
  assert.equal(JSON.stringify({enabled:erinnerung.enabled, origin:erinnerung.origin, data:erinnerung.data}), JSON.stringify({enabled:false, origin:"unset", data:true}));
  assert.equal(JSON.stringify({title:leserunde.title, description:leserunde.description}), JSON.stringify({title:"Leserunde", description:"Testleser-Runden"}), "nur vorgeschlagen: Metadaten aus dem Manifest");
  assert.equal(JSON.stringify({title:veroeffentlichen.title, description:veroeffentlichen.description}), JSON.stringify({title:"veroeffentlichen", description:""}), "ohne Metadaten bleibt der technische Name");
  assert.equal(m.ctx.S.pluginsSeen.text, GY);

  const html = m.api.pluginBody(pd);
  assert.match(html, /data-plugin="film" checked/);
  assert.match(html, /data-plugin="guide"/);
  assert.match(html, /<b>Leserunde<\/b>/);
  assert.match(html, /Testleser-Runden/);
  assert.match(html, /keine Beschreibung hinterlegt/);
  assert.match(html, /Vorschlag Buchtyp/);
  assert.match(html, /Daten vorhanden/);
  assert.match(html, /eigene Einstellungen: use_library/);
  assert.match(html, /data-act="set-plugins-save"/);
  assert.match(html, /data-act="lib-plugin-config"/);
  assert.match(html, /id="plugin-cfg-film"/);
  assert.match(html, /data-plugin-field="region"/);
  assert.match(html, /Pflichtfeld/);
  assert.match(html, /nicht konfiguriert: region/);
  assert.match(html, /data-plugin-field="level"/);
  assert.match(html, /data-plugin-kind="number"/);
  assert.match(html, /data-plugin-kind="bool"/);
  assert.match(html, /data-plugin-kind="json"/);
  assert.doesNotMatch(html, /id="plugin-cfg-guide"/, "ausgeschaltete Plugins haben kein Formular");

  // Einstellungen speichern: nur das geänderte Feld, Kommentare bleiben
  m = make({fields:[{dataset:{pluginField:"region", pluginKind:"text"}, value:"Adria"}]});
  await m.api.pluginData();
  await m.api.savePluginSettings("film");
  const sentCfg = m.calls.find(c => c.files);
  assert.deepEqual(sentCfg, {files:["ghostwriter.yml"], message:"Plugin film: Einstellungen geändert", action:"project.plugins.update"});
  const saved = m.ctx.window.jsyaml.load(m.files["ghostwriter.yml"]);
  assert.equal(saved.plugins.film.region, "Adria");
  assert.equal(saved.plugins.film.use_library, true);
  assert.match(m.files["ghostwriter.yml"], /# Kommentar bleibt/);
  assert.match(m.files["ghostwriter.yml"], /# gemeinsamer Bestand/);
  assert.match(m.files["ghostwriter.yml"], /# Region folgt unten/);
  assert.equal(m.ctx.S.msg.kind, "ok");
  // Leeres Pflichtfeld wird beim Entfernen gemeldet, kein Commit
  m = make({S:{book:{branch:"buch/a"}, readRef:"buch/a", cfg:{project:{book_type:"Reiseführer"}, plugins:{film:{use_library:true, region:"Adria"}}}},
    files:{"ghostwriter.yml":GY.replace("# Region folgt unten", "region: Adria\n    # Region folgt unten")},
    fields:[{dataset:{pluginField:"region", pluginKind:"text"}, value:""}]});
  await m.api.pluginData();
  await assert.rejects(() => m.api.savePluginSettings("film"), e => /region fehlt/.test(e.message));
  assert.equal(m.calls.some(c => c.files), false);
  // Leeres optionales Feld entfernt nur diese Angabe
  m = make({S:{book:{branch:"buch/a"}, readRef:"buch/a", cfg:{project:{book_type:"Reiseführer"}, plugins:{film:{use_library:true, region:"Adria", level:"leicht"}}}},
    files:{"ghostwriter.yml":GY.replace("# Region folgt unten", "region: Adria\n    level: leicht\n    # Region folgt unten")},
    fields:[{dataset:{pluginField:"level", pluginKind:"enum"}, value:""}]});
  await m.api.pluginData();
  await m.api.savePluginSettings("film");
  const cleared = m.ctx.window.jsyaml.load(m.files["ghostwriter.yml"]);
  assert.equal("level" in cleared.plugins.film, false);
  assert.equal(cleared.plugins.film.use_library, true);

  // Ohne Schreibrecht: Formular nur lesend, Grund sichtbar
  m = make({roleWhy:"Du hast in diesem Buch nur Leserechte (Rolle Leser)."});
  const pdRead = await m.api.pluginData(), htmlRead = m.api.pluginBody(pdRead);
  assert.match(htmlRead, /nur Leserechte/);
  assert.match(htmlRead, /data-plugin-field="region"[^>]* disabled/);
  assert.match(htmlRead, /data-act="lib-plugin-save" data-plugin="film" disabled/);

  // Bediensprache Englisch: Metadaten aus dem Manifest, Rückfall bleibt die andere Sprache
  m = make({lang:"en"});
  const pdEn = await m.api.pluginData(), leserundeEn = pdEn.rows.find(r => r.name === "leserunde"), erinnerungEn = pdEn.rows.find(r => r.name === "erinnerung");
  assert.equal(JSON.stringify({title:leserundeEn.title, description:leserundeEn.description}), JSON.stringify({title:"Reading round", description:"Test-reader rounds"}));
  assert.equal(JSON.stringify({title:erinnerungEn.title, description:erinnerungEn.description}), JSON.stringify({title:"Erinnerung", description:"Nur auf Deutsch"}), "Rückfall auf die andere Sprache");

  // Nichts geändert: kein Commit
  m = make({boxes:[{checked:true, dataset:{plugin:"film"}}]});
  await m.api.savePlugins();
  assert.equal(m.calls.some(c => c.files), false);
  assert.match(m.ctx.S.msg.html, /Keine Änderung/);

  // Abgelehnte Freigabefrage: kein Commit
  m = make({confirm:false, boxes:[{checked:false, dataset:{plugin:"film"}}, {checked:true, dataset:{plugin:"guide"}}]});
  await m.api.savePlugins();
  assert.equal(m.calls.some(c => c.files), false);

  // Leser: kein Commit, verständlicher Grund
  m = make({roleWhy:"Du hast in diesem Buch nur Leserechte (Rolle Leser).", boxes:[{checked:false, dataset:{plugin:"film"}}, {checked:true, dataset:{plugin:"guide"}}]});
  await assert.rejects(() => m.api.savePlugins(), e => /nur Leserechte/.test(e.message));
  assert.equal(m.calls.some(c => c.files), false);

  // Einschalten und Ausschalten: ein Commit, nur ghostwriter.yml, Daten bleiben unangetastet
  m = make({boxes:[{checked:false, dataset:{plugin:"film"}}, {checked:true, dataset:{plugin:"guide"}}, {checked:true, dataset:{plugin:"leserunde"}}]});
  await m.api.pluginData();
  await m.api.savePlugins();
  const sent = m.calls.find(c => c.files);
  assert.deepEqual(sent, {files:["ghostwriter.yml"], message:"Plugins geändert", action:"project.plugins.update"});
  const cfg = m.ctx.window.jsyaml.load(m.files["ghostwriter.yml"]);
  assert.equal(JSON.stringify(Object.keys(cfg.plugins)), JSON.stringify(["guide", "leserunde"]));
  assert.equal(JSON.stringify(cfg.plugins.guide), "{}");
  assert.match(m.files["ghostwriter.yml"], /^# Kommentar bleibt\n/);
  assert.equal(m.ctx.S.msg.kind, "ok");
  assert.equal(m.calls.some(c => c.settings), true);

  // ghostwriter.yml inzwischen geändert: nichts überschreiben
  m = make({boxes:[{checked:false, dataset:{plugin:"film"}}]});
  await m.api.pluginData();
  m.files["ghostwriter.yml"] = GY.replace("book_type: Reiseführer", "book_type: Roman");
  await assert.rejects(() => m.api.savePlugins(), e => /inzwischen an anderer Stelle geändert/.test(e.message));
  assert.equal(m.calls.some(c => c.files), false);

  console.log("plugins-gruppe.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
