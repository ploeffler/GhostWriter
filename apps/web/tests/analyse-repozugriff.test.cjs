// Q536 / #1869: „Analyse starten“ verlangt den Schreibzugriff aufs Repository. Direkte Dienste (Claude, OpenAI,
// Google, eigene Server) bekommen den Skript-Auftrag nicht; die Meldung nennt den Dienst, der wirklich arbeitet.
// Nachgestellt ohne echten Dienst: nur der Ausführer ist beobachtet, kein Anbieterschlüssel im Spiel.
// Aufruf: node apps/web/tests/analyse-repozugriff.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");

const CHAPTERS = [
  {id:"ch-01", title:"Ankunft", sections:[{id:"sec-01", title:"Hafen", path:"chapters/ch-01/sections/sec-01.md", status:"writing"}]}
];
const KEY = "sk-attrappe-123456";

function form(values, checked){
  return {
    querySelector: sel => {
      const m = /^\[name="([^"]+)"\]$/.exec(sel);
      if (!m) return null;
      return {value:values[m[1]] === undefined ? "" : values[m[1]], checked:!!values[m[1]]};
    },
    querySelectorAll: sel => /:checked/.test(sel) ? checked.map(v => ({value:v})) : []
  };
}

function make(aiLib, extraStore){
  const starts = [], dispatched = [], ohStarts = [], fetches = [];
  const speicher = Object.assign({
    "gw.ki.keys": JSON.stringify({ANTHROPIC_API_KEY:KEY, OPENAI_API_KEY:KEY, GEMINI_API_KEY:KEY, LOCAL_API_KEY:KEY})
  }, extraStore || {});
  const ctx = {
    S:{owner:"o", repo:"r", book:{branch:"buch/x", title:"Testbuch"}, cfg:{}, readRef:"buch/x", login:"peter"},
    GW_PORTS:{}, store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = v; }},
    console, setTimeout, clearTimeout, Date, JSON, Object, String, Number, Math, Promise, Set, Array, RegExp, Error,
    AbortController, esc:String, chapters:() => CHAPTERS, allSecs:() => CHAPTERS.flatMap(c => c.sections.map(s => ({c, s}))),
    cached:() => null, front:() => ({}), msOf:t => String(t || ""), chkScopeNumber:() => "",
    show(){}, loadBookData:async () => {}, loadSecFiles:async () => {}, busy(){}, crumbs(){},
    $:() => null, msgBox:() => "", window:{scrollTo(){}}, errText:e => String((e && e.message) || e),
    getFile:async () => { throw {message:"ohne Datei"}; }, webResearch:async () => {}, nowIso:() => "2026-12-23T23:00:00Z",
    document:{addEventListener(){}, getElementById:() => null, querySelectorAll:() => []},
    __start:(art, prompt, opts) => { starts.push({art, prompt, opts}); return "lauf-" + art; },
    __dispatch:(file, ref, inputs) => { dispatched.push({file, ref, inputs}); },
    __ohStart:(text, opts) => { ohStarts.push({text, opts}); return "conv-openhands"; },
    fetch: async (url, init) => { fetches.push({url, init}); throw new Error("kein Echtlauf im Test"); }
  };
  harness.run(ctx, ["ai/provider-core-web.js", "ai/executor-web.js", "ai/budget-web.js", "ai/lauf-anschluss-web.js",
    "einstellungen-web.js", "ai/anthropic-web.js", "ai/openai-web.js", "ai/google-web.js", "ai/openai-kompatibel-web.js"]);
  vm.runInContext(`this.api = {GW_PORTS, GW_EXECUTORS, SET};`, ctx);
  ctx.api.SET.aiLib = aiLib;
  ctx.api.SET.aiLibFor = "o/r";
  ctx.GW_PORTS.git = {dispatch:async (file, ref, inputs) => ctx.__dispatch(file, ref, inputs), listRuns:async () => [],
    listDir:async () => [], runJobs:async () => [], cancelRun:async () => {}};
  ctx.GW_PORTS.ai = vm.runInContext("aiLaufAnschluss()", ctx);
  ctx.ohStart = ctx.__ohStart;
  harness.run(ctx, ["ki-web.js"]);
  vm.runInContext("this.ki = {kiStartAnalysis, kiPanel, kiAnalyseMoeglich, KI};", ctx);
  return {ctx, starts, dispatched, ohStarts, fetches, ki:ctx.ki};
}

const zustimmung = {granted:true, granted_at:"2026-12-20T10:00:00Z"};
/* OpenHands braucht Schlüssel und Sandbox-Anker; die Action braucht beides nicht. */
const OH_STORE = {"gw.ki.openhands": KEY,
  "gw.ki.openhands.anchor": JSON.stringify({"o/r":{sandbox_id:"sb-1", conversation_id:"conv-1"}})};
const buch = ["language"];

(async () => {
  // 1. Nur Claude: kein Skript-Auftrag geht hinaus, der Klartext nennt Claude und den Weg
  let t = make({cloud_consent:zustimmung, accesses:{anthropic:{enabled:true, position:1, limit_runs:5, model:"claude-x", key_name:"ANTHROPIC_API_KEY"}}});
  let problem = await t.ki.kiStartAnalysis(form({scope:"book"}, buch));
  assert.match(problem, /Schreibzugriff aufs Repository/, "der Auftrag verlangt, was er braucht");
  assert.match(problem, /Anthropic/, "die Meldung nennt den Dienst");
  assert.match(problem, /OpenHands oder die GitHub-Action/, "die Meldung nennt den Weg");
  assert.equal(t.fetches.length, 0, "keine Anfrage an Claude");
  assert.equal(t.starts.length, 0, "kein Lauf gestartet");
  assert.equal(t.ki.KI.runs.length, 0, "kein Lauf vorgemerkt");
  assert.equal(t.ki.kiAnalyseMoeglich(), false, "der Hinweis vor dem Start weiß es");
  assert.match(await t.ki.kiPanel(), /Schreibzugriff aufs Repository/, "die Karte warnt vor dem Klick");

  // 2. Je Dienst: Claude, OpenAI, Google und ein eigener Server bekommen den Auftrag nicht
  for (const [id, row] of [
    ["anthropic", {type:"anthropic", model:"claude-x", key_name:"ANTHROPIC_API_KEY"}],
    ["openai", {type:"openai", model:"gpt-x", key_name:"OPENAI_API_KEY"}],
    ["google", {type:"google", model:"gemini-x", key_name:"GEMINI_API_KEY"}],
    ["compat", {type:"openai_compatible", model:"qwen", key_name:"LOCAL_API_KEY", base_url:"http://127.0.0.1:11434"}]
  ]){
    t = make({cloud_consent:zustimmung, accesses:{[id]:Object.assign({enabled:true, position:1, limit_runs:5}, row)}});
    problem = await t.ki.kiStartAnalysis(form({scope:"2"}, buch));
    assert.match(problem, /Schreibzugriff aufs Repository/, id + ": wird ohne Anfrage übergangen");
    assert.equal(t.fetches.length + t.starts.length + t.dispatched.length, 0, id + ": nichts geht hinaus");
  }

  // 3. OpenHands: Ablauf unverändert, Meldung nennt OpenHands, der Auftrag verlangt repoWrite und Sandbox
  t = make({cloud_consent:zustimmung, default_provider:"openhands", default_model:"deepseek-v4.1-flash",
    accesses:{openhands:{enabled:true, position:1, limit_runs:5, model:"deepseek-v4.1-flash"}}}, OH_STORE);
  assert.equal(await t.ki.kiStartAnalysis(form({scope:"book"}, buch)), "", "OpenHands startet");
  assert.equal(t.ohStarts.length, 1, "genau ein Lauf");
  assert.deepEqual(JSON.parse(JSON.stringify(t.ohStarts[0].opts.needs)), ["repoWrite", "sandbox"], "Schreibzugriff und Sandbox");
  assert.match(t.ki.KI.msg, /über die OpenHands-Verbindung gestartet/);
  assert.match(t.ohStarts[0].text, /scripts\/analyze\.py \. run --kind language --scope book/);

  // 4. GitHub-Action ohne eingeschaltete Verbindung: Ablauf unverändert, Meldung nennt die Action
  t = make({cloud_consent:zustimmung, accesses:{}});
  assert.equal(await t.ki.kiStartAnalysis(form({scope:"2"}, buch)), "", "die Action startet");
  assert.equal(t.dispatched.length, 1, "genau eine Action");
  assert.deepEqual(JSON.parse(JSON.stringify(t.dispatched[0].inputs)).kind, "language");
  assert.match(t.ki.KI.msg, /über die GitHub-Action gestartet/);

  // 5. Claude steht vorn, OpenHands dahinter: Claude wird übergangen, OpenHands arbeitet, die Meldung stimmt
  t = make({cloud_consent:zustimmung, default_provider:"openhands", default_model:"deepseek-v4.1-flash", accesses:{
    anthropic:{type:"anthropic", enabled:true, position:1, limit_runs:5, model:"claude-x", key_name:"ANTHROPIC_API_KEY"},
    openhands:{enabled:true, position:2, limit_runs:5, model:"deepseek-v4.1-flash"}}}, OH_STORE);
  assert.equal(await t.ki.kiStartAnalysis(form({scope:"2"}, buch)), "");
  assert.equal(t.fetches.length, 0, "Claude bekommt keine Anfrage");
  assert.equal(t.ohStarts.length, 1, "OpenHands übernimmt");
  assert.match(t.ki.KI.msg, /über die OpenHands-Verbindung gestartet/);
  assert.match(t.ctx.GW_PORTS.ai.uebernahme(), /Position 1 \(Anthropic\).*Schreibzugriff aufs Repository/);
  assert.equal(t.ki.kiAnalyseMoeglich(), true, "mit OpenHands ist der Weg frei");
  assert.equal((await t.ki.kiPanel()).includes("Schreibzugriff aufs Repository. "), false, "keine Warnung in der Karte");

  console.log("analyse-repozugriff.test.cjs: ok");
})().catch(e => { console.error(e); process.exitCode = 1; });
