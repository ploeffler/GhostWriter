// Q243 (#1161): Lektorat-Fundstellen strukturiert, einzeln übernehmen/verwerfen, Faktencheck getrennt.
// Aufruf: node apps/web/tests/lektorat.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const LANGUAGE = {run:"run-007", items:[
  {where:"1.1", kind:"grammar", text:"Komma fehlt", quote:"Er ging und sie blieb"},
  {where:"1.2", kind:"repetition", text:"„Nebel“ 4×", quote:"Der Nebel lag über dem Nebel"}
]};
const CONTINUITY = {items:[{where:"1.2", text:"Alter widersprüchlich", facts:[{about:"Figur A", fact:"32", where:"1.2", quote:"sie war 32"}]}]};
const TENSION = {run:"run-004", scope:"1", items:[
  {where:"1.1", kind:"flat_tension", text:"Spannung bleibt flach (höchstens 2 von 5)", quote:"Er saß da"},
  {where:"1.2", kind:"slow_pace", text:"Tempo 40/100 bei 600 Wörtern", quote:"Dann ging er"}
]};
function make(o){
  o = o || {};
  const calls = [], files = Object.assign({
    "analysis/language/run-007.json":JSON.stringify(LANGUAGE),
    "analysis/continuity/run-002.json":JSON.stringify(CONTINUITY),
    "analysis/tension/run-004.json":JSON.stringify(TENSION),
    "story/hints.yml":"hints:\n- {id: hi-001, section: s0, source: language, kind: filler, text: alt, quote: alt}\n",
    "analysis/language/applied.yml":"runs: []\n"
  }, o.files || {});
  const ctx = {
    S:Object.assign({owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a", title:"Buch"}, msg:null}, o.S || {}),
    LEK:undefined, esc:s => String(s == null ? "" : s), $:id => ({value:o.section || "s1"}), document:{addEventListener(){}},
    window:{}, console, errText:e => (e && e.message) || String(e),
    chapters:() => [{id:"c1", title:"Kapitel", sections:[{id:"s1", title:"Eins"}, {id:"s2", title:"Zwei"}]}],
    allSecs:() => [{c:{id:"c1"}, s:{id:"s1", title:"Eins"}}, {c:{id:"c1"}, s:{id:"s2", title:"Zwei"}}],
    listDir:async dir => dir === "analysis/language" ? [{name:"run-007.json"}, {name:"run-006.json"}] : dir === "analysis/continuity" ? [{name:"run-002.json"}]
      : dir === "analysis/tension" ? [{name:"run-004.json"}] : [],
    getFile:async p => { if (!(p in files)) throw {message:"nf"}; return {text:files[p]}; },
    webProvider:async () => o.web || null,
    prepareWork:async () => "work", commit:async (list, msg, opt) => { calls.push({list, msg, opt}); return {pr:null, local:false}; },
    savedMsg:(t, r) => t, kiView:async () => "view", GW_PORTS:{git:{dispatch:async (...a) => calls.push({dispatch:a})}},
    KI_RESEARCH_WORKFLOW:"research.yml"
  };
  vm.createContext(ctx);
  vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = ctx.jsyaml;
  vm.runInContext(read("web/lektorat-web.js") + "\nthis.api = {LEK, lektoratParseRun, lektoratDiff, lektoratHintsFor, lektoratCovered, lektoratMarkApplied, lektoratSectionId, lektoratLoad, lektoratPanel, lektoratApply, lektoratApplyAll, lektoratAllButton, lektoratFactRow, lektoratFactStart};", ctx);
  return {api:ctx.api, calls, files, ctx};
}
(async () => {
  let {api} = make();
  const p = api.lektoratParseRun(LANGUAGE);
  assert.equal(p.run, "run-007"); assert.equal(p.items.length, 2);
  const diff = api.lektoratDiff(p.items[0]); assert.equal(diff.alt, "Er ging und sie blieb"); assert.equal(diff.neu, "Komma fehlt");
  assert.equal(api.lektoratSectionId("1.1"), "s1"); assert.equal(api.lektoratSectionId("1.2"), "s2");
  let hints = api.lektoratHintsFor({hints:[{id:"hi-001", section:"s1", source:"language", text:"alt"}, {id:"hi-002", section:"s2", source:"language", text:"bleibt"}]}, [p.items[0]], "language", new Set(["s1"]));
  assert.equal(hints.hints.length, 2, "alter Sprachhinweis desselben Abschnitts wird ersetzt");
  assert.equal(hints.hints.map(h => h.section).join(), "s1,s2", "nach Abschnitt sortiert wie im Skript");
  assert.equal(hints.hints.map(h => h.id).join(), "hi-003,hi-002"); assert.equal(hints.hints[0].section, "s1");
  assert.equal(api.lektoratMarkApplied({runs:["run-001"]}, "run-007").runs.join(), "run-001,run-007");

  // Liste, Diff, getrennte Widersprüche, Faktencheck über die Recherche des Buchs (#1871 Teil B).
  api = make().api;
  await api.lektoratLoad();
  const panel = await api.lektoratPanel();
  assert.match(panel, /Lektorat-Fundstellen/); assert.match(panel, /ALT:/); assert.match(panel, /Komma fehlt/);
  assert.match(panel, /Widersprüche \(getrennt\)/); assert.match(panel, /Alter widersprüchlich/);
  assert.match(panel, /Faktencheck/); assert.match(panel, /Faktencheck starten/);
  assert.match(panel, /ruft keine Websuche auf/); assert.doesNotMatch(panel, /kein Anbieter mit Websuche/);

  // Einzelne Stelle übernehmen schreibt story/hints.yml und den angewandten Lauf.
  let r = make(); api = r.api; await api.lektoratLoad(); await api.lektoratApply(0);
  const c = r.calls.find(x => x.list); assert.ok(c);
  const hint = c.list.find(x => x.path === "story/hints.yml").content;
  assert.match(hint, /section: s1/); assert.match(hint, /kind: grammar/); assert.match(hint, /text: Komma fehlt/);
  const applied = c.list.find(x => x.path === "analysis/language/applied.yml").content;
  assert.match(applied, /run-007/); assert.equal(r.api.LEK.decisions["language:0"], "applied");

  // Spannung und Tempo (2.0.0, #1873): eigener Lauf, Quelle tension, ganzer Lauf in einem Änderungspaket.
  r = make(); api = r.api; await api.lektoratLoad();
  assert.equal(api.LEK.tensionRun, "run-004"); assert.equal(api.LEK.tension.length, 2);
  const tensionPanel = await api.lektoratPanel();
  assert.match(tensionPanel, /Spannung und Tempo/); assert.match(tensionPanel, /Spannung bleibt flach/);
  assert.match(tensionPanel, /Tempo 40\/100/); assert.match(tensionPanel, /Alle 2 übernehmen/);
  await api.lektoratApplyAll("tension");
  let call = r.calls.find(x => x.list); assert.ok(call);
  assert.equal(call.msg, "Analyse übernommen: Spannung und Tempo (2 Hinweise)");
  assert.equal(call.opt.action, "analysis.apply");
  let yml = call.list.find(x => x.path === "story/hints.yml").content;
  assert.match(yml, /source: tension/); assert.match(yml, /kind: flat_tension/); assert.match(yml, /kind: slow_pace/);
  assert.match(yml, /text: alt/, "fremde Hinweise bleiben stehen (hier ein Sprachhinweis aus s0)");
  assert.match(call.list.find(x => x.path === "analysis/tension/applied.yml").content, /run-004/);
  assert.equal(api.LEK.decisions["tension:0"], "applied");

  // Ganzer Sprachlauf wie im Chat: alte Sprachhinweise der gelesenen Abschnitte werden ersetzt, Rest bleibt.
  r = make({files:{
    "analysis/language/run-007.json":JSON.stringify(LANGUAGE),
    "analysis/continuity/run-002.json":JSON.stringify(CONTINUITY),
    "analysis/tension/run-004.json":JSON.stringify(TENSION),
    "story/hints.yml":"hints:\n- {id: hi-001, section: s1, source: language, kind: filler, text: alt, quote: alt}\n- {id: hi-002, section: s2, source: tension, kind: slow_pace, text: bleibt, quote: x}\n",
    "analysis/language/applied.yml":"runs: [run-003]\n"
  }});
  api = r.api; await api.lektoratLoad(); await api.lektoratApplyAll("language");
  call = r.calls.find(x => x.list); assert.ok(call);
  assert.equal(call.msg, "Analyse übernommen: Sprache (2 Hinweise)");
  yml = call.list.find(x => x.path === "story/hints.yml").content;
  assert.match(yml, /text: bleibt/, "fremde Quelle bleibt stehen");
  assert.doesNotMatch(yml, /text: alt/, "alter Sprachhinweis des Abschnitts ist ersetzt");
  assert.match(yml, /Komma fehlt/); assert.match(yml, /„Nebel“ 4×/);
  assert.match(call.list.find(x => x.path === "analysis/language/applied.yml").content, /run-003/);
  assert.match(call.list.find(x => x.path === "analysis/language/applied.yml").content, /run-007/);

  // Faktencheck ist eine eigene Aktion und geht über die Recherche-Action (#1871 Teil B).
  r = make({web:{id:"openai", name:"OpenAI"}}); api = r.api;
  const fact = await api.lektoratFactRow(); assert.match(fact, /Faktencheck starten/);
  await api.lektoratFactStart();
  const d = r.calls.find(x => x.dispatch); assert.equal(d.dispatch[0], "research.yml"); assert.match(d.dispatch[2].question, /Faktencheck/);

  console.log("lektorat.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
