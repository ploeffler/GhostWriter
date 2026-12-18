// „Neu initialisieren“ (#1413, Q366): harter Neustart aus jedem Zustand, Kontingent vor dem Klick.
// Ohne Netz: alle Antworten nachgestellt. Aufruf: node apps/web/tests/neu-initialisieren.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const KEY = "oh-test-geheim-987654";
const REPO = "ploeffler/GhostWriter", BOOK = "ploeffler/GhostWriter#buch/a";
const S = {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a"}};
const json = (body, status) => ({status: status || 200, ok: (status || 200) < 400, json: async () => body});
const anchorStore = (conversation_id, sandbox_id) => JSON.stringify({[REPO]:{conversation_id, sandbox_id, at:1}});

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), seen = [], els = o.elements || {};
  const ctx = {
    S: o.S || S, SET: o.SET || {aiLib:{default_provider:"openhands", default_model:"deepseek-v4.1-flash", cloud_consent:{granted:true}}},
    store: {get: k => (mem.has(k) ? mem.get(k) : null), set: (k, v) => mem.set(k, String(v))}, $: id => els[id] || {value:""},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    document: {addEventListener(){}, getElementById: id => els[id] || null}, window: {scrollTo(){}},
    GW_PORTS: {}, console, confirm: o.confirm || (() => true), setTimeout: f => { f(); return 0; },
    fetch: async (url, opts) => { seen.push({url, opts}); const r = (o.routes || {})[url];
      if (!r && /\/app-conversations\/search\?title__contains=Anker/.test(url)) return json({items:[]});
      if (!r) throw new TypeError("unerwartet: " + url); return r; },
    fmtTime: ms => "12.12.2026, 03:00"
  };
  const api = harness.settings(ctx, "SET, ohKey, ohKeyWrite, ohConv, ohConvWrite, ohBooks, ohBookGet, ohBookSet, ohBookDel, ohSessionForget, ohSessionConv, ohConsentOk, ohConsentLoad, ohConsentBook, ohAnchorGet, ohAnchorSet, ohAnchorFind, ohAnchorResolve, ohSandboxKey, ohSandboxState, ohSandboxCreate, ohSandboxDelete, ohSandboxRebuild, ohBody, ohPendingGet, ohPendingSet, ohPendingClear, ohQuotaLoad, ohQuotaText, ohQuotaRemaining, ohQuotaBlocked, ohQuotaBlocksNewSandbox, OH_LAST, get OH_QUOTA(){ return OH_QUOTA; }", null, ["kontingent-web.js"]);
  api.SET.aiLib = Object.assign({}, (o.SET && o.SET.aiLib) || {default_provider:"openhands", default_model:"deepseek-v4.1-flash", cloud_consent:{granted:true}});
  return {api, mem, seen, els};
}
const newSandbox = id => ({
  "https://app.all-hands.dev/api/v1/sandboxes": json({id}),
  "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-" + id}),
  ["https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-" + id]: json([{status:"READY", app_conversation_id:"conv-" + id, sandbox_id:id}])
});
const store = extra => Object.assign({"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([BOOK])}, extra || {});

(async () => {
  // Der Knopf steht in allen sechs Ausgangszuständen im HTML und ist nie gesperrt
  const states = {
    "ohne Anker": {},
    "Sandbox pausiert": {"gw.ki.openhands.anchor":anchorStore("anchor-p", "sb-p"), "gw.ki.openhands.check":JSON.stringify({[REPO]:{sandbox:"paused", at:1}})},
    "Sandbox fehlt": {"gw.ki.openhands.anchor":anchorStore("anchor-m", "sb-m"), "gw.ki.openhands.check":JSON.stringify({[REPO]:{sandbox:"missing", at:1}})},
    "zwei Anker": {"gw.ki.openhands.anchor":JSON.stringify({[REPO]:{conversation_id:"anchor-1", sandbox_id:"sb-1", at:1}}), "gw.ki.openhands.check":JSON.stringify({[REPO]:{sandbox:"unknown", text:"Mehrere verschiedene Sandbox-Anker gefunden", at:1}})},
    "Sandbox läuft": {"gw.ki.openhands.anchor":anchorStore("anchor-r", "sb-r"), "gw.ki.openhands.check":JSON.stringify({[REPO]:{sandbox:"running", at:1}})},
    "Start hängt": {"gw.ki.openhands.anchor":anchorStore("anchor-s", "sb-s"), "gw.ki.openhands.pending":JSON.stringify({[REPO]:{book:BOOK, kind:"anchor", status:"sandbox_created", at:Date.now()}}), "gw.ki.openhands.check":JSON.stringify({[REPO]:{sandbox:"starting", at:1}})}
  };
  for (const [name, extra] of Object.entries(states)){
    const {api} = make({store:store(extra)});
    const html = api.ohBody();
    assert.match(html, /data-act="set-oh-sandbox-reinit"/, "Knopf fehlt im Zustand " + name);
    assert.doesNotMatch(html, /data-act="set-oh-sandbox-reinit" disabled/, "Knopf ist im Zustand " + name + " gesperrt");
    assert.match(html, /Neu initialisieren/, "Beschriftung fehlt im Zustand " + name);
  }
  // Ohne Zustimmung bleibt der Knopf stehen, die Aktion erklärt die Zustimmung
  {
    const {api} = make({store:{"gw.ki.openhands":KEY}, SET:{aiLib:{default_provider:"openhands", default_model:"deepseek-v4.1-flash"}}});
    assert.match(api.ohBody(), /data-act="set-oh-sandbox-reinit"/, "Knopf auch ohne Zustimmung");
    await assert.rejects(() => api.ohSandboxRebuild(), e => /Zustimmung/.test(e.message));
  }

  // Ohne Anker: neue Sandbox, neuer Anker, kein Löschen einer alten Sandbox
  {
    const {api, mem, seen} = make({store:store(), routes:newSandbox("sb-neu")});
    const r = await api.ohSandboxRebuild();
    assert.equal(r.sandbox_id, "sb-neu");
    assert.equal(r.id, "conv-sb-neu");
    assert.equal(r.previous, "");
    assert.equal(seen.some(s => s.opts && s.opts.method === "DELETE"), false, "Neu initialisieren löscht nichts");
    const anchor = JSON.parse(mem.get("gw.ki.openhands.anchor"))[REPO];
    assert.equal(anchor.sandbox_id, "sb-neu");
    assert.equal(anchor.conversation_id, "conv-sb-neu");
    assert.match(anchor.title, /^Anker: ploeffler\/GhostWriter$/);
  }

  // Sandbox fehlt (MISSING): der alte Anker fällt weg, die alte Sitzung wird nicht angesprochen
  {
    const {api, mem, seen} = make({store:store({"gw.ki.openhands.anchor":anchorStore("anchor-m", "sb-m")}), routes:newSandbox("sb-m2")});
    const r = await api.ohSandboxRebuild();
    assert.equal(r.previous, "sb-m");
    assert.equal(r.sandbox_id, "sb-m2");
    assert.equal(seen.some(s => s.url.includes("sb-m") && !s.url.includes("sb-m2")), false, "die alte Sandbox wird nicht angefasst");
    assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))[REPO].sandbox_id, "sb-m2");
  }

  // Hängender Start: der Eintrag fällt weg, damit kein zweiter Start danebenläuft
  {
    const {api, mem} = make({store:store({"gw.ki.openhands.anchor":anchorStore("anchor-s", "sb-s"),
      "gw.ki.openhands.pending":JSON.stringify({[REPO]:{book:BOOK, kind:"anchor", status:"sandbox_created", at:Date.now()}})}), routes:newSandbox("sb-s2")});
    await api.ohSandboxRebuild();
    assert.equal(api.ohPendingGet(REPO, BOOK), null, "hängender Start ist weg");
    assert.equal(mem.get("gw.ki.openhands.pending"), "", "auch im Speicher");
  }

  // Alte Sitzungen werden nicht mehr geweckt: Buch- und letzte Sitzung sind vergessen
  {
    const {api, mem} = make({store:store({"gw.ki.openhands.anchor":anchorStore("anchor-r", "sb-r"),
      "gw.ki.openhands.book":JSON.stringify({[BOOK]:{conversation_id:"conv-alt", sandbox_id:"sb-r", at:1}}),
      "gw.ki.openhands.conv":JSON.stringify({id:"conv-alt", book:BOOK, at:1})}), routes:newSandbox("sb-r2")});
    await api.ohSandboxRebuild();
    assert.notEqual((api.ohSessionConv() || {}).id, "conv-alt", "die alte Sitzung ist nicht mehr eingetragen");
    assert.equal(api.ohBookGet(BOOK), null);
    assert.equal(JSON.parse(mem.get("gw.ki.openhands.conv")).id, "conv-sb-r2", "die letzte Sitzung ist die neue Anker-Sitzung, nicht die alte");
  }

  // Kontingent erschöpft: nicht gesperrt, der Versuch läuft und der Serverfehler wird erklärt
  {
    const {api, seen} = make({store:store(), routes:Object.assign(newSandbox("sb-q"), {
      "https://app.all-hands.dev/api/quota/status": json({remaining:0, daily_limit:20}),
      "https://app.all-hands.dev/api/v1/sandboxes": json({code:"daily_sandbox_limit_reached"}, 429)})});
    const q = await api.ohQuotaLoad();
    assert.equal(api.ohQuotaBlocksNewSandbox(), true, "Kontingent ist erschöpft");
    assert.match(api.ohBody(), /data-act="set-oh-sandbox-reinit"/, "Knopf bleibt trotz erschöpftem Kontingent stehen");
    assert.match(api.ohQuotaText(q), /20\/20 verbraucht/);
    await assert.rejects(() => api.ohSandboxRebuild(), e => /Sandbox-Kontingent erschöpft/.test(e.message));
    assert.ok(seen.some(s => s.opts && s.opts.method === "POST" && s.url.endsWith("/sandboxes")), "der Versuch wird nicht vorab abgefangen");
  }

  // Fehlschlag: der bisherige Anker und die Sitzungsliste bleiben erhalten
  {
    const {api, mem} = make({store:store({"gw.ki.openhands.anchor":anchorStore("anchor-f", "sb-f"),
      "gw.ki.openhands.book":JSON.stringify({[BOOK]:{conversation_id:"conv-f", sandbox_id:"sb-f", at:1}})}), routes:{
      "https://app.all-hands.dev/api/v1/sandboxes": json({}, 500)}});
    await assert.rejects(() => api.ohSandboxRebuild(), e => /HTTP 500/.test(e.message));
    assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))[REPO].sandbox_id, "sb-f", "Anker bleibt bei Fehlschlag");
    assert.equal(api.ohBookGet(BOOK).conversation_id, "conv-f", "Sitzung bleibt bei Fehlschlag");
  }
  // Fehlschlag nach der Neuanlage: Anker und Sitzung kommen zurück
  {
    const {api, mem} = make({store:store({"gw.ki.openhands.anchor":anchorStore("anchor-g", "sb-g"),
      "gw.ki.openhands.book":JSON.stringify({[BOOK]:{conversation_id:"conv-g", sandbox_id:"sb-g", at:1}})}), routes:{
      "https://app.all-hands.dev/api/v1/sandboxes": json({id:"sb-g2"}),
      "https://app.all-hands.dev/api/v1/app-conversations": json({}, 500)}});
    await assert.rejects(() => api.ohSandboxRebuild(), e => /HTTP 500/.test(e.message));
    assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))[REPO].sandbox_id, "sb-g", "Anker kommt zurück");
    assert.equal(api.ohBookGet(BOOK).conversation_id, "conv-g", "Sitzung kommt zurück");
  }

  // Der Kurzbefehl „stop, gesichert übergeben“ ist der angebotene Weg zum Sichern vorher
  {
    const {api} = make({store:store()});
    assert.match(harness.read("einstellungen-web.js"), /stop, gesichert übergeben/, "Kurzbefehl ist verdrahtet");
    assert.match(api.ohBody(), /Vorher sichern/);
  }

  console.log("neu-initialisieren.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
