// Sammelband freigeben, Freigabe zurücknehmen, Veröffentlichen (#1873 Teil C). Aufruf: node apps/web/tests/serie-sammelband-status.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const SER = {id:"ser-a", title:"Die Reihe", kind:"continuous", volumes:["buch/a"]};
const OM = {title:"Die Reihe – Sammelband", status:"draft", volumes:[{branch:"buch/a"}], current_edition:0};

function make(o){
  o = o || {}; const calls = [], files = Object.assign({}, o.om === null ? {} : {"series/ser-a/omnibus.yml": o.om || OM}, o.files || {});
  const ctx = {S:{owner:"o", repo:"r", head:"h", view:"series", role:null, seriesFor:null, lib:{books:[{branch:"buch/a", title:"A"}], series:[]}}, window:{jsyaml:null}, console,
    esc:String, busy(){}, errText:e => (e && e.message) || String(e), show:(v,a) => calls.push({show:v, a}),
    serLoad: async sid => { if (o.push === false) throw {message:"Dein GitHub-Zugang hat kein Schreibrecht an diesem Repository."}; return {def:"main", s:Object.assign({}, SER)}; },
    serYaml: async p => files[p] ? JSON.parse(JSON.stringify(files[p])) : null,
    roleWhy: () => o.roleWhy || "",
    GW_PORTS:{git:{pushFiles: async (b, f, m, a) => { calls.push({pushFiles:b, files:f, message:m, action:a}); files[f[0].path] = ctx.window.jsyaml.load(f[0].content); if (o.pushFail) throw {message:"geschützter Branch"}; }}}, console};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("web/serie-sammelband-web.js") + "\nthis.api = {omStatus};", ctx);
  return {ctx, calls, files};
}
const J = x => JSON.parse(JSON.stringify(x));

(async () => {
  // Freigeben: Status approved, ein Commit, Meldung; Bestätigung Pflicht
  let {ctx, calls, files} = make();
  await ctx.api.omStatus({series_id:"ser-a", confirm:true}, "approve");
  let push = calls.find(c => c.pushFiles); assert.equal(push.pushFiles, "main"); assert.equal(push.files[0].path, "series/ser-a/omnibus.yml");
  assert.equal(push.action, "series.omnibus.approve"); assert.match(push.message, /Sammelband der Serie „Die Reihe“ freigegeben/); assert.equal(files["series/ser-a/omnibus.yml"].status, "approved");
  assert.equal(ctx.S.msg.kind, "ok"); assert.equal(calls.at(-1).show, "series");
  ({ctx, calls, files} = make()); await ctx.api.omStatus({series_id:"ser-a"}, "approve"); assert.equal(calls.some(c => c.pushFiles), false); assert.match(ctx.S.msg.html, /Bestätigung/);
  // Freigabe zurücknehmen: wieder draft
  ({ctx, calls, files} = make({om:Object.assign({}, OM, {status:"approved"})})); await ctx.api.omStatus({series_id:"ser-a", confirm:true}, "revoke");
  assert.equal(calls.find(c => c.pushFiles).action, "series.omnibus.revoke"); assert.equal(files["series/ser-a/omnibus.yml"].status, "draft");
  // Veröffentlichen: nur freigegeben, Auflage + 1
  ({ctx, calls, files} = make({om:Object.assign({}, OM, {status:"approved", current_edition:2})})); await ctx.api.omStatus({series_id:"ser-a", confirm:true}, "publish");
  assert.equal(calls.find(c => c.pushFiles).action, "series.omnibus.publish"); assert.equal(files["series/ser-a/omnibus.yml"].current_edition, 3); assert.match(ctx.S.msg.html, /Auflage 3/);
  ({ctx, calls, files} = make()); await ctx.api.omStatus({series_id:"ser-a", confirm:true}, "publish"); assert.equal(calls.some(c => c.pushFiles), false); assert.match(ctx.S.msg.html, /nicht freigegeben/);
  // Fehler: kein Sammelband, kein Schreibrecht, Schreibfehler, fehlende Rolle
  ({ctx, calls, files} = make({om:null})); await ctx.api.omStatus({series_id:"ser-a", confirm:true}, "approve"); assert.equal(calls.some(c => c.pushFiles), false); assert.match(ctx.S.msg.html, /keinen Sammelband/);
  ({ctx, calls, files} = make({push:false})); await ctx.api.omStatus({series_id:"ser-a", confirm:true}, "approve"); assert.equal(calls.some(c => c.pushFiles), false); assert.match(ctx.S.msg.html, /kein Schreibrecht/);
  ({ctx, calls, files} = make({pushFail:true})); await ctx.api.omStatus({series_id:"ser-a", confirm:true}, "approve"); assert.match(ctx.S.msg.html, /geschützter Branch/);
  ({ctx, calls, files} = make({roleWhy:"Nur Freigabeberechtigte."})); await ctx.api.omStatus({series_id:"ser-a", confirm:true}, "approve"); assert.equal(calls.some(c => c.pushFiles), false); assert.match(ctx.S.msg.html, /Freigabeberechtigte/);
  for (const a of ["series.omnibus.approve","series.omnibus.revoke","series.omnibus.publish"]) assert.equal(typeof ctx.GW_PORTS.actions[a], "function", a);
  console.log("serie-sammelband-status.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
