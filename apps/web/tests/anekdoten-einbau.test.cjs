// Q559 (#1873): `anecdote.use` in der eigenen Web-App – Einbau festhalten wie `scripts/anekdoten.py use`.
// Aufruf: node apps/web/tests/anekdoten-einbau.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const ANEK = [
  "id: anek-001",
  "titel: Der Regenschirm",
  "text: Original mit echten Namen",
  "personen:",
  "  - name: Anna",
  "    rolle: Schwester",
  "ort: Kiel",
  "zeit: 1998",
  "erfasst_am: '2026-01-02'",
  "von: peter",
  "eingeplant_fuer: s2",
  ""
].join("\n");
const USED = ANEK.replace("eingeplant_fuer: s2\n", [
  "verwendungen:",
  "  - abschnitt: s1",
  "    buch: Mein Buch",
  "    fassung: anonymisiert",
  "    wahrheit: frei",
  "    einverstaendnis:",
  "      stand: liegt_vor",
  "    am: '2026-01-01'",
  ""
].join("\n"));
function make(o){
  o = o || {};
  const calls = [], files = Object.assign({
    "anekdoten/anek-001.yml":ANEK,
    "story/hints.yml":"hints:\n- {id: hi-001, section: s1, source: language, text: alt}\n"
  }, o.files || {});
  const ctx = {
    S:Object.assign({owner:"o", repo:"r", readRef:"buch/a", login:"peter", book:{branch:"buch/a"},
      cfg:{project:{title_short:"Mein Buch"}}}, o.S || {}),
    esc:s => String(s == null ? "" : s), document:{addEventListener(){}}, window:{}, console, errText:e => (e && e.message) || String(e),
    KI:{tab:"", msg:""},
    chapters:() => [{id:"c1", title:"Kapitel", sections:[{id:"s1", title:"Eins"}, {id:"s2", title:"Zwei"}]}],
    allSecs:() => [{c:{id:"c1"}, s:{id:"s1", title:"Eins"}}, {c:{id:"c1"}, s:{id:"s2", title:"Zwei"}}],
    loadSecFiles:async () => {}, cached:() => ({text:""}), msOf:t => t,
    listDir:async dir => dir === "anekdoten" ? [{name:"anek-001.yml"}] : [],
    getFile:async p => { if (!(p in files)) throw {message:"nf"}; return {text:files[p]}; },
    commit:async (list, msg, opt) => { calls.push({list, msg, opt}); return {pr:null, local:false}; },
    GW_PORTS:{}, kiView:async () => "view"
  };
  vm.createContext(ctx);
  vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = ctx.jsyaml;
  vm.runInContext(read("web/anekdoten-web.js") + "\nthis.api = {kiAnekdoteUse, kiAnekdotenPanel, anekUseCheck, KI, GW_PORTS};", ctx);
  return {api:ctx.api, calls, files, ctx};
}
function form(values){
  return {querySelector:n => { const m = /^\[name="([^"]+)"\]$/.exec(n); const k = m ? m[1] : n;
    return k in values ? {value:values[k]} : null; }};
}
(async () => {
  // Fassung, Wahrheitsgehalt, Ersetzungen und Einverständnis landen wie im Skript im Eintrag; der Text bleibt.
  const r = make();
  const problem = await r.api.kiAnekdoteUse(form({abschnitt:"s1", fassung:"anonymisiert", wahrheit:"frei",
    einverstaendnis:"liegt_vor", ersetzungen:"Anna=die Schwester\nKiel=eine Stadt am Meer", notiz:""}), "anek-001");
  assert.equal(problem, "", "kein Problem gemeldet");
  const call = r.calls.find(x => x.list); assert.ok(call, "ein Änderungspaket");
  assert.equal(call.opt.action, "anecdote.use");
  assert.equal(call.list[0].path, "anekdoten/anek-001.yml");
  assert.equal(call.msg, "Anekdote „Der Regenschirm“ für Abschnitt 1.1 Eins verwendet");
  const entry = r.ctx.jsyaml.load(call.list[0].content);
  assert.equal(entry.verwendungen.length, 1);
  const u = entry.verwendungen[0];
  assert.equal(u.abschnitt, "s1"); assert.equal(u.buch, "Mein Buch"); assert.equal(u.fassung, "anonymisiert");
  assert.equal(u.wahrheit, "frei");
  assert.equal(JSON.stringify(u.ersetzungen), JSON.stringify([{original:"Anna", im_buch:"die Schwester"}, {original:"Kiel", im_buch:"eine Stadt am Meer"}]));
  assert.equal(JSON.stringify(u.einverstaendnis), JSON.stringify({stand:"liegt_vor"}));
  assert.match(u.am, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(entry.eingeplant_fuer, null, "Vormerkung ist mit dem Einbau erledigt");
  assert.equal(entry.text, "Original mit echten Namen", "der Originaltext bleibt Zeichen für Zeichen");
  assert.match(r.api.KI.msg, /Einbau für 1\.1 Eins festgehalten/);
  assert.match(r.api.KI.msg, /Der Text im Abschnitt entsteht als Vorschlag im Chat/);

  // Prüfungen wie im Skript: doppelt, „original“ mit „anonymisiert“, „nicht nötig“ ohne Begründung, Ersetzung ohne „=“.
  const a = make().api;
  assert.match(a.anekUseCheck({verwendungen:[{abschnitt:"s1", buch:"Mein Buch", fassung:"frei", wahrheit:"frei", am:"2026-01-01"}]},
    {section:"s1", fassung:"anonymisiert", wahrheit:"frei", einverstaendnis:"liegt_vor", ersetzungen:[], notiz:""}, "Mein Buch").problem, /Schon in 1\.1 Eins verwendet/);
  assert.match(a.anekUseCheck({}, {section:"s1", fassung:"original", wahrheit:"woertlich", einverstaendnis:"anonymisiert", ersetzungen:[], notiz:""}, "Mein Buch").problem, /kann nicht „anonymisiert“ sein/);
  assert.match(a.anekUseCheck({}, {section:"s1", fassung:"abgewandelt", wahrheit:"frei", einverstaendnis:"nicht_noetig", ersetzungen:[], notiz:""}, "Mein Buch").problem, /braucht eine Begründung/);
  assert.match(a.anekUseCheck({}, {section:"s1", fassung:"abgewandelt", wahrheit:"frei", einverstaendnis:"liegt_vor", ersetzungen:[{original:"", im_buch:""}], notiz:""}, "Mein Buch").problem, /Original=Im Buch/);
  assert.equal(a.anekUseCheck({}, {section:"", fassung:"abgewandelt", wahrheit:"frei", einverstaendnis:"liegt_vor", ersetzungen:[], notiz:""}, "Mein Buch").problem, "Bitte einen Abschnitt wählen.");
  const warn = a.anekUseCheck({personen:[{name:"Anna", rolle:"Schwester"}]},
    {section:"s1", fassung:"abgewandelt", wahrheit:"frei", einverstaendnis:"liegt_vor", ersetzungen:[], notiz:""}, "Mein Buch");
  assert.ok(warn.warnings.some(w => /Keine Ersetzungen angegeben, obwohl der Eintrag Personen nennt/.test(w)));

  // Zweiter Einbau: Warnung über die frühere Verwendung, Eintrag wächst, „nicht nötig“ trägt die Begründung.
  const r2 = make({files:{"anekdoten/anek-001.yml":USED}});
  await r2.api.kiAnekdoteUse(form({abschnitt:"s2", fassung:"abgewandelt", wahrheit:"anlass",
    einverstaendnis:"nicht_noetig", notiz:"nur lose angelehnt", ersetzungen:"Anna=die Kollegin"}), "anek-001");
  const c2 = r2.calls.find(x => x.list);
  const e2 = r2.ctx.jsyaml.load(c2.list[0].content);
  assert.equal(e2.verwendungen.length, 2);
  assert.equal(JSON.stringify(e2.verwendungen[1].einverstaendnis), JSON.stringify({stand:"nicht_noetig", notiz:"nur lose angelehnt"}));
  assert.match(r2.api.KI.msg, /Schon verwendet: Mein Buch, 1\.1 Eins/);

  // Anekdote ohne Eintrag meldet das, ohne zu schreiben.
  const r3 = make({files:{"anekdoten/anek-001.yml":"titel: ohne id\n"}});
  const p3 = await r3.api.kiAnekdoteUse(form({abschnitt:"s1"}), "anek-001");
  assert.equal(p3, "Anekdote nicht gefunden."); assert.equal(r3.calls.length, 0);

  // Ansicht: Formular je Eintrag mit Abschnittsauswahl und den vier Entscheidungen, Hinweis auf den Chat.
  const r4 = make();
  const panel = await r4.api.kiAnekdotenPanel();
  assert.match(panel, /data-ki-anek-use-save="anek-001"/);
  assert.match(panel, /name="abschnitt"/); assert.match(panel, /1\.2 Zwei/, "vorgemerkter Abschnitt ist vorgewählt");
  assert.match(panel, /name="fassung"/); assert.match(panel, /name="wahrheit"/); assert.match(panel, /name="einverstaendnis"/);
  assert.match(panel, /Original=Im Buch/);
  assert.match(panel, /Der Text im Abschnitt entsteht als Vorschlag im Chat/);
  assert.equal(typeof r4.api.GW_PORTS.actions["anecdote.use"], "function", "Aktion ist in der Web-App behandelt");

  console.log("anekdoten-einbau.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
