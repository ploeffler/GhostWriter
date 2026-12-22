// Website-Reiter der Bibliothek (#1766, #1768, #972, #1790, #1792, Q479, Q489): Werte lesen und ändern, ungültiger
// site_repo abgelehnt, Seitentitel frei wählbar (leer bleibt leer), Regal-Übersicht zeigt „Einzelbuch“,
// nie ein Secret-Wert, Kommentare der Datei bleiben.
// Aufruf: node apps/web/tests/website-einstellungen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const yaml = require(path.join(WEB, "vendor", "js-yaml.min.js"));
const src = fs.readFileSync(path.join(WEB, "website-einstellungen-web.js"), "utf8");
const schema = fs.readFileSync(path.join(WEB, "..", "..", "schemas", "ghostwriter.schema.json"), "utf8");

const LIB = [
  "# Bibliothek: Angaben für die ganze Bibliothek",
  "project:",
  "  title: Aufgeschrieben",
  "",
  "# Öffentliche Website (#826)",
  "public:",
  "  site: true",
  "  site_repo: peter/seite   # öffentliches Seiten-Repo",
  "  theme: klassisch",
  "  search: false",
  "",
  "structure:",
  "  chapters: []",
  ""
].join("\n");
const LIB_TITEL = LIB.replace("  theme: klassisch", "  site_title: Aufgeschrieben   # frei gewählt\n  theme: klassisch");

function makeDoc(inputs){
  return {addEventListener(){}, getElementById:id => (Object.prototype.hasOwnProperty.call(inputs, id) ? inputs[id] : null), querySelector(){ return null; }};
}
function makeStore(init){
  const m = new Map(Object.entries(init || {}));
  return {get:k => (m.has(k) ? m.get(k) : null), set:(k, v) => m.set(k, String(v)), map:m};
}
function load(o){
  o = o || {};
  const files = Object.assign({
    "main|ghostwriter.yml": LIB,
    "main|schemas/ghostwriter.schema.json": schema,
    "main|ghostwriter-manifest.yml": "library:\n  book_prefix: buch/\n",
    "buch/eins|ghostwriter.yml": "project:\n  title: Erstes Buch\npublic:\n  show: true\n  content: excerpt\n  downloads: [pdf, epub]\n  standalone: true\n",
    "buch/zwei|ghostwriter.yml": "project:\n  title: Zweites Buch\npublic:\n  show: false\n",
    "buch/drei|ghostwriter.yml": "project:\n  title: Drittes Buch\npublic:\n  show: false\n"
  }, o.files || {});
  const shas = Object.assign({}, o.shas || {});
  const calls = {commits:[], runs:0, secrets:0, rest:[], reads:[]};
  const inputs = Object.assign({}, o.inputs || {});
  const store = makeStore(o.store);
  const read = (p, ref, optional) => {
    const key = (ref || "") + "|" + p;
    if (!Object.prototype.hasOwnProperty.call(files, key)){
      if (optional) return null;
      throw {code:"http_404", status:404, message:"Nicht gefunden"};
    }
    return {text:files[key], sha:shas[key] || ("sha-" + key)};
  };
  const ctx = Object.assign({
    console, store, document:makeDoc(inputs), window:{jsyaml:yaml},
    S:{owner:"peter", repo:"bibliothek", lib:{books:[{branch:"buch/eins", title_short:"Eins", series:"ser-1"},
      {branch:"buch/zwei", title_short:"Zwei"}, {branch:"buch/drei", title_short:"Drei", series:"ser-1"}],
      series:[{id:"ser-1", title:"Nordlicht", volumes:["buch/eins", "buch/drei"]}]}, cfg:null, book:null},
    GW_PORTS:{git:{
      async getFile(p, ref, opt){ return read(p, ref, !!(opt && opt.optional)); },
      async listBranches(){ return [{name:"buch/eins"}, {name:"buch/zwei"}, {name:"buch/drei"}, {name:"ghostwriter/buch/eins"}]; },
      async getBlob(p){ return /themes\/[a-z]+\.png$/.test(p) ? {b64:"iVBORw0KGgo=", mime:"image/png"} : null; },
      async listDir(dir){ return dir === "site" ? [{name:"logo.png"}, {name:"theme.css"}] : []; },
      async listRuns(file, q){ calls.runs++; return o.runs === undefined ? [{id:7, status:"completed", conclusion:"success", created:"2026-12-20T09:00:00Z", url:"https://github.com/peter/bibliothek/actions/runs/7"}] : o.runs; }
    }},
    async rest(method, p){
      calls.rest.push(method + " " + p);
      if (/\/actions\/secrets/.test(p)){
        calls.secrets++;
        if (o.secretsError) throw o.secretsError;
        return {secrets:(o.secretNames || ["SITE_DEPLOY_KEY"]).map(name => ({name}))};
      }
      if (/\/repos\/peter\/seite$/.test(p)){ if (o.siteMissing) throw {status:404, code:"http_404", message:"Not Found"}; return {full_name:"peter/seite"}; }
      return null;
    },
    defaultBranch:async () => "main",
    esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    errText:e => (e && (e.message || e.code)) || String(e),
    fmtTime:ms => "2026-12-20 10:00",
    needWrite(){},
    async commitDefault(list, message, action){ calls.commits.push({files:list, message, action}); files["main|" + list[0].path] = list[0].content; shas["main|" + list[0].path] = "sha-neu"; },
    async openBook(){ calls.opened = true; }
  }, o.withGetFile ? {getFile:async (p, ref, fresh, allowStale) => { calls.reads.push({path:p, fresh:!!fresh, allowStale:!!allowStale}); return read(p, ref, false); }} : {});
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {websiteTabHtml, websiteInner, websiteLoad, websiteSave, websiteThemes, websiteThemeName, websiteSiteRepoState," +
    " websiteCheckPublic, websiteSetTop, websiteChanges, websiteFormValues, websitePickTheme, websiteKeyArt, websiteSetKeyArt, websiteShelfText," +
    " websiteBookSettings, WEBSITE_STATE, WEBSITE_KEY_ART_KEY};", ctx);
  return {ctx, api:ctx.api, calls, inputs, files, shas, store};
}
async function rejects(fn, re){
  try { await fn(); } catch (e) { assert.match(String((e && e.message) || e), re); return e; }
  assert.fail("Es wurde kein Fehler geworfen.");
}

(async () => {
  /* --- Prüfung des Seiten-Repos: dieselben Regeln wie scripts/library.py --- */
  const a = load();
  const leerState = a.api.websiteSiteRepoState({});
  assert.equal(leerState.kind, "fehlt");
  assert.equal(leerState.repo, "");
  assert.equal(a.api.websiteSiteRepoState({site_repo:"peter/seite"}).kind, "ohne-site");
  assert.equal(a.api.websiteSiteRepoState({site:true, site_repo:"peter/seite"}).kind, "gueltig");
  for (const bad of ["seite", "peter/", "/seite", "pe ter/seite", "peter/seite.git", "peter/..", "-peter/seite"])
    assert.equal(a.api.websiteSiteRepoState({site:true, site_repo:bad}).kind, "fehler", bad);
  assert.equal(a.api.websiteSiteRepoState({site:true, site_repo:42}).kind, "fehler");
  /* Leerzeichen am Rand: eigener Hinweis, wie in scripts/library.py (#1782) */
  for (const rand of [" peter/seite", "peter/seite ", "peter/seite\n"]){
    const st = a.api.websiteSiteRepoState({site:true, site_repo:rand});
    assert.equal(st.kind, "fehler", JSON.stringify(rand));
    assert.match(st.message, /Leerzeichen/, JSON.stringify(rand));
  }
  assert.equal(a.api.websiteSiteRepoState({site:true, site_repo:"peter/seite"}).kind, "gueltig");

  /* --- Block schreiben: Kommentare und Reihenfolge bleiben, Löschen nimmt den Schlüssel mit --- */
  let text = a.api.websiteSetTop(LIB, "public", "theme", "nacht");
  assert.match(text, /# Öffentliche Website \(#826\)\npublic:/);
  assert.match(text, /  site_repo: peter\/seite   # öffentliches Seiten-Repo/);
  assert.match(text, /  theme: nacht/);
  assert.equal((yaml.load(text).public || {}).theme, "nacht");
  text = a.api.websiteSetTop(text, "public", "theme", undefined);
  assert.doesNotMatch(text, /theme:/);
  assert.match(text, /  search: false/);
  text = a.api.websiteSetTop(text, "public", "site", false);
  assert.equal(yaml.load(text).public.site, false);
  const ohne = a.api.websiteSetTop("project:\n  title: X\n", "public", "site", true);
  assert.equal(yaml.load(ohne).public.site, true);
  const inline = a.api.websiteSetTop("public: {site: true, theme: modern}\n", "public", "search", true);
  assert.deepEqual(yaml.load(inline).public, {site:true, theme:"modern", search:true});
  const weg = a.api.websiteSetTop("project:\n  title: X\npublic:\n  site_repo: peter/seite\nstructure:\n  chapters: []\n", "public", "site_repo", undefined);
  assert.doesNotMatch(weg, /public:/, "leerer Block wird entfernt");
  assert.match(weg, /^project:\n {2}title: X\nstructure:/);

  /* --- Seitentitel (#1790): nur die Änderung, leer entfernt den Schlüssel, Regal-Übersicht mit „Einzelbuch“ (#1792) --- */
  assert.equal(a.api.websiteShelfText({pub:{standalone:true}, series:"ser-1", seriesTitle:"Nordlicht"}), "Einzelbuch");
  assert.equal(a.api.websiteShelfText({pub:{}, series:"ser-1", seriesTitle:"Nordlicht"}), "Reihe: Nordlicht");
  assert.equal(a.api.websiteShelfText({pub:{}}), "Einzelbuch", "ohne Reihe steht das Buch einzeln");
  const titelNeu = a.api.websiteChanges({}, {site_title:"Aufgeschrieben"});
  assert.equal(titelNeu.length, 1); assert.equal(titelNeu[0].key, "site_title"); assert.equal(titelNeu[0].value, "Aufgeschrieben");
  assert.equal(a.api.websiteChanges({site_title:"Alt"}, {site_title:" Alt "}).length, 0, "Leerzeichen am Rand ändern nichts");
  const titelWeg = a.api.websiteChanges({site_title:"Alt"}, {site_title:""});
  assert.equal(titelWeg.length, 1); assert.equal(titelWeg[0].key, "site_title"); assert.equal(titelWeg[0].value, undefined, "leer entfernt den Schlüssel");
  assert.equal(a.api.websiteChanges({}, {}).length, 0, "ohne Titelfeld keine Änderung");

  /* --- Lesen: Werte, Thema-Kacheln aus templates/site/themes, Bücher, letzter Lauf, Schlüssel-Status --- */
  const b = load();
  const st = await b.api.websiteLoad();
  assert.equal(st.error, "");
  assert.equal(b.calls.runs, 1, "nur ein lesender Aufruf für den letzten Lauf");
  assert.equal(b.calls.secrets, 1, "Secret-Status einmal lesen");
  const html = b.api.websiteTabHtml();
  assert.match(html, /id="gw-website"/);
  assert.match(html, /id="gw-website-site" checked/);
  assert.match(html, /id="gw-website-site-repo" value="peter\/seite"/);
  assert.match(html, /<option value="nacht">Nacht \(hoher Kontrast\)<\/option>/);
  assert.match(html, /<option value="klassisch" selected>/);
  assert.match(html, /data-act="website-theme" data-theme="neutral"/);
  assert.match(html, /data:image\/png;base64,iVBORw0KGgo=/);
  assert.match(html, /✓ Secret <code>SITE_DEPLOY_KEY<\/code> ist hinterlegt/);
  assert.match(html, /Letzter Lauf von <code>site.yml<\/code>: <b>✓ grün<\/b>/);
  assert.match(html, /Erstes Buch/);
  assert.match(html, /<code>buch\/zwei<\/code>/);
  assert.match(html, /Leseprobe/);
  assert.match(html, /pdf, epub/);
  assert.match(html, /data-act="website-book-settings" data-branch="buch\/eins"/);
  assert.match(html, /eigenes Logo <code>site\/logo.png<\/code>/);
  assert.match(html, /eigene Farben in <code>site\/theme.css<\/code>/);
  assert.match(html, /id="gw-website-site-title" value="" placeholder="leer = Name des Repositorys"/, "Textfeld Seitentitel mit Hinweis");
  assert.match(html, /Leer = Name des Repositorys/);
  assert.match(html, /der Name des Repositorys <code>peter\/bibliothek<\/code>/, "ohne Titel gilt der Name des Repositorys");
  assert.match(html, /<th>Im Regal<\/th>/, "Regal-Spalte in der Buchübersicht");
  assert.match(html, /Erstes Buch[\s\S]*?<td>Einzelbuch<\/td>/, "public.standalone zeigt Einzelbuch");
  assert.match(html, /Zweites Buch[\s\S]*?<td>Einzelbuch<\/td>/, "Buch ohne Reihe ist ein Einzelbuch");
  assert.match(html, /Drittes Buch[\s\S]*?<td>Reihe: Nordlicht<\/td>/, "Buch in Reihe steht in der Reihenkachel");
  assert.doesNotMatch(html, /type="password"/, "kein Feld für einen Schlüssel");
  assert.doesNotMatch(html, /SITE_DEPLOY_KEY="|SITE_TOKEN="/, "nie ein Secret-Wert");

  /* --- Speichern: nur die geänderten Felder, Kommentare bleiben, ein Commit auf dem Standard-Branch --- */
  const save = load({inputs:{"gw-website-site":{checked:true}, "gw-website-site-repo":{value:"peter/seite"},
    "gw-website-theme":{value:"nacht"}, "gw-website-search":{checked:true}, "gw-website-feedback":{value:"issue-form"}}});
  await save.api.websiteLoad();
  const r = await save.api.websiteSave();
  assert.equal(r.changed, true);
  assert.equal(save.calls.commits.length, 1);
  assert.equal(save.calls.commits[0].action, "library.site.update");
  const written = yaml.load(save.calls.commits[0].files[0].content);
  assert.deepEqual(written.public, {site:true, site_repo:"peter/seite", theme:"nacht", search:true, feedback:"issue-form"});
  assert.match(save.calls.commits[0].files[0].content, /# Öffentliche Website \(#826\)/);
  assert.match(save.calls.commits[0].files[0].content, /# öffentliches Seiten-Repo/);
  assert.doesNotMatch(save.calls.commits[0].files[0].content, /SITE_/);

  /* --- Keine Änderung: kein Commit --- */
  const gleich = load({inputs:{"gw-website-site":{checked:true}, "gw-website-site-repo":{value:"peter/seite"},
    "gw-website-theme":{value:"klassisch"}, "gw-website-search":{checked:false}, "gw-website-feedback":{value:"off"}}});
  await gleich.api.websiteLoad();
  assert.equal((await gleich.api.websiteSave()).changed, false);
  assert.equal(gleich.calls.commits.length, 0);

  /* --- Ungültiger site_repo wird abgelehnt, nichts wird geschrieben --- */
  for (const bad of ["seite", "peter/seite.git", "peter/..", "peter/sei te"]){
    const s = load({inputs:{"gw-website-site":{checked:true}, "gw-website-site-repo":{value:bad}, "gw-website-theme":{value:"klassisch"},
      "gw-website-search":{checked:false}, "gw-website-feedback":{value:"off"}}});
    await s.api.websiteLoad();
    await rejects(() => s.api.websiteSave(), /owner\/name|Format/);
    assert.equal(s.calls.commits.length, 0, bad);
  }
  /* --- Wert außerhalb des Schemas wird abgelehnt --- */
  const schem = load({inputs:{"gw-website-site":{checked:true}, "gw-website-site-repo":{value:"peter/seite"},
    "gw-website-theme":{value:"klassisch"}, "gw-website-search":{checked:false}, "gw-website-feedback":{value:"bogus"}}});
  await schem.api.websiteLoad();
  await rejects(() => schem.api.websiteSave(), /nicht erlaubt/);
  assert.equal(schem.calls.commits.length, 0);

  /* --- Leeres Feld entfernt den Schlüssel (Seiten-Repo abbestellen) --- */
  const leer = load({inputs:{"gw-website-site":{checked:true}, "gw-website-site-repo":{value:""},
    "gw-website-theme":{value:"klassisch"}, "gw-website-search":{checked:false}, "gw-website-feedback":{value:"off"}}});
  await leer.api.websiteLoad();
  assert.equal((await leer.api.websiteSave()).changed, true);
  assert.equal("site_repo" in yaml.load(leer.calls.commits[0].files[0].content).public, false);

  /* --- Seitentitel (#1790): lesen, ändern, leer bleibt leer; nur das geänderte Feld, Kommentare bleiben --- */
  const felder = {"gw-website-site":{checked:true}, "gw-website-site-repo":{value:"peter/seite"}, "gw-website-theme":{value:"klassisch"},
    "gw-website-search":{checked:false}, "gw-website-feedback":{value:"off"}};
  const titel = load({files:{"main|ghostwriter.yml":LIB_TITEL}, inputs:Object.assign({}, felder, {"gw-website-site-title":{value:" Meine Bibliothek "}})});
  await titel.api.websiteLoad();
  const titelHtml = titel.api.websiteTabHtml();
  assert.match(titelHtml, /id="gw-website-site-title" value="Aufgeschrieben"/, "vorhandener Titel steht im Feld");
  assert.match(titelHtml, /„Aufgeschrieben“ \(<code>public\.site_title<\/code>\)/);
  assert.equal((await titel.api.websiteSave()).changed, true);
  const titelText = titel.calls.commits[0].files[0].content;
  assert.equal(yaml.load(titelText).public.site_title, "Meine Bibliothek");
  assert.deepEqual(yaml.load(titelText).public, {site:true, site_repo:"peter/seite", theme:"klassisch", search:false, site_title:"Meine Bibliothek"});
  assert.match(titelText, /# Öffentliche Website \(#826\)/, "Kommentar über dem Block bleibt");
  assert.match(titelText, /site_repo: peter\/seite   # öffentliches Seiten-Repo/, "Kommentar der anderen Zeile bleibt");
  const titelLeer = load({files:{"main|ghostwriter.yml":LIB_TITEL}, inputs:Object.assign({}, felder, {"gw-website-site-title":{value:"   "}})});
  await titelLeer.api.websiteLoad();
  assert.equal((await titelLeer.api.websiteSave()).changed, true);
  const titelLeerText = titelLeer.calls.commits[0].files[0].content;
  assert.equal("site_title" in yaml.load(titelLeerText).public, false, "leerer Titel entfernt den Schlüssel und bleibt leer erlaubt");
  assert.match(titelLeerText, /# Öffentliche Website \(#826\)/);
  const titelGleich = load({files:{"main|ghostwriter.yml":LIB_TITEL}, inputs:Object.assign({}, felder, {"gw-website-site-title":{value:"Aufgeschrieben"}})});
  await titelGleich.api.websiteLoad();
  assert.equal((await titelGleich.api.websiteSave()).changed, false);
  assert.equal(titelGleich.calls.commits.length, 0, "gleicher Titel schreibt nichts");
  const titelKommentar = load({files:{"main|ghostwriter.yml":LIB_TITEL}, inputs:Object.assign({}, felder, {"gw-website-site-title":{value:"Neu"}})});
  await titelKommentar.api.websiteLoad();
  assert.equal((await titelKommentar.api.websiteSave()).changed, true);
  const titelKommentarText = titelKommentar.calls.commits[0].files[0].content;
  assert.match(titelKommentarText, /^ {2}site_title: Neu {3}# frei gewählt$/m, "der Kommentar der Zeile bleibt stehen");

  /* --- Der Weg der App (getFile mit Offline-Bestand): Anzeigen darf einen alten Stand nutzen, Speichern nie --- */
  const app = load({withGetFile:true, inputs:{"gw-website-site":{checked:true}, "gw-website-site-repo":{value:"peter/seite"},
    "gw-website-theme":{value:"nacht"}, "gw-website-search":{checked:false}, "gw-website-feedback":{value:"off"}}});
  await app.api.websiteLoad();
  assert.equal(app.calls.reads.some(r => r.path === "ghostwriter.yml" && r.fresh === false && r.allowStale === true), true);
  await app.api.websiteSave();
  assert.equal(app.calls.reads.some(r => r.path === "ghostwriter.yml" && r.fresh === true && r.allowStale === false), true);
  assert.equal(app.calls.commits.length, 1);

  /* --- Datei wurde inzwischen geändert: nichts überschreiben --- */
  const konflikt = load({inputs:{"gw-website-site":{checked:false}, "gw-website-site-repo":{value:"peter/seite"},
    "gw-website-theme":{value:"klassisch"}, "gw-website-search":{checked:false}, "gw-website-feedback":{value:"off"}}});
  await konflikt.api.websiteLoad();
  konflikt.files["main|ghostwriter.yml"] = LIB.replace("search: false", "search: true");
  konflikt.shas["main|ghostwriter.yml"] = "sha-anders";
  await rejects(() => konflikt.api.websiteSave(), /inzwischen/);
  assert.equal(konflikt.calls.commits.length, 0);

  /* --- Schlüsselart: nur eine Vorliebe dieses Geräts, kein Wert; Status nennt das fehlende Secret --- */
  assert.equal(b.api.websiteKeyArt(), "deploy-key");
  b.api.websiteSetKeyArt("token");
  assert.equal(b.store.get(b.api.WEBSITE_KEY_ART_KEY), "token");
  assert.equal(b.api.websiteKeyArt(), "token");
  const ohneKey = load({secretsError:{status:403, code:"http_403", message:"Resource not accessible"}});
  await ohneKey.api.websiteLoad();
  assert.match(ohneKey.api.websiteTabHtml(), /nur mit Verwalterrecht am Repository lesbar/);
  const keinKey = load({secretNames:[]});
  await keinKey.api.websiteLoad();
  const keinHtml = keinKey.api.websiteTabHtml();
  assert.match(keinHtml, /✗ Secret <code>SITE_DEPLOY_KEY<\/code> fehlt/);
  assert.match(keinHtml, /Schlüssel fehlt: Secret <code>SITE_DEPLOY_KEY<\/code> anlegen/);
  const tokenWahl = load({secretNames:["SITE_DEPLOY_KEY"], store:{"gw.website.keyart":"token"}});
  await tokenWahl.api.websiteLoad();
  assert.match(tokenWahl.api.websiteTabHtml(), /✗ Secret <code>SITE_TOKEN<\/code> fehlt/);
  assert.match(tokenWahl.api.websiteTabHtml(), /<code>SITE_DEPLOY_KEY<\/code> ist hinterlegt und wird als Ersatz genutzt/);

  /* --- Fehlerbilder: Seiten-Repo fehlt, Website aus, letzter Lauf rot --- */
  const bilder = load({siteMissing:true, runs:[{id:9, status:"completed", conclusion:"failure", created:"2026-12-19T08:00:00Z", url:"https://x/9"}]});
  await bilder.api.websiteLoad();
  const bilderHtml = bilder.api.websiteTabHtml();
  assert.match(bilderHtml, /Repo fehlt: <code>peter\/seite<\/code>/);
  assert.match(bilderHtml, /Der letzte Lauf ist rot/);
  assert.match(bilderHtml, /✗ rot/);
  const aus = load({files:{"main|ghostwriter.yml":"public:\n  site: false\n  theme: modern\n", "buch/eins|ghostwriter.yml":"public:\n  show: false\n"}});
  await aus.api.websiteLoad();
  assert.match(aus.api.websiteTabHtml(), /Die Website ist aus/);
  assert.match(aus.api.websiteTabHtml(), /Kein Buch steht auf <code>public.show: true<\/code>/);

  /* --- Thema wählen ohne Neubau der Karte --- */
  const pick = load({inputs:{"gw-website-theme":{value:"klassisch"}}});
  await pick.api.websiteLoad();
  assert.equal(pick.api.websitePickTheme("nacht"), true);
  assert.equal(pick.inputs["gw-website-theme"].value, "nacht");
  assert.equal(pick.api.websitePickTheme("gibtsnicht"), false);
  assert.equal(pick.api.websiteThemeName("gibtsnicht"), "neutral");

  /* --- Sprung in die Bucheinstellungen: ohne Q480 ein klarer Satz statt Absturz --- */
  await rejects(() => b.api.websiteBookSettings("buch/eins"), /Q480/);
  b.ctx.GW_PORTS.actions = {"project.settings.open":() => "geoeffnet"};
  assert.equal(await b.api.websiteBookSettings("buch/eins"), "geoeffnet");
  assert.equal(b.calls.opened, true);
  await rejects(() => b.api.websiteBookSettings(""), /keinen eigenen Branch/);

  /* --- Ohne Schema bleibt die Prüfung des Seiten-Repos --- */
  const ohneSchema = load({files:{"main|schemas/ghostwriter.schema.json":""}, inputs:{"gw-website-site":{checked:true},
    "gw-website-site-repo":{value:"peter/seite"}, "gw-website-theme":{value:"klassisch"}, "gw-website-search":{checked:false}, "gw-website-feedback":{value:"off"}}});
  await ohneSchema.api.websiteLoad();
  assert.equal(ohneSchema.api.WEBSITE_STATE.schema, null);
  assert.equal(ohneSchema.api.websiteThemes().length, 5, "ohne Schema gilt die bekannte Themenliste");

  console.log("website-einstellungen: alle Prüfungen bestanden");
})();
