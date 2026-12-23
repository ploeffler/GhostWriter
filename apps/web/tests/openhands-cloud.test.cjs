// OpenHands Cloud in der Gruppe KI (#1126, Q212): Schlüssel im Browser, Verbindungstest, Auftrag starten, Verlauf ansehen.
// Ohne Netz: alle Antworten nachgestellt. Aufruf: node apps/web/tests/openhands-cloud.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const KEY = "oh-test-geheim-987654";

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), seen = [], els = o.elements || {};
  const ctx = {
    S: o.S || {}, SET: o.SET || {aiLib:{default_provider:"openhands", default_model:"deepseek-v4.1-flash", cloud_consent:{granted:true, granted_at:"2026-12-15T10:00:00Z", granted_by:"peter"}}},
    store: {get: k => (mem.has(k) ? mem.get(k) : null), set: (k, v) => mem.set(k, String(v))}, $: id => ({value:(o.inputs || {})[id] || ""}),
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    document: {addEventListener(){}, getElementById: id => els[id] || null}, window: {scrollTo(){}},
    GW_PORTS: {}, console, confirm: o.confirm || (() => true), navigator: o.navigator, setTimeout: (f) => { f(); return 0; },
    fetch: async (url, opts) => { seen.push({url, opts}); const r = (o.routes || {})[url];
      if (!r && /\/app-conversations\/search\?title__contains=Anker/.test(url)) return json({items:[]});
      if (!r) throw new TypeError("unerwartet: " + url); return r; },
    fmtTime: ms => "12.12.2026, 03:00"
  };
  harness.settings(ctx, "SET, ohKey, ohKeyWrite, ohConv, ohConvWrite, ohBooks, ohBookGet, ohBookSet, ohBookDel, ohBookFor, ohSessionConv, ohRunning, ohSend, ohSessions, ohForget, ohConsentOk, ohConsentLoad, ohConsentBook, ohConsentLib, ohConsentWhy, ohBookOptOut, libCloudConsentCard, ohTest, ohBookCheck, ohCheckGet, ohCheckWrite, ohAnchorGet, ohAnchorSet, ohAnchorFind, ohAnchorResolve, ohSandboxKey, ohSandboxLabel, ohSandboxGet, ohSandboxResume, ohSandboxState, ohSandboxSessionList, ohSandboxCreate, ohSandboxPause, ohSandboxDelete, ohSandboxRebuild, ohStart, ohStatus, ohBody, ohWatchCard, ohWaitStart, ohPendingGet, ohPendingSet, ohPendingClear, ohQuotaBlocksNewSandbox, ohQuotaBlocksStart, kiStatus, kiBody, ohHistory, ohCostText, ohCreditText, ohCreditsLoad, ohProfileGet, ohProfileSet, ohQuotaLoad, ohQuotaText, ohQuotaRemaining, ohQuotaBlocked, ohQuotaShow, OH_BASE, OH_LAST, get OH_CREDITS(){ return OH_CREDITS; }, get OH_QUOTA(){ return OH_QUOTA; }", null, ["kontingent-web.js"]);
  ctx.api.SET.aiLib = Object.assign({}, (o.SET && o.SET.aiLib) || {default_provider:"openhands", default_model:"deepseek-v4.1-flash", cloud_consent:{granted:true}});
  return {ctx, api: ctx.api, mem, seen};
}
const quotaEl = () => { const cls = new Set(); return {textContent:"", title:"", hidden:true, classList:{toggle:(n, on) => { if (on) cls.add(n); else cls.delete(n); }, contains:n => cls.has(n)}}; };
const json = (body, status) => ({status: status || 200, ok: (status || 200) < 400, json: async () => body});
const seq = (...a) => { let n = 0; return {status:200, ok:true, json: async () => a[Math.min(n++, a.length - 1)]}; };

(async () => {
  // Schlüssel liegt im Browserspeicher und erscheint nie im HTML
  let {api, mem, seen} = make();
  assert.equal(api.ohKey(), "");
  api.ohKeyWrite(KEY);
  assert.equal(api.ohKey(), KEY);
  assert.equal(mem.get("gw.ki.openhands"), KEY);
  const html = api.ohBody();
  assert.equal(html.includes(KEY), false, "gespeicherter Schlüssel darf nie im HTML stehen");
  assert.match(html, /OpenHands \(Cloud\)/);
  assert.match(html, /type="password" id="oh-key"/);
  assert.doesNotMatch(html, /Sitzung beobachten/, "die Beobachtung steht in Für Fachleute");
  assert.match(api.ohWatchCard(), /noch keine Sitzung|Noch keine Sitzung/);
  assert.equal(html.includes('data-act="set-oh-start"'), false, "ohne Buch kein Startknopf");
  api.ohKeyWrite("");
  assert.equal(api.ohKey(), "");

  // Verbindungstest: Konto und Guthaben-Hinweis, Ablehnung erklärt, Schlüssel nie in der Meldung
  ({api} = make({store:{"gw.ki.openhands":KEY}, routes:{"https://app.all-hands.dev/api/v1/users/me": json({email:"peter@example.org"})}}));
  let msg = await api.ohTest();
  assert.match(msg, /Verbindung in Ordnung: peter@example\.org/);
  assert.match(msg, /Guthaben/);
  assert.equal(msg.includes(KEY), false);
  ({api} = make({store:{"gw.ki.openhands":KEY}, routes:{"https://app.all-hands.dev/api/v1/users/me": json({}, 401)}}));
  msg = await api.ohTest();
  assert.match(msg, /abgelehnt \(HTTP 401\)/);
  assert.equal(msg.includes(KEY), false);
  ({api} = make({store:{"gw.ki.openhands":KEY}, routes:{}}));
  assert.match(await api.ohTest(), /Keine Verbindung|unerwartet/);
  ({api} = make());
  assert.match(await api.ohTest(), /Kein OpenHands-Schlüssel gespeichert/);

  // Ohne Zustimmung startet nichts; ohne Buch ebenso wenig
  const S = {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a"}};
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY}, SET:{aiLib:{default_provider:"openhands", default_model:"deepseek-v4.1-flash"}}, routes:{}}));
  await assert.rejects(() => api.ohStart("Prüfe die Gliederung"), e => /Ohne Zustimmung/.test(e.message));
  assert.equal(seen.length, 0, "ohne Zustimmung kein Netzaufruf");
  ({api} = make({S:{owner:"ploeffler", repo:"GhostWriter"}, store:{"gw.ki.openhands":KEY}}));
  await assert.rejects(() => api.ohStart("x"), e => /geöffnetes Buch/.test(e.message));

  // Keine Zustimmung der Bibliothek, kein Ersatz auf dem Gerät (#1384)
  ({api} = make({S, store:{"gw.ki.openhands":KEY}, SET:{aiLib:{default_provider:"openhands", default_model:"deepseek-v4.1-flash"}}}));
  assert.equal(api.ohConsentOk(), false);
  assert.match(api.ohConsentWhy(), /noch nicht erlaubt/);
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])}, SET:{aiLib:{default_provider:"openhands", default_model:"deepseek-v4.1-flash"}}}));
  assert.equal(api.ohConsentOk(), false, "alte Gerätezustimmung zählt nicht mehr");
  assert.equal(api.ohConsentBook(), "ploeffler/GhostWriter#buch/a");

  // Bibliothekszustimmung (#1301): gilt für alle Bücher, Buch kann nur widersprechen
  ({api} = make({S, SET:{aiLib:{cloud_consent:{granted:true, granted_at:"2026-12-15T10:00:00Z", granted_by:"peter"}}}}));
  assert.equal(api.ohConsentOk(), true, "Bibliothekszustimmung gilt ohne Gerätezustimmung");
  assert.equal(api.ohConsentWhy(), "");
  assert.match(api.libCloudConsentCard(), /Zustimmung zur Cloud-Übertragung/);
  assert.match(api.libCloudConsentCard(), /erteilt am 2026-12-15T10:00:00Z von peter/);
  ({api} = make({S:{...S, cfg:{cloud_consent:false}}, SET:{aiLib:{cloud_consent:{granted:true}}}}));
  assert.equal(api.ohConsentOk(), false, "Buch-Opt-out ist strenger als die Bibliothek");
  assert.match(api.ohConsentWhy(), /Dieses Buch widerspricht/);
  assert.equal(api.ohBookOptOut(), true);
  ({api} = make({S, SET:{aiLib:{cloud_consent:{granted:false, revoked_at:"2026-12-15T11:00:00Z", revoked_by:"peter"}}}, store:{"gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])}}));
  assert.equal(api.ohConsentOk(), false, "Widerruf der Bibliothek schlägt die Gerätezustimmung");
  assert.match(api.ohConsentWhy(), /widerrufen/);

  // Start: POST mit Auftrag, Repository und Branch; Kennung kommt über die start-task
  const routes = {
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-1"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-1": json([{status:"READY", app_conversation_id:"conv-42"}])
  };
  ({api, seen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])}, routes}));
  const id = await api.ohStart("Prüfe die Gliederung");
  assert.equal(id, "conv-42");
  const post = seen.find(s => s.opts && s.opts.method === "POST");
  assert.equal(post.url, "https://app.all-hands.dev/api/v1/app-conversations");
  assert.equal(post.opts.headers.Authorization, "Bearer " + KEY);
  const sent = JSON.parse(post.opts.body);
  assert.deepEqual(sent, {title:"ploeffler/GhostWriter", initial_message:{content:[{type:"text", text:"Prüfe die Gliederung"}]}, selected_repository:"ploeffler/GhostWriter", selected_branch:"buch/a", llm_model:"openhands/deepseek-v4.1-flash"});
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.conv")).id, "conv-42", "Kennung wird gemerkt");
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.conv")).profile, "openhands/deepseek-v4.1-flash", "Modell wird je Sitzung gemerkt");
  assert.equal(mem.get("gw.ki.openhands.profile"), "openhands/deepseek-v4.1-flash");

  // Anbieterschlüssel aus gw.ki.keys bleibt ungenutzt: kein secrets, kein Wert im Aufruf
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"]), "gw.ki.keys":JSON.stringify({openai:"PROVIDER-GEHEIM"})}, routes}));
  await api.ohStart("Ohne Anbieterschlüssel");
  const noSecret = seen.find(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")).opts.body;
  assert.equal(JSON.parse(noSecret).secrets, undefined, "keine secrets beim Start");
  assert.equal(noSecret.includes("PROVIDER-GEHEIM"), false, "Anbieterschlüssel darf nicht im Aufruf stehen");

  // Start-task mit Fehler: klare Meldung, keine Sitzung gemerkt
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])},
    routes:{"https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-2"}),
            "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-2": json([{status:"ERROR"}])}}));
  await assert.rejects(() => api.ohStart("x"), e => /nicht starten \(ERROR\)/.test(e.message));
  assert.equal(mem.get("gw.ki.openhands.conv") || "", "");
  assert.equal(api.ohPendingGet("ploeffler/GhostWriter"), null, "auch der erste Startfehler hinterlässt kein Pending");

  // Beobachten: Status, Verlauf in richtiger Reihenfolge, Transparenzzeilen, Kosten und Verweis auf die Oberfläche
  const convStore = {"gw.ki.openhands":KEY, "gw.ki.openhands.conv":JSON.stringify({id:"conv-42", book:"ploeffler/GhostWriter#buch/a", at:1, profile:"openhands_deepseek-v4-flash"})};
  ({api} = make({S, store:convStore, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations?ids=conv-42": json([{execution_status:"running", conversation_ui_url:"https://app.all-hands.dev/conversations/conv-42",
      metrics:{accumulated_cost:0.0012, accumulated_token_usage:3456}}]),
    "https://app.all-hands.dev/api/v1/conversation/conv-42/events/search?limit=50&sort_order=TIMESTAMP_DESC": json({items:[
      {id:"e4", kind:"MessageEvent", source:"agent", llm_message:{content:[{text:"Die Gliederung hat 12 Kapitel."}]}},
      {id:"e3", kind:"ObservationEvent", source:"agent", observation:{content:[{text:"GEHEIMER ROHINHALT"}]}},
      {id:"e2", kind:"ActionEvent", source:"agent", tool_name:"bash", action:{command:"cat GEHEIM"}},
      {id:"e1", kind:"MessageEvent", source:"user", llm_message:{content:[{text:"Prüfe die Gliederung"}]}},
      {id:"e1", kind:"MessageEvent", source:"user", llm_message:{content:[{text:"Prüfe die Gliederung"}]}}]})}}));
  const st = await api.ohStatus();
  assert.equal(st.text, "running");
  assert.equal(st.ui_url, "https://app.all-hands.dev/conversations/conv-42");
  assert.equal(st.profile, "openhands_deepseek-v4-flash");
  assert.equal(st.cost, "Kosten bisher: 0,0012 USD · 3456 Tokens");
  assert.equal(st.tokens, 3456);
  assert.equal(JSON.stringify(st.messages.map(m => (m.from ? m.from + ": " : "·: ") + m.text)),
    JSON.stringify(["du: Prüfe die Gliederung", "·: Agent führt einen Befehl aus …", "·: Ergebnis liegt vor.", "Agent: Die Gliederung hat 12 Kapitel."]));
  assert.equal(st.messages.length, 4, "doppelte Ereignis-ID wird nicht zweimal gezeigt");
  assert.equal(JSON.stringify(st.messages).includes("GEHEIM"), false, "keine Rohdaten aus Action/Observation");
  api.OH_LAST.text = st.text; api.OH_LAST.messages = st.messages; api.OH_LAST.ui_url = st.ui_url; api.OH_LAST.cost = st.cost;
  const body = api.ohBody();
  assert.match(body, /data-act="set-oh-start"/, "mit Buch gibt es den Startknopf");
  const watch = api.ohWatchCard();
  assert.match(watch, /Sitzung öffnen/);
  assert.match(watch, /href="https:\/\/app\.all-hands\.dev\/conversations\/conv-42"/);
  assert.match(watch, /Kosten dieser Sitzung/);
  assert.match(watch, /Guthaben/);
  assert.match(watch, /Modell openhands_deepseek-v4-flash/);
  assert.equal(watch.includes(KEY), false);

  // Fehler beim Beobachten: erklärt, ohne Absturz
  ({api} = make({S, store:convStore, routes:{"https://app.all-hands.dev/api/v1/app-conversations?ids=conv-42": json({}, 500)}}));
  const bad = await api.ohStatus();
  assert.equal(bad.state, "err");
  assert.match(bad.text, /HTTP 500/);

  // Ohne gemerkte Sitzung: nichts zu beobachten
  ({api} = make({S}));
  assert.equal((await api.ohStatus()).messages.length, 0);

  // Sitzung nutzt den Anker des Buchs: eigener Ordner, kein zweiter Klon
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"]),
    "gw.ki.openhands.anchor":JSON.stringify({"ploeffler/GhostWriter":{conversation_id:"anchor-1", sandbox_id:"sb-7", at:1}})}, routes:{
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-7": json([{id:"sb-7", status:"RUNNING"}]),
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-r"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-r": json([{status:"READY", app_conversation_id:"conv-r", sandbox_id:"sb-7"}])}}));
  assert.equal(await api.ohStart("Prüfe"), "conv-r");
  const rpost = seen.find(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations"));
  const rbody = JSON.parse(rpost.opts.body);
  assert.equal(rbody.source_conversation_id, "anchor-1");
  assert.equal(rbody.sandbox_workspace, "same", "geteilter Ordner der Bibliothek, kein Ordnerberg (#1509 F2 A)");
  assert.equal(rbody.sandbox_id, undefined, "kein direkter sandbox_id-Start");

  // Erste Sitzung: Anker mit conversation_id und sandbox_id merken
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-s"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-s": json([{status:"READY", app_conversation_id:"conv-s", sandbox_id:"sb-8"}])}}));
  await api.ohStart("x");
  const anchor = JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"];
  assert.equal(anchor.conversation_id, "conv-s");
  assert.equal(anchor.sandbox_id, "sb-8");

  // Verbindungscheck mit Anker: Zustand lesen, pausierte Sandbox nur anzeigen, nichts anlegen
  const checkRoutes = {
    "https://app.all-hands.dev/api/v1/users/me": json({email:"peter@example.org"}),
    "https://app.all-hands.dev/api/v1/sandboxes/search?limit=50": json({items:[{status:"RUNNING"},{status:"PAUSED"}]}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-7": json([{id:"sb-7", status:"PAUSED", created_at:"2026-12-13T10:00:00Z"}])
  };
  let res;
  ({api, seen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"]),
    "gw.ki.openhands.anchor":JSON.stringify({"ploeffler/GhostWriter":{conversation_id:"anchor-1", sandbox_id:"sb-7", at:1}})}, routes:checkRoutes}));
  res = await api.ohBookCheck({force:true});
  assert.equal(res.state, "ok");
  assert.match(res.text, /Verbindung ok: peter@example\.org/);
  assert.match(res.text, /2 Sandboxes \(1 laufen, 1 pausiert\)/);
  assert.match(res.text, /Sandbox der Bibliothek: schläft \(wird beim Verbinden fortgesetzt\)/, "dasselbe Zustandswort wie in der Kopfzeile (#1487), ohne Buch-Voraussetzung (#1750)");
  assert.equal(seen.some(s => s.url.endsWith("/sandboxes/sb-7/resume")), false, "der Check setzt nichts fort");
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")), false, "der Check legt keine Sitzung an");
  assert.equal(seen.some(s => s.opts && s.opts.method === "DELETE"), false, "der Check löscht nichts");
  assert.match(api.ohBody(), /data-act="set-oh-sandbox-del"/, "vorhandene Sandbox lässt sich verwerfen");
  assert.match(api.ohBody(), /data-act="set-oh-sandbox-reinit"/, "Neu initialisieren steht bei vorhandener Sandbox bereit");
  assert.equal(api.ohBody().includes('data-act="set-oh-sandbox-rebuild"'), false, "der alte Knopf „Neu aufbauen“ ist ersetzt");
  const calls = seen.length;
  res = await api.ohBookCheck();
  assert.equal(res.state, "ok");
  assert.equal(seen.length, calls, "innerhalb von 60 Sekunden wird nicht erneut geprüft");
  res = await api.ohBookCheck({force:true});
  assert.ok(seen.length > calls, "erzwungene Prüfung liest den Zustand erneut");

  // Anker, dessen Sitzung es nicht mehr gibt: Anker verfällt, keine Sandbox
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"]),
    "gw.ki.openhands.anchor":JSON.stringify({"ploeffler/GhostWriter":{conversation_id:"anchor-x", sandbox_id:"sb-x", at:1}})}, routes:{
    "https://app.all-hands.dev/api/v1/users/me": json({email:"peter@example.org"}),
    "https://app.all-hands.dev/api/v1/sandboxes/search?limit=50": json({items:[]}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-x": json({}, 404)}}));
  res = await api.ohBookCheck({force:true});
  assert.match(res.text, /Sandbox nicht mehr vorhanden/);
  assert.ok(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"], "ein einzelner 404 entfernt den Anker nicht");

  // Sitzung aufgeräumt, Sandbox lebt: der Anker bleibt (#1183)
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"]),
    "gw.ki.openhands.anchor":JSON.stringify({"ploeffler/GhostWriter":{conversation_id:"anchor-y", sandbox_id:"sb-y", at:1}})}, routes:{
    "https://app.all-hands.dev/api/v1/users/me": json({email:"peter@example.org"}),
    "https://app.all-hands.dev/api/v1/sandboxes/search?limit=50": json({items:[{status:"RUNNING"}]}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-y": json([{id:"sb-y", status:"RUNNING", created_at:"2026-12-13T09:00:00Z"}])}}));
  res = await api.ohBookCheck({force:true});
  assert.equal(res.state, "ok");
  assert.match(res.text, /Sandbox der Bibliothek: läuft/);
  assert.ok(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"], "Anker bleibt bei lebender Sandbox erhalten");

  // Ohne Anker: nichts anlegen, nur melden
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])}, routes:{
    "https://app.all-hands.dev/api/v1/users/me": json({email:"peter@example.org"}),
    "https://app.all-hands.dev/api/v1/sandboxes/search?limit=50": json({items:[]})}}));
  res = await api.ohBookCheck({force:true});
  assert.match(res.text, /keine Sandbox für diese Bibliothek/);
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST"), false, "ohne Anker wird nichts angelegt");
  assert.match(api.ohBody(), /data-act="set-oh-sandbox-new"/, "ohne Sandbox gibt es den Anlegen-Knopf");

  // Sandbox anlegen: leer anlegen, dann Anker-Sitzung mit sandbox_id starten
  ({api, mem, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])}, routes:{
    "https://app.all-hands.dev/api/v1/sandboxes": json({id:"sb-9"}),
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-a"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-a": json([{status:"READY", app_conversation_id:"conv-a", sandbox_id:"sb-9"}])}}));
  const created = await api.ohSandboxCreate();
  assert.equal(created.sandbox_id, "sb-9");
  const apost = seen.find(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations"));
  const abody = JSON.parse(apost.opts.body);
  assert.equal(abody.sandbox_id, "sb-9");
  assert.equal(abody.title, "Anker: ploeffler/GhostWriter");
  assert.equal(abody.initial_message.run, false);
  assert.equal("selected_branch" in abody, false, "Anker hängt nicht am Branch des offenen Buchs");
  const anchor2 = JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"];
  assert.equal(anchor2.conversation_id, "conv-a");
  assert.equal(anchor2.sandbox_id, "sb-9");

  // Ohne Zustimmung: nur Konto und Sandbox-Liste, keine Sandbox mit dem Buch-Repo
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY}, SET:{aiLib:{default_provider:"openhands", default_model:"deepseek-v4.1-flash"}}, routes:{
    "https://app.all-hands.dev/api/v1/users/me": json({email:"peter@example.org"}),
    "https://app.all-hands.dev/api/v1/sandboxes/search?limit=50": json({items:[]})}}));
  res = await api.ohBookCheck({force:true});
  assert.equal(res.state, "ok");
  assert.match(res.text, /Zustimmung der Bibliothek fehlt/);
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST"), false, "ohne Zustimmung keine Sandbox");

  // Ohne Schlüssel: kein Netzaufruf
  ({api, seen} = make({S, routes:{}}));
  res = await api.ohBookCheck({force:true});
  assert.equal(res.state, "none");
  assert.equal(seen.length, 0);

  // Fehler beim Check: erklärt, ohne Absturz
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])}, routes:{"https://app.all-hands.dev/api/v1/users/me": json({}, 500)}}));
  res = await api.ohBookCheck({force:true});
  assert.equal(res.state, "err");
  assert.match(res.text, /HTTP 500/);

  // Ein neuer Schlüssel verwirft den alten Prüfstand; die Ansicht zeigt Sandbox und Check
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.check":JSON.stringify({state:"ok", at:Date.now(), book:"x"})}}));
  api.ohKeyWrite(KEY);
  assert.equal(mem.get("gw.ki.openhands.check"), "");
  const checkUi = api.ohBody();
  assert.match(checkUi, /Sandbox und Verbindungscheck/);
  assert.match(checkUi, /data-act="set-oh-check"/);
  assert.equal(checkUi.includes('data-act="set-oh-sandbox-del"'), false, "ohne Buch-Sandbox kein Verwerfen-Knopf");
  assert.match(harness.read("../shared/s07-laden.js"), /typeof ohBookCheck === "function"/, "Buch öffnen stößt den Check an");

  // Bibliothek-Ebene: eine Sandbox für alle Bücher, auch über Serien hinweg
  const Sser = {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a", series:"ser-x"}, lib:{series:[{id:"ser-x", title:"Testserie"}]}};
  ({api} = make({S:Sser, store:{"gw.ki.openhands":KEY}}));
  assert.equal(api.ohSandboxKey(), "ploeffler/GhostWriter");
  assert.match(api.ohSandboxLabel(), /Bibliothek/);
  const Sbuch = {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/b", series:"ser-y"}, lib:{series:[{id:"ser-y", title:"Andere"}]}};
  ({api} = make({S:Sbuch, store:{"gw.ki.openhands":KEY}}));
  assert.equal(api.ohSandboxKey(), "ploeffler/GhostWriter", "auch andere Serien teilen die Bibliothek-Sandbox");

  // Sitzung je Buch: ein Auftrag geht in die vorhandene Sitzung, kein zweiter Start (#1186)
  const bookKey = "ploeffler/GhostWriter#buch/a";
  const bookStore = {[bookKey]:{conversation_id:"conv-b1", sandbox_id:"sb-1", at:1}};
  let bseen;
  ({api, seen:bseen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([bookKey]), "gw.ki.openhands.book":JSON.stringify(bookStore)}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations?ids=conv-b1": json([{sandbox_status:"RUNNING", sandbox_id:"sb-1", execution_status:"idle"}]),
    "https://app.all-hands.dev/api/v1/app-conversations/conv-b1/send-message": json({success:true, sandbox_status:"RUNNING", message:null})}}));
  assert.equal(await api.ohStart("Prüfe die Gliederung"), "conv-b1");
  const smsg = bseen.find(s => s.url.endsWith("/send-message"));
  assert.equal(smsg.opts.method, "POST");
  assert.deepEqual(JSON.parse(smsg.opts.body), {role:"user", content:[{type:"text", text:"Prüfe die Gliederung"}], run:true});
  assert.equal(bseen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")), false, "kein zweiter Auftrag");
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.book"))[bookKey].conversation_id, "conv-b1");

  // Ein Auftrag je Buch: laufende Sitzung wird gemeldet, nicht heimlich ein zweiter Auftrag gestartet
  ({api, seen:bseen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([bookKey]), "gw.ki.openhands.book":JSON.stringify({[bookKey]:{conversation_id:"conv-b2", sandbox_id:"sb-2", at:1}})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations?ids=conv-b2": json([{sandbox_status:"RUNNING", execution_status:"running"}])}}));
  await assert.rejects(() => api.ohStart("x"), e => /läuft noch eine Sitzung/.test(e.message) && e.running === true);
  assert.equal(bseen.some(s => s.url.endsWith("/send-message")), false);
  // „Neue Sitzung“ startet bewusst eine zweite und merkt sie für das Buch
  ({api, seen:bseen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([bookKey]), "gw.ki.openhands.book":JSON.stringify({[bookKey]:{conversation_id:"conv-b2", sandbox_id:"sb-2", at:1}})}, routes:{
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-2": json([{id:"sb-2", status:"RUNNING"}]),
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-n"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-n": json([{status:"READY", app_conversation_id:"conv-n", sandbox_id:"sb-2"}])}}));
  assert.equal(await api.ohStart("x", {newSession:true}), "conv-n");
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.book"))[bookKey].conversation_id, "conv-n");
  // Höchstens fünf laufende Sitzungen: die sechste wird nicht gestartet
  const anchorLimit = {conversation_id:"conv-anchor", sandbox_id:"sb-2", at:1};
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([bookKey]), "gw.ki.openhands.book":JSON.stringify({[bookKey]:{conversation_id:"conv-b2", sandbox_id:"sb-2", at:1}}), "gw.ki.openhands.anchor":JSON.stringify({"ploeffler/GhostWriter":anchorLimit})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations/search?sandbox_id__eq=sb-2&limit=50": json({items:Array.from({length:5}, (_, i) => ({id:"conv-r" + i, sandbox_id:"sb-2", execution_status:"running"}))})}}));
  await assert.rejects(() => api.ohStart("x", {newSession:true}), e => /fünf Sitzungen/.test(e.message));

  // Pausierte Sandbox wird vor dem Senden fortgesetzt
  ({api, seen:bseen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([bookKey]), "gw.ki.openhands.book":JSON.stringify({[bookKey]:{conversation_id:"conv-b3", sandbox_id:"sb-3", at:1}})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations?ids=conv-b3": seq([{sandbox_status:"PAUSED", sandbox_id:"sb-3", execution_status:"idle"}], [{sandbox_status:"RUNNING", sandbox_id:"sb-3", execution_status:"idle"}]),
    "https://app.all-hands.dev/api/v1/sandboxes/sb-3/resume": json({success:true}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-3": json([{id:"sb-3", status:"RUNNING"}]),
    "https://app.all-hands.dev/api/v1/app-conversations/conv-b3/send-message": json({success:true})}}));
  assert.equal(await api.ohStart("Weiter"), "conv-b3");
  assert.ok(bseen.findIndex(s => s.url.endsWith("/sandboxes/sb-3/resume")) < bseen.findIndex(s => s.url.endsWith("/send-message")), "erst fortsetzen, dann senden");

  // Sende-Fehler werden verständlich, ohne den Schlüssel zu zeigen
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([bookKey]), "gw.ki.openhands.book":JSON.stringify({[bookKey]:{conversation_id:"conv-b4", sandbox_id:"sb-4", at:1}})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations?ids=conv-b4": json([{sandbox_status:"RUNNING", execution_status:"idle"}]),
    "https://app.all-hands.dev/api/v1/app-conversations/conv-b4/send-message": json({}, 409)}}));
  await assert.rejects(() => api.ohStart("x"), e => /Sandbox läuft nicht oder der Agent nimmt den Auftrag nicht an/.test(e.message) && /HTTP 409/.test(e.message) && !e.message.includes(KEY));

  // Panel folgt dem Buch: fremde letzte Sitzung wird als solche beschriftet
  ({api} = make({S:Sbuch, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.book":JSON.stringify(bookStore), "gw.ki.openhands.conv":JSON.stringify({id:"conv-b1", book:bookKey, at:1})}}));
  assert.equal(api.ohSessionConv().own, false);
  let form = api.ohBody();
  assert.match(form, /id="oh-new"/);
  assert.match(form, /Sitzungen und Ordner dieser Bibliothek/);
  let panel = api.ohWatchCard();
  assert.match(panel, /Letzte Sitzung \(nicht zum offenen Buch\)/);
  ({api} = make({S:Sbuch, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.book":JSON.stringify({"ploeffler/GhostWriter#buch/b":{conversation_id:"conv-b9", sandbox_id:"sb-9", at:1}})}}));
  assert.equal(api.ohSessionConv().own, true);
  form = api.ohBody();
  assert.match(form, /Auftrag senden/);
  panel = api.ohWatchCard();
  assert.match(panel, /Sitzung zum offenen Buch/);

  // #1502: Eine Figuren-Konversation ist keine Buchsitzung; weder eigener Eintrag noch „zuletzt gestartet“
  const figStore = {"gw.ki.openhands.figure":JSON.stringify({[bookKey + "#figur/gisela"]:{conversation_id:"conv-fig", sandbox_id:"sb-1", at:2, name:"Gisela"}})};
  ({api} = make({S, store:Object.assign({}, figStore, {"gw.ki.openhands":KEY, "gw.ki.openhands.conv":JSON.stringify({id:"conv-fig", book:bookKey, at:2})})}));
  assert.equal(api.ohSessionConv(), null, "Figuren-Konversation ist kein Rückfall für den Buchchat");
  ({api} = make({S, store:Object.assign({}, figStore, {"gw.ki.openhands":KEY, "gw.ki.openhands.book":JSON.stringify({[bookKey]:{conversation_id:"conv-fig", sandbox_id:"sb-1", at:2}})})}));
  assert.equal(api.ohSessionConv(), null, "auch ein alter Buch-Eintrag auf eine Figuren-Konversation zählt nicht");
  ({api} = make({S, store:Object.assign({}, figStore, {"gw.ki.openhands":KEY, "gw.ki.openhands.conv":JSON.stringify({id:"conv-fig", book:bookKey, at:2}), "gw.ki.openhands.book":JSON.stringify({[bookKey]:{conversation_id:"conv-b7", sandbox_id:"sb-1", at:1}})})}));
  assert.equal(api.ohSessionConv().id, "conv-b7", "die echte Buchsitzung bleibt");
  // Eine Figuren-Konversation eines anderen Buchs blockiert die eigene Sitzung nicht
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.conv":JSON.stringify({id:"conv-b8", book:bookKey, at:1}), "gw.ki.openhands.figure":JSON.stringify({"ploeffler/GhostWriter#buch/x#figur/anna":{conversation_id:"conv-b8"}})}}));
  assert.equal(api.ohSessionConv().id, "conv-b8");

  // Sitzungen der Bibliothek listen (nur die gemeinsame Sandbox) und einzeln verwerfen
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.anchor":JSON.stringify({"ploeffler/GhostWriter":{conversation_id:"anchor-1", sandbox_id:"sb-9", at:1}}),
    "gw.ki.openhands.book":JSON.stringify({[bookKey]:{conversation_id:"conv-b1", sandbox_id:"sb-9", at:1}}), "gw.ki.openhands.conv":JSON.stringify({id:"conv-b1", book:bookKey, at:1})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations/search?sandbox_id__eq=sb-9&limit=50": json({items:[
      {id:"conv-b1", sandbox_id:"sb-9", execution_status:"idle", created_at:"2026-12-13T10:00:00Z"},
      {id:"conv-x", sandbox_id:"sb-other", execution_status:"running"}]})}}));
  const list = await api.ohSessions();
  assert.deepEqual(JSON.parse(JSON.stringify(list.map(s => s.id + "/" + s.book))), ["conv-b1/" + bookKey]);
  api.ohForget("conv-b1");
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.book"))[bookKey], undefined);
  assert.equal(mem.get("gw.ki.openhands.conv"), "");

  // Modellfehler aus den Ereignissen getrennt anzeigen (#1174)
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.book":JSON.stringify({[bookKey]:{conversation_id:"conv-b5", sandbox_id:"sb-5", at:1}})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations?ids=conv-b5": json([{execution_status:"error"}]),
    "https://app.all-hands.dev/api/v1/conversation/conv-b5/events/search?limit=50&sort_order=TIMESTAMP_DESC": json({items:[{kind:"ConversationErrorEvent", code:"LLMAuthenticationError"}]})}}));
  const errSt = await api.ohStatus();
  assert.equal(errSt.state, "err");
  assert.equal(errSt.error, "LLMAuthenticationError");

  // Tageslimit: eigener Text statt HTTP 429 (#1183)
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])}, routes:{
    "https://app.all-hands.dev/api/v1/users/me": json({reset_at:"2026-12-14T00:00:00Z"}, 429)}}));
  res = await api.ohBookCheck({force:true});
  assert.equal(res.state, "err");
  assert.match(res.text, /Tageslimit erreicht, frei ab 2026-12-14T00:00:00Z/);
  assert.match(res.text, /Nichts geht verloren/);

  // Prüfstand je Bibliothek: der Wechsel überschreibt die andere nicht (#1183)
  let m1 = make({S, store:{"gw.ki.openhands":KEY}});
  m1.api.ohCheckWrite({state:"ok", text:"A", at:1, book:"ploeffler/GhostWriter", sandbox:"running"});
  const S2 = {owner:"chillyconcane", repo:"Portolan", book:{branch:"buch/x"}};
  const m2 = make({S:S2, store:Object.fromEntries(m1.mem)});
  assert.equal(m2.api.ohCheckGet(), null, "andere Bibliothek hat einen eigenen Prüfstand");
  m2.api.ohCheckWrite({state:"ok", text:"B", at:2, book:"chillyconcane/Portolan", sandbox:"running"});
  const m3 = make({S, store:Object.fromEntries(m2.mem)});
  assert.equal(m3.api.ohCheckGet().text, "A", "Prüfstand der ersten Bibliothek bleibt erhalten");
  assert.equal(JSON.parse(m2.mem.get("gw.ki.openhands.check"))["chillyconcane/Portolan"].text, "B");

  // Modell aus ai.yml: llm_model beim Start, kein llm_profile, keine secrets
  const profileRoutes = {
    "https://app.all-hands.dev/api/v1/settings/profiles": json([{name:"Default", model:"openhands/deepseek-v4.1-flash", api_key_set:false}, {name:"openhands_deepseek-v4-flash", model:"openhands/deepseek-v4-flash", api_key_set:false}]),
    "https://app.all-hands.dev/api/v1/agent-profiles": json([{name:"default"}]),
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-p"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-p": json([{status:"READY", app_conversation_id:"conv-p", sandbox_id:"sb-p"}])
  };
  ({api, seen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([bookKey])}, routes:profileRoutes}));
  assert.equal(await api.ohStart("Prüfe"), "conv-p");
  const pbody = JSON.parse(seen.find(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")).opts.body);
  assert.equal(pbody.llm_model, "openhands/deepseek-v4.1-flash");
  assert.equal(pbody.llm_profile, undefined, "kein llm_profile mehr");
  assert.equal(pbody.secrets, undefined, "keine secrets beim Start");
  assert.equal(api.ohProfileGet(bookKey), "openhands/deepseek-v4.1-flash");
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.book"))[bookKey].profile, "openhands/deepseek-v4.1-flash");
  const pui = api.ohBody();
  assert.match(pui, /Modell aus/);
  assert.match(pui, /openhands\/deepseek-v4\.1-flash/);
  assert.equal(pui.includes("oh-profile"), false, "keine Profilwahl mehr");

  // #1280/#1293: Anbieter und Modell gelten als Paar je Ebene (Buch vor Serie vor Bibliothek), kein Mischen.
  const pairRoutes = {
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-pair"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-pair": json([{status:"READY", app_conversation_id:"conv-pair"}])
  };
  const pairStore = {"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])};
  const startModel = async o => { const m = make(o); Object.assign(m.api.SET, o.after || {}); m.api.SET.aiLib.cloud_consent = {granted:true}; await m.api.ohStart("x"); return JSON.parse(m.seen.find(s => s.opts && s.opts.method === "POST").opts.body).llm_model; };
  assert.equal(await startModel({S:{...S, cfg:{ai_providers:{default:{provider:"openai", model:"gpt-4o-mini"}}}}, SET:{aiLib:{default_provider:"anthropic"}}, store:pairStore, routes:pairRoutes}),
    "openai/gpt-4o-mini", "Bibliotheksanbieter allein verdrängt das Buchpaar nicht");
  assert.equal(await startModel({S:{...S, cfg:{ai_providers:{default:{provider:"openai", model:"gpt-4o-mini"}}}}, SET:{aiLib:{default_provider:"anthropic", default_model:"claude-3-5-haiku-latest"}}, store:pairStore, routes:pairRoutes}),
    "openai/gpt-4o-mini", "vollständiges Bibliothekspaar lässt den Buchvorrang stehen");
  assert.equal(await startModel({S:{...S, book:{branch:"buch/a", series:"ser-a"}}, SET:{aiLib:{default_provider:"anthropic", default_model:"claude-3-5-haiku-latest"}}, after:{aiSeries:{ai_providers:{default:{provider:"google", model:"gemini-2.0-flash"}}}}, store:pairStore, routes:pairRoutes}),
    "google/gemini-2.0-flash", "Serie geht vor Bibliothek");
  assert.equal(await startModel({S:{...S, cfg:{ai_providers:{default:{provider:"openai"}}}}, SET:{aiLib:{default_provider:"anthropic", default_model:"claude-3-5-haiku-latest"}}, store:pairStore, routes:pairRoutes}),
    "openai/gpt-6.1-sol", "Anbieter ohne Modell nimmt das Standardmodell des Anbieters aus der Verbindungsliste (#1868), nicht das Modell der Bibliothek");

  // Fehlendes Modell: klare Meldung, kein Start
  ({api, seen} = make({S, SET:{aiLib:{cloud_consent:{granted:true}}}, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([bookKey])}, routes:profileRoutes}));
  await assert.rejects(() => api.ohStart("Ohne Modell"), e => e.setup === true && e.code === "ai_setup" && /Einstellungen › KI/.test(e.message));
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")), false, "ohne Modell kein Start");

  // Kosten und Guthaben: Kosten je Sitzung, Guthaben nur im Abschnitt, nie im Kopf
  ({api, seen} = make({S, store:convStore, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations?ids=conv-42": json([{execution_status:"idle", metrics:{accumulated_cost:0, accumulated_token_usage:{prompt_tokens:100, completion_tokens:20}}}]),
    "https://app.all-hands.dev/api/v1/conversation/conv-42/events/search?limit=50&sort_order=TIMESTAMP_DESC": json({items:[]}),
    "https://app.all-hands.dev/api/billing/credits": json({credits:12.5})}}));
  const costSt = await api.ohStatus();
  assert.equal(costSt.cost, "Kosten bisher: 0,0000 USD · 120 Tokens");
  api.OH_LAST.cost = costSt.cost;
  const credits = await api.ohCreditsLoad();
  assert.equal(credits.credits, 12.5);
  assert.equal(api.ohCreditText(credits), "12,50 USD");
  const costUi = api.ohWatchCard();
  assert.match(costUi, /Kosten dieser Sitzung/);
  assert.match(costUi, /Guthaben/);
  assert.match(costUi, /12,50 USD/);
  assert.equal(costUi.includes(KEY), false);

  // Kontingent: 16/20, 1/20 (rot), 0/20 (gesperrt), fehlende Antwort, ohne Schlüssel kein Netz
  let qel = quotaEl();
  ({api, seen} = make({store:{"gw.ki.openhands":KEY}, elements:{ohquota:qel},
    routes:{"https://app.all-hands.dev/api/quota/status": json({daily_limit:20, used_today:4, remaining:16, reset_at:"2026-12-14T00:00:00+00:00"})}}));
  let q = await api.ohQuotaLoad();
  assert.equal(q.remaining, 16);
  assert.equal(qel.textContent, "4/20 verbraucht");
  assert.equal(qel.hidden, false);
  assert.match(qel.title, /16 von 20 Sandbox-Starts heute frei/);
  assert.match(qel.title, /Zurückgesetzt um/);
  assert.equal(qel.classList.contains("quota-low"), false);
  assert.equal(api.ohQuotaBlocked(), false);
  qel = quotaEl();
  ({api} = make({store:{"gw.ki.openhands":KEY}, elements:{ohquota:qel},
    routes:{"https://app.all-hands.dev/api/quota/status": json({daily_limit:20, remaining:1})}}));
  await api.ohQuotaLoad();
  assert.equal(qel.textContent, "19/20 verbraucht");
  assert.equal(qel.classList.contains("quota-low"), true);
  qel = quotaEl();
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([bookKey])}, elements:{ohquota:qel},
    routes:{"https://app.all-hands.dev/api/quota/status": json({daily_limit:20, remaining:0, reset_at:"2026-12-14T00:00:00+00:00"})}}));
  await api.ohQuotaLoad();
  assert.equal(api.ohQuotaBlocked(), true);
  assert.equal(qel.classList.contains("quota-low"), true);
  assert.doesNotMatch(api.ohBody(), /data-act="set-oh-start" disabled/, "ohne Server-Suche wird nicht vorschnell gesperrt");
  await api.ohAnchorFind();
  const blockedUi = api.ohBody();
  assert.match(blockedUi, /data-act="set-oh-start" disabled/);
  assert.match(blockedUi, /Sandbox-Kontingent erschöpft/);
  assert.match(blockedUi, /Eine neue Sandbox ist gesperrt/);
  await assert.rejects(() => api.ohStart("x"), e => /Sandbox-Kontingent erschöpft/.test(e.message));
  qel = quotaEl();
  ({api} = make({store:{"gw.ki.openhands":KEY}, routes:{}, elements:{ohquota:qel}}));
  assert.equal(await api.ohQuotaLoad(), null);
  assert.equal(qel.hidden, false, "unbekanntes Kontingent wird ausdrücklich genannt");
  assert.equal(qel.textContent, "Kontingent unbekannt");
  ({api, seen} = make({elements:{ohquota:quotaEl()}}));
  assert.equal(await api.ohQuotaLoad(), null);
  assert.equal(seen.length, 0, "ohne Schlüssel kein Netzaufruf");
  // Nach einem Start wird das Kontingent neu gelesen
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([bookKey])}, routes:{
    ...profileRoutes,
    "https://app.all-hands.dev/api/quota/status": json({daily_limit:20, remaining:15})}}));
  await api.ohStart("Kontingent");
  assert.ok(seen.some(s => s.url.endsWith("/api/quota/status")), "Start liest das Kontingent neu");

  // A1: Batch-GET, Quota nur bei Neuanlage, Pending, ID-Abgleich, Server-Suche, Paging, Guards
  const a1Book = "ploeffler/GhostWriter#buch/a", a1Repo = "ploeffler/GhostWriter";
  const a1Anchor = (id, sid) => JSON.stringify({"ploeffler/GhostWriter":{conversation_id:id, sandbox_id:sid, at:1}});
  const a1BookStore = (id, sid) => JSON.stringify({[a1Book]:{conversation_id:id, sandbox_id:sid, at:1}});
  const a1Pending = (task, extra) => JSON.stringify({[a1Repo]:Object.assign({task, book:a1Book, kind:"start", status:"PENDING", at:Date.now()}, extra || {})});

  // Quota 0 + bestehende Sitzung: senden bleibt erlaubt
  qel = quotaEl();
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]),
    "gw.ki.openhands.anchor":a1Anchor("conv-q", "sb-q"), "gw.ki.openhands.book":a1BookStore("conv-q", "sb-q")}, elements:{ohquota:qel}, routes:{
    "https://app.all-hands.dev/api/quota/status": json({daily_limit:20, remaining:0}),
    "https://app.all-hands.dev/api/v1/app-conversations?ids=conv-q": json([{sandbox_status:"RUNNING", sandbox_id:"sb-q", execution_status:"idle"}]),
    "https://app.all-hands.dev/api/v1/app-conversations/conv-q/send-message": json({success:true})}}));
  await api.ohQuotaLoad();
  assert.equal(api.ohQuotaBlocked(), true);
  assert.equal(api.ohQuotaBlocksStart(), false, "bestehende Sitzung ist keine Neuanlage");
  const reuseUi = api.ohBody();
  assert.doesNotMatch(reuseUi, /data-act="set-oh-start" disabled/);
  assert.match(reuseUi, /Bestehende Sitzungen bleiben nutzbar/);
  assert.equal(await api.ohStart("Weiter"), "conv-q");
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/sandboxes")), false);
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")), false);
  assert.ok(seen.some(s => s.url.endsWith("/send-message")));

  // Quota 0 ohne Anker: Neuanlage wird lokal verweigert
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, routes:{
    "https://app.all-hands.dev/api/quota/status": json({daily_limit:20, remaining:0})}}));
  await api.ohQuotaLoad();
  await assert.rejects(() => api.ohSandboxCreate(), e => /Sandbox-Kontingent erschöpft/.test(e.message));
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/sandboxes")), false);

  // Quota 0 + Anker, aber keine eigene Sitzung: neue Sitzung auf bestehender Sandbox bleibt erlaubt
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.anchor":a1Anchor("anchor-z", "sb-z")}, routes:{
    "https://app.all-hands.dev/api/quota/status": json({daily_limit:20, remaining:0}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-z": json([{id:"sb-z", status:"RUNNING"}]),
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-z"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-z": json([{status:"READY", app_conversation_id:"conv-z", sandbox_id:"sb-z"}])}}));
  await api.ohQuotaLoad();
  assert.equal(await api.ohStart("Weiter"), "conv-z");
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/sandboxes")), false, "keine Neuanlage");

  // Batch-GET: null/leere Antwort bedeutet fehlt, ohne den Anker zu löschen
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.anchor":a1Anchor("anchor-n", "sb-none")}, routes:{
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-none": json(null)}}));
  const missing = await api.ohSandboxState(api.ohAnchorGet("ploeffler/GhostWriter"));
  assert.equal(missing.state, "missing");
  assert.ok(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"], "Batch-GET allein löscht keinen Anker");

  // DELETE: Query-Parameter, Fehler werfen, Anker nur bei Erfolg/404 entfernen
  const delSearch = "https://app.all-hands.dev/api/v1/app-conversations/search?sandbox_id__eq=sb-d&limit=50";
  ({api, seen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.anchor":a1Anchor("anchor-d", "sb-d")}, confirm:() => false, routes:{
    [delSearch]: json({items:[{id:"conv-run", execution_status:"running"}]})}}));
  assert.equal(await api.ohSandboxPause(), false, "laufende Sitzung: Pause abgelehnt");
  assert.equal(await api.ohSandboxDelete(), false, "laufende Sitzung: Löschen abgelehnt");
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/pause")), false);
  assert.equal(seen.some(s => s.opts && s.opts.method === "DELETE"), false);
  assert.ok(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"]);
  ({api, seen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.anchor":a1Anchor("anchor-d", "sb-d")}, routes:{
    [delSearch]: json({items:[]}),
    "https://app.all-hands.dev/api/v1/sandboxes/sb-d?sandbox_id=sb-d": json({ok:true})}}));
  assert.equal(await api.ohSandboxDelete(), true);
  assert.ok(seen.some(s => s.opts && s.opts.method === "DELETE" && s.url.endsWith("/sandboxes/sb-d?sandbox_id=sb-d")));
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"], undefined);
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.anchor":a1Anchor("anchor-d", "sb-d")}, routes:{
    [delSearch]: json({items:[]}),
    "https://app.all-hands.dev/api/v1/sandboxes/sb-d?sandbox_id=sb-d": json({}, 500)}}));
  await assert.rejects(() => api.ohSandboxDelete(), e => /HTTP 500/.test(e.message));
  assert.ok(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"], "500 behält den Anker");
  ({api, mem, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.anchor":a1Anchor("anchor-d", "sb-d")}, routes:{
    [delSearch]: json({items:[]}),
    "https://app.all-hands.dev/api/v1/sandboxes/sb-d?sandbox_id=sb-d": json({}, 404)}}));
  await assert.rejects(() => api.ohSandboxDelete(), e => /Anker bleibt/.test(e.message));
  assert.ok(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"], "einzelner DELETE-404 behält den Anker");
  // „Neu initialisieren“ (#1413) löscht nicht mehr und hängt nicht am alten Anker; eigene Prüfung: neu-initialisieren.test.cjs

  // Pending-Task: Timeout speichert Task und Conversation, zweiter Aufruf löst ohne zweiten POST
  const pendingRoute = "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-pend";
  let pendingPolls = 0;
  const pendingSeq = {status:200, ok:true, json: async () => ++pendingPolls <= 40 ? {status:"PENDING"} : {status:"READY", app_conversation_id:"conv-pend", sandbox_id:"sb-pend"}};
  ({api, seen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-pend"}),
    [pendingRoute]: pendingSeq}}));
  await assert.rejects(() => api.ohStart("x"), e => e.pending === true);
  const pending = api.ohPendingGet(a1Repo);
  assert.equal(pending.task, "task-pend");
  assert.equal(seen.filter(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")).length, 1);
  assert.equal(await api.ohStart("x"), "conv-pend");
  assert.equal(seen.filter(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")).length, 1, "kein zweiter Start");
  assert.equal(api.ohPendingGet(a1Repo), null);
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"].sandbox_id, "sb-pend");

  // #1273: Pending liegt am Repo-Schlüssel; Anker- und Buchwechsel blockieren den zweiten Start.
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":a1Pending("task-anchor", {kind:"anchor"})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-anchor": json([{status:"PENDING"}])}}));
  await assert.rejects(() => api.ohStart("x"), e => /Anker-Sitzung/.test(e.message));
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")), false, "Anker-Pending startet kein Buch");
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":a1Pending("task-other", {book:"ploeffler/GhostWriter#buch/b"})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-other": json([{status:"PENDING"}])}}));
  await assert.rejects(() => api.ohStart("x"), e => /anderes Buch/.test(e.message));
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")), false, "fremdes Buch wird nicht übernommen");
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":a1Pending("task-create")}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-create": json([{status:"PENDING"}])}}));
  await assert.rejects(() => api.ohSandboxCreate(), e => /Start für ein anderes Buch/.test(e.message));
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/sandboxes")), false, "offener Buchstart blockiert die Sandbox-Anlage");

  // #1273: ERROR/FAILED im Pending wird nicht als Erfolg übernommen; Pending wird gelöscht.
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":a1Pending("task-error")}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-error": json([{status:"ERROR", app_conversation_id:"partial", sandbox_id:"sb-p"}])}}));
  await assert.rejects(() => api.ohStart("x"), e => /nicht starten \(ERROR\)/.test(e.message));
  assert.equal(api.ohPendingGet(a1Repo), null, "ERROR entfernt den Pending-Eintrag");
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":a1Pending("task-failed")}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-failed": json([{status:"FAILED", app_conversation_id:"partial"}])}}));
  await assert.rejects(() => api.ohStart("x"), e => /nicht starten \(FAILED\)/.test(e.message));
  assert.equal(api.ohPendingGet(a1Repo), null, "FAILED entfernt den Pending-Eintrag");

  // #1273: Ein Anker-Pending derselben Bibliothek wird von der Sandbox-Anlage aufgelöst.
  ({api, seen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":a1Pending("task-anchor-ok", {kind:"anchor", sandbox_id:"sb-a"})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-anchor-ok": json([{status:"READY", app_conversation_id:"conv-a", sandbox_id:"sb-a"}])}}));
  const adopted = await api.ohSandboxCreate();
  assert.equal(adopted.id, "conv-a");
  assert.equal(adopted.sandbox_id, "sb-a");
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"].sandbox_id, "sb-a");
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/sandboxes")), false);

  // #1273: Ablauf und manuelles Aufheben verhindern eine Dauer-Sperre.
  ({api, mem, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":a1Pending("task-expired", {at:Date.now() - 16*60*1000})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-expired-new"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-expired-new": json([{status:"READY", app_conversation_id:"conv-expired-new", sandbox_id:"sb-expired-new"}])}}));
  assert.equal(await api.ohStart("x"), "conv-expired-new", "abgelaufenes Pending blockiert den nächsten Start nicht");
  assert.equal(api.ohPendingGet(a1Repo), null, "abgelaufenes Pending wird freigegeben");
  assert.equal(seen.filter(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")).length, 1, "genau ein neuer Start");
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":a1Pending("task-anchor-expired", {kind:"anchor", at:Date.now() - 16*60*1000})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-anchor-expired-new"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-anchor-expired-new": json([{status:"READY", app_conversation_id:"conv-anchor-expired", sandbox_id:"sb-anchor-expired"}])}}));
  assert.equal(await api.ohStart("x"), "conv-anchor-expired", "abgelaufenes Anker-Pending blockiert den Start nicht");
  assert.equal(api.ohPendingGet(a1Repo), null);
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":a1Pending("task-clear")}}));
  assert.match(api.ohBody(), /data-act="set-oh-pending-clear"/);
  assert.equal(api.ohPendingClear(a1Repo), true);
  assert.equal(api.ohPendingGet(a1Repo), null);

  // #1273 Befund 1: Alt-Pending unter dem Buchschlüssel (A1) wird gelesen, übernommen und aufgeräumt.
  const a1LegacyPending = (task, extra) => JSON.stringify({[a1Book]:Object.assign({task, book:a1Book, status:"PENDING", at:Date.now()}, extra || {})});
  ({api, seen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":a1LegacyPending("task-legacy")}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-legacy": json([{status:"READY", app_conversation_id:"conv-legacy", sandbox_id:"sb-legacy"}])}}));
  assert.equal(await api.ohStart("x"), "conv-legacy", "Alt-Pending unter dem Buchschlüssel wird übernommen");
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")), false, "Alt-Pending verhindert den zweiten Start");
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.pending") || "{}")[a1Book], undefined, "Alt-Schlüssel ist aufgeräumt");
  assert.equal(api.ohPendingGet(a1Repo), null);
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":a1LegacyPending("task-legacy-old", {at:Date.now() - 16*60*1000})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-after-legacy"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-after-legacy": json([{status:"READY", app_conversation_id:"conv-after-legacy", sandbox_id:"sb-after-legacy"}])}}));
  assert.equal(await api.ohStart("x"), "conv-after-legacy", "abgelaufenes Alt-Pending blockiert nicht");
  assert.equal(api.ohPendingGet(a1Repo), null, "abgelaufenes Alt-Pending wird freigegeben");

  // #1273 Nachprüfung 1: je Buch bleibt der Alt-Eintrag erhalten; nur das angefragte Buch wird übernommen.
  const a1BookB = "ploeffler/GhostWriter#buch/b";
  const a1LegacyTwo = JSON.stringify({
    [a1Book]:{task:"task-buch-a", book:a1Book, status:"PENDING", at:Date.now()},
    [a1BookB]:{task:"task-buch-b", book:a1BookB, status:"PENDING", at:Date.now() - 60*1000}});
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book, a1BookB]), "gw.ki.openhands.pending":a1LegacyTwo}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-buch-a": json([{status:"READY", app_conversation_id:"conv-buch-a", sandbox_id:"sb-buch-a"}])}}));
  assert.equal(await api.ohStart("x"), "conv-buch-a", "eigenes Alt-Pending wird übernommen");
  const afterA = JSON.parse(mem.get("gw.ki.openhands.pending") || "{}");
  assert.equal(afterA[a1BookB] && afterA[a1BookB].task, "task-buch-b", "Alt-Eintrag des anderen Buchs bleibt erhalten");
  ({api} = make({S:{...S, book:{branch:"buch/b"}}, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book, a1BookB]), "gw.ki.openhands.pending":a1LegacyTwo}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-buch-b": json([{status:"READY", app_conversation_id:"conv-buch-b", sandbox_id:"sb-buch-b"}])}}));
  assert.equal(await api.ohStart("x"), "conv-buch-b", "das zweite Buch übernimmt seinen eigenen Alt-Eintrag");

  // #1273 Nachprüfung 2: Aufheben und Ablauf räumen die Alt-Schlüssel mit ab, damit nichts wieder auflebt.
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":JSON.stringify({
    [a1Repo]:{task:"task-repo", book:a1Book, kind:"start", status:"PENDING", at:Date.now()},
    [a1Book]:{task:"task-alt", book:a1Book, status:"PENDING", at:Date.now()}})}}));
  assert.equal(api.ohPendingClear(a1Repo), true);
  assert.equal(api.ohPendingGet(a1Repo, a1Book), null, "Alt-Eintrag lebt nach dem Aufheben nicht wieder auf");
  const clearedStore = JSON.parse(mem.get("gw.ki.openhands.pending") || "{}");
  assert.equal(clearedStore[a1Book], undefined, "Alt-Schlüssel ist beim Aufheben gelöscht");
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":JSON.stringify({
    [a1Repo]:{task:"task-old", book:a1Book, kind:"start", status:"PENDING", at:Date.now() - 16*60*1000},
    [a1Book]:{task:"task-alt", book:a1Book, status:"PENDING", at:Date.now()}})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-neu"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-neu": json([{status:"READY", app_conversation_id:"conv-neu", sandbox_id:"sb-neu"}])}}));
  assert.equal(await api.ohStart("x"), "conv-neu", "abgelaufenes Repo-Pending blockiert nicht");
  assert.equal(api.ohPendingGet(a1Repo, a1Book), null, "Ablauf räumt den Alt-Schlüssel mit ab");

  // #1273 Befund 5: Pending ohne Task (POST /app-conversations gescheitert) nutzt die vorhandene Sandbox weiter.
  ({api, seen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":JSON.stringify({[a1Repo]:{sandbox_id:"sb-half", book:a1Book, kind:"anchor", status:"sandbox_created", at:Date.now()}})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-half"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-half": json([{status:"READY", app_conversation_id:"conv-half", sandbox_id:"sb-half"}])}}));
  assert.equal((await api.ohSandboxCreate()).sandbox_id, "sb-half");
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/sandboxes")), false, "keine zweite Sandbox nach gescheitertem Anker-Start");
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"].sandbox_id, "sb-half");
  assert.equal(api.ohPendingGet(a1Repo), null, "Pending ist nach dem Anker aufgelöst");
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.pending":JSON.stringify({[a1Repo]:{sandbox_id:"sb-half", book:a1Book, kind:"anchor", status:"sandbox_created", at:Date.now() - 2*60*1000}})}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-after-half"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-after-half": json([{status:"READY", app_conversation_id:"conv-after-half", sandbox_id:"sb-half"}])}}));
  assert.equal((await api.ohSandboxCreate()).id, "conv-after-half", "abgelaufenes Pending ohne Task ist nach einer Minute frei");

  // Sandbox-ID-Abgleich: abweichende ID wird gemeldet, nicht still übernommen
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.anchor":a1Anchor("anchor-1", "sb-7")}, routes:{
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-7": json([{id:"sb-7", status:"RUNNING"}]),
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-m"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-m": json([{status:"READY", app_conversation_id:"conv-m", sandbox_id:"sb-other"}])}}));
  assert.equal(await api.ohStart("x"), "conv-m");
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"].sandbox_id, "sb-7", "Anker bleibt");
  assert.match(api.OH_LAST.warn, /andere Sandbox/);
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.metrics")).sandbox_mismatch, 1);

  // Server-Suche: leerer Browserstore adoptiert den Anker ohne Neuanlage
  const searchAnchor = "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter&limit=50";
  ({api, seen, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, routes:{
    "https://app.all-hands.dev/api/v1/users/me": json({email:"peter@example.org"}),
    "https://app.all-hands.dev/api/v1/sandboxes/search?limit=50": json({items:[{status:"RUNNING"}]}),
    [searchAnchor]: json({items:[{id:"anchor-s", title:"Anker: ploeffler/GhostWriter", selected_repository:"ploeffler/GhostWriter", sandbox_id:"sb-s", created_at:"2026-12-13T10:00:00Z"}]}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-s": json([{id:"sb-s", status:"RUNNING"}])}}));
  res = await api.ohBookCheck({force:true});
  assert.equal(res.state, "ok");
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))["ploeffler/GhostWriter"].sandbox_id, "sb-s");
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/sandboxes")), false);

  // #1273: Server-Anker nur bei exaktem Titel und passendem Repository; Sandbox muss existieren.
  const anchorItem = over => Object.assign({id:"anchor-bad", title:"Anker: ploeffler/GhostWriter", selected_repository:"ploeffler/GhostWriter", sandbox_id:"sb-bad", created_at:"2026-12-13T10:00:00Z"}, over || {});
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, routes:{
    [searchAnchor]: json({items:[anchorItem({selected_repository:undefined})]})}}));
  assert.equal((await api.ohAnchorFind()).anchor, null, "fehlendes selected_repository wird abgelehnt");
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, routes:{
    [searchAnchor]: json({items:[anchorItem({title:"Anker: ploeffler/GhostWriter-anderes"})]})}}));
  assert.equal((await api.ohAnchorFind()).anchor, null, "Titel-Teiltreffer wird abgelehnt");
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, routes:{
    [searchAnchor]: json({items:[anchorItem()]}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-bad": json({}, 404)}}));
  assert.equal((await api.ohAnchorFind()).anchor, null, "fehlende Sandbox wird abgelehnt");
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, routes:{
    [searchAnchor]: json({items:[anchorItem({id:"anchor-dead", sandbox_id:"sb-dead"}), anchorItem({id:"anchor-live", sandbox_id:"sb-live"})]}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-dead": json({}, 404),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-live": json([{id:"sb-live", status:"RUNNING"}])}}));
  const mixed = await api.ohAnchorFind();
  assert.equal(mixed.conflict, undefined, "ungültiger Kandidat löst keinen Konflikt aus");
  assert.equal(mixed.anchor.sandbox_id, "sb-live", "gültiger Anker setzt sich gegen toten Kandidaten durch");
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, routes:{
    [searchAnchor]: json({items:[anchorItem({id:"anchor-err", sandbox_id:"sb-err", execution_status:"ERROR"}), anchorItem({id:"anchor-ok2", sandbox_id:"sb-ok2"})]}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-ok2": json([{id:"sb-ok2", status:"RUNNING"}])}}));
  assert.equal((await api.ohAnchorFind()).anchor.sandbox_id, "sb-ok2", "Kandidat im Zustand ERROR wird übersprungen");
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, routes:{
    [searchAnchor]: json({items:[anchorItem({id:"anchor-1a", sandbox_id:"sb-1a"}), anchorItem({id:"anchor-1b", sandbox_id:"sb-1b"})]}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-1a": json([{id:"sb-1a", status:"RUNNING"}]),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-1b": json([{id:"sb-1b", status:"RUNNING"}])}}));
  assert.equal((await api.ohAnchorFind()).conflict, true, "zwei gültige Anker bleiben ein Konflikt");

  // #1273: Quota-Knopf kennt den Server-Anker und sperrt vor der Suche nicht vorschnell.
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, routes:{
    "https://app.all-hands.dev/api/quota/status": json({daily_limit:20, remaining:0}),
    [searchAnchor]: json({items:[anchorItem({id:"anchor-q", sandbox_id:"sb-s"})]}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-s": json([{id:"sb-s", status:"RUNNING"}])}}));
  await api.ohQuotaLoad();
  assert.equal(api.ohQuotaBlocksStart(), false, "vor der Server-Suche nicht vorschnell sperren");
  await api.ohAnchorFind();
  assert.equal(api.ohQuotaBlocksStart(), false, "Server-Anker bleibt bei 0 Rest nutzbar");
  assert.doesNotMatch(api.ohBody(), /data-act="set-oh-start" disabled/);

  // #1273: ohSandboxGet liefert nur die exakt angefragte ID.
  ({api} = make({S, store:{"gw.ki.openhands":KEY}, routes:{"https://app.all-hands.dev/api/v1/sandboxes?id=sb-exact": json([{id:"sb-other", status:"RUNNING"}])}}));
  assert.equal(await api.ohSandboxGet("sb-exact"), null, "einzelner fremder Listeneintrag ist kein Treffer");
  ({api} = make({S, store:{"gw.ki.openhands":KEY}, routes:{"https://app.all-hands.dev/api/v1/sandboxes?id=sb-exact": json([{id:"sb-exact", status:"RUNNING"}])}}));
  assert.equal((await api.ohSandboxGet("sb-exact")).id, "sb-exact");

  // Sandbox anlegen findet den Server-Anker vor der Quota-Sperre
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, routes:{
    "https://app.all-hands.dev/api/quota/status": json({daily_limit:20, remaining:0}),
    [searchAnchor]: json({items:[{id:"anchor-s", title:"Anker: ploeffler/GhostWriter", selected_repository:"ploeffler/GhostWriter", sandbox_id:"sb-s", created_at:"2026-12-13T10:00:00Z"}]}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-s": json([{id:"sb-s", status:"RUNNING"}])}}));
  await api.ohQuotaLoad();
  const reused = await api.ohSandboxCreate();
  assert.equal(reused.sandbox_id, "sb-s");
  assert.equal(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/sandboxes")), false);

  // ohSessions: sandbox_id__eq und Paging
  const page1 = "https://app.all-hands.dev/api/v1/app-conversations/search?sandbox_id__eq=sb-p&limit=50";
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.anchor":a1Anchor("anchor-p", "sb-p")}, routes:{
    [page1]: json({items:[{id:"c1", sandbox_id:"sb-p", execution_status:"idle"}], next_page_id:"p2"}),
    [page1 + "&page_id=p2"]: json({items:[{id:"c2", sandbox_id:"sb-p", execution_status:"running"}]})}}));
  const paged = await api.ohSessions();
  assert.deepEqual(JSON.parse(JSON.stringify(paged.map(s => s.id))), ["c1", "c2"]);

  // Resume-Prüfung: bleibt die Sandbox pausiert, wird nicht gesendet
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.book":a1BookStore("conv-r", "sb-r")}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations?ids=conv-r": json([{sandbox_status:"PAUSED", sandbox_id:"sb-r", execution_status:"idle"}]),
    "https://app.all-hands.dev/api/v1/sandboxes/sb-r/resume": json({success:true}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-r": json([{id:"sb-r", status:"PAUSED"}])}}));
  await assert.rejects(() => api.ohStart("x"), e => /fortsetzen/.test(e.message));
  assert.equal(seen.some(s => s.url.endsWith("/send-message")), false);

  // Pausierte Sandbox beim Start: erst fortsetzen, Ergebnis prüfen, dann Sitzung starten
  const resumeStart = "https://app.all-hands.dev/api/v1/sandboxes?id=sb-rs";
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book]), "gw.ki.openhands.anchor":a1Anchor("anchor-rs", "sb-rs")}, routes:{
    [resumeStart]: seq([{id:"sb-rs", status:"PAUSED"}], [{id:"sb-rs", status:"RUNNING"}]),
    "https://app.all-hands.dev/api/v1/sandboxes/sb-rs/resume": json({success:true}),
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-rs"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-rs": json([{status:"READY", app_conversation_id:"conv-rs", sandbox_id:"sb-rs"}])}}));
  assert.equal(await api.ohStart("x"), "conv-rs");
  assert.ok(seen.findIndex(s => s.url.endsWith("/sandboxes/sb-rs/resume")) < seen.findIndex(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/app-conversations")));

  // navigator.locks: derselbe Geräteschutz umschließt den Start
  let locks = [];
  ({api} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([a1Book])}, navigator:{locks:{request: async (name, fn) => { locks.push(name); return fn(); }}}, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-l"}),
    "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-l": json([{status:"READY", app_conversation_id:"conv-l", sandbox_id:"sb-l"}])}}));
  await api.ohStart("x");
  assert.equal(locks[0], "gw-openhands:ploeffler/GhostWriter");

  console.log("openhands-cloud.test.cjs: ok");
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
