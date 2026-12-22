// Reiter „Connectoren“ in den Einstellungen (#1715, Q466): Registrierung, Klicks, Token-Maske,
// Prüfen ohne Modellaufruf. Aufruf: node apps/web/tests/connectoren-einstellungen.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const mem = {}, app = {innerHTML:""}, listeners = {}, els = {}, calls = [];
const ctx = {
  S:{view:"connect", owner:"o", repo:"r"}, esc:s => String(s), $:id => id === "app" ? app : (els[id] || null),
  store:{get:k => k in mem ? mem[k] : null, set:(k, v) => { mem[k] = String(v); }},
  crumbs(){}, busy(){}, msgBox:() => "", errList:() => [], token:() => "t",
  setConn:async () => ({login:"p", repo:"o/r", perms:{pull:true, push:true}, rate:null, expires:""}),
  setDevice:async () => ({storageUsed:1048576, storageQuota:10485760, persisted:true}),
  setStore:async () => ({unsaved:0, bytes:0, hull:0}),
  fetch:async (url, opt) => { calls.push({url, opt}); return {ok:true, status:200, json:async () => ({functions:[]})}; },
  ansData:async () => ({state:"none"}), ansCard:() => "",
  verText:() => ({warn:false, text:"App 1.0"}), VER:{ver:null, repo:""}, APP_VERSION:"1.0",
  RUN:{repoMsg:null, focus:null}, runRepoForms:() => "",
  errBrowser:() => "X · Y", NET:{online:true, github:true}, location:{origin:"https://x"},
  window:{scrollTo(){}}, document:{addEventListener:(n, f) => { listeners[n] = f; }, getElementById:() => null,
    querySelector:sel => els[sel] || null},
  GW_PORTS:{}, confirm:() => true
};
const A = harness.settings(ctx, "SET_TABS, LIBSET_TABS, setTabFrom, libsetTabFrom, libsetStatus, setStatus, settingsView, librarySettingsView, connectorenLaden, connectorFinden, connectorenGesamtLaden",
  ["ai/budget-web.js", "ai/connectoren-katalog-web.js", "ai/connectoren-web.js", "connectoren-ansicht-web.js"]);
ctx.setConn = async () => ({login:"p", repo:"o/r", perms:{pull:true, push:true}, rate:null, expires:""});
ctx.setDevice = async () => ({storageUsed:1048576, storageQuota:10485760, persisted:true});
ctx.setStore = async () => ({unsaved:0, bytes:0, hull:0});
/* Die Bibliothek-Einstellungen laden ai.yml und assistant.yml über kiReadYaml; hier genügt ein leerer Stand. */
ctx.kiReadYaml = async () => ({});
ctx.roleWhy = () => "";
ctx.getFile = async () => { throw {status:404, code:"http_404"}; };
ctx.window.jsyaml = {load: () => ({}), dump: v => JSON.stringify(v)};
function klick(dataset, extra){
  const b = {dataset, checked:extra && extra.checked, value:extra && extra.value};
  return listeners.click({target:{closest:sel => sel === "[data-act]" ? b : null}, preventDefault(){}});
}
(async () => {
  // Der Reiter steht seit #1773 in den Bibliothek-Einstellungen und öffnet den Baustein.
  assert.equal(A.libsetTabFrom("connectoren"), "connectoren");
  assert.equal(A.LIBSET_TABS.find(t => t.key === "connectoren").title, "Connectoren");
  assert.equal(A.setTabFrom("connectoren"), "", "kein Geräte-Reiter mehr");
  await A.librarySettingsView("connectoren");
  assert.match(app.innerHTML, /id="libset-connectoren"(?![^>]* hidden)/);
  assert.match(app.innerHTML, /id="gw-connectoren"/);
  assert.match(app.innerHTML, /Tavily/);
  assert.match(app.innerHTML, /Externe Dienste/);
  assert.equal(A.libsetStatus({repo:"o/r"}).connectoren.state, "none");

  // Anlegen, Token speichern (maskiert), Erlaubnisliste und Limits.
  await klick({act:"connector-neu", katalog:"tavily"});
  assert.equal(A.connectorenLaden().length, 1);
  assert.equal(A.connectorFinden("tavily").an, false, "Standard aus");
  assert.match(app.innerHTML, /data-connector-token="tavily"/);

  els['[data-connector-token="tavily"]'] = {value:"sk-test-geheim-3456"};
  await klick({act:"connector-token-save", id:"tavily"});
  assert.equal(A.connectorFinden("tavily").token, "sk-test-geheim-3456");
  assert.match(app.innerHTML, /•••• 3456/);
  assert.doesNotMatch(app.innerHTML, /sk-test-geheim-3456/, "das Token steht nie im HTML");

  els['[data-connector-erlaubnis="tavily"]'] = {value:"search, extract"};
  await klick({act:"connector-erlaubnis-save", id:"tavily"});
  assert.deepEqual(Array.from(A.connectorFinden("tavily").erlaubnis), ["search", "extract"]);

  els['[data-connector-limit-aufrufe="tavily"]'] = {value:"2"};
  els['[data-connector-limit-eur="tavily"]'] = {value:""};
  await klick({act:"connector-limit-save", id:"tavily"});
  assert.equal(A.connectorFinden("tavily").limit_aufrufe, 2);

  els['[data-connector-aufrufe-lauf="tavily"]'] = {value:"1"};
  await klick({act:"connector-lauf-save", id:"tavily"});
  assert.equal(A.connectorFinden("tavily").aufrufe_lauf, 1);

  // Hauptschalter an, Zuweisung, Gesamtlimit.
  await klick({act:"connector-an", id:"tavily"}, {checked:true});
  assert.equal(A.connectorFinden("tavily").an, true);
  assert.equal(A.libsetStatus({repo:"o/r"}).connectoren.state, "ok", "mit Token, Erlaubnis und Limit ist der Connector bereit");
  await klick({act:"connector-zuweisung", id:"tavily", verbindung:"anthropic"}, {checked:true});
  assert.deepEqual(Array.from(A.connectorFinden("tavily").zuweisungen), ["anthropic"]);
  els["[data-connector-gesamt-aufrufe]"] = {value:"5"};
  els["[data-connector-gesamt-eur]"] = {value:"0"};
  await klick({act:"connector-gesamt-save"});
  assert.equal(A.connectorenGesamtLaden().limit_aufrufe, 5);

  // Prüfen ruft genau tools/list auf, kein Modell.
  calls.length = 0;
  ctx.fetch = async (url, opt) => {
    if (url === "faehigkeiten.json") return {ok:true, status:200, json:async () => ({functions:[]})};
    calls.push({url, opt}); return {ok:true, status:200, json:async () => ({result:{tools:[{name:"search"}]}})};
  };
  await klick({act:"connector-pruefen", id:"tavily"});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://mcp.tavily.com/mcp/");
  assert.equal(calls[0].opt.method, "POST");
  assert.match(calls[0].opt.body, /"tools\/list"/);
  assert.doesNotMatch(calls[0].opt.body, /messages|completion|model/i, "kein Modellaufruf");
  assert.equal(calls[0].opt.headers.Authorization, "Bearer sk-test-geheim-3456");
  assert.match(app.innerHTML, /1 Werkzeug gefunden/);

  // Entfernen löscht Token und Einstellungen auf diesem Gerät.
  await klick({act:"connector-entfernen", id:"tavily"});
  assert.equal(A.connectorenLaden().length, 0);
  assert.doesNotMatch(app.innerHTML, /sk-test-geheim-3456/);
  assert.match(app.innerHTML, /Aus Katalog anlegen/);
  console.log("connectoren-einstellungen.test.cjs: ok");
})();
