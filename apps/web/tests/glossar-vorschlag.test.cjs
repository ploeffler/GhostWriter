// Glossarbegriffe vorschlagen in der Web-App (#58, #1873 Q560; matter.glossary.suggest).
// Aufruf: node apps/web/tests/glossar-vorschlag.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8"), J = x => JSON.parse(JSON.stringify(x));
const GY = "project:\n  title: \"Test\"\nstructure:\n  back_matter:\n  - id: mat-glossar\n    kind: glossary\n    title: Glossar\n    path: matter/glossar.md\n  chapters: []\n";
const HEAD = "---\nid: mat-glossar\nkind: glossary\ntitle: Glossar\nstatus: draft\napprovals:\n  writing: true\n  section: false\n---\n\n# Glossar\n\n## Ziel\n\nBegriffe nachschlagen.\n\n## Manuskript\n\n- Deich: Schutzwall\n";
const OK = "---\nid: sec-1\ntitle: Anfang\napprovals:\n  section: true\n---\n\n## Manuskript\n\nDer Deich schützt die Marsch. Bei Sturmflut wird das Siel geschlossen.\n";
const OFFEN = "---\nid: sec-2\ntitle: Später\napprovals:\n  section: false\n---\n\n## Manuskript\n\nEin Watt ist bei Ebbe trocken.\n";
const ANTWORT = "Hier sind Vorschläge:\n- Marsch | Flaches Land hinter dem Deich | Kapitel 1 · Anfang\n- Siel | Durchlass im Deich, der bei Flut geschlossen wird | Kapitel 1 · Anfang\n- Deich | Schutzwall gegen die See | Kapitel 1 · Anfang\n2. Siel | doppelt | Kapitel 1\n- ohne Erklärung |\nKurz: keine Zeile mit Doppelpunkt\n";
function make(o){
  o = o || {};
  const calls = [], files = Object.assign({"ghostwriter.yml":GY, "matter/glossar.md":HEAD, "chapters/01/sections/01.md":OK, "chapters/01/sections/02.md":OFFEN}, o.files || {});
  const ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a"}, cfg:{}, files:new Map(), struct:[{id:"ch-01", title:"Kapitel 1", path:"chapters/01",
      sections:[{id:"sec-1", title:"Anfang", path:"chapters/01/sections/01.md"}, {id:"sec-2", title:"Später", path:"chapters/01/sections/02.md"}]}]},
    window:{}, esc:String, busy(){}, errText:e => e.message, console, EMPTY_MS:["", "Noch nicht begonnen."], ind:l => l.length - l.trimStart().length,
    chapters: () => ctx.S.struct, charItems: () => [],
    getFile: async p => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p], sha:"sha-" + files[p].length}; },
    prepareWork: async () => "ghostwriter/buch/a", loadBookData: async () => { ctx.S.cfg = ctx.window.jsyaml.load(files["ghostwriter.yml"]) || {}; },
    changed: (f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commit: async (fs_, message, opts) => { calls.push({commit:fs_.map(f => f.path), message, action:opts && opts.action}); fs_.forEach(f => { files[f.path] = f.content; }); return {pr:{number:7, url:"u"}}; },
    savedMsg: (what, r) => r.nothing ? {kind:"info", html:"Keine Änderungen"} : {kind:"ok", html:what}, failMsg: e => ({kind:"err", html:e.message}),
    show: (v, a) => calls.push({show:v, a}), widget: (n, d, more) => calls.push({widget:n, extra:more}), GW_PORTS:{}, matterLabel: (k, t) => t};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  ctx.S.cfg = ctx.window.jsyaml.load(files["ghostwriter.yml"] || "{}");
  ctx.front = vm.runInContext("(" + (function(t){ const m = /^---\n([\s\S]*?)\n---\n/.exec(t); try { return (m && window.jsyaml.load(m[1])) || {}; } catch (e) { return {}; } }).toString() + ")", ctx);
  const s03 = read("shared/s03-abschnittsdateien.js");
  vm.runInContext(/const msOf = .*\n/.exec(s03)[0] + /function block\(md, h\)\{[\s\S]*?\n\}\n/.exec(s03)[0], ctx);
  vm.runInContext(read("web/matter-web.js") + "\n" + read("web/matter-bearbeiten-web.js") + "\n" + read("web/matter-glossar-web.js") +
    "\nthis.api = {matterSuggestPrompt, matterSuggestParse, matterSuggestNew, matterApprovedCorpus, matterGlossarySuggest, matterSuggestTake, matterSuggestCard};", ctx);
  return {ctx, calls, files};
}
(async () => {
  // Antwort lesen: Aufzählung und Nummerierung, Fundstelle optional; Zeilen ohne „|“ und mit Doppelpunkt im Begriff fallen weg
  let {ctx, calls, files} = make();
  const parsed = J(ctx.api.matterSuggestParse(ANTWORT));
  assert.deepEqual(parsed.map(x => x.term), ["Marsch", "Siel", "Deich", "Siel"]);
  assert.equal(parsed[0].source, "Kapitel 1 · Anfang"); assert.equal(parsed[0].explanation, "Flaches Land hinter dem Deich");
  assert.equal(parsed[3].source, "Kapitel 1");
  assert.deepEqual(J(ctx.api.matterSuggestParse("")), []);
  // Nur Neues: was schon im Glossar steht, fällt weg; doppelte Vorschläge ebenso
  const neu = J(ctx.api.matterSuggestNew(parsed, [["deich", "Schutzwall"]]));
  assert.deepEqual(neu.map(x => x.term), ["Marsch", "Siel"]);
  // Auftrag: abgeschlossener Text und die vorhandenen Begriffe stehen darin
  assert.match(ctx.api.matterSuggestPrompt("Der Deich schützt.", [["Deich", "Schutzwall"]]), /schon im Glossar stehen \(Deich\)/);
  assert.match(ctx.api.matterSuggestPrompt("Text", []), /noch keine/);
  assert.match(ctx.api.matterSuggestPrompt("Der Deich schützt.", []), /Text:\n\nDer Deich schützt\.$/);
  // Nur abgeschlossene Abschnitte kommen in den Text; ein offener Abschnitt bleibt draußen
  const corpus = await ctx.api.matterApprovedCorpus();
  assert.match(corpus, /Kapitel 1 · Anfang\n\nDer Deich schützt die Marsch/); assert.doesNotMatch(corpus, /Watt/);
  // Ohne Dienst: Grund im Klartext und Weg zu den Einstellungen, kein grauer Knopf, nichts geschrieben
  ({ctx, calls} = make()); ctx.gwSofortMeldung = () => "Kein KI-Dienst eingeschaltet. <button class=\"link\" data-act=\"set-ai-setup\">Einstellungen › KI</button>";
  await ctx.GW_PORTS.actions["matter.glossary.suggest"]({matter_id:"glossary"});
  assert.equal(calls.at(-1).show, "matter"); assert.equal(ctx.S.msg.kind, "warn"); assert.match(ctx.S.msg.html, /Kein KI-Dienst/); assert.match(ctx.S.msg.html, /Einstellungen › KI/);
  assert.equal(calls.filter(c => c.commit).length, 0);
  const card = ctx.api.matterSuggestCard({id:"mat-glossar"});
  assert.match(card, /Begriffe vorschlagen/); assert.doesNotMatch(card, /data-gloss-pick/, "ohne Vorschläge keine Auswahl");
  // Mit Dienst: Vorschläge als Auswahl, nichts geschrieben; der Auftrag enthält den abgeschlossenen Text
  ({ctx, calls, files} = make()); let asked = null;
  ctx.S.sample = async (msgs, opts) => { asked = {text:msgs[0].content, system:opts && opts.system}; return {text:ANTWORT, model:"m1"}; };
  await ctx.GW_PORTS.actions["matter.glossary.suggest"]({matter_id:"glossary"});
  assert.match(asked.text, /Der Deich schützt die Marsch/); assert.match(asked.text, /schon im Glossar stehen \(Deich\)/);
  assert.deepEqual(J(ctx.S.glossSuggest.items.map(x => x.term)), ["Marsch", "Siel"]);
  assert.equal(ctx.S.msg.kind, "ok"); assert.equal(calls.filter(c => c.commit).length, 0, "Vorschläge schreiben nichts");
  const card2 = ctx.api.matterSuggestCard({id:"mat-glossar"});
  assert.match(card2, /data-gloss-pick="0"/); assert.match(card2, /Ausgewählte aufnehmen/); assert.match(card2, /Marsch/); assert.match(card2, /Kapitel 1 · Anfang/);
  // Aufnehmen: nur die angehakten Begriffe, ein Commit über matter.glossary.update
  await ctx.api.matterSuggestTake([0]);
  const c = calls.find(x => x.commit);
  assert.deepEqual(J(c), {commit:["matter/glossar.md"], message:"Glossar: „Marsch“ eingetragen", action:"matter.glossary.update"});
  assert.match(files["matter/glossar.md"], /- Deich: Schutzwall\n- Marsch: Flaches Land hinter dem Deich\n$/);
  assert.equal(ctx.S.glossSuggest, null);
  // Nichts angehakt: Hinweis, kein Commit
  ({ctx, calls} = make()); ctx.S.sample = async () => ({text:ANTWORT});
  await ctx.GW_PORTS.actions["matter.glossary.suggest"]({}); calls.length = 0;
  await ctx.api.matterSuggestTake([]);
  assert.equal(calls.filter(x => x.commit).length, 0); assert.equal(ctx.S.msg.kind, "warn"); assert.match(ctx.S.msg.html, /Nichts angehakt/);
  // Kein abgeschlossener Abschnitt: ehrlicher Hinweis statt Lauf
  ({ctx, calls} = make({files:{"chapters/01/sections/01.md":OFFEN}})); let lief = false;
  ctx.S.sample = async () => { lief = true; return {text:ANTWORT}; };
  await ctx.GW_PORTS.actions["matter.glossary.suggest"]({});
  assert.equal(lief, false); assert.equal(ctx.S.msg.kind, "err"); assert.match(ctx.S.msg.html, /keinen abgeschlossenen Abschnitt/);
  // Fehler des Dienstes (kein Schlüssel): Klartext und Weg zu den Einstellungen, nichts geschrieben
  ({ctx, calls} = make()); ctx.gwSofortSetupHtml = () => "<button>Einstellungen › KI</button>";
  ctx.S.sample = async () => { throw {code:"ai_setup", setup:true, message:"Kein KI-Dienst eingeschaltet, der sofort antwortet."}; };
  await ctx.GW_PORTS.actions["matter.glossary.suggest"]({});
  assert.equal(ctx.S.msg.kind, "warn"); assert.match(ctx.S.msg.html, /Kein KI-Dienst/); assert.match(ctx.S.msg.html, /Einstellungen › KI/);
  assert.equal(calls.filter(x => x.commit).length, 0);
  // Ohne Glossar im Buch: Hinweis, nichts geschrieben
  ({ctx, calls} = make({files:{"ghostwriter.yml":"project:\n  title: \"T\"\nstructure:\n  chapters: []\n"}}));
  await ctx.GW_PORTS.actions["matter.glossary.suggest"]({});
  assert.equal(ctx.S.msg.kind, "err"); assert.match(ctx.S.msg.html, /kein Glossar/);
  console.log("glossar-vorschlag.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
