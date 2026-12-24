// Assistenten-Fragen im Buch-Einstieg (#81; wizard.answer, wizard.skip; #1873 Q560). Aufruf: node apps/web/tests/buch-einstieg-fragen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8"), root = f => fs.readFileSync(path.join(__dirname, "..", "..", "..", f), "utf8"), J = x => JSON.parse(JSON.stringify(x));
const GY = "# Projekt\nproject:\n  working_title: \"\"   # Arbeitstitel\n  title_short: \"\"\n  author: \"\"\n  language: de\nstructure:\n  chapters: []\n";
const MAN = "version: 1.8.7\nupstream:\n  repo: ploeffler/GhostWriter\n  ref: main\nlibrary:\n  book_prefix: buch/\n";
const WIZ = root("templates/wizard-choices.yml");   // die echte Vorlage: Karten im Chat und in der App sind dieselben
function make(o){
  o = o || {}; const calls = [], files = Object.assign({"ghostwriter.yml":GY, "ghostwriter-manifest.yml":MAN, "templates/wizard-choices.yml":WIZ}, o.files || {});
  const ctx = {S:{owner:"o", repo:"r", head:"h", view:"library", role:null, lib:{books:o.books || [{branch:"buch/alt", slug:"alt", title:"Alt", author:"Anna", updated_at:"2026-01-01"}]}}, window:{}, esc:String, busy(){}, errText:e => e.message, needWrite(){},
    base: () => ({LANGUAGE:"de", HEAD_SHA:"h"}), here: () => ({view:"project"}), defaultBranch: async () => "main", existingBranches: async () => new Set(["main", "buch/alt"]),
    getFile: async p => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p], commit:"abc123"}; },
    serYaml: async p => (o.series || {})[p] || null,
    form: (n, d, extra) => calls.push({form:n, d, extra}), show: (v, a) => calls.push({show:v, a}), widget(){}, console, GW_PORTS:{git:{
      repoInfo: async () => ({permissions:{push:o.push !== false}}), createBranch: async (n, f) => { calls.push({createBranch:n, from:f}); },
      pushFiles: async (b, f, m, a, r) => { calls.push({pushFiles:b, files:f, message:m, action:a, removes:r}); }}}};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("web/buch-anlegen-web.js") +
    "\nthis.api = {bookWizardSteps, bookWizardApply, bookWizardValue, bookWizardFields, bookWizardCard, bookSetFields, bookCreate, bookCreateOpen, setBlockFields};", ctx);
  return {ctx, calls, files};
}
(async () => {
  let {ctx, calls} = make();
  // Schritte aus der Vorlage: dieselben wie im Chat, in der Reihenfolge des Einstiegs
  const steps = J(await ctx.api.bookWizardSteps());
  assert.deepEqual(steps.map(s => s.id), ["wizard.4", "wizard.5", "wizard.6", "wizard.12", "wizard.13", "wizard.14"]);
  const w5 = steps[1]; assert.deepEqual(w5.questions.map(q => q.key), ["book_type", "length", "subsections"]);
  assert.equal(w5.questions[0].field, "project.book_type"); assert.deepEqual(w5.questions[2].options.map(o => o.value), ["false", "true"]);
  assert.equal(steps[4].questions[0].multi, true); assert.equal(steps[5].questions[0].field, "ai_disclosure.mode");
  // Fehlt die Vorlage (altes Buch), bleibt das Formular ohne Karten
  const ohne = make({files:{"templates/wizard-choices.yml":""}}); assert.deepEqual(J(await ohne.ctx.api.bookWizardSteps()), []);
  // Antworten zu Feldern: Zielgruppe als Text aus dem Etikett, Schalter als Wahrheitswert, Übersetzungen als Codes
  const answers = {"wizard.4":{audience:"betroffene", prior_knowledge:"keines"}, "wizard.5":{book_type:"sachbuch", length:"mittel", subsections:"true"},
    "wizard.6":{language:"en", style:"sachlich"}, "wizard.12":{auto_merge:"true"}, "wizard.13":{translations:["en", "fr"]}, "wizard.14":{ai_disclosure:"short"}};
  const pairs = J(ctx.api.bookWizardFields(steps, answers, {}));
  assert.deepEqual(pairs, [["project.target_audience", "Betroffene · Keines"], ["project.book_type", "sachbuch"], ["project.language", "en"],
    ["changes.auto_merge", true], ["project.translations_planned", ["en", "fr"]], ["ai_disclosure.mode", "short"]]);
  // Feingliederung gehört dem Schalter im Formular; „keine“ ergibt eine leere Liste; eigene Antwort gilt als Text
  assert.equal(pairs.some(([p]) => p === "structure.subsections"), false);
  assert.deepEqual(J(ctx.api.bookWizardFields(steps, {"wizard.13":{translations:["keine"]}}, {})), [["project.translations_planned", []]]);
  assert.deepEqual(J(ctx.api.bookWizardFields(steps, {"wizard.5":{book_type:{other:"Graphic Novel"}}}, {})), [["project.book_type", "Graphic Novel"]]);
  assert.deepEqual(J(ctx.api.bookWizardFields(steps, {"wizard.6":{language:{other:"it"}}}, {})), [["project.language", "it"]]);
  // Übersprungener Schritt schreibt nichts (wizard.skip)
  assert.deepEqual(J(ctx.api.bookWizardFields(steps, answers, {"wizard.14":true})).filter(([p]) => p.startsWith("ai_disclosure")), []);
  assert.deepEqual(J(ctx.api.bookWizardFields(steps, answers, {"wizard.4":true})).filter(([p]) => p === "project.target_audience"), []);
  // Felder in ghostwriter.yml: vorhandene Zeile ersetzt (Kommentar bleibt), fehlende Felder und Blöcke angelegt
  const text = ctx.api.bookSetFields(GY, pairs);
  assert.match(text, /^  language: "en"$/m); assert.match(text, /^  book_type: "sachbuch"$/m); assert.match(text, /^  target_audience: "Betroffene · Keines"$/m);
  assert.match(text, /^  translations_planned: \["en","fr"\]$/m); assert.match(text, /^changes:\n  auto_merge: true\n/m);
  assert.match(text, /^ai_disclosure:\n  mode: "short"\n/m); assert.match(text, /^  chapters: \[\]$/m, "structure bleibt");
  assert.equal(ctx.window.jsyaml.load(text).project.book_type, "sachbuch"); assert.equal(ctx.window.jsyaml.load(text).changes.auto_merge, true);
  // Formular: Karten mit Auswahl, eigener Antwort und Überspringen
  const card = ctx.api.bookWizardCard(steps, answers, {"wizard.13":true});
  assert.equal((card.match(/<details/g) || []).length, 6); assert.match(card, /Assistenten-Fragen/);
  assert.match(card, /type="radio" name="wz-wizard\.5-book_type"/); assert.match(card, /data-wz-val="sachbuch"/);
  assert.match(card, /type="checkbox" name="wz-wizard\.13-translations"/); assert.match(card, /data-wz-skip/);
  assert.match(card, /Andere Antwort/); assert.match(card, /übersprungen/);
  // Anlegen: Antworten gehen in denselben Commit wie das Buch; ein übersprungener Schritt schreibt nichts
  ({ctx, calls} = make());
  await ctx.api.bookCreate({working_title:"Mein Buch", author:"Bea", answers, skipped:{}});
  const pf = calls.find(c => c.pushFiles);
  assert.match(pf.files[0].content, /book_type: "sachbuch"/); assert.match(pf.files[0].content, /target_audience: "Betroffene · Keines"/);
  assert.match(pf.files[0].content, /auto_merge: true/); assert.match(pf.files[0].content, /ai_disclosure:\n  mode: "short"/);
  assert.match(pf.files[0].content, /translations_planned: \["en","fr"\]/); assert.match(pf.files[0].content, /working_title: "Mein Buch"   # Arbeitstitel/);
  assert.equal(calls.filter(c => c.pushFiles).length, 1, "ein Commit");
  ({ctx, calls} = make());
  await ctx.api.bookCreate({working_title:"Ohne KI-Angabe", answers, skipped:{"wizard.14":true}});
  assert.doesNotMatch(calls.find(c => c.pushFiles).files[0].content, /ai_disclosure/);
  ({ctx, calls} = make());
  await ctx.api.bookCreate({working_title:"Ohne Antworten"});
  assert.doesNotMatch(calls.find(c => c.pushFiles).files[0].content, /book_type|auto_merge|ai_disclosure|target_audience/);
  // wizard.answer und wizard.skip: merken die Antwort, schreiben aber nichts ins Repository
  ({ctx, calls} = make());
  await ctx.GW_PORTS.actions["wizard.answer"]({step:"wizard.5", answers:{book_type:"ratgeber", subsections:"true"}});
  assert.deepEqual(J(ctx.S.bookAnswers["wizard.5"]), {book_type:"ratgeber", subsections:"true"});
  assert.equal(ctx.S.bookSubsections, true, "Feingliederung folgt der Antwort");
  assert.equal(ctx.S.msg.kind, "ok"); assert.match(ctx.S.msg.html, /wizard\.5/);
  assert.equal(calls.filter(c => c.pushFiles || c.createBranch).length, 0, "wizard.answer schreibt nichts");
  await ctx.GW_PORTS.actions["wizard.skip"]({step:"wizard.5"});
  assert.equal(ctx.S.bookSkip["wizard.5"], true); assert.equal(ctx.S.bookAnswers["wizard.5"], undefined);
  assert.match(ctx.S.msg.html, /übersprungen/);
  // Ohne Schritt: Hinweis statt Fehler
  await ctx.GW_PORTS.actions["wizard.answer"]({});
  assert.equal(ctx.S.msg.kind, "warn"); assert.match(ctx.S.msg.html, /step/);
  // Das Formular zeigt die Karten; „Neues Buch“ öffnet es mit den gemerkten Antworten
  ({ctx, calls} = make());
  await ctx.api.bookCreateOpen({});
  assert.equal(calls.at(-1).form, "buch-anlegen"); assert.match(calls.at(-1).extra, /Assistenten-Fragen/); assert.match(calls.at(-1).extra, /Feingliederung/);
  assert.equal(ctx.S.view, "library", "der Anschluss setzt die Ansicht; hier nur das Formular geprüft");
  console.log("buch-einstieg-fragen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
