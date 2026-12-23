// KI-Gruppe in den Einstellungen (#1112, Q199): Modell, lokaler Server, Anbieter, Schlüssel im Browser.
// Aufruf: node apps/web/tests/ki-gruppe.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const KEY = "sk-test-geheim-123456";
function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), calls = [];
  const ctx = {
    S: o.S || {}, store: {get: k => (mem.has(k) ? mem.get(k) : null), set: (k, v) => mem.set(k, String(v))},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), $: () => null,
    document: {addEventListener(){}, getElementById: id => (o.elements || {})[id] || null}, window: {scrollTo(){}}, settingsView: () => {}, librarySettingsView: () => {},
    GW_PORTS: {}, console, confirm: () => (o.confirm !== false), fetch: o.fetch || (async () => ({status:200, ok:true, json: async () => ({data:[]})}))
  };
  harness.settings(ctx, "kiKeys, kiKeySet, kiKeyWrite, kiServer, kiStatus, kiBody, kiServerAltCard, kiZugangBody, kiModelsCard, kiKeysBlock, kiProvider, kiProviderIds, kiTest, kiTestServer, kiSaveProvider, kiSaveLibrary, kiLibAi, kiLibServer, kiOriginText, kiLibraryProviderCard, kiExecutorCard, kiExecutors, kiLegacyHint, kiModelProviderIds, kiAccessList, kiAccessCard, kiKeyNamesCard, kiAccessStatus, kiSaveAccesses, kiFetchAccessModels, kiAccessMsgEl, kiOhProfileModels, KI_ACCESS_DEFS, librarySettingsView, librarySettingsButton, GW_PORTS, ohQuotaLoad, ohQuotaText, ohQuotaBlocked, KI_PROVIDERS, SET_TABS, SET, S", null, ["kontingent-web.js"]);
  return {ctx, api: ctx.api, mem, calls};
}
(async () => {
  // Vorgaben: kein Schlüssel, Standardadresse für den lokalen Server
  let {api, mem} = make();
  assert.equal(api.kiKeySet("anthropic"), false);
  assert.deepEqual({url:api.kiServer().url, model:api.kiServer().model}, {url:"http://127.0.0.1:3000/api", model:""}, "Open WebUI bedient die Schnittstelle unter /api (#1378)");
  assert.equal(api.kiStatus().state, "none");

  // #1815: Ein Altbuch mit „chat“ verdeckt die gewählte Verbindung nicht; die Kopfzeile nennt OpenHands
  ({api, mem} = make({store:{"gw.ki.openhands":"oh-test-key"}, S:{book:{branch:"buch/a"}, cfg:{ai_providers:{default:{provider:"chat", model:"qwen3"}}}}}));
  api.SET.aiLib = {default_provider:"openhands", default_model:"deepseek", accesses:{openhands:{enabled:true, position:1}}};
  assert.equal(api.kiStatus().state, "ok", "OpenHands mit Schlüssel ist bereit");
  assert.match(api.kiStatus().text, /^OpenHands/, "die gewählte Verbindung steht in der Kopfzeile");
  assert.match(api.kiStatus().text, /Bibliothek/, "die Herkunft ist genannt");

  // Schlüssel speichern, ersetzen, löschen – liegt nur im Speicher des Browsers
  api.kiKeyWrite("anthropic", KEY);
  assert.equal(api.kiKeySet("anthropic"), true);
  assert.equal(JSON.parse(mem.get("gw.ki.keys")).ANTHROPIC_API_KEY, KEY, "ein Feld schreibt den KEY_NAME der Verbindung (#1868)");
  assert.equal(JSON.parse(mem.get("gw.ki.keys")).anthropic, undefined, "kein zweiter Kurzname");
  api.kiKeyWrite("anthropic", "");
  assert.equal(api.kiKeySet("anthropic"), false);
  assert.equal(JSON.parse(mem.get("gw.ki.keys")).ANTHROPIC_API_KEY, undefined);

  // Ohne Buch und ohne Bibliotheks-Standard: Status zeigt die Schlüssel, die Gruppe den Bibliotheks-Abschnitt (#1125)
  ({api} = make({store:{"gw.ki.keys":JSON.stringify({google:KEY})}}));
  assert.equal(api.kiStatus().state, "ok");
  assert.match(api.kiStatus().text, /1 Schlüssel/);
  const ohne = api.kiBody();
  assert.doesNotMatch(ohne, /Modell auf diesem Gerät/, "das Gerätemodell steht in der Gruppe Dieses Gerät");
  assert.doesNotMatch(ohne, /id="ki-key-anthropic"/, "Anbieter-Schlüssel stehen in den Bibliothek-Einstellungen");
  assert.doesNotMatch(ohne, /data-act="set-ki-key-save"/, "kein Schlüsselformular auf der App-Seite");
  assert.match(api.kiModelsCard(), /Modell auf diesem Gerät/);
  assert.match(api.kiKeysBlock(), /Schlüssel im Browser/);
  assert.doesNotMatch(ohne, /OpenAI-kompatible Schnittstelle/, "der eigene Server steht bei den Verbindungen der Bibliothek");
  assert.match(ohne, /KI-Verbindungen \(Bibliothek\)/, "ohne Buch verweist die Seite auf die Bibliothek-Einstellungen (#1125)");
  assert.match(ohne, /data-act="library-settings-open"/);
  assert.equal(ohne.includes("data-act=\"set-ki-prov-save\""), false, "das Bibliotheksformular steht nicht mehr in den allgemeinen Einstellungen");
  assert.equal(ohne.includes(KEY), false, "gespeicherter Schlüssel darf nie im HTML stehen");
  let libCard = api.kiLibraryProviderCard();
  assert.match(libCard, /data-act="set-ki-prov-save"/);
  assert.match(libCard, /<option value="openhands">OpenHands<\/option>/, "OpenHands ist ein KI-Zugang (#1322a)");
  assert.equal(/<b>Ausführender Dienst<\/b>/.test(libCard), false, "der Ausführer steht nur in der Darstellung „erweitert“ (#1708)");
  api.SET.assistant = {display:"erweitert"};
  const libCardErw = api.kiLibraryProviderCard();
  assert.match(libCardErw, /<b>Ausführender Dienst<\/b>/, "in der Darstellung „erweitert“ steht der Ausführer");
  assert.match(libCardErw, /OpenHands Cloud/);
  assert.match(libCardErw, /OpenAI-kompatibler Server/);
  assert.match(libCardErw, /Modell im Browser/);
  api.SET.assistant = {};
  assert.match(libCard, /<b>KI-Verbindung \(Bibliothek\)<\/b>/);
  assert.match(libCard, /Schlüssel im Browser/);
  assert.match(libCard, /data-ki-key-field="claude"/, "Claude hat ein eigenes Feld; die Tabelle verweist darauf (#1868)");
  ({api} = make({store:{"gw.ki.openhands":KEY}}));
  api.SET.aiLib = {default_provider:"openhands", default_model:"deepseek-v4.1-flash"};
  assert.equal(api.kiStatus().state, "ok");
  assert.match(api.kiStatus().text, /OpenHands · deepseek-v4\.1-flash/);
  const legacyCard = api.kiLibraryProviderCard();
  assert.match(legacyCard, /<option value="openhands" selected>OpenHands<\/option>/, "OpenHands ist ein gültiger Zugang (#1322a)");
  assert.equal(legacyCard.includes("Kein Modellanbieter"), false, "OpenHands erzeugt keinen Altlast-Hinweis mehr");
  api.SET.aiLib = {default_provider:"anthropic", default_model:"native"};
  assert.match(api.kiLegacyHint(), /ai\.yml: Modell „native“/, "auch der Modellname native wird benannt");
  api.SET.aiLib = {default_provider:"anthropic", default_model:"claude-x"};
  assert.equal(api.kiLegacyHint(), "", "gültige Paare erzeugen keinen Hinweis");
  // Executor-Zustände kommen aus den vorhandenen Angaben, ohne neue Speicherfelder
  ({api} = make({store:{"gw.ki.openhands":KEY}}));
  /* Eigene Server kommen seit #1815 aus den Verbindungen der Bibliothek (gw.ki.server ist Altbestand). */
  api.SET.aiLib = {default_provider:"local", accesses:{local:{enabled:true, position:1, base_url:"http://127.0.0.1:1234"}}};
  const ex = api.kiExecutors();
  assert.equal(JSON.stringify(ex.map(e => e.id)), JSON.stringify(["openhands", "server", "browser"]));
  assert.equal(ex.find(e => e.id === "openhands").ready, true);
  assert.equal(ex.find(e => e.id === "server").ready, true);
  assert.equal(ex.find(e => e.id === "server").note, "http://127.0.0.1:1234");
  assert.equal(ex.find(e => e.id === "browser").ready, false);
  // Eigene Seite für Bibliothek-Einstellungen: Route und Inhalt
  const appEl = {innerHTML:""}, view = make({S:{cfg:{ai_providers:{}}}});
  view.ctx.$ = id => id === "app" ? appEl : null;
  view.ctx.kiReadYaml = async () => ({ai:{default_provider:"openhands", default_model:"deepseek-v4.1-flash"}});
  view.ctx.msgBox = () => "";
  view.ctx.crumbs = () => {};
  view.ctx.busy = () => {};
  await view.api.librarySettingsView();
  assert.match(appEl.innerHTML, /Bibliothek-Einstellungen/);
  assert.match(appEl.innerHTML, /openhands/);
  assert.equal(typeof view.api.GW_PORTS.views["library-settings"], "function");
  // Bücherregal bekommt einen eigenen Einstellungen-Knopf im Kopf des Rahmens (#1385)
  const inserted = [], btnEl = {style:{}, innerHTML:"", attrs:{}, setAttribute(k, v){ this.attrs[k] = v; }};
  const dataBtn = {id:"gw-data"}, head = {querySelector: sel => sel === "#gw-data" ? dataBtn : null,
    insertBefore: (el, ref) => { assert.equal(ref, dataBtn, "der Knopf steht vor Daten"); inserted.push(el); }};
  const frame = {querySelector: sel => sel === "[data-gw-head]" ? head : null};
  view.ctx.document.createElement = () => btnEl;
  view.api.librarySettingsButton({querySelector: sel => sel === "#gw-regal" ? frame : null});
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0], btnEl);
  assert.equal(btnEl.attrs["data-act"], "library-settings-open");
  assert.equal(btnEl.attrs["aria-label"], "Bibliothek-Einstellungen");
  assert.match(btnEl.className, /gw-regal-btn gw-regal-settings/);
  assert.match(btnEl.innerHTML, /ti-settings/);

  // Bibliotheks-Standard aus ai.yml: Herkunft „aus Bibliothek“, Buch überschreibt ihn
  ({api} = make({S:{cfg:{ai_providers:{}}}, store:{"gw.ki.keys":JSON.stringify({anthropic:KEY})}}));
  api.SET.aiLib = {default_provider:"anthropic", default_model:"claude-bib", local_server:{url:"http://127.0.0.1:1234", model:"qwen"}};
  assert.deepEqual({p:api.kiProvider().provider, m:api.kiProvider().model, o:api.kiProvider().origin}, {p:"anthropic", m:"claude-bib", o:"library"});
  assert.match(api.kiStatus().text, /anthropic · claude-bib \(Bibliothek\)/);
  assert.match(api.kiLibraryProviderCard(), /value="claude-bib"/);
  assert.match(api.kiLibraryProviderCard(), /value="http:\/\/127\.0\.0\.1:1234"/, "lokaler Server der Bibliothek ist vorbelegt");
  assert.equal(api.kiOriginText("library"), "aus Bibliothek");
  api.S.cfg = {ai_providers:{default:{provider:"google", model:"gemini-buch"}}};
  api.S.book = {branch:"buch/a"};
  assert.deepEqual({p:api.kiProvider().provider, m:api.kiProvider().model, o:api.kiProvider().origin}, {p:"google", m:"gemini-buch", o:"book"});
  assert.match(api.kiBody(), /data-act="ps-open-provider"/, "der Weg zum Buchwert steht in den Bucheinstellungen (#1382)");
  // #1427: Die Bibliothekskarte zeigt den Wert der Bibliothek, nicht den des Buchs; der geltende Wert steht als Hinweis daneben
  const overridden = api.kiLibraryProviderCard();
  assert.match(overridden, /<option value="anthropic" selected>/, "Feld zeigt den Bibliothekswert");
  assert.equal(/<option value="google" selected>/.test(overridden), false, "nicht den Buchwert");
  assert.match(overridden, /id="ki-model"[^>]*value="claude-bib"/, "Modell der Bibliothek");
  assert.match(overridden, /Gilt derzeit: Google \(Gemini\) · gemini-buch, aus Buch/, "geltender Wert als Hinweis");
  // #1428: Mit geholter Modellliste erscheint eine Auswahl, der Bibliothekswert ist vorausgewählt, eine eigene Kennung bleibt möglich
  api.SET.accessModels = {anthropic:["claude-a", "claude-bib", "claude-c"]};
  const withList = api.kiLibraryProviderCard();
  assert.match(withList, /<select id="ki-model-sel"/, "Auswahlfeld, wenn Modelle geholt sind");
  assert.match(withList, /<option value="claude-bib" selected>/, "gespeicherter Wert vorausgewählt");
  assert.match(withList, /placeholder="oder eigene Kennung eintragen"/, "Weg für eigene Kennungen");
  api.SET.accessModels = {};
  assert.equal(api.kiLibraryProviderCard().includes('id="ki-model-sel"'), false, "ohne Liste bleibt es beim Freitextfeld");
  assert.match(api.kiLibraryProviderCard(), /<input id="ki-model" type="text"/);

  // Mit Buch: Anbieter und Modell aus ghostwriter.yml, Warnung ohne Schlüssel
  const S = {book:{branch:"buch/a"}, cfg:{ai_providers:{available:["anthropic"], default:{provider:"anthropic", model:"claude-x"}}}};
  ({api} = make({S}));
  assert.equal(api.kiStatus().state, "warn");
  assert.match(api.kiStatus().text, /kein Schlüssel/);
  let html = api.kiBody();
  assert.match(html, /<b>Wer arbeitet für mich\?<\/b>/, "die Wahl steht oben im Reiter KI (#1582, Q416)");
  assert.equal(/Ausführender Dienst/.test(html), false, "Executor-Wort erst in der Darstellung „erweitert“");
  api.SET.assistant = {display:"erweitert"};
  assert.match(api.kiBody(), /<b>Ausführender Dienst<\/b>/, "in „erweitert“ steht der ausführende Dienst");
  api.SET.assistant = null;
  // #1382: Anbieter und Modell des Buchs stehen in den Bucheinstellungen, nicht hier
  assert.equal(/id="ki-prov"/.test(html), false, "kein Buch-Anbieterfeld in den allgemeinen Einstellungen");
  assert.equal(/id="ki-model"/.test(html), false, "kein Buch-Modellfeld in den allgemeinen Einstellungen");
  assert.equal(/data-act="set-ki-prov-save"/.test(html), false, "kein Speicherknopf für den Buchwert");
  assert.match(html, /data-act="ps-open-provider"/, "der Weg zu „Modellanbieter (Buch)“ bleibt sichtbar");
  assert.doesNotMatch(html, /type="password" id="ki-key-anthropic"/, "Schlüssel stehen in den Bibliothek-Einstellungen");
  assert.match(api.kiKeysBlock(), /data-ki-key-field="claude"/, "Claude steht als Verweis in der Tabelle, das Feld liegt in der Claude-Karte (#1868)");

  // Mit Schlüssel: Status ok; Schlüssel erscheint nirgends im HTML, auch nicht als Wert eines Eingabefelds
  ({api} = make({S, store:{"gw.ki.keys":JSON.stringify({anthropic:KEY})}}));
  assert.equal(api.kiStatus().state, "ok");
  assert.match(api.kiStatus().text, /anthropic · claude-x/);
  html = api.kiBody();
  assert.equal(html.includes(KEY), false);
  assert.equal(/value="sk-/.test(html), false);

  // #1773: Die KI-Reiter stehen nicht mehr in den Geräte-Einstellungen, sondern in der Bibliothek
  assert.equal(api.SET_TABS.map(t => t.key).join(","), "konto,darstellung,geraet,erweitert,fehler");
  assert.equal(api.SET_TABS.some(t => t.key === "ki"), false, "KI ist kein Geräte-Reiter mehr");

  // Verbindungstest: Ablehnung und Erfolg nennen nie den Schlüssel
  const seen = [];
  ({api} = make({store:{"gw.ki.keys":JSON.stringify({anthropic:KEY})}, fetch: async (url, opts) => { seen.push({url, opts}); return {status:401, ok:false, json: async () => ({})}; }}));
  let msg = await api.kiTest("anthropic");
  assert.match(msg, /abgelehnt \(HTTP 401\)/);
  assert.equal(msg.includes(KEY), false);
  assert.equal(seen[0].opts.headers["x-api-key"], KEY);
  assert.equal(seen[0].opts.headers["anthropic-version"], "2023-06-01");
  ({api} = make({store:{"gw.ki.keys":JSON.stringify({google:KEY})}, fetch: async () => ({status:200, ok:true, json: async () => ({models:[{},{},{}]})})}));
  msg = await api.kiTest("google");
  assert.match(msg, /Verbindung in Ordnung \(3 Modelle sichtbar\)/);
  assert.equal(msg.includes(KEY), false);
  ({api} = make({store:{"gw.ki.keys":JSON.stringify({openai:KEY})}, fetch: async () => { throw new TypeError("blocked"); }}));
  msg = await api.kiTest("openai");
  assert.match(msg, /Keine Verbindung/);
  assert.equal(msg.includes(KEY), false);
  ({api} = make());
  assert.match(await api.kiTest("openai"), /Kein Schlüssel gespeichert/);

  // Lokaler Server: Adresse prüfen, Fehler und Erfolg verständlich
  ({api} = make({store:{"gw.ki.server":JSON.stringify({url:"kein-link"})}}));
  assert.match(await api.kiTestServer(), /http:\/\/ oder https:\/\//);
  const asked = [];
  ({api} = make({store:{"gw.ki.server":JSON.stringify({url:"http://127.0.0.1:1234/"})}, fetch: async (url, opts) => { asked.push(url); return {status:200, ok:true, json: async () => opts && opts.method === "POST" ? {model:"a"} : {data:[{id:"a"},{id:"b"}]}}; }}));
  assert.match(await api.kiTestServer(), /Verbindung in Ordnung \(2 Modelle\)/);
  assert.equal(asked[0], "http://127.0.0.1:1234/v1/models");
  assert.equal(asked[1], "http://127.0.0.1:1234/v1/chat/completions");
  ({api} = make({fetch: async () => { throw new TypeError("cors"); }}));
  assert.match(await api.kiTestServer(), /Keine Verbindung/);

  // Anbieterliste enthält die bekannten Anbieter und die des Buchs, ohne Doppelte
  ({api} = make({S:{book:{branch:"buch/a"}, cfg:{ai_providers:{available:["anthropic", "eigener"], default:{provider:"anthropic", model:""}}}}}));
  assert.equal(JSON.stringify(api.kiProviderIds()), JSON.stringify(["anthropic", "openai", "google", "openhands", "eigener"]), "OpenHands ist ein Zugang, chat/native bleiben Executor");

  // Anbieter ändern: Freigabefrage, Rechteprüfung, genau ein Commit mit project.providers.update
  const GY = "ai_providers:\n  available: [anthropic]\n  default:\n    provider: anthropic\n    model: claude-x\n";
  function makeSave(o){
    o = o || {};
    const calls = [], made = make({S:{book:{branch:"buch/a"}, cfg:{ai_providers:{default:{provider:"anthropic", model:"claude-x"}}}}, confirm:o.confirm});
    const ctx = made.ctx;
    ctx.$ = id => ({value:(o.inputs || {})[id] || "", checked:(o.inputs || {})[id] === true});
    ctx.window.jsyaml = {load: () => ({ai_providers:{default:{provider:"google", model:"gemini-y"}}})};
    ctx.psSet = (text, top, child, value) => { calls.push({psSet:[top, child, value]}); return text + "# geändert\n"; };
    ctx.psCheck = (sc, v, path, errors) => { calls.push({psCheck:path}); };
    ctx.prepareWork = async () => "ghostwriter/buch/a";
    ctx.getFile = async p => ({text:p === "ghostwriter.yml" ? GY : JSON.stringify({properties:{ai_providers:{properties:{default:{type:"object"}}}}})});
    ctx.changed = (files, orig) => Object.entries(files).filter(([p, c]) => c !== orig[p]).map(([p, content]) => ({path:p, content}));
    ctx.commit = async (files, message, opts) => { calls.push({files:files.map(f => f.path), message, action:opts.action}); return {}; };
    ctx.savedMsg = w => ({kind:"ok", html:w});
    ctx.needWrite = () => { if (o.noWrite) throw {message:"Du hast in diesem Buch nur Leserechte (Rolle Leser)."}; };
    ctx.roleWhy = () => o.roleWhy || "";
    ctx.GW_PORTS.git = {account: async () => ({user_id:1, key:"k"}), withAccount: async (a, fn) => fn(() => {})};
    ctx.settingsView = () => {};
    ctx.librarySettingsView = () => {};
    return {ctx, calls, api: made.api};
  }
  // keine Änderung: kein Commit, Hinweis
  let s = makeSave({inputs:{"ki-prov":"anthropic", "ki-model":"claude-x"}});
  await s.api.kiSaveProvider(); assert.equal(s.calls.some(c => c.files), false); assert.match(s.ctx.S.msg.html, /Keine Änderung/);
  // Zugangsregister (#1322a): fünf Zugänge, KEY_NAME-Bezug, genau ein Chef, Modell aus ai.yml
  let ar = make({});
  ar.api.SET.aiLib = {default_provider:"openhands", default_model:"deepseek-v4.1-flash"};
  let al = ar.api.kiAccessList();
  assert.equal(al.length, 5);
  assert.equal(JSON.stringify(al.map(a => a.id)), JSON.stringify(["openhands","anthropic","google","openai","local"]));
  assert.equal(al.find(a => a.id === "openhands").enabled, true);
  assert.equal(al.find(a => a.id === "openhands").boss, true);
  assert.equal(al.find(a => a.id === "openhands").model, "deepseek-v4.1-flash");
  assert.equal(al.find(a => a.id === "openhands").key_name, "OPENHANDS_API_KEY");
  assert.equal(al.filter(a => a.boss).length, 1);
  const ac = ar.api.kiAccessCard();
  assert.match(ac, /KI-Verbindungen der Bibliothek/);
  assert.match(ac, /KEY_NAME/);
  assert.match(ac, /OpenHands/);
  assert.match(ac, /Eigener Server \(OpenAI-kompatibel\)/);
  assert.match(ac, /data-act="ki-access-save"/);
  assert.match(ac, /data-act="ki-access-models" data-id="anthropic"/);
  assert.match(ar.api.kiKeyNamesCard(), /Zentrale Ablage/);
  assert.match(ar.api.kiKeyNamesCard(), /OPENHANDS_API_KEY/);
  ar.api.SET.aiLib = {accesses:{openhands:{enabled:true, model:"m1", key_name:"MY_KEY", boss:true}, google:{enabled:true, model:"g1", key_name:"G_KEY"}}};
  al = ar.api.kiAccessList();
  assert.equal(al.find(a => a.id === "openhands").boss, true);
  assert.equal(al.find(a => a.id === "google").enabled, true);
  assert.equal(al.find(a => a.id === "google").boss, false);
  assert.equal(al.filter(a => a.boss).length, 1);

  // Verbindungen speichern: ein Commit in ai.yml, Schlüsselwerte bleiben draußen; Chef ist Position 1 (#1709)
  let alib = makeLib({inputs:{"ki-access-on-openhands":true, "ki-access-model-openhands":"deepseek-v4.1-flash", "ki-access-key-openhands":"OPENHANDS_API_KEY",
    "ki-access-on-google":true, "ki-access-model-google":"gemini-3.8-flash", "ki-access-key-google":"GEMINI_API_KEY",
    "ki-access-pos-openhands":"2", "ki-access-pos-google":"1"},
    raw:"ai:\n  default_provider: openhands\n"});
  await alib.api.kiSaveAccesses();
  const asaved = alib.calls.find(c => c.files);
  assert.equal(JSON.stringify({files:asaved.files, message:asaved.message, action:asaved.action}),
    JSON.stringify({files:["ai.yml"], message:"KI-Verbindungen der Bibliothek geändert", action:"project.providers.update"}));
  assert.equal(alib.api.SET.aiLib.accesses.openhands.enabled, true);
  assert.equal(alib.api.SET.aiLib.accesses.google.boss, true);
  assert.equal(alib.api.SET.aiLib.accesses.openhands.boss, undefined);
  assert.equal(alib.api.SET.aiLib.default_provider, "google");
  assert.equal(JSON.stringify(alib.api.SET.aiLib).includes("sk-"), false, "kein Schlüsselwert in ai.yml-Daten");

  // Modellliste vom Zugang holen (#1322a): ohne Schlüssel klare Meldung, mit Schlüssel Liste
  let am = make({});
  am.api.SET.aiLib = {accesses:{anthropic:{enabled:true, key_name:"ANTHROPIC_API_KEY"}}};
  await assert.rejects(() => am.api.kiFetchAccessModels("anthropic"), e => /fehlt der Schlüssel ANTHROPIC_API_KEY/.test(e.message));
  am = make({fetch: async () => ({ok:true, status:200, json: async () => ({data:[{id:"claude-a"}, {id:"claude-b"}]})})});
  am.api.SET.aiLib = {accesses:{anthropic:{enabled:true, key_name:"ANTHROPIC_API_KEY"}}};
  am.api.kiKeyWrite("ANTHROPIC_API_KEY", "sk-x");
  await am.api.kiFetchAccessModels("anthropic");
  assert.equal(JSON.stringify(am.api.SET.accessModels.anthropic), JSON.stringify(["claude-a", "claude-b"]));

  // #1362: OpenHands hat keine Modellliste; Quelle sind die LLM-Profile der Einstellungen, HTML statt JSON gibt eine klare Meldung
  let askedOh = "";
  am = make({fetch: async url => { askedOh = url; return {ok:true, status:200, json: async () => ({llm_profiles:{profiles:{a:{model:"openhands/m1"}, b:{model:"openhands/m2"}, c:{model:"openhands/m1"}}}})}; }});
  am.api.SET.aiLib = {accesses:{openhands:{enabled:true, key_name:"OPENHANDS_API_KEY"}}};
  am.api.kiKeyWrite("OPENHANDS_API_KEY", "oh-x");
  await am.api.kiFetchAccessModels("openhands");
  assert.match(askedOh, /\/api\/v1\/settings$/, "Quelle ist /api/v1/settings");
  assert.equal(JSON.stringify(am.api.SET.accessModels.openhands), JSON.stringify(["openhands/m1", "openhands/m2"]), "Modelle der Profile, ohne Doppelte");
  am = make({fetch: async () => ({ok:true, status:200, json: async () => { throw new SyntaxError("Unexpected token '<'"); }})});
  am.api.SET.aiLib = {accesses:{openhands:{enabled:true, key_name:"OPENHANDS_API_KEY"}}};
  am.api.kiKeyWrite("OPENHANDS_API_KEY", "oh-x");
  await assert.rejects(() => am.api.kiFetchAccessModels("openhands"), e => /kein JSON/.test(e.message) && !/Unexpected token/.test(e.message));

  // Nebenbefund #1362: Die Meldung steht beim Zugang, nicht unter der ganzen Tabelle; ohne eigenen Platz bleibt das Abschnittsfeld
  const seite = make({});
  const elemente = {"ki-access-msg-openhands":{textContent:""}, "setkiaccess":{textContent:""}, "setkiseries":{textContent:""}};
  seite.ctx.$ = id => elemente[id] || null;
  assert.equal(seite.ctx.api.kiAccessMsgEl("openhands"), elemente["ki-access-msg-openhands"]);
  assert.equal(seite.ctx.api.kiAccessMsgEl("anthropic"), elemente["setkiaccess"], "ohne eigenen Platz das Feld des Abschnitts");
  seite.ctx.$ = () => null; assert.equal(seite.ctx.api.kiAccessMsgEl("openhands"), null);
  assert.match(require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "einstellungen-web.js"), "utf8"), /const own = kiAccessMsgEl\(b\.dataset\.id\)/, "der Knopf schreibt in den Platz des Zugangs");

  // Freigabefrage abgelehnt: kein Commit
  s = makeSave({confirm:false, inputs:{"ki-prov":"google", "ki-model":"gemini-y"}});
  await s.api.kiSaveProvider(); assert.equal(s.calls.some(c => c.files), false);
  // Ohne Modellanbieter (Altwerte wie openhands/native): klare Meldung, kein Commit, nichts umgeschrieben
  s = makeSave({inputs:{"ki-prov":"", "ki-model":"deepseek-v4.1-flash"}});
  await assert.rejects(() => s.api.kiSaveProvider(), e => /Bitte eine KI-Verbindung wählen/.test(e.message) && /unverändert/.test(e.message));
  assert.equal(s.calls.some(c => c.files), false, "ohne Modellanbieter wird nichts geschrieben");
  // Leser: kein Commit, verständlicher Grund
  s = makeSave({noWrite:true, inputs:{"ki-prov":"google", "ki-model":"gemini-y"}});
  await assert.rejects(() => s.api.kiSaveProvider(), e => /nur Leserechte/.test(e.message)); assert.equal(s.calls.some(c => c.files), false);
  // Rolle ohne Schreibrecht für project.providers.update: kein Commit
  s = makeSave({roleWhy:"Dein GitHub-Zugang hat kein Schreibrecht an diesem Repository.", inputs:{"ki-prov":"google", "ki-model":"gemini-y"}});
  await assert.rejects(() => s.api.kiSaveProvider(), e => /kein Schreibrecht/.test(e.message)); assert.equal(s.calls.some(c => c.files), false);
  // Änderung: ein Commit, nur ghostwriter.yml, Anbieter und Modell im Block default
  s = makeSave({inputs:{"ki-prov":"google", "ki-model":"gemini-y"}});
  await s.api.kiSaveProvider();
  assert.equal(JSON.stringify(s.calls.find(c => c.psSet).psSet), JSON.stringify(["ai_providers", "default", {provider:"google", model:"gemini-y"}]));
  assert.equal(JSON.stringify(s.calls.find(c => c.files)), JSON.stringify({files:["ghostwriter.yml"], message:"KI-Verbindung geändert", action:"project.providers.update"}));
  assert.equal(s.calls.find(c => c.psCheck).psCheck, "ai_providers.default");
  assert.equal(s.ctx.S.msg.kind, "ok");

  // Bibliotheks-Standard (#1125): ai.yml auf dem Standard-Branch, Freigabefrage, Rechteprüfung, genau ein Commit
  function makeLib(o){
    o = o || {};
    const calls = [], made = make({S:{cfg:{ai_providers:{}}}, confirm:o.confirm});
    const ctx = made.ctx;
    ctx.$ = id => ({value:(o.inputs || {})[id] || "", checked:(o.inputs || {})[id] === true});
    ctx.window.jsyaml = {load: () => (o.file || {}), dump: (d) => "ai:\n  default_provider: " + d.ai.default_provider + "\n"};
    ctx.defaultBranch = async () => "main";
    ctx.getFile = async (p) => p === "ai.yml" ? {text:o.raw || ""} : {text:JSON.stringify({type:"object"})};
    ctx.psCheck = (sc, v, path, errors) => { calls.push({psCheck:path}); };
    ctx.changed = (files, orig) => Object.entries(files).filter(([p, c]) => c !== orig[p]).map(([p, content]) => ({path:p, content}));
    ctx.commitDefault = async (files, message, action) => { calls.push({files:files.map(f => f.path), message, action, content:files[0].content}); };
    ctx.needWrite = () => { if (o.noWrite) throw {message:"Du hast in diesem Buch nur Leserechte (Rolle Leser)."}; };
    ctx.roleWhy = () => o.roleWhy || "";
    ctx.settingsView = () => {};
    ctx.librarySettingsView = () => {};
    return {ctx, calls, api: made.api};
  }
  // Freigabefrage abgelehnt: kein Commit
  let lib = makeLib({confirm:false, inputs:{"ki-prov":"google", "ki-model":"gemini-bib"}});
  await lib.api.kiSaveLibrary(); assert.equal(lib.calls.some(c => c.files), false);
  // Leser: kein Commit, verständlicher Grund
  lib = makeLib({noWrite:true, inputs:{"ki-prov":"google", "ki-model":"gemini-bib"}});
  await assert.rejects(() => lib.api.kiSaveLibrary(), e => /nur Leserechte/.test(e.message)); assert.equal(lib.calls.some(c => c.files), false);
  // Rolle ohne Schreibrecht: kein Commit
  lib = makeLib({roleWhy:"Dein GitHub-Zugang hat kein Schreibrecht an diesem Repository.", inputs:{"ki-prov":"google", "ki-model":"gemini-bib"}});
  await assert.rejects(() => lib.api.kiSaveLibrary(), e => /kein Schreibrecht/.test(e.message)); assert.equal(lib.calls.some(c => c.files), false);
  // Adresse ohne http(s): kein Commit
  lib = makeLib({inputs:{"ki-prov":"google", "ki-model":"m", "ki-lib-srv-url":"127.0.0.1:1234"}});
  await assert.rejects(() => lib.api.kiSaveLibrary(), e => /http:\/\/ oder https:\/\//.test(e.message)); assert.equal(lib.calls.some(c => c.files), false);
  // Änderung: ein Commit, nur ai.yml, Aktion project.providers.update, lokaler Server mitgeschrieben
  lib = makeLib({inputs:{"ki-prov":"google", "ki-model":"gemini-bib", "ki-lib-srv-url":"http://127.0.0.1:1234", "ki-lib-srv-model":"qwen"},
                 raw:"ai:\n  default_provider: anthropic\n"});
  await lib.api.kiSaveLibrary();
  const saved = lib.calls.find(c => c.files);
  assert.equal(JSON.stringify({files:saved.files, message:saved.message, action:saved.action}),
    JSON.stringify({files:["ai.yml"], message:"KI-Standard der Bibliothek geändert", action:"project.providers.update"}));
  assert.equal(lib.calls.find(c => c.psCheck).psCheck, "ai");
  assert.match(saved.content, /default_provider: google/);
  assert.equal(lib.api.SET.aiLib.default_provider, "google", "der neue Stand gilt sofort für die Anzeige");
  assert.match(lib.ctx.S.msg.html, /KI-Standard der Bibliothek gespeichert/);
  // OpenHands als Agenten-Anbieter (#1237): Modell bleibt frei, ai.yml bekommt openhands
  lib = makeLib({inputs:{"ki-prov":"openhands", "ki-model":"deepseek-v4.1-flash"}, raw:"ai:\n  default_provider: anthropic\n"});
  await lib.api.kiSaveLibrary();
  const ohSaved = lib.calls.find(c => c.files);
  assert.match(ohSaved.content, /default_provider: openhands/);
  assert.equal(lib.api.SET.aiLib.default_provider, "openhands");
  assert.match(lib.ctx.S.msg.html, /KI-Standard der Bibliothek gespeichert/);

  // Kontingent in der Kopfzeile (#1143, 5a): 16/20 neutral, 1/20 rot, 0 ist Status (Sperre nur bei Neuanlage)
  const qel = () => { const cls = new Set(); return {textContent:"", title:"", hidden:true, classList:{toggle:(n, on) => { if (on) cls.add(n); else cls.delete(n); }, contains:n => cls.has(n)}}; };
  let el = qel();
  ({api} = make({store:{"gw.ki.openhands":"oh-key"}, elements:{ohquota:el}, fetch: async url => {
    if (url.endsWith("/api/quota/status")) return {status:200, ok:true, json: async () => ({daily_limit:20, remaining:16, reset_at:"2026-12-14T00:00:00+00:00"})};
    return {status:200, ok:true, json: async () => ({})};
  }}));
  let quota = await api.ohQuotaLoad();
  assert.equal(api.ohQuotaText(quota), "4/20 verbraucht");
  assert.equal(el.textContent, "4/20 verbraucht");
  assert.equal(el.hidden, false);
  assert.match(el.title, /16 von 20 Sandbox-Starts heute frei/);
  assert.match(el.title, /Zurückgesetzt um/);
  assert.equal(el.classList.contains("quota-low"), false);
  el = qel();
  ({api} = make({store:{"gw.ki.openhands":"oh-key"}, elements:{ohquota:el}, fetch: async url => {
    if (url.endsWith("/api/quota/status")) return {status:200, ok:true, json: async () => ({daily_limit:20, remaining:1})};
    return {status:200, ok:true, json: async () => ({})};
  }}));
  quota = await api.ohQuotaLoad();
  assert.equal(el.textContent, "19/20 verbraucht");
  assert.equal(el.classList.contains("quota-low"), true, "rot ab drei übrigen");
  assert.equal(api.ohQuotaBlocked(), false);
  el = qel();
  ({api} = make({store:{"gw.ki.openhands":"oh-key"}, elements:{ohquota:el}, fetch: async url => {
    if (url.endsWith("/api/quota/status")) return {status:200, ok:true, json: async () => ({daily_limit:20, remaining:0, reset_at:"2026-12-14T00:00:00+00:00"})};
    return {status:200, ok:true, json: async () => ({})};
  }}));
  quota = await api.ohQuotaLoad();
  assert.equal(api.ohQuotaBlocked(), true, "0 übrig ist Status; ohStart entscheidet je Pfad");
  assert.equal(el.classList.contains("quota-low"), true);

  console.log("ki-gruppe.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
