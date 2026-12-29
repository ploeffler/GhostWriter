// Neues Buch anlegen in der Web-App (#951, library.book.create). Aufruf: node apps/web/tests/buch-anlegen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const GY = "# Projekt\nproject:\n  working_title: \"\"   # Arbeitstitel\n  title_short: \"\"\n  author: \"\"\n  language: de\nstructure:\n  chapters: []\n";
const MAN = "version: 1.8.7\nupstream:\n  repo: ploeffler/GhostWriter\n  ref: main\nlibrary:\n  book_prefix: buch/\n";
function make(o){
  o = o || {}; const calls = [], files = Object.assign({"ghostwriter.yml":GY, "ghostwriter-manifest.yml":MAN}, o.files || {});
  const ctx = {S:{owner:"o", repo:"r", head:"h", view:"library", role:null, lib:{books:o.books || [{branch:"buch/alt", slug:"alt", title:"Alt", author:"Anna", updated_at:"2026-01-01"}]}}, window:{}, esc:String, busy(){}, errText: e => e.message, needWrite(){},
    base: () => ({LANGUAGE:"de", HEAD_SHA:"h"}), here: () => ({view:"project"}), defaultBranch: async () => "main", existingBranches: async () => new Set(o.branches || ["main", "buch/alt"]),
    getFile: async p => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p], commit:"abc123"}; },
    serYaml: async p => (o.series || {})[p] || null,
    form: (n, d) => calls.push({form:n, d}), show: (v, a) => calls.push({show:v, a}), widget(){}, GW_PORTS:{git:{
      repoInfo: async () => ({permissions:{push:o.push !== false}}), createBranch: async (n, f) => { calls.push({createBranch:n, from:f}); if (o.exists) throw {status:422, message:"Reference already exists"}; },
      pushFiles: async (b, f, m, a, r) => { calls.push({pushFiles:b, files:f, message:m, action:a, removes:r}); if (o.pushFail && b === "main") throw {message:"geschützter Branch"}; }}}, console};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("web/buch-anlegen-web.js") + "\nthis.api = {bookSlug, setProjectFields, setStructureFields, bookFormData, bookNameCheck, bookCreate, bookCreateOpen, bookIdeaTitle, bookIdeaFile, bookIdeaExtra, bookIdeaSuggest, bookIdeaParse, bookIdeaPrompt, bookWizardSteps};", ctx);
  return {ctx, calls};
}
(async () => {
  let {ctx, calls} = make();
  assert.equal(ctx.api.bookSlug("Mein Gärtner-Jahr!"), "mein-gaertner-jahr"); assert.equal(ctx.api.bookSlug("Ça va ß"), "ca-va-ss"); assert.equal(ctx.api.bookSlug("§$%"), "");
  // Felder in ghostwriter.yml setzen: Kommentar und übrige Zeilen bleiben
  const st = ctx.api.setProjectFields(GY, {working_title:"Der Titel \"x\"", title_short:"Kurz", author:"Ä B"});
  assert.equal(st, "# Projekt\nproject:\n  working_title: \"Der Titel \\\"x\\\"\"   # Arbeitstitel\n  title_short: \"Kurz\"\n  author: \"Ä B\"\n  language: de\nstructure:\n  chapters: []\n");
  const ss = ctx.api.setStructureFields(GY, {subsections:true});
  assert.equal(ss, "# Projekt\nproject:\n  working_title: \"\"   # Arbeitstitel\n  title_short: \"\"\n  author: \"\"\n  language: de\nstructure:\n  chapters: []\n  subsections: true\n");
  // Namensprüfung: vergebener Branch, gleicher Slug, leerer Name
  const nc = ctx.api.bookNameCheck("buch/", "Alt", [{branch:"buch/alt", slug:"alt"}], new Set());
  assert.equal(nc.branch, "buch/alt"); assert.match(nc.taken[0], /gibt es schon/); assert.match(ctx.api.bookNameCheck("buch/", "x", [{branch:"buch/y", slug:"x"}], null).taken[0], /Kurztitel wie bei buch\/y/);
  assert.match(ctx.api.bookNameCheck("buch/", "§$", [], null).taken[0], /keinen Namen/); assert.match(ctx.api.bookNameCheck("buch/", "Neu", [], new Set(["buch/neu"])).taken[0], /gibt es schon/);
  // Formular: Vorgaben, Autor des letzten Buchs, vergebene Namen
  const fd = await ctx.api.bookFormData(); assert.equal(fd.BRANCH_PREFIX, "buch/"); assert.equal(fd.AUTHOR, "Anna"); assert.equal(fd.TAKEN.length, 1); assert.equal(fd.TAKEN[0].TAKEN_SLUG, "alt"); assert.equal(fd.SERIES_ID, ""); assert.equal(fd.SUBSECTIONS, false);
  ({ctx} = make({files:{"assistant.yml":"author: Profil\n"}})); assert.equal((await ctx.api.bookFormData()).AUTHOR, "Profil", "Profil des Assistenten hat Vorrang");
  const SER = {"series/ser-a/series.yml":{id:"ser-a", title:"Die Reihe", volumes:["buch/alt"]}};
  ({ctx} = make({series:SER})); const sf = await ctx.api.bookFormData({series_id:"ser-a"}); assert.equal(sf.SERIES_TEXT, "Band 2 der Serie „Die Reihe“"); assert.equal(sf.SERIES_VOLUME_NUMBER, 2); assert.equal(sf.AUTHOR, "Anna");

  // Anlegen: Branch vom Standard-Branch, ein Commit mit Feldern, update.yml, ohne series/sources/plugins/assistant.yml
  ({ctx, calls} = make());
  await ctx.api.bookCreate({working_title:" Mein Buch ", title_short:"", author:"Bea"});
  const cb = calls.find(c => c.createBranch), pf = calls.find(c => c.pushFiles);
  assert.equal(cb.createBranch, "buch/mein-buch"); assert.equal(cb.from, "main"); assert.equal(calls.filter(c => c.pushFiles).length, 1, "genau ein Commit");
  assert.equal(pf.pushFiles, "buch/mein-buch"); assert.equal(pf.message, "Neues Buch angelegt: Mein Buch"); assert.equal(pf.action, "library.book.create");
  assert.match(pf.files[0].content, /working_title: "Mein Buch"   # Arbeitstitel/); assert.match(pf.files[0].content, /title_short: "Mein Buch"/); assert.match(pf.files[0].content, /author: "Bea"/);
  assert.equal(pf.files[1].path, ".ghostwriter/update.yml"); assert.match(pf.files[1].content, /upstream: ploeffler\/GhostWriter:main/); assert.match(pf.files[1].content, /commit: abc123/); assert.match(pf.files[1].content, /skipped_workflows: \[\]/);
  assert.equal(pf.removes.prefixes.join(), "series/,sources/,plugins/"); assert.equal(pf.removes.paths.join(), "assistant.yml");
  assert.equal(calls.at(-1).show, "library"); assert.equal(ctx.S.msg.kind, "ok"); assert.match(ctx.S.msg.html, /Mein Buch/); assert.equal(ctx.S.lib.books.at(-1).branch, "buch/mein-buch"); assert.equal(ctx.S.lib.books.at(-1).status, "setup");
  // Feingliederung beim Anlegen: Schalter schreibt structure.subsections (#707)
  ({ctx, calls} = make()); await ctx.api.bookCreate({working_title:"Revier", subsections:true});
  const pfs2 = calls.find(c => c.pushFiles);
  assert.match(pfs2.files[0].content, /structure:\n  chapters: \[\]\n  subsections: true\n/);
  assert.equal(ctx.S.bookSubsections, false);
  ({ctx, calls} = make()); await ctx.api.bookCreate({working_title:"Roman"});
  assert.doesNotMatch(calls.find(c => c.pushFiles).files[0].content, /subsections:/);
  // update.yml vorhanden: nicht neu schreiben
  ({ctx, calls} = make({files:{".ghostwriter/update.yml":"version: 1\n"}})); await ctx.api.bookCreate({working_title:"B", title_short:"b"}); assert.equal(calls.find(c => c.pushFiles).files.length, 1);
  // Name vergeben (library.json bzw. Branch im Repository): Formular mit Fehlertext, nichts angelegt
  ({ctx, calls} = make()); await ctx.api.bookCreate({working_title:"Alt", title_short:"alt"}); assert.equal(calls.some(c => c.createBranch), false); assert.equal(calls.at(-1).form, "buch-anlegen"); assert.match(calls.at(-1).d.ERROR_TEXT, /gibt es schon/); assert.equal(calls.at(-1).d.WORKING_TITLE, "Alt");
  ({ctx, calls} = make({branches:["main", "buch/neu"]})); await ctx.api.bookCreate({working_title:"Neu"}); assert.equal(calls.some(c => c.createBranch), false); assert.match(calls.at(-1).d.ERROR_TEXT, /buch\/neu gibt es schon/);
  ({ctx, calls} = make({exists:true})); await ctx.api.bookCreate({working_title:"Neu"}); assert.match(calls.at(-1).d.ERROR_TEXT, /schon/);
  ({ctx, calls} = make()); await ctx.api.bookCreate({working_title:"  "}); assert.match(calls.at(-1).d.ERROR_TEXT, /Arbeitstitel fehlt/);
  // kein Schreibrecht, Einzelbuch-Repository
  ({ctx, calls} = make({push:false})); await ctx.api.bookCreate({working_title:"X"}); assert.match(calls.at(-1).d.ERROR_TEXT, /kein Schreibrecht/); assert.equal(calls.some(c => c.createBranch), false);
  ({ctx, calls} = make({files:{"ghostwriter.yml":GY.replace("chapters: []", "chapters: [{id: ch-1}]")}})); await ctx.api.bookCreate({working_title:"X"}); assert.match(calls.at(-1).d.ERROR_TEXT, /einzelnes Buch/);
  // Serie: zweiter Commit auf dem Standard-Branch, Band angehängt
  ({ctx, calls} = make({series:SER})); await ctx.api.bookCreate({working_title:"Zwei", series_id:"ser-a"});
  const pfs = calls.filter(c => c.pushFiles); assert.equal(pfs.length, 2); assert.equal(pfs[1].pushFiles, "main"); assert.equal(pfs[1].files[0].path, "series/ser-a/series.yml"); assert.match(pfs[1].files[0].content, /- buch\/alt\n  - buch\/zwei/); assert.match(pfs[1].message, /Band 2 zur Serie „Die Reihe“/);
  assert.match(ctx.S.msg.html, /Band 2 der Serie/);
  // Serie unlesbar: nichts angelegt; zweiter Commit scheitert: Buch bleibt, Warnung
  ({ctx, calls} = make()); await ctx.api.bookCreate({working_title:"Z", series_id:"ser-x"}); assert.equal(calls.some(c => c.createBranch), false); assert.match(calls.at(-1).d.ERROR_TEXT, /nicht lesbar/);
  ({ctx, calls} = make({series:SER, pushFail:true})); await ctx.api.bookCreate({working_title:"Drei", series_id:"ser-a"}); assert.equal(ctx.S.msg.kind, "warn"); assert.match(ctx.S.msg.html, /geschützter Branch/); assert.equal(ctx.S.lib.books.at(-1).branch, "buch/drei");
  // Aktionen angemeldet; „öffnen“ zeigt das Formular
  assert.equal(typeof ctx.GW_PORTS.actions["library.book.create"], "function"); ({ctx, calls} = make()); await ctx.api.bookCreateOpen({}); assert.equal(calls.at(-1).form, "buch-anlegen");
  // Idee als Einstieg (#1680): Titel aus den ersten Wörtern, Notiz ideen/start.md im selben Commit, nur ein Ideentext genügt
  assert.equal(ctx.api.bookIdeaTitle("Ein Roman über zwei Schwestern am Meer, die sich nach Jahren wiedersehen.\nMehr Text"), "Ein Roman über zwei Schwestern am");
  assert.equal(ctx.api.bookIdeaTitle("  \n "), ""); assert.equal(ctx.api.bookIdeaTitle("„Meer!“"), "Meer");
  assert.equal(ctx.api.bookIdeaFile("  "), ""); assert.match(ctx.api.bookIdeaFile("Lose Gedanken"), /^# Idee zum Buch\n\n_Notiz aus dem Einstieg, kein Manuskript._\n\nLose Gedanken\n$/);
  assert.match(ctx.api.bookIdeaExtra("Hallo <b>"), /id="gw-idea"[^>]*>Hallo &lt;b&gt;|id="gw-idea"/);
  ({ctx, calls} = make()); await ctx.api.bookCreate({idea:"Zwei Schwestern am Meer. Sie sehen sich wieder."});
  const pfi = calls.find(c => c.pushFiles); assert.equal(calls.some(c => c.createBranch === "buch/zwei-schwestern-am-meer"), true, "Titel aus der Idee");
  assert.equal(calls.filter(c => c.pushFiles).length, 1); assert.equal(pfi.files.find(f => f.path === "ideen/start.md").content.includes("Zwei Schwestern am Meer."), true);
  assert.match(ctx.S.msg.html, /ideen\/start\.md/); assert.match(ctx.S.msg.html, /Erzählstimme, KI-Dienst und Freigabestufe/); assert.equal(ctx.S.bookIdea, "");
  ({ctx, calls} = make()); await ctx.api.bookCreate({working_title:"Ohne Idee"}); assert.equal(calls.find(c => c.pushFiles).files.some(f => f.path === "ideen/start.md"), false);
  ({ctx, calls} = make()); await ctx.api.bookCreate({idea:"", working_title:""}); assert.match(calls.at(-1).d.ERROR_TEXT, /Arbeitstitel fehlt/);
  ({ctx, calls} = make()); await ctx.api.bookCreateOpen({idea:"Meine Idee", working_title:"Meine Idee"}); assert.equal(ctx.S.bookIdea, "Meine Idee"); assert.match(calls.at(-1).form === "buch-anlegen" ? JSON.stringify(calls.at(-1).d) : "", /Meine Idee/);
  // KI-Vorschlag aus der Idee (#1680): nur über S.sample, nichts gespeichert, Werte nur aus den Auswahlkarten
  const WIZ = fs.readFileSync(path.join(__dirname, "..", "..", "..", "templates", "wizard-choices.yml"), "utf8");
  ({ctx, calls} = make({files:{"templates/wizard-choices.yml":WIZ}}));
  assert.doesNotMatch(ctx.api.bookIdeaExtra(""), /gw-idea-suggest/, "ohne Dienst kein Knopf"); assert.match(ctx.api.bookIdeaExtra(""), /Ohne KI-Verbindung/);
  const sample = []; ctx.S.sample = async (m, o) => { sample.push({m, o}); return {text:'Hier: {"working_title":"Zwei Schwestern","title_short":"Schwestern","audience":"allgemein","book_type":"roman","language":"de"}', model:"test-modell", cost:0.0012}; };
  assert.match(ctx.api.bookIdeaExtra(""), /gw-idea-suggest/); assert.match(ctx.api.bookIdeaExtra(""), /erst nach Klick/);
  const steps = await ctx.api.bookWizardSteps(); const pr = ctx.api.bookIdeaPrompt("Zwei Schwestern am Meer", steps); assert.match(pr, /audience: betroffene/); assert.match(pr, /book_type: sachbuch/); assert.match(pr, /Zwei Schwestern am Meer$/);
  const parsed = ctx.api.bookIdeaParse('x {"working_title":"T","audience":"allgemein","book_type":"roman","language":"fr"} y', steps);
  assert.equal(parsed.working_title, "T"); assert.equal(JSON.stringify(parsed.answers), JSON.stringify({"wizard.4":{audience:"allgemein"}, "wizard.6":{language:"fr"}}), "unbekannter Buchtyp wird verworfen");
  assert.equal(ctx.api.bookIdeaParse("keine Antwort", steps), null);
  ctx.S.bookIdea = "Zwei Schwestern am Meer"; await ctx.api.bookIdeaSuggest();
  assert.equal(sample.length, 1); assert.equal(calls.some(c => c.pushFiles || c.createBranch), false, "nichts gespeichert");
  assert.equal(calls.at(-1).form, "buch-anlegen"); assert.equal(calls.at(-1).d.WORKING_TITLE, "Zwei Schwestern"); assert.equal(calls.at(-1).d.TITLE_SHORT, "Schwestern");
  assert.match(ctx.S.bookIdeaMsg, /test-modell/); assert.match(ctx.S.bookIdeaMsg, /0\.0012 USD/); assert.equal(ctx.S.bookAnswers["wizard.4"].audience, "allgemein");
  ctx.S.sample = async () => ({text:"kein JSON", model:"m"}); await ctx.api.bookIdeaSuggest(); assert.match(ctx.S.bookIdeaMsg, /nicht lesen/);
  ctx.S.sample = async () => { throw {message:"Schlüssel abgelehnt"}; }; await ctx.api.bookIdeaSuggest(); assert.match(ctx.S.bookIdeaMsg, /Schlüssel abgelehnt/); assert.equal(calls.at(-1).form, "buch-anlegen");
  ctx.S.bookIdea = ""; await ctx.api.bookIdeaSuggest(); assert.match(ctx.S.bookIdeaMsg, /Schreib zuerst/);
  // Serie bleibt beim Vorschlag erhalten; beantwortete Karten und von Hand geänderte Titel bleiben (#1680)
  ({ctx, calls} = make({series:SER, files:{"templates/wizard-choices.yml":WIZ}}));
  ctx.S.sample = async () => ({text:'{"working_title":"KI-Titel","title_short":"KI","audience":"allgemein","book_type":"ratgeber","language":"fr"}', model:"m"});
  ctx.S.bookForm = await ctx.api.bookFormData({series_id:"ser-a"}); ctx.S.bookIdea = "Zwei Schwestern am Meer"; ctx.S.bookAnswers = {"wizard.4":{audience:"betroffene"}}; ctx.S.bookSkip = {"wizard.6":true};
  await ctx.api.bookIdeaSuggest();
  assert.equal(calls.at(-1).d.SERIES_ID, "ser-a", "Serie nach Erfolg"); assert.equal(ctx.S.bookAnswers["wizard.4"].audience, "betroffene", "beantwortet bleibt"); assert.equal(ctx.S.bookAnswers["wizard.5"].book_type, "ratgeber", "leer wird gefüllt");
  assert.equal(ctx.S.bookAnswers["wizard.6"], undefined, "übersprungen bleibt offen"); assert.equal(calls.at(-1).d.WORKING_TITLE, "KI-Titel", "Titel leer: Vorschlag");
  ctx.S.sample = async () => { throw {message:"aus"}; }; await ctx.api.bookIdeaSuggest(); assert.equal(calls.at(-1).d.SERIES_ID, "ser-a", "Serie nach Fehler");
  ctx.S.sample = async () => ({text:'{"working_title":"KI-Titel","title_short":"KI"}', model:"m"});
  { const el = {gw: {value:"Mein Titel"}, "gw-wt":{value:"Mein Titel"}, "gw-short":{value:"Mein Kurz"}, "gw-author":{value:"Bea"}, "gw-idea":{value:"Zwei Schwestern am Meer"}};
    for (const k of Object.keys(el)) el[k].addEventListener = () => {}; ctx.document = {getElementById: id => el[id] || null}; await ctx.api.bookIdeaSuggest(); delete ctx.document;
    assert.equal(calls.at(-1).d.WORKING_TITLE, "Mein Titel"); assert.equal(calls.at(-1).d.TITLE_SHORT, "Mein Kurz"); assert.equal(calls.at(-1).d.AUTHOR, "Bea"); }
  console.log("buch-anlegen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
