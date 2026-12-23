// Gemeinsamer Weg der „Sofort“-Aktionen (#1870, Teil A): S.sample über die eingeschalteten Dienste.
// Netz, Schlüsselspeicher und Verbindungsliste sind gestellt; alles andere ist der echte Code aus ai/.
// Kein Echtlauf: jede Anfrage geht an eine nachgebildete Antwort, es wird kein Schlüssel eines Anbieters benutzt.
// Aufruf: node apps/web/tests/sofort-gemeinsamer-weg.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const SK_ANT = "sk-ant-test-1234567890", SK_OAI = "sk-test-openai-1234567890";

const zeile = (id, type, over) => Object.assign({id, type, enabled:true, name:id, model:"", key_name:"",
  base_url:"", position:0, platz:0, limit_runs:20}, over || {});

/* Ein Prüfstand: Verbindungen, Schlüssel, Zustimmung und die nachgebildeten Antworten des Netzes. */
function make(over){
  over = over || {};
  const calls = [];
  const keys = Object.assign({ANTHROPIC_API_KEY:SK_ANT, OPENAI_API_KEY:SK_OAI}, over.keys || {});
  const stored = {"gw.ki.keys":JSON.stringify(keys)};
  const rows = over.rows || [zeile("anthropic", "anthropic", {name:"Anthropic", model:"claude-haiku-5-5", position:1})];
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, AbortController, setTimeout, clearTimeout,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.push({url, body:init && init.body ? JSON.parse(init.body) : null, headers:(init && init.headers) || {}});
      if (over.fetch) return over.fetch(url, init, calls);
      if (/anthropic/.test(url)) return {ok:true, status:200, json: async () => ({id:"msg_1", model:"claude-haiku-5-5",
        stop_reason:"end_turn", content:[{type:"text", text:"Antwort von Anthropic"}], usage:{input_tokens:100, output_tokens:20}})};
      return {ok:true, status:200, json: async () => ({id:"resp_1", model:"gpt-4o-mini",
        output:[{type:"message", content:[{type:"output_text", text:"Antwort von OpenAI"}]}], usage:{input_tokens:80, output_tokens:10}})};
    },
    S: {book:{branch:"buch/x"}, sec:{id:"sec-01"}},
    GW_PORTS: {},
    kiAccessList: () => rows.map(r => Object.assign({}, r)),
    kiAccessType: row => String((row && (row.type || row.id)) || ""),
    kiKeyValue: name => ctx.gwKiKey(name),
    kiResolveRole: () => ({provider:"", model:""}),
    KI_DEFAULT_MODELS: {anthropic:"claude-haiku-5-5", openai:"gpt-4o-mini", google:"gemini-2.0-flash"},
    ohConsentOk: () => over.consent !== false,
    ohConsentLoad: async () => null,
    ohConsentWhy: () => "Die Bibliothek hat die Cloud-Übertragung nicht erlaubt; der Haken steht in den Bucheinstellungen.",
    esc: s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;"}[c]))
  };
  vm.createContext(ctx);
  vm.runInContext(read("ai/provider-core-web.js") + "\n" + read("ai/executor-web.js") + "\n" +
    read("ai/anthropic-web.js") + "\n" + read("ai/openai-web.js") + "\n" + read("ai/budget-web.js") + "\n" +
    read("ai/lauf-anschluss-web.js") + "\n" + read("ai/sofort-web.js") +
    "\nthis.api = {GW_PORTS, gwSofortSample, gwSofortBereit, gwSofortGrund, gwSofortFehler, gwSofortMeldung," +
    " gwSofortSetupHtml, gwSofortAuffrischen, gwSofortAufgabe, gwSofortKette, gwSofortErste, gwSofortDa," +
    " aiLaufMitRueckfall, aiLaufNurDirekt, aiLaufVerbindungen, budgetLaden, aiLaufAnschluss};", ctx);
  // GW_PORTS.ai ist in der App der Anschluss aus ports-web.js; hier derselbe Anschluss ohne DOM.
  ctx.GW_PORTS.ai = ctx.api.aiLaufAnschluss();
  return {ctx, calls, api: ctx.api, stored, rows};
}
const plain = v => JSON.parse(JSON.stringify(v));
async function fehler(p){
  try { await p; } catch (e) { return e; }
  return null;
}

(async () => {
  // 1. Ohne Dienst, der direkt antwortet: kein S.sample, Grund im Klartext, Weg zu den Einstellungen
  let t = make({rows:[zeile("openhands", "openhands", {name:"OpenHands", position:1})]});
  assert.equal(t.api.gwSofortBereit(), false, "OpenHands antwortet nicht direkt in der App");
  assert.equal(t.api.gwSofortKette().length, 0);
  assert.match(t.api.gwSofortGrund(), /Einstellungen › KI/);
  assert.match(t.api.gwSofortGrund(), /OpenHands und die GitHub-Action/);
  assert.match(t.api.gwSofortMeldung(), /data-act="set-ai-setup"/, "die Meldung führt zu den Einstellungen");
  let e = await fehler(t.api.gwSofortSample([{role:"user", content:"Frage"}]));
  assert.equal(e && e.code, "ai_setup"); assert.equal(e && e.einstellungen, "ki");
  assert.equal(t.calls.length, 0, "ohne Dienst geht keine Anfrage hinaus");
  // Derselbe Auftrag über die Kette: OpenHands fällt mit nurDirekt aus, statt einen Agentenlauf zu starten
  e = await fehler(t.api.aiLaufMitRueckfall("Frage", {nurDirekt:true}));
  assert.equal(e && e.code, "ai_setup", "OpenHands wird für „Sofort“ nicht gestartet");
  // Ohne nurDirekt bleibt OpenHands der Weg (die anderen Ansichten ändern sich nicht)
  assert.equal(t.api.aiLaufNurDirekt([zeile("openhands", "openhands")], {}).length, 1);

  // 2. Ein Dienst (Anthropic): Frage geht als Auftrag hinaus, Antwort kommt zurück
  t = make();
  assert.equal(t.api.gwSofortBereit(), true);
  assert.equal(t.api.gwSofortErste().name, "Anthropic");
  let gesehen = "";
  const r = await t.api.gwSofortSample([{role:"user", content:"Wie klingt der Einstieg?"}], {onText:x => { gesehen = x.text; }});
  assert.equal(r.text, "Antwort von Anthropic");
  assert.equal(gesehen, "Antwort von Anthropic", "die Ansicht bekommt den Text am Ende");
  assert.equal(r.model, "claude-haiku-5-5");
  assert.equal(r.usage.output_tokens, 20);
  assert.equal(t.calls.length, 1);
  assert.equal(t.calls[0].url, "https://api.anthropic.com/v1/messages");
  assert.equal(t.calls[0].body.model, "claude-haiku-5-5", "Modell kommt aus der Verbindung");
  assert.equal(t.calls[0].body.messages[0].content, "Wie klingt der Einstieg?");
  assert.ok(t.calls[0].body.max_tokens > 0);
  assert.ok(!String(JSON.stringify(t.calls[0].body)).includes(SK_ANT), "der Schlüssel steht nie im Rumpf");
  // Der Lauf zählt gegen das Tageslimit der Verbindung
  assert.equal(JSON.parse(t.stored["gw_ai_budget"]).rows.anthropic.runs, 1);

  // 3. Die Reihenfolge der Verbindungen entscheidet, nicht die Ansicht: OpenAI (Position 1) vor Anthropic
  t = make({rows:[zeile("openai", "openai", {name:"OpenAI", position:1}), zeile("anthropic", "anthropic", {name:"Anthropic", position:2})]});
  assert.equal(t.api.gwSofortErste().name, "OpenAI");
  let r2 = await t.api.gwSofortSample([{role:"user", content:"Frage"}]);
  assert.equal(r2.text, "Antwort von OpenAI");
  assert.match(t.calls[0].url, /openai\.com/);
  assert.equal(t.calls.length, 1);
  // Fehlt der Schlüssel der ersten Position, übernimmt die nächste – und der Hinweis nennt beide
  t = make({rows:[zeile("openai", "openai", {name:"OpenAI", position:1}), zeile("anthropic", "anthropic", {name:"Anthropic", position:2})],
    keys:{OPENAI_API_KEY:""}});
  r2 = await t.api.gwSofortSample([{role:"user", content:"Frage"}]);
  assert.equal(r2.text, "Antwort von Anthropic");
  assert.match(r2.uebernahme, /Position 2 \(Anthropic\) übernimmt den Auftrag/);
  assert.match(r2.uebernahme, /Position 1 \(OpenAI\)/);
  assert.equal(t.calls.length, 1); assert.match(t.calls[0].url, /anthropic\.com/);

  // 4. Zustimmung der Bibliothek gilt auch für „Sofort“: ohne sie geht nichts hinaus
  t = make({consent:false});
  e = await fehler(t.api.gwSofortSample([{role:"user", content:"Frage"}]));
  assert.match(String(e && e.message), /Ohne Zustimmung startet nichts/);
  assert.equal(t.calls.length, 0, "ohne Zustimmung keine Anfrage");

  // 4b. Ohne Tageslimit startet auch „Sofort“ nicht: die Meldung nennt den Weg
  t = make({rows:[zeile("anthropic", "anthropic", {name:"Anthropic", position:1, limit_runs:null, limit_eur:null})]});
  e = await fehler(t.api.gwSofortSample([{role:"user", content:"Frage"}]));
  assert.match(String(e && e.message), /kein Limit gesetzt/);
  assert.match(String(e && e.message), /Einstellungen › KI/);
  assert.equal(t.calls.length, 0, "ohne Limit keine Anfrage");

  // 5. Tageslimit gilt auf diesem Weg: ein Lauf ist erlaubt, der zweite nicht
  t = make({rows:[zeile("anthropic", "anthropic", {name:"Anthropic", position:1, limit_runs:1})]});
  await t.api.gwSofortSample([{role:"user", content:"Erste Frage"}]);
  e = await fehler(t.api.gwSofortSample([{role:"user", content:"Zweite Frage"}]));
  assert.match(String(e && e.message), /Limit erreicht/);
  assert.equal(t.calls.length, 1, "der zweite Auftrag geht nicht hinaus");

  // 6. Ein abgelehnter Schlüssel kommt als Klartext an, nicht als roher Fehler
  t = make({fetch: async () => ({ok:false, status:401, json: async () => ({error:{message:"invalid x-api-key"}})})});
  e = await fehler(t.api.gwSofortSample([{role:"user", content:"Frage"}]));
  assert.equal(e && e.error_class, "auth");
  assert.match(String(e && e.message), /Schlüssel wurde abgelehnt/);
  assert.ok(!String(e && e.message).includes(SK_ANT), "kein Schlüssel in der Meldung");

  // 7. Aus Nachrichten wird der Auftrag: Systemtext getrennt, Verlauf als Liste, Werkzeuge gehen nicht hinaus
  t = make();
  const auf = t.api.gwSofortAufgabe([{role:"system", content:"Du bist knapp."}, {role:"user", content:"Erste Frage"},
    {role:"assistant", content:"Erste Antwort"}, {role:"user", content:"Zweite Frage"}], {});
  assert.equal(auf.system, "Du bist knapp.");
  assert.equal(auf.text, "Zweite Frage");
  assert.deepEqual(plain(auf.messages.map(m => m.role)), ["user", "assistant", "user"], "der Verlauf geht als Liste mit, der Systemtext getrennt");
  const einzeln = t.api.gwSofortAufgabe([{role:"user", content:"Nur eine Frage"}], {system:"Vorgabe"});
  assert.deepEqual(plain(einzeln), {text:"Nur eine Frage", system:"Vorgabe", messages:[]});
  await t.api.gwSofortSample([{role:"user", content:"Frage"}], {tools:[{name:"buch_struktur"}]});
  assert.equal(t.calls[0].body.tools, undefined, "Werkzeuge der Ansicht gehen nicht an den Dienst");

  // 8. S.sample folgt den Einstellungen: ohne Dienst leer, mit Dienst gesetzt
  t = make({rows:[zeile("openhands", "openhands", {name:"OpenHands", position:1})]});
  assert.equal(t.api.gwSofortAuffrischen(), false);
  assert.equal(t.ctx.S.sample, null);
  t.rows.push(zeile("anthropic", "anthropic", {name:"Anthropic", position:2}));
  assert.equal(t.api.gwSofortAuffrischen(), true);
  assert.equal(t.ctx.S.sample, t.api.gwSofortSample, "S.sample ist der gemeinsame Weg");
  assert.equal(t.api.gwSofortDa(), true);

  console.log("sofort-gemeinsamer-weg.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
