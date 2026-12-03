// Hinweisdurchsicht: Antwort zurücknehmen (#967). Aufruf: node apps/web/tests/zuruecknehmen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = (...p) => fs.readFileSync(path.join(__dirname, "..", "..", ...p), "utf8");
const win = {}; Object.assign(win, {window:win, self:win}); vm.runInNewContext(read("web", "vendor", "js-yaml.min.js"), win);
const jsyaml = win.jsyaml || win.window.jsyaml; assert.ok(jsyaml, "js-yaml geladen");
const commits = [], shown = [];
const S = {files:new Map(), msg:null, readRef:"w", reviewInfo:{}};
const ctx = {S, window:{jsyaml}, esc:String, show:(v, a) => shown.push(v + ":" + a), prepareWork: async () => "w", commit: async (files, msg, o) => { commits.push({files, msg, o}); return {pr:{number:1}}; }, setReview: () => {},
  reviewEntries: d => [...(d.ohne_autor || []).map(e => ["ohne_autor", e]), ...(d.autorenentscheidung || []).map(e => ["autorenentscheidung", e])], R_PREFIX:"gruppe:", REVIEW_DECISIONS:["ja", "nein", "geändert"],
  reviewLoad: async () => ({text:ctx.TEXT, data:jsyaml.load(ctx.TEXT)}), console, JSON, Object, String, Array, Promise};
vm.createContext(ctx);
const src = read("shared", "s14-rueckgabe.js");
// nur die Funktionen dieses Auftrags laden (der Rest der Datei braucht die ganze App)
const pick = n => { const i = src.indexOf(n); let d = 0, k = src.indexOf("{", i); const start = i; for (let j = k; j < src.length; j++){ if (src[j] === "{") d++; else if (src[j] === "}" && --d === 0) return src.slice(start, j + 1); } };
vm.runInContext(["function entryPatch(", "function entryDrop(", "function reviewReopenText(", "async function reviewReopen(", "function answeredCard("].map(pick).join("\n") + "\nthis.api = {entryDrop, reviewReopenText, reviewReopen, answeredCard};", ctx);
const base = `buch: B
autorenentscheidung:
- id: A1
  abschnitt: '1.1'
  frage: Welche?
  varianten:
  - eins
  - zwei
  entscheidung: geändert
  variante: 2
  neu: zwei
- id: A2
  abschnitt: '1.2'
  alt: a
  neu: b
  entscheidung: ja
- id: A3
  abschnitt: '1.3'
  alt: c
  neu: d
  entscheidung: ja
  umgesetzt: true
- id: A4
  abschnitt: '1.4'
  neu: |
    zwei
    Zeilen
  entscheidung: geändert
ohne_autor:
- id: O1
  abschnitt: '2.1'
  alt: x
  neu: y
`;
(async () => {
  // Variante: entscheidung offen, variante und neu aus der Antwort weg, alles andere Zeichen für Zeichen gleich
  ctx.TEXT = base; let r = await ctx.api.reviewReopen("editorial/durchsicht-x.yml", "A1");
  const out1 = commits[0].files[0].content; assert.equal(commits[0].msg, "Hinweisdurchsicht: A1 zurückgenommen"); assert.equal(commits[0].o.action, "notes_review.decide");
  assert.equal(out1, base.replace("  entscheidung: geändert\n  variante: 2\n  neu: zwei\n", "  entscheidung: offen\n"));
  assert.match(ctx.S.msg.html, /A1: Antwort zurückgenommen/); assert.equal(shown.at(-1), "review:editorial/durchsicht-x.yml");
  // ja: Vorschlag bleibt
  ctx.TEXT = base; await ctx.api.reviewReopen("editorial/durchsicht-x.yml", "A2");
  assert.equal(commits[1].files[0].content, base.replace("  alt: a\n  neu: b\n  entscheidung: ja\n", "  alt: a\n  neu: b\n  entscheidung: offen\n"));
  // eigene Fassung als Blocktext wird samt Folgezeilen entfernt
  ctx.TEXT = base; await ctx.api.reviewReopen("editorial/durchsicht-x.yml", "A4");
  assert.equal(commits[2].files[0].content, base.replace("  neu: |\n    zwei\n    Zeilen\n  entscheidung: geändert\n", "  entscheidung: offen\n"));
  // danach wieder normal beantwortbar: Eintrag ist offen
  assert.equal((jsyaml.load(commits[2].files[0].content).autorenentscheidung[3].entscheidung), "offen");
  // umgesetzt, offen, gesperrt, unbekannt: keine Änderung
  const n = commits.length;
  for (const [t, id, re] of [[base, "A3", /schon ins Manuskript umgesetzt/], [base, "O1", /schon offen/], [base.replace("buch: B", "buch: B\ngesperrt: Prüfung läuft"), "A2", /gesperrt \(Prüfung läuft\)/], [base, "X9", /nicht gefunden/]]){
    ctx.TEXT = t; await assert.rejects(ctx.api.reviewReopen("editorial/durchsicht-x.yml", id), e => re.test(e.message)); }
  assert.equal(commits.length, n, "bei Ablehnung wird nichts gespeichert");
  // Übersicht
  ctx.S.reviewInfo = {file:"editorial/durchsicht-x.yml", answered:[{id:"A2", where:"1.2", state:"ja", umgesetzt:false}, {id:"A3", where:"1.3", state:"umgesetzt", umgesetzt:true}], locked:""};
  const card = ctx.api.answeredCard("editorial/durchsicht-x.yml"); assert.match(card, /Beantwortete Einträge \(2\)/); assert.match(card, /data-act="reopen" data-f="editorial\/durchsicht-x.yml" data-e="A2"/); assert.doesNotMatch(card, /data-e="A3"/); assert.match(card, /Zurücknehmen nicht mehr möglich/);
  ctx.S.reviewInfo.locked = "Prüfung"; assert.doesNotMatch(ctx.api.answeredCard("editorial/durchsicht-x.yml"), /data-act="reopen"/);
  ctx.S.reviewInfo = {file:"editorial/durchsicht-x.yml", answered:[]}; assert.equal(ctx.api.answeredCard("editorial/durchsicht-x.yml"), "");
  // Verdrahtung
  assert.match(read("shared", "s18-ereignisse.js"), /d\.act === "reopen"\) act\(\{action:"notes_review\.decide"/); assert.match(read("shared", "s06-darstellung.js"), /answeredCard\(arg\)/);
  console.log("zuruecknehmen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
