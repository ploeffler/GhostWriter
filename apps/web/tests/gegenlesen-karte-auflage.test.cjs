// Gegenlesen, Karte und Auflage in der Web-App (#1873 B). Aufruf: node apps/web/tests/gegenlesen-karte-auflage.test.cjs
// Die Karte wird gegen tests/data/karte_faelle.json geprüft: dieselben Fälle rechnet tests/test_app_karte.py mit
// scripts/places_map.py nach, damit App und Skript dasselbe zeigen.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", "..", f), "utf8");

function make(files, cfg, extra){
  const calls = [], ctx = Object.assign({
    S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a", editions:[]}, cfg:cfg || {}, idx:{}, struct:[], login:"anna", role:{write:true, approve:true}},
    window:{scrollTo(){}}, document:{addEventListener(){}, querySelector:() => null, querySelectorAll:() => []}, esc:s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])),
    plural:(n, a, b) => `${n} ${n === 1 ? a : b}`, deDate:iso => { const m = /(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? `${m[3]}.${m[2]}.${m[1]}` : ""; },
    slug:t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "ohne-titel",
    tagSlug:t => String(t).replace(/[äÄ]/g, "ae").replace(/[öÖ]/g, "oe").replace(/[üÜ]/g, "ue").replace(/ß/g, "ss").normalize("NFKD").replace(/[^\x00-\x7f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
    chapters:() => ((cfg && cfg.structure && cfg.structure.chapters) || []),
    btoa:s => Buffer.from(s, "binary").toString("base64"), atob:s => Buffer.from(s, "base64").toString("binary"),
    encPath:p => String(p).split("/").map(encodeURIComponent).join("/"),
    getFile: async p => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p]}; },
    crumbs(){}, busy(){}, msgBox:() => "", $:() => ({}), show:(v, a) => calls.push({show:v, a}), console,
    GW_PORTS:{git:{}}, rest:null, errText:e => (e && e.message) || String(e)
  }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(read("apps/web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = ctx.jsyaml || vm.runInContext("jsyaml", ctx);
  return {ctx, calls};
}
const plain = v => JSON.parse(JSON.stringify(v));
const throwsMsg = (fn, re, msg) => { let hit = null; try { fn(); } catch (e) { hit = (e && e.message) || String(e); } assert.ok(hit && re.test(hit), msg + ": " + hit); };
const load = (ctx, files, api) => vm.runInContext(files.map(f => read(f)).join("\n") + "\nthis.api = {" + api + "};", ctx);

const CHECKOUTS = `checkouts:
- id: GW-7F3A
  status: ausgecheckt
  bereich:
    chapters:
    - ch-1
    - ch-2
  gegenleser: Anna
  ausgecheckt_von: anna
  zeit: '2026-12-01T10:00:00+01:00'
  frist: '2026-12-05'
  commit: abc123
  abschnitte:
    sec-1: aa
- id: GW-9K2M
  status: beendet
  bereich:
    book: true
  gegenleser: Bernd
  zeit: '2026-11-01T10:00:00+01:00'
  beendet:
    zeit: '2026-11-20T10:00:00+01:00'
    von: anna
    grund: fertig
`;
const CFG = {project:{title_short:"Testbuch", current_edition:2}, structure:{chapters:[{id:"ch-1", title:"Anfang", sections:[{id:"sec-1"}]}, {id:"ch-2", title:"Ende", sections:[{id:"sec-2"}]}]}};

(async () => {
  /* ---- Gegenlesen: Checkout beenden ändert nur status und beendet ---- */
  let {ctx, calls} = make({"checkouts.yml":CHECKOUTS}, CFG);
  load(ctx, ["apps/web/gegenlesen-web.js"], "glEndText, glEndCheck, glScope, glDue, glReturn, glAufbau");
  const api = ctx.api;
  assert.equal(api.glScope({bereich:{chapters:["ch-1","ch-2"]}}), "Kapitel 1–2");
  assert.equal(api.glScope({bereich:{book:true}}), "ganzes Buch");
  assert.equal(api.glDue({frist:"2999-12-05"}).text, "Frist 05.12.2999", "künftige Frist ohne Zusatz");
  assert.ok(api.glDue({frist:"2020-01-01"}).late > 0);
  const ended = {zeit:"2026-12-24T10:00:00Z", von:"anna", grund:"Gegenlesen abgeschlossen", abgebrochen:false};
  const text = api.glEndText(CHECKOUTS, "GW-7F3A", ended);
  api.glEndCheck(CHECKOUTS, text, "GW-7F3A");   // nur status und beendet geändert
  const y = ctx.window.jsyaml.load(text);
  assert.equal(y.checkouts[0].status, "beendet");
  assert.equal(y.checkouts[0].beendet.grund, "Gegenlesen abgeschlossen");
  assert.equal(y.checkouts[0].gegenleser, "Anna", "übrige Angaben bleiben stehen");
  assert.equal(y.checkouts[1].status, "beendet", "anderer Eintrag unberührt");
  assert.equal(y.checkouts[1].beendet.grund, "fertig");
  assert.match(text, /^  status: beendet$/m);
  assert.match(text, /^    grund: Gegenlesen abgeschlossen$/m);
  throwsMsg(() => api.glEndText(CHECKOUTS, "GW-9K2M", ended), /schon beendet/, "beendeter Checkout");
  throwsMsg(() => api.glEndText(CHECKOUTS, "GW-XXXX", ended), /steht nicht in checkouts.yml/, "unbekannte Kennung");
  throwsMsg(() => api.glEndCheck(CHECKOUTS, CHECKOUTS.replace("gegenleser: Anna", "gegenleser: Carla"), "GW-7F3A"), /nicht sicher ändern/, "fremde Änderung");
  assert.equal(ctx.window.jsyaml.load(api.glEndText(CHECKOUTS, "GW-7F3A", Object.assign({}, ended, {abgebrochen:true}))).checkouts[0].status, "abgebrochen");

  /* ---- Rückgabe einchecken und Aufbau übernehmen: Datei ablegen, Action starten ---- */
  const pushed = [], started = [];
  ({ctx} = make({"checkouts.yml":CHECKOUTS}, CFG, {
    prepareWork: async () => "ghostwriter/buch/a", needWrite(){}, roleWhy:() => "",
    rest: async (m, p, body) => { if (/git\/ref\/heads/.test(p)) return {object:{sha:"head1"}}; if (/git\/commits\//.test(p)) return {tree:{sha:"tree1"}};
      if (/git\/blobs$/.test(p)){ pushed.push({path:"blob", body}); return {sha:"blob1"}; } if (/git\/trees$/.test(p)){ pushed.push({path:"tree", body}); return {sha:"tree2"}; }
      if (/git\/commits$/.test(p)){ pushed.push({path:"commit", body}); return {sha:"commit1"}; } pushed.push({path:p, body}); return {}; },
    GW_PORTS:{agent:"GhostWriter Web-App", git:{dispatch: async (file, ref, inputs) => started.push({file, ref, inputs})}}
  }));
  load(ctx, ["apps/web/gegenlesen-web.js"], "glReturn, glAufbau, glPushDatei");
  const bytes = new Uint8Array([80, 75, 3, 4]);   // ZIP-Anfang wie in einer DOCX
  const problem = await ctx.api.glReturn({file:{name:"Rückgabe Anna.docx", size:bytes.length, arrayBuffer:async () => bytes.buffer}, checkout:"GW-7F3A"});
  assert.equal(problem, "");
  const tree = pushed.find(x => x.path === "tree").body.tree[0];
  assert.equal(tree.path, ".ghostwriter/eingang/R-ckgabe-Anna.docx", "Dateiname bereinigt, im Eingang abgelegt");
  assert.equal(pushed.find(x => x.path === "blob").body.encoding, "base64");
  assert.equal(started[0].file, "checkin.yml");
  assert.equal(started[0].ref, "ghostwriter/buch/a");
  assert.deepEqual(plain(started[0].inputs), {aufgabe:"einchecken", dateien:".ghostwriter/eingang/R-ckgabe-Anna.docx", checkout:"GW-7F3A", ordner:"", ids:"", dry_run:"false"});
  assert.match(await ctx.api.glReturn({file:{name:"leer", size:21 * 1024 * 1024, arrayBuffer:async () => bytes.buffer}}), /größer als 20 MB/);
  assert.match(await ctx.api.glReturn({}), /Bitte eine Rückgabe wählen/);
  await ctx.api.glAufbau({folder:"checkouts/GW-7F3A/rueckgabe-2026-12-01", ids:["a-001", "a-003"]});
  assert.deepEqual(plain(started[1].inputs), {aufgabe:"aufbau", dateien:"", checkout:"", ordner:"checkouts/GW-7F3A/rueckgabe-2026-12-01", ids:"a-001,a-003", dry_run:"false"});
  assert.match(await ctx.api.glAufbau({folder:"checkouts/GW-7F3A/rueckgabe-2026-12-01", ids:[]}), /mindestens eine Aufbau-Änderung/);
  assert.match(await ctx.api.glAufbau({folder:"../fremd", ids:["a-001"]}), /Bitte eine Rückgabe wählen/);

  /* ---- Karte: dieselben Zahlen und dasselbe SVG wie scripts/places_map.py ---- */
  const fx = JSON.parse(read("tests/data/karte_faelle.json"));
  ({ctx} = make({"story/places.yml":fx.places, "story/chronology.yml":fx.chronology}, fx.cfg));
  load(ctx, ["apps/web/zeitleiste-web.js", "apps/web/karte-web.js"], "karteData, ktLayout, ktSvg, ktNice, ktCoord, ktSelect, ktRoutes");
  const cases = {alle:{}, figur:{character:"char-b"}, kapitel:{chapter:"ch-2"}, zeitraum:{from:"1944-06", to:"1944-07"}};
  for (const [name, opt] of Object.entries(cases)){
    const want = fx.faelle[name], d = await ctx.api.karteData(opt);
    assert.deepEqual(plain(d.places.map(p => p.id)), want.with_pos, name + ": Orte mit Lage");
    assert.deepEqual(plain(d.without.map(p => p.id)), want.without, name + ": Orte ohne Koordinate");
    assert.equal(d.stations.length, want.stations.length, name + ": Stationen");
    assert.equal(d.svg, want.svg, name + ": SVG wie places_map.py");
  }
  assert.equal(ctx.api.ktNice(3.4), 2); assert.equal(ctx.api.ktNice(0.7), 0.5); assert.equal(ctx.api.ktNice(1200), 1000);
  assert.equal(ctx.api.ktCoord({lat:48.2089, lon:16.3725}), "48°12,5′ N, 16°22,3′ E");
  const d0 = await ctx.api.karteData({});
  assert.equal(d0.places.find(p => p.id === "pl-2").source, "aus der Vorlage");
  assert.equal(d0.places.find(p => p.id === "pl-2").accuracy, "±2 km");
  assert.equal(d0.routes[0].name, "Anna");
  assert.equal(d0.routes[0].places, "Wien → Prag → Erfundenes Dorf");
  // ohne Orte mit Lage: leeres SVG, kein Fehler
  ({ctx} = make({"story/places.yml":"places:\n  - {id: pl-9, name: Irgendwo}\n"}, CFG));
  load(ctx, ["apps/web/zeitleiste-web.js", "apps/web/karte-web.js"], "karteData, ktLayout");
  const leer = await ctx.api.karteData({});
  assert.equal(leer.svg, ""); assert.deepEqual(plain(leer.places), []); assert.deepEqual(plain(leer.without.map(p => p.id)), ["pl-9"]);
  assert.equal(ctx.api.ktLayout([], 900), null);

  /* ---- Auflage: Prüfung und Paket ---- */
  ({ctx} = make({}, CFG));
  load(ctx, ["apps/web/auflage-web.js"], "auCheck, auDefaults, auEditionNo, auflageCreate, auflageView");
  ctx.S.idx = {chapters:[{id:"ch-1", number:1, title:"Anfang", status:"approved", markers:{quelle:1}, sections:[{id:"sec-1", number:"1.1", title:"A", status:"approved"}, {id:"sec-2", number:"1.2", title:"B", status:"draft"}]},
    {id:"ch-2", number:2, title:"Ende", status:"draft", markers:{}, sections:[{id:"sec-2", number:"2.1", title:"B", status:"draft"}]}],
    matter:[{id:"mat-1", title:"Widmung", status:"approved", markers:{medizin:2}}]};
  const problems = await ctx.api.auCheck();
  assert.equal(problems.length, 3, problems.join(" | "));
  assert.match(problems[0], /Kapitel 1 „Anfang“ ist abgeschlossen, enthält aber nicht abgeschlossene Abschnitte: 1\.2 „B“/);
  assert.match(problems[1], /Offene Marker in Kapitel 1 „Anfang“: Quelle prüfen \(1\)/);
  assert.match(problems[2], /Offene Marker in „Widmung“: Medizin prüfen \(2\)/);
  assert.equal(ctx.api.auEditionNo(), 3, "nächste Auflage aus current_edition");
  assert.equal(ctx.api.auDefaults().name, "Testbuch – Auflage 3");
  assert.equal(ctx.api.auDefaults().tag, "testbuch-auflage-3");
  ctx.S.idx = {chapters:[{id:"ch-1", number:1, title:"Anfang", status:"approved", markers:{}, sections:[{id:"sec-1", number:"1.1", title:"A", status:"approved"}]}], matter:[]};
  assert.deepEqual(plain(await ctx.api.auCheck()), [], "abgeschlossen, freigegeben, ohne Marker: kein Hindernis");
  ctx.S.idx = {};
  assert.match((await ctx.api.auCheck())[0], /Übersichtsdatei des Buchs/);
  // die Aktionen der eigenen Ansichten sind angemeldet
  for (const a of ["edition.create", "edition.create.open"]) assert.equal(typeof vm.runInContext(`GW_PORTS.actions["${a}"]`, ctx), "function", a);
  assert.equal(typeof vm.runInContext("GW_PORTS.views.auflage", ctx), "function");
  // Einstiege in der Projektübersicht (#1873 B): Karte, Checkouts, Auflage ohne Chat
  const card = await vm.runInContext("GW_PORTS.workCards()", ctx);
  for (const act of ["view.map", "view.checkouts", "edition.create.open"]) assert.ok(card.includes(`data-act="${act}"`), act);
  ctx.S.book = null; assert.equal(await vm.runInContext("GW_PORTS.workCards()", ctx), "", "ohne Buch keine Karte");
  // Anlegen: Branch, zwei Dateien, Änderungspaket
  const branch = [], files = [], prs = [], queries = [];
  let openPRs = [];
  ({ctx} = make({"ghostwriter.yml":"project:\n  title_short: Testbuch  # bleibt\n  current_edition: 2\n"}, CFG, {
    needWrite(){}, roleWhy:() => "",
    getFile: async () => ({text:"project:\n  title_short: Testbuch  # bleibt\n  current_edition: 2\n"}),
    setProjectFields:(text, fields) => text.replace(/current_edition: \d+/, "current_edition: " + fields.current_edition),
    show:(v) => calls.push({show:v}),
    GW_PORTS:{agent:"GhostWriter Web-App", git:{listPRs:async q => { queries.push(q); return openPRs; }, createBranch:async (n, from) => branch.push({n, from}), pushFiles:async (b, f, m, a) => files.push({b, f, m, a}), createPR:async p => prs.push(p)}}
  }));
  load(ctx, ["apps/web/auflage-web.js"], "AU, auflageCreate");
  ctx.S.idx = {chapters:[{id:"ch-1", number:1, title:"Anfang", status:"approved", markers:{}, sections:[{id:"sec-1", number:"1.1", title:"A", status:"approved"}]},
    {id:"ch-2", number:2, title:"Ende", status:"approved", markers:{}, sections:[{id:"sec-2", number:"2.1", title:"B", status:"approved"}]}], matter:[]};
  const r = await ctx.api.auflageCreate({name:"Testbuch – Auflage 3", tag:"testbuch-auflage-3", date:"2026-12-24", formats:["pdf", "epub"], notes:"- Kapitel 2 überarbeitet"});
  assert.ok(r !== false, "angelegt, danach die Projektübersicht");
  assert.deepEqual(plain(branch), [{n:"ghostwriter/auflagen/buch/a/auflage-3", from:"buch/a"}], "Paketname trägt das Buch (#1940)");
  assert.equal(queries[0].base, "buch/a", "Suche nach offenen Paketen nur im Buch");
  assert.equal(files[0].f[0].path, "ghostwriter.yml");
  assert.match(files[0].f[0].content, /current_edition: 3/);
  assert.match(files[0].f[0].content, /# bleibt/, "Kommentare bleiben stehen");
  assert.equal(files[0].f[1].path, "editions/auflage-3.md");
  assert.match(files[0].f[1].content, /^# Auflage 3: Testbuch – Auflage 3/);
  assert.match(files[0].f[1].content, /- Tag: `testbuch-auflage-3`/);
  assert.match(files[0].f[1].content, /- Formate: pdf, epub/);
  assert.match(files[0].f[1].content, /## Release Notes\n\n- Kapitel 2 überarbeitet/);
  assert.equal(files[0].m, "Auflage 3 vorbereitet");
  assert.equal(files[0].a, "edition.create");
  assert.equal(prs[0].title, "Auflage 3: Testbuch – Auflage 3");
  assert.equal(prs[0].base, "buch/a");
  // ohne Freigabe oder mit offenem Paket: nichts anlegen
  assert.match(await ctx.api.auflageCreate({name:"X", tag:"x", date:"24.12.2026"}), /JJJJ-MM-TT/);
  assert.match(await ctx.api.auflageCreate({name:"X", tag:"x", date:"2026-12-24", formats:[]}), /mindestens ein Format/);
  // Offenes Paket eines anderen Buchs blockiert nicht, ein eigenes schon (#1940)
  openPRs = [{number:7, title:"Auflage 3: anderes Buch", base:{ref:"buch/anders"}, head:{ref:"ghostwriter/auflagen/buch/anders/auflage-3"}}];
  await ctx.api.auflageCreate({name:"Testbuch – Auflage 3", tag:"testbuch-auflage-3", date:"2026-12-24", formats:["pdf"]});
  assert.equal(branch.length, 2, "Paket eines anderen Buchs zählt nicht");
  assert.equal(branch[1].n, "ghostwriter/auflagen/buch/a/auflage-3");
  openPRs = [{number:8, title:"Auflage 3: Testbuch – Auflage 3", base:{ref:"buch/a"}, head:{ref:"ghostwriter/auflagen/buch/a/auflage-3"}}];
  await ctx.api.auflageCreate({name:"Testbuch – Auflage 3", tag:"testbuch-auflage-3", date:"2026-12-24", formats:["pdf"]});
  assert.equal(branch.length, 2, "eigenes offenes Paket blockiert");
  assert.match(ctx.api.AU.msg, /schon ein Änderungspaket offen \(#8\)/);
  openPRs = [];
  ctx.S.idx = {chapters:[]};
  await ctx.api.auflageCreate({name:"X", tag:"x", date:"2026-12-24", formats:["pdf"]});
  assert.equal(branch.length, 2, "ohne Voraussetzungen kein Paket");
  console.log("gegenlesen-karte-auflage.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
