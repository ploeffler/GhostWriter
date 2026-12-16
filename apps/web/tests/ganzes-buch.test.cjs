// Q238 (#1160): Ganze-Buch-Lauf mit Fortschritt, Abbruch und Dauer/Kosten.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");

function make(over){
  over = over || {};
  const calls = {cancel:[], dispatch:[], view:0, timers:[], pending:new Set()};
  let seq = 0;
  const S = {view:"project", readRef:"main", book:{branch:"buch/test"}};
  const files = {"analysis/cache/characters":[{name:"a.json"},{name:"b.json"}], "analysis/cache/summaries":[{name:"a.json"}]};
  const ctx = {
    S, KI:{tab:"analysis", open:true}, esc:x => String(x), errText:e => e.message || String(e),
    allSecs:() => [{}, {}, {}], window:{},
    clearTimeout:id => calls.pending.delete(id),
    setTimeout:(fn, ms) => { const id = ++seq; calls.timers.push(fn); calls.pending.add(id); return id; },
    getFile:async () => ({text:`entries:\n  - occurred_at: ${new Date().toISOString()}\n    cost_amount: 1.5\n    currency: EUR\n  - occurred_at: 2026-12-12T19:00:00Z\n    cost_amount: 9\n    currency: EUR\n`}),
    GW_PORTS:{git:{
      listDir:async dir => files[dir] || [],
      listRuns:async () => over.runs || [{id:7, status:"completed", conclusion:over.conclusion || "success", created:new Date().toISOString()}],
      runJobs:async () => [{name:"process", status:"completed", conclusion:"success", steps:[]}],
      cancelRun:async id => calls.cancel.push(id), dispatch:async (f, r, i) => calls.dispatch.push({f, r, i})
    }},
    kiView:async () => { calls.view++; }
  };
  vm.createContext(ctx);
  vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = ctx.jsyaml;
  vm.runInContext(read("shared/s15-ki-laeufe.js") + "\nthis.api={WB, wbDuration, wbProgress, wbCost, wholeBookStarted, wholeBookCancel, wholeBookRestart};", ctx);
  return {ctx, S, calls, api:ctx.api};
}

(async () => {
  let t = make({});
  assert.equal(t.api.wbDuration(65 * 1000), "1 min 5 s");
  assert.equal(t.api.wbDuration(3700 * 1000), "1 h 1 min");

  await t.api.wbProgress("characters,summaries");
  assert.deepEqual(JSON.parse(JSON.stringify(t.api.WB.progress)), {done:3, total:6}, "Fortschritt je Einheit aus dem Zwischenspeicher");

  await t.api.wbCost(Date.parse("2026-12-12T19:30:00Z"));
  assert.equal(t.api.WB.cost, "1,50 EUR", "nur Kosten nach dem Start");

  t.api.wholeBookStarted("characters,summaries");
  assert.equal(t.api.WB.active, true);
  assert.equal(t.api.WB.kinds, "characters,summaries");
  assert.ok(t.api.WB.started > 0);
  assert.equal(t.calls.timers.length, 1, "kein Hintergrundlauf außerhalb der offenen Ansicht: ein Timer für die Ansicht");
  await t.calls.timers[0]();
  assert.equal(t.api.WB.active, false);
  assert.match(t.api.WB.msg, /Fertig/);
  assert.equal(t.api.WB.cost, "1,50 EUR");
  assert.equal(t.calls.view, 1, "Ansicht wird mit Fortschritt neu gezeichnet");
  assert.equal(t.calls.pending.size, 0, "nach dem Ende läuft kein Timer mehr");

  // #1388: die Abfrage setzt sich in jedem Durchlauf neu an, bei offener Ansicht genau ein Timer.
  const o = {};
  t = make(o);
  o.runs = [{id:7, status:"in_progress", conclusion:null, created:new Date().toISOString()}];
  t.api.wholeBookStarted("characters");
  assert.equal(t.calls.timers.length, 1, "ein Timer nach dem Start");
  assert.equal(t.calls.pending.size, 1, "genau ein Timer läuft");
  await t.calls.timers[0]();
  assert.equal(t.api.WB.active, true, "laufender Lauf bleibt in Beobachtung");
  assert.match(t.api.WB.msg, /läuft/);
  assert.equal(t.calls.timers.length, 2, "der zweite Durchlauf setzt einen neuen Timer");
  assert.equal(t.calls.pending.size, 1, "auch bei offener Ansicht nur ein Timer");
  await t.calls.timers[1]();
  assert.equal(t.calls.timers.length, 3, "die Abfrage läuft weiter, solange die Karte offen ist");
  assert.equal(t.calls.pending.size, 1);
  assert.equal(t.calls.view, 2, "jeder Durchlauf zeichnet die Ansicht neu");
  o.runs = [{id:7, status:"completed", conclusion:"success", created:new Date().toISOString()}];
  await t.calls.timers[2]();
  assert.equal(t.api.WB.active, false);
  assert.match(t.api.WB.msg, /Fertig/);
  assert.equal(t.calls.timers.length, 3, "nach dem Ende kein weiterer Timer");
  assert.equal(t.calls.pending.size, 0);

  // #1388: nach 60 Minuten meldet die Abfrage den Stillstand, statt still einzufrieren.
  const o3 = {};
  t = make(o3);
  o3.runs = [{id:7, status:"in_progress", conclusion:null, created:new Date().toISOString()}];
  t.api.wholeBookStarted("characters");
  t.api.WB.until = Date.now() - 1;
  await t.calls.timers[0]();
  assert.equal(t.api.WB.active, false, "die Abfrage endet nach 60 Minuten");
  assert.match(t.api.WB.msg, /60 Minuten/);
  assert.match(t.api.WB.msg, /Ausgabe und Läufe/);
  assert.equal(t.calls.pending.size, 0, "kein Timer nach dem Stillstand");

  // #1388: bei fertigem Lauf ist Abbrechen gesperrt.
  t = make({});
  t.api.wholeBookStarted("characters");
  t.api.WB.runId = 7; t.api.WB.status = "completed";
  await t.api.wholeBookCancel();
  assert.equal(t.calls.cancel.length, 0, "ein fertiger Lauf wird nicht abgebrochen");
  assert.match(t.api.WB.msg, /beendet/);

  // Ohne offene Karte wird nicht abgefragt.
  t = make({});
  t.ctx.KI.open = false;
  t.api.wholeBookStarted("characters");
  assert.equal(t.calls.timers.length, 0, "kein Timer, solange die Karte zu ist");

  t = make({});
  t.api.wholeBookStarted("characters");
  t.api.WB.runId = 7;
  await t.api.wholeBookCancel();
  assert.equal(JSON.stringify(t.calls.cancel), JSON.stringify([7]), "Abbruch beendet genau den beobachteten Lauf");
  assert.equal(t.api.WB.canceled, true);
  assert.match(t.api.WB.msg, /Abbruch/);
  assert.equal(t.calls.dispatch.length, 0, "Abbruch startet nichts und schreibt nichts");

  t = make({conclusion:"cancelled"});
  t.api.wholeBookStarted("characters");
  await t.calls.timers[0]();
  assert.equal(t.api.WB.active, false);
  assert.match(t.api.WB.msg, /Abgebrochen/);
  assert.match(t.api.WB.msg, /nichts übernommen/);

  t = make({});
  t.api.WB.inputs = {kind:"characters", scope:"book"};
  await t.api.wholeBookRestart();
  assert.equal(JSON.stringify(t.calls.dispatch), JSON.stringify([{f:"analyse.yml", r:"buch/test", i:{kind:"characters", scope:"book"}}]));
  assert.equal(t.api.WB.active, true);

  console.log("ganzes-buch.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
