// Q248 (#1162): KI-Konfiguration Repository → Serie → Buch, feldweise und mit Herkunft.
// Aufruf: node apps/web/tests/ki-konfiguration.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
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

  console.log("ki-konfiguration.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
