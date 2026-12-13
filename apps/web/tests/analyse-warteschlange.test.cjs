// #1158: Kurzbeschreibungen aus der Prüfungen-Tabelle als Analyse-Auftrag (jobs/request-NNN.yml) einreihen.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
let captured = null;
const ctx = {window:{}, console, GW_PORTS:{}, chapters:() => [{id:"kap-01", title:"Kapitel 1", sections:[{id:"s1", title:"Abschnitt 1"}]}],
  allSecs:() => [{c:{id:"kap-01"}, s:{id:"s1"}}], prepareWork:async () => "work", loadBookData:async () => {},
  listDir:async () => [{name:"request-001.yml"}], nowIso:() => "2026-12-13T10:00:00+01:00", yq:s => JSON.stringify(String(s)),
  busy:() => {}, savedMsg:() => ({kind:"ok", html:""}), failMsg:e => ({kind:"err", html:String((e && e.message) || e)}),
  commit:async (files, message, opts) => { captured = {files, message, opts}; return {pr:{number:1, url:"https://example.test/1"}}; }};
vm.createContext(ctx);
vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx);
ctx.window.jsyaml = ctx.jsyaml;
vm.runInContext(read("shared/s01-kern.js") + "\n" + read("shared/s06-darstellung.js") + "\nthis.X = {S, analysisQueue};", ctx);
ctx.show = async () => {}; ctx.busy = () => {};
const X = ctx.X;
(async () => {
  await X.analysisQueue("summaries", "kap-01");
  assert.equal(captured.files[0].path, "jobs/request-002.yml", "nächste freie Auftragsnummer");
  const data = JSON.parse(JSON.stringify(ctx.window.jsyaml.load(captured.files[0].content)));
  assert.deepEqual(data, {type:"analysis", requested_at:"2026-12-13T10:00:00+01:00", requested_by:"web-app",
    analysis:{kind:"summaries", scope:"1"}}, "Kapitel als Nummer, wie analyse.yml erwartet");
  assert.equal(captured.opts.action, "analysis.queue");
  assert.match(captured.message, /Kapitel 1/);

  await X.analysisQueue("summaries", "book");
  assert.equal(ctx.window.jsyaml.load(captured.files[0].content).analysis.scope, "book", "ganzes Buch");
  await X.analysisQueue("characters", "book");
  assert.equal(X.S.msg.kind, "err");
  assert.match(X.S.msg.html, /nur „Kurzbeschreibungen“/);
  console.log("analyse-warteschlange.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
