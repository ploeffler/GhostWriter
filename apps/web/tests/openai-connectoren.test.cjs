// Connectoren im OpenAI-Lauf (#1716, Q476, B5): MCP-Werkzeug und feste Antwortform stehen zusammen in
// der Anfrage, unbekannte Werkzeuge werden abgelehnt, der Rückfall ohne Werkzeuge greift bei Fehler,
// Zeitüberschreitung und erschöpftem Limit, das Protokoll trägt kein Token, Limit 0 heißt aus.
// Der Anbieter wird gemockt; es geht kein Modellaufruf und kein echter MCP-Aufruf hinaus.
// Aufruf: node apps/web/tests/openai-connectoren.test.cjs
"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const harness = require("./harness-web.cjs");

const TOKEN = "tvly-" + "test-token-1234567890";
const KEY = "sk-proj-" + "test-key-123456";
const TAG = "2026-12-22T10:00:00";
const FILES = ["ai/provider-core-web.js", "ai/budget-web.js", "ai/connectoren-katalog-web.js",
  "ai/connectoren-web.js", "ai/connectoren-aufruf-web.js", "ai/executor-web.js", "ai/openai-web.js"];
const SCHEMA = {type:"object", properties:{antwort:{type:"string"}}, required:["antwort"], additionalProperties:false};

function make(o){
  o = o || {};
  const speicher = Object.assign({"gw.ki.keys":JSON.stringify({OPENAI_API_KEY:KEY})}, o.speicher || {});
  const calls = {requests: []};
  let n = 0;
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    setTimeout, clearTimeout, AbortController,
    store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = String(v); }},
    fetch: async (url, init) => {
      calls.requests.push({url, init, body:init && init.body ? JSON.parse(init.body) : null});
      if (o.fetch) return o.fetch(url, init, calls, ++n);
      return {ok:true, status:200, json:async () => ({id:"resp_1", model:"gpt-4o-mini", status:"completed",
        output:[{type:"message", role:"assistant", content:[{type:"output_text", text:"bereit"}]}],
        usage:{input_tokens:9, output_tokens:2}})};
    }
  };
  harness.run(ctx, FILES);
  vm.runInContext("this.GW_EXECUTORS = GW_EXECUTORS;", ctx);
  return {ctx, speicher, calls};
}
function anlegen(ctx, extra){
  let c = ctx.connectorNeu("tavily");
  c = ctx.connectorTokenSetzen(c, TOKEN);
  c = ctx.connectorErlaubnisSetzen(c, ["tavily_search"]);
  return ctx.connectorSichern(Object.assign({}, c,
    {an:true, limit_aufrufe:5, zuweisungen:["openai"]}, extra || {}));
}
const budget = (ctx, id) => ctx.budgetZustand({id:"connector:" + id, name:id, type:"connector",
  limit_runs:5, limit_eur:null}, TAG);
const ohneToken = (wert, token) => !JSON.stringify(wert).includes(token);
const antwort = (text, extra) => ({ok:true, status:200, json:async () => Object.assign({id:"resp_1",
  model:"gpt-4o-mini", status:"completed", usage:{input_tokens:5, output_tokens:3},
  output:[{type:"message", role:"assistant", content:[{type:"output_text", text}]}]}, extra || {})});

(async () => {
  // 1. OpenAI: MCP-Werkzeug und feste Form in einer Anfrage, Protokoll, Reservierung, Token ohne Bearer
  let t = make({fetch:async () => antwort(JSON.stringify({antwort:"aus der festen Form"}), {output:[
    {type:"mcp_call", id:"mc1", server_label:"tavily", name:"tavily_search", arguments:"{}",
      output:"GEHEIME WERKZEUGAUSGABE", status:"completed"},
    {type:"message", role:"assistant", content:[{type:"output_text", text:JSON.stringify({antwort:"aus der festen Form"})}]}]})});
  anlegen(t.ctx);
  let run = await t.ctx.gwOpenaiSend({art:"chat", text:"Frage"}, {verbindung:{id:"openai"}, jetzt:TAG, schema:SCHEMA});
  const body = t.calls.requests[0].body;
  assert.ok(Array.isArray(body.tools) && body.tools.length === 1, "der zugewiesene Connector steht als Werkzeug in der Anfrage");
  const tool = body.tools[0];
  assert.equal(tool.type, "mcp");
  assert.equal(tool.server_label, "tavily");
  assert.equal(tool.server_url, "https://mcp.tavily.com/mcp/");
  assert.deepEqual(Array.from(tool.allowed_tools), ["tavily_search"]);
  assert.equal(tool.require_approval, "never");
  assert.equal(tool.authorization, TOKEN, "das Token ohne Bearer-Präfix");
  assert.equal(body.text.format.type, "json_schema", "die feste Form steht in derselben Anfrage");
  assert.deepEqual(body.text.format.schema, SCHEMA);
  assert.equal(run.status, "ok");
  assert.equal(run.json.antwort, "aus der festen Form");
  assert.ok(!run.text.includes("GEHEIME WERKZEUGAUSGABE"), "Werkzeugausgaben werden nicht verwertet");
  assert.ok(run.protokoll.some(z => z.connector === "tavily" && z.werkzeug === "tavily_search" && z.ok === true));
  assert.ok(ohneToken(run, TOKEN), "der Lauf trägt nirgends das Token");
  assert.equal(budget(t.ctx, "tavily").runs, 1, "ein genutzter Connector wird verbucht");

  // 2. Nicht erlaubtes Werkzeug in der Antwort: Rückfall ohne Werkzeuge
  t = make({fetch:async (url, init, calls, n) => {
    if (n === 1) return antwort("Antwort mit fremdem Werkzeug", {output:[
      {type:"mcp_call", id:"mc9", server_label:"tavily", name:"delete_everything", arguments:"{}", status:"completed"},
      {type:"message", role:"assistant", content:[{type:"output_text", text:"Antwort mit fremdem Werkzeug"}]}]});
    return antwort("Antwort ohne Werkzeuge");
  }});
  anlegen(t.ctx);
  run = await t.ctx.gwOpenaiSend({art:"chat", text:"Frage"}, {verbindung:{id:"openai"}, jetzt:TAG});
  assert.equal(t.calls.requests.length, 2, "der Rückfall schickt dieselbe Anfrage noch einmal");
  assert.ok(t.calls.requests[0].body.tools, "der erste Versuch trägt die Werkzeuge");
  assert.equal(t.calls.requests[1].body.tools, undefined, "der zweite Versuch trägt keine Werkzeuge");
  assert.equal(run.status, "ok");
  assert.equal(run.text, "Antwort ohne Werkzeuge");
  assert.equal(run.ohne_werkzeuge, true);
  assert.equal(run.werkzeug_grund, "Werkzeug nicht erlaubt");
  assert.ok(run.protokoll.some(z => z.grund === "Rückfall ohne Werkzeuge: Werkzeug nicht erlaubt"));
  assert.ok(ohneToken(run, TOKEN), "auch der Rückfall trägt kein Token");

  // 3. Rückfall bei Fehler: erst mit Werkzeugen, dann ohne; Reservierung wird frei
  t = make({fetch:async (url, init, calls, n) => {
    if (n === 1) return {ok:false, status:400, json:async () => ({error:{message:"mcp not allowed; token " + TOKEN}})};
    return antwort("Antwort ohne Werkzeuge");
  }});
  anlegen(t.ctx);
  run = await t.ctx.gwOpenaiSend({art:"chat", text:"Frage"}, {verbindung:{id:"openai"}, jetzt:TAG});
  assert.equal(t.calls.requests.length, 2);
  assert.equal(t.calls.requests[1].body.tools, undefined);
  assert.equal(run.status, "ok");
  assert.equal(run.ohne_werkzeuge, true);
  assert.equal(run.werkzeug_grund, "Fehler");
  assert.ok(run.protokoll.some(z => z.grund === "Rückfall ohne Werkzeuge: Fehler"));
  assert.ok(ohneToken(run, TOKEN), "die Fehlermeldung wird vom Token bereinigt");
  assert.equal(budget(t.ctx, "tavily").runs, 0, "der Rückfall gibt die Reservierung frei");

  // 4. Rückfall bei Zeitüberschreitung
  t = make({fetch:(url, init, calls, n) => {
    if (n === 1) return new Promise((resolve, reject) => {
      const s = init.signal;
      const abort = () => { const e = new Error("aborted"); e.name = "AbortError"; reject(e); };
      if (!s) return;
      if (s.aborted) abort(); else s.addEventListener("abort", abort);
    });
    return Promise.resolve(antwort("Zeit, ohne Werkzeuge"));
  }});
  anlegen(t.ctx);
  run = await t.ctx.gwOpenaiSend({art:"chat", text:"Frage"},
    {verbindung:{id:"openai"}, jetzt:TAG, timeout_ms:20});
  assert.equal(run.status, "ok");
  assert.equal(run.ohne_werkzeuge, true);
  assert.equal(run.werkzeug_grund, "Zeitüberschreitung");
  assert.ok(run.protokoll.some(z => z.grund === "Rückfall ohne Werkzeuge: Zeitüberschreitung"));

  // 5. Limit 0 heißt aus: keine Werkzeuge in der Anfrage, Grund im Lauf
  t = make();
  anlegen(t.ctx, {limit_aufrufe:null, limit_eur:null});
  run = await t.ctx.gwOpenaiSend({art:"chat", text:"Frage"}, {verbindung:{id:"openai"}, jetzt:TAG});
  assert.equal(run.status, "ok");
  assert.equal(run.ohne_werkzeuge, true);
  assert.equal(run.werkzeug_grund, "Limit 0 = aus");
  assert.equal(t.calls.requests[0].body.tools, undefined);

  // 6. Erschöpftes Tageslimit: kein Werkzeug, Lauf antwortet ohne Werkzeuge
  t = make();
  const knapp = anlegen(t.ctx, {limit_aufrufe:1});
  const verbraucht = t.ctx.connectorReservieren(knapp, {jetzt:TAG});
  t.ctx.connectorVerbuchen(verbraucht, {jetzt:TAG});
  run = await t.ctx.gwOpenaiSend({art:"chat", text:"Frage"}, {verbindung:{id:"openai"}, jetzt:TAG});
  assert.equal(run.status, "ok");
  assert.equal(run.ohne_werkzeuge, true);
  assert.equal(run.werkzeug_grund, "Limit erschöpft");
  assert.equal(t.calls.requests[0].body.tools, undefined);

  // 7. Ausführer gibt das Protokoll an die Lauf-Anzeige weiter
  t = make({fetch:async () => antwort("bereit", {output:[
    {type:"mcp_call", id:"mc2", server_label:"tavily", name:"tavily_search", arguments:"{}", status:"completed"},
    {type:"message", role:"assistant", content:[{type:"output_text", text:"bereit"}]}]})});
  anlegen(t.ctx);
  const weg = t.ctx.GW_EXECUTORS.make("openai");
  const id = await weg.start("Frage", {verbindung:{id:"openai"}, jetzt:TAG});
  for (let i = 0; i < 50; i++){
    const st = await weg.status(id);
    if (st.state === "done" || st.state === "err") break;
    await new Promise(r => setTimeout(r, 5));
  }
  const ergebnis = await weg.result(id);
  assert.equal(ergebnis.tools_off, false, "Werkzeuge waren in der Anfrage");
  assert.equal(ergebnis.ohne_werkzeuge, false);
  assert.ok(Array.isArray(ergebnis.protokoll) && ergebnis.protokoll.length >= 1);
  assert.ok(ergebnis.protokoll.some(z => z.werkzeug === "tavily_search" && z.ok === true));
  assert.ok(ohneToken(ergebnis, TOKEN), "das Ergebnis trägt kein Token");

  // 8. Lauf-Anzeige zeigt das Protokoll, ohne Token und ohne Werkzeugausgabe
  const kictx = {console, GW_PORTS:{}, document:{addEventListener(){}}, esc:s => String(s), S:{}};
  vm.createContext(kictx);
  vm.runInContext(harness.read("ki-web.js") + "\nthis.api={kiRunProtokollHtml};", kictx);
  const html = kictx.api.kiRunProtokollHtml({protokoll:[{zeit:"2026-12-22T10:00:00Z", connector:"tavily",
    werkzeug:"tavily_search", ok:true, grund:"ausgeführt"}], ohne_werkzeuge:false});
  assert.match(html, /Werkzeug-Protokoll/);
  assert.match(html, /tavily_search/);
  assert.match(html, /10:00:00/);
  assert.ok(!html.includes(TOKEN));
  const rueck = kictx.api.kiRunProtokollHtml({protokoll:[], ohne_werkzeuge:true, werkzeug_grund:"Limit 0 = aus"});
  assert.match(rueck, /ohne Werkzeuge/);
  assert.match(rueck, /Limit 0 = aus/);

  console.log("✓ OpenAI-Connectoren: Werkzeuge und feste Form, Rückfall, Protokoll ohne Token, Limit 0 = aus");
})();
