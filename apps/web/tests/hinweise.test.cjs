// Hinweisliste (#1031, Q166): Datei lesen und schreiben, Zusammenführen, Zuordnung der Fundstelle, Speichern (online, offline, Wiederholen). Aufruf: node apps/web/tests/hinweise.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8"), shared = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
const ctx = {console, document:{}, esc:String, crypto:require("node:crypto").webcrypto, TextEncoder, GW_PORTS:{}}; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(read("vendor/js-yaml.min.js"), ctx);
// Stand und Anschlüsse nachgebildet: Dateien je Zweig, Schreiben als Commit auf den Arbeits-Branch
vm.runInContext(shared("s01-kern.js").replace(/^const S = .*$/m, "const S = {};") + `
Object.assign(S, {book:{branch:"main"}, readRef:"main", secFile:null, files:new Map(), login:"autor"});
const FILES = {main:{}, work:{}}; const LOG = []; let NET = true, FAIL = [];
const workOf = () => "work", needWrite = () => { if (S.role === "reader") throw {message:"Nur lesen."}; };
const errText = e => (e && e.message) || String(e);
const msOf = t => { const k = "\\n## Manuskript\\n", i = t.indexOf(k); return i < 0 ? "" : t.slice(i + k.length).trim(); };
const sha16 = async t => "sha256:" + require("node:crypto").createHash("sha256").update(t.trim()).digest("hex").slice(0, 16);
async function prepareWork(){ return "work"; }
async function getFile(p, ref, fresh){
  if (!NET && fresh && ref === "work") throw {code:"offline"};
  const f = FILES[ref === "main" ? "main" : "work"][p] || (ref === "work" ? FILES.main[p] : null);
  if (!f) throw {status:404, code:"http_404", message:"Not Found"};
  return {text:f.text, sha:f.sha};
}
let SHA = 0;
async function commit(files, message, opts){
  if (FAIL.length){ const e = FAIL.shift(); if (e) throw e; }
  files.forEach(f => { FILES.work[f.path] = {text:f.content, sha:"s" + (++SHA)}; }); LOG.push({files, message, action:opts && opts.action});
  return {pr:{number:7, url:"https://example.test/7"}};
}
async function localCommit(files, message, opts){ LOG.push({local:true, files, message, action:opts && opts.action, seen:opts.seen, base:opts.base}); files.forEach(f => { FILES.work[f.path] = {text:f.content, sha:""}; }); return {local:true, pending:1}; }
GW_PORTS.outbox = {offline: () => !NET, pending: async () => false, overlay: async () => []};
` + read("markieren-web.js") + "\n" + read("hinweise-web.js") + `
this.api = {hwParse, hwDump, hwMerge, hwMergeTexts, hwApply, hwNew, hwResolve, hwDescribe, hwAnchorFor, hwIs, hwSave, hwClean, hwId, anchorOf, S, FILES, LOG, HW, setNet:v => { NET = v; }, failNext:e => FAIL.push(e), hwPath, hwDoneVorschlag, hwVorschlagZahl};
`, ctx);
const X = ctx.api, clone = x => JSON.parse(JSON.stringify(x));
const A = {quote:"eine Stelle", before:"Zweiter Absatz hat ", after:" im Satz.", paragraph:2, base:"sha256:0123456789abcdef"};
const N1 = {id:"hw-1a2b3c4d", kind:"question", text:"Quelle?\nZweite Zeile: mit Doppelpunkt", state:"open", created:"2026-12-01T10:00:00Z", author:"autor", anchor:A};

// Dateiformat: Rundlauf, feste Schlüsselfolge, unsichere Zeichenketten bleiben Zeichenketten
let text = X.hwDump("sec-1", [N1, {id:"hw-00000001", kind:"note", text:"123", state:"done", created:"2026-12-01", updated:"2026-12-02T08:00:00Z", done_at:"2026-12-02T08:00:00Z", done_note:"ja: erledigt"}]);
assert.match(text, /^format: 1\nsection: sec-1\nnotes:\n/); let p = X.hwParse(text); assert.equal(p.error, undefined); assert.equal(p.section, "sec-1");
assert.deepEqual(clone(p.notes[0]), clone(N1)); assert.equal(p.notes[1].text, "123", "Zahl als Text"); assert.equal(p.notes[1].created, "2026-12-01", "Datum bleibt Text");
assert.deepEqual(Object.keys(p.notes[0]), ["id", "kind", "text", "state", "created", "author", "anchor"]); assert.deepEqual(Object.keys(p.notes[0].anchor), ["quote", "before", "after", "paragraph", "base"]);
assert.equal(X.hwDump("sec-1", p.notes), text, "stabil");
// Von Python geschriebene Dateien (yaml.safe_dump): Datum ohne Anführungszeichen, gefalteter Text, leere Umgebung
const py = "format: 1\nsection: sec-2\nnotes:\n- id: hw-aabbccdd\n  kind: change_request\n  text: Dieser Satz ist so lang, dass PyYAML ihn über mehrere Zeilen faltet und dabei Leerzeichen\n    statt Zeilenumbrüche setzt.\n  state: open\n  created: 2026-12-03T09:30:00Z\n  anchor:\n    quote: Satz\n    before: ''\n    after: ' ist'\n    paragraph: 1\n    base: sha256:00112233445566ff\n    reviewed: 2026-12-04\n";
p = X.hwParse(py); assert.equal(p.error, undefined); assert.equal(p.notes[0].created, "2026-12-03T09:30:00Z"); assert.equal(p.notes[0].anchor.reviewed, "2026-12-04"); assert.equal(p.notes[0].anchor.before, "", "leere Umgebung am Absatzanfang bleibt erhalten");
assert.match(p.notes[0].text, /Leerzeichen statt Zeilenumbrüche/); assert.equal(p.notes[0].anchor.after, " ist");
assert.match(X.hwDump("sec-2", p.notes), /before: ''|before: ""/, "before bleibt in der Datei (Schema: leer am Absatzanfang)");
// kaputte Dateien werden erkannt, nie überschrieben
assert.ok(X.hwParse("notes: [").error); assert.ok(X.hwParse("foo: 1").error); assert.ok(X.hwParse("format: 1\nsection: sec-1\nnotes:\n- id: x\n  kind: note\n").error); assert.deepEqual(clone(X.hwParse("")), {notes:[], section:""});
assert.ok(X.hwParse(X.hwDump("sec-1", [Object.assign({}, N1, {kind:"idee"})].map(n => n)).replace("kind: idee", "kind: idee")).error, "unbekannte Art");

// Neuer Hinweis
const n = clone(X.hwNew("note", "  Text  ", null, "", new Set(), "2026-12-05T10:00:00Z")); assert.match(n.id, /^hw-[0-9a-f]{8}$/); assert.deepEqual(clone(Object.keys(n)), ["id", "kind", "text", "state", "created"]); assert.equal(n.text, "Text");
assert.notEqual(X.hwId(new Set()), X.hwId(new Set()));

// Änderungen: nur diese eine, wiederholbar ohne Doppelung
let l = X.hwApply([N1], {type:"add", note:N1}); assert.equal(l.length, 1, "gleiche Kennung = derselbe Hinweis");
l = X.hwApply([N1], {type:"add", note:Object.assign({}, N1, {id:"hw-99999999"})}); assert.equal(l.length, 2);
l = X.hwApply([N1], {type:"state", id:N1.id, state:"done", at:"2026-12-06T10:00:00Z"}); assert.equal(l[0].state, "done"); assert.equal(l[0].done_at, "2026-12-06T10:00:00Z"); assert.equal(l[0].updated, "2026-12-06T10:00:00Z"); assert.equal(N1.state, "open", "Eingabe unverändert");
l = X.hwApply(l, {type:"state", id:N1.id, state:"open", at:"2026-12-07T10:00:00Z"}); assert.equal(l[0].state, "open"); assert.ok(!("done_at" in l[0]));
l = X.hwApply([N1], {type:"anchor", id:N1.id, anchor:{quote:"neu", before:"", after:"", paragraph:1}, at:"2026-12-08T10:00:00Z"}); assert.equal(l[0].anchor.quote, "neu"); assert.equal(l[0].anchor.reviewed, "2026-12-08");
assert.throws(() => X.hwApply([N1], {type:"state", id:"hw-deadbeef", state:"done", at:"x"}), e => /nicht mehr/.test(e.message));

// Zusammenführen wie section_notes.merge_notes: nichts geht verloren, nichts wird doppelt; jüngerer Stand gewinnt, bei Gleichstand „ours“
const o = [Object.assign({}, N1, {state:"done", updated:"2026-12-03T00:00:00Z"})], t = [Object.assign({}, N1, {updated:"2026-12-02T00:00:00Z"}), {id:"hw-bbbbbbbb", kind:"note", text:"neu", state:"open", created:"2026-12-04T00:00:00Z"}];
let m = X.hwMerge(o, t); assert.equal(m.length, 2); assert.equal(m[0].state, "done", "jüngerer Stand gewinnt"); assert.equal(m[1].id, "hw-bbbbbbbb");
m = X.hwMerge([Object.assign({}, N1, {updated:"2026-12-02T00:00:00Z"})], [Object.assign({}, N1, {text:"anders", updated:"2026-12-02T00:00:00Z"})]); assert.equal(m[0].text, N1.text, "Gleichstand: ours");
m = X.hwMerge([N1], [Object.assign({}, N1, {state:"done", updated:"2026-12-09T00:00:00Z"})]); assert.equal(m[0].state, "done"); assert.equal(X.hwMerge(m, m).length, 1, "zweimal zusammenführen ändert nichts");
// Texte: lokal (Outbox) mit GitHub; „GitHub hat schon alles“ gibt den Text auf GitHub unverändert zurück (kein unnötiger Commit)
const remote = py, local = X.hwDump("sec-2", [Object.assign(X.hwParse(py).notes[0], {})].concat([{id:"hw-cccccccc", kind:"note", text:"lokal", state:"open", created:"2026-12-05T00:00:00Z"}]));
const mt = X.hwMergeTexts(local, remote); let pm = X.hwParse(mt); assert.deepEqual(clone(pm.notes.map(x => x.id)), ["hw-aabbccdd", "hw-cccccccc"], "Reihenfolge von GitHub, neue danach"); assert.equal(X.hwMergeTexts(X.hwDump("sec-2", [X.hwParse(py).notes[0]]), remote), remote);
assert.equal(X.hwMergeTexts("notes: [", remote), null); assert.equal(X.hwMergeTexts(local, "format: [1"), null, "unlesbar: kein stilles Überschreiben");
assert.ok(X.hwIs("hinweisliste/sec-1.yml") && X.hwIs("hinweisliste/mat-vorwort.yml") && !X.hwIs("hinweisliste/x.yml") && !X.hwIs("chapters/a/sec-1.md") && !X.hwIs("hinweisliste/sub/sec-1.yml"));

// Zuordnung der Fundstelle (nur lesend, nie still)
const T = "Erster Absatz mit Text.\n\nZweiter Absatz hat eine Stelle im Satz.\n\nDritter Absatz.", base = "sha256:0123456789abcdef";
let r = clone(X.hwResolve(A, T, base)); assert.equal(r.status, "found"); assert.equal(r.paragraph, 2); assert.equal(T.slice(r.from, r.to), "eine Stelle");
assert.equal(X.hwResolve(A, "Vorspann.\n\n" + T, "sha256:ffffffffffffffff").status, "found", "anderer Text, Umgebung passt");
r = X.hwResolve(A, T.replace("Zweiter Absatz hat", "Zweiter Satz hat"), "sha256:ffffffffffffffff"); assert.equal(r.status, "check"); assert.match(X.hwDescribe(r), /Umgebung geändert.*Absatz 2/);
r = X.hwResolve(A, T.replace("eine Stelle", "keine Ahnung"), "sha256:ffffffffffffffff"); assert.equal(r.status, "lost"); assert.match(X.hwDescribe(r), /bleibt erhalten/);
const D = "a Wort b\n\nc Wort d"; r = X.hwResolve({quote:"Wort", before:"x ", after:" y", paragraph:3}, D, "sha256:ffffffffffffffff"); assert.equal(r.status, "ambiguous"); assert.deepEqual(clone(r.candidates), [1, 2]); assert.match(X.hwDescribe(r), /Absätze 1, 2/);
const L = "Der Hafen von Triest liegt am Ende der langen Adria und war damals ein wichtiger Ort für den Handel.", la = X.anchorOf(L, 0, L.length - 1, "sha256:0123456789abcdef");
r = X.hwResolve(la, L.replace("wichtiger Ort", "kleiner Ort"), "sha256:ffffffffffffffff"); assert.equal(r.status, "changed", "Vorschlag, keine Zuordnung"); assert.equal(X.hwResolve(null, T, base).status, "section");
// Fundstelle von Python (kürzere Umgebung) wird zugeordnet
assert.equal(X.hwResolve({quote:"Stelle", before:"eine ", after:" im Satz.", paragraph:2, base:"sha256:1111111111111111"}, T, base).status, "found");

// Neuer Hinweis: Fundstelle bezogen auf den gespeicherten Text
const saved = T, bs = "sha256:aaaaaaaaaaaaaaaa", edit = "Vorspann. " + T, ea = X.anchorOf(edit, edit.indexOf("eine Stelle"), edit.indexOf("eine Stelle") + 11, "sha256:bbbbbbbbbbbbbbbb");
let g = clone(X.hwAnchorFor(saved, ea, bs)); assert.equal(g.anchor.quote, "eine Stelle"); assert.equal(g.anchor.base, bs, "Prüfsumme des gespeicherten Texts"); assert.equal(g.anchor.paragraph, 2);
g = X.hwAnchorFor(saved, X.anchorOf("Neu hinzugefügt. Zusatz", 5, 10, "sha256:bbbbbbbbbbbbbbbb"), bs); assert.match(g.error, /noch nicht im gespeicherten Text/);
g = X.hwAnchorFor(D, {quote:"Wort", before:"", after:"", paragraph:1}, bs); assert.ok(g.error, "mehrdeutig im gespeicherten Text");

(async () => {
  const sid = "sec-1", p0 = X.hwPath(sid); assert.equal(p0, "hinweisliste/sec-1.yml"); X.HW.sid = sid; X.HW.path = p0; X.HW.error = "";
  const add = id => ({type:"add", note:Object.assign({}, N1, {id})});
  // online: Datei gibt es noch nicht → wird angelegt, Aktion und Pfad stimmen
  let res = await X.hwSave(add("hw-11111111"), "Hinweis"); assert.ok(res.pr); assert.equal(X.LOG.length, 1); assert.equal(X.LOG[0].files[0].path, p0); assert.equal(X.LOG[0].action, "hinweis.update");
  assert.deepEqual(clone(X.hwParse(X.FILES.work[p0].text).notes.map(x => x.id)), ["hw-11111111"]);
  // Wiederholen mit derselben Kennung: nichts doppelt, kein Commit
  res = await X.hwSave(add("hw-11111111"), "Hinweis"); assert.ok(res.nothing); assert.equal(X.LOG.length, 1);
  // ein anderes Gerät hat inzwischen einen Hinweis ergänzt: frisch gelesen, beide bleiben
  X.FILES.work[p0] = {text:X.hwDump(sid, X.hwParse(X.FILES.work[p0].text).notes.concat([Object.assign({}, N1, {id:"hw-22222222"})])), sha:"fremd"};
  await X.hwSave(add("hw-33333333"), "Hinweis"); assert.deepEqual(clone(X.hwParse(X.FILES.work[p0].text).notes.map(x => x.id)), ["hw-11111111", "hw-22222222", "hw-33333333"]);
  // Zustand ändern: nur dieser Hinweis, die übrigen unverändert
  await X.hwSave({type:"state", id:"hw-22222222", state:"done", at:"2026-12-09T09:00:00Z"}, "erledigt"); const after = X.hwParse(X.FILES.work[p0].text).notes; assert.deepEqual(clone(after.map(x => x.state)), ["open", "done", "open"]);
  // Branch inzwischen geändert (422): erneut lesen und schreiben, ohne Verlust
  const before = X.LOG.length; X.failNext({code:"http_422", status:422, message:"Branch geändert"}); await X.hwSave(add("hw-44444444"), "Hinweis"); assert.equal(X.LOG.length, before + 1); assert.equal(X.hwParse(X.FILES.work[p0].text).notes.length, 4);
  // andere Fehler gehen an den Aufrufer, nichts wird behauptet
  X.failNext({code:"http_403", status:403, message:"verboten"}); await assert.rejects(() => X.hwSave(add("hw-55555555"), "Hinweis"), e => e.status === 403); assert.equal(X.hwParse(X.FILES.work[p0].text).notes.length, 4);
  // Unlesbare Datei auf GitHub: nicht überschreiben
  X.FILES.work[p0] = {text:"notes: [", sha:"kaputt"}; await assert.rejects(() => X.hwSave(add("hw-66666666"), "Hinweis"), e => /nicht lesbar/.test(e.message)); assert.equal(X.FILES.work[p0].text, "notes: [");
  X.HW.error = "kaputt"; await assert.rejects(() => X.hwSave(add("hw-66666666"), "Hinweis"), e => /nicht lesbar/.test(e.message)); X.HW.error = "";
  // ohne Netz: lokal vormerken (Outbox) mit Stand, auf dem die Änderung beruht; später führt der Upload nach Kennung zusammen
  X.FILES.work[p0] = {text:X.hwDump(sid, [N1]), sha:"s-alt"}; X.setNet(false); X.S.readRef = "work";
  res = await X.hwSave(add("hw-77777777"), "Hinweis"); assert.ok(res.local); const lc = X.LOG[X.LOG.length - 1]; assert.equal(lc.local, true); assert.equal(lc.seen[p0], "s-alt"); assert.deepEqual(clone(X.hwParse(lc.files[0].content).notes.map(x => x.id)), ["hw-1a2b3c4d", "hw-77777777"]);
  X.setNet(true);
  // Rolle ohne Schreibrecht: die Oberfläche fängt es mit needWrite ab (hwDo), hwSave selbst schreibt nur nach Prüfung des Aufrufers
  // Erledigung aus der tatsächlichen Änderung (#1035, Stufe 2): Vorschlag nur bei geänderter oder verschwundener Stelle
  const QL = "Der Wind frischte am Nachmittag stark auf und drehte";
  const AQ = {quote:QL, before:"", after:" nach Westen.", paragraph:1};
  const hint = id => ({id, kind:"question", text:"Bitte prüfen", state:"open", created:"2026-12-01T10:00:00Z", anchor:AQ});
  const TX = "Der Wind frischte am Nachmittag stark auf und drehte nach Westen.";
  let rr = X.hwResolve(AQ, TX, null); assert.equal(rr.status, "found");
  assert.equal(X.hwDoneVorschlag(hint("hw-00000002"), rr), null, "unveränderte Stelle: kein Vorschlag");
  rr = X.hwResolve(AQ, "Der Wind frischte am Nachmittag stark nach und drehte nach Westen.", null); assert.equal(rr.status, "changed");
  let vv = X.hwDoneVorschlag(hint("hw-00000002"), rr);
  assert.equal(vv.grund, "changed"); assert.match(vv.hinweis, /neuer Fassung/); assert.match(vv.note, /Der Wind frischte/);
  rr = X.hwResolve(AQ, "Am Morgen war es still.", null); assert.equal(rr.status, "lost");
  vv = X.hwDoneVorschlag(hint("hw-00000002"), rr); assert.equal(vv.grund, "lost"); assert.match(vv.note, /nicht mehr im Text/);
  const mehr = {quote:"eine Stelle", before:"", after:"", paragraph:3};
  rr = X.hwResolve(mehr, "eine Stelle\n\neine Stelle", null); assert.equal(rr.status, "ambiguous");
  assert.equal(X.hwDoneVorschlag({id:"hw-00000002", kind:"note", text:"x", state:"open", created:"2026-12-01", anchor:mehr}, rr), null, "mehrdeutig: kein Vorschlag");
  assert.equal(X.hwDoneVorschlag(Object.assign(hint("hw-00000003"), {state:"done"}), X.hwResolve(AQ, "Am Morgen war es still.", null)), null, "erledigt: kein Vorschlag");
  assert.equal(X.hwDoneVorschlag({id:"hw-00000004", kind:"note", text:"x", state:"open", created:"2026-12-01"}, X.hwResolve(null, TX, null)), null, "ganzer Abschnitt: kein Vorschlag");
  assert.equal(X.hwVorschlagZahl([hint("hw-00000002"), Object.assign(hint("hw-00000005"), {state:"done"})], "Am Morgen war es still.", null), 1, "die Kopfzeile zählt nur offene");
  // Der Klick trägt den Befund als done_note ein; Wiederöffnen räumt ihn weg
  let lw = X.hwApply([hint("hw-00000002")], {type:"state", id:"hw-00000002", state:"done", at:"2026-12-24T10:00:00Z", note:vv.note});
  assert.equal(lw[0].state, "done"); assert.equal(lw[0].done_note, vv.note);
  lw = X.hwApply(lw, {type:"state", id:"hw-00000002", state:"open", at:"2026-12-24T11:00:00Z"});
  assert.equal(lw[0].done_note, undefined);
  lw = X.hwApply([hint("hw-00000002")], {type:"state", id:"hw-00000002", state:"done", at:"2026-12-24T10:00:00Z", note:""});
  assert.equal(lw[0].done_note, undefined, "ohne Befund keine erfundene Notiz");
  console.log("hinweise.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
