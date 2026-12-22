// Reiter „Connectoren“ (#1715, B4): Katalog sichtbar, OAuth-Dienste ausgegraut, Token nur maskiert,
// höchstens drei Zuweisungen, „Prüfen“ ohne Modellaufruf.
// Aufruf: node apps/web/tests/connectoren-ansicht.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");

const TOKEN = "tvly-" + "test-token-1234567890";
const TAG = "2026-12-22T10:00:00";
const FILES = ["ai/connectoren-katalog-web.js", "ai/budget-web.js", "ai/connectoren-web.js", "connectoren-ansicht-web.js"];

function make(){
  const speicher = {};
  const ctx = {console, store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = v; }}};
  harness.run(ctx, FILES);
  return ctx;
}

const ctx = make();
let c = ctx.connectorNeu("tavily");
c = ctx.connectorTokenSetzen(c, TOKEN);
c = ctx.connectorErlaubnisSetzen(c, ["tavily_search", "create_actor"]);
c = ctx.connectorSichern(Object.assign({}, c, {an:true, limit_aufrufe:5, aufrufe_lauf:2, zuweisungen:["anthropic"]}));
const verbindungen = [
  {id:"anthropic", name:"Claude (Anthropic)", type:"anthropic"},
  {id:"openhands", name:"OpenHands", type:"openhands"},
  {id:"openai", name:"OpenAI", type:"openai"},
  {id:"google", name:"Google", type:"google"}
];
const html = ctx.connectorenAnsichtHtml({connectoren:[c], verbindungen, jetzt:TAG});

// 1. Bereich und Katalog
assert.match(html, /id="gw-connectoren"/);
assert.match(html, /<b>Connectoren<\/b>/);
assert.match(html, /Externe Dienste/);
for (const name of ["Tavily", "Apify", "ElevenLabs", "fal\.ai"]) assert.match(html, new RegExp(name));

// 2. OAuth-Dienste ausgegraut, mit Grund
assert.match(html, /<section class="card dim" data-connector="fal">/);
assert.match(html, /<section class="card dim" data-connector="elevenlabs">/);
assert.match(html, /OAuth/);
assert.match(html, /ausgegraut/);

// 3. Token nie im Klartext, nur maskiert
assert.ok(!html.includes(TOKEN), "die Ansicht enthält nicht das Token");
assert.match(html, /•••• /);
assert.match(html, new RegExp(TOKEN.slice(-4)));
assert.match(html, /nur in diesem Browser/);

// 4. Erlaubnisliste mit Warnung bei schreibenden Namen
assert.match(html, /Erlaubnisliste/);
assert.match(html, /create_actor/);
assert.match(html, /ändern etwas beim Dienst/);

// 5. Limits und Zuweisungen
assert.match(html, /Nutzung heute: 0 von 5 Aufrufen/);
assert.match(html, /Aufrufe je Lauf/);
assert.match(html, /Höchstens drei Zuweisungen; Standard ist keine\./);
assert.match(html, /data-verbindung="anthropic" checked/);
assert.match(html, /nur Erlaubnis und Anzeige/);
assert.match(html, /data-act="connector-pruefen"/);
assert.match(html, /Prüfen \(listet Werkzeuge, kostenlos\)/);

// 6. Anlegen aus dem Katalog, solange nichts gespeichert ist
assert.match(html, /data-act="connector-neu" data-katalog="apify"/);

// 7. Keine freie Adresse: kein Eingabefeld für MCP-Adressen
assert.ok(!/data-connector-url|mcp_url/.test(html), "die Ansicht bietet keine freie Adresse");

// 8. Maskierung escapt HTML
assert.equal(ctx.connectorEsc('<b>"x"</b>'), "&lt;b&gt;&quot;x&quot;&lt;/b&gt;");

console.log("connectoren-ansicht.test.cjs: ok");
