// Serie anlegen und bearbeiten in der Web-App (#951 1c, series.create/update). Aufruf: node apps/web/tests/serie-bearbeiten.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const LIB = "project:\n  language: de\nstructure:\n  chapters: []\n";
function make(o){
  o = o || {}; const calls = [], series = Object.assign({}, o.series || {});
  const ctx = {S:{owner:"o", repo:"r", head:"h", view:o.view || "library", role:null, lib:{books:[], series:[]}}, window:{}, esc:String, busy(){}, errText: e => e.message, needWrite(){},
    base: () => ({LANGUAGE:"de", HEAD_SHA:"h"}), here: () => ({view:"project"}), defaultBranch: async () => "main", back(){ calls.push({back:true}); },
    getFile: async p => { if (p === "ghostwriter.yml") return {text:o.single ? "structure:\n  chapters: [{id: ch-1}]\n" : LIB}; throw {message:"nf " + p}; },
    serYaml: async p => series[p] ? JSON.parse(JSON.stringify(series[p])) : null, listDefault: async () => Object.keys(series).map(k => ({name:k.split("/")[1], type:"dir"})),
    pool: async (items, n, fn) => Promise.all(items.map(fn)),
    form: (n, d) => calls.push({form:n, d}), show: (v, a) => calls.push({show:v, a}), GW_PORTS:{git:{
      repoInfo: async () => ({permissions:{push:o.push !== false}}),
      pushFiles: async (b, f, m, a) => { calls.push({pushFiles:b, files:f, message:m, action:a}); if (o.pushFail) throw {message:"geschützter Branch"}; }}}, console};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("web/buch-anlegen-web.js") + "\n" + read("web/serie-bearbeiten-web.js") + "\nthis.api = {serIdFromTitle, serDump, serFormData, serSubmit, serCreateOpen, serUpdateOpen, serFields, serAiLoad, serAiSave, GW_PORTS};", ctx);
  return {ctx, calls};
}
const A = {"series/ser-alt/series.yml":{id:"ser-alt", title:"Alte Reihe", subtitle:"U", kind:"standalone", description:"Text", issn:"1234-5679", also_in_series:false, volumes:["buch/a", "buch/b"], eigen:"bleibt"}};
(async () => {
  let {ctx, calls} = make();
  // ID wie series.py: ser- + Slug, höchstens 40 Zeichen, Umlaute ausgeschrieben, Rückfall „serie“
  assert.equal(ctx.api.serIdFromTitle("Strolchi & Opa"), "ser-strolchi-opa"); assert.equal(ctx.api.serIdFromTitle("Größe"), "ser-groesse"); assert.equal(ctx.api.serIdFromTitle("§$"), "ser-serie");
  assert.equal(ctx.api.serIdFromTitle("a".repeat(39) + " bbb"), "ser-" + "a".repeat(39));
  // Datei: feste Schlüsselfolge, leere Felder entfallen, Unbekanntes bleibt
  assert.equal(ctx.api.serDump({id:"ser-x", title:"X", subtitle:"", kind:"continuous", description:"", volumes:[]}), "id: ser-x\ntitle: X\nkind: continuous\nvolumes: []\n");
  assert.equal(ctx.api.serDump({volumes:["buch/a"], title:"X", id:"ser-x", kind:"standalone", also_in_series:false, issn:"1", z:1}), "id: ser-x\ntitle: X\nkind: standalone\nissn: '1'\nalso_in_series: false\nvolumes:\n  - buch/a\nz: 1\n");
  // Formular neu / bearbeiten
  ({ctx, calls} = make({series:A})); let fd = await ctx.api.serFormData(""); assert.equal(fd.SERIES_ID, ""); assert.equal(fd.SERIES_KIND, "continuous"); assert.equal(fd.SERIES_ALSO, "true"); assert.deepEqual(JSON.parse(JSON.stringify(fd.TAKEN)), [{TAKEN_TITLE:"Alte Reihe"}]);
  fd = await ctx.api.serFormData("ser-alt"); assert.equal(fd.SERIES_TITLE, "Alte Reihe"); assert.equal(fd.SERIES_KIND, "standalone"); assert.equal(fd.SERIES_ALSO, "false"); assert.equal(fd.SERIES_ISSN, "1234-5679"); assert.equal(fd.TAKEN.length, 0);
  await ctx.api.serCreateOpen(); assert.equal(calls.at(-1).form, "serie-bearbeiten"); assert.equal(ctx.S.from.view, "library");
  await ctx.api.serUpdateOpen({series_id:"ser-alt"}); assert.equal(calls.at(-1).d.SERIES_ID, "ser-alt"); assert.deepEqual(JSON.parse(JSON.stringify(ctx.S.from)), {view:"series", arg:"ser-alt"});
  ({ctx, calls} = make({single:true})); await ctx.api.serCreateOpen(); assert.equal(calls.some(c => c.form), false); assert.match(ctx.S.msg.html, /nur in einer Bibliothek/); assert.equal(calls.at(-1).back, true);
  // Anlegen: ein Commit auf dem Standard-Branch, danach die Seite der Serie
  ({ctx, calls} = make({series:A}));
  await ctx.api.serSubmit({title:" Neue Reihe ", subtitle:"", kind:"continuous", description:"", issn:"", also_in_series:true}, "");
  let pf = calls.find(c => c.pushFiles); assert.equal(pf.pushFiles, "main"); assert.equal(pf.files[0].path, "series/ser-neue-reihe/series.yml"); assert.equal(pf.files[0].content, "id: ser-neue-reihe\ntitle: Neue Reihe\nkind: continuous\nvolumes: []\n");
  assert.equal(pf.message, "Serie „Neue Reihe“ angelegt"); assert.equal(pf.action, "series.create"); assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))), {show:"series", a:"ser-neue-reihe"}); assert.equal(ctx.S.msg.kind, "ok");
  assert.equal(ctx.S.lib.series.at(-1).id, "ser-neue-reihe");
  // Titel schon vergeben (auch anders geschrieben) oder leer: Formular mit Fehlertext, nichts geschrieben
  ({ctx, calls} = make({series:A})); await ctx.api.serSubmit({title:"alte reihe", kind:"continuous"}, ""); assert.equal(calls.some(c => c.pushFiles), false); assert.match(calls.at(-1).d.ERROR_TEXT, /schon eine Serie/); assert.equal(calls.at(-1).d.SERIES_TITLE, "alte reihe");
  ({ctx, calls} = make()); await ctx.api.serSubmit({title:"  ", kind:"continuous"}, ""); assert.match(calls.at(-1).d.ERROR_TEXT, /Titel der Serie fehlt/); await ctx.api.serSubmit({title:"X", kind:"quatsch"}, ""); assert.match(calls.at(-1).d.ERROR_TEXT, /Art/);
  // Bearbeiten: ID und Bände bleiben, Unbekanntes bleibt, ISSN leer entfernt, „ebenfalls“ an entfernt das Feld
  ({ctx, calls} = make({series:A})); await ctx.api.serSubmit({title:"Umbenannt", subtitle:"", kind:"continuous", description:"D", issn:"", also_in_series:true}, "ser-alt");
  pf = calls.find(c => c.pushFiles); assert.equal(pf.files[0].path, "series/ser-alt/series.yml"); assert.equal(pf.files[0].content, "id: ser-alt\ntitle: Umbenannt\nkind: continuous\ndescription: D\nvolumes:\n  - buch/a\n  - buch/b\neigen: bleibt\n");
  assert.equal(pf.message, "Serie „Umbenannt“ geändert"); assert.equal(pf.action, "series.update"); assert.equal(calls.at(-1).show, "series");
  ({ctx, calls} = make({series:Object.assign({"series/ser-b/series.yml":{id:"ser-b", title:"Andere", kind:"continuous", volumes:[]}}, A)})); await ctx.api.serSubmit({title:"Andere", kind:"continuous"}, "ser-alt"); assert.equal(calls.some(c => c.pushFiles), false); assert.match(calls.at(-1).d.ERROR_TEXT, /schon eine Serie/);
  // Einzelbuch, kein Schreibrecht, Fehler beim Schreiben: nichts gespeichert, Meldung
  ({ctx, calls} = make({single:true})); await ctx.api.serSubmit({title:"X", kind:"continuous"}, ""); assert.equal(calls.some(c => c.pushFiles), false); assert.equal(ctx.S.msg.kind, "err"); assert.match(ctx.S.msg.html, /nur in einer Bibliothek/);
  ({ctx, calls} = make({push:false})); await ctx.api.serSubmit({title:"X", kind:"continuous"}, ""); assert.match(ctx.S.msg.html, /kein Schreibrecht/);
  ({ctx, calls} = make({pushFail:true})); await ctx.api.serSubmit({title:"X", kind:"continuous"}, ""); assert.match(ctx.S.msg.html, /geschützter Branch/); assert.equal(ctx.S.lib.series.length, 0);
  // KI-Zugänge der Serie (#1440, Q346): ai-Block in series.yml, andere Felder bleiben, leer entfernt ihn
  ({ctx, calls} = make({series:A}));
  assert.equal(typeof ctx.api.GW_PORTS.series.ai, "function"); assert.equal(typeof ctx.api.GW_PORTS.series.aiSave, "function");
  let ai = await ctx.api.serAiLoad("ser-alt"); assert.deepEqual(JSON.parse(JSON.stringify(ai)), {accesses:{}, default_provider:""}, "ohne Block erbt die Serie");
  const zurueck = await ctx.api.serAiSave("ser-alt", {accesses:{openhands:{model:"neu"}, local:{enabled:false}}, default_provider:"openhands"});
  pf = calls.find(c => c.pushFiles);
  assert.equal(pf.files[0].path, "series/ser-alt/series.yml");
  assert.equal(pf.files[0].content, "id: ser-alt\ntitle: Alte Reihe\nsubtitle: U\nkind: standalone\ndescription: Text\nissn: 1234-5679\nalso_in_series: false\nai:\n  accesses:\n    openhands:\n      model: neu\n    local:\n      enabled: false\n  default_provider: openhands\nvolumes:\n  - buch/a\n  - buch/b\neigen: bleibt\n");
  assert.equal(pf.message, "KI-Zugänge der Serie „Alte Reihe“ geändert"); assert.equal(pf.action, "series.update");
  assert.equal(zurueck.default_provider, "openhands");
  // frisch geöffnet steht derselbe Block bereit
  ({ctx, calls} = make({series:{"series/ser-alt/series.yml":Object.assign({}, A, {ai:{accesses:{openhands:{model:"neu"}, local:{enabled:false}}, default_provider:"openhands"}})}}));
  ai = await ctx.api.serAiLoad("ser-alt"); assert.equal(ai.default_provider, "openhands"); assert.equal(ai.accesses.local.enabled, false); assert.equal(ai.accesses.openhands.model, "neu");
  // leerer Block entfernt den Schlüssel vollständig (fehlt = erben)
  ({ctx, calls} = make({series:Object.assign({"series/ser-alt/series.yml":Object.assign({}, A, {ai:{accesses:{openhands:{model:"x"}}}})}, {})}));
  await ctx.api.serAiSave("ser-alt", {accesses:{}, default_provider:""});
  pf = calls.find(c => c.pushFiles); assert.equal(/\nai:/.test(pf.files[0].content), false, "ohne Überschreibung kein ai-Block");
  console.log("serie-bearbeiten ok");
})().catch(e => { console.error(e); process.exit(1); });
