// #1870: der gemeinsame Antwortweg über den echten Anschluss. Zustimmung, Schlüssel und Modell kommen aus
// der Bibliothek, der HTTP-Aufruf an Anthropic ist nachgebildet. Geprüft wird, dass der Text der Ansicht
// wirklich im Auftrag steht und die Antwort zurückkommt – ohne echten Schlüssel, ohne Netz.
// Aufruf: node apps/web/tests/antwortweg-anschluss.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");

const KEY = "sk-ant-nachbildung-123456";

function make(over){
  over = over || {};
  const speicher = {"gw.ki.keys": JSON.stringify({ANTHROPIC_API_KEY: KEY})}, requests = [];
  const ctx = {
    S:{owner:"o", repo:"r", book:{branch:"buch/x", title:"Testbuch"}, cfg:{}, readRef:"buch/x", login:"peter"},
    GW_PORTS:{}, store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = v; }},
    console, setTimeout, clearTimeout, Date, JSON, Object, String, Number, Math, Promise, Set, Array, RegExp, Error, AbortController,
    esc:String, show(){}, errText:e => String((e && e.message) || e),
    document:{addEventListener(){}, getElementById:() => null, querySelectorAll:() => []},
    ohKey:() => "", ohConsentOk:() => over.consent !== false,
    fetch:async (url, init) => {
      requests.push({url, init, body:JSON.parse(init.body)});
      return {ok:true, status:200, json:async () => ({id:"msg_1", model:"claude-haiku-5-5", stop_reason:"end_turn",
        content:[{type:"text", text:"Ich bin Anna und es geht mir gut."}], usage:{input_tokens:10, output_tokens:6}})};
    }
  };
  harness.run(ctx, ["ai/provider-core-web.js", "ai/executor-web.js", "ai/budget-web.js", "ai/anthropic-web.js",
    "ai/lauf-anschluss-web.js", "einstellungen-web.js", "antworten-web.js"]);
  vm.runInContext("this.api = {GW_PORTS, SET, gwAntwortZug, gwAntwortWeg, gwAntwortGrund, GW_ANTHROPIC_URL};", ctx);
  ctx.api.SET.aiLib = {cloud_consent:{granted:over.consent !== false, granted_at:"2026-12-20T10:00:00Z"},
    accesses:{anthropic:{enabled:true, position:1, limit_runs:5, key_name:"ANTHROPIC_API_KEY", model:"claude-haiku-5-5"}}};
  ctx.api.SET.aiLibFor = "o/r";
  ctx.GW_PORTS.ai = vm.runInContext("aiLaufAnschluss()", ctx);
  return {ctx, api:ctx.api, requests};
}

(async () => {
  // 1. Nur Claude eingerichtet, OpenHands fehlt: der direkte Weg gilt.
  let t = make();
  assert.equal(t.api.gwAntwortWeg(), "direkt");

  // 2. Ein Zug erreicht wirklich den Anbieter, mit Systemtext, Verlauf und Modell der Verbindung.
  const r = await t.api.gwAntwortZug("Frage an Anna:\nWie geht es dir?",
    {art:"figur", system:"Du bist Anna.", messages:[{role:"user", content:"Wie geht es dir?"}], pause:0});
  assert.equal(r.text, "Ich bin Anna und es geht mir gut.", "die Antwort kommt beim Aufrufer an");
  assert.equal(t.requests.length, 1, "genau ein Aufruf");
  assert.equal(t.requests[0].url, t.api.GW_ANTHROPIC_URL);
  assert.equal(t.requests[0].body.system, "Du bist Anna.");
  assert.deepEqual(JSON.parse(JSON.stringify(t.requests[0].body.messages)), [{role:"user", content:"Wie geht es dir?"}]);
  assert.equal(t.requests[0].body.model, "claude-haiku-5-5", "das Modell der Verbindung geht mit");
  assert.match(String(t.requests[0].init.headers["x-api-key"] || t.requests[0].init.headers["X-Api-Key"] || ""), /^sk-ant-/, "der Schlüssel der Verbindung wird benutzt");
  assert.doesNotMatch(JSON.stringify(r), /sk-ant-/, "der Schlüssel steht nie im Ergebnis");

  // 3. Ohne Zustimmung der Bibliothek startet nichts, und es geht kein Text hinaus.
  t = make({consent:false});
  assert.equal(t.api.gwAntwortWeg(), "keiner");
  assert.match(t.api.gwAntwortGrund(), /Zustimmung/);
  // Die Ansicht startet gar nicht erst und nennt den Grund; der Anschluss prüft die Zustimmung zusätzlich.
  await assert.rejects(() => t.api.gwAntwortZug("Frage an Anna", {art:"figur", pause:0}),
    e => e.code === "ai_setup" && e.einstellungen === "ki" && /Zustimmung/.test(e.message));
  assert.equal(t.requests.length, 0, "ohne Zustimmung kein HTTP an den Anbieter");

  console.log("antwortweg-anschluss.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
