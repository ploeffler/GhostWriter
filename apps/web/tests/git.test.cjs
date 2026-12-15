// Lokaler Git-Kern (#1294b): Objekte, Refs, Konflikte und GitHub-Git-Objects-Transport. Aufruf: node apps/web/tests/git.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "git-web.js"), "utf8");

function load(opts){
  const ctx = {TextEncoder, TextDecoder, Uint8Array, DataView, Map, Set, Object, Array, String, Number, Math, Date, JSON, Promise, console, indexedDB:opts && opts.indexedDB};
  vm.createContext(ctx);
  vm.runInContext(src + "\n;this.G = GW_GIT;", ctx);
  return ctx.G;
}
function fakeIndexedDB(){
  const dbs = new Map();
  const dbFor = name => {
    if (dbs.has(name)) return dbs.get(name);
    const stores = new Map();
    const db = {
      objectStoreNames:{ contains:n => stores.has(n) },
      createObjectStore(n){ stores.set(n, new Map()); return {keyPath:"key"}; },
      transaction(n){
        const m = stores.get(n), t = {oncomplete:null, onerror:null, onabort:null};
        t.objectStore = () => ({
          put(v){ m.set(v.key, v); queueMicrotask(() => t.oncomplete && t.oncomplete()); return {result:v.key}; },
          get(k){ const q = {result:m.get(k)}; queueMicrotask(() => t.oncomplete && t.oncomplete()); return q; }
        });
        return t;
      }
    };
    dbs.set(name, db); return db;
  };
  return { open(name){ const q = {}; queueMicrotask(() => { const fresh = !dbs.has(name); q.result = dbFor(name); if (fresh && q.onupgradeneeded) q.onupgradeneeded(); if (q.onsuccess) q.onsuccess(); }); return q; } };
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

  // 5 Gegenproben: Randfälle, Pfade, Refs, Kontotrennung, Merge und exakter Transport
  const plain = v => JSON.parse(JSON.stringify(v));
  assert.equal(G.sha1(""), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
  assert.equal(G.object.tree([]).oid, "4b825dc642cb6eb9a060e54bf8d69288fbee4904", "leerer Baum");
  const knownTree = G.object.tree([{path:"hello.txt", content:"hello\n"}]);
  assert.equal(knownTree.oid, "aaa96ced2d9a1c8e72c56b253a0e2fe78393feb7");
  assert.equal(G.object.tree([{path:"a/b.txt", content:"hello\n"}]).oid, "4b378868f9def8dfbfa9494e931d7367e276bb3a", "verschachtelter Baum");
  const knownCommit = G.object.commit({tree:knownTree.oid, parents:[], message:"Test\n", author:{name:"A", email:"a@example.com", date:"2023-11-14T22:13:20Z", tz:"+0000"}});
  assert.equal(knownCommit.oid, "4ec9ef820a5131fdee7a2d2b592a53d246405934", "Commit wie git hash-object");
  assert.equal(G.object.parseCommit(knownCommit.text).message, "Test\n", "Commit-Nachricht bleibt unverändert");
  const tzCommit = G.object.commit({tree:knownTree.oid, parents:[], message:"M", author:{name:"A", email:"a@example.com", date:"2023-11-15T00:13:20+02:00"}});
  assert.equal(G.object.parseCommit(tzCommit.text).author.tz, "+0200", "Zeitzone bleibt erhalten");

  // Pfade: keine Traversal-, absoluten, leeren oder doppelten Pfade; Datei und Ordner nicht gleichzeitig
  for (const bad of ["", "/x", "a/", "a//b", "a/./b", "a/../b", ".", "..", "a\\b", "a\0b"])
    assert.throws(() => G.object.tree([{path:bad, content:"x"}]), e => e.code === "path_invalid", "Pfad " + JSON.stringify(bad));
  assert.throws(() => G.object.tree([{path:"a", content:"1"}, {path:"a", content:"2"}]), e => e.code === "path_duplicate");
  assert.throws(() => G.object.tree([{path:"a", content:"1"}, {path:"a/b", content:"2"}]), e => e.code === "path_conflict");
  assert.throws(() => G.object.tree([{path:"a/b", content:"2"}, {path:"a", content:"1"}]), e => e.code === "path_conflict");

  // Beschädigte Objekte werden nicht still als leerer Baum oder Commit gelesen
  assert.throws(() => G.object.parseTree(new TextEncoder().encode("100644 a")), e => e.code === "object_invalid");
  assert.throws(() => G.object.parseCommit("tree abc"), e => e.code === "object_invalid");
  assert.throws(() => G.object.parseCommit("parent abc\n\nM"), e => e.code === "object_invalid");

  // Ref-Vergleich: kein Überschreiben eines inzwischen geänderten lokalen Refs
  const refStore = G.store.memory();
  const rr = G.repo({repo:"owner/book", account:{user_id:11}, store:refStore});
  const r1 = await rr.commitFiles({branch:"main", files:[{path:"a.txt", content:"eins"}], message:"A", author, expectedRef:""});
  await assert.rejects(() => rr.commitFiles({branch:"main", files:[{path:"a.txt", content:"zwei"}], message:"B", author, expectedRef:"falsch"}), e => e.code === "ref_changed");
  await assert.rejects(() => rr.setRef("refs/heads/main", r1.oid, {expected:"falsch"}), e => e.code === "ref_changed");
  await rr.setRef("refs/heads/main", r1.oid, {expected:r1.oid});
  await rr.deleteRef("refs/heads/main", {expected:r1.oid});
  assert.equal(await rr.getRef("refs/heads/main"), null);

  // Kontotrennung gilt auch für Objekte, nicht nur für Refs
  const shared = G.store.memory(), ra = G.repo({repo:"owner/book", account:{user_id:11}, store:shared}), rb = G.repo({repo:"owner/book", account:{user_id:22}, store:shared});
  const own = await ra.commitFiles({branch:"main", files:[{path:"a.txt", content:"eins"}], message:"A", author});
  assert.equal((await ra.getObject(own.oid)).type, "commit");
  assert.equal(await rb.getObject(own.oid), null, "zweites Konto sieht das Objekt nicht");
  assert.equal(await rb.getRef("refs/heads/main"), null);
  assert.equal(G.accountTag({user_id:11}), "u11"); assert.equal(G.accountTag({key:"abc"}), "kabc"); assert.equal(G.accountTag(null), "local");

  // Konflikte: neu/weg/auf einer Seite geändert, auf beiden Seiten verschieden
  let mfs = G.merge.files({}, {a:"A"}, {a:"A"}); assert.equal(mfs.clean, true); assert.deepEqual(plain(mfs.files), {a:"A"});
  mfs = G.merge.files({}, {a:"A"}, {a:"B"}); assert.equal(mfs.clean, false); assert.equal(mfs.conflicts[0].path, "a");
  mfs = G.merge.files({a:"A"}, {}, {a:"A"}); assert.equal(mfs.clean, true); assert.deepEqual(plain(mfs.files), {}, "beidseitig gelöscht");
  mfs = G.merge.files({a:"A"}, {}, {a:"B"}); assert.equal(mfs.clean, false, "gelöscht gegen geändert");
  mfs = G.merge.files({a:"A"}, {a:"A"}, {a:"B"}); assert.equal(mfs.clean, true); assert.deepEqual(plain(mfs.files), {a:"B"});
  mfs = G.merge.files({a:"A"}, {a:"B"}, {a:"A"}); assert.equal(mfs.clean, true); assert.deepEqual(plain(mfs.files), {a:"B"});
  assert.equal(G.merge.text(null, "A", "A").clean, true);
  assert.equal(G.merge.text(null, "A", "B").clean, false, "beidseitig neu und verschieden ist ein Konflikt");

  // Transport: exakte Commit-Nachricht und Zeitzone, sonst keine SHA-Prüfung möglich
  const tzAuthor = {name:"Peter", email:"peter@example.org", date:"2023-11-15T00:13:20+02:00", tz:"+0200"};
  const tzRepo = G.repo({repo:"owner/book", account:{user_id:11}, store:G.store.memory()});
  const tzLocal = await tzRepo.commitFiles({branch:"main", files:[{path:"a.txt", content:"hello\n"}], message:"M\n", author:tzAuthor});
  const exactCalls = [];
  const exactFetch = async (url, opts) => {
    const p = new URL(url).pathname, body = opts.body ? JSON.parse(opts.body) : null; let data = {};
    exactCalls.push({method:opts.method, path:p});
    if (p.endsWith("/git/blobs")) data = {sha:G.object.blob(body.content).oid};
    else if (p.endsWith("/git/trees")) data = {sha:G.object.tree(body.tree.map(e => ({path:e.path, oid:e.sha}))).oid};
    else if (p.endsWith("/git/commits")){
      const tz = (body.author.date.match(/([+-]\d{2}:\d{2})$/) || [])[1];
      data = {sha:G.object.commit({tree:body.tree, parents:body.parents, message:body.message, author:{name:body.author.name, email:body.author.email, date:body.author.date, tz:tz ? tz.replace(":", "") : "+0000"}}).oid};
    }
    else if (p.includes("/git/ref/heads/main")) data = {object:{sha:"old"}};
    else if (p.includes("/git/refs/heads/main")) data = {object:{sha:tzLocal.oid}};
    return {ok:true, status:200, statusText:"OK", text:async () => JSON.stringify(data)};
  };
  await G.transport({repo:"owner/book", fetch:exactFetch, git:tzRepo}).push({branch:"main", commit:tzLocal.oid, expectedHead:"old"});
  assert.equal(exactCalls.filter(c => c.path.endsWith("/git/commits")).length, 1);

  // expectedHead "" bedeutet: Branch darf noch nicht existieren; vorhandener Branch wird nicht überschrieben
  const exactBefore = exactCalls.length;
  await assert.rejects(() => G.transport({repo:"owner/book", fetch:exactFetch, git:tzRepo}).push({branch:"main", commit:tzLocal.oid, expectedHead:""}), e => e.code === "ref_changed");
  assert.equal(exactCalls.slice(exactBefore).some(c => c.method === "PATCH"), false, "kein Ref-Schreibvorgang bei erwarteter Neuanlage");

  // Neue Ref mit expectedHead "" wird angelegt
  const newCalls = [];
  const newFetch = async (url, opts) => {
    const p = new URL(url).pathname, body = opts.body ? JSON.parse(opts.body) : null; let data = {};
    newCalls.push({method:opts.method, path:p});
    if (p.endsWith("/git/blobs")) data = {sha:G.object.blob(body.content).oid};
    else if (p.endsWith("/git/trees")) data = {sha:G.object.tree(body.tree.map(e => ({path:e.path, oid:e.sha}))).oid};
    else if (p.endsWith("/git/commits")) data = {sha:tzLocal.oid};
    else if (p.includes("/git/ref/heads/main")) return {ok:false, status:404, statusText:"Not Found", text:async () => JSON.stringify({message:"Not Found"})};
    else if (p.endsWith("/git/refs")) data = {object:{sha:tzLocal.oid}};
    return {ok:true, status:200, statusText:"OK", text:async () => JSON.stringify(data)};
  };
  await G.transport({repo:"owner/book", fetch:newFetch, git:tzRepo}).push({branch:"main", commit:tzLocal.oid, expectedHead:""});
  assert.ok(newCalls.some(c => c.method === "POST" && c.path.endsWith("/git/refs")));

  // Fehlende Ref mit erwartetem altem Kopf: keine Neuanlage
  const missingCalls = [];
  const missingFetch = async (url, opts) => {
    const p = new URL(url).pathname, body = opts.body ? JSON.parse(opts.body) : null; let data = {};
    missingCalls.push({method:opts.method, path:p});
    if (p.endsWith("/git/blobs")) data = {sha:G.object.blob(body.content).oid};
    else if (p.endsWith("/git/trees")) data = {sha:G.object.tree(body.tree.map(e => ({path:e.path, oid:e.sha}))).oid};
    else if (p.endsWith("/git/commits")) data = {sha:tzLocal.oid};
    else if (p.includes("/git/ref/heads/main")) return {ok:false, status:404, statusText:"Not Found", text:async () => JSON.stringify({message:"Not Found"})};
    return {ok:true, status:200, statusText:"OK", text:async () => JSON.stringify(data)};
  };
  await assert.rejects(() => G.transport({repo:"owner/book", fetch:missingFetch, git:tzRepo}).push({branch:"main", commit:tzLocal.oid, expectedHead:"old"}), e => e.code === "ref_changed");
  assert.equal(missingCalls.some(c => c.method === "POST" && c.path.endsWith("/git/refs")), false);

  // Falsche Tree-/Commit-SHA bricht vor der Ref-Änderung ab
  const badTreeCalls = [];
  const badTreeFetch = async (url, opts) => {
    const p = new URL(url).pathname, body = opts.body ? JSON.parse(opts.body) : null; let data = {};
    badTreeCalls.push({method:opts.method, path:p});
    if (p.endsWith("/git/blobs")) data = {sha:G.object.blob(body.content).oid};
    else if (p.endsWith("/git/trees")) data = {sha:"0000000000000000000000000000000000000000"};
    else if (p.endsWith("/git/commits")) data = {sha:tzLocal.oid};
    else if (p.includes("/git/ref/heads/main")) data = {object:{sha:"old"}};
    return {ok:true, status:200, statusText:"OK", text:async () => JSON.stringify(data)};
  };
  await assert.rejects(() => G.transport({repo:"owner/book", fetch:badTreeFetch, git:tzRepo}).push({branch:"main", commit:tzLocal.oid}), e => e.code === "sha_mismatch" && e.object === "tree");
  assert.equal(badTreeCalls.some(c => c.method === "PATCH"), false);
  const badCommitCalls = [];
  const badCommitFetch = async (url, opts) => {
    const p = new URL(url).pathname, body = opts.body ? JSON.parse(opts.body) : null; let data = {};
    badCommitCalls.push({method:opts.method, path:p});
    if (p.endsWith("/git/blobs")) data = {sha:G.object.blob(body.content).oid};
    else if (p.endsWith("/git/trees")) data = {sha:G.object.tree(body.tree.map(e => ({path:e.path, oid:e.sha}))).oid};
    else if (p.endsWith("/git/commits")) data = {sha:"0000000000000000000000000000000000000000"};
    else if (p.includes("/git/ref/heads/main")) data = {object:{sha:"old"}};
    return {ok:true, status:200, statusText:"OK", text:async () => JSON.stringify(data)};
  };
  await assert.rejects(() => G.transport({repo:"owner/book", fetch:badCommitFetch, git:tzRepo}).push({branch:"main", commit:tzLocal.oid}), e => e.code === "sha_mismatch" && e.object === "commit");
  assert.equal(badCommitCalls.some(c => c.method === "PATCH"), false);

  // Binäre Blobs gehen als Base64 an GitHub, damit die lokale SHA erhalten bleibt
  const binRepo = G.repo({repo:"owner/book", account:{user_id:11}, store:G.store.memory()});
  const bin = G.object.blob(new Uint8Array([0, 255, 1]));
  await binRepo.putObject(bin);
  let binBody = null;
  await G.transport({repo:"owner/book", git:binRepo, fetch:async (url, opts) => { binBody = JSON.parse(opts.body); return {ok:true, status:200, statusText:"OK", text:async () => JSON.stringify({sha:bin.oid})}; }}).uploadBlob(bin.oid);
  assert.equal(binBody.encoding, "base64");
  assert.equal(binBody.content, "AP8B");

  // 6 IndexedDB-Ablage: derselbe Stand über zwei Öffnungen, weiter je Konto getrennt
  const Gidb = load({indexedDB:fakeIndexedDB()});
  const db1 = Gidb.store.open(); assert.equal(db1.kind, "indexeddb");
  const idbRepo = Gidb.repo({repo:"owner/book", account:{user_id:11}, store:db1});
  const idbCommit = await idbRepo.commitFiles({branch:"main", files:[{path:"a.txt", content:"eins"}], message:"A", author});
  const db2 = Gidb.store.open(); assert.equal(db2.kind, "indexeddb");
  const idbAgain = Gidb.repo({repo:"owner/book", account:{user_id:11}, store:db2});
  assert.equal(await idbAgain.getRef("refs/heads/main"), idbCommit.oid, "Ref überlebt eine neue Öffnung");
  assert.equal((await idbAgain.getObject(idbCommit.oid)).type, "commit", "Objekt überlebt eine neue Öffnung");
  const idbOther = Gidb.repo({repo:"owner/book", account:{user_id:22}, store:db2});
  assert.equal(await idbOther.getRef("refs/heads/main"), null);
  assert.equal(await idbOther.getObject(idbCommit.oid), null);

  console.log("git.test.cjs: ok");
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
