// Figurengespräch (#1327): eigene OpenHands-Konversation je Figur, getrennt vom Buchchat.
// Aufruf: node apps/web/tests/figuren-chat-konversation.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "ai", "lauf-anschluss-web.js"), "utf8") + "\n"
  + fs.readFileSync(path.join(__dirname, "..", "figuren-chat-web.js"), "utf8");

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), calls = [], sends = [];
  let n = 0;
  const ctx = {
    S: o.S || {owner:"o", repo:"r", book:{branch:"buch/a"}},
    store:{get:k => mem.has(k) ? mem.get(k) : null, set:(k,v) => mem.set(k, String(v))},
    esc:s => String(s), document:{createElement:() => ({dataset:{}, addEventListener(){}, querySelector(){ return null; }})},
    console, Promise, setTimeout, GW_PORTS:{}, ROLE_DE:{main:"Hauptfigur"},
    ohKey:() => "key", ohConsentOk:() => o.consent !== false, ohConsentBook:() => "o/r#buch/a", ohSandboxKey:() => "o/r",
    ohWithLock:fn => fn(), ohRunning:st => ["running","starting"].includes(String(st || "").toLowerCase()),
    ohAnchorResolve:async () => o.noAnchor ? null : {conversation_id:"anchor-1", sandbox_id:"sb-1", at:1},
    ohSandboxCreate:async () => { calls.push("sandbox-create"); return {id:"anchor-1", sandbox_id:"sb-1"}; },
    ohSandboxState:async () => o.sandboxState || {state:"running", sandbox_id:"sb-1"},
    ohSandboxResume:async () => { calls.push("sandbox-resume"); },
    ohAiConfig:async () => ({llm_model:"openhands/deepseek-v4.1-flash"}),
    ohFetch:async (url, opts) => {
      calls.push({url, opts});
      if (url.endsWith("/app-conversations") && opts && opts.method === "POST") return {id:"task-" + (++n)};
      if (url.includes("/events/search")) return {items:o.events || []};
      throw new Error("unerwartet: " + url);
    },
    ohWaitStart:async started => ({id:"conv-" + started.id, sandbox:"sb-1"}),
    ohSessionRecord:async id => {
      if (o.missing && o.missing.includes(id)) throw {status:404};
      return {execution_status:"idle", metrics:{accumulated_cost:0.01, accumulated_token_usage:12}};
    },
    ohSend:async (id, text) => { sends.push({id, text}); return {success:true}; },
    ohEventList:r => (r && r.items) || [], ohHistory:events => events.map(e => ({kind:"message", from:"Agent", text:e.text})),
    ohCostText:() => "Kosten: 0,0100 USD · 12 Tokens", ohTokens:() => 12, ohCreditText:() => "12,00 USD",
    ohQuotaBlocksStart:() => false, ohQuotaBlocked:() => false,
    ohStatus:async () => { throw new Error("Buchchat darf nicht benutzt werden"); },
    ohStart:async () => { throw new Error("Buchstart darf nicht benutzt werden"); }
  };
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {figureChatPrompt, figureChatContext, ohFigureKey, ohFigureGet, ohStartFigure, ohStatusFigure, GW_PORTS};", ctx);
  return {ctx, api:ctx.api, mem, calls, sends};
}

(async () => {
  let {api, mem, calls, sends} = make();
  assert.equal(api.figureChatPrompt("Anna", "Hallo"), "Figurengespräch Anna\n\nAntworte in der Rolle von Anna. Bleib bei Profil und Buchstand; erfinde nichts, was nicht belegt ist.\n\nFrage:\nHallo");
  assert.match(api.figureChatPrompt("Anna", "Hallo", "Rolle: Hauptfigur"), /Rolle: Hauptfigur\n\nFrage:\nHallo$/);
  const box = {dataset:{id:"anna", role:"main"}, querySelector:sel => ({value:{"#f-name":"Anna", "#f-role":"main", "#f-short":"Kurz"}[sel] || ""})};
  assert.equal(api.figureChatContext(box, "Anna"), "Name: Anna\nRolle: Hauptfigur\nKurz: Kurz");

  const first = await api.ohStartFigure("anna", "Anna", "Wie geht es dir?", "Name: Anna\nRolle: Hauptfigur");
  assert.equal(first, "conv-task-1");
  const post = calls.find(c => c.opts && c.opts.method === "POST");
  const body = JSON.parse(post.opts.body);
  assert.equal(body.title, "Figur: Anna");
  assert.equal(body.source_conversation_id, "anchor-1");
  assert.equal(body.sandbox_workspace, "new");
  assert.equal(body.selected_branch, "buch/a");
  assert.match(body.initial_message.content[0].text, /Rolle: Hauptfigur/);
  assert.match(body.initial_message.content[0].text, /Wie geht es dir\?/);
  assert.equal(api.ohFigureKey("anna"), "o/r#buch/a#figur/anna");
  assert.ok(api.ohFigureGet("anna").conversation_id);
  assert.equal(mem.get("gw.ki.openhands.book"), undefined, "Buchchat wird nicht angelegt");
  assert.equal(mem.get("gw.ki.openhands.conv"), undefined, "Buchchat wird nicht verändert");
  assert.equal(calls.some(c => c === "sandbox-create"), false, "Sandbox der Bibliothek wird wiederverwendet");

  const second = await api.ohStartFigure("bob", "Bob", "Hallo", "Name: Bob");
  assert.equal(second, "conv-task-2");
  const posts = calls.filter(c => c.opts && c.opts.method === "POST");
  assert.equal(posts.length, 2, "zwei Figuren: zwei eigene Konversationen");
  assert.equal(JSON.parse(posts[1].opts.body).title, "Figur: Bob");
  assert.equal(api.ohFigureGet("anna").conversation_id, "conv-task-1");
  assert.equal(api.ohFigureGet("bob").conversation_id, "conv-task-2");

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
  assert.equal(no.calls.some(c => c.opts && c.opts.method === "POST"), false);

  const noBook = make({S:{owner:"o", repo:"r"}});
  await assert.rejects(() => noBook.api.ohStartFigure("anna", "Anna", "x"), e => /geöffnetes Buch/.test(e.message));

  const gone = make({missing:["conv-task-1"], store:{"gw.ki.openhands.figure":JSON.stringify({"o/r#buch/a#figur/anna":{conversation_id:"conv-task-1", sandbox_id:"sb-1", profile:"p"}})}});
  await gone.api.ohStartFigure("anna", "Anna", "Neu", "Name: Anna");
  assert.ok(gone.calls.some(c => c.opts && c.opts.method === "POST"), "fehlende Konversation wird neu angelegt");

  console.log("figuren-chat-konversation.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
