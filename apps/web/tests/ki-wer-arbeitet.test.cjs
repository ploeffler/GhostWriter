// Reiter „KI“: „Wer arbeitet für mich?“, Ausnahmen je Aufgabe, Kosten (#1582, Q416).
// Aufruf: node apps/web/tests/ki-wer-arbeitet.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const KEY = "sk-ant-geheim-1234567890";

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), commits = [];
  let aiYml = o.aiYml || {ai:{}};
  const ctx = {
    S: o.S || {}, store: {get: k => (mem.has(k) ? mem.get(k) : null), set: (k, v) => mem.set(k, String(v))},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), $: id => (o.elements || {})[id] || null,
    document: {addEventListener(){}, getElementById: () => null}, window: {scrollTo(){}, jsyaml: {load: t => JSON.parse(t), dump: v => JSON.stringify(v)}},
    navigator: {}, GW_PORTS: {}, console, URL, confirm: () => o.confirm !== false,
    settingsView: () => {}, librarySettingsView: () => {}, needWrite: () => {}, roleWhy: () => "",
    defaultBranch: async () => "main",
    getFile: async path => ({text: path === "ai.yml" ? JSON.stringify(aiYml) : JSON.stringify(o.schema || {})}),
    changed: (next, prev) => (JSON.stringify(next) === JSON.stringify(prev) ? [] : [{path:Object.keys(next)[0], text:next[Object.keys(next)[0]]}]),
    commitDefault: async (diff, msg, action) => { commits.push({diff, msg, action}); },
    psCheck: (sc, v, path, out) => {},
    fetch: async () => ({ok:true, status:200, json: async () => ({data:[]})})
  };
  harness.settings(ctx, "kiWhoCard, kiWhoCurrent, kiWhoState, kiWhoSave, kiExceptionCard, kiExceptionSave, kiExceptionOwn, kiCostCard, kiDetail, kiAdvanced, kiBody, kiProvider, kiAccessList, kiLibAi, KI_WHO, KI_EXCEPTION_ROLES, SET, S, GW_ANTHROPIC_KEY, kidlZeile", ["ki-dienstlinks-web.js"], ["kontingent-web.js"]);
  ctx.settingsView = () => {};
  ctx.api.SET.aiLib = o.aiLib || {};
  ctx.api.SET.assistant = o.assistant;
  ctx.setAiYml = v => { aiYml = v; };
  return {ctx, api: ctx.api, mem, commits};
}

(async () => {
  // 1. Vier Dienste zur Wahl, alle vier wählbar (Google und OpenAI seit B1/B2, #1712/#1713)
  let t = make();
  let html = t.api.kiWhoCard();
  assert.match(html, /<b>Wer arbeitet für mich\?<\/b>/);
  for (const n of ["Claude (Anthropic)", "OpenHands", "Google", "OpenAI"]) assert.match(html, new RegExp(n.replace(/[()]/g, "\\$&")));
  assert.match(html, /value="anthropic" data-act="set-ki-who"/);
  assert.match(html, /value="google" data-act="set-ki-who"/);
  assert.match(html, /value="openai" data-act="set-ki-who"/);
  assert.equal(html.includes("kommt noch"), false, "kein Dienst ist mehr angekündigt");
  assert.equal(/disabled/.test(html), false, "keine Wahl ist ausgegraut");
  assert.match(html, /Gilt für die Bibliothek: <b>noch nicht gewählt<\/b>/);
  /* Jeder Dienst führt zu Startseite, Schlüssel, Bedingungen und Datenschutz; OpenHands zusätzlich zu Kosten (#1747). */
  const dienstLinks = {
    "app.all-hands.dev/settings/api-keys": "OpenHands-Schlüssel",
    "www.openhands.dev/pricing": "OpenHands-Kosten",
    "www.openhands.dev/tos": "OpenHands-Bedingungen",
    "platform.claude.com/keys/api-keys": "Claude-Schlüssel",
    "www.anthropic.com/legal/privacy": "Anthropic-Datenschutz",
    "aistudio.google.com/app/apikey": "Google-Schlüssel",
    "ai.google.dev/gemini-api/terms": "Google-Bedingungen",
    "platform.openai.com/api-keys": "OpenAI-Schlüssel",
    "openai.com/policies/privacy-policy": "OpenAI-Datenschutz"
  };
  for (const [url, name] of Object.entries(dienstLinks)) assert.ok(html.includes(url), name + " fehlt");
  assert.equal((html.match(/target="_blank"/g) || []).length, 17, "vier Dienste, OpenHands mit Kosten");
  assert.equal((html.match(/rel="noopener noreferrer"/g) || []).length, 17);
  assert.equal(/href="javascript:/i.test(html), false, "keine Skriptadresse");
  assert.equal(/href="http:\/\//i.test(html), false, "nur https");
  assert.match(html, /nur in diesem Browser|in diesem Browser gespeichert|noch kein Schlüssel in diesem Browser/);

  // 2. Gewählt ist der Chef aus dem Zugangsregister, sonst der Standard der Bibliothek
  t = make({aiLib:{default_provider:"anthropic", accesses:{anthropic:{enabled:true, boss:true}}}});
  assert.equal(t.api.kiWhoCurrent(), "anthropic");
  assert.match(t.api.kiWhoCard(), /value="anthropic" data-act="set-ki-who" checked/);
  t = make({aiLib:{default_provider:"openhands"}});
  assert.equal(t.api.kiWhoCurrent(), "openhands");
  t = make({aiLib:{default_provider:"local"}});
  assert.equal(t.api.kiWhoCurrent(), "", "ein Dienst außerhalb der Wahl gilt nicht als Antwort");

  // 3. Fehlt der Schlüssel auf diesem Gerät, sagt die Karte das und führt zu „Modelle und Zugänge“
  t = make({aiLib:{default_provider:"anthropic", accesses:{anthropic:{enabled:true, boss:true}}}});
  html = t.api.kiWhoCard();
  assert.match(html, /noch kein Schlüssel in diesem Browser/);
  assert.match(html, /weicht auf einen hier eingerichteten Dienst aus/);
  assert.match(html, /data-act="set-tab" data-tab="zugang"/);
  t.ctx.gwAnthropicKeyWrite(KEY);
  assert.match(t.api.kiWhoCard(), /Schlüssel in diesem Browser gespeichert/);
  assert.equal(t.api.kiWhoCard().includes(KEY), false, "der Schlüssel steht nie im HTML");

  // 4. Speichern: Chef und Standard wandern nach ai.yml; die Wahl wirkt auf den Auftrag
  t = make({aiLib:{default_provider:"openhands", accesses:{openhands:{enabled:true, boss:true}, anthropic:{enabled:false}}}});
  t.ctx.setAiYml({ai:{default_provider:"openhands", default_model:"deepseek-v4.1-flash",
    accesses:{openhands:{enabled:true, boss:true}, anthropic:{enabled:false}}}});
  await t.api.kiWhoSave("anthropic");
  assert.equal(t.commits.length, 1);
  assert.match(t.commits[0].msg, /Standard für KI-Aufträge geändert: Claude \(Anthropic\)/);
  assert.equal(t.commits[0].action, "project.providers.update");
  const written = JSON.parse(t.commits[0].diff[0].text).ai;
  assert.equal(written.default_provider, "anthropic");
  assert.equal(written.accesses.anthropic.boss, true);
  assert.equal(written.accesses.anthropic.enabled, true);
  assert.equal(written.accesses.openhands.boss, undefined, "genau ein Chef");
  assert.match(written.default_model, /claude/i, "das Modell des Zugangs wird Standard");
  assert.equal(t.api.kiWhoCurrent(), "anthropic", "nach dem Speichern gilt die Wahl");
  assert.equal(t.api.kiProvider().provider, "anthropic", "die Auswahl wirkt auf den Auftrag");
  assert.equal(JSON.stringify(written).includes(KEY), false, "kein Schlüsselwert in ai.yml");

  // 5. Google und OpenAI lassen sich wählen; Unbekanntes wird abgelehnt, ohne Freigabe wird nichts geschrieben
  t = make();
  await assert.rejects(() => t.api.kiWhoSave("unbekannt"), e => /Unbekannter Dienst/.test(e.message));
  assert.equal(t.commits.length, 0);
  t = make();
  t.ctx.setAiYml({ai:{default_provider:"anthropic", accesses:{anthropic:{enabled:true, boss:true}}}});
  await t.api.kiWhoSave("google");
  assert.equal(t.commits.length, 1, "Google ist wählbar");
  assert.equal(JSON.parse(t.commits[0].diff[0].text).ai.default_provider, "google");
  assert.equal(t.api.kiProvider().provider, "google", "die Wahl wirkt auf den Auftrag");
  t = make();
  t.ctx.setAiYml({ai:{default_provider:"anthropic", accesses:{anthropic:{enabled:true, boss:true}}}});
  await t.api.kiWhoSave("openai");
  assert.equal(JSON.parse(t.commits[0].diff[0].text).ai.default_provider, "openai");
  assert.equal(t.api.kiProvider().provider, "openai");
  // Der sichtbare Klickweg erhält vorhandene Verbindungen und sortiert nur den gewählten Standard nach vorn.
  const openaiWritten = JSON.parse(t.commits[0].diff[0].text).ai;
  assert.equal(openaiWritten.accesses.openai.position, 1);
  assert.equal(openaiWritten.accesses.anthropic.enabled, true);
  assert.equal(openaiWritten.accesses.anthropic.boss, undefined);
  assert.equal(openaiWritten.accesses.anthropic.position > 1, true);
  t = make();
  t.ctx.roleWhy = () => "Keine Berechtigung für diese Änderung.";
  await assert.rejects(() => t.api.kiWhoSave("google"), e => /Keine Berechtigung/.test(e.message));
  assert.equal(t.commits.length, 0, "ohne Schreibberechtigung bleibt die bisherige Wahl bestehen");
  t = make({confirm:false});
  await t.api.kiWhoSave("openhands");
  assert.equal(t.commits.length, 0, "ohne Freigabefrage kein Commit");

  // 6. Ausnahmen je Aufgabe: gespeichert wird nur die Abweichung, „wie Standard“ räumt auf
  const elements = {research:null, writing:{value:"anthropic"}, revision:{value:""}, fact_check:{value:""}, queue_processing:{value:"openhands"}};
  t = make({aiLib:{default_provider:"anthropic", roles:{research:{provider:"google"}}}, elements:Object.fromEntries(Object.entries(elements).map(([k, v]) => ["ki-ex-" + k, v]))});
  assert.equal(t.api.kiExceptionOwn("research"), "google");
  assert.match(t.api.kiExceptionCard(), /Ausnahmen \(1\)/);
  await t.api.kiExceptionSave();
  const roles = JSON.parse(t.commits[0].diff[0].text).ai.roles;
  assert.deepEqual(roles, {writing:{provider:"anthropic"}, queue_processing:{provider:"openhands"}}, "nur Ausnahmen stehen in ai.yml");
  assert.match(t.commits[0].msg, /Ausnahmen je Aufgabe geändert/);

  // Die gleiche Wahl bleibt auch als Ausnahme erreichbar, ohne die übrigen Rollen zu überschreiben.
  t = make({aiLib:{default_provider:"anthropic"}, elements:{
    "ki-ex-research":{value:"google"}, "ki-ex-writing":{value:"openai"}
  }});
  const exceptionsHtml = t.api.kiExceptionCard();
  assert.match(exceptionsHtml, /<option value="google">Google<\/option>/);
  assert.match(exceptionsHtml, /<option value="openai">OpenAI<\/option>/);
  await t.api.kiExceptionSave();
  assert.deepEqual(JSON.parse(t.commits[0].diff[0].text).ai.roles,
    {research:{provider:"google"}, writing:{provider:"openai"}});

  // ai.yml → echte Verbindungsliste → Budget: vorhandene Limits dürfen beim Wählen nicht verschwinden.
  for (const id of ["google", "openai"]){
    const configured = {default_provider:"anthropic", accesses:{
      anthropic:{enabled:false, limit_runs:7, limit_eur:2.5},
      [id]:{enabled:true, position:2, limit_runs:1, limit_eur:0.25}
    }};
    t = make({aiLib:configured, aiYml:{ai:configured}});
    await t.api.kiWhoSave(id);
    const savedConfig = JSON.parse(t.commits[0].diff[0].text).ai;
    assert.equal(savedConfig.accesses[id].limit_runs, 1, "Auswahl erhält das gespeicherte Lauf-Limit");
    assert.equal(savedConfig.accesses[id].limit_eur, 0.25, "Auswahl erhält das gespeicherte Kosten-Limit");
    const row = t.api.kiAccessList().find(c => c.id === id);
    assert.equal(row.limit_runs, 1, "die wirksame Liste reicht das Lauf-Limit an den Anschluss weiter");
    assert.equal(row.limit_eur, 0.25);
    const old = t.api.kiAccessList().find(c => c.id === "anthropic");
    assert.equal(old.limit_runs, 7, "auch die andere Verbindung behält ihre Limits");
    assert.equal(old.limit_eur, 2.5);
    harness.run(t.ctx, ["ai/budget-web.js"]);
    let starts = 0;
    const opts = {jetzt:"2026-12-22T10:00:00", start:async c => { starts++; return {id:"mock-" + c.id}; }};
    const run = await t.ctx.budgetLauf(t.api.kiAccessList().filter(c => c.enabled), opts);
    assert.equal(run.id, "mock-" + id, "die gewählte begrenzte Verbindung startet tatsächlich");
    assert.equal(starts, 1);
    await assert.rejects(t.ctx.budgetLauf([row], opts), e => /Limit erreicht/.test(e.message));
    assert.equal(starts, 1, "das konfigurierte Limit wird nach dem ersten Lauf weiter durchgesetzt");
  }
  // Zusätzliche OpenAI-kompatible Verbindungen folgen demselben Projektionsweg.
  t = make({aiLib:{accesses:{"compat-2":{type:"openai_compatible", enabled:true, limit_runs:3, limit_eur:1.75}}}});
  const compatible = t.api.kiAccessList().find(c => c.id === "compat-2");
  assert.equal(compatible.limit_runs, 3);
  assert.equal(compatible.limit_eur, 1.75);
  // Fehlende oder null Limits werden niemals durch eine großzügige Vorgabe ersetzt.
  t = make({aiLib:{accesses:{google:{enabled:true, limit_runs:null, limit_eur:null}}}});
  harness.run(t.ctx, ["ai/budget-web.js"]);
  const missingLimit = t.api.kiAccessList().find(c => c.id === "google");
  assert.equal(missingLimit.limit_runs, null);
  assert.equal(missingLimit.limit_eur, null);
  assert.throws(() => t.ctx.budgetReservieren(missingLimit), e => /Ohne Limit kein Lauf/.test(e.message));

  // 7. Wortwahl: Fachwörter nur in der Darstellung „erweitert“; einfache Wörter gelten sonst
  t = make({aiLib:{default_provider:"openhands"}});
  assert.equal(t.api.kiDetail(), "uebersichtlich");
  let body = t.api.kiBody();
  assert.match(body, /Wer arbeitet für mich\?/);
  assert.match(body, /Ausnahmen je Aufgabe/);
  assert.match(body, /Kosten/);
  assert.equal(body.includes("Ausführender Dienst"), false, "Executor-Wort erst in „erweitert“");
  assert.equal(body.includes("KI-Konfiguration"), false, "Herkunftstabelle erst in „erweitert“");
  t = make({aiLib:{default_provider:"openhands"}, assistant:{display:"erweitert"}});
  assert.equal(t.api.kiDetail(), "erweitert");
  assert.equal(t.api.kiAdvanced(), true);
  body = t.api.kiBody();
  assert.match(body, /Ausführender Dienst/);
  assert.match(body, /KI-Konfiguration/);
  assert.equal(t.api.kiBody().includes(KEY), false);

  // 8. Kostenzeile nennt ehrlich, dass noch nicht gemessen wird; mit Buch steht der Weg zur KI-Erlaubnis
  t = make({S:{book:{branch:"buch/a"}}});
  const cost = t.api.kiCostCard();
  assert.match(cost, /Heute etwa/);
  assert.match(cost, /diesen Monat etwa/);
  assert.match(cost, /noch keine Messung/);
  assert.match(t.api.kiWhoCard(), /data-act="ps-open-consent"/, "KI-Erlaubnis des Buchs (#1238) ist verlinkt");

  console.log("ki-wer-arbeitet: alle Prüfungen bestanden");
})();
