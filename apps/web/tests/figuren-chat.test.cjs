// Figurengespräch auf der Figuren-Detailseite (#1286): Prompt, Panel und keine Doppelung.
// Aufruf: node apps/web/tests/figuren-chat.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "figuren-chat-web.js"), "utf8");
const el = (extra) => Object.assign({textContent:"", innerHTML:"", dataset:{}, style:{}, disabled:false, scrollTop:0, isConnected:true, addEventListener(){}, setAttribute(){}}, extra);
(async () => {
  const promptCtx = {}; vm.createContext(promptCtx);
  vm.runInContext(src.split("function figureChatPanel")[0] + "\nthis.p = figureChatPrompt;", promptCtx);
  assert.equal(promptCtx.p("Anna", "Wie geht es dir?"),
    "Figurengespräch Anna\n\nAntworte in der Rolle von Anna. Bleib bei Profil und Buchstand; erfinde nichts, was nicht belegt ist.\n\nFrage:\nWie geht es dir?");
  const parts = {".gw-wchat-hint":el(), ".gw-wchat-log":el(), ".gw-wchat-cost":el(), "textarea":el({value:""}), '[data-figchat="send"]':el(), ".gw-wchat-msg":el(), "details":el({open:true})};
  const panel = el({querySelector: sel => parts[sel] || null});
  const head = el(), inserted = [], box = {dataset:{id:"char-anna"}, querySelector: sel => sel === "[data-figchat]" ? (inserted[0] || null) : sel === "#f-name" ? {value:"Anna"} : sel === ":scope > div" ? head : null,
    insertBefore(node){ inserted.push(node); }};
  const ctx = {document:{createElement:() => panel}, console, setTimeout, Promise,
    root:{querySelector: sel => sel === "#gw-figur" ? box : null}, esc: s => String(s), show(){}, GW_PORTS:{},
    OH_LAST:{}, OH_CREDITS:{}, ohKey:() => true, ohConsentOk:() => true, ohQuotaBlocksStart:() => false, ohQuotaBlocked:() => false,
    ohRunning:() => false, ohCreditText:() => "", ohStart: async () => "", ohStatus: async () => ({state:"none", text:"keine Sitzung", messages:[]})};
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {figureChatPrompt, figureChatPanel, GW_PORTS};", ctx);
  ctx.api.figureChatPanel(ctx.root);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(inserted.length, 1);
  assert.match(panel.innerHTML, /Figurengespräch/);
  assert.match(panel.innerHTML, /Anna/);
  assert.equal(typeof ctx.api.GW_PORTS.afterRender, "function");
  ctx.api.figureChatPanel(ctx.root);
  assert.equal(inserted.length, 1, "Panel wird nicht doppelt eingefügt");
  console.log("figuren-chat.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
