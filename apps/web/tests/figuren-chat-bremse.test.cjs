// Figurengespräch (#1506): Detailseite legt an, Verlassen ohne Nachricht löscht, Benutztes bleibt.
// Bremse nur für in diesem Besuch angelegte und unbenutzte Konversationen; Fehler blockieren nie.
// Aufruf: node apps/web/tests/figuren-chat-bremse.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const web = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const src = web("ai/executor-web.js") + "\n" + web("ai/lauf-anschluss-web.js") + "\n" + web("einstellungen-web.js") + "\n"
  + web("figuren-chat-web.js") + "\n" + web("figuren-chat-vorbereitung-web.js");

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), calls = [], sends = [], deletes = [], listeners = {}, panels = [];
  let n = 0, chain = Promise.resolve(), fails = o.deleteFails || 0;
  const ctx = {
    S: o.S || {owner:"o", repo:"r", book:{branch:"buch/a"}},
    store:{get:k => mem.has(k) ? mem.get(k) : null, set:(k,v) => mem.set(k, String(v))},
    esc:s => String(s),
    document:{addEventListener(){}, getElementById(){ return null; }, querySelector(){ return null; }, querySelectorAll(){ return []; },
      documentElement:{style:{setProperty(){}}}, createElement(){ return {dataset:{}, style:{}, addEventListener(){}, appendChild(){}, classList:{toggle(){}}}; }},
    window:{scrollTo(){}, location:{search:""}, jsyaml:null,
      addEventListener:(name, fn) => { (listeners[name] = listeners[name] || []).push(fn); }},
    location:{search:""}, navigator:{},
    ROLE_DE:{main:"Hauptfigur"},
    console, Promise, JSON, Math, Date, Number, String, Object, Array, RegExp, Map, Set, Error, URLSearchParams,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN,
    setTimeout:fn => setTimeout(fn, 0), clearTimeout, confirm:() => true, alert(){},
    GW_PORTS:{views:{}, actions:{}, afterRender:null, git:{}},
    getFile:async () => null
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  vm.runInContext("AI_LAUF_WAIT = 0;", ctx);
  const stubs = {
    accActiveId:() => 1,
    ohKey:() => true,
    ohConsentLoad:async () => null,
    ohConsentOk:() => o.consent !== false,
    ohAiConfig:async () => ({llm_model:"openhands/deepseek-v4.1-flash"}),
    ohAnchorResolve:async () => o.noAnchor ? null : {conversation_id:"anchor-1", sandbox_id:"sb-1", at:1},
    ohSandboxCreate:async () => ({id:"anchor-1", sandbox_id:"sb-1"}),
    ohSandboxState:async () => o.sandboxState || {state:"running", sandbox_id:"sb-1"},
    ohSandboxResume:async () => {},
    ohSend:async (id, text) => { sends.push({id, text}); return {success:true}; },
    ohSessionRecord:async id => {
      const q = o.statuses && o.statuses[id];
      const status = Array.isArray(q) ? (q.length > 1 ? q.shift() : q[0]) : "idle";
      return {execution_status:status, metrics:{accumulated_cost:0.01, accumulated_token_usage:12}};
    },
    ohQuotaBlocksStart:() => false, ohQuotaBlocked:() => false, ohQuotaBlocksNewSandbox:() => false,
    ohFetch:async (url, opts) => {
      calls.push({url, opts});
      if (opts && opts.method === "DELETE"){
        deletes.push({url, opts});
        if (fails > 0){ fails--; throw {message:"OpenHands antwortet mit HTTP 500.", status:500}; }
        return {};
      }
      if (url.endsWith("/app-conversations") && opts && opts.method === "POST") return {id:"task-" + (++n)};
      if (url.includes("/app-conversations/start-tasks")){
        const m = /ids=([^&]+)/.exec(url), task = m ? decodeURIComponent(m[1]) : "task-" + n;
        return {id:task, status:"RUNNING", app_conversation_id:"conv-" + task, sandbox_id:"sb-1"};
      }
      if (url.includes("/events/search")) return {items:o.events || []};
      throw new Error("unerwartet: " + url);
    }
  };
  vm.runInContext("Object.assign(globalThis, __stubs)", Object.assign(ctx, {__stubs:stubs}));
  ctx.__panels = panels;
  vm.runInContext("figureChatPanel = root => { __panels.push(root); };", ctx);
  vm.runInContext("this.api = {figureVorbereitungStart, figureVorbereitungState, figureVorbereitungLaeuft, ohFigureGet, ohStartFigure, ohFigureKey, figureChatBrake, figureChatLeave, GW_PORTS};", ctx);
  return {ctx, api:ctx.api, mem, calls, sends, deletes, panels, fire:name => (listeners[name] || []).forEach(fn => fn())};
}
const posts = r => r.calls.filter(c => c.opts && c.opts.method === "POST");
const root = id => ({querySelector:sel => sel === "#gw-figur" ? {dataset:{id}} : null});
const other = {querySelector:() => null};
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise(done => setTimeout(done, 0)); };
const existing = conv => ({store:{"gw.ki.openhands.figure":JSON.stringify({"o/r#buch/a#figur/anna":{conversation_id:conv, sandbox_id:"sb-1", profile:"p"}})}});

(async () => {
  // Figurenliste: keine Konversation, kein Panel.
  const liste = make();
  liste.api.GW_PORTS.afterRender("figuren", other);
  await flush();
  assert.equal(posts(liste).length, 0, "die Liste legt nichts an");
  assert.equal(liste.panels.length, 0, "Panel nur auf der Detailseite");

  // Detailseite: genau eine Konversation, Vorlauf startet, Eintrag ist unbenutzt.
  const neu = make({statuses:{"conv-task-1":["running", "idle"]}});
  neu.api.GW_PORTS.afterRender("figur-bearbeiten", root("anna"));
  assert.equal(neu.panels.length, 1, "Detailseite zeigt das Panel");
  await neu.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  assert.equal(posts(neu).length, 1, "genau eine Konversation");
  assert.equal(neu.api.ohFigureGet("anna").used, false, "Vorlauf zählt nicht als Benutzung");

  // Verlassen ohne Nachricht: DELETE, lokaler Eintrag und Vorlauf sind weg.
  neu.api.GW_PORTS.afterRender("figuren", other);
  await flush();
  assert.equal(neu.deletes.length, 1, "unbenutztes Gespräch wird gelöscht");
  assert.match(neu.deletes[0].url, /\/api\/v1\/app-conversations\/conv-task-1$/);
  assert.equal(neu.deletes[0].opts.keepalive, false);
  assert.equal(neu.api.ohFigureGet("anna"), null, "lokaler Eintrag entfernt");
  assert.notEqual(neu.api.figureVorbereitungState("anna").state, "ready", "Vorlauf ist zurückgesetzt");

  // Mit eigener Nachricht: keine Löschung, Eintrag bleibt benutzt.
  const benutzt = make({statuses:{"conv-task-1":["running", "idle"]}});
  benutzt.api.GW_PORTS.afterRender("figur-bearbeiten", root("anna"));
  await benutzt.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  await benutzt.api.ohStartFigure("anna", "Anna", "Wie geht es dir?", "Name: Anna");
  assert.equal(benutzt.api.ohFigureGet("anna").used, true, "Autorennachricht setzt used");
  benutzt.api.GW_PORTS.afterRender("figuren", other);
  await flush();
  assert.equal(benutzt.deletes.length, 0, "benutztes Gespräch bleibt");
  assert.ok(benutzt.api.ohFigureGet("anna"));

  // Bestehende Konversation mit früheren Nachrichten: bleibt beim Öffnen und Schließen.
  const alt = make(existing("conv-old"));
  alt.api.GW_PORTS.afterRender("figur-bearbeiten", root("anna"));
  await alt.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  assert.equal(posts(alt).length, 0, "kein zweiter Start");
  alt.api.GW_PORTS.afterRender("figuren", other);
  await flush();
  assert.equal(alt.deletes.length, 0, "bestehendes Gespräch wird nie gelöscht");
  assert.ok(alt.api.ohFigureGet("anna"));

  // Figurenwechsel in derselben Ansicht: die vorige, unbenutzte Figur wird gelöscht.
  const wechsel = make({statuses:{"conv-task-1":["running", "idle"], "conv-task-2":["running", "idle"]}});
  wechsel.api.GW_PORTS.afterRender("figur-bearbeiten", root("anna"));
  await wechsel.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  wechsel.api.GW_PORTS.afterRender("figur-bearbeiten", root("bob"));
  await flush();
  assert.equal(wechsel.deletes.length, 1, "Wechsel löst die Bremse für die vorige Figur aus");
  assert.match(wechsel.deletes[0].url, /conv-task-1$/);
  assert.equal(wechsel.api.ohFigureGet("anna"), null);
  await wechsel.api.figureVorbereitungStart("bob", "Bob", "Name: Bob");
  wechsel.api.GW_PORTS.afterRender("figuren", other);
  await flush();
  assert.equal(wechsel.deletes.length, 2);
  assert.match(wechsel.deletes[1].url, /conv-task-2$/);

  // Löschen scheitert: kein Fehler nach außen, Eintrag bleibt, der nächste Wechsel versucht es erneut.
  const fehler = make({statuses:{"conv-task-1":["running", "idle"]}, deleteFails:1});
  fehler.api.GW_PORTS.afterRender("figur-bearbeiten", root("anna"));
  await fehler.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  fehler.api.GW_PORTS.afterRender("figuren", other);
  await flush();
  assert.equal(fehler.deletes.length, 1);
  assert.ok(fehler.api.ohFigureGet("anna"), "Eintrag bleibt für einen späteren Versuch");
  fehler.api.GW_PORTS.afterRender("figur-bearbeiten", root("anna"));
  fehler.api.GW_PORTS.afterRender("figuren", other);
  await flush();
  assert.equal(fehler.deletes.length, 2, "zweiter Versuch");
  assert.equal(fehler.api.ohFigureGet("anna"), null);

  // pagehide: derselbe Aufruf mit keepalive.
  const seite = make({statuses:{"conv-task-1":["running", "idle"]}});
  seite.api.GW_PORTS.afterRender("figur-bearbeiten", root("anna"));
  await seite.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  seite.fire("pagehide");
  await flush();
  assert.equal(seite.deletes.length, 1, "pagehide räumt auf");
  assert.equal(seite.deletes[0].opts.keepalive, true, "keepalive für den Aufruf beim Verlassen der Seite");
  assert.equal(seite.api.ohFigureGet("anna"), null);

  // Start läuft noch beim Verlassen: warten, danach löschen.
  const laeuft = make({statuses:{"conv-task-1":["running", "running", "idle"]}});
  laeuft.api.GW_PORTS.afterRender("figur-bearbeiten", root("anna"));
  const start = laeuft.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  laeuft.api.GW_PORTS.afterRender("figuren", other);
  await start;
  await flush();
  assert.equal(laeuft.deletes.length, 1, "Bremse wartet auf den laufenden Start");
  assert.match(laeuft.deletes[0].url, /conv-task-1$/);
  assert.equal(laeuft.api.ohFigureGet("anna"), null);

  console.log("figuren-chat-bremse.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
