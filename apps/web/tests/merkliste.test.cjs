// Erinnerungs-Queue „Für später merken“ (#1032, Q167): Text byte-gleich zu scripts/erinnerungen.py, Finden, Schreiben mit Bestätigung, Offline-Vormerken ohne Doppelung. Aufruf: node apps/web/tests/merkliste.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
// Ein kleines GitHub: Issues mit Nummer, Label, Text; Anfragen und Fehler zum Einspielen
const gh = {issues:[], log:[], fail:[], next:1, race:null};
const rest = async (method, url, body) => {
  gh.log.push(method + " " + url.replace(/^\/repos\/[^/]+\/[^/]+/, ""));
  if (gh.fail.length){ const e = gh.fail.shift(); if (e) throw e; }
  let m;
  if (method === "GET" && url.includes("/issues?labels=")){ const page = Number(/[&?]page=(\d+)/.exec(url)[1]); return gh.issues.filter(i => i.labels.includes("ghostwriter-merkliste") && i.state === "open").slice((page - 1) * 100, page * 100).map(i => Object.assign({}, i)); }
  if (method === "GET" && (m = /\/issues\/(\d+)$/.exec(url))){ const i = gh.issues.find(x => x.number === Number(m[1])); if (!i) throw {status:404, code:"http_404", message:"Not Found"}; return Object.assign({}, i); }
  if (method === "PATCH" && (m = /\/issues\/(\d+)$/.exec(url))){ const i = gh.issues.find(x => x.number === Number(m[1])); if (gh.race){ gh.race(i); gh.race = null; } i.body = body.body; return Object.assign({}, i); }
  if (method === "POST" && url.endsWith("/labels")) return {};
  if (method === "POST" && url.endsWith("/issues")){ const i = {number:gh.next++, title:body.title, body:body.body, state:"open", labels:body.labels.slice()}; gh.issues.push(i); return Object.assign({}, i); }
  throw Error("unerwartet: " + method + " " + url);
};
const mem = new Map(), ctx = {console, document:{addEventListener(){}, contains:() => true}, esc:String, crypto:require("node:crypto").webcrypto, rest, repoBase:(o, r) => `/repos/${o}/${r}`, TextEncoder,
  store:{get:k => mem.has(k) ? mem.get(k) : "", set:(k, v) => mem.set(k, v)}, token:() => "t", errText:e => (e && e.message) || String(e), NET:{online:true, github:true}, setTimeout:() => 0,
  S:{owner:"ploeffler", repo:"lib", login:"autor", book:{branch:"buch/adria", title_short:"Adria"}, view:"project", chap:null, sec:null}, $:() => null, chapters:() => []};
ctx.window = ctx; ctx.addEventListener = () => {}; vm.createContext(ctx);
vm.runInContext(read("merkliste-web.js") + "\nthis.api = {memParse, memLine, memAdd, memSetState, memHas, memNewBody, memList, memPick, memIsQueue, memSha8, memClean, memCheckRef, memFind, memWrite, memRun, memDo, memFlush, memPend, memPendSet, memPendPush, MEM, memVisible, memContext, MEM_MARKER};", ctx);
const X = ctx.api, clone = x => JSON.parse(JSON.stringify(x));

// 1. byte-gleich zu erinnerungen.py (Fixture mit denselben Aufrufen erzeugt)
let b = X.memNewBody();
b = X.memAdd(b, {text:"Quelle für die Zahl suchen <!-- x -->  ", ref:{book:"buch/adria", section:"sec-3-2", note:"hw-1a2b3c4d", pr:12}, id:"q-1a2b3c4d", by:"autor", label:"Adria · Abschnitt 3.2", created:"2026-12-08T10:00:00Z"}).body;
b = X.memAdd(b, {text:"Nur Bibliothek: Übung ✓ 😀", ref:{}, id:"q-00000002", created:"2026-12-08T11:00:00Z"}).body;
b += "- [ ] von Hand ergänzt\n";
b = X.memSetState(b, "q-1a2b3c4d", "later", "2026-12-09T08:00:00Z").body; b = X.memSetState(b, "q-00000002", "done", "2026-12-09T09:00:00Z").body;
assert.equal(b, read("tests/merkliste-python.md"), "Text weicht von erinnerungen.py ab");
const es = X.memParse(b); assert.deepEqual(clone(es.map(e => [e.id, e.state])), [["q-1a2b3c4d", "later"], ["q-00000002", "done"], ["q-41ff8e0b", "open"]], "von Hand ergänzte Zeile: Kennung aus dem Text (SHA-256) wie in Python");
assert.equal(es[0].text, "Quelle für die Zahl suchen &lt;!-- x --&gt;", "Kommentar-Markierungen entschärft"); assert.equal(es[0].ref.pr, 12); assert.equal(es[2].manual, true);
assert.equal(X.memSha8("abc"), "ba7816bf", "SHA-256 stimmt");

// 2. Regeln des Texts
let r = X.memAdd(X.memNewBody(), {text:"Eins", id:"q-aaaaaaaa"}); assert.equal(r.created, true); const again = X.memAdd(r.body, {text:"Eins anders", id:"q-aaaaaaaa"}); assert.equal(again.created, false); assert.equal(again.body, r.body, "gleiche Kennung = derselbe Eintrag");
assert.throws(() => X.memAdd(X.memNewBody(), {text:"  "}), e => /fehlt/.test(e.message)); assert.throws(() => X.memAdd(X.memNewBody(), {text:"x".repeat(1001)}), e => /zu lang/.test(e.message)); assert.throws(() => X.memAdd("# kein Queue-Text\n", {text:"x"}), e => /Markierung/.test(e.message));
assert.throws(() => X.memAdd(X.memNewBody(), {text:"x", ref:{book:"../x y"}}), e => /ungültig/.test(e.message)); assert.throws(() => X.memAdd(X.memNewBody(), {text:"x", ref:{section:"foo"}}), e => /ungültig/.test(e.message)); assert.throws(() => X.memAdd(X.memNewBody(), {text:"x", ref:{pr:"7"}}), e => /Nummer/.test(e.message));
assert.throws(() => X.memAdd(X.memNewBody() + "x".repeat(60000), {text:"x"}), e => /voll/.test(e.message));
// Fremder Text bleibt zeichengenau erhalten, nur die eine Zeile ändert sich
const foreign = X.memNewBody().replace("## Einträge\n", "## Einträge\n- [ ] Von Hand\n\nAbschnitt mit Freitext, **fett**.\n\n- [ ] Noch eine\n"); const st = X.memSetState(foreign, X.memParse(foreign)[1].id, "done", "2026-12-09T09:00:00Z");
assert.equal(st.body.split("\n").filter((l, i) => l !== foreign.split("\n")[i]).length, 1, "nur eine Zeile geändert"); assert.equal(X.memParse(st.body)[1].state, "done"); assert.throws(() => X.memSetState(foreign, "q-deadbeef", "done"), e => /nicht mehr/.test(e.message));
// Das Kästchen gewinnt: im Browser angehakt = erledigt, geleert = offen
assert.equal(X.memParse(b.replace("- [ ] ⏸ ", "- [x] ⏸ "))[0].state, "done"); assert.equal(X.memParse(b.replace("- [x] Nur", "- [ ] Nur"))[1].state, "open");

// 3. Finden über die Markierung, nie über den Titel
const q = (n, body, extra) => Object.assign({number:n, title:"egal", body, state:"open", labels:["ghostwriter-merkliste"]}, extra);
assert.deepEqual(clone(X.memPick([q(5, "kein Marker"), {number:6, title:"Merkliste / Wiedereinstieg", body:"nichts", state:"open"}])), {status:"none", issue:null, duplicates:[]}, "Titel allein genügt nicht");
assert.deepEqual(clone(X.memPick([q(9, X.memNewBody()), q(4, X.memNewBody()), q(7, X.memNewBody(), {pull_request:{}}), q(3, X.memNewBody(), {state:"closed"})])), {status:"found", issue:4, duplicates:[9]}, "niedrigste Nummer, kein PR, offen");

(async () => {
  const repo = "ploeffler/lib", add = (id, text) => ({op:"add", id, text:text || "Test", ref:{book:"buch/adria"}, label:"Adria", by:"autor", created:"2026-12-08T10:00:00Z", repo});
  // 4. erster Eintrag legt genau ein Issue an, bestätigt nach neuem Lesen
  let res = await X.memRun(add("q-11111111")); assert.equal(gh.issues.length, 1); assert.equal(res.number, 1); assert.ok(X.memHas(res.body, "q-11111111")); assert.deepEqual(clone(gh.issues[0].labels), ["ghostwriter-merkliste"]); assert.equal(gh.issues[0].title, "Merkliste / Wiedereinstieg");
  assert.equal(ctx.store.get("gw.mem.issue." + repo), "1", "Nummer nur zwischengespeichert");
  // 5. Wiederholen mit derselben Kennung: kein zweites Issue, kein zweiter Eintrag, kein Schreiben
  gh.log.length = 0; res = await X.memRun(add("q-11111111")); assert.equal(gh.issues.length, 1); assert.equal(X.memParse(gh.issues[0].body).length, 1); assert.ok(!gh.log.some(l => l.startsWith("PATCH")), "nichts zu schreiben");
  // 6. Zweiter Eintrag, fremde Zeilen bleiben
  gh.issues[0].body = gh.issues[0].body.replace("## Einträge\n", "## Einträge\n- [ ] Von Hand ergänzt\n"); await X.memRun(add("q-22222222", "Zweiter")); assert.deepEqual(clone(X.memParse(gh.issues[0].body).map(e => e.text)), ["Von Hand ergänzt", "Test", "Zweiter"].sort((a, c) => 0) && ["Von Hand ergänzt", "Test", "Zweiter"]);
  // 7. Zustand ändern (erst nach bestätigtem Schreiben)
  res = await X.memRun({op:"state", id:"q-22222222", state:"done", at:"2026-12-09T09:00:00Z", repo}); assert.ok(X.memHas(res.body, "q-22222222", "done"));
  await assert.rejects(() => X.memRun({op:"state", id:"q-ffffffff", state:"done", at:"2026-12-09T09:00:00Z", repo}), e => /nicht mehr/.test(e.message));
  // 8. gleichzeitige Änderung überschreibt unseren Eintrag: erkannt, noch einmal geschrieben
  gh.race = i => { /* ein anderes Gerät schreibt zwischen unser Lesen und Schreiben; unser PATCH ersetzt danach alles, also fehlt dessen Zeile */ };
  gh.race = null; let patches = 0; const orig = rest; // Überschreiben simulieren: der Server verwirft den ersten PATCH still
  let drop = true; const keep = gh.issues[0]; const realPatch = ctx.rest; ctx.rest = async (m, u, bd) => { if (m === "PATCH" && drop){ drop = false; patches++; return {}; } return realPatch(m, u, bd); };
  res = await X.memRun(add("q-33333333", "Dritter")); ctx.rest = realPatch; assert.equal(patches, 1); assert.ok(X.memHas(keep.body, "q-33333333"), "nach erneutem Lesen geschrieben"); assert.equal(X.memParse(keep.body).filter(e => e.id === "q-33333333").length, 1, "nicht doppelt");
  // 9. zwei Merklisten (gleichzeitig angelegt): die niedrigste gilt, die andere bleibt unberührt, wird gemeldet
  gh.issues.push({number:99, title:"Merkliste / Wiedereinstieg", body:X.memNewBody(), state:"open", labels:["ghostwriter-merkliste"]}); const dupBefore = gh.issues[1].body;
  res = await X.memRun(add("q-44444444", "Vierter"));  assert.equal(res.number, 1); assert.deepEqual(clone(res.duplicates), [99]); assert.equal(gh.issues[1].body, dupBefore, "doppelte Merkliste unangetastet"); gh.issues.pop();
  // 10. Zwischengespeicherte Nummer, wenn das Label fehlt: nur mit Markierung; sonst genau ein neues Issue
  gh.issues[0].labels = []; let f = await X.memFind(repo); assert.equal(f.issue.number, 1, "über die zwischengespeicherte Nummer, geprüft gegen die Markierung"); gh.issues[0].body = "ohne Marker"; f = await X.memFind(repo); assert.equal(f.issue, null);
  gh.issues[0].body = X.memNewBody(); gh.issues[0].labels = ["ghostwriter-merkliste"];
  // 11. Seiten: mehr als 100 Issues mit dem Label
  const many = Array.from({length:130}, (_, k) => ({number:200 + k, title:"x", body:"kein Marker", state:"open", labels:["ghostwriter-merkliste"]})); gh.issues.push(...many, {number:400, title:"x", body:X.memNewBody(), state:"open", labels:["ghostwriter-merkliste"]}); gh.log.length = 0; f = await X.memFind(repo); assert.equal(f.issue.number, 1); assert.deepEqual(clone(f.duplicates), [400], "auch auf der zweiten Seite gefunden"); assert.ok(gh.log.filter(l => l.includes("page=")).length >= 2, "Seiten gelesen"); gh.issues.length = 1;
  // 12. Offline: auf diesem Gerät vorgemerkt, mit derselben Kennung nachgeholt, nichts doppelt
  ctx.NET.github = false; const before = gh.issues[0].body; res = await X.memRun(add("q-55555555", "Offline")); assert.equal(res.pending, true); assert.equal(gh.issues[0].body, before, "nichts übertragen"); res = await X.memRun(add("q-55555555", "Offline")); assert.equal(X.memPend().filter(o => o.id === "q-55555555").length, 1, "Vormerken ohne Doppelung");
  await X.memRun({op:"state", id:"q-55555555", state:"later", at:"2026-12-10T08:00:00Z", repo}); await X.memRun({op:"state", id:"q-55555555", state:"done", at:"2026-12-10T09:00:00Z", repo}); assert.equal(X.memPend().filter(o => o.op === "state").length, 1, "bei Zustandswechseln gilt der letzte");
  ctx.S.owner = "ploeffler"; ctx.S.repo = "lib"; const vis = X.memVisible(); assert.equal(vis.list.find(e => e.id === "q-55555555").state, "done"); assert.ok(vis.pend.has("q-55555555"), "als noch nicht übertragen gekennzeichnet");
  ctx.NET.github = true; await X.memFlush(); assert.equal(X.memPend().length, 0, "nachgeholt"); const fin = X.memParse(gh.issues[0].body).filter(e => e.id === "q-55555555"); assert.equal(fin.length, 1); assert.equal(fin[0].state, "done");
  // 13. Netzfehler mitten im Schreiben: vormerken; anderer Fehler (Recht) geht an den Aufrufer und merkt nichts vor
  gh.fail.push({code:"offline", message:"Keine Verbindung"}); res = await X.memRun(add("q-66666666", "Mitten im Netzfehler")); assert.equal(res.pending, true); X.memPendSet([]);
  gh.fail.push({status:403, code:"http_403", message:"Resource not accessible"}); await assert.rejects(() => X.memRun(add("q-77777777")), e => e.status === 403); assert.equal(X.memPend().length, 0, "kein stilles Vormerken bei fehlendem Recht");
  // 14. Bezug aus dem Zusammenhang
  ctx.S.sec = {id:"sec-3-2"}; ctx.S.secNo = "3.2"; ctx.S.view = "section"; const o = X.memContext(); assert.deepEqual(clone(o.map(x => x.key)), ["library", "book", "section"]); assert.deepEqual(clone(o[2].ref), {book:"buch/adria", section:"sec-3-2"}); assert.equal(o[2].tag, "Adria · Abschnitt 3.2");
  console.log("merkliste.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
