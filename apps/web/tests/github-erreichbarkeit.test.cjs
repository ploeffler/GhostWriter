// Erreichbarkeit von GitHub (#1454): rest() meldet Erfolg, net-web.js bestätigt einen Ausfall erst.
// Aufruf: node apps/web/tests/github-erreichbarkeit.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const res = (status, body, headers) => ({ok:status >= 200 && status < 300, status, statusText:"HTTP " + status,
  headers:{get:k => (headers || {})[String(k).toLowerCase()] || null}, text:async () => typeof body === "string" ? body : JSON.stringify(body || {})});

function make(){
  const mem = new Map([["gw.token", "tok"]]), timers = [];
  const st = {flushes:0, memFlush:0, obRender:0, writes:0};
  let tid = 0, now = 1000000;
  const queue = [];
  const netEl = {hidden:true, className:"", _text:""};
  Object.defineProperty(netEl, "textContent", {get(){ return this._text; }, set(v){ this._text = v; st.writes++; }});
  const ctx = {
    store:{get:k => mem.has(k) ? mem.get(k) : null, set:(k, v) => { mem.set(k, v); }},
    navigator:{onLine:true}, S:{stale:0, owner:"o", repo:"r", book:null}, TOKEN_KEY:"gw.token", LAST_HDR:{expires:""},
    fetch:(url) => { const f = queue.shift(); if (!f) throw new Error("unerwarteter Abruf: " + url); return f(url); },
    setTimeout:(fn, ms) => { const id = ++tid; timers.push({id, fn, ms:ms || 0, at:now + (ms || 0)}); return id; },
    clearTimeout:id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); },
    AbortController:function(){ this.signal = {}; this.abort = () => {}; },
    $:id => id === "net" ? netEl : null,
    obRender:() => { st.obRender++; }, memFlush:() => { st.memFlush++; },
    document:{hidden:false, addEventListener(){}}, window:{addEventListener(){}},
    JSON, Promise, Math, Number, Object, Array, Date, String, Set, Map, RegExp, Error, console
  };
  vm.createContext(ctx);
  vm.runInContext("function aiLaufAnschluss(){ return {}; }\n" +
    ["net-web.js", "ports-web.js"].map(read).join("\n") +
    "\nthis.api = {NET, netProbe, netOk, netFailed, netRender, netSchedule, rest, GW_PORTS};", ctx);
  let flushes = 0;
  ctx.api.GW_PORTS.outbox = {flush:() => { flushes++; st.flushes++; }};
  return {ctx, api:ctx.api, NET:ctx.api.NET, netEl, st, mem, timers,
    queue: h => queue.push(h),
    ok: (body, headers) => queue.push(() => Promise.resolve(res(200, body === undefined ? {} : body, headers))),
    status: (code, msg) => queue.push(() => Promise.resolve(res(code, {message:msg || "HTTP " + code}))),
    bricht: () => queue.push(() => Promise.reject(new Error("Netz weg"))),
    /* nächsten fälligen Timer ausführen und das Ergebnis der Prüfung abwarten */
    async tick(){ if (!timers.length) throw new Error("kein Timer angesetzt"); timers.sort((a, b) => a.at - b.at); const t = timers.shift(); now = t.at; return t.fn(); },
    get flushes(){ return flushes; }
  };
}

(async () => {
  // 1 Eine erfolgreiche Leseantwort nimmt die Leiste sofort weg (der gemeldete Fehler)
  let t = make();
  t.NET.github = false; t.NET.wasDown = true; t.api.netRender();
  assert.equal(t.netEl.hidden, false, "Leiste steht");
  assert.match(t.netEl.textContent, /nicht erreichbar/);
  t.ok({login:"ploeffler"});
  const u = await t.api.rest("GET", "/user");
  assert.equal(u.login, "ploeffler");
  assert.equal(t.NET.github, true, "eine gelesene Antwort belegt Erreichbarkeit");
  assert.equal(t.netEl.hidden, true, "Leiste verschwindet sofort");
  assert.equal(t.NET.wait, 10000, "Backoff zurückgesetzt");
  assert.equal(t.flushes, 1, "Wartendes wird nach der Rückkehr hochgeladen");

  // 2 Auch ein Schreibweg meldet Erreichbarkeit
  t = make();
  t.NET.github = false; t.api.netRender();
  t.ok({content:{sha:"abc"}});
  await t.api.rest("PUT", "/repos/o/r/contents/x.md", {message:"x", content:"eA=="});
  assert.equal(t.NET.github, true);
  assert.equal(t.netEl.hidden, true, "Schreiben nimmt die Leiste ebenfalls weg");

  // 3 Ein spätes Ergebnis einer alten Prüfung überschreibt keinen neueren Erfolg
  t = make();
  let probeFertig;
  t.queue(() => new Promise((_, no) => { probeFertig = no; }));   // Prüfung hängt
  const probe = t.api.netProbe();
  t.ok({login:"ploeffler"});
  await t.api.rest("GET", "/user");                                // neuere Beobachtung: Erfolg
  probeFertig(new Error("Netz weg"));                              // alte Prüfung scheitert erst jetzt
  await probe;
  assert.equal(t.NET.github, true, "der alte Fehlschlag zählt nicht mehr");
  assert.equal(t.netEl.hidden, true, "keine Leiste");
  assert.equal(t.NET.zweifel, false);

  // 3b Umgekehrt: ein spätes Erfolgsergebnis hebt keinen neueren, bestätigten Ausfall auf
  t = make();
  let spaet;
  t.queue(() => new Promise(ok => { spaet = ok; }));                 // Prüfung A hängt
  const alt = t.api.netProbe();
  t.bricht(); await assert.rejects(t.api.rest("GET", "/user"), e => e.code === "offline");
  t.bricht(); await t.tick();                                       // Nachprüfung scheitert: Ausfall bestätigt
  assert.equal(t.NET.github, false);
  spaet(res(200, {}));                                              // Prüfung A meldet sich spät mit Erfolg
  await alt;
  assert.equal(t.NET.github, false, "der bestätigte Ausfall bleibt");
  assert.equal(t.netEl.hidden, false, "die Leiste bleibt stehen");

  // 4 Einzelstörung: ein Fehlschlag allein zeigt keine Leiste, die Nachprüfung gelingt
  t = make();
  t.bricht();
  await assert.rejects(t.api.rest("GET", "/user"), e => e.code === "offline");
  assert.equal(t.NET.github, null, "noch kein Ausfall gemeldet");
  assert.equal(t.netEl.hidden, true, "keine Leiste nach einem einzelnen Fehlschlag");
  assert.equal(t.NET.zweifel, true, "Nachprüfung ist angesetzt");
  assert.equal(t.timers.length, 1);
  t.ok({});
  assert.equal(await t.tick(), true, "die Nachprüfung gelingt");
  assert.equal(t.NET.github, true);
  assert.equal(t.netEl.hidden, true);
  assert.equal(t.NET.zweifel, false);
  assert.equal(t.flushes, 0, "kein Hochladen ohne Ausfall");

  // 5 Bestätigter Ausfall: Leiste erscheint und bleibt
  t = make();
  t.NET.github = null;
  t.bricht(); await assert.rejects(t.api.rest("GET", "/user"));
  t.bricht(); await t.tick();
  assert.equal(t.NET.github, false);
  assert.equal(t.netEl.hidden, false, "Leiste erscheint");
  assert.match(t.netEl.textContent, /GitHub ist gerade nicht erreichbar/);
  assert.equal(t.timers.length, 1, "nächste Prüfung ist angesetzt");

  // 6 Rückkehr: ein erfolgreicher Aufruf räumt die Leiste weg, ohne auf die Prüfung zu warten
  const vorher = t.st.writes;
  t.ok({});
  await t.api.rest("GET", "/user");
  assert.equal(t.netEl.hidden, true, "Leiste weg");
  assert.ok(t.st.writes > vorher, "die Änderung wird geschrieben");
  assert.equal(t.NET.wait, 10000);
  assert.equal(t.flushes, 1);
  assert.equal(t.timers.length, 0, "kein Dauerabfragen, solange GitHub antwortet");

  // 7 401 und 403: weder Erfolg der Aktion noch Netzausfall
  t = make();
  t.status(401, "Bad credentials");
  await assert.rejects(t.api.rest("GET", "/user"), e => e.code === "http_401");
  assert.equal(t.NET.github, null, "kein Ausfall");
  assert.equal(t.NET.zweifel, false, "auch keine Nachprüfung");
  assert.equal(t.netEl.hidden, true, "keine Leiste");
  assert.equal(t.flushes, 0, "kein Erfolg, kein Hochladen");
  t.NET.github = false; t.api.netRender();
  t.status(403, "Resource not accessible by integration");
  await assert.rejects(t.api.rest("GET", "/user"), e => e.code === "http_403");
  assert.equal(t.NET.github, false, "unverändert: kein Erfolg, aber auch kein neuer Ausfall");
  assert.equal(t.flushes, 0);

  // 8 Gedäckelter Backoff: 10 s, 20 s, 40 s …, höchstens 5 min; Erfolg setzt zurück
  t = make();
  t.NET.github = false; t.NET.wait = 10000;
  t.api.netSchedule();
  assert.equal(t.timers[0].ms, 10000, "erste Prüfung nach 10 s");
  assert.equal(t.NET.wait, 20000, "Abstand wächst");
  t.bricht(); await t.tick();
  assert.equal(t.timers[0].ms, 20000, "zweite Prüfung nach 20 s");
  t.bricht(); await t.tick();
  assert.equal(t.timers[0].ms, 40000);
  t.NET.wait = 300000;
  t.api.netSchedule();
  assert.equal(t.timers[0].ms, 300000, "gedeckelt bei 5 min");
  assert.equal(t.NET.wait, 300000, "der Deckel wächst nicht weiter");
  t.ok({}); await t.tick();
  assert.equal(t.NET.wait, 10000, "Erfolg setzt den Abstand zurück");

  // 9 Keine Rendering-Schleife: gleicher Text wird nicht erneut geschrieben
  t = make();
  t.NET.github = false; t.api.netRender();
  assert.equal(t.st.writes, 1, "einmal geschrieben");
  t.api.netOk();
  assert.equal(t.st.writes, 2, "die Änderung wird genau einmal geschrieben");
  const geschrieben = t.st.writes;
  for (let i = 0; i < 20; i++){ t.api.netRender(); t.api.netOk(); }
  assert.equal(t.st.writes, geschrieben, "kein weiteres Schreiben bei gleichem Text");
  t.NET.github = false; t.api.netRender(); t.api.netRender();
  assert.equal(t.st.writes, geschrieben + 1, "auch der Rückweg genau einmal");

  // 10 Offline: keine Prüfung, die Leiste nennt das Netz
  t = make();
  t.NET.online = false;
  t.api.netRender();
  assert.match(t.netEl.textContent, /^Offline/);
  assert.equal(await t.api.netProbe(), false);
  assert.equal(t.timers.length, 0, "offline wird nicht geprüft");
  t.bricht(); await assert.rejects(t.api.rest("GET", "/user"));
  assert.equal(t.NET.zweifel, false, "offline braucht keine Nachprüfung");

  console.log("github-erreichbarkeit.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
