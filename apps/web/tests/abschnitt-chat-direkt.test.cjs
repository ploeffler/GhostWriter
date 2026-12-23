// #1870: Abschnitts-Chat ohne OpenHands. Nur eine eingeschaltete Verbindung (Claude): der Abschnitt und die
// Nachbarabsätze gehen als Text mit, die Antwort steht im Verlauf und lässt sich als Vorschlag übernehmen.
// Kein Sandbox-Weg, kein Schreiben ins Buch. Aufruf: node apps/web/tests/abschnitt-chat-direkt.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const web = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

const el = (extra) => Object.assign({textContent:"", innerHTML:"", dataset:{}, style:{}, disabled:false, hidden:false, scrollTop:0,
  isConnected:true, open:true, kids:[], __on:{}, addEventListener(type, fn){ this.__on[type] = fn; }, setAttribute(){},
  appendChild(n){ this.kids.push(n); }, insertAdjacentHTML(){}}, extra);

function make(o){
  o = o || {};
  const parts = {".gw-wchat-hint":el(), ".gw-wchat-log":el(), ".gw-wchat-cost":el(), "textarea":el({value:""}),
    '[data-wchat="send"]':el(), ".gw-wchat-msg":el(), "details":el(), '[data-wchat="queue"]':el()};
  const panel = el({querySelector:sel => parts[sel] || null});
  const appended = [], starts = [], calls = [];
  let n = 0;
  const main = el({appendChild(node){ appended.push(node); }});
  const ms = el({value:"Der Abschnitt beginnt mit einem Satz über den Regen."});
  const ctx = {document:{createElement:() => panel, addEventListener(){}, getElementById:id => id === "gw-ms" ? ms : null},
    console, setTimeout, Promise, esc:s => String(s), store:{get(){ return ""; }, set(){}}, S:{},
    matchMedia:() => ({matches:true, addEventListener(){}, removeEventListener(){}}),
    GW_PORTS:{afterRender:null, views:{}, ai:{
      start:async (prompt, opts) => { starts.push({prompt, opts}); calls.push("start"); return "lauf-" + (++n); },
      status:async () => { calls.push("status"); return {state:"done", text:"fertig"}; },
      result:async () => { calls.push("result"); return {text:"Kürzer: Der Regen begann.", usage:{}}; }
    }},
    ohKey:() => "", ohConsentOk:() => false, ohQuotaBlocked:() => false, ohQuotaBlocksStart:() => false,
    ohRunning:() => false, ohCreditText:() => "", OH_LAST:{}, OH_CREDITS:{}, ohConsentBook:() => "o/r#buch/a",
    ohStart:async () => { throw new Error("OpenHands darf auf dem direkten Weg nicht laufen"); },
    ohStatus:async () => { throw new Error("OpenHands darf auf dem direkten Weg nicht laufen"); },
    getFile:async () => null,
    aiLaufVerbindungen:() => o.keine ? [] : [{enabled:true, type:"anthropic", position:1, name:"Claude"}],
    aiLaufZustimmungOk:() => true};
  vm.createContext(ctx);
  vm.runInContext(web("spaltengeruest-web.js") + "\n" + web("antworten-web.js") + "\n" + web("abschnitt-breit-web.js")
    + "\nthis.api = {wideChat, wideChatPrompt};", ctx);
  vm.runInContext("GW_ANTWORT_WARTE = 0;", ctx);
  return {ctx, api:ctx.api, parts, panel, main, appended, starts, calls};
}
const click = (panel, wchat) => panel.__on.click({target:{closest:() => ({dataset:{wchat}})}});

(async () => {
  const m = make();
  const nd = {secs:[{id:"s1", no:"1.1", title:"Anfang", current:true}], prev:null, next:null};
  m.api.wideChat(m.main, nd, {style:{order:"60"}});
  await new Promise(r => setTimeout(r, 10));
  assert.equal(m.appended.length, 1, "das Panel hängt an der mittleren Spalte");
  assert.match(m.parts[".gw-wchat-hint"].textContent, /Ohne OpenHands/);
  assert.equal(m.parts['[data-wchat="queue"]'].hidden, true, "die Warteschlange gehört zu OpenHands");

  // Senden: Auftrag mit Abschnitt, Rolle und ALT/NEU-Anweisung geht an die Verbindung.
  m.parts["textarea"].value = "Kürzer bitte";
  m.parts["textarea"].__on.input();
  assert.equal(m.parts['[data-wchat="send"]'].disabled, false);
  await click(m.panel, "send");
  assert.equal(m.starts.length, 1);
  assert.equal(m.starts[0].opts.art, "chat");
  assert.match(m.starts[0].opts.system, /Assistent des Autors/);
  assert.match(m.starts[0].prompt, /Abschnitt 1\.1 „Anfang“/);
  assert.match(m.starts[0].prompt, /Der Abschnitt beginnt mit einem Satz über den Regen\./);
  assert.match(m.starts[0].prompt, /Kürzer bitte/);
  assert.match(m.starts[0].prompt, /<<<ALT/, "die Anweisung für einen Vorschlag bleibt");

  // Antwort im Verlauf, Vorschlag erst nach Bestätigung (Knopf statt Schreiben).
  assert.match(m.parts[".gw-wchat-log"].innerHTML, /Kürzer: Der Regen begann\./);
  assert.match(m.parts[".gw-wchat-log"].innerHTML, /data-wchat-prop="1"/);
  assert.match(m.parts[".gw-wchat-log"].innerHTML, /Als Vorschlag übernehmen/);
  assert.match(m.parts[".gw-wchat-msg"].textContent, /erst nach deiner Bestätigung/);
  assert.deepEqual(m.calls, ["start", "status", "result"]);
  assert.equal(m.parts["textarea"].value, "", "die Frage bleibt nicht im Feld stehen");

  // Ohne OpenHands und ohne Verbindung: kein Sandbox-Weg, der Hinweis nennt die Einstellungen.
  const leer = make({keine:true});
  leer.api.wideChat(leer.main, nd, {style:{order:"60"}});
  await new Promise(r => setTimeout(r, 10));
  assert.match(leer.parts[".gw-wchat-hint"].textContent, /Kein Dienst eingerichtet/);
  assert.equal(leer.parts['[data-wchat="send"]'].disabled, true);
  await click(leer.panel, "send");
  assert.equal(leer.starts.length, 0, "ohne Dienst geht keine Anfrage hinaus");
  assert.equal(leer.calls.length, 0);

  console.log("abschnitt-chat-direkt.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
