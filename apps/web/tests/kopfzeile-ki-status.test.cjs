// Kopfzeile (#1324): Status der KI-Verbindungen, Lampe, Text und Klick auf die KI-Einstellungen.
// Aufruf: node apps/web/tests/kopfzeile-ki-status.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "kopf-status-web.js"), "utf8");

function make(){
  const text = {textContent:""}, events = [], opened = [];
  const btn = {dataset:{}, title:"", textContent:"", setAttribute(k, v){ this[k] = v; }, querySelector:sel => sel === ".kistatus-text" ? text : null,
    addEventListener(type, fn){ events.push({type, fn}); }};
  const ctx = {document:{getElementById:id => id === "kistatus" ? btn : null, addEventListener(){}, hidden:false},
    window:{addEventListener(){}}, console, GW_PORTS:{views:{settings:arg => opened.push(arg)}}, OH_CHECK:null,
    kiStatus:() => ({state:"ok", text:"OpenHands · deepseek-v4.1-flash"}), show(){ throw new Error("show sollte nicht nötig sein"); }};
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {kiHeaderState, kiHeaderRender, kiHeaderInit, kiHeaderOpen, GW_PORTS};", ctx);
  return {ctx, api:ctx.api, btn, text, events, opened};
}

(async () => {
  let {ctx, api, btn, text, events, opened} = make();
  let h = api.kiHeaderRender();
  assert.equal(h.state, "ok");
  assert.equal(btn.dataset.state, "ok");
  assert.equal(text.textContent, "OpenHands · deepseek-v4.1-flash");
  assert.match(btn.title, /verbunden/);
  assert.match(btn["aria-label"], /Klicken für die KI-Einstellungen/);
  assert.equal(btn.title.includes("secret"), false);

  ctx.kiStatus = () => ({state:"err", text:"OpenHands hat den Schlüssel abgelehnt (HTTP 401)."});
  h = api.kiHeaderRender();
  assert.equal(h.state, "err");
  assert.equal(btn.dataset.state, "err");
  assert.match(text.textContent, /HTTP 401/);

  ctx.kiStatus = () => ({state:"warn", text:"OpenHands · kein Schlüssel"});
  assert.equal(api.kiHeaderState().state, "none", "fehlender Schlüssel ist grau, nicht rot");
  ctx.kiStatus = () => ({state:"warn", text:"OpenHands-Prüfung: Fehler"});
  assert.equal(api.kiHeaderState().state, "err", "Prüffehler ist rot");

  ctx.OH_CHECK = {state:"busy"};
  ctx.kiStatus = () => ({state:"ok", text:"OpenHands"});
  assert.equal(api.kiHeaderState().state, "busy", "während der Prüfung gelb");
  ctx.OH_CHECK = null;

  assert.equal(events.filter(e => e.type === "click").length, 1);
  events.find(e => e.type === "click").fn();
  assert.deepEqual(opened, ["ki"]);

  ctx.kiStatus = () => ({state:"none", text:""});
  assert.equal(api.kiHeaderRender().text, "KI nicht eingerichtet");

  console.log("kopfzeile-ki-status.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
