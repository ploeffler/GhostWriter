// #1581 (Q395): Buch-Anker – ein Gespräch je Buch in der Sandbox der Bibliothek.
// Aufruf: node apps/web/tests/buch-anker.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const REPO = "ploeffler/GhostWriter", KEY_A = REPO + "#buch/a", KEY_B = REPO + "#buch/b";
const json = (body, status) => ({status:status || 200, ok:(status || 200) < 400, json:async () => body});

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), seen = [], sends = [];
  const bruecke = {
    ohKey: () => o.key === false ? "" : "oh-geheim-123",
    ohConsentLoad: async () => {},
    ohConsentOk: () => o.consent !== false,
    ohSandboxKey: () => REPO,
    ohConsentBook: () => KEY_A,
    ohAnchorResolve: async () => o.anker === null ? null : (o.anker || {conversation_id:"conv-repo", sandbox_id:"sb-1"}),
    ohAnchorGet: () => ({conversation_id:"conv-repo", sandbox_id:"sb-1"}),
    ohSandboxState: o.stateFn || (async () => ({state:"running", sandbox_id:"sb-1"})),
    ohSandboxResume: async id => { seen.push({url:"resume:" + id}); return {success:true}; },
    ohAiConfig: async () => ({llm_model:"modell-1"}),
    ohQuotaBlocksNewSandbox: () => !!o.quotaBlocked,
    ohSandboxCreate: async () => { seen.push({url:"sandbox:create"}); return {id:"conv-repo", sandbox_id:"sb-1"}; },
    ohBookSet: (k, v) => { mem.set("book:" + k, JSON.stringify(v)); },
    ohMetric: () => {},
    chapters: () => [{sections:[{}, {}]}, {sections:[{}]}],
    otherPRs: o.otherPRs || (async () => []),
    ohFetch: async (url, opts) => {
      seen.push({url, method:(opts && opts.method) || "GET", body:opts && opts.body});
      if (o.failCreate) throw new Error("Anlegen fehlgeschlagen");
      return json({id:"task-1"});
    },
    ohWaitStart: async started => o.noStart ? {} : ({id:o.newId || "conv-anker-1", sandbox:"sb-1"}),
    ohSend: async (id, text) => { sends.push({id, text}); return {success:true}; }
  };
  const ctx = Object.assign({
    /* #1820: beim Öffnen ist `readRef` der Branch-Name, der gelesene Commit steht in `head`. */
    S:{owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a", title:"Buch A"}, readRef:"buch/a", head:"abcdef1234567890",
      cfg:{project:{title:"Buch A", author:"Peter", language:"de", book_type:"Roman", target_audience:"Erwachsene"}}, pr:null, chat:[]},
    store:{get:k => (mem.has(k) ? mem.get(k) : null), set:(k, v) => mem.set(k, String(v))},
    GW_PORTS:{}, esc:s => String(s), console
  }, bruecke);
  harness.run(ctx, ["sandbox-wach-web.js", "buch-anker-web.js"]);
  return {ctx, mem, seen, sends, api:ctx};
}

(async () => {
  // 1) Ein Schlüssel je Buch, nicht einer je Bibliothek
  {
    const {api} = make();
    assert.equal(api.buchAnkerKey(), KEY_A, "Schlüssel ist Repository plus Buch-Branch");
    api.S.book = {branch:"buch/b"};
    assert.equal(api.buchAnkerKey(), KEY_B, "anderes Buch, anderer Anker");
    api.S.book = null;
    assert.equal(api.buchAnkerKey(), "", "ohne offenes Buch kein Anker");
  }

  // 1b) Der Stand ist der Commit, nicht der Branch-Name (#1820)
  {
    const {api} = make();
    assert.equal(api.buchAnkerStand(), "abcdef1234567890", "Commit aus S.head, nicht „buch/a“");
    assert.equal(api.buchAnkerStandKurz(), "abcdef1");
    assert.equal(api.buchAnkerPlan({conversation_id:"conv-a", stand:"abcdef1234567890"}, "abcdef1234567890").aktion, "weiter");
    assert.equal(api.buchAnkerPlan({conversation_id:"conv-a", stand:"abcdef1234567890"}, "fedcba9876543210").aktion, "neu",
      "ein neuer Commit auf demselben Branch macht das Kontextpaket neu");
    api.S.head = ""; api.S.readRef = "buch/a";
    assert.equal(api.buchAnkerStand(), "buch/a", "ohne Commit bleibt der gelesene Bezug");
    const paket = api.buchAnkerPaket({sicherungen:0});
    assert.match(paket, /git fetch origin --prune && git checkout <Branch> && git merge --ff-only/, "nur vorspulen");
    assert.match(paket, /kein reset --hard/, "die Grenze steht im Paket");
    assert.doesNotMatch(paket, /&& git reset|push --force/, "nichts, was überschreibt");
  }

  // 2) Beim Seitenaufbau passiert nichts: kein Netz, kein Bauen
  {
    const {api, seen, mem} = make();
    api.GW_PORTS.afterRender("projektuebersicht", {});
    assert.equal(seen.length, 0, "kein Netzaufruf beim Aufbau");
    assert.equal(mem.has("gw.ki.buch.anker"), false, "kein Anker notiert");
    assert.equal(mem.get("gw.ki.buch.anker.gesehen"), KEY_A, "nur das offene Buch gemerkt");
  }

  // 3) Buchwechsel verwirft den Anker des vorigen Buchs, ohne Netz
  {
    const rec = {conversation_id:"conv-a", sandbox_id:"sb-1", stand:"abcdef1234567890", at:Date.now()};
    const {api, mem, seen} = make({store:{"gw.ki.buch.anker":JSON.stringify({[KEY_A]:rec}), "gw.ki.buch.anker.gesehen":KEY_A}});
    api.S.book = {branch:"buch/b"};
    assert.equal(api.buchAnkerWach(), KEY_A, "Wechsel gemeldet");
    assert.equal(api.buchAnkerGet(KEY_A), null, "Anker von Buch A verworfen");
    assert.equal(seen.length, 0, "Verwerfen kostet keinen Netzaufruf");
    assert.equal(mem.get("gw.ki.buch.anker.gesehen"), KEY_B, "neues Buch gemerkt");

    api.S.book = {branch:"buch/a"};
    assert.equal(api.buchAnkerWach(), "", "zurück zu A ist kein Wechsel mit Anker");
  }

  // 4) Nur ein Gespräch je Buch: erster Bau, danach Wiederverwendung
  {
    const {api, seen, mem} = make();
    const a = await api.buchAnkerBereit();
    assert.equal(a.aktion, "neu");
    assert.equal(a.id, "conv-anker-1");
    const posts = seen.filter(s => s.url.endsWith("/app-conversations"));
    assert.equal(posts.length, 1, "genau ein Gespräch gebaut");
    const body = JSON.parse(posts[0].body);
    assert.equal(body.sandbox_workspace, "same", "teilt den Ordner der Bibliothek, kein eigener Checkout (V3)");
    assert.equal(body.source_conversation_id, "conv-repo", "hängt am Anker der Bibliothek");
    assert.equal(body.sandbox_id, "sb-1", "keine neue Sandbox");
    assert.equal(body.selected_branch, "buch/a");
    const paket = body.initial_message.content[0].text;
    assert.match(paket, /BUCH-ANKER ploeffler\/GhostWriter#buch\/a/);
    assert.match(paket, /Stand des Buch-Branches: abcdef1/);
    assert.match(paket, /Branch im Arbeitsordner: buch\/a/, "das Paket nennt den Branch");
    assert.match(paket, /git fetch origin --prune && git checkout <Branch> && git merge --ff-only/,
      "das Paket sagt, wie der Branch im Ordner auf den neuen Stand kommt (#1820)");
    assert.match(paket, /Gliederung: 2 Kapitel, 3 Abschnitte/);
    assert.match(paket, /ein Schreiber im Arbeitsordner/, "V3-Regel steht im Paket");
    assert.equal(/Manuskript/.test(paket), false, "kein Buchtext im Paket");
    assert.equal(JSON.parse(mem.get("gw.ki.buch.anker"))[KEY_A].conversation_id, "conv-anker-1", "Anker notiert");

    const b = await api.buchAnkerBereit();
    assert.equal(b.aktion, "weiter", "zweiter Aufruf baut nicht neu");
    assert.equal(seen.filter(s => s.url.endsWith("/app-conversations")).length, 1, "weiterhin ein Gespräch");
  }

  // 5) Buchstand geändert: frisches Kontextpaket, altes Gespräch wird nicht weiterbenutzt
  {
    const alt = {conversation_id:"conv-alt", sandbox_id:"sb-1", stand:"0000000", at:1};
    const {api, mem} = make({store:{"gw.ki.buch.anker":JSON.stringify({[KEY_A]:alt})}, newId:"conv-neu"});
    const r = await api.buchAnkerBereit();
    assert.equal(r.aktion, "neu");
    assert.equal(r.grund, "Buchstand hat sich geändert");
    assert.equal(r.id, "conv-neu");
    const o = JSON.parse(mem.get("gw.ki.buch.anker"));
    assert.equal(Object.keys(o).length, 1, "nur ein Anker je Buch");
    assert.equal(o[KEY_A].conversation_id, "conv-neu");
    assert.equal(o[KEY_A].stand, "abcdef1234567890", "Stand des neuen Pakets");
  }

  // 6) Ohne Sandbox und mit erschöpftem Kontingent: nichts anlegen, Hinweis nennen
  {
    const {api, seen} = make({anker:null, quotaBlocked:true});
    const r = await api.buchAnkerBereit();
    assert.equal(r.aktion, "kontingent");
    assert.match(r.hinweis, /Kontingent/);
    assert.equal(seen.filter(s => s.url === "sandbox:create").length, 0, "ohne Kontingent keine Sandbox");
    assert.equal(seen.filter(s => s.url.endsWith("/app-conversations")).length, 0, "keine Sitzung ohne Sandbox");
  }

  // 6b) Ohne Sandbox, aber mit Kontingent: der erste Auftrag legt sie an und baut den Anker darin
  {
    const {api, seen, mem} = make({anker:null});
    const r = await api.buchAnkerBereit();
    assert.equal(seen.filter(s => s.url === "sandbox:create").length, 1, "Sandbox der Bibliothek angelegt");
    assert.equal(r.aktion, "neu");
    const body = JSON.parse(seen.filter(s => s.url.endsWith("/app-conversations")).pop().body);
    assert.equal(body.sandbox_workspace, "same", "Anker teilt den Ordner der Bibliothek");
    assert.equal(body.sandbox_id, "sb-1");
    assert.equal(JSON.parse(mem.get("gw.ki.buch.anker"))[KEY_A].conversation_id, "conv-anker-1");
  }

  // 7) Sandbox fehlt: Hinweis auf „Sandbox anlegen“ (mit Kosten), nichts anlegen (#1677)
  {
    const {api, seen} = make({stateFn:async () => ({state:"missing"})});
    const r = await api.buchAnkerBereit();
    assert.equal(r.aktion, "sandbox-fehlt");
    assert.match(r.hinweis, /Sandbox anlegen/);
    assert.match(r.hinweis, /Kosten/);
    assert.match(r.hinweis, /von selbst wird nichts angelegt/);
    assert.equal(seen.filter(s => s.url.endsWith("/app-conversations")).length, 0);
  }

  // 8) Pausierte Sandbox wird geweckt, dann gebaut
  {
    const {api, seen} = make({stateFn:async () => ({state:"paused", sandbox_id:"sb-1"})});
    const r = await api.buchAnkerBereit();
    assert.equal(r.aktion, "neu");
    assert.deepEqual(seen.filter(s => /^resume:/.test(s.url)).map(s => s.url), ["resume:sb-1"], "Sandbox vorher geweckt");
  }

  // 9) Senden geht über den Anker des Buchs
  {
    const {api, sends} = make();
    const r = await api.buchAnkerSenden("Wo stehe ich?");
    assert.equal(r.ok, true);
    assert.deepEqual(sends, [{id:"conv-anker-1", text:"Wo stehe ich?"}], "Frage landet im Buch-Anker");
    const leer = await api.buchAnkerSenden("   ");
    assert.equal(leer.ok, false, "leere Frage wird nicht gesendet");
    assert.equal(sends.length, 1);
  }

  // 10) Ohne Schlüssel oder Zustimmung: nichts bauen
  {
    const a = make({key:false}), b = make({consent:false});
    assert.equal((await a.api.buchAnkerBereit()).aktion, "ohne-schlüssel");
    assert.equal(a.seen.length, 0);
    assert.equal((await b.api.buchAnkerBereit()).aktion, "ohne-zustimmung");
    assert.equal(b.seen.length, 0);
  }

  // 11) Wächter: Text je Zustand, Wecken nur bei „paused“
  {
    const {api, seen} = make({stateFn:async () => ({state:"running", sandbox_id:"sb-1"})});
    assert.equal(api.sandboxWachText("running"), "Sandbox ist bereit.");
    assert.equal(api.sandboxWachText("missing"), "Sandbox ist nicht mehr vorhanden.");
    assert.equal(api.sandboxWachWeckenNoetig("paused"), true);
    assert.equal(api.sandboxWachWeckenNoetig("running"), false);
    const r = await api.sandboxWachPruefen({conversation_id:"c", sandbox_id:"sb-1"});
    assert.equal(r.state, "running");
    assert.equal(seen.length, 0, "laufende Sandbox wird nicht geweckt");
  }

  // 12) Anschluss für die Oberfläche
  {
    const {api, sends} = make();
    assert.equal(typeof api.GW_PORTS.buchAnker.senden, "function", "die Oberfläche erreicht den Anker über GW_PORTS");
    const r = await api.GW_PORTS.buchAnker.senden("Kurzfassung des Buchs?");
    assert.equal(r.ok, true);
    assert.equal(sends.length, 1);
    assert.match(api.GW_PORTS.buchAnker.paket(), /^BUCH-ANKER /);
  }

  // 13) Der Chat-Knopf im Abschnitt sendet über den Anker, nicht an ihm vorbei
  {
    const fs = require("node:fs"), path = require("node:path");
    const src = fs.readFileSync(path.join(__dirname, "..", "abschnitt-breit-web.js"), "utf8");
    assert.match(src, /GW_PORTS\.buchAnker/, "der Chat kennt den Buch-Anker");
    assert.match(src, /anker\.senden\(prompt\)/, "der Chat sendet über den Anker");
    assert.match(src, /anker\.verwerfen\(\)/, "„Neuer Chat“ verwirft den Anker und baut ihn neu");
    const {api} = make({store:{"gw.ki.buch.anker":JSON.stringify({[KEY_A]:{conversation_id:"conv-alt", sandbox_id:"sb-1", stand:"abcdef1234567890", at:1}})}});
    assert.equal(api.GW_PORTS.buchAnker.verwerfen(), true, "Verwerfen meldet den entfernten Anker");
    assert.equal(api.GW_PORTS.buchAnker.get(KEY_A), null, "danach ist der Anker weg");
  }

  console.log("buch-anker.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
