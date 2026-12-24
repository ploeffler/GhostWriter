// #951: Aktionen mit Zustand „chat“ stehen standardmäßig nicht in der Leiste; der Schalter
// „Chat-Funktionen anzeigen“ holt sie ausgegraut mit Grund zurück, Rollen-Sperren bleiben sichtbar.
// Aufruf: node apps/web/tests/chat-funktionen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const SHARED = path.join(__dirname, "..", "..", "shared"), WEB = path.join(__dirname, "..");
const darstellung = fs.readFileSync(path.join(SHARED, "s06-darstellung.js"), "utf8");
const einstellungen = fs.readFileSync(path.join(WEB, "einstellungen-web.js"), "utf8");

/* Kleiner Baum: nur was applyNa braucht (Attribute, Kinder, Text, Stil, Entfernen). */
function knoten(tag, attrs, kinder){
  const n = {tagName: String(tag).toUpperCase(), attrs: Object.assign({}, attrs || {}), children: [], childNodes: [], parentElement: null, style: {}, nodeType: 1};
  n.getAttribute = k => (Object.prototype.hasOwnProperty.call(n.attrs, k) ? n.attrs[k] : null);
  n.setAttribute = (k, v) => { n.attrs[k] = String(v); };
  n.hasAttribute = k => Object.prototype.hasOwnProperty.call(n.attrs, k);
  n.remove = () => {
    const p = n.parentElement; if (!p) return;
    p.children = p.children.filter(c => c !== n); p.childNodes = p.childNodes.filter(c => c !== n); n.parentElement = null;
  };
  n.querySelectorAll = sel => alle(n, el => sel === "[data-a],[data-gw-send]" && (el.hasAttribute("data-a") || el.hasAttribute("data-gw-send")));
  const klassen = new Set(String(n.attrs.class || "").split(/\s+/).filter(Boolean));
  n.classList = {add(c){ klassen.add(c); }, contains(c){ return klassen.has(c); }};
  Object.defineProperty(n, "textContent", {get(){
    return n.childNodes.map(c => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join("");
  }});
  for (const k of kinder || []) anhaengen(n, k);
  return n;
}
function anhaengen(p, c){
  if (typeof c === "string"){ p.childNodes.push({nodeType:3, nodeValue:c, parentElement:p}); return c; }
  c.parentElement = p; p.children.push(c); p.childNodes.push(c); return c;
}
function alle(root, treffer){
  const out = [];
  const lauf = el => { if (treffer(el)) out.push(el); el.children.forEach(lauf); };
  root.children.forEach(lauf);
  return out;
}

function make(o){
  o = o || {};
  const ctx = {
    console, Object, Array, String, JSON, Math, RegExp, Date, Set,
    S: {role:null},
    $: () => null,
    esc: s => String(s),
    GW_PORTS: {},
    roleWhy: a => (o.rolle && o.rolle[a]) || "",
    document: {addEventListener(){}, createTreeWalker: () => ({nextNode: () => null})}
  };
  if ("chat" in o) ctx.chatFunktionenZeigen = () => o.chat;
  vm.createContext(ctx);
  vm.runInContext(darstellung + "\nthis.api = {applyNa, NA, NA_CHAT, naLeer};", ctx);
  return ctx;
}
const knopf = (a, text) => knoten("button", {"data-a":a}, [text || a]);
const leiste = (...kinder) => knoten("div", {style:"display:flex"}, kinder);

// Zustand „chat“ aus aktionen.json: Liste im Quelltext, nicht geraten
const chat = make().api.NA_CHAT;
assert.ok(chat.includes("analysis.apply"), "Analysen sind Chat-Aktionen");
assert.ok(chat.includes("figurenbild.change"), "Figurenbild-Änderung ist eine Chat-Aktion (Bilddienst)");
assert.equal(chat.includes("wizard.answer"), false, "Assistenten-Fragen gehen seit #1873 in der Web-App");
assert.equal(chat.includes("image.add"), false, "„später“ ist keine Chat-Aktion");

// Ohne Schalter (Claude-Web-App, Beschluss 27.11.2026) bleibt alles wie bisher: ausgegraut mit Grund
{
  const ctx = make({}), bar = leiste(knopf("analysis.apply")), root = knoten("div", {id:"gw"}, [bar]);
  ctx.api.applyNa(root);
  assert.equal(bar.children.length, 1, "Knopf bleibt stehen");
  assert.equal(bar.children[0].getAttribute("data-gw-na"), "Das geht im Chat.");
  assert.equal(bar.children[0].classList.contains("gw-na"), true);
  assert.equal(bar.style.display, undefined, "Leiste bleibt");
}

// Schalter aus (Standard): Chat-Knopf weg, die leere Leiste mit ihm
{
  const ctx = make({chat:false}), bar = leiste(knopf("analysis.apply"), knopf("figurenbild.change")), root = knoten("div", {id:"gw"}, [bar]);
  ctx.api.applyNa(root);
  assert.equal(bar.children.length, 0, "keine Chat-Knöpfe");
  assert.equal(bar.style.display, "none", "leere Leiste verschwindet");
}

// Ein Hinweis als Text hält die Leiste offen („Mehr im Chat“ bleibt)
{
  const ctx = make({chat:false}), hinweis = knoten("span", {}, ["Mehr im Chat"]), bar = leiste(knopf("analysis.apply"), hinweis), root = knoten("div", {id:"gw"}, [bar]);
  ctx.api.applyNa(root);
  assert.equal(bar.children.length, 1, "nur der Knopf geht");
  assert.equal(bar.children[0], hinweis, "Hinweis bleibt");
  assert.equal(bar.style.display, undefined, "Leiste bleibt stehen");
}

// Rolle bleibt sichtbar mit eigenem Grund, auch bei ausgeschaltetem Schalter (#762)
{
  const ctx = make({chat:false, rolle:{"analysis.apply":"Du hast in diesem Buch nur Leserechte (Rolle Leser)."}}), bar = leiste(knopf("analysis.apply")), root = knoten("div", {id:"gw"}, [bar]);
  ctx.api.applyNa(root);
  assert.equal(bar.children.length, 1, "Rollensperre wird nicht ausgeblendet");
  assert.equal(bar.children[0].getAttribute("data-gw-na"), "Du hast in diesem Buch nur Leserechte (Rolle Leser).");
}

// Schalter an: derselbe Knopf wieder ausgegraut mit Grund
{
  const ctx = make({chat:true}), bar = leiste(knopf("analysis.apply")), root = knoten("div", {id:"gw"}, [bar]);
  ctx.api.applyNa(root);
  assert.equal(bar.children.length, 1);
  assert.equal(bar.children[0].getAttribute("title"), "Das geht im Chat.");
  assert.equal(bar.children[0].getAttribute("aria-disabled"), "true");
}

// Zustand „später“ bleibt unverändert: sichtbar, ausgegraut, eigener Grund (image.add ist seit #1873 in der Web-App)
{
  const ctx = make({chat:false}), bar = leiste(knopf("character.talk.start")), root = knoten("div", {id:"gw"}, [bar]);
  ctx.api.applyNa(root);
  assert.equal(bar.children.length, 1, "„später“ wird nicht ausgeblendet");
  assert.equal(bar.children[0].getAttribute("data-gw-na"), "Das geht in dieser App noch nicht.");
}

// Nur der leere Rahmen fällt, ein Block mit Inhalt (Abschnitt) bleibt
{
  const ctx = make({chat:false}), bar = leiste(knopf("analysis.apply")), abschnitt = knoten("section", {class:"card"}, [knoten("b", {}, ["Kopf"]), bar]), root = knoten("div", {id:"gw"}, [abschnitt]);
  ctx.api.applyNa(root);
  assert.equal(abschnitt.style.display, undefined, "Abschnitt bleibt");
  assert.equal(bar.style.display, "none", "die leere Leiste darin verschwindet");
}

// Der Schalter selbst: Standard aus, je Gerät gespeichert, Karte zeigt den Stand
{
  const start = einstellungen.indexOf("const SET_CHAT_KEY"), ende = einstellungen.indexOf("/* Äußerer Abstand des Buchinhalts");
  assert.ok(start > 0 && ende > start, "Schalterteil in einstellungen-web.js nicht gefunden");
  const speicher = new Map();
  const ctx = {store:{get:k => (speicher.has(k) ? speicher.get(k) : null), set:(k, v) => speicher.set(k, v)}, console, Object, String};
  vm.createContext(ctx);
  vm.runInContext(einstellungen.slice(start, ende) + "\nthis.api = {chatFunktionenZeigen, setChatToggle, setChatCard, SET_CHAT_KEY};", ctx);
  const a = ctx.api;
  assert.equal(a.SET_CHAT_KEY, "gw.set.chat");
  assert.equal(a.chatFunktionenZeigen(), false, "Standard: aus, Chat-Knöpfe sind ausgeblendet");
  assert.doesNotMatch(a.setChatCard(), /checked/, "Karte ohne Haken");
  assert.equal(a.setChatToggle(true), true);
  assert.equal(speicher.get("gw.set.chat"), "1", "an wird gemerkt");
  assert.equal(a.chatFunktionenZeigen(), true);
  assert.match(a.setChatCard(), /data-act="set-chat" checked/, "Karte mit Haken");
  assert.equal(a.setChatToggle(false), false);
  assert.equal(speicher.get("gw.set.chat"), "", "aus wird gemerkt");
  assert.equal(a.chatFunktionenZeigen(), false);
}

// Schalter in den Einstellungen: Karte im Reiter „Darstellung“, je Gerät gespeichert
assert.match(einstellungen, /data-act="set-chat"/);
assert.match(einstellungen, /function chatFunktionenZeigen\(\)/);
assert.match(einstellungen, /const SET_CHAT_KEY = "gw\.set\.chat"/);
assert.match(einstellungen, /editorCard \+ setColumnsCard\(\) \+ setChatCard\(\)/);
assert.match(einstellungen, /act === "set-chat"\)\{[\s\S]*?setChatToggle\(ev\.target\.checked\)/);
console.log("chat-funktionen.test.cjs: ok");
