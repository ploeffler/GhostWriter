/* ---------- Lokaler Git-Kern der Web-App (#1294b) ----------
   Objekte (Blob, Tree, Commit), Refs und ein Dreiwege-Vergleich für den Offline-Betrieb.
   Die Ablage ist je Konto und Repository getrennt; Objekte werden lokal mit Git-SHA-1
   berechnet. Der Transport spricht ausschließlich die GitHub-Git-Objects-API an und
   prüft jede zurückgegebene SHA gegen die lokal berechnete. Kein Proxy, kein Fremdserver. */
const GW_GIT = (() => {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const bytes = s => typeof s === "string" ? enc.encode(s) : s;
  const hex = b => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
  const unhex = h => Uint8Array.from(String(h).match(/../g) || [], x => parseInt(x, 16));
  const cat = (...parts) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0;
    parts.forEach(p => { out.set(p, at); at += p.length; }); return out;
  };
  const rotl = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;

  // SHA-1 nach FIPS 180-1. Git kennzeichnet Objekte mit "<typ> <länge>\0".
  function sha1(input){
    const src = bytes(input), n = src.length, padded = new Uint8Array((((n + 8) >> 6) + 1) * 64);
    padded.set(src); padded[n] = 0x80;
    const dv = new DataView(padded.buffer), bits = n * 8;
    dv.setUint32(padded.length - 8, Math.floor(bits / 0x100000000));
    dv.setUint32(padded.length - 4, bits >>> 0);
    let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    for (let off = 0; off < padded.length; off += 64){
      const w = new Uint32Array(80);
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
      let a = h0, b = h1, c = h2, d = h3, e = h4;
      for (let i = 0; i < 80; i++){
        let f, k;
        if (i < 20){ f = (b & c) | (~b & d); k = 0x5a827999; }
        else if (i < 40){ f = b ^ c ^ d; k = 0x6ed9eba1; }
        else if (i < 60){ f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
        else { f = b ^ c ^ d; k = 0xca62c1d6; }
        const t = (rotl(a, 5) + f + e + k + w[i]) >>> 0;
        e = d; d = c; c = rotl(b, 30); b = a; a = t;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
    }
    return [h0, h1, h2, h3, h4].map(x => x.toString(16).padStart(8, "0")).join("");
  }
  const oid = (type, content) => {
    const data = bytes(content), head = enc.encode(type + " " + data.length + "\0");
    return sha1(cat(head, data));
  };
  function object(type, content){
    const data = bytes(content);
    return {type, oid:oid(type, data), bytes:data, text:type === "blob" ? dec.decode(data) : dec.decode(data)};
  }
  function blob(content){ return object("blob", content); }

  function parseTree(data){
    const out = []; let at = 0;
    while (at < data.length){
      const sp = data.indexOf(32, at), nul = data.indexOf(0, sp + 1);
      if (sp < 0 || nul < 0) break;
      const mode = dec.decode(data.slice(at, sp)), name = dec.decode(data.slice(sp + 1, nul));
      const sha = hex(data.slice(nul + 1, nul + 21));
      out.push({mode, name, oid:sha, type:mode === "40000" || mode === "040000" ? "tree" : "blob"});
      at = nul + 21;
    }
    return out;
  }
  function treeObject(entries){
    const mode = m => String(m).replace(/^0+/, "") === "40000" ? "40000" : String(m);
    const key = e => e.name + (mode(e.mode) === "40000" ? "/" : "");
    const sorted = entries.slice().sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
    const data = cat(...sorted.map(e => cat(enc.encode(mode(e.mode) + " " + e.name + "\0"), unhex(e.oid))));
    return {type:"tree", oid:oid("tree", data), bytes:data, entries:sorted};
  }
  /* Baut aus {path, content} einen Baum. Neue Blobs und innere Bäume liegen im Ergebnis. */
  function treeFromFiles(files){
    const root = {dirs:new Map(), files:[]}, objects = [];
    for (const f of files || []){
      const parts = String(f.path || "").split("/").filter(Boolean);
      if (!parts.length) continue;
      let node = root;
      for (let i = 0; i < parts.length - 1; i++){
        if (!node.dirs.has(parts[i])) node.dirs.set(parts[i], {dirs:new Map(), files:[]});
        node = node.dirs.get(parts[i]);
      }
      const b = f.oid ? {type:"blob", oid:f.oid} : blob(f.content == null ? "" : String(f.content));
      if (!f.oid) objects.push(b);
      node.files.push({name:parts[parts.length - 1], oid:b.oid});
    }
    const walk = node => {
      const entries = node.files.map(f => ({mode:"100644", name:f.name, oid:f.oid, type:"blob"}));
      for (const [name, child] of node.dirs) { const t = walk(child); entries.push({mode:"040000", name, oid:t.oid, type:"tree"}); }
      const t = treeObject(entries); objects.push(t); return t;
    };
    const tree = walk(root);
    return {oid:tree.oid, tree, objects};
  }
  function ident(a){
    const x = a || {}, d = x.date ? new Date(x.date) : new Date(), sec = Math.floor(d.getTime() / 1000);
    return `${x.name || "GhostWriter"} <${x.email || "ghostwriter@localhost"}> ${sec} ${x.tz || "+0000"}`;
  }
  function commitObject({tree, parents, message, author, committer}){
    let text = "tree " + tree + "\n";
    for (const p of parents || []) text += "parent " + p + "\n";
    text += "author " + ident(author) + "\ncommitter " + ident(committer || author) + "\n\n" + String(message || "") + "\n";
    return object("commit", text);
  }
  function parseIdent(s){
    const m = /^(.*) <([^>]*)> (\d+) ([+-]\d{4})$/.exec(String(s || ""));
    return m ? {name:m[1], email:m[2], date:new Date(Number(m[3]) * 1000).toISOString(), tz:m[4]} : null;
  }
  function parseCommit(text){
    const raw = String(text || ""), cut = raw.indexOf("\n\n"), head = cut < 0 ? raw : raw.slice(0, cut), out = {parents:[], message:cut < 0 ? "" : raw.slice(cut + 2).replace(/\n$/, "")};
    for (const line of head.split("\n")){
      const i = line.indexOf(" ");
      if (i < 0) continue;
      const k = line.slice(0, i), v = line.slice(i + 1);
      if (k === "tree") out.tree = v;
      else if (k === "parent") out.parents.push(v);
      else if (k === "author") out.author = parseIdent(v);
      else if (k === "committer") out.committer = parseIdent(v);
    }
    return out;
  }

  // ---------- Ablage: IndexedDB im Browser, im Speicher als Rückfall für Tests ----------
  function memoryStore(){
    const o = new Map(), r = new Map();
    return {kind:"memory", async putObject(k, v){ o.set(k, v); }, async getObject(k){ return o.get(k) || null; }, async setRef(k, v){ r.set(k, v); }, async getRef(k){ return r.get(k) || null; }};
  }
  function openStore(){
    if (typeof indexedDB === "undefined") return memoryStore();
    let p;
    const db = () => p || (p = new Promise((ok, no) => {
      const q = indexedDB.open("gw-git", 1);
      q.onupgradeneeded = () => { const d = q.result; if (!d.objectStoreNames.contains("objects")) d.createObjectStore("objects", {keyPath:"key"}); if (!d.objectStoreNames.contains("refs")) d.createObjectStore("refs", {keyPath:"key"}); };
      q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
    }));
    const run = (store, mode, fn) => db().then(d => new Promise((ok, no) => { const t = d.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }));
    return {kind:"indexeddb",
      putObject:(k, v) => run("objects", "readwrite", s => s.put({key:k, value:v})),
      getObject:k => run("objects", "readonly", s => s.get(k)).then(x => x ? x.value : null),
      setRef:(k, v) => run("refs", "readwrite", s => s.put({key:k, value:v})),
      getRef:k => run("refs", "readonly", s => s.get(k)).then(x => x ? x.value : null)};
  }
  const acct = a => a && a.user_id ? "u" + a.user_id : a && a.key ? "k" + a.key : "local";

  function repo(opts){
    const name = opts.repo || "", account = opts.account || null, store = opts.store || openStore(), base = acct(account) + ":" + name + ":";
    const objKey = oid => base + "obj:" + oid, refKey = ref => base + "ref:" + ref;
    const put = async o => { await store.putObject(objKey(o.oid), o); return o.oid; };
    const get = async oid => store.getObject(objKey(oid));
    return {
      name, account, store,
      async putObject(o){ return put(o); },
      async getObject(oid){ return get(oid); },
      async setRef(ref, oid){ await store.setRef(refKey(ref), oid); return oid; },
      async getRef(ref){ return store.getRef(refKey(ref)); },
      async commitFiles({branch, parent, files, message, author}){
        const t = treeFromFiles(files);
        for (const o of t.objects) await put(o);
        const par = parent === undefined ? await this.getRef("refs/heads/" + branch) : parent;
        const c = commitObject({tree:t.oid, parents:par ? [par] : [], message, author});
        await put(c);
        await this.setRef("refs/heads/" + branch, c.oid);
        return {oid:c.oid, tree:t.oid, objects:t.objects.concat([c])};
      },
      async log(branch, limit){
        const out = []; let cur = await this.getRef("refs/heads/" + branch), n = 0;
        while (cur && n++ < (limit || 20)){ const c = await get(cur); if (!c) break; const p = parseCommit(c.text); out.push({oid:cur, ...p}); cur = p.parents[0] || null; }
        return out;
      },
      async files(oid){
        const c = await get(oid); if (!c) throw {code:"object_missing", message:"Commit fehlt: " + oid};
        const p = parseCommit(c.text), out = {};
        const walk = async (treeOid, prefix) => {
          const t = await get(treeOid); if (!t) throw {code:"object_missing", message:"Baum fehlt: " + treeOid};
          for (const e of parseTree(t.bytes)){
            const path = prefix ? prefix + "/" + e.name : e.name;
            if (e.type === "tree") await walk(e.oid, path);
            else { const b = await get(e.oid); out[path] = b ? b.text : null; }
          }
        };
        await walk(p.tree, "");
        return out;
      }
    };
  }

  // ---------- Konflikte: Absätze, gleiche Änderung einmal, sonst Konflikt ----------
  function paras(t){ return String(t == null ? "" : t).split("\n\n"); }
  function lcs(x, y){
    const n = x.length, m = y.length, dp = Array.from({length:n + 1}, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const out = new Map(); let i = 0, j = 0;
    while (i < n && j < m){ if (x[i] === y[j]){ out.set(i, j); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
    return out;
  }
  const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  function mergeText(base, local, remote){
    const B = paras(base), A = paras(local), R = paras(remote), ma = lcs(B, A), mr = lcs(B, R), out = [];
    let pb = 0, pa = 0, pr = 0;
    const region = (eb, ea, er) => {
      const b = B.slice(pb, eb), a = A.slice(pa, ea), r = R.slice(pr, er);
      if (eq(a, b)) out.push(...r); else if (eq(r, b) || eq(a, r)) out.push(...a); else out.push({conflict:{base:b, local:a, remote:r}});
    };
    for (let i = 0; i < B.length; i++){
      if (!ma.has(i) || !mr.has(i)) continue;
      region(i, ma.get(i), mr.get(i)); out.push(B[i]); pb = i + 1; pa = ma.get(i) + 1; pr = mr.get(i) + 1;
    }
    region(B.length, A.length, R.length);
    const conflicts = out.filter(x => typeof x !== "string");
    return {clean:!conflicts.length, text:conflicts.length ? null : out.join("\n\n"), conflicts};
  }
  function mergeFiles(base, local, remote){
    const keys = [...new Set([...Object.keys(base || {}), ...Object.keys(local || {}), ...Object.keys(remote || {})])].sort();
    const files = {}, conflicts = [];
    for (const path of keys){
      const b = (base || {})[path], a = (local || {})[path], r = (remote || {})[path];
      if (a === r){ if (a != null) files[path] = a; continue; }
      if (a === b){ if (r != null) files[path] = r; continue; }
      if (r === b){ if (a != null) files[path] = a; continue; }
      if (a == null || r == null){ conflicts.push({path, base:b, local:a, remote:r}); continue; }
      const m = mergeText(b, a, r);
      if (m.clean) files[path] = m.text; else conflicts.push({path, base:b, local:a, remote:r, chunks:m.conflicts});
    }
    return {clean:!conflicts.length, files, conflicts};
  }

  // ---------- GitHub-Git-Objects-Transport ----------
  function transport(opts){
    const repoName = String(opts.repo || ""), api = String(opts.api || "https://api.github.com").replace(/\/+$/, "");
    const doFetch = opts.fetch || (typeof fetch === "function" ? fetch : null), token = opts.token || "";
    const git = opts.git, cache = new Map(), encPath = p => String(p).split("/").map(encodeURIComponent).join("/");
    if (!doFetch) throw {code:"no_fetch", message:"Kein fetch für den Git-Transport."};
    async function request(method, path, body){
      const r = await doFetch(api + path, {method, cache:"no-store", headers:Object.assign({Accept:"application/vnd.github+json", "X-GitHub-Api-Version":"2022-11-28"}, token ? {Authorization:"Bearer " + token} : {}, body ? {"Content-Type":"application/json"} : {}), body:body ? JSON.stringify(body) : undefined});
      const text = await r.text(), data = text ? (() => { try { return JSON.parse(text); } catch (e) { return null; } })() : null;
      if (!r.ok) throw {code:r.status === 404 ? "http_404" : r.status >= 500 ? "server_unavailable" : "http_" + r.status, status:r.status, message:(data && data.message) || r.statusText || ("HTTP " + r.status)};
      return data;
    }
    const check = (kind, got, want) => { if (!got || String(got) !== String(want)) throw {code:"sha_mismatch", object:kind, expected:want, got:got || ""}; return got; };
    async function uploadBlob(oid){
      if (cache.has(oid)) return oid;
      const o = await git.getObject(oid); if (!o || o.type !== "blob") throw {code:"object_missing", object:oid};
      const r = await request("POST", `/repos/${encPath(repoName)}/git/blobs`, {content:o.text, encoding:"utf-8"});
      check("blob", r && r.sha, oid); cache.set(oid, oid); return oid;
    }
    async function uploadTree(oid){
      if (cache.has(oid)) return oid;
      const o = await git.getObject(oid); if (!o || o.type !== "tree") throw {code:"object_missing", object:oid};
      const entries = [];
      for (const e of parseTree(o.bytes)){
        if (e.type === "tree"){ await uploadTree(e.oid); entries.push({path:e.name, mode:"040000", type:"tree", sha:e.oid}); }
        else { await uploadBlob(e.oid); entries.push({path:e.name, mode:e.mode, type:"blob", sha:e.oid}); }
      }
      const r = await request("POST", `/repos/${encPath(repoName)}/git/trees`, {tree:entries});
      check("tree", r && r.sha, oid); cache.set(oid, oid); return oid;
    }
    async function uploadCommit(oid){
      if (cache.has(oid)) return oid;
      const o = await git.getObject(oid); if (!o || o.type !== "commit") throw {code:"object_missing", object:oid};
      const c = parseCommit(o.text); await uploadTree(c.tree);
      const body = {message:c.message, tree:c.tree, parents:c.parents};
      if (c.author) body.author = {name:c.author.name, email:c.author.email, date:c.author.date};
      if (c.committer) body.committer = {name:c.committer.name, email:c.committer.email, date:c.committer.date};
      const r = await request("POST", `/repos/${encPath(repoName)}/git/commits`, body);
      check("commit", r && r.sha, oid); cache.set(oid, oid); return oid;
    }
    return {
      async push({branch, commit, expectedHead}){
        if (!branch || !commit) throw {code:"missing", message:"Branch und Commit sind nötig."};
        await uploadCommit(commit);
        const refPath = `/repos/${encPath(repoName)}/git/ref/heads/${encPath(branch)}`;
        let ref = null; try { ref = await request("GET", refPath); } catch (e) { if (e.code !== "http_404") throw e; }
        const head = ref && ref.object && ref.object.sha;
        if (expectedHead && head !== expectedHead) throw {code:"ref_changed", expected:expectedHead, got:head || ""};
        if (head){ const r = await request("PATCH", `/repos/${encPath(repoName)}/git/refs/heads/${encPath(branch)}`, {sha:commit, force:false}); check("ref", r && r.object && r.object.sha, commit); }
        else { const r = await request("POST", `/repos/${encPath(repoName)}/git/refs`, {ref:"refs/heads/" + branch, sha:commit}); check("ref", r && r.object && r.object.sha, commit); }
        return {commit, head:head || ""};
      },
      uploadBlob, uploadTree, uploadCommit
    };
  }

  return {sha1, object:{blob, tree:treeFromFiles, commit:commitObject, parseCommit, parseTree, oid}, store:{memory:memoryStore, open:openStore}, repo, merge:{text:mergeText, files:mergeFiles}, transport, accountTag:acct};
})();
