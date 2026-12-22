// #1741: wirkliche Einstellungen → gespeicherte Verbindung → Budget → registrierter Adapter.
// Nur Git-Schreibweg und HTTP-Antworten sind nachgebildet; Schlüsselablage und Ausführer bleiben echt.
"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const harness = require("./harness-web.cjs");
const OPENAI_KEY = "sk-proj-integration-fake-1234567890";
const GOOGLE_KEY = "AIzaIntegrationFake1234567890abcdefgh";
const clone = value => JSON.parse(JSON.stringify(value));

function make(options = {}) {
  const memory = new Map(), commits = [], requests = [], listeners = {};
  const elements = {setkiwho:{textContent:""}, setkiex:{textContent:""}};
  let saved = {ai:{cloud_consent:{granted:options.consent !== false}, default_provider:options.provider || "openhands", accesses:{
    openhands:{enabled:false},
    google:{enabled:false, model:"gemini-3.8-flash", limit_runs:5},
    openai:{enabled:false, model:"gpt-6.1-sol", limit_runs:5}
  }}};
  if (options.provider) saved.ai.accesses[options.provider].enabled = true;
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, "../../../schemas/ai.schema.json"), "utf8"));
  const ctx = {
    console, setTimeout, clearTimeout, AbortController, encodeURIComponent, URL,
    S:{owner:"test-owner", repo:"test-library", book:{branch:"buch/probe"}, cfg:{}},
    store:{get:k => memory.has(k) ? memory.get(k) : null, set:(k,v) => memory.set(k,String(v))},
    esc:s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;"),
    $:id => elements[id] || null,
    document:{addEventListener:(name, fn) => (listeners[name] ||= []).push(fn), getElementById:() => null},
    window:{scrollTo(){}, jsyaml:{load:JSON.parse, dump:JSON.stringify}}, navigator:{}, GW_PORTS:{},
    confirm:() => options.confirm !== false, needWrite(){}, roleWhy:() => "",
    defaultBranch:async () => "main",
    getFile:async name => ({text:JSON.stringify(name === "ai.yml" ? saved : schema)}),
    changed:(next, prev) => JSON.stringify(next) === JSON.stringify(prev) ? [] : [{path:"ai.yml",text:next["ai.yml"]}],
    commitDefault:async (diff, message, action) => { commits.push({diff, message, action}); saved = JSON.parse(diff[0].text); },
    psCheck(){},
    fetch:async (url, init) => {
      requests.push({url, init});
      if (options.fetch) return options.fetch(url, init);
      if (String(url).startsWith("https://api.openai.com/v1/responses")) return {ok:true,status:200,json:async () => ({id:"resp-mock",status:"completed",model:"gpt-6.1-sol",output:[{type:"message",content:[{type:"output_text",text:"OpenAI-Antwort"}]}],usage:{input_tokens:3,output_tokens:2}})};
      if (String(url).startsWith("https://generativelanguage.googleapis.com/v1beta/models/")) return {ok:true,status:200,json:async () => ({modelVersion:"gemini-3.8-flash",candidates:[{content:{parts:[{text:"Google-Antwort"}]},finishReason:"STOP"}],usageMetadata:{promptTokenCount:3,candidatesTokenCount:2}})};
      throw new Error("Unerwartete HTTP-Anfrage im Integrationstest: " + url);
    }
  };
  harness.settings(ctx, "SET,S,kiWhoCard,kiWhoCurrent,kiWhoState,kiKeyWrite,kiKeyValue,kiExceptionCard,kiResolveRole,kiAccessList,aiLaufAnschluss,budgetZustand,gwExecutorMake,gwExecutorWrap,ohConsentOk", null,
    ["ai/openai-web.js", "ai/google-web.js", "ai/budget-web.js", "kontingent-web.js"]);
  ctx.settingsView = () => {};
  ctx.api.SET.aiLib = clone(saved.ai);
  async function click(act, value) {
    const button = {dataset:{act}, value};
    const event = {target:{closest:selector => selector === "[data-act]" ? button : null}, preventDefault(){}};
    for (const listener of listeners.click || []) await listener(event);
  }
  async function result(id) {
    const connection = ctx.api.aiLaufAnschluss();
    for (let n = 0; n < 20 && (await connection.status(id)).state === "running"; n++) await new Promise(resolve => setTimeout(resolve, 1));
    assert.equal((await connection.status(id)).state, "done");
    return connection.result(id);
  }
  return {ctx, api:ctx.api, memory, commits, requests, elements, click, result, saved:() => clone(saved)};
}

for (const provider of ["openai", "google"]) {
  test("sichtbare Wahl " + provider + " erreicht nach Speicherung den echten Adapter", async () => {
    const t = make(), key = provider === "openai" ? OPENAI_KEY : GOOGLE_KEY;
    const keyName = provider === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY";
    const radio = t.api.kiWhoCard().match(new RegExp('<input[^>]*value="' + provider + '"[^>]*>'));
    assert.ok(radio, "Auswahlfeld ist sichtbar");
    assert.doesNotMatch(radio[0], /disabled/, "Auswahlfeld ist bedienbar");
    t.api.kiKeyWrite(keyName, key); // Derselbe Schreibweg wie Einstellungen, kein privater Adapter-Speicher.
    await t.click("set-ki-who", provider);
    assert.equal(t.commits.length, 1);
    assert.equal(t.saved().ai.default_provider, provider);
    assert.equal(t.saved().ai.accesses[provider].position, 1);
    assert.equal(t.api.kiWhoCurrent(), provider);
    const id = await t.api.aiLaufAnschluss().start("Ein neutraler Testsatz.", {art:"chat"});
    const answer = await t.result(id);
    assert.equal(answer.text, provider === "openai" ? "OpenAI-Antwort" : "Google-Antwort");
    assert.equal(t.requests.length, 1);
    assert.equal(t.requests[0].init.method, "POST");
    assert.equal(t.api.budgetZustand(t.api.kiAccessList().find(row => row.id === provider)).gebucht, 1);
    assert.equal(JSON.stringify(t.commits).includes(key), false, "Schlüssel niemals im Repository-Schreibweg");
    assert.equal(t.api.kiWhoCard().includes(key), false, "Schlüssel niemals in der Anzeige");
    if (provider === "openai") assert.equal(new Headers(t.requests[0].init.headers).get("authorization"), "Bearer " + key);
    else assert.equal(t.requests[0].init.headers["x-goog-api-key"], key);
  });

  test(provider + ": ohne Schlüssel oder Tageslimit geht kein HTTP-Aufruf hinaus", async () => {
    for (const noKey of [true, false]) {
      const t = make();
      if (!noKey) {
        t.api.kiKeyWrite(provider === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY", provider === "openai" ? OPENAI_KEY : GOOGLE_KEY);
        t.api.SET.aiLib.accesses[provider].limit_runs = null;
      }
      t.api.SET.aiLib.default_provider = provider;
      t.api.SET.aiLib.accesses[provider].enabled = true;
      await assert.rejects(() => t.api.aiLaufAnschluss().start("Test", {art:"chat"}), error => /Kein Lauf gestartet/.test(error.message));
      assert.equal(t.requests.length, 0, noKey ? "kein Schlüssel" : "kein Limit");
    }
  });
}

test("Aufgabenausnahmen speichern Google/OpenAI und lösen den richtigen Bibliothekswert auf", async () => {
  const t = make();
  for (const [role, provider] of [["research","google"],["writing","openai"]]) t.elements["ki-ex-" + role] = {value:provider};
  assert.doesNotMatch(t.api.kiExceptionCard(), /value="(?:google|openai)"[^>]*disabled/);
  await t.click("set-ki-ex-save");
  assert.deepEqual(t.saved().ai.roles, {research:{provider:"google"}, writing:{provider:"openai"}});
  assert.equal(t.api.kiResolveRole("research").provider, "google");
  assert.equal(t.api.kiResolveRole("writing").provider, "openai");
  assert.equal(t.requests.length, 0, "Konfiguration löst keinen Modellaufruf aus");
});

test("abgelehnte Speicherfreigabe und unbekannte Auswahl verändern die bestehende Wahl nicht", async () => {
  for (const candidate of ["google", "openai", "unbekannt"]) {
    const t = make({confirm:false});
    await t.click("set-ki-who", candidate);
    assert.equal(t.commits.length, 0);
    assert.equal(t.saved().ai.default_provider, "openhands");
    assert.equal(t.requests.length, 0);
  }
});

test("gemeinsame Schlüsselablage erreicht auch die Vorprüfung des Google-Adapters (#1732)", async () => {
  const t = make();
  t.api.kiKeyWrite("GEMINI_API_KEY", GOOGLE_KEY);
  assert.equal(t.memory.has("gw_google_key"), false, "kein zweiter privater Schlüssel-Speicher im Test");
  const executor = t.api.gwExecutorWrap(t.api.gwExecutorMake("google"));
  assert.equal(executor.check([]), null, "der aus Einstellungen gespeicherte Schlüssel erfüllt die Adapter-Vorprüfung");
  const id = await executor.start("Neutraler Testsatz.", {art:"chat"});
  for (let n = 0; n < 20 && (await executor.status(id)).state === "running"; n++) await new Promise(resolve => setTimeout(resolve, 1));
  assert.equal((await executor.result(id)).text, "Google-Antwort");
  assert.equal(t.requests.length, 1);
});

test("widerrufene Cloud-Zustimmung verhindert den echten Analyse-Formulareinstieg", async () => {
  const t = make({provider:"openai",consent:false});
  t.api.kiKeyWrite("OPENAI_API_KEY", OPENAI_KEY);
  t.ctx.GW_PORTS.ai = t.api.aiLaufAnschluss();
  harness.run(t.ctx, ["ki-web.js"]);
  assert.equal(t.api.ohConsentOk(), false, "echte Zustimmungsfunktion sieht den gespeicherten Widerruf");
  const form = {
    querySelectorAll:() => [{value:"language"}],
    querySelector:name => name === '[name="scope"]' ? {value:"1"} : {checked:false}
  };
  await assert.rejects(() => t.ctx.kiStartAnalysis(form), error => /Zustimmung|Cloud|erlaubt|widerspricht/.test(error.message));
  assert.equal(t.requests.length, 0, "keine Datenübertragung nach Widerruf");
});

function makeTags({failPatch = false} = {}) {
  const id = "abcdef0123456789abcdef0123456789", tags = {server:"behalten"};
  const runtimeKey = "runtime-integration-fake", cloudKey = "openhands-integration-fake";
  const t = make({fetch:async (url, init) => {
    const u = new URL(url), method = init.method || "GET";
    if (u.origin === "https://app.all-hands.dev") {
      assert.equal(init.headers.Authorization, "Bearer " + cloudKey);
      if (u.pathname === "/api/v1/app-conversations" && method === "POST") {
        assert.equal("tags" in JSON.parse(init.body), false, "Cloud-Startschema bekommt keine erfundenen Tags");
        return {ok:true,status:200,json:async () => ({id:"start-task",sandbox_id:"sandbox-fixture"})};
      }
      if (u.pathname.endsWith("/start-tasks")) return {ok:true,status:200,json:async () => [{id:"start-task",status:"READY",app_conversation_id:id,sandbox_id:"sandbox-fixture"}]};
      if (u.pathname === "/api/v1/app-conversations") return {ok:true,status:200,json:async () => [{id,conversation_url:"https://sandbox.prod-runtime.all-hands.dev/api/conversations/" + id,session_api_key:runtimeKey}]};
    }
    if (u.origin === "https://sandbox.prod-runtime.all-hands.dev" && u.pathname === "/api/conversations/" + id) {
      assert.equal(init.headers["X-Session-API-Key"], runtimeKey);
      assert.equal(init.headers.Authorization, undefined, "Cloud-Key wird nicht an den Agent gesendet");
      if (method === "PATCH") {
        if (failPatch) return {ok:false,status:503,json:async () => ({detail:runtimeKey})};
        Object.assign(tags, JSON.parse(init.body).tags);
      }
      return {ok:true,status:200,json:async () => ({tags:{...tags}})};
    }
    throw new Error("Unerwartete Tag-HTTP-Anfrage im Integrationstest: " + url);
  }});
  // Echte Settings-Funktionen und ohFetch, nur HTTP sowie Repository-Metadaten nachgebildet.
  t.api.kiKeyWrite("OPENHANDS_API_KEY", cloudKey);
  t.api.SET.aiLib.default_provider = "openhands";
  t.api.SET.aiLib.default_model = "fixture-model";
  t.api.SET.aiLibFor = "test-owner/test-library";
  t.ctx.APP_VERSION = "1.9.24";
  t.ctx.OH_CHECK = {};
  t.ctx.GW_PORTS.git = {repoInfo:async () => ({id:42,full_name:"test-owner/test-library"})};
  harness.run(t.ctx, ["openhands-tags-web.js"]);
  return {...t,id,tags,runtimeKey,cloudKey};
}

for (const failPatch of [false, true]) {
  test("echter Anker-Start bestätigt Tags oder warnt ohne Doppelstart: " + (failPatch ? "Agent-Fehler" : "Erfolg"), async () => {
    const t = makeTags({failPatch});
    const started = await t.ctx.ohSandboxAnchorStart("sandbox-fixture", "test-owner/test-library", "test-owner/test-library#buch/probe");
    assert.equal(started.id, t.id, "Start-Ergebnis bleibt auch bei Tag-Fehler erhalten");
    const posts = t.requests.filter(r => r.init.method === "POST");
    assert.equal(posts.length, 1, "genau ein Cloud-Start, nie Tag-Retry als zweites Gespräch");
    assert.equal(t.ctx.GW_PORTS.openhandsTags.status().state, failPatch ? "warn" : "ok");
    if (!failPatch) {
      assert.equal(t.tags.auftrag, "anker");
      assert.equal(t.tags.buch, "probe");
      assert.equal(t.tags.webapp, "1.9.24");
      assert.equal(t.tags.server, "behalten");
      const methods = t.requests.filter(r => r.url.startsWith("https://sandbox.")).map(r => r.init.method);
      assert.deepEqual(methods, ["GET", "PATCH", "GET"], "Agent bestätigt nach dem Patch die gespeicherten Tags");
    }
    const publicStatus = JSON.stringify(t.ctx.GW_PORTS.openhandsTags.status());
    assert.equal(publicStatus.includes(t.runtimeKey), false);
    assert.equal(publicStatus.includes(t.cloudKey), false);
  });
}

test("Pending-Recovery verwendet Tags des ursprünglichen Buchs statt des inzwischen geöffneten Buchs", async () => {
  const t = makeTags(), key = "test-owner/test-library", book = key + "#buch/probe";
  const snapshot = t.ctx.ohTagsContext({auftrag:"figurengespraech",rolle:"figur",model:"fixture-model"});
  t.ctx.ohPendingSet(key, {task:"start-task",book,kind:"figure",tags:snapshot});
  t.api.S.book.branch = "buch/anderes-buch";
  const result = await t.ctx.ohPendingResolve(key, book);
  assert.equal(result.id, t.id);
  assert.equal(t.tags.buch, "probe");
  assert.equal(t.tags.auftrag, "figurengespraech");
  assert.equal(t.ctx.GW_PORTS.openhandsTags.status().state, "ok");
  assert.equal(t.requests.filter(r => r.init.method === "POST").length, 0, "Recovery startet kein zweites Gespräch");
});
