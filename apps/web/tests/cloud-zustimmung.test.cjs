// Cloud-Zustimmung der Bibliothek (#1301): ai.yml schreiben, Buch-Opt-out in ghostwriter.yml.
// Aufruf: node apps/web/tests/cloud-zustimmung.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const harness = require("./harness-web.cjs");
const SCHEMA = fs.readFileSync(path.join(__dirname, "..", "..", "..", "schemas", "ai.schema.json"), "utf8");

function make(o){
  o = o || {};
  const files = Object.assign({"ai.yml":"ai:\n  default_provider: openhands\n", "ghostwriter.yml":"# Buch\nproject:\n  book_type: Roman\ncloud_consent: false   # alter Widerspruch\nstructure:\n  chapters: []\n", "schemas/ai.schema.json":SCHEMA}, o.files || {}), calls = [];
  const ctx = {
    S:o.S || {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a"}, login:"peter", readRef:"buch/a", cfg:{}}, GW_PORTS:{actions:{}, views:{}},
    SET:o.SET || {aiLib:{}}, window:{scrollTo(){}}, document:{addEventListener(){}, querySelectorAll:() => [], getElementById:() => null}, console, Date, JSON, Object, Set, Number, String, esc:s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;"),
    $:() => null, store:{get:() => null, set(){}}, busy(){}, needWrite(){}, roleWhy:() => o.roleWhy || "", confirm:() => o.confirm !== false,
    defaultBranch:async () => "main", prepareWork:async () => "ghostwriter/buch/a",
    getFile:async p => { if (!(p in files)) throw {message:"nf " + p}; return {text:files[p], sha:"sha-" + files[p].length}; },
    changed:(f, orig) => Object.entries(f).filter(([p, c]) => c != null && c !== orig[p]).map(([p, content]) => ({path:p, content})),
    commitDefault:async (list, message, action) => { calls.push({files:list.map(f => f.path), message, action}); list.forEach(f => { files[f.path] = f.content; }); return {}; },
    commit:async (list, message, opts) => { calls.push({files:list.map(f => f.path), message, action:opts.action}); list.forEach(f => { files[f.path] = f.content; }); return {}; },
    savedMsg:w => ({kind:"ok", html:w}), failMsg:e => ({kind:"err", html:e.message}), librarySettingsView:() => calls.push({library:true}), settingsView:v => calls.push({settings:v})
  };
  harness.run(ctx, ["vendor/js-yaml.min.js"]);
  ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  ctx.api = harness.settings(ctx, "SET, libCloudConsentSave, libCloudConsentCard, ohBookConsentSet, ohConsentLib, ohConsentOk", ["projekt-einstellungen-web.js"]);
  ctx.api.SET.aiLib = Object.assign({}, (o.SET && o.SET.aiLib) || {});
  ctx.librarySettingsView = () => calls.push({library:true});
  ctx.settingsView = v => calls.push({settings:v});
  return {ctx, files, calls, api:ctx.api};
}

(async () => {
  // Bibliothekszustimmung erteilen: ein Commit in ai.yml, Zeitpunkt und Kennung
  let m = make();
  await m.api.libCloudConsentSave(true);
  const sent = m.calls.find(c => c.files);
  assert.deepEqual(sent, {files:["ai.yml"], message:"Cloud-Zustimmung der Bibliothek erteilt", action:"project.providers.update"});
  const ai = m.ctx.window.jsyaml.load(m.files["ai.yml"]);
  assert.equal(ai.ai.cloud_consent.granted, true);
  assert.equal(ai.ai.cloud_consent.granted_by, "peter");
  assert.match(ai.ai.cloud_consent.granted_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(m.ctx.api.SET.aiLib.cloud_consent.granted, true);

  // Widerruf schreibt granted:false und löscht nicht; alter Erteilungszeitpunkt bleibt
  m = make({SET:{aiLib:{cloud_consent:{granted:true, granted_at:"2026-12-15T10:00:00Z", granted_by:"peter"}}}});
  await m.api.libCloudConsentSave(false);
  const revoked = m.ctx.window.jsyaml.load(m.files["ai.yml"]).ai.cloud_consent;
  assert.equal(revoked.granted, false);
  assert.equal(revoked.granted_at, "2026-12-15T10:00:00Z");
  assert.equal(revoked.revoked_by, "peter");
  assert.match(revoked.revoked_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(m.ctx.api.SET.aiLib.cloud_consent.granted, false);

  // Ohne Schreibrecht: kein Commit
  m = make({roleWhy:"Kein Schreibrecht."});
  await assert.rejects(() => m.api.libCloudConsentSave(true), e => /Kein Schreibrecht/.test(e.message));
  assert.equal(m.calls.some(c => c.files), false);

  // Buch-Opt-out: cloud_consent: false in ghostwriter.yml, Kommentar bleibt
  m = make();
  await m.api.ohBookConsentSet(true);
  const bookSent = m.calls.find(c => c.files);
  assert.deepEqual(bookSent, {files:["ghostwriter.yml"], message:"Buch widerspricht der Cloud-Übertragung", action:"project.settings.update"});
  assert.equal(m.ctx.window.jsyaml.load(m.files["ghostwriter.yml"]).cloud_consent, false);
  assert.match(m.files["ghostwriter.yml"], /^# Buch\n/);
  assert.equal(m.ctx.S.cfg.cloud_consent, false);

  // Widerspruch aufheben entfernt nur die Buchangabe
  m = make({S:{owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a"}, login:"peter", readRef:"buch/a", cfg:{cloud_consent:false}}});
  await m.api.ohBookConsentSet(false);
  const book = m.ctx.window.jsyaml.load(m.files["ghostwriter.yml"]);
  assert.equal("cloud_consent" in book, false);
  assert.equal(book.project.book_type, "Roman");
  assert.match(m.files["ghostwriter.yml"], /^# Buch\n/);

  console.log("cloud-zustimmung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
