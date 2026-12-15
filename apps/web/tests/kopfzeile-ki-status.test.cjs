// Kopfzeile (#1324): Status der KI-Verbindungen, Lampe, Text und Klick auf die KI-Einstellungen.
// Grün nur bei aktiver Konversation; schlafend/nicht gestartet ist grau (Entscheidung 15.12.2026).
// Aufruf: node apps/web/tests/kopfzeile-ki-status.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "kopf-status-web.js"), "utf8");

function make(){
  const text = {textContent:""}, events = [], opened = [];
  const btn = {dataset:{}, title:"", textContent:"", setAttribute(k, v){ this[k] = v; }, querySelector:sel => sel === ".kistatus-text" ? text : null,
    addEventListener(type, fn){ events.push({type, fn}); }};
  const world = {
    provider:{provider:"openhands", model:"deepseek-v4.1-flash"},
    status:{state:"ok", text:"OpenHands · deepseek-v4.1-flash"},
    conv:{id:"conv-1", book:"buch", sandbox_id:"sb-1"},
    check:{state:"ok", sandbox:"running"}
  };
  const ctx = {document:{getElementById:id => id === "kistatus" ? btn : null, addEventListener(){}, hidden:false},
    window:{addEventListener(){}}, console, GW_PORTS:{views:{settings:arg => opened.push(arg)}}, OH_CHECK:null,
    OH_LAST:{state:"", text:""},
    kiProvider:() => world.provider, kiStatus:() => world.status, ohConv:() => world.conv, ohCheckGet:() => world.check,
    show(){ throw new Error("show sollte nicht nötig sein"); }};
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {kiHeaderState, kiHeaderRender, kiHeaderInit, kiHeaderOpen, GW_PORTS};", ctx);
  return {ctx, api:ctx.api, btn, text, events, opened, world};
}

(async () => {
  let {ctx, api, btn, text, events, opened, world} = make();
  let h = api.kiHeaderRender();
  assert.equal(h.state, "ok", "laufende Konversation ist grün");
  assert.equal(btn.dataset.state, "ok");
  assert.equal(text.textContent, "OpenHands · deepseek-v4.1-flash · aktiv");
  assert.match(btn.title, /aktiv/);
  assert.match(btn["aria-label"], /Klicken für die KI-Einstellungen/);
  assert.equal(btn.title.includes("secret"), false);

  world.status = {state:"err", text:"OpenHands hat den Schlüssel abgelehnt (HTTP 401)."};
  h = api.kiHeaderRender();
  assert.equal(h.state, "err");
  assert.equal(btn.dataset.state, "err");
  assert.match(text.textContent, /HTTP 401/);

  world.status = {state:"warn", text:"OpenHands · kein Schlüssel"};
  assert.equal(api.kiHeaderState().state, "none", "fehlender Schlüssel ist grau, nicht rot");
  world.status = {state:"warn", text:"OpenHands-Prüfung: Fehler"};
  assert.equal(api.kiHeaderState().state, "err", "Prüffehler ist rot");

  world.status = {state:"ok", text:"OpenHands"};
  world.check = {state:"busy", sandbox:"running"};
  assert.equal(api.kiHeaderState().state, "busy", "während der Prüfung gelb");

  world.check = {state:"ok", sandbox:"paused"};
  h = api.kiHeaderState();
  assert.equal(h.state, "none", "schlafende Konversation ist grau");
  assert.match(h.text, /schlafend/);

  world.check = {state:"ok", sandbox:"starting"};
  assert.equal(api.kiHeaderState().state, "busy", "startende Konversation ist gelb");
  assert.match(api.kiHeaderState().text, /startet/);

  world.check = {state:"ok", sandbox:"error"};
  assert.equal(api.kiHeaderState().state, "err", "Fehler der Konversation ist rot");

  world.conv = null;
  world.check = {state:"ok", sandbox:"none"};
  h = api.kiHeaderState();
  assert.equal(h.state, "none", "ohne Konversation grau, auch mit Schlüssel");
  assert.match(h.text, /nicht gestartet/);

  world.conv = {id:"conv-1", book:"buch", sandbox_id:"sb-1"};
  world.check = {state:"ok", sandbox:"running"};
  world.provider = {provider:"anthropic", model:"claude"};
  world.status = {state:"ok", text:"Anthropic · claude"};
  h = api.kiHeaderState();
  assert.equal(h.state, "none", "Schlüssel allein ist nicht grün");
  assert.match(h.text, /keine aktive Konversation/);

  world.provider = {provider:"openhands", model:"deepseek-v4.1-flash"};
  world.status = {state:"none", text:""};
  assert.equal(api.kiHeaderRender().text, "KI nicht eingerichtet");

  assert.equal(events.filter(e => e.type === "click").length, 1);
  events.find(e => e.type === "click").fn();
  assert.deepEqual(opened, ["ki"]);

  console.log("kopfzeile-ki-status.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
