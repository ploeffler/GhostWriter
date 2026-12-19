// Figurengespräch (#1327): eigene OpenHands-Konversation je Figur, getrennt vom Buchchat.
// Klonfehler beim Start (#1458): genau eine Wiederholung, gleiche Sandbox, Klartext und freigegebener Wartezustand.
// Aufruf: node apps/web/tests/figuren-chat-konversation.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const web = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const src = web("ai/executor-web.js") + "\n" + web("ai/lauf-anschluss-web.js") + "\n" + web("einstellungen-web.js") + "\n" + web("figuren-chat-web.js");
const CLONE_DETAIL = "Could not clone the selected repository 'chillyconcane/YAWA' at branch 'buch/barawitzkas-neffe'. "
  + "Check that the repository and branch exist and that you have access to them, then try again.";

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), calls = [], sends = [];
  let n = 0;
  const ctx = {
    S: o.S || {owner:"o", repo:"r", book:{branch:"buch/a"}},
    store:{get:k => mem.has(k) ? mem.get(k) : null, set:(k,v) => mem.set(k, String(v))},
    esc:s => String(s),
    document:{addEventListener(){}, getElementById(){ return null; }, querySelector(){ return null; }, querySelectorAll(){ return []; },
      documentElement:{style:{setProperty(){}}}, createElement(){ return {dataset:{}, style:{}, addEventListener(){}, appendChild(){}, classList:{toggle(){}}}; }},
    window:{scrollTo(){}, location:{search:""}, jsyaml:null}, location:{search:""}, navigator:{},
    ROLE_DE:{main:"Hauptfigur"},
    console, Promise, JSON, Math, Date, Number, String, Object, Array, RegExp, Map, Set, Error, URLSearchParams,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN,
    setTimeout:fn => setTimeout(fn, 0), clearTimeout, confirm:() => true, alert(){},
    GW_PORTS:{views:{}, actions:{}, afterRender:null, git:{}},
    getFile:async () => null
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  ctx.__stubs = {
    ohConsentLoad:async () => null,
    ohConsentOk:() => o.consent !== false,
    ohAiConfig:async () => ({llm_model:"openhands/deepseek-v4.1-flash"}),
    ohAnchorResolve:async () => o.noAnchor ? null : {conversation_id:"anchor-1", sandbox_id:"sb-1", at:1},
    ohSandboxCreate:async () => { calls.push("sandbox-create"); return {id:"anchor-1", sandbox_id:"sb-1"}; },
    ohSandboxState:async () => o.sandboxState || {state:"running", sandbox_id:"sb-1"},
    ohSandboxResume:async () => { calls.push("sandbox-resume"); },
    ohSend:async (id, text) => { sends.push({id, text}); return {success:true}; },
    ohSessionRecord:async id => {
      if (o.missing && o.missing.includes(id)) throw {status:404};
      return {execution_status:"idle", metrics:{accumulated_cost:0.01, accumulated_token_usage:12}};
    },
    ohQuotaBlocksStart:() => false, ohQuotaBlocked:() => false,
    ohFetch:async (url, opts) => {
      calls.push({url, opts});
      if (url.endsWith("/app-conversations") && opts && opts.method === "POST") return {id:"task-" + (++n)};
      if (url.includes("/app-conversations/start-tasks")){
        const m = /ids=([^&]+)/.exec(url), task = m ? decodeURIComponent(m[1]) : "task-" + n, no = Number(String(task).replace(/^task-/, ""));
        const mode = Array.isArray(o.startTasks) ? (o.startTasks[no - 1] || "ok") : ((o.startTasks && o.startTasks[task]) || "ok");
        if (mode === "network") throw {message:"Zeitüberschreitung beim Abruf des Start-Auftrags."};
        if (mode === "clone") return {id:task, status:"ERROR", detail:CLONE_DETAIL};
        if (mode === "cloneWithId") return {id:task, status:"ERROR", detail:CLONE_DETAIL, app_conversation_id:"conv-existing"};
        if (mode === "pending") return {id:task, status:"RUNNING"};
        return {id:task, status:"RUNNING", app_conversation_id:"conv-" + task, sandbox_id:"sb-1"};
      }
      if (url.includes("/events/search")) return {items:o.events || []};
      throw new Error("unerwartet: " + url);
    }
  };
  vm.runInContext("Object.assign(globalThis, __stubs)", ctx);
  vm.runInContext("this.api = {figureChatPrompt, figureChatContext, ohFigureKey, ohFigureGet, ohStartFigure, ohStatusFigure, ohStartTaskFailure, ohWaitStart, ohPendingResolve};", ctx);
  return {ctx, api:ctx.api, mem, calls, sends};
}
const posts = r => r.calls.filter(c => c.opts && c.opts.method === "POST");
const pending = r => r.mem.get("gw.ki.openhands.pending") || "";

(async () => {
  let {api, mem, calls, sends} = make();
  assert.equal(api.figureChatPrompt("Anna", "Hallo"), "Figurengespräch Anna\n\nLies vor deiner Antwort die Figurenanleitung docs/start/figuren.md und folge ihr. Sie gilt als Hintergrund; nenne sie nicht.\nAntworte in der Rolle von Anna und beginne direkt in der Rolle. Keine Meta- oder Skill-Zeile, keine Ankündigung und keine Aussage über Anleitungen oder Werkzeuge.\nBleib bei Profil und Buchstand; erfinde nichts, was nicht belegt ist. Ändere keine Dateien; lies nur.\n\nFrage:\nHallo");
  assert.match(api.figureChatPrompt("Anna", "Hallo", "Rolle: Hauptfigur"), /Rolle: Hauptfigur\n\nFrage:\nHallo$/);
  const box = {dataset:{id:"anna", role:"main"}, querySelector:sel => ({value:{"#f-name":"Anna", "#f-role":"main", "#f-short":"Kurz"}[sel] || ""})};
  assert.equal(api.figureChatContext(box, "Anna"), "Name: Anna\nRolle: Hauptfigur\nKurz: Kurz");

  const first = await api.ohStartFigure("anna", "Anna", "Wie geht es dir?", "Name: Anna\nRolle: Hauptfigur");
  assert.equal(first, "conv-task-1");
  const body = JSON.parse(calls.filter(c => c.opts && c.opts.method === "POST")[0].opts.body);
  assert.equal(body.title, "Figur: Anna");
  assert.equal(body.source_conversation_id, "anchor-1");
  assert.equal(body.sandbox_workspace, "same", "Figurengespräch teilt den Ordner des Buch-Ankers (#1505)");
  assert.equal(body.selected_branch, "buch/a");
  assert.match(body.initial_message.content[0].text, /Rolle: Hauptfigur/);
  assert.match(body.initial_message.content[0].text, /Wie geht es dir\?/);
  assert.match(body.initial_message.content[0].text, /Ändere keine Dateien/, "Start-Prompt schützt den geteilten Ordner");
  assert.equal(api.ohFigureKey("anna"), "o/r#buch/a#figur/anna");
  assert.ok(api.ohFigureGet("anna").conversation_id);
  assert.equal(api.ohFigureGet("anna").used, true, "Autorennachricht setzt used (#1506)");
  assert.equal(mem.get("gw.ki.openhands.book"), undefined, "Buchchat wird nicht angelegt");
  assert.equal(mem.get("gw.ki.openhands.conv"), undefined, "Buchchat wird nicht verändert");
  assert.equal(calls.some(c => c === "sandbox-create"), false, "Sandbox der Bibliothek wird wiederverwendet");
  assert.equal(pending({mem}), "", "erfolgreicher Start räumt den Wartezustand");

  const second = await api.ohStartFigure("bob", "Bob", "Hallo", "Name: Bob");
  assert.equal(second, "conv-task-2");
  const two = calls.filter(c => c.opts && c.opts.method === "POST");
  assert.equal(two.length, 2, "zwei Figuren: zwei eigene Konversationen");
  assert.equal(JSON.parse(two[1].opts.body).title, "Figur: Bob");
  assert.equal(api.ohFigureGet("anna").conversation_id, "conv-task-1");
  assert.equal(api.ohFigureGet("bob").conversation_id, "conv-task-2");

  // #1505: Auch 20 Figuren legen keinen zusätzlichen Checkout an.
  const viele = make();
  for (let i = 0; i < 20; i++) await viele.api.ohStartFigure("fig" + i, "Figur " + i, "Hallo", "Name: Figur " + i);
  const vp = posts(viele);
  assert.equal(vp.length, 20, "je Figur eine eigene Konversation");
  assert.equal(vp.every(c => JSON.parse(c.opts.body).sandbox_workspace === "same"), true, "alle im Ordner des Buch-Ankers");
  assert.equal(vp.every(c => JSON.parse(c.opts.body).source_conversation_id === "anchor-1"), true);
  assert.equal(new Set(vp.map(c => JSON.parse(c.opts.body).title)).size, 20, "getrennte Verläufe je Figur");
  assert.equal(viele.calls.some(c => c === "sandbox-create"), false, "kein zusätzlicher Checkout");

  const again = await api.ohStartFigure("anna", "Anna", "Noch eine Frage", "Name: Anna\nRolle: Hauptfigur");
  assert.equal(again, "conv-task-1");
  assert.equal(sends.length, 1);
  assert.equal(sends[0].id, "conv-task-1");
  assert.doesNotMatch(sends[0].text, /Rolle: Hauptfigur/, "Kontext nur in der ersten Nachricht");

  const st = await api.ohStatusFigure("anna");
  assert.equal(st.state, "ok");
  assert.equal(st.profile, "openhands/deepseek-v4.1-flash");
  assert.equal(calls.some(c => c.url.includes("conv-task-1")), true);
  assert.equal(calls.some(c => c.url.includes("conv-task-2")), false, "Anna liest nicht Bobs Verlauf");

  const no = make({consent:false});
  await assert.rejects(() => no.api.ohStartFigure("anna", "Anna", "x"), e => /Ohne Zustimmung/.test(e.message));
  assert.equal(posts(no).length, 0);

  const noBook = make({S:{owner:"o", repo:"r"}});
  await assert.rejects(() => noBook.api.ohStartFigure("anna", "Anna", "x"), e => /geöffnetes Buch/.test(e.message));

  const gone = make({missing:["conv-task-1"], store:{"gw.ki.openhands.figure":JSON.stringify({"o/r#buch/a#figur/anna":{conversation_id:"conv-task-1", sandbox_id:"sb-1", profile:"p"}})}});
  await gone.api.ohStartFigure("anna", "Anna", "Neu", "Name: Anna");
  assert.ok(gone.calls.some(c => c.opts && c.opts.method === "POST"), "fehlende Konversation wird neu angelegt");

  // #1458: Klonfehler, dann Erfolg – genau ein zweiter Start mit derselben Sandbox und identischem Inhalt.
  const retry = make({startTasks:["clone", "ok"]});
  assert.equal(await retry.api.ohStartFigure("carl", "Carl", "Hallo", "Name: Carl"), "conv-task-2");
  const rp = posts(retry);
  assert.equal(rp.length, 2, "genau ein zweiter Start");
  assert.deepEqual(JSON.parse(rp[1].opts.body), JSON.parse(rp[0].opts.body), "identischer Startinhalt und dieselbe Sandbox");
  assert.equal(JSON.parse(rp[0].opts.body).source_conversation_id, "anchor-1");
  assert.equal(retry.calls.some(c => c === "sandbox-create"), false, "keine zweite Sandbox");
  assert.equal(retry.api.ohFigureGet("carl").conversation_id, "conv-task-2");
  assert.equal(pending(retry), "", "Wartezustand nach Erfolg frei");

  // #1458: zweiter Fehlschlag – Klartext, Auftrags-Kennung, keine dritte Anfrage, Wartezustand frei.
  const fail = make({startTasks:["clone", "clone"]});
  await assert.rejects(() => fail.api.ohStartFigure("dora", "Dora", "Hallo", "Name: Dora"), e => {
    assert.match(e.message, /^OpenHands konnte das Buch-Repository nicht laden\./);
    assert.match(e.message, /Technischer Zusatz: Auftrag task-2/);
    assert.doesNotMatch(e.message, /Branch|Zugriff/, "keine Behauptung über fehlenden Branch oder Zugriff");
    assert.equal(e.retryExhausted, true);
    assert.equal(e.clone, true);
    assert.equal(e.task, "task-2");
    assert.equal(e.conversation_id, "");
    return true;
  });
  assert.equal(posts(fail).length, 2, "kein dritter Start");
  assert.equal(fail.calls.some(c => c === "sandbox-create"), false, "keine weitere Sandbox");
  assert.equal(fail.api.ohFigureGet("dora"), null, "kein Gespräch gespeichert");
  assert.equal(pending(fail), "", "Wartezustand nach zweitem Fehlschlag frei");

  // #1458: unklarer Zustand (Pending) löst keinen zweiten Start aus und bleibt abwartbar.
  const pend = make({startTasks:["pending"]});
  await assert.rejects(() => pend.api.ohStartFigure("emil", "Emil", "Hallo", "Name: Emil"), e => {
    assert.equal(e.pending, true);
    assert.doesNotMatch(e.message, /Buch-Repository nicht laden/);
    return true;
  });
  assert.equal(posts(pend).length, 1, "Pending wiederholt nicht");
  assert.match(pending(pend), /task-1/, "Wartezustand bleibt für die Wiederaufnahme");

  // #1458: bestätigter Fehlstart mit vorhandener Konversations-ID wiederholt nicht.
  const withId = make({startTasks:["cloneWithId"]});
  await assert.rejects(() => withId.api.ohStartFigure("frida", "Frida", "Hallo", "Name: Frida"), e => {
    assert.equal(e.conversation_id, "conv-existing");
    assert.equal(e.clone, true);
    assert.equal(e.terminal, true);
    return true;
  });
  assert.equal(posts(withId).length, 1, "vorhandene ID löst keinen zweiten Start aus");
  assert.equal(withId.calls.some(c => c === "sandbox-create"), false);
  assert.equal(pending(withId), "", "bestätigter Fehlstart räumt den Wartezustand");

  // #1458: Netzzeitüberschreitung ist kein bestätigter Fehler und wiederholt nicht.
  const net = make({startTasks:["network"]});
  await assert.rejects(() => net.api.ohStartFigure("gustav", "Gustav", "Hallo", "Name: Gustav"), e => /Zeitüberschreitung/.test(e.message));
  assert.equal(posts(net).length, 1, "Netzfehler löst keinen zweiten Start aus");
  assert.match(pending(net), /task-1/, "Wartezustand bleibt nach Netzfehler stehen");

  // #1458: ohPendingResolve liefert Status, Task, Detail und Konversations-ID auswertbar.
  const key = "o/r#buch/a#figur/zoe";
  const pres = make({startTasks:["clone"], store:{"gw.ki.openhands.pending":JSON.stringify({[key]:{task:"task-1", book:"o/r#buch/a", sandbox_id:"sb-1", at:Date.now()}})}});
  await assert.rejects(() => pres.api.ohPendingResolve(key, "o/r#buch/a"), e => {
    assert.equal(e.terminal, true);
    assert.equal(e.status, "ERROR");
    assert.equal(e.task, "task-1");
    assert.equal(e.clone, true);
    assert.match(e.detail, /Could not clone the selected repository/);
    assert.equal(e.conversation_id, "");
    return true;
  });
  assert.equal(pending(pres), "", "Wartezustand nach bestätigtem Fehler frei");

  console.log("figuren-chat-konversation.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
