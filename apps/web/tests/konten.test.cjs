// Mehrere Konten auf einem Gerät (#964, Q117/Q118): Liste, Übernahme von gw.token, Wechsel, Entfernen, Offline-Bestand je Konto, Wechsel zum Eigentümer-Konto. Aufruf: node apps/web/tests/konten.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const rd = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
function make(over){
  const mem = new Map(Object.entries((over && over.store) || {})), calls = [];
  const ctx = {store:{get:k => mem.has(k) ? mem.get(k) : null, set:(k, v) => { mem.set(k, v); }}, TOKEN_KEY:"gw.token", LAST_HDR:{expires:"2026-12-31 10:00:00 UTC"},
    S:{files:new Map(), owner:"o", repo:"r", login:"", role:null, lib:{books:[]}, book:null, view:"library", idx:null}, esc:String, $:() => null, deDate:x => x, errText:e => e.message, crumbs(){}, msgBox: () => "", confirm: () => true,
    show: (v, a) => { calls.push({show:v, a}); return Promise.resolve(); }, loadRepo: async r => { calls.push({loadRepo:r}); }, clearWebAccount(){ calls.push({clearWebAccount:true}); }, OB:{all: async () => []},
    GW_PORTS:{git:{clearAccount(){ calls.push({clearAccount:true}); }}}, document:{addEventListener(){}}, window:{scrollTo(){}}, JSON, Number, String, Promise, Map, Object, Array, Date, RegExp, Set, console};
  ctx.token = () => ctx.store.get("gw.token") || "";
  vm.createContext(ctx);
  vm.runInContext(rd("snap-web.js") + "\n" + rd("konten-web.js") + "\nthis.api = {accRead, accPublic, accRemember, accSwitch, accRemove, accActiveId, accSnapPrefix, SB};", ctx);
  return {ctx, calls, mem};
}
const A = {login:"ploeffler", user_id:11}, B = {login:"chillyconcane", user_id:22};
(async () => {
  // 1 Übernahme: das bisherige gw.token wird beim ersten bestätigten Konto zum ersten Konto (und zum „älteren“ Bestand)
  let {ctx, mem} = make({store:{"gw.token":"tokA"}});
  ctx.api.accRemember("tokA", A);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.api.accRead().map(a => [a.login, a.user_id, a.token]))), [["ploeffler", 11, "tokA"]]); assert.equal(mem.get("gw.accLegacy"), "11"); assert.equal(ctx.api.accActiveId(), 11); assert.equal(ctx.api.accSnapPrefix(), "u11:");
  // Ablauf aus dem GitHub-Kopf; Ansicht und Prüfungen sehen nie den Token
  const pub = ctx.api.accPublic(); assert.deepEqual(JSON.parse(JSON.stringify(pub)), [{login:"ploeffler", user_id:11, expires:"2026-12-31 10:00:00 UTC", added:pub[0].added, active:true}]); assert.doesNotMatch(JSON.stringify(pub), /tokA/);
  // 2 zweites Konto: Token wird umgesetzt, die Liste hat beide, erstes bleibt Altbestand-Konto
  mem.set("gw.token", "tokB"); ctx.api.accRemember("tokB", B);
  assert.equal(ctx.api.accRead().length, 2); assert.equal(ctx.api.accActiveId(), 22); assert.equal(mem.get("gw.accLegacy"), "11"); ctx.api.accRemember("tokB", B); assert.equal(ctx.api.accRead().length, 2, "gleiches Konto nicht doppelt");
  // 3 Offline-Bestand je Konto: jedes Konto sieht nur seinen; Altbestand ohne Präfix nur das erste
  mem.set("gw.token", "tokA");
  await ctx.api.SB.put({key:"o/r|main|alt.md", text:"ALT", repo:"o/r", path:"alt.md"});            // vor dem Update abgelegt (ohne Präfix)
  await ctx.GW_PORTS.snap.put("o/r", "main", "a.md", {text:"von A"});
  mem.set("gw.token", "tokB"); await ctx.GW_PORTS.snap.put("o/r", "main", "b.md", {text:"von B"});
  assert.equal(await ctx.GW_PORTS.snap.get("o/r", "main", "a.md"), null, "B sieht nicht, was A gelesen hat"); assert.equal((await ctx.GW_PORTS.snap.get("o/r", "main", "b.md")).text, "von B");
  assert.equal(await ctx.GW_PORTS.snap.get("o/r", "main", "alt.md"), null, "Altbestand nur für das erste Konto");
  mem.set("gw.token", "tokA"); assert.equal((await ctx.GW_PORTS.snap.get("o/r", "main", "a.md")).text, "von A"); assert.equal((await ctx.GW_PORTS.snap.get("o/r", "main", "alt.md")).text, "ALT"); assert.equal(await ctx.GW_PORTS.snap.get("o/r", "main", "b.md"), null);
  // 4 Wechsel ohne Abmelden: Token umgesetzt, Konto-Cache verworfen, Repository neu geladen, Bestände beider bleiben
  let r = make({store:{"gw.token":"tokA", "gw.repo":"o/r"}}); r.ctx.api.accRemember("tokA", A); r.mem.set("gw.token", "tokB"); r.ctx.api.accRemember("tokB", B);
  await r.ctx.GW_PORTS.snap.put("o/r", "main", "b.md", {text:"von B"}); r.ctx.S.book = {branch:"buch/x"};
  await r.ctx.api.accSwitch(11);
  assert.equal(r.mem.get("gw.token"), "tokA"); assert.equal(r.ctx.S.login, "ploeffler"); assert.equal(r.ctx.S.book, null); assert.ok(r.calls.some(c => c.clearWebAccount)); assert.deepEqual(JSON.parse(JSON.stringify(r.calls.at(-1))), {loadRepo:"o/r"}); assert.match(r.ctx.S.msg.html, /ploeffler/);
  assert.equal((await r.ctx.api.SB.all()).length, 1, "Bestand von B bleibt"); await assert.rejects(r.ctx.api.accSwitch(99), e => /nicht gespeichert/.test(e.message));
  r.ctx.WEB_WRITE_GUARD = () => {}; await assert.rejects(r.ctx.api.accSwitch(22), e => /hochgeladen/.test(e.message));   // nicht mitten im Hochladen
  // 5 Entfernen löscht nur Token und Bestand dieses Kontos
  r = make({store:{"gw.token":"tokA"}}); r.ctx.api.accRemember("tokA", A); await r.ctx.GW_PORTS.snap.put("o/r", "main", "a.md", {text:"A"}); r.mem.set("gw.token", "tokB"); r.ctx.api.accRemember("tokB", B); await r.ctx.GW_PORTS.snap.put("o/r", "main", "b.md", {text:"B"});
  await r.ctx.api.accRemove(22);   // aktives Konto: wie Abmelden
  assert.equal(r.mem.get("gw.token"), ""); assert.deepEqual(JSON.parse(JSON.stringify(r.ctx.api.accRead().map(a => a.user_id))), [11]); assert.equal((await r.ctx.api.SB.all()).length, 1); assert.equal(r.ctx.S.owner, "");
  r.mem.set("gw.token", "tokA"); assert.equal((await r.ctx.GW_PORTS.snap.get("o/r", "main", "a.md")).text, "A");
  await r.ctx.api.accRemove(11); assert.equal(r.ctx.api.accRead().length, 0); assert.equal((await r.ctx.api.SB.all()).length, 0); assert.equal(r.mem.get("gw.accLegacy"), "");
  // 6 Wechsel zum Eigentümer-Konto (Q118): nur wenn das Konto des Eigentümers gespeichert und nicht aktiv ist
  const dlg = {GW_PORTS:{}, document:{addEventListener(){}}, $:() => null, store:{get(){}, set(){}}, S:{}, JSON, Date, Set, Object, Array, String, Number, Promise, RegExp, encodeURIComponent, esc:String, errText:e => e.message,
    accPublic: () => [{login:"ploeffler", user_id:11, active:false}, {login:"chillyconcane", user_id:22, active:true}]};
  vm.createContext(dlg); vm.runInContext(rd("bevollmaechtigung-web.js") + "\nthis.f = dlgOwnerAccount;", dlg);
  assert.equal(dlg.f({owner:{type:"User", id:11}}).login, "ploeffler"); assert.equal(dlg.f({owner:{type:"User", id:22}}), null, "das aktive Konto ist schon der Eigentümer"); assert.equal(dlg.f({owner:{type:"User", id:33}}), null); assert.equal(dlg.f({owner:{type:"Organization", id:11}}), null); assert.equal(dlg.f(null), null);
  assert.doesNotMatch(JSON.stringify(dlg.f({owner:{type:"User", id:11}})), /token/);
  console.log("konten ok");
})().catch(e => { console.error(e); process.exit(1); });
