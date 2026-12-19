// Figurengespräch vorbereiten (#1452): Vorlauf beim Öffnen, ehrliche Lampe, eine Konversation je Figur,
// erste Frage ohne weiteren Start, kein Doppelstart, klare Grenzen bei Zustimmung und Kontingent.
// Aufruf: node apps/web/tests/figuren-chat-vorbereitung.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const web = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const CLONE_DETAIL = "Could not clone the selected repository 'chillyconcane/YAWA' at branch 'buch/barawitzkas-neffe'. "
  + "Check that the repository and branch exist and that you have access to them, then try again.";
const src = web("ai/executor-web.js") + "\n" + web("ai/lauf-anschluss-web.js") + "\n" + web("einstellungen-web.js") + "\n"
  + web("figuren-chat-web.js") + "\n" + web("figuren-chat-vorbereitung-web.js");

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), calls = [], sends = [], records = [], state = {account:o.account || 1};
  let n = 0, chain = Promise.resolve();
  const ctx = {
    S: o.S || {owner:"o", repo:"r", book:{branch:"buch/a"}},
    store:{get:k => mem.has(k) ? mem.get(k) : null, set:(k,v) => mem.set(k, String(v))},
    esc:s => String(s),
    document:{addEventListener(){}, getElementById(){ return null; }, querySelector(){ return null; }, querySelectorAll(){ return []; },
      documentElement:{style:{setProperty(){}}}, createElement(){ return {dataset:{}, style:{}, addEventListener(){}, appendChild(){}, classList:{toggle(){}}}; }},
    window:{scrollTo(){}, location:{search:""}, jsyaml:null}, location:{search:""},
    navigator:{locks:{request:(name, fn) => { const p = chain.then(() => fn()); chain = p.catch(() => {}); return p; }}},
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
    accActiveId:() => state.account,
    ohKey:() => true,
    ohConsentLoad:async () => null,
    ohConsentOk:() => o.consent !== false,
    ohAiConfig:async () => ({llm_model:"openhands/deepseek-v4.1-flash"}),
    ohAnchorResolve:async () => o.noAnchor ? null : {conversation_id:"anchor-1", sandbox_id:"sb-1", at:1},
    ohSandboxCreate:async () => { calls.push("sandbox-create"); return {id:"anchor-1", sandbox_id:"sb-1"}; },
    ohSandboxState:async () => o.sandboxState || {state:"running", sandbox_id:"sb-1"},
    ohSandboxResume:async () => { calls.push("sandbox-resume"); },
    ohSend:async (id, text) => { sends.push({id, text}); return {success:true}; },
    ohSessionRecord:async id => {
      records.push(id);
      const q = o.statuses && o.statuses[id];
      const status = Array.isArray(q) ? (q.length > 1 ? q.shift() : q[0]) : "idle";
      return {execution_status:status, metrics:{accumulated_cost:0.01, accumulated_token_usage:12}};
    },
    ohQuotaBlocksStart:() => false, ohQuotaBlocked:() => !!o.quota, ohQuotaBlocksNewSandbox:() => !!o.quota,
    ohFetch:async (url, opts) => {
      calls.push({url, opts});
      if (url.endsWith("/app-conversations") && opts && opts.method === "POST"){
        if (o.onPost) o.onPost(state);
        return {id:"task-" + (++n)};
      }
      if (url.includes("/app-conversations/start-tasks")){
        const m = /ids=([^&]+)/.exec(url), task = m ? decodeURIComponent(m[1]) : "task-" + n;
        const no = Number(String(task).replace(/^task-/, ""));
        const mode = Array.isArray(o.startTasks) ? (o.startTasks[no - 1] || "ok") : "ok";
        if (mode === "clone") return {id:task, status:"ERROR", detail:CLONE_DETAIL};
        if (mode === "pending") return {id:task, status:"RUNNING"};
        return {id:task, status:"RUNNING", app_conversation_id:"conv-" + task, sandbox_id:"sb-1"};
      }
      if (url.includes("/events/search")) return {items:o.events || []};
      throw new Error("unerwartet: " + url);
    }
  };
  vm.runInContext("Object.assign(globalThis, __stubs)", Object.assign(ctx, {__stubs:stubs}));
  vm.runInContext("this.api = {figureChatPrompt, figureChatVisible, figureChatLamp, figureVorbereitungPrompt, figureVorbereitungState, figureVorbereitungStart, figureVorbereitungWatch, figureVorbereitungSendbar, ohStartFigure, ohFigureGet, ohFigureKey};", ctx);
  return {ctx, api:ctx.api, mem, calls, sends, records, state};
}
const posts = r => r.calls.filter(c => c.opts && c.opts.method === "POST");
const existing = (conv) => ({store:{"gw.ki.openhands.figure":JSON.stringify({"o/r#buch/a#figur/anna":{conversation_id:conv, sandbox_id:"sb-1", profile:"p"}})}});

(async () => {
  const api = make().api;
  assert.match(api.figureVorbereitungPrompt("Anna", "Name: Anna"), /^Vorbereitung Figurengespräch Anna\n/);
  assert.match(api.figureVorbereitungPrompt("Anna", "Name: Anna"), /docs\/start\/figuren\.md/);
  assert.match(api.figureVorbereitungPrompt("Anna", "Name: Anna"), /Name: Anna$/);
  assert.equal(api.figureChatVisible({kind:"message", from:"du", text:api.figureVorbereitungPrompt("Anna", "Name: Anna")}), null,
    "der technische Vorlauf erscheint nicht als Benutzerfrage");

  // Lampe: Vorlauf, Start, bereit, Fehler sind getrennt; ohne Vorlauf nicht grün.
  assert.equal(api.figureChatLamp({state:"none"}, {state:"sandbox", text:"Sandbox wird vorbereitet …"}).state, "busy");
  assert.equal(api.figureChatLamp({state:"none"}, {state:"init", text:"Gespräch startet …"}).state, "init");
  assert.equal(api.figureChatLamp({state:"none"}, {state:"err", text:"Kontingent erschöpft"}).state, "err");
  assert.equal(api.figureChatLamp({state:"none"}, {state:"ready", text:"bereit"}).state, "ok");
  assert.equal(api.figureChatLamp({state:"none"}, null).state, "busy", "ohne Vorlauf keine grüne Lampe");

  // Neuer Raum: genau ein Start, Vorlauf im Startinhalt, bereit erst nach belegtem Abschluss.
  const neu = make({statuses:{"conv-task-1":["running", "idle"]}});
  const p1 = neu.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  const p2 = neu.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  assert.equal(p1, p2, "mehrere Render teilen sich denselben Lauf");
  await p1;
  assert.equal(posts(neu).length, 1, "genau ein Start");
  const body = JSON.parse(posts(neu)[0].opts.body);
  assert.match(body.initial_message.content[0].text, /^Vorbereitung Figurengespräch Anna/);
  assert.match(body.initial_message.content[0].text, /Name: Anna/);
  assert.match(body.initial_message.content[0].text, /Ändere keine Dateien/, "Start-Prompt schützt den geteilten Ordner");
  assert.equal(body.source_conversation_id, "anchor-1");
  assert.equal(body.sandbox_workspace, "same", "Figurengespräch teilt den Ordner des Buch-Ankers (#1505)");
  assert.equal(neu.calls.filter(c => c === "sandbox-create").length, 0, "Bibliotheks-Sandbox wird wiederverwendet");
  assert.equal(neu.api.ohFigureGet("anna").conversation_id, "conv-task-1");
  assert.equal(neu.api.ohFigureGet("anna").used, false, "der Vorlauf zählt nicht als Benutzung (#1506)");
  assert.ok(neu.records.length >= 2, "bereit erst nach dem zweiten Status (Lauf beendet)");
  assert.equal(neu.api.figureVorbereitungState("anna").state, "ready");

  // Erste Benutzerfrage geht an dieselbe Konversation, ohne weiteren Start.
  await neu.api.ohStartFigure("anna", "Anna", "Wie geht es dir?", "Name: Anna");
  assert.equal(posts(neu).length, 1, "keine zweite Konversation");
  assert.equal(neu.sends.length, 1);
  assert.equal(neu.sends[0].id, "conv-task-1");
  assert.match(neu.sends[0].text, /Frage:\nWie geht es dir\?$/);

  // Vorhandener, untätiger Raum: kein POST, Vorlauf über den Nachrichtenpfad.
  const alt = make(existing("conv-old"));
  await alt.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  assert.equal(posts(alt).length, 0, "kein zweiter Start");
  assert.equal(alt.sends.length, 1);
  assert.equal(alt.sends[0].id, "conv-old");
  assert.match(alt.sends[0].text, /^Vorbereitung Figurengespräch Anna/);
  assert.equal(alt.api.figureVorbereitungState("anna").state, "ready");

  // Bereits laufender Raum: nicht hineinschreiben, aber auch nicht fälschlich grün.
  const laeuft = make(Object.assign(existing("conv-old"), {statuses:{"conv-old":["running", "running", "idle"]}}));
  const lp = laeuft.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  assert.notEqual(laeuft.api.figureVorbereitungState("anna").state, "ready", "vor dem Abschluss nicht grün");
  await lp;
  assert.equal(posts(laeuft).length, 0);
  assert.equal(laeuft.sends.length, 0, "kein Vorlauf in einen laufenden Raum");
  assert.equal(laeuft.api.figureVorbereitungState("anna").state, "ready");

  // Ohne Zustimmung: kein Start, verständlicher Grund.
  const nein = make({consent:false});
  await nein.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  assert.equal(posts(nein).length, 0);
  assert.equal(nein.api.figureVorbereitungState("anna").state, "err");
  assert.match(nein.api.figureVorbereitungState("anna").text, /Zustimmung/);

  // Kontingent erschöpft ohne Anker: keine neue Sandbox, bestehende Sitzung bleibt nutzbar.
  const leer = make({noAnchor:true, quota:true});
  await leer.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  assert.equal(leer.calls.filter(c => c === "sandbox-create").length, 0, "keine neue Sandbox");
  assert.equal(posts(leer).length, 0);
  assert.match(leer.api.figureVorbereitungState("anna").text, /Kontingent/);

  const bleibt = make(Object.assign(existing("conv-old"), {quota:true}));
  await bleibt.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  assert.equal(posts(bleibt).length, 0);
  assert.equal(bleibt.sends.length, 1, "bestehende Sitzung wird weiter genutzt");
  assert.equal(bleibt.api.figureVorbereitungState("anna").state, "ready");

  // Paralleles Senden während des Vorlaufs: ein Start, danach die Frage an dieselbe Konversation.
  const parallel = make();
  const vor = parallel.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  const frage = parallel.api.ohStartFigure("anna", "Anna", "Hallo", "Name: Anna");
  await Promise.all([vor, frage]);
  assert.equal(posts(parallel).length, 1, "kein Doppelstart");
  assert.equal(parallel.sends.length, 1);
  assert.match(parallel.sends[0].text, /Frage:\nHallo$/);

  // #1458-Vertrag: Klonfehler im Vorlauf genau einmal wiederholen, identischer Startinhalt, gleiche Sandbox.
  const klon = make({startTasks:["clone", "ok"]});
  await klon.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  const kp = posts(klon);
  assert.equal(kp.length, 2, "genau ein zweiter Start");
  assert.deepEqual(JSON.parse(kp[1].opts.body), JSON.parse(kp[0].opts.body), "identischer Startinhalt und dieselbe Sandbox");
  assert.equal(klon.calls.filter(c => c === "sandbox-create").length, 0, "keine zweite Sandbox");
  assert.equal(klon.api.figureVorbereitungState("anna").state, "ready");

  // Pending löst keinen zweiten Start aus; die Lampe behauptet keinen Abschluss.
  const wartet = make({startTasks:["pending"]});
  await wartet.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  assert.equal(posts(wartet).length, 1, "Pending löst keinen zweiten Start aus");
  assert.equal(wartet.api.figureVorbereitungState("anna").state, "init");

  // Konto-/Buchwechsel während des Vorlaufs: Ergebnis verwerfen, nichts unter dem neuen Schlüssel ablegen.
  const wechsel = make({onPost:state => { state.account = 2; }});
  await wechsel.api.figureVorbereitungStart("anna", "Anna", "Name: Anna");
  assert.equal(wechsel.api.ohFigureGet("anna"), null, "verspätetes Ergebnis wird verworfen");
  assert.notEqual(wechsel.api.figureVorbereitungState("anna").state, "ready");

  console.log("figuren-chat-vorbereitung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
