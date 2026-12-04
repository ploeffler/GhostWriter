// Eine nicht geladene Abschnittsdatei sperrt ihre Umsetzung, ohne die Durchsicht abstürzen zu lassen (#993).
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
const file = "editorial/durchsicht-test.yml", s = {id:"sec-1", path:"chapters/01/sections/01.md"}, c = {status:"writing", sections:[s]};
const data = {autorenentscheidung:[{id:"A1", section_id:s.id, abschnitt:"1.1", alt:"Alt", neu:"Neu", entscheidung:"ja"}]};
let cachedFile, commits = 0;
const S = {readRef:"w"};
const ctx = {S, window:{}, reviewEntries:d => (d.autorenentscheidung || []).map(e => ["autorenentscheidung", e]),
  cached:() => cachedFile, msOf:t => t.split("\n## Manuskript\n")[1] || "", front:() => ({status:"revision"}),
  esc:String, busy:() => {}, show:() => {}, allSecs:() => [{c, s}], loadSecFiles:async () => {},
  reviewLoad:async () => ({text:"unchanged review", data}), prepareWork:async () => "w", loadBookData:async () => {},
  commit:async () => { commits++; }, failMsg:e => ({kind:"err", html:e.message}), Object, String, Number, Array, Set, Map};
vm.createContext(ctx);
vm.runInContext(read("s14-rueckgabe.js") + "\nthis.api = {reviewPlanItems, reviewPlan, reviewApply};", ctx);
(async () => {
  for (const missing of [undefined, null, {}, {text:null}]) {
    cachedFile = missing;
    const [item] = ctx.api.reviewPlanItems(data, [{c, s}]);
    assert.equal(item.mark, "⛔"); assert.equal(item.why, "Abschnitt nicht lesbar: später erneut prüfen");
    await ctx.api.reviewPlan({file}); assert.match(S.msg.html, /⛔/); assert.match(S.msg.html, /Abschnitt nicht lesbar/); assert.doesNotMatch(S.msg.html, /data-act="reviewapply"/);
    await ctx.api.reviewApply({file}); assert.match(S.msg.html, /Nichts umgesetzt/); assert.match(S.msg.html, /Abschnitt nicht lesbar/);
  }
  assert.equal(commits, 0, "eine unlesbare Datei wird weder geändert noch als umgesetzt markiert");
  assert.equal(data.autorenentscheidung[0].umgesetzt, undefined);
  // Nach erfolgreichem Neuladen ist derselbe Eintrag wieder umsetzbar.
  cachedFile = {text:"---\nstatus: revision\n---\n\n## Manuskript\nAlt"};
  assert.equal(ctx.api.reviewPlanItems(data, [{c, s}])[0].mark, "✅");
  cachedFile = {text:"\n## Manuskript\nAnderer Wortlaut"};
  ctx.cached = p => p === s.path ? cachedFile : {text:null};
  assert.equal(ctx.api.reviewPlanItems(data, [{c, s}, {c, s:{id:"sec-2", path:"unreadable.md"}}])[0].why, "Wortlaut nicht gefunden: Text oder Befund prüfen");
  // Ein unbekannter Abschnitt bleibt klar vom Ladefehler unterscheidbar.
  assert.equal(ctx.api.reviewPlanItems(data, [])[0].why, "Abschnitt gibt es nicht mehr");
  console.log("review-missing.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
