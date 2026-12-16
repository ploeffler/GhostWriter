// Q248 (#1162): KI-Konfiguration Repository → Serie → Buch, feldweise und mit Herkunft.
// Aufruf: node apps/web/tests/ki-konfiguration.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const harness = require("./harness-web.cjs");
const SCHEMA_AI = fs.readFileSync(path.join(__dirname, "..", "..", "..", "schemas", "ai.schema.json"), "utf8");
function make(o){
  o = o || {};
  const ctx = {
    S: Object.assign({cfg:{}}, o.S || {}), SET: Object.assign({}, o.SET || {}), esc:String, $:() => null,
    store:{get:() => null, set(){}}, document:{addEventListener(){}, getElementById:() => null}, window:{scrollTo(){}},
    GW_PORTS:{}, console, errText:e => (e && e.message) || String(e),
    getFile: o.getFile || (async () => ({text:""}))
  };
  if (o.jsyaml) ctx.window.jsyaml = o.jsyaml;
  harness.settings(ctx, "KI_ROLES, KI_ROLE_LABEL, S, SET, kiProvider, kiOriginText, kiSeriesId, kiResolveRole, kiResolveAll, kiLayerText, kiUnknownAiFields, kiReadYaml, kiConfigWarnings, kiConfigCard");
  Object.assign(ctx.api.SET, o.SET || {});
  return ctx.api;
}
/* Speichern der KI-Zugänge (#1379): echtes psCheck aus den Projekt-Einstellungen, echter YAML-Bau, nur Git und DOM sind Stubs. */
function save(o){
  o = o || {};
  const files = Object.assign({
    "ai.yml":"ai:\n  default_provider: openhands\n  default_model: deepseek-v4.1-flash\n  ai:\n    default_model: alt\n  available:\n    openhands: true\n  services:\n    - chat\n",
    "schemas/ai.schema.json":SCHEMA_AI
  }, o.ai ? {"ai.yml":o.ai} : {}, o.files || {}), calls = [], els = {};
  ["openhands", "anthropic", "google", "openai", "local"].forEach(id => {
    els["ki-access-on-" + id] = {checked:false}; els["ki-access-model-" + id] = {value:""}; els["ki-access-key-" + id] = {value:""};
    els["ki-access-boss-" + id] = {checked:false}; els["ki-access-url-" + id] = {value:""};
  });
  els["ki-access-on-openhands"].checked = true; els["ki-access-model-openhands"].value = "deepseek-v4.1-flash"; els["ki-access-boss-openhands"].checked = true;
  const ctx = {
    S:{owner:"ploeffler", repo:"GhostWriter", view:"library-settings"}, GW_PORTS:{actions:{}, views:{}}, console, Date, JSON, Object, Set, Number, String,
    esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), $:id => els[id] || null,
    store:{get:() => null, set(){}}, document:{addEventListener(){}, querySelectorAll:() => [], getElementById:() => null}, window:{scrollTo(){}},
    needWrite(){}, roleWhy:() => o.roleWhy || "", confirm:() => o.confirm !== false, defaultBranch:async () => "main",
    getFile:async p => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p]}; },
    changed:(f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commitDefault:async (list, message, action) => { calls.push({files:list.map(f => f.path), message, action}); list.forEach(f => { files[f.path] = f.content; }); return {}; }
  };
  harness.run(ctx, ["vendor/js-yaml.min.js"]);
  ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  const api = harness.settings(ctx, "SET, kiSaveAccesses, kiAiKnownFields, kiAiRebuild, KI_AI_KNOWN_FALLBACK", ["projekt-einstellungen-web.js"]);
  ctx.librarySettingsView = () => calls.push({library:true});
  return {ctx, files, calls, api};
}
const saveApi = save().api;
(async () => {
  // Buch schlägt Serie und Repository; Serie füllt fehlende Felder; Repository ist die unterste Dateiebene.
  let api = make({
    S:{book:{branch:"buch/a", series:"ser-a"}, cfg:{ai_providers:{
      default:{provider:"anthropic", model:"buch-modell"},
      research:{provider:"openai"},
      fact_check:{provider:"google"}
    }}},
    SET:{aiSeries:{ai_providers:{
      default:{model:"serien-modell"},
      research:{provider:"openai", model:"serien-recherche"},
      writing:{provider:"google", model:"serien-schreiben"}
    }}, aiLib:{default_provider:"anthropic", default_model:"repo-modell", roles:{revision:{provider:"google", model:"repo-ueberarbeiten"}}},
      providers:{model_defaults:{google:{fact_check:{model:"programm-fakten"}}}}}
  });
  assert.equal(api.kiSeriesId(), "ser-a");
  let r = api.kiResolveRole("default");
  assert.deepEqual({p:r.provider, po:r.providerOrigin, m:r.model, mo:r.modelOrigin}, {p:"anthropic", po:"book", m:"buch-modell", mo:"book"});
  r = api.kiResolveRole("research");
  assert.deepEqual({p:r.provider, po:r.providerOrigin, m:r.model, mo:r.modelOrigin}, {p:"openai", po:"book", m:"serien-recherche", mo:"series"});
  r = api.kiResolveRole("writing");
  assert.deepEqual({p:r.provider, po:r.providerOrigin, m:r.model, mo:r.modelOrigin}, {p:"google", po:"series", m:"serien-schreiben", mo:"series"});
  r = api.kiResolveRole("revision");
  assert.deepEqual({p:r.provider, po:r.providerOrigin, m:r.model, mo:r.modelOrigin}, {p:"google", po:"library", m:"repo-ueberarbeiten", mo:"library"});
  r = api.kiResolveRole("fact_check");
  assert.deepEqual({p:r.provider, po:r.providerOrigin, m:r.model, mo:r.modelOrigin}, {p:"google", po:"book", m:"programm-fakten", mo:"program"});
  assert.equal(api.kiProvider().origin, "book");
  assert.equal(api.kiOriginText("series"), "aus Serie");
  assert.equal(api.kiLayerText("library"), "aus Repository");

  // Kein Modell eines anderen Anbieters erben: Buch nennt anthropic, Repository nur openai.
  api = make({
    S:{book:{branch:"buch/a", series:"ser-a"}, cfg:{ai_providers:{default:{provider:"anthropic"}}}},
    SET:{aiSeries:{}, aiLib:{default_provider:"openai", default_model:"openai-repo"}, providers:{model_defaults:{anthropic:{default:{model:"anthropic-programm"}}}}}
  });
  r = api.kiResolveRole("default");
  assert.deepEqual({p:r.provider, m:r.model, mo:r.modelOrigin}, {p:"anthropic", m:"anthropic-programm", mo:"program"});

  // Serie allein: Anbieter und Modell aus der Serie; ohne Serie bleibt die Ebene leer.
  api = make({S:{book:{branch:"buch/a", series:"ser-a"}, cfg:{}}, SET:{aiSeries:{ai_providers:{default:{provider:"google", model:"serien-modell"}}}}});
  r = api.kiResolveRole("default");
  assert.deepEqual({p:r.provider, m:r.model, o:r.origin}, {p:"google", m:"serien-modell", o:"series"});
  api = make({S:{book:{branch:"buch/a"}, cfg:{}}, SET:{aiLib:{default_provider:"anthropic", default_model:"repo", roles:{revision:{provider:"openai", model:"repo"}}}}});
  assert.equal(api.kiResolveRole("default").origin, "library");
  assert.equal(api.kiSeriesId(), "");

  // Herkunft je Feld in der Karte; unbekannte Felder und kaputtes YAML werden als Warnung gesammelt, nie als Abbruch.
  api = make({
    S:{book:{branch:"buch/a", series:"ser-a"}, cfg:{ai_providers:{default:{provider:"anthropic", model:"buch"}}}},
    SET:{aiSeries:{ai_providers:{default:{provider:"anthropic", model:"serie"}, writing:{provider:"google", model:"serie"}, foo:{provider:"x"}}}, aiLib:{default_provider:"anthropic", default_model:"repo", roles:{revision:{provider:"openai", model:"repo"}}}}
  });
  const card = api.kiConfigCard();
  assert.match(card, /KI-Konfiguration: Repository → Serie → Buch/);
  assert.match(card, /aus Buch/); assert.match(card, /aus Serie/); assert.match(card, /aus Repository/);
  assert.match(api.kiConfigWarnings().join(" "), /unbekannte KI-Felder: foo/);

  api = make({getFile:async () => ({text:"kaputt: ["}), jsyaml:{load:() => { throw new Error("YAML kaputt"); }}});
  api.SET.aiWarn = [];
  let d = await api.kiReadYaml("ai.yml", "ai.yml");
  assert.deepEqual(Object.keys(d), []);
  assert.match(api.SET.aiWarn.join(" "), /ai\.yml: YAML kaputt/);
  let options;
  api = make({getFile:async (...args) => { options = args[4]; return null; }, jsyaml:{load:() => { throw new Error("fehlende Datei darf nicht geparst werden"); }}});
  api.SET.aiWarn = [];
  await api.kiReadYaml("ai.yml", "ai.yml");
  assert.deepEqual(api.SET.aiWarn, [], "fehlende Datei ist kein Fehler");

  assert.equal(options.optional, true);
  assert.match(api.kiConfigWarnings().join(" "), /Bibliotheksstandard fehlt/);
  api = make({getFile:async () => { throw {code:"http_403", message:"Zugriff verweigert"}; }, jsyaml:{load:() => ({})}});
  api.SET.aiWarn = [];
  await api.kiReadYaml("ai.yml", "ai.yml");
  assert.match(api.SET.aiWarn.join(" "), /Zugriff verweigert/);

  // Speichern der KI-Zugänge (#1379): das ai-Objekt neu bauen, Altfelder übergangen und benannt
  const known = Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "..", "schemas", "ai.schema.json"), "utf8")).properties.ai.properties);
  assert.equal(saveApi.KI_AI_KNOWN_FALLBACK.slice().sort().join(), known.slice().sort().join(), "Rückfallliste und Schema bleiben gleich");
  assert.equal(saveApi.kiAiKnownFields(JSON.parse(SCHEMA_AI)).slice().sort().join(), known.slice().sort().join());
  assert.equal(saveApi.kiAiKnownFields(null).join(), saveApi.KI_AI_KNOWN_FALLBACK.join(), "ohne Schema gilt der Rückfall");
  assert.equal(JSON.stringify(saveApi.kiAiRebuild({default_provider:"openhands", ai:{alt:true}, services:[1]}, known)), JSON.stringify({ai:{default_provider:"openhands"}, skipped:["ai", "services"]}));

  let s = save();
  await s.api.kiSaveAccesses();
  let ai = s.ctx.window.jsyaml.load(s.files["ai.yml"]).ai;
  assert.deepEqual(Object.keys(ai).filter(k => !known.includes(k)), [], "keine unbekannten Felder im Ergebnis");
  assert.equal("ai" in ai, false); assert.equal("available" in ai, false);
  assert.equal(ai.default_provider, "openhands"); assert.equal(ai.default_model, "deepseek-v4.1-flash");
  assert.equal(ai.accesses.openhands.enabled, true); assert.equal(ai.accesses.openhands.boss, true);
  assert.equal(s.calls.filter(c => c.files).length, 1, "der Commit geht durch");
  assert.match(s.ctx.S.msg.html, /Übergangen \(unbekannte Felder in <code>ai\.yml<\/code>\): <code>ai<\/code>, <code>available<\/code>/);
  assert.equal("ai" in s.api.SET.aiLib, false);

  // Bekannte Felder bleiben erhalten, auch die, die das Formular nicht anfasst
  s = save({ai:"ai:\n  default_provider: anthropic\n  default_model: claude-sonnet-5-5\n  cloud_consent:\n    granted: true\n    granted_at: '2026-12-15T10:00:00Z'\n  providers:\n    openai:\n      model: gpt-6.1-sol\n  roles:\n    research:\n      provider: openai\n"});
  await s.api.kiSaveAccesses();
  ai = s.ctx.window.jsyaml.load(s.files["ai.yml"]).ai;
  assert.equal(ai.cloud_consent.granted, true);
  assert.equal(ai.providers.openai.model, "gpt-6.1-sol");
  assert.equal(ai.roles.research.provider, "openai");
  assert.equal(ai.accesses.openhands.boss, true);
  assert(!/Übergangen/.test(s.ctx.S.msg.html), "ohne Altfeld keine Meldung");

  // Echte Schemafehler brechen weiter ab, mit sichtbarem Feldnamen
  s = save({ai:"ai:\n  default_provider: openhands\nfremd: 1\n"});
  await assert.rejects(() => s.api.kiSaveAccesses(), e => /KI-Zugänge nicht gespeichert: .*unbekanntes Feld „fremd“/.test(e.message));
  assert.equal(s.calls.filter(c => c.files).length, 0);

  console.log("ki-konfiguration.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
