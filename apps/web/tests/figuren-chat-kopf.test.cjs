// Figurengespräch (#1328): Kopf mit Foto/Platzhalter, Rolle und Statuslampe; Prompt ausblenden, Markdown rendern.
// Aufruf: node apps/web/tests/figuren-chat-kopf.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "figuren-chat-web.js"), "utf8");
const el = (extra) => Object.assign({textContent:"", innerHTML:"", dataset:{}, style:{}, disabled:false, scrollTop:0, isConnected:true, open:true, addEventListener(){}, setAttribute(){}}, extra);

function make(o){
  o = o || {};
  const parts = {".gw-wchat-hint":el(), ".gw-wchat-log":el(), ".gw-wchat-cost":el(), "textarea":el({value:""}), '[data-figchat="send"]':el(),
    ".gw-wchat-msg":el(), "details":el(), ".gw-figchat-lamp":el(), ".gw-figchat-state":el()};
  const panel = el({querySelector:sel => parts[sel] || null});
  const fields = {"#f-name":{value:"Anna Beispiel"}, "#f-role":{value:"main"}, "#f-short":{value:"Kurz"}, "#f-desc":{value:"Beschreibung"},
    "figure img":o.portrait === false ? null : {src:"data:image/jpeg;base64,abc"}};
  const head = el(), inserted = [];
  const box = {dataset:{id:"anna", role:"main"}, querySelector:sel => sel === "[data-figchat]" ? (inserted[0] || null) : (fields[sel] || null),
    insertBefore(node){ inserted.push(node); }};
  const statusStub = async () => ({state:"ok", text:"idle", profile:"openhands/deepseek", cost:"Kosten: 0,0100 USD · 12 Tokens", messages:[
      {kind:"message", from:"du", text:"Figurengespräch Anna Beispiel\n\nAntworte in der Rolle von Anna Beispiel. Bleib bei Profil und Buchstand; erfinde nichts, was nicht belegt ist.\n\nName: Anna Beispiel\nRolle: Hauptfigur\n\nFrage:\nWie geht es dir?"},
      {kind:"message", from:"Agent", text:"*Szerwusz, servusz.* **Willkommen.**"}
    ]});
  const ctx = {document:{createElement:() => panel}, console, setTimeout, Promise, ROLE_DE:{main:"Hauptfigur"},
    store:{get:() => null, set(){}}, ohConsentBook:() => "o/r#buch/a",
    root:{querySelector:sel => sel === "#gw-figur" ? box : null}, esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    show(){}, GW_PORTS:{}, OH_CREDITS:{credits:12}, ohKey:() => true, ohConsentOk:() => true, ohQuotaBlocked:() => false, ohQuotaBlocksStart:() => false,
    ohRunning:st => st === "running", ohCreditText:() => "12,00 USD", mdDoc:t => String(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*([^*\n]+)\*/g, "<i>$1</i>"),
    ohStartFigure:async () => "conv-1"};
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {figureChatPrompt, figureChatVisible, figureChatMarkdown, figureChatLamp, figureChatInitials, figureChatPanel, GW_PORTS};", ctx);
  ctx.ohStatusFigure = statusStub;
  return {ctx, api:ctx.api, panel, parts, inserted, box};
}

(async () => {
  let {api, panel, parts, inserted} = make();
  assert.equal(api.figureChatVisible({kind:"message", from:"du", text:api.figureChatPrompt("Anna Beispiel", "Wie geht es dir?")}).text, "Wie geht es dir?");
  assert.equal(api.figureChatVisible({kind:"message", from:"du", text:"normale Frage"}).text, "normale Frage");
  assert.equal(api.figureChatInitials("Anna Beispiel"), "AB");
  assert.equal(api.figureChatMarkdown("*kursiv* **fett**"), "<i>kursiv</i> <b>fett</b>");
  assert.equal(api.figureChatLamp({state:"err", text:"HTTP 500"}).state, "err");
  assert.equal(api.figureChatLamp({state:"ok", text:"running"}).state, "busy");
  assert.equal(api.figureChatLamp({state:"ok", text:"idle"}).state, "ok");

  ({api, panel, parts, inserted} = make());
  api.figureChatPanel({querySelector:sel => sel === "#gw-figur" ? ({dataset:{id:"anna", role:"main"}, querySelector:sel2 => sel2 === "[data-figchat]" ? (inserted[0] || null) : sel2 === "#f-name" ? {value:"Anna Beispiel"} : sel2 === "#f-role" ? {value:"main"} : sel2 === "figure img" ? {src:"data:image/jpeg;base64,abc"} : null, insertBefore(node){ inserted.push(node); }}) : null});
  await new Promise(r => setTimeout(r, 10));
  assert.equal(inserted.length, 1);
  assert.match(panel.innerHTML, /Anna Beispiel/);
  assert.match(panel.innerHTML, /Hauptfigur/);
  assert.equal(/OpenHands/.test(panel.innerHTML), false, "kein Anbietername in der Kopfzeile (#1431)");
  assert.match(panel.innerHTML, /data:image\/jpeg/);
  assert.match(parts[".gw-wchat-log"].innerHTML, /Wie geht es dir\?/);
  assert.doesNotMatch(parts[".gw-wchat-log"].innerHTML, /Figurengespräch Anna Beispiel/);
  assert.match(parts[".gw-wchat-log"].innerHTML, /<i>Szerwusz, servusz\.<\/i>/);
  assert.doesNotMatch(parts[".gw-wchat-log"].innerHTML, /\*Szerwusz/);
  assert.equal(parts[".gw-figchat-lamp"].dataset.state, "ok");
  assert.equal(parts[".gw-figchat-state"].textContent, "bereit");

  // Ohne Profilfoto: Initialen statt Bild
  const noPic = make({portrait:false});
  noPic.api.figureChatPanel({querySelector:sel => sel === "#gw-figur" ? ({dataset:{id:"anna"}, querySelector:sel2 => sel2 === "[data-figchat]" ? null : sel2 === "#f-name" ? {value:"Anna Beispiel"} : sel2 === "#f-role" ? {value:"main"} : sel2 === "figure img" ? null : null, insertBefore(node){ noPic.inserted.push(node); }}) : null});
  assert.match(noPic.panel.innerHTML, />AB</);
  assert.doesNotMatch(noPic.panel.innerHTML, /<img/);

  console.log("figuren-chat-kopf.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
