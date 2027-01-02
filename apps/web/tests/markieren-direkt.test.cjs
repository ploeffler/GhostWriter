// KI-Aufträge an der Markierung direkt im Editor (#1872, Q547): ein Weg für alle Dienste, „Recherche“ nur mit
// Websuche, gemerkte Aufträge überleben das Neuladen, nichts wird ohne Klick geschrieben.
// Aufruf: node apps/web/tests/markieren-direkt.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");

function speicher(){
  return {d:{}, get(k){ return this.d[k] == null ? null : this.d[k]; }, set(k, v){ this.d[k] = v; }};
}
function kontext(extra){
  const ctx = Object.assign({
    console, esc: s => String(s), store: speicher(),
    S: {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/x"}, sec:{id:"sec-01"}, cfg:{}, readRef:"buch/x", kiTextJobs:{}},
    MK: {"QUELLE PRÜFEN":"quelle"}, MK_LABEL: {quelle:"Quelle prüfen"},
    window:{}, document:{addEventListener(){}}, GW_PORTS:{views:{}, git:{listDir:async () => []}},
    nowIso: () => "2026-12-24T10:00:00+01:00", setTimeout
  }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(read("shared/s15-ki-laeufe.js") + "\n" + read("web/formulierung-web.js") + "\n" + read("web/markieren-web.js")
    + "\nthis.api = {markKiWeg, markKiRechercheWeg, markKiGrund, markKiZug, markKiPanelHtml, MARK_KI, MARK_KI_ARTEN,"
    + " kiTextRemember, kiTextJobsOf, kiTextForget, kiTextStoreKey, frmLauf, FRM, markKiProposalHtml,"
    + " markKiVarianten, markKiArten};", ctx);
  return ctx;
}

(async () => {
  // 1) Der Weg: OpenHands, sonst die Verbindung, zuletzt das Modell im Browser, sonst keiner
  let ctx = kontext(), X = ctx.api;
  assert.equal(X.markKiWeg(), "keiner", "ohne Dienst und ohne Modell kein Weg");
  ctx.MDL = {pipe:{}}; ctx.mdlGenerate = async () => "neu";
  assert.equal(X.markKiWeg(), "browser", "das Modell im Browser ist ein Dienst der Kette");
  ctx.gwAntwortWeg = () => "direkt";
  assert.equal(X.markKiWeg(), "direkt", "die eingeschaltete Verbindung geht vor dem Modell");
  ctx.gwAntwortWeg = () => "openhands";
  assert.equal(X.markKiWeg(), "openhands", "OpenHands zuerst");
  assert.equal(X.markKiRechercheWeg(), "openhands", "nur OpenHands sucht selbst");
  ctx.gwAntwortWeg = () => "direkt";
  assert.equal(X.markKiRechercheWeg(), "keiner", "ein direkter Modellaufruf hat keine Websuche");

  // 2) Ein Zug über die Verbindung: Rolle und Text kommen an, geschrieben wird nichts
  const rufe = [];
  ctx.gwAntwortGrund = () => "Kein Dienst eingerichtet.";
  ctx.gwAntwortZug = async (prompt, opts) => { rufe.push({prompt, opts}); return {text:"<<<NEU\nneu\nNEU>>>\n<<<BEFUND\nbelegt\nBEFUND>>>", stand:{cost:"0,01"}}; };
  let r = await X.markKiZug("AUFTRAG", {art:"rewrite"});
  assert.equal(r.weg, "direkt"); assert.match(r.text, /<<<NEU/); assert.equal(r.cost, "0,01");
  assert.deepEqual(JSON.parse(JSON.stringify(rufe[0])), {prompt:"AUFTRAG", opts:{art:"chat"}}, "Umformulieren bleibt beim allgemeinen Systemtext");
  await X.markKiZug("AUFTRAG", {art:"research"});
  await X.markKiZug("AUFTRAG", {art:"check"});
  assert.deepEqual(rufe.slice(1).map(z => z.opts.art), ["recherche", "analyse"], "Recherche und Prüfung haben eigene Rollen");

  // 3) Ohne Dienst nennt der Fehler den Weg zu den Einstellungen
  const leer = kontext(); let fehler = null;
  try { await leer.api.markKiZug("AUFTRAG", {}); } catch (e) { fehler = e; }
  assert.equal(fehler && fehler.code, "ai_setup"); assert.match(fehler.message, /Einstellungen|Dienst/);

  // 4) Das Formular: „Recherche“ ohne Websuche nennt den Grund und bietet GitHub als eigenen Klick an
  const info = X.MARK_KI;
  let html = X.markKiPanelHtml("research", info.research, {quote:"eine Stelle"}, true, "Kein Dienst mit Websuche eingeschaltet. Grund.");
  assert.match(html, /data-ki="go" hidden/, "ohne Websuche kein direkter Start");
  assert.match(html, /data-ki="queue">Über GitHub einreihen/, "der Weg über GitHub steht als Knopf da");
  assert.match(html, /Kein Dienst mit Websuche/);
  html = X.markKiPanelHtml("research", info.research, {quote:"eine Stelle"}, false, "");
  assert.match(html, /data-ki="queue" hidden/, "mit Dienst bleibt GitHub verborgen");
  assert.doesNotMatch(html, /data-ki="go" hidden/);
  html = X.markKiPanelHtml("rewrite", info.rewrite, {quote:"eine Stelle"}, false, "");
  assert.equal((html.match(/id="gw-ki-art"/g) || []).length, 1, "Umformulieren hat die Arten der Formulierungshilfe");
  assert.equal((html.match(/<option /g) || []).length, 4, "vier Arten");
  assert.doesNotMatch(html, /data-ki="queue"/, "ohne eigenen Hinweis kein GitHub-Weg");

  // „Beschreiben“ und „Ausbauen“ (#1969): eigene Knöpfe, Ausbauen mit der Richtung als Wahl
  assert.match(info.describe.label, /Beschreiben/); assert.match(info.expand.label, /Ausbauen/);
  html = X.markKiPanelHtml("describe", info.describe, {quote:"eine Stelle"}, false, "");
  assert.match(html, /KI: Beschreiben/); assert.doesNotMatch(html, /id="gw-ki-art"/, "Beschreiben hat keine Wahl");
  html = X.markKiPanelHtml("expand", info.expand, {quote:"eine Stelle"}, false, "");
  assert.equal((html.match(/id="gw-ki-art"/g) || []).length, 1, "Ausbauen hat die Richtung als Wahl");
  assert.match(html, /Richtung/);
  assert.deepEqual((html.match(/<option value="([a-z]+)"/g) || []).map(s => /"([a-z]+)"/.exec(s)[1]), ["handlung", "innensicht", "umgebung"]);
  // Ohne Dienst antwortet niemand: der Weg über GitHub steht bereit, wenn ein Anbieter mit Websuche da ist
  html = X.markKiPanelHtml("expand", info.expand, {quote:"eine Stelle"}, true, "Kein Dienst.", true);
  assert.match(html, /data-ki="go" hidden/); assert.match(html, /data-ki="queue">Über GitHub einreihen/);
  html = X.markKiPanelHtml("expand", info.expand, {quote:"eine Stelle"}, true, "Kein Dienst.", false);
  assert.doesNotMatch(html, /data-ki="queue"/, "ohne Anbieter mit Websuche kein GitHub-Weg");

  // Der Vorschlag: Gegenüberstellung Alt/Neu, jede Variante mit eigenem Knopf, Kosten und Befund dabei
  html = X.markKiProposalHtml("describe", "eine Stelle", {varianten:["A mit Licht", "B mit Geruch"], befund:"Licht, Geruch", cost:0.02});
  assert.match(html, /<b>Alt<\/b>/); assert.match(html, /A mit Licht/); assert.match(html, /B mit Geruch/);
  assert.equal((html.match(/data-ki="apply"/g) || []).length, 2, "je Variante ein eigener Knopf");
  assert.match(html, /Variante 1 übernehmen/); assert.match(html, /Kosten laut Lauf: 0,02/);

  // 5) Gemerkte Aufträge überleben das Neuladen und bleiben beim Abschnitt
  const anchor = {quote:"eine Stelle", before:"Zweiter Absatz hat ", after:" im Satz.", paragraph:2, base:"sha256:aaaa"};
  const store = speicher(), erst = kontext({store});
  erst.api.kiTextRemember({name:"request-002", section:"sec-01", kind:"research", anchor, at:"2026-12-24T10:00:00+01:00"});
  const nachReload = kontext({store});
  const liste = nachReload.api.kiTextJobsOf("sec-01");
  assert.equal(liste.length, 1, "der Auftrag ist nach dem Neuladen wieder da");
  assert.equal(liste[0].name, "request-002"); assert.equal(liste[0].kind, "research");
  assert.equal(liste[0].anchor.quote, "eine Stelle", "die Fundstelle reist mit, damit der Vorschlag eingesetzt werden kann");
  assert.equal(nachReload.api.kiTextJobsOf("sec-02").length, 0, "fremde Abschnitte bleiben leer");
  assert.notEqual(nachReload.api.kiTextStoreKey("sec-01"), "gw.kiText", "der Schlüssel nennt Repository, Buch und Abschnitt");
  nachReload.api.kiTextForget("sec-01", "request-002");
  assert.equal(nachReload.api.kiTextJobsOf("sec-01").length, 0, "Entfernen räumt den Eintrag weg");

  // 6) Die Formulierungshilfe läuft über dieselbe Kette: der Dienst antwortet, das lokale Modell bleibt still
  const hilfe = kontext({gwAntwortWeg:() => "direkt", gwAntwortZug:async () => ({text:"Er ging schneller."})});
  hilfe.mdlGenerate = () => { throw new Error("das lokale Modell darf hier nicht laufen"); };
  r = await hilfe.api.frmLauf("Er ging langsam über den Hof.", "kuerzen");
  assert.equal(r.ok, true); assert.equal(r.neu, "Er ging schneller."); assert.equal(r.weg, "direkt");
  assert.ok(r.vergleich && r.vergleich.weg, "der Textvergleich liegt vor");
  assert.equal(hilfe.api.FRM.neu, "Er ging schneller.", "der Vorschlag wartet auf den Klick");

  // 7) Ohne Dienst bleibt der lokale Weg: kein Dienst, kein stiller Wechsel
  const lokal = kontext();
  r = await lokal.api.frmLauf("Er ging langsam über den Hof.", "kuerzen");
  assert.equal(r.ok, false); assert.match(r.grund, /Modell/, "der Hinweis nennt das fehlende Modell");

  console.log("markieren-direkt.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
