// #1415: Nach der Anmeldung verbindet sich die App selbst – Anker suchen, pausierte Sandbox fortsetzen.
// #1677 (Q431): Angelegt wird dabei nie; fehlt die Sandbox, nennen Kopfzeile und KI-Bereich das, und erst
// „Sandbox anlegen“ legt nach Rückfrage an. Kein Doppelanlegen, kein Blockieren der Bibliothek.
// Aufruf: node apps/web/tests/auto-verbinden.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const KEY = "oh-test-geheim-987654";
const REPO = "ploeffler/GhostWriter", BOOK = "ploeffler/GhostWriter#buch/a";
const S = {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a"}};
const json = (body, status) => ({status: status || 200, ok: (status || 200) < 400, json: async () => body});
const anchor = (id, sb) => ({id, app_conversation_id:id, sandbox_id:sb, title:"Anker: ploeffler/GhostWriter",
  selected_repository:"ploeffler/GhostWriter", created_at:"2026-12-18T09:00:00Z", execution_status:"idle"});

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), seen = [], els = o.elements || {}, renders = [];
  const routes = Object.assign({}, o.routes || {});
  for (const [k, v] of Object.entries(routes)){   // Zustandsabruf geht über ?id=, Fortsetzen über /<id>/resume
    const m = k.match(/\/api\/v1\/sandboxes\/([^/?]+)$/);
    if (m) routes["https://app.all-hands.dev/api/v1/sandboxes?id=" + m[1]] = v;
  }
  const ctx = {
    S: o.S || S, SET: {aiLib:{default_provider:"openhands", default_model:"deepseek-v4.1-flash", cloud_consent:{granted:true}}},
    store: {get: k => (mem.has(k) ? mem.get(k) : null), set: (k, v) => mem.set(k, String(v))}, $: id => els[id] || {value:""},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    document: {addEventListener(){}, getElementById: id => els[id] || null}, window: {scrollTo(){}},
    GW_PORTS: {}, console, confirm: () => { throw new Error("kein Bestätigungsdialog im Verbindungsaufbau"); },
    setTimeout: f => { f(); return 0; },
    fetch: async (url, opts) => {
      seen.push({url, method:(opts && opts.method) || "GET"});
      const r = routes[url] || routes[url.split("?")[0]] || (Object.entries(routes).find(([k]) => url.startsWith(k)) || [])[1];
      if (typeof r === "function") return r(url, opts);
      if (r) return r;
      if (/\/app-conversations\/search\?title__contains=/.test(url)) return json({items:[]});
      throw new TypeError("unerwartet: " + url);
    },
    fmtTime: () => "18.12.2026, 10:00", errText: e => (e && (e.message || String(e))) || "Fehler",
    kiHeaderRender: () => renders.push(1)
  };
  const api = harness.settings(ctx, "SET, ohKey, ohConsentOk, ohConsentLoad, ohConsentBook, ohAnchorGet, ohAnchorSet, ohAnchorResolve, ohSandboxKey, ohSandboxState, ohSandboxCreate, ohSandboxResume, ohSandboxRebuild, ohQuotaLoad, ohQuotaBlocksNewSandbox, ohAutoConnect, ohAutoConnectRun, ohBody, ohCheckGet, get OH_AUTO(){ return OH_AUTO; }", null, ["kontingent-web.js"]);
  api.SET.aiLib = Object.assign({default_provider:"openhands", default_model:"deepseek-v4.1-flash"},
    o.consent === false ? {} : {cloud_consent:{granted:true}});
  return {api, mem, seen, els, renders};
}
const store = extra => Object.assign({"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([BOOK])}, extra || {});
const posts = seen => seen.filter(s => s.method === "POST" && s.url.endsWith("/sandboxes")).length;

(async () => {
  // Anker vorhanden, pausiert: fortsetzen, nichts anlegen, kein Dialog
  {
    let st = "PAUSED";
    const {api, mem, seen} = make({store:store(), routes:{
      "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter": json({items:[anchor("anchor-p", "sb-p")]}),
      "https://app.all-hands.dev/api/v1/sandboxes?id=sb-p": () => json({id:"sb-p", status:st}),
      "https://app.all-hands.dev/api/v1/sandboxes/sb-p/resume": () => { st = "RUNNING"; return json({id:"sb-p", status:"RUNNING"}); }}});
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "connected");
    assert.match(r.text, /fortgesetzt/);
    assert.equal(posts(seen), 0, "keine neue Sandbox");
    assert.ok(seen.some(s => s.url.endsWith("/sandboxes/sb-p/resume") && s.method === "POST"), "pausierte Sandbox wird fortgesetzt");
    assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))[REPO].sandbox_id, "sb-p", "Anker kommt vom Server, nicht neu");
  }

  // #1487: Der Zustand der Kopfzeile wird beim automatischen Wecken fortgeschrieben, nicht aus dem alten Gerätespeicher gezeigt
  {
    let st = "PAUSED";
    const w = make({store:store(), routes:{
      "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter": json({items:[anchor("anchor-h", "sb-h")]}),
      "https://app.all-hands.dev/api/v1/sandboxes?id=sb-h": () => json({id:"sb-h", status:st}),
      "https://app.all-hands.dev/api/v1/sandboxes/sb-h/resume": () => { st = "RUNNING"; return json({id:"sb-h", status:"RUNNING"}); }}});
    assert.equal(w.api.ohCheckGet(), null, "vor dem Lauf steht kein Sandbox-Zustand im Gerät");
    await w.api.ohAutoConnect({force:true});
    assert.equal(w.api.ohCheckGet().sandbox, "running", "nach dem Fortsetzen steht „running“ im Gerät");
    assert.ok(w.renders.length >= 2, "Kopfzeile wird beim Wecken und nach dem Fortsetzen neu gezeichnet");
  }

  // Anker vorhanden, läuft: nichts tun
  {
    const {api, seen} = make({store:store(), routes:{
      "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter": json({items:[anchor("anchor-r", "sb-r")]}),
      "https://app.all-hands.dev/api/v1/sandboxes?id=sb-r": json({id:"sb-r", status:"RUNNING"})}});
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "connected");
    assert.match(r.text, /läuft/);
    assert.equal(posts(seen), 0);
    assert.equal(seen.some(s => s.url.endsWith("/resume")), false, "laufende Sandbox wird nicht angefasst");
  }

  // #1677: Kein Anker – es wird nichts angelegt, der Hinweis nennt den Knopf
  {
    const {api, seen, els} = make({store:store(), routes:{}});
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "none", "ohne Sandbox wird nichts angelegt");
    assert.match(r.text, /Keine Sandbox für diese Bibliothek/);
    assert.match(r.text, /Sandbox anlegen/, "der Hinweis nennt den Knopf");
    assert.match(r.text, /Kosten/, "der Hinweis nennt die Kosten");
    assert.equal(posts(seen), 0, "kein Anlegen beim Öffnen");
    assert.equal(api.ohCheckGet().sandbox, "none", "die Kopfzeile erfährt „keine Sandbox“");
    assert.match(api.ohBody(), /Keine Sandbox – anlegen\?/, "der KI-Abschnitt zeigt den Hinweis");
    assert.match(api.ohBody(), /data-act="set-oh-sandbox-new"/, "der vorhandene Knopf steht daneben");
    void els;
  }

  // Zehn Anmeldungen mit vorhandenem Anker: eine Sandbox, zehnmal kein Anlegen
  {
    const {api, seen} = make({store:store(), routes:{
      "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter": json({items:[anchor("anchor-r", "sb-r")]}),
      "https://app.all-hands.dev/api/v1/sandboxes?id=sb-r": json({id:"sb-r", status:"RUNNING"})}});
    for (let i = 0; i < 10; i++) await api.ohAutoConnect({force:true});
    assert.equal(posts(seen), 0, "zehn Anmeldungen ergeben keine zweite Sandbox");
  }

  // Zweites Gerät ohne lokalen Anker: Suche findet ihn, nichts wird angelegt
  {
    let st = "PAUSED";
    const {api, mem, seen} = make({store:store(), routes:{
      "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter": json({items:[anchor("anchor-d", "sb-d")]}),
      "https://app.all-hands.dev/api/v1/sandboxes?id=sb-d": () => json({id:"sb-d", status:st}),
      "https://app.all-hands.dev/api/v1/sandboxes/sb-d/resume": () => { st = "RUNNING"; return json({id:"sb-d", status:"RUNNING"}); }}});
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "connected");
    assert.equal(posts(seen), 0, "zweites Gerät legt nichts an");
    assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))[REPO].sandbox_id, "sb-d");
  }

  // Kontingent erschöpft: nichts anlegen, klar sagen
  {
    const {api, seen} = make({store:store(), routes:{
      "https://app.all-hands.dev/api/quota/status": json({remaining:0, daily_limit:20})}});
    await api.ohQuotaLoad();
    assert.equal(api.ohQuotaBlocksNewSandbox(), true);
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "quota");
    assert.match(r.text, /Kontingent erschöpft/);
    assert.match(r.text, /nichts Neues angelegt/);
    assert.equal(posts(seen), 0);
  }

  // #1677: Sandbox verschwunden – nichts neu aufbauen, der verwaiste Anker fällt weg
  {
    const {api, seen, mem} = make({store:store(), routes:{
      "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter": json({items:[anchor("anchor-m", "sb-m")]}),
      "https://app.all-hands.dev/api/v1/sandboxes/sb-m": json({}, 404)}});
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "none");
    assert.match(r.text, /nicht mehr vorhanden/);
    assert.match(r.text, /Sandbox anlegen/);
    assert.equal(posts(seen), 0, "kein stiller Neuaufbau");
    assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor") || "{}")[REPO], undefined, "der verwaiste Anker fällt weg, damit der Knopf anlegt");
  }
  // Sandbox verschwunden und Kontingent erschöpft: nichts anlegen, klar sagen
  {
    const {api, seen} = make({store:store(), routes:{
      "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter": json({items:[anchor("anchor-m", "sb-m")]}),
      "https://app.all-hands.dev/api/v1/sandboxes/sb-m": json({}, 404),
      "https://app.all-hands.dev/api/quota/status": json({remaining:0, daily_limit:20})}});
    await api.ohQuotaLoad();
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "quota");
    assert.equal(posts(seen), 0);
  }

  // Zwei Anker: nichts anlegen, im KI-Bereich nennen
  {
    const {api, seen} = make({store:store(), routes:{
      "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter": json({items:[anchor("anchor-1", "sb-1"), anchor("anchor-2", "sb-2")]}),
      "https://app.all-hands.dev/api/v1/sandboxes/sb-1": json({id:"sb-1", status:"RUNNING"}),
      "https://app.all-hands.dev/api/v1/sandboxes/sb-2": json({id:"sb-2", status:"RUNNING"})}});
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "conflict");
    assert.match(r.text, /nichts angelegt/);
    assert.equal(posts(seen), 0);
  }

  // Fehlschlag blockiert nicht: kein Wurf, der Stand steht im KI-Bereich
  {
    const {api} = make({store:store(), routes:{
      "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter": json({}, 500)}});
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "error");
    assert.match(r.text, /HTTP 500/);
    assert.match(r.text, /Bibliothek bleibt nutzbar/);
  }

  // Ohne Zustimmung wird nichts angelegt und nichts gefragt
  {
    const {api, seen} = make({store:{"gw.ki.openhands":KEY}, consent:false});
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "off");
    assert.match(r.text, /Zustimmung/);
    assert.equal(posts(seen), 0);
  }

  // Der Stand steht im KI-Bereich, nicht als Meldung über der Bibliothek
  {
    const {api} = make({store:store(), routes:{
      "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter": json({items:[anchor("anchor-r", "sb-r")]}),
      "https://app.all-hands.dev/api/v1/sandboxes?id=sb-r": json({id:"sb-r", status:"RUNNING"})}});
    await api.ohAutoConnect();
    assert.match(api.ohBody(), /id="setohauto" role="status"/);
    assert.match(api.ohBody(), /Verbunden: Sandbox läuft\./);
  }

  // Anschluss an die Oberfläche: der Start ruft die Verbindung selbst
  {
    const boot = harness.read("boot-web.js");
    assert.match(boot, /ohAutoConnect\(\)/, "die Oberfläche verbindet sich nach dem Aufbau selbst");
  }

  console.log("auto-verbinden.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
