// Recherche über Connectoren (#1717, C1): Suche und Volltext über den zugewiesenen Connector, Ablage mit
// Herkunft „Connector“, Zitat nur aus dem gespeicherten Volltext, Action als Ersatz, kein Token in Dateien.
// Der MCP-Dienst wird nachgebildet; es geht kein echter Aufruf hinaus.
// Aufruf: node apps/web/tests/connectoren-recherche.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");

const TOKEN = "tvly-" + "test-token-1234567890";
const TAG = "2026-12-23T10:00:00";
const FILES = ["ai/provider-core-web.js", "ai/budget-web.js", "ai/connectoren-katalog-web.js", "ai/connectoren-web.js"];
const VOLLTEXT_A = "Der Brief liegt seit einer Woche auf dem Tisch. Eine Briefmarke fehlt noch.";
const VOLLTEXT_B = "Der Kiosk ist zwei Straßen weiter und hat Briefmarken.";

function mcpAntwort(body){
  const name = String((body && body.params && body.params.name) || "");
  const args = (body && body.params && body.params.arguments) || {};
  if (name === "tavily_search") return {ok:true, status:200, json:async () => ({jsonrpc:"2.0", id:body.id,
    result:{content:[{type:"text", text:JSON.stringify({results:[
      {title:"Seite A", url:"https://example.org/a", content:"Auszug A"},
      {title:"Seite B", url:"https://example.org/b", content:"Auszug B"}]})}]}})};
  if (name === "tavily_extract"){
    const url = String((args.urls || [])[0] || "");
    const text = url.endsWith("/a") ? VOLLTEXT_A : VOLLTEXT_B;
    return {ok:true, status:200, json:async () => ({jsonrpc:"2.0", id:body.id,
      result:{content:[{type:"text", text:JSON.stringify({results:[{url, raw_content:text}]})}]}})};
  }
  return {ok:false, status:404, json:async () => ({error:{message:"unbekanntes Werkzeug"}})};
}
function make(o){
  o = o || {};
  const speicher = Object.assign({}, o.speicher || {}), calls = {requests: []};
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    setTimeout, clearTimeout,
    store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = String(v); }},
    fetch: async (url, init) => {
      const body = init && init.body ? JSON.parse(init.body) : null;
      calls.requests.push({url, body});
      if (o.fetch) return o.fetch(url, body, calls);
      return mcpAntwort(body);
    }
  };
  harness.run(ctx, FILES);
  return {ctx, speicher, calls};
}
function anlegen(ctx, extra){
  let c = ctx.connectorNeu("tavily");
  c = ctx.connectorTokenSetzen(c, TOKEN);
  c = ctx.connectorErlaubnisSetzen(c, ["tavily_search", "tavily_extract"]);
  return ctx.connectorSichern(Object.assign({}, c,
    {an:true, limit_aufrufe:5, zuweisungen:["anthropic"]}, extra || {}));
}
const ohneToken = (wert) => !JSON.stringify(wert).includes(TOKEN);

(async () => {
  // 1. Suche und Volltexte über den Connector der gewählten Verbindung
  let t = make();
  anlegen(t.ctx);
  let lauf = await t.ctx.connectorRechercheLauf({id:"anthropic"}, "Wo gibt es Briefmarken?", {jetzt:TAG});
  assert.equal(lauf.ok, true);
  assert.equal(lauf.herkunft, "Connector");
  assert.equal(lauf.connector, "tavily");
  assert.equal(lauf.treffer.length, 2, "die Suche liefert zwei Treffer");
  assert.equal(lauf.volltexte.length, 2, "je Treffer wird der Volltext geholt");
  assert.equal(lauf.volltexte[0].text, VOLLTEXT_A);
  assert.equal(t.calls.requests.length, 3, "eine Suche und zwei Volltexte");
  assert.equal(t.ctx.budgetZustand({id:"connector:tavily", name:"Tavily", type:"connector",
    limit_runs:5, limit_eur:null}, TAG).runs, 3, "jeder Werkzeugaufruf zählt gegen das Tagesbudget");
  assert.ok(ohneToken(lauf), "das Protokoll trägt kein Token");

  // 2. Zitat nur aus dem gespeicherten Volltext
  assert.equal(t.ctx.connectorZitatPruefen("Eine Briefmarke fehlt noch.", lauf.volltexte).ok, true,
    "ein wörtliches Zitat aus dem Volltext gilt");
  assert.equal(t.ctx.connectorZitatPruefen("Eine Briefmarke\nfehlt noch.", lauf.volltexte).ok, true,
    "Zeilenumbrüche zählen nicht als Unterschied");
  const fremd = t.ctx.connectorZitatPruefen("Der Kiosk ist am Marktplatz.", lauf.volltexte);
  assert.equal(fremd.ok, false, "ein Zitat, das nicht im Volltext steht, wird zurückgewiesen");
  assert.equal(fremd.grund, "nicht-im-text");
  assert.equal(t.ctx.connectorZitatPruefen("", lauf.volltexte).grund, "leer");

  // 3. Ablage: Laufdatei mit Herkunft „Connector“, Volltexte unter quellen/, maschinenlesbare Belegliste
  const b = t.ctx.connectorRechercheDateien(lauf, {ordner:"chapters/01_kapitel/research/02_abschnitt",
    abschnitt:"02_abschnitt", datum:"2026-12-23", nummer:1});
  assert.equal(b.datei, "chapters/01_kapitel/research/02_abschnitt/connector-001.md");
  const pfade = b.files.map(f => f.path);
  assert.ok(pfade.includes("chapters/01_kapitel/research/02_abschnitt/connector-001.md"));
  assert.ok(pfade.includes("chapters/01_kapitel/research/02_abschnitt/quellen-connector-001.json"));
  assert.equal(pfade.filter(p => p.includes("/quellen/") && p.endsWith(".txt")).length, 2);
  const md = b.files.find(f => f.path === b.datei).content;
  assert.ok(md.includes("herkunft: Connector"), "die Laufdatei nennt die Herkunft");
  assert.ok(md.includes("Treffer (Hinweise, keine Belege)"), "Treffer stehen ausdrücklich als Hinweise");
  assert.ok(md.includes("quellen/"), "die Laufdatei verweist auf die Volltexte");
  assert.ok(ohneToken(b.files), "keine Datei trägt das Token");
  const voll = b.files.find(f => f.path.includes("/quellen/") && f.path.endsWith(".txt"));
  assert.equal(voll.content, VOLLTEXT_A, "der Volltext steht unverändert in der Datei");
  assert.ok(lauf.volltexte.every(v => v.datei), "jeder Volltext kennt seine Datei");
  assert.equal(t.ctx.connectorZitatPruefen("Eine Briefmarke fehlt noch.", lauf.volltexte).datei,
    lauf.volltexte[0].datei, "die Prüfung nennt die Datei des Belegs");

  // 4. Ablegen in den Arbeits-Branch, mit Änderungspaket
  const geschrieben = [];
  const git = {
    pushFiles: async (branch, files, message, action) => { geschrieben.push({branch, files, message, action}); },
    createPR: async pr => { geschrieben.push({pr}); return {html_url:"https://github.com/o/r/pull/9"}; }
  };
  const ab = await t.ctx.connectorRechercheAblegen(lauf, {branch:"ghostwriter/buch", base:"buch", git,
    ordner:"chapters/01_kapitel/research/02_abschnitt", abschnitt:"02_abschnitt", datum:"2026-12-23"});
  assert.equal(ab.ok, true);
  assert.equal(ab.branch, "ghostwriter/buch");
  assert.equal(ab.belege.length, 2);
  assert.equal(geschrieben[0].action, "research.connector");
  assert.equal(geschrieben[0].files.length, 4, "Laufdatei, Belegliste und zwei Volltexte");
  assert.ok(ohneToken(geschrieben[0].files));
  assert.equal(geschrieben[1].pr.base, "buch");
  assert.equal(ab.url, "https://github.com/o/r/pull/9");

  // 5. Kein Connector: die Action ist der Ersatz, es wird nichts gespeichert
  t = make();
  let ersatz = await t.ctx.connectorRechercheLauf({id:"anthropic"}, "Frage", {jetzt:TAG});
  assert.equal(ersatz.ok, false);
  assert.equal(ersatz.ersatz, "action");
  assert.match(ersatz.grund, /kein Connector zugewiesen/i);
  assert.equal(t.calls.requests.length, 0);

  // 6. Limit 0 heißt aus: kein Aufruf, Ersatz mit Grund
  t = make();
  anlegen(t.ctx, {limit_aufrufe:null, limit_eur:null});
  ersatz = await t.ctx.connectorRechercheLauf({id:"anthropic"}, "Frage", {jetzt:TAG});
  assert.equal(ersatz.ok, false);
  assert.equal(ersatz.ersatz, "action");
  assert.match(ersatz.grund, /Limit/i);
  assert.equal(t.calls.requests.length, 0);

  // 7. Connector einer anderen Verbindung zählt nicht
  t = make();
  anlegen(t.ctx, {zuweisungen:["openai"]});
  ersatz = await t.ctx.connectorRechercheLauf({id:"anthropic"}, "Frage", {jetzt:TAG});
  assert.equal(ersatz.ok, false);
  assert.equal(t.calls.requests.length, 0);

  // 8. Fehler der Suche: Ersatz, Protokoll nennt den Grund, kein Token
  t = make({fetch: async () => ({ok:false, status:503, json:async () => ({error:{message:"nicht erreichbar"}})})});
  anlegen(t.ctx);
  ersatz = await t.ctx.connectorRechercheLauf({id:"anthropic"}, "Frage", {jetzt:TAG});
  assert.equal(ersatz.ok, false);
  assert.equal(ersatz.ersatz, "action");
  assert.match(ersatz.grund, /HTTP 503/);
  assert.ok(ohneToken(ersatz));

  // 9. Ohne Frage startet nichts
  t = make();
  anlegen(t.ctx);
  await assert.rejects(() => t.ctx.connectorRechercheLauf({id:"anthropic"}, "  ", {jetzt:TAG}),
    e => e && e.code === "ai_connector");

  console.log("connectoren-recherche: OK");
})().catch(e => { console.error(e); process.exit(1); });
