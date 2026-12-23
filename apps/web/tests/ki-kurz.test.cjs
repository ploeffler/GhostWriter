// Q247 (#1159): App-KI-Gateway, „Gleich jetzt“, Modal und Vorschlag.
// Aufruf: node apps/web/tests/ki-kurz.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), writes = [], listeners = {}, winListeners = {};
  const els = Object.assign({
    "ki-modal": {hidden:true, contains:() => false},
    "ki-modal-title": {textContent:""},
    "ki-modal-meta": {textContent:""},
    "ki-modal-progress": {hidden:false, value:0, removeAttribute(){}},
    "ki-modal-body": {innerHTML:""},
    "ki-toast": {hidden:true, textContent:"", className:""},
    "gw-ms": {value:"", dispatchEvent(ev){ this.event = ev; }, scrollIntoView(){}},
    "gw-summary": {value:"", dispatchEvent(ev){ this.event = ev; }, scrollIntoView(){}}
  }, o.elements || {});
  const doc = {
    getElementById: id => els[id] || null,
    addEventListener: (n, f) => { (listeners[n] = listeners[n] || []).push(f); },
    removeEventListener: (n, f) => { listeners[n] = (listeners[n] || []).filter(x => x !== f); },
    createElement: () => ({id:"", className:"", textContent:"", hidden:false}),
    body: {classList:{add(){}, remove(){}}, appendChild(){}}
  };
  const ctx = {
    S: Object.assign({readRef:"main", cfg:{}, view:"project"}, o.S || {}),
    store: {get:k => (mem.has(k) ? mem.get(k) : null), set:(k, v) => { writes.push([k, String(v)]); mem.set(k, String(v)); }},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    $: id => els[id] || null, document: doc, window: {addEventListener:(n, f) => { (winListeners[n] = winListeners[n] || []).push(f); }, removeEventListener(){}, scrollTo(){}},
    GW_PORTS: {}, console, confirm: () => true, fetch: o.fetch || (async () => ({ok:true, status:200, json:async () => ({})})),
    chapters: o.chapters || (() => [{id:"ch1", title:"Kapitel 1", path:"chapters/01", sections:[{id:"sec-1", title:"Abschnitt 1", path:"chapters/01/sections/01.md"}]}]),
    allSecs: o.allSecs || (() => [{c:{id:"ch1"}, s:{id:"sec-1", title:"Abschnitt 1", path:"chapters/01/sections/01.md"}}]),
    getFile: o.getFile || (async p => ({text:p.endsWith("README.md") ? "# Kapitel 1\n\n## Kurzbeschreibung\n\nAlt." : "---\nid: sec-1\n---\n\n# 1.1 Abschnitt\n\n## Kurzbeschreibung\n\nAlt.\n\n## Manuskript\n\nDer alte Text."})),
    msOf: t => { const k = "\n## Manuskript\n", i = t.indexOf(k); return i < 0 ? "" : t.slice(i + k.length).trim(); },
    part: (t, n) => { const m = new RegExp("^## " + n + "\\n\\n([\\s\\S]*?)(?=^## |$)", "m").exec(t); return m ? m[1].trim() : ""; },
    show: o.show || (async (v, id) => { ctx.S.view = v; ctx.S.sec = {id}; }),
    act: o.act || (async () => {}),
    Event: class { constructor(type, opts){ this.type = type; Object.assign(this, opts || {}); } },
    AbortController, setTimeout, clearTimeout, encodeURIComponent, JSON, Date, Set, Map, Object, Array, String, Number, Math, Promise
  };
  if (o.MDL !== undefined) ctx.MDL = o.MDL;
  if (o.mdlGenerate) ctx.mdlGenerate = o.mdlGenerate;
  if (o.mdlMessages) ctx.mdlMessages = o.mdlMessages;
  harness.settings(ctx, "KI_SHORT_MAX, KI_SHORT_TIMEOUT, KI_SHORT_TASKS, KI_DEFAULT_MODELS, KI_MODAL, SET, kiProxy, kiQuelle, kiShortReady, kiShortWhy, kiScopeTarget, kiScopeText, kiKurz, kiModalOpen, kiModalClose, kiModalCancel, kiModalDiscard, kiModalBeforeUnload, kiModalGuard, kiModalProposal, kiModalApply, kiToast, GW_PORTS, kiKeyValue, kiKeySet, kiKeyWrite, kiKeyNameFor, kiDefaultModel");
  if (o.aiLib) ctx.api.SET.aiLib = o.aiLib;
  return {ctx, api: ctx.api, els, writes, listeners, winListeners};
}
const source = {kind:"proxy", label:"OpenAI-kompatible Schnittstelle", url:"http://127.0.0.1:1234", model:"qwen", ready:true};
/* Eigene Server stehen seit #1815 in den Verbindungen der Bibliothek, nicht mehr in gw.ki.server. */
const LOKAL = (model, url) => ({default_provider:"local", accesses:{local:{enabled:true, position:1, base_url:url || "http://127.0.0.1:1234", model:model || ""}}});

(async () => {
  // Quellenreihenfolge: Proxy vor Schlüssel vor WebGPU; ohne Quelle „none“ mit Grund.
  let {api, ctx} = make();
  assert.equal(api.kiQuelle().kind, "none");
  assert.match(api.kiQuelle().why, /Keine KI-Quelle/);
  ({api, ctx} = make({store:{"gw.ki.keys":JSON.stringify({anthropic:"sk-test"})}, aiLib:LOKAL("qwen"),
    S:{book:{branch:"buch/a"}, cfg:{ai_providers:{default:{provider:"anthropic", model:"claude-x"}}}}}));
  assert.deepEqual({k:api.kiQuelle().kind, u:api.kiQuelle().url, m:api.kiQuelle().model}, {k:"proxy", u:"http://127.0.0.1:1234", m:"qwen"});
  ({api, ctx} = make({store:{"gw.ki.keys":JSON.stringify({anthropic:"sk-test"})}, S:{book:{branch:"buch/a"}, cfg:{ai_providers:{default:{provider:"anthropic", model:"claude-x"}}}}}));
  assert.deepEqual({k:api.kiQuelle().kind, p:api.kiQuelle().provider, m:api.kiQuelle().model}, {k:"key", p:"anthropic", m:"claude-x"});
  ({api, ctx} = make({MDL:{pipe:{m:{name:{de:"Gemma"}}}, loaded:"gemma", abort:null}}));
  assert.deepEqual({k:api.kiQuelle().kind, m:api.kiQuelle().model}, {k:"webgpu", m:"Gemma"});

  // „Gleich jetzt“ nur für Abschnitt/Kapitel, nie fürs ganze Buch; Lektorat nur je Abschnitt.
  ({api, ctx} = make({aiLib:LOKAL("")}));
  assert.equal(api.kiShortReady("zusammenfassung", "sec-1"), true);
  assert.equal(api.kiShortReady("zusammenfassung", "ch1"), true);
  assert.equal(api.kiShortReady("zusammenfassung", "book"), false);
  assert.match(api.kiShortWhy("zusammenfassung", "book"), /#1160/);
  assert.equal(api.kiShortReady("lektorat", "sec-1"), true);
  assert.equal(api.kiShortReady("lektorat", "ch1"), false);
  assert.match(api.kiShortWhy("lektorat", "ch1"), /je Abschnitt/);

  // Text und alter Stand: Abschnitt (Manuskript/Kurzbeschreibung) und Kapitel (alle Abschnitte).
  ({api, ctx} = make({aiLib:LOKAL("")}));
  let t = await api.kiScopeText("sec-1", "zusammenfassung");
  assert.equal(t.text, "Der alte Text.");
  assert.equal(t.old, "Alt.");
  assert.equal(t.target.kind, "section");
  t = await api.kiScopeText("ch1", "zusammenfassung");
  assert.match(t.text, /## 1\. Abschnitt 1\n\nDer alte Text\./);
  assert.equal(t.old, "Alt.");
  assert.equal(t.target.kind, "chapter");

  // Proxy-Aufruf: OpenAI-kompatibel, Systemtext und Text kommen an, Ergebnis wird getrimmt.
  let seen = null;
  ({api, ctx} = make({fetch: async (url, opts) => { seen = {url, opts, body:JSON.parse(opts.body)}; return {ok:true, status:200, json:async () => ({choices:[{message:{content:"  Neuer Text.  "}}]})}; }}));
  let r = await api.kiKurz("lektorat", "Alter Text.", {source});
  assert.equal(r.text, "Neuer Text.");
  assert.equal(seen.url, "http://127.0.0.1:1234/v1/chat/completions");
  assert.equal(seen.body.model, "qwen");
  assert.match(seen.body.messages[0].content, /Lektor/);
  assert.equal(seen.body.messages[1].content, "Alter Text.");

  // Schlüssel: Anbieter-Endpunkt und Kopfzeile, kein Schlüssel im Ergebnis.
  const KEY = "sk-test-geheim-123";
  seen = null;
  ({api, ctx} = make({store:{"gw.ki.keys":JSON.stringify({anthropic:KEY})},
    fetch: async (url, opts) => { seen = {url, opts, body:JSON.parse(opts.body)}; return {ok:true, status:200, json:async () => ({content:[{text:"Neu"}]})}; }}));
  r = await api.kiKurz("zusammenfassung", "Text", {source:{kind:"key", label:"Anthropic (Claude)", provider:"anthropic", model:"claude-x"}});
  assert.equal(r.text, "Neu");
  assert.equal(seen.url, "https://api.anthropic.com/v1/messages");
  assert.equal(seen.opts.headers["x-api-key"], KEY);
  assert.equal(seen.body.system.includes("Fasse den Text"), true);
  assert.equal(JSON.stringify(r).includes(KEY), false);

  // WebGPU: lokales Modell, kein Netz.
  ({api, ctx} = make({MDL:{pipe:{}, loaded:"gemma", abort:null}, mdlMessages:(task, text) => [{task, text}],
    mdlGenerate: async (messages, onText, max) => { assert.equal(messages[0].task, "zusammenfassen"); assert.equal(max, 600); return "Lokal"; }}));
  r = await api.kiKurz("zusammenfassung", "Text", {source:{kind:"webgpu", label:"Modell", model:"Gemma"}});
  assert.equal(r.text, "Lokal");

  // #1868: Ein Schlüssel zählt unter dem KEY_NAME der Verbindung; der alte Kurzname bleibt lesbar.
  // Nachgestellt ohne echten Dienst: fetch antwortet wie der jeweilige Anbieter.
  const DIENSTE = [
    {id:"anthropic", name:"ANTHROPIC_API_KEY", url:"https://api.anthropic.com/v1/messages", header:"x-api-key"},
    {id:"openai", name:"OPENAI_API_KEY", url:"https://api.openai.com/v1/chat/completions", header:"Authorization"},
    {id:"google", name:"GEMINI_API_KEY", url:"https://generativelanguage.googleapis.com/v1beta/models/m-google:generateContent", header:"x-goog-api-key"}
  ];
  for (const d of DIENSTE){
    for (const schreibweise of [d.name, d.id]){
      let gesehen = null;
      ({api, ctx} = make({store:{"gw.ki.keys":JSON.stringify({[schreibweise]:KEY})},
        S:{book:{branch:"buch/a"}, cfg:{ai_providers:{default:{provider:d.id, model:"m-" + d.id}}}},
        fetch: async (url, opts) => { gesehen = {url, opts};
          return {ok:true, status:200, json:async () => ({content:[{text:"Neu"}], choices:[{message:{content:"Neu"}}], candidates:[{content:{parts:[{text:"Neu"}]}}]})}; }}));
      const q = api.kiQuelle();
      assert.equal(q.kind, "key", d.id + ": gespeicherter Schlüssel wird gefunden (" + schreibweise + ")");
      assert.equal(q.provider, d.id);
      assert.equal(q.keyName, d.name, d.id + ": die Quelle nennt den KEY_NAME");
      r = await api.kiKurz("zusammenfassung", "Text", {source:q});
      assert.equal(r.text, "Neu");
      assert.equal(gesehen.url, d.url);
      assert.equal(gesehen.opts.headers[d.header], d.id === "openai" ? "Bearer " + KEY : KEY);
      assert.equal(JSON.stringify(r).includes(KEY), false, "kein Schlüssel im Ergebnis");
    }
  }

  // Löschen entfernt den Schlüssel überall; andere Dienste bleiben (#1868).
  ({api, ctx} = make({store:{"gw.ki.keys":JSON.stringify({ANTHROPIC_API_KEY:KEY, anthropic:KEY, OPENAI_API_KEY:"o-test"})}}));
  api.kiKeyWrite("anthropic", "");
  let k = JSON.parse(ctx.store.get("gw.ki.keys"));
  assert.equal(k.ANTHROPIC_API_KEY, undefined, "gemeinsamer Name gelöscht");
  assert.equal(k.anthropic, undefined, "alter Kurzname gelöscht");
  assert.equal(k.OPENAI_API_KEY, "o-test", "andere Dienste bleiben");
  assert.equal(api.kiKeySet("anthropic"), false);

  // Der KEY_NAME der Verbindung gilt, auch wenn er frei gewählt ist; das Vorgabemodell kommt aus der Verbindung.
  ({api, ctx} = make({store:{"gw.ki.keys":JSON.stringify({MEIN_SCHLUESSEL:KEY})},
    aiLib:{default_provider:"anthropic", accesses:{anthropic:{enabled:true, model:"claude-x", key_name:"MEIN_SCHLUESSEL"}}},
    S:{book:{branch:"buch/a"}, cfg:{ai_providers:{default:{provider:"anthropic", model:"claude-x"}}}}}));
  assert.equal(api.kiKeyNameFor("anthropic"), "MEIN_SCHLUESSEL");
  assert.equal(api.kiQuelle().kind, "key");
  assert.equal(api.kiQuelle().keyName, "MEIN_SCHLUESSEL");
  assert.equal(api.KI_DEFAULT_MODELS.anthropic, "claude-sonnet-5-5", "Vorgabemodell aus der Verbindungsliste");
  assert.equal(api.KI_DEFAULT_MODELS.openai, "gpt-6.1-sol");
  assert.equal(api.KI_DEFAULT_MODELS.google, "gemini-3.8-flash");

  // Fehler ohne Quelle und Netzfehler verständlich.
  ({api, ctx} = make());
  await assert.rejects(() => api.kiKurz("lektorat", "Text"), e => /Keine KI-Quelle/.test(e.message));
  ({api, ctx} = make({fetch: async () => { throw new TypeError("cors"); }}));
  await assert.rejects(() => api.kiKurz("lektorat", "Text", {source}), e => /CORS/.test(e.message));

  // Modal: Titel, Quelle/Modell/Kontext, blockiert Navigation, Escape/Abbruch verwirft ohne Speicher.
  ({api, ctx} = make({aiLib:LOKAL("qwen")}));
  const host = api.kiModalOpen({art:"lektorat", scope:"sec-1", source, target:{kind:"section", id:"sec-1"}, label:"Abschnitt 1.1"});
  assert.equal(api.KI_MODAL.open, true);
  assert.equal(host.hidden, false);
  assert.equal(ctx.document.getElementById("ki-modal-title").textContent, "Lektorat");
  assert.match(ctx.document.getElementById("ki-modal-meta").textContent, /Quelle: OpenAI-kompatible Schnittstelle/);
  assert.match(ctx.document.getElementById("ki-modal-meta").textContent, /Modell: qwen/);
  assert.match(ctx.document.getElementById("ki-modal-meta").textContent, /Qualität: nicht angegeben/);
  assert.match(ctx.document.getElementById("ki-modal-meta").textContent, /12\.000 Zeichen/);
  const ev = {preventDefault(){ this.prevented = true; }, stopPropagation(){ this.stopped = true; }, returnValue:""};
  assert.equal(api.kiModalBeforeUnload(ev), "");
  assert.equal(ev.prevented, true);
  const outside = {preventDefault(){ this.prevented = true; }, stopPropagation(){ this.stopped = true; }, target:{}};
  api.kiModalGuard(outside);
  assert.equal(outside.prevented, true);
  let aborted = false;
  api.KI_MODAL.ctl = {abort(){ aborted = true; }};
  const before = ctx.store.get("gw.ki.keys");
  api.kiModalCancel();
  assert.equal(aborted, true);
  assert.equal(api.KI_MODAL.open, false);
  assert.equal(ctx.store.get("gw.ki.keys"), before, "Abbruch schreibt nichts");
  assert.match(ctx.document.getElementById("ki-toast").textContent, /Abgebrochen/);
  assert.equal(ctx.document.getElementById("ki-toast").hidden, false);

  // Vorschlag: Alt/Neu und beide Knöpfe; Verwerfen ändert nichts.
  ({api, ctx} = make());
  api.KI_MODAL.old = "Alt"; api.KI_MODAL.neu = "Neu"; api.KI_MODAL.open = true;
  api.kiModalProposal();
  const body = ctx.document.getElementById("ki-modal-body").innerHTML;
  assert.match(body, /Alt/); assert.match(body, /Neu/);
  assert.match(body, /data-ki-modal="apply"/); assert.match(body, /data-ki-modal="discard"/);
  api.kiModalDiscard();
  assert.equal(api.KI_MODAL.open, false);
  assert.match(ctx.document.getElementById("ki-toast").textContent, /verworfen/);

  // Übernehmen schreibt in das vorhandene Formularfeld, nicht in den Speicher.
  ({api, ctx} = make());
  api.KI_MODAL.art = "lektorat"; api.KI_MODAL.target = {kind:"section", id:"sec-1"}; api.KI_MODAL.neu = "Neuer Text.";
  await api.kiModalApply();
  assert.equal(ctx.document.getElementById("gw-ms").value, "Neuer Text.");
  assert.equal(ctx.document.getElementById("gw-ms").event.type, "input");
  assert.equal(ctx.S.view, "section");
  assert.equal(ctx.store.get("gw.ki.keys"), null, "Übernehmen speichert nichts");

  ({api, ctx} = make());
  api.KI_MODAL.art = "zusammenfassung"; api.KI_MODAL.target = {kind:"section", id:"sec-1"}; api.KI_MODAL.neu = "Kurz.";
  await api.kiModalApply();
  assert.equal(ctx.document.getElementById("gw-summary").value, "Kurz.");

  console.log("ki-kurz.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
