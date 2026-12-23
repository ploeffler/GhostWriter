// Sitzungsschutz (#1460, Teil 1): Frist ab letzter Bedienung, sofortiges Abschirmen, Abmelden nur des aktiven Kontos,
// Trennung von Offline-Lesecache und ungesicherten Entwürfen, 401 und abgelaufener Token. Aufruf: node apps/web/tests/sitzungsschutz.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const A = {login:"ploeffler", user_id:11}, B = {login:"chillyconcane", user_id:22};
const flush = () => new Promise(ok => setTimeout(ok, 0));

function make(over){
  over = over || {};
  const mem = over.mem || new Map(Object.entries(over.store || {})), calls = [], listeners = {}, kids = [];
  const el = tag => ({tagName:tag, id:"", style:{}, attrs:{}, kids:[], innerHTML:"", value:"", html:"",
    setAttribute(k, v){ this.attrs[k] = v; }, removeAttribute(k){ delete this.attrs[k]; },
    appendChild(c){ c.parent = this; this.kids.push(c); }, insertAdjacentHTML(pos, h){ this.html = pos === "afterbegin" ? h + this.html : this.html + h; },
    remove(){ this.entfernt = true; if (this.parent){ const i = this.parent.kids.indexOf(this); if (i >= 0) this.parent.kids.splice(i, 1); } },
    dispatchEvent(){ this.events = (this.events || 0) + 1; }});
  const body = el("body"), app = el("div"), one = el("div"), els = {};
  app.querySelector = sel => sel === ".one" ? one : null;
  els.app = app; els.one = one;
  const findEl = id => els[id] || body.kids.find(k => k.id === id) || null;
  const ctx = {
    store:{get:k => mem.has(k) ? mem.get(k) : null, set:(k, v) => { mem.set(k, v); }},
    TOKEN_KEY:"gw.token", LAST_HDR:{expires:""},
    S:{files:new Map(), owner:"o", repo:"r", login:"", role:null, lib:null, book:null, view:"", sec:null, secFile:null, idx:null, pr:null, msg:null, series:null, chap:null},
    esc:String, deDate:x => x, errText:e => (e && e.message) || String(e), crumbs(){}, msgBox:() => "", confirm:() => true,
    show:(v) => { calls.push({show:v}); ctx.S.view = v; return Promise.resolve(); },
    loadRepo:async() => {}, clearWebAccount(){ calls.push({clearWebAccount:true}); },
    chapters:() => [], navigator:{}, NET:{online:true, github:true},
    GW_PORTS:{git:{clearAccount(){ calls.push({clearAccount:true}); }, account:async() => ({login:"ploeffler", user_id:11, key:"k"}), accountKey:async() => "k"}, views:{}, afterRender:null},
    document:{hidden:false, activeElement:null, body, createElement:el, getElementById:findEl,
      addEventListener:(n, f) => { (listeners[n] = listeners[n] || []).push(f); }},
    window:{addEventListener:(n, f) => { (listeners["w:" + n] = listeners["w:" + n] || []).push(f); }, fetch:over.fetch || (async() => ({status:200}))},
    setInterval:() => 0, clearInterval(){}, setTimeout, clearTimeout,
    Event:function(t){ this.type = t; },
    JSON, Number, String, Object, Array, Date, Map, Set, RegExp, Promise, Math, Error, console
  };
  ctx.$ = id => findEl(id);
  ctx.token = () => ctx.store.get("gw.token") || "";
  if (over.ki){
    ctx.document.documentElement = {style:{setProperty(){}}};
    ctx.document.body.style = {};
    ctx.getFile = async () => { throw {code:"http_404"}; };
    ctx.window.jsyaml = {load:() => null, dump:() => ""};
    ctx.GW_PORTS.git.repoInfo = over.repoInfo || (async () => ({private:true}));
    ctx.fetch = over.fetchKi || (async () => ({status:200, ok:true, json:async() => ({})}));
  }
  vm.createContext(ctx);
  const dateien = ["snap-web.js", "outbox-web.js", "konten-web.js"]
    .concat(over.ki ? ["ai/provider-core-web.js", "ai/executor-web.js", "ai/lauf-anschluss-web.js", "einstellungen-web.js"] : [], ["sitzungsschutz-web.js"]);
  const namen = "GW_PORTS, S, SITZUNG, accRead, accRemember, OB, SB" + (over.ki ? ", SET, sitzungSichernAnschluss, sitzungSichernWarteSet, sitzungSichernTaktSet, ohBookSet" : "");
  vm.runInContext(dateien.map(read).join("\n") + "\nthis.api = {" + namen + "};", ctx);
  const fire = (name, ...args) => (listeners[name] || []).map(f => f(...args));
  return {ctx, api:ctx.api, mem, calls, fire, findEl, one, els};
}

(async () => {
  // 1 Frist: Vorgabe 30 Minuten, 15/60/120/aus wählbar; die Karte erklärt den Weg über GitHub und OpenHands, ohne fremde Geräte zu behaupten
  let t = make();
  let Z = t.api.GW_PORTS.sitzung;
  assert.equal(Z.minuten(), 30, "Vorgabe ist 30 Minuten");
  assert.equal(Z.setzen(15), 15); assert.equal(t.mem.get("gw.sitzung.frist"), "15");
  assert.equal(Z.setzen(120), 120); assert.equal(Z.setzen(0), 0, "aus ist wählbar");
  assert.equal(Z.setzen(7), 30, "ungültige Werte fallen auf die Vorgabe zurück");
  const karte = Z.karte();
  ["15 Minuten", "30 Minuten", "1 Stunde", "2 Stunden", "aus"].forEach(v => assert.ok(karte.includes(">" + v + "</option>"), v));
  assert.match(karte, /Automatisch abmelden nach/);
  assert.match(karte, /Auf allen Geräten abmelden/);
  assert.match(karte, /github\.com\/settings\/personal-access-tokens/);
  assert.match(karte, /github\.com\/settings\/tokens/);
  assert.match(karte, /app\.all-hands\.dev\/settings/);
  assert.match(karte, /meldet nur dieses Gerät ab/);
  assert.match(karte, /lassen sich hier nicht abmelden/);
  assert.match(karte, /bekannten Repositories/);
  assert.doesNotMatch(karte, /Repository-Verlauf/, "die Namen der Repositories bleiben (#1816)");

  // 2 Fristablauf: erst abschirmen, dann genau eine Formularsendung, dann abmelden.
  //   Lesecache weg; ungesicherte Änderung und Entwurf bleiben beim Konto, ein fremdes Konto sieht den Entwurf nicht.
  t = make({store:{"gw.token":"tokA"}});
  t.ctx.LAST_HDR.expires = "2030-01-01 10:00:00 UTC";
  t.api.accRemember("tokA", A);
  await t.api.GW_PORTS.snap.put("o/r", "main", "a.md", {text:"gelesen"});
  t.mem.set("gw.repos.11", '[{"repo":"o/zuletzt","lastUsed":1}]');
  await t.api.GW_PORTS.outbox.add({repo:"o/r", book:{branch:"buch/x"}, files:[{path:"a.md", content:"wartet"}], seen:{}, message:"M"});
  t.api.S.view = "section"; t.api.S.sec = {id:"s1", path:"chapters/01/sec.md", title:"Erster Abschnitt"};
  t.api.S.secFile = {text:"ALT"}; t.api.S.book = {branch:"buch/x"};
  t.els["gw-ms"] = {value:"NEU getippt", dispatchEvent(){}}; t.els["gw-goal"] = {value:"Ziel"}; t.els["gw-summary"] = {value:"Kurz"};
  let sendungen = 0, abgeschirmt = false;
  Z = t.api.GW_PORTS.sitzung;
  Z.sichern = async () => { sendungen++; abgeschirmt = !!t.findEl("gw-sitzung-schirm"); return {ok:true, text:"Im Arbeits-Branch gesichert."}; };
  Z.setzen(15);
  t.api.SITZUNG.last = Date.now() - 16 * 60000;
  await Z.tick();
  assert.equal(sendungen, 1, "genau eine Formularsendung");
  assert.ok(abgeschirmt, "die Oberfläche ist abgeschirmt, bevor gesichert wird");
  assert.equal(t.mem.get("gw.token"), "", "Token des aktiven Kontos ist entfernt");
  assert.equal(t.api.accRead().length, 0, "nur das aktive Konto ist abgemeldet");
  assert.equal((await t.api.SB.all()).length, 0, "Offline-Lesecache ist gelöscht");
  assert.equal(t.mem.get("gw.repos.11"), '[{"repo":"o/zuletzt","lastUsed":1}]', "die Namen der bekannten Repositories bleiben beim Abmelden");
  const ob = await t.api.OB.all();
  assert.equal(ob.length, 1); assert.equal(ob[0].user_id, 11, "ungesicherte Änderung bleibt beim Konto");
  const entw = Z.entwuerfe(11);
  assert.equal(entw.length, 1); assert.equal(entw[0].text, "NEU getippt"); assert.equal(entw[0].path, "chapters/01/sec.md");
  assert.equal(entw[0].goal, "Ziel"); assert.equal(entw[0].branch, "buch/x");
  assert.equal(Z.entwuerfe(22).length, 0, "fremdes Konto sieht den Entwurf nicht");
  assert.ok(t.calls.some(c => c.show === "connect"), "danach die Anmeldung");
  assert.match(t.api.S.msg.html, /Nach 15 Minuten ohne Eingabe abgemeldet/);
  assert.match(t.api.S.msg.html, /Im Arbeits-Branch gesichert/);
  assert.match(t.api.S.msg.html, /Erster Abschnitt/);
  assert.equal(t.findEl("gw-sitzung-schirm"), null, "Abschirmung wird nach dem Abmelden entfernt");
  assert.equal(t.api.SITZUNG.abgeschirmt, false);
  assert.equal(t.api.S.book, null, "das Buch ist nicht mehr sichtbar");
  assert.doesNotMatch(JSON.stringify(entw), /tokA/, "kein Token im Entwurf");

  // 3 Kein Sendeversuch, aber trotzdem abgemeldet: offline, abgelehnter KI-Schlüssel, fehlender Anschluss, abgelaufener Token
  const faelle = [
    ["offline", c => { c.ctx.NET.online = false; }, /keine Verbindung/],
    ["oh_abgelehnt", c => { c.mem.set("gw.sitzung.ohAbgelehnt", "1"); }, /KI-Schlüssel abgelehnt/],
    ["kein_anschluss", () => {}, /nicht angeschlossen/]
  ];
  for (const [name, setup, text] of faelle){
    const c = make({store:{"gw.token":"tokA"}});
    c.api.accRemember("tokA", A);
    if (name !== "kein_anschluss") c.api.GW_PORTS.sitzung.sichern = async () => { throw new Error("darf nicht gesendet werden"); };
    setup(c);
    c.api.GW_PORTS.sitzung.setzen(15);
    c.api.SITZUNG.last = Date.now() - 16 * 60000;
    await c.api.GW_PORTS.sitzung.tick();
    assert.equal(c.mem.get("gw.token"), "", name + ": trotzdem abgemeldet");
    assert.ok(c.calls.some(x => x.show === "connect"), name + ": Anmeldung erscheint");
    assert.match(c.api.S.msg.html, /nicht möglich/, name + ": Fehlschlag wird benannt");
    assert.match(c.api.S.msg.html, text, name + ": Grund steht im Klartext");
  }

  // Abgelaufener Token während der Arbeit: der Timer meldet ab, ohne Sendeversuch
  t = make({store:{"gw.token":"tokA"}});
  t.mem.set("gw.accounts", JSON.stringify([{login:"ploeffler", user_id:11, token:"tokA", expires:"2020-01-01 10:00:00 UTC", added:1}]));
  t.api.GW_PORTS.sitzung.sichern = async () => { throw new Error("darf nicht gesendet werden"); };
  await t.api.GW_PORTS.sitzung.tick();
  assert.equal(t.mem.get("gw.token"), "", "abgelaufener Token wird nicht weiter verwendet");
  assert.ok(t.calls.some(c => c.show === "connect"));
  assert.match(t.api.S.msg.html, /abgelaufen/);

  // 4 401 von GitHub: nicht das Buch, sondern die Anmeldung
  t = make({store:{"gw.token":"tokA"}});
  t.api.accRemember("tokA", A);
  t.ctx.GW_PORTS.git.account = async () => { throw {code:"http_401", status:401, message:"Bad credentials"}; };
  await t.api.GW_PORTS.sitzung.pruefen();
  assert.equal(t.mem.get("gw.token"), "");
  assert.ok(t.calls.some(c => c.show === "connect"));
  assert.match(t.api.S.msg.html, /abgelehnt/);

  // Auch mitten in einer Aktion: jede 401-Antwort von api.github.com führt zur Anmeldung
  t = make({store:{"gw.token":"tokA"}, fetch:async() => ({status:401})});
  t.api.accRemember("tokA", A);
  t.ctx.GW_PORTS.git.account = async () => ({login:"ploeffler", user_id:11, key:"k"});
  await t.api.GW_PORTS.sitzung.start();
  await t.ctx.window.fetch("https://api.github.com/user");
  await flush(); await flush();
  assert.equal(t.mem.get("gw.token"), "", "401 beim Lesen meldet ab");
  assert.ok(t.calls.some(c => c.show === "connect"));

  // 5 Genau ein Abmeldevorgang: zwei Auslöser teilen sich denselben Vorgang
  t = make({store:{"gw.token":"tokA"}});
  t.api.accRemember("tokA", A);
  let n = 0;
  t.api.GW_PORTS.sitzung.sichern = async () => { n++; await flush(); return {ok:true}; };
  const p1 = t.api.GW_PORTS.sitzung.abmelden({grund:"frist"}), p2 = t.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  await Promise.all([p1, p2]);
  assert.equal(n, 1, "nur eine Formularsendung");
  assert.equal(t.calls.filter(c => c.show === "connect").length, 1, "nur ein Abmelden");

  // 6 Konflikt und Zeitüberschreitung: abmelden, aber nichts als gesichert melden und den Entwurf behalten
  t = make({store:{"gw.token":"tokA"}});
  t.api.accRemember("tokA", A);
  t.api.S.view = "section"; t.api.S.sec = {id:"s1", path:"chapters/01/sec.md", title:"Abschnitt"}; t.api.S.secFile = {text:"ALT"};
  t.api.S.book = {branch:"buch/x"}; t.els["gw-ms"] = {value:"NEU", dispatchEvent(){}};
  t.api.GW_PORTS.sitzung.sichern = async () => ({ok:false, reason:"konflikt", text:"Konflikt: dieselbe Stelle wurde auf GitHub geändert."});
  await t.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(t.mem.get("gw.token"), "");
  assert.match(t.api.S.msg.html, /Konflikt/);
  assert.equal(t.api.GW_PORTS.sitzung.entwuerfe(11).length, 1, "Entwurf bleibt beim Fehlschlag erhalten");

  t = make({store:{"gw.token":"tokA"}});
  t.api.accRemember("tokA", A);
  t.api.GW_PORTS.sitzung.grenze(30);
  t.api.GW_PORTS.sitzung.sichern = () => new Promise(() => {});
  await t.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(t.mem.get("gw.token"), "", "die Frist wartet nicht auf das Netz");
  assert.match(t.api.S.msg.html, /Zeitüberschreitung/);

  // 7 Abgelaufener Token wird vor der Nutzung erkannt
  t = make({store:{"gw.token":"tokA"}});
  t.mem.set("gw.accounts", JSON.stringify([{login:"ploeffler", user_id:11, token:"tokA", expires:"2020-01-01 10:00:00 UTC", added:1}]));
  t.ctx.GW_PORTS.git.account = async () => { throw new Error("darf nicht gefragt werden"); };
  await t.api.GW_PORTS.sitzung.pruefen();
  assert.equal(t.mem.get("gw.token"), "");
  assert.match(t.api.S.msg.html, /abgelaufen/);
  assert.doesNotMatch(t.api.S.msg.html, /tokA/);

  // 8 Teil 2: „Session sichern“ über die vorhandene KI-Verbindung. Genau eine Sendung, Erfolg nur mit
  //   bestätigter Speicherung (Commit und Ziel), danach wird in jedem Fall abgemeldet.
  const CONV = "conv-1", SB = "sb-1";
  const antwort = (status, body) => ({status:status || 200, ok:(status || 200) < 400, json:async () => body});
  const bestaetigung = (text, at) => ({kind:"MessageEvent", source:"assistant", created_at:new Date(at || Date.now()).toISOString(),
    llm_message:{role:"assistant", content:[{type:"text", text}]}});
  const konto = {"gw.token":"tokA", "gw.ki.openhands":"oh-key",
    "gw.ki.openhands.book":JSON.stringify({"o/r#buch/x":{conversation_id:CONV, sandbox_id:SB, at:1}})};
  function ki(over){
    over = over || {};
    const gesendet = [], ev = over.events, rest = Object.assign({}, over);
    delete rest.store;
    const t = make(Object.assign(rest, {ki:true, mem:over.mem, store:Object.assign({}, konto, over.store || {}), fetchKi: over.fetchKi || (async (url, opts) => {
      const u = String(url);
      if (/\/app-conversations\?ids=/.test(u)) return antwort(200, [{id:CONV, sandbox_id:SB, sandbox_status:"RUNNING", execution_status:"idle"}]);
      if (/\/send-message$/.test(u)){ gesendet.push(JSON.parse(opts.body)); return antwort(200, {success:true}); }
      if (/\/events\/search/.test(u)) return antwort(200, {items:typeof ev === "function" ? ev(gesendet.length) : (ev || [])});
      if (/\/app-conversations\/search/.test(u)) return antwort(200, {items:over.anker || []});
      if (/\/sandboxes\?id=/.test(u)){ const id = decodeURIComponent(u.split("id=")[1]); return antwort(200, [{id, sandbox_id:id}]); }
      if (/\/users\/me/.test(u)) return antwort(200, {email:"peter@example.org"});
      throw new TypeError("unerwartet: " + u);
    })}));
    t.gesendet = gesendet;
    t.api.SET.aiLib = Object.assign({cloud_consent:{granted:true}}, over.aiLib || {});
    t.api.SET.aiLibFor = "o/r";
    return t;
  }
  const texte = k => k.gesendet.map(x => x.content.map(c => c.text).join(""));

  // 8a Erfolg: eine Sendung mit genau „Session sichern“, Bestätigung mit Commit und Ziel, dann abgemeldet
  let k = ki({events:() => [bestaetigung("Session gesichert: Commit abc1234def5678 in buch/x, PR #9.")]});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.gesendet.length, 1, "genau eine Sendung");
  assert.deepEqual(texte(k), ["Session sichern"], "der Prompt lautet genau „Session sichern“");
  assert.equal(k.mem.get("gw.token"), "", "abgemeldet");
  assert.ok(k.calls.some(c => c.show === "connect"), "Anmeldung erscheint");
  assert.match(k.api.S.msg.html, /gesichert: Commit abc1234def5678 in buch\/x/, "Commit und Ziel werden bestätigt");
  assert.equal(k.mem.get("gw.sitzung.sichern") || "", "", "die Sperre ist wieder frei");

  // 8b Bloßer Sendestatus ist keine Bestätigung: abmelden, nichts als gesichert melden
  k = ki({events:() => []});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  k.api.sitzungSichernWarteSet(60); k.api.sitzungSichernTaktSet(10);
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.gesendet.length, 1);
  assert.equal(k.mem.get("gw.token"), "");
  assert.doesNotMatch(k.api.S.msg.html, /gesichert: Commit/, "ein Sendestatus gilt nicht als Speicherung");
  assert.match(k.api.S.msg.html, /nicht bestätigt|Zeitüberschreitung/);

  // 8c Offline: nichts senden, trotzdem abmelden
  k = ki({events:() => [bestaetigung("Session gesichert: Commit abc1234 in buch/x.")]});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  k.ctx.NET.online = false;
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.gesendet.length, 0, "offline wird nichts gesendet");
  assert.equal(k.mem.get("gw.token"), "");
  assert.match(k.api.S.msg.html, /keine Verbindung/);

  // 8d 401 beim Senden: abmelden, Schlüssel als abgelehnt merken, kein zweiter Versuch
  k = ki({fetchKi:async url => {
    const u = String(url);
    if (/\/app-conversations\?ids=/.test(u)) return antwort(200, [{id:CONV, sandbox_id:SB, sandbox_status:"RUNNING"}]);
    if (/\/send-message$/.test(u)) return antwort(401, {});
    return antwort(200, {items:[]});
  }});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.gesendet.length, 0);
  assert.equal(k.mem.get("gw.token"), "");
  assert.match(k.api.S.msg.html, /abgelehnt/);
  assert.equal(k.mem.get("gw.sitzung.ohAbgelehnt"), "1", "der abgelehnte Schlüssel wird gemerkt");

  // 8e Gemerkter Schlüssel: kein Sendeversuch mehr
  k = ki({store:{"gw.sitzung.ohAbgelehnt":"1"}, events:() => [bestaetigung("Session gesichert: Commit abc1234 in buch/x.")]});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.gesendet.length, 0);
  assert.match(k.api.S.msg.html, /KI-Schlüssel abgelehnt/);

  // 8f Keine Sitzung (kein Schlüssel, kein Anker): nichts senden, abmelden
  k = ki({store:{"gw.ki.openhands":""}});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.gesendet.length, 0);
  assert.equal(k.mem.get("gw.token"), "");
  assert.match(k.api.S.msg.html, /keine Sitzung|keine offene Sitzung/);

  // 8g Konflikt: zwei verschiedene Sandbox-Anker, kein Ziel – nichts senden, abmelden
  const anker = ["s1", "s2"].map((sb, i) => ({id:"c" + i, sandbox_id:sb, title:"Anker: o/r", selected_repository:"o/r", created_at:new Date().toISOString()}));
  k = ki({store:{"gw.ki.openhands.book":""}, anker});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.gesendet.length, 0, "bei unklarem Ziel wird nichts gesendet");
  assert.equal(k.mem.get("gw.token"), "");
  assert.match(k.api.S.msg.html, /Mehrere verschiedene Sandbox-Anker|Ziel unklar/);

  // 8h Bestätigung für ein anderes Ziel oder „nicht gesichert“: nicht als gesichert melden
  k = ki({events:() => [bestaetigung("Session gesichert: Commit abc1234 in buch/y.")]});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  k.api.sitzungSichernWarteSet(60); k.api.sitzungSichernTaktSet(10);
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.mem.get("gw.token"), "");
  assert.doesNotMatch(k.api.S.msg.html, /gesichert: Commit/);
  assert.match(k.api.S.msg.html, /anderes Ziel/);

  k = ki({events:() => [bestaetigung("Nicht gesichert: der Upload ist fehlgeschlagen.")]});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.mem.get("gw.token"), "");
  assert.match(k.api.S.msg.html, /nichts gesichert/);

  // 8i Öffentliches Repository: keine Gesprächsinhalte dorthin, abmelden
  k = ki({repoInfo:async () => ({private:false}), events:() => [bestaetigung("Session gesichert: Commit abc1234 in buch/x.")]});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.gesendet.length, 0);
  assert.equal(k.mem.get("gw.token"), "");
  assert.match(k.api.S.msg.html, /öffentlich/);

  // 8j Zeitablauf: die Frist wartet nicht auf die Bestätigung, abgemeldet wird trotzdem
  k = ki({events:() => []});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  k.api.GW_PORTS.sitzung.grenze(40); k.api.sitzungSichernWarteSet(5000);
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.mem.get("gw.token"), "");
  assert.match(k.api.S.msg.html, /Zeitüberschreitung/);

  // 8l Eine schon vorhandene Bestätigung zählt nicht, auch wenn die Uhr des Servers vorausgeht
  const alt = Object.assign(bestaetigung("Session gesichert: Commit abc1234 in buch/x.", Date.now()), {id:"e-alt"});
  k = ki({events:() => [alt]});
  k.api.S.book = {branch:"buch/x"};
  k.api.accRemember("tokA", A);
  k.api.sitzungSichernWarteSet(60); k.api.sitzungSichernTaktSet(10);
  await k.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  assert.equal(k.gesendet.length, 1);
  assert.equal(k.mem.get("gw.token"), "");
  assert.doesNotMatch(k.api.S.msg.html, /gesichert: Commit/, "eine alte Bestätigung gilt nicht als neue Speicherung");
  assert.match(k.api.S.msg.html, /nicht bestätigt|Zeitüberschreitung/);

  // 8k Zwei Tabs teilen den Speicher: der zweite Tab sendet nicht ein zweites Mal
  const mem = new Map(Object.entries(konto)), doppelt = [];
  const tabA = ki({mem, events:() => []}), tabB = ki({mem, events:() => []});
  tabA.api.sitzungSichernWarteSet(400); tabA.api.sitzungSichernTaktSet(20);
  tabA.api.S.book = {branch:"buch/x"}; tabB.api.S.book = {branch:"buch/x"};
  tabA.api.accRemember("tokA", A); tabB.api.accRemember("tokA", A);
  const laeuft = tabA.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  await new Promise(done => setTimeout(done, 50));
  await tabB.api.GW_PORTS.sitzung.abmelden({grund:"frist"});
  await laeuft;
  doppelt.push(tabA.gesendet.length, tabB.gesendet.length);
  assert.equal(doppelt[0] + doppelt[1], 1, "genau eine Sendung über beide Tabs");
  assert.equal(doppelt[1], 0, "der zweite Tab sendet nichts");
  assert.match(tabB.api.S.msg.html, /läuft bereits/);
  assert.equal(tabA.mem.get("gw.token"), "", "beide melden ab");

  console.log("sitzungsschutz.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
