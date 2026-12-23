// Q471 (#1746): Sandbox und Anker nach dem Git-Connect wecken, ohne geöffnetes Buch. Dazu die Befunde aus der
// Prüfung: #1748 Fehlerwiederholung, #1749 hängende Lampe, #1750 veraltete Texte, #1751 Gesundheitsblock ohne
// Buch, #1752 Cloud-Zustimmung der Bibliothek ohne Buch. Aufruf: node apps/web/tests/wecken-ohne-buch.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const KEY = "oh-test-geheim-987654", REPO = "ploeffler/GhostWriter";
const NOBOOK = {owner:"ploeffler", repo:"GhostWriter"};
const BOOK = {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a"}};
const json = (body, status) => ({status:status || 200, ok:(status || 200) < 400, json:async () => body});
const anchor = (id, sb) => ({id, app_conversation_id:id, sandbox_id:sb, title:"Anker: ploeffler/GhostWriter",
  selected_repository:"ploeffler/GhostWriter", created_at:"2026-12-18T09:00:00Z", execution_status:"idle"});
const SEARCH = "https://app.all-hands.dev/api/v1/app-conversations/search?title__contains=Anker%3A%20ploeffler%2FGhostWriter";

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(Object.assign({"gw.ki.openhands":KEY}, o.store || {}))), seen = [], renders = [];
  const routes = Object.assign({}, o.routes || {});
  const ctx = {
    S: o.S || NOBOOK,
    SET: {aiLib:Object.assign({default_provider:"openhands", default_model:"deepseek-v4.1-flash"},
      o.consent === false ? {} : {cloud_consent:{granted:true}})},
    store:{get:k => (mem.has(k) ? mem.get(k) : null), set:(k, v) => mem.set(k, String(v))},
    $:() => null, esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    document:{addEventListener(){}, getElementById:() => null}, window:{scrollTo(){}}, GW_PORTS:{}, console,
    confirm:() => { throw new Error("kein Bestätigungsdialog im Verbindungsaufbau"); },
    setTimeout:f => { f(); return 0; },
    fmtTime:() => "18.12.2026, 10:00", errText:e => (e && (e.message || String(e))) || "Fehler",
    kiHeaderRender:() => renders.push(1),
    fetch:async (url, opts) => {
      seen.push({url, method:(opts && opts.method) || "GET"});
      const r = routes[url] || routes[url.split("?")[0]] || (Object.entries(routes).find(([k]) => url.startsWith(k)) || [])[1];
      if (typeof r === "function") return r(url, opts);
      if (r) return r;
      if (url.startsWith(SEARCH)) return json({items:[]});
      throw new TypeError("unerwartet: " + url);
    }
  };
  const api = harness.settings(ctx, "S, SET, SW, ohKey, ohConsentOk, ohConsentLoad, ohAnchorGet, ohSandboxKey, ohSandboxState, ohSandboxResume, ohAutoConnect, ohAutoConnectRun, ohAnkerRepoNeu, ohBookCheck, ohGesundheitLaden, ohBody, ohCheckGet, libCloudConsentCard, get OH_AUTO(){ return OH_AUTO; }", ["sandbox-wach-web.js"], ["kontingent-web.js"]);
  // `SET` gehört der Datei selbst; die Zustimmung wird nach dem Laden gesetzt (wie in auto-verbinden.test.cjs).
  api.SET.aiLib = Object.assign({default_provider:"openhands", default_model:"deepseek-v4.1-flash"},
    o.consent === false ? {} : {cloud_consent:{granted:true}});
  return {api, ctx, mem, seen, renders};
}
/* Ein laufender Anker mit erreichbarer Sandbox; der Bash-Weg des Agenten-Servers steht bereit. */
function laufend(o){
  o = o || {};
  const bash = [];
  const w = make(Object.assign({}, o, {routes:Object.assign({
    [SEARCH]: json({items:[anchor("conv-1", "sb-1")]}),
    "https://app.all-hands.dev/api/v1/sandboxes?id=sb-1": json({id:"sb-1", status:"RUNNING"}),
    "https://app.all-hands.dev/api/v1/app-conversations?ids=conv-1": json([{id:"conv-1", sandbox_id:"sb-1",
      conversation_url:"https://sb-1.sandbox.example/api", session_api_key:"session-key-1"}])
  }, o.routes || {})}));
  w.ctx.fetch = (orig => async (url, opts) => {
    if (String(url).endsWith("/bash/execute_bash_command")){
      bash.push({url, opts, body:JSON.parse(opts.body)});
      return json({stdout:"GW-ABGLEICH aktuell abc1234\n", stderr:"", exit_code:0});
    }
    return orig(url, opts);
  })(w.ctx.fetch);
  return Object.assign(w, {bash});
}

(async () => {
  // 1) Der Schlüssel hängt an der Bibliothek, nicht am offenen Buch (#1746)
  {
    const {api} = make();
    assert.equal(api.ohSandboxKey(), REPO, "ohne Buch trägt das Repository den Schlüssel");
    api.S.book = BOOK.book;
    assert.equal(api.ohSandboxKey(), REPO, "mit Buch derselbe Schlüssel wie ohne");
    api.S.book = null;
  }

  // 2) Nur Git verbinden, kein Buch: pausierte Sandbox wird geweckt, nichts angelegt, kein Dialog
  {
    let st = "PAUSED";
    const {api, seen, mem} = make({routes:{
      [SEARCH]: json({items:[anchor("conv-p", "sb-p")]}),
      "https://app.all-hands.dev/api/v1/sandboxes?id=sb-p": () => json({id:"sb-p", status:st}),
      "https://app.all-hands.dev/api/v1/sandboxes/sb-p/resume": () => { st = "RUNNING"; return json({id:"sb-p", status:"RUNNING"}); }}});
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "connected", "ohne Buch wird verbunden");
    assert.match(r.text, /fortgesetzt/);
    assert.ok(seen.some(s => s.url.endsWith("/sandboxes/sb-p/resume") && s.method === "POST"), "die pausierte Sandbox wird geweckt");
    assert.equal(seen.filter(s => s.method === "POST" && s.url.endsWith("/sandboxes")).length, 0, "keine neue Sandbox");
    assert.equal(JSON.parse(mem.get("gw.ki.openhands.anchor"))[REPO].sandbox_id, "sb-p", "der Anker steht unter der Bibliothek");
  }

  // 3) Zustimmung bleibt Vorbedingung: ohne sie wird nichts geweckt
  {
    const {api, seen} = make({consent:false, routes:{
      [SEARCH]: json({items:[anchor("conv-c", "sb-c")]}),
      "https://app.all-hands.dev/api/v1/sandboxes?id=sb-c": json({id:"sb-c", status:"PAUSED"}),
      "https://app.all-hands.dev/api/v1/sandboxes/sb-c/resume": json({id:"sb-c", status:"RUNNING"})}});
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "off");
    assert.match(r.text, /Zustimmung/);
    assert.equal(seen.some(s => s.url.endsWith("/resume")), false, "ohne Zustimmung kein Wecken");
  }

  // 4) Nach „Anker verbunden“ liest der Anker das Repository genau einmal neu ein (#1746)
  {
    const {api, bash, renders} = laufend();
    const r = await api.ohAutoConnect({force:true});
    assert.equal(r.state, "connected");
    assert.match(r.text, /Stand aktuell \(abc1234/, "der Stand nennt Commit und Ergebnis (#1820)");
    assert.equal(bash.length, 1, "genau ein Befehl an den Agenten-Server");
    assert.match(bash[0].body.command, /git fetch/, "git fetch, kein Modellaufruf");
    assert.match(bash[0].body.command, /git merge --ff-only/, "der Ordner wird nachgezogen, nicht nur geholt");
    assert.equal(bash[0].opts.headers["X-Session-API-Key"], "session-key-1", "Sitzungsschlüssel aus der Sitzung");
    assert.match(bash[0].url, /^https:\/\/sb-1\.sandbox\.example\/api\/bash\/execute_bash_command$/, "conversation_url endet auf /api");
    await api.ohAutoConnect({force:true});
    assert.equal(bash.length, 1, "beim zweiten Lauf kein zweites Neueinlesen");
    assert.ok(renders.length >= 1);
  }

  // 5) #1748: Ein Fehler wird nicht bei jedem Rendern wiederholt
  {
    const {api, seen} = make({routes:{[SEARCH]: json({}, 500)}});
    const r1 = await api.ohAutoConnect();
    assert.equal(r1.state, "error");
    assert.match(r1.text, /HTTP 500/);
    const n = seen.length;
    const r2 = await api.ohAutoConnect();
    assert.equal(r2.state, "error");
    assert.equal(seen.length, n, "innerhalb der Frist keine neue Anfragenserie");
    await api.ohAutoConnect({force:true});
    assert.ok(seen.length > n, "der ausdrückliche Lauf prüft wieder");
  }

  // 6) #1749: Scheitert das Fortsetzen, bleibt die Lampe nicht auf „startet“
  {
    const {api, renders} = make({routes:{
      [SEARCH]: json({items:[anchor("conv-f", "sb-f")]}),
      "https://app.all-hands.dev/api/v1/sandboxes?id=sb-f": json({id:"sb-f", status:"PAUSED"}),
      "https://app.all-hands.dev/api/v1/sandboxes/sb-f/resume": json({}, 500)}});
    const r = await api.ohAutoConnect();
    assert.equal(r.state, "error");
    assert.equal(api.ohCheckGet().sandbox, "paused", "die Lampe fällt auf den ehrlichen Stand zurück");
    assert.ok(renders.length >= 2, "die Kopfzeile wird beim Wecken und im Fehlerfall gezeichnet");
  }

  // 7) #1750: keine Texte mehr, die das Fortsetzen erst beim Senden erwarten
  {
    const {api} = make({S:BOOK});
    assert.doesNotMatch(api.ohBody(), /erst beim Senden fortgesetzt/);
    assert.match(api.ohBody(), /eine pausierte Sandbox fortsetzen/);
    const src = harness.read("einstellungen-web.js");
    assert.doesNotMatch(src, /wird erst beim Senden fortgesetzt/);
    assert.doesNotMatch(src, /wird beim Senden fortgesetzt/);
    assert.doesNotMatch(src, /Resume nur beim Senden/);
  }

  // 8) #1751: Ohne Buch kein Gesundheitsblock und kein „Gestört“; der Block verweist aufs Buch
  {
    const {api, seen} = make();
    const body = api.ohBody();
    assert.doesNotMatch(body, /gw-sw/, "kein Gesundheitsblock ohne Buch");
    assert.doesNotMatch(body, /Gestört/);
    assert.match(body, /data-act="set-open-library"/, "stattdessen „Buch öffnen“");
    assert.doesNotMatch(body, /data-act="set-oh-sandbox-reinit"/, "kein „Neu aufbauen“, das ohne Buch abbricht");
    const n = seen.length;
    assert.equal(await api.ohGesundheitLaden(), null, "ohne Buch wird nichts geladen");
    assert.equal(api.SW.daten, null, "und nichts als Fehlbild gemerkt");
    assert.equal(seen.length, n, "kein Netzaufruf für den Block");
    // mit Buch bleibt der Block stehen
    const m = make({S:BOOK});
    m.api.SW.daten = null;
    assert.match(m.api.ohBody(), /Gesundheit/);
  }

  // 9) #1751: Der Verbindungscheck nennt die Bibliothek auch ohne Buch, nicht „kein Buch geöffnet“
  {
    const {api} = make({routes:{
      "https://app.all-hands.dev/api/v1/users/me": json({email:"p@example.org"}),
      "https://app.all-hands.dev/api/v1/sandboxes/search?limit=50": json({items:[{id:"sb-1", status:"RUNNING"}]}),
      [SEARCH]: json({items:[anchor("conv-1", "sb-1")]}),
      "https://app.all-hands.dev/api/v1/sandboxes?id=sb-1": json({id:"sb-1", status:"RUNNING"})}});
    const c = await api.ohBookCheck({force:true});
    assert.equal(c.state, "ok");
    assert.doesNotMatch(c.text, /kein Buch geöffnet/);
    assert.match(c.text, /Sandbox der Bibliothek: läuft/);
  }

  // 10) #1752: Die Cloud-Zustimmung lässt sich ohne Buch erteilen und widerrufen
  {
    const {api} = make();
    const card = api.libCloudConsentCard();
    assert.match(card, /data-act="lib-cloud-consent"/, "der Haken steht in den Bibliothek-Einstellungen");
    assert.doesNotMatch(card, /Ohne geöffnetes Buch gibt es keinen Freigabe-Haken/, "der alte Hinweis ist weg");
    assert.match(card, /Gilt für alle Bücher/);
    // mit Buch bleibt der Weg in die Bucheinstellungen, der Widerspruch des Buchs hat Vorrang
    const m = make({S:BOOK});
    m.ctx.psExtraOpen = () => null;
    assert.match(m.api.libCloudConsentCard(), /Cloud-Übertragung im Buch öffnen/);
    assert.equal(m.api.ohConsentOk(), true, "Zustimmung gilt für alle Bücher");
    m.api.S.cfg = {cloud_consent:false};
    assert.equal(m.api.ohConsentOk(), false, "der Widerspruch des Buchs bleibt vorrangig");
  }

  // 11) Anschluss an die Oberfläche: der Git-Connect ruft die Verbindung, nicht erst das Buch
  {
    const boot = harness.read("boot-web.js");
    assert.match(boot, /if \(S\.owner && S\.repo && typeof ohAutoConnect === "function"\) ohAutoConnect\(\)/, "ohne Buch-Bedingung");
    assert.doesNotMatch(boot, /if \(S\.book && typeof ohAutoConnect === "function"\)/);
  }

  console.log("wecken-ohne-buch.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
