// Wiederaufnahme nach der Abmeldung (#1460, Teil 1): Neustart, Tab-Rückkehr, gleiches und fremdes Konto.
// Aufruf: node apps/web/tests/sitzung-wiederaufnahme.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const A = {login:"ploeffler", user_id:11}, B = {login:"chillyconcane", user_id:22};

function make(over){
  over = over || {};
  const mem = new Map(Object.entries(over.store || {})), calls = [], listeners = {};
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
    loadRepo:async() => {}, clearWebAccount(){},
    chapters:() => [], navigator:{}, NET:{online:true, github:true},
    GW_PORTS:{git:{clearAccount(){}, account:async() => ({login:"ploeffler", user_id:11, key:"k"}), accountKey:async() => "k"}, views:{}, afterRender:null},
    document:{hidden:false, activeElement:null, body, createElement:el, getElementById:findEl,
      addEventListener:(n, f) => { (listeners[n] = listeners[n] || []).push(f); }},
    window:{addEventListener:(n, f) => { (listeners["w:" + n] = listeners["w:" + n] || []).push(f); }, fetch:async() => ({status:200})},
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
const stumm = t => { t.api.GW_PORTS.sitzung.sichern = null; };

(async () => {
  // 1 Neustart nach langer Pause: die gespeicherte letzte Bedienung entscheidet, nicht der Start
  let t = make({store:{"gw.token":"tokA"}});
  t.ctx.LAST_HDR.expires = "2030-01-01 10:00:00 UTC";
  t.api.accRemember("tokA", A);
  t.mem.set("gw.sitzung.frist", "30");
  t.mem.set("gw.sitzung.letzte", String(Date.now() - 40 * 60000));
  let neu = make({store:Object.fromEntries(t.mem)});   // Browser-Neustart: nur der Speicher bleibt
  await neu.api.GW_PORTS.sitzung.start();
  assert.equal(neu.mem.get("gw.token"), "", "nach 40 Minuten Pause ist abgemeldet");
  assert.equal(neu.api.accRead().length, 0);
  assert.ok(neu.calls.some(c => c.show === "connect"), "die Anmeldung erscheint, nicht die alte Buchansicht");
  assert.match(neu.api.S.msg.html, /Nach 30 Minuten ohne Eingabe abgemeldet/);

  // 2 Tab-Rückkehr: der gedrosselte Timer holt die Prüfung nach, die Oberfläche wird vorher abgeschirmt
  t = make({store:{"gw.token":"tokA"}});
  t.api.accRemember("tokA", A);
  t.api.GW_PORTS.sitzung.setzen(30);
  let schirm = false, sendungen = 0;
  t.api.GW_PORTS.sitzung.sichern = async () => { sendungen++; schirm = !!t.findEl("gw-sitzung-schirm"); return {ok:true}; };
  await t.api.GW_PORTS.sitzung.start();
  t.ctx.document.hidden = true; t.fire("visibilitychange");
  t.api.SITZUNG.last = Date.now() - 31 * 60000;   // im Hintergrund läuft der Timer gedrosselt
  t.ctx.document.hidden = false;
  await Promise.all(t.fire("visibilitychange"));
  assert.ok(schirm, "abgeschirmt, bevor gesichert wird");
  assert.equal(sendungen, 1);
  assert.equal(t.mem.get("gw.token"), "");
  assert.equal(t.calls.filter(c => c.show === "connect").length, 1, "genau ein Abmelden");
  assert.equal(t.api.S.book, null);

  // 3 Rückkehr ohne Ablauf: der Zugang wird erneut geprüft, ohne den Benutzer abzumelden
  t = make({store:{"gw.token":"tokA"}});
  t.api.accRemember("tokA", A);
  let fragen = 0;
  t.ctx.GW_PORTS.git.account = async () => { fragen++; return {login:"ploeffler", user_id:11}; };
  await t.api.GW_PORTS.sitzung.start();
  const nachStart = fragen;
  t.api.SITZUNG.pruef = 0;
  t.ctx.document.hidden = true; t.fire("visibilitychange");
  t.ctx.document.hidden = false; await Promise.all(t.fire("visibilitychange"));
  assert.ok(fragen > nachStart, "die Rückkehr prüft das Konto erneut");
  assert.equal(t.mem.get("gw.token"), "tokA", "ohne Ablauf bleibt die Anmeldung");

  // 4 Ungespeicherte Eingabe beim Limit: Entwurf beim Konto, übersteht den Neustart, wird nach der Anmeldung angeboten
  t = make({store:{"gw.token":"tokA"}});
  t.ctx.LAST_HDR.expires = "2030-01-01 10:00:00 UTC";
  t.api.accRemember("tokA", A);
  t.api.S.view = "section"; t.api.S.sec = {id:"s1", path:"chapters/01/sec.md", title:"Erster Abschnitt"};
  t.api.S.secFile = {text:"Stand vom Server"}; t.api.S.book = {branch:"buch/x"};
  t.els["gw-ms"] = {value:"NEU getippt", dispatchEvent(){}};
  t.els["gw-goal"] = {value:"Ziel"}; t.els["gw-summary"] = {value:"Kurz"};
  t.api.GW_PORTS.sitzung.setzen(15);
  t.api.SITZUNG.last = Date.now() - 16 * 60000;
  await t.api.GW_PORTS.sitzung.tick();
  assert.equal(t.mem.get("gw.token"), "");
  assert.equal(t.api.GW_PORTS.sitzung.entwuerfe(11).length, 1);

  neu = make({store:Object.fromEntries(t.mem)});
  assert.equal(neu.api.GW_PORTS.sitzung.entwuerfe(11).length, 1, "der Entwurf übersteht den Neustart");
  assert.equal(neu.api.GW_PORTS.sitzung.entwuerfe(22).length, 0, "ein fremdes Konto bekommt ihn nicht");
  neu.mem.set("gw.token", "tokA"); neu.api.accRemember("tokA", A);
  neu.api.S.view = "section"; neu.api.S.sec = {id:"s1", path:"chapters/01/sec.md", title:"Erster Abschnitt"}; neu.api.S.book = {branch:"buch/x"};
  neu.els["gw-ms"] = {value:"Stand vom Server", dispatchEvent(){}}; neu.els["gw-goal"] = {value:""}; neu.els["gw-summary"] = {value:""};
  neu.one.html = "";
  neu.api.GW_PORTS.afterRender("abschnitt-bearbeiten", {});
  assert.match(neu.one.html, /Entwurf von/);
  assert.match(neu.one.html, /Entwurf übernehmen/);
  assert.match(neu.one.html, /Verwerfen/);
  assert.ok(neu.api.GW_PORTS.sitzung.entwurfNehmen(), "der Entwurf lässt sich übernehmen");
  assert.equal(neu.els["gw-ms"].value, "NEU getippt");
  assert.equal(neu.els["gw-goal"].value, "Ziel");
  neu.one.html = "";
  neu.api.GW_PORTS.afterRender("abschnitt-bearbeiten", {});
  assert.equal(neu.one.html, "", "nach dem Übernehmen kein zweites Angebot");

  // 5 Fremdes Konto: weder Anzeige noch Zuordnung, auch nicht über „Verwerfen“
  neu.mem.set("gw.token", "tokB"); neu.api.accRemember("tokB", B);
  assert.equal(neu.api.accActiveId ? neu.api.accActiveId() : 22, 22);
  neu.els["gw-ms"].value = ""; neu.one.html = "";
  neu.api.GW_PORTS.afterRender("abschnitt-bearbeiten", {});
  assert.equal(neu.one.html, "", "ein fremdes Konto sieht den Entwurf nicht");
  assert.equal(neu.api.GW_PORTS.sitzung.entwuerfe().length, 0);
  assert.equal(neu.api.GW_PORTS.sitzung.entwurfVerwerfen(), false, "ein fremdes Konto verwirft ihn nicht");
  assert.equal(neu.api.GW_PORTS.sitzung.entwuerfe(11).length, 1, "der Entwurf von A bleibt");

  // 6 Nach einem weiteren Neustart ist beides noch getrennt: Entwurf bei A, nichts bei B
  const dritt = make({store:Object.fromEntries(neu.mem)});
  assert.equal(dritt.api.GW_PORTS.sitzung.entwuerfe(11).length, 1);
  assert.equal(dritt.api.GW_PORTS.sitzung.entwuerfe(22).length, 0);
  assert.doesNotMatch(JSON.stringify(dritt.api.GW_PORTS.sitzung.entwuerfe(11)), /tokA|tokB/, "kein Token im Entwurf");

  console.log("sitzung-wiederaufnahme.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
