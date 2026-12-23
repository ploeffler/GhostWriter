// #1038 (Entwurfs-PR, 405) und #1029 (Kopf geändert, 409): Übernehmen erklärt statt Rohtext, lädt den neuen Stand und lässt neu bestätigen.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const H1 = "1".repeat(40), H2 = "2".repeat(40);
function make(over){
  over = over || {}; const log = {merges:[], ready:[], shown:[], loads:0, notes:[]}, form = {text:"", tags:[]};
  const S = {pr:{number:23, head:H1, url:"https://github.com/o/r/pull/23", draft:over.draft || false, node_id:"PR_node", list:[{sha:H1, message:"alt"}]}, book:{branch:"buch/test"}, head:H1, login:"test"};
  const ctx = {S, $:id => id === "gwMergeNote" && !over.noForm ? {value:form.text} : null, document:{querySelectorAll:() => form.tags.map(t => ({checked:true, dataset:{gwTag:t}}))}, busy(){}, back(){}, esc:x => String(x).replace(/</g, "&lt;"), errText:e => e.message, show:(v) => log.shown.push(v),
    GW_PORTS:{git:{mergePR:async (n, o) => { log.merges.push({n, o}); if (over.mergeError) throw over.mergeError(log); }, saveMergeNote:over.noNote ? undefined : async (n, body, marker) => { log.notes.push({n, body, marker}); if (over.noteError) throw over.noteError; return {created:true}; }, markReady:over.noReady ? undefined : async id => { log.ready.push(id); if (over.readyError) throw over.readyError; }}},
    openPR:async () => over.freshPR === undefined ? {number:23, head:H2, url:"u", draft:false, node_id:"PR_node"} : over.freshPR, prCommits:async pr => { pr.list = [{sha:H1, message:"alt"}, {sha:H2, message:"Übersichtsdatei aktualisiert"}]; pr.commits = 2; return pr; },
    loadBookData:async () => { log.loads++; }, workOf:b => "ghostwriter/" + b.branch, Date, String, Number, Object, Array};
  vm.createContext(ctx);
  vm.runInContext(read("shared/s10-freigaben.js") + "\n" + read("shared/s15-ki-laeufe.js") + "\nthis.api={merge, prReady, mergeNoteBody, MERGE_NOTE_MARK};", ctx);
  return {ctx, S, log, form, api:ctx.api};
}
(async () => {
  // Entwurf schon beim Laden bekannt: kein Aufruf an GitHub, klare Meldung, Ansicht „Übernehmen“ bleibt mit Knopf „Als fertig markieren“
  let t = make({draft:true}); await t.api.merge({pull_request:23, expected_head_sha:H1});
  assert.equal(t.log.merges.length, 0); assert.equal(t.S.msg.kind, "warn"); assert.match(t.S.msg.html, /Entwurf/); assert.equal(t.log.shown.at(-1), "merge");
  // Entwurf erst beim Übernehmen erkannt (405): eigene Meldung statt Rohtext, Zustand gemerkt
  t = make({mergeError:() => ({status:405, code:"http_405", message:"Pull Request is still a draft"})}); await t.api.merge({pull_request:23, expected_head_sha:H1});
  assert.equal(t.log.merges.length, 1); assert.equal(t.S.pr.draft, true); assert.match(t.S.msg.html, /Entwurf/); assert.doesNotMatch(t.S.msg.html, /Pull Request is still/);
  // Andere 405-Antwort bleibt ein Fehler mit GitHub-Text
  t = make({mergeError:() => ({status:405, code:"http_405", message:"Base branch was modified"})}); await t.api.merge({pull_request:23, expected_head_sha:H1}); assert.equal(t.S.msg.kind, "err"); assert.match(t.S.msg.html, /Base branch/);
  // „Als fertig markieren“: GraphQL mit node_id, danach frisch gelesen (kein Entwurf mehr)
  t = make({draft:true}); await t.api.prReady(); assert.equal(t.log.ready.join(), "PR_node"); assert.equal(t.S.msg.kind, "ok"); assert.equal(t.S.pr.draft, false);
  // Zugang kann es nicht (GraphQL-Fehler oder kein Port): klare Meldung mit Link, kein Absturz, Zustand bleibt Entwurf
  for (const over of [{draft:true, readyError:{status:403, message:"Resource not accessible by personal access token"}}, {draft:true, noReady:true}]){
    t = make(over); await t.api.prReady(); assert.equal(t.S.msg.kind, "warn"); assert.match(t.S.msg.html, /Ready for review/); assert.match(t.S.msg.html, /github\.com\/o\/r\/pull\/23/); assert.equal(t.S.pr.draft, true);
  }
  t = make({}); await t.api.prReady(); assert.equal(t.log.ready.length, 0, "kein Entwurf: nichts zu tun");
  // 409: neuer Kopf, Paket und Buchstand werden neu gelesen, die neue Änderung genannt, nicht automatisch wiederholt
  t = make({mergeError:() => ({status:409, code:"http_409", message:"Head branch was modified. Review and try the merge again."})}); await t.api.merge({pull_request:23, expected_head_sha:H1});
  assert.equal(t.log.merges.length, 1, "keine automatische Wiederholung"); assert.equal(t.S.pr.head, H2); assert.equal(t.log.loads, 1);
  assert.equal(t.S.msg.kind, "warn"); assert.match(t.S.msg.html, /Neuer Stand geladen/); assert.match(t.S.msg.html, /Übersichtsdatei aktualisiert/); assert.equal(t.log.shown.at(-1), "merge");
  // danach erneut bestätigen mit dem neuen Kopf übernimmt genau diesen Stand
  t.ctx.GW_PORTS.git.mergePR = async (n, o) => { t.log.merges.push({n, o}); }; await t.api.merge({pull_request:23, expected_head_sha:H2});
  assert.equal(t.log.merges.at(-1).o.expectedHeadSha, H2); assert.equal(t.S.msg.kind, "ok"); assert.equal(t.S.pr, null);
  // 409, Paket inzwischen geschlossen: verständlich zurück zur Übersicht
  t = make({freshPR:null, mergeError:() => ({status:409, code:"http_409", message:"Head branch was modified. Review and try the merge again."})}); await t.api.merge({pull_request:23, expected_head_sha:H1});
  assert.equal(t.S.pr, null); assert.equal(t.S.msg.kind, "info"); assert.equal(t.log.shown.at(-1), "project");
  // 409 mit anderem Grund: Fehler wie bisher
  t = make({mergeError:() => ({status:409, code:"http_409", message:"Merge conflict"})}); await t.api.merge({pull_request:23, expected_head_sha:H1}); assert.equal(t.S.msg.kind, "err"); assert.match(t.S.msg.html, /Merge conflict/);
  // #1030 Bemerkung und Schlagwörter: leer / nur Text / nur Schlagwörter / beides; mehrzeilig unverändert, vor dem Übernehmen als ein Kommentar
  t = make({}); await t.api.merge({pull_request:23, expected_head_sha:H1}); assert.equal(t.log.notes.length, 0, "ohne Angaben kein Kommentar, Übernahme wie bisher"); assert.equal(t.log.merges.length, 1);
  t = make({}); t.form.text = "Übergänge geändert,\n\nbitte im Chat prüfen."; await t.api.merge({pull_request:23, expected_head_sha:H1});
  assert.equal(t.log.notes.length, 1); assert.equal(t.log.notes[0].n, 23); assert.equal(t.log.notes[0].body, `${t.api.MERGE_NOTE_MARK}\n**Bemerkung zur Übernahme**\n\n**Bemerkung:**\n\n> Übergänge geändert,\n>\n> bitte im Chat prüfen.\n`);
  assert.equal(t.log.merges.length, 1); assert.match(t.S.msg.html, /Kommentar am Paket/);
  t = make({}); t.form.tags = ["pruefen", "chat"]; await t.api.merge({pull_request:23, expected_head_sha:H1});
  assert.equal(t.log.notes[0].body, `${t.api.MERGE_NOTE_MARK}\n**Bemerkung zur Übernahme**\n\n**Schlagwörter:** Bitte prüfen · Im Chat weiterbearbeiten\n\n`);
  t = make({}); t.form.text = "x"; t.form.tags = ["text", "hinweise", "unbekannt"]; await t.api.merge({pull_request:23, expected_head_sha:H1});
  assert.match(t.log.notes[0].body, /Schlagwörter:\*\* Text geändert · Hinweise eingefügt\n\n\*\*Bemerkung:\*\*\n\n> x\n$/);
  // Speichern der Bemerkung scheitert: nichts übernommen, Eingaben bleiben, tatsächlicher Stand wird genannt
  t = make({noteError:{status:403, message:"Resource not accessible"}}); t.form.text = "wichtig"; await t.api.merge({pull_request:23, expected_head_sha:H1});
  assert.equal(t.log.merges.length, 0); assert.equal(t.S.msg.kind, "err"); assert.match(t.S.msg.html, /Bemerkung ließ sich nicht .* speichern.*Resource not accessible.*unverändert/); assert.equal(t.S.mergeNote.text, "wichtig"); assert.equal(t.log.shown.at(-1), "merge");
  // Bemerkung gespeichert, Übernahme scheitert (409): Hinweis, dass sie beim Wiederholen ersetzt wird; zweiter Versuch schreibt mit demselben Kennzeichen (kein zweiter Eintrag am Server)
  t = make({mergeError:() => ({status:409, code:"http_409", message:"Head branch was modified. Review and try the merge again."})}); t.form.text = "Kopf"; await t.api.merge({pull_request:23, expected_head_sha:H1});
  assert.equal(t.log.notes.length, 1); assert.match(t.S.msg.html, /ersetzt, nicht doppelt/); assert.equal(t.S.mergeNote.text, "Kopf", "Eingaben überstehen das Neuladen");
  t.ctx.GW_PORTS.git.mergePR = async () => {}; await t.api.merge({pull_request:23, expected_head_sha:H2}); assert.equal(t.log.notes.length, 2); assert.equal(t.log.notes[1].marker, t.log.notes[0].marker); assert.equal(t.log.notes[1].body, t.log.notes[0].body); assert.equal(t.S.mergeNote, null);
  // Anschluss ohne Bemerkungs-Port (Claude-App): Übernahme unverändert, keine Eingabe nötig
  t = make({noNote:true, noForm:true}); await t.api.merge({pull_request:23, expected_head_sha:H1}); assert.equal(t.log.merges.length, 1);
  // Hinweis mit Knopf nur bei Entwurf (s05) und der Entwurfszustand kommt aus der PR-Liste (s02 openPR)
  const n = {S:{pr:{number:23, url:"https://github.com/o/r/pull/23", draft:true}, mergeNote:{text:"a <b>", tags:["chat"]}}, esc:x => String(x).replace(/</g, "&lt;"), GW_PORTS:{git:{saveMergeNote(){}}}, MERGE_TAGS:[["text", "Text geändert"], ["chat", "Im Chat weiterbearbeiten"]]}; vm.createContext(n);
  vm.runInContext(read("shared/s05-daten-vorlagen.js").match(/function mergeNote\(\)\{[\s\S]*?\n\}/)[0] + "\nthis.mergeNote = mergeNote;", n);
  assert.match(n.mergeNote(), /data-act="pr-ready"[^>]*>Als fertig markieren/); assert.match(n.mergeNote(), /<textarea[^>]*id="gwMergeNote"[^>]*>a &lt;b>/); assert.match(n.mergeNote(), /data-gw-tag="chat" checked/); assert.doesNotMatch(n.mergeNote(), /data-gw-tag="text" checked/);
  n.S.pr.draft = false; assert.doesNotMatch(n.mergeNote(), /pr-ready/); n.GW_PORTS.git = {}; assert.equal(n.mergeNote(), "", "ohne Bemerkungs-Port weder Formular noch Hinweis");
  const o = {S:{}, workOf:() => "w", GW_PORTS:{git:{listPRs:async () => [{number:5, html_url:"u", head:{sha:H1}, draft:true, node_id:"N5"}]}}}; vm.createContext(o);
  vm.runInContext(read("shared/s02-dateien.js").match(/async function openPR\(b\)\{[\s\S]*?\n\}/)[0] + "\nthis.openPR = openPR;", o);
  assert.deepEqual(JSON.parse(JSON.stringify(await o.openPR({branch:"b"}))), {number:5, url:"u", head:H1, draft:true, node_id:"N5"});
  // Format der Bemerkung, wie scripts/merge_notes.py es liest (tests/test_merge_notes.py, WEB_NOTE): beide Seiten halten dieselbe Zeichenfolge
  const webNote = "<!-- gw-merge-note -->\n**Bemerkung zur Übernahme**\n\n**Schlagwörter:** Text geändert · Bitte prüfen\n\n**Bemerkung:**\n\n> Übergänge geändert.\n> Bitte im Chat prüfen.\n";
  assert.equal(t.api.mergeNoteBody({text:"Übergänge geändert.\nBitte im Chat prüfen.", tags:["text","pruefen"]}), webNote);
  assert.equal(t.api.mergeNoteBody({text:"a\n\nb"}), "<!-- gw-merge-note -->\n**Bemerkung zur Übernahme**\n\n**Bemerkung:**\n\n> a\n>\n> b\n", "Leerzeilen bleiben als Zitat");
  assert.equal(t.api.mergeNoteBody({text:"   ", tags:[]}), "", "ohne Bemerkung und Schlagwörter kein Kommentar");
  console.log("merge-entwurf.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
