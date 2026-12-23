// Integrationsprüfung 1.9.27 (Q503, Muster Q493/#1793): die sechs Pakete der Welle in einem Durchlauf –
// Lesen (Kapitel als ein Dokument, Abschnitt allein, Fassung benannt, Knöpfe in beiden Ansichten),
// Warntext-Kontrast (#1800), Jahre vor Christus in Python und Web gleich gerechnet (#1204), Überschriften
// beider Werte im Seitenbau (#1400), Wecktext (nur freigegebene Zeilen wecken, #1609) und die beiden
// KI-Verbindungen B1/B2 mit nachgebildeten Antworten (#1712, #1713).
// Die Fälle laufen gegen die echten Module; Netz, DOM, Git und die OpenHands-API sind nur Attrappen.
// Kein Modellaufruf, kein Provider-Lauf, kein Schlüssel. Aufruf: node tests/release-1927-integration.test.cjs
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
const PYTHON = process.env.PYTHON || "python3";
const ENV = Object.assign({}, process.env, {GHOSTWRITER_DEFAULT_BRANCH: "main", SECRETS_PRESENT: "{}"});
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const tmp = prefix => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

function git(cwd, ...args) {
  const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.org", ...args], {cwd, encoding: "utf8"});
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout;
}

function python(script, ...args) {
  return spawnSync(PYTHON, [path.join(ROOT, "scripts", script), ...args], {encoding: "utf8", env: ENV, cwd: ROOT});
}

/* Führt Python-Code im Ordner scripts/ aus: dort liegen die Module, die die Prüfung liest. */
function pythonCode(code) {
  const r = spawnSync(PYTHON, ["-c", code], {encoding: "utf8", env: ENV, cwd: path.join(ROOT, "scripts")});
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return r.stdout.trim();
}

/* ---------- 1. Lesen (#1034, Q497) ---------- */
const SEC1 = "---\nid: sec-1\nstatus: writing\n---\n\n## Manuskript\n\nErster Absatz mit **fettem** Wort.\n\n![Der Hund](bild:img-0001-hund)\n\nZweiter Absatz.\n";
const SEC2 = "---\nid: sec-2\n---\n\n## Manuskript\n\nText mit Bild in der Zeile ![](bild:img-0002-plan) und weiter.\n";
const SEC3 = "---\nid: sec-3\n---\n\n## Manuskript\n\nDritter Abschnitt.\n";
const IMG1 = "id: img-0001-hund\nsection_id: sec-1\nfile: img-0001-hund.png\ncaption: Hund am Kai\nstatus: approved\nai_generated: true\nsource: chat\nposition: top-center\nwidth_pct: 60\n";
const IMG2 = "id: img-0002-plan\nsection_id: sec-2\nfile: img-0002-plan.jpg\ncaption: Plan der Bucht\nstatus: draft\nai_generated: false\nsource: own\n";
const IMG3 = "id: img-0003-nirgends\nsection_id: sec-1\nfile: img-0003-nirgends.png\ncaption: Nicht im Text\nstatus: draft\nai_generated: false\nsource: own\n";
const GLIEDERUNG = [
  {id: "ch-1", path: "chapters/01", title: "Ankunft", sections: [
    {id: "sec-1", title: "Am Hafen", path: "chapters/01/sections/01.md"},
    {id: "sec-2", title: "Die Bucht", path: "chapters/01/sections/02.md"},
    {id: "sec-3", title: "Am Abend", path: "chapters/01/sections/03.md"}]},
  {id: "ch-2", path: "chapters/02", title: "Abschied", sections: [
    {id: "sec-9", title: "Abfahrt", path: "chapters/02/sections/01.md"}]}];
const LESEN_FILES = {
  "chapters/01/sections/01.md": SEC1, "chapters/01/sections/02.md": SEC2, "chapters/01/sections/03.md": SEC3,
  "chapters/01/images/sec-1/img-0001-hund.yml": IMG1, "chapters/01/images/sec-1/img-0003-nirgends.yml": IMG3,
  "chapters/01/images/sec-2/img-0002-plan.yml": IMG2};

function fakeEl(extra) {
  const e = Object.assign({
    children: [], dataset: {}, className: "", innerHTML: "", textContent: "", title: "", type: "", disabled: false,
    appendChild(c) { e.children.push(c); return c; },
    insertBefore(c, ref) { const i = ref === undefined ? -1 : e.children.indexOf(ref); e.children.splice(i < 0 ? e.children.length : i, 0, c); return c; },
    querySelector() { return null; }}, extra || {});
  return e;
}

function lesenCtx(files, document) {
  const ctx = {
    S: {owner: "o", repo: "r", readRef: "ghostwriter/buch/x", book: {branch: "buch/x"}, head: "abcdef1234567890",
      pr: null, stale: 0, sec: null, cfg: {}},
    window: {}, esc: String, plural: (n, one, many) => `${n} ${n === 1 ? one : many}`,
    errText: e => (e && e.message) || String(e), gwNetErr: () => false, stamp: () => "1.12.2026, 10:00 Uhr",
    crumbs() {}, busy() {}, show() {}, $: () => null,
    workOf: b => b.work_branch || "ghostwriter/" + b.branch,
    chapters: () => ctx.S.struct || [],
    allSecs: () => (ctx.S.struct || []).flatMap(c => (c.sections || []).map(s => ({c, s}))),
    getFile: async p => { const f = files[p]; if (f == null) throw {status: 404, code: "http_404", message: "Not Found"}; return {text: f}; },
    listDir: async d => Object.keys(files).filter(k => k.startsWith(d + "/")).map(k => ({name: k.slice(d.length + 1), path: k})),
    msOf: t => { const k = "\n## Manuskript\n", i = t.indexOf(k); return i < 0 ? "" : t.slice(i + k.length).trim(); },
    hwPath: sid => "hinweisliste/" + sid + ".yml",
    hwParse: () => ({notes: [], section: ""}), hwBase: async () => "sha256:0123456789abcdef",
    hwSave: async () => ({pr: {number: 3}}), hwNew: (kind, text, anchor) => ({id: "hw-11223344", kind, text, anchor, state: "open"}),
    hwAnchorFor: () => ({anchor: {quote: "Stelle"}}), anchorOf: () => ({quote: "Stelle"}),
    hwResolve: () => ({status: "found", from: 0, to: 5}), hwDescribe: () => "",
    HW: {sid: "", path: "", error: ""}, needWrite() {},
    GW_PORTS: {git: {getBlob: async p => {
      if (/0003|fehlt/.test(p)) throw {message: "nicht ladbar"};
      return {b64: "iVBORw0KGgo=", mime: "image/png"};
    }}, afterRender: null},
    console, setTimeout, clearTimeout
  };
  if (document) ctx.document = document;
  vm.createContext(ctx);
  vm.runInContext(read("vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("lesen-web.js") + `
this.api = {lesenTarget, lesenLoad, lesenKopf};`, ctx);
  ctx.S.struct = GLIEDERUNG;
  return ctx;
}

async function lesenFall() {
  const ctx = lesenCtx(LESEN_FILES);
  const kap = ctx.api.lesenTarget({kind: "chapter", id: "ch-1"});
  assert.equal(kap.kind, "chapter");
  assert.equal(kap.chapterTitle, "Ankunft");
  assert.equal(JSON.stringify(kap.secs.map(s => s.no + " " + s.title)),
    JSON.stringify(["1.1 Am Hafen", "1.2 Die Bucht", "1.3 Am Abend"]), "Kapitel: alle Abschnitte in Buchreihenfolge");
  const ein = ctx.api.lesenTarget({kind: "section", id: "sec-2"});
  assert.equal(ein.kind, "section");
  assert.equal(ein.secs.length, 1, "Abschnitt lesen zeigt genau einen Abschnitt");
  assert.equal(ein.secs[0].id, "sec-2");

  const d = await ctx.api.lesenLoad(kap);
  assert.equal(JSON.stringify(d.secs.map(r => r.id)), JSON.stringify(["sec-1", "sec-2", "sec-3"]));
  assert.equal(d.ref, "ghostwriter/buch/x", "gelesen wird die eine Fassung");
  assert.equal(d.head, "abcdef1234567890");
  assert.equal(d.secs[0].figures[0].caption, "Der Hund");
  assert.equal(d.secs[0].figures[0].position, "top-center");
  assert.equal(d.secs[0].figures[0].width, 60);
  assert.match(d.secs[0].figures[0].url, /^data:image\/png;base64,/, "Bild über den angemeldeten Zugriff");
  assert.ok(d.problems.some(p => /img-0003-nirgends/.test(p) && /nicht im Text eingebunden/.test(p)),
    "nicht eingebundenes Bild wird genannt, nicht gezeigt");
  const kopf = ctx.api.lesenKopf(kap, d);
  assert.match(kopf, /Gelesene Fassung: Arbeitsstand <code>ghostwriter\/buch\/x<\/code>, Commit <code>abcdef1<\/code>/);
  assert.match(kopf, /Kapitel 1: Ankunft/);
  assert.match(kopf, /3 Abschnitte/);

  const ohne = lesenCtx({});
  const kap2 = ohne.api.lesenTarget({kind: "chapter", id: "ch-2"});
  const d2 = await ohne.api.lesenLoad(kap2);
  assert.equal(d2.secs[0].err, "nicht gefunden");
  assert.match(ohne.api.lesenKopf(kap2, d2), /Nicht vollständig/, "Teilfehler stehen im Kopf, der Rest bleibt lesbar");

  /* Knöpfe: die beiden Ansichten tragen ihren Einstieg, ohne eigene Ansichtslogik. */
  const ziel = fakeEl();
  const wrapK = fakeEl({dataset: {chapterId: "ch-1"},
    querySelector: sel => sel === "[data-gw-sections]" ? ziel : null});
  const rootK = fakeEl({querySelector: sel => sel === "#gw-kapitel" ? wrapK : null});
  const document = {addEventListener() {}, createElement: tag => fakeEl({tagName: tag})};
  const mitDom = lesenCtx(LESEN_FILES, document);
  mitDom.GW_PORTS.afterRender("kapitelansicht", rootK);
  const bar = ziel.children[0], knopfK = bar && bar.children[0];
  assert.ok(knopfK, "die Kapitelansicht bekommt ihren Lese-Einstieg");
  assert.equal(knopfK.dataset.lesen, "chapter");
  assert.match(knopfK.innerHTML, /Kapitel lesen/);
  assert.equal(knopfK.disabled, false);
  assert.match(knopfK.title, /Alle 3 Abschnitte/, "der Knopf sagt, was gelesen wird");

  const row = fakeEl();
  const bilder = fakeEl({dataset: {a: "view.images"}});
  bilder.parentElement = row;
  const wrapA = fakeEl({dataset: {sectionId: "sec-2"},
    querySelector: sel => sel === '.gw-sq[data-a="view.images"]' ? bilder : null});
  const rootA = fakeEl({querySelector: sel => sel === "#gw-abschnitt" ? wrapA : null});
  mitDom.GW_PORTS.afterRender("abschnitt-bearbeiten", rootA);
  const knopfA = row.children[0];
  assert.ok(knopfA, "die Abschnittsansicht bekommt ihren Lese-Einstieg");
  assert.equal(knopfA.dataset.lesen, "section");
  assert.match(knopfA.innerHTML, /Abschnitt lesen/);
  assert.equal(knopfA.dataset.section, "sec-2");

  const src = read("index.src.html");
  assert.match(src, /^@@include lesen\.css@@$/m, "lesen.css steht im Bau");
  assert.match(src, /^@@include lesen-web\.js@@$/m, "lesen-web.js steht im Bau");
  assert.match(read("lesen.css"), /\.gw-lesen-doc\{max-width:68ch/, "eigene Lesebreite");
  console.log("✓ Lesen: Kapitel als ein Dokument, Abschnitt allein, Fassung und Teilfehler benannt, Knöpfe in beiden Ansichten");
}

/* ---------- 2. Kontrast des Warntexts (#1800, Q498) ---------- */
function token(body, name) {
  const m = String(body).match(new RegExp("--" + name + ":([^;}]+)"));
  return m ? m[1].trim() : null;
}
const perTheme = (value, theme) => {
  const m = String(value).match(/light-dark\(\s*([^,]+),\s*([^)]+)\)/);
  return (m ? (theme === "light" ? m[1] : m[2]) : String(value)).trim();
};
const hex = s => {
  const m = String(s).trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  assert.ok(m, "keine Farbe: " + s);
  const v = m[1].length === 3 ? m[1].split("").map(c => c + c).join("") : m[1];
  return [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255);
};
const ratioHex = (a, b) => {
  const [x, y] = [a, b].map(v => {
    const [r, g, bl] = hex(v).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * bl;
  }).sort((p, q) => q - p);
  return (x + .05) / (y + .05);
};

function kontrastFall() {
  const appCss = fs.readFileSync(path.join(WEB, "..", "shared", "app.css"), "utf8");
  const varianten = read("design-varianten.css");
  const tokenText = appCss.slice(0, appCss.indexOf(":root[data-theme=light]"));
  const basis = token(tokenText, "status-warn-text");
  assert.match(basis, /^light-dark\(#/, "der Warntext ist je Thema gesetzt, nicht ein einzelner Wert (#1800)");
  const gemessen = [];
  for (const design of ["standard", "papier", "kontrast", "ozean"]) {
    const m = design === "standard" ? null : varianten.match(new RegExp(':root\\[data-design="' + design + '"\\]\\{([^}]*)\\}'));
    const own = m ? m[1] : "";
    const wert = name => token(own, name) || token(tokenText, name);
    for (const theme of ["light", "dark"]) {
      const fg = perTheme(wert("status-warn-text"), theme), bg = perTheme(wert("surface-1"), theme);
      const ziel = design === "kontrast" ? 7 : 4.5, v = ratioHex(fg, bg);
      assert.ok(v + 1e-9 >= ziel, `${design}/${theme}: ${fg} auf ${bg} = ${v.toFixed(2)}:1, Ziel ${ziel}:1`);
      gemessen.push(`${design}/${theme} ${v.toFixed(2)}`);
    }
  }
  const standardDunkel = Number(gemessen[1].split(" ")[1]);
  assert.ok(standardDunkel >= 4.5, `der gemeldete Fall (Standard, dunkles Thema) liegt bei ${standardDunkel}:1`);
  console.log(`✓ Kontrast: Warntext in acht Kombinationen über der Schwelle (${gemessen.join(", ")})`);
}

/* ---------- 3. Jahre vor Christus (#1204, Q500) ---------- */
function vorChristusFall() {
  const py = JSON.parse(pythonCode(`
import json
import chronology as c
out = {"ordinal": c.ordinal(-57, 5, 12), "iso": c.iso(c.ordinal(-57, 5, 12)),
       "label": c.date_text_label("-0058-05-12"), "label_en": c.date_text_label("-0058-05-12", "en"),
       "year": c.year_label(-57), "year_en": c.year_label(-57, "en")}
try:
    c.parse_date("0000")
    out["zero"] = "angenommen"
except ValueError as e:
    out["zero"] = str(e)
eintraege = [{"id": "a", "date": "0058"}, {"id": "b", "date": "-0058"}, {"id": "c", "date": "-0044"}]
out["sortiert"] = [e["id"] for e in sorted(eintraege, key=c.sort_key)]
print(json.dumps(out, ensure_ascii=False))
`));
  assert.equal(py.label, "12. Mai 58 v. Chr.");
  assert.equal(py.label_en, "12 May 58 BC");
  assert.equal(py.year, "58 v. Chr.");
  assert.equal(py.year_en, "58 BC");
  assert.equal(py.iso, "-0058-05-12", "gespeichert wird die historische Zählung mit Vorzeichen");
  assert.equal(py.zero, "kein Jahr 0", "0000 wird abgelehnt");
  assert.deepEqual(py.sortiert, ["b", "c", "a"], "Python sortiert über die Zeitenwende");

  const ctx = {console};
  vm.createContext(ctx);
  vm.runInContext(read("buch-chronologie-web.js") + "\nthis.C = GW_CHRONO;", ctx);
  const C = ctx.C;
  assert.equal(C.ordinal(-57, 5, 12), py.ordinal, "Web und Python rechnen dieselbe Tagesnummer");
  assert.equal(C.iso(py.ordinal), py.iso);
  assert.equal(C.label("-0058-05-12"), py.label);
  assert.equal(C.label("-0058-05-12", "en"), py.label_en);
  assert.equal(C.yearLabel(-57), py.year);
  assert.equal(C.yearLabel(-57, "en"), py.year_en);
  assert.equal(C.parse("0000"), null, "auch im Web gibt es kein Jahr 0");
  const sortiert = C.sort([{id: "a", date: "0058"}, {id: "b", date: "-0058"}, {id: "c", date: "-0044"}], null);
  assert.equal(JSON.stringify(sortiert.map(e => e.id)), JSON.stringify(py.sortiert), "gleiche Reihenfolge wie Python");
  const ticks = C.ticks(C.ordinal(-58, 1, 1), C.ordinal(2, 1, 1), 8);
  assert.ok(ticks.length >= 2, "die Achse hat Striche");
  assert.equal(ticks.some(t => t.year === 0), false, "die Achse lässt das Jahr 0 aus");
  assert.ok(ticks.some(t => /v\. Chr\./.test(t.label)) && ticks.some(t => !/v\. Chr\./.test(t.label)),
    "die Achse beschriftet beide Seiten der Zeitenwende");
  console.log("✓ v. Chr.: Anzeige, Ablehnung von 0000, Sortierung und Achse in Python und Web gleich");
}

/* ---------- 4. Überschriften beider Werte (#1400, Q501) ---------- */
function seitenRepo(extra) {
  const dir = tmp("gw-release-1927-buch-");
  git(dir, "init", "-q", "-b", "main", ".");
  git(dir, "commit", "-q", "--allow-empty", "-m", "leer");
  git(dir, "checkout", "-q", "-b", "buch/probe");
  fs.writeFileSync(path.join(dir, "ghostwriter.yml"),
    "project:\n  title: Probe\n  title_short: Probe\npublic:\n  show: true\n  content: draft\n  theme: neutral\n" + extra +
    "structure:\n  chapters:\n  - id: ch-01\n    title: Ankunft\n    path: chapters/01\n    status: approved\n"
    + "    sections:\n    - id: sec-01-01\n      title: Am Hafen\n      path: chapters/01/sections/01.md\n"
    + "    - id: sec-01-02\n      title: Die Bucht\n      path: chapters/01/sections/02.md\n", "utf8");
  fs.mkdirSync(path.join(dir, "chapters", "01", "sections"), {recursive: true});
  for (const [file, id, number, title, text] of [
    ["01.md", "sec-01-01", "1.1", "Am Hafen", "Ein Satz über den Hafen."],
    ["02.md", "sec-01-02", "1.2", "Die Bucht", "Ein Satz über die Bucht."]])
    fs.writeFileSync(path.join(dir, "chapters", "01", "sections", file),
      `---\nid: ${id}\nnumber: "${number}"\ntitle: ${title}\nstatus: draft\nfact_check: optional\n`
      + `approvals:\n  writing: true\n  section: false\n---\n\n## Manuskript\n\n${text}\n`, "utf8");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "Buch");
  return dir;
}

function ueberschriftenFall() {
  const repo = seitenRepo("");
  const ohne = seitenRepo("typesetting:\n  number_headings: false\n");
  const mit = tmp("gw-release-1927-site-mit-"), ohneOut = tmp("gw-release-1927-site-ohne-");
  try {
    for (const [quelle, ziel] of [[repo, mit], [ohne, ohneOut]]) {
      const r = python("build_site.py", quelle, "-o", ziel, "--repo", "peter/buecher", "--namespace", "refs/heads");
      assert.equal(r.status, 0, r.stderr);
    }
    const seiteMit = fs.readFileSync(path.join(mit, "buch/probe/1-1.html"), "utf8");
    const seiteOhne = fs.readFileSync(path.join(ohneOut, "buch/probe/1-1.html"), "utf8");
    assert.match(seiteMit, /<h1>1\.1 Am Hafen<\/h1>/, "Vorgabe: die Nummer steht in der Überschrift");
    assert.match(seiteOhne, /<h1>Am Hafen<\/h1>/, "number_headings: false nimmt die Nummer aus der Überschrift");
    assert.doesNotMatch(seiteOhne, /1\.1/, "keine Nummer im Abschnittstext");
    for (const seite of [path.join(mit, "buch/probe/1-1.html"), path.join(ohneOut, "buch/probe/1-1.html")])
      assert.ok(fs.existsSync(seite), "der Dateiname behält die Nummer (1-1.html)");
    assert.match(fs.readFileSync(path.join(ohneOut, "buch/probe/index.html"), "utf8"),
      /href="1-1\.html">Am Hafen</, "Inhaltsverzeichnis ohne Nummer, Verweis unverändert");
    assert.match(fs.readFileSync(path.join(mit, "buch/probe/index.html"), "utf8"),
      /href="1-1\.html">1\.1 Am Hafen</, "Inhaltsverzeichnis mit Nummer");
    console.log("✓ Überschriften: beide Werte im Seitenbau, ID und Dateiname behalten die Nummer");
  } finally {
    for (const d of [repo, ohne, mit, ohneOut]) fs.rmSync(d, {recursive: true, force: true});
  }
}

/* ---------- 5. Wecktext (#1609, Q502) ---------- */
function weckFall() {
  const ergebnis = JSON.parse(pythonCode(`
import json
from datetime import datetime, timezone
import session_watch as w

QUEUE = """
| Q | Issue | Auftrag | Stufe | Dateien | Hängt ab von | Welle | Coder | Abnahme | Stand |
|---|---|---|---|---|---|---|---|---|---|
| Q900 | #1 | nur zugewiesen | klein | – | – | W1 | GW-CODE | – | angelegt |
| Q901 | #2 | freigegeben | klein | – | – | W1 | GW-CODE | – | freigegeben |
| Q902 | #3 | in Arbeit | klein | – | – | W1 | GW-CODE | – | in Arbeit |
"""
out = {"zeilen": {r: [list(z) for z in zs] for r, zs in w.freigegebene_zeilen(w.queue_zeilen(QUEUE)).items()}}

def lauf(sitzungen, issues, jetzt, queue=QUEUE):
    gesendet = []
    w.sitzungen_laden = lambda k: sitzungen
    w.offene_issues = lambda repo: issues
    w.verteil_text = lambda repo: queue
    w.rumpf_text = lambda repo: ""
    w.gruene_prs = lambda repo: []
    w.version_aus_manifest = lambda pfad="ghostwriter-manifest.yml": ""
    w.meilenstein_offen = lambda repo, v: 0
    w.wecken = lambda s, text, key, dry=False: (gesendet.append(text), (True, "geweckt"))[1]
    protokoll = w.lauf("peter/x", "k", jetzt=jetzt)
    return {"protokoll": protokoll, "gesendet": gesendet}

schlafend = [{"id": "s1", "title": "GW-CODE: Prüfung", "execution_status": "finished",
              "updated_at": "2026-12-20T10:00:00Z", "sandbox_status": "PAUSED"}]
issues = [{"number": 1}, {"number": 2}, {"number": 3}]
out["ruhend"] = lauf(schlafend, issues, datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc))
frisch = [{"id": "s1", "title": "GW-CODE: Prüfung", "execution_status": "idle",
           "updated_at": "2026-12-20T11:58:20Z", "sandbox_status": "RUNNING"}]
out["frisch"] = lauf(frisch, issues, datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc))
nurLabel = [{"number": 1, "labels": [{"name": "in-arbeit:gw-code"}]}]
out["nurLabel"] = lauf(schlafend, nurLabel, datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc),
                       queue=QUEUE.split("| Q901")[0] + "\\n")
print(json.dumps(out, ensure_ascii=False))
`));
  assert.deepEqual(ergebnis.zeilen["GW-CODE"].map(z => z[0]), ["Q901", "Q902"],
    "die nur zugewiesene Zeile ist nicht freigegeben");
  const text = ergebnis.ruhend.gesendet.join("\n");
  assert.match(text, /Q901 #2 \(freigegeben\)/, "die freigegebene Zeile steht im Wecktext");
  assert.match(text, /Q902 #3 \(in Arbeit\)/);
  assert.doesNotMatch(text, /Q900/, "die nur zugewiesene Zeile weckt niemanden (#1609)");
  assert.ok(ergebnis.ruhend.protokoll.some(z => /^GW-CODE: geweckt/.test(z)));
  assert.ok(ergebnis.ruhend.protokoll.some(z => /^GW-CODE-2: nicht geweckt \(keine freigegebene Zeile\)/.test(z)),
    "ohne Zeile bleibt die Rolle still und der Grund steht im Protokoll");
  assert.ok(ergebnis.frisch.protokoll.some(z => /^GW-CODE: nicht geweckt \(vor \d+ s aktiv\)/.test(z)),
    "eine gerade aktive Sitzung wird nicht geweckt");
  assert.equal(ergebnis.frisch.gesendet.length, 0);
  assert.ok(ergebnis.nurLabel.protokoll.some(z => /^GW-CODE: nicht geweckt \(keine freigegebene Zeile; Label ohne Zeile an #1\)/.test(z)),
    "ein Label allein weckt nicht, der Grund nennt das Label");
  console.log("✓ Wecktext: nur freigegebene Zeilen, Gründe im Protokoll, frische Sitzung bleibt ungeweckt");
}

/* ---------- 6. KI-Verbindungen B1/B2 (#1712, #1713, Q499) ---------- */
const KI = {
  openai: {key: "sk-proj-release-1927-1234567890", datei: ["ai/provider-core-web.js", "ai/connectoren-aufruf-web.js",
    "ai/executor-web.js", "ai/openai-web.js", "ai/anthropic-auftraege-web.js"],
    send: "gwOpenaiSend", check: "gwOpenaiCheck", executor: "gwOpenaiExecutor", schluessel: "openaiKey",
    liste: /\/v1\/models$/, anfrage: "https://api.openai.com/v1/responses", art: "OpenAI",
    system: {chat: /Antworte knapp und auf Deutsch/, recherche: /Nenne zu jeder Aussage eine Quelle/,
      analyse: /Nenne konkrete Stellen mit kurzem Zitat/, kapitel: /Gib ausschließlich den überarbeiteten Text zurück/,
      figur: /antwortest in ihrer Stimme, in der ersten Person/}},
  google: {key: "AIzaSyRelease1927TestKey1234567890", datei: ["ai/provider-core-web.js", "ai/executor-web.js",
    "ai/google-web.js", "ai/anthropic-auftraege-web.js"],
    send: "gwGoogleSend", check: "gwGoogleCheck", executor: "gwGoogleExecutor", schluessel: "googleKey",
    liste: /\/models\?pageSize=/, anfrage: /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-[^:]+:generateContent$/,
    art: "Google", system: null}
};

function kiCtx(provider, o) {
  o = o || {};
  const p = KI[provider], calls = [], git = [];
  const speicher = Object.assign({},
    o.speicher === undefined ? {"gw.ki.keys": JSON.stringify({[provider === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY"]: p.key})} : o.speicher);
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    URIError, setTimeout, clearTimeout, AbortController,
    store: {get: k => (k in speicher ? speicher[k] : null), set: (k, v) => { speicher[k] = String(v); }},
    GW_PORTS: {git: {
      pushFiles: async (branch, files, message, action) => { git.push({art: "push", branch, files, message, action}); },
      createPR: async opts => { git.push({art: "pr", opts}); return {html_url: "https://example.invalid/pr/1"}; }}},
    fetch: async (url, init) => {
      calls.push({url: String(url), init: init || {}});
      if (p.liste.test(String(url))) return provider === "openai"
        ? {ok: true, status: 200, json: async () => ({object: "list", data: [{id: "gpt-4o-mini", object: "model"}]})}
        : {ok: true, status: 200, json: async () => ({models: [{name: "models/gemini-2.0-flash", displayName: "gemini-2.0-flash",
          inputTokenLimit: 1000000, outputTokenLimit: 8192, supportedGenerationMethods: ["generateContent"]}]})};
      return provider === "openai"
        ? {ok: true, status: 200, json: async () => ({id: "resp_x", object: "response", status: "completed", model: "gpt-4o-mini",
          output: [{type: "message", role: "assistant", status: "completed", content: [{type: "output_text", text: "Antwort."}]}],
          usage: {input_tokens: 5, output_tokens: 2, total_tokens: 7}})}
        : {ok: true, status: 200, json: async () => ({modelVersion: "gemini-2.0-flash",
          candidates: [{content: {parts: [{text: "Antwort."}]}, finishReason: "STOP"}],
          usageMetadata: {promptTokenCount: 5, candidatesTokenCount: 2}})};
    }
  };
  harness.run(ctx, p.datei);
  vm.runInContext("this.api = {" + [p.send, p.check, p.executor, "gwExecutorMake", "gwExecutorCheck"].join(",") + "};", ctx);
  return {api: ctx.api, calls, git, speicher};
}

async function kiFall() {
  const arten = ["chat", "analyse", "recherche", "kapitel", "figur"];
  for (const provider of ["openai", "google"]) {
    const p = KI[provider];
    for (const art of arten) {
      const t = kiCtx(provider);
      const r = await t.api[p.send]({art, text: "Ein Auftrag."});
      assert.equal(r.status, "ok", `${p.art}/${art}: der Lauf endet mit einer Antwort`);
      assert.equal(r.text, "Antwort.", `${p.art}/${art}: die Antwort liegt am Lauf`);
      assert.equal(t.calls.length, 1, `${p.art}/${art}: genau eine Anfrage`);
      if (typeof p.anfrage === "string") assert.equal(t.calls[0].url, p.anfrage, `${p.art}/${art}: der feste Anschluss`);
      else assert.match(t.calls[0].url, p.anfrage, `${p.art}/${art}: der feste Anschluss`);
      assert.equal(t.git.length, 0, `${p.art}/${art}: die Verbindung schreibt nichts`);
      const body = JSON.parse(t.calls[0].init.body);
      if (p.system) assert.match(body.instructions, p.system[art], `OpenAI/${art}: eigener Systemtext`);
      else assert.equal("systemInstruction" in body, false, `Google/${art}: kein Systemtext je Auftragsart (offene Lücke)`);
    }

    /* Ohne Schlüssel ändert sich nichts: keine Anfrage, kein Speichereintrag, kein Lauf. */
    const leer = kiCtx(provider, {speicher: {}});
    const vorher = JSON.stringify(leer.speicher);
    for (const art of arten) {
      const r = await leer.api[p.send]({art, text: "Ein Auftrag."});
      assert.equal(r.status, "error", `${p.art}/${art}: ohne Schlüssel kein Lauf`);
      assert.equal(r.error_class, "auth");
      assert.match(r.message, /Einstellungen › KI/, `${p.art}/${art}: die Meldung nennt den Weg`);
    }
    assert.equal(leer.calls.length, 0, `${p.art}: keine Anfrage ohne Schlüssel`);
    assert.equal(JSON.stringify(leer.speicher), vorher, `${p.art}: der Speicher bleibt unverändert`);
    const ex = leer.api.gwExecutorMake(provider);
    assert.equal(ex.satisfies(p.schluessel), false);
    assert.deepEqual(Array.from(leer.api.gwExecutorCheck(ex, []).missing), [p.schluessel],
      `${p.art}: die Vorprüfung nennt die fehlende Voraussetzung`);

    /* Ehrliche Fähigkeiten. */
    const t2 = kiCtx(provider);
    const impl = t2.api[p.executor]();
    assert.deepEqual(JSON.parse(JSON.stringify(impl.capabilities())),
      {progress: false, cancel: true, cost: false, summary: false, repoWrite: false, streaming: false, longRuns: false},
      `${p.art}: die Zusagen sind knapp und fest`);
    assert.deepEqual(JSON.parse(JSON.stringify(impl.needs())), [p.schluessel]);

    /* Kostenlose Prüfung: nur die Modellliste, kein Modellaufruf. */
    const t3 = kiCtx(provider);
    const pruef = await t3.api[p.check]();
    assert.equal(pruef.state, "ok", `${p.art}: die Prüfung gelingt`);
    assert.equal(t3.calls.length, 1, `${p.art}: genau eine Anfrage`);
    assert.match(t3.calls[0].url, p.liste, `${p.art}: nur die Modellliste, kein Modellaufruf`);
    assert.equal(t3.calls[0].init.method || "GET", "GET");
    if (provider === "openai") assert.equal(pruef.free, true, "die Prüfung nennt sich kostenlos");
    assert.equal(JSON.stringify(pruef).includes(p.key), false, `${p.art}: kein Schlüssel in der Meldung`);
  }
  console.log("✓ B1/B2: fünf Auftragsarten, ohne Schlüssel keine Anfrage, ehrliche Fähigkeiten, kostenlose Prüfung");
}

(async () => {
  await lesenFall();
  kontrastFall();
  vorChristusFall();
  ueberschriftenFall();
  weckFall();
  await kiFall();
  console.log("✓ Integrationsprüfung 1.9.27: alle Fälle grün");
})().catch(e => { console.error(e); process.exit(1); });
