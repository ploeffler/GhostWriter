// Bucheinstellungen und Ausgabeoptionen in der Web-App (#1059, project.settings.*, project.output.*). Aufruf: node apps/web/tests/projekt-einstellungen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const harness = require("./harness-web.cjs");
const ROOT = path.join(__dirname, "..", "..", "..");
const SCHEMA = fs.readFileSync(path.join(ROOT, "schemas", "ghostwriter.schema.json"), "utf8");
/* Schema mit und ohne das Regal-Feld (#1792); Q487 trägt `public.standalone` in schemas/ghostwriter.schema.json ein.
   Beide Fassungen stehen hier ausdrücklich, damit die Tests vor und nach Q487 dasselbe prüfen. */
const SCHEMA_STANDALONE = (() => { const s = JSON.parse(SCHEMA); s.properties.public.properties.standalone = {type:"boolean", description:"Buch (#1792): im Regal als Einzelbuch zeigen"}; return JSON.stringify(s); })();
const SCHEMA_OHNE_STANDALONE = (() => { const s = JSON.parse(SCHEMA); delete s.properties.public.properties.standalone; return JSON.stringify(s); })();
/* Dasselbe für `public.select_pdf` (#829, Q613): Q613 trägt das Feld ins Schema ein. */
const SCHEMA_SELECT_PDF = (() => { const s = JSON.parse(SCHEMA); s.properties.public.properties.select_pdf = {type:"boolean", description:"Buch (#829): Auswahl als PDF anbieten"}; return JSON.stringify(s); })();
const SCHEMA_OHNE_SELECT_PDF = (() => { const s = JSON.parse(SCHEMA); delete s.properties.public.properties.select_pdf; return JSON.stringify(s); })();
const GY0 = "# Kommentar bleibt\nproject:\n  title: \"Test\"\n  language: de\nworkflow:\n  current_phase: writing  # Phase\n  fact_checking_default: optional\ntypesetting:\n  page_size: a5\n  font_size: 11   # Größe\n  formats:\n  - pdf\n  - epub\nlimits:\n  ai_budget_monthly: 10\nstructure:\n  chapters: []\n";
const GY_SRC = "# Quellen bleiben kommentiert\nsources:\n  notes: footnotes\n  style: notes\n  bibliography:\n    enabled: true\n    scope: cited\n    title: Literatur\nstructure:\n  chapters: []\n";
const RS = "# Rückseite des Umschlags\n\nEinleitung.\n\n## Klappentext\n\nAlter Klappentext.\n\n## Über den Autor\n\nAlte Biografie.\n";
function make(o){
  o = o || {}; const files = Object.assign({"ghostwriter.yml":GY0, "schemas/ghostwriter.schema.json":SCHEMA, "cover/rueckseite.md":RS}, o.files || {}), calls = [];
  if (o.noSchema) delete files["schemas/ghostwriter.schema.json"];
  const ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, cfg:{}, view:"project"}, window:{}, esc:String, busy(){}, errText: e => e.message, console, base: () => ({}), here: () => ({view:"project"}),
    getFile: async (p) => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p], sha:"sha-" + files[p].length}; }, prepareWork: async () => "ghostwriter/buch/a",
    changed: (f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commit: async (fs_, message, opts) => { calls.push({files:fs_.map(f => f.path), message, action:opts.action}); fs_.forEach(f => { files[f.path] = f.content; }); return {}; },
    savedMsg: w => ({kind:"ok", html:w}), failMsg: e => ({kind:"err", html:e.message}), show: (v, a) => calls.push({show:v}), form: (n, d) => calls.push({form:n, data:d}), GW_PORTS:{}};
  harness.run(ctx, ["vendor/js-yaml.min.js"]); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  harness.run(ctx, ["projekt-einstellungen-web.js"]); vm.runInContext("this.api = {psSet, psSave, psSettingsData, psOutputData, psSection, psBackTexts, psDiff, psIsbnOk};", ctx);
  return {ctx, files, calls};
}
const J = x => JSON.parse(JSON.stringify(x));
/* Buchangaben in den Bucheinstellungen (#1382): Anbieter, Plugins und Widerspruch stehen in ghostwriter.yml.
   Die Formulare werden mit den echten Dateien gebaut; nur Git, DOM und Bestätigungen sind Stubs. */
function buch(o){
  o = o || {};
  const files = Object.assign({"ghostwriter.yml":GY0, "schemas/ghostwriter.schema.json":SCHEMA}, o.files || {}), els = {}, calls = [];
  const ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, cfg:{ai_providers:{default:{provider:"anthropic", model:"claude-x"}}}, view:"project"}, SET:{},
    window:{scrollTo(){}}, esc:String, busy(){}, crumbs(){}, msgBox:() => "", errText:e => e.message, console, base:() => ({}), here:() => ({view:"project"}),
    $: id => (els[id] = els[id] || {innerHTML:"", textContent:"", onclick:null, elements:{}}),
    document:{addEventListener(){}, getElementById:() => null, querySelectorAll:() => []},
    store:{get:() => null, set(){}}, confirm:() => true, needWrite(){}, roleWhy:() => "",
    getFile: async p => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p], sha:"sha-" + files[p].length}; },
    prepareWork: async () => "ghostwriter/buch/a",
    changed: (f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commit: async (fs_, message, opts) => { calls.push({files:fs_.map(f => f.path), message, action:opts.action}); fs_.forEach(f => { files[f.path] = f.content; }); return {}; },
    savedMsg: w => ({kind:"ok", html:w}), failMsg: e => ({kind:"err", html:e.message}), show: v => calls.push({show:v}), form: (n, d) => calls.push({form:n, data:d}),
    GW_PORTS:{git:{account:async () => ({user_id:1, key:"k", login:"o"}), withAccount:async (a, fn) => fn(() => {}), listDir:async () => { throw {status:404}; }}, actions:{}}};
  harness.run(ctx, ["vendor/js-yaml.min.js"]); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  harness.settings(ctx, "PS_EXTRA, PS_TABS, psTabOf, psTabBar, psTabButtons, psTabGo, psExtraOpen, psExtraRender, psExtraInput, psExtraSave, psWebChanges, psWebPublic, SET", null, ["projekt-einstellungen-web.js"]);
  return {ctx, files, calls, els, api:ctx.api};
}
/* Kleiner DOM-Ersatz für afterRender (#1920): Reiterleiste einsetzen, Schaltfläche der KI-Angabe entfernen. */
function fakeEl(tag){
  const el = {tagName:String(tag).toUpperCase(), attrs:{}, children:[], className:"", innerHTML:"", parentNode:null, removed:false,
    setAttribute(k, v){ this.attrs[k] = String(v); }, getAttribute(k){ return this.attrs[k] ?? null; }, addEventListener(){},
    matches(sel){ return sel === "form" && this.tagName === "FORM"; },
    remove(){ this.removed = true; if (this.parentNode){ const i = this.parentNode.children.indexOf(this); if (i >= 0) this.parentNode.children.splice(i, 1); } },
    insertBefore(node, ref){ node.parentNode = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(node); else this.children.splice(i, 0, node); return node; },
    get firstChild(){ return this.children[0] || null; },
    querySelector(sel){ return this.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel){ const out = []; const walk = n => { for (const c of n.children){ if (sel === "form" && c.tagName === "FORM") out.push(c); else if (sel === ".ps-tabs" && c.className.split(/\s+/).includes("ps-tabs")) out.push(c); else if (sel === '[data-a="project.ai_disclosure.open"]' && c.attrs["data-a"] === "project.ai_disclosure.open") out.push(c); walk(c); } }; walk(this); return out; }
  };
  return el;
}
(async () => {
  let {ctx, files, calls} = make(); const A = () => ctx.api;
  // Schreiben im Text: Feld ersetzen (Kommentar bleibt), einfügen, Liste ersetzen, entfernen, neuer Block vor structure, leerer Block entfällt
  let t = A().psSet(GY0, "typesetting", "font_size", 11.5); assert.equal(t, GY0.replace("font_size: 11   # Größe", "font_size: 11.5"));   // Zeilenkommentar geht mit dem Feld (Wert ersetzt)
  t = A().psSet(GY0, "typesetting", "font", "sans"); assert.match(t, /typesetting:\n  page_size: a5\n  font_size: 11   # Größe\n  formats:\n  - pdf\n  - epub\n  font: sans\nlimits:/);
  t = A().psSet(GY0, "typesetting", "formats", ["pdf"]); assert.match(t, /  font_size: 11   # Größe\n  formats:\n    - pdf\nlimits:/);
  t = A().psSet(GY0, "limits", "ai_budget_monthly", undefined); assert.doesNotMatch(t, /limits:/); assert.match(t, /epub\nstructure:/);
  t = A().psSet(GY0, "changes", "auto_merge", true); assert.match(t, /\nchanges:\n  auto_merge: true\n\nstructure:/);
  t = A().psSet(GY0, "workflow", "fact_checking_default", "requested"); assert.equal(t, GY0.replace("fact_checking_default: optional", "fact_checking_default: requested"));
  t = A().psSet("a: 1\ntypesetting: {font: sans}\nb: 2\n", "typesetting", "page_size", "a4"); assert.equal(ctx.window.jsyaml.load(t).typesetting.page_size, "a4"); assert.equal(ctx.window.jsyaml.load(t).b, 2);
  // Einstellungen: Formulardaten aus ghostwriter.yml, Vorgaben ergänzt
  let d = await A().psSettingsData(); assert.equal(d.FACT_CHECK_DEFAULT, "optional"); assert.equal(d.PAGE_SIZE, "a5"); assert.equal(d.FONT, "serif"); assert.equal(d.FONT_SIZE, "11"); assert.equal(d.TOC, "true"); assert.equal(d.UPDATES_AUTO, "true"); assert.equal(d.CHANGES_AUTO_MERGE, "false");
  assert.equal(d.LIMIT_BUDGET, "10"); assert.equal(d.LIMIT_MINUTES, ""); assert.equal(d.ACTIONS_BUDGET_FIELD, "1");
  // Speichern: nur das geänderte Feld, ein Commit, Kommentare bleiben
  const send = {fact_checking_default:"optional", typesetting:{page_size:"a5", font:"serif", font_size:11, title_page:true, imprint:true, toc:true, toc_depth:1}, updates:{auto:true}, changes:{auto_merge:false}, limits:{ai_budget_monthly:10, actions_minutes_monthly:null, actions_budget_monthly:null}};
  await A().psSave("settings", Object.assign(J(send), {typesetting:Object.assign(J(send.typesetting), {toc_depth:2})}));
  assert.deepEqual(J(calls.find(c => c.files)), {files:["ghostwriter.yml"], message:"Bucheinstellungen geändert", action:"project.settings.update"});
  assert.equal(files["ghostwriter.yml"], GY0.replace("  formats:\n", "  toc_depth: 2\n  formats:\n").replace("  page_size: a5\n  font_size", "  page_size: a5\n  font_size") .replace("  toc_depth: 2\n  formats:\n  - pdf\n  - epub\n", "  formats:\n  - pdf\n  - epub\n  toc_depth: 2\n"));
  assert.deepEqual(J(calls.at(-1)), {show:"project"}); assert.equal(ctx.S.msg.kind, "ok");
  // Nichts geändert: kein Commit, Hinweis
  ({ctx, files, calls} = make()); await A().psSave("settings", J(send)); assert.equal(calls.some(c => c.files), false); assert.match(ctx.S.msg.html, /Keine Änderungen/);
  // Wert gleich Vorgabe und nicht in der Datei: nicht ausgeschrieben; Limit entfernen (null), Limit setzen, Schalter
  await A().psSave("settings", {limits:{ai_budget_monthly:null, actions_minutes_monthly:2000}, updates:{auto:false}, changes:{auto_merge:true}, fact_checking_default:"requested", typesetting:{font:"serif", imprint:true}});
  const cfg = ctx.window.jsyaml.load(files["ghostwriter.yml"]); assert.deepEqual(J(cfg.limits), {actions_minutes_monthly:2000}); assert.deepEqual(J(cfg.updates), {auto:false}); assert.deepEqual(J(cfg.changes), {auto_merge:true}); assert.equal(cfg.workflow.fact_checking_default, "requested"); assert.equal(cfg.typesetting.font, undefined); assert.equal(calls.filter(c => c.files).length, 1);
  assert.match(files["ghostwriter.yml"], /^# Kommentar bleibt\n/); assert.match(files["ghostwriter.yml"], /current_phase: writing  # Phase/);
  // Ungültige Werte werden abgewiesen, nichts geschrieben
  for (const [bad, re] of [[{typesetting:{toc_depth:7}}, /toc_depth.*7.*nicht erlaubt/], [{typesetting:{page_size:"a3"}}, /page_size.*a3/], [{limits:{ai_budget_monthly:-1}}, /ai_budget_monthly.*kleiner als 0/], [{limits:{actions_minutes_monthly:1.5}}, /actions_minutes_monthly/]]){
    ({ctx, files, calls} = make()); await A().psSave("settings", bad); assert.equal(ctx.S.msg.kind, "err", JSON.stringify(bad)); assert.match(ctx.S.msg.html, re); assert.equal(calls.some(c => c.files), false); assert.equal(files["ghostwriter.yml"], GY0);
  }
  // Quellen: Werte lesen, nur geänderte Felder schreiben, Verzeichnis-Optionen erhalten
  ({ctx, files, calls} = make({files:{"ghostwriter.yml":GY_SRC}})); d = await A().psSettingsData(); assert.deepEqual([d.SOURCES_NOTES, d.SOURCES_STYLE, d.SOURCES_BIB_GROUP, d.SOURCES_BIB_SCOPE], ["footnotes", "notes", "book", "cited"]);
  await A().psSave("settings", {sources:{notes:"none", style:"numeric", bibliography:{scope:"all", group:"chapter"}}});
  assert.deepEqual(J(calls.find(c => c.files)), {files:["ghostwriter.yml"], message:"Bucheinstellungen geändert", action:"project.settings.update"});
  const srcCfg = ctx.window.jsyaml.load(files["ghostwriter.yml"]); assert.deepEqual(J(srcCfg.sources), {notes:"none", style:"numeric", bibliography:{enabled:true, scope:"all", group:"chapter", title:"Literatur"}}); assert.match(files["ghostwriter.yml"], /^# Quellen bleiben kommentiert\n/);
  // Quellen: Standardwerte schreiben nichts, unbekannte Werte werden abgewiesen
  ({ctx, files, calls} = make({files:{"ghostwriter.yml":GY_SRC}})); await A().psSettingsData(); await A().psSave("settings", {sources:{notes:"footnotes", style:"notes", bibliography:{scope:"cited", group:"book"}}}); assert.equal(calls.some(c => c.files), false); assert.match(ctx.S.msg.html, /Keine Änderungen/);
  ({ctx, files, calls} = make({files:{"ghostwriter.yml":GY_SRC}})); await A().psSettingsData(); await A().psSave("settings", {sources:{notes:"sometimes"}}); assert.equal(ctx.S.msg.kind, "err"); assert.match(ctx.S.msg.html, /sources\.notes/); assert.equal(calls.some(c => c.files), false); assert.equal(files["ghostwriter.yml"], GY_SRC);
  // Nur die Verzeichnisgruppe ändern: Umfang und Titel bleiben erhalten
  ({ctx, files, calls} = make({files:{"ghostwriter.yml":GY_SRC}})); await A().psSettingsData(); await A().psSave("settings", {sources:{bibliography:{group:"chapter"}}});
  assert.deepEqual(J(ctx.window.jsyaml.load(files["ghostwriter.yml"]).sources.bibliography), {enabled:true, scope:"cited", group:"chapter", title:"Literatur"});
  // Das Widget zeigt die Quellenfelder und sendet sie im Projekteinstellungs-Auftrag
  const widget = harness.read("vendor/gw-lite.js"); for (const id of ["gw-snotes", "gw-sstyle", "gw-sgroup", "gw-sscope"]) assert.match(widget, new RegExp(id)); assert.match(widget, /sources:\{notes:\$\('gw-snotes'\)\.value,style:\$\('gw-sstyle'\)\.value,bibliography:\{scope:\$\('gw-sscope'\)\.value,group:\$\('gw-sgroup'\)\.value\}\}/);
  // ghostwriter.yml inzwischen geändert (anderer Stand als beim Öffnen): nichts überschrieben
  ({ctx, files, calls} = make()); await A().psSettingsData(); files["ghostwriter.yml"] += "# fremd\n"; await A().psSave("settings", {typesetting:{toc_depth:2}}); assert.equal(ctx.S.msg.kind, "err"); assert.match(ctx.S.msg.html, /inzwischen an anderer Stelle geändert/); assert.equal(calls.some(c => c.files), false);
  // Ausgabeoptionen: Formular mit Werten, Rückseitentexte aus der Datei
  ({ctx, files, calls} = make()); const od = JSON.parse((await A().psOutputData()).OUTPUT_JSON); assert.equal(od.typesetting.page_size, "a5"); assert.deepEqual(od.typesetting.formats, ["pdf", "epub"]); assert.equal(od.blurb, "Alter Klappentext."); assert.equal(od.author_bio, "Alte Biografie."); assert.deepEqual(od.publication, {});
  // Speichern: nur geänderte Felder (Gruppen), Rückseite im selben Commit, null = entfernen, danach wieder das Formular
  await A().psSave("output", {typesetting:{font:"sans"}, publication:{publisher:"Selbstverlag", isbn_print:"978-3-16-148410-0"}, print:{profile:"kdp", paper:"cream"}, cover:{template:"modern", background:"#112233"}, blurb:"Neuer Klappentext.", author_bio:"Neue Biografie."});
  assert.deepEqual(J(calls.find(c => c.files)), {files:["ghostwriter.yml", "cover/rueckseite.md"], message:"Ausgabeoptionen geändert", action:"project.output.update"});
  const c2 = ctx.window.jsyaml.load(files["ghostwriter.yml"]); assert.equal(c2.typesetting.font, "sans"); assert.deepEqual(J(c2.publication), {publisher:"Selbstverlag", isbn_print:"978-3-16-148410-0"}); assert.deepEqual(J(c2.print), {profile:"kdp", paper:"cream"}); assert.deepEqual(J(c2.cover), {template:"modern", background:"#112233"});
  assert.equal(files["cover/rueckseite.md"], "# Rückseite des Umschlags\n\nEinleitung.\n\n## Klappentext\n\nNeuer Klappentext.\n\n## Über den Autor\n\nNeue Biografie.\n");
  assert.equal(calls.at(-1).form, "ausgabeoptionen"); assert.equal(ctx.S.msg.kind, "ok");
  // Feld entfernen (null) und Rückseite aus der Vorlage anlegen, wenn es sie noch nicht gibt
  const G2 = GY0.replace("structure:", "publication:\n  publisher: Alt\n  rights: Alle Rechte vorbehalten.\nstructure:"); ({ctx, files, calls} = make({files:{"ghostwriter.yml":G2}})); delete files["cover/rueckseite.md"];
  await A().psSave("output", {publication:{publisher:null}, blurb:"Erster Klappentext."}); assert.deepEqual(J(ctx.window.jsyaml.load(files["ghostwriter.yml"]).publication), {rights:"Alle Rechte vorbehalten."});
  assert.match(files["cover/rueckseite.md"], /## Klappentext\n\nErster Klappentext\.\n\n## Über die Autorin\n\n<Zwei, drei Sätze/);
  // Prüfungen aus validate_project.py: ISBN-Prüfziffer, Rückenbreite bei bod/custom, Papier nur bei kdp, cover-Format braucht ein Profil, fehlendes Bild
  assert.equal(A().psIsbnOk("978-3-16-148410-0"), true); assert.equal(A().psIsbnOk("978-3-16-148410-1"), false); assert.equal(A().psIsbnOk("0-306-40615-2"), true);
  for (const [bad, re] of [[{publication:{isbn_print:"978-3-16-148410-1"}}, /keine gültige ISBN/], [{print:{profile:"bod"}}, /Rückenbreite/], [{print:{profile:"bod", spine_mm:12, paper:"cream"}}, /nur für das Profil kdp/], [{typesetting:{formats:["pdf", "cover"]}}, /print\.profile fehlt/], [{cover:{image:"cover/x.jpg"}}, /cover\.image: cover\/x\.jpg fehlt/], [{cover:{background:"rot"}}, /background/], [{typesetting:{unbekannt:1}}, /unbekanntes Feld/]]){
    ({ctx, files, calls} = make()); await A().psSave("output", bad); assert.equal(ctx.S.msg.kind, "err", JSON.stringify(bad)); assert.match(ctx.S.msg.html, re, JSON.stringify(bad)); assert.equal(calls.some(c => c.files), false);
  }
  // Ohne lesbares Schema: Regeln der App gelten weiter, Hinweis in der Meldung
  ({ctx, files, calls} = make({noSchema:true})); await A().psSave("settings", {typesetting:{toc_depth:2}}); assert.equal(ctx.S.msg.kind, "ok"); assert.match(ctx.S.msg.html, /Schema des Buchs war nicht lesbar/);
  // Aktionen eingetragen, Öffnen zeigt die Widgets
  ({ctx, calls} = make()); for (const a of ["project.settings.open", "project.settings.update", "project.output.open", "project.output.update"]) assert.equal(typeof ctx.GW_PORTS.actions[a], "function", a);
  await ctx.GW_PORTS.actions["project.settings.open"](); assert.equal(calls.at(-1).form, "projekteinstellungen"); assert.equal(calls.at(-1).data.FIXED.length, 0); await ctx.GW_PORTS.actions["project.output.open"](); assert.equal(calls.at(-1).form, "ausgabeoptionen");
  // #1382: Buchangaben stehen in den Bucheinstellungen – Anbieter, Plugins und Widerspruch
  const extraKeys = Object.keys(buch().api.PS_EXTRA);
  for (const k of ["provider", "plugins", "consent"]) assert.ok(extraKeys.includes(k), "Buchformular fehlt: " + k);
  assert.equal(buch().api.PS_EXTRA.provider, "KI-Verbindung (Buch)"); assert.equal(buch().api.PS_EXTRA.plugins, "Plugins im Buch"); assert.equal(buch().api.PS_EXTRA.consent, "Cloud-Übertragung (Buch)");
  // Anbieter: Felder mit den Kennungen der bestehenden Buch-Logik, Herkunft genannt
  let b = buch(); await b.api.psExtraOpen("provider");
  assert.equal(b.ctx.S.view, "project-settings-extra");
  let h = b.els.app.innerHTML;
  assert.match(h, /KI-Verbindung \(Buch\)/, "Überschrift des Formulars");
  assert.match(h, /<select class="in" id="ki-prov">/, "Anbieterauswahl");
  assert.match(h, /<input id="ki-model" class="in" type="text" value="claude-x" placeholder="Modellname"/, "Modell des Buchs");
  assert.match(h, /Herkunft: aus Buch/);
  assert.equal(typeof b.els.psKiProvider.onsubmit, "function");
  // #1920: ein Reiter KI mit drei Abschnitten, jeder speichert weiter getrennt
  assert.match(h, /role="tablist" aria-label="Bucheinstellungen"/);
  assert.match(h, /class="set-tab on" role="tab" id="ps-tab-ki"/);
  for (const part of ["KI-Verbindungen des Buchs", "KI-Verbindung (Buch)", "KI-Angabe im Buch"]) assert.ok(h.includes(part), part);
  for (const id of ["psKiProviders", "psKiProvider", "psKiDisclosure"]) assert.equal(typeof b.els[id].onsubmit, "function", id);
  assert.deepEqual(J(b.api.PS_TABS.map(t => t.key)), ["general", "website", "ki", "rules", "analysis", "plugins", "consent"]);
  assert.equal(b.api.psTabOf("providers"), "ki"); assert.equal(b.api.psTabOf("provider"), "ki"); assert.equal(b.api.psTabOf("ai_disclosure"), "ki");
  assert.equal(b.api.psTabOf("plugins"), "plugins");
  const bar = b.api.psTabBar("ki");
  assert.match(bar, /aria-selected="true"[^>]*data-ps-tab="ki"/, "KI ist der aktive Reiter");
  assert.match(bar, /data-ps-tab="general"/);
  // Die drei KI-Abschnitte speichern über denselben Reiter-Zustand, aber getrennt; nach dem Speichern bleibt der Reiter stehen.
  b = buch({files:{"ghostwriter.yml":GY0.replace("structure:", "ai_providers:\n  default:\n    provider: anthropic\n    model: claude-x\nstructure:")}});
  await b.api.psExtraOpen("ki"); assert.equal(b.ctx.S.psExtra.kind, "ki");
  await b.api.psExtraSave("providers", {available:["anthropic"], services:{}, roles:{}}, {keep:true});
  assert.equal(b.ctx.S.msg.kind, "ok", b.ctx.S.msg.html); assert.equal(b.ctx.S.view, "project-settings-extra");
  assert.match(b.els.app.innerHTML, /id="ps-panel-ki"/);
  assert.deepEqual(J(b.calls.find(c => c.files)), {files:["ghostwriter.yml"], message:"KI-Verbindungen des Buchs geändert", action:"project.providers.update"});
  // afterRender: Reiterleiste oben, Schaltfläche „KI-Angabe im Buch“ entfällt
  b = buch(); b.ctx.document.createElement = fakeEl;
  const root = fakeEl("div"), disclosure = fakeEl("button"), form = fakeEl("form");
  disclosure.setAttribute("data-a", "project.ai_disclosure.open"); root.children.push(disclosure, form); disclosure.parentNode = root; form.parentNode = root;
  b.ctx.GW_PORTS.afterRender("projekteinstellungen", root);
  assert.equal(disclosure.removed, true, "Schaltfläche der KI-Angabe entfernt");
  assert.equal(root.children[0].className, "set-tabs ps-tabs");
  assert.match(root.children[0].innerHTML, /aria-selected="true"[^>]*data-ps-tab="general"/);
  assert.equal((root.children[0].innerHTML.match(/data-ps-tab=/g) || []).length, 7, "sieben Reiter");
  assert.equal(root.children[0].innerHTML.includes("data-ps-tab=\"ki\""), true);
  // Ungespeicherte Änderungen: der Wechsel fragt nach und bleibt bei „nein“ stehen
  b = buch(); b.ctx.S.view = "project-settings-extra"; b.ctx.S.psExtra = {dirty:true}; let asked = 0; b.ctx.confirm = () => { asked++; return false; };
  b.api.psTabGo("website"); assert.equal(asked, 1); assert.equal(b.ctx.S.view, "project-settings-extra");
  b.ctx.S.view = "project"; b.ctx.S.psGeneralDirty = true; b.ctx.S.psExtra = null; asked = 0;
  b.api.psTabGo("plugins"); assert.equal(asked, 1); assert.equal(b.ctx.S.view, "project");
  // Widerspruch: Schalter mit Zustand des Buchs und Zustimmung der Bibliothek
  b = buch({files:{"ghostwriter.yml":GY0 + "cloud_consent: false\n"}}); b.api.SET.aiLib = {cloud_consent:{granted:true, granted_by:"o"}};
  await b.api.psExtraOpen("consent");
  h = b.els.app.innerHTML;
  assert.match(h, /<input type="checkbox" name="optout" checked>/, "Widerspruch ist gesetzt");
  assert.match(h, /Die Zustimmung der Bibliothek gilt für alle Bücher und steht in <code>ai\.yml<\/code>: <b>erteilt von o<\/b>/, "Zustimmung der Bibliothek bleibt sichtbar");
  assert.match(h, /cloud_consent: false/);
  assert.match(h, /<input type="checkbox" data-act="lib-cloud-consent" checked>/, "Freigabe-Haken steht im Buch (#1238)");
  b = buch(); await b.api.psExtraOpen("consent"); assert.match(b.els.app.innerHTML, /<input type="checkbox" name="optout">/, "ohne Eintrag kein Widerspruch");
  assert.match(b.els.app.innerHTML, /<input type="checkbox" data-act="lib-cloud-consent">/, "Haken ohne Zustimmung nicht gesetzt");
  // Plugins: die Karte des Buchs mit Schaltern, ohne Formular
  b = buch({files:{"ghostwriter.yml":"project:\n  book_type: Reiseführer\nplugins:\n  film:\n    use_library: true\nstructure:\n  chapters: []\n", "ghostwriter-manifest.yml":"plugins:\n  defaults:\n    base: []\n"}});
  b.ctx.S.cfg.plugins = {film:{use_library:true}};   // der geladene Buchstand, wie ihn die App hält
  await b.api.psExtraOpen("plugins");
  h = b.els.app.innerHTML;
  assert.match(h, /<b>Plugins im Buch<\/b>/, "Plugin-Karte des Buchs");
  assert.match(h, /data-plugin="film" checked/);
  assert.match(h, /data-act="set-plugins-save"/, "Speichern der Auswahl bleibt erreichbar");
  assert.equal(b.els.psExtraForm, undefined, "kein Formular für Plugins");
  // #1766 (Q480): Website des Buchs – Felder und Sichtbarkeit je Kapitel/Abschnitt im Buchformular
  const GY_WEB = '# Bleibt\nproject:\n  title: Test\npublic:\n  show: true\n  content: approved\nstructure:\n  chapters:\n  - id: ch-01\n    title: Eins\n    path: chapters/01\n    status: approved\n    sections:\n    - id: sec-01-01\n      title: Erster\n      path: chapters/01/sections/01.md\n  - id: ch-02\n    title: Zwei\n    path: chapters/02\n    status: approved\n    sections:\n    - id: sec-02-01\n      title: Zweiter\n      path: chapters/02/sections/01.md\n';
  assert.equal(buch().api.PS_EXTRA.website, "Website (Buch)");
  b = buch({files:{"ghostwriter.yml":GY_WEB}}); await b.api.psExtraOpen("website");
  h = b.els.app.innerHTML;
  assert.match(h, /<input type="checkbox" name="show" checked> Buch auf der Website zeigen \(public\.show\)/, "Schalter für public.show fehlt oder ist nicht eingeschaltet");
  assert.match(h, /<select class="in" name="content">.*<option value="approved" selected>/, "Inhalt steht auf approved");
  assert.match(h, /name="dl_pdf"/); assert.match(h, /name="notices"/); assert.match(h, /name="license"/);
  assert.match(h, /Kapitel 1: Eins/); assert.match(h, /Kapitel 2: Zwei/); assert.match(h, /1\.1 Erster/); assert.match(h, /2\.1 Zweiter/);
  assert.match(h, /<select class="in" name="ch_1">/, "Sichtbarkeit je Kapitel");
  assert.match(h, /<select class="in" name="sec_1_0">/, "Sichtbarkeit je Abschnitt");
  assert.equal(b.ctx.S.view, "project-settings-extra");
  // Formularwerte werden als Änderungswunsch gesammelt (die Prüfung gegen das Buch macht psExtraSave)
  const wel = {show:{checked:true}, content:{value:"draft"}, dl_pdf:{checked:true}, dl_epub:{checked:false}, dl_docx:{checked:false},
    notices:{value:"Nicht zur Navigation\n\nZweiter Hinweis"}, license:{value:" CC BY 4.0 "}, select_pdf:{checked:false}, ch_0:{value:""}, sec_0_0:{value:"true"}, ch_1:{value:"false"}, sec_1_0:{value:""}};
  const wd = b.api.psExtraInput(b.ctx.S.psExtra, {elements:wel});
  assert.equal(wd.public.show, true); assert.equal(wd.public.content, "draft"); assert.deepEqual(J(wd.public.downloads), ["pdf"]);
  assert.equal(wd.public.license, " CC BY 4.0 ");
  assert.deepEqual(J(wd.visibility), [{id:"ch-01", value:null}, {id:"sec-01-01", value:true}, {id:"ch-02", value:false}, {id:"sec-02-01", value:null}]);
  // ohne Kapitel bleibt das Formular nutzbar
  b = buch(); await b.api.psExtraOpen("website"); assert.match(b.els.app.innerHTML, /name="show"/); assert.doesNotMatch(b.els.app.innerHTML, /name="ch_0"/);
  // #1792 (Q489): Regal-Schalter nur bei Buch in Reihe und nur, wenn das Schema public.standalone kennt
  b = buch({files:{"ghostwriter.yml":GY_WEB, "schemas/ghostwriter.schema.json":SCHEMA_STANDALONE}}); await b.api.psExtraOpen("website");
  assert.doesNotMatch(b.els.app.innerHTML, /name="standalone"/, "ohne Reihe kein Regal-Schalter");
  b = buch({files:{"ghostwriter.yml":GY_WEB, "schemas/ghostwriter.schema.json":SCHEMA_OHNE_STANDALONE}}); b.ctx.S.book.series = "ser-1"; await b.api.psExtraOpen("website");
  assert.doesNotMatch(b.els.app.innerHTML, /name="standalone"/, "ohne Schema-Feld kein Schalter");
  assert.match(b.els.app.innerHTML, /erscheint, sobald das Schema dieses Buchs <code>public\.standalone<\/code> kennt/);
  b = buch({files:{"ghostwriter.yml":GY_WEB.replace("  content: approved", "  content: approved\n  standalone: true"), "schemas/ghostwriter.schema.json":SCHEMA_STANDALONE}});
  b.ctx.S.book.series = "ser-1"; b.ctx.S.lib = {series:[{id:"ser-1", title:"Nordlicht", volumes:["buch/a"]}]};
  await b.api.psExtraOpen("website");
  h = b.els.app.innerHTML;
  assert.match(h, /<input type="checkbox" name="standalone" checked> Im Regal als Einzelbuch zeigen \(public\.standalone\)/, "Schalter mit dem Wert des Buchs");
  assert.match(h, /bleibt Band der Reihe/, "Hinweis: die Reihe bleibt erhalten");
  const wd2 = b.api.psExtraInput(b.ctx.S.psExtra, {elements:Object.assign({}, wel, {standalone:{checked:false}})});
  assert.equal(wd2.public.standalone, false, "Formular sendet den Regal-Schalter");
  assert.equal(wd.public.standalone, undefined, "ohne Reihe wird das Feld nicht angefasst");
  // #829 (Q613): Schalter „Auswahl als PDF anbieten“, nur wenn das Schema public.select_pdf kennt
  b = buch({files:{"ghostwriter.yml":GY_WEB, "schemas/ghostwriter.schema.json":SCHEMA_OHNE_SELECT_PDF}}); await b.api.psExtraOpen("website");
  assert.doesNotMatch(b.els.app.innerHTML, /name="select_pdf"/, "ohne Schema-Feld kein Schalter");
  assert.match(b.els.app.innerHTML, /erscheint, sobald das Schema dieses Buchs <code>public\.select_pdf<\/code> kennt/);
  const ohne = b.api.psExtraInput(b.ctx.S.psExtra, {elements:Object.assign({}, wel)});
  assert.equal(ohne.public.select_pdf, undefined, "ohne Schalter wird das Feld nicht angefasst");
  // Ein vorhandenes Feld geht dabei nicht verloren: die Änderungsliste lässt es stehen.
  const behalten = b.api.psWebChanges(b.ctx.window.jsyaml.load(GY_WEB.replace("  content: approved", "  content: approved\n  select_pdf: true")), ohne);
  assert.equal(behalten.changes.some(c => c.key === "select_pdf"), false, "vorhandenes public.select_pdf bleibt stehen");
  b = buch({files:{"ghostwriter.yml":GY_WEB.replace("  content: approved", "  content: approved\n  select_pdf: true"), "schemas/ghostwriter.schema.json":SCHEMA_SELECT_PDF}});
  await b.api.psExtraOpen("website");
  h = b.els.app.innerHTML;
  assert.match(h, /<input type="checkbox" name="select_pdf" checked> Auswahl als PDF anbieten \(public\.select_pdf\)/, "Schalter mit dem Wert des Buchs");
  assert.match(h, /ohne <code>pandoc<\/code> und <code>xelatex<\/code> entsteht keine Auswahl/, "Hinweis nennt die Voraussetzung");
  const mit = b.api.psExtraInput(b.ctx.S.psExtra, {elements:Object.assign({}, wel, {select_pdf:{checked:false}})});
  assert.equal(mit.public.select_pdf, false, "Formular sendet den Schalter");
  const an = b.api.psWebChanges(b.ctx.window.jsyaml.load(GY_WEB), b.api.psExtraInput(b.ctx.S.psExtra, {elements:Object.assign({}, wel, {select_pdf:{checked:true}})}));
  assert.deepEqual(J(an.changes.filter(c => c.key === "select_pdf")), [{top:"public", key:"select_pdf", value:true}], "eingeschaltet wird geschrieben");
  console.log("projekt-einstellungen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
