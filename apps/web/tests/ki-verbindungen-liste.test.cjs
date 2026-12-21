// KI-Verbindungen als Liste (#1709, A2): Übernahme der alten fünf Zugänge, Anlegen, Umsortieren, Löschen.
// Aufruf: node apps/web/tests/ki-verbindungen-liste.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const J = x => JSON.parse(JSON.stringify(x));

function make(o){
  o = o || {};
  const calls = [];
  const ctx = {
    S: {cfg:{ai_providers:{}}}, SET: {aiLib:o.aiLib || {}}, store: {get: () => null, set(){}},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), $: () => null,
    document: {addEventListener(){}, getElementById: () => null}, window: {scrollTo(){}},
    settingsView(){}, librarySettingsView(){}, GW_PORTS: {}, console, confirm: () => o.confirm !== false,
    fetch: async () => ({ok:true, status:200, json: async () => ({data:[]})})
  };
  harness.settings(ctx, "KI_ACCESS_TYPES, KI_ACCESS_DEFS, kiAccessRaw, kiAccessRows, kiAccessList, kiAccessCard, kiAccessAdd, kiAccessDel, kiAccessType, kiAccessStatus, kiSaveAccesses, SET, S");
  ctx.api.SET.aiLib = o.aiLib || {};
  ctx.librarySettingsView = () => {}; ctx.settingsView = () => {};
  if (o.inputs) ctx.$ = id => ({value:(o.inputs[id] === undefined ? "" : o.inputs[id]), checked:o.inputs[id] === true, type:o.inputs[id] === true ? "checkbox" : "text"});
  if (o.files !== undefined){
    ctx.defaultBranch = async () => "main";
    ctx.getFile = async p => ({text:p === "ai.yml" ? (o.files["ai.yml"] || "") : (o.files[p] || JSON.stringify({type:"object"}))});
    ctx.window.jsyaml = {load: text => o.loaded || {}, dump: d => JSON.stringify(d)};
    ctx.psCheck = (sc, v, path, errors) => { calls.push({psCheck:path}); if (o.check) o.check(v, errors); };
    ctx.changed = (files, orig) => Object.entries(files).filter(([p, c]) => c !== orig[p]).map(([p, content]) => ({path:p, content}));
    ctx.commitDefault = async (files, message, action) => { calls.push({files:files.map(f => f.path), message, action, content:files[0].content}); };
    ctx.needWrite = () => {};
    ctx.roleWhy = () => "";
  }
  return {ctx, calls, api:ctx.api};
}

(async () => {
  // Übernahme: die alten fünf Zugänge stehen unverändert da, der bisherige Chef bekommt Position 1 (#1709)
  const ALT = {default_provider:"local", default_model:"qwen",
    accesses:{openhands:{enabled:false, model:"oh-m", key_name:"OPENHANDS_API_KEY"},
      anthropic:{enabled:true, model:"claude-m", key_name:"ANTHROPIC_API_KEY"},
      google:{enabled:true, model:"gemini-m", key_name:"GEMINI_API_KEY"},
      openai:{enabled:false, model:"gpt-m", key_name:"OPENAI_API_KEY"},
      local:{enabled:true, boss:true, model:"qwen", key_name:"LOCAL_API_KEY", base_url:"http://srv:3000/api"}}};
  let {api} = make({aiLib:ALT});
  let rows = api.kiAccessRows();
  assert.deepEqual(J(rows.map(r => r.id)), ["local","openhands","anthropic","google","openai"], "der bisherige Chef steht vorn, dann die übrigen");
  assert.deepEqual(J(rows.map(r => r.platz)), [1,2,3,4,5], "Positionen werden lückenlos vergeben");
  assert.equal(rows[0].type, "openai_compatible", "der eigene Server ist eine OpenAI-kompatible Verbindung");
  assert.equal(rows[1].type, "openhands"); assert.equal(rows[2].type, "anthropic");
  assert.equal(rows[0].name, "Eigener Server (OpenAI-kompatibel)", "Name aus der Vorgabe");
  assert.equal(rows[0].model, "qwen"); assert.equal(rows[0].key_name, "LOCAL_API_KEY"); assert.equal(rows[0].base_url, "http://srv:3000/api");
  assert.equal(rows[2].model, "claude-m", "gespeicherte Werte bleiben");
  assert.deepEqual(J(api.kiAccessRows()), J(rows), "die Übernahme ist wiederholbar und ändert nichts");
  assert.equal(rows.filter(r => r.deletable).length, 0, "die eingebauten Verbindungen lassen sich nicht löschen");

  // Wirksame Liste: Position 1 ist der Chef, „an“ kommt aus der Datei
  let list = api.kiAccessList();
  assert.equal(list.filter(a => a.boss).length, 1);
  assert.equal(list.find(a => a.boss).id, "local");
  assert.equal(list.find(a => a.id === "anthropic").enabled, true);
  assert.equal(list.find(a => a.id === "openai").enabled, false);

  // Neu: ai.yml mit Positionen und Arten — die Reihenfolge der Datei zählt, nicht der Katalog
  const NEU = {accesses:{
    openhands:{enabled:true, type:"openhands", position:3, key_name:"OPENHANDS_API_KEY"},
    anthropic:{enabled:false, type:"anthropic", position:2, key_name:"ANTHROPIC_API_KEY"},
    "compat-2":{enabled:true, type:"openai_compatible", name:"Open WebUI", position:1, key_name:"WEBUI_KEY", base_url:"http://webui:8080/api"},
    "compat-3":{enabled:false, type:"openai_compatible", name:"Ollama", position:4, key_name:"OLLAMA_KEY", base_url:"http://ollama:11434/v1"}}};
  ({api} = make({aiLib:NEU}));
  rows = api.kiAccessRows();
  assert.deepEqual(J(rows.map(r => r.name)), ["Open WebUI","Anthropic","OpenHands","Ollama","Google","OpenAI","Eigener Server (OpenAI-kompatibel)"], "Positionen sortieren, die festen Arten bleiben sichtbar");
  assert.deepEqual(J(rows.map(r => r.id)), ["compat-2","anthropic","openhands","compat-3","google","openai","local"]);
  assert.equal(rows.filter(r => r.deletable).map(r => r.id).join(","), "compat-2,compat-3", "nur angelegte Verbindungen lassen sich löschen");
  const karte = api.kiAccessCard();
  assert.match(karte, /data-act="ki-access-add"/, "Weg zum Anlegen");
  assert.match(karte, /id="ki-access-name-compat-2"[^>]*value="Open WebUI"/, "Name ist änderbar");
  assert.match(karte, /id="ki-access-url-compat-3"[^>]*value="http:\/\/ollama:11434\/v1"/, "Adresse steht in ihrer Zeile");
  assert.match(karte, /data-act="ki-access-del" data-id="compat-2"/);
  assert.equal(/data-act="ki-access-del" data-id="openhands"/.test(karte), false, "feste Arten werden ausgeschaltet, nicht gelöscht");
  assert.match(karte, /id="ki-access-pos-compat-2"[^>]*value="1"/, "Position steht als Zahl");

  // Anlegen und Löschen wirken erst beim Speichern (#1709)
  ({api} = make({aiLib:ALT}));
  api.kiAccessAdd();
  api.kiAccessAdd();
  rows = api.kiAccessRows();
  assert.deepEqual(J(rows.map(r => r.id)), ["local","openhands","anthropic","google","openai","compat-2","compat-3"], "zwei OpenAI-kompatible angelegt");
  assert.deepEqual(J(rows.slice(-2).map(r => r.name)), ["OpenAI-kompatibel 2","OpenAI-kompatibel 3"]);
  assert.equal("compat-2" in api.SET.aiLib.accesses, false, "angelegt wird nur im Speicher, noch nicht in ai.yml");
  api.kiAccessDel("compat-3");
  assert.equal(api.kiAccessRows().some(r => r.id === "compat-3"), false, "gelöscht verschwindet aus der Liste");
  assert.throws(() => api.kiAccessDel("openhands"), e => /nur ausschalten/.test(e.message));

  // Speichern: Positionen 1..n, Art und Name in ai.yml, Chef ist die erste eingeschaltete Verbindung
  const inputs = {"ki-access-on-local":true, "ki-access-model-local":"qwen3", "ki-access-key-local":"LOCAL_API_KEY", "ki-access-url-local":"http://srv:3000/api", "ki-access-name-local":"Eigener Server", "ki-access-pos-local":"2",
    "ki-access-on-openhands":false, "ki-access-model-openhands":"", "ki-access-key-openhands":"OPENHANDS_API_KEY", "ki-access-pos-openhands":"1",
    "ki-access-on-anthropic":true, "ki-access-model-anthropic":"claude-x", "ki-access-key-anthropic":"ANTHROPIC_API_KEY", "ki-access-pos-anthropic":"3",
    "ki-access-on-google":false, "ki-access-key-google":"GEMINI_API_KEY", "ki-access-pos-google":"4",
    "ki-access-on-openai":false, "ki-access-key-openai":"OPENAI_API_KEY", "ki-access-pos-openai":"5",
    "ki-access-on-compat-2":true, "ki-access-name-compat-2":"Open WebUI", "ki-access-model-compat-2":"qwen", "ki-access-key-compat-2":"WEBUI_KEY", "ki-access-url-compat-2":"http://webui:8080/api", "ki-access-pos-compat-2":"6"};
  let lib = make({aiLib:ALT, inputs, files:{"ai.yml":"ai:\n  default_provider: local\n"}, loaded:{ai:{default_provider:"local", accesses:ALT.accesses}}});
  lib.api.kiAccessAdd();                       // compat-2 anlegen
  await lib.api.kiSaveAccesses();
  const saved = lib.calls.find(c => c.files);
  assert.equal(saved.files.join(","), "ai.yml");
  assert.equal(saved.message, "KI-Verbindungen der Bibliothek geändert");
  assert.equal(saved.action, "project.providers.update");
  const ai = JSON.parse(saved.content).ai;
  assert.deepEqual(J(Object.entries(ai.accesses).map(([k, v]) => [k, v.position])), [["openhands",1],["local",2],["anthropic",3],["google",4],["openai",5],["compat-2",6]], "Positionen lückenlos in der gewählten Reihenfolge");
  assert.equal(ai.accesses.openhands.boss, undefined, "Chef ist die erste eingeschaltete, nicht Position 1");
  assert.equal(ai.accesses.local.boss, true);
  assert.equal(ai.default_provider, "local");
  assert.equal(ai.default_model, "qwen3");
  assert.equal(ai.accesses.local.type, "openai_compatible");
  assert.equal(ai.accesses.local.name, "Eigener Server");
  assert.equal(ai.accesses["compat-2"].name, "Open WebUI");
  assert.equal(ai.accesses["compat-2"].base_url, "http://webui:8080/api");
  assert.equal(ai.accesses.openhands.type, "openhands");
  assert.equal(ai.local_server.url, "http://srv:3000/api");
  assert.equal(JSON.stringify(ai).includes("sk-"), false, "kein Schlüsselwert in ai.yml");
  assert.equal(lib.api.SET.accessExtra.length, 0, "nach dem Speichern ist nichts mehr vorgemerkt");

  // Löschen wird beim Speichern übernommen: die Verbindung verschwindet aus ai.yml
  lib = make({aiLib:NEU, inputs:{"ki-access-on-openhands":true, "ki-access-key-openhands":"OPENHANDS_API_KEY", "ki-access-pos-openhands":"1"},
    files:{"ai.yml":"ai:\n  accesses: {}\n"}, loaded:{ai:{accesses:NEU.accesses}}});
  lib.api.kiAccessDel("compat-3");
  await lib.api.kiSaveAccesses();
  const ai2 = JSON.parse(lib.calls.find(c => c.files).content).ai;
  assert.equal("compat-3" in ai2.accesses, false, "gelöschte Verbindung steht nicht mehr in ai.yml");
  assert.equal(ai2.accesses.openhands.boss, true);

  // Fehler: OpenAI-kompatible Verbindung ohne Adresse wird nicht gespeichert
  lib = make({aiLib:ALT, inputs:{"ki-access-on-compat-2":true, "ki-access-name-compat-2":"Ohne Adresse", "ki-access-key-compat-2":"K"},
    files:{"ai.yml":"ai:\n  accesses: {}\n"}, loaded:{ai:{accesses:ALT.accesses}}});
  lib.api.kiAccessAdd();
  await assert.rejects(() => lib.api.kiSaveAccesses(), e => /Ohne Adresse fehlt die Adresse/.test(e.message));
  assert.equal(lib.calls.some(c => c.files), false, "kein Commit bei fehlender Adresse");

  // Abgelehnte Freigabe: kein Commit
  lib = make({aiLib:ALT, confirm:false, inputs:{"ki-access-on-local":true, "ki-access-key-local":"LOCAL_API_KEY", "ki-access-url-local":"http://srv/api", "ki-access-pos-local":"1"},
    files:{"ai.yml":"ai:\n  accesses: {}\n"}, loaded:{ai:{accesses:ALT.accesses}}});
  await lib.api.kiSaveAccesses();
  assert.equal(lib.calls.some(c => c.files), false, "ohne Freigabe nichts schreiben");
  console.log("ki-verbindungen-liste.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
