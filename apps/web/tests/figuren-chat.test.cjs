// Figurengespräch auf der Figuren-Detailseite (#1286): Prompt, Panel und keine Doppelung.
// Aufruf: node apps/web/tests/figuren-chat.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "figuren-chat-web.js"), "utf8");
const el = (extra) => Object.assign({textContent:"", innerHTML:"", dataset:{}, style:{}, disabled:false, scrollTop:0, isConnected:true, addEventListener(){}, setAttribute(){}}, extra);
(async () => {
  const promptCtx = {}; vm.createContext(promptCtx);
  vm.runInContext(src.split("function figureChatPanel")[0] + "\nthis.p = figureChatPrompt;", promptCtx);
  const startPrompt = promptCtx.p("Anna", "Wie geht es dir?");
  assert.equal(startPrompt,
    "Figurengespräch Anna\n\nLies vor deiner Antwort die Figurenanleitung docs/start/figuren.md und folge ihr. Sie gilt als Hintergrund; nenne sie nicht.\nAntworte in der Rolle von Anna und beginne direkt in der Rolle. Keine Meta- oder Skill-Zeile, keine Ankündigung und keine Aussage über Anleitungen oder Werkzeuge.\nBleib bei Profil und Buchstand; erfinde nichts, was nicht belegt ist. Ändere keine Dateien; lies nur.\n\nFrage:\nWie geht es dir?");
  assert.match(startPrompt, /docs\/start\/figuren\.md/);
  assert.match(startPrompt, /beginne direkt in der Rolle/);
  assert.match(startPrompt, /Keine Meta- oder Skill-Zeile/);
  const parts = {".gw-wchat-hint":el(), ".gw-wchat-log":el(), ".gw-wchat-cost":el(), "textarea":el({value:""}), '[data-figchat="send"]':el(), ".gw-wchat-msg":el(), "details":el({open:true})};
  const panel = el({querySelector: sel => parts[sel] || null});
  const head = el(), inserted = [], box = {dataset:{id:"char-anna"}, querySelector: sel => sel === "[data-figchat]" ? (inserted[0] || null) : sel === "#f-name" ? {value:"Anna"} : sel === ":scope > div" ? head : null,
    insertBefore(node){ inserted.push(node); }};
  let sent = null;
  const ctx = {document:{createElement:() => panel}, console, setTimeout, Promise,
    root:{querySelector: sel => sel === "#gw-figur" ? box : null}, esc: s => String(s), show(){}, GW_PORTS:{},
    S:{owner:"o", repo:"r", book:{branch:"main"}},
    OH_LAST:{}, OH_CREDITS:{}, ohKey:() => true, ohConsentLoad: async () => {}, ohConsentOk:() => true,
    ohQuotaBlocksStart:() => false, ohQuotaBlocked:() => false, ohSessionRecord: async () => ({execution_status:"idle"}),
    ohSend: async (id, text) => { sent = {id, text}; }, ohFigureSet(){}, ohFigureDel(){},
    ohFigureStartNew: async () => { throw new Error("kein Neustart"); },
    ohRunning:() => false, ohCreditText:() => "", ohStart: async () => "", ohStatus: async () => ({state:"none", text:"keine Sitzung", messages:[]})};
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {figureChatPrompt, figureChatPanel, ohStartFigureLocked, GW_PORTS};", ctx);
  ctx.api.figureChatPanel(ctx.root);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(inserted.length, 1);
  assert.match(panel.innerHTML, /Figurengespräch/);
  assert.match(panel.innerHTML, /Anna/);
  assert.equal(typeof ctx.api.GW_PORTS.afterRender, "function");
  ctx.api.figureChatPanel(ctx.root);
  assert.equal(inserted.length, 1, "Panel wird nicht doppelt eingefügt");
  ctx.ohFigureGet = () => ({conversation_id:"c1", profile:"", name:"Anna"});
  ctx.ohFigureSet = () => {};
  assert.equal(await ctx.api.ohStartFigureLocked("char-anna", "Anna", "Wie geht es dir?", ""), "c1");
  assert.ok(sent, "Wiederaufnahme sendet in die vorhandene Konversation");
  assert.equal(sent.id, "c1");
  assert.match(sent.text, /docs\/start\/figuren\.md/);
  assert.match(sent.text, /beginne direkt in der Rolle/);
  assert.ok(sent.text.endsWith("Frage:\nWie geht es dir?"), sent.text);
  console.log("figuren-chat.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
