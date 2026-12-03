// Neu laden im Bücherregal (#954): Erfolg, offline mit Stand, 401/404, ungültiges library.json, fehlender Branch, Outbox bleibt. Aufruf: node apps/web/tests/neuladen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const shared = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
const src = shared("s07-laden.js");
function make(git, extra){
  const shown = [], files = new Map(), crumbsCalls = [];
  const S = Object.assign({files, msg:null, owner:"o", repo:"r", lib:{books:[{branch:"buch/a", title:"A"}, {branch:"buch/alt", title:"Alt"}]}, view:"library", libAt:Date.UTC(2026, 11, 3, 10, 0), stale:0, webJobs:{x:1}, login:"chat"}, extra || {});
  const ctx = {S, store:{set(){}}, busy(){}, esc:s => String(s), show:v => shown.push(v), crumbs:() => crumbsCalls.push(S.reloading), openBook(){}, REL_ALL:{p:1},
    getFile: async (p, ref, fresh, stale) => { const f = await git.getFile(p, ref, fresh, stale); files.set(p, f); return f; },
    gwNetErr: e => !!(e && (e.code === "offline" || e.code === "server_unavailable")), errText: e => "ERR:" + (e && e.code), GW_PORTS:{git, outbox:git.outbox}, JSON, Promise, Map, Set, Object, String, Array, Date, SyntaxError};
  vm.runInNewContext(src + "\n;this.__reload = reloadShelf;", ctx);
  return {ctx, S, shown, crumbsCalls};
}
const lib = books => ({text:JSON.stringify({books}), commit:"c"});
const br = names => async () => names.map(name => ({name}));
(async () => {
  // Erfolg: ein Buch neu, eines weg, Cache und Aufträge geleert, Meldung mit Uhrzeit
  let m = make({getFile: async () => lib([{branch:"buch/a", title:"A"}, {branch:"buch/neu", title:"N"}]), listBranches: br(["buch/a", "buch/neu"]), outbox:{count: async () => 0}});
  await m.ctx.__reload();
  assert.equal(m.S.msg.kind, "ok"); assert.match(m.S.msg.html, /Stand von GitHub, eben geladen \(\d\d:\d\d\)\./); assert.match(m.S.msg.html, /1 Buch neu · 1 Buch nicht mehr im Regal/);
  assert.equal(Object.keys(m.S.webJobs).length, 0); assert.equal(m.ctx.REL_ALL.p, null); assert.equal(m.S.reloading, false); assert.equal(m.shown.join(), "library"); assert.equal(m.crumbsCalls[0], true, "Knopf während des Ladens gesperrt");
  // kein doppelter Start
  m = make({getFile: async () => lib([]), listBranches: br([]), outbox:{count: async () => 0}}, {reloading:true}); await m.ctx.__reload(); assert.equal(m.shown.length, 0);
  // fehlender Branch: Buch markiert, Warnung
  m = make({getFile: async () => lib([{branch:"buch/a", title:"A"}, {branch:"buch/weg", title:"W"}]), listBranches: br(["buch/a"]), outbox:{count: async () => 0}});
  await m.ctx.__reload(); assert.equal(m.S.lib.books[1].missing, true); assert.equal(m.S.lib.books[0].missing, false); assert.equal(m.S.msg.kind, "warn"); assert.match(m.S.msg.html, /1 Buch nicht gefunden/);
  // Branch-Liste nicht lesbar: nichts markieren
  m = make({getFile: async () => lib([{branch:"buch/a"}]), listBranches: async () => { throw {code:"http_500"}; }, outbox:{count: async () => 0}}); await m.ctx.__reload(); assert.equal(m.S.lib.books[0].missing, false);
  // Outbox bleibt, Hinweis mit Zahl
  m = make({getFile: async () => lib([{branch:"buch/a"}]), listBranches: br(["buch/a"]), outbox:{count: async () => 3}}); await m.ctx.__reload();
  assert.match(m.S.msg.html, /3 Änderungen noch nicht hochgeladen \(bleiben auf diesem Gerät erhalten\)/); assert.equal(m.S.msg.kind, "warn");
  // offline mit Snapshot: Regal bleibt, Meldung mit Zeitpunkt, kein stiller Rückfall
  const oldLib = m.S.lib; m = make({getFile: async (p, ref, fresh, stale) => { if (!fresh || stale) return {text:"{}", stale:1}; throw {code:"offline"}; }, outbox:{count: async () => 0}}, {libAt:0, stale:Date.UTC(2026, 11, 2, 8, 5)});
  const before = m.S.lib; await m.ctx.__reload(); assert.equal(m.S.lib, before); assert.match(m.S.msg.html, /^Kein Netz – du siehst den Stand vom .*Uhr\.$/); assert.equal(m.S.msg.kind, "err");
  // 401, 403, 404 (Repository erreichbar), 404 (nicht sichtbar)
  const e = code => ({code, status:+code.slice(5), message:"x"});
  m = make({getFile: async () => { throw e("http_401"); }}); await m.ctx.__reload(); assert.match(m.S.msg.html, /Token ist abgelaufen/); assert.doesNotMatch(m.S.msg.html, /ghp_|github_pat/);
  m = make({getFile: async () => { throw e("http_403"); }}, {login:"anna"}); await m.ctx.__reload(); assert.match(m.S.msg.html, /keine Berechtigung.*angemeldet als „anna“/);
  m = make({getFile: async () => { throw e("http_404"); }, listDir: async () => []}); await m.ctx.__reload(); assert.match(m.S.msg.html, /weder ein Bücherregal \(library\.json\)/);
  m = make({getFile: async () => { throw e("http_404"); }, listDir: async () => { throw e("http_404"); }}); await m.ctx.__reload(); assert.match(m.S.msg.html, /nicht gefunden – oder der Token/);
  // ungültiges JSON: Dateiname in der Meldung, Regal bleibt
  m = make({getFile: async () => ({text:"{kaputt", commit:"c"})}); const keep = m.S.lib; await m.ctx.__reload(); assert.match(m.S.msg.html, /library\.json ist kein gültiges JSON/); assert.equal(m.S.lib, keep);
  // Knopf in den Brotkrumen und Ereignis
  const dar = shared("s06-darstellung.js"); assert.match(dar, /data-act="reload"[^`]*aria-label="Neu laden"[^`]*ti-refresh/); assert.match(shared("s18-ereignisse.js"), /d\.act === "reload"\) reloadShelf\(\)/);
  assert.match(shared("s05-daten-vorlagen.js"), /Buch nicht gefunden/);
  console.log("neuladen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
