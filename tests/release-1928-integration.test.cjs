// Integrationsprüfung 1.9.28 (Q517, Muster Q503/#1809): die neun Pakete der Welle in einem Durchlauf –
// KI-Übersicht und Verbindungen (#1815), Paar aus Verbindung und Modell (#1822), Tabellen im Lektoratsbericht
// (#1817), Akkordeon „Prüfungen“ in Kapitel und Abschnitt (#1818), Repo-Liste beim Abmelden (#1816),
// Übernehmen mit Bemerkung (#1030), Commit-Zeilen KI/KI-Art (#1828), Handlungsbedarf der Projektübersicht
// (#1035 Stufe 1) und das Bildmodell (#1363).
// Die Fälle laufen gegen die echten Module; Netz, DOM, Git und die OpenHands-API sind nur Attrappen.
// Kein Modellaufruf, kein Provider-Lauf, kein Schlüssel. Aufruf: node tests/release-1928-integration.test.cjs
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
const ENV = Object.assign({}, process.env, {GHOSTWRITER_DEFAULT_BRANCH: "main"});
const readWeb = name => fs.readFileSync(path.join(WEB, name), "utf8");
const readShared = name => fs.readFileSync(path.join(SHARED, name), "utf8");

/* Führt Python im Ordner scripts/ aus und gibt die letzte Zeile als JSON zurück. */
function pythonJson(code) {
  const r = spawnSync(PYTHON, ["-c", code], {encoding: "utf8", env: ENV, cwd: SCRIPTS});
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return JSON.parse(r.stdout.trim().split("\n").pop());
}

/* ---------- 1. KI-Übersicht und Verbindungen (#1815, Q508) ---------- */

/* Die Übersicht liest dieselbe Quelle wie die Verbindungsliste (ai.yml). */
function uebersichtCtx(over) {
  over = over || {};
  const ctx = {
    S: {owner: "ploeffler", repo: "GhostWriter", cfg: {}}, SET: {}, console,
    store: {get: () => null, set() {}}, esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    document: {addEventListener() {}, getElementById: id => (over.els || {})[id] || null},
    window: {addEventListener() {}, scrollTo() {}}, GW_PORTS: {}, $: () => null,
    plural: (n, one, many) => `${n} ${n === 1 ? one : many}`, errText: e => (e && e.message) || String(e),
    fetch: async () => { throw new Error("kein Netz"); }
  };
  const api = harness.settings(ctx, "SET, kiuZeilen, kiuTabelle, kiuZuEinstellungen, kiuLeeren, kiuMerken, " +
    "kiAccessList, kiAccessCard, kiAktivProvider, kiStatus, kiSrvIn, kiProvider, kiWhoCurrent",
  null, ["kontingent-web.js", "ai/budget-web.js"]);
  return {ctx, api};
}

function uebersichtFall() {
  const u = uebersichtCtx();
  u.api.SET.aiLib = {default_provider: "openhands", accesses: {
    openhands: {enabled: true, boss: true, position: 1, limit_runs: 10, limit_eur: 20},
    google: {enabled: true, position: 2, limit_runs: 5, limit_eur: 20}}};
  const zeilen = u.api.kiuZeilen();
  const oh = zeilen.find(z => z.id === "openhands"), google = zeilen.find(z => z.id === "google");
  assert.equal(oh.enabled, true, "eingeschaltete Verbindung ist an, nicht aus");
  assert.equal(oh.limit_runs, 10, "Läufe je Tag kommen aus ai.yml");
  assert.equal(oh.limit_eur, 20, "Euro-Limit kommt aus ai.yml");
  assert.equal(google.limit_runs, 5, "je Verbindung eigenes Limit");
  assert.equal(zeilen.find(z => z.id === "local").enabled, false, "nicht eingeschaltete bleibt aus");

  const html = u.api.kiuTabelle({rows: zeilen, aktiv: "openhands", keySet: () => true});
  const aus = zeilen.filter(z => !z.enabled).length;
  assert.equal((html.match(/●<\/span> aus/g) || []).length, aus, "nur ausgeschaltete Zeilen zeigen „aus“");
  const zeile = id => html.split("<tr>").find(r => r.includes('data-id="' + id + '"')) || "";
  assert.equal(zeile("openhands").includes("kein Limit gesetzt"), false, "ein gesetztes Limit steht in der Zeile");
  assert.match(zeile("openhands"), /von 10 Läufen/, "das Limit erscheint als Grenze");
  assert.match(zeile("google"), /von 5 Läufen/);
  assert.match(html, /data-act="kiu-open-access" data-id="anthropic">Einstellungen</, "jede Zeile führt zu ihren Einstellungen");
  assert.equal((html.match(/data-act="kiu-open-access"/g) || []).length, zeilen.length, "auch OpenHands und nicht prüfbare Arten");

  /* Antwortzeit 0 ms heißt „noch keine Antwortzeit“ (#1815). */
  u.api.kiuLeeren();
  u.api.kiuMerken("anthropic", {state: "ok", text: "in Ordnung", ms: 0});
  const zeit0 = u.api.kiuTabelle({rows: zeilen, keySet: () => true});
  assert.match(zeit0, /noch keine Antwortzeit/);
  assert.doesNotMatch(zeit0, /Antwortzeit 0 ms/);
  u.api.kiuMerken("anthropic", {state: "ok", text: "in Ordnung", ms: 42});
  assert.match(u.api.kiuTabelle({rows: zeilen, keySet: () => true}), /Antwortzeit 42 ms/);

  /* Sprung in die Zeile derselben Verbindung. */
  const ziel = {style: {}, scroll: 0, scrollIntoView() { this.scroll++; }};
  u.ctx.document.getElementById = id => id === "ki-access-row-openhands" ? ziel : null;
  assert.equal(u.api.kiuZuEinstellungen("openhands"), ziel, "der Sprung findet die Zeile");
  assert.equal(ziel.scroll, 1, "der Sprung holt die Zeile ins Bild");
  assert.equal(ziel.style.backgroundColor, "rgba(255, 214, 102, .28)", "die Zeile wird hervorgehoben");
  assert.match(u.api.kiAccessCard(), /id="ki-access-row-openhands"/, "die Liste hat dieselbe Kennung als Ziel");
  assert.equal(u.api.kiuZuEinstellungen(""), null, "ohne Kennung kein Sprung");

  /* Kopfzeile und Statuszeile: eine Quelle, Altbuch „chat“ verdeckt die Bibliothek nicht (#1815). */
  const k = uebersichtCtx();
  k.ctx.store = {get: key => key === "gw.ki.openhands" ? "oh-test-key" : null, set() {}};
  k.ctx.S = {owner: "o", repo: "r", book: {branch: "buch/a"}, cfg: {ai_providers: {default: {provider: "chat", model: "qwen3"}}}};
  k.api.SET.aiLib = {default_provider: "openhands", default_model: "deepseek", accesses: {openhands: {enabled: true, position: 1}}};
  const status = k.api.kiStatus();
  assert.equal(status.state, "ok", "OpenHands mit Schlüssel ist bereit");
  assert.match(status.text, /^OpenHands/, "die gewählte Verbindung steht in der Kopfzeile, nicht „chat“");
  assert.match(status.text, /Bibliothek/, "die Herkunft ist genannt");
  assert.deepEqual({p: k.api.kiAktivProvider().provider, o: k.api.kiAktivProvider().origin},
    {p: "openhands", o: "library"}, "ohne Buchwahl gilt die Bibliothek");

  /* Ältere Adresse auf dem Gerät wird angeboten und verlustfrei übernommen. */
  assert.equal(k.api.kiSrvIn({}, {url: "http://127.0.0.1:1234/v1", model: ""}).accesses.local.base_url,
    "http://127.0.0.1:1234", "ohne /v1 gespeichert");
  const ai = k.api.kiSrvIn({default_provider: "", accesses: {local: {enabled: false, name: "Mein Server",
    key_name: "LOCAL_API_KEY", position: 2}}}, {url: "http://127.0.0.1:3000", model: "qwen3"});
  assert.equal(ai.accesses.local.enabled, true, "die Verbindung wird eingeschaltet");
  assert.equal(ai.accesses.local.base_url, "http://127.0.0.1:3000", "die Adresse steht in ai.yml");
  assert.equal(ai.accesses.local.model, "qwen3", "das Modell kommt mit");
  assert.equal(ai.accesses.local.name, "Mein Server", "vorhandene Angaben bleiben");
  assert.equal(ai.accesses.local.key_name, "LOCAL_API_KEY", "der Schlüsselname bleibt");
  assert.equal(ai.accesses.local.position, 2, "eine vorhandene Position bleibt");
  assert.equal(ai.default_provider, "local", "ohne Standard wird der eigene Server Standard");

  /* Die Kopfzeile nimmt dieselbe Auflösung (kiAktivProvider) statt nur kiProvider. */
  const text = {textContent: ""};
  const btn = {dataset: {}, title: "", textContent: "", setAttribute(k, v) { this[k] = v; },
    querySelector: sel => sel === ".kistatus-text" ? text : null, addEventListener() {}};
  const hctx = {document: {getElementById: id => id === "kistatus" ? btn : null, addEventListener() {}, hidden: false},
    window: {addEventListener() {}}, console, GW_PORTS: {views: {settings() {}}, ai: {provider: () => "", capabilities: () => ({})}},
    OH_CHECK: null, OH_LAST: {state: "", text: ""}, kiProvider: () => ({provider: "", model: ""}),
    kiAktivProvider: () => ({provider: "openhands", model: ""}), kiStatus: () => ({state: "ok", text: "OpenHands"}),
    ohConv: () => null, ohCheckGet: () => null, show() {}};
  vm.createContext(hctx);
  vm.runInContext(readWeb("kopf-status-web.js") + "\nthis.api = {kiHeaderProvider};", hctx);
  assert.equal(hctx.api.kiHeaderProvider({text: "OpenHands"}), "openhands", "die Kopfzeile nennt OpenHands statt des eigenen Servers");

  console.log("✓ KI-Übersicht (#1815): dieselbe Quelle, Limits und „aus“ stimmen, Sprung und Kopfzeile, Altadresse übernommen");
}

/* ---------- 2. Paar aus Verbindung und Modell (#1822, Q509) ---------- */
function laufCtx(over) {
  over = over || {};
  const calls = {starts: 0};
  const ctx = {
    S: {owner: "o", repo: "r", book: {branch: "buch/x"}}, console, setTimeout, clearTimeout, encodeURIComponent,
    JSON, Object, String, Number, Date, Promise, Array, RegExp, Error, store: {get: () => null, set() {}},
    ohKey: () => over.key || "", ohConsentOk: () => true, ohStart: async () => { calls.starts++; return "conv-1"; },
    ohSandboxKey: () => "o/r", ohConsentBook: () => "o/r#buch/x", ohPendingGet: () => null, ohPendingResolve: async () => null,
    ohAnchorGet: () => null, ohProfileGet: () => "", ohAdoptStart: async r => r.id,
    ohSessionRecord: async id => ({id, execution_status: "running", created_at: new Date().toISOString(), metrics: {}, conversation_ui_url: ""}),
    ohFetch: async () => null, ohHistory: ev => (ev && ev.messages) || [], ohEventList: r => r || [],
    ohRunning: () => false, ohCostText: () => "",
    kiResolveRole: () => over.paar === undefined ? {provider: "openhands", model: "deepseek-v4.1-flash"} : over.paar
  };
  if (over.defaults) ctx.KI_DEFAULT_MODELS = over.defaults;
  vm.createContext(ctx);
  vm.runInContext([readWeb("ai/executor-web.js"), readWeb("ai/lauf-anschluss-web.js"), readWeb("ports-web.js")].join("\n")
    + "\n;this.api={GW_PORTS, aiLaufPaar, aiLaufVorab, aiLaufPaarFehler, aiLaufPaarText};", ctx);
  ctx.api.GW_PORTS.git = {listRuns: async () => [], runJobs: async () => [], dispatch: async () => {}, cancelRun: async () => {}};
  return {ctx, api: ctx.api, P: ctx.api.GW_PORTS, calls};
}

async function paarFall() {
  let t = laufCtx({});
  assert.deepEqual(JSON.parse(JSON.stringify(t.api.aiLaufPaar())), {provider: "openhands", model: "deepseek-v4.1-flash", ok: true},
    "Paar aus Verbindung und Modell ist vollständig");

  t = laufCtx({paar: {provider: "openhands", model: ""}, defaults: {openhands: "deepseek-v4.1-flash"}});
  assert.equal(t.api.aiLaufPaar().model, "deepseek-v4.1-flash", "das Vorgabemodell des Programms zählt");
  assert.equal(t.api.aiLaufPaar().ok, true);

  t = laufCtx({key: "sk-test", paar: {provider: "", model: ""}});
  const setup = t.api.aiLaufVorab([]);
  assert.equal(setup.code, "ai_setup", "eigene Fehlerklasse statt anonymer Startfehler");
  assert.equal(setup.einstellungen, "ki", "der Weg in die Einstellungen hängt an");
  assert.match(setup.message, /^Kein Lauf gestartet\. Es ist keine Verbindung gewählt\./);
  assert.match(setup.message, /Verbindung mit Modell/, "Klartext statt Fachwort");
  assert.doesNotMatch(setup.message, /wirksames Paar|Fähigkeit/, "kein Fachwort aus der Innensicht");

  t = laufCtx({key: "sk-test", paar: {provider: "openhands", model: ""}});
  assert.match(t.api.aiLaufVorab([]).message, /Zur Verbindung „openhands“ ist kein Modell eingetragen/);

  /* Fehlt das Paar nur für OpenHands, bleibt die nächste Position offen (#1822). */
  const ohRow = {id: "openhands", name: "OpenHands", type: "openhands"};
  const openaiRow = {id: "openai", name: "OpenAI", type: "openai"};
  assert.match(t.api.aiLaufPaarFehler(ohRow), /Für OpenHands fehlt noch die Verbindung mit Modell/);
  assert.equal(t.api.aiLaufPaarFehler(openaiRow), "", "eine andere Art braucht das Paar nicht");
  assert.equal(t.api.aiLaufVorab([ohRow]).code, "ai_setup", "nur OpenHands übrig: kein Start");
  assert.equal(t.api.aiLaufVorab([ohRow, openaiRow]), null, "eine andere Position darf übernehmen");

  /* Vor dem Start: mit Paar startet OpenHands, ohne Paar geht nichts hinaus. */
  t = laufCtx({key: "sk-test"});
  t.P.ai.use("openhands");
  assert.equal(await t.P.ai.start("Analysiere."), "conv-1", "mit Paar startet OpenHands");
  assert.equal(t.calls.starts, 1);
  t = laufCtx({key: "sk-test", paar: {provider: "", model: ""}});
  t.P.ai.use("openhands");
  await assert.rejects(() => t.P.ai.start("Analysiere."), e => e.code === "ai_setup" && /Einstellungen › KI/.test(e.message));
  assert.equal(t.calls.starts, 0, "kein Start ohne Verbindung und Modell");
  console.log("✓ Paar-Prüfung (#1822): Klartext vor dem Start, Vorgabemodell, nächste Position bleibt offen");
}

/* ---------- 3. Tabellen im Lektoratsbericht (#1817, Q510) ---------- */
function darstellungCtx() {
  const ctx = {window: {}, console, GW_PORTS: {}, document: {getElementById: () => null, addEventListener() {}},
    localStorage: {getItem: () => null, setItem() {}}};
  vm.createContext(ctx);
  vm.runInContext([readShared("s01-kern.js"), readShared("s06-darstellung.js")].join("\n") + "\nthis.X = {mdDoc};", ctx);
  return ctx;
}

function tabellenFall() {
  const ctx = darstellungCtx(), md = (t, o) => ctx.X.mdDoc(t, o);
  const TAB = ["## Befund", "", "| Stelle | Befund | Schwere |", "|:---|---:|:---:|",
    "| **1.1** | Der Absatz springt. | hoch |", "| 1.2 | Zelle mit `code` und *kursiv* |  |",
    "| 1.3 | Ein `\\|` bleibt Text | gering |", "| 1.4 | <b>fett</b> bleibt Text | – |", "",
    "Nach der Tabelle geht der Text weiter."].join("\n");
  const html = md(TAB, {report: true});
  assert.match(html, /<div class="md-tab"><table><thead><tr>/, "die Tabelle steht in einem eigenen Rahmen");
  assert.match(html, /<th style="text-align:left">Stelle<\/th>/, "Kopfzeile als th");
  assert.match(html, /<th style="text-align:right">Befund<\/th>/, "rechtsbündige Spalte aus der Trennzeile");
  assert.match(html, /<th style="text-align:center">Schwere<\/th>/, "mittige Spalte");
  assert.match(html, /<td style="text-align:left"><b>1\.1<\/b><\/td>/, "Fettdruck in der Zelle bleibt");
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<i>kursiv<\/i>/);
  assert.match(html, /<td style="text-align:center"><\/td>/, "leere Zelle behält die Ausrichtung");
  assert.match(html, /Ein <code>\|<\/code> bleibt Text/, "maskiertes \\| wird ein Strich");
  assert.match(html, /<td style="text-align:right">&lt;b&gt;fett&lt;\/b&gt; bleibt Text<\/td>/, "HTML in einer Zelle bleibt Text");
  assert.doesNotMatch(html, /<p><code>\|/, "keine Rohtext-Zeile mehr für Tabellen");
  assert.match(html, /<p>Nach der Tabelle geht der Text weiter\.<\/p>/, "Text nach der Tabelle ist wieder Absatz");

  assert.match(md("Ein Satz\n| nur eine Zeile\nEnde"), /<p><code>\| nur eine Zeile<\/code><\/p>/, "ohne Trennzeile keine Tabelle");

  const bericht = md(["Erste Zeile mit [Quelle](https://example.org/a).", "Zweite Zeile mit [unverschlüsselt](http://example.org/b).",
    "", "- Punkt eins", "  - Unterpunkt", "- Punkt zwei"].join("\n"), {report: true});
  assert.match(bericht, /<a class="link" href="https:\/\/example\.org\/a" target="_blank" rel="noopener">Quelle<\/a>/, "https wird verlinkt");
  assert.match(bericht, /\[unverschlüsselt\]\(http:\/\/example\.org\/b\)/, "http bleibt Text");
  assert.match(bericht, /<p>Erste Zeile[^]*<br>Zweite Zeile/, "Zeilenumbruch trennt Absätze nicht");
  assert.match(bericht, /<ul><li>Punkt eins<ul><li>Unterpunkt<\/li><\/ul><\/li><li>Punkt zwei<\/li><\/ul>/, "eingerückter Punkt eine Ebene tiefer");

  const buch = md("Erste Zeile mit [Quelle](https://example.org/a).\nZweite Zeile.\n\n- Punkt eins\n  - Unterpunkt");
  assert.doesNotMatch(buch, /<a /, "im Buchtext wird nichts verlinkt");
  assert.match(buch, /<p>Erste Zeile mit \[Quelle\]\(https:\/\/example\.org\/a\)\.<\/p><p>Zweite Zeile\.<\/p>/, "Buchtext je Zeile ein Absatz");
  assert.match(buch, /<ul><li>Punkt eins<\/li><li>Unterpunkt<\/li><\/ul>/, "Buchtext-Liste wie bisher auf einer Ebene");

  /* Leseansicht: Zellenstriche zählen beim Markieren nicht mit (#1817). */
  vm.runInContext(readWeb("lesen-web.js") + "\nthis.L = {lesenPlain};", ctx);
  assert.equal(ctx.L.lesenPlain("| 1.2 | Zweiter Befund. |"), "1.2 Zweiter Befund.", "Zellenstriche zählen beim Markieren nicht mit");

  const css = fs.readFileSync(path.join(SHARED, "app.css"), "utf8");
  assert.match(css, /\.md-tab\{overflow-x:auto/, "die Tabelle läuft am Handy für sich waagrecht");
  assert.match(css, /\.md-tab table\{[^}]*width:max-content;min-width:100%/, "volle Kartenbreite");
  assert.match(css, /\.report p,\.report li\{max-width:76ch\}/, "Fließtext bleibt begrenzt");
  console.log("✓ Tabellen (#1817): echte Tabelle mit Ausrichtung, Maskierung und Text; Buchtext unverändert");
}

/* ---------- 4. Akkordeon „Prüfungen“ (#1818, Q511) ---------- */
function pruefungenCtx() {
  const kapitel = [
    {id: "k1", title: "Ankunft", sections: [{id: "s11", path: "chapters/01/sections/01.md"}, {id: "s12", path: "chapters/01/sections/02.md"}]},
    {id: "k2", title: "Sturm", sections: [{id: "s21", path: "chapters/02/sections/01.md"}]}];
  const alle = kapitel.flatMap(c => c.sections.map(s => ({c, s})));
  const ctx = {
    GW_PORTS: {}, console, esc: s => String(s), document: {getElementById: () => null, addEventListener() {}},
    S: {view: "project", checkScope: "book", checks: [], struct: kapitel, book: {}},
    chapters: () => kapitel, allSecs: () => alle, bookSeries: () => null,
    deDate: s => s, localize: d => d, queueJobs: async () => ({jobs: []}), nowIso: () => "2026-01-01T00:00:00Z", yq: s => JSON.stringify(s),
    busy() {}, show: async () => {}
  };
  vm.createContext(ctx);
  vm.runInContext([readShared("s01-kern.js"), readShared("s04-pruefprotokoll.js"), readShared("s06-darstellung.js"),
    "\nthis.api = {checksCard, chkScopesKapitel, chkZurueck, chkUnit};"].join("\n"), ctx);
  return ctx;
}

async function akkordeonFall() {
  const ctx = pruefungenCtx(), api = ctx.api;
  assert.deepEqual(Array.from(api.chkScopesKapitel("k1"), s => s.id), ["k1", "s11", "s12"], "Kapitel mit seinen Abschnitten");
  assert.deepEqual(Array.from(api.chkScopesKapitel("gibtsnicht"), s => s.id), ["book"], "unbekanntes Kapitel fällt aufs Buch zurück");

  const kapHtml = await api.checksCard({scope: "k1", scopes: api.chkScopesKapitel("k1"), local: true, id: "gw-chk-chapter-card"});
  assert.match(kapHtml, /id="gw-chk-chapter-card"/, "eigene Kennung der Kapitelkarte");
  assert.match(kapHtml, /<select id="chk-scope"[^>]*data-chk-local="1"/, "Auswahl wechselt nur diese Karte");
  assert.match(kapHtml, /<option value="k1" selected>Kapitel 1<\/option>/, "Bereich ist dieses Kapitel");
  assert.match(kapHtml, /<option value="s12">Abschnitt 1\.2<\/option>/, "die Abschnitte stehen zur Auswahl");
  assert.doesNotMatch(kapHtml, /<option value="k2"/, "fremde Kapitel stehen nicht zur Auswahl");
  assert.equal(vm.runInContext("S.checkScope", ctx), "book", "die Kapitelkarte lässt den Bereich der Buchansicht stehen");

  const secHtml = await api.checksCard({scope: "s12", scopes: [{id: "s12", label: "Abschnitt 1.2"}], fixed: true, id: "gw-chk-section-card"});
  assert.doesNotMatch(secHtml, /<select/, "im Abschnitt entfällt die Auswahl");
  assert.match(secHtml, /id="chk-scope-fixed"[^>]*>Abschnitt 1\.2</, "der Bereich steht als Text");
  assert.match(secHtml, /<tr id="chk-row-language"/, "dieselben Prüfungen wie in der Buchansicht");
  assert.equal(vm.runInContext("S.checkScope", ctx), "book", "die Abschnittskarte lässt den Bereich der Buchansicht stehen");

  const buchHtml = await api.checksCard();
  assert.match(buchHtml, /id="gw-chk-card"/, "die Buchkarte behält ihre Kennung");
  assert.match(buchHtml, /<select id="chk-scope"[^>]*>/, "Auswahl im Buch");
  assert.doesNotMatch(buchHtml, /data-chk-local/, "die Buchauswahl wechselt die Ansicht wie bisher");

  const setS = code => vm.runInContext(code, ctx);
  setS('S.view = "chapter"; S.chap = 0;');
  assert.deepEqual(Array.from(api.chkZurueck()), ["chapter", 0], "Kapitel bleibt Kapitel");
  setS('S.view = "section"; S.sec = {id:"s12"};');
  assert.deepEqual(Array.from(api.chkZurueck()), ["section", "s12"], "Abschnitt bleibt Abschnitt");
  setS('S.view = "project"; S.sec = null;');
  assert.equal(api.chkZurueck(), null, "aus dem Buch wie bisher");

  /* Ein Akkordeon für alle drei Ansichten; auf/zu getrennt je Bereich (#1818). */
  const makeEl = () => ({children: [], className: "", id: "", open: false, handlers: {},
    appendChild(c) { this.children.push(c); return c; }, addEventListener(t, f) { this.handlers[t] = f; }, setAttribute() {}});
  const mem = new Map();
  const dctx = {GW_PORTS: {}, S: {}, esc: String, console, store: {get: k => mem.has(k) ? mem.get(k) : "", set: (k, v) => mem.set(k, v)},
    document: {createElement: () => makeEl()}};
  vm.createContext(dctx);
  vm.runInContext([readWeb("spaltengeruest-web.js"), readWeb("abschnitt-breit-web.js"),
    "\nthis.api = {bookChecksAcc, pruefungenEinsetzen, abschnittChecksApply};"].join("\n"), dctx);
  const card = {tag: "card"};
  const kapAcc = dctx.api.bookChecksAcc(card, {key: "gw.chapter.checks", className: "gw-chk-acc", id: "gw-chk-chapter-card"});
  assert.equal(kapAcc.id, "gw-chk-chapter-card", "das Akkordeon trägt die Kennung der Kapitelkarte");
  assert.equal(kapAcc.open, false, "beim ersten Mal zugeklappt");
  kapAcc.open = true; kapAcc.handlers.toggle();
  assert.equal(mem.get("gw.chapter.checks"), "1", "offen wird je Kapitel gemerkt");
  const secAcc = dctx.api.bookChecksAcc(card, {key: "gw.section.checks"});
  assert.equal(secAcc.open, false, "der Abschnitt merkt getrennt");
  mem.set("gw.section.checks", "1");
  assert.equal(dctx.api.bookChecksAcc(card, {key: "gw.section.checks"}).open, true, "der Abschnitt öffnet nach dem Merken");

  const platz = [];
  const ziel = {after: () => platz.push("danach"), before: () => platz.push("davor")};
  const box = {insertBefore: () => platz.push("anfang")};
  dctx.api.pruefungenEinsetzen(box, {}, ziel, false);
  assert.deepEqual(platz, ["danach"], "Kapitel: unter dem Kopf");
  platz.length = 0; dctx.api.pruefungenEinsetzen(box, {}, ziel, true);
  assert.deepEqual(platz, ["davor"], "Abschnitt: vor dem Text");
  platz.length = 0; dctx.api.pruefungenEinsetzen(box, {}, null, true);
  assert.deepEqual(platz, ["anfang"], "ohne Ziel an den Anfang der Karte");

  /* Ohne Prüf-Karte bricht die Ansicht nicht, und ohne Bereich setzt sie nichts ein. */
  assert.equal(dctx.api.abschnittChecksApply({querySelector: () => null}), false, "ohne Abschnittskarte kein Einsatz");
  const leer = {querySelector: () => ({dataset: {}, querySelector: () => null})};
  assert.equal(dctx.api.abschnittChecksApply(leer), false, "ohne Prüf-Karte kein Einsatz");
  console.log("✓ Akkordeon (#1818): eine Karte, Bereich und auf/zu getrennt, Einbau unter dem Kopf bzw. vor dem Text");
}

/* ---------- 5. Repository-Liste beim Abmelden (#1816, Q512) ---------- */
function kontenCtx(over) {
  over = over || {};
  const mem = new Map(Object.entries(over.store || {}));
  const ctx = {store: {get: k => mem.has(k) ? mem.get(k) : null, set: (k, v) => { mem.set(k, v); }}, TOKEN_KEY: "gw.token",
    LAST_HDR: {expires: "2026-12-31 10:00:00 UTC"},
    S: {files: new Map(), owner: "o", repo: "r", login: "", role: null, lib: {books: []}, book: null, view: "library", idx: null},
    esc: String, $: () => null, deDate: x => x, errText: e => e.message, crumbs() {}, msgBox: () => "", confirm: () => true,
    show: () => Promise.resolve(), loadRepo: async () => {}, clearWebAccount() {}, OB: {all: async () => []},
    NET: {online: true, github: false}, netProbe: async () => false, obRender() {},
    GW_PORTS: {git: {clearAccount() {}}}, document: {addEventListener() {}}, window: {scrollTo() {}, addEventListener() {}},
    JSON, Number, String, Promise, Map, Object, Array, Date, RegExp, Set, console};
  ctx.token = () => ctx.store.get("gw.token") || "";
  vm.createContext(ctx);
  vm.runInContext(readWeb("snap-web.js") + "\n" + readWeb("konten-web.js")
    + "\nthis.api = {accRead, accRemember, accRemove, accActiveId, accRepos, accRememberRepo, SB};", ctx);
  return {ctx, mem, api: ctx.api};
}

async function repoListeFall() {
  const A = {login: "ploeffler", user_id: 11}, B = {login: "chillyconcane", user_id: 22};
  const r = kontenCtx({store: {"gw.token": "tokA"}});
  r.api.accRemember("tokA", A);
  r.api.accRememberRepo("o/buch", "");
  await r.api.SB.put("o/buch", "main", "a.md", {text: "gelesen"});
  await r.api.accRemove(11, {keepRepos: true});   // Weg des Abmeldens (boot-web.js, sitzungsschutz-web.js)
  assert.equal(r.mem.get("gw.token"), "", "Token ist nach dem Abmelden weg");
  assert.equal(r.api.accRead().length, 0, "Konto ist abgemeldet");
  assert.equal((await r.api.SB.all()).length, 0, "Offline-Bestand ist nach dem Abmelden weg");
  assert.match(r.mem.get("gw.repos.11") || "", /o\/buch/, "die Namen der bekannten Repositories bleiben");
  assert.equal(r.api.accRepos().length, 0, "abgemeldet ist die Liste nicht sichtbar");

  r.mem.set("gw.token", "tokB"); r.api.accRemember("tokB", B);
  assert.equal(r.api.accRepos().length, 0, "ein anderes Konto sieht die Liste nicht");
  r.mem.set("gw.token", "tokA"); r.api.accRemember("tokA", A);
  assert.equal(r.api.accRepos()[0].repo, "o/buch", "nach der Anmeldung mit demselben Konto ist die Liste wieder da");
  await r.api.accRemove(11);
  assert.equal(r.mem.get("gw.repos.11"), "", "„Entfernen“ in der Kontenliste löscht die Namen");

  /* Die Texte nennen nicht mehr den gelöschten Repository-Verlauf (Doku zieht beim Release nach). */
  for (const f of ["boot-web.js", "sitzungsschutz-web.js", "konten-web.js"]) {
    const src = readWeb(f);
    assert.doesNotMatch(src, /Repository-Verlauf/, `${f} nennt keinen gelöschten Repository-Verlauf mehr`);
  }
  assert.match(readWeb("boot-web.js"), /Namen der bekannten Repositories bleiben gespeichert/, "die Rückfrage sagt, was bleibt");
  assert.match(readWeb("sitzungsschutz-web.js"), /Namen der bekannten Repositories bleiben gespeichert/, "die Sitzungserklärung sagt, was bleibt");
  console.log("✓ Repo-Liste (#1816): Abmelden behält die Namen, anderes Konto sieht sie nicht, „Entfernen“ löscht");
}

/* ---------- 6. Übernehmen mit Bemerkung (#1030, Q513) ---------- */
function bemerkungFall() {
  const ctx = {console};
  vm.createContext(ctx);
  vm.runInContext(readShared("s15-ki-laeufe.js") + "\nthis.mb = mergeNoteBody;", ctx);
  const written = ctx.mb({text: "Übergänge geändert.\nBitte im Chat prüfen.", tags: ["text", "pruefen"]});
  const expected = "<!-- gw-merge-note -->\n**Bemerkung zur Übernahme**\n\n**Schlagwörter:** Text geändert · Bitte prüfen\n\n"
    + "**Bemerkung:**\n\n> Übergänge geändert.\n> Bitte im Chat prüfen.\n";
  assert.equal(written, expected, "die Web-App schreibt das vereinbarte Format");
  assert.equal(ctx.mb({text: "a\n\nb"}), "<!-- gw-merge-note -->\n**Bemerkung zur Übernahme**\n\n**Bemerkung:**\n\n> a\n>\n> b\n", "Leerzeilen bleiben als Zitat");
  assert.equal(ctx.mb({text: "   ", tags: []}), "", "ohne Bemerkung und Schlagwörter kein Kommentar");

  /* Der Leser (Python) versteht genau diesen Text; beide Seiten laufen echt. */
  const code = [
    "import sys, json",
    "sys.path.insert(0, '.')",
    "import merge_notes as mn",
    "body = json.loads(sys.stdin.read()) if False else None",
    "print(json.dumps(mn.parse_note(" + JSON.stringify(written) + "), ensure_ascii=False))"
  ].join("\n");
  const parsed = pythonJson(code);
  assert.deepEqual(parsed, {tags: ["Text geändert", "Bitte prüfen"], note: "Übergänge geändert.\nBitte im Chat prüfen."},
    "der Leser findet Schlagwörter und Bemerkung wieder");
  const onlyTags = pythonJson([
    "import sys, json", "sys.path.insert(0, '.')", "import merge_notes as mn",
    "print(json.dumps(mn.parse_note('<!-- gw-merge-note -->\\n**Bemerkung zur Übernahme**\\n\\n**Schlagwörter:** Bitte prüfen\\n'), ensure_ascii=False))"
  ].join("\n"));
  assert.deepEqual(onlyTags, {tags: ["Bitte prüfen"], note: ""}, "nur Schlagwörter bleibt lesbar");
  console.log("✓ Übernehmen mit Bemerkung (#1030): Schreiber und Leser halten dasselbe Format, nur Bemerkung/Schlagwörter/leer");
}

/* ---------- 7. Commit-Zeilen KI/KI-Art (#1828, Q514) ---------- */
function kennzeichnungCtx() {
  const pushed = [];
  const ctx = {
    S: {book: {branch: "buch/a", work_branch: "ghostwriter/buch/a"}, sec: {id: "sec-1"}, files: new Map()},
    esc: String, console, needWrite() {}, MDL: {pipe: {m: {id: "qwen35-08b"}}},
    GW_PORTS: {git: {pushFiles: async (work, files, message, action) => pushed.push({work, files, message, action}),
      createPR: async () => { throw {message: "kein PR im Test"}; }}},
    workOf: b => b.work_branch || "ghostwriter/" + b.branch, openPR: async () => null, prCommits: async () => {},
    loadBookData: async () => {}, errText: e => (e && e.message) || String(e)
  };
  vm.createContext(ctx);
  vm.runInContext(readShared("s09-schreiben.js") + "\nthis.api = {kiWert, kiZeilen, kiAusFormulierung, kiFuerAbschnitt, commit};", ctx);
  return {ctx, pushed, api: ctx.api};
}

async function kennzeichnungFall() {
  const t = kennzeichnungCtx();
  assert.equal(t.api.kiWert("Qwen3.5 0.8B"), "qwen3.5-0.8b", "Modellname wird klein und lesbar");
  assert.equal(t.api.kiWert(""), "unbekannt", "ohne Modell nicht raten");
  assert.equal(t.api.kiZeilen({model: "keine"}), "\n\nKI: keine", "Handänderung ohne KI-Art");
  assert.equal(t.api.kiZeilen({model: "lokal-qwen35-08b", art: "sprache"}), "\n\nKI: lokal-qwen35-08b\nKI-Art: sprache");

  await t.api.commit([{path: "a.md", content: "x"}], "Abschnitt 1.1 gespeichert",
    {action: "section.update", ki: {model: "lokal-qwen35-08b", art: "sprache"}});
  assert.equal(t.pushed[0].message, "Abschnitt 1.1 gespeichert\n\nKI: lokal-qwen35-08b\nKI-Art: sprache",
    "der Commit trägt beide Zeilen");

  const sprache = t.api.kiAusFormulierung("umformulieren", "Neuer Absatz.");
  assert.deepEqual({m: sprache.model, a: sprache.art, s: sprache.section}, {m: "lokal-qwen35-08b", a: "sprache", s: "sec-1"},
    "Umformulieren ist eine Sprachänderung mit dem Modell des Laufs");
  assert.equal(t.api.kiAusFormulierung("rechtschreibung", "x").art, "korrektur", "Rechtschreibung ist eine Korrektur");

  t.ctx.FRME = {uebernommen: {section: "sec-1", text: "mit KI", model: "lokal-qwen35-08b", art: "sprache"}};
  assert.deepEqual({m: t.api.kiFuerAbschnitt("sec-1", "Absatz mit KI.").model, a: t.api.kiFuerAbschnitt("sec-1", "Absatz mit KI.").art},
    {m: "lokal-qwen35-08b", a: "sprache"}, "die Marke der Formulierungshilfe gilt für den nächsten Commit");
  assert.equal(t.api.kiFuerAbschnitt("sec-1", "ganz anderer Text").model, "keine", "nicht mehr vorhandener Text gilt nicht");
  assert.equal(t.api.kiFuerAbschnitt("sec-2", "Absatz mit KI.").model, "keine", "andere Stelle gilt nicht");
  console.log("✓ Commit-Zeilen (#1828): Modell aus dem Lauf, KI: keine ohne KI, Art korrekt, Marke nur einmal");
}

/* ---------- 8. Handlungsbedarf der Projektübersicht (#1035 Stufe 1, Q515) ---------- */
function projektCtx() {
  const c1 = {id: "c1", title: "Kapitel 1", status: "writing", sections: [
    {id: "s1", path: "chapters/c1/s1.md", title: "Anfang", status: "writing"},
    {id: "s2", path: "chapters/c1/s2.md", title: "Ende", status: "writing"}]};
  const texts = {"chapters/c1/s1.md": "---\nstatus: writing\n---\n\n# Anfang\n\nText eins.",
    "chapters/c1/s2.md": "---\nstatus: writing\n---\n\n# Ende\n\nText zwei."};
  const ctx = {
    S: {cfg: {project: {title: "Buch", title_short: "Buch"}, structure: {chapters: [c1]}}, idx: {project: {}}, lib: {books: []},
      book: {title: "Buch", progress: null}, checks: [], readRef: "buch/x", pr: null},
    chapters: () => [c1], allSecs: () => c1.sections.map(s => ({c: c1, s})),
    cached: p => ({text: texts[p], dg: p.endsWith("s1.md") ? "a" : "b"}),
    getFile: async p => { if (p === "story/chronology.yml") return {text: "entries: []"}; throw {message: "nicht im Test"}; },
    loadSecFiles: async () => {}, front: () => ({status: "writing"}), msOf: t => String(t || ""),
    words: t => String(t || "").trim().split(/\s+/).filter(Boolean).length,
    staleMarks: () => ["", ""], staleOf: () => null, staleHint: () => "", fmtNum: n => String(n), charItems: () => [],
    window: {jsyaml: {load: () => ({entries: []})}}, console, Date, JSON, Array, Set, Object, String, Number, Math, Promise,
    plural: (n, one, many) => `${n} ${n === 1 ? one : many}`,
    rankOf: (e, i) => String(e.date || "") + "|" + String(e.time || "").padEnd(5, " ") + "|" + String(i).padStart(12, "0")
  };
  vm.createContext(ctx);
  vm.runInContext(readShared("s01-kern.js").split("const S = ")[0] + "\n" + readShared("s04-pruefprotokoll.js") + "\n"
    + readShared("s05-daten-vorlagen.js") + "\nthis.X = {projectData, openNotes, bookStale, chapterNeedParts, todoItems};", ctx);
  return ctx;
}

async function handlungsbedarfFall() {
  const ctx = projektCtx(), X = ctx.X;
  const entry = (id, kind, result, date, extra) => Object.assign({id, kind, result, date, scope: ["c1"], digests: {s1: "a", s2: "b"}}, extra || {});
  ctx.S.checks = [
    entry("pr-1", "language", "failed", "2026-12-01"),
    entry("pr-2", "structure", "passed", "2026-12-02", {digests: {s1: "alt", s2: "b"}}),
    entry("pr-3", "proofreading", "passed_with_notes", "2026-12-03", {notes: 3, report: "editorial/lektorat.md"})];
  assert.equal(X.openNotes(["s1", "s2"]), 3, "offene Hinweise aus dem neuesten Eintrag je Art");
  assert.deepEqual(Array.from(X.chapterNeedParts([{CK_KIND: "language", CK_RESULT: "failed", CK_LABEL: "Sprache", CK_STATE: "current"}], 3)),
    ["Sprache nicht bestanden", "3 offene Hinweise"]);

  let d = await X.projectData(), row = d.CHAPTERS[0];
  assert.equal(row.CHAPTER_NOTES, 3, "die Zahl der offenen Hinweise steht an der Zeile");
  assert.equal(row.CHAPTER_NOTES_TEXT, "3 offene Hinweise");
  assert.match(row.CHAPTER_CHECK_DETAILS, /Sprache nicht bestanden/);
  assert.match(row.CHAPTER_CHECK_DETAILS, /Struktur: Text seit der Prüfung geändert, neu prüfen/);
  assert.ok(d.TODO.some(t => /^Kapitel 1: .*Sprache nicht bestanden/.test(t.TODO_TEXT)), "TODO nennt das Kapitel");
  assert.ok(d.TODO.some(t => t.TODO_ACTION === "view.chapter" && t.TODO_ARGS === '{"chapter_id":"c1"}'), "TODO öffnet das Kapitel");
  assert.ok(d.TODO.some(t => t.TODO_ACTION2 === "view.notes_review"), "TODO bietet die Hinweisdurchsicht an");

  ctx.S.checks = [
    entry("pr-1", "language", "passed_with_notes", "2026-12-01", {notes: 2, report: "editorial/lektorat.md"}),
    entry("pr-2", "structure", "passed_with_notes", "2026-12-02", {notes: 2, report: "editorial/lektorat.md"})];
  assert.equal(X.openNotes(["s1", "s2"]), 2, "derselbe Bericht zählt nur einmal");

  ctx.S.checks = [entry("pr-1", "language", "passed", "2026-12-01")];
  d = await X.projectData(); row = d.CHAPTERS[0];
  assert.equal(row.CHAPTER_NOTES, "", "ohne `notes` keine erfundene Zahl");
  assert.ok(!d.TODO || d.TODO.every(t => t.TODO_ACTION2 === ""), "ohne Hinweise kein Durchsicht-Knopf");

  ctx.S.checks = [Object.assign(entry("pr-9", "quality_correction", "passed", "2026-12-04", {scope: ["book"], digests: {s1: "alt", s2: "b"}}))];
  assert.deepEqual(Array.from(X.bookStale(), b => b.label), ["Qualität"]);
  d = await X.projectData();
  assert.match(d.TODO[0].TODO_TEXT, /^Buch neu prüfen \(Qualität\)$/, "buchweiter Bedarf steht zuerst");
  assert.equal(d.TODO[0].TODO_ACTION, "", "buchweiter Eintrag öffnet kein Kapitel");
  console.log("✓ Handlungsbedarf (#1035 Stufe 1): offene Hinweise, geänderter Text, Buch neu prüfen; keine erfundene Zahl");
}

/* ---------- 9. Bildmodell (#1363, Q516) ---------- */
function bildmodellFall() {
  const r = pythonJson([
    "import sys, json, datetime, yaml",
    "sys.path.insert(0, '.')",
    "import model_defaults as md, colorize",
    "providers = yaml.safe_load(open('../providers.yml', encoding='utf-8'))",
    "image = providers['model_defaults']['google']['image']",
    "print(json.dumps({",
    "  'default': md.default_model('google', 'image', 'x'),",
    "  'colorize': colorize.DEFAULT_MODEL,",
    "  'entry': image,",
    "  'retire': [x for x in md.retirement_lines(datetime.date(2026, 12, 20)) if '(google,' in x]",
    "}, ensure_ascii=False))"
  ].join("\n"));
  assert.equal(r.default, "gemini-3.1-flash-lite-image", "die Vorgabe aus providers.yml ist das neue Bildmodell");
  assert.equal(r.colorize, "gemini-3.1-flash-lite-image", "der Bilderdienst nutzt dasselbe Modell");
  assert.equal(r.entry.model, "gemini-3.1-flash-lite-image");
  assert.equal(r.entry.checked_at, "2026-12-23", "Stand der Prüfung ist eingetragen");
  assert.equal("retire_at" in r.entry, false, "keine Abschaltung mehr am neuen Modell");
  assert.deepEqual(r.retire, [], "keine Google-Abschaltungswarnung mehr");

  const service = fs.readFileSync(path.join(SCRIPTS, "image_service.py"), "utf8");
  assert.match(service, /default_model\(service_id, 'image', 'gemini-3\.1-flash-lite-image'/,
    "der Bilddienst fällt nicht auf das abgekündigte Modell zurück");
  console.log("✓ Bildmodell (#1363): providers.yml, Bilderdienst und Farbdienst nennen gemini-3.1-flash-lite-image");
}

(async () => {
  uebersichtFall();
  await paarFall();
  tabellenFall();
  await akkordeonFall();
  await repoListeFall();
  bemerkungFall();
  await kennzeichnungFall();
  await handlungsbedarfFall();
  bildmodellFall();
  console.log("✓ Integrationsprüfung 1.9.28: alle Fälle grün");
})().catch(e => { console.error(e); process.exit(1); });
