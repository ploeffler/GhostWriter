// #1734 (Q461): Konversationstags nach dem belegten Vertrag – Builder, Datenschutz, Agent-PATCH nach dem Start.
// Ohne Netz: alle Antworten nachgestellt. Aufruf: node apps/web/tests/openhands-tags.test.cjs
"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const harness = require("./harness-web.cjs");
const ID = "abcdef0123456789abcdef0123456789";

function make(opts){
  opts = opts || {};
  const agent = [], cloud = [], tags = {fremd: "bleibt"};
  const ctx = {
    URL, AbortController, setTimeout, clearTimeout, console, GW_PORTS: {}, APP_VERSION: "1.9.24",
    S: {owner: "owner", repo: "library", book: {branch: "buch/gruene-insel"}, cfg: {project: {language: "de"}}},
    OH_LAST: {},
    ohFetch: async (path, o) => {
      cloud.push({path, o});
      if (opts.cloudFail) throw {message: "OpenHands antwortet mit HTTP 500.", status: 500};
      return [{id: ID, conversation_url: opts.url || "https://abc123.prod-runtime.all-hands.dev/api/conversations/" + ID,
        session_api_key: opts.ohneSchluessel ? "" : "runtime-credential"}];
    },
    fetch: async (url, o) => {
      agent.push({url, ...o});
      if (opts.fail) throw new Error("Netzfehler nennt runtime-credential");
      if (o.method === "PATCH") Object.assign(tags, JSON.parse(o.body).tags);
      return {ok: true, status: 200, json: async () => ({tags: {...tags, ...(opts.unbestaetigt ? {auftrag: "anders"} : {})}})};
    }
  };
  harness.run(ctx, ["openhands-tags-web.js"]);
  vm.runInContext("this.api = {OH_TAGS_KEYS, OH_TAGS_AUFTRAEGE, OH_TAGS_ROLLEN};", ctx);
  return {ctx, api: ctx.api, agent, cloud};
}

(async () => {
  const {ctx, api} = make();
  // Der Agent nimmt nur Schlüssel aus Kleinbuchstaben und Ziffern; Werte höchstens 256 Zeichen.
  for (const key of api.OH_TAGS_KEYS) assert.match(key, /^[a-z0-9]+$/, "Tag-Schlüssel nicht erlaubt: " + key);
  assert.equal(new Set(api.OH_TAGS_KEYS).size, api.OH_TAGS_KEYS.length);
  for (const value of [...api.OH_TAGS_AUFTRAEGE, ...api.OH_TAGS_ROLLEN]) assert.match(value, /^[a-z0-9-]+$/);

  // Normalisierung: Kleinschreibung, Umlaute ersetzt, Grenze 256, leere und unsichere Werte weg, keine fremden Schlüssel.
  const clean = ctx.ohTagsBuild({auftrag: "Fakten Prüfung", buch: "Über die Größe", release: "1.9.24", extra: "no",
    figur: "sk-secret", rolle: "Bearer geheim", serie: "x".repeat(300), sprache: "https://example.org"});
  assert.equal(clean.auftrag, "fakten-pruefung");
  assert.equal(clean.buch, "ueber-die-groesse");
  assert.equal(clean.release, "1.9.24");
  assert.equal(clean.serie.length, 256);
  assert.equal(clean.extra, undefined, "unbekannter Schlüssel");
  assert.equal(clean.figur, undefined, "Geheimnis im Wert");
  assert.equal(clean.rolle, undefined, "Bearer im Wert");
  assert.equal(clean.sprache, undefined, "Adresse im Wert");
  assert.deepEqual(Object.keys(ctx.ohTagsBuild({auftrag: "", buch: null, serie: undefined})), []);
  assert.deepEqual(Object.keys(ctx.ohTagsBuild()), []);

  // Kontext: feste Kopie vor dem Start, feste Kennwerte statt Prompt oder Figurenname.
  const snap = ctx.ohTagsContext({auftrag: "figurengespraech", rolle: "figur", model: "anthropic/claude-test", figur: "echter-name"});
  assert.equal(snap.buch, "gruene-insel");
  assert.equal(snap.release, "1.9.24");
  assert.equal(snap.webapp, "1.9.24");
  assert.equal(snap.auftrag, "figurengespraech");
  assert.equal(snap.rolle, "figur");
  assert.equal(snap.verbindung, "openhands-anthropic-claude-test");
  assert.equal(snap.sprache, "de");
  assert.equal(snap.figur, undefined, "Figurenname darf kein Tag werden");
  assert.equal(ctx.ohTagsContext({auftrag: "Schreibe Kapitel 3", rolle: "prompt"}).auftrag, undefined, "Prompt ist kein Auftragskennwert");
  assert.equal(ctx.ohTagsContext({figur: "1234"}).figur, "1234");
  assert.equal(ctx.ohTagsContext({figur: "2b1e4c1a-1111-2222-3333-444455556666"}).figur, "2b1e4c1a-1111-2222-3333-444455556666");
  ctx.S.book.branch = "buch/anderes";
  ctx.S.lib = {series: [{id: "reihe-a", volumes: ["buch/anderes"]}]};
  assert.equal(snap.buch, "gruene-insel", "späterer Buchwechsel ändert den Auftrag nicht");
  assert.equal(ctx.ohTagsContext({}).serie, "reihe-a");

  // Erfolgsweg: Cloud-Auflösung, Agent-GET, Agent-PATCH mit Zusammenführung, Agent-GET als Bestätigung.
  const ok = make();
  const result = await ok.ctx.ohTagsApply(ID, {auftrag: "buchanker", webapp: "1.9.24"});
  assert.equal(result.state, "ok");
  assert.equal(ok.cloud.length, 1, "genau eine Cloud-Abfrage");
  assert.equal(ok.cloud[0].path, "/api/v1/app-conversations?ids=" + ID);
  assert.equal(ok.agent.map(x => x.method).join(","), "GET,PATCH,GET");
  assert.equal(ok.agent[0].url, "https://abc123.prod-runtime.all-hands.dev/api/conversations/" + ID);
  assert.equal(ok.agent[1].headers["X-Session-API-Key"], "runtime-credential");
  assert.equal(ok.agent[1].headers.Authorization, undefined, "kein Cloud-Schlüssel am Agenten");
  assert.equal(ok.agent[1].credentials, "omit");
  assert.equal(ok.agent[1].redirect, "error");
  const patched = JSON.parse(ok.agent[1].body);
  assert.equal(patched.tags.fremd, "bleibt", "fremde Tags bleiben erhalten");
  assert.equal(patched.tags.auftrag, "buchanker");
  assert.equal(ok.agent[1].body.includes("runtime-credential"), false, "Sitzungsschlüssel nie im Rumpf");
  assert.equal(ok.ctx.GW_PORTS.openhandsTags.status().state, "ok");

  // Ohne Tag-Werte wird nichts gesendet.
  const none = make();
  assert.equal((await none.ctx.ohTagsApply(ID, {auftrag: "", sprache: ""})).state, "none");
  assert.equal((await none.ctx.ohTagsApply("", {auftrag: "buchanker"})).state, "none");
  assert.equal(none.cloud.length + none.agent.length, 0);

  // Nur der Agent-Ressourcepfad dieser Konversation; alles andere bleibt ohne Aufruf.
  const unsafe = ["http://abc123.prod-runtime.all-hands.dev/api/conversations/" + ID,
    "https://evil.example/api/conversations/" + ID,
    "https://abc123.prod-runtime.all-hands.dev/api/conversations/other",
    "https://key@abc123.prod-runtime.all-hands.dev/api/conversations/" + ID,
    "https://abc123.prod-runtime.all-hands.dev/api/conversations/" + ID + "?weiter=1"];
  for (const url of unsafe){
    const bad = make({url});
    assert.equal((await bad.ctx.ohTagsApply(ID, {auftrag: "buchanker"})).state, "warn", url);
    assert.equal(bad.agent.length, 0, url);
  }

  // Fehler werden zur Warnung: kein zweiter Start, keine Ausgabe von Adresse oder Sitzungsschlüssel.
  for (const opts of [{fail: true}, {unbestaetigt: true}, {cloudFail: true}, {ohneSchluessel: true}]){
    const bad = make(opts);
    const warn = await bad.ctx.ohTagsApply(ID, {auftrag: "buchanker"});
    assert.equal(warn.state, "warn", JSON.stringify(opts));
    assert.match(warn.text, /kein zweites Gespräch/);
    assert.equal(JSON.stringify(warn).includes("runtime-credential"), false);
    assert.equal(bad.cloud.length, 1, "kein zweiter Cloud-Aufruf");
    assert.equal(bad.agent.some(x => x.method === "POST"), false, "kein neuer Start");
    assert.equal(bad.ctx.OH_LAST.warn, warn.text, "Warnung steht für die Oberfläche bereit");
    assert.equal(bad.ctx.GW_PORTS.openhandsTags.status().state, "warn");
  }
  // Jede Startstelle im Programm baut ihre Tags mit demselben Builder und setzt sie über ohWaitStart.
  const startStellen = {"einstellungen-web.js": 2, "buch-anker-web.js": 1, "figuren-chat-web.js": 1};
  for (const [file, n] of Object.entries(startStellen)){
    const src = harness.read(file), post = src.split('ohFetch("/api/v1/app-conversations", {method:"POST"').length - 1;
    assert.equal(post, n, file + ": neue Startstelle ohne Prüfung");
    assert.equal(src.split("ohTagsContext(").length - 1, n, file + ": jede Startstelle braucht denselben Builder");
  }
  const einst = harness.read("einstellungen-web.js");
  assert.match(einst, /ohWaitStart\(started, \{key, sandbox_id, book, kind:"anchor", tags\}\)/);
  assert.match(einst, /ohWaitStart\(started, \{key, book, kind:"start", sandbox_id:anchor && anchor.sandbox_id, tags\}\)/);
  assert.match(einst, /await ohTagsNachStart\(id, tags\);/);
  assert.match(einst, /await ohTagsNachStart\(t.app_conversation_id, p.tags\);/);
  console.log("openhands-tags: Schlüsselvertrag, Normalisierung, fester Kontext, Agent-Merge mit Bestätigung, sichere Adressen und Fehler ohne Zweitstart grün");
})().catch(e => { console.error(e); process.exitCode = 1; });
