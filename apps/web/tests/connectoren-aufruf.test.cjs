// Connectoren im Lauf (#1716, Q475, B5): Server stehen in der Anfrage, unbekanntes Werkzeug wird
// abgelehnt, der Rückfall ohne Werkzeuge greift, das Protokoll trägt kein Token, Limit 0 heißt aus.
// Der Anbieter wird gemockt; es geht kein Modellaufruf und kein echter MCP-Aufruf hinaus.
// Aufruf: node apps/web/tests/connectoren-aufruf.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");

const TOKEN = "tvly-" + "test-token-1234567890";
const KEY = "sk-ant-" + "test-key-123456";
const TAG = "2026-12-22T10:00:00";
const FILES = ["ai/provider-core-web.js", "ai/budget-web.js", "ai/connectoren-katalog-web.js",
  "ai/connectoren-web.js", "ai/connectoren-aufruf-web.js", "ai/anthropic-web.js"];
const SCHEMA = {type:"object", properties:{antwort:{type:"string"}}, required:["antwort"], additionalProperties:false};

function make(o){
  o = o || {};
  const speicher = Object.assign({}, o.speicher || {}), calls = {requests: []};
  let n = 0;
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    setTimeout, clearTimeout, AbortController,
    store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = String(v); }},
    fetch: async (url, init) => {
      calls.requests.push({url, init, body:init && init.body ? JSON.parse(init.body) : null});
      if (o.fetch) return o.fetch(url, init, calls, ++n);
      return {ok:true, status:200, json:async () => ({id:"msg_1", model:"claude-haiku-5-5", stop_reason:"end_turn",
        content:[{type:"text", text:"bereit"}], usage:{input_tokens:9, output_tokens:2}})};
    }
  };
  harness.run(ctx, FILES);
  return {ctx, speicher, calls};
}
function anlegen(ctx, extra){
  let c = ctx.connectorNeu("tavily");
  c = ctx.connectorTokenSetzen(c, TOKEN);
  c = ctx.connectorErlaubnisSetzen(c, ["tavily_search"]);
  return ctx.connectorSichern(Object.assign({}, c,
    {an:true, limit_aufrufe:5, zuweisungen:["anthropic"]}, extra || {}));
}
const budget = (ctx, id) => ctx.budgetZustand({id:"connector:" + id, name:id, type:"connector",
  limit_runs:5, limit_eur:null}, TAG);
const ohneToken = (wert, token) => !JSON.stringify(wert).includes(token);

(async () => {
  // 1. Claude: Server, Werkzeugliste nach Erlaubnisliste, Beta-Kopf, Protokoll, Reservierung
  let t = make();
  anlegen(t.ctx);
  let mcp = t.ctx.buildMcpTools("anthropic", {verbindung:{id:"anthropic"}, jetzt:TAG}), run;
  assert.equal(mcp.leer, false);
  assert.equal(mcp.tools.body.mcp_servers.length, 1, "ein zugewiesener Connector steht als Server in der Anfrage");
  const server = mcp.tools.body.mcp_servers[0];
  assert.deepEqual(Object.keys(server).sort(), ["authorization_token", "name", "type", "url"]);
  assert.equal(server.type, "url");
  assert.equal(server.url, "https://mcp.tavily.com/mcp/");
  assert.equal(server.name, "tavily");
  assert.equal(server.authorization_token, TOKEN, "das Token geht als authorization_token mit");
  assert.equal(mcp.tools.body.tools.length, 1);
  const set = mcp.tools.body.tools[0];
  assert.equal(set.type, "mcp_toolset");
  assert.equal(set.mcp_server_name, "tavily");
  assert.equal(set.default_config.enabled, false, "Standard ist aus; nur die Erlaubnisliste schaltet ein");
  assert.deepEqual(Object.keys(set.configs), ["tavily_search"], "die Werkzeugliste folgt der Erlaubnisliste");
  assert.equal(set.configs.tavily_search.enabled, true);
  assert.equal(mcp.tools.headers["anthropic-beta"], "mcp-client-2025-11-20");
  const zeile = mcp.protokoll.find(z => z.werkzeug === "tavily_search");
  assert.deepEqual(Object.keys(zeile).sort(), ["connector", "grund", "ok", "werkzeug", "zeit"]);
  assert.equal(zeile.connector, "tavily");
  assert.equal(zeile.ok, true);
  assert.ok(ohneToken(mcp.protokoll, TOKEN), "das Protokoll trägt kein Token");
  assert.equal(budget(t.ctx, "tavily").runs, 1, "vor der Anfrage ist ein Aufruf reserviert");
  assert.equal(mcp.release(true), true);
  assert.equal(budget(t.ctx, "tavily").runs, 1, "verbucht bleibt der Aufruf gezählt");
  assert.equal(mcp.release(true), false, "release ist einmalig");

  // 2. Unbekanntes Werkzeug wird abgelehnt: nicht in der Anfrage, in der Antwort nicht verwertet
  assert.ok(!JSON.stringify(mcp.tools.body).includes("tavily_delete_all"));
  const fremd = t.ctx.mcpAufrufePruefen([{connector:"tavily", werkzeug:"tavily_delete_all"}], mcp.tools);
  assert.equal(fremd.ok, false);
  assert.equal(fremd.grund, "Werkzeug nicht erlaubt");
  const unbekannt = t.ctx.mcpAufrufePruefen([{connector:"apify", werkzeug:"actor"}], mcp.tools);
  assert.equal(unbekannt.ok, false);
  assert.equal(unbekannt.grund, "Werkzeug nicht zugewiesen");

  // 3. Deckel je Lauf: der zweite Aufruf ist zu viel
  t = make();
  anlegen(t.ctx, {aufrufe_lauf:1});
  mcp = t.ctx.buildMcpTools("anthropic", {verbindung:{id:"anthropic"}, jetzt:TAG});
  const gedeckelt = t.ctx.mcpAufrufePruefen(
    [{connector:"tavily", werkzeug:"tavily_search"}, {connector:"tavily", werkzeug:"tavily_search"}], mcp.tools);
  assert.equal(gedeckelt.ok, false);
  assert.equal(gedeckelt.grund, "Lauf gedeckelt");
  mcp.release(false);

  // 4. Höchstens drei Server je Anfrage; der vierte wird abgelehnt und protokolliert
  t = make();
  const liste = ["t1", "t2", "t3", "t4"].map((id, i) => t.ctx.connectorNormal({id, katalog:i < 2 ? "tavily" : "apify",
    token:TOKEN, erlaubnis:["search"], limit_aufrufe:3, an:true, zuweisungen:["anthropic"]}));
  mcp = t.ctx.buildMcpTools("anthropic", {verbindung:{id:"anthropic"}, jetzt:TAG, connectoren:liste});
  assert.equal(mcp.tools.body.mcp_servers.length, 3);
  assert.ok(mcp.protokoll.some(z => z.grund === "höchstens drei"));
  mcp.release(false);

  // 5. Limit 0 heißt aus: kein Server in der Anfrage, Grund im Protokoll
  t = make();
  anlegen(t.ctx, {limit_aufrufe:null, limit_eur:null});
  mcp = t.ctx.buildMcpTools("anthropic", {verbindung:{id:"anthropic"}, jetzt:TAG});
  assert.equal(mcp.leer, true);
  assert.equal(mcp.tools.body.mcp_servers, undefined);
  assert.ok(mcp.protokoll.some(z => z.grund === "Limit 0 = aus"));
  assert.equal(mcp.release(false), false);

  // Ohne Zuweisung an diese Verbindung läuft nichts
  t = make();
  anlegen(t.ctx, {zuweisungen:[]});
  mcp = t.ctx.buildMcpTools("anthropic", {verbindung:{id:"anthropic"}, jetzt:TAG});
  assert.equal(mcp.leer, true);
  assert.equal(mcp.protokoll.length, 0);

  // Erschöpftes Tageslimit: kein Server, Grund „Limit erschöpft“
  t = make();
  const knapp = anlegen(t.ctx, {limit_aufrufe:1});
  const verbraucht = t.ctx.connectorReservieren(knapp, {jetzt:TAG});
  t.ctx.connectorVerbuchen(verbraucht, {jetzt:TAG});
  mcp = t.ctx.buildMcpTools("anthropic", {verbindung:{id:"anthropic"}, jetzt:TAG});
  assert.equal(mcp.leer, true);
  assert.ok(mcp.protokoll.some(z => z.grund === "Limit erschöpft"));
  run = await t.ctx.gwAnthropicSend({art:"chat", text:"Frage"}, {key:KEY, verbindung:{id:"anthropic"}, jetzt:TAG});
  assert.equal(run.status, "ok");
  assert.equal(run.ohne_werkzeuge, true);
  assert.equal(run.werkzeug_grund, "Limit erschöpft");
  assert.equal(t.calls.requests[0].body.mcp_servers, undefined);

  // Limit 0 = aus, auch über den Anschluss: der Lauf antwortet ohne Werkzeuge
  t = make();
  anlegen(t.ctx, {limit_aufrufe:null, limit_eur:null});
  run = await t.ctx.gwAnthropicSend({art:"chat", text:"Frage"}, {key:KEY, verbindung:{id:"anthropic"}, jetzt:TAG});
  assert.equal(run.status, "ok");
  assert.equal(run.ohne_werkzeuge, true);
  assert.equal(run.werkzeug_grund, "Limit 0 = aus");
  assert.equal(t.calls.requests[0].body.mcp_servers, undefined);

  // 6. Rückfall bei Fehler: erst mit Werkzeugen, dann ohne; Protokoll und Meldung ohne Token
  t = make({fetch:async (url, init, calls, n) => {
    if (n === 1) return {ok:false, status:400, json:async () => ({error:{message:"mcp_servers not allowed; token " + TOKEN}})};
    return {ok:true, status:200, json:async () => ({id:"msg_2", model:"claude-haiku-5-5", stop_reason:"end_turn",
      content:[{type:"text", text:"Antwort ohne Werkzeuge"}], usage:{input_tokens:5, output_tokens:3}})};
  }});
  anlegen(t.ctx);
  run = await t.ctx.gwAnthropicSend({art:"chat", text:"Frage"}, {key:KEY, verbindung:{id:"anthropic"}, jetzt:TAG});
  assert.equal(t.calls.requests.length, 2, "der Rückfall schickt dieselbe Anfrage noch einmal");
  assert.ok(t.calls.requests[0].body.mcp_servers, "der erste Versuch trägt die Server");
  assert.equal(t.calls.requests[0].init.headers["anthropic-beta"], "mcp-client-2025-11-20");
  assert.equal(t.calls.requests[1].body.mcp_servers, undefined, "der zweite Versuch trägt keine Server");
  assert.equal(t.calls.requests[1].body.tools, undefined);
  assert.equal(t.calls.requests[1].init.headers["anthropic-beta"], undefined);
  assert.equal(run.status, "ok");
  assert.equal(run.text, "Antwort ohne Werkzeuge");
  assert.equal(run.ohne_werkzeuge, true);
  assert.equal(run.werkzeug_grund, "Fehler");
  assert.ok(run.protokoll.some(z => z.grund === "Rückfall ohne Werkzeuge: Fehler"));
  assert.ok(ohneToken(run, TOKEN), "der Lauf trägt nirgends das Token");
  assert.equal(budget(t.ctx, "tavily").runs, 0, "der Rückfall gibt die Reservierung frei");

  // 7. Rückfall bei Zeitüberschreitung
  t = make({fetch:(url, init, calls, n) => {
    if (n === 1) return new Promise((resolve, reject) => {
      const s = init.signal;
      const abort = () => { const e = new Error("aborted"); e.name = "AbortError"; reject(e); };
      if (!s) return;
      if (s.aborted) abort(); else s.addEventListener("abort", abort);
    });
    return Promise.resolve({ok:true, status:200, json:async () => ({id:"msg_3", model:"claude-haiku-5-5",
      stop_reason:"end_turn", content:[{type:"text", text:"Zeit, ohne Werkzeuge"}], usage:{}})});
  }});
  anlegen(t.ctx);
  run = await t.ctx.gwAnthropicSend({art:"chat", text:"Frage"},
    {key:KEY, verbindung:{id:"anthropic"}, jetzt:TAG, timeout_ms:20});
  assert.equal(run.status, "ok");
  assert.equal(run.ohne_werkzeuge, true);
  assert.equal(run.werkzeug_grund, "Zeitüberschreitung");
  assert.ok(run.protokoll.some(z => z.grund === "Rückfall ohne Werkzeuge: Zeitüberschreitung"));

  // 8. Werkzeuge und feste Antwortform in einer Anfrage; Werkzeugausgaben werden nie zur Antwort
  t = make({fetch:async () => ({ok:true, status:200, json:async () => ({id:"msg_4", model:"claude-haiku-5-5",
    stop_reason:"end_turn", usage:{input_tokens:20, output_tokens:8}, content:[
      {type:"mcp_tool_use", id:"t1", name:"tavily_search", server_name:"tavily", input:{query:"x"}},
      {type:"mcp_tool_result", tool_use_id:"t1", is_error:false, content:[{type:"text", text:"GEHEIME WERKZEUGAUSGABE"}]},
      {type:"text", text:JSON.stringify({antwort:"aus der festen Form"})}]})})});
  anlegen(t.ctx);
  run = await t.ctx.gwAnthropicSend({art:"chat", text:"Frage"}, {key:KEY, verbindung:{id:"anthropic"}, jetzt:TAG, schema:SCHEMA});
  const body = t.calls.requests[0].body;
  assert.ok(body.mcp_servers, "Werkzeuge stehen in der Anfrage");
  assert.equal(body.output_config.format.type, "json_schema", "die feste Form steht in derselben Anfrage");
  assert.deepEqual(body.output_config.format.schema, SCHEMA);
  assert.equal(run.status, "ok");
  assert.equal(run.json.antwort, "aus der festen Form");
  assert.equal(run.text, JSON.stringify({antwort:"aus der festen Form"}));
  assert.ok(!run.text.includes("GEHEIME WERKZEUGAUSGABE"), "Werkzeugausgaben werden nicht verwertet");
  assert.ok(run.protokoll.some(z => z.connector === "tavily" && z.werkzeug === "tavily_search" && z.ok === true));
  assert.equal(budget(t.ctx, "tavily").runs, 1, "ein genutzter Connector wird verbucht");

  // 9. Nicht erlaubtes Werkzeug in der Antwort: Rückfall, Grund im Protokoll
  t = make({fetch:async (url, init, calls, n) => {
    if (n === 1) return {ok:true, status:200, json:async () => ({id:"msg_5", model:"claude-haiku-5-5",
      stop_reason:"end_turn", usage:{}, content:[
        {type:"mcp_tool_use", id:"t9", name:"delete_everything", server_name:"tavily", input:{}},
        {type:"text", text:"Antwort mit fremdem Werkzeug"}]})};
    return {ok:true, status:200, json:async () => ({id:"msg_6", model:"claude-haiku-5-5", stop_reason:"end_turn",
      content:[{type:"text", text:"Antwort ohne Werkzeuge"}], usage:{}})};
  }});
  anlegen(t.ctx);
  run = await t.ctx.gwAnthropicSend({art:"chat", text:"Frage"}, {key:KEY, verbindung:{id:"anthropic"}, jetzt:TAG});
  assert.equal(run.status, "ok");
  assert.equal(run.ohne_werkzeuge, true);
  assert.equal(run.werkzeug_grund, "Werkzeug nicht erlaubt");
  assert.ok(run.protokoll.some(z => z.grund === "Rückfall ohne Werkzeuge: Werkzeug nicht erlaubt"));
  assert.ok(ohneToken(run, TOKEN));

  // 10. Verletzte Antwortform: Rückfall ohne Werkzeuge, die Form gilt weiter
  t = make({fetch:async (url, init, calls, n) => {
    if (n === 1) return {ok:true, status:200, json:async () => ({id:"msg_7", model:"claude-haiku-5-5",
      stop_reason:"end_turn", usage:{}, content:[{type:"text", text:"kein JSON"}]})};
    return {ok:true, status:200, json:async () => ({id:"msg_8", model:"claude-haiku-5-5", stop_reason:"end_turn",
      usage:{}, content:[{type:"text", text:JSON.stringify({antwort:"gültig"})}]})};
  }});
  anlegen(t.ctx);
  run = await t.ctx.gwAnthropicSend({art:"chat", text:"Frage"}, {key:KEY, verbindung:{id:"anthropic"}, jetzt:TAG, schema:SCHEMA});
  assert.equal(run.status, "ok");
  assert.equal(run.ohne_werkzeuge, true);
  assert.equal(run.werkzeug_grund, "Form verletzt");
  assert.equal(run.json.antwort, "gültig");
  assert.ok(t.calls.requests[1].body.output_config, "die feste Form bleibt im zweiten Versuch");
  assert.equal(t.calls.requests[1].body.mcp_servers, undefined);

  // 11. Rückfall ohne Werkzeuge als eigene Schnittstelle (Vertrag für Q476)
  const fb = t.ctx.fallbackOhneWerkzeuge({status:"error", message:"kaputt", protokoll:[]}, {grund:"Fehler"});
  assert.equal(fb.grund, "Fehler");
  assert.equal(fb.run.ohne_werkzeuge, true);
  assert.equal(Object.keys(fb.tools.body).length, 0);
  assert.equal(fb.run.protokoll[0].grund, "Rückfall ohne Werkzeuge: Fehler");

  // 12. OpenAI-Anteil (Vertrag für Q476): Werkzeug `mcp`, Erlaubnisliste, kein Beta-Kopf
  t = make();
  anlegen(t.ctx);
  mcp = t.ctx.buildMcpTools("openai", {verbindung:{id:"anthropic"}, jetzt:TAG});
  const oai = mcp.tools.body.tools[0];
  assert.equal(oai.type, "mcp");
  assert.equal(oai.server_label, "tavily");
  assert.equal(oai.server_url, "https://mcp.tavily.com/mcp/");
  assert.deepEqual(Array.from(oai.allowed_tools), ["tavily_search"]);
  assert.equal(oai.require_approval, "never");
  assert.equal(oai.authorization, TOKEN, "das Token ohne Bearer-Präfix");
  assert.equal(mcp.tools.headers["anthropic-beta"], undefined);
  mcp.release(false);

  console.log("✓ Connectoren im Lauf: Anfrage, Erlaubnisliste, Rückfall, Protokoll ohne Token, Limit 0 = aus");
})();
