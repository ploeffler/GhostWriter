// OpenHands Cloud in der Gruppe KI (#1126, Q212): Schlüssel im Browser, Verbindungstest, Auftrag starten, Verlauf ansehen.
// Ohne Netz: alle Antworten nachgestellt. Aufruf: node apps/web/tests/openhands-cloud.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const KEY = "oh-test-geheim-987654";

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), seen = [];
  const ctx = {
    S: o.S || {}, store: {get: k => (mem.has(k) ? mem.get(k) : null), set: (k, v) => mem.set(k, String(v))},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), $: id => ({value:(o.inputs || {})[id] || ""}),
    document: {addEventListener(){}, getElementById(){ return null; }}, window: {scrollTo(){}},
    GW_PORTS: {}, console, confirm: () => true, setTimeout: (f) => { f(); return 0; },
    fetch: async (url, opts) => { seen.push({url, opts}); const r = (o.routes || {})[url]; if (!r) throw new TypeError("unerwartet: " + url); return r; },
    fmtTime: ms => "12.12.2026, 03:00"
  };
  vm.createContext(ctx);
  vm.runInContext(read("web/einstellungen-web.js") + "\nthis.api = {ohKey, ohKeyWrite, ohConv, ohConvWrite, ohConsentOk, ohConsentSet, ohConsentBook, ohTest, ohStart, ohStatus, ohBody, kiStatus, kiBody, OH_BASE, OH_LAST};", ctx);
  return {ctx, api: ctx.api, mem, seen};
}
const json = (body, status) => ({status: status || 200, ok: (status || 200) < 400, json: async () => body});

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
  assert.match(html, /noch keine Sitzung|Noch keine Sitzung/);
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
  ({api, seen} = make({S, store:{"gw.ki.openhands":KEY}, routes:{}}));
  await assert.rejects(() => api.ohStart("Prüfe die Gliederung"), e => /Ohne Zustimmung/.test(e.message));
  assert.equal(seen.length, 0, "ohne Zustimmung kein Netzaufruf");
  ({api} = make({S:{owner:"ploeffler", repo:"GhostWriter"}, store:{"gw.ki.openhands":KEY}}));
  await assert.rejects(() => api.ohStart("x"), e => /geöffnetes Buch/.test(e.message));

  // Zustimmung gilt je Buch, nicht für die ganze Bibliothek
  ({api} = make({S, store:{"gw.ki.openhands":KEY}}));
  assert.equal(api.ohConsentOk(), false);
  api.ohConsentSet();
  assert.equal(api.ohConsentOk(), true);
  assert.equal(api.ohConsentBook(), "ploeffler/GhostWriter#buch/a");
  ({api} = make({S:{...S, book:{branch:"buch/b"}}, store:{"gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])}}));
  assert.equal(api.ohConsentOk(), false, "anderes Buch: keine Zustimmung geerbt");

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
  assert.deepEqual(sent, {initial_message:{content:[{type:"text", text:"Prüfe die Gliederung"}]}, selected_repository:"ploeffler/GhostWriter", selected_branch:"buch/a"});
  assert.equal(JSON.parse(mem.get("gw.ki.openhands.conv")).id, "conv-42", "Kennung wird gemerkt");

  // Start-task mit Fehler: klare Meldung, keine Sitzung gemerkt
  ({api, mem} = make({S, store:{"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify(["ploeffler/GhostWriter#buch/a"])},
    routes:{"https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-2"}),
            "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-2": json([{status:"ERROR"}])}}));
  await assert.rejects(() => api.ohStart("x"), e => /nicht starten \(ERROR\)/.test(e.message));
  assert.equal(mem.get("gw.ki.openhands.conv") || "", "");

  // Beobachten: Status und die letzten Nachrichten, Verweis auf die Oberfläche statt Zugang
  const convStore = {"gw.ki.openhands":KEY, "gw.ki.openhands.conv":JSON.stringify({id:"conv-42", book:"ploeffler/GhostWriter#buch/a", at:1})};
  ({api} = make({S, store:convStore, routes:{
    "https://app.all-hands.dev/api/v1/app-conversations?ids=conv-42": json([{execution_status:"running", conversation_ui_url:"https://app.all-hands.dev/conversations/conv-42"}]),
    "https://app.all-hands.dev/api/v1/conversation/conv-42/events/search?limit=20": json({items:[
      {kind:"MessageEvent", source:"user", llm_message:{content:[{text:"Prüfe die Gliederung"}]}},
      {kind:"ActionEvent", source:"agent"},
      {kind:"MessageEvent", source:"agent", llm_message:{content:[{text:"Die Gliederung hat 12 Kapitel."}]}}]})}}));
  const st = await api.ohStatus();
  assert.equal(st.text, "running");
  assert.equal(st.ui_url, "https://app.all-hands.dev/conversations/conv-42");
  assert.deepEqual(st.messages.map(m => m.from + ": " + m.text), ["du: Prüfe die Gliederung", "Agent: Die Gliederung hat 12 Kapitel."]);
  api.OH_LAST.text = st.text; api.OH_LAST.messages = st.messages; api.OH_LAST.ui_url = st.ui_url;
  const watch = api.ohBody();
  assert.match(watch, /Sitzung öffnen/);
  assert.match(watch, /data-act="set-oh-start"/, "mit Buch gibt es den Startknopf");
  assert.match(watch, /href="https:\/\/app\.all-hands\.dev\/conversations\/conv-42"/);
  assert.equal(watch.includes(KEY), false);

  // Fehler beim Beobachten: erklärt, ohne Absturz
  ({api} = make({S, store:convStore, routes:{"https://app.all-hands.dev/api/v1/app-conversations?ids=conv-42": json({}, 500)}}));
  const bad = await api.ohStatus();
  assert.equal(bad.state, "err");
  assert.match(bad.text, /HTTP 500/);

  // Ohne gemerkte Sitzung: nichts zu beobachten
  ({api} = make({S}));
  assert.equal((await api.ohStatus()).messages.length, 0);

  console.log("openhands-cloud.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
