// Integrationsprüfung 2.0.0 (Muster: Q554, #1885): die Pakete der Welle in einem Durchlauf –
// Figurengespräch (#431, #1624, Q561), Anekdote einbauen und Analyse übernehmen (#1873, Q559),
// Bildfreigabe (#1894, Q558), Assistenten-Fragen, Glossar und Bildauftrag (#1873, Q560),
// Sammelband (#1579, Q562), Nachprüfung als Gruppe (#1035, Q563) und die Gesamtabnahme des
// Knopf-Inventars (#1873, Q564).
// Die Fälle laufen gegen den echten Bestand der App (apps/shared, apps/web, scripts). Nachgebildet sind nur
// Netz, DOM, Git und der KI-Dienst. Ein Buch trägt alle Fälle: was ein Paket schreibt, liest das nächste.
// Kein Modellaufruf, kein Anbieterschlüssel, kein Echtlauf.
// Aufruf: node tests/release-200-integration.test.cjs
//
// Blockiert und deshalb hier nur benannt: die Handprobe mit einem echten Anbieterschlüssel (Peter), die
// D05-Abnahme in den Chat-Clients (#431, #1624), die Auflage im echten Lauf (TeX/Chromium) und die
// Handprotokolle in docs/abnahme-2.0.md.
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
const HEAD40 = "abcdef1234567890abcdef1234567890abcdef12";

/* Führt Python im Ordner scripts/ aus; die letzte Ausgabezeile ist JSON. */
function pythonJson(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gw200-"));
  const file = path.join(dir, "pruefung.py");
  fs.writeFileSync(file, code, "utf8");
  const r = spawnSync(PYTHON, [file], {encoding: "utf8", env: ENV, cwd: SCRIPTS});
  fs.rmSync(dir, {recursive: true, force: true});
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return JSON.parse(r.stdout.trim().split("\n").pop());
}

/* ---------- Ein Buch für alle Fälle: Dateien, Commits, Änderungspakete ---------- */
const MS_ALT = "Der Hafen lag still, und der Nebel hing über dem Wasser. Sie ging an Bord und blieb an Deck stehen.";
const MS_NEU = "Der Hafen lag still. Nebel hing über dem Wasser, und sie blieb an Deck stehen.";
const SEC1 = "---\nid: sec-1\nnumber: \"1.1\"\ntitle: Hafen\nstatus: draft\napprovals:\n  writing: true\n  section: true\n---\n\n# 1.1 Hafen\n\n## Ziel des Abschnitts\n\nAnkommen.\n\n## Manuskript\n\n" + MS_ALT + "\n";
const SEC2 = "---\nid: sec-2\nnumber: \"1.2\"\ntitle: Brand\nstatus: draft\napprovals:\n  writing: true\n  section: false\n---\n\n# 1.2 Brand\n\n## Manuskript\n\nSie erinnerte sich.\n\n[PLATZHALTER-ANEKDOTE: Brand im Hafen]\n";
const FIGUR = "---\nid: char-a\nname: Anna\nvoice: spricht knapp\n---\n\n## Beschreibung\n\nSie ist die Wachfrau am Hafen.\n";
const GY = "project:\n  title: Testbuch\n  title_short: Testbuch\n  language: de\ncharacters:\n  - id: char-a\n    name: Anna\n    path: characters/char-a.md\nstructure:\n  chapters:\n    - id: ch-1\n      title: Ankunft\n      path: chapters/01\n      status: in_progress\n      sections:\n        - id: sec-1\n          title: Hafen\n          path: chapters/01/sections/01.md\n        - id: sec-2\n          title: Brand\n          path: chapters/01/sections/02.md\n  back_matter:\n    - id: mat-glossar\n      kind: glossary\n      title: Glossar\n      path: matter/glossar.md\n";
const IMG = "id: img-1\nfile: img-1.png\ncaption: Der Hafen bei Nacht\nalt: Hafen bei Nacht\nwidth_px: 1800\nsection_id: sec-1\nstatus: draft\n";
const GLOSSAR = "---\nid: mat-glossar\nkind: glossary\ntitle: Glossar\nstatus: draft\n---\n\n# Glossar\n\n## Ziel\n\nBegriffe zum Nachschlagen.\n\n## Manuskript\n\n- Hafen: Anlegeplatz für Schiffe.\n";
const CHAPTERS = [{id: "ch-1", title: "Ankunft", path: "chapters/01", status: "in_progress",
  sections: [{id: "sec-1", title: "Hafen", path: "chapters/01/sections/01.md", status: "draft"},
    {id: "sec-2", title: "Brand", path: "chapters/01/sections/02.md", status: "draft"}]}];

function buch() {
  const files = new Map(Object.entries({
    "ghostwriter.yml": GY,
    "chapters/01/sections/01.md": SEC1,
    "chapters/01/sections/02.md": SEC2,
    "characters/char-a.md": FIGUR,
    "chapters/01/images/sec-1/img-1.yml": IMG,
    "chapters/01/images/sec-1/img-1.png": "binär",
    "matter/glossar.md": GLOSSAR
  }));
  const calls = [];
  return {
    files, calls,
    text: p => (files.has(p) ? files.get(p) : null),
    /* GitHub-REST nachgebildet: eine Datei mit Text, Kennung und Commit; fehlt sie, ein 404. */
    getFile: async p => {
      if (!files.has(p)) throw {status: 404, code: "http_404", message: "Not Found: " + p};
      return {text: files.get(p), sha: "sha-" + p, commit: HEAD40};
    },
    listDir: async d => {
      const out = new Map();
      for (const k of files.keys()) if (k.startsWith(d + "/")) {
        const rest = k.slice(d.length + 1), i = rest.indexOf("/"), name = i < 0 ? rest : rest.slice(0, i);
        out.set(name, {name, path: d + "/" + name, type: i < 0 ? "file" : "dir"});
      }
      return [...out.values()];
    },
    /* Der Chat schreibt das Manuskript: dieselbe Datei, ein Commit, kein Sonderweg. */
    chatEdit: (p, text) => { calls.push({kind: "chat", path: p}); files.set(p, text); }
  };
}

/* ---------- Kontext: echter Bestand, nachgebildet nur Netz, DOM, Git und KI ---------- */
const VIEWS = new Proxy({}, {get: (t, k) => () => ({view: String(k)})});
const speicher = () => { const d = new Map(); return {getItem: k => (d.has(k) ? d.get(k) : null), setItem: (k, v) => d.set(k, String(v)), removeItem: k => d.delete(k)}; };

const knoten = () => ({innerHTML: "", textContent: "", value: "", checked: false, dataset: {}, style: {},
  classList: {add() {}, remove() {}, toggle() {}, contains: () => false}, appendChild() {}, removeChild() {},
  setAttribute() {}, removeAttribute() {}, hasAttribute: () => false, addEventListener() {}, remove() {},
  querySelector: () => null, querySelectorAll: () => [], closest: () => null, scrollIntoView() {}, focus() {}, click() {},
  insertAdjacentHTML() {}, after() {}, before() {}, removeAttributeNode() {}});

function kontext(o) {
  const ctx = Object.assign({
    localStorage: speicher(),
    console, setTimeout, clearTimeout, Date, JSON, Object, Array, String, Number, Math, Promise, Set, Map, RegExp, Error,
    Uint8Array, TextEncoder, crypto: crypto.webcrypto, btoa: s => Buffer.from(s, "binary").toString("base64"),
    atob: s => Buffer.from(s, "base64").toString("binary"),
    window: {scrollTo() {}},
    /* Der App-Rahmen (index.src.html) liefert die Fehlertexte; hier nur der Klartext ohne Protokoll. */
    errText: e => "Fehler: " + String((e && e.message) || e).slice(0, 200),
    document: {addEventListener() {}, getElementById: () => knoten(), querySelector: () => null, querySelectorAll: () => [],
      createElement: () => knoten(), body: {classList: {add() {}, remove() {}}}},
    /* DOM nachgebildet: jeder Aufruf liefert einen leeren Knoten, der Schreibzugriffe annimmt. */
    knoten: () => knoten(),
    GW_PORTS: {}
  }, o || {});
  vm.createContext(ctx);
  vm.runInContext(readWeb("vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  return ctx;
}

const SHARED_ALL = ["s01-kern.js", "s02-dateien.js", "s03-abschnittsdateien.js", "s04-pruefprotokoll.js", "s05-daten-vorlagen.js",
  "s06-darstellung.js", "s07-laden.js", "s08-aktionen.js", "s09-schreiben.js", "s10-freigaben.js", "s11-projekt-kapitel.js",
  "s12-figuren.js", "s13-warteschlange-durchsicht.js", "s14-rueckgabe.js", "s15-ki-laeufe.js", "s16-daten-seite.js",
  "s17-claude-chat.js", "s18-ereignisse.js", "s19-rollen.js", "s20-schreibziele.js"];
/* Lädt den echten Bestand der App (wie index.src.html), setzt den Buchzustand und gibt die genannten Namen zurück. */
function laden(ctx, module, api, sinit) {
  ctx.SINIT = sinit || {};
  vm.runInContext(SHARED_ALL.map(readShared).join("\n") + "\n"
    + (module || []).map(f => readWeb(f)).join("\n")
    + "\nObject.assign(S, this.SINIT);\nthis.api = {" + api + "};", ctx);
  return ctx.api;
}

/* S lebt als `const` in s01-kern.js: von außen nur über den Kontext lesen und schreiben. */
const Sget = (ctx, expr) => vm.runInContext(expr, ctx);
const Sset = (ctx, patch) => { ctx.__PATCH = patch; vm.runInContext("Object.assign(S, this.__PATCH)", ctx); };

/* Ein Buch als Git-Anschluss: lesen, Ordner listen, in einem Commit schreiben. */
function gitPorts(book) {
  return {
    agent: "GhostWriter Test",
    views: VIEWS,
    git: {
      getFile: async p => book.getFile(p),
      listDir: async d => book.listDir(d),
      me: async () => "peter",
      repoInfo: async () => ({permissions: {push: true}}),
      createBranch: async (name, from) => book.calls.push({kind: "branch", name, from}),
      listBranches: async () => [{name: "main"}, {name: "buch/a"}],
      pushFiles: async (branch, files, message, action) => {
        book.calls.push({kind: "commit", branch, files, message, action});
        files.forEach(f => book.files.set(f.path, typeof f.content === "string" ? f.content : "binär"));
        return {ok: true};
      },
      listPRs: async () => [{number: 7, html_url: "u", head: {sha: HEAD40, ref: "ghostwriter/buch/a"}, base: {ref: "buch/a"}}],
      createPR: async () => { throw {message: "Änderungspaket gibt es schon"}; },
      prCommits: async () => [],
      dispatch: async (file, ref, inputs) => book.calls.push({kind: "dispatch", file, ref, inputs})
    }
  };
}
const SINIT = () => ({owner: "o", repo: "r", readRef: "buch/a", head: HEAD40, view: "section", role: {write: true, approve: true},
  book: {branch: "buch/a", work_branch: "ghostwriter/buch/a"}, struct: CHAPTERS, login: "peter",
  cfg: {project: {title: "Testbuch", title_short: "Testbuch"}, characters: [{id: "char-a", name: "Anna", path: "characters/char-a.md"}],
    structure: {chapters: CHAPTERS, back_matter: [{id: "mat-glossar", kind: "glossary", title: "Glossar", path: "matter/glossar.md"}]}}});
const frontOf = (ctx, text) => vm.runInContext("front", ctx)(text);
const commitOf = (book, action) => book.calls.filter(c => c.kind === "commit" && (!action || c.action === action));

/* ---------- 1. Figurengespräch (#431, #1624, Q561) ---------- */
const AUSBEUTE = "```json\n{\"insights\":[{\"field\":\"voice\",\"text\":\"Spricht leise und schnell.\"},"
  + "{\"field\":\"traits\",\"text\":\"misstrauisch, wach\"}],"
  + "\"fund\":{\"kind\":\"anekdote\",\"target\":\"anekdoten/\",\"text\":\"Sie erzählte vom Brand im Hafen.\"}}\n```";

async function gespraechFall(book) {
  const ctx = kontext({GW_PORTS: gitPorts(book),
    /* Der Chat-Anschluss (Netz) ist nachgebildet: kein Lauf, keine Wiederholung. */
    ohStartFigure: async (id, name, msg, kontextText) => book.calls.push({kind: "oh", id, msg, kontextText}),
    aiLaufTransient: () => false, ohFigureCloneFailure: () => false, ohFigureFinalError: e => e, gwAntwortWeg: () => "lauf"});
  const t = laden(ctx, ["figuren-chat-web.js"],
    "talkParseYield, talkApply, talkCapture, talkState, talkSwitch, talkActiveContext", SINIT());

  // a) Die Antwort des Dienstes wird gelesen: Felder der Figur, ein Fundstück – geschrieben wird nichts.
  const got = t.talkParseYield(AUSBEUTE);
  assert.ok(got, "die Ausbeute wird gelesen");
  assert.deepEqual(plain(got.insights.map(i => i.field)), ["voice", "traits"]);
  assert.equal(got.fund.kind, "anekdote");
  assert.equal(commitOf(book).length, 0, "eine Ausbeute schreibt nichts");

  // b) Übernehmen nur mit Auswahl: ein Commit am Figurenprofil, das Manuskript bleibt unberührt.
  await t.talkApply({figure: "char-a", choices: got.insights});
  const profil = commitOf(book, "character.talk.apply").pop();
  assert.ok(profil, "die Erkenntnisse gehen als character.talk.apply ins Buch");
  assert.deepEqual(plain(profil.files.map(f => f.path)), ["characters/char-a.md"]);
  const fig = frontOf(ctx, book.text("characters/char-a.md"));
  assert.equal(fig.voice, "Spricht leise und schnell.");
  assert.deepEqual(plain(fig.traits), ["misstrauisch", "wach"]);
  assert.equal(book.text("chapters/01/sections/01.md"), SEC1, "das Manuskript bleibt unverändert");

  // c) Nichts ohne Klick: keine Auswahl, keine Änderung.
  const vorher = commitOf(book).length;
  await t.talkApply({figure: "char-a", choices: []});
  assert.equal(commitOf(book).length, vorher, "ohne Auswahl wird nichts übernommen");

  // d) Fundstück als Anekdote: erst mit „apply“, und nur als eigene Datei unter anekdoten/.
  await t.talkCapture({figure: "char-a", decision: "keep", kind: "anekdote", text: "Sie erzählte vom Brand im Hafen."});
  assert.equal(commitOf(book, "character.talk.capture").length, 0, "„behalten“ schreibt nichts");
  await t.talkCapture({figure: "char-a", decision: "apply", kind: "anekdote", text: "Sie erzählte vom Brand im Hafen."});
  const anek = commitOf(book, "character.talk.capture").pop();
  assert.ok(anek, "die Anekdote geht als character.talk.capture ins Buch");
  assert.match(anek.files[0].path, /^anekdoten\/anek-001-[a-z0-9-]+\.yml$/);
  const eintrag = ctx.window.jsyaml.load(anek.files[0].content);
  assert.equal(eintrag.text, "Sie erzählte vom Brand im Hafen.");
  assert.match(eintrag.quelle, /Gespräch mit Anna/);

  // e) Die Spoilergrenze steht im Zustand und geht in jede Frage an diese Figur mit.
  await t.talkSwitch({figure: "char-a", until: "1.2"});
  assert.equal(t.talkState().until, "1.2", "die Stelle ist gesetzt");
  const grenze = t.talkActiveContext("char-a");
  assert.match(grenze, /Spoilerschutz/, "die Grenze geht in jede Frage mit");
  assert.match(grenze, /1\.2/, "die Stelle steht im Kontext");
  assert.equal(t.talkActiveContext("char-b"), "", "für andere Figuren gilt die Grenze nicht");
  assert.equal(book.text("chapters/01/sections/01.md"), SEC1, "auch die Stelle ändert kein Manuskript");
  console.log("✓ Figurengespräch (#431, #1624, Q561): Ausbeute gelesen, Profil und Anekdote nur nach Klick, Spoilergrenze gesetzt");
  return {anecdote: anek.files[0].path};
}

/* ---------- 2. Anekdote einbauen (#1873, Q559) ---------- */
const formStub = werte => ({querySelector: sel => { const m = /\[name="([^"]+)"\]/.exec(sel); const v = m ? werte[m[1]] : ""; return {value: v == null ? "" : String(v)}; }});

async function anekdotenFall(book, anekPath) {
  const ctx = kontext({GW_PORTS: gitPorts(book)});
  const a = laden(ctx, ["ki-web.js", "anekdoten-web.js"], "kiAnekdotenData, kiAnekdoteUse, kiAnekdotenMarkers, anekSectionLabel", SINIT());

  // a) Die im Figurengespräch erfasste Anekdote steht im Buch und wird gefunden.
  const liste = await a.kiAnekdotenData();
  assert.equal(liste.length, 1, "die Anekdote aus dem Gespräch ist da");
  assert.match(String(liste[0].id), /^anek-001/, "die Kennung kommt aus dem Gespräch");
  assert.equal(a.anekSectionLabel("sec-2"), "1.2 Brand");

  // b) Einbau festhalten: Fassung, Wahrheit, Einverständnis – ein Commit, kein Manuskript.
  const id = liste[0].id;
  const problem = await a.kiAnekdoteUse(formStub({abschnitt: "sec-2", fassung: "anonymisiert", wahrheit: "frei",
    einverstaendnis: "anonymisiert", notiz: "", ersetzungen: "Hafen=Anlegeplatz"}), id);
  assert.equal(problem, "", problem);
  const nutzung = commitOf(book, "anecdote.use").pop();
  assert.ok(nutzung, "der Einbau geht als anecdote.use ins Buch");
  assert.equal(nutzung.files[0].path, anekPath);
  const nach = ctx.window.jsyaml.load(nutzung.files[0].content);
  assert.equal(nach.verwendungen.length, 1);
  assert.equal(nach.verwendungen[0].abschnitt, "sec-2");
  assert.equal(nach.verwendungen[0].buch, "Testbuch");
  assert.deepEqual(plain(nach.verwendungen[0].ersetzungen), [{original: "Hafen", im_buch: "Anlegeplatz"}]);
  assert.equal(nach.eingeplant_fuer, null, "die Vormerkung ist mit dem Einbau erledigt");
  assert.equal(book.text("chapters/01/sections/02.md"), SEC2, "die App schreibt kein Manuskript");

  // c) Nichts doppelt: derselbe Abschnitt im selben Buch wird abgelehnt, ohne Commit.
  const vorher = commitOf(book).length;
  const doppelt = await a.kiAnekdoteUse(formStub({abschnitt: "sec-2", fassung: "anonymisiert", wahrheit: "frei",
    einverstaendnis: "anonymisiert", ersetzungen: ""}), id);
  assert.match(doppelt, /Schon in 1\.2 Brand verwendet/);
  assert.equal(commitOf(book).length, vorher, "kein zweiter Eintrag");

  // d) Offene Platzhalter im Manuskript werden gefunden und benannt.
  const marker = await a.kiAnekdotenMarkers();
  assert.deepEqual(plain(marker.map(m => [m.section, m.hint])), [["sec-2", "Brand im Hafen"]]);
  console.log("✓ Anekdote einbauen (#1873, Q559): Einbau mit Fassung und Einverständnis, nichts doppelt, Platzhalter gefunden");
}

/* ---------- 3. Analyse übernehmen (#1873, Q559) ---------- */
async function analyseFall(book) {
  const ctx = kontext({GW_PORTS: gitPorts(book)});
  const L = laden(ctx, ["lektorat-web.js"], "LEK, lektoratApplyAll", SINIT());

  // a) Der Lauf liegt vor (geschrieben vom Chat): zwei Fundstellen im selben Abschnitt.
  L.LEK.run = "run-001";
  L.LEK.items = [
    {where: "1.1", kind: "long_sentence", text: "Der Satz ist zu lang; zwei Sätze lesen sich leichter.", quote: "und der Nebel hing"},
    {where: "1.1", kind: "filler", text: "„still“ und „stand“ doppeln sich.", quote: "lag still"}
  ];
  L.LEK.decisions = {};

  // b) „Alle übernehmen“ = analysis.apply: Hinweise und erledigter Lauf in einem Commit, Text unberührt.
  await L.lektoratApplyAll("language");
  const paket = commitOf(book, "analysis.apply").pop();
  assert.ok(paket, "die Analyse geht als analysis.apply ins Buch");
  assert.deepEqual(plain(paket.files.map(f => f.path)).sort(), ["analysis/language/applied.yml", "story/hints.yml"]);
  const hints = ctx.window.jsyaml.load(paket.files.find(f => f.path === "story/hints.yml").content);
  assert.deepEqual(plain(hints.hints.map(h => [h.section, h.source, h.kind])),
    [["sec-1", "language", "long_sentence"], ["sec-1", "language", "filler"]]);
  const applied = ctx.window.jsyaml.load(paket.files.find(f => f.path === "analysis/language/applied.yml").content);
  assert.deepEqual(plain(applied.runs), ["run-001"]);
  assert.equal(book.text("chapters/01/sections/01.md"), SEC1, "der Manuskripttext bleibt unverändert");

  // c) Kein zweiter Durchgang für denselben Lauf.
  const vorher = commitOf(book).length;
  let grund = "";
  await L.lektoratApplyAll("language").catch(e => { grund = String((e && e.message) || e); });
  assert.match(grund, /Keine offenen Vorschläge/);
  assert.equal(commitOf(book).length, vorher, "nichts wird doppelt übernommen");
  console.log("✓ Analyse übernehmen (#1873, Q559): Hinweise und erledigter Lauf in einem Commit, Text unberührt");
}

/* ---------- 4. Nachprüfung als Gruppe (#1035, Q563) ---------- */
async function nachpruefungFall(book) {
  const ctx = kontext({GW_PORTS: gitPorts(book)});
  const n = laden(ctx, ["nachpruefung-web.js"], "npArten, npGruppe, npText, npMerkText", SINIT());

  // a) Zwei Prüfungen sind aktuell (Stand: Text von 1.1), der Chat ändert danach den Text.
  const alt = "sha256:" + crypto.createHash("sha256").update(MS_ALT).digest("hex").slice(0, 16);
  Sset(ctx, {checks: [
    {id: "ck-1", kind: "language", scope: ["sec-1"], result: "passed", date: "2026-12-20", digests: {"sec-1": alt}},
    {id: "ck-2", kind: "proofreading", scope: ["sec-1"], result: "passed", date: "2026-12-20", digests: {"sec-1": alt}}
  ]});
  await vm.runInContext("loadSecFiles(allSecs(), '')", ctx);
  assert.deepEqual(plain(n.npArten(["sec-1"]).map(a => a.state)), ["current", "current"], "nichts ist fällig");
  assert.equal(n.npGruppe(n.npArten(["sec-1"])), null);

  // b) Der Hinweis aus der Analyse wird angewendet: der Text in 1.1 ändert sich.
  book.chatEdit("chapters/01/sections/01.md", SEC1.replace(MS_ALT, MS_NEU));
  await vm.runInContext("S.files.clear(); loadSecFiles(allSecs(), '')", ctx);
  const arten = n.npArten(["sec-1"]);
  assert.deepEqual(plain(arten.map(a => [a.kind, a.state])), [["language", "changed"], ["proofreading", "changed"]]);
  const gruppe = n.npGruppe(arten);
  assert.ok(gruppe, "es gibt eine Nachprüfung");
  assert.deepEqual(plain(gruppe.arten.map(a => a.kind)), ["language", "proofreading", "quality_correction"],
    "ein Durchgang: Sprache, Schlusskorrektur und Qualität");
  assert.deepEqual(plain(gruppe.abschnitte), ["sec-1"]);
  assert.match(n.npText(gruppe), /Nachprüfung als Gruppe/);
  assert.match(n.npMerkText(gruppe), /sec-1|1\.1|Abschnitt/, "die Handliste nennt die Stelle");
  assert.match(n.npMerkText(gruppe), /nichts|nicht automatisch|erst nach/i, "nichts wird von selbst eingetragen");

  // c) Der Durchgang wird gelesen und eingetragen: danach ist nichts mehr fällig.
  const neu = "sha256:" + crypto.createHash("sha256").update(MS_NEU).digest("hex").slice(0, 16);
  Sset(ctx, {checks: Sget(ctx, "S.checks").concat([
    {id: "ck-3", kind: "language", scope: ["sec-1"], result: "passed", date: "2026-12-24", digests: {"sec-1": neu}},
    {id: "ck-4", kind: "proofreading", scope: ["sec-1"], result: "passed", date: "2026-12-24", digests: {"sec-1": neu}},
    {id: "ck-5", kind: "quality_correction", scope: ["sec-1"], result: "passed", date: "2026-12-24", digests: {"sec-1": neu}}
  ])});
  assert.equal(n.npGruppe(n.npArten(["sec-1"])), null, "nach dem Durchgang ist die Gruppe erledigt");
  assert.equal(book.text("chapters/01/sections/01.md").includes(MS_NEU), true, "der neue Text steht im Buch");
  console.log("✓ Nachprüfung als Gruppe (#1035, Q563): Gruppe aus geändertem Text, ein Durchgang, erledigt erst mit Eintrag");
}

/* ---------- 5. Bildfreigabe (#1894, Q558) ---------- */
async function bildfreigabeFall(book) {
  const ctx = kontext({GW_PORTS: gitPorts(book)});
  const f = laden(ctx, [], "approvalState, approve", Object.assign(SINIT(), {imgSec: "sec-1", imgPath: {"img-1": "chapters/01/images/sec-1"}}));

  // a) Die Prüfung vor der Freigabe nennt Größe, Unterschrift und Alternativtext.
  const vor = await f.approvalState({kind: "image", image_id: "img-1"});
  assert.equal(vor.v.target, "img-1");
  assert.deepEqual(plain(vor.checks.filter(c => c.CHECK_STATE === "block")), [], "nichts hindert die Freigabe");
  assert.ok(vor.checks.some(c => /1800 px/.test(c.CHECK_TEXT)));

  // b) Freigeben: `status: approved` in der Bildbeschreibung, Eintrag der Art `image` im Protokoll.
  await f.approve({kind: "image", image_id: "img-1", expected_head_sha: HEAD40});
  const frei = commitOf(book, "approval.confirm").pop();
  assert.ok(frei, "die Freigabe geht als approval.confirm ins Buch");
  assert.equal(frei.files.find(x => x.path === "chapters/01/images/sec-1/img-1.yml").content.match(/^status: (\w+)/m)[1], "approved");
  const protokoll = ctx.window.jsyaml.load(book.text("approvals.yml"));
  assert.deepEqual(plain(protokoll.entries.map(e => [e.kind, e.id, e.action])), [["image", "img-1", "granted"]]);
  assert.equal(book.text("chapters/01/images/sec-1/img-1.png"), "binär", "die Bilddatei bleibt unberührt");

  // c) Zweimal freigeben geht nicht; zurücknehmen setzt den Entwurf und schreibt den Widerruf.
  const doppelt = await f.approvalState({kind: "image", image_id: "img-1"});
  assert.ok(doppelt.checks.some(c => c.CHECK_STATE === "block" && /bereits freigegeben/.test(c.CHECK_TEXT)));
  await f.approve({kind: "image", image_id: "img-1", revoke: true, expected_head_sha: HEAD40});
  assert.equal(book.text("chapters/01/images/sec-1/img-1.yml").match(/^status: (\w+)/m)[1], "draft", "zurücknehmen heißt Entwurf");
  const nach = ctx.window.jsyaml.load(book.text("approvals.yml"));
  assert.deepEqual(plain(nach.entries.map(e => e.action)), ["granted", "revoked"]);
  console.log("✓ Bildfreigabe (#1894, Q558): Freigeben und Zurücknehmen mit Eintrag der Art image im Protokoll");
}

/* ---------- 6. Assistenten-Fragen, Glossar, Bildauftrag (#1873, Q560) ---------- */
async function assistentFall(book) {
  const ports = gitPorts(book);
  /* Dateien des Programms selbst (Vorlagen, Manifest) kommen aus dem Repository. */
  ports.git.getFile = async (p, ref) => {
    /* Der Standard-Branch ist hier die Bibliothek: er trägt kein Manuskript, sondern die Vorlage des Buchs. */
    if (p === "ghostwriter.yml" && ref === "main")
      return {text: fs.readFileSync(path.join(ROOT, "templates/ghostwriter-starter.yml"), "utf8"), sha: "sha-lib", commit: HEAD40};
    if (/^(templates\/|ghostwriter-manifest\.yml$)/.test(p)) {
      try { return {text: fs.readFileSync(path.join(ROOT, p), "utf8"), sha: "sha-" + p, commit: HEAD40}; }
      catch (e) { throw {status: 404, message: "Not Found: " + p}; }
    }
    return book.getFile(p);
  };
  const ctx = kontext({GW_PORTS: ports});
  const a = laden(ctx, ["ki-web.js", "buch-anlegen-web.js", "matter-web.js", "matter-bearbeiten-web.js", "matter-glossar-web.js", "bilder-web.js"],
    "bookWizardSteps, bookWizardAction, bookWizardFields, bookCreate, matterGlossarySuggest, matterSuggestTake, imgPromptText",
    Object.assign(SINIT(), {lib: {books: [], series: []}, bookAnswers: {}, bookSkip: {}}));

  // a) Glossar-Vorschläge über den KI-Weg (Dienst nachgebildet), aufgenommen wird nur Angehaktes.
  Sset(ctx, {sample: async () => ({text: "Mole | Ein Hafenbauwerk aus Stein. | 1.1\nBrand | Ein Feuer im Hafen. | 1.2", model: "claude-x"})});
  await a.matterGlossarySuggest({matter_id: "glossary"});
  assert.equal(Sget(ctx, "S.glossSuggest.items.length"), 2, "beide Vorschläge stehen bereit");
  await a.matterSuggestTake([0]);
  const gl = commitOf(book, "matter.glossary.update").pop();
  assert.ok(gl, "die Auswahl geht als matter.glossary.update ins Buch");
  assert.match(gl.files[0].content, /Mole: Ein Hafenbauwerk aus Stein\./);
  assert.match(gl.files[0].content, /Hafen: Anlegeplatz für Schiffe\./, "der vorhandene Begriff bleibt");
  assert.ok(!/Brand:/.test(gl.files[0].content), "nicht Angehaktes bleibt draußen");

  // b) Assistenten-Fragen: Antworten landen im neuen Buch, Übersprungenes schreibt kein Feld.
  const steps = await a.bookWizardSteps("main");
  assert.ok(steps.length >= 3, "die Vorlage liefert die Schritte");
  const s1 = steps[0], frage = s1.questions.find(q => q.options && q.options.length) || s1.questions[0];
  await a.bookWizardAction({step: s1.id, answers: {[frage.key]: frage.options ? frage.options[0].value : "de"}});
  const s2 = steps[1];
  await a.bookWizardAction({step: s2.id}, true);
  const felder = a.bookWizardFields(steps, Sget(ctx, "S.bookAnswers"), Sget(ctx, "S.bookSkip"));
  assert.ok(felder.length >= 1, "die Antwort wird zu einem Feld");
  const feld2 = (s2.questions.find(q => q.field) || {}).field;
  assert.ok(!feld2 || !felder.some(([k]) => k === feld2), "Übersprungenes schreibt kein Feld");
  await a.bookCreate({working_title: "Zweites Buch", title_short: "Zweites", author: "Peter", answers: Sget(ctx, "S.bookAnswers"), skipped: Sget(ctx, "S.bookSkip")});
  const neu = commitOf(book, "library.book.create").pop();
  assert.ok(neu, "das Buch wird als library.book.create angelegt");
  const cfgNeu = ctx.window.jsyaml.load(neu.files.find(x => x.path === "ghostwriter.yml").content);
  assert.equal(cfgNeu.project.working_title, "Zweites Buch");
  assert.equal(cfgNeu.project.language, "de", "die Antwort aus dem Assistenten steht im Buch");

  // c) Bildauftrag: derselbe Text wie build_prompt() in scripts/images.py.
  const auftrag = {kind: "illustration", style: "Aquarell", scene: "Der Hafen bei Nacht",
    characters: [{name: "Anna", look: "Wachfrau, dunkler Mantel"}]};
  const web = a.imgPromptText(auftrag);
  const py = pythonJson([
    "import json, sys, tempfile",
    "from pathlib import Path",
    "sys.path.insert(0, '.')",
    "import images",
    "tmp = Path(tempfile.mkdtemp())",
    "chapters = [{'id': 'ch-1', 'title': 'Hafen', 'path': 'chapters/01', 'sections': [{'id': 'sec-1', 'title': 'Nacht', 'path': 'chapters/01/sections/01.md'}]}]",
    "cfg = {'project': {'title': 'T', 'title_short': 'T'}, 'structure': {'chapters': chapters},",
    "  'characters': [{'id': 'char-a', 'name': 'Anna', 'path': 'characters/char-a.md'}], 'images': {'style': 'Aquarell'}}",
    "sec = tmp / 'chapters/01/sections/01.md'; sec.parent.mkdir(parents=True); sec.write_text('---\\nid: sec-1\\n---\\n', encoding='utf-8')",
    "fig = tmp / 'characters/char-a.md'; fig.parent.mkdir(parents=True)",
    "fig.write_text('---\\nid: char-a\\nname: Anna\\nappearance: Wachfrau, dunkler Mantel\\n---\\n', encoding='utf-8')",
    "print(json.dumps({'t': images.build_prompt(tmp, cfg, '1.1', 'Der Hafen bei Nacht', names=['Anna'], kind='illustration')[0]}, ensure_ascii=False))"
  ].join("\n"));
  assert.equal(web, py.t, "die Web-App setzt den Auftrag wie das Skript zusammen");
  assert.match(web, /Figuren \(immer genau so darstellen\)/);
  console.log("✓ Assistent, Glossar, Bildauftrag (#1873, Q560): Antworten im neuen Buch, Vorschläge nur nach Haken, Auftrag wie im Skript");
}

/* ---------- 7. Sammelband (#1579, Q562) ---------- */
async function sammelbandFall(book) {
  const ports = gitPorts(book);
  const innen = ports.git;
  ports.git = Object.assign({}, innen, {
    getFile: async p => {
      if (p === "assistant.yml") return {text: "format: 1\n", sha: "sha-a", commit: HEAD40};
      if (p === ".ghostwriter/plugins/sammelband/plugin.yml")
        return {text: "name: sammelband\nlevel: library\nversion: 0.1.1\ntitle:\n  de: Sammelband\n  en: Collection\n", sha: "sha-p", commit: HEAD40};
      return innen.getFile(p);
    },
    listDir: async d => (d === ".ghostwriter/plugins"
      ? [{name: "sammelband", path: d + "/sammelband", type: "dir"}] : innen.listDir(d))
  });
  const ctx = kontext({GW_PORTS: ports});
  const b = laden(ctx, ["einstellungen-web.js", "bibliothek-reiter-web.js"], "libPluginsData, libPluginToggle", Object.assign(SINIT(), {lib: {books: [], series: []}}));

  // a) Das Plugin steht als bibliotheksweit bereit; eingeschaltet ist es noch nicht.
  const rows = await b.libPluginsData();
  // publish steht daneben als bekanntes bibliotheksweites Plugin da (Q586, #1329), noch ohne Ordner und Eintrag.
  assert.deepEqual(plain(rows.map(r => [r.name, r.level, r.allowed, r.enabled])),
    [["publish", "library", true, false], ["sammelband", "library", true, false]]);

  // b) Ein Klick schreibt `plugins.sammelband.enabled` in assistant.yml.
  await b.libPluginToggle("sammelband", true);
  const schalter = book.calls.filter(c => c.kind === "commit" && c.files.some(f => f.path === "assistant.yml")).pop();
  assert.ok(schalter, "der Schalter geht als Commit in die Bibliothek");
  assert.equal(schalter.action, "assistant.profile.save");
  const y = ctx.window.jsyaml.load(book.text("assistant.yml"));
  assert.equal(y.plugins.sammelband.enabled, true);
  assert.deepEqual(plain((await b.libPluginsData()).map(r => r.name + ":" + r.enabled)), ["publish:false", "sammelband:true"]);

  // c) Der Bau liest die Quellbücher: eine Korrektur dort erscheint im nächsten Bau.
  const r = pythonJson([
    "import hashlib, json, subprocess, sys, tempfile",
    "from pathlib import Path",
    "import yaml",
    "sys.path.insert(0, '.')",
    "import build_collection as bc",
    "tmp = Path(tempfile.mkdtemp()); root = tmp / \"bibliothek\"; root.mkdir()",
    "def git(cwd, *a):",
    "    return subprocess.run([\"git\", \"-C\", str(cwd), *a], capture_output=True, text=True, check=True)",
    "def commit(cwd=None, msg=\"stand\"):",
    "    git(cwd or root, \"add\", \"-A\")",
    "    git(cwd or root, \"-c\", \"user.name=T\", \"-c\", \"user.email=t@example.org\", \"commit\", \"-qm\", msg)",
    "git(root, \"init\", \"-q\"); git(root, \"symbolic-ref\", \"HEAD\", \"refs/heads/main\")",
    "(root / \"ghostwriter-manifest.yml\").write_text(yaml.safe_dump({\"name\": \"Test\", \"version\": \"2.0.0\"}), encoding=\"utf-8\")",
    "(root / \"assistant.yml\").write_text(yaml.safe_dump({\"format\": 1, \"plugins\": {\"sammelband\": {\"enabled\": True}}}), encoding=\"utf-8\")",
    "plug = root / \".ghostwriter/plugins/sammelband\"; plug.mkdir(parents=True)",
    "plugin = {\"name\": \"sammelband\", \"title\": {\"de\": \"Sammelband\", \"en\": \"Collection\"}, \"version\": \"0.1.1\",",
    "          \"ghostwriter\": \">=1.9.29\", \"level\": \"library\", \"kinds\": [\"instructions\", \"data\", \"checks\"], \"data_levels\": [\"library\"]}",
    "(plug / \"plugin.yml\").write_text(yaml.safe_dump(plugin, allow_unicode=True), encoding=\"utf-8\")",
    "for name in (\"ANLEITUNG.md\", \"README.md\", \"README.en.md\"):",
    "    (plug / name).write_text(\"# x\\n\", encoding=\"utf-8\")",
    "(root / \"plugins/sammelband\").mkdir(parents=True)",
    "commit()",
    "chapters = [{\"id\": \"ch-1\", \"title\": \"Hafen\", \"path\": \"chapters/01\",",
    "             \"sections\": [{\"id\": \"sec-1\", \"title\": \"Nacht\", \"path\": \"chapters/01/sections/01.md\"}]}]",
    "work = tmp / \"work-a\"",
    "git(root, \"worktree\", \"add\", \"-q\", \"-b\", \"buch/a\", str(work), \"main\")",
    "(work / \"ghostwriter.yml\").write_text(yaml.safe_dump({\"project\": {\"title\": \"Ostadria\", \"title_short\": \"Ostadria\"},",
    "    \"structure\": {\"chapters\": chapters}}, allow_unicode=True), encoding=\"utf-8\")",
    "def schreib(text):",
    "    sec = work / \"chapters/01/sections/01.md\"; sec.parent.mkdir(parents=True, exist_ok=True)",
    "    sec.write_text(\"---\\nstatus: approved\\napprovals:\\n  section: true\\n---\\n\\n## Manuskript\\n\\n\" + text + \"\\n\", encoding=\"utf-8\")",
    "    ledger = {\"entries\": [{\"kind\": \"section\", \"id\": \"sec-1\", \"action\": \"granted\", \"at\": \"2026-01-01T00:00:00Z\",",
    "                           \"by\": \"test\", \"commit\": \"1234567\",",
    "                           \"note\": \"content_sha256=\" + hashlib.sha256(text.encode(\"utf-8\")).hexdigest()}]}",
    "    (work / \"approvals.yml\").write_text(yaml.safe_dump(ledger, allow_unicode=True, sort_keys=False), encoding=\"utf-8\")",
    "schreib(\"Der Hafen lag still.\")",
    "commit(work, \"Buch angelegt\"); git(root, \"worktree\", \"remove\", \"--force\", str(work))",
    "band = {\"title\": \"Nordadria\", \"source\": \"latest\", \"parts\": [{\"book\": \"buch/a\", \"chapter\": \"ch-1\"}]}",
    "(root / \"plugins/sammelband/nordadria.yml\").write_text(yaml.safe_dump(band, allow_unicode=True, sort_keys=False), encoding=\"utf-8\")",
    "commit(msg=\"Sammelband\")",
    "import excerpt",
    "def bau_text():",
    "    req, _ = bc._excerpt_request(root, bc.load_band(root, \"nordadria\"), \"latest\")",
    "    with tempfile.TemporaryDirectory(prefix=\"gw-sb-\") as wt:",
    "        sources = [excerpt.load_book(root, s[\"book\"], wt) for s in req[\"excerpt\"][\"sources\"]]",
    "        parts, skipped, _ = excerpt.build_parts(root, req[\"excerpt\"], sources)",
    "        return \" \".join(p[2] for p in parts), skipped",
    "erster, _ = bau_text()",
    "work = tmp / \"work-b\"; git(root, \"worktree\", \"add\", \"-q\", str(work), \"buch/a\")",
    "schreib(\"Der Hafen lag ganz still, ohne Nebel.\")",
    "commit(work, \"Korrektur im Quellbuch\"); git(root, \"worktree\", \"remove\", \"--force\", str(work))",
    "zweiter, skipped = bau_text()",
    "print(json.dumps({\"erster\": erster, \"zweiter\": zweiter, \"enabled\": bc.enabled(root), \"skipped\": skipped}, ensure_ascii=False))"
  ].join("\n"));
  assert.equal(r.enabled, true, "der Sammelband ist eingeschaltet");
  assert.match(r.erster, /Der Hafen lag still\./, "der Bau liest das Quellbuch");
  assert.match(r.zweiter, /ganz still, ohne Nebel/, "die Korrektur im Quellbuch erscheint im nächsten Bau");
  assert.ok(!/Der Hafen lag still\. Nebel/.test(r.zweiter), "der alte Stand steht nicht mehr im Bau");
  assert.deepEqual(plain(r.skipped), [], "kein Abschnitt wird stillschweigend ausgelassen");
  console.log("✓ Sammelband (#1579, Q562): Einschalten per Klick, Bau liest die Quellbücher, Korrektur erscheint");
}

/* ---------- 8. Gesamtabnahme Knopf-Inventar (#1873, Q564) ---------- */
function abnahmeFall() {
  const inv = JSON.parse(fs.readFileSync(path.join(ROOT, "apps/claude/aktionen.json"), "utf8")).actions;
  const webSrc = fs.readdirSync(WEB).filter(n => n.endsWith(".js")).map(n => fs.readFileSync(path.join(WEB, n), "utf8")).join("\n");
  const web = Object.keys(inv).filter(k => inv[k].state === "web");
  assert.deepEqual(web.filter(k => !webSrc.includes(`"${k}"`)), [], "jede Aktion mit Zustand web hat eine Funktion in apps/web");
  const alt = v => /^\d+\.\d+\.\d+$/.test(String(v)) && (Number(String(v).split(".")[0]) < 2);
  assert.deepEqual(Object.entries(inv).filter(([, e]) => e.state === "spaeter" && alt(e.version)).map(([k]) => k), [],
    "nichts aus 2.0.0 bleibt auf „später“");
  for (const [k, e] of Object.entries(inv)) assert.ok(e.reason && e.reason.de && e.reason.en, k + ": Begründung fehlt");
  console.log(`✓ Gesamtabnahme Knopf-Inventar (#1873, Q564): ${Object.keys(inv).length} Aktionen, ${web.length} in der Web-App bedient, keiner ohne Begründung`);
}

/* ------------------------------------------------------------------ */

(async () => {
  const book = buch();
  const {anecdote} = await gespraechFall(book);
  await anekdotenFall(book, anecdote);
  await analyseFall(book);
  await nachpruefungFall(book);
  await bildfreigabeFall(book);
  await assistentFall(book);
  await sammelbandFall(book);
  abnahmeFall();
  console.log("✓ Integrationsprüfung 2.0.0: alle prüfbaren Fälle grün; blockierte Pakete sind oben benannt");
})().catch(e => { console.error(e); process.exit(1); });
