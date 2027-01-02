// Integrationsprüfung 1.9.31 (Q554, Muster Q543/#1884): die Pakete der Welle in einem Durchlauf –
// Text-Markierer mit KI-Auftrag im Editor (#1872, Q547), Hinweis-Ablauf aus der tatsächlichen Änderung samt
// Prüfprotokoll (#1035, Q548), Bilder und Material in der Web-App (#1873 A, Q549), Gegenlesen, Karte und
// Auflage (#1873 B, Q550), Varianten, Sammelband und Kapitel-Formulare (#1873 C, Q551), Gesprächsansicht als
// Widget (#431, Q552) und Serienwissen als wählbare Quelle (#1624, Q553).
// Die Fälle laufen gegen die echten Module; Netz, DOM und Git sind nur Attrappen. Ein Buch trägt alle Fälle:
// was ein Paket schreibt, liest das nächste. Kein Modellaufruf, kein Anbieterschlüssel, kein Echtlauf.
// Aufruf: node tests/release-1931-integration.test.cjs
//
// Blockiert und deshalb hier nur benannt: die Handprobe mit einem echten Schlüssel (macht Peter), die Vorlagen
// selbst (liegen in ploeffler/ghostwriter-ui), die Action `checkin.yml` im echten Lauf und Prüfungen über das
// ganze Buch (#1160).
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gw1931-"));
  const file = path.join(dir, "pruefung.py");
  fs.writeFileSync(file, code, "utf8");
  const r = spawnSync(PYTHON, [file], {encoding: "utf8", env: ENV, cwd: SCRIPTS});
  fs.rmSync(dir, {recursive: true, force: true});
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return JSON.parse(r.stdout.trim().split("\n").pop());
}

/* ---------- Ein Buch für alle Fälle: Dateien, Commits, Änderungspakete ---------- */
const MANUSKRIPT = "Der Hafen lag still, und der Nebel hing über dem Wasser. Sie ging an Bord und blieb an Deck stehen.";
const SEC1 = "---\nid: sec-1\nnumber: \"1.1\"\ntitle: Hafen\nstatus: draft\napprovals:\n  writing: true\n  section: false\n---\n\n# 1.1 Hafen\n\n## Ziel des Abschnitts\n\nOffen.\n\n## Kurzbeschreibung\n\nOffen.\n\n## Manuskript\n\n" + MANUSKRIPT + "\n";
const README1 = "# Kapitel 1 – Ankunft\n\n## Kurzbeschreibung\n\nAlte Kurz.\n\n## Ziel des Kapitels\n\nAltes Ziel.\n\n## Abschnitte\n\n| Nummer | Abschnitt | Status |\n|---|---|---|\n| 1.1 | Hafen | `draft` |\n\n## Kapitelstatus\n\n`in_progress`\n";
const GY = "project:\n  title: Testbuch\n  title_short: Testbuch\n  current_edition: 2\nstructure:\n  chapters:\n    - id: ch-1\n      title: Ankunft\n      path: chapters/01\n      status: in_progress\n      sections:\n        - id: sec-1\n          title: Hafen\n          path: chapters/01/sections/01.md\n";
const CHAPTERS = [{id: "ch-1", title: "Ankunft", path: "chapters/01", status: "in_progress",
  sections: [{id: "sec-1", title: "Hafen", path: "chapters/01/sections/01.md", status: "draft"}]}];
const CHECKOUTS = "checkouts:\n- id: GW-7F3A\n  status: ausgecheckt\n  bereich:\n    chapters:\n    - ch-1\n  gegenleser: Anna\n  ausgecheckt_von: anna\n  zeit: '2026-12-01T10:00:00+01:00'\n  frist: '2026-12-05'\n  commit: abc123\n  abschnitte:\n    sec-1: aa\n";
const PLACES = "places:\n  - id: pl-1\n    name: Wien\n    lat: 48.2089\n    lon: 16.3725\n    chapters: [ch-1]\n  - id: pl-2\n    name: Irgendwo\n";
const OMNIBUS = "title: Die Reihe – Sammelband\nstatus: draft\nvolumes:\n  - branch: buch/a\ncurrent_edition: 0\n";

function buch() {
  const files = new Map(Object.entries({
    "ghostwriter.yml": GY,
    "chapters/01/README.md": README1,
    "chapters/01/sections/01.md": SEC1,
    "checkouts.yml": CHECKOUTS,
    "story/places.yml": PLACES,
    "editorial/checks.yml": "checks: []\n",
    "series/ser-a/omnibus.yml": OMNIBUS
  }));
  const calls = [];
  const b = {
    files, calls,
    text: p => (files.has(p) ? files.get(p) : null),
    /* Git wie im Programm: Datei lesen, Ordner listen, in einem Commit schreiben. */
    getFile: async p => { if (!files.has(p)) throw {status: 404, code: "http_404", message: "Not Found: " + p}; return {text: files.get(p), sha: "sha-" + p}; },
    /* Wie GitHub: die unmittelbaren Einträge eines Ordners, mit Art. */
    listDir: async d => {
      const out = new Map();
      for (const k of files.keys()) if (k.startsWith(d + "/")) {
        const rest = k.slice(d.length + 1), i = rest.indexOf("/"), name = i < 0 ? rest : rest.slice(0, i);
        out.set(name, {name, path: d + "/" + name, type: i < 0 ? "file" : "dir"});
      }
      return [...out.values()];
    },
    prepareWork: async () => "ghostwriter/buch/a",
    commit: async (list, message, opts) => {
      if (!list.length) return {nothing: true};
      calls.push({kind: "commit", files: list, message, action: opts && opts.action});
      list.forEach(f => files.set(f.path, typeof f.content === "string" ? f.content : "binär"));
      return {pr: {number: 7, url: "u"}};
    },
    dispatch: async (file, ref, inputs) => { calls.push({kind: "dispatch", file, ref, inputs}); }
  };
  return b;
}
/* Ein Kontext mit den gemeinsamen Attrappen; `S` und die Anschlüsse setzt der jeweilige Fall. */
function kontext(o) {
  const ctx = Object.assign({
    console, setTimeout, clearTimeout, Date, JSON, Object, Array, String, Number, Math, Promise, Set, Map, RegExp, Error,
    Uint8Array, TextEncoder, crypto: crypto.webcrypto, btoa: s => Buffer.from(s, "binary").toString("base64"),
    atob: s => Buffer.from(s, "base64").toString("binary"),
    esc: s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c])),
    window: {scrollTo() {}}, document: {addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], body: {classList: {add() {}, remove() {}}}},
    busy() {}, crumbs() {}, msgBox: () => "",
    $: () => ({innerHTML: "", appendChild() {}, firstElementChild: null, querySelector: () => null, querySelectorAll: () => [], classList: {add() {}, remove() {}}, addEventListener() {}}),
    show() {}, savedMsg: t => ({kind: "ok", html: t}),
    failMsg: e => ({kind: "err", html: String((e && e.message) || e)}), errText: e => String((e && e.message) || e),
    pool: async (items, n, fn) => Promise.all(items.map(fn)), needWrite() {}, roleWhy: () => "",
    chapters: () => CHAPTERS, allSecs: () => CHAPTERS.flatMap(c => c.sections.map(s => ({c, s}))),
    nowIso: () => "2026-12-24T09:00:00Z",
    store: {d: {}, get(k) { return this.d[k] == null ? null : this.d[k]; }, set(k, v) { this.d[k] = v; }}
  }, o || {});
  vm.createContext(ctx);
  vm.runInContext(readWeb("vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  return ctx;
}
const laden = (ctx, dateien, api) => vm.runInContext(dateien.map(f => (f.startsWith("../shared/") ? readShared(f.slice("../shared/".length)) : readWeb(f))).join("\n") + "\nthis.api = {" + api + "};", ctx);

/* ---------- 1. Text-Markierer mit KI-Auftrag direkt im Editor (#1872, Q547) ---------- */
const KEY = "sk-attrappe-1931";
const KETTE = ["ai/provider-core-web.js", "ai/executor-web.js", "ai/budget-web.js", "ai/anthropic-web.js",
  "ai/lauf-anschluss-web.js", "einstellungen-web.js"];
const zustimmung = {granted: true, granted_at: "2026-12-24T08:00:00Z"};
const verbindungen = (zugriffe, consent) => ({cloud_consent: consent === false ? {granted: false} : zustimmung, accesses: zugriffe});

async function markiererFall(book) {
  const requests = [];
  const ctx = kontext({
    S: {owner: "o", repo: "r", readRef: "buch/a", login: "peter", book: {branch: "buch/a", title: "Testbuch"}, cfg: {}, sec: {id: "sec-1"}, kiTextJobs: {}},
    GW_PORTS: {}, MK: {"QUELLE PRÜFEN": "quelle"}, MK_LABEL: {quelle: "Quelle prüfen"}, MDL: null,
    getFile: book.getFile, listDir: book.listDir, prepareWork: book.prepareWork, commit: book.commit,
    fetch: async (url, init) => {
      requests.push({url, init, body: init && init.body ? JSON.parse(init.body) : null});
      return {ok: true, status: 200, json: async () => ({id: "msg_1", model: "claude-haiku-5-5", stop_reason: "end_turn",
        content: [{type: "text", text: "Der Hafen lag still; sie ging an Bord."}], usage: {input_tokens: 10, output_tokens: 6}})};
    }
  });
  ctx.store.set("gw.ki.keys", JSON.stringify({ANTHROPIC_API_KEY: KEY}));
  const speicher = {get: ctx.store.get.bind(ctx.store), set: ctx.store.set.bind(ctx.store)};
  ctx.store = speicher;
  vm.runInContext(KETTE.map(f => readWeb(f)).join("\n") + "\nthis.api = {GW_PORTS, SET};", ctx);
  ctx.api.SET.aiLib = verbindungen({anthropic: {enabled: true, position: 1, limit_runs: 5, model: "claude-x"}});
  ctx.api.SET.aiLibFor = "o/r";
  ctx.GW_PORTS.ai = vm.runInContext("aiLaufAnschluss()", ctx);
  vm.runInContext([readShared("s15-ki-laeufe.js"), readWeb("antworten-web.js"), readWeb("formulierung-web.js"), readWeb("markieren-web.js")].join("\n")
    + "\nthis.api = {markKiWeg, markKiRechercheWeg, markKiGrund, markKiZug, markKiPanelHtml, kiTextRemember, kiTextJobsOf, kiTextForget, kiTextStoreKey, MARK_KI};", ctx);
  const m = ctx.api;

  // a) Der Weg ist der direkte Dienst, nicht die Action; „Recherche“ braucht eine Websuche und fällt darum aus.
  assert.equal(m.markKiWeg(), "direkt", "die eingeschaltete Verbindung antwortet direkt");
  assert.equal(m.markKiRechercheWeg(), "keiner", "ein direkter Modellaufruf hat keine Websuche");
  const panel = m.markKiPanelHtml("research", m.MARK_KI.research, {quote: "Der Hafen lag still."}, true, "");
  assert.match(panel, /Über GitHub einreihen/, "der Weg über die Action bleibt sichtbar");
  assert.match(panel, /Markiert: „Der Hafen lag still\.“/, "die markierte Stelle steht im Auftrag");

  // b) Umformulieren läuft über die echte Kette bis zum nachgebildeten HTTP-Aufruf; geschrieben wird nichts.
  const vorher = [...book.files.keys()].length;
  const r = await m.markKiZug("Formuliere um: Der Hafen lag still. Sie ging an Bord.", {art: "rewrite"});
  assert.equal(r.weg, "direkt");
  assert.equal(r.text, "Der Hafen lag still; sie ging an Bord.", "der Vorschlag kommt an der Markierung an");
  assert.equal(requests.length, 1, "genau ein Aufruf");
  assert.equal(requests[0].body.model, "claude-x", "das Modell kommt aus der Verbindung");
  assert.match(String(requests[0].body.messages.at(-1).content), /Formuliere um: Der Hafen lag still/);
  assert.equal(book.calls.filter(c => c.kind === "commit").length, 0, "ein Vorschlag schreibt nichts ins Buch");
  assert.equal([...book.files.keys()].length, vorher);

  // c) Der Auftrag überlebt das Neuladen: derselbe Speicher, dieselbe Stelle.
  m.kiTextRemember({name: "kt-1", kind: "rewrite", section: "sec-1", at: "2026-12-24T09:10:00Z"});
  const zweiter = kontext({S: {owner: "o", repo: "r", sec: {id: "sec-1"}, book: {branch: "buch/a"}}, store: ctx.store, GW_PORTS: {}});
  vm.runInContext(readShared("s15-ki-laeufe.js") + "\nthis.api = {kiTextJobsOf, kiTextForget, kiTextStoreKey};", zweiter);
  assert.deepEqual(plain(zweiter.api.kiTextJobsOf("sec-1").map(j => j.name)), ["kt-1"], "der gemerkte Auftrag wird wiedergefunden");
  assert.equal(zweiter.api.kiTextStoreKey(), m.kiTextStoreKey());
  console.log("✓ Text-Markierer (#1872, Q547): direkter Weg über die Kette, Recherche nur mit Websuche, Vorschlag ohne Schreiben");
  return {ctx, requests};
}

/* ---------- 2. Hinweis-Ablauf und Prüfprotokoll (#1035, Q548) ---------- */
async function ablaufFall(book) {
  const ctx = kontext({
    S: {owner: "o", repo: "r", readRef: "buch/a", book: {branch: "buch/a"}, secFile: {text: SEC1}, cfg: {}, login: "peter"},
    HW: null, getFile: book.getFile, prepareWork: book.prepareWork, commit: book.commit,
    sha16: async t => "sha256:" + crypto.createHash("sha256").update(String(t).trim()).digest("hex").slice(0, 16),
    msOf: t => { const m = /\n## Manuskript\n([\s\S]*)$/.exec(String(t || "")); return m ? m[1].trim() : String(t || ""); },
    workOf: () => "ghostwriter/buch/a", GW_PORTS: {}, GW_EDITOR: null, memOpen: null,
    MK: {"QUELLE PRÜFEN": "quelle"}, MK_LABEL: {quelle: "Quelle prüfen"}, MDL: null
  });
  vm.runInContext(readWeb("formulierung-web.js") + "\n" + readWeb("markieren-web.js") + "\n" + readWeb("hinweise-web.js") + "\nthis.api = {hwNew, hwApply, hwDump, hwParse, hwResolve, hwDoneVorschlag, hwVorschlagZahl, hwAnchorFor, hwSave, HW, hwPath};", ctx);
  const h = ctx.api;
  const gespeichert = MANUSKRIPT;
  const base = "sha256:" + crypto.createHash("sha256").update(gespeichert).digest("hex").slice(0, 16);

  // a) Bemerkung an der Stelle: Bezug auf den gespeicherten Text, ein Commit, das Manuskript bleibt unberührt.
  const zitat = "Der Hafen lag still, und der Nebel hing über dem Wasser.";
  const anker = h.hwAnchorFor(gespeichert, {quote: zitat, before: "", after: " Sie ging"}, base);
  assert.ok(anker.anchor, anker.error || "");
  assert.equal(anker.anchor.quote, zitat);
  const note = h.hwNew("change_request", "Prüfen, ob das Bild zum Hafen passt.", anker.anchor, "peter", new Set(), "2026-12-24T09:20:00Z");
  h.HW.sid = "sec-1"; h.HW.path = h.hwPath("sec-1");
  const geschrieben = await h.hwSave({type: "add", note}, "Hinweis " + note.id + " angelegt");
  assert.equal(geschrieben.pr.number, 7);
  const datei = book.text("hinweisliste/sec-1.yml");
  assert.ok(datei, "die Hinweisliste liegt im Buch");
  assert.equal(book.text("chapters/01/sections/01.md"), SEC1, "das Manuskript bleibt unverändert");
  const gelesen = h.hwParse(datei);
  assert.equal(gelesen.notes.length, 1);
  assert.equal(gelesen.notes[0].state, "open", "nichts wird von selbst erledigt");

  // b) Unveränderte Stelle: kein Vorschlag; geänderte Stelle: Vorschlag, erledigt erst der Klick.
  const unveraendert = h.hwResolve(gelesen.notes[0].anchor, gespeichert, base);
  assert.equal(unveraendert.status, "found");
  assert.equal(h.hwDoneVorschlag(gelesen.notes[0], unveraendert), null, "ohne Änderung kein Vorschlag");
  const neuerText = "Der Hafen lag still, und der Nebel lag über dem Wasser. Sie ging an Bord und blieb an Deck stehen.";
  const neuBase = "sha256:" + crypto.createHash("sha256").update(neuerText).digest("hex").slice(0, 16);
  const geaendert = h.hwResolve(gelesen.notes[0].anchor, neuerText, neuBase);
  assert.equal(geaendert.status, "changed", "die Stelle steht in neuer Fassung");
  const vorschlag = h.hwDoneVorschlag(gelesen.notes[0], geaendert);
  assert.equal(vorschlag.grund, "changed");
  assert.match(vorschlag.note, /Stelle geändert: „Der Hafen lag still, und der Nebel hing über dem Wasser\.“/);
  assert.equal(h.hwVorschlagZahl(gelesen.notes, neuerText, neuBase), 1, "die Liste zählt den Vorschlag");
  assert.equal(gelesen.notes[0].state, "open", "der Vorschlag erledigt nichts");
  // Der Klick trägt den Befund als Notiz ein.
  await h.hwSave({type: "state", id: gelesen.notes[0].id, state: "done", at: "2026-12-24T09:30:00Z", note: vorschlag.note}, "Hinweis erledigt");
  const danach = h.hwParse(book.text("hinweisliste/sec-1.yml")).notes[0];
  assert.equal(danach.state, "done");
  assert.equal(danach.done_note, vorschlag.note, "der Befund steht als Notiz dabei");
  assert.equal(danach.updated, "2026-12-24T09:30:00Z");
  assert.equal(h.hwVorschlagZahl([danach], neuerText, neuBase), 0, "ein erledigter Hinweis bekommt keinen Vorschlag mehr");

  // c) Verschwundene Stelle wird als Vorschlag genannt, nicht stillschweigend erledigt.
  const weg = h.hwResolve(danach.anchor, "Ein anderer Text ohne die Stelle.", neuBase);
  const wieder = Object.assign({}, danach, {state: "open"});
  assert.equal(h.hwDoneVorschlag(wieder, weg).grund, "lost");

  // d) Prüfprotokoll: ein Sprachlektorat schreibt Bericht, Befunde und Protokoll, nie das Manuskript – und
  //    schließt keinen Hinweis. Das ist die Verbindung von Ablauf und Prüfprotokoll (#1035, #1871).
  const pruef = pruefungenCtx(book, neuerText);
  await pruef.api.pruefKiRun("sprache", "sec-1");
  const schrieb = pruef.calls.filter(c => c.list).pop();
  const pfade = schrieb.list.map(f => f.path);
  assert.ok(pfade.some(p => /^editorial\/pruefung-sprache-.*\.md$/.test(p)), "der Bericht landet in editorial/");
  assert.ok(pfade.includes("editorial/checks.yml"), "das Prüfprotokoll bekommt einen Eintrag");
  assert.match(schrieb.list.find(f => f.path === "editorial/checks.yml").content, /kind: language/);
  assert.ok(!pfade.includes("chapters/01/sections/01.md"), "der Manuskripttext bleibt unverändert");
  assert.ok(!pfade.some(p => /^hinweisliste\//.test(p)), "die Prüfung fasst die Hinweisliste nicht an");
  assert.equal(h.hwParse(book.text("hinweisliste/sec-1.yml")).notes[0].state, "done", "der Stand des Hinweises bleibt, wie der Autor ihn gesetzt hat");
  console.log("✓ Ablauf/Prüfprotokoll (#1035, Q548): Vorschlag nur bei echter Änderung, Erledigen per Klick mit Befund, Prüfung schreibt nur ins Protokoll");
}

/* Prüfungen am echten Modul; der kurze KI-Aufruf ist nachgebildet. */
const pruefAntwort = "<<<BERICHT\nBericht.\nBERICHT>>>\n<<<BEFUNDE\n[{\"abschnitt\":\"1.1\",\"schweregrad\":\"gering\",\"art\":\"sprache\",\"befund\":\"Wiederholung\",\"richtung\":\"kürzen\"}]\nBEFUNDE>>>\n<<<ERGEBNIS\npassed\nERGEBNIS>>>";
function pruefungenCtx(book, text) {
  const calls = [];
  const dateien = {"chapters/01/sections/01.md": "## Manuskript\n\n" + text + "\n"};
  const ctx = kontext({
    S: {owner: "o", repo: "r", readRef: "buch/a", book: {branch: "buch/a"}, msg: null, files: new Map(), view: "project"},
    KI_SHORT_MAX: 12000, KI_SHORT_TASKS: {lektorat: {label: "Lektorat", max: 2000, sys: "x"}},
    chapters: () => CHAPTERS,
    msOf: t => { const m = /\n## Manuskript\n([\s\S]*)$/.exec(String(t || "")); return m ? m[1].trim() : String(t || ""); },
    slug: t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    sha16: async t => "sha256:" + String(t).length,
    getFile: async p => { if (p in dateien) return {text: dateien[p], commit: "abcdef1234567890abcdef1234567890abcdef12"}; if (book.files.has(p)) return {text: book.text(p), commit: "abcdef1234567890abcdef1234567890abcdef12"}; throw {message: "nf: " + p}; },
    listDir: async d => [...book.files.keys(), ...Object.keys(dateien)].filter(p => p.startsWith(d + "/")).map(p => ({name: p.slice(d.length + 1)})),
    prepareWork: async () => "ghostwriter/buch/a",
    commit: async (list, msg, opt) => { calls.push({list, msg, opt}); return {pr: {number: 9, url: "u"}}; },
    chkZurueck: () => null, secKeepSet() {}, secKeepTake: () => null,
    kiQuelle: () => ({kind: "key", provider: "anthropic", label: "Anthropic", ready: true}),
    kiKurz: async (art, t, opts) => { calls.push({art, text: t, opts}); return {text: pruefAntwort, model: "claude-x", truncated: false}; },
    kiScopeTarget: scope => {
      const c = CHAPTERS[0], s = c.sections.find(x => x.id === scope);
      return s ? {kind: "section", id: scope, label: "Abschnitt 1.1", section: s, chapter: c} : null;
    },
    GW_PORTS: {kiShort: {ready: () => false, why: () => "vorher"}, actions: {}}
  });
  ctx.S.files.set("buch/a|chapters/01/sections/01.md", {text: dateien["chapters/01/sections/01.md"]});
  vm.runInContext(readWeb("lektorat-web.js") + "\nthis.api = {PRUEF_KI, pruefKiReady, pruefKiWhy, pruefKiRun};", ctx);
  return {api: ctx.api, calls};
}

/* ---------- 3. Bilder und Material (#1873 A, Q549) ---------- */
const PNG = {name: "hafen.png", size: 8, arrayBuffer: async () => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer};
const FOTO = {name: "Opa.JPG", size: 8, arrayBuffer: async () => new Uint8Array([255, 216, 255, 224]).buffer};

async function bilderMaterialFall(book) {
  const cfg = {characters: [{id: "char-a", name: "Anna"}], images: {style: "Aquarell"},
    structure: {chapters: CHAPTERS, front_matter: []}};
  const calls = [];
  const ctx = kontext({
    S: {owner: "o", repo: "r", readRef: "buch/a", book: {branch: "buch/a"}, sec: null, cfg},
    getFile: book.getFile, listDir: book.listDir, prepareWork: book.prepareWork, commit: book.commit,
    createImageBitmap: async () => ({width: 800, height: 600, close() {}}),
    charItems: () => cfg.characters, widget: (n, d, more) => calls.push({n, d, more}),
    show: (v, a) => calls.push({show: v, a}), shortTitle: () => "Kurz",
    changed: (f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path: p, content})),
    msOf: t => { const m = /\n## Manuskript\n([\s\S]*)$/.exec(String(t || "")); return m ? m[1].trim() : String(t || ""); },
    GW_PORTS: {views: {}, git: {listDir: async () => []}}
  });
  laden(ctx, ["../shared/s03-abschnittsdateien.js", "bilder-web.js", "material-web.js"],
    "imagesData, imagesView, imgAdd, matAdd, materialList, materialView, matSlug, matFolder");

  // a) Der Abschnitt hat noch kein Bild; eines ablegen schreibt Bild und Beschreibung in einem Commit.
  const leer = await ctx.api.imagesData("sec-1");
  assert.equal(leer.TARGET_ID, "sec-1");
  assert.deepEqual(plain(leer.IMAGES), [], "ohne Bilddatei keine Einträge");
  await ctx.api.imgAdd({section_id: "sec-1", file: PNG, caption: "Der Hafen bei Nacht", source: "own"});
  const bildCommit = book.calls.filter(c => c.kind === "commit" && /^chapters\/01\/images\//.test(c.files[0].path)).pop();
  assert.ok(bildCommit, "das Bild wird geschrieben");
  const bildPfade = bildCommit.files.map(f => f.path);
  assert.ok(bildPfade.some(p => /^chapters\/01\/images\/sec-1\/img-.*\.yml$/.test(p)), "Beschreibung als YAML");
  assert.ok(bildPfade.some(p => /^chapters\/01\/images\/sec-1\/img-.*\.png$/.test(p) || /originals\//.test(p)), "die Bilddatei liegt daneben");
  const mitBild = await ctx.api.imagesData("sec-1");
  assert.equal(mitBild.IMAGES.length, 1, "die Ansicht sieht das neue Bild");
  assert.equal(mitBild.IMAGES[0].I_CAPTION, "Der Hafen bei Nacht");
  assert.equal(mitBild.IMAGES[0].I_STATE, "draft", "nichts wird von selbst freigegeben");

  // b) Material: Original unverändert ablegen, Kurzname und Datum wie scripts/material.py.
  assert.equal(ctx.api.matSlug("Foto vom Ölbild"), "foto-vom-oelbild");
  assert.equal(ctx.api.matFolder("1962-07-14", "Opa am See"), "quellen/1962-07-14-opa-am-see");
  await ctx.api.matAdd({file: FOTO, art: "foto", name: "Opa am See", datum: "1962-07-14", minors: true});
  assert.ok(book.files.has("quellen/1962-07-14-opa-am-see/original.jpg"), "das Original liegt unter quellen/");
  const meta = ctx.window.jsyaml.load(book.text("quellen/1962-07-14-opa-am-see/material.yml"));
  assert.equal(meta.art, "foto");
  assert.equal(meta.minderjaehrige, true);
  assert.equal(meta.original, "original.jpg");
  const liste = await ctx.api.materialList();
  assert.deepEqual(plain(liste.map(m => [m.folder, m.art, m.name])), [["1962-07-14-opa-am-see", "foto", "Opa am See"]]);
  console.log("✓ Bilder und Material (#1873 A, Q549): Bild mit Beschreibung, Original unverändert, Ansichten sehen beides");
}

/* ---------- 4. Gegenlesen, Karte und Auflage (#1873 B, Q550) ---------- */
async function gegenlesenFall(book) {
  const cfg = {project: {title_short: "Testbuch", current_edition: 2}, structure: {chapters: CHAPTERS}};
  const ctx = kontext({
    S: {owner: "o", repo: "r", readRef: "buch/a", book: {branch: "buch/a", editions: []}, cfg, idx: {}, struct: CHAPTERS, login: "anna", role: {write: true, approve: true}},
    getFile: book.getFile, prepareWork: book.prepareWork, commit: book.commit, needWrite() {},
    plural: (n, a, b) => `${n} ${n === 1 ? a : b}`, deDate: iso => { const m = /(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? `${m[3]}.${m[2]}.${m[1]}` : ""; },
    tagSlug: t => String(t).toLowerCase().replace(/[äÄ]/g, "ae").replace(/[öÖ]/g, "oe").replace(/[üÜ]/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
    slug: t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    encPath: p => String(p).split("/").map(encodeURIComponent).join("/"),
    setProjectFields: (text, fields) => text.replace(/current_edition: \d+/, "current_edition: " + fields.current_edition),
    /* GitHub-REST nachgebildet: Datei als Blob, Baum, Commit – ohne Netz. */
    rest: async (m, p, body) => {
      if (/git\/ref\/heads/.test(p)) return {object: {sha: "head1"}};
      if (/git\/commits\//.test(p)) return {tree: {sha: "tree1"}};
      if (/git\/blobs$/.test(p)) { book.calls.push({kind: "blob", path: body && body.content ? "b64" : "", body}); return {sha: "blob1"}; }
      if (/git\/trees$/.test(p)) { book.calls.push({kind: "tree", body}); return {sha: "tree2"}; }
      if (/git\/commits$/.test(p)) { book.calls.push({kind: "commitPush", body}); return {sha: "commit1"}; }
      book.calls.push({kind: "rest", m, p, body}); return {};
    },
    GW_PORTS: {agent: "GhostWriter Web-App", git: {dispatch: book.dispatch, listDir: book.listDir, listPRs: async () => [], createBranch: async (n, from) => book.calls.push({kind: "branch", n, from}),
      pushFiles: async (b, f, m, a) => { book.calls.push({kind: "push", b, files: f, m, a}); f.forEach(x => book.files.set(x.path, x.content)); },
      createPR: async p => book.calls.push({kind: "pr", p})}}
  });
  laden(ctx, ["gegenlesen-web.js", "karte-web.js", "auflage-web.js"],
    "glScope, glDue, glEndText, glEndCheck, glReturn, glAufbau, karteData, ktSvg, auCheck, auDefaults, auEditionNo, auflageCreate");

  // a) Gegenlesen: Beenden ändert nur status und beendet; die Rückgabe geht in den Eingang, die Action startet.
  assert.equal(ctx.api.glScope({bereich: {chapters: ["ch-1"]}}), "Kapitel 1");
  assert.equal(ctx.api.glDue({frist: "2999-12-05"}).text, "Frist 05.12.2999");
  const text = ctx.api.glEndText(book.text("checkouts.yml"), "GW-7F3A", {zeit: "2026-12-24T10:00:00Z", von: "anna", grund: "Gegenlesen abgeschlossen", abgebrochen: false});
  ctx.api.glEndCheck(book.text("checkouts.yml"), text, "GW-7F3A");
  const y = ctx.window.jsyaml.load(text);
  assert.equal(y.checkouts[0].status, "beendet");
  assert.equal(y.checkouts[0].gegenleser, "Anna", "übrige Angaben bleiben stehen");
  const bytes = new Uint8Array([80, 75, 3, 4]);
  assert.equal(await ctx.api.glReturn({file: {name: "Rückgabe Anna.docx", size: bytes.length, arrayBuffer: async () => bytes.buffer}, checkout: "GW-7F3A"}), "");
  const start = book.calls.filter(c => c.kind === "dispatch").pop();
  assert.equal(start.file, "checkin.yml");
  assert.equal(start.inputs.checkout, "GW-7F3A");
  await ctx.api.glAufbau({folder: "checkouts/GW-7F3A/rueckgabe-2026-12-01", ids: ["a-001"]});
  assert.equal(book.calls.filter(c => c.kind === "dispatch").pop().inputs.aufgabe, "aufbau");

  // b) Karte: dieselben Orte und dasselbe SVG wie scripts/places_map.py (Fälle aus tests/data/karte_faelle.json).
  const fx = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/data/karte_faelle.json"), "utf8"));
  const karte = kontext({S: {owner: "o", repo: "r", readRef: "buch/a", book: {branch: "buch/a"}, cfg: fx.cfg},
    getFile: async p => (p === "story/places.yml" ? {text: fx.places} : p === "story/chronology.yml" ? {text: fx.chronology} : Promise.reject({message: "nf " + p})),
    chapters: () => fx.cfg.structure.chapters, GW_PORTS: {}});
  laden(karte, ["zeitleiste-web.js", "karte-web.js"], "karteData");
  const d = await karte.api.karteData({});
  assert.equal(d.svg, fx.faelle.alle.svg, "die Web-App rechnet wie das Skript");
  assert.deepEqual(plain(d.places.map(p => p.id)), fx.faelle.alle.with_pos);

  // c) Auflage: die Voraussetzungen kommen aus dem Buch, das Paket wird angelegt.
  ctx.S.idx = {chapters: [{id: "ch-1", number: 1, title: "Ankunft", status: "approved", markers: {}, sections: [{id: "sec-1", number: "1.1", title: "Hafen", status: "approved"}]}], matter: []};
  assert.deepEqual(plain(await ctx.api.auCheck()), [], "abgeschlossen, freigegeben, ohne Marker: kein Hindernis");
  assert.equal(ctx.api.auEditionNo(), 3);
  assert.equal(ctx.api.auDefaults().name, "Testbuch – Auflage 3");
  const angelegt = await ctx.api.auflageCreate({name: "Testbuch – Auflage 3", tag: "testbuch-auflage-3", date: "2026-12-24", formats: ["pdf", "epub"], notes: "- Kapitel 1 überarbeitet"});
  assert.ok(angelegt !== false, "das Paket wird angelegt");
  assert.equal(book.calls.filter(c => c.kind === "branch").pop().n, "ghostwriter/auflagen/buch/a/auflage-3", "der Paketname trägt das Buch (#1940)");
  const push = book.calls.filter(c => c.kind === "push").pop();
  assert.equal(push.a, "edition.create");
  assert.match(push.files.find(f => f.path === "ghostwriter.yml").content, /current_edition: 3/);
  assert.match(push.files.find(f => f.path === "editions/auflage-3.md").content, /## Release Notes\n\n- Kapitel 1 überarbeitet/);
  console.log("✓ Gegenlesen, Karte, Auflage (#1873 B, Q550): Beenden ohne Nebenwirkung, Karte wie das Skript, Auflage mit Paket");
}

/* ---------- 5. Varianten, Sammelband und Kapitel-Formulare (#1873 C, Q551) ---------- */
async function variantenFall(book) {
  const ctx = kontext({
    S: {owner: "o", repo: "r", head: "h", view: "section", readRef: "main", cfg: {structure: {chapters: CHAPTERS}}, struct: CHAPTERS, msg: null, book: {branch: "buch/a"}, lib: {books: [{branch: "buch/a", title: "A"}], series: []}},
    getFile: book.getFile, prepareWork: book.prepareWork, commit: book.commit, needWrite() {},
    back: () => book.calls.push({kind: "back"}), here: () => ({view: "section", arg: "sec-1"}),
    workOf: () => "ghostwriter/buch/a", login: async () => "peter",
    chIndex: id => (CHAPTERS.findIndex(c => c.id === id)),
    loadBookData: async () => {},
    serLoad: async () => ({def: "main", s: {id: "ser-a", title: "Die Reihe", kind: "continuous", volumes: ["buch/a"]}}),
    serYaml: async p => (book.files.has(p) ? ctx.window.jsyaml.load(book.text(p)) : null),
    GW_PORTS: {git: {pushFiles: async (b, f, m, a) => { book.calls.push({kind: "push", b, files: f, m, a}); f.forEach(x => book.files.set(x.path, x.content)); }}}
  });
  laden(ctx, ["../shared/s03-abschnittsdateien.js", "../shared/s09-schreiben.js", "varianten-web.js", "serie-sammelband-web.js", "kapitel-texte-web.js"],
    "vntCreate, vntCurrent, vntLocate, omStatus, ktxTextsUpdate, ktxSectionsAdd");
  // s09 bringt eigene Fassungen von commit/savedMsg/failMsg mit; hier schreiben sie ins Buch und nach S.msg
  ctx.commit = book.commit;
  ctx.prepareWork = book.prepareWork;
  ctx.savedMsg = (w, r) => (ctx.S.msg = r && r.nothing ? {kind: "info", html: "Keine Änderung."} : {kind: "ok", html: w});
  ctx.failMsg = e => { ctx.S.msg = {kind: "err", html: (e && e.message) || String(e)}; };

  // a) Variante: eigene Datei unter varianten/, base ist die Prüfsumme des Manuskripts, ein Commit.
  await ctx.api.vntCreate({target: "sec-1", note: "erste Idee"});
  const v = ctx.window.jsyaml.load(book.text("varianten/sec-1.yml"));
  assert.equal(v.format, 1);
  assert.equal(v.target, "sec-1");
  assert.match(v.base, /^sha256:[0-9a-f]{16}$/, "die Fassung hängt am Stand des Manuskripts");
  assert.equal(v.variants.length, 1);
  assert.equal(v.variants[0].status, "open");
  assert.equal(book.text("chapters/01/sections/01.md"), SEC1, "die Variante lässt das Manuskript stehen");

  // b) Sammelband: freigeben schreibt nur die Freigabe, veröffentlichen hebt die Auflage.
  await ctx.api.omStatus({series_id: "ser-a", confirm: true}, "approve");
  assert.equal(ctx.window.jsyaml.load(book.text("series/ser-a/omnibus.yml")).status, "approved");
  await ctx.api.omStatus({series_id: "ser-a", confirm: true}, "publish");
  const om = ctx.window.jsyaml.load(book.text("series/ser-a/omnibus.yml"));
  assert.equal(om.current_edition, 1, "veröffentlicht zählt die Auflage hoch");

  // c) Kapitel-Formulare: nur die README ändert sich, Gliederung und Titel bleiben.
  await ctx.api.ktxTextsUpdate({chapter_id: "ch-1", summary: "Neue Kurz.", goal: "Neues Ziel."});
  const readme = book.text("chapters/01/README.md");
  assert.match(readme, /## Kurzbeschreibung\n\nNeue Kurz\./);
  assert.match(readme, /## Ziel des Kapitels\n\nNeues Ziel\./);
  assert.match(readme, /^# Kapitel 1 – Ankunft$/m, "der Titel bleibt");
  assert.match(readme, /\| 1\.1 \| Hafen \|/, "die Gliederung bleibt");
  console.log("✓ Varianten, Sammelband, Kapitel (#1873 C, Q551): eigene Datei je Variante, Freigabe und Auflage, Kapiteltexte ohne Nebenwirkung");
}

/* ---------- 6. Gesprächsansicht als Widget (#431, Q552) ---------- */
function widgetFall() {
  const befuellung = fs.readFileSync(path.join(ROOT, "templates/ui/BEFUELLUNG.md"), "utf8");
  const abschnitt = /### `gespraechsansicht\.html`\n\n([\s\S]*?)(?=\n### )/.exec(befuellung);
  assert.ok(abschnitt, "die Befüllung beschreibt die Gesprächsansicht");
  const text = abschnitt[1];
  for (const p of ["TA_FIGURE_ID", "TA_FIGURE_NAME", "TA_PORTRAIT", "TA_UNTIL", "TA_KNOWLEDGE_TEXT", "TA_SAVED", "TA_EMPTY"])
    assert.ok(text.includes(p), "Platzhalter " + p);
  for (const b of ["TURNS", "INSIGHTS", "FIGURES", "PLACES"]) assert.ok(text.includes("Block `" + b + "`"), "Block " + b);
  assert.match(text, /nichts vorangehakt/, "kein Vorschlag ist vorangehakt");
  assert.match(text, /character\.talk\.start/, "die Aktionen der Steuerkarte gelten weiter");
  assert.match(text, /#417/, "das Profilbild kommt aus dem freigegebenen Referenzbild");
  assert.match(text, /ab UI 1\.9\.31/, "die Vorlage gehört zu dieser Fassung");
  // Der Darstellungscode selbst liegt in ghostwriter-ui; hier steht nur die feste Bindung.
  const ui = fs.readFileSync(path.join(ROOT, "templates/ui/ghostwriter-ui.yml"), "utf8");
  assert.match(ui, /repo: ploeffler\/ghostwriter-ui/);
  assert.match(ui, /commit: [0-9a-f]{40}/, "die Fassung ist fest eingetragen");
  // Die KI-Aufträge der Welle bleiben dort, wo sie hingehören: im Inventar als Web-App-Aktion.
  const inventar = JSON.parse(fs.readFileSync(path.join(ROOT, "apps/claude/aktionen.json"), "utf8")).actions;
  for (const a of ["character.talk.start", "character.talk.save", "character.talk.switch"])
    assert.ok(inventar[a], "Aktion " + a + " steht im Inventar");
  console.log("✓ Widget (#431, Q552): Gesprächsansicht in der Befüllung, Platzhalter und Blöcke, nichts vorangehakt");
  console.log("  HINWEIS (Q555): die feste Bindung `templates/ui/ghostwriter-ui.yml` zeigt noch auf 1.9.30; das Anheben auf die Fassung mit `gespraechsansicht` gehört zum Release (#1886).");
}

/* ---------- 7. Serienwissen als wählbare Quelle (#1624, Q553) ---------- */
function serienwissenFall() {
  const r = pythonJson([
    "import json, os, sys, tempfile",
    "from pathlib import Path",
    "import yaml",
    "sys.path.insert(0, '.')",
    "import characters",
    "import series_knowledge as sk",
    "root = Path(tempfile.mkdtemp())",
    "(root / 'ghostwriter.yml').write_text('project:\\n  title: Buch A\\nstructure:\\n  chapters: []\\n', encoding='utf-8')",
    "(root / 'series/ser-a/wissen').mkdir(parents=True)",
    "(root / 'series/ser-a/series.yml').write_text(yaml.safe_dump({'id': 'ser-a', 'title': 'Die Reihe', 'kind': 'continuous',",
    "    'volumes': ['buch/a', 'buch/b', 'buch/c']}, allow_unicode=True), encoding='utf-8')",
    "def band(n, titel, text):",
    "    (root / f'series/ser-a/wissen/band-{n:02d}.md').write_text(",
    "        f'---\\nband: {n}\\n---\\n\\n## {titel}\\n\\n{text}\\n', encoding='utf-8')",
    "band(1, 'Hafen', 'Der Hafen von Ostheim liegt im Norden.')",
    "band(2, 'Rat', 'Der Rat tagt im Winter. Der Waechter kennt drei Namen.')",
    "band(3, 'Brand', 'Im dritten Band brennt die Flotte.')",
    "# Figur mit Einschränkung: nur bis Band 2, ein Abschnitt gesperrt",
    "characters.add(root, 'Der Waechter', 'supporting')",
    "characters.update(root, 'Der Waechter', {'series_knowledge': {'volumes': [2], 'blocked': ['Rat']}})",
    "s, sections, files = sk.load(root, 'ser-a')",
    "rules = sk.figure_rules(root, 'Der Waechter')",
    "shown, later, blocked = sk.scope(sections, None, rules)",
    "index = sk.index(s, sections, files, None, rules)",
    "note = sk.rule_note(rules, blocked)",
    "hits = sk.find(sections, 'Waechter', None, 5, rules)",
    "print(json.dumps({",
    "  'bands': sorted({x['band'] for x in sections}),",
    "  'shown': [x['title'] for x in shown],",
    "  'blocked': [x['title'] for x in blocked],",
    "  'later': [x['title'] for x in later],",
    "  'index': index,",
    "  'note': note,",
    "  'hits': [h['id'] for h in hits],",
    "}, ensure_ascii=False))"
  ].join("\n"));
  assert.deepEqual(r.bands, [1, 2, 3], "alle Bände liegen im Serienwissen");
  assert.deepEqual(r.shown, ["Hafen"], "die Figur kennt nur, was bis zu ihrer Stelle und in ihrem Rahmen liegt");
  assert.deepEqual(r.blocked, ["Rat", "Brand"], "der gesperrte Abschnitt und der spätere Band werden nicht geladen");
  assert.deepEqual(r.later, [], "ohne Bandgrenze bleibt nichts übrig");
  assert.deepEqual(r.hits, [], "Gesperrtes wird auch bei der Suche nicht gefunden");
  assert.match(r.note, /Wissen bis Band 2/);
  assert.match(r.note, /1 gesperrte Angabe/, "der Hinweis nennt die Sperre");
  assert.match(r.note, /2 Abschnitte dadurch gesperrt \(nicht genannt\)/, "gesperrte Abschnitte werden gezählt, nicht genannt");
  assert.ok(!JSON.stringify(r.note).includes("Rat"), "der Titel des gesperrten Abschnitts steht nicht im Hinweis");
  assert.ok(!JSON.stringify(r.note).includes("Brand"), "auch der spätere Band bleibt ungenannt");
  assert.ok(r.index, "der Index nennt die Quelle für das Gespräch");
  console.log("✓ Serienwissen (#1624, Q553): wählbare Quelle, Spoilerschutz je Band, Sperre je Figur ohne Titel");
  console.log("  BLOCKIERT (Q553): die Ausgabe im Chat (Steuerkarte, Widget) prüft Peter am echten Gespräch; hier nur die Quelle.");
}

/* ------------------------------------------------------------------ */

(async () => {
  const book = buch();
  await markiererFall(book);
  await ablaufFall(book);
  await bilderMaterialFall(book);
  await gegenlesenFall(book);
  await variantenFall(book);
  widgetFall();
  serienwissenFall();
  console.log("✓ Integrationsprüfung 1.9.31: alle prüfbaren Fälle grün; blockierte Pakete sind oben benannt");
  console.log("  BLOCKIERT (Handprobe): ein Lauf mit echtem Anbieterschlüssel bleibt Peter; hier nur Nachbildungen.");
})().catch(e => { console.error(e); process.exit(1); });
