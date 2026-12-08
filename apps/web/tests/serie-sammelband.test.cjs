// Sammelband in der Web-App (#951 1c, series.omnibus.edit.open, series.omnibus.update). Aufruf: node apps/web/tests/serie-sammelband.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const LIB = "project:\n  language: de\nstructure:\n  chapters: []\n";
const SER = {id:"ser-a", title:"Die Reihe", kind:"continuous", volumes:["buch/a", "buch/b", "buch/c"]};
function make(o){
  o = o || {}; const calls = [], files = Object.assign({"series/ser-a/series.yml":SER}, o.files || {});
  const ctx = {S:{owner:"o", repo:"r", head:"h", view:"series", role:null, lib:{books:[{branch:"buch/a", title:"Eins", last_edition:{number:2}}, {branch:"buch/b", title:"Zwei", editions:[{number:1}, {number:3}]}, {branch:"buch/c", title:"Drei"}], series:[]}}, window:{}, esc:String, busy(){}, errText: e => e.message, needWrite(){},
    base: () => ({LANGUAGE:"de", HEAD_SHA:"h"}), defaultBranch: async () => "main", back(){ calls.push({back:true}); },
    getFile: async p => { if (p === "ghostwriter.yml") return {text:o.single ? "structure:\n  chapters: [{id: ch-1}]\n" : LIB}; throw {message:"nf " + p}; },
    serYaml: async p => files[p] ? JSON.parse(JSON.stringify(files[p])) : null, bookSlug: t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
    serLoad: async sid => { if (o.push === false) throw {message:"Dein GitHub-Zugang hat kein Schreibrecht an diesem Repository."}; return {def:"main", s:Object.assign({}, SER)}; },
    serIsLibrary: async () => !o.single, SER_NOT_LIBRARY:"nur in einer Bibliothek",
    form: (n, d) => calls.push({form:n, d}), show: (v, a) => calls.push({show:v, a}), GW_PORTS:{git:{pushFiles: async (b, f, m, a) => { calls.push({pushFiles:b, files:f, message:m, action:a}); if (o.pushFail) throw {message:"geschützter Branch"}; files[f[0].path] = ctx.window.jsyaml.load(f[0].content); }}}, console};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("web/serie-sammelband-web.js") + "\nthis.api = {omDump, omFormData, omApply, omEditOpen, omUpdate, omLast};", ctx);
  return {ctx, calls, files};
}
const J = x => JSON.parse(JSON.stringify(x));
(async () => {
  let {ctx, calls, files} = make();
  // Datei wie series.py omnibus_save (Ausgabe von Python): Schlüsselfolge, leere Felder entfallen, 0 bleibt, Unbekanntes entfällt, Listenform wie PyYAML
  const om = {title:"Die Reihe – Sammelband", subtitle:"Alle drei", status:"draft", volumes:[{branch:"buch/a", edition:2}, {branch:"buch/b"}], keep_matter:["prologue", "epilogue"], foreword:"Ein Wort: vorab", afterword:"", publication:{isbn_print:"978-3-16-148410-0"}, current_edition:0, unbekannt:"x"};
  assert.equal(ctx.api.omDump(om), "title: Die Reihe – Sammelband\nsubtitle: Alle drei\nstatus: draft\nvolumes:\n- branch: buch/a\n  edition: 2\n- branch: buch/b\nkeep_matter:\n- prologue\n- epilogue\nforeword: 'Ein Wort: vorab'\npublication:\n  isbn_print: 978-3-16-148410-0\ncurrent_edition: 0\n");
  assert.equal(ctx.api.omLast({last_edition:{number:2}}), 2); assert.equal(ctx.api.omLast({editions:[{number:1}, {edition:3}]}), 3); assert.equal(ctx.api.omLast({}), 0);
  // Formular, noch kein Sammelband: Vorgabetitel, Vorgabeteile, Bände ohne Auswahl mit neuester Auflage (0 = nicht wählbar), Tag der ersten Auflage
  let fd = J(await ctx.api.omFormData("ser-a"));
  assert.equal(fd.OMNIBUS_TITLE, "Die Reihe – Sammelband"); assert.equal(fd.OMNIBUS_STATE, ""); assert.equal(fd.OMNIBUS_EDITION, "0"); assert.equal(fd.OMNIBUS_TAG, "die-reihe-sammelband-auflage-1");
  assert.deepEqual(fd.OVOLUMES.map(v => [v.OV_NUMBER, v.OV_BRANCH, v.OV_TITLE, v.OV_LAST, v.OV_ON, v.OV_EDITION, v.OV_TEXT]), [[1, "buch/a", "Eins", 2, "", "", "neueste Auflage 2"], [2, "buch/b", "Zwei", 3, "", "", "neueste Auflage 3"], [3, "buch/c", "Drei", 0, "", "", "noch keine Auflage"]]);
  assert.deepEqual(fd.KEEP.filter(k => k.K_ON).map(k => k.K_KIND), ["prologue", "epilogue"]); assert.equal(fd.KEEP[0].K_LABEL, "Widmung");
  // Formular mit vorhandenem Sammelband: Auswahl, Auflage, Freigabestand, nächste Auflage
  ({ctx, calls, files} = make({files:{"series/ser-a/omnibus.yml":Object.assign({}, om, {status:"approved", current_edition:1, keep_matter:["foreword"]})}})); fd = J(await ctx.api.omFormData("ser-a"));
  assert.equal(fd.OMNIBUS_STATE, "approved"); assert.equal(fd.OMNIBUS_EDITION, "1"); assert.equal(fd.OMNIBUS_TAG, "die-reihe-sammelband-auflage-2"); assert.equal(fd.OMNIBUS_ISBN_PRINT, "978-3-16-148410-0"); assert.equal(fd.OMNIBUS_FOREWORD, "Ein Wort: vorab");
  assert.deepEqual(fd.OVOLUMES.map(v => [v.OV_ON, v.OV_EDITION]), [["1", 2], ["1", ""], ["", ""]]); assert.deepEqual(fd.KEEP.filter(k => k.K_ON).map(k => k.K_KIND), ["foreword"]);
  // Öffnen: Formular „sammelband“, Abbrechen führt zur Serie; Einzelbuch: Hinweis statt Formular
  await ctx.api.omEditOpen({series_id:"ser-a"}); assert.equal(calls.at(-1).form, "sammelband"); assert.deepEqual(J(ctx.S.from), {view:"series", arg:"ser-a"});
  ({ctx, calls} = make({single:true})); await ctx.api.omEditOpen({series_id:"ser-a"}); assert.equal(calls.some(c => c.form), false); assert.equal(calls.at(-1).back, true); assert.match(ctx.S.msg.html, /nur in einer Bibliothek/);
  // Neu anlegen: Bände in Serienreihenfolge sortiert, leere Auflage entfällt, Teile, ISBN; ein Commit auf dem Standard-Branch, danach wieder das Formular mit Meldung
  ({ctx, calls, files} = make());
  await ctx.api.omUpdate({series_id:"ser-a", title:" Gesamtausgabe ", subtitle:"", volumes:[{branch:"buch/b"}, {branch:"buch/a", edition:"2"}], keep_matter:["prologue"], foreword:"", afterword:"Nachwort", publication:{isbn_print:" 978 ", isbn_ebook:""}});
  const pf = calls.find(c => c.pushFiles); assert.equal(pf.pushFiles, "main"); assert.equal(pf.files[0].path, "series/ser-a/omnibus.yml"); assert.equal(pf.message, "Sammelband der Serie „Die Reihe“ angelegt"); assert.equal(pf.action, "series.omnibus.update");
  assert.equal(pf.files[0].content, "title: Gesamtausgabe\nstatus: draft\nvolumes:\n- branch: buch/a\n  edition: 2\n- branch: buch/b\nkeep_matter:\n- prologue\nafterword: Nachwort\npublication:\n  isbn_print: '978'\ncurrent_edition: 0\n");
  assert.equal(calls.at(-1).form, "sammelband"); assert.equal(ctx.S.msg.kind, "ok"); assert.match(ctx.S.msg.html, /Gesamtausgabe/);
  // Änderung an einem freigegebenen Sammelband setzt die Freigabe zurück, eine ohne inhaltliche Änderung nicht; Auflagenzähler bleibt
  const APPR = Object.assign({}, om, {status:"approved", current_edition:3});
  ({ctx, calls, files} = make({files:{"series/ser-a/omnibus.yml":APPR}})); await ctx.api.omUpdate({series_id:"ser-a", title:"Neuer Titel"}); let saved = files["series/ser-a/omnibus.yml"];
  assert.equal(saved.status, "draft"); assert.equal(saved.title, "Neuer Titel"); assert.equal(saved.current_edition, 3); assert.match(ctx.S.msg.html, /Freigabe wurde zurückgesetzt/); assert.equal(calls.find(c => c.pushFiles).message, "Sammelband der Serie „Die Reihe“ geändert");
  ({ctx, calls, files} = make({files:{"series/ser-a/omnibus.yml":APPR}})); await ctx.api.omUpdate({series_id:"ser-a", title:"Die Reihe – Sammelband", subtitle:"Alle drei", volumes:[{branch:"buch/b"}, {branch:"buch/a", edition:2}], keep_matter:["prologue", "epilogue"], foreword:"Ein Wort: vorab", afterword:"", publication:{isbn_print:"978-3-16-148410-0", isbn_ebook:""}});
  assert.equal(files["series/ser-a/omnibus.yml"].status, "approved", "nichts Inhaltliches geändert: bleibt freigegeben");
  // Fehler: unbekannter Band, leerer Titel, kein Band, falsche Auflage, kein Schreibrecht, Schreibfehler: nichts geschrieben, Formular mit Meldung
  for (const [d, re] of [[{volumes:[{branch:"buch/x"}]}, /„buch\/x“ ist kein Band der Serie/], [{title:" "}, /Titel des Sammelbands fehlt/], [{volumes:[]}, /Mindestens ein Band wählen/], [{volumes:[{branch:"buch/a", edition:"x"}]}, /Auflage „x“ ist keine ganze Zahl/]]){
    ({ctx, calls, files} = make({files:{"series/ser-a/omnibus.yml":om}})); await ctx.api.omUpdate(Object.assign({series_id:"ser-a"}, d)); assert.equal(calls.some(c => c.pushFiles), false); assert.equal(ctx.S.msg.kind, "err"); assert.match(ctx.S.msg.html, re); assert.equal(calls.at(-1).form, "sammelband");
  }
  ({ctx, calls} = make({push:false})); await ctx.api.omUpdate({series_id:"ser-a", title:"X", volumes:[{branch:"buch/a"}]}); assert.match(ctx.S.msg.html, /kein Schreibrecht/);
  ({ctx, calls} = make({pushFail:true})); await ctx.api.omUpdate({series_id:"ser-a", title:"X", volumes:[{branch:"buch/a"}]}); assert.match(ctx.S.msg.html, /geschützter Branch/);
  for (const a of ["series.omnibus.edit.open", "series.omnibus.update"]) assert.equal(typeof ctx.GW_PORTS.actions[a], "function", a);
  console.log("serie-sammelband.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
