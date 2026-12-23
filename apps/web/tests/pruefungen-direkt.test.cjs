// Q541/Q542 (#1871 Teil A und B): Struktur, Schlusskorrektur, Gedächtnis und Qualität starten direkt oder über
// OpenHands und legen einen Prüfbericht samt Prüfprotokoll-Eintrag im Buch ab; der Manuskripttext bleibt unverändert.
// Aufruf: node apps/web/tests/pruefungen-direkt.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"),
  crypto = require("node:crypto");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const sha = async t => "sha256:" + crypto.createHash("sha256").update(String(t).trim()).digest("hex").slice(0, 16);

const kapitel = [
  {id:"k1", title:"Ankunft", path:"chapters/01", sections:[
    {id:"s11", title:"Hafen", path:"chapters/01/sections/01.md"},
    {id:"s12", title:"Sturm", path:"chapters/01/sections/02.md"}]},
  {id:"k2", title:"Weiter", path:"chapters/02", sections:[{id:"s21", title:"Später", path:"chapters/02/sections/01.md"}]}
];
const ms = {
  "chapters/01/sections/01.md":"Der Hafen lag still. Sie ging an Bord.\n",
  "chapters/01/sections/02.md":"Der Sturm kam schnell. Er rief dreimal.\n",
  "chapters/02/sections/01.md":"Am Morgen war alles anders.\n"
};
const antwort = (bericht, befunde, ergebnis) => `<<<BERICHT\n${bericht}\nBERICHT>>>\n` +
  (befunde === null ? "" : `<<<BEFUNDE\n${JSON.stringify(befunde)}\nBEFUNDE>>>\n`) + `<<<ERGEBNIS\n${ergebnis}\nERGEBNIS>>>`;

function make(o){
  o = o || {};
  const calls = [], files = Object.assign({"editorial/checks.yml":"checks:\n- {id: pr-004, kind: language, scope: [s11], date: '2026-12-01', result: passed}\n"}, ms, o.files || {});
  const ctx = {
    window:{}, console, crypto, TextEncoder,
    S:Object.assign({owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a", work_branch:"ghostwriter/buch/a"}, msg:null,
      files:new Map(), view:"project", sec:null, checks:[]}, o.S || {}),
    KI_SHORT_MAX:12000, KI_SHORT_TASKS:{lektorat:{label:"Lektorat", max:2000, sys:"x"}, zusammenfassung:{label:"Zusammenfassung", max:600, sys:"y"}},
    esc:s => String(s == null ? "" : s), errText:e => (e && e.message) || String(e), $:() => ({innerHTML:"", appendChild(){}, firstElementChild:null}),
    document:{addEventListener(){}, getElementById:() => null, body:{classList:{add(){}, remove(){}}}},
    busy(){}, show:async () => "gezeigt", crumbs(){}, window2:null,
    savedMsg:(t, r) => ({kind:"ok", html:t}), failMsg:e => ({kind:"err", html:(e && e.message) || String(e)}), msgBox:() => "<div>Meldung</div>",
    chkZurueck:() => o.zurueck || null, secKeepSet(){}, secKeepTake:() => o.behalten || null,
    chapters:() => kapitel, allSecs:() => kapitel.flatMap(c => c.sections.map(s => ({c, s}))),
    msOf:t => { const m = /\n## Manuskript\n([\s\S]*)$/.exec(t); return m ? m[1].trim() : t; },
    slug:t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    sha16:sha, nowIso:() => "2026-12-23T12:00:00.000Z",
    getFile:async (p, ref) => { if (!(p in files)) throw {message:"nf: " + p}; return {text:files[p], commit:"abcdef1234567890abcdef1234567890abcdef12"}; },
    listDir:async () => Object.keys(files).filter(p => p.startsWith("editorial/")).map(p => ({name:p.slice("editorial/".length)})),
    prepareWork:async () => "work", commit:async (list, msg, opt) => { calls.push({list, msg, opt}); return {pr:{number:7, url:"u"}}; },
    kiQuelle:() => o.quelle || {kind:"key", label:"Anthropic", model:"claude-test", ready:true},
    kiKurz:async (art, text, opts) => { calls.push({art, text, opts}); return {text:o.antwort || antwort("Bericht.", [], "passed"), model:"claude-test", truncated:!!o.truncated}; },
    kiScopeTarget:scope => {
      for (const [ci, c] of kapitel.entries()){
        if (c.id === scope) return {kind:"chapter", id:c.id, label:`Kapitel ${ci + 1}`, chapter:c};
        const si = c.sections.findIndex(s => s.id === scope);
        if (si >= 0) return {kind:"section", id:scope, label:`Abschnitt ${ci + 1}.${si + 1}`, section:c.sections[si], chapter:c};
      }
      return null;
    },
    GW_PORTS:{kiShort:{ready:(art, scope) => !!o.vorher && o.vorher.ready(art, scope), why:() => "vorher"},
      actions:{"analysis.short":d => calls.push({vorher:d})}}
  };
  ctx.S.files.set("buch/a|chapters/01/sections/01.md", {text:ms["chapters/01/sections/01.md"]});
  vm.createContext(ctx);
  vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = ctx.jsyaml;
  vm.runInContext(read("web/lektorat-web.js") + "\nthis.api = {PRUEF_KI, KI_SHORT_TASKS, GW_PORTS, pruefParse, pruefErgebnis, pruefKiReady, pruefKiWhy, pruefQuelleLabel, pruefText, pruefBefunde, pruefDateien, pruefKiRun, lektoratFactRow};", ctx);
  return {api:ctx.api, calls, files, ctx};
}

/* ---------- Prüfungen-Tabelle: die vier Arten bekommen „Gleich jetzt“ ---------- */
function tabelle(ready, quelle){
  const ctx = {window:{}, console, GW_PORTS:{kiShort:{ready, why:() => "Keine KI-Quelle.", quelle}}, KI:{},
    kiQuelle:() => ({kind:"key", label:"Anthropic", ready:true}),
    chapters:() => kapitel, allSecs:() => kapitel.flatMap(c => c.sections.map(s => ({c, s}))), cached:() => null,
    getFile:async p => ({text:p === "editorial/checks.yml" ? "checks: []\n" : p === "ghostwriter.yml" ? "structure: {chapters: []}" : p === "ghostwriter-index.json" ? '{"project":{},"chapters":[]}' : ""})};
  vm.createContext(ctx);
  vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = ctx.jsyaml;
  vm.runInContext(["s01-kern.js", "s04-pruefprotokoll.js", "s06-darstellung.js"].map(f => read("shared/" + f)).join("\n") + "\nthis.X = {S, checksCard};", ctx);
  return ctx.X;
}

(async () => {
  let X = tabelle((art, scope) => ["struktur", "schluss", "gedaechtnis", "qualitaet", "sprache", "widersprueche", "lektorat"].includes(art) && scope !== "book");
  X.S.checks = []; X.S.checkScope = "s11";
  const html = await X.checksCard();
  for (const art of ["struktur", "schluss", "gedaechtnis", "qualitaet", "sprache", "widersprueche"])
    assert.match(html, new RegExp("&quot;art&quot;:&quot;" + art + "&quot;"), `Gleich jetzt für ${art}`);
  assert.doesNotMatch(html, /&quot;art&quot;:&quot;lektorat&quot;/, "die überarbeitete Fassung läuft über die KI-Aktion Lektorat");
  assert.match(html, /Bericht kommt ins Buch/, "der Knopf nennt die Wirkung");
  assert.match(html, /Prüfung jetzt über Anthropic ausführen/, "der Knopf nennt vor dem Start die Quelle");
  const ohTitel = await tabelle((art, scope) => scope !== "book", () => "OpenHands");
  ohTitel.S.checks = []; ohTitel.S.checkScope = "s11";
  assert.match(await ohTitel.checksCard(), /Prüfung jetzt über OpenHands ausführen/, "der Knopf nennt OpenHands, wenn es arbeitet");
  X.S.checkScope = "book";
  const buch = await X.checksCard();
  assert.doesNotMatch(buch, /&quot;art&quot;:&quot;struktur&quot;/, "fürs ganze Buch bleibt die Prüfung grau");

  /* ---------- Aufgaben und Format ---------- */
  let r = make();
  for (const art of ["struktur", "schluss", "gedaechtnis", "qualitaet"]){
    const t = r.api.KI_SHORT_TASKS[art];
    assert.ok(t && t.max >= 1200, `${art}: eigener Auftrag`);
    assert.match(t.sys, /<<<BEFUNDE/, `${art}: festes Ausgabeformat`);
    assert.match(t.sys, /Ändere nichts am Text/, `${art}: Text bleibt unverändert`);
  }
  assert.equal(r.api.KI_SHORT_TASKS.lektorat.sys, "x", "bestehende Aufträge bleiben unverändert");

  /* ---------- Bereit und Grund ---------- */
  assert.equal(r.api.pruefKiReady("struktur", "s11"), true, "Abschnitt mit Schlüssel");
  assert.equal(r.api.pruefKiReady("struktur", "k1"), true, "Kapitel mit Schlüssel");
  assert.equal(r.api.pruefKiReady("struktur", "book"), false, "kein Buchlauf");
  r = make({quelle:{kind:"webgpu", label:"Modell", ready:true}});
  assert.equal(r.api.pruefKiReady("schluss", "s11"), false, "Browser-Modell reicht nicht");
  assert.match(r.api.pruefKiWhy("schluss", "s11"), /lokalen Server oder einen Schlüssel/);
  r = make({quelle:{kind:"none", why:"Keine KI-Quelle: Schlüssel fehlt."}});
  assert.match(r.api.pruefKiWhy("qualitaet", "s11"), /Schlüssel fehlt/);

  /* ---------- Antwort lesen ---------- */
  const p = r.api.pruefParse(antwort("# Bericht\n\nEin Befund.", [{abschnitt:"1.1", schweregrad:"mittel", art:"aufbau", befund:"Übergang fehlt", richtung:"Szene schließen"}], "bestanden mit Hinweisen"));
  assert.equal(p.ergebnis, "passed_with_notes", "deutsches Ergebnis wird übersetzt");
  assert.equal(p.befunde.length, 1);
  assert.match(p.bericht, /Ein Befund/);
  assert.equal(r.api.pruefErgebnis("passed_with_notes"), "passed_with_notes");
  assert.equal(r.api.pruefErgebnis("nicht vollständig prüfbar"), "incomplete");
  assert.equal(r.api.pruefErgebnis("irgendwas"), "unknown", "nichts erfinden");

  /* ---------- Abschnitt: Bericht, Befunde und Prüfprotokoll ---------- */
  r = make({antwort:antwort("# Struktur\n\nDer Übergang fehlt.", [{abschnitt:"1.1", schweregrad:"wesentlich", art:"aufbau", befund:"Übergang fehlt", richtung:"Szene schließen"}], "bestanden mit Hinweisen")});
  await r.api.pruefKiRun("struktur", "s11");
  const c = r.calls.find(x => x.list); assert.ok(c, "es wird gespeichert");
  assert.match(c.msg, /Strukturlektorat: Prüfbericht für Abschnitt 1\.1/);
  assert.equal(c.opt.action, "analysis.short");
  assert.equal(c.opt.ki.model, "claude-test");
  const md = c.list.find(f => /^editorial\/pruefung-struktur-s11-\d{4}-\d{2}-\d{2}\.md$/.test(f.path));
  assert.ok(md, "Bericht liegt in editorial/");
  assert.match(md.content, /# Prüfbericht: Strukturlektorat für Abschnitt 1\.1/);
  assert.match(md.content, /Ergebnis: bestanden mit Hinweisen/);
  assert.match(md.content, /Der Übergang fehlt\./);
  const bf = c.list.find(f => /^editorial\/pruefung-struktur-s11-\d{4}-\d{2}-\d{2}\.yml$/.test(f.path));
  assert.ok(bf, "Befunde für die Hinweisdurchsicht");
  const bd = r.ctx.jsyaml.load(bf.content);
  assert.equal(bd.befunde.length, 1);
  assert.equal(bd.befunde[0].id, "b-001"); assert.equal(bd.befunde[0].abschnitt, "s11");
  assert.equal(bd.befunde[0].status, "offen"); assert.equal(bd.befunde[0].art, "aufbau");
  assert.equal(bd.befunde[0].schweregrad, "wesentlich");
  const cy = c.list.find(f => f.path === "editorial/checks.yml");
  const e = r.ctx.jsyaml.load(cy.content).checks;
  assert.equal(e.length, 2, "bestehender Eintrag bleibt, neuer kommt dazu");
  const n = e[1];
  assert.equal(n.id, "pr-005"); assert.equal(n.kind, "structure");
  assert.deepEqual(Array.from(n.scope), ["s11"]); assert.equal(n.result, "passed_with_notes");
  assert.equal(n.notes, 1); assert.equal(n.report, md.path);
  assert.equal(n.commit, "abcdef1234567890abcdef1234567890abcdef12");
  assert.match(n.digests.s11, /^sha256:[0-9a-f]{16}$/);
  assert.match(cy.content, /^# Prüfprotokoll/, "Kopf wie scripts/checks.py");
  assert.match(r.calls.find(x => x.art === "struktur").text, /1\.1 = s11/, "Abschnittsliste für Befunde");
  assert.match(r.calls.find(x => x.art === "struktur").text, /Der Hafen lag still/, "Manuskripttext geht mit");

  /* ---------- Kapitel: Nummern werden Abschnitten zugeordnet, Unbekanntes fällt weg ---------- */
  r = make({antwort:antwort("# Bericht", [
    {abschnitt:"1.1", schweregrad:"gering", art:"sprache", befund:"Wiederholung"},
    {abschnitt:"1.2", schweregrad:"blockierend", art:"kontinuitaet", befund:"Zeit springt"},
    {abschnitt:"9.9", schweregrad:"mittel", art:"fakt", befund:"nicht zuordenbar"}], "failed")});
  await r.api.pruefKiRun("gedaechtnis", "k1");
  const kc = r.calls.find(x => x.list);
  const kb = r.ctx.jsyaml.load(kc.list.find(f => /\.yml$/.test(f.path) && /pruefung-gedaechtnis/.test(f.path)).content);
  assert.deepEqual(kb.befunde.map(b => b.abschnitt).join(), "s11,s12", "Nummern 1.1 und 1.2 werden zu Abschnitts-IDs");
  const ke = r.ctx.jsyaml.load(kc.list.find(f => f.path === "editorial/checks.yml").content).checks[1];
  assert.equal(ke.kind, "story_memory"); assert.equal(ke.result, "failed"); assert.equal(ke.notes, 2);
  assert.match(ke.note, /1 Befund ohne gültige Abschnittsangabe/);
  assert.equal(ke.digests.s12, await sha(ms["chapters/01/sections/02.md"]), "Fingerabdruck je Abschnitt");

  /* ---------- Grenze: gekürzter Text ergibt kein „bestanden“ ---------- */
  r = make({truncated:true, antwort:antwort("# Bericht", [], "passed")});
  await r.api.pruefKiRun("qualitaet", "s11");
  const qc = r.calls.find(x => x.list);
  const qe = r.ctx.jsyaml.load(qc.list.find(f => f.path === "editorial/checks.yml").content).checks[1];
  assert.equal(qe.result, "incomplete", "nur der Anfang geprüft: kein bestanden");
  assert.match(qe.note, /Text gekürzt/);
  assert.match(qc.list.find(f => /\.md$/.test(f.path)).content, /Grenze: Text gekürzt/);

  /* ---------- Ohne Befundblock keine erfundene Null ---------- */
  r = make({antwort:antwort("# Bericht", null, "passed")});
  await r.api.pruefKiRun("schluss", "s11");
  const sc = r.calls.find(x => x.list);
  assert.equal(sc.list.some(f => /pruefung-korrektur-.*\.yml$/.test(f.path)), false, "keine Befunddatei ohne Befunde");
  const se = r.ctx.jsyaml.load(sc.list.find(f => f.path === "editorial/checks.yml").content).checks[1];
  assert.equal("notes" in se, false, "ohne Befundblock keine Zahl");
  assert.equal(se.kind, "proofreading"); assert.equal(se.result, "passed");

  /* ---------- Teil B: Sprachlektorat mit Prüfeintrag ---------- */
  r = make({antwort:antwort("# Sprache\n\nZwei Wiederholungen.", [{abschnitt:"1.1", schweregrad:"gering", art:"wiederholung", befund:"„ging“ zweimal"}], "bestanden mit Hinweisen")});
  await r.api.pruefKiRun("sprache", "s11");
  const lc = r.calls.find(x => x.list);
  assert.ok(lc, "Sprachlektorat legt einen Prüfbericht ab");
  const le = r.ctx.jsyaml.load(lc.list.find(f => f.path === "editorial/checks.yml").content).checks[1];
  assert.equal(le.kind, "language", "der Prüfeintrag ist ein Sprachlektorat");
  assert.equal(le.result, "passed_with_notes");
  assert.equal(le.notes, 1);
  assert.match(lc.msg, /Sprachlektorat: Prüfbericht für Abschnitt 1\.1/);
  assert.match(lc.list.find(f => /pruefung-sprache-.*\.md$/.test(f.path)).content, /# Prüfbericht: Sprachlektorat/);

  /* ---------- Teil B: Widersprüche je Abschnitt und Kapitel ---------- */
  r = make({antwort:antwort("# Widersprüche\n\nZeit springt.", [{abschnitt:"1.2", schweregrad:"wesentlich", art:"kontinuitaet", befund:"Es ist Abend, dann Morgen"}], "nicht bestanden")});
  await r.api.pruefKiRun("widersprueche", "k1");
  const wc = r.calls.find(x => x.list);
  const we = r.ctx.jsyaml.load(wc.list.find(f => f.path === "editorial/checks.yml").content).checks[1];
  assert.equal(we.kind, "analysis:continuity", "Widersprüche zählen als Analyse Widersprüche");
  assert.equal(we.result, "failed");
  assert.match(we.note, /Nur der genannte Bereich geprüft/, "die Grenze steht im Prüfeintrag");
  assert.match(wc.list.find(f => /\.md$/.test(f.path)).content, /Grenze: Nur der genannten? Bereich geprüft/);
  assert.match(wc.list.find(f => /\.md$/.test(f.path)).content, /# Prüfbericht: Widersprüche für Kapitel 1/);

  /* ---------- Ohne direkten Aufruf kein stiller Weg über OpenHands ---------- */
  r = make({quelle:{kind:"key", label:"OpenHands", provider:"openhands", ready:true}});
  assert.equal(r.api.pruefKiReady("struktur", "s11"), false, "kiKurz kann OpenHands nicht direkt aufrufen");
  assert.match(r.api.pruefKiWhy("struktur", "s11"), /gibt sein Ergebnis nicht an das Formular zurück/);

  /* ---------- Teil B: Faktencheck bleibt bei der Recherche und nennt die Grenze ---------- */
  const fakt = await r.api.lektoratFactRow();
  assert.match(fakt, /data-lek="fact"/, "der Faktencheck lässt sich starten");
  assert.match(fakt, /Faktencheck starten/, "der Knopf heißt, was er tut");
  assert.match(fakt, /ruft keine Websuche auf/, "die Grenze steht im Klartext");
  assert.doesNotMatch(fakt, /kein Anbieter mit Websuche/, "keine tote Abfrage mehr");

  /* ---------- Weiche: bisherige Aufträge laufen weiter ---------- */
  r = make();
  r.api.GW_PORTS.actions["analysis.short"]({art:"lektorat", scope:"s11"});
  assert.equal(r.calls.length, 1); assert.equal(r.calls[0].vorher.art, "lektorat", "Lektorat geht an den bisherigen Weg");
  await r.api.GW_PORTS.actions["analysis.short"]({art:"struktur", scope:"s11"});
  assert.ok(r.calls.find(x => x.list), "Prüfarten laufen über den neuen Weg");
  assert.equal(r.api.GW_PORTS.kiShort.ready("lektorat", "s11"), false, "bereit/why des bisherigen Wegs bleibt erreichbar");

  console.log("pruefungen-direkt.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
