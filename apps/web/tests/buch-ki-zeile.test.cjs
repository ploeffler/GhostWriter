// Buchformular: dieselben KI-Zugangszeilen wie Bibliothek und Serie (#1440, Q346). Aufruf: node apps/web/tests/buch-ki-zeile.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const harness = require("./harness-web.cjs");
const ROOT = path.join(__dirname, "..", "..", "..");
const SCHEMA = fs.readFileSync(path.join(ROOT, "schemas", "ghostwriter.schema.json"), "utf8");
const GY = "project:\n  title: \"Test\"\n  language: de\nai_providers:\n  default:\n    provider: anthropic\n    model: claude-x\nstructure:\n  chapters: []\n";
function make(o){
  o = o || {};
  const files = {"ghostwriter.yml":GY, "schemas/ghostwriter.schema.json":SCHEMA}, els = {}, calls = [], saved = [];
  const ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a", series:"ser-alt"}, cfg:{ai_providers:{default:{provider:"anthropic", model:"claude-x"}}}, view:"project"}, SET:{},
    window:{scrollTo(){}}, esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), busy(){}, crumbs(){}, msgBox:() => "", errText:e => e.message, console,
    base: () => ({}), here: () => ({view:"project"}), confirm: () => true, needWrite(){}, roleWhy: () => "", KI_SRV_DEFAULT:"http://127.0.0.1:3000/api",
    $: id => (els[id] = els[id] || {innerHTML:"", textContent:"", onclick:null, value:"", checked:false, type:"text"}),
    document:{addEventListener(){}, getElementById:() => null, querySelectorAll:() => []},
    store:{get:() => null, set(){}},
    getFile: async p => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p], sha:"sha-" + files[p].length}; },
    prepareWork: async () => "ghostwriter/buch/a",
    changed: (f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commit: async (fs_, message, opts) => { calls.push({files:fs_.map(f => f.path), message, action:opts.action}); return {}; },
    savedMsg: w => ({kind:"ok", html:w}), failMsg: e => ({kind:"err", html:e.message}), show: v => calls.push({show:v}), form: (n, d) => calls.push({form:n, data:d}),
    GW_PORTS:{git:{account:async () => ({user_id:1, key:"k", login:"o"}), listDir:async () => { throw {status:404}; }}, actions:{},
      series:{aiSave:async (sid, block) => { saved.push({sid, block}); return block; }}}};
  harness.run(ctx, ["vendor/js-yaml.min.js"]); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  harness.settings(ctx, "PS_EXTRA, psExtraOpen, psExtraRender, kiSeriesCard, kiSaveSeriesAccesses, kizTabelle, KI_ACCESS_DEFS, kiAccessRaw, kiSeriesAi, kiAccessStatus, SET", null, ["projekt-einstellungen-web.js"]);
  ctx.api.els = els; ctx.api.saved = saved;
  ctx.librarySettingsView = () => "lib";
  return ctx;
}
(async () => {
  let ctx = make(), api = ctx.api;
  // Bibliothek: Basis mit beiden Zugängen, eigener Server mit URL, OpenHands ist Chef
  api.SET.aiLib = {accesses:{openhands:{enabled:true, model:"lib-m", boss:true}, local:{enabled:true, model:"lib-local", base_url:"http://lib:3000/api"}}};
  api.SET.aiSeries = {ai:{accesses:{openhands:{model:"ser-m"}}}};

  // Buch: dieselben Zeilen, wirksame Werte mit Herkunft, URL in der Zeile des eigenen Servers
  await api.psExtraOpen("provider");
  assert.equal(ctx.S.view, "project-settings-extra");
  let h = api.els.app.innerHTML;
  assert.match(h, /<b>KI-Verbindungen<\/b>/, "eigene Überschrift der Zeilen");
  assert.match(h, /<\/td><td>ser-m<div class="dim">/, "Modell der Serie ist wirksam");
  assert.match(h, /aus Serie oder Bibliothek/, "Herkunft genannt");
  assert.match(h, /http:\/\/lib:3000\/api/, "URL des eigenen Servers in seiner Zeile");
  assert.match(h, /Chef/, "Chef sichtbar");
  assert.equal(/<input id="ki-buch-model/.test(h), false, "im Buch keine Eingabefelder für die Zeilen");
  assert.match(h, /<select class="in" id="ki-prov">/, "Anbieterauswahl des Buchs bleibt");
  assert.match(h, /<input id="ki-model" class="in" type="text" value="claude-x"/, "Modell des Buchs bleibt");

  // Serie: dieselben Zeilen mit erben/an/aus, geerbter Wert als Platzhalter
  h = api.kiSeriesCard();
  assert.match(h, /KI-Verbindungen der Serie „ser-alt“/);
  assert.match(h, /id="ki-ser-on-openhands"[\s\S]*?<option value=""[\s\S]*?>erben \(an\)<\/option>/);
  assert.match(h, /id="ki-ser-model-openhands"[^>]*value="ser-m"/, "eigener Wert der Serie steht im Feld");
  assert.match(h, /id="ki-ser-model-local"[^>]*value=""[^>]*placeholder="lib-local"/, "geerbtes Modell als Platzhalter");
  assert.match(h, /id="ki-ser-url-local"[^>]*value=""[^>]*placeholder="http:\/\/lib:3000\/api"/, "geerbte URL als Platzhalter");
  assert.match(h, /data-act="ki-series-save"/);

  // Überschreiben speichern: ein Block für series.yml, nur die gesetzten Felder
  ctx.$("ki-ser-on-local").value = "an";
  ctx.$("ki-ser-model-local").value = "ser-local";
  ctx.$("ki-ser-url-local").value = "http://ser:8080/api";
  ctx.$("ki-ser-boss-local").type = "checkbox"; ctx.$("ki-ser-boss-local").checked = true;
  await api.kiSaveSeriesAccesses();
  assert.equal(api.saved.length, 1); assert.equal(api.saved[0].sid, "ser-alt");
  assert.deepEqual(JSON.parse(JSON.stringify(api.saved[0].block)), {accesses:{local:{enabled:true, model:"ser-local", base_url:"http://ser:8080/api", boss:true}, openhands:{boss:false}}, default_provider:"local"}, "Chef der Serie wechselt; der geerbte Chef wird ausdrücklich zurückgenommen");
  assert.match(ctx.S.msg.html, /KI-Verbindungen der Serie „ser-alt“ gespeichert/);
  assert.match(ctx.S.msg.html, /Wirksam: Eigener Server/, "wirksame Verbindung wird belegt");
  assert.match(ctx.S.msg.html, /ser-local/);
  assert.equal(api.SET.aiSeries.ai.default_provider, "local", "die Ansicht übernimmt den neuen Stand");

  // Überschreibung entfernen: „erben“ schreibt nichts, der Block bleibt schlank
  ctx = make(); api = ctx.api;
  api.SET.aiLib = {accesses:{openhands:{enabled:true, model:"lib-m", boss:true}}};
  api.SET.aiSeries = {ai:{accesses:{openhands:{model:"ser-m"}}}};
  await api.psExtraOpen("provider");
  assert.match(api.els.app.innerHTML, /ser-m/);
  ctx.$("ki-ser-on-openhands").value = "";
  ctx.$("ki-ser-model-openhands").value = "";
  ctx.$("ki-ser-boss-openhands").type = "checkbox"; ctx.$("ki-ser-boss-openhands").checked = true;   // geerbter Chef bleibt
  await api.kiSaveSeriesAccesses();
  assert.deepEqual(JSON.parse(JSON.stringify(api.saved[0].block)), {accesses:{}}, "ohne Überschreibung bleibt der Block leer");
  assert.equal(api.SET.aiSeries.ai, undefined, "der ai-Block verschwindet wieder (fehlt = erben)");
  await api.psExtraOpen("provider");
  assert.match(api.els.app.innerHTML, /lib-m/, "danach gilt wieder die Bibliothek");
  assert.doesNotMatch(api.els.app.innerHTML, /ser-m/);
  console.log("buch-ki-zeile.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
