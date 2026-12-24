// Figurengespräch in der Web-App (#431, #1624, #1891): Steuerkarte, Gesprächsansicht und die Aktionen character.talk.*
// Aufruf: node apps/web/tests/figuren-gespraech.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "figuren-chat-web.js"), "utf8");

const KAPITEL = [
  {id:"kap-1", title:"Ankunft", sections:[{id:"sec-1-1", title:"Hafen", path:"manuskript/01/01.md"}, {id:"sec-1-2", title:"Nacht", path:"manuskript/01/02.md"}]},
  {id:"kap-2", title:"Streit", sections:[{id:"sec-2-1", title:"Bruch", path:"manuskript/02/01.md"}]}
];
const FIGUREN = [{id:"char-anna", name:"Anna", path:"characters/char-anna.md"}, {id:"char-bert", name:"Bert", path:"characters/char-bert.md"}];

const parse = t => { try { return typeof t === "object" ? t : JSON.parse(t); } catch (e) { return {}; } };

function make(o){
  o = o || {};
  const store = new Map(), prList = [], calls = {push:[], branch:[], pr:[], commits:[], sends:[], ansicht:[]};
  const dateien = Object.assign({
    "manuskript/01/01.md":{characters:["char-anna"]},
    "manuskript/01/02.md":{characters:[]},
    "manuskript/02/01.md":{characters:["char-anna"]},
    "story/timeline.yml":{events:[
      {id:"ereignis-1", section:"sec-1-1", characters:["char-anna"]},   // belegt
      {id:"ereignis-2", section:"sec-1-1"},                              // angenähert (Anna tritt auf)
      {id:"ereignis-3", section:"sec-1-2"},                              // angenähert (Anna tritt nicht auf → zählt nicht)
      {id:"ereignis-4", section:"sec-2-1", characters:["char-anna"]}     // nach der Stelle → nicht gezählt
    ]}
  }, o.dateien || {});
  const charText = o.charText || "---\nid: char-anna\nname: Anna\ntraits:\n  - mutig\nseries_knowledge:\n  volumes:\n    - 1\n  blocked:\n    - sec-2-1\n---\n\n## Beschreibung\nSie ist wach.\n";
  const ctx = {
    console, Promise, setTimeout, JSON, Math, Date, Number, String, Object, Array, Map, Set, RegExp, TextEncoder,
    window:{crypto:globalThis.crypto, jsyaml:{load:t => parse(t), dump:o => JSON.stringify(o)}},
    store:{get:k => (store.has(k) ? store.get(k) : null), set:(k, v) => store.set(k, v)},
    S:{owner:"o", repo:"r", book:{branch:"buch/anna"}, cfg:{characters:FIGUREN}},
    GW_PORTS:{actions:{}, git:{
      getFile:async p => ({text:"", commit:"a".repeat(40)}),
      listDir:async () => [],
      listPRs:async () => prList,
      createBranch:async (name, from) => { calls.branch.push({name, from}); },
      pushFiles:async (branch, files, message) => { calls.push.push({branch, files, message}); },
      createPR:async p => { calls.pr.push(p); prList.push({head:{ref:p.head}, base:{ref:p.base}}); }
    }},
    chapters:() => KAPITEL, charItems:() => FIGUREN,
    charFile:async () => charText, charParts:t => {
      const m = /^---\n([\s\S]*?)\n---\n/.exec(t);
      const head = m ? {id:"char-anna", name:"Anna", traits:["mutig"], series_knowledge:{volumes:[1], blocked:["sec-2-1"]}} : {};
      return {head, desc:"Sie ist wach.", notes:""};
    },
    charApply:(head, desc, notes, d) => ({text:JSON.stringify(d), head, desc, notes}),
    front:t => parse(t),
    getFile:async p => ({text:JSON.stringify(dateien[p] || {})}),
    pool:async (list, n, fn) => Promise.all(list.map(fn)),
    commit:async (files, message, opts) => { calls.commits.push({files, message, opts}); return {pr:{number:7, url:"u"}}; },
    changed:(files, orig) => Object.entries(files).filter(([p, c]) => c !== orig[p]).map(([path, content]) => ({path, content})),
    needWrite(){}, savedMsg:(what, r) => ({kind:"ok", html:what + (r && r.nothing ? " (nichts)" : "")}),
    failMsg:e => ({kind:"err", html:"Nicht gespeichert: " + (e && e.message)}), errText:e => String((e && e.message) || e),
    esc:s => String(s), plural:(n, a, b) => n + " " + (n === 1 ? a : b), tagSlug:t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
    loadSeries:async () => o.serie === null ? null : ({id:"ser-1", volumes:["buch/anna", "buch/bert"]}),
    refImages:async () => [], portraitOf:() => null, portraitData:async () => "",
    gwAntwortWeg:() => o.weg || "direkt", gwAntwortSystem:() => "system",
    gwAntwortVerlauf:(v, f) => (v || []).concat([{role:"user", content:f}]),
    gwAntwortZug:async (prompt, opts) => { calls.sends.push({prompt, opts}); return {text:o.antwort || ""}; },
    figureChatDirektPrompt:(n, t, c) => "Figurengespräch " + n + "\n\n" + c + "\n\nFrage:\n" + t,
    figureChatDirektSystem:() => "system", figureChatVisible:m => m,
    ohStartFigure:async (id, name, text, ctx2) => { calls.sends.push({id, text, ctx:ctx2}); return "conv"; },
    ohStatusFigure:async () => ({state:"idle", text:"", messages:[]}), ohRunning:() => false,
    ohFigureGet:() => null, ohSessionRecord:async () => null, ohSend:async () => {},
    show(){}, form(){}, widget(){}, busy(){}, crumbs(){}, applyNa(){}, charEditData:async () => ({}), Element:undefined
  };
  /* Die Anekdotenansicht meldet sich vor dem Laden an; die Steuerkarte darf sie nur ohne Text erreichen. */
  if (o.anecdote) ctx.GW_PORTS.actions["anecdote.capture"] = () => { calls.ansicht.push("anekdoten"); };
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {talkPlaces, talkUntilText, talkParseYield, talkApplyPatch, talkCardData, talkContext," +
    " talkActiveContext, talkKnowledgeText, talkSessionId, talkBackup, talkStart, talkApply, talkState, talkNote, talkClear," +
    " talkViewData, talkEnd, talkCapture, talkCollect, GW_PORTS};", ctx);
  return {ctx, api:ctx.api, calls, store};
}

const json = v => JSON.parse(JSON.stringify(v));

(async () => {
  // Stelle im Buch: Kapitel und Abschnitte, Werte wie characters.py interview --bis
  {
    const {api} = make();
    assert.equal(json(api.talkPlaces()).map(p => p.P_VALUE).join(","), "1,1.1,1.2,2,2.1");
    assert.equal(api.talkPlaces()[0].P_LABEL, "bis Ende Kapitel 1: Ankunft");
    assert.equal(api.talkPlaces()[1].P_LABEL, "1.1 Hafen");
    assert.equal(api.talkUntilText(""), "ganzes Buch");
    assert.equal(api.talkUntilText("2"), "bis Ende Kapitel 2: Streit");
    assert.equal(api.talkUntilText("9"), "9");
  }

  // Spoilergrenze steht in jeder Frage, und der Wissensstand endet an der Stelle
  {
    const {api} = make();
    assert.match(api.talkContext("1.1"), /bis 1\.1 Hafen/);
    assert.match(api.talkContext("1.1"), /Spoilerschutz/);
    assert.equal(api.talkContext(""), "Wissensstand: das ganze Buch.");
    // 1.1: ereignis-1 belegt, ereignis-2 angenähert; ereignis-3 (Anna fehlt) und ereignis-4 (danach) zählen nicht
    assert.equal(await api.talkKnowledgeText({id:"char-anna"}, "1.1"), "2 Ereignisse (1 belegt, 1 angenähert)");
    // 1.2: ereignis-3 bleibt außen vor, weil Anna dort nicht auftritt
    assert.equal(await api.talkKnowledgeText({id:"char-anna"}, "1.2"), "2 Ereignisse (1 belegt, 1 angenähert)");
    // ganzes Kapitel 2: das spätere Ereignis kommt hinzu
    assert.equal(await api.talkKnowledgeText({id:"char-anna"}, "2"), "3 Ereignisse (2 belegt, 1 angenähert)");
  }

  // Ausbeute lesen: JSON im Codeblock, im Fließtext, Unbrauchbares wird verworfen
  {
    const {api} = make();
    const gut = api.talkParseYield('Hier die Ausbeute:\n```json\n{"insights":[{"field":"traits","text":"misstrauisch"},{"field":"quatsch","text":"x"}],"fund":{"kind":"anekdote","target":"anekdoten/","text":"Der Hafen"}}\n```');
    assert.equal(json(gut.insights).length, 1);
    assert.equal(gut.insights[0].field, "traits");
    assert.equal(gut.fund.kind, "anekdote");
    assert.equal(api.talkParseYield('{"insights":[{"field":"voice","text":"knapp"}]}').insights[0].text, "knapp");
    assert.equal(api.talkParseYield("Keine Vorschläge."), null);
    assert.equal(api.talkParseYield('{"insights":[],"fund":null}'), null);
    assert.equal(api.talkParseYield('{"insights":[{"field":"traits","text":""}]}'), null);
  }

  // Übernehmen: nur Angekreuztes, Listenfelder ergänzen, Textfelder ersetzen
  {
    const {api} = make();
    const patch = api.talkApplyPatch({traits:["mutig"]}, [{field:"traits", text:"misstrauisch, mutig"}, {field:"voice", text:"knapp"}, {field:"unbekannt", text:"x"}, {field:"notes", text:""}]);
    assert.equal(patch.traits, "mutig, misstrauisch");
    assert.equal(patch.voice, "knapp");
    assert.equal("unbekannt" in patch, false);
    assert.equal("notes" in patch, false);
  }

  // Ohne Haken wird nichts geschrieben
  {
    const {api, calls} = make();
    api.talkState().figure = "char-anna";
    await api.talkApply({figure:"char-anna", choices:[]});
    assert.equal(calls.commits.length, 0, "ohne Auswahl kein Commit");
    await api.talkApply({figure:"char-anna", choices:[{field:"traits", text:"misstrauisch"}]});
    assert.equal(calls.commits.length, 1, "mit Auswahl ein Commit");
    assert.equal(calls.commits[0].opts.action, "character.talk.apply");
    assert.equal(calls.commits[0].files[0].path, "characters/char-anna.md");
  }

  // Gespräch beginnen: Zustand gesetzt, Frage mit Spoilergrenze hinaus
  {
    const {api, calls} = make();
    await api.talkStart({figure:"Anna", until:"1.1"});
    assert.equal(api.talkState().figure, "char-anna");
    assert.equal(api.talkState().until, "1.1");
    assert.equal(api.talkState().phase, "active");
    assert.equal(calls.sends.length, 1);
    assert.match(calls.sends[0].opts.messages.slice(-1)[0].content, /bis 1\.1 Hafen/);
    // die Grenze gilt auch für Fragen aus dem Chatfeld
    assert.match(api.talkActiveContext("char-anna"), /bis 1\.1 Hafen/);
    assert.equal(api.talkActiveContext("char-bert"), "");
  }

  // Steuerkarte: Serienwissen aus dem Reihenband, Figur der Wahl zuerst, Phase aus dem Zustand
  {
    const {api} = make();
    api.talkState().figure = "char-bert"; api.talkState().until = "1.1"; api.talkState().phase = "active";
    const d = await api.talkCardData();
    assert.equal(d.TALK_PHASE, "active");
    assert.equal(d.TALK_FIGURE_NAME, "Bert");
    assert.equal(d.TALK_UNTIL_TEXT, "1.1 Hafen");
    assert.equal(d.SK_ENABLED, "1");
    assert.equal(d.SK_VOLUME_LIST, "1");
    assert.equal(d.SK_BLOCKED, "sec-2-1");
    assert.equal(json(d.SK_VOLUMES).map(v => v.SKV_N).join(","), "1,2");
    assert.match(d.SK_VOLUMES[0].SKV_LABEL, /dieser Band/);
    assert.equal(d.FIGURES[0].F_ID, "char-bert", "die gewählte Figur steht oben");
  }

  // Sitzungssicherung: Branch, Manifest und Verlauf wie scripts/chat_backup.py, ein Paket
  {
    const {api, calls} = make();
    api.talkState().figure = "char-anna"; api.talkState().until = "1.1"; api.talkState().at = Date.UTC(2026, 11, 24, 7, 30);
    api.talkNote("char-anna", "user", "du", "Wie war der Hafen?");
    api.talkNote("char-anna", "assistant", "Anna", "Laut und salzig.");
    const r = await api.talkBackup({id:"char-anna", name:"Anna"});
    assert.equal(r.session, "figur-anna-20261224-0730");
    assert.equal(r.branch, "ghostwriter/chat/figur-anna-20261224-0730");
    assert.equal(calls.branch[0].name, r.branch);
    assert.equal(calls.branch[0].from, "buch/anna");
    const pfade = calls.push[0].files.map(f => f.path);
    assert.equal(pfade.join("|"), [
      `conversations/${r.session}/session.json`,
      `conversations/${r.session}/conversation/latest.json`,
      `conversations/${r.session}/conversation/${require("node:crypto").createHash("sha256").update(calls.push[0].files[1].content, "utf8").digest("hex")}.json`
    ].join("|"), "Verlauf und Prüfwert-Ablage nebeneinander");
    const info = JSON.parse(calls.push[0].files[0].content);
    assert.equal(info.format_version, 1);
    assert.equal(info.base, "buch/anna");
    assert.equal(info.session, r.session);
    assert.equal(info.context.figure, "Anna");
    const conv = JSON.parse(calls.push[0].files[1].content);
    assert.equal(conv.messages.length, 2);
    assert.equal(conv.messages[0].role, "user");
    assert.equal(conv.messages[1].role, "assistant");
    assert.equal(calls.pr.length, 1);
    assert.equal(calls.pr[0].base, "buch/anna");
    assert.match(calls.pr[0].title, /^Chat-Sicherung: figur-anna-/);
    // zweite Sicherung derselben Sitzung schreibt denselben Branch fort, ohne zweites Paket
    await api.talkBackup({id:"char-anna", name:"Anna"});
    assert.equal(calls.branch.length, 1, "kein zweiter Branch");
    assert.equal(calls.pr.length, 1, "kein zweites Paket");
    assert.equal(calls.push.length, 2);
    assert.match(calls.push[1].message, /fortgeschrieben/);
  }

  // Ohne Beitrag wird nicht gesichert
  {
    const {api, calls} = make();
    api.talkClear();
    let fehler = null;
    try { await api.talkBackup({id:"char-anna", name:"Anna"}); } catch (e) { fehler = e; }
    assert.match(String(fehler && fehler.message), /keinen Gesprächsbeitrag/);
    assert.equal(calls.push.length, 0);
  }

  // Gesprächsansicht: Verlauf und Ausbeute
  {
    const {api} = make();
    api.talkState().figure = "char-anna"; api.talkState().until = "1.1";
    api.talkNote("char-anna", "user", "du", "Wie war der Hafen?");
    api.talkNote("char-anna", "assistant", "Anna", "Laut und salzig.");
    const d = await api.talkViewData();
    assert.equal(d.TA_FIGURE_NAME, "Anna");
    assert.equal(d.TA_EMPTY, "");
    assert.equal(json(d.TURNS).map(t => t.T_ROLE).join(","), "author,figure");
    assert.equal(d.TURNS[1].T_NAME, "Anna");
    assert.match(d.TA_DATE_TEXT, /^Gespräch vom \d\d\.\d\d\.\d{4}$/);
  }

  // Fundstück: eigene Stufe, Übernehmen mit Klick, Verwerfen schreibt nichts
  {
    const antwort = '{"insights":[{"field":"voice","text":"knapp"}],"fund":{"kind":"anekdote","target":"anekdoten/","text":"Am Hafen verlor er den Hut."}}';
    const {api, calls} = make({antwort});
    await api.talkStart({figure:"Anna", until:"1.1"});
    await api.talkEnd();
    assert.equal(api.talkState().phase, "fund", "ein Fundstück bekommt seine eigene Stufe");
    assert.equal(api.talkState().fund.kind, "anekdote");
    await api.talkCapture({figure:"char-anna", kind:"anekdote", target:"anekdoten/", text:"Am Hafen verlor er den Hut.", decision:"apply"});
    assert.equal(calls.commits.length, 1);
    const datei = calls.commits[0].files[0];
    assert.match(datei.path, /^anekdoten\/anek-001-[a-z0-9-]+\.yml$/);
    const anek = JSON.parse(datei.content);
    assert.equal(anek.id, datei.path.slice("anekdoten/".length, -".yml".length), "Dateiname ist die Id");
    for (const k of ["id", "titel", "text", "erfasst_am"]) assert.ok(anek[k], "Pflichtfeld " + k);
    assert.deepEqual(Object.keys(anek).sort(), ["erfasst_am", "id", "quelle", "text", "titel"], "nur Felder des Schemas");
    assert.equal(calls.commits[0].opts.action, "character.talk.capture");
    assert.equal(api.talkState().fund, null);
    assert.equal(api.talkState().phase, "insights");
  }
  {
    const antwort = '{"insights":[],"fund":{"kind":"widerspruch","target":"widerspruch","text":"Er war schon einmal dort."}}';
    const {api, calls} = make({antwort});
    await api.talkStart({figure:"Anna", until:""});
    await api.talkEnd();
    assert.equal(api.talkState().phase, "fund");
    await api.talkCapture({figure:"char-anna", kind:"widerspruch", target:"widerspruch", text:"Er war schon einmal dort.", decision:"discard"});
    assert.equal(calls.commits.length, 0, "Verwerfen schreibt nichts");
    assert.equal(api.talkState().fund, null);
    assert.equal(api.talkState().phase, "insights");
  }

  // anecdote.capture der Karte: mit Text aus dem Gespräch übernimmt die Karte, ohne Text die Anekdotenansicht
  {
    const {api, calls} = make({anecdote:true});
    api.talkState().figure = "char-anna";
    await api.GW_PORTS.actions["anecdote.capture"]({figure:"char-anna", kind:"anekdote", text:"Am Hafen verlor er den Hut.", decision:"apply"});
    assert.equal(calls.commits.length, 1, "Text aus dem Gespräch wird übernommen");
    assert.equal(calls.ansicht.length, 0, "die Anekdotenansicht bleibt außen vor");
    await api.GW_PORTS.actions["anecdote.capture"]({kind:"anekdote"});
    assert.equal(calls.ansicht.length, 1, "ohne Text geht es an die Anekdotenansicht");
    assert.equal(calls.commits.length, 1, "und schreibt nichts");
  }

  // Die acht Aktionen sind angebunden, die Ansicht „talk“ auch
  {
    const {api} = make();
    for (const a of ["start", "switch", "until", "apply", "end", "capture", "evaluate", "save"])
      assert.equal(typeof api.GW_PORTS.actions["character.talk." + a], "function", "character.talk." + a);
    assert.equal(typeof api.GW_PORTS.views.talk, "function");
    assert.equal(api.GW_PORTS.actions["character.talk.start"].length, 1, "Aktion nimmt die Daten des Widgets");
  }
  // „Wissen einschränken“ aus der Steuerkarte: character.update schreibt series_knowledge (#1624, #1891)
  {
    const s12 = fs.readFileSync(path.join(__dirname, "..", "..", "shared", "s12-figuren.js"), "utf8");
    const ctx = {console, JSON, Object, Array, String, Number, Map, Set, Promise, window:{jsyaml:{dump:o => JSON.stringify(o, null, 2)}}};
    vm.createContext(ctx);
    vm.runInContext(s12 + "\nthis.api = {charApply, charSeriesKnowledge, CHAR_FIELDS};", ctx);
    const {ordered, text} = ctx.api.charApply({id:"char-anna", name:"Anna", traits:["mutig"]}, "d", "n",
      {series_knowledge:{volumes:["2", 1, 1, 0], blocked:[" sec-2-1 ", "", "sec-2-1"]}});
    assert.equal(JSON.stringify(ordered.series_knowledge), JSON.stringify({volumes:[1, 2], blocked:["sec-2-1"]}));
    assert.match(text, /series_knowledge/);
    const leer = ctx.api.charApply({id:"char-anna", name:"Anna", series_knowledge:{volumes:[1], blocked:[]}}, "d", "n",
      {series_knowledge:{volumes:[], blocked:[]}});
    assert.equal("series_knowledge" in leer.ordered, false, "leere Angaben entfernen das Feld");
    let fehler = null;
    try { ctx.api.charSeriesKnowledge({volumes:[1], gesperrt:["x"]}); } catch (e) { fehler = e; }
    assert.match(String(fehler && fehler.message), /unbekannte Felder/);
    assert.equal(ctx.api.CHAR_FIELDS.indexOf("series_knowledge"), ctx.api.CHAR_FIELDS.indexOf("portrait") + 1, "Reihenfolge wie characters.py");
  }
  console.log("figuren-gespraech.test.cjs: alle Prüfungen bestanden");
})().catch(e => { console.error(e); process.exit(1); });
