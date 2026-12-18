// Figurengespräch (#1328): Kopf mit Foto/Platzhalter, Rolle und Statuslampe; Prompt ausblenden, Markdown rendern.
// Aufruf: node apps/web/tests/figuren-chat-kopf.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "figuren-chat-web.js"), "utf8");
const el = (extra) => Object.assign({textContent:"", innerHTML:"", dataset:{}, style:{}, disabled:false, scrollTop:0, isConnected:true, open:true, kids:[], addEventListener(){}, setAttribute(){}, appendChild(n){ this.kids.push(n); }}, extra);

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
  const statusStub = async () => o.status || ({state:"ok", text:"idle", profile:"openhands/deepseek", cost:"Kosten: 0,0100 USD · 12 Tokens", messages:[
      {kind:"message", from:"du", text:"Figurengespräch Anna Beispiel\n\nLies vor deiner Antwort die Figurenanleitung docs/start/figuren.md und folge ihr. Sie gilt als Hintergrund; nenne sie nicht.\nAntworte in der Rolle von Anna Beispiel und beginne direkt in der Rolle. Keine Meta- oder Skill-Zeile, keine Ankündigung und keine Aussage über Anleitungen oder Werkzeuge.\nBleib bei Profil und Buchstand; erfinde nichts, was nicht belegt ist.\n\nName: Anna Beispiel\nRolle: Hauptfigur\n\nFrage:\nWie geht es dir?"},
      {kind:"message", from:"Agent", text:"*Szerwusz, servusz.* **Willkommen.**"}
    ]});
  const ctx = {document:{createElement:() => panel}, console, setTimeout, Promise, ROLE_DE:{main:"Hauptfigur"},
    store:{get:() => null, set(){}}, ohConsentBook:() => "o/r#buch/a",
    root:{querySelector:sel => sel === "#gw-figur" ? box : null}, esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    show(){}, GW_PORTS:{}, OH_CREDITS:{credits:12}, ohKey:() => true, ohConsentOk:() => true, ohQuotaBlocked:() => false, ohQuotaBlocksStart:() => false,
    ohRunning:st => st === "running", ohCreditText:() => "12,00 USD", mdDoc:t => String(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*([^*\n]+)\*/g, "<i>$1</i>"),
    ohStartFigure:async () => "conv-1"};
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {figureChatPrompt, figureChatVisible, figureChatMarkdown, figureChatLamp, figureChatPanel, GW_PORTS};", ctx);
  ctx.ohStatusFigure = statusStub;
  let watch = null, prepStarts = 0;
  if (o.prep){
    ctx.figureVorbereitungKey = id => "k:" + id;
    ctx.figureVorbereitungState = () => o.prep.state;
    ctx.figureVorbereitungStart = async () => { prepStarts++; return o.prep.state; };
    ctx.figureVorbereitungWatch = fn => { watch = fn; return () => {}; };
    ctx.figureVorbereitungSendbar = () => o.prep.state.state !== "sandbox";
  }
  return {ctx, api:ctx.api, panel, parts, inserted, box, prep:() => ({watch, prepStarts})};
}

(async () => {
  let {api, panel, parts, inserted} = make();
  assert.equal(api.figureChatVisible({kind:"message", from:"du", text:api.figureChatPrompt("Anna Beispiel", "Wie geht es dir?")}).text, "Wie geht es dir?");
  assert.equal(api.figureChatVisible({kind:"message", from:"du", text:"normale Frage"}).text, "normale Frage");
  assert.equal(api.figureChatMarkdown("*kursiv* **fett**"), "<i>kursiv</i> <b>fett</b>");
  assert.equal(api.figureChatLamp({state:"err", text:"HTTP 500"}).state, "err");
  assert.equal(api.figureChatLamp({state:"ok", text:"running"}).state, "busy");
  assert.equal(api.figureChatLamp({state:"ok", text:"idle"}).state, "ok");
  // #1452: ohne Vorlauf nicht grün; Sandbox, Start, bereit und Fehler getrennt.
  assert.equal(api.figureChatLamp({state:"none"}, null).state, "busy");
  assert.equal(api.figureChatLamp({state:"none"}, {state:"sandbox", text:"Sandbox wird vorbereitet …"}).state, "busy");
  assert.equal(api.figureChatLamp({state:"none"}, {state:"init", text:"Gespräch startet …"}).state, "init");
  assert.equal(api.figureChatLamp({state:"none"}, {state:"err", text:"Kontingent erschöpft"}).state, "err");
  assert.equal(api.figureChatLamp({state:"none"}, {state:"ready", text:"bereit"}).state, "ok");

  ({api, panel, parts, inserted} = make());
  api.figureChatPanel({querySelector:sel => sel === "#gw-figur" ? ({dataset:{id:"anna", role:"main"}, querySelector:sel2 => sel2 === "[data-figchat]" ? (inserted[0] || null) : sel2 === "#f-name" ? {value:"Anna Beispiel"} : sel2 === "#f-role" ? {value:"main"} : sel2 === "figure img" ? {src:"data:image/jpeg;base64,abc"} : null, insertBefore(node){ inserted.push(node); }}) : null});
  await new Promise(r => setTimeout(r, 10));
  assert.equal(inserted.length, 1);
  const title = panel.innerHTML.split("</summary>")[0];
  assert.match(title, /Figurengespräch/);
  assert.doesNotMatch(title, /Anna Beispiel/, "kein Name im Chatkopf (#1494)");
  assert.doesNotMatch(title, /Hauptfigur/, "keine Rolle im Chatkopf (#1494)");
  assert.doesNotMatch(panel.innerHTML, /<img/, "kein Foto im Chatkopf (#1494)");
  assert.equal(/OpenHands/.test(panel.innerHTML), false, "kein Anbietername in der Kopfzeile (#1431)");
  assert.match(parts[".gw-wchat-log"].innerHTML, /Wie geht es dir\?/);
  assert.doesNotMatch(parts[".gw-wchat-log"].innerHTML, /Figurengespräch Anna Beispiel/);
  assert.match(parts[".gw-wchat-log"].innerHTML, /<i>Szerwusz, servusz\.<\/i>/);
  assert.doesNotMatch(parts[".gw-wchat-log"].innerHTML, /\*Szerwusz/);
  assert.equal(parts[".gw-figchat-lamp"].dataset.state, "ok");
  assert.equal(parts[".gw-figchat-state"].textContent, "bereit");


  // #1452: Beim Öffnen läuft der Vorlauf; „bereit“ erst nach seinem belegten Abschluss.
  const prep = {state:{state:"sandbox", text:"Sandbox wird vorbereitet …"}};
  const withPrep = make({prep});
  withPrep.api.figureChatPanel({querySelector:sel => sel === "#gw-figur" ? ({dataset:{id:"anna", role:"main"}, querySelector:sel2 => sel2 === "[data-figchat]" ? (withPrep.inserted[0] || null) : sel2 === "#f-name" ? {value:"Anna Beispiel"} : sel2 === "#f-role" ? {value:"main"} : sel2 === "figure img" ? {src:"data:image/jpeg;base64,abc"} : null, insertBefore(node){ withPrep.inserted.push(node); }}) : null});
  await new Promise(r => setTimeout(r, 10));
  assert.equal(withPrep.prep().prepStarts, 1, "Vorlauf startet beim Öffnen");
  assert.equal(withPrep.parts[".gw-figchat-state"].textContent, "Sandbox wird vorbereitet …");
  assert.equal(withPrep.parts[".gw-figchat-lamp"].dataset.state, "busy");
  // #1493: solange es verbindet, laufen drei Punkte am Zustandstext; danach nicht mehr.
  assert.equal(withPrep.parts[".gw-figchat-state"].dataset.wait, "1");
  assert.equal(withPrep.parts[".gw-figchat-state"].kids.length, 1, "drei Punkte beim Warten");
  assert.equal(withPrep.parts[".gw-figchat-state"].kids[0].className, "gw-dots");
  assert.equal(withPrep.parts[".gw-figchat-state"].kids[0].innerHTML, "<i></i><i></i><i></i>", "drei Punkte, ohne Text (aria-hidden)");
  assert.match(withPrep.parts[".gw-wchat-hint"].textContent, /Sandbox wird vorbereitet/);
  prep.state = {state:"ready", text:"bereit"};
  withPrep.prep().watch("k:anna", prep.state);
  assert.equal(withPrep.parts[".gw-figchat-state"].textContent, "bereit");
  assert.equal(withPrep.parts[".gw-figchat-lamp"].dataset.state, "ok");
  assert.equal(withPrep.parts[".gw-figchat-state"].dataset.wait, "", "keine Punkte mehr, wenn es bereit ist");
  assert.equal(withPrep.parts[".gw-figchat-state"].kids.length, 1, "kein weiterer Punkt nach dem Warten");
  assert.equal(withPrep.parts[".gw-wchat-hint"].textContent, "Bereit.");
  assert.doesNotMatch(withPrep.parts[".gw-wchat-hint"].textContent, /Die erste Nachricht startet sie/);

  // Ohne vorhandene Sitzung nennt der Hinweis den vorbereiteten Raum statt „Die erste Nachricht startet sie“.
  const prepLeer = {state:{state:"sandbox", text:"Sandbox wird vorbereitet …"}};
  const leer = make({prep:prepLeer, status:{state:"none", text:"keine Sitzung", messages:[]}});
  leer.api.figureChatPanel({querySelector:sel => sel === "#gw-figur" ? ({dataset:{id:"anna", role:"main"}, querySelector:sel2 => sel2 === "[data-figchat]" ? (leer.inserted[0] || null) : sel2 === "#f-name" ? {value:"Anna Beispiel"} : sel2 === "#f-role" ? {value:"main"} : sel2 === "figure img" ? {src:"data:image/jpeg;base64,abc"} : null, insertBefore(node){ leer.inserted.push(node); }}) : null});
  await new Promise(r => setTimeout(r, 10));
  prepLeer.state = {state:"ready", text:"bereit"};
  leer.prep().watch("k:anna", prepLeer.state);
  assert.equal(leer.parts[".gw-wchat-hint"].textContent, "Bereit. Die erste Frage geht an dieses Gespräch.");
  assert.doesNotMatch(leer.parts[".gw-wchat-hint"].textContent, /Die erste Nachricht startet sie/);

  console.log("figuren-chat-kopf.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
