// Kapitel-Formulare in der Web-App (#1873 Teil C, chapter.texts.update, chapter.sections.add). Aufruf: node apps/web/tests/kapitel-texte.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");

const GY = `project:\n  title: Buch\nstructure:\n  chapters:\n    - id: ch-1\n      title: Kapitel Eins\n      path: chapters/01-eins\n      status: in_progress\n      sections:\n        - id: sec-1-1-aa\n          title: Erster\n          path: chapters/01-eins/sections/01-erster.md\n`;
const README = `# Kapitel 1 – Kapitel Eins\n\n## Kurzbeschreibung\n\nAlte Kurz.\n\n## Ziel des Kapitels\n\nAltes Ziel.\n\n## Abschnitte\n\n| Nummer | Abschnitt | Status |\n|---|---|---|\n| 1.1 | Erster | \`draft\` |\n\n## Kapitelstatus\n\n\`in_progress\`\n`;
const SEC1 = `---\nid: sec-1-1-aa\nnumber: "1.1"\ntitle: Erster\nstatus: draft\nfact_check: optional   # disabled | optional | requested\napprovals:\n  writing: false\n  section: false\n---\n\n# 1.1 Erster\n\n## Ziel des Abschnitts\n\nOffen.\n\n## Kurzbeschreibung\n\nOffen.\n\n## Manuskript\n\nNoch nicht begonnen.\n`;

function make(o){
  o = o || {}; const calls = [], files = Object.assign({"ghostwriter.yml":GY, "chapters/01-eins/README.md":README, "chapters/01-eins/sections/01-erster.md":SEC1}, o.files || {});
  const struct = [{id:"ch-1", title:"Kapitel Eins", path:"chapters/01-eins", status:"in_progress", sections:[{id:"sec-1-1-aa", title:"Erster", path:"chapters/01-eins/sections/01-erster.md", status:"draft"}]}];
  const S = {owner:"o", repo:"r", head:"h", view:"chapter", readRef:"main", cfg:{structure:{chapters:[{id:"ch-1", title:"Kapitel Eins", path:"chapters/01-eins", status:"in_progress", sections:[{id:"sec-1-1-aa", title:"Erster", path:"chapters/01-eins/sections/01-erster.md"}]}]}}, struct, msg:null, book:{branch:"buch/a"}};
  const ctx = {S, window:{jsyaml:null}, console, JSON, Object, Array, String, Number, Math, Date, RegExp, Promise, Set,
    esc:String, busy(){}, errText:e => (e && e.message) || String(e), needWrite(){}, prepareWork: async () => "ghostwriter/buch/a", loadBookData: async () => {},
    getFile: async (p, ref, fresh) => { if (!(p in files) || files[p] == null) throw {message:"nf " + p}; return {text:files[p]}; },
    pool: async (items, n, fn) => Promise.all(items.map(fn)), GW_PORTS:{}, console, chIndex: id => S.struct.findIndex(c => c.id === id)};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("shared/s03-abschnittsdateien.js") + "\n" + read("shared/s09-schreiben.js") + "\n" + read("web/kapitel-texte-web.js") +
    "\nthis.api = {ktxTextsUpdate, ktxSectionsAdd};", ctx);
  ctx.commit = async (list, message, opts) => { if (!list.length) return {nothing:true}; calls.push({files:list, message, action:opts && opts.action}); list.forEach(f => { files[f.path] = f.content; }); return {nothing:false}; };
  ctx.prepareWork = async () => "ghostwriter/buch/a";
  ctx.savedMsg = (w, r) => (S.msg = {kind:"ok", html:w});
  ctx.buildStruct = () => { S.struct = (S.cfg.structure.chapters || []).map(c => ({id:c.id, title:c.title, path:c.path, status:c.status || "planned", sections:(c.sections || []).map(s => ({id:s.id, title:s.title, path:s.path, status:s.status || "planned"}))})); };
  ctx.show = (v, a) => calls.push({show:v, a});
  return {ctx, calls, files};
}
const pushOf = calls => [...calls].reverse().find(c => c.files);

(async () => {
  // Ziel und Kurzbeschreibung: nur die README, ein Commit, Titel und Gliederung bleiben
  let {ctx, calls, files} = make();
  await ctx.api.ktxTextsUpdate({chapter_id:"ch-1", summary:"Neue Kurz.", goal:"Neues Ziel."});
  let push = pushOf(calls); assert.equal(push.action, "chapter.texts.update"); assert.equal(push.files.length, 1); assert.equal(push.files[0].path, "chapters/01-eins/README.md");
  assert.match(push.files[0].content, /## Kurzbeschreibung\n\nNeue Kurz\./); assert.match(push.files[0].content, /## Ziel des Kapitels\n\nNeues Ziel\./);
  assert.match(push.files[0].content, /^# Kapitel 1 – Kapitel Eins$/m); assert.equal(ctx.S.msg.kind, "ok");
  // Nichts geändert: kein Commit
  ({ctx, calls, files} = make()); await ctx.api.ktxTextsUpdate({chapter_id:"ch-1", summary:"Alte Kurz.", goal:"Altes Ziel."}); assert.equal(calls.some(c => c.files), false);
  // Unbekanntes Kapitel: Meldung, nichts geschrieben
  ({ctx, calls, files} = make()); await ctx.api.ktxTextsUpdate({chapter_id:"ch-x", summary:"x", goal:"y"}); assert.equal(calls.some(c => c.files), false); assert.equal(ctx.S.msg.kind, "err");

  // Abschnitte ergänzen: zwei Dateien am Ende, Gliederung, README-Tabelle, ein Commit
  ({ctx, calls, files} = make());
  await ctx.api.ktxSectionsAdd({chapter_id:"ch-1", sections:[{title:"Zweiter Abschnitt", summary:"Kurz zwei"}, {title:"Dritter", summary:""}]});
  push = pushOf(calls); assert.equal(push.action, "chapter.sections.add"); assert.equal(push.message, "2 Abschnitte in Kapitel 1 angelegt");
  const byPath = Object.fromEntries(push.files.map(f => [f.path, f.content]));
  assert.ok(byPath["chapters/01-eins/sections/02-zweiter-abschnitt.md"], "Datei 2"); assert.ok(byPath["chapters/01-eins/sections/03-dritter.md"], "Datei 3");
  assert.match(byPath["chapters/01-eins/sections/02-zweiter-abschnitt.md"], /id: sec-01-02-zweiter-abschnitt/); assert.match(byPath["chapters/01-eins/sections/02-zweiter-abschnitt.md"], /number: "1\.2"/);
  assert.match(byPath["chapters/01-eins/sections/02-zweiter-abschnitt.md"], /## Kurzbeschreibung\n\nKurz zwei/); assert.match(byPath["chapters/01-eins/sections/02-zweiter-abschnitt.md"], /## Manuskript\n\nNoch nicht begonnen\./);
  assert.match(byPath["ghostwriter.yml"], /- id: sec-01-02-zweiter-abschnitt\n\s+title: "Zweiter Abschnitt"\n\s+path: chapters\/01-eins\/sections\/02-zweiter-abschnitt\.md/);
  assert.match(byPath["chapters/01-eins/README.md"], /\| 1\.2 \| Zweiter Abschnitt \| `planned` \|/); assert.match(byPath["chapters/01-eins/README.md"], /\| 1\.3 \| Dritter \| `planned` \|/);
  assert.equal(ctx.S.msg.kind, "ok");
  // Ein Abschnitt: eigene Meldung
  ({ctx, calls, files} = make()); await ctx.api.ktxSectionsAdd({chapter_id:"ch-1", sections:[{title:"Nur einer"}]}); push = pushOf(calls); assert.equal(push.message, "Abschnitt „Nur einer“ in Kapitel 1 angelegt");
  // Fehler: kein Abschnitt, Titel fehlt, unbekanntes Kapitel
  for (const [d, re] of [[{sections:[]}, /Mindestens einen Abschnitt/], [{sections:[{title:" "}]}, /Titel fehlt/]]){
    ({ctx, calls, files} = make()); await ctx.api.ktxSectionsAdd(Object.assign({chapter_id:"ch-1"}, d)); assert.equal(calls.some(c => c.files), false); assert.match(ctx.S.msg.html, re);
  }
  ({ctx, calls, files} = make()); await ctx.api.ktxSectionsAdd({chapter_id:"ch-x", sections:[{title:"X"}]}); assert.equal(calls.some(c => c.files), false); assert.equal(ctx.S.msg.kind, "err");

  for (const a of ["chapter.texts.update","chapter.sections.add"]) assert.equal(typeof ctx.GW_PORTS.actions[a], "function", a);
  console.log("kapitel-texte.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
