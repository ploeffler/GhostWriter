// Anschluss der eigenen Web-App (#662): GitHub-REST mit Token, ohne Netz (fetch ist nachgestellt). Aufruf: node apps/web/tests/ports-web.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "ai", "executor-web.js"), "utf8") + "\n" + fs.readFileSync(path.join(__dirname, "..", "ai", "lauf-anschluss-web.js"), "utf8") + "\n"
  + fs.readFileSync(path.join(__dirname, "..", "ports-web.js"), "utf8");

function load(handler, token, saved){
  const calls = [], mem = Object.assign({"gw.token": token === undefined ? "tok" : token}, saved || {});
  const ctx = {
    S: {owner:"o", repo:"r"}, store: {get:k => mem[k] || null, set:(k, v) => { mem[k] = v; }}, esc: s => String(s), $: () => null, msgBox: () => "",
    crypto:require("node:crypto").webcrypto, TextEncoder, atob: s => Buffer.from(s, "base64").toString("binary"), TextDecoder, Uint8Array, Date, Promise, Map, encodeURIComponent, JSON, Array, String, Object,
    fetch: async (url, opt) => { calls.push({url, method:opt.method, headers:opt.headers, body:opt.body ? JSON.parse(opt.body) : null}); return handler(url, opt, calls); }
  };
  vm.runInNewContext(src + "\n;this.__x = {GW_PORTS, errText, rest, token};", ctx);
  return {x: ctx.__x, calls, mem, ctx};
}
const res = (status, body, text) => ({ok: status < 400, status, statusText: "S" + status, text: async () => text !== undefined ? text : JSON.stringify(body)});
const b64 = s => Buffer.from(s, "utf8").toString("base64");

(async () => {
  // 1. Ohne Token: kein Netzzugriff
  let t = load(() => res(200, {}), "");
  await assert.rejects(t.x.GW_PORTS.git.me(), e => e.code === "no_token");
  assert.equal(t.calls.length, 0);

  // 2. getFile: UTF-8, Blob-Kennung und Commit der Referenz; Token nur an api.github.com
  t = load(url => /\/commits\//.test(url) ? res(200, null, "abc123\n") : res(200, {type:"file", encoding:"base64", content:b64("Grüße\nzweite Zeile"), sha:"blob1"}));
  let f = await t.x.GW_PORTS.git.getFile("chapters/ü/a b.md", "buch/x");
  assert.deepEqual({text:f.text, sha:f.sha, commit:f.commit}, {text:"Grüße\nzweite Zeile", sha:"blob1", commit:"abc123"});
  assert(t.calls.some(c => c.url === "https://api.github.com/repos/o/r/contents/chapters/%C3%BC/a%20b.md?ref=buch%2Fx"));
  assert(t.calls.some(c => c.url === "https://api.github.com/repos/o/r/commits/buch/x" && c.headers.Accept === "application/vnd.github.sha"));
  assert(t.calls.every(c => c.url.startsWith("https://api.github.com/") && c.headers.Authorization === "Bearer tok"));
  // Commit-Kennung wird kurz gemerkt: zweite Datei derselben Referenz fragt sie nicht noch einmal ab
  const before = t.calls.filter(c => /\/commits\//.test(c.url)).length;
  await t.x.GW_PORTS.git.getFile("b.md", "buch/x");
  assert.equal(t.calls.filter(c => /\/commits\//.test(c.url)).length, before);

  // F1: Nur ausdrücklich optionale 404 sind ein leerer Wert; 403/Netzfehler bleiben Fehler.
  t = load(() => res(404, {message:"Not Found"}));
  let logged = []; t.ctx.errLog = e => logged.push(e);
  assert.equal(await t.x.GW_PORTS.git.getFile("ai.yml", "main", {optional:true}), null);
  assert.equal(logged.length, 0);
  await assert.rejects(t.x.GW_PORTS.git.getFile("ai.yml", "main"), e => e.code === "http_404");
  t.x.errText({code:"http_404"}); assert.equal(logged.length, 1);
  assert.match(t.x.errText({code:"ai_setup", setup:true, message:"Bitte KI einrichten."}), /^Bitte KI/);
  assert.equal(logged.length, 1, "Einrichtung ist kein App-Fehler");
  t = load(() => res(403, {message:"Forbidden"}));
  await assert.rejects(t.x.GW_PORTS.git.getFile("ai.yml", "main", {optional:true}), e => e.code === "http_403");
  t = load(() => { throw new TypeError("offline"); });
  await assert.rejects(t.x.GW_PORTS.git.getFile("ai.yml", "main", {optional:true}), e => e.code === "offline");

  // 3. Fehlerabbildung
  t = load(() => res(404, {message:"Not Found"}));
  await assert.rejects(t.x.GW_PORTS.git.getFile("x", "main"), e => e.code === "http_404");
  t = load(() => { throw new TypeError("offline"); });
  await assert.rejects(t.x.GW_PORTS.git.me(), e => e.code === "offline");
  t = load(() => res(503, {}));
  await assert.rejects(t.x.GW_PORTS.git.me(), e => e.code === "server_unavailable");
  const E = t.x.errText;
  assert.match(E({code:"http_401"}), /ungültig oder abgelaufen/);
  assert.match(E({code:"http_403", message:"API rate limit exceeded"}), /begrenzt/);
  assert.match(E({code:"http_403", message:"Resource not accessible"}), /Contents/);
  assert.match(E({code:"http_404"}), /owner\/repo/);
  assert.match(E({code:"offline"}), /Keine Verbindung/);
  logged.length = 0; t.ctx.errLog = e => logged.push(e);
  assert.match(E({code:"account_busy"}), /bereits hochgeladen/);
  assert.equal(logged.length, 0, "account_busy ist kein App-Fehler");
  E({code:"http_404"}); assert.equal(logged.length, 1);

  // 4. Listen: Änderungspakete, Commits (flache Form wie im Konnektor), Verzeichnisse
  t = load(url => /\/pulls\/7\/commits/.test(url) ? res(200, [{sha:"s1", commit:{message:"M", author:{date:"2026-11-26T10:00:00Z", name:"N"}}}])
                  : /\/pulls\?/.test(url) ? res(200, [{number:7}]) : res(200, {message:"Not Found"}));
  assert.equal((await t.x.GW_PORTS.git.listPRs({head:"ghostwriter/b", base:"b"}))[0].number, 7);
  assert(t.calls[0].url.endsWith("/pulls?state=open&per_page=5&head=o%3Aghostwriter%2Fb&base=b"));
  await t.x.GW_PORTS.git.listPRs({base:"b", perPage:100, page:2});   // #985: alle offenen Pakete mit Ziel, seitenweise, ohne head-Filter
  assert(t.calls[t.calls.length - 1].url.endsWith("/pulls?state=open&per_page=100&page=2&base=b"));
  await t.x.GW_PORTS.git.listPRs({state:"closed", base:"buch/x", perPage:100});   // #1457: Verlauf fragt geschlossene Pakete ab
  assert(t.calls[t.calls.length - 1].url.endsWith("/pulls?state=closed&per_page=100&base=buch%2Fx"));
  await t.x.GW_PORTS.git.listPRs({state:"unbekannt", base:"b"});   // unbekannter Zustand fällt auf open zurück
  assert(t.calls[t.calls.length - 1].url.endsWith("/pulls?state=open&per_page=5&base=b"));
  t = load(url => /\/pulls\/9$/.test(url) ? res(200, {mergeable:true, mergeable_state:"clean", head:{sha:"abc"}}) : res(200, {message:"Not Found"}));
  assert.deepEqual(JSON.parse(JSON.stringify(await t.x.GW_PORTS.git.prState(9))), {mergeable:true, state:"clean", head:"abc"});
  t = load(url => /\/pulls\/7\/commits/.test(url) ? res(200, [{sha:"s1", commit:{message:"M", author:{date:"2026-11-26T10:00:00Z", name:"N"}}}]) : res(200, []));
  assert.deepEqual(JSON.parse(JSON.stringify((await t.x.GW_PORTS.git.prCommits(7))[0])), {sha:"s1", message:"M", author:{date:"2026-11-26T10:00:00Z", name:"N"}});
  assert.deepEqual(JSON.parse(JSON.stringify(await t.x.GW_PORTS.git.listDir("d"))), []);   // kein Array → leer

  // #1575: Dateiliste eines Pakets (alle Seiten, nur Name und Zeilen) und Verwerfen (schließen, Branch löschen)
  const manyFiles = Array.from({length:100}, (_, i) => ({filename:"f" + i + ".md", additions:1, deletions:0}));
  t = load(url => /\/pulls\/5\/files\?per_page=100&page=1$/.test(url) ? res(200, manyFiles)
                : /\/pulls\/5\/files\?per_page=100&page=2$/.test(url) ? res(200, [{filename:"f99.md", additions:1, deletions:0}, {filename:"z.md", additions:0, deletions:2}])
                : res(200, []));
  const fl = await t.x.GW_PORTS.git.prFiles(5);
  assert.equal(fl.length, 101); assert.deepEqual(JSON.parse(JSON.stringify(fl[100])), {filename:"z.md", additions:0, deletions:2, status:""});
  assert(t.calls[0].url.endsWith("/pulls/5/files?per_page=100&page=1")); assert(t.calls[1].url.endsWith("/pulls/5/files?per_page=100&page=2"));
  t = load(() => res(200, {number:5, state:"closed"}));
  await t.x.GW_PORTS.git.closePR(5);
  assert.equal(t.calls[0].method, "PATCH"); assert(t.calls[0].url.endsWith("/pulls/5")); assert.deepEqual(JSON.parse(JSON.stringify(t.calls[0].body)), {state:"closed"});
  t = load(() => res(204, null, ""));
  await t.x.GW_PORTS.git.deleteBranch("ghostwriter/chat/a b");
  assert.equal(t.calls[0].method, "DELETE"); assert(t.calls[0].url.endsWith("/git/refs/heads/ghostwriter/chat/a%20b"));

  // 5. Schreiben: Blobs, Baum, Commit, Branch ohne Gewalt vorrücken; Kennung in der Nachricht
  t = load((url, opt) => {
    if (/git\/ref\/heads/.test(url)) return res(200, {object:{sha:"h0"}});
    if (/git\/commits\/h0/.test(url)) return res(200, {tree:{sha:"t0"}});
    if (/git\/blobs/.test(url)) return res(201, {sha:"b" + JSON.parse(opt.body).content.length});
    if (/git\/trees/.test(url)) return res(201, {sha:"t1"});
    if (/git\/commits/.test(url)) return res(201, {sha:"c1"});
    return res(200, {});
  });
  await t.x.GW_PORTS.git.pushFiles("ghostwriter/b", [{path:"a.md", content:"Ä"}, {path:"b.yml", content:"x: 1"}], "Abschnitt gespeichert", "section.update");
  const tree = t.calls.find(c => /git\/trees/.test(c.url)).body, commit = t.calls.find(c => /git\/commits$/.test(c.url)).body, patch = t.calls[t.calls.length - 1];
  assert.equal(tree.base_tree, "t0"); assert.equal(tree.tree.length, 2); assert.equal(tree.tree[0].mode, "100644");
  assert.equal(commit.message, "Abschnitt gespeichert\n\nGhostWriter Web-App\nGhostWriter-Aktion: section.update"); assert.deepEqual(JSON.parse(JSON.stringify(commit.parents)), ["h0"]);
  assert.equal(patch.method, "PATCH"); assert(patch.url.endsWith("/git/refs/heads/ghostwriter/b")); assert.equal(patch.body.force, false); assert.equal(patch.body.sha, "c1");
  // Dateien im selben Commit entfernen (#951, Buch anlegen): Ordner und Einzeldateien als sha:null, nur vorhandene Blobs
  t = load((url, opt) => {
    if (/git\/ref\/heads/.test(url)) return res(200, {object:{sha:"h0"}});
    if (/git\/commits\/h0/.test(url)) return res(200, {tree:{sha:"t0"}});
    if (/git\/trees\/t0\?recursive=1/.test(url)) return res(200, {tree:[{path:"series/ser-a/series.yml", type:"blob", mode:"100644"}, {path:"series", type:"tree", mode:"040000"}, {path:"sources/a.md", type:"blob", mode:"100644"}, {path:"assistant.yml", type:"blob", mode:"100644"}, {path:"seriesx.md", type:"blob", mode:"100644"}, {path:"ghostwriter.yml", type:"blob", mode:"100644"}]});
    if (/git\/blobs/.test(url)) return res(201, {sha:"b1"});
    if (/git\/trees/.test(url)) return res(201, {sha:"t1"});
    if (/git\/commits/.test(url)) return res(201, {sha:"c1"});
    return res(200, {});
  });
  await t.x.GW_PORTS.git.pushFiles("buch/n", [{path:"ghostwriter.yml", content:"x"}], "Neu", "library.book.create", {prefixes:["series/", "sources/"], paths:["assistant.yml"]});
  const rt = t.calls.find(c => /git\/trees$/.test(c.url)).body.tree.map(e => e.path + ":" + e.sha).join();
  assert.equal(rt, "ghostwriter.yml:b1,series/ser-a/series.yml:null,sources/a.md:null,assistant.yml:null");
  // Branch inzwischen geändert (422): verständliche Meldung, nichts überschrieben
  t = load((url, opt) => /git\/refs\//.test(url) && opt.method === "PATCH" ? res(422, {message:"Update is not a fast forward"})
         : /git\/ref\/heads/.test(url) ? res(200, {object:{sha:"h0"}}) : /git\/commits\/h0/.test(url) ? res(200, {tree:{sha:"t0"}}) : res(201, {sha:"x"}));
  await assert.rejects(t.x.GW_PORTS.git.pushFiles("w", [{path:"a", content:"b"}], "m"), e => /inzwischen geändert/.test(e.message));

  // Formular-Stand (#1060): vor dem ersten Schreibaufruf auf unveränderten Kopf bestehen.
  t = load(url => /git\/ref\/heads/.test(url) ? res(200, {object:{sha:"new-head"}}) : res(200, {}));
  await assert.rejects(t.x.GW_PORTS.git.pushFiles("w", [{path:"ghostwriter.yml", content:"x"}], "m", "project.analysis.update", undefined, "old-head"), e => e.code === "http_409");
  assert.equal(t.calls.length, 1); assert.equal(t.calls[0].method, "GET");

  // 6. Merge, Arbeits-Branch, Änderungspaket
  t = load(url => /git\/ref\/heads/.test(url) ? res(200, {object:{sha:"h0"}}) : res(200, {}));
  await t.x.GW_PORTS.git.createBranch("ghostwriter/b", "b");
  assert.deepEqual(JSON.parse(JSON.stringify(t.calls[1].body)), {ref:"refs/heads/ghostwriter/b", sha:"h0"});
  await t.x.GW_PORTS.git.mergePR(3, {title:"T", expectedHeadSha:"h9"});
  assert.deepEqual(JSON.parse(JSON.stringify(t.calls[2].body)), {merge_method:"merge", commit_title:"T", sha:"h9"});
  await t.x.GW_PORTS.git.createPR({head:"h", base:"b", title:"t", body:"x"});
  assert.equal(t.calls[3].url, "https://api.github.com/repos/o/r/pulls");
  // #1038: Entwurf → fertig nur über GraphQL mit der Knotenkennung; GraphQL-Fehler werden zum Fehler, nicht still verschluckt
  t = load(() => res(200, {data:{markPullRequestReadyForReview:{pullRequest:{isDraft:false}}}}));
  await t.x.GW_PORTS.git.markReady("PR_node"); assert.equal(t.calls[0].url, "https://api.github.com/graphql"); assert.equal(t.calls[0].method, "POST");
  assert.equal(t.calls[0].body.variables.id, "PR_node"); assert.match(t.calls[0].body.query, /markPullRequestReadyForReview/);
  t = load(() => res(200, {errors:[{message:"Resource not accessible by personal access token"}], data:null}));
  await assert.rejects(t.x.GW_PORTS.git.markReady("PR_node"), e => /not accessible/.test(e.message));
  // #1030: Bemerkung als eigener Kommentar mit Kennzeichen; vorhanden → ersetzen (kein zweiter), fremder Kommentar mit gleichem Kennzeichen zählt nicht
  const MK = "<!-- gw-merge-note -->", mine = {id:11, user:{id:5}, body:MK + "\nalt"}, foreign = {id:12, user:{id:6}, body:MK + "\nfremd"};
  t = load((url, opt) => url.endsWith("/user") ? res(200, {login:"me", id:5}) : /issues\/3\/comments\?/.test(url) ? res(200, [foreign, mine]) : res(200, {id:99}));
  let sv = await t.x.GW_PORTS.git.saveMergeNote(3, MK + "\nneu", MK); assert.deepEqual(JSON.parse(JSON.stringify(sv)), {id:11, created:false});
  assert(t.calls.some(c => c.method === "PATCH" && c.url.endsWith("/issues/comments/11") && c.body.body === MK + "\nneu")); assert(!t.calls.some(c => c.method === "POST"));
  t = load((url, opt) => url.endsWith("/user") ? res(200, {login:"me", id:5}) : /issues\/3\/comments\?/.test(url) ? res(200, [foreign]) : res(201, {id:99}));
  sv = await t.x.GW_PORTS.git.saveMergeNote(3, MK + "\nneu", MK); assert.deepEqual(JSON.parse(JSON.stringify(sv)), {id:99, created:true}); assert(t.calls.some(c => c.method === "POST" && c.url.endsWith("/issues/3/comments")));
  t = load((url, opt) => url.endsWith("/user") ? res(200, {login:"me", id:5}) : /comments\?/.test(url) ? res(200, [{id:11, user:{id:5}, body:MK + "\ngleich"}]) : res(200, {}));
  await t.x.GW_PORTS.git.saveMergeNote(3, MK + "\ngleich", MK); assert(!t.calls.some(c => c.method !== "GET"), "unveränderte Bemerkung wird nicht erneut geschrieben");
  // #1025: Retry-After einer begrenzten Antwort erreicht den Aufrufer (Sekunden), sonst bleibt die Fehlerform unverändert
  t = load(() => Object.assign(res(403, {message:"You have exceeded a secondary rate limit"}), {headers:{get:k => k === "retry-after" ? "42" : null}}));
  await assert.rejects(t.x.rest("POST", "/repos/o/r/issues", {a:1}), e => e.status === 403 && e.retryAfter === 42);
  t = load(() => res(404, {message:"Not Found"})); await assert.rejects(t.x.rest("GET", "/x"), e => e.status === 404 && !("retryAfter" in e));
  // Konto-Metadaten gehören zum konkreten Token, nicht zu einem alten S.login.
  t = load(() => res(200, {login:"alice", id:11}));
  assert.equal(await t.x.GW_PORTS.git.me(), "alice");
  const a = await t.x.GW_PORTS.git.account({cached:true}); assert.equal(a.user_id, 11); assert.match(a.key, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(t.mem["gw.account"], /"tok"/);
  const reboot = load(() => { throw Error("offline"); }, "tok", {"gw.account":t.mem["gw.account"]});
  assert.equal((await reboot.x.GW_PORTS.git.account({cached:true})).user_id, 11, "Offline-Neuladen behält nur die passende Bindung");
  reboot.mem["gw.token"] = "tok-B"; assert.equal(await reboot.x.GW_PORTS.git.account({cached:true}), null);
  // Nach Tokenwechsel zwingend erneut bestätigen, auch wenn der alte Login noch im App-Zustand steht.
  t.mem["gw.token"] = "tok-B"; t.ctx.S.login = "alice";
  assert.equal(await t.x.GW_PORTS.git.account({cached:true}), null);
  t = load(() => res(200, {login:"alice"})); await assert.rejects(t.x.GW_PORTS.git.account({fresh:true}), e => e.code === "account_unknown");
  // Eine verzögerte Antwort zum alten Token darf keinen Cache für den neuen Token erzeugen.
  t = load(() => { t.mem["gw.token"] = "tok-B"; return res(200, {login:"alice", id:11}); });
  await assert.rejects(t.x.GW_PORTS.git.account({fresh:true}), e => e.code === "account_changed"); assert.equal(t.mem["gw.account"], undefined);
  // Der Schreibschutz gilt auch zwischen den REST-Teilschritten eines Uploads.
  t = load((url, opt) => {
    if (url.endsWith("/user")) return res(200, {login:"alice", id:11});
    if (/git\/ref\/heads/.test(url)) return res(200, {object:{sha:"h0"}});
    if (/git\/commits\/h0/.test(url)) return res(200, {tree:{sha:"t0"}});
    if (/git\/blobs/.test(url)){ t.mem["gw.token"] = "tok-B"; return res(201, {sha:"blob"}); }
    return res(200, {});
  });
  const actor = await t.x.GW_PORTS.git.account({fresh:true});
  await assert.rejects(t.x.GW_PORTS.git.withAccount(actor, () => t.x.GW_PORTS.git.pushFiles("w", [{path:"a", content:"b"}], "m")), e => e.code === "account_changed");
  assert(t.calls.every(c => c.headers.Authorization === "Bearer tok"), "kein Teilaufruf geht unter dem neuen Konto hinaus");
  assert(!t.calls.some(c => /git\/trees$|git\/commits$|git\/refs\/heads/.test(c.url)), "nach Wechsel weder Baum noch Commit noch Ref schreiben");
  // Wechsel nach dem Baum-Schreiben bzw. beim Branch-Anlegen stoppt ebenfalls vor dem nächsten Schreibaufruf.
  for (const stage of ["tree", "branch"]) {
    t = load((url, opt) => {
      if (url.endsWith("/user")) return res(200, {login:"alice", id:11});
      if (/git\/ref\/heads/.test(url)){ if (stage === "branch") t.mem["gw.token"] = "tok-B"; return res(200, {object:{sha:"h0"}}); }
      if (/git\/commits\/h0/.test(url)) return res(200, {tree:{sha:"t0"}});
      if (/git\/blobs/.test(url)) return res(201, {sha:"blob"});
      if (/git\/trees$/.test(url)){ t.mem["gw.token"] = "tok-B"; return res(201, {sha:"tree"}); }
      return res(200, {});
    });
    const who = await t.x.GW_PORTS.git.account({fresh:true});
    await assert.rejects(t.x.GW_PORTS.git.withAccount(who, () => stage === "branch" ? t.x.GW_PORTS.git.createBranch("w", "main") : t.x.GW_PORTS.git.pushFiles("w", [{path:"a", content:"b"}], "m")), e => e.code === "account_changed");
    assert(t.calls.every(c => c.headers.Authorization === "Bearer tok"));
    assert(!t.calls.some(c => /git\/commits$|git\/refs(?:$|\/heads)/.test(c.url)));
  }
  // Ohne WebCrypto bleibt eine frisch bestätigte Identität nur in dieser Sitzung nutzbar.
  t = load(() => res(200, {login:"alice", id:11})); t.ctx.crypto = undefined;
  assert.equal((await t.x.GW_PORTS.git.account({fresh:true})).user_id, 11);
  assert.equal((await t.x.GW_PORTS.git.account({cached:true})).user_id, 11);
  assert.equal(t.mem["gw.account"], undefined);
  // Logout beendet einen laufenden Auftrag auch dann, wenn derselbe Token danach wieder eingegeben wird.
  t = load(() => res(200, {login:"alice", id:11})); const same = await t.x.GW_PORTS.git.account({fresh:true});
  await assert.rejects(t.x.GW_PORTS.git.withAccount(same, async guard => { t.x.GW_PORTS.git.clearAccount(); guard(); }), e => e.code === "account_changed");
  assert.equal(t.mem["gw.account"], "");
  // Q287: parallele Schreibvorgänge warten aufeinander, statt account_busy zu werfen.
  t = load(() => res(200, {login:"alice", id:11}));
  const queued = await t.x.GW_PORTS.git.account({fresh:true}), order = []; let release;
  const first = t.x.GW_PORTS.git.withAccount(queued, async () => {
    order.push("first-start");
    await new Promise(resolve => { release = resolve; });
    order.push("first-end");
  });
  const second = t.x.GW_PORTS.git.withAccount(queued, async () => { order.push("second"); });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(order, ["first-start"], "zweiter Schreibvorgang startet nicht parallel");
  assert.equal(t.x.GW_PORTS.git.writing(), true);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(order, ["first-start", "first-end", "second"]);
  assert.equal(t.x.GW_PORTS.git.writing(), false);
  // Kontowechsel während des Wartens: der zweite Auftrag startet nicht mehr.
  t = load(() => res(200, {login:"alice", id:11}));
  const held = await t.x.GW_PORTS.git.account({fresh:true}); let releaseHeld;
  const blocking = t.x.GW_PORTS.git.withAccount(held, () => new Promise(resolve => { releaseHeld = resolve; }));
  const waiting = t.x.GW_PORTS.git.withAccount(held, async () => { throw new Error("darf nicht laufen"); });
  await new Promise(resolve => setImmediate(resolve));
  t.mem["gw.token"] = "tok-B";
  releaseHeld();
  await assert.rejects(waiting, e => e.code === "account_changed");
  await blocking;
  // Repository öffnen: bestätigtes Konto, kanonischer Name, Fehler und verspätete Antwort.
  let started, respond, stale, bookStarted, releaseBook;
  const delayed = new Promise(resolve => { stale = resolve; });
  t = load((url, opt) => {
    if (url.endsWith("/user")) return res(200, {login:"reader", id:11});
    if (url.endsWith("/old/name")) return res(200, {full_name:"New/Name"});
    if (url.includes("/denied/")) return res(403, {message:"Denied"});
    if (url.includes("/slow/") && url.endsWith("/contents/library.json")){
      started();
      return new Promise(resolve => { respond = resolve; });
    }
    if (url.includes("/standalone/")){
      if (url.endsWith("/contents/library.json")) return res(404, {message:"Not Found"});
      if (url.endsWith("/contents/ghostwriter-index.json")) return res(200, {
        type:"file", encoding:"base64", content:b64('{"chapters":[]}')
      });
    }
    if (url.includes("/single/") && url.endsWith("/contents/library.json")) return res(200, {
      type:"file", encoding:"base64", content:b64('{"books":[{"branch":"main"}]}')
    });
    if (url.endsWith("/contents/library.json")) return res(200, {
      type:"file", encoding:"base64", content:b64('{"books":[]}')
    });
    return res(200, {}, "head");
  });
  const views = [], snapshots = [];
  Object.assign(t.ctx, {
    busy(){}, show:(view, arg) => views.push({view, arg}), document:{addEventListener(){}}
  });
  t.ctx.S.files = new Map();
  t.ctx.S.login = "reader";
  for (const file of ["konten-web.js", "../shared/s02-dateien.js", "../shared/s07-laden.js"]){
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), t.ctx);
  }
  vm.runInContext("this.api = {loadRepo, accRemember, accSwitch, accRepos, connectView};", t.ctx);
  t.x.GW_PORTS.snap = {put:(repo, ref, file) => snapshots.push([repo, file])};
  await t.ctx.api.loadRepo("old/name");
  assert.equal(t.ctx.api.accRepos()[0].repo, "New/Name");
  assert.equal(views.at(-1).view, "library");
  await t.ctx.api.loadRepo("o/denied");
  assert.equal(t.ctx.api.accRepos().length, 1);
  assert.deepEqual(views.at(-1), {view:"connect", arg:"o/denied"});
  assert.match(t.ctx.S.msg.html, /verweigert/);
  const app = {};
  t.ctx.$ = id => id === "app" ? app : null;
  t.ctx.api.connectView("o/denied");
  assert.match(app.innerHTML, /<option value="New\/Name">New\/Name<\/option>/);
  assert.match(app.innerHTML, /value="" selected>Anderes Repository/);
  assert.match(app.innerHTML, /id="repoIn"[^>]+value="o\/denied"/);
  t.ctx.api.connectView();
  assert.match(app.innerHTML, /<option value="New\/Name" selected>/);
  t.ctx.api.accRemember("second", {login:"other", user_id:22});
  started = stale;
  const opening = t.ctx.api.loadRepo("o/slow");
  await delayed;
  await t.ctx.api.accSwitch(22);
  respond(res(200, {type:"file", encoding:"base64", content:b64('{"books":[]}')}));
  await opening;
  assert.equal(views.at(-1).view, "connect");
  assert.equal(t.ctx.api.accRepos().length, 0);
  assert.ok(!snapshots.some(([repo]) => repo === "o/slow"));
  await t.ctx.api.accSwitch(11);
  assert.deepEqual(Array.from(t.ctx.api.accRepos(), x => x.repo), ["New/Name"]);
  const bookOpened = new Promise(resolve => { bookStarted = resolve; });
  t.ctx.fixtureOpenBook = () => new Promise(resolve => { releaseBook = resolve; bookStarted(); });
  vm.runInContext("openBook = fixtureOpenBook;", t.ctx);
  const single = t.ctx.api.loadRepo("o/single");
  await bookOpened;
  assert.equal(t.x.GW_PORTS.repoOpeningBook, true);
  const requests = t.calls.length;
  await t.ctx.api.loadRepo("o/other");
  assert.equal(t.calls.length, requests, "Der laufende Buchaufruf behält den Repository-Kontext");
  assert.equal(t.ctx.S.repo, "single");
  assert.match(t.ctx.S.msg.html, /gerade geöffnet/);
  releaseBook();
  await single;
  assert.equal(t.x.GW_PORTS.repoOpeningBook, false);
  await t.ctx.api.loadRepo("o/other");
  assert.equal(t.ctx.api.accRepos()[0].repo, "o/other");
  t.ctx.fixtureOpenBook = async () => { throw new Error("fixture"); };
  vm.runInContext("openBook = fixtureOpenBook;", t.ctx);
  await assert.rejects(t.ctx.api.loadRepo("o/single"), /fixture/);
  assert.equal(t.x.GW_PORTS.repoOpeningBook, false);
  t.ctx.fixtureOpenBook = async () => {
    t.ctx.S.book = null;
    t.ctx.S.msg = {kind:"err", html:"ghostwriter.yml fehlt"};
  };
  vm.runInContext("openBook = fixtureOpenBook;", t.ctx);
  const recent = t.ctx.api.accRepos()[0].repo;
  await t.ctx.api.loadRepo("o/standalone");
  assert.equal(t.ctx.api.accRepos()[0].repo, recent, "Der Index allein reicht nicht aus");
  assert.ok(!t.ctx.api.accRepos().some(x => x.repo === "o/standalone"));
  assert.deepEqual(views.at(-1), {view:"connect", arg:"o/standalone"});
  assert.match(t.ctx.S.msg.html, /ghostwriter.yml fehlt/);

  t.ctx.fixtureOpenBook = async branch => {
    t.ctx.S.book = {branch};
    t.ctx.S.msg = null;
    return true;
  };
  vm.runInContext("openBook = fixtureOpenBook;", t.ctx);
  await t.ctx.api.loadRepo("o/standalone");
  assert.equal(t.ctx.api.accRepos()[0].repo, "o/standalone");
  console.log("ports-web ok");
})().catch(e => { console.error(e); process.exit(1); });
