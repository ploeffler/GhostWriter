// #1870: Figurengespräch ohne OpenHands. Nur eine eingeschaltete Verbindung (Claude): Frage und Angaben zur
// Figur gehen als Text hinaus, die Antwort steht im Verlauf, der nächste Zug nimmt den Verlauf mit. Kein
// Gesprächsraum, keine Sandbox, kein Schreiben ins Buch. Aufruf: node apps/web/tests/figuren-chat-direkt.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const web = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

const el = (extra) => Object.assign({textContent:"", innerHTML:"", dataset:{}, style:{}, disabled:false, hidden:false, scrollTop:0,
  isConnected:true, open:true, kids:[], __on:{}, addEventListener(type, fn){ this.__on[type] = fn; }, setAttribute(){},
  appendChild(n){ this.kids.push(n); }, insertAdjacentHTML(){}}, extra);

function make(o){
  o = o || {};
  const parts = {".gw-wchat-hint":el(), ".gw-wchat-log":el(), ".gw-wchat-cost":el(), "textarea":el({value:""}), '[data-figchat="send"]':el(),
    ".gw-wchat-msg":el(), "details":el(), ".gw-figchat-lamp":el(), ".gw-figchat-state":el(), "[data-figchat-recover]":el({hidden:true})};
  const panel = el({querySelector:sel => parts[sel] || null});
  const fields = {"#f-name":{value:"Anna Beispiel"}, "#f-role":{value:"main"}, "#f-short":{value:"Kurz"}, "#f-desc":{value:"Beschreibung"}, "figure img":null};
  const head = el(), inserted = [];
  const box = {dataset:{id:"anna", role:"main"}, querySelector:sel => sel === "[data-figchat]" ? (inserted[0] || null) : (fields[sel] || null),
    insertBefore(node){ inserted.push(node); }};
  const starts = [], calls = [];
  let n = 0;
  const ctx = {document:{createElement:() => panel, addEventListener(){}}, console, setTimeout, Promise, ROLE_DE:{main:"Hauptfigur"},
    store:{get:() => null, set(){}}, ohConsentBook:() => "o/r#buch/a", root:{querySelector:sel => sel === "#gw-figur" ? box : null},
    esc:s => String(s), show(){}, OH_CREDITS:{}, mdDoc:t => String(t),
    GW_PORTS:{views:{}, afterRender:null, ai:{
      start:async (prompt, opts) => { starts.push({prompt, opts}); calls.push("start"); return "lauf-" + (++n); },
      status:async () => { calls.push("status"); return {state:"done", text:"fertig"}; },
      result:async () => { calls.push("result"); return {text:"Ich bin Anna und es geht mir gut.", usage:{}}; }
    }},
    ohKey:() => "", ohConsentOk:() => false, ohQuotaBlocked:() => false, ohQuotaBlocksStart:() => false,
    ohRunning:() => false, ohCreditText:() => "",
    ohSend:async () => { throw new Error("OpenHands darf auf dem direkten Weg nicht laufen"); },
    ohStatusFigure:async () => { throw new Error("OpenHands darf auf dem direkten Weg nicht laufen"); },
    aiLaufVerbindungen:() => o.keine ? [] : [{enabled:true, type:"anthropic", position:1, name:"Claude"}],
    aiLaufZustimmungOk:() => true};
  vm.createContext(ctx);
  vm.runInContext(web("antworten-web.js") + "\n" + web("figuren-chat-web.js") + "\nthis.api = {figureChatPanel, figureChatDirektPrompt, figureChatDirektSystem, figureChatLamp, GW_PORTS};", ctx);
  vm.runInContext("GW_ANTWORT_WARTE = 0;", ctx);
  return {ctx, api:ctx.api, parts, panel, inserted, starts, calls};
}
const click = (panel, figchat) => panel.__on.click({target:{closest:() => ({dataset:{figchat}})}});

(async () => {
  const m = make();
  // Prompt und Systemtext: Angaben zur Figur und Frage gehen mit, keine Anleitung für Dateizugriff.
  const p = m.api.figureChatDirektPrompt("Anna", "Wie geht es dir?", "Name: Anna\nRolle: Hauptfigur");
  assert.equal(p, "Angaben zur Figur:\nName: Anna\nRolle: Hauptfigur\n\nFrage an Anna:\nWie geht es dir?");
  assert.doesNotMatch(p, /docs\/start\/figuren\.md/, "ein direkter Dienst liest keine Dateien");
  const sys = m.api.figureChatDirektSystem("Anna", "Name: Anna");
  assert.match(sys, /Figur: Anna/);
  assert.match(sys, /Was die Figur weiß: Name: Anna/);

  // Ohne OpenHands ist die Lampe „bereit“, ohne dass ein Gesprächsraum entsteht.
  assert.equal(m.api.figureChatLamp(null, null).state, "ok");
  assert.equal(m.api.figureChatLamp(null, null).text, "bereit");

  m.api.figureChatPanel(m.ctx.root);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(m.inserted.length, 1);
  assert.equal(m.parts[".gw-figchat-state"].textContent, "bereit");
  assert.equal(m.parts[".gw-figchat-lamp"].dataset.state, "ok");
  assert.match(m.parts[".gw-wchat-hint"].textContent, /Ohne OpenHands/);

  // Frage senden: der Auftrag geht an den direkten Dienst, die Antwort steht im Verlauf.
  m.parts["textarea"].value = "Wie geht es dir?";
  m.parts["textarea"].__on.input();
  assert.equal(m.parts['[data-figchat="send"]'].disabled, false, "der Knopf ist auf dem direkten Weg bedienbar");
  await click(m.panel, "send");
  assert.equal(m.starts.length, 1);
  assert.equal(m.starts[0].opts.art, "figur");
  assert.match(m.starts[0].prompt, /Angaben zur Figur:/);
  assert.match(m.starts[0].prompt, /Frage an Anna Beispiel:\nWie geht es dir\?/);
  assert.equal(m.starts[0].opts.messages.length, 1);
  assert.equal(m.starts[0].opts.messages[0].role, "user");
  assert.match(m.parts[".gw-wchat-log"].innerHTML, /Ich bin Anna und es geht mir gut\./);
  assert.match(m.parts[".gw-wchat-log"].innerHTML, /Wie geht es dir\?/);

  // Zweiter Zug: der Verlauf geht mit (Figur kennt ihre eigenen Worte).
  m.parts["textarea"].value = "Und was machst du heute?";
  m.parts["textarea"].__on.input();
  await click(m.panel, "send");
  assert.equal(m.starts.length, 2);
  const msgs = m.starts[1].opts.messages;
  assert.equal(msgs.length, 3, "Frage, Antwort, neue Frage");
  assert.deepEqual(JSON.parse(JSON.stringify(msgs.map(x => x.role))), ["user", "assistant", "user"]);
  assert.match(msgs[1].content, /Ich bin Anna/);

  // Nichts davon geht an OpenHands, und ins Buch wird nichts geschrieben.
  assert.deepEqual(m.calls, ["start", "status", "result", "start", "status", "result"]);

  // Ohne OpenHands und ohne Verbindung: der Knopf bleibt aus und der Hinweis nennt den Weg zu den Einstellungen.
  const leer = make({keine:true});
  leer.api.figureChatPanel(leer.ctx.root);
  await new Promise(r => setTimeout(r, 10));
  assert.match(leer.parts[".gw-wchat-hint"].textContent, /Kein Dienst eingerichtet/);
  assert.equal(leer.parts['[data-figchat="send"]'].disabled, true);
  leer.parts["textarea"].value = "Wie geht es dir?";
  leer.parts["textarea"].__on.input();
  assert.equal(leer.parts['[data-figchat="send"]'].disabled, true, "ohne Dienst bleibt der Knopf gesperrt");
  await click(leer.panel, "send");
  assert.equal(leer.starts.length, 0, "ohne Dienst geht keine Anfrage hinaus");

  console.log("figuren-chat-direkt.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
