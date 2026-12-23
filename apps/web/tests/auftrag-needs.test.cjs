// Voraussetzungen vor dem Start (Q429 zu #1584): Formulare schicken `opts.needs` mit, der Rahmen nennt
// Fehlendes im Klartext und startet nichts. Ein Fall je Auftragstyp.
// Aufruf: node apps/web/tests/auftrag-needs.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const KEY = "sk-ant-secret-123456";

/* OpenHands-Weg über GW_PORTS.ai wie im Betrieb: Sandbox vorhanden oder nicht, Start zählt mit. */
function ohne(over){
  over = over || {};
  const calls = {starts: 0};
  const ctx = {
    S: {owner:"o", repo:"r", book:{branch:"buch/x"}},
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, setTimeout, clearTimeout, encodeURIComponent,
    store: {get: () => null, set: () => {}},
    ohKey: () => "sk-test", ohConsentOk: () => true,
    ohStart: async () => { calls.starts += 1; return "conv-1"; },
    ohSandboxKey: () => "o/r", ohAnchorGet: () => over.sandbox ? {sandbox_id:"sb-1"} : null,
    ohConsentBook: () => "o/r#buch/x", ohPendingGet: () => null, ohPendingResolve: async () => null,
    ohProfileGet: () => "", ohAdoptStart: async r => r.id, ohSessionRecord: async () => null,
    ohFetch: async () => null, ohHistory: () => [], ohEventList: r => r || [],
    ohRunning: st => ["running", "starting"].includes(String(st || "").toLowerCase()), ohCostText: () => "",
    kiResolveRole: () => ({provider:"openhands", model:"deepseek-v4.1-flash"})
  };
  vm.createContext(ctx);
  vm.runInContext([read("ai/executor-web.js"), read("ai/lauf-anschluss-web.js"), read("ports-web.js")].join("\n") +
    "\nthis.api={GW_PORTS};", ctx);
  ctx.api.GW_PORTS.git = {listRuns: async () => [], runJobs: async () => [], dispatch: async () => {}, cancelRun: async () => {}};
  return {calls, ai: ctx.api.GW_PORTS.ai};
}

/* Anthropic-Weg mit den echten Formularen: Schlüssel hinterlegt oder nicht, Anfragen werden gezählt. */
function claude(over){
  over = over || {};
  const calls = {requests: [], buchLaeufe: 0};
  const stored = Object.assign({}, over.stored === undefined ? {[("gw_anthropic_key")]: KEY} : over.stored);
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, AbortController, setTimeout,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      calls.requests.push({url, init});
      return {ok:true, status:200, json: async () => ({id:"msg_1", model:"claude-haiku-5-5", stop_reason:"end_turn",
        content:[{type:"text", text:"Antwort"}], usage:{input_tokens:10, output_tokens:4}})};
    }
  };
  ctx.GW_PORTS = {git:{async pushFiles(){}, async createPR(){ return {html_url:""}; }}};
  vm.createContext(ctx);
  vm.runInContext([read("ai/provider-core-web.js"), read("ai/executor-web.js"), read("ai/anthropic-web.js"),
    read("ai/anthropic-auftraege-web.js"), read("ai/anthropic-buch-web.js")].join("\n") +
    "\nthis.api={GW_ANTHROPIC_BUCH_RUNS, gwAnthropicAuftragStart, gwAnthropicKapitelStart, gwAnthropicFigurStart," +
    " gwAnthropicBuchStart};", ctx);
  return {calls, api: ctx.api};
}

const PLAN = {teile:[{pfad:"buch/kapitel/01.md", titel:"Ankunft", text:"Sie kam am Abend an."}], weggelassen:[], zeichen:23};
const fehltSchluessel = e => e.code === "ai_lauf" && /fehlt der Anthropic-Schlüssel/.test(e.message) &&
  /Gestartet wurde nichts/.test(e.message);

(async () => {
  // 1. Buchweiter Lauf ohne Sandbox: der Rahmen nennt sie vor dem Start, OpenHands wird nicht gerufen
  let t = ohne({sandbox:false});
  await assert.rejects(() => t.ai.start("Prüfe das ganze Buch.", {needs:["sandbox"]}),
    e => e.code === "ai_lauf" && /fehlt die Sandbox des Buchs/.test(e.message) &&
      /Kopfzeile/.test(e.message) && /Gestartet wurde nichts/.test(e.message),
    "ohne Sandbox kommt der Klartext vor dem Start");
  assert.equal(t.calls.starts, 0, "ohne Sandbox wird nichts gestartet");

  // 2. Mit Sandbox läuft derselbe Auftrag wie bisher
  t = ohne({sandbox:true});
  assert.equal(await t.ai.start("Prüfe das ganze Buch.", {needs:["sandbox"]}), "conv-1");
  assert.equal(t.calls.starts, 1, "mit Sandbox startet der Lauf");

  // 2b. Ohne Anforderung bleibt der erste Lauf möglich: die Sandbox entsteht beim Start wie bisher
  t = ohne({sandbox:false});
  assert.equal(await t.ai.start("Analysiere einen Abschnitt.", {}), "conv-1");
  assert.equal(t.calls.starts, 1, "kein Verlangen, kein Hindernis");

  // 3. Je Auftragstyp: Claude ohne Schlüssel nennt die Voraussetzung, keine Anfrage geht hinaus
  t = claude({stored:{}});
  const arten = [
    ["chat", () => t.api.gwAnthropicAuftragStart("Wer spricht?", {art:"chat"})],
    ["recherche", () => t.api.gwAnthropicAuftragStart("Recherchiere.", {art:"recherche"})],
    ["analyse", () => t.api.gwAnthropicAuftragStart("Analysiere.", {art:"analyse"})],
    ["kapitel", () => t.api.gwAnthropicKapitelStart("Glätte die Übergänge.", {abschnitt:"Der Regen fiel."})],
    ["figur", () => t.api.gwAnthropicFigurStart("Wer bist du?", {figur:{name:"Anna", rolle:"Nebenfigur"}})]
  ];
  for (const [art, start] of arten){
    await assert.rejects(start, fehltSchluessel, "Auftragsart " + art + ": Klartext vor dem Start");
  }
  assert.equal(t.calls.requests.length, 0, "ohne Schlüssel geht keine Anfrage hinaus");

  // 4. Buchweiter Lauf ohne Schlüssel: kein Lauf wird angelegt
  assert.throws(() => t.api.gwAnthropicBuchStart(PLAN, "Überarbeite.", {}), fehltSchluessel,
    "buchweiter Lauf: Klartext vor dem Start");
  assert.equal(Object.keys(t.api.GW_ANTHROPIC_BUCH_RUNS).length, 0, "ohne Schlüssel entsteht kein Lauf");
  assert.equal(t.calls.requests.length, 0, "und es geht nichts hinaus");

  // 5. Mit Schlüssel bleibt alles wie bisher: die Voraussetzung ist erfüllt
  t = claude({});
  assert.ok(await t.api.gwAnthropicAuftragStart("Wer spricht?", {art:"chat"}), "mit Schlüssel startet der Auftrag");
  assert.equal(t.calls.requests.length, 1, "genau eine Anfrage");
  t.api.gwAnthropicBuchStart(PLAN, "Überarbeite.", {});
  assert.equal(Object.keys(t.api.GW_ANTHROPIC_BUCH_RUNS).length, 1, "mit Schlüssel entsteht der buchweite Lauf");

  console.log("auftrag-needs.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
