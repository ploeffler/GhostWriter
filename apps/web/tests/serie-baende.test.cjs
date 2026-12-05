// Bände der Serie in der Web-App (#951 1c, series.volume.add/remove, series.reorder). Aufruf: node apps/web/tests/serie-baende.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const LIB = "project:\n  language: de\nstructure:\n  chapters: []\n";
const S1 = () => ({"series/ser-a/series.yml":{id:"ser-a", title:"Reihe A", kind:"continuous", volumes:["buch/eins", "buch/zwei"]}, "series/ser-b/series.yml":{id:"ser-b", title:"Reihe B", kind:"continuous", volumes:["buch/fremd"]}});
function make(o){
  o = o || {}; const calls = [], series = o.series || S1();
  const books = ["eins", "zwei", "drei", "fremd"].map(n => ({branch:"buch/" + n, title:n}));
  const ctx = {S:{owner:"o", repo:"r", head:"h", view:"series", role:null, lib:{books, series:[{id:"ser-a", title:"Reihe A", volumes:["buch/eins", "buch/zwei"]}, {id:"ser-b", title:"Reihe B", volumes:["buch/fremd"]}]}}, window:{}, esc:String, busy(){}, errText: e => e.message, needWrite(){},
    base: () => ({LANGUAGE:"de", HEAD_SHA:"h"}), here: () => ({view:"project"}), defaultBranch: async () => "main", back(){},
    getFile: async p => { if (p === "ghostwriter.yml") return {text:LIB}; throw {message:"nf " + p}; },
    serYaml: async p => series[p] ? JSON.parse(JSON.stringify(series[p])) : null, listDefault: async () => Object.keys(series).map(k => ({name:k.split("/")[1], type:"dir"})), pool: async (items, n, fn) => Promise.all(items.map(fn)),
    form(){}, show: (v, a) => calls.push({show:v, a}), GW_PORTS:{git:{repoInfo: async () => ({permissions:{push:o.push !== false}}), pushFiles: async (b, f, m, a) => { calls.push({pushFiles:b, files:f, message:m, action:a}); if (o.pushFail) throw {message:"geschützter Branch"}; }}}, console};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("web/buch-anlegen-web.js") + "\n" + read("web/serie-bearbeiten-web.js") + "\n" + read("web/serie-baende-web.js") + "\nthis.api = {serVolumeAdd, serVolumeRemove, serReorder};", ctx);
  return {ctx, calls};
}
const pf = calls => calls.find(c => c.pushFiles), written = c => c.files[0].content;
(async () => {
  // Hinzufügen: als nächster Band, ein Commit, Buch bleibt unverändert (nur series.yml)
  let {ctx, calls} = make(); await ctx.api.serVolumeAdd({series_id:"ser-a", branch:"buch/drei"});
  assert.equal(calls.filter(c => c.pushFiles).length, 1); assert.equal(pf(calls).pushFiles, "main"); assert.equal(pf(calls).files.length, 1); assert.equal(pf(calls).files[0].path, "series/ser-a/series.yml");
  assert.match(written(pf(calls)), /volumes:\n  - buch\/eins\n  - buch\/zwei\n  - buch\/drei\n/); assert.equal(pf(calls).message, "Band 3 zur Serie „Reihe A“ hinzugefügt"); assert.equal(pf(calls).action, "series.volume.add");
  assert.equal(calls.at(-1).show, "series"); assert.equal(ctx.S.msg.kind, "ok"); assert.equal(ctx.S.lib.series[0].volumes.length, 3);
  // Abgelehnt: Buch einer anderen Serie, schon Band dieser Serie, kein Buch der Bibliothek, kein Buch angegeben
  for (const [b, re] of [["buch/fremd", /gehört schon zur Serie „Reihe B“/], ["buch/eins", /schon Band 1 dieser Serie/], ["buch/gibtsnicht", /kein Buch dieser Bibliothek/], ["", /Buch fehlt/]]){
    ({ctx, calls} = make()); await ctx.api.serVolumeAdd({series_id:"ser-a", branch:b}); assert.equal(calls.some(c => c.pushFiles), false, b); assert.equal(ctx.S.msg.kind, "err"); assert.match(ctx.S.msg.html, re);
  }
  // Entfernen: aus volumes gestrichen, Nachricht wie START.md
  ({ctx, calls} = make()); await ctx.api.serVolumeRemove({series_id:"ser-a", branch:"buch/eins"});
  assert.match(written(pf(calls)), /volumes:\n  - buch\/zwei\n/); assert.equal(pf(calls).message, "Band aus der Serie „Reihe A“ entfernt"); assert.equal(pf(calls).action, "series.volume.remove"); assert.deepEqual(JSON.parse(JSON.stringify(ctx.S.lib.series[0].volumes)), ["buch/zwei"]);
  ({ctx, calls} = make()); await ctx.api.serVolumeRemove({series_id:"ser-a", branch:"buch/drei"}); assert.equal(calls.some(c => c.pushFiles), false); assert.match(ctx.S.msg.html, /kein Band dieser Serie/);
  // Reihenfolge: genau die Bände, sonst Fehler
  ({ctx, calls} = make()); await ctx.api.serReorder({series_id:"ser-a", order:["buch/zwei", "buch/eins"]});
  assert.match(written(pf(calls)), /volumes:\n  - buch\/zwei\n  - buch\/eins\n/); assert.equal(pf(calls).message, "Bandreihenfolge der Serie „Reihe A“ geändert"); assert.equal(pf(calls).action, "series.reorder");
  for (const order of [["buch/zwei"], ["buch/zwei", "buch/eins", "buch/drei"], ["buch/zwei", "buch/zwei"], undefined]){
    ({ctx, calls} = make()); await ctx.api.serReorder({series_id:"ser-a", order}); assert.equal(calls.some(c => c.pushFiles), false); assert.match(ctx.S.msg.html, /genau die Bände/);
  }
  // Serie unlesbar, kein Schreibrecht, Fehler beim Schreiben: nichts geändert, Meldung
  ({ctx, calls} = make()); await ctx.api.serVolumeAdd({series_id:"ser-x", branch:"buch/drei"}); assert.match(ctx.S.msg.html, /nicht lesbar/);
  ({ctx, calls} = make({push:false})); await ctx.api.serReorder({series_id:"ser-a", order:["buch/zwei", "buch/eins"]}); assert.match(ctx.S.msg.html, /kein Schreibrecht/); assert.equal(calls.some(c => c.pushFiles), false);
  ({ctx, calls} = make({pushFail:true})); await ctx.api.serVolumeAdd({series_id:"ser-a", branch:"buch/drei"}); assert.match(ctx.S.msg.html, /geschützter Branch/); assert.equal(ctx.S.lib.series[0].volumes.length, 2);
  console.log("serie-baende ok");
})().catch(e => { console.error(e); process.exit(1); });
