// Integrationsprüfung 1.9.29 (Q531, Muster Q517/#1829): die Pakete der Welle in einem Durchlauf –
// Chat-Knöpfe und Schalter (#951, Q521), Recherche über Connectoren (#1717, Q522), externer KI-Dialog
// (#794, Q523), Sammelband-Stelle im Kern (#1579, Q524), Stammbaum und Beziehungsnetz (#645/#1500, Q525),
// KI-Labels aus Commit-Zeilen (#1828, Q526) und Plugin-Teile im Nachspann (#1825, Q527/Q529).
// Die Fälle laufen gegen die echten Module; Netz, DOM und Git sind nur Attrappen.
// Kein Modellaufruf, kein Provider-Lauf, kein Schlüssel. Aufruf: node tests/release-1929-integration.test.cjs
//
// Nicht in diesem Repository und deshalb hier ausdrücklich blockiert: das Plugin-Programm selbst
// (`sammelband`, `index`, `bildnachweis`, `autor-werk` liegen in ploeffler/ghostwriter-plugins) und die
// Website-Darstellung des Nachspanns (Q530 war eine Doku-Zeile, siehe Bericht im PR).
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

/* Führt Python im Ordner scripts/ aus; das Programm steht in einer eigenen Datei, damit Anführungszeichen
   und längere Skripte lesbar bleiben. Die letzte Ausgabezeile ist JSON. */
function pythonJson(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gw1929-"));
  const file = path.join(dir, "pruefung.py");
  fs.writeFileSync(file, code, "utf8");
  const r = spawnSync(PYTHON, [file], {encoding: "utf8", env: ENV, cwd: SCRIPTS});
  fs.rmSync(dir, {recursive: true, force: true});
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return JSON.parse(r.stdout.trim().split("\n").pop());
}

/* ---------- 1. Chat-Knöpfe und Schalter (#951, Q521) ---------- */
function chatKnoten(tag, attrs, kinder) {
  const n = {tagName: String(tag).toUpperCase(), attrs: Object.assign({}, attrs || {}), children: [], childNodes: [],
    parentElement: null, style: {}, nodeType: 1};
  n.getAttribute = k => (Object.prototype.hasOwnProperty.call(n.attrs, k) ? n.attrs[k] : null);
  n.setAttribute = (k, v) => { n.attrs[k] = String(v); };
  n.hasAttribute = k => Object.prototype.hasOwnProperty.call(n.attrs, k);
  n.remove = () => {
    const p = n.parentElement; if (!p) return;
    p.children = p.children.filter(c => c !== n); p.childNodes = p.childNodes.filter(c => c !== n); n.parentElement = null;
  };
  n.querySelectorAll = sel => chatAlle(n, el => sel === "[data-a],[data-gw-send]" && (el.hasAttribute("data-a") || el.hasAttribute("data-gw-send")));
  const klassen = new Set(String(n.attrs.class || "").split(/\s+/).filter(Boolean));
  n.classList = {add(c) { klassen.add(c); }, contains(c) { return klassen.has(c); }};
  Object.defineProperty(n, "textContent", {get() { return n.childNodes.map(c => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join(""); }});
  for (const k of kinder || []) chatAnhaengen(n, k);
  return n;
}
function chatAnhaengen(p, c) {
  if (typeof c === "string") { p.childNodes.push({nodeType: 3, nodeValue: c, parentElement: p}); return c; }
  c.parentElement = p; p.children.push(c); p.childNodes.push(c); return c;
}
function chatAlle(root, treffer) {
  const out = [];
  const lauf = el => { if (treffer(el)) out.push(el); el.children.forEach(lauf); };
  root.children.forEach(lauf);
  return out;
}
function chatCtx(o) {
  o = o || {};
  const ctx = {
    console, Object, Array, String, JSON, Math, RegExp, Date, Set, S: {role: null}, $: () => null, esc: s => String(s),
    GW_PORTS: {}, roleWhy: a => (o.rolle && o.rolle[a]) || "",
    document: {addEventListener() {}, createTreeWalker: () => ({nextNode: () => null})}
  };
  if ("chat" in o) ctx.chatFunktionenZeigen = () => o.chat;
  vm.createContext(ctx);
  vm.runInContext(readShared("s06-darstellung.js") + "\nthis.api = {applyNa, NA_CHAT};", ctx);
  return ctx;
}
const chatKnopf = (a, text) => chatKnoten("button", {"data-a": a}, [text || a]);
const chatLeiste = (...kinder) => chatKnoten("div", {style: "display:flex"}, kinder);

function chatFall() {
  const chat = chatCtx().api.NA_CHAT;
  assert.ok(chat.includes("figurenbild.change"), "Figurenbild-Änderung ist eine Chat-Aktion (Bilddienst)");
  // Q560 (#1873): Assistenten-Fragen gehen jetzt in der Web-App; das Beispiel ist seither figurenbild.change.
  assert.equal(chat.includes("wizard.answer"), false, "Assistenten-Fragen sind Web-App-Aktionen");
  // Q551 (#1873 C): Varianten laufen in der Web-App, nicht mehr im Chat; das Beispiel ist seither wizard.answer.
  assert.equal(chat.includes("variant.create"), false, "Varianten sind Web-App-Aktionen");
  assert.equal(chat.includes("image.add"), false, "„später“ ist keine Chat-Aktion");

  /* Ohne Schalter (andere Clients) bleibt der Chat-Knopf ausgegraut mit Grund stehen. */
  let ctx = chatCtx({}), bar = chatLeiste(chatKnopf("figurenbild.change"));
  ctx.api.applyNa(chatKnoten("div", {id: "gw"}, [bar]));
  assert.equal(bar.children.length, 1, "ohne Schalter bleibt der Knopf stehen");
  assert.match(bar.children[0].getAttribute("data-gw-na"), /Bilddienst/, "Grund aus dem Inventar (figurenbild.change)");

  /* Schalter aus (Standard): Chat-Knopf und leere Leiste verschwinden, Hinweis und Rollensperre bleiben. */
  ctx = chatCtx({chat: false});
  bar = chatLeiste(chatKnopf("figurenbild.change"), chatKnopf("figurenbild.change"));
  ctx.api.applyNa(chatKnoten("div", {id: "gw"}, [bar]));
  assert.equal(bar.children.length, 0, "keine Chat-Knöpfe bei ausgeschaltetem Schalter");
  assert.equal(bar.style.display, "none", "die leere Leiste verschwindet");

  ctx = chatCtx({chat: false});
  const hinweis = chatKnoten("span", {}, ["Mehr im Chat"]);
  bar = chatLeiste(chatKnopf("figurenbild.change"), hinweis);
  ctx.api.applyNa(chatKnoten("div", {id: "gw"}, [bar]));
  assert.deepEqual(bar.children, [hinweis], "der Hinweis „Mehr im Chat“ bleibt allein stehen");

  ctx = chatCtx({chat: false, rolle: {"figurenbild.change": "Du hast in diesem Buch nur Leserechte (Rolle Leser)."}});
  bar = chatLeiste(chatKnopf("figurenbild.change"));
  ctx.api.applyNa(chatKnoten("div", {id: "gw"}, [bar]));
  assert.equal(bar.children.length, 1, "eine Rollensperre wird nicht ausgeblendet");
  assert.match(bar.children[0].getAttribute("data-gw-na"), /Rolle Leser/);

  /* Schalter an: derselbe Knopf kommt ausgegraut mit Grund zurück; „später“ bleibt unverändert. */
  ctx = chatCtx({chat: true});
  bar = chatLeiste(chatKnopf("figurenbild.change"));
  ctx.api.applyNa(chatKnoten("div", {id: "gw"}, [bar]));
  assert.equal(bar.children[0].getAttribute("aria-disabled"), "true");
  assert.match(bar.children[0].getAttribute("title"), /Bilddienst/);

  ctx = chatCtx({chat: false});
  bar = chatLeiste(chatKnopf("image.add"));
  ctx.api.applyNa(chatKnoten("div", {id: "gw"}, [bar]));
  // Q549 (#1873 A): Bilder und Material laufen in der Web-App; „später“ bleibt für den Rest.
  assert.match(bar.children[0].getAttribute("data-gw-na"), /eigenen Web-App/);

  /* Der Schalter selbst: Standard aus, je Gerät gemerkt, Karte zeigt den Stand. */
  const einstellungen = readWeb("einstellungen-web.js");
  const start = einstellungen.indexOf("const SET_CHAT_KEY"), ende = einstellungen.indexOf("/* Äußerer Abstand des Buchinhalts");
  assert.ok(start > 0 && ende > start, "Schalterteil in einstellungen-web.js gefunden");
  const speicher = new Map();
  const sctx = {store: {get: k => (speicher.has(k) ? speicher.get(k) : null), set: (k, v) => speicher.set(k, v)},
    console, Object, String};
  vm.createContext(sctx);
  vm.runInContext(einstellungen.slice(start, ende) + "\nthis.api = {chatFunktionenZeigen, setChatToggle, setChatCard, SET_CHAT_KEY};", sctx);
  const a = sctx.api;
  assert.equal(a.SET_CHAT_KEY, "gw.set.chat");
  assert.equal(a.chatFunktionenZeigen(), false, "Standard ist aus");
  assert.doesNotMatch(a.setChatCard(), /checked/, "Karte ohne Haken");
  assert.equal(a.setChatToggle(true), true);
  assert.equal(speicher.get("gw.set.chat"), "1", "an wird gemerkt");
  assert.match(a.setChatCard(), /data-act="set-chat" checked/);
  assert.equal(a.setChatToggle(false), false);
  assert.equal(speicher.get("gw.set.chat"), "", "aus wird gemerkt");
  assert.equal(a.chatFunktionenZeigen(), false);
  console.log("✓ Chat-Knöpfe (#951): Standard aus, leere Leisten weg, Hinweis/Rollensperre bleiben, Schalter je Gerät");
}

/* ---------- 2. Recherche über Connectoren (#1717, Q522) ---------- */
const CONNECTOR_TOKEN = "tvly-" + "test-token-1234567890";
const CONNECTOR_TAG = "2026-12-23T10:00:00";
const VOLLTEXT_A = "Der Brief liegt seit einer Woche auf dem Tisch. Eine Briefmarke fehlt noch.";
const VOLLTEXT_B = "Der Kiosk ist zwei Straßen weiter und hat Briefmarken.";
const CONNECTOR_FILES = ["ai/provider-core-web.js", "ai/budget-web.js", "ai/connectoren-katalog-web.js", "ai/connectoren-web.js"];

function mcpAntwort(body) {
  const name = String((body && body.params && body.params.name) || "");
  const args = (body && body.params && body.params.arguments) || {};
  if (name === "tavily_search") return {ok: true, status: 200, json: async () => ({jsonrpc: "2.0", id: body.id,
    result: {content: [{type: "text", text: JSON.stringify({results: [
      {title: "Seite A", url: "https://example.org/a", content: "Auszug A"},
      {title: "Seite B", url: "https://example.org/b", content: "Auszug B"}]})}]}})};
  if (name === "tavily_extract") {
    const url = String((args.urls || [])[0] || "");
    const text = url.endsWith("/a") ? VOLLTEXT_A : VOLLTEXT_B;
    return {ok: true, status: 200, json: async () => ({jsonrpc: "2.0", id: body.id,
      result: {content: [{type: "text", text: JSON.stringify({results: [{url, raw_content: text}]})}]}})};
  }
  return {ok: false, status: 404, json: async () => ({error: {message: "unbekanntes Werkzeug"}})};
}
function connectorCtx(o) {
  o = o || {};
  const speicher = Object.assign({}, o.speicher || {}), calls = {requests: []};
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    setTimeout, clearTimeout,
    store: {get: k => (k in speicher ? speicher[k] : null), set: (k, v) => { speicher[k] = String(v); }},
    fetch: async (url, init) => {
      const body = init && init.body ? JSON.parse(init.body) : null;
      calls.requests.push({url, body});
      if (o.fetch) return o.fetch(url, body, calls);
      return mcpAntwort(body);
    }
  };
  harness.run(ctx, CONNECTOR_FILES);
  return {ctx, speicher, calls};
}
function connectorAnlegen(ctx, extra) {
  let c = ctx.connectorNeu("tavily");
  c = ctx.connectorTokenSetzen(c, CONNECTOR_TOKEN);
  c = ctx.connectorErlaubnisSetzen(c, ["tavily_search", "tavily_extract"]);
  return ctx.connectorSichern(Object.assign({}, c, {an: true, limit_aufrufe: 5, zuweisungen: ["anthropic"]}, extra || {}));
}
const ohneToken = wert => !JSON.stringify(wert).includes(CONNECTOR_TOKEN);

async function connectorFall() {
  let t = connectorCtx();
  connectorAnlegen(t.ctx);
  const lauf = await t.ctx.connectorRechercheLauf({id: "anthropic"}, "Wo gibt es Briefmarken?", {jetzt: CONNECTOR_TAG});
  assert.equal(lauf.ok, true);
  assert.equal(lauf.herkunft, "Connector");
  assert.equal(lauf.treffer.length, 2, "die Suche liefert zwei Treffer");
  assert.equal(lauf.volltexte.length, 2, "je Treffer wird der Volltext geholt");
  assert.equal(lauf.volltexte[0].text, VOLLTEXT_A);
  assert.equal(t.calls.requests.length, 3, "eine Suche und zwei Volltexte");
  assert.equal(t.ctx.budgetZustand({id: "connector:tavily", name: "Tavily", type: "connector",
    limit_runs: 5, limit_eur: null}, CONNECTOR_TAG).runs, 3, "jeder Werkzeugaufruf zählt gegen das Tagesbudget");
  assert.ok(ohneToken(lauf), "das Protokoll trägt kein Token");

  assert.equal(t.ctx.connectorZitatPruefen("Eine Briefmarke fehlt noch.", lauf.volltexte).ok, true, "wörtliches Zitat gilt");
  assert.equal(t.ctx.connectorZitatPruefen("Eine Briefmarke\nfehlt noch.", lauf.volltexte).ok, true, "Zeilenumbruch zählt nicht");
  const fremd = t.ctx.connectorZitatPruefen("Der Kiosk ist am Marktplatz.", lauf.volltexte);
  assert.equal(fremd.ok, false, "ein Zitat, das nicht im Volltext steht, wird zurückgewiesen");
  assert.equal(fremd.grund, "nicht-im-text");
  assert.equal(t.ctx.connectorZitatPruefen("", lauf.volltexte).grund, "leer");

  const b = t.ctx.connectorRechercheDateien(lauf, {ordner: "chapters/01_kapitel/research/02_abschnitt",
    abschnitt: "02_abschnitt", datum: "2026-12-23", nummer: 1});
  const md = b.files.find(f => f.path === b.datei).content;
  assert.ok(md.includes("herkunft: Connector"), "die Laufdatei nennt die Herkunft");
  assert.ok(md.includes("Treffer (Hinweise, keine Belege)"), "Treffer stehen als Hinweise");
  assert.ok(ohneToken(b.files), "keine Datei trägt das Token");
  assert.equal(b.files.find(f => f.path.includes("/quellen/") && f.path.endsWith(".txt")).content, VOLLTEXT_A,
    "der Volltext steht unverändert in der Datei");

  const geschrieben = [];
  const git = {
    pushFiles: async (branch, files, message, action) => { geschrieben.push({branch, files, message, action}); },
    createPR: async pr => { geschrieben.push({pr}); return {html_url: "https://github.com/o/r/pull/9"}; }
  };
  const ab = await t.ctx.connectorRechercheAblegen(lauf, {branch: "ghostwriter/buch", base: "buch", git,
    ordner: "chapters/01_kapitel/research/02_abschnitt", abschnitt: "02_abschnitt", datum: "2026-12-23"});
  assert.equal(ab.ok, true);
  assert.equal(ab.belege.length, 2);
  assert.equal(geschrieben[0].action, "research.connector");
  assert.equal(geschrieben[0].files.length, 4, "Laufdatei, Belegliste und zwei Volltexte");
  assert.ok(ohneToken(geschrieben[0].files));
  assert.equal(geschrieben[1].pr.base, "buch");

  /* Ohne Connector, mit Limit 0, bei fremder Zuweisung und bei HTTP-Fehler: die Action ist der Ersatz. */
  t = connectorCtx();
  let ersatz = await t.ctx.connectorRechercheLauf({id: "anthropic"}, "Frage", {jetzt: CONNECTOR_TAG});
  assert.equal(ersatz.ersatz, "action");
  assert.match(ersatz.grund, /kein Connector zugewiesen/i);
  assert.equal(t.calls.requests.length, 0);

  t = connectorCtx();
  connectorAnlegen(t.ctx, {limit_aufrufe: null, limit_eur: null});
  ersatz = await t.ctx.connectorRechercheLauf({id: "anthropic"}, "Frage", {jetzt: CONNECTOR_TAG});
  assert.equal(ersatz.ersatz, "action");
  assert.match(ersatz.grund, /Limit/i);
  assert.equal(t.calls.requests.length, 0);

  t = connectorCtx();
  connectorAnlegen(t.ctx, {zuweisungen: ["openai"]});
  ersatz = await t.ctx.connectorRechercheLauf({id: "anthropic"}, "Frage", {jetzt: CONNECTOR_TAG});
  assert.equal(ersatz.ersatz, "action");
  assert.equal(t.calls.requests.length, 0, "ein Connector einer anderen Verbindung zählt nicht");

  t = connectorCtx({fetch: async () => ({ok: false, status: 503, json: async () => ({error: {message: "nicht erreichbar"}})})});
  connectorAnlegen(t.ctx);
  ersatz = await t.ctx.connectorRechercheLauf({id: "anthropic"}, "Frage", {jetzt: CONNECTOR_TAG});
  assert.equal(ersatz.ersatz, "action");
  assert.match(ersatz.grund, /HTTP 503/);
  assert.ok(ohneToken(ersatz));

  t = connectorCtx();
  connectorAnlegen(t.ctx);
  await assert.rejects(() => t.ctx.connectorRechercheLauf({id: "anthropic"}, "  ", {jetzt: CONNECTOR_TAG}),
    e => e && e.code === "ai_connector");
  console.log("✓ Connectoren-Recherche (#1717): Suche, Volltext, Belegprüfung, Ablage ohne Token, Ersatz mit Grund");
}

/* ---------- 3. Externer KI-Dialog (#794, Q523) ---------- */
function externalDialogFall() {
  const templates = path.join(ROOT, "templates", "external-dialog");
  const vorlagen = ["auftrag.de.txt", "rueckgabe.de.txt", "auswertung.de.md",
    "task.en.txt", "return.en.txt", "review.en.md"];
  const text = name => fs.readFileSync(path.join(templates, name), "utf8");
  for (const name of vorlagen) {
    const t = text(name);
    assert.ok(t.trim().length > 400, `${name} ist vollständig`);
    assert.doesNotMatch(t, /Anbieter|\bprovider\b/, `${name}: „Verbindung“ statt „Anbieter“`);
  }
  const auftrag = text("auftrag.de.txt");
  for (const abschnitt of ["ZIEL", "KONTEXT", "AUSGANGSMATERIAL", "OFFEN", "ARBEITSWEISE", "GRENZEN", "GLOBALE REGELN"]) {
    assert.ok(auftrag.includes(abschnitt), `Auftragsvorlage nennt ${abschnitt}`);
  }
  const task = text("task.en.txt");
  for (const abschnitt of ["GOAL", "CONTEXT AND SOURCE MATERIAL", "OPEN QUESTIONS", "WORKING MODE", "BOUNDARIES", "GLOBAL RULES"]) {
    assert.ok(task.includes(abschnitt), `Task template names ${abschnitt}`);
  }
  for (const [name, wort] of [["auswertung.de.md", "Freigabe"], ["review.en.md", "approval"]]) {
    const t = text(name);
    for (const nummer of ["1.", "2.", "3.", "4.", "5."]) assert.ok(t.includes(nummer), `${name}: Empfehlung ${nummer}`);
    assert.ok(t.includes(wort), `${name}: nennt ${wort}`);
  }

  const de = fs.readFileSync(path.join(ROOT, "docs", "EXTERNER-KI-DIALOG.md"), "utf8");
  const en = fs.readFileSync(path.join(ROOT, "docs", "EXTERNAL-AI-DIALOG.en.md"), "utf8");
  assert.doesNotMatch(de, /Anbieter/, "Deutsch: „Verbindung“ statt „Anbieter“");
  assert.doesNotMatch(en, /\bprovider\b/, "Englisch: „connection“ statt „provider“");
  for (const wort of ["Verbindung", "Connector", "Freigabe", "automatische Speicherung", "Qualitätssicherung"]) {
    assert.ok(de.includes(wort), `Doku de nennt ${wort}`);
  }
  for (const wort of ["connection", "connector", "approval", "automatic saving", "quality assurance"]) {
    assert.ok(en.includes(wort), `Doku en nennt ${wort}`);
  }
  /* Jede Vorlage und jede verlinkte Datei existiert wirklich. */
  for (const name of vorlagen) assert.ok((de + en).includes(`../templates/external-dialog/${name}`), `${name}: Verweis fehlt`);
  for (const [doku, dateiname] of [[de, "EXTERNER-KI-DIALOG.md"], [en, "EXTERNAL-AI-DIALOG.en.md"]]) {
    for (const ziel of doku.match(/\]\((\.\.\/[^)#]+|[A-ZÄÖÜ][^)#]*\.md)(?:#[^)]*)?\)/g) || []) {
      const rel = ziel.slice(2).split("#")[0].replace(/\)$/, "");
      assert.ok(fs.existsSync(path.join(ROOT, "docs", rel)), `${dateiname}: ${rel} fehlt`);
    }
    assert.ok(doku.includes("../assets/logo.svg"), `${dateiname}: Fußzeile fehlt`);
  }
  console.log("✓ Externer KI-Dialog (#794): sechs Vorlagen vollständig, Doku de/en mit lebenden Verweisen");
}

/* ---------- 4. Sammelband-Stelle im Kern (#1579, Q524) ---------- */
function sammelbandFall() {
  const r = pythonJson([
    "import json, sys, tempfile",
    "from pathlib import Path",
    "import yaml",
    "sys.path.insert(0, '.')",
    "import plugins",
    "base = Path(tempfile.mkdtemp())",
    "HELLO = {'title': {'de': 'Sammelband', 'en': 'Omnibus'}, 'description': {'de': 'x', 'en': 'x'},",
    "         'version': '0.1.0', 'ghostwriter': '>=1.9', 'kinds': ['data'], 'data_levels': ['library'], 'level': 'library'}",
    "def make(name, data):",
    "    folder = base / name; folder.mkdir()",
    "    (folder / 'plugin.yml').write_text(yaml.safe_dump(dict(data, name=name), allow_unicode=True), encoding='utf-8')",
    "    for f in ('ANLEITUNG.md', 'README.md', 'README.en.md'): (folder / f).write_text('# x\\n', encoding='utf-8')",
    "    return folder",
    "ok = plugins.check(make('sammelband', HELLO), '1.9.28')",
    "bad = plugins.check(make('sammelband-bad', dict(HELLO, data_levels=['book'])), '1.9.28')",
    "unknown = plugins.check(make('sammelband-x', dict(HELLO, level='world')), '1.9.28')",
    "print(json.dumps({'ok': ok, 'bad': bad, 'unknown': unknown}, ensure_ascii=False))"
  ].join("\n"));
  assert.deepEqual(r.ok, [], "ein bibliotheksweites Plugin mit data_levels library ist gültig");
  assert.match(r.bad.join("\n"), /level „library“ verlangt „library“ in data_levels/, "die Ebene verlangt den passenden Datenstand");
  assert.match(r.unknown.join("\n"), /level/, "eine unbekannte Ebene wird abgewiesen");

  const schema = JSON.parse(fs.readFileSync(path.join(ROOT, "schemas", "plugin.schema.json"), "utf8"));
  const level = schema.properties && schema.properties.level;
  assert.ok(level, "plugin.schema.json kennt das Feld level");
  assert.deepEqual(level.enum, ["book", "library"], "nur Buch und Bibliothek sind Ebenen");
  console.log("✓ Sammelband-Stelle (#1579): level book|library im Schema, library verlangt library in data_levels");
  console.log("  BLOCKIERT (Q524): das Plugin sammelband selbst liegt in ploeffler/ghostwriter-plugins, nicht in diesem Repository");
}

/* ---------- 5. Stammbaum und Beziehungsnetz (#645/#1500, Q525) ---------- */
function familyCtx() {
  const ctx = {
    console, esc: s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c])),
    BOOK_TABS: [], GW_PORTS: {afterRender: null}, S: {struct: [{id: "ch-1", title: "Anfang"}]},
    GW_CHRONO: {
      interval: t => { const y = Number(String(t).slice(0, 4)); return [y * 10000, y * 10000 + 9999]; },
      bounds: e => { if (!e || !e.date) return [null, null]; const y = Number(String(e.date).slice(0, 4)); const v = [y * 10000, y * 10000 + 9999]; return [v, v]; }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(readWeb("beziehungen-web.js") + "\nthis.api={bezNetCategory,bezNetGraph,bezNetSvg,bezNetTable,bezNetFilter};", ctx);
  return {ctx, api: ctx.api};
}
const BEZ_TABLE = {
  "mutter von": {art: "Mutter von", gegen: "Kind von", bedeutung: "elternteil"},
  "vater von": {art: "Vater von", gegen: "Kind von", bedeutung: "elternteil"},
  "sohn von": {art: "Sohn von", gegen: "Elternteil von", bedeutung: "kind"},
  "freund von": {art: "Freund von", gegen: "Freund von", bedeutung: "freundschaft"}
};
const BEZ_HEADS = {
  "char-a": {name: "Anna", role: "main", relations: [{to: "char-b", kind: "Vater von"}]},
  "char-b": {name: "Bert", role: "supporting", relations: [{to: "char-a", kind: "Sohn von"}, {to: "char-a", kind: "vermutlich Freund von"}]},
  "char-c": {name: "Clara", role: "minor", relations: []}
};

function familyFall() {
  const r = pythonJson([
    "import json, sys",
    "from pathlib import Path",
    "sys.path.insert(0, '.')",
    "import family_tree",
    "heads = {",
    "  'char-a': {'name': 'Anna', 'relations': [{'to': 'char-b', 'kind': 'Vater von'}]},",
    "  'char-b': {'name': 'Bert', 'relations': [{'to': 'char-a', 'kind': 'Sohn von'}, {'to': 'char-a', 'kind': 'vermutlich Freund von'}]},",
    "  'char-c': {'name': 'Clara', 'relations': []}}",
    "parents, spouses, siblings, uncertain = family_tree.edges(heads)",
    "edges = family_tree.graph_edges(family_tree.relations(heads))",
    "root = Path(__import__('os').environ['GW_ROOT'])",
    "text = family_tree.text_view(root / 'tests/fixtures/adhs', 'network')",
    "print(json.dumps({",
    "  'parent': [list(x) for x in parents],",
    "  'has_parent': ['char-a', 'char-b'] in [list(x) for x in parents],",
    "  'cat_parent': list(family_tree.relation_category('Mutter von')),",
    "  'cat_friend': list(family_tree.relation_category('vermutlich Freund von')),",
    "  'cat_other': family_tree.relation_category('erfunden')[0],",
    "  'edges': [{'a': e['a'], 'b': e['b'], 'category': e['category'], 'labels': e['labels'], 'unsure': e['unsure']} for e in edges],",
    "  'text': text,",
    "}, ensure_ascii=False))"
  ].join("\n"));
  assert.equal(r.has_parent, true, "Vater von wird eine Elternlinie");
  assert.deepEqual(r.cat_parent, ["elternteil", "Mutter von", true], "Mutter von ist gerichtet");
  assert.deepEqual(r.cat_friend, ["freundschaft", "Freund von", false], "Unsicherheitswort fällt weg, Art bleibt");
  assert.equal(r.cat_other, "sonstig", "Unbekannte Art bleibt sonstig");
  const eltern = r.edges.find(e => e.category === "elternteil"), freund = r.edges.find(e => e.category === "freundschaft");
  assert.deepEqual(Array.from(eltern.labels).sort(), ["Sohn von", "Vater von"], "Gegenrichtungen sammeln sich an einer Linie");
  assert.equal(freund.unsure, true, "„vermutlich“ bleibt sichtbar");
  assert.match(r.text, /### Beziehungsnetz/, "die Textfassung nennt das Netz");
  assert.match(r.text, /Keine Figuren im gewählten Ausschnitt/, "ein leeres Buch bleibt lesbar");

  const {ctx, api} = familyCtx();
  assert.equal(api.bezNetCategory("Mutter von", BEZ_TABLE).category, "elternteil");
  assert.equal(api.bezNetCategory("Freund von", BEZ_TABLE).directed, false);
  assert.equal(api.bezNetCategory("erfunden", BEZ_TABLE).category, "sonstig");
  const graph = api.bezNetGraph(BEZ_HEADS, BEZ_TABLE, Object.keys(BEZ_HEADS), {entries: []});
  assert.equal(graph.edges.length, 2, "zwei Linien für drei Beziehungen");
  assert.deepEqual(Array.from(graph.edges.find(e => e.category === "elternteil").labels).sort(), ["Sohn von", "Vater von"]);
  assert.equal(graph.edges.find(e => e.category === "freundschaft").unsure, true);
  assert.deepEqual(Array.from(graph.isolated), ["Clara"], "eine Figur ohne Beziehung bleibt sichtbar");
  const svg = api.bezNetSvg(graph, BEZ_HEADS);
  assert.match(svg, /<svg/);
  assert.match(svg, /Vater von · Sohn von/);
  assert.match(svg, /stroke-dasharray="5 4"/, "unsichere Linie ist gestrichelt");
  assert.match(api.bezNetTable(graph, BEZ_HEADS), /Ohne Beziehung: Clara/);
  const chron = {entries: [
    {kind: "birth", date: "1900", chapter: "ch-1", characters: ["char-a"]},
    {kind: "event", date: "1950", chapter: "ch-2", characters: ["char-b"]}]};
  assert.deepEqual(Array.from(api.bezNetFilter(BEZ_HEADS, chron, "ch-1", "", "")), ["char-a"], "Filter nach Kapitel");
  assert.deepEqual(Array.from(api.bezNetFilter(BEZ_HEADS, chron, "", "1945", "1960")), ["char-b"], "Filter nach Zeitraum");
  assert.ok(ctx.BOOK_TABS.some(t => t[0] === "rel"), "der Reiter Beziehungen ist angemeldet");
  console.log("✓ Stammbaum/Beziehungsnetz (#645/#1500): Linien, Unsicherheit, SVG/Tabelle, Kapitel- und Zeitfilter");
}

/* ---------- 6. KI-Labels aus Commit-Zeilen (#1828, Q526) ---------- */
function kiLabelsFall() {
  const r = pythonJson([
    "import json, sys",
    "import yaml",
    "sys.path.insert(0, '.')",
    "import ki_labels",
    "models, arts = ki_labels.parse_message('Abschnitt\\n\\nKI: lokal-qwen35-08b\\nKI-Art: sprache')",
    "bad_models, bad_arts = ki_labels.parse_message('KI: Qwen3.5 0.8B\\nKI-Art: erfunden')",
    "wanted = ki_labels.derive([",
    "  'T\\n\\nKI: lokal-qwen35-08b\\nKI-Art: sprache',",
    "  'T\\n\\nKI: keine',",
    "  'T\\n\\nKI: claude-sonnet-5-5\\nKI-Art: bild'])",
    "plan = ki_labels.plan({'ki:alt'}, {'ki:alt', 'ki-art:sprache'}, {'ki:neu', 'ki-art:inhalt'})",
    "workflow = yaml.safe_load(open('../.github/workflows/ki-labels.yml', encoding='utf-8'))",
    "job = workflow['jobs']['labels']",
    "print(json.dumps({",
    "  'models': sorted(models), 'arts': sorted(arts),",
    "  'bad': [sorted(bad_models), sorted(bad_arts)],",
    "  'wanted': wanted, 'plan': plan,",
    "  'meta': [list(ki_labels.label_meta('ki:keine')), list(ki_labels.label_meta('ki-art:bild'))],",
    "  'names': [ki_labels.label_name('model', 'qwen3.5-0.8b'), ki_labels.label_name('art', 'sprache')],",
    "  'if': job['if'], 'permissions': workflow['permissions']['pull-requests'],",
    "  'runs': ' '.join(step.get('run', '') for step in job['steps']),",
    "}, ensure_ascii=False))"
  ].join("\n"));
  assert.deepEqual(r.models, ["lokal-qwen35-08b"]);
  assert.deepEqual(r.arts, ["sprache"]);
  assert.deepEqual(r.bad, [[], []], "ungültige Werte werden nicht geraten");
  assert.deepEqual(r.wanted, {models: ["claude-sonnet-5-5", "keine", "lokal-qwen35-08b"], arts: ["bild", "sprache"]});
  assert.deepEqual(r.plan, {create: ["ki-art:inhalt", "ki:neu"], add: ["ki-art:inhalt", "ki:neu"],
    remove: ["ki-art:sprache", "ki:alt"]}, "anlegen, setzen, veraltete entfernen");
  assert.deepEqual(r.meta, [["cccccc", "KI-Modell: keine"], ["5319e7", "KI-Art: bild"]]);
  assert.deepEqual(r.names, ["ki:qwen3.5-0.8b", "ki-art:sprache"]);
  assert.match(r.if, /github\.repository != 'ploeffler\/GhostWriter'/, "im Programm-Repository nichts tun");
  assert.match(r.if, /head\.repo\.full_name == github\.repository/, "Forks bekommen keine Labels");
  assert.equal(r.permissions, "write", "die Action darf Labels schreiben");
  assert.match(r.runs, /scripts\/ki_labels\.py/, "die Action ruft das Skript auf");
  assert.match(r.runs, /--apply/);
  console.log("✓ KI-Labels (#1828): Modelle und Arten gelesen, ungültige nicht geraten, Plan, Workflow nur für Bücher");
}

/* ---------- 7. Plugin-Teile im Nachspann (#1825, Q527/Q529) ---------- */
function nachspannFall() {
  const r = pythonJson([
    "import json, os, shutil, sys, tempfile",
    "from pathlib import Path",
    "import yaml",
    "sys.path.insert(0, '.')",
    "import assemble, blocks, matter, render_view, validate_project",
    "root = Path(os.environ['GW_ROOT'])",
    "base = Path(tempfile.mkdtemp()) / 'buch'",
    "shutil.copytree(root / 'tests/fixtures/adhs', base)",
    "matter.add(base, 'glossary')",
    "folder = base / '.ghostwriter/plugins/index'",
    "(folder / 'hooks').mkdir(parents=True)",
    "(folder / 'hooks/nachspann.py').write_text(\"import json,sys\\njson.load(sys.stdin)\\nprint('# Verzeichnis')\\n\", encoding='utf-8')",
    "data = {'name': 'index', 'title': {'de': 'Index', 'en': 'Index'}, 'description': {'de': 'Test', 'en': 'Test'},",
    "        'version': '0.1.0', 'ghostwriter': '>=1.9', 'kinds': ['blocks'],",
    "        'hooks': {'back_matter': {'script': 'hooks/nachspann.py'}}}",
    "(folder / 'plugin.yml').write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')",
    "for f in ('ANLEITUNG.md', 'README.md', 'README.en.md'): (folder / f).write_text('# Testplugin\\n', encoding='utf-8')",
    "cfg_path = base / 'ghostwriter.yml'",
    "cfg = yaml.safe_load(cfg_path.read_text(encoding='utf-8')) or {}",
    "cfg.setdefault('plugins', {})['index'] = {}",
    "back = cfg.setdefault('structure', {}).setdefault('back_matter', [])",
    "p1 = {'id': 'mat-psm', 'kind': 'plugin', 'plugin': 'index', 'part': 'psm', 'title': 'PSM-Index'}",
    "p2 = dict(p1, id='mat-orte', part='orte', title='Ortsindex')",
    "back += [p1, p2]",
    "cfg_path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')",
    "errors = validate_project.check_project(base)",
    "cfg2 = yaml.safe_load(cfg_path.read_text(encoding='utf-8'))",
    "parts = [p for p in assemble.matter_parts(base, cfg2) if p[0] == 'back']",
    "ids = [p[1]['id'] for p in parts]",
    "texts = {p[1]['id']: p[2] for p in parts}",
    "noclose = {p[1]['id']: bool(p[3]) for p in parts}",
    "ctx = blocks.context(base, cfg2, 'de')",
    "expanded, findings = blocks.expand('Kapiteltext.\\n', 'pdf', ctx)",
    "row = next(x for x in render_view.matter_rows(base, cfg2) if x['MATTER_ID'] == 'mat-psm')",
    "item = matter.add_plugin_part(base, 'index', 'psm', title='PSM-Index')",
    "dup = False",
    "try:",
    "    matter.add_plugin_part(base, 'index', 'psm')",
    "except SystemExit:",
    "    dup = True",
    "print(json.dumps({",
    "  'errors': errors, 'ids': ids, 'psm_text': texts.get('mat-psm'), 'noclose': noclose,",
    "  'expanded_has': expanded.count('# Verzeichnis'), 'findings': findings,",
    "  'row': [row['MATTER_KIND'], row['MATTER_STATUS'], row['MATTER_AREA']],",
    "  'item': item, 'dup': dup,",
    "}, ensure_ascii=False))"
  ].join("\n"));
  assert.deepEqual(r.errors, [], "zwei Plugin-Teile und ein Kernteil sind zusammen gültig");
  assert.deepEqual(r.ids.slice(-2), ["mat-psm", "mat-orte"], "Plugin-Teile stehen in der Reihenfolge von ghostwriter.yml");
  assert.equal(r.psm_text, "# Verzeichnis\n", "der Hook liefert den Text des Teils");
  assert.equal(r.noclose["mat-psm"], true, "ein Plugin-Teil braucht keinen Abschluss");
  assert.equal(r.noclose["mat-glossar"], false, "ein Kernteil behält seine Regel");
  assert.equal(r.expanded_has, 0, "der Hook läuft für angemeldete Teile nicht ein zweites Mal");
  assert.deepEqual(r.findings, []);
  assert.deepEqual(r.row, ["plugin", "plugin", "back"], "die Nachspann-Liste kennt die Art plugin");
  assert.deepEqual(r.item, {id: "mat-index-psm", kind: "plugin", plugin: "index", part: "psm", title: "PSM-Index"},
    "anlegen schreibt plugin und part, aber keinen Pfad");
  assert.equal(r.dup, true, "derselbe Teil wird nicht zweimal eingetragen");
  console.log("✓ Nachspann-Kern und Zusammenbau (#1825): Plugin-Teile gültig, an ihrer Stelle, ohne doppelten Hook, Liste und Anlegen");
}

/* ---------- 8. Nachspann-Doku und Plugin-Stand (#1825, Q528/Q530) ---------- */
function nachspannDokuFall() {
  const de = fs.readFileSync(path.join(ROOT, "docs", "PLUGINS.md"), "utf8");
  const en = fs.readFileSync(path.join(ROOT, "docs", "PLUGINS.en.md"), "utf8");
  for (const wort of ["Teile im Nachspann", "kind: plugin", "plugin: index", "part:", "back_matter", "matter.py"]) {
    assert.ok(de.includes(wort), `PLUGINS.md nennt ${wort}`);
  }
  for (const wort of ["Parts in the back matter", "kind: plugin", "plugin: index", "back_matter", "matter.py"]) {
    assert.ok(en.includes(wort), `PLUGINS.en.md nennt ${wort}`);
  }
  assert.match(de, /Glossar nur einmal/, "die Ausnahme von der Glossar-Regel steht in der Doku");
  assert.ok(fs.readFileSync(path.join(ROOT, "START.md"), "utf8").includes("Plugin"), "START.md nennt den Weg für Plugin-Teile");

  /* Die drei Plugins und die Website-Darstellung liegen außerhalb dieses Repositorys; hier nur benannt. */
  console.log("✓ Nachspann-Doku (#1825/Q530): docs/PLUGINS de/en und START.md beschreiben die Teile im Nachspann");
  console.log("  BLOCKIERT (Q528/Q530): index, bildnachweis und autor-werk sind Programm in ploeffler/ghostwriter-plugins;");
  console.log("  eine Website-Darstellung des Nachspanns mit Plugin-Teilen ist in diesem Repository nicht vorhanden.");
}

/* ------------------------------------------------------------------ */

(async () => {
  chatFall();
  await connectorFall();
  externalDialogFall();
  sammelbandFall();
  familyFall();
  kiLabelsFall();
  nachspannFall();
  nachspannDokuFall();
  console.log("✓ Integrationsprüfung 1.9.29: alle prüfbaren Fälle grün; blockierte Pakete sind oben benannt");
})().catch(e => { console.error(e); process.exit(1); });
