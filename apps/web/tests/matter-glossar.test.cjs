// Glossar im Browser (#951 1c, matter.glossary.update, .from_series, .to_series). Aufruf: node apps/web/tests/matter-glossar.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
// Ausgangsstand und Ergebnis stammen von scripts/matter.py: glossary-set "Öl" "Flüssig  und   fett" --new, glossary-set "apfel" "Rot", glossary-remove "Ärger"
const GY = "project:\n  title: \"Test\"\nstructure:\n  back_matter:\n  - id: mat-glossar\n    kind: glossary\n    title: Glossar\n    path: matter/glossar.md\n  chapters:\n  - id: ch-01\n    title: Eins\n    path: chapters/01\n";
const HEAD = "---\nid: mat-glossar\nkind: glossary\ntitle: Glossar\nstatus: draft\napprovals:\n  writing: true\n  section: false\n---\n\n# Glossar\n\n## Ziel\n\nBegriffe, die Leserinnen und Leser nachschlagen können.\n\n## Manuskript\n\n";
const GLOS = HEAD + "Zur Einleitung.\n\n- **Zebra**: Gestreift\n  und schnell\n- Ärger: Streit\n- Apfel: Obst\n";
const GLOS_PY = HEAD + "Zur Einleitung.\n\n- apfel: Rot\n- Öl: Flüssig und fett\n- Zebra: Gestreift und schnell\n";
function make(o){
  o = o || {}; const files = Object.assign({"ghostwriter.yml":GY, "matter/glossar.md":GLOS}, o.files || {}), calls = [], series = o.series === undefined ? {id:"ser-a", dir:"ser-a", title:"Die Reihe", terms:[{term:"Nebel", text:"Dunst"}, {term:"Zebra", text:"Pferd mit Streifen"}], extra:"bleibt"} : o.series, def = {};
  const ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, cfg:{}, files:new Map()}, window:{}, esc:String, busy(){}, errText: e => e.message, console,
    EMPTY_MS:["", "Noch nicht begonnen.", "Offen."], ind: l => l.length - l.trimStart().length,
    getFile: async p => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p], sha:"sha-" + files[p].length}; },
    prepareWork: async () => "ghostwriter/buch/a", loadBookData: async () => { ctx.S.cfg = ctx.window.jsyaml.load(files["ghostwriter.yml"]) || {}; },
    changed: (f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commit: async (fs_, message, opts) => { calls.push({commit:fs_.map(f => f.path), message, action:opts.action}); if (o.fail) throw {message:"geschützter Branch"}; if (!fs_.length) return {nothing:true}; fs_.forEach(f => { files[f.path] = f.content; }); return {pr:{number:7, url:"u"}}; },
    commitDefault: async (f, message, action) => { calls.push({default:f.map(x => x.path), message, action}); f.forEach(x => { def[x.path] = x.content; }); },
    serKnown: async () => series ? [{id:series.id, dir:series.dir, title:series.title, data:{volumes:["buch/a"]}}] : [],
    serYaml: async p => def[p] ? ctx.window.jsyaml.load(def[p]) : series ? {terms:series.terms, extra:series.extra} : null,
    savedMsg: (what, r) => r.nothing ? {kind:"info", html:"Keine Änderungen"} : {kind:"ok", html:what}, failMsg: e => ({kind:"err", html:e.message}),
    show: (v, a) => calls.push({show:v, a}), widget(){}, GW_PORTS:{}};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  ctx.front = vm.runInContext("(" + (function(t){ const m = /^---\n([\s\S]*?)\n---\n/.exec(t); try { return (m && window.jsyaml.load(m[1])) || {}; } catch (e) { return {}; } }).toString() + ")", ctx);
  const s03 = read("shared/s03-abschnittsdateien.js"); vm.runInContext(/const msOf = .*\n/.exec(s03)[0] + /function block\(md, h\)\{[\s\S]*?\n\}\n/.exec(s03)[0], ctx);
  vm.runInContext(read("web/matter-web.js") + "\n" + read("web/matter-bearbeiten-web.js") + "\n" + read("web/matter-glossar-web.js") + "\nthis.api = {matterCompareTerms, matterGlossaryUpdate, matterFromSeries, matterToSeries, matterSeries};", ctx);
  return {ctx, calls, files, def};
}
const J = x => JSON.parse(JSON.stringify(x));
(async () => {
  let {ctx, calls, files} = make();
  // Vergleich wie series.compare_terms: Reihenfolge der Serie, dann nur im Buch
  assert.deepEqual(J(ctx.api.matterCompareTerms([["Zebra", "a"], ["Bär", "b"], ["Nebel", "x"]], [{term:"nebel", text:"x"}, {term:"Zebra", text:"c"}, {term:"Qualle", text:"q"}]).map(x => [x.term, x.state])), [["nebel", "same"], ["Zebra", "differs"], ["Qualle", "missing"], ["Bär", "own"]]);
  // matter.glossary.update: neuer Begriff (Umlaut sortiert bei O), Änderung ohne Rücksicht auf Groß-/Kleinschreibung, Entfernen; Einleitung bleibt; Ergebnis wie scripts/matter.py (ein Commit)
  await ctx.api.matterGlossaryUpdate({matter_id:"mat-glossar", title:"Glossar", goal:"Begriffe, die Leserinnen und Leser nachschlagen können.", intro:"Zur Einleitung.", set:[{term:"Öl", explanation:"Flüssig  und   fett"}, {term:"apfel", explanation:"Rot"}], remove:["Ärger"]});
  assert.deepEqual(J(calls.find(c => c.commit)), {commit:["matter/glossar.md"], message:"Glossar: 3 Begriffe geändert", action:"matter.glossary.update"}); assert.equal(files["matter/glossar.md"], GLOS_PY);
  assert.deepEqual(J(calls.at(-1)), {show:"matter", a:"glossary"});
  // einzelne Eingabe: Nachricht nennt den Begriff; nur Titel/Ziel/Einleitung ändern geht auch; unverändert = keine Änderung
  ({ctx, calls, files} = make()); await ctx.api.matterGlossaryUpdate({matter_id:"glossary", set:[{term:"Neu", explanation:"Wort"}]}); assert.equal(calls.find(c => c.commit).message, "Glossar: „Neu“ eingetragen"); assert.match(files["matter/glossar.md"], /\n- Neu: Wort\n- Zebra: Gestreift und schnell\n$/);
  ({ctx, calls, files} = make()); await ctx.api.matterGlossaryUpdate({matter_id:"glossary", remove:["zebra"]}); assert.equal(calls.find(c => c.commit).message, "Glossar: „zebra“ entfernt");
  ({ctx, calls, files} = make()); await ctx.api.matterGlossaryUpdate({matter_id:"glossary", title:"Wörterbuch", intro:"Neu eingeleitet."}); assert.deepEqual(J(calls.find(c => c.commit)), {commit:["matter/glossar.md", "ghostwriter.yml"], message:"Glossar „Wörterbuch“ gespeichert", action:"matter.glossary.update"});
  assert.match(files["matter/glossar.md"], /title: Wörterbuch[\s\S]*# Wörterbuch[\s\S]*## Manuskript\n\nNeu eingeleitet\.\n\n- Apfel: Obst\n- Ärger: Streit\n- Zebra: Gestreift und schnell\n$/); assert.match(files["ghostwriter.yml"], /title: Wörterbuch/);
  ({ctx, calls, files} = make()); await ctx.api.matterGlossaryUpdate({matter_id:"glossary", title:"Glossar", intro:"Zur Einleitung.", set:[], remove:[]}); assert.equal(calls.find(c => c.commit).commit.length, 0); assert.equal(ctx.S.msg.kind, "info");
  // Fehler: Doppelpunkt, fehlende Erklärung, unbekannter Begriff, abgeschlossenes Glossar, Schreibfehler – nichts geschrieben
  for (const [d, re] of [[{set:[{term:"A: B", explanation:"x"}]}, /Begriff \(ohne Doppelpunkt\) und Erklärung/], [{set:[{term:"A", explanation:" "}]}, /Begriff \(ohne Doppelpunkt\) und Erklärung/], [{remove:["Nix"]}, /„Nix“ steht nicht im Glossar/]]){
    ({ctx, calls, files} = make()); await ctx.api.matterGlossaryUpdate(Object.assign({matter_id:"glossary"}, d)); assert.equal(calls.some(c => c.commit), false); assert.match(ctx.S.msg.html, re); assert.equal(files["matter/glossar.md"], GLOS);
  }
  ({ctx, calls, files} = make({files:{"matter/glossar.md":GLOS.replace("section: false", "section: true")}})); await ctx.api.matterGlossaryUpdate({matter_id:"glossary", set:[{term:"Neu", explanation:"x"}]}); assert.equal(calls.some(c => c.commit), false); assert.match(ctx.S.msg.html, /abgeschlossen/);
  ({ctx, calls, files} = make({fail:true})); await ctx.api.matterGlossaryUpdate({matter_id:"glossary", set:[{term:"Neu", explanation:"x"}]}); assert.match(ctx.S.msg.html, /geschützter Branch/);
  // Leeres Glossar: erster Begriff, dann wieder leer → „Noch nicht begonnen.“
  const EMPTY = HEAD + "Noch nicht begonnen.\n"; ({ctx, calls, files} = make({files:{"matter/glossar.md":EMPTY}})); await ctx.api.matterGlossaryUpdate({matter_id:"glossary", set:[{term:"A", explanation:"b"}]}); assert.equal(files["matter/glossar.md"], HEAD + "- A: b\n");
  await ctx.api.matterGlossaryUpdate({matter_id:"glossary", remove:["a"]}); assert.equal(files["matter/glossar.md"], EMPTY);
  // from_series: neuer Begriff und Angleichen (Erklärung der Serie), Schreibweise der Serie, ein Commit im Buch
  ({ctx, calls, files} = make()); await ctx.api.matterFromSeries({matter_id:"glossary", term:"nebel"}); assert.deepEqual(J(calls.find(c => c.commit)), {commit:["matter/glossar.md"], message:"Glossar: „Nebel“ aus der Serie übernommen", action:"matter.glossary.from_series"});
  assert.match(files["matter/glossar.md"], /Zur Einleitung\.\n\n- Apfel: Obst\n- Ärger: Streit\n- Nebel: Dunst\n- Zebra: Gestreift und schnell\n$/); await ctx.api.matterFromSeries({matter_id:"glossary", term:"Zebra"}); assert.match(files["matter/glossar.md"], /- Zebra: Pferd mit Streifen\n$/);
  await ctx.api.matterFromSeries({matter_id:"glossary", term:"Gibtsnicht"}); assert.match(ctx.S.msg.html, /„Gibtsnicht“ gibt es in der Serie „Die Reihe“ nicht/);
  ({ctx, calls, files} = make({series:null})); await ctx.api.matterFromSeries({matter_id:"glossary", term:"Nebel"}); assert.match(ctx.S.msg.html, /gehört zu keiner Serie/); assert.equal(calls.some(c => c.commit), false);
  ({ctx, calls, files} = make({files:{"matter/glossar.md":GLOS.replace("section: false", "section: true")}})); await ctx.api.matterFromSeries({matter_id:"glossary", term:"Nebel"}); assert.match(ctx.S.msg.html, /abgeschlossen/);
  // to_series: Begriff mit Erklärung des Buchs in series/<ser>/glossary.yml auf dem Standard-Branch, sortiert, Übriges bleibt; kein Änderungspaket
  ({ctx, calls, files} = make()); const r = make(); await r.ctx.api.matterToSeries({matter_id:"glossary", term:"ärger"}); const d = r.calls.find(c => c.default);
  assert.deepEqual(J(d), {default:["series/ser-a/glossary.yml"], message:"Serie „Die Reihe“: Begriff „Ärger“ eingetragen", action:"matter.glossary.to_series"}); assert.equal(r.calls.some(c => c.commit), false);
  assert.deepEqual(J(r.ctx.window.jsyaml.load(r.def["series/ser-a/glossary.yml"])), {terms:[{term:"Ärger", text:"Streit"}, {term:"Nebel", text:"Dunst"}, {term:"Zebra", text:"Pferd mit Streifen"}], extra:"bleibt"});
  await r.ctx.api.matterToSeries({matter_id:"glossary", term:"Zebra"}); assert.deepEqual(J(r.ctx.window.jsyaml.load(r.def["series/ser-a/glossary.yml"]).terms.map(x => x.text)), ["Streit", "Dunst", "Gestreift und schnell"], "vorhandener Begriff der Serie wird ersetzt");
  assert.match(r.def["series/ser-a/glossary.yml"], /^terms:\n- term: Ärger\n  text: Streit\n/, "Listenform wie PyYAML");
  await r.ctx.api.matterToSeries({matter_id:"glossary", term:"Nix"}); assert.match(r.ctx.S.msg.html, /„Nix“ steht nicht im Glossar dieses Buchs/);
  const n = make({series:null}); await n.ctx.api.matterToSeries({matter_id:"glossary", term:"Zebra"}); assert.match(n.ctx.S.msg.html, /gehört zu keiner Serie/); assert.equal(n.calls.some(c => c.default), false);
  for (const a of ["matter.glossary.update", "matter.glossary.from_series", "matter.glossary.to_series"]) assert.equal(typeof ctx.GW_PORTS.actions[a], "function", a);
  console.log("matter-glossar.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
