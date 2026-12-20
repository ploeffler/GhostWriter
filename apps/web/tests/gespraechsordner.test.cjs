// #1509, Wahl F2 A mit C als Netz (Q432): Buchsitzungen teilen den Ordner der Bibliothek (`same`), damit kein
// Ordner je Sitzung liegen bleibt; eine lange unbenutzte Sandbox wird beim nächsten Start nach Rückfrage neu aufgebaut.
// Aufruf: node apps/web/tests/gespraechsordner.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const KEY = "oh-test-geheim-987654", REPO = "ploeffler/GhostWriter", BOOK = REPO + "#buch/a";
const S = {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a"}};
const json = (body, status) => ({status: status || 200, ok: (status || 200) < 400, json: async () => body});
const TAG = 86400000;

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), seen = [], fragen = [];
  const ctx = {
    S, SET:{aiLib:{default_provider:"openhands", default_model:"deepseek-v4.1-flash", cloud_consent:{granted:true}}},
    store:{get:k => (mem.has(k) ? mem.get(k) : null), set:(k, v) => mem.set(k, String(v))}, $:() => ({value:""}),
    esc:s => String(s), document:{addEventListener(){}, getElementById:() => null}, window:{scrollTo(){}},
    GW_PORTS:{}, console, navigator:undefined, setTimeout:f => { f(); return 0; },
    confirm: q => { fragen.push(q); return o.ja !== false; },
    fmtTime:() => "20.12.2026, 09:00",
    fetch:async (url, opts) => {
      seen.push({url, opts});
      const r = (o.routes || {})[url] || (o.routes || {})[url.split("?")[0]];
      if (typeof r === "function") return r(url, opts);
      if (r) return r;
      if (/\/app-conversations\/search\?title__contains=Anker/.test(url)) return json({items:[]});
      throw new TypeError("unerwartet: " + url);
    }
  };
  harness.settings(ctx, "SET, ohStart, ohSandboxStaleDays, OH_STALE_DAYS, ohAnchorGet, ohSandboxKey", null, ["kontingent-web.js"]);
  ctx.api.SET.aiLib = Object.assign({default_provider:"openhands", default_model:"deepseek-v4.1-flash"}, {cloud_consent:{granted:true}});
  return {api:ctx.api, mem, seen, fragen};
}
const store = extra => Object.assign({"gw.ki.openhands":KEY, "gw.ki.openhands.consent":JSON.stringify([BOOK])}, extra || {});
const anchorStore = at => ({"gw.ki.openhands.anchor":JSON.stringify({[REPO]:{conversation_id:"anchor-1", sandbox_id:"sb-7", at}})});
const startBody = seen => JSON.parse(seen.filter(s => s.opts && s.opts.method === "POST" && /\/app-conversations$/.test(s.url)).pop().opts.body);
const anlegen = seen => seen.filter(s => s.opts && s.opts.method === "POST" && /\/sandboxes$/.test(s.url)).length;
const ROUTES = {"https://app.all-hands.dev/api/v1/sandboxes?id=sb-7": json([{id:"sb-7", status:"RUNNING"}]),
  "https://app.all-hands.dev/api/v1/app-conversations": json({id:"task-r"}),
  "https://app.all-hands.dev/api/v1/app-conversations/start-tasks?ids=task-r": json([{status:"READY", app_conversation_id:"conv-r", sandbox_id:"sb-7"}])};

(async () => {
  // 1) Buchsitzung teilt den Ordner der Bibliothek: kein eigener Ordner je Sitzung (F2 A)
  {
    const {api, seen} = make({store:store(anchorStore(Date.now())), routes:ROUTES});
    assert.equal(await api.ohStart("Prüfe"), "conv-r");
    const body = startBody(seen);
    assert.equal(body.sandbox_workspace, "same", "kein Ordnerberg: der Ordner der Bibliothek wird geteilt");
    assert.equal(body.source_conversation_id, "anchor-1", "die Sitzung hängt am Anker");
    assert.equal(JSON.stringify(body).includes('"new"'), false, "nirgends mehr `new`");
  }

  // 2) Wiederholtes Anlegen: jede Sitzung bleibt im selben Ordner, nichts Neues entsteht
  {
    const {api, seen} = make({store:store(anchorStore(Date.now())), routes:ROUTES});
    for (let i = 0; i < 3; i++) await api.ohStart("Auftrag " + i);
    const bodies = seen.filter(s => s.opts && s.opts.method === "POST" && /\/app-conversations$/.test(s.url)).map(s => JSON.parse(s.opts.body));
    assert.equal(bodies.length, 3);
    assert.equal(bodies.every(b => b.sandbox_workspace === "same"), true, "drei Aufträge, ein Ordner");
    assert.equal(anlegen(seen), 0, "keine neue Sandbox");
  }

  // 3) Lange Pause: Rückfrage vor dem Neuaufbau (F2 C), ein Ja baut neu auf
  {
    const alt = Date.now() - 30 * TAG;
    const {api, seen, fragen} = make({store:store(anchorStore(alt)), routes:Object.assign({}, ROUTES, {
      "https://app.all-hands.dev/api/v1/sandboxes": json({id:"sb-neu"}),
      "https://app.all-hands.dev/api/v1/sandboxes?id=sb-neu": json([{id:"sb-neu", status:"RUNNING"}])})});
    assert.ok(api.ohSandboxStaleDays({at:alt}) >= 30, "30 Tage zählen als lange Pause");
    await api.ohStart("Prüfe");
    assert.equal(fragen.length, 1, "genau eine Rückfrage");
    assert.match(fragen[0], /seit 30 Tagen nicht benutzt/);
    assert.match(fragen[0], /Neu aufbauen\?/);
    assert.match(fragen[0], /Tagesplatz und Guthaben/, "die Kosten stehen in der Rückfrage");
    assert.equal(anlegen(seen), 1, "ein Ja baut die Sandbox neu auf");
  }

  // 4) Lange Pause und ein Nein: nichts wird neu aufgebaut, der Auftrag geht in die alte Sandbox
  {
    const alt = Date.now() - 30 * TAG;
    const {api, seen, fragen} = make({ja:false, store:store(anchorStore(alt)), routes:ROUTES});
    await api.ohStart("Prüfe");
    assert.equal(fragen.length, 1);
    assert.equal(anlegen(seen), 0, "ein Nein ändert nichts");
    assert.equal(startBody(seen).sandbox_workspace, "same", "der Auftrag läuft in der vorhandenen Sandbox");
  }

  // 5) Frische Sandbox: keine Rückfrage, kein Neuaufbau
  {
    const {api, seen, fragen} = make({store:store(anchorStore(Date.now())), routes:ROUTES});
    await api.ohStart("Prüfe");
    assert.equal(fragen.length, 0, "junge Sandbox wird nicht angerührt");
    assert.equal(anlegen(seen), 0);
    assert.equal(api.OH_STALE_DAYS, 14, "die Frist steht an einer Stelle");
  }

  // 6) Unbekannter Zeitstempel (0/Unsinn) gilt nicht als lange Pause
  {
    const {api} = make({store:store(anchorStore(1))});
    assert.equal(api.ohSandboxStaleDays({at:1}), 0, "1.1.1970 ist kein Nutzungsdatum");
  }

  console.log("gespraechsordner.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
