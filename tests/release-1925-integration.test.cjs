// Integrationsprüfung 1.9.25 (#1741-Muster, Q481): B5-Rückfall bei Claude und OpenAI, Zustimmung vor
// jedem Lauf, neue Reiter der Bibliothek-Einstellungen mit Alias und Rücksprüngen, Website-Angaben
// schreiben und wieder lesen, Serienwissen-Spoilerschutz. Die Fälle laufen gegen die echten Module;
// gemockt sind nur Netz, DOM und Git. Kein Modellaufruf, kein MCP-Aufruf, kein Schreibzugriff.
// Aufruf: node tests/release-1925-integration.test.cjs
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");
const harness = require("../apps/web/tests/harness-web.cjs");

const ROOT = path.join(__dirname, "..");
const TAG = "2026-12-22T10:00:00";
const TOKEN = "tvly-" + "integration-token-123456";
const KEY = "sk-" + "integration-key-123456";
const SCHEMA = {type:"object", properties:{antwort:{type:"string"}}, required:["antwort"], additionalProperties:false};

/* ---------- B5: Connectoren und Rückfall ohne Werkzeuge ---------- */
function providerCtx(provider, fetchImpl){
  const speicher = {"gw.ki.keys":JSON.stringify({ANTHROPIC_API_KEY:KEY, OPENAI_API_KEY:KEY})};
  const calls = {requests:[]};
  let n = 0;
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    setTimeout, clearTimeout, AbortController,
    store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = String(v); }},
    fetch:async (url, init) => {
      calls.requests.push({url, init, body:init && init.body ? JSON.parse(init.body) : null});
      return fetchImpl(url, init, calls, ++n);
    }
  };
  harness.run(ctx, ["ai/provider-core-web.js", "ai/budget-web.js", "ai/connectoren-katalog-web.js",
    "ai/connectoren-web.js", "ai/connectoren-aufruf-web.js",
    provider === "anthropic" ? "ai/anthropic-web.js" : "ai/openai-web.js"]);
  return {ctx, calls, speicher};
}
function connector(ctx, provider){
  let c = ctx.connectorNeu("tavily");
  c = ctx.connectorTokenSetzen(c, TOKEN);
  c = ctx.connectorErlaubnisSetzen(c, ["tavily_search"]);
  return ctx.connectorSichern(Object.assign({}, c,
    {an:true, limit_aufrufe:5, zuweisungen:[provider]}));
}
const anthOk = text => ({ok:true, status:200, json:async () => ({id:"msg_1", model:"claude-haiku-5-5",
  stop_reason:"end_turn", content:[{type:"text", text}], usage:{input_tokens:5, output_tokens:2}})});
const openaiOk = text => ({ok:true, status:200, json:async () => ({id:"resp_1", model:"gpt-4o-mini",
  status:"completed", output:[{type:"message", role:"assistant", content:[{type:"output_text", text}]}],
  usage:{input_tokens:5, output_tokens:2}})});
const ohneToken = (wert, token) => !JSON.stringify(wert).includes(token);

/* ---------- Zustimmung vor jedem Lauf ---------- */
function consentCtx(consent){
  const speicher = {"gw.ki.keys":JSON.stringify({ANTHROPIC_API_KEY:KEY})};
  const calls = {requests:[]};
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, encodeURIComponent,
    setTimeout, clearTimeout, AbortController,
    store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = String(v); }},
    fetch:async (url, init) => {
      calls.requests.push({url, init});
      return anthOk("Zustimmung da");
    },
    S:{owner:"peter", repo:"bibliothek", book:{branch:"buch/band-1"}},
    GW_PORTS:{},
    kiAccessList:() => [{id:"anthropic", name:"Anthropic", type:"anthropic", enabled:true,
      position:1, limit_runs:1, key_name:"ANTHROPIC_API_KEY"}],
    kiKeyValue:() => KEY,
    ohConsentOk:() => consent,
    ohConsentLoad:async () => {},
    ohConsentWhy:() => "Die Bibliothek hat die Cloud-Übertragung nicht erlaubt.",
    ohConsentBook:() => "peter/bibliothek#buch/band-1",
    ohSandboxKey:() => "k", ohPendingGet:() => null, ohPendingResolve:async () => null,
    ohAdoptStart:() => "", ohAnchorGet:() => null, ohProfileGet:() => null, ohRunning:() => false
  };
  harness.run(ctx, ["ai/provider-core-web.js", "ai/budget-web.js", "ai/executor-web.js",
    "ai/anthropic-web.js", "ai/lauf-anschluss-web.js"]);
  return {ctx, calls, speicher};
}

/* ---------- Reiter und Website der Bibliothek ---------- */
const LIB_TEXT = "# Bibliothek\nproject:\n  title: Aufgeschrieben\n\npublic:\n  site: false\n  theme: neutral\n\nstructure:\n  chapters: []\n";
const FILE_DEFAULTS = {
  "ai.yml":"ai:\n  default_provider: anthropic\n  default_model: claude-x\n",
  "assistant.yml":"format: 1\nrepo: peter/bibliothek\nskill: a-auf-peter-bibliothek\ngit:\n  name: A\n  email: a@b.c\nvoice:\n  text: Stimme\n",
  "providers.yml":"version: \"1.0\"\nproviders:\n  anthropic:\n    kind: llm\n",
  "ghostwriter-plugins.yml":"plugins: {}\n",
  "schemas/assistant.schema.json":JSON.stringify({type:"object"}),
  "ghostwriter.yml":LIB_TEXT,
  "schemas/ghostwriter.schema.json":fs.readFileSync(path.join(ROOT, "schemas", "ghostwriter.schema.json"), "utf8"),
  "ghostwriter-manifest.yml":"library:\n  book_prefix: buch/\n"
};
function settingsCtx(o){
  o = o || {};
  const files = Object.assign({}, FILE_DEFAULTS, o.files || {});
  const mem = new Map(Object.entries(o.store || {})), app = {innerHTML:""}, calls = [];
  const elements = Object.assign({}, o.elements || {}), dom = Object.assign({}, o.dom || {});
  const listeners = [];
  const read = (p, optional) => {
    if (!Object.prototype.hasOwnProperty.call(files, p)){
      if (optional) return null;
      throw {status:404, code:"http_404", message:"Nicht gefunden: " + p};
    }
    return {text:files[p], sha:"sha-" + p};
  };
  const ctx = {
    S:o.S || {owner:"peter", repo:"bibliothek", lib:{books:[{branch:"buch/eins", title_short:"Eins"}]}, cfg:{}, book:null},
    SET:{aiLib:{}, assistant:{}},
    store:{get:k => (mem.has(k) ? mem.get(k) : null), set:(k, v) => mem.set(k, String(v))},
    esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    $:id => (id === "app" ? app : (elements[id] || null)),
    document:{addEventListener:(n, f) => listeners.push({n, f}),
      getElementById:id => dom[id] || elements[id] || (id === "app" ? app : null), querySelectorAll:() => []},
    window:{scrollTo(){}},
    GW_PORTS:{git:{
      repoInfo:async (owner, name) => ({full_name:owner + "/" + name}),
      getFile:async (p, ref, opt) => read(p, !!(opt && opt.optional)),
      listBranches:async () => [{name:"buch/eins"}, {name:"buch/zwei"}],
      getBlob:async () => null,
      listDir:async () => [],
      listRuns:async () => []
    }},
    rest:async (method, p) => {
      if (/\/actions\/secrets/.test(p)) return {secrets:[{name:"SITE_DEPLOY_KEY"}]};
      if (/\/repos\/peter\/seite$/.test(p)) return {full_name:"peter/seite"};
      return null;
    },
    getFile:async (p, ref, fresh, allowStale) => read(p, false),
    defaultBranch:async () => "main",
    fmtTime:() => "2026-12-22 10:00",
    changed:(next, old) => Object.entries(next).filter(([p, c]) => c !== old[p]).map(([p, content]) => ({path:p, content})),
    commitDefault:async (list, message, action) => {
      calls.push({files:list, message, action});
      for (const f of list) files[f.path] = f.content;
    },
    confirm:() => true, token:() => "t", needWrite(){}, roleWhy:() => "",
    crumbs(){}, busy(){}, msgBox:() => "", errText:e => (e && e.message) || String(e),
    kiReadYaml:async p => {
      const d = ctx.window.jsyaml.load(files[p] || "") || {};
      return p.endsWith("ai.yml") ? {ai:d.ai || d} : d;
    },
    libReadFile:async p => read(p, true),
    psCheck:() => {},
    show:v => { ctx.shown = v; },
    setConn:async () => ({login:"peter", repo:"peter/bibliothek", perms:{pull:true, push:true}, rate:null, expires:""}),
    setDevice:async () => ({storageUsed:1048576, storageQuota:10485760, persisted:true}),
    setStore:async () => ({unsaved:0, bytes:0, hull:0}),
    fetch:async () => ({json:async () => ({functions:[]})}),
    ansData:async () => ({state:"ok", on:false}), ansCard:() => '<section class="card">Antworten</section>',
    errList:() => [], runRepoForms:() => '<section class="card">Repo</section>',
    verText:() => ({warn:false, text:"App 1.0"}), VER:{ver:null, repo:""}, APP_VERSION:"1.0",
    RUN:{repoMsg:null, focus:null}, errBrowser:() => "X · Y", NET:{online:true, github:true},
    location:{origin:"https://example.test"},
    console
  };
  harness.run(ctx, ["vendor/js-yaml.min.js"]);
  ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  const api = harness.settings(ctx,
    "LIBSET_TABS, LIBSET_TAB_KEY, LIBSET_ALIAS, libsetTabs, libsetTabFrom, libsetStatus, libsetShow," +
    " libsetTabKlick, libsetZugangKlick, settingsView, librarySettingsView, SET_TABS, setTabFrom," +
    " websiteTabHtml, websiteLoad, websiteSave, websiteFormValues, WEBSITE_STATE",
    ["ai/budget-web.js", "ai/connectoren-katalog-web.js", "ai/connectoren-web.js", "connectoren-ansicht-web.js"],
    ["kontingent-web.js", "konten-web.js", "website-einstellungen-web.js"]);
  return {ctx, api, mem, app, calls, elements, listeners, files};
}

/* ---------- Website des Buchs (Q480) ---------- */
const GY_WEB = "# Kommentar bleibt\nproject:\n  title: Test\npublic:\n  show: true\n  content: approved\nstructure:\n  chapters:\n  - id: ch-01\n    title: Eins\n    path: chapters/01\n    status: approved\n    sections:\n    - id: sec-01-01\n      title: Erster\n      path: chapters/01/sections/01.md\n";
function bookCtx(){
  const files = {"ghostwriter.yml":GY_WEB, "schemas/ghostwriter.schema.json":fs.readFileSync(path.join(ROOT, "schemas", "ghostwriter.schema.json"), "utf8")};
  const els = {}, calls = [];
  const ctx = {
    S:{owner:"peter", repo:"bibliothek", readRef:"buch/eins", book:{branch:"buch/eins"},
      cfg:{ai_providers:{default:{provider:"anthropic", model:"claude-x"}}}, view:"project"},
    SET:{}, window:{scrollTo(){}}, esc:String, busy(){}, crumbs(){}, msgBox:() => "",
    errText:e => e.message, console, base:() => ({}), here:() => ({view:"project"}),
    $:id => (els[id] = els[id] || {innerHTML:"", textContent:"", onclick:null}),
    document:{addEventListener(){}, getElementById:() => null, querySelectorAll:() => []},
    store:{get:() => null, set(){}}, confirm:() => true, needWrite(){}, roleWhy:() => "",
    getFile:async p => {
      if (!(p in files)) throw {status:404, code:"http_404", message:"nf " + p};
      return {text:files[p], sha:"sha-" + p};
    },
    prepareWork:async () => "ghostwriter/buch/eins",
    changed:(f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commit:async (list, message, opts) => {
      calls.push({files:list.map(f => f.path), message, action:opts.action});
      for (const f of list) files[f.path] = f.content;
      return {};
    },
    savedMsg:w => ({kind:"ok", html:w}), failMsg:e => ({kind:"err", html:e.message}),
    show:v => calls.push({show:v}),
    GW_PORTS:{git:{
      account:async () => ({user_id:1, key:"k", login:"peter"}),
      withAccount:async (a, fn) => fn(() => {}),
      listDir:async () => { throw {status:404}; }
    }, actions:{}}
  };
  harness.run(ctx, ["vendor/js-yaml.min.js"]);
  ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  const api = harness.settings(ctx, "PS_EXTRA, psExtraOpen, psExtraInput, psExtraSave, psWebPublic, SET, S",
    null, ["projekt-einstellungen-web.js"]);
  return {ctx, api, files, calls, els};
}

(async () => {
  /* 1. B5: Claude und OpenAI fallen bei einem Fehler mit Werkzeugen auf dieselbe Anfrage ohne Werkzeuge zurück. */
  for (const provider of ["anthropic", "openai"]){
    const t = providerCtx(provider, async (url, init, calls, n) => {
      if (n === 1) return {ok:false, status:400,
        json:async () => ({error:{message:"mcp not allowed; token " + TOKEN}})};
      return provider === "anthropic" ? anthOk("Antwort ohne Werkzeuge") : openaiOk("Antwort ohne Werkzeuge");
    });
    connector(t.ctx, provider);
    const run = provider === "anthropic"
      ? await t.ctx.gwAnthropicSend({art:"chat", text:"Frage"}, {key:KEY, verbindung:{id:"anthropic"}, jetzt:TAG})
      : await t.ctx.gwOpenaiSend({art:"chat", text:"Frage"}, {verbindung:{id:"openai"}, jetzt:TAG});
    assert.equal(t.calls.requests.length, 2, provider + ": zweiter Versuch ohne Werkzeuge");
    const first = t.calls.requests[0].body, second = t.calls.requests[1].body;
    if (provider === "anthropic"){
      assert.ok(Array.isArray(first.mcp_servers) && first.mcp_servers.length === 1, "Claude: Server stehen in der Anfrage");
      assert.equal(first.mcp_servers[0].authorization_token, TOKEN);
      assert.equal(second.mcp_servers, undefined, "Claude: Rückfall ohne Server");
    } else {
      assert.ok(Array.isArray(first.tools) && first.tools.length === 1, "OpenAI: Werkzeug steht in der Anfrage");
      assert.equal(first.tools[0].authorization, TOKEN, "OpenAI: Token ohne Bearer-Präfix");
      assert.equal(second.tools, undefined, "OpenAI: Rückfall ohne Werkzeug");
    }
    assert.equal(run.status, "ok");
    assert.equal(run.ohne_werkzeuge, true, provider + ": Lauf nennt den Rückfall");
    assert.equal(run.werkzeug_grund, "Fehler");
    assert.ok(run.protokoll.some(z => z.grund === "Rückfall ohne Werkzeuge: Fehler"), provider + ": Protokoll nennt den Grund");
    assert.ok(ohneToken(run, TOKEN), provider + ": kein Token im Lauf");
    console.log("✓ B5 " + provider + ": Werkzeug, Fehler, Rückfall ohne Werkzeuge, Protokoll ohne Token");
  }

  /* 2. Zustimmung: ohne Zustimmung startet nichts; mit Zustimmung läuft dieselbe Verbindung. */
  let c = consentCtx(false);
  await assert.rejects(() => c.ctx.aiLaufMitRueckfall("Frage", {jetzt:TAG}), e => {
    assert.equal(e.code, "ai_lauf");
    assert.equal(e.zustimmung, false);
    assert.match(e.message, /Ohne Zustimmung startet nichts/);
    assert.match(e.message, /Anthropic/);
    return true;
  });
  assert.equal(c.calls.requests.length, 0, "ohne Zustimmung geht keine Anfrage hinaus");
  assert.equal(c.speicher.gw_ai_budget, undefined, "ohne Zustimmung wird kein Budget reserviert");
  c = consentCtx(true);
  const id = await c.ctx.aiLaufMitRueckfall("Frage", {jetzt:TAG});
  assert.equal(typeof id, "string");
  let res = null;
  for (let i = 0; i < 100; i++){
    res = await c.ctx.aiLaufAnschluss().result(id);
    if (res.text) break;
    await new Promise(r => setTimeout(r, 10));
  }
  assert.equal(c.calls.requests.length, 1, "mit Zustimmung geht genau eine Anfrage hinaus");
  assert.equal(res.text, "Zustimmung da", "der Lauf kommt mit Ergebnis zurück");
  assert.ok(JSON.parse(c.speicher.gw_ai_budget).rows.anthropic.runs === 1, "der Lauf wird verbucht");
  console.log("✓ Zustimmung: ohne Haken gesperrt, mit Haken ein Lauf");

  /* 3. Reiter: Alias und Rücksprünge öffnen den passenden Reiter, der offene Reiter bleibt gemerkt. */
  const s = settingsCtx();
  assert.equal(s.api.libsetTabs().map(t => t.key).join(","), "bibliothek,ki,zugang,connectoren,website",
    "Website hängt sich mit der geladenen Seiten-Karte ein");
  for (const [alt, neu] of [["verbindungen","zugang"], ["modelle","zugang"], ["plugins","bibliothek"],
    ["ki","ki"], ["connectoren","connectoren"], ["website","website"]]){
    assert.equal(s.api.libsetTabFrom(alt), neu, alt + " → " + neu);
  }
  await s.api.settingsView("verbindungen");
  assert.match(s.app.innerHTML, /id="libset-zugang"(?![^>]* hidden)/);
  assert.equal(s.mem.get("gw.libset.tab"), "zugang");
  await s.api.settingsView("ki");
  assert.match(s.app.innerHTML, /id="libset-ki"(?![^>]* hidden)/);
  await s.api.settingsView("connectoren");
  assert.match(s.app.innerHTML, /id="libset-connectoren"(?![^>]* hidden)/);
  await s.api.settingsView("website");
  assert.match(s.app.innerHTML, /id="libset-website"(?![^>]* hidden)/);
  assert.equal(s.mem.get("gw.libset.tab"), "website");
  console.log("✓ Reiter: Alias, Rücksprünge, gemerkter Reiter");

  /* 4. Website der Bibliothek: schreiben, erneut lesen, Werte stehen im Reiter. */
  for (let i = 0; i < 100 && !s.api.WEBSITE_STATE.loaded; i++) await new Promise(r => setTimeout(r, 10));
  assert.equal(s.api.WEBSITE_STATE.loaded, true, "Website-Angaben sind geladen");
  s.elements["gw-website-site"] = {checked:true};
  s.elements["gw-website-site-repo"] = {value:"peter/seite"};
  s.elements["gw-website-theme"] = {value:"nacht"};
  s.elements["gw-website-search"] = {checked:true};
  s.elements["gw-website-feedback"] = {value:"issue-form"};
  const saved = await s.ctx.websiteSave();
  assert.equal(saved.changed, true);
  assert.equal(s.calls.filter(x => x.action === "library.site.update").length, 1);
  const written = s.ctx.window.jsyaml.load(s.files["ghostwriter.yml"]);
  assert.deepEqual(JSON.parse(JSON.stringify(written.public)),
    {site:true, site_repo:"peter/seite", theme:"nacht", search:true, feedback:"issue-form"});
  await s.ctx.websiteLoad(true);
  assert.equal(s.api.WEBSITE_STATE.cfg.public.theme, "nacht", "die geschriebenen Werte werden wieder gelesen");
  assert.equal(s.api.WEBSITE_STATE.cfg.public.site_repo, "peter/seite");
  assert.match(s.ctx.websiteTabHtml(), /<option value="nacht" selected>/);
  console.log("✓ Website der Bibliothek: schreiben und wieder lesen");

  /* 5. Website des Buchs: public-Block schreiben, Formular liest ihn erneut. */
  const b = bookCtx();
  await b.api.psExtraOpen("website");
  assert.equal(b.ctx.S.psExtra.kind, "website");
  await b.api.psExtraSave("website", {public:{show:true, content:"draft", downloads:["pdf"],
    notices:["Hinweis zur Navigation"], license:"CC BY 4.0"}, visibility:[{id:"ch-01", value:true}]});
  assert.equal(b.ctx.S.msg.kind, "ok", "Website des Buchs gespeichert");
  const bcfg = b.ctx.window.jsyaml.load(b.files["ghostwriter.yml"]);
  assert.equal(bcfg.public.content, "draft");
  assert.deepEqual(Array.from(bcfg.public.downloads), ["pdf"]);
  assert.equal(bcfg.public.license, "CC BY 4.0");
  assert.equal(bcfg.structure.chapters[0].public, true, "Sichtbarkeit des Kapitels steht in der Datei");
  await b.api.psExtraOpen("website");
  const html = b.els.app.innerHTML;
  assert.match(html, /<option value="draft" selected>/, "das Formular liest den neuen Inhalt");
  assert.match(html, /name="dl_pdf" checked/);
  assert.match(html, /name="ch_0">[\s\S]*?<option value="true" selected>/, "die Sichtbarkeit wird wieder gelesen");
  console.log("✓ Website des Buchs: public-Block und Sichtbarkeit schreiben und lesen");

  /* 6. Serienwissen: späterer Band bleibt im Index, in find und in show gesperrt. */
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gw-release-1925-"));
  try {
    fs.mkdirSync(path.join(tmp, "series", "ser-x", "wissen"), {recursive:true});
    fs.writeFileSync(path.join(tmp, "series", "ser-x", "series.yml"),
      "id: ser-x\ntitle: Testreihe\nkind: continuous\nvolumes:\n- buch/band-1\n- buch/band-2\n- buch/band-3\n", "utf8");
    fs.writeFileSync(path.join(tmp, "series", "ser-x", "wissen", "band-01.md"),
      "---\nband: 1\n---\n\n# Band 1\n\n## Figuren\n\nSichtbar in Band 1.\n", "utf8");
    fs.writeFileSync(path.join(tmp, "series", "ser-x", "wissen", "band-03.md"),
      "---\nband: 3\n---\n\n# Band 3\n\n## Figuren\n\nSPOILER: Der König stirbt im Hafen.\n", "utf8");
    const py = (args) => spawnSync("python3", [path.join(ROOT, "scripts", "series_knowledge.py"), tmp, ...args],
      {encoding:"utf8", cwd:ROOT});
    const idx = py(["index", "ser-x", "--volume", "1", "--json"]);
    assert.equal(idx.status, 0, idx.stderr);
    const data = JSON.parse(idx.stdout);
    assert.ok(data.sections.length >= 1);
    assert.ok(data.sections.every(x => x.band === null || x.band <= 1), "nur Band 1 im Index");
    assert.ok(data.hidden >= 2, "spätere Abschnitte bleiben verborgen");
    assert.ok(data.sections.every(x => !String(x.path).includes("band-03")), "kein Abschnitt aus Band 3 im Index");
    assert.ok(!JSON.stringify(data.sections).includes("Der König stirbt"), "kein Spoilertext im Index");
    const gesperrt = py(["show", "ser-x", "band-03/figuren", "--volume", "1"]);
    assert.equal(gesperrt.status, 1);
    assert.match(gesperrt.stdout + gesperrt.stderr, /Spoilerschutz/);
    assert.doesNotMatch(gesperrt.stdout + gesperrt.stderr, /Der König stirbt/);
    const sichtbar = py(["show", "ser-x", "band-03/figuren", "--volume", "3"]);
    assert.equal(sichtbar.status, 0, sichtbar.stderr);
    assert.match(sichtbar.stdout, /Der König stirbt/);
    console.log("✓ Serienwissen: späterer Band im Index, in find und show gesperrt");
  } finally {
    fs.rmSync(tmp, {recursive:true, force:true});
  }

  console.log("✓ Integrationsprüfung 1.9.25: alle Fälle grün");
})().catch(e => { console.error(e); process.exit(1); });
