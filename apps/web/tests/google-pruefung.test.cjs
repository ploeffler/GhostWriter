// Kostenlose Prüfung der Google-Verbindung für die Übersicht (#1713 B2, Q445 A3): nur Lesen, keine Tokens.
// Aufruf: node apps/web/tests/google-pruefung.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const KEY = "AIzaSyTestKey1234567890abcdefghijklmno";
const LIST = {models:[
  {name:"models/gemini-2.5-pro", displayName:"Gemini 2.5 Pro", inputTokenLimit:1048576, outputTokenLimit:65536,
    supportedGenerationMethods:["generateContent","countTokens"]},
  {name:"models/gemini-2.0-flash", displayName:"Gemini 2.0 Flash", inputTokenLimit:1048576, outputTokenLimit:8192,
    supportedGenerationMethods:["generateContent","countTokens"]}
]};

function make(over){
  over = over || {};
  const calls = {requests: []};
  const stored = Object.assign({}, over.stored === undefined ? {gw_google_key: KEY} : over.stored);
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      if (over.fetch) return over.fetch(url, init);
      return {ok:true, status:200, json: async () => LIST};
    }
  };
  vm.createContext(ctx);
  vm.runInContext(read("ai/provider-core-web.js") + "\n" + read("ai/google-web.js") +
    "\nthis.api={gwGoogleCheck, gwGoogleModels, gwGoogleKeyKind};", ctx);
  return {api:ctx.api, calls, stored};
}
const plain = o => JSON.parse(JSON.stringify(o));

(async () => {
  // 1. Prüfung liest nur die Modellliste: kein Modellaufruf, keine Tokens
  let t = make();
  const r = await t.api.gwGoogleCheck({model:"gemini-2.0-flash"});
  assert.equal(t.calls.requests.length, 1);
  const req = t.calls.requests[0];
  assert.equal(req.url, "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200");
  assert.equal(req.init.method, "GET", "die Prüfung liest nur");
  assert.equal(req.url.includes("generateContent"), false, "kein Modellaufruf, also kostenlos");
  assert.equal(req.init.body, undefined, "kein Rumpf, keine Tokens");
  assert.equal(req.init.headers["x-goog-api-key"], KEY);
  assert.equal(r.ok, true);
  assert.equal(r.state, "ok");
  assert.equal(r.count, 2);
  assert.equal(r.key_kind, "API-Schlüssel");
  assert.equal(r.model_ok, true, "das gesetzte Modell steht in der Liste");
  assert.equal(typeof r.latency_ms, "number");
  assert.match(r.message, /Google antwortet in \d+ ms/);
  assert.match(r.message, /API-Schlüssel/);
  assert.match(r.message, /gemini-2\.0-flash steht in der Liste/);
  assert.match(r.message, /Abkündigungsdaten nennt die Modellliste nicht/, "„nicht abfragbar“ wird gesagt");
  assert.equal(r.message.includes(KEY), false, "der Schlüssel taucht nie auf");
  assert.deepEqual(plain(r.models.map(m => m.id)).slice(0, 1), ["gemini-2.5-pro"]);
  const first = r.models[0];
  assert.equal(first.input_tokens, 1048576, "die Liste bringt echte Grenzen mit");
  assert.deepEqual(plain(first.methods), ["generateContent", "countTokens"]);

  // 2. Modell nicht in der Liste: das Urteil sagt es, ohne zu raten
  t = make();
  const fremd = await t.api.gwGoogleCheck({model:"gibt-es-nicht"});
  assert.equal(fremd.ok, true);
  assert.equal(fremd.model_ok, false);
  assert.match(fremd.message, /gibt-es-nicht steht nicht in der Liste \(2 abfragbar\)/);

  // 3. Ohne Angabe gilt die Vorgabe des gemeinsamen Kerns – und die wird geprüft
  t = make();
  const ohne = await t.api.gwGoogleCheck({model:""});
  assert.equal(ohne.model, "gemini-2.0-flash", "ohne Angabe gilt das Vorgabemodell");
  assert.equal(ohne.model_ok, true);
  assert.match(ohne.message, /gemini-2\.0-flash steht in der Liste/);

  // 4. Ohne Schlüssel: „nicht eingerichtet“, kein Netzaufruf, der Weg steht im Klartext
  t = make({stored:{}});
  const leer = await t.api.gwGoogleCheck();
  assert.equal(t.calls.requests.length, 0, "ohne Schlüssel geht nichts hinaus");
  assert.equal(leer.ok, false);
  assert.equal(leer.state, "missing");
  assert.equal(leer.error_class, "auth");
  assert.match(leer.message, /Nicht eingerichtet/);
  assert.match(leer.message, /Einstellungen › KI|serverseitige Schlüssel/);

  // 5. Falscher Schlüssel: Fehler mit Klartext, maskiert, Schlüsselart ehrlich
  t = make({fetch: async () => ({ok:false, status:400, json: async () => ({error:{status:"INVALID_ARGUMENT",
    message:"API key not valid. Please pass a valid API key. " + KEY}})})});
  const falsch = await t.api.gwGoogleCheck({model:"gemini-2.0-flash"});
  assert.equal(falsch.ok, false);
  assert.equal(falsch.state, "error");
  assert.equal(falsch.error_class, "auth");
  assert.match(falsch.message, /Schlüssel abgelehnt/);
  assert.equal(falsch.message.includes(KEY), false);
  assert.equal(falsch.key_kind, "API-Schlüssel", "die Schlüsselart steht auch beim Fehler");

  // 6. Abo-Token statt API-Schlüssel: die Prüfung sagt es im Klartext
  t = make({stored:{gw_google_key:"ya29.a0AfH6SMBexample"}});
  const abo = await t.api.gwGoogleCheck({model:"gemini-2.0-flash"});
  assert.equal(abo.key_kind, "OAuth-Zugangstoken (kein API-Schlüssel)");
  assert.match(abo.message, /kein API-Schlüssel/);

  // 7. Netz weg: Fehler, kein Absturz
  t = make({fetch: async () => { throw new TypeError("Failed to fetch"); }});
  const netz = await t.api.gwGoogleCheck();
  assert.equal(netz.ok, false);
  assert.equal(netz.error_class, "unavailable");
  assert.match(netz.message, /Keine Verbindung zu Google/);

  // 8. Modellliste ohne Urteil: dieselbe Abfrage, eigene Form
  t = make();
  const liste = await t.api.gwGoogleModels();
  assert.equal(liste.ok, true);
  assert.equal(liste.count, 2);
  assert.equal(liste.message, "");
  t = make({stored:{}});
  const keine = await t.api.gwGoogleModels();
  assert.equal(keine.ok, false);
  assert.equal(keine.error_class, "auth");
  assert.match(keine.message, /Kein Google-Schlüssel hinterlegt/);

  console.log("google-pruefung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
