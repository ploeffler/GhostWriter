// Integrationsprüfung 1.9.26 (Q493, Muster Q481): die fünf Pakete der Welle in einem Durchlauf –
// Seitenbau (kein stehen gebliebener Platzhalter, RSS-Link je Seite, Band als Einzelbuch), Bibliothek
// (`site show`/`site set --standalone`), Website-Reiter der Web-App (Seitentitel, Spalte „Im Regal“,
// geteilte Seiten-Repo-Prüfung), Update-Hinweis (Bau gegen Version) und die fünf Zustände der Kopflampe.
// Die Fälle laufen gegen die echten Module; Netz, DOM und Git sind nur Attrappen. Kein Modellaufruf,
// kein Netzzugriff. Aufruf: node tests/release-1926-integration.test.cjs
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");
const harness = require("../apps/web/tests/harness-web.cjs");

const ROOT = path.join(__dirname, "..");
const PYTHON = process.env.PYTHON || "python3";
const ENV = Object.assign({}, process.env, {GHOSTWRITER_DEFAULT_BRANCH: "main", SECRETS_PRESENT: "{}"});
const LIB_CFG = "project:\n  title: Bibliothek\npublic:\n  site: true\n  search: true\n  site_title: Meine Bibliothek\n";
const BOOK_CFG = "project:\n  title: {title}\n  title_short: {title}\npublic:\n  show: true\n  content: listing\n  theme: neutral  # bleibt\n";

function git(cwd, ...args) {
  const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.org", ...args], {cwd, encoding: "utf8"});
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout;
}

function python(script, ...args) {
  return spawnSync(PYTHON, [path.join(ROOT, "scripts", script), ...args], {encoding: "utf8", env: ENV, cwd: ROOT});
}

/* ---------- Seitenbau (#1791, #1792) ---------- */
function libraryWithSeries() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gw-release-1926-"));
  git(dir, "init", "-q", "-b", "main", ".");
  fs.mkdirSync(path.join(dir, "series", "ser-krimi"), {recursive: true});
  fs.writeFileSync(path.join(dir, "series", "ser-krimi", "series.yml"),
    "id: ser-krimi\ntitle: Krimi\nkind: continuous\nvolumes:\n- buch/eins\n- buch/zwei\n", "utf8");
  fs.writeFileSync(path.join(dir, "ghostwriter.yml"), LIB_CFG, "utf8");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "Bibliothek");
  const book = (branch, title, config) => {
    git(dir, "checkout", "-q", "-b", branch, "main");
    fs.writeFileSync(path.join(dir, "ghostwriter.yml"), config, "utf8");
    git(dir, "add", "-A");
    git(dir, "commit", "-qm", `Buch ${title}`);
  };
  book("buch/eins", "Eins", BOOK_CFG.replaceAll("{title}", "Eins"));
  // Der herausgenommene Band hat Text (Modus draft), damit der Suchindex ihn unter seinem eigenen Titel führt.
  book("buch/zwei", "Zwei", BOOK_CFG.replaceAll("{title}", "Zwei")
    .replace("  content: listing\n", "  content: draft\n  standalone: true\n")
    + "structure:\n  chapters:\n  - id: ch-01\n    title: Eins\n    path: chapters/01\n    status: approved\n"
    + "    sections:\n    - id: sec-01-01\n      title: Erster\n      path: chapters/01/sections/01.md\n");
  fs.mkdirSync(path.join(dir, "chapters", "01", "sections"), {recursive: true});
  fs.writeFileSync(path.join(dir, "chapters", "01", "sections", "01.md"),
    "---\nid: sec-01-01\nnumber: \"1.1\"\ntitle: Erster\nstatus: draft\nfact_check: optional\napprovals:\n  writing: true\n  section: false\n---\n\n## Manuskript\n\nEin Satz über den Hafen.\n", "utf8");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "Text für Zwei");
  git(dir, "checkout", "-q", "main");
  const shelf = python("library.py", "build", "--repo", dir, "--namespace", "refs/heads",
    "--out", path.join(dir, "library.json"));
  assert.equal(shelf.status, 0, shelf.stderr);
  return dir;
}

function htmlFiles(dir) {
  return fs.readdirSync(dir, {recursive: true}).filter(f => f.endsWith(".html"));
}

function shelfPart(page, cls) {
  const start = page.indexOf(`<ul class="${cls}">`);
  assert.ok(start >= 0, `Regalteil ${cls} fehlt`);
  return page.slice(start, page.indexOf("</ul>", start));
}

(async () => {
  const lib = libraryWithSeries();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "gw-release-1926-site-"));
  try {
    const build = python("build_site.py", lib, "-o", out, "--repo", "peter/buecher", "--namespace", "refs/heads",
      "--base-url", "https://peter.github.io/buecher/");
    assert.equal(build.status, 0, build.stderr);
    const pages = htmlFiles(out);
    assert.ok(pages.length >= 3, "Startseite und zwei Buchseiten");
    for (const page of pages) {
      const text = fs.readFileSync(path.join(out, page), "utf8");
      assert.ok(!text.includes("${"), `${page}: kein stehen gebliebener Platzhalter`);
    }
    const home = fs.readFileSync(path.join(out, "index.html"), "utf8");
    assert.match(home, /<h1>Meine Bibliothek<\/h1>/, "Seitentitel aus public.site_title");
    assert.match(home, /href="rss\.xml"/, "RSS-Link ohne Präfix auf der Startseite");
    const series = shelfPart(home, "shelf-series");
    assert.match(series, /Eins/, "Band bleibt in der Reihenkachel");
    assert.doesNotMatch(series, /Zwei/, "der herausgenommene Band steht nicht in der Reihenkachel");
    assert.match(home, /href="buch\/zwei\/index\.html"/, "der herausgenommene Band hat eine eigene Kachel");
    const book = fs.readFileSync(path.join(out, "buch/zwei/index.html"), "utf8");
    assert.match(book, /href="\.\.\/\.\.\/rss\.xml"/, "RSS-Link mit dem Präfix der Buchseite");
    assert.doesNotMatch(book, /Krimi/, "keine Reihe in der Pfadleiste des Einzelbuchs");
    assert.match(fs.readFileSync(path.join(out, "buch/eins/index.html"), "utf8"), /Krimi/, "der verbliebene Band nennt die Reihe");
    const status = JSON.parse(fs.readFileSync(path.join(out, "site-status.json"), "utf8"));
    assert.equal(status.site_title, "Meine Bibliothek", "site-status.json nennt den wirksamen Titel");
    assert.ok(fs.existsSync(path.join(out, "suche.html")), "die Suche wird gebaut");
    const index = JSON.parse(fs.readFileSync(path.join(out, "search-index.json"), "utf8"));
    const treffer = index.filter(x => String(x.u).startsWith("buch/zwei/"));
    assert.ok(treffer.length >= 1, "der herausgenommene Band steht im Suchindex");
    assert.ok(treffer.every(x => x.b === "Zwei"), "im Index steht der eigene Titel, nicht die Reihe");
    assert.match(home, /href="suche\.html"/, "die Startseite verlinkt die Suche");
    console.log("✓ Seitenbau: kein ${, RSS-Link je Seite, Einzelbuch im Regal und in der Suche, Titel im Status");

    /* 2. Bibliothek: Titel mit Herkunft, standalone je Buch, Absage außerhalb einer Reihe (#1790, #1792). */
    const show = python("library.py", "site", "show", "--repo", lib, "--namespace", "refs/heads");
    assert.equal(show.status, 0, show.stderr);
    assert.match(show.stdout, /Seitentitel: Meine Bibliothek \(public\.site_title\)/);
    assert.match(show.stdout, /Darstellung: Einzelbuch im Regal; keine Reihe/);

    git(lib, "checkout", "-q", "buch/eins");
    const set = python("library.py", "site", "set", "--standalone", "an", "--repo", lib, "--namespace", "refs/heads", "--write");
    assert.equal(set.status, 0, set.stdout + set.stderr);
    const written = fs.readFileSync(path.join(lib, "ghostwriter.yml"), "utf8");
    assert.match(written, /standalone: true/, "public.standalone steht in der Datei");
    assert.match(written, /# bleibt/, "der Kommentar der Zeile bleibt");
    git(lib, "commit", "-qam", "Website: standalone");
    const shown = python("library.py", "site", "show", "--repo", lib, "--namespace", "refs/heads");
    assert.match(shown.stdout, /Einzelbuch im Regal \(public\.standalone\); in der Bibliothek weiter Band 1 der Reihe „Krimi“/);


    git(lib, "checkout", "-q", "-b", "buch/einzeln", "main");
    fs.writeFileSync(path.join(lib, "ghostwriter.yml"), BOOK_CFG.replaceAll("{title}", "Einzeln"), "utf8");
    git(lib, "add", "-A");
    git(lib, "commit", "-qm", "Buch Einzeln");
    const refused = python("library.py", "site", "set", "--standalone", "an", "--repo", lib, "--namespace", "refs/heads", "--write");
    assert.equal(refused.status, 1, "außerhalb einer Reihe wird nichts gesetzt");
    assert.match(refused.stdout, /gilt nur für ein Buch in einer Reihe/);
    assert.doesNotMatch(fs.readFileSync(path.join(lib, "ghostwriter.yml"), "utf8"), /standalone/, "die Datei bleibt unverändert");
    git(lib, "checkout", "-q", "main");

    /* Dieselbe Wertung wie im Website-Reiter: Leerzeichen am Rand einer von Hand gesetzten Zeile (#1788). */
    const mainCfg = path.join(lib, "ghostwriter.yml");
    fs.writeFileSync(mainCfg, LIB_CFG.replace("  site_title:", '  site_repo: " peter/seite "\n  site_title:'), "utf8");
    const spacedShow = python("library.py", "site", "show", "--repo", lib, "--namespace", "refs/heads");
    assert.equal(spacedShow.status, 1, "library.py lehnt Leerzeichen am Rand ab");
    assert.match(spacedShow.stdout, /Leerzeichen am Rand/);
    git(lib, "checkout", "--", "ghostwriter.yml");

    /* Derselbe Stand im Chat-Menü „Website“ (#1790, #1792). */
    const chat = python("render_view.py", lib, "website", "--text", "--repo", "eigen/bibliothek");
    assert.equal(chat.status, 0, chat.stderr);
    assert.match(chat.stdout, /Meine Bibliothek/, "der Chat nennt den wirksamen Titel");
    assert.match(chat.stdout, /Zwei[\s\S]{0,120}Einzelbuch/, "der Chat nennt den Band als Einzelbuch");
    console.log("✓ Bibliothek: Titel mit Herkunft, standalone gesetzt und außerhalb einer Reihe abgelehnt, Chat-Menü gleich");

    /* 3. Website-Reiter: Spalte „Im Regal“, Seitentitel mit Kommentar, geteilte Seiten-Repo-Prüfung (#1790, #1792, #1788). */
    const yaml = require(path.join(ROOT, "apps/web/vendor/js-yaml.min.js"));
    const web = {console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math,
      window: {jsyaml: yaml}, store: {get: () => null, set: () => {}},
      document: {addEventListener() {}, getElementById: () => null, querySelector: () => null}, GW_PORTS: {}};
    harness.run(web, ["website-einstellungen-web.js"]);
    assert.equal(web.websiteShelfText({pub: {standalone: true}, series: "ser-krimi", seriesTitle: "Krimi"}), "Einzelbuch");
    assert.equal(web.websiteShelfText({pub: {}, series: "ser-krimi", seriesTitle: "Krimi"}), "Reihe: Krimi");
    assert.equal(web.websiteShelfText({pub: {}}), "Einzelbuch");
    const withTitle = web.websiteSetTop(LIB_CFG.replace("  site_title: Meine Bibliothek\n", "  theme: neutral  # bleibt\n"),
      "public", "site_title", "Meine Bibliothek");
    assert.match(withTitle, /^ {2}site_title: Meine Bibliothek$/m);
    assert.match(withTitle, /^ {2}theme: neutral +# bleibt$/m, "Kommentar einer anderen Zeile bleibt stehen");
    const updated = web.websiteSetTop(withTitle, "public", "site_title", "Neu");
    assert.match(updated, /^ {2}site_title: Neu$/m, "Ändern ersetzt nur den Wert");
    assert.equal(web.websiteSiteRepoState({site: true, site_repo: "peter/seite"}).kind, "gueltig");
    const spaced = web.websiteSiteRepoState({site: true, site_repo: " peter/seite "});
    assert.equal(spaced.kind, "fehler");
    assert.match(spaced.message, /Leerzeichen am Rand/);
    assert.equal(web.websiteSiteRepoState({site: false, site_repo: "peter/seite"}).kind, "ohne-site");
    console.log("✓ Website-Reiter: Einzelbuch in der Regal-Spalte, Titel schreiben, Seiten-Repo-Prüfung geteilt");

    /* 4. Update-Hinweis: gleicher Stand nennt den Bau, andere Version nennt die Version (#1672). */
    const upCtx = {APP_VERSION: "1.9.26", APP_BUILD: "alt", store: {get: () => null, set: () => {}},
      NET: {online: true}, navigator: {onLine: true}, location: {reload() {}}, document: {addEventListener() {}},
      $: () => null, esc: String, console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math};
    harness.run(upCtx, ["update-web.js"]);
    const same = upCtx.updText("1.9.26", "0123456789abcdef");
    assert.match(same, /Neue Fassung \(Bau 0123456789ab\) bereit\./);
    assert.doesNotMatch(same, /1\.9\.26/);
    const newer = upCtx.updText("1.9.27", "0123456789abcdef");
    assert.equal(newer, "Neue Version 1.9.27 verfügbar.");
    console.log("✓ Update-Hinweis: neuer Bau derselben Version heißt Fassung, neue Version heißt Version");

    /* 5. Kopflampe: die fünf gemessenen Zustände sind benannt (#1622, Q492). */
    const lampen = fs.readFileSync(path.join(ROOT, "apps/web/lampen.css"), "utf8");
    for (const state of ["ok", "err", "warn", "busy"]) {
      assert.match(lampen, new RegExp(`\\.kistatus\\[data-state="${state}"\\]`), `Zustand ${state} ist gestaltet`);
    }
    const messung = fs.readFileSync(path.join(ROOT, "apps/web/tests/design-varianten.test.cjs"), "utf8");
    for (const state of ["ok", "err", "warn", "busy", "idle"]) {
      assert.match(messung, new RegExp(`data-state=${state}\\] \\.kistatus-lamp`), `Zustand ${state} wird gemessen`);
    }
    console.log("✓ Kopflampe: fünf Zustände gestaltet und gemessen");

    console.log("✓ Integrationsprüfung 1.9.26: alle Fälle grün");
  } finally {
    fs.rmSync(out, {recursive: true, force: true});
    fs.rmSync(lib, {recursive: true, force: true});
  }
})().catch(e => { console.error(e); process.exit(1); });
