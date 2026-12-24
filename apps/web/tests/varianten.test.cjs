// Varianten in der Web-App (#1873 Teil C, variant.create/update/continue/adopt/discard). Aufruf: node apps/web/tests/varianten.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), crypto = require("node:crypto").webcrypto;
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");

const SEC1 = `---\nid: sec-1-1-aa\nnumber: "1.1"\ntitle: Erster\nstatus: draft\napprovals:\n  writing: true\n  section: false\n---\n\n# 1.1 Erster\n\n## Ziel des Abschnitts\n\nOffen.\n\n## Kurzbeschreibung\n\nOffen.\n\n## Manuskript\n\nAlter Text eins.\n`;
const SEC2 = `---\nid: sec-1-2-bb\nnumber: "1.2"\ntitle: Zweiter\nstatus: approved\napprovals:\n  writing: true\n  section: true\n---\n\n# 1.2 Zweiter\n\n## Ziel des Abschnitts\n\nOffen.\n\n## Kurzbeschreibung\n\nOffen.\n\n## Manuskript\n\nAlter Text zwei.\n`;
const GY = `project:\n  title: Buch\nstructure:\n  chapters:\n    - id: ch-1\n      title: Kapitel Eins\n      path: chapters/01-eins\n      status: approved\n      sections:\n        - id: sec-1-1-aa\n          title: Erster\n          path: chapters/01-eins/sections/01-erster.md\n        - id: sec-1-2-bb\n          title: Zweiter\n          path: chapters/01-eins/sections/02-zweiter.md\n`;
const README = `# Kapitel 1 – Kapitel Eins\n\n## Kurzbeschreibung\n\nKurz.\n\n## Ziel des Kapitels\n\nZiel.\n\n## Abschnitte\n\n| Nummer | Abschnitt | Status |\n|---|---|---|\n| 1.1 | Erster | \`draft\` |\n| 1.2 | Zweiter | \`approved\` |\n\n## Kapitelstatus\n\n\`approved\`\n`;
const APPROVALS = `entries:\n  - kind: section\n    id: sec-1-2-bb\n    action: granted\n    at: 2026-12-01T10:00:00Z\n    by: tester\n    commit: abc1234\n`;

function make(o){
  o = o || {}; const calls = [];
  const files = Object.assign({
    "ghostwriter.yml": GY,
    "chapters/01-eins/README.md": README,
    "chapters/01-eins/sections/01-erster.md": SEC1,
    "chapters/01-eins/sections/02-zweiter.md": SEC2,
    "approvals.yml": APPROVALS
  }, o.files || {});
  const chapters = [{id:"ch-1", title:"Kapitel Eins", path:"chapters/01-eins", status:o.chStatus || "approved",
    sections:[{id:"sec-1-1-aa", title:"Erster", path:"chapters/01-eins/sections/01-erster.md"}, {id:"sec-1-2-bb", title:"Zweiter", path:"chapters/01-eins/sections/02-zweiter.md"}]}];
  const S = {owner:"o", repo:"r", head:"head123", view:"section", readRef:"main", cfg:{structure:{chapters}, workflow:{}}, struct:chapters, msg:null, book:{branch:"buch/a"}};
  const ctx = {S, window:{jsyaml:null, crypto}, crypto, console, TextEncoder, Uint8Array, JSON, Object, Array, String, Number, Math, Date, RegExp, Promise, Set,
    esc:String, busy(){}, errText:e => (e && e.message) || String(e), needWrite(){}, login: async () => "tester",
    getFile: async (p, ref, fresh) => { if (!(p in files) || files[p] == null) throw {message:"nf " + p}; return {text:files[p]}; },
    listDefault: async dir => Object.keys(files).filter(p => p.startsWith(dir + "/") && /\.yml$/.test(p)).map(p => ({name:p.slice(dir.length + 1)})),
    show: (v, a) => calls.push({show:v, a}), back: () => calls.push({back:true}), here: () => ({view:"section", arg:"sec-1-1-aa"}),
    GW_PORTS:{}, console};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("shared/s03-abschnittsdateien.js") + "\n" + read("shared/s09-schreiben.js") + "\n" + read("web/varianten-web.js") +
    "\nthis.api = {vntCreate, vntUpdate, vntContinue, vntDiscard, vntAdopt, vntDigest, vntCurrent, vntLocate, vntManuscript, vntReplaceManuscript};", ctx);
  // s09 bringt eigene Fassungen von commit/savedMsg/failMsg mit; hier die Aufzeichnung darüberlegen
  ctx.commit = async (list, message, opts) => { calls.push({files:list, message, action:opts && opts.action}); list.forEach(f => { files[f.path] = f.content; }); return {nothing:false}; };
  ctx.savedMsg = (w, r) => (S.msg = {kind:"ok", html:w});
  ctx.failMsg = e => { S.msg = {kind:"err", html:(e && e.message) || String(e)}; };
  return {ctx, calls, files};
}
const lastPush = calls => [...calls].reverse().find(c => c.files);
const sectionOf = (files, p) => files[p];

(async () => {
  // Anlegen: Datei varianten/<ziel>.yml, Fassung A offen, base = Prüfsumme des aktuellen Manuskripts, ein Commit
  let {ctx, calls, files} = make();
  await ctx.api.vntCreate({target:"sec-1-1-aa", note:"erste Idee"});
  let push = lastPush(calls); assert.equal(push.action, "variant.create"); assert.equal(push.files[0].path, "varianten/sec-1-1-aa.yml");
  let vf = ctx.window.jsyaml.load(push.files[0].content);
  assert.equal(vf.format, 1); assert.equal(vf.target, "sec-1-1-aa"); assert.equal(vf.kind, "section");
  assert.match(vf.base, /^sha256:[0-9a-f]{16}$/);
  assert.equal(vf.variants.length, 1); assert.equal(vf.variants[0].label, "A"); assert.equal(vf.variants[0].status, "open");
  assert.deepEqual(Object.keys(vf.variants[0].sections), ["sec-1-1-aa"]); assert.equal(vf.variants[0].sections["sec-1-1-aa"], "Alter Text eins."); assert.equal(vf.variants[0].note, "erste Idee");
  assert.equal(ctx.S.msg.kind, "ok");

  // Kapitelvariante: alle Abschnitte; fehlt einer, abgelehnt; doppelter Name abgelehnt
  ({ctx, calls, files} = make());
  await ctx.api.vntCreate({target:"ch-1", label:"B", sections:{"sec-1-1-aa":"A1", "sec-1-2-bb":"B1"}});
  push = lastPush(calls); vf = ctx.window.jsyaml.load(push.files[0].content); assert.equal(vf.kind, "chapter"); assert.equal(vf.variants[0].label, "B"); assert.equal(vf.variants[0].sections["sec-1-2-bb"], "B1");
  ({ctx, calls, files} = make()); await ctx.api.vntCreate({target:"ch-1", sections:{"sec-1-1-aa":"nur eins"}}); assert.equal(calls.some(c => c.files), false); assert.match(ctx.S.msg.html, /passen nicht zum Ziel/);
  ({ctx, calls, files} = make({files:{"varianten/sec-1-1-aa.yml":"format: 1\ntarget: sec-1-1-aa\nkind: section\nbase: sha256:0000000000000000\nupdated: 2026-12-01T00:00:00Z\nvariants:\n  - id: var-11111111\n    label: A\n    status: open\n    created_at: 2026-12-01T00:00:00Z\n    updated_at: 2026-12-01T00:00:00Z\n    sections:\n      sec-1-1-aa: x\n"}}));
  await ctx.api.vntCreate({target:"sec-1-1-aa", label:"A"}); assert.equal(calls.some(c => c.files), false); assert.match(ctx.S.msg.html, /gibt es für dieses Ziel schon/);

  // Ändern, Weiterarbeiten, Verwerfen
  const VARFILE = "format: 1\ntarget: sec-1-1-aa\nkind: section\nbase: sha256:0000000000000000\nupdated: 2026-12-01T00:00:00Z\nvariants:\n  - id: var-aaaaaaaa\n    label: A\n    status: discarded\n    created_at: 2026-12-01T00:00:00Z\n    updated_at: 2026-12-01T00:00:00Z\n    discarded_at: 2026-12-01T00:00:00Z\n    discarded_reason: alt\n    sections:\n      sec-1-1-aa: x\n";
  ({ctx, calls, files} = make({files:{"varianten/sec-1-1-aa.yml":VARFILE}}));
  await ctx.api.vntUpdate({variant:"var-aaaaaaaa", sections:{"sec-1-1-aa":"neu"}, note:"n"}); push = lastPush(calls); vf = ctx.window.jsyaml.load(push.files[0].content); assert.equal(push.action, "variant.update"); assert.equal(vf.variants[0].status, "working"); assert.equal(vf.variants[0].sections["sec-1-1-aa"], "neu");
  ({ctx, calls, files} = make({files:{"varianten/sec-1-1-aa.yml":VARFILE}}));
  await ctx.api.vntContinue({variant:"var-aaaaaaaa"}); vf = ctx.window.jsyaml.load(lastPush(calls).files[0].content); assert.equal(vf.variants[0].status, "working"); assert.equal(vf.variants[0].discarded_at, undefined);
  ({ctx, calls, files} = make({files:{"varianten/sec-1-1-aa.yml":VARFILE}}));
  await ctx.api.vntDiscard({variant:"var-aaaaaaaa"}); assert.equal(calls.some(c => c.files), false); assert.match(ctx.S.msg.html, /Grund/);
  await ctx.api.vntDiscard({variant:"var-aaaaaaaa", reason:"passt nicht"}); vf = ctx.window.jsyaml.load(lastPush(calls).files[0].content); assert.equal(vf.variants[0].status, "discarded"); assert.equal(vf.variants[0].discarded_reason, "passt nicht");

  // Übernehmen: nur Manuskript, revision, Abschnittsfreigabe false, Freigaben zurückgenommen, Variante adopted, Kapitel in Arbeit
  ({ctx, calls, files} = make());
  await ctx.api.vntCreate({target:"ch-1", label:"C", sections:{"sec-1-1-aa":"Neue Fassung eins.", "sec-1-2-bb":"Neue Fassung zwei."}});
  const vf2 = ctx.window.jsyaml.load(files["varianten/ch-1.yml"]), vid = vf2.variants[0].id;
  calls.length = 0; await ctx.api.vntAdopt({variant:vid, confirm:true});
  push = lastPush(calls); assert.equal(push.action, "variant.adopt");
  const byPath = Object.fromEntries(push.files.map(f => [f.path, f.content]));
  assert.match(byPath["chapters/01-eins/sections/01-erster.md"], /## Manuskript\n\nNeue Fassung eins\./); assert.match(byPath["chapters/01-eins/sections/01-erster.md"], /status: revision/); assert.match(byPath["chapters/01-eins/sections/01-erster.md"], /section: false/);
  assert.match(byPath["chapters/01-eins/sections/02-zweiter.md"], /Neue Fassung zwei\./);
  assert.match(byPath["approvals.yml"], /kind: section\n    id: sec-1-2-bb\n    action: revoked/); assert.match(byPath["approvals.yml"], /kind: chapter\n    id: ch-1\n    action: revoked/);
  assert.match(byPath["ghostwriter.yml"], /- id: ch-1\n\s+title: Kapitel Eins\n\s+path: chapters\/01-eins\n\s+status: in_progress/);
  assert.match(byPath["chapters/01-eins/README.md"], /## Kapitelstatus\n\n`in_progress`/); assert.match(byPath["chapters/01-eins/README.md"], /\| 1\.1 \| Erster \| `revision` \|/);
  const after = ctx.window.jsyaml.load(byPath["varianten/ch-1.yml"]); assert.equal(after.variants[0].status, "adopted"); assert.ok(after.variants[0].adopted_at);
  // Ohne Bestätigung, ohne Schreibfreigabe, bei geändertem Ausgangstext: abgelehnt, nichts geschrieben
  ({ctx, calls, files} = make()); await ctx.api.vntCreate({target:"sec-1-1-aa", label:"D", sections:{"sec-1-1-aa":"X"}});
  const vid2 = ctx.window.jsyaml.load(files["varianten/sec-1-1-aa.yml"]).variants[0].id; calls.length = 0;
  await ctx.api.vntAdopt({variant:vid2}); assert.equal(calls.some(c => c.files), false); assert.match(ctx.S.msg.html, /Bestätigung/);
  await ctx.api.vntAdopt({variant:vid2, confirm:true, force:true}); assert.equal(calls.some(c => c.files), true);
  ({ctx, calls, files} = make({files:{"chapters/01-eins/sections/01-erster.md": SEC1.replace("writing: true", "writing: false")}}));
  await ctx.api.vntCreate({target:"sec-1-1-aa", label:"E", sections:{"sec-1-1-aa":"Y"}}); const vid3 = ctx.window.jsyaml.load(files["varianten/sec-1-1-aa.yml"]).variants[0].id; calls.length = 0;
  await ctx.api.vntAdopt({variant:vid3, confirm:true}); assert.equal(calls.some(c => c.files), false); assert.match(ctx.S.msg.html, /Schreibfreigabe fehlt/);
  ({ctx, calls, files} = make()); await ctx.api.vntCreate({target:"sec-1-1-aa", label:"F", sections:{"sec-1-1-aa":"Z"}});
  const vid4 = ctx.window.jsyaml.load(files["varianten/sec-1-1-aa.yml"]).variants[0].id; files["chapters/01-eins/sections/01-erster.md"] = SEC1.replace("Alter Text eins.", "Inzwischen anders."); calls.length = 0;
  await ctx.api.vntAdopt({variant:vid4, confirm:true}); assert.equal(calls.some(c => c.files), false); assert.match(ctx.S.msg.html, /geändert/);

  // Offener Checkout sperrt das Kapitel: keine Übernahme
  ({ctx, calls, files} = make());
  await ctx.api.vntCreate({target:"sec-1-1-aa", label:"G", sections:{"sec-1-1-aa":"Y"}});
  const vid5 = ctx.window.jsyaml.load(files["varianten/sec-1-1-aa.yml"]).variants[0].id;
  files["checkouts.yml"] = "checkouts:\n  - id: co-1\n    status: ausgecheckt\n    gegenleser: Lektor\n    bereich:\n      book: true\n";
  calls.length = 0; await ctx.api.vntAdopt({variant:vid5, confirm:true});
  assert.equal(calls.some(c => c.files), false); assert.match(ctx.S.msg.html, /ausgecheckt an Lektor/);
  // Zurückgeholtes Kapitel ist wieder frei
  files["checkouts.yml"] = "checkouts:\n  - id: co-1\n    status: ausgecheckt\n    bereich:\n      book: true\n    zurueckgeholt:\n      - chapters: [ch-1]\n";
  calls.length = 0; await ctx.api.vntAdopt({variant:vid5, confirm:true}); assert.equal(calls.some(c => c.files), true);

  // Manuskript ersetzen trifft nur den Block, Kopf und folgende Abschnitte bleiben
  const t = "---\nid: x\n---\n\n# T\n\n## Manuskript\n\nAlt\n\n## Notizen\n\nBleibt\n";
  const out = ctx.api.vntReplaceManuscript(t, "Neu");
  assert.match(out, /## Manuskript\n\nNeu\n\n## Notizen\n\nBleibt\n/);

  for (const a of ["variant.create","variant.update","variant.continue","variant.adopt","variant.discard"]) assert.equal(typeof ctx.GW_PORTS.actions[a], "function", a);
  console.log("varianten.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
