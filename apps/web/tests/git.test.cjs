// Lokaler Git-Kern (#1294b): Objekte, Refs, Konflikte und GitHub-Git-Objects-Transport. Aufruf: node apps/web/tests/git.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "git-web.js"), "utf8");

function load(){
  const ctx = {TextEncoder, TextDecoder, Uint8Array, DataView, Map, Set, Object, Array, String, Number, Math, Date, JSON, Promise, console, indexedDB:undefined};
  vm.createContext(ctx);
  vm.runInContext(src + "\n;this.G = GW_GIT;", ctx);
  return ctx.G;
}
const author = {name:"Peter", email:"peter@example.org", date:"2026-12-15T08:00:00Z"};
const nap = () => new Promise(r => setTimeout(r, 0));

(async () => {
  const G = load();

  // 1 Objektschicht: Git-SHA-1 und bekannte Blob-Kennung
  assert.equal(G.sha1("hello\n"), "f572d396fae9206628714fb2ce00f72e94f2258f");
  const b = G.object.blob("hello\n");
  assert.equal(b.oid, "ce013625030ba8dba906f756967f9e9ca394464a");
  assert.equal(b.text, "hello\n");
  const t1 = G.object.tree([{path:"a.txt", content:"hello\n"}]);
  const t2 = G.object.tree([{path:"a.txt", content:"hello\n"}]);
  assert.equal(t1.oid, t2.oid, "gleicher Baum ergibt dieselbe Kennung");
  assert.equal(JSON.stringify(t1.objects.map(o => o.type)), JSON.stringify(["blob", "tree"]));
  const c1 = G.object.commit({tree:t1.oid, parents:[], message:"Erster", author});
  const c2 = G.object.commit({tree:t1.oid, parents:[], message:"Erster", author});
  assert.equal(c1.oid, c2.oid, "lokaler Commit ist reproduzierbar");
  const parsed = G.object.parseCommit(c1.text);
  assert.equal(parsed.tree, t1.oid); assert.equal(parsed.parents.length, 0); assert.equal(parsed.message, "Erster"); assert.equal(parsed.author.email, author.email);

  // 2 Ref-Schicht: lokaler Commit, Eltern, Dateien, Log und kontogetrennte Ablage
  const store = G.store.memory();
  assert.equal(G.store.open().kind, "memory");
  const repo = G.repo({repo:"owner/book", account:{user_id:11}, store});
  const first = await repo.commitFiles({branch:"main", files:[{path:"a.txt", content:"eins"},{path:"dir/b.md", content:"zwei"}], message:"Start", author});
  assert.equal(await repo.getRef("refs/heads/main"), first.oid);
  assert.equal(JSON.stringify(await repo.files(first.oid)), JSON.stringify({"a.txt":"eins", "dir/b.md":"zwei"}));
  const second = await repo.commitFiles({branch:"main", files:[{path:"a.txt", content:"drei"},{path:"dir/b.md", content:"zwei"}], message:"Zwei", author});
  const log = await repo.log("main");
  assert.equal(log.length, 2); assert.equal(log[0].oid, second.oid); assert.equal(JSON.stringify(log[0].parents), JSON.stringify([first.oid]));
  assert.equal(await repo.files(second.oid).then(f => f["a.txt"]), "drei");
  const other = G.repo({repo:"owner/book", account:{user_id:22}, store});
  assert.equal(await other.getRef("refs/heads/main"), null, "zweites Konto sieht den Ref nicht");
  assert.equal(await repo.getRef("refs/heads/main"), second.oid, "erster Ref bleibt erhalten");
  assert.equal((await repo.getObject(first.oid)).type, "commit");

  // 3 Konfliktschicht: verschiedene Absätze zusammenführen, gleiche Stelle nicht still überschreiben
  const base = "Kopf\n\nA\n\nB\n\nC", localText = "Kopf\n\nA lokal\n\nB\n\nC", remote = "Kopf\n\nA\n\nB\n\nC remote";
  const clean = G.merge.text(base, localText, remote);
  assert.equal(clean.clean, true); assert.equal(clean.text, "Kopf\n\nA lokal\n\nB\n\nC remote");
  const clash = G.merge.text(base, "Kopf\n\nA lokal\n\nB\n\nC", "Kopf\n\nA remote\n\nB\n\nC");
  assert.equal(clash.clean, false); assert.equal(clash.text, null); assert.equal(clash.conflicts.length, 1);
  const mf = G.merge.files({ "a.md":base, "b.md":"B" }, { "a.md":localText, "b.md":"B" }, { "a.md":remote, "b.md":"B" });
  assert.equal(mf.clean, true); assert.equal(mf.files["a.md"], "Kopf\n\nA lokal\n\nB\n\nC remote");
  const mfClash = G.merge.files({ "a.md":base }, { "a.md":"Kopf\n\nA lokal\n\nB\n\nC" }, { "a.md":"Kopf\n\nA remote\n\nB\n\nC" });
  assert.equal(mfClash.clean, false); assert.equal(mfClash.conflicts[0].path, "a.md");

  // 4 Transport: Blob → Tree → Commit → Ref, jede SHA wird geprüft; kein Proxy
  const repo2 = G.repo({repo:"owner/book", account:{user_id:11}, store:G.store.memory()});
  const local = await repo2.commitFiles({branch:"main", files:[{path:"a.txt", content:"hello\n"}], message:"M", author});
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({url, method:opts.method, body:opts.body});
    const p = new URL(url).pathname; let data = {};
    if (p.endsWith("/git/blobs")) data = {sha:G.object.blob(JSON.parse(opts.body).content).oid};
    else if (p.endsWith("/git/trees")) data = {sha:local.tree};
    else if (p.endsWith("/git/commits")) data = {sha:local.oid};
    else if (p.includes("/git/ref/heads/main")) data = {object:{sha:"old"}};
    else if (p.includes("/git/refs/heads/main")) data = {object:{sha:local.oid}};
    return {ok:true, status:200, statusText:"OK", text:async () => JSON.stringify(data)};
  };
  const tr = G.transport({repo:"owner/book", token:"secret", fetch:fakeFetch, git:repo2});
  const pushed = await tr.push({branch:"main", commit:local.oid, expectedHead:"old"}); assert.equal(pushed.commit, local.oid); assert.equal(pushed.head, "old");
  assert.deepEqual(calls.map(c => c.method + " " + new URL(c.url).pathname), [
    "POST /repos/owner/book/git/blobs", "POST /repos/owner/book/git/trees", "POST /repos/owner/book/git/commits",
    "GET /repos/owner/book/git/ref/heads/main", "PATCH /repos/owner/book/git/refs/heads/main"]);
  assert.ok(calls.every(c => c.url.startsWith("https://api.github.com/repos/owner/book/git/")), "nur GitHub-Git-Objects, kein Proxy");

  // Falsche SHA: Transport bricht ab, bevor der Ref geändert wird
  const badCalls = [];
  const badFetch = async (url, opts) => {
    badCalls.push({url, method:opts.method});
    const p = new URL(url).pathname; let data = {};
    if (p.endsWith("/git/blobs")) data = {sha:"0000000000000000000000000000000000000000"};
    else if (p.endsWith("/git/trees")) data = {sha:local.tree};
    else if (p.endsWith("/git/commits")) data = {sha:local.oid};
    else if (p.includes("/git/ref/heads/main")) data = {object:{sha:"old"}};
    return {ok:true, status:200, statusText:"OK", text:async () => JSON.stringify(data)};
  };
  const badTr = G.transport({repo:"owner/book", fetch:badFetch, git:repo2});
  await assert.rejects(() => badTr.push({branch:"main", commit:local.oid}), e => e.code === "sha_mismatch" && e.object === "blob");
  assert.equal(badCalls.some(c => c.method === "PATCH"), false, "keine Ref-Änderung bei SHA-Fehler");

  // Erwarteter Kopf passt nicht: keine stille Überschreibung
  const refCalls = [];
  const refFetch = async (url, opts) => {
    refCalls.push({url, method:opts.method});
    const p = new URL(url).pathname; let data = {};
    if (p.endsWith("/git/blobs")) data = {sha:G.object.blob(JSON.parse(opts.body).content).oid};
    else if (p.endsWith("/git/trees")) data = {sha:local.tree};
    else if (p.endsWith("/git/commits")) data = {sha:local.oid};
    else if (p.includes("/git/ref/heads/main")) data = {object:{sha:"other"}};
    return {ok:true, status:200, statusText:"OK", text:async () => JSON.stringify(data)};
  };
  await assert.rejects(() => G.transport({repo:"owner/book", fetch:refFetch, git:repo2}).push({branch:"main", commit:local.oid, expectedHead:"old"}), e => e.code === "ref_changed");
  assert.equal(refCalls.some(c => c.method === "PATCH"), false);

  console.log("git.test.cjs: ok");
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
