// Google-Anschluss über die Gemini API (#1713, B2): Anfrage, Antwort, Fehler, Abbruch, Schlüsselablage.
// Aufruf: node apps/web/tests/google.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const KEY = "AIzaSyTestKey1234567890abcdefghijklmno";

function make(over){
  over = over || {};
  const calls = {requests: []};
  const stored = Object.assign({}, over.stored === undefined ? {gw_google_key: KEY} : over.stored);
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    AbortController, setTimeout, URIError,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      if (over.fetch) return over.fetch(url, init, calls);
      return {ok:true, status:200, json: async () => ({modelVersion:"gemini-2.0-flash",
        candidates:[{content:{parts:[{text:"bereit"}]}, finishReason:"STOP"}],
        usageMetadata:{promptTokenCount:9, candidatesTokenCount:2}})};
    }
  };
  vm.createContext(ctx);
  vm.runInContext(read("ai/provider-core-web.js") + "\n" + read("ai/google-web.js") +
    "\nthis.api={GW_AI, GW_AI_DEFAULT_MODELS, gwGoogleKey, gwGoogleKeyWrite, gwGoogleRedact, gwGoogleKeyKind," +
    " gwGoogleBody, gwGoogleContents, gwGoogleError, gwGoogleText, gwGoogleStop, gwGoogleUsage, gwGoogleRequest," +
    " gwGoogleTest, gwGoogleConnect, gwGoogleSend, gwGoogleAbort, GW_GOOGLE_HINWEIS," +
    " GW_GOOGLE_BASE, GW_GOOGLE_KEY, GW_GOOGLE_TASKS};", ctx);
  return {ctx, calls, stored, api: ctx.api};
}
const plain = o => JSON.parse(JSON.stringify(o));

(async () => {
  // 1. Vorgabemodell aus dem gemeinsamen Kern, Modellname ohne „models/“, Hinweis an einer Stelle
  let t = make();
  assert.equal(t.api.GW_AI_DEFAULT_MODELS.google, "gemini-2.0-flash");
  const body = t.api.gwGoogleBody({text:"Analysiere.", system:"Sei knapp.", temperature:0.2});
  assert.deepEqual(plain(body.contents), [{role:"user", parts:[{text:"Analysiere."}]}]);
  assert.deepEqual(plain(body.systemInstruction), {parts:[{text:"Sei knapp."}]});
  assert.equal(body.generationConfig.temperature, 0.2);
  assert.equal(body.generationConfig.maxOutputTokens, 4096);
  assert.deepEqual(plain(t.api.gwGoogleContents([{role:"user", content:"a"}, {role:"assistant", content:"b"}])),
    [{role:"user", parts:[{text:"a"}]}, {role:"model", parts:[{text:"b"}]}]);
  assert.match(t.api.GW_GOOGLE_HINWEIS, /serverseitige Schlüssel/);
  assert.match(t.api.GW_GOOGLE_HINWEIS, /bleibt in diesem Browser/);

  // 2. Schlüssel: nur im Browserspeicher, leerer Wert löscht ihn
  assert.equal(t.api.gwGoogleKey(), KEY);
  t.api.gwGoogleKeyWrite("");
  assert.equal(t.api.gwGoogleKey(), "");
  assert.equal(t.api.gwGoogleKeyWrite(KEY), true);
  assert.equal(JSON.parse(t.stored["gw.ki.keys"]).GEMINI_API_KEY, KEY);
  assert.equal(t.stored.gw_google_key, "", "altes Feld wird nicht mehr beschrieben");
  assert.equal(t.api.GW_GOOGLE_KEY, "gw_google_key");

  // 3. Anfrage: Adresse, Kopf mit x-goog-api-key, Schlüssel nicht im Rumpf
  t = make();
  let out = await t.api.gwGoogleSend({art:"chat", text:"Prüfe", model:"gemini-2.5-pro"});
  const req = t.calls.requests[0];
  assert.equal(req.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent");
  assert.equal(req.init.method, "POST");
  assert.equal(req.init.headers["x-goog-api-key"], KEY);
  assert.equal(req.init.headers["content-type"], "application/json");
  assert.equal(String(req.init.body).includes(KEY), false, "der Schlüssel steht nie im Rumpf");
  assert.equal(out.provider, "google");
  assert.equal(out.status, "ok");
  assert.equal(out.text, "bereit");
  assert.equal(out.stop_reason, "STOP");
  assert.equal(out.model, "gemini-2.0-flash");
  assert.deepEqual(plain(out.usage), {input_tokens:9, output_tokens:2});
  assert.equal(typeof out.duration_ms, "number");

  // 4. Denkteile zählen nicht als Antwort; Grenze nennt sich beim Namen
  t = make({fetch: async () => ({ok:true, status:200, json: async () => ({candidates:[{finishReason:"MAX_TOKENS",
    content:{parts:[{text:"Teil"}]}, }], usageMetadata:{promptTokenCount:5, candidatesTokenCount:64, thoughtsTokenCount:7}})})});
  out = await t.api.gwGoogleSend({art:"chat", text:"x"});
  assert.equal(out.text, "Teil");
  assert.equal(out.stop_reason, "MAX_TOKENS", "die Ausgabegrenze bleibt sichtbar");
  assert.deepEqual(plain(out.usage), {input_tokens:5, output_tokens:64, reasoning_tokens:7});
  const think = make({fetch: async () => ({ok:true, status:200, json: async () => ({candidates:[{finishReason:"STOP",
    content:{parts:[{text:"gedacht", thought:true}, {text:"sichtbar"}]}}]})})});
  assert.equal((await think.api.gwGoogleSend({art:"chat", text:"x"})).text, "sichtbar");

  // 5. Fehler im Klartext, nie mit Schlüssel
  const fail = (status, payload) => make({fetch: async () => ({ok:false, status, json: async () => payload})});
  let f = fail(400, {error:{code:400, status:"INVALID_ARGUMENT", message:"API key not valid. Please pass a valid API key. " + KEY}});
  let res = await f.api.gwGoogleSend({art:"chat", text:"x"});
  assert.equal(res.status, "error");
  assert.equal(res.error_class, "auth");
  assert.match(res.message, /Schlüssel abgelehnt/);
  assert.equal(res.message.includes(KEY), false, "der Schlüssel wird maskiert");
  assert.match(res.message, /\*\*\*/);
  f = fail(403, {error:{message:"Permission denied " + KEY}});
  res = await f.api.gwGoogleSend({art:"chat", text:"x"});
  assert.match(res.message, /Schlüssel abgelehnt|Sicherheitsgründen/);
  assert.equal(res.message.includes(KEY), false);
  f = fail(429, {error:{message:"Quota exceeded for quota metric 'GenerateContent requests'"}});
  res = await f.api.gwGoogleSend({art:"chat", text:"x"});
  assert.equal(res.error_class, "quota", "erschöpftes Kontingent ist kein Bremsen, sondern eine Grenze");
  assert.match(res.message, /Kontingent/);
  f = fail(404, {error:{message:"models/nix is not found for API version v1beta"}});
  res = await f.api.gwGoogleSend({art:"chat", text:"x"});
  assert.match(res.message, /kennt Google nicht/);
  f = fail(503, {error:{message:"The model is overloaded"}});
  res = await f.api.gwGoogleSend({art:"chat", text:"x"});
  assert.equal(res.error_class, "unavailable");
  f = make({fetch: async () => { throw new TypeError("Failed to fetch"); }});
  res = await f.api.gwGoogleSend({art:"chat", text:"x"});
  assert.equal(res.error_class, "unavailable");
  assert.match(res.message, /Keine Verbindung zu Google/);

  // 6. Ohne Schlüssel startet nichts; die Meldung nennt den Weg
  f = make({stored:{}});
  res = await f.api.gwGoogleSend({art:"chat", text:"x"});
  assert.equal(res.status, "error");
  assert.equal(res.error_class, "auth");
  assert.match(res.message, /Kein Google-Schlüssel hinterlegt/);
  assert.equal(f.calls.requests.length, 0, "ohne Schlüssel geht keine Anfrage hinaus");

  // 7. Verbindungstest: winzige Anfrage, Klartext statt Schlüssel
  t = make();
  let test = await t.api.gwGoogleConnect();
  assert.equal(test.ok, true);
  assert.equal(test.text, "bereit");
  assert.equal(JSON.parse(t.calls.requests[0].init.body).generationConfig.maxOutputTokens, 16, "Test bleibt winzig");
  t = make({fetch: async () => ({ok:false, status:401, json: async () => ({error:{message:"bad key " + KEY}})})});
  test = await t.api.gwGoogleConnect();
  assert.equal(test.ok, false);
  assert.equal(test.message.includes(KEY), false);

  // 8. Abbruch: ein unbekannter Lauf lässt sich nicht abbrechen, die Meldung bleibt ehrlich
  t = make();
  assert.equal(t.api.gwGoogleAbort({id:"gibt-es-nicht"}), false);
  assert.equal(t.api.gwGoogleAbort(null), false);

  // 9. Unbekannte Auftragsart meldet die Grenze, bevor etwas hinausgeht
  t = make();
  out = await t.api.gwGoogleSend({art:"buchweit", text:"x"});
  assert.equal(out.status, "error");
  assert.equal(out.error_class, "capability_missing");
  assert.equal(t.calls.requests.length, 0);

  // 10. Schlüsselart im Klartext
  assert.equal(t.api.gwGoogleKeyKind(KEY), "API-Schlüssel");
  assert.equal(t.api.gwGoogleKeyKind("ya29.a0AfH6SMBexample"), "OAuth-Zugangstoken (kein API-Schlüssel)");
  assert.equal(t.api.gwGoogleKeyKind("nur-quatsch"), "unbekannte Schlüsselart");
  assert.equal(t.api.gwGoogleKeyKind(""), "");

  console.log("google.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
