// OpenAI-kompatible Server als Verbindung (Q448 zu #1714): Adresse je Eintrag, Prüfung über /models, Klartext.
// Aufruf: node apps/web/tests/openai-kompatibel.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const TOKEN = "sk-local-secret-987654";

function make(over){
  over = over || {};
  const calls = {requests: []};
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, AbortController, setTimeout,
    location: {protocol: over.protocol || "https:"},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      return over.fetch(url, init, calls);
    }
  };
  vm.createContext(ctx);
  vm.runInContext([read("ai/provider-core-web.js"), read("ai/executor-web.js"), read("ai/openai-kompatibel-web.js")].join("\n") +
    "\nthis.api={GW_EXECUTORS, gwExecutorMake, gwOpenAiKompatBase, gwOpenAiKompatPruefen, gwOpenAiKompatChat," +
    " gwOpenAiKompatSend, gwOpenAiKompatFaehigkeiten, gwOpenAiKompatExecutor, gwOpenAiKompatAbort};", ctx);
  return {ctx, calls, api: ctx.api};
}
const json = (status, body) => ({ok: status < 400, status, text: async () => JSON.stringify(body)});
const okModels = (ids) => json(200, {object:"list", data: ids.map(id => ({id, object:"model"}))});
const okChat = (text, model) => json(200, {model: model || "llama3", choices:[{message:{role:"assistant", content:text}, finish_reason:"stop"}],
  usage:{prompt_tokens:12, completion_tokens:5, total_tokens:17}});
const warte = async (impl, id) => { for (let i = 0; i < 200; i++){ const st = await impl.status(id); if (st.state !== "running") return st; await new Promise(r => setTimeout(r, 5)); } return impl.status(id); };
const plain = o => JSON.parse(JSON.stringify(o));

(async () => {
  // 1. Adresse: Basis-URL ohne /v1, mit /api bleibt /api
  let t = make({fetch: async () => okModels(["llama3"])});
  assert.equal(t.api.gwOpenAiKompatBase("http://127.0.0.1:3000/api"), "http://127.0.0.1:3000/api");
  assert.equal(t.api.gwOpenAiKompatBase("http://127.0.0.1:3000/api/"), "http://127.0.0.1:3000/api");
  assert.equal(t.api.gwOpenAiKompatBase("https://server/v1"), "https://server");
  assert.equal(t.api.gwOpenAiKompatBase("https://server/v1/chat/completions"), "https://server");
  assert.equal(t.api.gwOpenAiKompatBase("   "), "");

  // 2. Prüfung: nur /models, zwei Server mit eigenen Adressen, Token optional
  t = make({protocol:"http:", fetch: async () => okModels(["llama3", "qwen2"])});
  const p1 = await t.api.gwOpenAiKompatPruefen({name:"Lokal", base_url:"http://127.0.0.1:3000/api", key:TOKEN});
  assert.equal(p1.ok, true);
  assert.deepEqual(plain(p1.models), ["llama3", "qwen2"]);
  assert.equal(p1.count, 2);
  assert.equal(t.calls.requests[0].url, "http://127.0.0.1:3000/api/v1/models");
  assert.equal(t.calls.requests[0].init.headers.authorization, "Bearer " + TOKEN);
  t = make({fetch: async () => okModels(["mistral"])});
  const p2 = await t.api.gwOpenAiKompatPruefen({name:"Ollama", base_url:"https://ollama.example"});
  assert.equal(p2.ok, true);
  assert.equal(t.calls.requests[0].url, "https://ollama.example/v1/models");
  assert.equal(t.calls.requests[0].init.headers.authorization, undefined, "ohne Token kein Authorization-Kopf");
  assert.equal(t.calls.requests.length, 1, "nur die Modellliste, kein Modellaufruf");

  // 3. http auf einer https-Seite: Klartext ohne Anfrage
  t = make({fetch: async () => okModels(["x"])});
  const http = await t.api.gwOpenAiKompatPruefen({name:"Lokal", base_url:"http://127.0.0.1:3000/api"});
  assert.equal(http.ok, false);
  assert.match(http.message, /https/);
  assert.match(http.message, /keine http-Adresse/);
  assert.equal(t.calls.requests.length, 0, "keine Anfrage bei http auf https");

  // 4. Netzwerkfehler: drei Ursachen im Klartext, kein Token in der Meldung
  t = make({fetch: async () => { throw new TypeError("Failed to fetch " + TOKEN); }});
  const weg = await t.api.gwOpenAiKompatPruefen({name:"Lokal", base_url:"https://lokal.example", key:TOKEN});
  assert.equal(weg.ok, false);
  assert.match(weg.message, /nicht zugelassen oder ist nicht erreichbar/);
  assert.match(weg.message, /Adresse richtig, http\/https passend, Ursprung freigegeben/);
  assert.match(weg.message, /OLLAMA_ORIGINS/);
  assert.equal(weg.message.includes(TOKEN), false, "der Token steht nicht in der Meldung");

  // 5. Antwort ohne JSON und Fehlerstatus im Klartext
  t = make({fetch: async () => ({ok:false, status:404, text: async () => "<html>Not Found</html>"})});
  const falsch = await t.api.gwOpenAiKompatPruefen({name:"Lokal", base_url:"https://lokal.example"});
  assert.equal(falsch.ok, false);
  assert.equal(falsch.error_class, "invalid");
  assert.match(falsch.message, /kennt diesen Pfad nicht/);
  t = make({fetch: async () => ({ok:true, status:200, text: async () => "<html>Anmeldung</html>"})});
  const html = await t.api.gwOpenAiKompatPruefen({name:"Lokal", base_url:"https://lokal.example"});
  assert.equal(html.ok, false);
  assert.match(html.message, /kein JSON/);
  assert.match(html.message, /Open WebUI/);

  // 6. Chat je Server: eigene Adresse, Modell, Verbrauch; zwei Läufe, zwei Server
  const ziele = [];
  t = make({fetch: async (url) => { ziele.push(url); return okChat("Antwort von " + url, "llama3"); }});
  const a = await t.api.gwOpenAiKompatChat({text:"Sag Hallo.", model:"llama3"}, {name:"A", base_url:"https://a.example", key:TOKEN});
  assert.equal(a.text, "Antwort von https://a.example/v1/chat/completions");
  assert.deepEqual(plain(a.usage), {input_tokens:12, output_tokens:5, total_tokens:17});
  const bodyA = JSON.parse(t.calls.requests[0].init.body);
  assert.deepEqual(plain(bodyA), {model:"llama3", messages:[{role:"user", content:"Sag Hallo."}]});
  const lokal = make({protocol:"http:", fetch: async (url) => { ziele.push(url); return okChat("Antwort von " + url, "mistral"); }});
  const b = await lokal.api.gwOpenAiKompatChat({text:"Sag Hallo.", model:"mistral"}, {name:"B", base_url:"http://127.0.0.1:3000/api"});
  assert.equal(ziele[1], "http://127.0.0.1:3000/api/v1/chat/completions");
  assert.equal(b.model, "mistral");
  const mitSystem = await t.api.gwOpenAiKompatChat({text:"Frage", system:"Du bist knapp.", model:"llama3"}, {base_url:"https://a.example"});
  assert.equal(mitSystem.text.startsWith("Antwort von"), true);
  assert.deepEqual(plain(JSON.parse(t.calls.requests[1].init.body).messages[0]), {role:"system", content:"Du bist knapp."});

  // 7. Chat: fehlende Adresse, fehlendes Modell, leerer Auftrag – Klartext vor der Anfrage
  t = make({fetch: async () => okChat("x")});
  await assert.rejects(() => t.api.gwOpenAiKompatChat({text:"Hallo", model:"m"}, {name:"Ohne"}),
    e => /fehlt die Adresse/.test(e.message));
  await assert.rejects(() => t.api.gwOpenAiKompatChat({text:"Hallo"}, {name:"Ohne Modell", base_url:"https://x.example"}),
    e => /fehlt das Modell/.test(e.message));
  await assert.rejects(() => t.api.gwOpenAiKompatChat({text:"   ", model:"m"}, {name:"Leer", base_url:"https://x.example"}),
    e => /Bitte den Auftrag eintragen/.test(e.message));
  assert.equal(t.calls.requests.length, 0);

  // 8. Fähigkeiten: zurückhaltend, ohne Werkzeug-Zusage; Ollama nur auf Ansage
  t = make({fetch: async (url) => url.endsWith("/v1/models") ? okModels(["llama3"]) : json(200, {capabilities:["completion", "tools"]})});
  const caps = await t.api.gwOpenAiKompatFaehigkeiten({name:"A", base_url:"https://a.example", model:"llama3"});
  assert.equal(caps.erreichbar, true);
  assert.equal(caps.models, 1);
  assert.equal(caps.tools, false, "ohne Ollama-Angabe keine Werkzeug-Zusage");
  assert.equal(caps.vision, false);
  assert.equal(caps.streaming, false);
  assert.equal(t.calls.requests.length, 1, "ohne Ollama-Angabe wird /api/show nicht gefragt");
  t = make({fetch: async (url) => url.endsWith("/v1/models") ? okModels(["llama3"]) : json(200, {capabilities:["completion", "tools", "vision"]})});
  const ollama = await t.api.gwOpenAiKompatFaehigkeiten({name:"Ollama", base_url:"https://o.example", model:"llama3", ollama:true});
  assert.equal(ollama.tools, true, "Ollama meldet Werkzeuge, dann gilt das");
  assert.equal(ollama.vision, true);
  assert.deepEqual(plain(ollama.reported), ["completion", "tools", "vision"]);

  // 9. Ausführer: angemeldet, ehrliche Zusagen, Lauf über start/status/result
  t = make({fetch: async () => okChat("Antwort", "llama3")});
  assert.ok(t.api.GW_EXECUTORS.names().includes("openai_compatible"));
  const impl = t.api.gwExecutorMake("openai_compatible");
  assert.deepEqual(plain(impl.capabilities()), {progress:false, cancel:true, cost:false, summary:false,
    repoWrite:false, streaming:false, longRuns:false});
  const id = await impl.start("Sag Hallo.", {base_url:"https://a.example", model:"llama3", key:TOKEN, name:"A"});
  assert.match(id, /^oai-/);
  await warte(impl, id);
  const res = await impl.result(id);
  assert.equal(res.text, "Antwort");
  assert.equal(res.model, "llama3");
  assert.equal(res.base_url, "https://a.example");
  assert.deepEqual(plain(res.usage), {input_tokens:12, output_tokens:5, total_tokens:17});

  // 10. Ausführer: Fehler im Lauf, Abbruch
  t = make({fetch: async () => { throw new TypeError("Failed to fetch"); }});
  const kaputt = t.api.gwExecutorMake("openai_compatible");
  const kId = await kaputt.start("Sag Hallo.", {base_url:"https://a.example", model:"llama3"});
  const kSt = await warte(kaputt, kId);
  assert.equal(kSt.state, "err");
  assert.match(kSt.text, /OLLAMA_ORIGINS/);
  t = make({fetch: (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener("abort", () => { const e = new Error("aborted"); e.name = "AbortError"; reject(e); });
  })});
  const laufend = t.api.gwExecutorMake("openai_compatible");
  const lId = await laufend.start("Lange Antwort.", {base_url:"https://a.example", model:"llama3"});
  await new Promise(r => setTimeout(r, 5));
  assert.equal((await laufend.status(lId)).state, "running");
  assert.equal((await laufend.cancel(lId)).stopped, true);
  const nach = await warte(laufend, lId);
  assert.equal(nach.state, "err");
  assert.match(nach.text, /abgebrochen/);
  assert.equal((await laufend.cancel(lId)).stopped, false);

  // 11. Ausführer: Klartext vor dem Start
  t = make({fetch: async () => okChat("x")});
  await assert.rejects(() => t.api.gwExecutorMake("openai_compatible").start("Hallo", {}),
    e => e.error_class === "invalid" && /fehlt die Adresse/.test(e.message));
  assert.equal(t.calls.requests.length, 0);

  console.log("openai-kompatibel.test.cjs: ok");
})();
