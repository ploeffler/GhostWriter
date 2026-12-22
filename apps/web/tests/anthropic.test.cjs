// Anthropic-Anschluss über die Messages API (#1584, Q412): Anfrage, Antwort, Fehler, Abbruch, Schlüsselablage.
// Aufruf: node apps/web/tests/anthropic.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");

const KEY = "sk-ant-secret-123456";

function make(over){
  over = over || {};
  const calls = {requests: []};
  const stored = Object.assign({}, over.stored || {});
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    store: over.noStore ? undefined : {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      if (over.fetch) return over.fetch(url, init, calls);
      return {ok:true, status:200, json: async () => ({id:"msg_1", model:"claude-haiku-5-5", stop_reason:"end_turn",
        content:[{type:"text", text:"bereit"}], usage:{input_tokens:9, output_tokens:2}})};
    }
  };
  vm.createContext(ctx);
  vm.runInContext(read("ai/provider-core-web.js") + "\n" + read("ai/anthropic-web.js") +
    "\nthis.api={GW_AI, GW_AI_DEFAULT_MODELS, gwAnthropicKey, gwAnthropicKeyWrite, gwAnthropicRedact, gwAnthropicBody," +
    " gwAnthropicError, gwAnthropicText, gwAnthropicUsage, gwAnthropicRequest, gwAnthropicTest," +
    " GW_ANTHROPIC_URL, GW_ANTHROPIC_VERSION, GW_ANTHROPIC_KEY};", ctx);
  return {ctx, calls, stored, api: ctx.api};
}
const plain = o => JSON.parse(JSON.stringify(o));

(async () => {
  // 1. Vorgabemodell ist aktuell (#1584) und wird ohne Angabe benutzt
  let t = make({stored:{[("gw_anthropic_key")]:KEY}});
  assert.equal(t.api.GW_AI_DEFAULT_MODELS.anthropic, "claude-haiku-5-5", "Modellliste nennt das aktuelle Modell");
  const body = t.api.gwAnthropicBody({prompt:"Analysiere.", system:"Sei knapp.", temperature:0.2});
  assert.equal(body.model, "claude-haiku-5-5", "ohne Modell gilt die Vorgabe");
  assert.equal(body.max_tokens, 4096);
  assert.deepEqual(plain(body.messages), [{role:"user", content:"Analysiere."}]);
  assert.equal(body.system, "Sei knapp.");
  assert.equal(body.temperature, 0.2);
  assert.equal(t.api.gwAnthropicBody({model:"claude-sonnet-5-5", messages:[{role:"user", content:"x"}]}).model, "claude-sonnet-5-5");

  // 2. Anfrage: Adresse, Köpfe, Rumpf; Antwort wird gelesen, Verbrauch übertragen
  const answer = {id:"msg_7", model:"claude-sonnet-5-5", stop_reason:"end_turn",
    content:[{type:"text", text:"Hallo "}, {type:"text", text:"Welt"}, {type:"tool_use", id:"t"}],
    usage:{input_tokens:120, output_tokens:30, cache_read_input_tokens:100, cache_creation_input_tokens:5}};
  t = make({stored:{["gw_anthropic_key"]:KEY}, fetch: async () => ({ok:true, status:200, json: async () => answer})});
  const out = await t.api.gwAnthropicRequest({model:"claude-sonnet-5-5", prompt:"Sag Hallo.", maxTokens:64});
  assert.equal(t.calls.requests.length, 1);
  const req = t.calls.requests[0];
  assert.equal(req.url, "https://api.anthropic.com/v1/messages");
  assert.equal(req.init.method, "POST");
  assert.equal(req.init.headers["x-api-key"], KEY, "Schlüssel geht als Kopf mit");
  assert.equal(req.init.headers["anthropic-version"], "2023-06-01");
  assert.equal(req.init.headers["anthropic-dangerous-direct-browser-access"], "true", "direkter Browserzugriff ist angemeldet");
  assert.equal(req.init.headers["content-type"], "application/json");
  assert.deepEqual(plain(JSON.parse(req.init.body)), {model:"claude-sonnet-5-5", max_tokens:64, messages:[{role:"user", content:"Sag Hallo."}]});
  assert.equal(out.text, "Hallo Welt", "nur Textblöcke zählen");
  assert.equal(out.id, "msg_7");
  assert.equal(out.model, "claude-sonnet-5-5");
  assert.equal(out.stop_reason, "end_turn");
  assert.deepEqual(plain(out.usage), {input_tokens:120, output_tokens:30, cache_write_tokens:5, cached_input_tokens:100});

  // 3. Fehler im Klartext, Originaltext als Zusatz, Klasse aus dem gemeinsamen Kern
  const cases = [
    [401, {error:{message:"invalid x-api-key"}}, "auth", "Schlüssel abgelehnt"],
    [403, {error:{message:"forbidden"}}, "auth", "Schlüssel abgelehnt"],
    [402, {error:{message:"credit balance is too low"}}, "budget", "Guthaben"],
    [429, {error:{message:"rate limit"}}, "rate_limit", "bremst"],
    [413, {error:{message:"request too large"}}, "invalid", "zu groß"],
    [500, {error:{message:"boom"}}, "unavailable", "nicht erreichbar"]
  ];
  for (const [status, payload, cls, said] of cases) {
    t = make({stored:{["gw_anthropic_key"]:KEY}, fetch: async () => ({ok:false, status, json: async () => payload})});
    await assert.rejects(() => t.api.gwAnthropicRequest({prompt:"x"}), e => {
      assert.equal(e.code, "ai_lauf", status + ": Fehler der Schicht");
      assert.equal(e.error_class, cls, status + ": Klasse");
      assert.match(e.message, new RegExp(said), status + ": Klartext");
      assert.match(e.message, /Originaltext: /, status + ": Originaltext als Zusatz");
      return true;
    });
  }

  // 4. Netz und Abbruch
  t = make({stored:{["gw_anthropic_key"]:KEY}, fetch: async () => { throw new TypeError("Failed to fetch"); }});
  await assert.rejects(() => t.api.gwAnthropicRequest({prompt:"x"}),
    e => e.error_class === "unavailable" && /Keine Verbindung zu Anthropic/.test(e.message));
  t = make({stored:{["gw_anthropic_key"]:KEY}, fetch: async () => { const e = new Error("aborted"); e.name = "AbortError"; throw e; }});
  await assert.rejects(() => t.api.gwAnthropicRequest({prompt:"x", signal:{aborted:true}}),
    e => /abgebrochen/i.test(e.message));

  // 5. Ohne Schlüssel: kein Aufruf, Klartext mit dem Ort der Einstellung
  t = make({});
  await assert.rejects(() => t.api.gwAnthropicRequest({prompt:"x"}),
    e => e.error_class === "auth" && /Kein Anthropic-Schlüssel hinterlegt/.test(e.message) && /nur in diesem Browser/.test(e.message));
  assert.equal(t.calls.requests.length, 0, "ohne Schlüssel geht keine Anfrage hinaus");

  // 6. Der Schlüssel steht in keiner Meldung, auch wenn der Anbieter ihn zurückspiegelt
  t = make({stored:{["gw_anthropic_key"]:KEY}, fetch: async () => ({ok:false, status:400,
    json: async () => ({error:{message:"bad key " + KEY + " for request"}})})});
  const failed = await t.api.gwAnthropicRequest({prompt:"x"}).then(() => null, e => e);
  assert.equal(failed.message.includes(KEY), false, "Schlüssel nie in der Meldung");
  assert.match(failed.message, /\*\*\*/, "stattdessen maskiert");
  assert.equal(failed.original.includes(KEY), false, "auch der Originaltext ist bereinigt");
  assert.equal(t.api.gwAnthropicRedact("a " + KEY + " b", KEY), "a *** b");
  assert.equal(t.api.gwAnthropicRedact("kurz", "kurz"), "kurz", "zu kurze Treffer bleiben stehen, sonst würde Alltagstext zerstört");

  // 7. Schlüsselablage: nur in diesem Browser, leerer Wert löscht, ohne Speicher kein Absturz
  t = make({});
  assert.equal(t.api.gwAnthropicKeyWrite("  " + KEY + "  "), true);
  assert.equal(JSON.parse(t.stored["gw.ki.keys"]).ANTHROPIC_API_KEY, KEY, "Leerzeichen außen abgeschnitten, gemeinsame Ablage");
  assert.equal(t.stored.gw_anthropic_key, "", "altes Feld wird bereinigt");
  assert.equal(t.api.gwAnthropicKey(), KEY);
  assert.equal(t.api.gwAnthropicKeyWrite(""), false);
  assert.equal(t.api.gwAnthropicKey(), "");
  t = make({noStore:true});
  assert.equal(t.api.gwAnthropicKey(), "");
  assert.equal(t.api.gwAnthropicKeyWrite(KEY), false);

  // 8. Verbindungstest: kleine Anfrage, ok oder Klartext, nie der Schlüssel
  t = make({stored:{["gw_anthropic_key"]:KEY}});
  const good = await t.api.gwAnthropicTest({});
  assert.deepEqual(plain({ok:good.ok, model:good.model, text:good.text}), {ok:true, model:"claude-haiku-5-5", text:"bereit"});
  assert.ok(JSON.parse(t.calls.requests[0].init.body).max_tokens <= 64, "Verbindungstest bleibt klein");
  assert.equal(JSON.stringify(good).includes(KEY), false);
  t = make({stored:{["gw_anthropic_key"]:KEY}, fetch: async () => ({ok:false, status:401, json: async () => ({error:{message:"invalid x-api-key"}})})});
  const bad = await t.api.gwAnthropicTest({});
  assert.equal(bad.ok, false);
  assert.equal(bad.error_class, "auth");
  assert.match(bad.message, /Schlüssel abgelehnt/);
  assert.equal(JSON.stringify(bad).includes(KEY), false, "auch der Test nennt den Schlüssel nicht");
  const none = await make({}).api.gwAnthropicTest({});
  assert.equal(none.ok, false);
  assert.match(none.message, /Kein Anthropic-Schlüssel/);

  // 9. Nichts wird mitgeschrieben: kein console-Aufruf im Modul
  const src = read("ai/anthropic-web.js");
  assert.equal(/console\./.test(src), false, "kein Protokoll im Modul");

  console.log("anthropic.test.cjs: ok");
})();
