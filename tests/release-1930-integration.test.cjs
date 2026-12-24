// Integrationsprüfung 1.9.30 (Q543, Muster Q517/#1829): die Pakete der Welle in einem Durchlauf –
// Schlüssel über den KEY_NAME der Verbindung (#1868, Q535/Q536), ehrliche Analyse mit Schreibzugriff
// (#1869, Q536), „Sofort“-Wege über jeden eingeschalteten Dienst (#1870 Teil A, Q537), Abschnitts-Chat und
// Figurengespräch (#1870 Teil B, Q538), Beschreibung/Klappentext und Kapitelüberarbeitung (#1870 Teil C,
// Q539), Prüfungen direkt (#1871 Teil A/B, Q541/Q542) und die Einschaltstelle für bibliotheksweite Plugins
// (#1579, Q540). Die Fälle laufen gegen die echten Module; Netz, DOM und Git sind nur Attrappen.
// Kein Modellaufruf, kein Anbieterschlüssel, kein Echtlauf. Aufruf: node tests/release-1930-integration.test.cjs
//
// Blockiert und deshalb hier nur benannt: die Handprobe mit einem echten Schlüssel (macht Peter), das Plugin
// `sammelband` selbst (Programm in ploeffler/ghostwriter-plugins) und Prüfungen über das ganze Buch (#1160).
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");
const harness = require("../apps/web/tests/harness-web.cjs");

const ROOT = path.join(__dirname, "..");
const WEB = path.join(ROOT, "apps/web");
const SHARED = path.join(ROOT, "apps/shared");
const SCRIPTS = path.join(ROOT, "scripts");
const PYTHON = process.env.PYTHON || "python3";
const ENV = Object.assign({}, process.env, {GHOSTWRITER_DEFAULT_BRANCH: "main", GW_ROOT: ROOT});
const readWeb = name => fs.readFileSync(path.join(WEB, name), "utf8");
const readShared = name => fs.readFileSync(path.join(SHARED, name), "utf8");
const plain = o => JSON.parse(JSON.stringify(o));

/* Führt Python im Ordner scripts/ aus; die letzte Ausgabezeile ist JSON. */
function pythonJson(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gw1930-"));
  const file = path.join(dir, "pruefung.py");
  fs.writeFileSync(file, code, "utf8");
  const r = spawnSync(PYTHON, [file], {encoding: "utf8", env: ENV, cwd: SCRIPTS});
  fs.rmSync(dir, {recursive: true, force: true});
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return JSON.parse(r.stdout.trim().split("\n").pop());
}

/* ---------- gemeinsame Basis der Web-Fälle: echter Speicher, echter Anschluss, nachgebildeter HTTP-Aufruf ---------- */
const KEY = "sk-attrappe-1930";
const KETTE = ["ai/provider-core-web.js", "ai/executor-web.js", "ai/budget-web.js", "ai/anthropic-web.js",
  "ai/lauf-anschluss-web.js", "einstellungen-web.js"];
const zustimmung = {granted:true, granted_at:"2026-12-24T08:00:00Z"};

function webBasis(o) {
  o = o || {};
  const speicher = Object.assign({}, o.store || {}), requests = [];
  const ctx = {
    S:Object.assign({owner:"o", repo:"r", readRef:"buch/x", login:"peter", msg:null,
      book:{branch:"buch/x", title:"Testbuch"}, cfg:{}}, o.S || {}),
    GW_PORTS:{}, store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = v; }},
    console, setTimeout, clearTimeout, Date, JSON, Object, String, Number, Math, Promise, Set, Array, RegExp, Error, AbortController,
    esc:s => String(s == null ? "" : s), show(){}, busy(){}, crumbs(){}, $:() => null, msgBox:() => "",
    errText:e => String((e && e.message) || e),
    savedMsg:t => ({kind:"ok", html:t}), failMsg:e => ({kind:"err", html:String((e && e.message) || e)}),
    roleWhy:() => String(o.rolleGrund || ""), ohConsentWhy:() => "Die Bibliothek hat die Cloud-Übertragung nicht erlaubt.",
    document:{addEventListener(){}, getElementById:() => null, querySelectorAll:() => []},
    window:{scrollTo(){}},
    /* Der OpenHands-Schlüssel liegt im Speicher (`gw.ki.openhands`), die Zustimmung in SET.aiLib. */
    fetch:async (url, init) => {
      requests.push({url, init, body:init && init.body ? JSON.parse(init.body) : null});
      const antwort = o.antwort || {id:"msg_1", model:"claude-haiku-5-5", stop_reason:"end_turn",
        content:[{type:"text", text:o.text === undefined ? "Antwort aus der Nachbildung." : o.text}],
        usage:{input_tokens:10, output_tokens:6}};
      return {ok:true, status:200, json:async () => antwort};
    }
  };
  return {ctx, requests, speicher};
}
/* Verbindungen der Bibliothek setzen und den echten Anschluss einhängen. */
function anschliessen(b, aiLib, dateien) {
  harness.run(b.ctx, KETTE.concat(dateien || []));
  vm.runInContext("this.api = {GW_PORTS, SET};", b.ctx);
  b.ctx.api.SET.aiLib = aiLib;
  b.ctx.api.SET.aiLibFor = "o/r";
  b.ctx.GW_PORTS.ai = vm.runInContext("aiLaufAnschluss()", b.ctx);
  return b.ctx.api;
}
const verbindungen = (zugriffe, consent) => ({cloud_consent:consent === false ? {granted:false} : zustimmung, accesses:zugriffe});

/* ---------- 1. Schlüssel (#1868, Q535/Q536) ---------- */
function schluesselFall() {
  // a) Der feste Name gilt, solange die Verbindung keinen eigenen einträgt.
  let b = webBasis({store:{"gw.ki.keys": JSON.stringify({ANTHROPIC_API_KEY:"sk-standard"})}});
  anschliessen(b, verbindungen({anthropic:{enabled:true, position:1}}));
  vm.runInContext("this.k = {kiKeyNameFor, kiKeyValue, kiKeyWrite, gwAnthropicKey};", b.ctx);
  assert.equal(b.ctx.k.kiKeyNameFor("anthropic"), "ANTHROPIC_API_KEY");
  assert.equal(b.ctx.k.gwAnthropicKey(), "sk-standard", "der Schlüssel kommt aus dem KEY_NAME der Verbindung");

  // b) Ein eigener KEY_NAME gilt; der feste Name findet denselben Wert weiter.
  b = webBasis({store:{"gw.ki.keys": JSON.stringify({MEIN_CLAUDE:"sk-eigen"})}});
  anschliessen(b, verbindungen({anthropic:{enabled:true, position:1, key_name:"MEIN_CLAUDE"}}));
  vm.runInContext("this.k = {kiKeyNameFor, kiKeyValue, kiKeyWrite, gwAnthropicKey};", b.ctx);
  assert.equal(b.ctx.k.kiKeyNameFor("anthropic"), "MEIN_CLAUDE");
  assert.equal(b.ctx.k.gwAnthropicKey(), "sk-eigen", "die Verbindung entscheidet über den Schlüsselnamen");
  assert.equal(b.ctx.k.kiKeyValue("anthropic"), "sk-eigen", "die Kennung der Verbindung findet den Schlüssel");
  b.ctx.k.kiKeyWrite("anthropic", "sk-neu");
  assert.equal(JSON.parse(b.speicher["gw.ki.keys"]).MEIN_CLAUDE, "sk-neu", "gespeichert wird unter dem KEY_NAME");

  // c) OpenHands behält seinen eigenen Schlüssel.
  b = webBasis({store:{"gw.ki.keys": JSON.stringify({}), "gw.ki.openhands":"oh-schluessel"}});
  anschliessen(b, verbindungen({openhands:{enabled:true, position:1}}));
  vm.runInContext("this.k = {kiKeyValue};", b.ctx);
  assert.equal(b.ctx.k.kiKeyValue("OPENHANDS_API_KEY"), "oh-schluessel");
  assert.equal(b.ctx.k.kiKeyValue("openhands"), "oh-schluessel", "beide Schreibweisen führen zum OpenHands-Schlüssel");
  console.log("✓ Schlüssel (#1868): ein KEY_NAME je Verbindung, alter Name bleibt lesbar, OpenHands unverändert");
}

/* ---------- 2. Analyse (#1869, Q536) ---------- */
const CHAPTERS = [{id:"ch-01", title:"Ankunft", sections:[{id:"sec-01", title:"Hafen", path:"chapters/ch-01/sections/sec-01.md", status:"writing"}]}];
function form(values, checked) {
  return {
    querySelector: sel => {
      const m = /^\[name="([^"]+)"\]$/.exec(sel);
      return m ? {value:values[m[1]] === undefined ? "" : values[m[1]], checked:!!values[m[1]]} : null;
    },
    querySelectorAll: sel => /:checked/.test(sel) ? checked.map(v => ({value:v})) : []
  };
}
function analyseCtx(aiLib, extraStore) {
  const ohStarts = [], fetches = [];
  const speicher = Object.assign({"gw.ki.keys": JSON.stringify({ANTHROPIC_API_KEY:KEY})}, extraStore || {});
  const ctx = {
    S:{owner:"o", repo:"r", book:{branch:"buch/x", title:"Testbuch"}, cfg:{}, readRef:"buch/x", login:"peter"},
    GW_PORTS:{}, store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = v; }},
    console, setTimeout, clearTimeout, Date, JSON, Object, String, Number, Math, Promise, Set, Array, RegExp, Error, AbortController,
    esc:String, chapters:() => CHAPTERS, allSecs:() => CHAPTERS.flatMap(c => c.sections.map(s => ({c, s}))),
    cached:() => null, front:() => ({}), msOf:t => String(t || ""), chkScopeNumber:() => "",
    show(){}, loadBookData:async () => {}, loadSecFiles:async () => {}, busy(){}, crumbs(){},
    $:() => null, msgBox:() => "", window:{scrollTo(){}}, errText:e => String((e && e.message) || e),
    getFile:async () => { throw {message:"ohne Datei"}; }, webResearch:async () => {}, nowIso:() => "2026-12-24T09:00:00Z",
    document:{addEventListener(){}, getElementById:() => null, querySelectorAll:() => []},
    __ohStart:(text, opts) => { ohStarts.push({text, opts}); return "conv-openhands"; },
    fetch:async (url, init) => { fetches.push({url, init}); throw new Error("kein Echtlauf im Test"); }
  };
  harness.run(ctx, ["ai/provider-core-web.js", "ai/executor-web.js", "ai/budget-web.js", "ai/lauf-anschluss-web.js",
    "einstellungen-web.js", "ai/anthropic-web.js", "ai/openai-web.js", "ai/google-web.js", "ai/openai-kompatibel-web.js"]);
  vm.runInContext("this.api = {GW_PORTS, SET};", ctx);
  ctx.api.SET.aiLib = aiLib;
  ctx.api.SET.aiLibFor = "o/r";
  ctx.GW_PORTS.ai = vm.runInContext("aiLaufAnschluss()", ctx);
  ctx.ohStart = ctx.__ohStart;
  harness.run(ctx, ["ki-web.js"]);
  vm.runInContext("this.ki = {kiStartAnalysis, kiAnalyseMoeglich, KI};", ctx);
  return {ctx, ohStarts, fetches, ki:ctx.ki};
}
const OH_STORE = {"gw.ki.openhands":KEY,
  "gw.ki.openhands.anchor": JSON.stringify({"o/r":{sandbox_id:"sb-1", conversation_id:"conv-1"}})};

async function analyseFall() {
  // a) Nur Claude: kein Skript-Auftrag geht hinaus, der Klartext nennt den Dienst und den Weg.
  let t = analyseCtx(verbindungen({anthropic:{enabled:true, position:1, limit_runs:5, model:"claude-x", key_name:"ANTHROPIC_API_KEY"}}));
  const problem = await t.ki.kiStartAnalysis(form({scope:"book"}, ["language"]));
  assert.match(problem, /Schreibzugriff aufs Repository/, "der Auftrag verlangt, was er braucht");
  assert.match(problem, /Anthropic/, "die Meldung nennt den Dienst");
  assert.match(problem, /OpenHands oder die GitHub-Action/, "die Meldung nennt den Weg");
  assert.equal(t.fetches.length, 0, "keine Anfrage an Claude");
  assert.equal(t.ki.KI.runs.length, 0, "kein Lauf vorgemerkt");
  assert.equal(t.ki.kiAnalyseMoeglich(), false, "der Hinweis vor dem Start weiß es");

  // b) Mit OpenHands läuft die Analyse wie bisher und verlangt den Schreibzugriff ausdrücklich.
  t = analyseCtx(Object.assign(verbindungen({openhands:{enabled:true, position:1, limit_runs:5, model:"deepseek-v4.1-flash"}}),
    {default_provider:"openhands", default_model:"deepseek-v4.1-flash"}), OH_STORE);
  assert.equal(t.ki.kiAnalyseMoeglich(), true);
  assert.equal(await t.ki.kiStartAnalysis(form({scope:"2"}, ["language"])), "", "OpenHands nimmt den Auftrag");
  assert.equal(t.ohStarts.length, 1, "genau ein Lauf");
  assert.deepEqual(plain(t.ohStarts[0].opts.needs), ["repoWrite"], "der Auftrag verlangt den Schreibzugriff");
  assert.match(t.ki.KI.msg, /über die OpenHands-Verbindung gestartet/);
  assert.equal(t.fetches.length, 0, "kein direkter Dienst im Spiel");
  console.log("✓ Analyse (#1869): ohne Schreibzugriff kein Lauf und ein Klartext, mit OpenHands der gewohnte Weg");
}

/* ---------- 3. „Sofort“-Wege (#1870 Teil A, Q537) ---------- */
async function sofortFall() {
  // a) Nur OpenHands: „Sofort“ ist nicht möglich; der Grund nennt den Unterschied und den Weg zu den Einstellungen.
  let b = webBasis({store:{"gw.ki.keys": JSON.stringify({}), "gw.ki.openhands":"oh-key"}});
  anschliessen(b, verbindungen({openhands:{enabled:true, position:1}}), ["ai/sofort-web.js"]);
  vm.runInContext("this.s = {gwSofortBereit, gwSofortGrund, gwSofortSetupHtml, gwSofortKette, gwSofortSample, gwSofortAuffrischen};", b.ctx);
  assert.equal(b.ctx.s.gwSofortBereit(), false, "OpenHands antwortet nicht sofort");
  assert.deepEqual(plain(b.ctx.s.gwSofortKette()), [], "die Kette ist leer");
  assert.match(b.ctx.s.gwSofortGrund(), /OpenHands/);
  assert.match(b.ctx.s.gwSofortGrund(), /Einstellungen › KI/);
  assert.match(b.ctx.s.gwSofortSetupHtml(), /data-act="set-ai-setup"/);
  await assert.rejects(() => b.ctx.s.gwSofortSample([{role:"user", content:"Entwirf einen Satz."}]),
    e => e.code === "ai_setup" && e.einstellungen === "ki", "ohne Dienst startet nichts");

  // b) Claude und OpenHands eingeschaltet: die Kette nimmt nur den Dienst, der direkt antwortet.
  b = webBasis({store:{"gw.ki.keys": JSON.stringify({ANTHROPIC_API_KEY:KEY}), "gw.ki.openhands":"oh-key"}, text:"Ein Satz aus der Nachbildung."});
  anschliessen(b, verbindungen({openhands:{enabled:true, position:1}, anthropic:{enabled:true, position:2, limit_runs:5, model:"claude-x"}}), ["ai/sofort-web.js"]);
  vm.runInContext("this.s = {gwSofortBereit, gwSofortKette, gwSofortSample, gwSofortAuffrischen, gwSofortErste};", b.ctx);
  assert.equal(b.ctx.s.gwSofortBereit(), true);
  assert.deepEqual(plain(b.ctx.GW_PORTS.sofort.kette()), [{name:"Anthropic", art:"anthropic"}], "OpenHands fällt aus der Kette");
  assert.deepEqual(plain(b.ctx.s.gwSofortErste()), {name:"Anthropic", platz:2});
  const r = await b.ctx.s.gwSofortSample([{role:"user", content:"Entwirf einen Satz über den Hafen."}]);
  assert.equal(r.text, "Ein Satz aus der Nachbildung.", "die Antwort kommt beim Formular an");
  assert.equal(b.requests.length, 1, "genau ein Aufruf");
  const letzte = b.requests[0].body.messages[b.requests[0].body.messages.length - 1];
  assert.match(String(letzte.content), /Entwirf einen Satz über den Hafen/);
  assert.equal(b.ctx.s.gwSofortAuffrischen(), true, "S.sample steht bereit");
  assert.equal(typeof b.ctx.S.sample, "function");
  console.log("✓ Sofort (#1870 A): jeder Dienst mit eigenem Aufruf, OpenHands draußen, ohne Dienst Grund und Weg");
}

/* ---------- 4. Abschnitts-Chat und Figurengespräch (#1870 Teil B, Q538) ---------- */
async function chatFall() {
  // a) Nur Claude: der direkte Weg, mit Systemtext, Verlauf und Modell der Verbindung.
  let b = webBasis({store:{"gw.ki.keys": JSON.stringify({ANTHROPIC_API_KEY:KEY})}, text:"Ich bin Anna."});
  anschliessen(b, verbindungen({anthropic:{enabled:true, position:1, limit_runs:5, model:"claude-x"}}), ["antworten-web.js"]);
  vm.runInContext("this.c = {gwAntwortWeg, gwAntwortGrund, gwAntwortZug, gwAntwortVerlauf, gwAntwortSystem};", b.ctx);
  assert.equal(b.ctx.c.gwAntwortWeg(), "direkt");
  const r = await b.ctx.c.gwAntwortZug("Frage an Anna:\nWie geht es dir?",
    {art:"figur", system:"Du bist Anna.", messages:[{role:"user", content:"Wie geht es dir?"}], pause:0});
  assert.equal(r.text, "Ich bin Anna.", "die Antwort kommt in der Ansicht an");
  assert.equal(b.requests[0].body.system, "Du bist Anna.");
  assert.equal(b.requests[0].body.model, "claude-x");
  assert.deepEqual(plain(b.ctx.c.gwAntwortVerlauf([{role:"assistant", content:"Hallo."}], "Wie geht es dir?")),
    [{role:"assistant", content:"Hallo."}, {role:"user", content:"Wie geht es dir?"}]);
  assert.match(b.ctx.c.gwAntwortSystem("figur"), /Figur/, "das Figurengespräch behält seine Rolle");
  assert.match(b.ctx.c.gwAntwortSystem("chat"), /Buch/, "der Abschnitts-Chat spricht als Assistent");

  // b) OpenHands zuerst, wo es eingerichtet ist; ohne jeden Dienst der Grund.
  b = webBasis({store:{"gw.ki.keys": JSON.stringify({ANTHROPIC_API_KEY:KEY}), "gw.ki.openhands":"oh-key"}});
  anschliessen(b, verbindungen({openhands:{enabled:true, position:1}, anthropic:{enabled:true, position:2}}), ["antworten-web.js"]);
  vm.runInContext("this.c = {gwAntwortWeg};", b.ctx);
  assert.equal(b.ctx.c.gwAntwortWeg(), "openhands", "OpenHands liest das Repository und hat Vorrang");
  b = webBasis({store:{"gw.ki.keys": JSON.stringify({})}});
  anschliessen(b, verbindungen({}), ["antworten-web.js"]);
  vm.runInContext("this.c = {gwAntwortWeg, gwAntwortGrund, gwAntwortZug};", b.ctx);
  assert.equal(b.ctx.c.gwAntwortWeg(), "keiner");
  assert.match(b.ctx.c.gwAntwortGrund(), /Einstellungen › KI/);
  await assert.rejects(() => b.ctx.c.gwAntwortZug("Frage", {pause:0}), e => e.code === "ai_setup");
  assert.equal(b.requests.length, 0, "ohne Dienst geht nichts hinaus");
  console.log("✓ Chat (#1870 B): direkter Weg mit Verlauf, OpenHands zuerst, ohne Dienst Grund und Weg");
}

/* ---------- 5. Beschreibung/Klappentext und Kapitelüberarbeitung (#1870 Teil C, Q539) ---------- */
const YML = ["project:", '  title: "Der Gallische Krieg"', '  description: "Alte Beschreibung."',
  '  description_short: "Ein Satz von früher."', "structure:", "  chapters: []", "characters:",
  '  - id: "vercingetorix"', '  name: "Vercingetorix"', ""].join("\n");
const VORSCHLAG = 'Fertig.\n\n```json\n{"description":"Neue Beschreibung.","description_short":"Neuer Satz.","blurb":"Neuer Klappentext."}\n```';
function beschreibungCtx(o) {
  o = o || {};
  const commits = [];
  const ctx = {console, setTimeout, clearTimeout, Date, JSON, Object, Array, String, Number, Math, Promise, Set, RegExp, Error,
    S:{owner:"o", repo:"buch/x", readRef:"buch/x", msg:null, book:{branch:"buch/x", title:"Der Gallische Krieg"},
      cfg:{project:{title:"Der Gallische Krieg", author:"Asterix"}, characters:[{id:"vercingetorix", name:"Vercingetorix"}]}},
    esc:String, document:{addEventListener(){}, getElementById:() => null}, window:{scrollTo(){}},
    getFile:async p => { if (p === "ghostwriter.yml") return {text:YML, sha:"sha-1"}; throw {status:404, message:"fehlt: " + p}; },
    prepareWork:async () => "arbeit/x",
    commit:async (files, message, opts) => { commits.push({files, message, opts}); return {pr:{number:7, url:"u"}}; },
    savedMsg:t => ({kind:"ok", html:t}), failMsg:e => ({kind:"err", html:String((e && e.message) || e)}),
    errText:e => String((e && e.message) || e), busy(){}, show(){}, $:() => null,
    ohKey:() => String(o.ohKey || ""), ohConsentOk:() => o.consent !== false,
    kiAccessList:() => o.rows || [], budgetEigener:row => String((row && row.type) || "") === "openai_compatible",
    chapters:() => [{title:"Erstes Kapitel", sections:[{title:"Der Brief", short_description:"Ein Brief liegt herum."}]}],
    roleWhy:() => "", jsyaml:null,
    GW_PORTS:{actions:{}, afterRender:undefined, ai:{
      provider:() => "anthropic",
      capabilities:() => ({progress:false, cancel:false, cost:true, summary:false}),
      start:async () => "lauf-1",
      status:async () => ({state:"done", text:"fertig"}),
      result:async () => ({text:VORSCHLAG, model:"claude-x"}),
      cancel:async () => ({stopped:false, text:""})
    }}
  };
  vm.createContext(ctx);
  vm.runInContext(readShared("s09-schreiben.js"), ctx);
  vm.runInContext(readShared("s11-projekt-kapitel.js"), ctx);
  vm.runInContext(readWeb("projekt-einstellungen-web.js"), ctx);
  vm.runInContext("this.api = {pskGrund, pskAuftrag, pskBuchinhalt, pskParse};", ctx);
  return {api:ctx.api, commits};
}
/* Kapitelüberarbeitung am echten Anschluss: Kapitel, Texte und Ablage sind Attrappen. */
function kapitelCtx(web) {
  const commits = [];
  const ctx = {console, setTimeout, clearTimeout, Date, JSON, Object, Array, String, Number, Math, Promise, Set, RegExp, Error,
    S:{owner:"o", repo:"r", readRef:"buch/x", msg:null, book:{branch:"buch/x", title:"Testbuch"}, cfg:{}},
    GW_PORTS:web.ctx.GW_PORTS, store:web.ctx.store, fetch:web.ctx.fetch,
    ohKey:web.ctx.ohKey, ohConsentOk:web.ctx.ohConsentOk,
    esc:String, document:{addEventListener(){}, getElementById:() => null}, window:{scrollTo(){}},
    chapters:() => [{title:"Ankunft", sections:[{path:"chapters/01/sections/01.md", title:"Hafen"},
      {path:"chapters/01/sections/02.md", title:"Sturm"}]}],
    cached:() => ({text:"Der Hafen lag still. Sie ging an Bord.\n"}),
    msOf:t => { const m = /\n## Manuskript\n([\s\S]*)$/.exec(String(t || "")); return m ? m[1].trim() : String(t || ""); },
    roleWhy:() => "", errText:e => String((e && e.message) || e),
    savedMsg:t => ({kind:"ok", html:t}), failMsg:e => ({kind:"err", html:String((e && e.message) || e)}),
    commit:async (files, message, opts) => { commits.push({files, message, opts}); return {pr:{number:8, url:"u"}}; }
  };
  harness.run(ctx, KETTE);
  vm.runInContext("this.api = {SET};", ctx);
  ctx.api.SET.aiLib = web.aiLib;
  ctx.api.SET.aiLibFor = "o/r";
  ctx.GW_PORTS.ai = vm.runInContext("aiLaufAnschluss()", ctx);
  harness.run(ctx, ["ki-kapitel-web.js"]);
  vm.runInContext("this.kap = {kiKapitelGrund, kiKapitelStart, kiKapitelPaket, KI_KAP};", ctx);
  return {ctx, commits, kap:ctx.kap};
}

async function kapitelFall() {
  // a) Beschreibung und Klappentext: eine eingerichtete Verbindung genügt, der Buchinhalt geht im Auftrag mit.
  let b = beschreibungCtx({rows:[{id:"anthropic", type:"anthropic", enabled:true, position:1}]});
  assert.equal(b.api.pskGrund(), "", "die Verbindung ersetzt den OpenHands-Schlüssel");
  const auftrag = b.api.pskAuftrag("beide");
  assert.match(auftrag, /Der Gallische Krieg/);
  assert.match(auftrag, /Vercingetorix/, "der Buchinhalt geht mit");
  assert.match(auftrag, /Erstes Kapitel/);
  assert.deepEqual(plain(b.api.pskParse(VORSCHLAG)),
    {ok:true, felder:{description:"Neue Beschreibung.", description_short:"Neuer Satz.", blurb:"Neuer Klappentext."}});
  assert.equal(b.commits.length, 0, "ein Vorschlag schreibt nichts");
  b = beschreibungCtx({rows:[]});
  assert.match(b.api.pskGrund(), /KI-Verbindung/, "ohne Verbindung nennt der Grund den Weg");

  // b) Kapitelüberarbeitung: Abschnitt für Abschnitt über die Kette, Ergebnis nur im Speicher.
  let wb = webBasis({store:{"gw.ki.keys": JSON.stringify({ANTHROPIC_API_KEY:KEY})}, text:"Überarbeiteter Abschnitt."});
  let k = kapitelCtx({ctx:wb.ctx, aiLib:verbindungen({anthropic:{enabled:true, position:1, limit_runs:5, model:"claude-x"}})});
  assert.equal(k.kap.kiKapitelGrund(), "", "mit Verbindung und Zustimmung ist der Weg frei");
  const gestartet = await k.kap.kiKapitelStart(1);
  assert.equal(gestartet.ok, true);
  assert.equal(k.kap.KI_KAP.teile.length, 2, "beide Abschnitte wurden bearbeitet");
  assert.equal(k.kap.KI_KAP.teile[0].neu, "Überarbeiteter Abschnitt.");
  assert.equal(k.commits.length, 0, "der Vorschlag schreibt nichts ins Buch");
  const paket = await k.kap.kiKapitelPaket();
  assert.equal(paket.ok, true, "erst der Klick auf Übernehmen schreibt");
  assert.equal(k.commits.length, 1);
  assert.deepEqual(plain(k.commits[0].files.map(f => f.path)),
    ["chapters/01/sections/01.md", "chapters/01/sections/02.md"], "nur die überarbeiteten Abschnitte");

  // c) Ein an der Ausgabegrenze abgeschnittener Abschnitt wird nie geschrieben.
  wb = webBasis({store:{"gw.ki.keys": JSON.stringify({ANTHROPIC_API_KEY:KEY})}, text:"Halber Text",
    antwort:{id:"msg_2", model:"claude-x", stop_reason:"max_tokens", content:[{type:"text", text:"Halber Text"}], usage:{}}});
  k = kapitelCtx({ctx:wb.ctx, aiLib:verbindungen({anthropic:{enabled:true, position:1, limit_runs:5, model:"claude-x"}})});
  await k.kap.kiKapitelStart(1);
  assert.equal(k.kap.KI_KAP.teile[0].abgeschnitten, true);
  const abgelehnt = await k.kap.kiKapitelPaket();
  assert.equal(abgelehnt.ok, false);
  assert.match(abgelehnt.grund, /abgeschnitten/);
  assert.equal(k.commits.length, 0, "ein halber Text wird nicht geschrieben");

  // d) Nur OpenHands: kein Vorschlag im Formular, der Grund nennt den Unterschied.
  wb = webBasis({store:{"gw.ki.keys": JSON.stringify({}), "gw.ki.openhands":"oh-key"}});
  k = kapitelCtx({ctx:wb.ctx, aiLib:verbindungen({openhands:{enabled:true, position:1}})});
  assert.match(k.kap.kiKapitelGrund(), /direkte KI-Verbindung/);
  const nichts = await k.kap.kiKapitelStart(1);
  assert.equal(nichts.ok, false);
  assert.equal(k.commits.length, 0);
  console.log("✓ Kapitel (#1870 C): Beschreibung mit Buchinhalt, Überarbeitung nur als Vorschlag, halber Text abgelehnt");
}

/* ---------- 6. Prüfungen direkt (#1871 Teil A/B, Q541/Q542) ---------- */
const kapitel = [{id:"k1", title:"Ankunft", path:"chapters/01", sections:[
  {id:"s11", title:"Hafen", path:"chapters/01/sections/01.md"},
  {id:"s12", title:"Sturm", path:"chapters/01/sections/02.md"}]}];
const manuskript = {"chapters/01/sections/01.md":"Der Hafen lag still. Sie ging an Bord.\n",
  "chapters/01/sections/02.md":"Der Sturm kam schnell. Er rief dreimal.\n"};
const pruefAntwort = '<<<BERICHT\nBericht.\nBERICHT>>>\n<<<BEFUNDE\n[{"abschnitt":"1.1","schweregrad":"gering","art":"sprache","befund":"Wiederholung","richtung":"kürzen"}]\nBEFUNDE>>>\n<<<ERGEBNIS\npassed\nERGEBNIS>>>';
function pruefungenCtx(quelle) {
  const calls = [], files = Object.assign({"editorial/checks.yml":"checks: []\n"}, manuskript);
  const ctx = {window:{}, console,
    S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a", work_branch:"ghostwriter/buch/a"}, msg:null, files:new Map(), view:"project"},
    KI_SHORT_MAX:12000, KI_SHORT_TASKS:{lektorat:{label:"Lektorat", max:2000, sys:"x"}},
    esc:String, errText:e => (e && e.message) || String(e), $:() => ({innerHTML:"", appendChild(){}, firstElementChild:null}),
    document:{addEventListener(){}, getElementById:() => null, body:{classList:{add(){}, remove(){}}}},
    busy(){}, show:async () => "gezeigt", crumbs(){},
    savedMsg:t => ({kind:"ok", html:t}), failMsg:e => ({kind:"err", html:(e && e.message) || String(e)}), msgBox:() => "",
    chkZurueck:() => null, secKeepSet(){}, secKeepTake:() => null,
    chapters:() => kapitel, allSecs:() => kapitel.flatMap(c => c.sections.map(s => ({c, s}))),
    msOf:t => { const m = /\n## Manuskript\n([\s\S]*)$/.exec(t); return m ? m[1].trim() : t; },
    slug:t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    sha16:async t => "sha256:" + String(t).length,
    nowIso:() => "2026-12-24T12:00:00.000Z",
    getFile:async p => { if (!(p in files)) throw {message:"nf: " + p}; return {text:files[p], commit:"abcdef1234567890abcdef1234567890abcdef12"}; },
    listDir:async () => Object.keys(files).filter(p => p.startsWith("editorial/")).map(p => ({name:p.slice("editorial/".length)})),
    prepareWork:async () => "work",
    commit:async (list, msg, opt) => { calls.push({list, msg, opt}); return {pr:{number:9, url:"u"}}; },
    kiQuelle:() => quelle,
    kiKurz:async (art, text, opts) => { calls.push({art, text, opts}); return {text:pruefAntwort, model:"claude-x", truncated:false, source:quelle}; },
    kiScopeTarget:scope => {
      for (const [ci, c] of kapitel.entries()){
        const si = c.sections.findIndex(s => s.id === scope);
        if (si >= 0) return {kind:"section", id:scope, label:`Abschnitt ${ci + 1}.${si + 1}`, section:c.sections[si], chapter:c};
        if (c.id === scope) return {kind:"chapter", id:c.id, label:`Kapitel ${ci + 1}`, chapter:c};
      }
      return null;
    },
    GW_PORTS:{kiShort:{ready:() => false, why:() => "vorher"}, actions:{}}
  };
  ctx.S.files.set("buch/a|chapters/01/sections/01.md", {text:manuskript["chapters/01/sections/01.md"]});
  vm.createContext(ctx);
  vm.runInContext(readWeb("vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = ctx.jsyaml;
  vm.runInContext(readWeb("lektorat-web.js") +
    "\nthis.api = {PRUEF_KI, GW_PORTS, pruefKiReady, pruefKiWhy, pruefKiRun};", ctx);
  return {api:ctx.api, calls, files};
}

async function pruefungenFall() {
  const direkt = {kind:"key", provider:"anthropic", label:"Anthropic", ready:true};
  const t = pruefungenCtx(direkt);
  assert.equal(t.api.pruefKiReady("sprache", "s11"), true, "eine Verbindung mit eigenem Aufruf prüft direkt");
  assert.equal(t.api.pruefKiWhy("sprache", "s11") === "", false, "kein Hindernis, also kein Klartext davor");
  await t.api.pruefKiRun("sprache", "s11");
  const aufrufe = t.calls.filter(c => c.art);
  assert.equal(aufrufe.length, 1, "ein Prüfauftrag ging hinaus");
  assert.match(aufrufe[0].text, /Lektor für Sprache/, "die Prüfart bringt ihre Regeln mit");
  assert.equal(aufrufe[0].opts.source.provider, "anthropic");
  const geschrieben = t.calls.filter(c => c.list).pop();
  const pfade = geschrieben.list.map(f => f.path);
  assert.equal(pfade.filter(p => /^editorial\/pruefung-sprache-.*\.md$/.test(p)).length, 1, "der Bericht landet in editorial/");
  assert.ok(pfade.includes("editorial/checks.yml"), "das Prüfprotokoll bekommt einen Eintrag");
  assert.ok(pfade.some(p => /^editorial\/pruefung-sprache-.*\.yml$/.test(p)), "die Befunde kommen als eigene Datei");
  for (const p of Object.keys(manuskript)) assert.ok(!pfade.includes(p), "der Manuskripttext bleibt unverändert: " + p);
  const protokoll = geschrieben.list.find(f => f.path === "editorial/checks.yml").content;
  assert.match(protokoll, /kind: language/);
  assert.match(protokoll, /result: passed/);

  // OpenHands arbeitet im Repository: die Prüfung wird nicht angeboten, und der Grund sagt es.
  const oh = pruefungenCtx({kind:"key", provider:"openhands", label:"OpenHands", ready:true});
  assert.equal(oh.api.pruefKiReady("sprache", "s11"), false);
  assert.match(oh.api.pruefKiWhy("sprache", "s11"), /OpenHands arbeitet im Repository/);
  assert.match(oh.api.pruefKiWhy("sprache", "book"), /je Abschnitt und je Kapitel/, "das ganze Buch ist eine eigene Zeile (#1160)");
  assert.match(String(oh.api.PRUEF_KI.widersprueche.grenze), /Nur der genannte Bereich/);
  console.log("✓ Prüfungen (#1871): direkt mit Bericht, Protokoll und Befunden; OpenHands nennt seine Grenze");
}

/* ---------- 7. Bibliotheksweite Plugins, Sammelband-Stelle (#1579, Q540) ---------- */
function sammelbandFall() {
  const r = pythonJson([
    "import json, os, sys, tempfile",
    "from pathlib import Path",
    "import yaml",
    "sys.path.insert(0, '.')",
    "import plugins",
    "core = plugins.core_version(Path(os.environ['GW_ROOT']))",
    "def bibliothek(name):",
    "    d = Path(tempfile.mkdtemp()) / name",
    "    (d / '.ghostwriter/plugins/sammelband').mkdir(parents=True)",
    "    (d / 'ghostwriter-manifest.yml').write_text('name: GhostWriter\\nversion: ' + core + '\\n', encoding='utf-8')",
    "    (d / 'ghostwriter.yml').write_text('title: Bibliothek\\n', encoding='utf-8')",
    "    return d",
    "def plugin(d, level):",
    "    data = {'name': 'sammelband', 'title': {'de': 'Sammelband', 'en': 'Collection'},",
    "            'description': {'de': 'Sammelbaende aus Kapiteln', 'en': 'Collections'},",
    "            'version': '0.1.1', 'ghostwriter': '>=' + core, 'kinds': ['instructions', 'data']}",
    "    if level:",
    "        data['level'] = level",
    "        data['data_levels'] = ['library']",
    "    (d / '.ghostwriter/plugins/sammelband/plugin.yml').write_text(yaml.safe_dump(data, allow_unicode=True), encoding='utf-8')",
    "    for f in ('ANLEITUNG.md', 'README.md', 'README.en.md'):",
    "        (d / '.ghostwriter/plugins/sammelband' / f).write_text('# Testplugin\\n', encoding='utf-8')",
    "def profil(d, eintrag):",
    "    (d / 'assistant.yml').write_text(yaml.safe_dump({'format': 1, 'repo': 'p/b', 'plugins': eintrag}, allow_unicode=True), encoding='utf-8')",
    "an = bibliothek('an'); plugin(an, 'library'); profil(an, {'sammelband': {'enabled': True}})",
    "aus = bibliothek('aus'); plugin(aus, 'library'); profil(aus, {'sammelband': {'enabled': False}})",
    "je_buch = bibliothek('je_buch'); plugin(je_buch, 'book'); profil(je_buch, {'sammelband': {'enabled': True}})",
    "ohne = bibliothek('ohne'); plugin(ohne, 'library')",
    "print(json.dumps({",
    "  'core': core,",
    "  'an_states': plugins.library_status(an, core),",
    "  'an_enabled': plugins.library_enabled(an, core),",
    "  'aus_states': [(s['name'], s['state']) for s in plugins.library_status(aus, core)],",
    "  'aus_enabled': plugins.library_enabled(aus, core),",
    "  'je_buch_states': [(s['name'], s['state']) for s in plugins.library_status(je_buch, core)],",
    "  'je_buch_errors': [e for s in plugins.library_status(je_buch, core) for e in s['errors']],",
    "  'ohne_entries': plugins.library_entries(ohne),",
    "  'ohne_states': plugins.library_status(ohne, core),",
    "}, ensure_ascii=False))"
  ].join("\n"));
  assert.equal(r.an_states[0].state, "ok", "ein eingeschaltetes, eingespieltes Bibliotheks-Plugin ist gültig");
  assert.equal(r.an_states[0].version, "0.1.1");
  assert.deepEqual(r.an_enabled, [{name:"sammelband", version:"0.1.1"}], "die Bibliothek schaltet sammelband für alle Bücher ein");
  assert.deepEqual(r.aus_states, [["sammelband", "aus"]], "ein vorbereiteter Eintrag ohne enabled: true ist aus");
  assert.deepEqual(r.aus_enabled, []);
  assert.deepEqual(r.je_buch_states, [["sammelband", "fehlerhaft"]], "ein Buch-Plugin gehört nicht ins Bibliotheksprofil");
  assert.match(String(r.je_buch_errors[0]), /nur bibliotheksweite Plugins/);
  assert.deepEqual(r.ohne_entries, {}, "ohne Profil keine Einträge");
  assert.deepEqual(r.ohne_states, [], "ohne Eintrag keine Wirkung");
  console.log("✓ Bibliotheksweite Plugins (#1579): sammelband im Profil eingeschaltet, aus/je Buch/ohne Profil sauber getrennt");
  console.log("  BLOCKIERT (Q540): das Plugin sammelband selbst liegt in ploeffler/ghostwriter-plugins, nicht in diesem Repository.");
}

/* ------------------------------------------------------------------ */

(async () => {
  schluesselFall();
  await analyseFall();
  await sofortFall();
  await chatFall();
  await kapitelFall();
  await pruefungenFall();
  sammelbandFall();
  console.log("✓ Integrationsprüfung 1.9.30: alle prüfbaren Fälle grün; blockierte Pakete sind oben benannt");
  console.log("  BLOCKIERT (Handprobe): ein Lauf mit echtem Anbieterschlüssel bleibt Peter; hier nur Nachbildungen.");
})().catch(e => { console.error(e); process.exit(1); });

