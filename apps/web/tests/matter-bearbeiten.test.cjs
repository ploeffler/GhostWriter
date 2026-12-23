// Vor- und Nachspann anlegen und speichern in der Web-App (#951 1c, matter.create, matter.update). Aufruf: node apps/web/tests/matter-bearbeiten.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
// Ausgangsstand und Ergebnisse stammen von scripts/matter.py (python scripts/matter.py . add foreword --title "Ein Wort: vorab", dann glossary, dann dedication)
const GY0 = "# Kommentar bleibt\nproject:\n  title: \"Test\"\nstructure:\n  front_matter:\n  - id: mat-prolog\n    kind: prologue\n    title: Prolog\n    path: matter/prolog.md\n  chapters:\n  - id: ch-01\n    title: Eins\n    path: chapters/01\n";
const GY1 = "# Kommentar bleibt\nproject:\n  title: \"Test\"\nstructure:\n  front_matter:\n  - id: mat-vorwort\n    kind: foreword\n    title: 'Ein Wort: vorab'\n    path: matter/vorwort.md\n  - id: mat-prolog\n    kind: prologue\n    title: Prolog\n    path: matter/prolog.md\n  chapters:\n  - id: ch-01\n    title: Eins\n    path: chapters/01\n";
const GY3 = "# Kommentar bleibt\nproject:\n  title: \"Test\"\nstructure:\n  front_matter:\n  - id: mat-widmung\n    kind: dedication\n    title: Widmung\n    path: matter/widmung.md\n  - id: mat-vorwort\n    kind: foreword\n    title: 'Ein Wort: vorab'\n    path: matter/vorwort.md\n  - id: mat-prolog\n    kind: prologue\n    title: Prolog\n    path: matter/prolog.md\n  back_matter:\n  - id: mat-glossar\n    kind: glossary\n    title: Glossar\n    path: matter/glossar.md\n  chapters:\n  - id: ch-01\n    title: Eins\n    path: chapters/01\n";
const VORWORT = "---\nid: mat-vorwort\nkind: foreword\ntitle: 'Ein Wort: vorab'\nstatus: planned\napprovals:\n  writing: false\n  section: false\n---\n\n# Ein Wort: vorab\n\n## Ziel\n\n<Was soll dieser Teil leisten? Bei Widmung und Danksagung: an wen?>\n\n## Manuskript\n\nNoch nicht begonnen.\n";
function make(o){
  o = o || {}; const files = Object.assign({"ghostwriter.yml":GY0, "matter/prolog.md":"---\nid: mat-prolog\nkind: prologue\ntitle: Prolog\nstatus: draft\napprovals:\n  writing: true\n  section: false\n---\n\n# Prolog\n\n## Ziel\n\nEin Einstieg.\n\n## Manuskript\n\nEs war einmal.\n\n## Zwischenüberschrift im Text\n\nWeiter.\n"}, o.files || {});
  const calls = [], ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, cfg:{}, files:new Map()}, window:{}, esc:String, shortTitle: () => "Kurz", crumbs(){}, busy(){}, errText: e => e.message, console,
    EMPTY_MS:["", "Noch nicht begonnen.", "Offen."], ind: l => l.length - l.trimStart().length,
    getFile: async (p, ref) => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p], sha:"sha-" + files[p].length}; },
    prepareWork: async () => "ghostwriter/buch/a", loadBookData: async () => { ctx.S.cfg = ctx.window.jsyaml.load(files["ghostwriter.yml"]) || {}; },
    changed: (f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commit: async (fs_, message, opts) => { calls.push({commit:fs_.map(f => f.path), message, action:opts.action}); if (o.fail) throw {message:"geschützter Branch"}; if (!fs_.length) return {nothing:true}; fs_.forEach(f => { files[f.path] = f.content; }); return {pr:{number:7, url:"u"}}; },
    savedMsg: (what, r) => r.nothing ? {kind:"info", html:"Keine Änderungen"} : {kind:"ok", html:what}, failMsg: e => ({kind:"err", html:e.message}),
    show: (v, a) => calls.push({show:v, a}), widget(){}, GW_PORTS:{}};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  ctx.front = vm.runInContext("(" + (function(t){ const m = /^---\n([\s\S]*?)\n---\n/.exec(t); try { return (m && window.jsyaml.load(m[1])) || {}; } catch (e) { return {}; } }).toString() + ")", ctx);
  const s03 = read("shared/s03-abschnittsdateien.js"); vm.runInContext(/const msOf = .*\n/.exec(s03)[0] + /function block\(md, h\)\{[\s\S]*?\n\}\n/.exec(s03)[0], ctx);   // die echten Hilfen (msOf, block)
  vm.runInContext(read("web/matter-web.js") + "\n" + read("web/matter-bearbeiten-web.js") + "\nthis.api = {matterCreate, matterUpdate, matterFile, matterSetArea, matterAreaBlock, matterRetitle, matterHeadSet, matterKind, matterSetGoal, matterSetManuscript};", ctx);
  return {ctx, calls, files};
}
const J = x => JSON.parse(JSON.stringify(x));
(async () => {
  let {ctx, calls, files} = make();
  // Art: Name oder deutscher Name, sonst Fehler mit der Liste
  assert.equal(ctx.api.matterKind("Widmung"), "dedication"); assert.equal(ctx.api.matterKind(" glossary "), "glossary"); assert.throws(() => ctx.api.matterKind("quatsch"), e => /Unbekannte Art „quatsch“; möglich: dedication \(Widmung\)/.test(e.message));
  // Datei und ghostwriter.yml wie scripts/matter.py add: Vorwort mit Doppelpunkt im Titel (Anführungszeichen), vor dem Prolog, Kommentar und Rest bleiben
  await ctx.api.matterCreate({kind:"foreword", title:"  Ein Wort:   vorab "});
  assert.deepEqual(J(calls.find(c => c.commit)), {commit:["ghostwriter.yml", "matter/vorwort.md"], message:"Vorwort „Ein Wort: vorab“ angelegt", action:"matter.create"});
  assert.equal(files["ghostwriter.yml"], GY1); assert.equal(files["matter/vorwort.md"], VORWORT); assert.deepEqual(J(calls.at(-1)), {show:"matter", a:"foreword"}); assert.equal(ctx.S.msg.kind, "ok");
  // Nachspann entsteht vor `chapters:`, Widmung vor Vorwort und Prolog (Buchreihenfolge); identisch zu Python
  await ctx.api.matterCreate({kind:"glossary"}); await ctx.api.matterCreate({kind:"Widmung"}); assert.equal(files["ghostwriter.yml"], GY3);
  assert.equal(files["matter/glossar.md"], "---\nid: mat-glossar\nkind: glossary\ntitle: Glossar\nstatus: planned\napprovals:\n  writing: false\n  section: false\n---\n\n# Glossar\n\n## Ziel\n\nBegriffe, die Leserinnen und Leser nachschlagen können.\n\n## Manuskript\n\nNoch nicht begonnen.\n");
  assert.equal(calls.filter(c => c.commit).map(c => c.message).join(" | "), "Vorwort „Ein Wort: vorab“ angelegt | Glossar angelegt | Widmung angelegt");
  // Schon vorhanden, Datei schon da, unbekannte Art, Fehler beim Schreiben: nichts geschrieben, Meldung, Liste
  ({ctx, calls, files} = make()); await ctx.api.matterCreate({kind:"prologue"}); assert.equal(calls.some(c => c.commit), false); assert.match(ctx.S.msg.html, /Prolog gibt es schon/); assert.deepEqual(J(calls.at(-1)), {show:"matter"});
  ({ctx, calls, files} = make({files:{"matter/vorwort.md":"x"}})); await ctx.api.matterCreate({kind:"foreword"}); assert.equal(calls.some(c => c.commit), false); assert.match(ctx.S.msg.html, /matter\/vorwort\.md gibt es schon, steht aber nicht in ghostwriter\.yml/);
  ({ctx, calls, files} = make()); await ctx.api.matterCreate({kind:"quatsch"}); assert.match(ctx.S.msg.html, /Unbekannte Art/); assert.equal(files["ghostwriter.yml"], GY0);
  ({ctx, calls, files} = make({fail:true})); await ctx.api.matterCreate({kind:"epilogue"}); assert.equal(ctx.S.msg.kind, "err"); assert.match(ctx.S.msg.html, /geschützter Branch/); assert.equal(files["ghostwriter.yml"], GY0);
  // Eintrag mit zusätzlichem Schlüssel: nicht umschreiben (er ginge verloren)
  ({ctx, calls, files} = make({files:{"ghostwriter.yml":GY0.replace("    path: matter/prolog.md\n", "    path: matter/prolog.md\n    eigen: x\n")}})); await ctx.api.matterCreate({kind:"foreword"}); assert.equal(calls.some(c => c.commit), false); assert.match(ctx.S.msg.html, /nicht sicher ändern/);
  // Speichern: Ziel und Text ändern, Zwischenüberschrift im Text bleibt, Freigaben unberührt, Titel unverändert → ghostwriter.yml nicht angefasst
  ({ctx, calls, files} = make()); await ctx.api.matterUpdate({matter_id:"prologue", title:"Prolog", goal:"Ein neuer Einstieg.", manuscript:"Es war einmal.\n\n## Neu im Text\n\nUnd weiter."});
  let c = calls.find(x => x.commit); assert.deepEqual(J(c), {commit:["matter/prolog.md"], message:"Prolog gespeichert", action:"matter.update"});
  assert.equal(files["matter/prolog.md"], "---\nid: mat-prolog\nkind: prologue\ntitle: Prolog\nstatus: draft\napprovals:\n  writing: true\n  section: false\n---\n\n# Prolog\n\n## Ziel\n\nEin neuer Einstieg.\n\n## Manuskript\n\nEs war einmal.\n\n## Neu im Text\n\nUnd weiter.\n");
  assert.deepEqual(J(calls.at(-1)), {show:"matter", a:"prologue"});
  // Nichts geändert (auch leeres Manuskript gegen „Noch nicht begonnen.“) → keine Änderung, kein Commit-Inhalt
  ({ctx, calls, files} = make({files:{"matter/vorwort.md":VORWORT, "ghostwriter.yml":GY1}})); await ctx.api.matterUpdate({matter_id:"mat-vorwort", title:"Ein Wort: vorab", goal:"", manuscript:"", byline:"", place_date:""});
  assert.deepEqual(J(calls.find(x => x.commit)), {commit:[], message:"Vorwort „Ein Wort: vorab“ gespeichert", action:"matter.update"}); assert.equal(ctx.S.msg.kind, "info"); assert.equal(files["matter/vorwort.md"], VORWORT);
  // Titel ändern: Kopf, Überschrift und ghostwriter.yml im selben Commit; ID und Pfad bleiben; Verfasser und Ort/Datum nur im Kopf (vor approvals), leere entfernen wieder
  await ctx.api.matterUpdate({matter_id:"mat-vorwort", title:"Zum Geleit", goal:"Einführung", manuscript:"Text.", byline:"Dr. X", place_date:"Wien, 1.1.2027"});
  assert.deepEqual(J(calls.filter(x => x.commit).at(-1).commit), ["matter/vorwort.md", "ghostwriter.yml"]);
  assert.equal(files["matter/vorwort.md"], "---\nid: mat-vorwort\nkind: foreword\ntitle: Zum Geleit\nstatus: planned\nbyline: Dr. X\nplace_date: Wien, 1.1.2027\napprovals:\n  writing: false\n  section: false\n---\n\n# Zum Geleit\n\n## Ziel\n\nEinführung\n\n## Manuskript\n\nText.\n");
  assert.equal(files["ghostwriter.yml"], GY1.replace("title: 'Ein Wort: vorab'", "title: Zum Geleit"));
  await ctx.api.matterUpdate({matter_id:"foreword", title:"Zum Geleit", byline:"", place_date:"Graz"}); assert.match(files["matter/vorwort.md"], /^---\nid: mat-vorwort\nkind: foreword\ntitle: Zum Geleit\nstatus: planned\nplace_date: Graz\napprovals:/);
  assert.doesNotMatch(files["matter/vorwort.md"], /byline/);
  // Abgeschlossener Teil: Text bleibt, Ziel und Titel gehen; Freigaben bleiben
  ({ctx, calls, files} = make({files:{"matter/prolog.md":"---\nid: mat-prolog\nkind: prologue\ntitle: Prolog\nstatus: approved\napprovals:\n  writing: true\n  section: true\n---\n\n# Prolog\n\n## Ziel\n\nZ.\n\n## Manuskript\n\nAlt.\n"}}));
  await ctx.api.matterUpdate({matter_id:"prologue", title:"Prolog", goal:"Z.", manuscript:"Neu."}); assert.equal(calls.some(x => x.commit), false); assert.match(ctx.S.msg.html, /abgeschlossen/);
  // Verfasser bei einem Teil ohne Unterschrift, leerer Titel, unbekannter Teil, Schreibfehler
  ({ctx, calls, files} = make()); await ctx.api.matterUpdate({matter_id:"prologue", title:"Prolog", byline:"X"}); assert.match(ctx.S.msg.html, /nur bei Vorwort und Nachwort/);
  await ctx.api.matterUpdate({matter_id:"prologue", title:"  "}); assert.match(ctx.S.msg.html, /Titel darf nicht leer/); await ctx.api.matterUpdate({matter_id:"epilogue", title:"X"}); assert.match(ctx.S.msg.html, /nicht \(mehr\) im Buch/); assert.equal(calls.some(x => x.commit), false);
  ({ctx, calls, files} = make({fail:true})); await ctx.api.matterUpdate({matter_id:"prologue", title:"Prolog", goal:"Neu"}); assert.equal(ctx.S.msg.kind, "err"); assert.match(ctx.S.msg.html, /geschützter Branch/);
  // Konflikt: der Teil wurde nach dem Öffnen des Formulars geändert
  ({ctx, calls, files} = make()); ctx.S.matterSeen = {path:"matter/prolog.md", text:"alt", sha:"anders"}; await ctx.api.matterUpdate({matter_id:"prologue", title:"Prolog", goal:"Neu"}); assert.equal(calls.some(x => x.commit), false); assert.match(ctx.S.msg.html, /inzwischen an anderer Stelle geändert/);
  // Aktionen eingetragen
  assert.equal(typeof ctx.GW_PORTS.actions["matter.create"], "function"); assert.equal(typeof ctx.GW_PORTS.actions["matter.update"], "function");
  // Plugin-Teil (#1825): plugin und part statt path, Kernteile behalten path; Einträge bleiben beim Neuschreiben erhalten
  const block = ctx.api.matterAreaBlock("back_matter", [
    {id:"mat-epilog", kind:"epilogue", title:"Epilog", path:"matter/epilog.md"},
    {id:"mat-index-psm", kind:"plugin", plugin:"index", part:"psm", title:"PSM-Index"}]);
  assert.match(block, /- id: mat-epilog\n    kind: epilogue\n    title: Epilog\n    path: matter\/epilog.md/);
  assert.match(block, /- id: mat-index-psm\n    kind: plugin\n    title: PSM-Index\n    plugin: index\n    part: psm/);
  assert.doesNotMatch(block, /mat-index-psm[\s\S]*path:/);
  console.log("matter-bearbeiten.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
