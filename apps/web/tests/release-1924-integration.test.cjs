// #1741 (Q464): getrennte Integrationsprüfung für v1.9.24.
// Der Weg der Oberfläche bis zum vorhandenen Ausführer wird mit nachgebildeten HTTP-Antworten geprüft:
// Auswahl und Ausnahmen je Aufgabe, keine Anfrage ohne Schlüssel oder Limit, Geheimnisse nie in Tags,
// Fehlern oder Adressen, Tags nach dem belegten Vertrag, Links zu den Diensten in Übersicht und Liste.
// Keine echten Provider-, Sandbox- oder Cloud-Aufrufe.
// Aufruf: node apps/web/tests/release-1924-integration.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");

const GOOGLE_KEY = "AIza-integration-google-key";
const OPENAI_KEY = "sk-integration-openai-key";
const OH_ID = "abcdef0123456789abcdef0123456789";
const CHAPTERS = [
  {id:"ch-01", title:"Ankunft", sections:[{id:"sec-01", title:"Hafen", path:"chapters/ch-01/sections/sec-01.md", status:"writing"}]}
];

function form(values, checked){
  return {
    values, checked,
    querySelector: sel => {
      const m = /^\[name="([^"]+)"\]$/.exec(sel), k = m && m[1];
      if (!k) return null;
      if (sel.includes(":checked")) return checked.includes(k) ? {checked:true, value:k} : null;
      return {value:values[k] === undefined ? "" : values[k], checked:!!values[k]};
    },
    querySelectorAll: sel => /:checked/.test(sel) ? checked.map(v => ({value:v})) : []
  };
}

/* Aufbau wie in der App: echte Quellen, echte Adapter, echter Laufanschluss; nur HTTP und Git sind nachgebildet. */
function make(over){
  over = over || {};
  const speicher = {"gw.ki.keys": JSON.stringify(over.keys === undefined
    ? {GEMINI_API_KEY:GOOGLE_KEY, OPENAI_API_KEY:OPENAI_KEY} : over.keys),
    "gw.ki.openhands": over.ohKey === undefined ? "oh-runtime-key" : over.ohKey};
  const calls = [], starts = [], dispatched = [], tags = {fremd:"bleibt"}, cloud = [], agent = [];
  const ctx = {
    URL, AbortController, console, setTimeout, clearTimeout, Date,
    S:{owner:"o", repo:"r", book:{branch:"buch/x", title:"Testbuch"}, cfg:over.cfg || {}, readRef:"buch/x", login:"peter"},
    GW_PORTS:{}, store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = String(v); }},
    APP_VERSION:"1.9.24",
    esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    chapters:() => CHAPTERS, allSecs:() => CHAPTERS.flatMap(c => c.sections.map(s => ({c, s}))),
    cached:() => null, front:() => ({}), msOf:t => String(t || ""), chkScopeNumber:() => "",
    show(){}, loadBookData:async () => {}, loadSecFiles:async () => {}, busy(){}, crumbs(){},
    $:() => null, msgBox:() => "", window:{scrollTo(){}, jsyaml:{load:t => JSON.parse(t), dump:v => JSON.stringify(v)}},
    errText:e => String((e && e.message) || e),
    getFile:async () => { throw {message:"ohne Datei"}; }, webResearch:async () => {},
    nowIso:() => "2026-12-22T08:00:00Z", confirm:() => over.confirm !== false,
    document:{addEventListener(){}, getElementById:() => null, querySelectorAll:() => []},
    settingsView:() => {}, librarySettingsView:() => {}, needWrite:() => {}, roleWhy:() => "",
    defaultBranch:async () => "main", changed:() => [], commitDefault:async () => {}, psCheck:() => {},
    OH_LAST:{},
    __start:(art, prompt, opts) => { starts.push({art, prompt, opts}); return "lauf-" + art; },
    __dispatch:(file, ref, inputs) => { dispatched.push({file, ref, inputs}); },
    __ohStart:(text, opts) => { starts.push({art:"openhands", prompt:text, opts}); return "conv-openhands"; }
  };
  ctx.ohStart = ctx.__ohStart;
  ctx.fetch = async (url, o) => {
    calls.push({url:String(url), o:o || {}});
    if (/generativelanguage\.googleapis\.com/.test(url)){
      return {ok:true, status:200, json:async () => ({modelVersion:"gemini-2.0-flash",
        candidates:[{content:{parts:[{text:"Antwort von Google."}]}, finishReason:"STOP"}],
        usageMetadata:{promptTokenCount:12, candidatesTokenCount:4}})};
    }
    if (/api\.openai\.com\/v1\/responses/.test(url)){
      return {ok:true, status:200, json:async () => ({id:"resp-integration", model:"gpt-4o-mini", status:"completed",
        output:[{type:"message", content:[{type:"output_text", text:"Antwort von OpenAI."}]}],
        usage:{input_tokens:9, output_tokens:3}})};
    }
    if (/\/api\/v1\/app-conversations\?ids=/.test(url)){
      cloud.push({url:String(url), o:o || {}});
      return {ok:true, status:200, json:async () => [{id:OH_ID,
        conversation_url:"https://abc123.prod-runtime.all-hands.dev/api/conversations/" + OH_ID,
        session_api_key:"runtime-credential"}]};
    }
    if (/\/api\/conversations\//.test(url)){
      if (o.method === "PATCH") Object.assign(tags, JSON.parse(o.body).tags);
      agent.push({url:String(url), o:o || {}});
      return {ok:true, status:200, json:async () => ({tags:{...tags}})};
    }
    throw new Error("Unerwartete Adresse im Test: " + url);
  };
  harness.run(ctx, ["ki-dienstlinks-web.js", "ki-zugangszeilen-web.js", "ki-uebersicht-web.js",
    "ai/provider-core-web.js", "ai/executor-web.js", "ai/budget-web.js", "ai/google-web.js", "ai/openai-web.js",
    "ai/anthropic-web.js", "ai/lauf-anschluss-web.js", "einstellungen-web.js", "openhands-tags-web.js", "ki-web.js"]);
  vm.runInContext(`this.api = {GW_PORTS, GW_EXECUTORS, SET, KI_WHO, KI_EXCEPTION_ROLES, kiWhoCurrent, kiWhoCard,
    kiExceptionCard, kiResolveRole, kiAccessList, kidlZeile, kidlLinks, kiuTabelle, kizTabelle,
    ohTagsBuild, ohTagsContext, ohTagsApply};`, ctx);
  ctx.api.SET.aiLib = over.aiLib === undefined
    ? {cloud_consent:{granted:true, granted_at:"2026-12-20T10:00:00Z"},
       accesses:{google:{enabled:true, position:1, limit_runs:5, key_name:"GEMINI_API_KEY", model:"gemini-2.0-flash"},
                 openai:{enabled:true, position:2, limit_runs:5, key_name:"OPENAI_API_KEY", model:"gpt-4o-mini"}}}
    : over.aiLib;
  ctx.api.SET.aiLibFor = "o/r";
  ctx.api.SET.aiSeries = {};
  ctx.GW_PORTS.git = {dispatch:async (file, ref, inputs) => ctx.__dispatch(file, ref, inputs),
    listRuns:async () => [], runJobs:async () => [], cancelRun:async () => {}};
  ctx.GW_PORTS.ai = vm.runInContext("aiLaufAnschluss()", ctx);
  return {ctx, api:ctx.api, calls, starts, dispatched, tags, cloud, agent,
    budget:vm.runInContext("({budgetZustand})", ctx)};
}

const GOOGLE_ROW = {id:"google", name:"Google", type:"google", limit_runs:5, model:"gemini-2.0-flash"};
const OPENAI_ROW = {id:"openai", name:"OpenAI", type:"openai", limit_runs:5, model:"gpt-4o-mini"};
const budgetVon = (t, row) => JSON.parse(JSON.stringify(t.budget.budgetZustand(row)));

(async () => {
  /* 1. Auswahl: die vier Dienste stehen zur Wahl, die gespeicherte Wahl bleibt, unbekannte Arten gelten nicht. */
  let t = make({aiLib:{default_provider:"google"}});
  assert.equal(Array.from(t.api.KI_WHO, w => w.id).join(","), "anthropic,openhands,google,openai");
  assert.equal(t.api.kiWhoCurrent(), "google", "die gespeicherte Wahl bleibt");
  t = make({aiLib:{default_provider:"openai", accesses:{anthropic:{enabled:true, boss:true}}}});
  assert.equal(t.api.kiWhoCurrent(), "anthropic", "der Chef im Zugangsregister hat Vorrang");
  t = make({aiLib:{default_provider:"local"}});
  assert.equal(t.api.kiWhoCurrent(), "", "eine Art außerhalb der Wahl gilt nicht als Antwort");
  for (const w of t.api.KI_WHO) assert.equal(t.api.GW_EXECUTORS.has(w.id) || w.id === "openhands", true, w.id + " ohne Ausführer");

  /* 2. Ausnahmen je Aufgabe nennen eine vorhandene Verbindung; ohne Ausnahme bleibt es beim Standard. */
  t = make({aiLib:{default_provider:"openai", roles:{writing:{provider:"google"}}}});
  const ausnahme = t.api.kiResolveRole("writing");
  assert.equal(ausnahme.provider, "google");
  assert.equal(ausnahme.providerOrigin, "library");
  assert.equal(t.api.GW_EXECUTORS.has(ausnahme.provider), true, "die Ausnahme zeigt auf einen vorhandenen Ausführer");
  assert.equal(t.api.kiResolveRole("fact_check").provider, "", "ohne Ausnahme bleibt die Aufgabe beim Standard");
  assert.match(t.api.kiExceptionCard(), /value="google"[^>]* selected/);

  /* 3. Google und OpenAI erreichen ihren vorhandenen Ausführer; die Anfrage trägt den Schlüssel nur im Kopf. */
  t = make();
  let id = await t.api.GW_PORTS.ai.start("Prüfe den Abschnitt.", {art:"chat"});
  assert.match(id, /^goog-/, "Google-Ausführer übernimmt");
  await new Promise(r => setTimeout(r, 20));
  assert.equal(t.calls.length, 1, "genau eine Anfrage");
  assert.match(t.calls[0].url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-2\.0-flash:generateContent$/);
  assert.equal(t.calls[0].o.headers["x-goog-api-key"], GOOGLE_KEY);
  assert.equal(t.calls[0].url.includes(GOOGLE_KEY), false, "kein Schlüssel in der Adresse");
  assert.equal(t.calls[0].o.body.includes(GOOGLE_KEY), false, "kein Schlüssel im Rumpf");
  assert.equal(t.calls[0].o.headers.authorization, undefined);
  assert.equal(budgetVon(t, GOOGLE_ROW).runs, 1, "der Lauf ist im Budget gebucht");

  t = make({aiLib:{default_provider:"openai", cloud_consent:{granted:true},
    accesses:{openai:{enabled:true, position:1, limit_runs:5, key_name:"OPENAI_API_KEY", model:"gpt-4o-mini"}}}});
  id = await t.api.GW_PORTS.ai.start("Prüfe den Abschnitt.", {art:"chat"});
  assert.match(id, /^oai-/, "OpenAI-Ausführer übernimmt");
  await new Promise(r => setTimeout(r, 20));
  assert.equal(t.calls.length, 1);
  assert.equal(t.calls[0].url, "https://api.openai.com/v1/responses");
  assert.equal(t.calls[0].o.headers.authorization, "Bearer " + OPENAI_KEY);
  assert.equal(t.calls[0].url.includes(OPENAI_KEY), false, "kein Schlüssel in der Adresse");
  assert.equal(JSON.stringify(t.calls[0].o.headers).includes("sk-integration"), true, "der Schlüssel steht im Kopf");
  assert.equal(t.calls[0].o.body.includes(OPENAI_KEY), false, "kein Schlüssel im Rumpf");
  assert.equal(budgetVon(t, OPENAI_ROW).runs, 1);

  /* 3b. Derselbe Weg aus dem Formular: der Klick auf „Analysieren“ erreicht den gewählten Dienst. */
  t = make({aiLib:{cloud_consent:{granted:true},
    accesses:{google:{enabled:true, position:1, limit_runs:5, key_name:"GEMINI_API_KEY", model:"gemini-2.0-flash"}}}});
  const ki = vm.runInContext("({kiStartAnalysis})", t.ctx);
  assert.equal(await ki.kiStartAnalysis(form({scope:"2"}, ["language"])), "");
  await new Promise(r => setTimeout(r, 20));
  assert.equal(t.calls.length, 1, "der Formulareinstieg startet genau einen Lauf");
  assert.match(t.calls[0].url, /generativelanguage\.googleapis\.com/, "Google aus dem Formular");
  assert.equal(vm.runInContext("KI.runs[0].kind", t.ctx), "language");

  /* 3c. Ohne Zustimmung geht nichts hinaus – auch nicht über Google oder OpenAI. */
  for (const art of ["google", "openai"]){
    const keyName = art === "google" ? "GEMINI_API_KEY" : "OPENAI_API_KEY";
    const aiLib = {cloud_consent:{granted:false, revoked_at:"2026-12-21T10:00:00Z"},
      accesses:{[art]:{enabled:true, position:1, limit_runs:5, key_name:keyName}}};
    t = make({aiLib});
    let gesperrt = null;
    try { await t.api.GW_PORTS.ai.start("Prüfe den Abschnitt.", {art:"chat"}); }
    catch (e) { gesperrt = e; }
    assert.ok(gesperrt, art + ": ohne Zustimmung kein Lauf");
    assert.match(gesperrt.message, /Ohne Zustimmung startet nichts/);
    assert.equal(t.calls.length, 0, art + ": keine Anfrage");
    assert.equal(budgetVon(t, art === "google" ? GOOGLE_ROW : OPENAI_ROW).reserviert, 0, art + ": keine Reservierung");
  }

  /* 4. Ohne Schlüssel oder Limit geht keine Anfrage hinaus und nichts wird gebucht. */
  t = make({keys:{}, aiLib:{cloud_consent:{granted:true},
    accesses:{google:{enabled:true, position:1, limit_runs:5, key_name:"GEMINI_API_KEY"}}}});
  let fehler = null;
  try { await t.api.GW_PORTS.ai.start("Prüfe den Abschnitt.", {art:"chat"}); }
  catch (e) { fehler = e; }
  assert.ok(fehler, "ohne Schlüssel kein Lauf");
  // Der Laufanschluss nennt die Position; die fehlende Fähigkeit selbst bleibt allgemein (Befund im Issue).
  assert.match(fehler.message, /Kein Lauf gestartet/);
  assert.match(fehler.message, /Position 1 \(Google\)/);
  assert.equal(t.calls.length, 0, "keine Anfrage");
  assert.equal(t.starts.length, 0);
  assert.equal(budgetVon(t, GOOGLE_ROW).reserviert, 0, "keine Reservierung");

  t = make({aiLib:{cloud_consent:{granted:true},
    accesses:{google:{enabled:true, position:1, key_name:"GEMINI_API_KEY"}}}});
  fehler = null;
  try { await t.api.GW_PORTS.ai.start("Prüfe den Abschnitt.", {art:"chat"}); }
  catch (e) { fehler = e; }
  assert.ok(fehler, "ohne Limit kein Lauf");
  assert.match(fehler.message, /Ohne Limit kein Lauf/);
  assert.equal(t.calls.length, 0, "keine Anfrage");
  assert.equal(budgetVon(t, GOOGLE_ROW).runs, 0);

  /* 5. Geheimnisse bleiben aus Tags und Fehlermeldungen. */
  t = make();
  const sauber = t.api.ohTagsBuild({auftrag:"buchanker", buch:"Gruene Insel", figur:OPENAI_KEY,
    verbindung:"openai " + OPENAI_KEY, serie:"Bearer " + GOOGLE_KEY, sprache:"https://example.org"});
  assert.equal(sauber.figur, undefined, "Schlüsselform wird verworfen");
  assert.equal(sauber.verbindung, undefined, "Schlüssel im Wert wird verworfen");
  assert.equal(sauber.serie, undefined, "Bearer wird verworfen");
  assert.equal(sauber.sprache, undefined, "Adresse wird verworfen");
  assert.equal(sauber.auftrag, "buchanker");
  assert.equal(sauber.buch, "gruene-insel");
  const ctxText = JSON.stringify(t.api.ohTagsContext({auftrag:"figurengespraech", rolle:"figur", model:"gemini-2.0-flash"}));
  assert.equal(ctxText.includes(GOOGLE_KEY) || ctxText.includes(OPENAI_KEY), false, "kein Schlüssel im Kontext");
  const warn = await t.ctx.ohTagsApply(OH_ID, {auftrag:"buchanker", verbindung:OPENAI_KEY});
  assert.equal(warn.state, "ok");
  assert.equal(JSON.stringify(warn).includes(OPENAI_KEY), false, "kein Schlüssel im Status");
  assert.equal(t.agent[1].o.body.includes(OPENAI_KEY), false, "kein Schlüssel im Tag-Rumpf");
  assert.equal(t.agent[1].o.headers["X-Session-API-Key"], "runtime-credential", "nur der Sitzungsschlüssel am Agenten");
  const vorher = t.cloud.length + t.agent.length;
  const leer = await t.ctx.ohTagsApply(OH_ID, {auftrag:"", sprache:""});
  assert.equal(leer.state, "none", "leere Werte werden weggelassen");
  assert.equal(t.cloud.length + t.agent.length, vorher, "ohne Tag-Werte kein Aufruf");
  const googleFehler = t.ctx.gwGoogleError(401, {error:{message:"API key not valid. " + GOOGLE_KEY}}, {key:GOOGLE_KEY});
  assert.equal(JSON.stringify(googleFehler).includes(GOOGLE_KEY), false, "der Anbietertext wird entschärft");
  assert.match(googleFehler.message, /Schlüssel abgelehnt/);

  /* 6. Links zu den Diensten stehen je Art in der Übersicht und in der Verbindungsliste. */
  const arten = ["openhands", "anthropic", "google", "openai"];
  for (const art of arten){
    const row = {id:art, name:art, type:art, enabled:true, key_name:"X", model:"m"};
    const html = t.api.kiuTabelle({rows:[row]});
    const anzahl = art === "openhands" ? 5 : 4;
    assert.equal((html.match(/target="_blank"/g) || []).length, anzahl, art + ": Links in der Übersicht");
    assert.equal((html.match(/rel="noopener noreferrer"/g) || []).length, anzahl, art + ": rel gesetzt");
    assert.equal(/href="javascript:/i.test(html), false, art + ": keine Skriptadresse");
    for (const l of t.api.kidlLinks(art)) assert.match(l.url, /^https:\/\//, art + ": nur https");
    const liste = t.api.kizTabelle({level:"library", defs:[row], eigen:{}, prefix:"ki-access", models:{}, status:""});
    assert.match(liste, /target="_blank"/, art + ": Links in der Verbindungsliste");
  }
  const eigenRow = {id:"compat", name:"Eigener", type:"openai_compatible", enabled:true, base_url:"http://127.0.0.1:11434"};
  assert.equal(t.api.kidlLinks("openai_compatible", {base_url:eigenRow.base_url}).length, 0, "http wird nicht verlinkt");
  assert.match(t.api.kidlZeile("openai_compatible", {base_url:eigenRow.base_url}), /nur verlinkt, wenn sie mit https beginnt/);
  assert.match(t.api.kidlZeile("openai_compatible", {base_url:"https://llm.example.org"}), /Eigene Adresse/);

  console.log("release-1924-integration: Auswahl, Ausnahmen, Google/OpenAI bis zum Ausführer, Schutz ohne Schlüssel und Limit, Tags ohne Geheimnisse und Dienstlinks grün");
})().catch(e => { console.error(e && (e.stack || e.message || e)); process.exitCode = 1; });
