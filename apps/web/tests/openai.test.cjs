// OpenAI als Verbindung (#1712, B1): Anfrage über die Responses API, Klartext, Schlüssel bleibt im Browser.
// Aufruf: node apps/web/tests/openai.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const KEY = "sk-proj-secret-1234567890";

function make(over){
  over = over || {};
  const calls = {requests: []};
  const stored = Object.assign({}, over.stored === undefined ? {"gw.ki.keys": JSON.stringify({OPENAI_API_KEY: KEY})} : over.stored);
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, AbortController, setTimeout,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      if (over.fetch) return over.fetch(url, init, calls);
      return {ok:true, status:200, json: async () => ({id:"resp_1", object:"response", status:"completed",
        model:"gpt-4o-mini",
        output:[{type:"message", role:"assistant", status:"completed",
          content:[{type:"output_text", text:"Antwort", annotations:[]}]}],
        usage:{input_tokens:12, output_tokens:3, total_tokens:15, input_tokens_details:{cached_tokens:4},
          output_tokens_details:{reasoning_tokens:0}}})};
    }
  };
  ctx.this = ctx;
  vm.createContext(ctx);
  vm.runInContext([read("ai/provider-core-web.js"), read("ai/executor-web.js"), read("ai/openai-web.js")].join("\n") +
    "\nthis.api={GW_AI, GW_EXECUTORS, GW_EXECUTOR_FEHLT, gwOpenaiKey, gwOpenaiKeyWrite, gwOpenaiKeyKind, gwOpenaiBody," +
    " gwOpenaiSend, gwOpenaiAbort, gwOpenaiConnect, gwOpenaiCheck, gwOpenaiRequest, gwOpenaiError," +
    " gwOpenaiText, gwOpenaiUsage, gwOpenaiStopReason, gwOpenaiExecutor, GW_OPENAI_URL, GW_OPENAI_MODELS_URL};", ctx);
  return {ctx, calls, api: ctx.api, stored};
}
const plain = o => JSON.parse(JSON.stringify(o));
const antwort = (obj, status) => ({ok:false, status:status || 400, json: async () => ({error:obj})});

(async () => {
  // 1. Schlüssel: liegt im Gerätespeicher dort, wo Einstellungen › KI ihn ablegt (#1709 A2)
  let t = make({stored:{}});
  assert.equal(t.api.gwOpenaiKey(), "", "ohne Eintrag kein Schlüssel");
  assert.equal(t.api.gwOpenaiKeyWrite("  " + KEY + "  "), true);
  assert.equal(t.api.gwOpenaiKey(), KEY, "getrimmt gespeichert");
  assert.equal(JSON.parse(t.stored["gw.ki.keys"]).OPENAI_API_KEY, KEY, "unter dem KEY_NAME der Verbindung");
  assert.equal(t.api.gwOpenaiKeyWrite(""), false, "leerer Wert löscht");
  assert.equal(t.api.gwOpenaiKey(), "");
  assert.equal("OPENAI_API_KEY" in JSON.parse(t.stored["gw.ki.keys"]), false, "auch im gemeinsamen Speicher gelöscht");
  // Wer den Schlüssel vor der gemeinsamen Ablage eingetragen hat, behält ihn: das eigene Feld bleibt lesbar
  t = make({stored:{gw_openai_key:KEY}});
  assert.equal(t.api.gwOpenaiKey(), KEY, "früheres Feld wird weiter gelesen");
  t = make({stored:{gw_openai_key:KEY, "gw.ki.keys":JSON.stringify({OPENAI_API_KEY:"sk-proj-neuer-schluessel"})}});
  assert.equal(t.api.gwOpenaiKey(), "sk-proj-neuer-schluessel", "die gemeinsame Ablage geht vor");
  // Ein Schlüssel, der nur in der gemeinsamen Ablage steht (Einstellungen › KI), wird benutzt
  t = make({stored:{"gw.ki.keys":JSON.stringify({OPENAI_API_KEY:KEY})}});
  assert.equal(t.api.gwOpenaiKey(), KEY, "gemeinsame Ablage genügt");
  const ausEinstellungen = await t.api.gwOpenaiConnect();
  assert.equal(ausEinstellungen.ok, true, "Verbindungstest mit dem Schlüssel aus den Einstellungen");

  // 2. Schlüsselart im Klartext (#1710), ohne den Wert zu zeigen
  assert.equal(t.api.gwOpenaiKeyKind("sk-proj-abc"), "Projekt-Schlüssel");
  assert.equal(t.api.gwOpenaiKeyKind("sk-admin-abc"), "Admin-Schlüssel");
  assert.equal(t.api.gwOpenaiKeyKind("sk-abc"), "API-Schlüssel");
  assert.equal(t.api.gwOpenaiKeyKind("sess-abc"), "Sitzungs-Token (kein API-Schlüssel)");
  assert.equal(t.api.gwOpenaiKeyKind(""), "kein Schlüssel");

  // 3. Anfrage: Responses-API, Bearer-Kopf, Modell aus GW_AI_DEFAULT_MODELS, keine Werkzeuge
  t = make();
  const out = await t.api.gwOpenaiSend({art:"chat", text:"Sag Hallo."});
  assert.equal(out.status, "ok");
  assert.equal(out.text, "Antwort");
  assert.equal(out.provider, "openai");
  assert.equal(out.stop_reason, "completed");
  assert.deepEqual(plain(out.usage), {input_tokens:12, output_tokens:3, total_tokens:15, cached_input_tokens:4, reasoning_tokens:0});
  assert.equal(out.tools_off, true, "Werkzeuge bleiben aus (#1716)");
  const req = t.calls.requests[0];
  assert.equal(req.url, t.api.GW_OPENAI_URL);
  assert.equal(req.init.method, "POST");
  assert.equal(req.init.headers.authorization, "Bearer " + KEY);
  const body = JSON.parse(req.init.body);
  assert.equal(body.model, t.api.GW_AI.models.openai, "GW_AI_DEFAULT_MODELS ist die Quelle");
  assert.equal(body.input, "Sag Hallo.");
  assert.equal(body.instructions, "Du hilfst beim Schreiben eines Buchs. Antworte knapp und auf Deutsch. Erfinde keine Stellen aus dem Buch und keine Tatsachen; was du nicht weißt, sagst du.");
  assert.equal("tools" in body, false, "keine Werkzeuge in der Anfrage");
  assert.equal(body.max_output_tokens, 4096);

  // 4. Feste Antwortform geht als json_schema hinaus
  t = make();
  await t.api.gwOpenaiSend({art:"kapitel", text:"x", schema:{type:"object", properties:{text:{type:"string"}}}});
  const mitSchema = JSON.parse(t.calls.requests[0].init.body);
  assert.equal(mitSchema.text.format.type, "json_schema");
  assert.equal(mitSchema.text.format.name, "antwort");
  assert.equal(mitSchema.text.format.strict, true);

  // 5. Ohne Schlüssel geht keine Anfrage hinaus, Klartext nennt den Weg
  t = make({stored:{}});
  const ohne = await t.api.gwOpenaiSend({art:"chat", text:"Hallo"});
  assert.equal(ohne.status, "error");
  assert.equal(ohne.error_class, "auth");
  assert.match(ohne.message, /Kein OpenAI-Schlüssel/);
  assert.match(ohne.message, /Einstellungen › KI/);
  assert.equal(t.calls.requests.length, 0);

  // 6. Fehlerarten im Klartext, Originaltext als Zusatz, nie der Schlüssel
  const faelle = [
    [401, {message:"Incorrect API key provided: " + KEY, type:"invalid_request_error"}, "auth", /abgelehnt/],
    [403, {message:"forbidden"}, "auth", /abgelehnt/],
    [429, {message:"Rate limit reached"}, "rate_limit", /bremst/],
    [400, {message:"This model's maximum context length is 128000 tokens", code:"context_length_exceeded"}, "invalid", /zu groß/],
    [500, {message:"server error"}, "unavailable", /nicht erreichbar/],
    [402, {message:"insufficient_quota"}, "budget", /Guthaben/]
  ];
  for (const [status, err, cls, text] of faelle){
    t = make({fetch: async () => antwort(err, status)});
    const r = await t.api.gwOpenaiSend({art:"chat", text:"Hallo"});
    assert.equal(r.status, "error", String(status));
    assert.equal(r.error_class, cls, String(status));
    assert.match(r.message, text, String(status));
    assert.equal(r.message.includes(KEY), false, "Schlüssel nie in der Meldung (" + status + ")");
  }
  t = make({fetch: async () => antwort({message:"Incorrect API key provided: " + KEY})});
  const gespiegelt = await t.api.gwOpenaiSend({art:"chat", text:"Hallo"});
  assert.ok(gespiegelt.message.includes("***"), "zurückgespiegelter Schlüssel wird maskiert");
  assert.equal(gespiegelt.message.includes(KEY), false);

  // 7. Netzfehler und Abbruch
  t = make({fetch: async () => { throw new TypeError("Failed to fetch"); }});
  const netz = await t.api.gwOpenaiSend({art:"chat", text:"Hallo"});
  assert.equal(netz.error_class, "unavailable");
  assert.match(netz.message, /Keine Verbindung zu OpenAI/);
  assert.equal(t.api.gwOpenaiAbort({id:"gibt-es-nicht"}), false, "unbekannter Lauf lässt sich nicht abbrechen");

  // 8. Auftragsart außerhalb der Liste: keine Anfrage, Klartext mit Verweis
  t = make();
  const fremd = await t.api.gwOpenaiSend({art:"buchweit", text:"Hallo"});
  assert.equal(fremd.status, "error");
  assert.equal(fremd.error_class, "capability_missing");
  assert.match(fremd.message, /OpenHands/);
  assert.equal(t.calls.requests.length, 0);

  // 9. Abgeschnittene Antwort wird als solche gemeldet
  t = make({fetch: async () => ({ok:true, status:200, json: async () => ({status:"incomplete",
    incomplete_details:{reason:"max_output_tokens"}, output:[{type:"message", content:[{type:"output_text", text:"halb"}]}],
    usage:{input_tokens:1, output_tokens:4096}})})});
  const halb = await t.api.gwOpenaiSend({art:"kapitel", text:"Hallo"});
  assert.equal(halb.status, "ok");
  assert.equal(halb.stop_reason, "max_tokens", "an der Ausgabegrenze abgeschnitten");

  // 9b. Alle fünf Auftragsarten laufen bis zur Antwort, jede mit ihrem eigenen Systemtext
  const arten = {
    chat: /Antworte knapp und auf Deutsch/,
    recherche: /Nenne zu jeder Aussage eine Quelle/,
    analyse: /Nenne konkrete Stellen mit kurzem Zitat/,
    kapitel: /Gib ausschließlich den überarbeiteten Text zurück/,
    figur: /antwortest in ihrer Stimme, in der ersten Person/
  };
  for (const [art, system] of Object.entries(arten)){
    t = make();
    const lauf = await t.api.gwOpenaiSend({art, text:"Ein Satz."});
    assert.equal(lauf.status, "ok", art + ": Lauf bis zur Antwort");
    assert.equal(lauf.text, "Antwort", art);
    assert.match(JSON.parse(t.calls.requests[0].init.body).instructions, system, art + ": eigener Systemtext");
  }

  // 10. Verbindungstest: winzige Anfrage, ok oder Klartext
  t = make();
  const test = await t.api.gwOpenaiConnect();
  assert.equal(test.ok, true);
  assert.equal(JSON.parse(t.calls.requests[0].init.body).max_output_tokens, 16);
  t = make({stored:{}});
  const testOhne = await t.api.gwOpenaiConnect();
  assert.equal(testOhne.ok, false);
  assert.match(testOhne.message, /Kein OpenAI-Schlüssel/);

  // 11. Anmeldung im Rahmen: OpenAI ist bekannt, OpenHands bleibt der Standard
  t = make();
  assert.ok(t.api.GW_EXECUTORS.names().includes("openai"));
  assert.equal(t.api.GW_EXECUTORS.names()[0], "openhands", "OpenHands bleibt der Standard");
  assert.equal(t.api.GW_EXECUTOR_FEHLT.openaiKey.wort, "der OpenAI-Schlüssel");

  console.log("✓ openai.test.cjs: alle Prüfungen bestanden");
})().catch(e => { console.error(e); process.exit(1); });
