// Zentraler Zustimmungs-Guard am Laufanschluss (#1743, Q465): Die Cloud-Zustimmung der Bibliothek gilt für
// jede kostenpflichtige Verbindung wie für OpenHands. Geprüft wird vor HTTP, Budgetreservierung und Start,
// auch für jede Rückfallposition. Eigene OpenAI-kompatible Server und die GitHub-Action des Buchs bleiben.
// Aufruf: node apps/web/tests/ki-zustimmung-lauf.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");

const CHAPTERS = [
  {id:"ch-01", title:"Ankunft", sections:[{id:"sec-01", title:"Hafen", path:"chapters/ch-01/sections/sec-01.md", status:"writing"}]}
];

function form(values, checked){
  return {
    values, checked,
    querySelector: sel => {
      const m = /^\[name="([^"]+)"\]$/.exec(sel), k = m && m[1];
      if (!k) return null;
      if (sel.includes(":checked")) return checked.includes(k) ? {checked:true, value:k} : null;
      return {value:values[k] === undefined ? "" : values[k], checked:!!values[k]};
    },
    querySelectorAll: sel => /:checked/.test(sel) ? checked.map(v => ({value:v})) : []
  };
}

/* Ein Lauf mit einer echten Verbindung: kiAccessList, Zustimmung und Anschluss kommen aus den Quellen;
   nur der Ausführer ist nachgestellt, damit kein Provider angesprochen wird. */
function make(over){
  over = over || {};
  const speicher = {"gw.ki.keys": JSON.stringify({OPENAI_API_KEY:"sk-test-openai"})};
  const starts = [], dispatched = [], ohStarts = [];
  const ctx = {
    S:{owner:"o", repo:"r", book:{branch:"buch/x", title:"Testbuch"}, cfg:over.cfg || {}, readRef:"buch/x", login:"peter"},
    GW_PORTS:{}, store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = v; }},
    console, setTimeout, clearTimeout, Date, JSON, Object, String, Number, Math, Promise, Set, Array, RegExp, Error,
    esc:String, chapters:() => CHAPTERS, allSecs:() => CHAPTERS.flatMap(c => c.sections.map(s => ({c, s}))),
    cached:() => null, front:() => ({}), msOf:t => String(t || ""), chkScopeNumber:() => "",
    show(){}, loadBookData:async () => {}, loadSecFiles:async () => {}, busy(){}, crumbs(){},
    $:() => null, msgBox:() => "", window:{scrollTo(){}}, errText:e => String((e && e.message) || e),
    getFile:async () => { throw {message:"ohne Datei"}; }, webResearch:async () => {}, nowIso:() => "2026-12-22T08:00:00Z",
    document:{addEventListener(){}, getElementById:() => null, querySelectorAll:() => []},
    __start:(art, prompt, opts) => { starts.push({art, prompt, opts}); return "lauf-" + art; },
    __dispatch:(file, ref, inputs) => { dispatched.push({file, ref, inputs}); },
    __ohStart:(text, opts) => { ohStarts.push({text, opts}); return "conv-openhands"; }
  };
  harness.run(ctx, ["ai/provider-core-web.js", "ai/executor-web.js", "ai/budget-web.js", "ai/lauf-anschluss-web.js", "einstellungen-web.js"]);
  vm.runInContext(`this.api = {GW_PORTS, GW_EXECUTORS, SET};`, ctx);
  ctx.api.SET.aiLib = over.aiLib === undefined
    ? {cloud_consent:{granted:true, granted_at:"2026-12-20T10:00:00Z"}, accesses:{openai:{enabled:true, position:1, limit_runs:5, key_name:"OPENAI_API_KEY"}}}
    : over.aiLib;
  ctx.api.SET.aiLibFor = "o/r";
  ctx.GW_PORTS.git = {dispatch:async (file, ref, inputs) => ctx.__dispatch(file, ref, inputs), listRuns:async () => [], runJobs:async () => [], cancelRun:async () => {}};
  ctx.GW_PORTS.ai = vm.runInContext("aiLaufAnschluss()", ctx);
  ctx.ohStart = ctx.__ohStart;
  vm.runInContext(`GW_EXECUTORS.register("openai", () => ({name:"openai", capabilities:() => ({cost:true, repoWrite:true}),
    start:(p, o) => Promise.resolve(__start("openai", p, o)), status:async () => ({}), result:async () => ({}), cancel:async () => ({})}));
  GW_EXECUTORS.register("openai_compatible", () => ({name:"openai_compatible", capabilities:() => ({repoWrite:true}),
    start:(p, o) => Promise.resolve(__start("openai_compatible", p, o)), status:async () => ({}), result:async () => ({}), cancel:async () => ({})}));`, ctx);
  harness.run(ctx, ["ki-web.js"]);
  vm.runInContext("this.ki = {kiStartAnalysis, KI};", ctx);
  return {ctx, starts, dispatched, ohStarts, ki:ctx.ki, SET:ctx.api.SET, anschluss:ctx.GW_PORTS.ai, budget:vm.runInContext("({budgetZustand, budgetLaden})", ctx)};
}
const OPENAI_ROW = {id:"openai", name:"OpenAI", type:"openai", limit_runs:5};
const zustand = (t, row) => JSON.parse(JSON.stringify(t.budget.budgetZustand(row || OPENAI_ROW)));

async function abgelehnt(t, muster){
  try { await t.ki.kiStartAnalysis(form({scope:"2"}, ["language"])); }
  catch (e){ assert.match(String(e && e.message), muster); assert.equal(e.code, "ai_lauf"); return e; }
  assert.fail("Der Lauf hätte ohne Zustimmung nicht starten dürfen.");
}

(async () => {
  // 1. Widerrufene Bibliothekszustimmung: klare Meldung, kein Ausführer, keine Reservierung
  let t = make({aiLib:{cloud_consent:{granted:false, revoked_at:"2026-12-21T10:00:00Z"}, accesses:{openai:{enabled:true, position:1, limit_runs:5, key_name:"OPENAI_API_KEY"}}}});
  let e = await abgelehnt(t, /Ohne Zustimmung startet nichts/);
  assert.match(e.message, /widerrufen/);
  assert.match(e.message, /OpenAI/);
  assert.equal(t.starts.length, 0, "kein HTTP an den Anbieter");
  assert.equal(zustand(t).reserviert, 0, "keine Budgetreservierung");
  assert.equal(zustand(t).runs, 0, "kein Lauf gebucht");

  // 2. Fehlende Zustimmung (ai.yml ohne cloud_consent): gleiche Ablehnung
  t = make({aiLib:{accesses:{openai:{enabled:true, position:1, limit_runs:5, key_name:"OPENAI_API_KEY"}}}});
  e = await abgelehnt(t, /noch nicht erlaubt/);
  assert.equal(t.starts.length, 0);
  assert.equal(zustand(t).reserviert, 0);

  // 3. Buch widerspricht (cloud_consent: false in ghostwriter.yml), Bibliothek erlaubt: Ablehnung nennt das Buch
  t = make({cfg:{cloud_consent:false}});
  e = await abgelehnt(t, /Dieses Buch widerspricht/);
  assert.equal(t.starts.length, 0);
  assert.equal(zustand(t).reserviert, 0);

  // 4. Gegenprobe: mit gültiger Zustimmung erreicht der echte Formulareinstieg den Adapter und prüft Schlüssel/Limit
  t = make({});
  assert.equal(await t.ki.kiStartAnalysis(form({scope:"2"}, ["language"])), "");
  assert.equal(t.starts.length, 1, "genau ein Lauf");
  assert.equal(t.starts[0].art, "openai");
  assert.equal(t.starts[0].opts.key, "sk-test-openai", "der Schlüssel der Verbindung geht mit");
  assert.match(t.starts[0].prompt, /scripts\/analyze\.py \. run --kind language --scope 2/);
  assert.equal(t.ki.KI.runs[0].id, "lauf-openai");
  assert.equal(zustand(t).runs, 1, "der Lauf ist gebucht");

  // 5. Rückfall: ohne Zustimmung wird die kostenpflichtige Position übergangen, der eigene Server übernimmt
  t = make({aiLib:{cloud_consent:{granted:false}, accesses:{
    openai:{enabled:true, position:1, limit_runs:5, key_name:"OPENAI_API_KEY"},
    compat:{type:"openai_compatible", name:"Eigener Server", enabled:true, position:2, base_url:"http://127.0.0.1:11434"}}}});
  assert.equal(await t.ki.kiStartAnalysis(form({scope:"2"}, ["language"])), "");
  assert.deepEqual(t.starts.map(s => s.art), ["openai_compatible"], "nur der eigene Server startet");
  assert.match(t.anschluss.uebernahme(), /Position 1 \(OpenAI\): Zustimmung fehlt/);
  assert.match(t.anschluss.uebernahme(), /Position 2 \(Eigener Server\) übernimmt/);
  assert.equal(zustand(t).reserviert, 0, "die gesperrte Position reserviert nichts");
  assert.equal(zustand(t, {id:"compat", name:"Eigener Server", type:"openai_compatible"}).runs, 1);

  // 6. Auch der OpenHands-Weg prüft die Zustimmung vor jedem Start
  t = make({aiLib:{cloud_consent:{granted:false}, accesses:{openhands:{enabled:true, position:1, limit_runs:5}}}});
  await abgelehnt(t, /Ohne Zustimmung startet nichts/);
  assert.equal(t.ohStarts.length, 0, "keine Sandbox und keine Konversation");
  assert.equal(zustand(t, {id:"openhands", name:"OpenHands", type:"openhands", limit_runs:5}).reserviert, 0);
  t = make({aiLib:{cloud_consent:{granted:true}, default_provider:"openhands", default_model:"deepseek-v4.1-flash",
    accesses:{openhands:{enabled:true, position:1, limit_runs:5}}}});
  assert.equal(await t.ki.kiStartAnalysis(form({scope:"2"}, ["language"])), "");
  assert.equal(t.ohStarts.length, 1, "mit Zustimmung läuft OpenHands wie bisher");
  assert.equal(t.starts.length, 0);

  // 6b. #1822: Ohne Paar aus Verbindung und Modell startet nichts – der Klartext kommt vor dem Start
  t = make({aiLib:{cloud_consent:{granted:true}, accesses:{openhands:{enabled:true, position:1, limit_runs:5}}}});
  let ohnePaar;
  try { await t.ki.kiStartAnalysis(form({scope:"2"}, ["language"])); assert.fail("ohne Modell darf nichts starten"); }
  catch (err) { ohnePaar = err; }
  assert.equal(ohnePaar.code, "ai_setup", "eigene Fehlerklasse, kein anonymer Startfehler");
  assert.equal(ohnePaar.einstellungen, "ki", "das Formular hängt den Weg zu den Einstellungen an");
  assert.match(ohnePaar.message, /Kein Lauf gestartet/);
  assert.match(ohnePaar.message, /Verbindung mit Modell/);
  assert.match(ohnePaar.message, /Einstellungen › KI/);
  assert.doesNotMatch(ohnePaar.message, /wirksames Paar|Fähigkeit/, "kein Fachwort aus der Innensicht");
  assert.equal(t.ohStarts.length, 0, "keine Sandbox und keine Konversation");
  assert.equal(zustand(t, {id:"openhands", name:"OpenHands", type:"openhands", limit_runs:5}).reserviert, 0, "keine Reservierung");
  // Nennt die Verbindung, wenn nur das Modell fehlt
  t = make({aiLib:{cloud_consent:{granted:true}, default_provider:"openhands", accesses:{openhands:{enabled:true, position:1, limit_runs:5}}}});
  await assert.rejects(() => t.ki.kiStartAnalysis(form({scope:"2"}, ["language"])),
    e => e.code === "ai_setup" && /Zur Verbindung „openhands“ ist kein Modell eingetragen/.test(e.message));
  assert.equal(t.ohStarts.length, 0);

  // 6c. #1822: Fehlt das Paar nur für OpenHands, übernimmt die nächste Position im Klartext
  t = make({aiLib:{cloud_consent:{granted:true}, accesses:{
    openhands:{enabled:true, position:1, limit_runs:5},
    openai:{enabled:true, position:2, limit_runs:5, key_name:"OPENAI_API_KEY"}}}});
  assert.equal(await t.ki.kiStartAnalysis(form({scope:"2"}, ["language"])), "");
  assert.deepEqual(t.starts.map(s => s.art), ["openai"], "die Verbindung mit Modell übernimmt");
  assert.equal(t.ohStarts.length, 0, "OpenHands wird nicht angesprochen");
  assert.match(t.anschluss.uebernahme(), /Position 1 \(OpenHands\): Fähigkeit fehlt – Für OpenHands fehlt noch die Verbindung mit Modell/);
  assert.match(t.anschluss.uebernahme(), /Position 2 \(OpenAI\) übernimmt/);
  assert.equal(zustand(t, {id:"openhands", name:"OpenHands", type:"openhands", limit_runs:5}).reserviert, 0, "OpenHands reserviert nichts");

  // 7. Ohne Verbindung bleibt die GitHub-Action der Weg (#1584): kein Provider, keine Cloud-Zustimmung nötig
  t = make({aiLib:{cloud_consent:{granted:false}, accesses:{}}});
  assert.equal(await t.ki.kiStartAnalysis(form({scope:"2"}, ["language"])), "");
  assert.deepEqual(t.dispatched.map(d => d.file), ["analyse.yml"]);
  assert.equal(t.starts.length, 0);
  assert.equal(t.ohStarts.length, 0);

  console.log("ki-zustimmung-lauf.test.cjs: ok");
})().catch(e => { console.error(e && (e.stack || e.message || e)); process.exit(1); });
