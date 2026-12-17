// Sitzungsschutz (#1460, Teil 1): Frist ab letzter Bedienung, sofortiges Abschirmen, Abmelden nur des aktiven Kontos,
// Trennung von Offline-Lesecache und ungesicherten Entwürfen, 401 und abgelaufener Token. Aufruf: node apps/web/tests/sitzungsschutz.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const A = {login:"ploeffler", user_id:11}, B = {login:"chillyconcane", user_id:22};
const flush = () => new Promise(ok => setTimeout(ok, 0));

function make(over){
  over = over || {};
  const mem = new Map(Object.entries(over.store || {})), calls = [], listeners = {}, kids = [];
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
  vm.createContext(ctx);
  vm.runInContext(["snap-web.js", "outbox-web.js", "konten-web.js", "sitzungsschutz-web.js"].map(read).join("\n") +
    "\nthis.api = {GW_PORTS, S, SITZUNG, accRead, accRemember, OB, SB};", ctx);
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

  // 2 Fristablauf: erst abschirmen, dann genau eine Formularsendung, dann abmelden.
  //   Lesecache weg; ungesicherte Änderung und Entwurf bleiben beim Konto, ein fremdes Konto sieht den Entwurf nicht.
  t = make({store:{"gw.token":"tokA"}});
  t.ctx.LAST_HDR.expires = "2030-01-01 10:00:00 UTC";
  t.api.accRemember("tokA", A);
  await t.api.GW_PORTS.snap.put("o/r", "main", "a.md", {text:"gelesen"});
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

  console.log("sitzungsschutz.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
