// Kontoprüfung umfasst auch die direkten Upload-Wege der Konfliktansicht (#964).
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
function load(){
  const mem = {"gw.token":"token-A"}, calls = [], listeners = {}, els = {unsaved:{}, net:{hidden:false}, kfmsg:{}, app:{}};
  const ctx = {S:{owner:"o", repo:"r", book:{branch:"b"}, files:new Map(), view:"project"}, NET:{online:true, github:true},
    store:{get:k => mem[k] || "", set:(k,v) => { mem[k] = v; }}, $:id => els[id], esc:String, busy:() => {}, show:() => {}, msgBox:() => "",
    navigator:{}, document:{title:"GhostWriter", addEventListener:(name, fn) => { (listeners[name] ||= []).push(fn); }, querySelectorAll:() => []}, window:{addEventListener:() => {}},
    chapters:() => [], workOf:b => "ghostwriter/" + b.branch, crypto:require("node:crypto").webcrypto, TextEncoder, TextDecoder,
    Uint8Array, Date, Promise, Map, Set, JSON, Array, String, Number, Object, Math, Error, setTimeout, encodeURIComponent,
    fetch:async (url, opts) => {
      calls.push({url, method:opts.method, auth:opts.headers.Authorization});
      let body = {};
      if (url.endsWith("/user")) body = mem["gw.token"] === "token-A" ? {login:"alice", id:11} : {login:"bob", id:22};
      if (/git\/ref\/heads/.test(url)){ body = {object:{sha:"old"}}; if (ctx.changeOnBranch) mem["gw.token"] = "token-B"; }
      return {ok:true, text:async () => JSON.stringify(body)};
    }};
  vm.createContext(ctx);
  vm.runInContext(["ai/executor-web.js", "ai/lauf-anschluss-web.js", "ports-web.js", "merge3.js", "outbox-web.js", "konflikt-web.js"].map(read).join("\n") + "\nthis.api={GW_PORTS, OB, KF, kfOpen, kfApply, kfLater};", ctx);
  return {ctx, api:ctx.api, mem, calls, els, listeners};
}
(async () => {
  const t = load(), X = t.api;
  await X.GW_PORTS.git.me();
  await X.GW_PORTS.outbox.add({repo:"o/r", book:{branch:"b"}, files:[{path:"a.md", content:"private local"}], seen:{}, message:"M"});
  const e = (await X.OB.all())[0]; e.state = "konflikt"; await X.OB.put(e); X.KF.id = e.id;
  // Die Ansicht aus Konto A bleibt beim Wechsel möglicherweise noch offen. Jeder Aktionsweg prüft deshalb selbst.
  t.mem["gw.token"] = "token-B"; t.ctx.S.login = "alice";
  await X.kfOpen(e.id); await X.kfApply(); await X.kfLater();
  assert(t.calls.every(c => c.method === "GET")); assert(!t.calls.some(c => /contents\//.test(c.url)));
  assert.match(t.els.kfmsg.textContent, /Wechsle zum Konto alice/);
  assert.equal((await X.OB.all())[0].state, "konflikt");
  // Auch das Konto A wird bei einem Wechsel während createBranch vor dem POST gestoppt.
  t.mem["gw.token"] = "token-A"; t.ctx.changeOnBranch = true;
  await X.kfLater();
  assert(t.calls.every(c => c.method === "GET")); assert.match(t.els.kfmsg.textContent, /Konto hat sich geändert/);
  assert.equal((await X.OB.all())[0].state, "konflikt");
  const records = JSON.stringify(await X.OB.all()); assert(!records.includes("token-A")); assert(!records.includes("token-B"));
  // Abmelden sperrt laufende Uploads sofort, noch bevor der Offline-Bestand asynchron gelöscht ist.
  const logout = load(); await logout.api.GW_PORTS.git.me();
  await logout.api.GW_PORTS.outbox.add({repo:"o/r", book:{branch:"b"}, files:[], seen:{}, message:"M"});
  let release; const clearing = new Promise(ok => { release = ok; });
  logout.api.GW_PORTS.snap = {clear:() => clearing}; logout.ctx.confirm = () => true;
  logout.ctx.netProbe = () => new Promise(() => {});
  vm.runInContext(read("boot-web.js"), logout.ctx);
  const click = logout.listeners.click.at(-1), done = click({preventDefault:() => {}, target:{closest:s => s.includes("logout") ? {} : null}});
  await new Promise(ok => setTimeout(ok, 0));
  assert.equal(logout.mem["gw.token"], "", "Token wird vor Abschluss des Löschens gesperrt");
  release(); await done; assert.equal(logout.ctx.S.login, ""); assert.equal(logout.ctx.S.role, null);
  console.log("outbox-account.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
