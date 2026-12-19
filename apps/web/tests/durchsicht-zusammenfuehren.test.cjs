// Hinweisdurchsicht: mehrere Läufe zählen einmal, zusammengeführte Dateien fallen aus der Liste, Knopf „Durchsichten zusammenführen“ (#1576, Q393).
// Aufruf: node apps/web/tests/durchsicht-zusammenfuehren.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
const src13 = read("s13-warteschlange-durchsicht.js"), src14 = read("s14-rueckgabe.js");
const pick = (src, n) => { const i = src.indexOf(n); let d = 0; for (let j = src.indexOf("{", i); j < src.length; j++){ if (src[j] === "{") d++; else if (src[j] === "}" && --d === 0) return src.slice(i, j + 1); } };
const line = (src, n) => src.slice(src.indexOf(n), src.indexOf("\n", src.indexOf(n)));

/* Buch mit zwei Läufen aus #1576: der 21.11. hat 3 Einträge (einer entschieden), der 25.11. wiederholt b2 und b3 und bringt b1, b4 (mit b2b) mit. */
const twoRuns = {
  "editorial/durchsicht-2026-11-21.yml": {ohne_autor:[{id:"e-001", befund:"b1", abschnitt:"1.1", entscheidung:"ja"}, {id:"e-002", befund:"b2", abschnitt:"1.2"}], autorenentscheidung:[{id:"e-003", befund:"b3", abschnitt:"1.2"}]},
  "editorial/durchsicht-2026-11-25.yml": {ohne_autor:[{id:"e-001", befund:"b1", abschnitt:"1.1"}, {id:"e-002", befund:"b2", abschnitt:"1.2"}, {id:"e-004", befund:"b4", weitere_befunde:["b2b"], abschnitt:"1.3"}, {id:"e-005", befund:"b3", abschnitt:"1.2"}]},
};
function make(store){
  const log = {flash:null, copied:"", reads:[]};
  const ctx = {S:{readRef:"buch/a"}, esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), Set, Array, Object, String, Number, JSON, Date,
    window:{jsyaml:{load:t => store[t] ? JSON.parse(JSON.stringify(store[t])) : null}},
    listDir: async (dir) => Object.keys(store).filter(p => p.startsWith(dir + "/")).map(p => ({name:p.slice(dir.length + 1)})),
    getFile: async p => { log.reads.push(p); if (!store[p]) throw {message:"nf"}; return {text:p}; },
    reviewLoad: async p => ({text:p, data:store[p] || {}}),
    plural:(n, a, b) => `${n} ${n === 1 ? a : b}`, deDate:iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || ""); },
    flash:(kind, html) => { log.flash = {kind, html}; }, errText:e => (e && e.message) || String(e),
    navigator:{clipboard:{writeText: async t => { if (log.failClip) throw Error("kein Zugriff"); log.copied = t; }}}};
  vm.createContext(ctx);
  vm.runInContext([line(src13, "const reviewKey ="), line(src13, "const reviewCmp ="), line(src13, "const reviewEntries ="), pick(src13, "async function reviewFiles("), line(src14, "const reviewIsOpen ="), line(src14, "const reviewKeys ="),
    pick(src14, "async function reviewRuns("), pick(src14, "function reviewDistinct("), pick(src14, "async function reviewCard("), pick(src14, "async function reviewCombine(")]
    .join("\n") + "\nthis.api = {reviewFiles, reviewRuns, reviewCard, reviewCombine};", ctx);
  return {ctx, log};
}
const rowCount = h => (h.match(/data-act="review"/g) || []).length;

(async () => {
  // Zwei Läufe: jede Datei eine Zeile, aber die Zahl der offenen Hinweise zählt verschiedene Befunde (b2 und b3 doppelt: 4 statt 6 Einträge)
  let m = make(twoRuns), h = await m.ctx.api.reviewCard(true);
  assert.match(h, /id="gw-review-card"/); assert.equal(rowCount(h), 2);
  assert.match(h, /<b>2026-11-25<\/b> <span class="w">· 0 von 4 entschieden, 4 offen<\/span>/);
  assert.match(h, /<b>2026-11-21<\/b> <span class="w">· 1 von 3 entschieden, 2 offen<\/span>/);
  assert.match(h, /etwa 4 verschiedene Hinweise offen \(6 Einträge in 2 Läufen, teils doppelt\)/, h);
  assert.match(h, /data-act="reviewcombine">Durchsichten zusammenführen<\/button>/);
  assert.doesNotMatch(h, /zusammengeführt und zählt/);

  // Ein Lauf allein: keine Zahl der verschiedenen Befunde, kein Knopf
  m = make({"editorial/durchsicht-2026-11-25.yml": twoRuns["editorial/durchsicht-2026-11-25.yml"]});
  h = await m.ctx.api.reviewCard(true); assert.equal(rowCount(h), 1); assert.match(h, /4 Hinweise offen/); assert.doesNotMatch(h, /reviewcombine|verschiedene Hinweise/);

  // Zusammengeführte Datei (#1576): keine eigene Zeile, Hinweis darunter, Zählung nur aus dem verbliebenen Lauf, kein Knopf
  m = make({"editorial/durchsicht-2026-11-21.yml": Object.assign({zusammengefuehrt_in:"durchsicht-2026-11-25.yml", gesperrt:"zusammengeführt in durchsicht-2026-11-25.yml (#1576)"}, twoRuns["editorial/durchsicht-2026-11-21.yml"]),
    "editorial/durchsicht-2026-11-25.yml": twoRuns["editorial/durchsicht-2026-11-25.yml"]});
  h = await m.ctx.api.reviewCard(true); assert.equal(rowCount(h), 1); assert.doesNotMatch(h, /<b>2026-11-21<\/b>/);
  assert.match(h, /4 Hinweise offen · eine ältere Durchsicht ist zusammengeführt und zählt nicht mit/); assert.doesNotMatch(h, /reviewcombine/);

  // Nur zusammengeführte Dateien: keine Karte
  m = make({"editorial/durchsicht-2026-11-21.yml": {zusammengefuehrt_in:"durchsicht-2026-11-25.yml", ohne_autor:[]}});
  assert.equal(await m.ctx.api.reviewCard(true), "");

  // Kein Buch, kein Verzeichnis, unlesbare Datei: keine Karte, kein Fehler
  m = make({}); assert.equal(await m.ctx.api.reviewCard(true), "");
  m = make(twoRuns); m.ctx.listDir = async () => { throw {code:"offline"}; }; assert.equal(await m.ctx.api.reviewCard(true), "");

  // Knopf „Durchsichten zusammenführen“: Auftrag mit beiden Läufen von alt nach neu und dem Befehl `hinweise.py combine`
  m = make(twoRuns); await m.ctx.api.reviewCombine();
  assert.match(m.log.copied, /^Führe die Hinweisdurchsichten 21\.11\.2026 und 25\.11\.2026 zusammen: gleiche Befunde nur einmal/);
  assert.match(m.log.copied, /Nichts ins Manuskript übernehmen\.\nBefehl: python scripts\/hinweise\.py combine \. --files editorial\/durchsicht-2026-11-21\.yml editorial\/durchsicht-2026-11-25\.yml$/);
  assert.equal(m.log.flash.kind, "ok"); assert.match(m.log.flash.html, /Auftrag kopiert/);

  // Kopieren nicht möglich: derselbe Auftrag steht im Hinweis zum Markieren; nur ein Lauf oder zusammengeführte Dateien: nichts vorbereitet
  m = make(twoRuns); m.log.failClip = true; await m.ctx.api.reviewCombine();
  assert.equal(m.log.flash.kind, "warn"); assert.match(m.log.flash.html, /Kopieren nicht möglich/); assert.match(m.log.flash.html, /hinweise\.py combine/);
  m = make({"editorial/durchsicht-2026-11-25.yml": twoRuns["editorial/durchsicht-2026-11-25.yml"]}); await m.ctx.api.reviewCombine();
  assert.equal(m.log.flash.kind, "err"); assert.match(m.log.flash.html, /mindestens zwei Durchsichten/); assert.equal(m.log.copied, "");

  // Verdrahtung: der Knopf löst im Ereignisverteiler `reviewCombine` aus
  assert.match(read("s18-ereignisse.js"), /d\.act === "reviewcombine"\) reviewCombine\(\)/);
  console.log("PASS: durchsicht-zusammenfuehren");
})().catch(e => { console.error(e); process.exitCode = 1; });
