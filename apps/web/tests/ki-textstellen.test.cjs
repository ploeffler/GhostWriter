// KI-Aufträge an markierten Textstellen (#1051, Q239): Frageformat, Warteschlange, Ergebnis, Vorschlag alt/neu.
// Aufruf: node apps/web/tests/ki-textstellen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const S = {book:{branch:"buch/x"}, sec:{id:"sec-01"}, cfg:{ai_providers:{research:{provider:"anthropic"}}}, readRef:"buch/x"};
const files = {};
let captured = null;
const listDirImpl = async (dir, ref) => {
  if (dir === ".github/workflows") return [{name:"research.yml", sha:"abc"}];
  if (dir === "chapters/ch-01/research/sec-01") return [{name:"request-001.yml"}, {name:"run-001.md"}];
  return [];
};
const ctx = {
  S, console, esc: s => String(s),
  MK: {"PLATZHALTER-ANEKDOTE":"anekdote", "QUELLE PRÜFEN":"quelle", "MEDIZIN PRÜFEN":"medizin", "RECHT PRÜFEN":"recht", "KONTINUITÄT PRÜFEN":"kontinuitaet"},
  MK_LABEL: {anekdote:"Platzhalter-Anekdote", quelle:"Quelle prüfen", medizin:"Medizin prüfen", recht:"Recht prüfen", kontinuitaet:"Kontinuität prüfen"},
  window: {},
  document: {addEventListener(){}},
  GW_PORTS: {git: {listDir: listDirImpl}},
  prepareWork: async () => "work", openPR: async () => null, loadBookData: async () => {},
  listDir: listDirImpl,
  allSecs: () => [{c:{id:"ch-01", path:"chapters/ch-01"}, s:{id:"sec-01", path:"chapters/ch-01/sections/sec-01.md"}}],
  commit: async (f, message, opts) => { captured = {files:f, message, opts}; return {pr:{number:7, url:"https://example.test/7"}}; },
  nowIso: () => "2026-12-14T10:00:00+01:00", workOf: () => "work",
  getFile: async p => ({text: files[p] == null ? "" : files[p]}),
  front: t => { const m = /^---\n([\s\S]*?)\n---/.exec(t || ""); return m ? ctx.window.jsyaml.load(m[1]) : {}; }
};
vm.createContext(ctx);
vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx);
ctx.window.jsyaml = ctx.jsyaml;
vm.runInContext(read("shared/s15-ki-laeufe.js") + "\n" + read("web/markieren-web.js") +
  "\nthis.api = {kiTextPrompt, kiTextParse, kiTextQueue, kiTextCheck, markKiSection, markKiImmediatePrompt, markKiApplyRange, anchorOf, anchorFind, MARK_ACTIONS, MARK_KI};", ctx);
const X = ctx.api;

(async () => {
  // Frageformat trägt Fundstelle, Umgebung, Anweisung und das ALT/NEU/BEFUND-Format
  const anchor = {quote:"eine Stelle", before:"Zweiter Absatz hat ", after:" im Satz.", paragraph:2, base:"sha256:aaaa"};
  const q = X.kiTextPrompt("rewrite", anchor, "kürzer");
  assert.match(q, /\[KI-Textstelle: rewrite\]/);
  assert.match(q, /MARKIERTER TEXT \(ALT\):\neine Stelle/);
  assert.match(q, /\.\.\.Zweiter Absatz hat \[eine Stelle\] im Satz\.\.\./);
  assert.match(q, /ANWEISUNG:\nkürzer/);
  assert.match(q, /<<<ALT[\s\S]*ALT>>>/); assert.match(q, /<<<NEU[\s\S]*NEU>>>/); assert.match(q, /<<<BEFUND[\s\S]*BEFUND>>>/);
  assert.match(X.kiTextPrompt("research", anchor, ""), /Recherchiere ausschließlich/);
  assert.match(X.kiTextPrompt("check", anchor, ""), /Prüfe ausschließlich/);

  // Ergebnis lesen: Blöcke werden getrennt und getrimmt
  const parsed = X.kiTextParse("Text\n<<<ALT\nalt\nALT>>>\n<<<NEU\nneu\nNEU>>>\n<<<BEFUND\nweil\nBEFUND>>>\nRest");
  assert.deepEqual(JSON.parse(JSON.stringify(parsed)), {alt:"alt", neu:"neu", befund:"weil"});
  assert.deepEqual(JSON.parse(JSON.stringify(X.kiTextParse("ohne Blöcke"))), {alt:"", neu:"", befund:""});

  // Warteschlange: nächste freie Nummer, research-Auftrag, Frage, Aktion
  const r = await X.kiTextQueue("rewrite", anchor, "kürzer");
  assert.equal(r.name, "request-002"); assert.equal(r.pr.number, 7);
  assert.equal(captured.files[0].path, "chapters/ch-01/research/sec-01/request-002.yml");
  const job = ctx.window.jsyaml.load(captured.files[0].content);
  assert.equal(job.type, "research"); assert.equal(job.section_id, "sec-01"); assert.equal(job.requested_by, "web-app");
  assert.match(job.question, /KI-Textstelle: rewrite/); assert.match(job.question, /eine Stelle/);
  assert.equal(captured.opts.action, "research.queue");
  assert.equal(JSON.stringify(S.kiTextJobs["sec-01"]), JSON.stringify(["request-002"]));
  const cfg = S.cfg; S.cfg = {}; captured = null; let noProvider = null;
  try { await X.kiTextQueue("check", anchor, ""); } catch (e) { noProvider = e; }
  assert.match((noProvider && noProvider.message) || "", /KI-Anbieter mit Websuche/);
  assert.equal(captured, null, "ohne Anbieter wird nichts geschrieben");
  S.cfg = cfg;

  // Ergebnis eines Laufs: der Auftrag wird über `request` gefunden, Kosten und Vorschlag kommen mit
  files["chapters/ch-01/research/sec-01/run-001.md"] = "---\nrequest: request-002\ncost: 0.0012\n---\n\n# Recherchelauf\n\n<<<ALT\neine Stelle\nALT>>>\n<<<NEU\neine klare Stelle\nNEU>>>\n<<<BEFUND\nbelegt\nBEFUND>>>\n";
  const done = await X.kiTextCheck("sec-01", "request-002");
  assert.equal(done.status, "done"); assert.equal(done.run, "run-001.md"); assert.equal(done.cost, 0.0012);
  assert.equal(done.alt, "eine Stelle"); assert.equal(done.neu, "eine klare Stelle"); assert.equal(done.befund, "belegt");
  // Ohne Blöcke bleibt der Lauftext als Befund lesbar (Recherche-Antworten mit Überschriften)
  files["chapters/ch-01/research/sec-01/run-001.md"] = "---\nrequest: request-002\ncost: 0.0012\n---\n\n# Recherchelauf\n\n## Quellen\n\nEin Befund.";
  const plain = await X.kiTextCheck("sec-01", "request-002");
  assert.equal(plain.befund, "## Quellen\n\nEin Befund.");

  // Schreibrecht: abgeschlossen sperrt, Umformulieren braucht Schreiben, Recherche nicht
  files["chapters/ch-01/sections/sec-01.md"] = "---\napprovals:\n  writing: false\n---\n\nText.";
  assert.equal((await X.markKiSection("rewrite")).ok, false);
  assert.equal((await X.markKiSection("chat")).ok, false);
  assert.equal((await X.markKiSection("research")).ok, true);
  files["chapters/ch-01/sections/sec-01.md"] = "---\napprovals:\n  writing: true\n---\n\nText.";
  assert.equal((await X.markKiSection("rewrite")).ok, true);
  assert.equal((await X.markKiSection("chat")).ok, true);
  files["chapters/ch-01/sections/sec-01.md"] = "---\napprovals:\n  writing: true\n  section: true\n---\n\nText.";
  assert.equal((await X.markKiSection("research")).ok, false);
  assert.match((await X.markKiSection("rewrite")).msg, /abgeschlossen/);

  // Vorschlag: nur bei eindeutiger Fundstelle einsetzen; geänderter Text nur, wenn genau ein Treffer bleibt
  const T = "Erster Absatz.\n\nZweiter Absatz hat eine Stelle im Satz.\n\nDritter Absatz.";
  const a2 = X.anchorOf(T, T.indexOf("eine Stelle"), T.indexOf("eine Stelle") + "eine Stelle".length, "sha256:aaaa");
  let apply = X.markKiApplyRange(T, a2, "eine klare Stelle", "sha256:aaaa");
  assert.equal(apply.ok, true); assert.equal(apply.text, T.replace("eine Stelle", "eine klare Stelle"));
  apply = X.markKiApplyRange(T.replace("Zweiter", "Zweiter geänderter"), a2, "neu", "sha256:bbbb");
  assert.equal(apply.ok, true, "genau ein Treffer: verschieben ist erlaubt");
  apply = X.markKiApplyRange(T.replace("eine Stelle", "nichts"), a2, "neu", "sha256:bbbb");
  assert.equal(apply.ok, false); assert.equal(apply.status, "gone");
  apply = X.markKiApplyRange("Wort und Wort", {quote:"Wort", before:"", after:"", paragraph:1}, "neu", "sha256:cccc");
  assert.equal(apply.ok, false); assert.equal(apply.status, "ambiguous");

  // Sofort-Umformulieren: Prompt enthält ALT, Umgebung und das NEU-Format
  const ip = X.markKiImmediatePrompt(a2, "kürzer");
  assert.match(ip, /MARKIERTER TEXT \(ALT\):\neine Stelle/);
  assert.match(ip, /ANWEISUNG:\nkürzer/); assert.match(ip, /<<<NEU/);
  assert.deepEqual(JSON.parse(JSON.stringify(X.MARK_ACTIONS.map(a => a.id))), ["marker", "ki-research", "ki-rewrite", "ki-check"]);

  console.log("ki-textstellen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
