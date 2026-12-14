// Verbinden mit einem Repository ohne Bücherregal (#729, #731): verständliche Meldung statt „Not Found“, kein Eintrag im Fehlerprotokoll. Aufruf: node apps/web/tests/laden.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "..", "shared", "s07-laden.js"), "utf8");

function run(git, login){
  const logged = [], shown = [], sets = [];
  const ctx = {S:{files:new Map(), msg:null, login:login || ""}, store:{set:(k, v) => sets.push([k, v])}, busy(){}, esc:s => String(s), show:v => shown.push(v), openBook(){}, getFile:(p) => git.getFile(p),
    gwNetErr: e => !!(e && (e.code === "offline" || e.code === "server_unavailable")), errText:e => { logged.push(e); return "ERR:" + (e && e.code); }, GW_PORTS:{git}, JSON, Promise, Map, Object, String, Array};
  vm.runInNewContext(src + "\n;this.__loadRepo = loadRepo;", ctx);
  return ctx.__loadRepo("ploeffler/GhostWriter").then(() => ({ctx, logged, shown, sets}));
}
const nf = {code:"http_404", status:404, message:"Not Found"};

(async () => {
  // Repository erreichbar, aber ohne library.json und ghostwriter-index.json: Hinweis, kein Fehlerprotokoll
  let r = await run({getFile: async () => { throw nf; }, listDir: async () => []});
  assert.match(r.ctx.S.msg.html, /weder ein Bücherregal.*noch ein Buch/s); assert.deepEqual(r.logged, []); assert.deepEqual(r.shown, ["connect"]);
  // Repository nicht sichtbar: Wurzel liefert ebenfalls 404 – Hinweis auf Zugriff, kein Fehlerprotokoll
  r = await run({getFile: async () => { throw nf; }, listDir: async () => { throw nf; }});
  assert.match(r.ctx.S.msg.html, /nicht gefunden – oder der Token hat dafür keinen Zugriff/); assert.deepEqual(r.logged, []);
  assert.doesNotMatch(r.ctx.S.msg.html, /angemeldet als/);
  // mit bekanntem Login nennt die Meldung das Konto, damit ein Token des falschen Kontos auffällt (#731); der Platzhalter „chat“ nicht
  r = await run({getFile: async () => { throw nf; }, listDir: async () => { throw nf; }}, "chillyconcane");
  assert.match(r.ctx.S.msg.html, /angemeldet als „chillyconcane“/);
  assert.match(r.ctx.S.msg.html, /Collaborator.*klassischen Token/s, "fremdes Konto: Hinweis auf klassischen Token (#763)");
  r = await run({getFile: async () => { throw nf; }, listDir: async () => { throw nf; }}, "chat");
  assert.doesNotMatch(r.ctx.S.msg.html, /angemeldet als/);
  // andere Fehler gehen unverändert durch errText (und damit ins Protokoll)
  r = await run({getFile: async () => { throw {code:"http_401", status:401, message:"Bad credentials"}; }, listDir: async () => []});
  assert.equal(r.ctx.S.msg.html, "ERR:http_401");
  r = await run({getFile: async () => { throw nf; }, listDir: async () => { throw {code:"offline", message:"x"}; }});
  assert.equal(r.ctx.S.msg.html, "ERR:offline");
  // #1072: umbenanntes Repository wird über full_name erkannt, gw.repo nachgezogen und verständlich gemeldet
  const lib = JSON.stringify({books:[]});
  r = await run({getFile: async () => ({text:lib}), repoInfo: async () => ({full_name:"neu/name"})});
  assert.equal(r.ctx.S.owner, "neu"); assert.equal(r.ctx.S.repo, "name");
  assert.deepEqual(r.sets.at(-1), ["gw.repo", "neu/name"]);
  assert.match(r.ctx.S.msg.html, /umbenannt.*ploeffler\/GhostWriter.*neu\/name/s);
  // nur andere Schreibweise: Name wird korrigiert, kein Umbenennungsalarm
  r = await run({getFile: async () => ({text:lib}), repoInfo: async () => ({full_name:"Ploeffler/GhostWriter"})});
  assert.equal(r.ctx.S.owner, "Ploeffler"); assert.deepEqual(r.sets.at(-1), ["gw.repo", "Ploeffler/GhostWriter"]);
  assert.match(r.ctx.S.msg.html, /Schreibweise/);
  // Auflösung nicht möglich: bisheriger Name bleibt, kein stiller Wechsel
  r = await run({getFile: async () => ({text:lib}), repoInfo: async () => { throw {code:"offline"}; }});
  assert.equal(r.ctx.S.owner, "ploeffler"); assert.equal(r.ctx.S.msg, null);
  console.log("laden.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
