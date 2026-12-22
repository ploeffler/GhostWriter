// Sammler des Gesundheitsblocks (#1251): ohGesundheitLaden() verbindet Anker, Sandbox und Anker-Sitzung.
// Fehler dürfen die Karte nicht kippen; fehlende Sandbox wird als „missing“ gemeldet, nicht als Absturz.
// Aufruf: node apps/web/tests/sandbox-gesundheit-laden.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");
const src = harness.read("einstellungen-web.js");
const m = src.match(/async function ohGesundheitLaden\(\)\{[\s\S]*?\n\}\n/);
assert.ok(m, "ohGesundheitLaden gefunden");
const wort = src.match(/function ohStateName\([\s\S]*?\n\}\n/);
assert.ok(wort, "ohStateName gefunden");   // swDaten() übersetzt den Zustand damit

const ctx = {Date, console, SW:{}, S:{book:{branch:"buch/a"}}, errText:e => "Fehler: " + ((e && e.message) || e)};   // S.book: der Block gehört zum geöffneten Buch (#1751)
vm.createContext(ctx);
vm.runInContext(wort[0], ctx);
harness.run(ctx, ["sandbox-wach-web.js"]);
vm.runInContext(m[0], ctx);
vm.runInContext(`
  this.stub = {anchor:null, sb:null, sbErr:null, convList:null, calls:[]};
  this.ohAnchorResolve = async () => { this.stub.calls.push("anchor"); return this.stub.anchor; };
  this.ohSandboxGet = async id => { this.stub.calls.push("sandbox:" + id); if (this.stub.sbErr) throw this.stub.sbErr; return this.stub.sb; };
  this.ohFetch = async u => { this.stub.calls.push("fetch:" + u); return this.stub.convList; };
`, ctx);

const T = Date.UTC(2026, 11, 18, 9, 0);
const sandbox = {id:"sb-1", status:"RUNNING", created_at:T, repositories:[{name:"bibliothek/buch", status:"cloned"}]};
const conv = {id:"conv-1", sandbox_status:"RUNNING", execution_status:"idle"};
const anchor = {sandbox_id:"sb-1", conversation_id:"conv-1", at:T + 1000};
const SW = () => vm.runInContext("SW", ctx);   // SW ist im Skript eine const, kein Eigenschaftswert des Kontexts
const reset = (o = {}) => { ctx.stub = Object.assign({anchor:null, sb:null, sbErr:null, convList:null, calls:[]}, o); vm.runInContext("SW.laeuft = false; SW.msg = \"\"; SW.daten = null; SW.at = 0;", ctx); };

(async () => {
  // 1) Kein Anker: keine Sandbox, keine Abfrage, Zustand „none“
  reset();
  let d = await ctx.ohGesundheitLaden();
  assert.equal(d.state, "none");
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.stub.calls)), ["anchor"], "ohne Anker wird nichts abgefragt");
  assert.equal(SW().laeuft, false, "der Ladezustand endet");
  assert.ok(SW().at, "der Zeitpunkt der Prüfung wird gemerkt");

  // 2) Voller Fall: Sandbox und Anker-Sitzung kommen an, Zustand bereit
  reset({anchor, sb:sandbox, convList:[conv]});
  d = await ctx.ohGesundheitLaden();
  assert.equal(d.sandboxId, "sb-1");
  assert.equal(d.convSandbox, "RUNNING");
  assert.equal(d.anchorAt, T + 1000);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.stub.calls)),
    ["anchor", "sandbox:sb-1", "fetch:/api/v1/app-conversations?ids=conv-1"], "Anker, Sandbox, Sitzung – in dieser Reihenfolge");
  assert.equal(SW().daten, d, "das Ergebnis liegt im Modulzustand");
  assert.equal(SW().msg, "", "kein Fehlertext");
  assert.equal(SW().laeuft, false);

  // 3) Antwort mit items-Liste statt Array wird genauso gelesen
  reset({anchor, sb:sandbox, convList:{items:[conv]}});
  d = await ctx.ohGesundheitLaden();
  assert.equal(d.convExecution, "idle", "items[0] wird genommen");

  // 4) Sandbox weg (404): kein Absturz, sondern „missing“
  reset({anchor, sbErr:{status:404}});
  d = await ctx.ohGesundheitLaden();
  assert.equal(d.state, "missing");
  assert.equal(SW().msg, "", "404 ist ein Befund, kein Fehler");
  assert.equal(SW().laeuft, false);

  // 5) Sandbox liefert nichts: ebenfalls „missing“
  reset({anchor});
  d = await ctx.ohGesundheitLaden();
  assert.equal(d.state, "missing");

  // 6) Anderer Fehler: Meldung statt Absturz, keine halben Daten
  reset({anchor, sbErr:{status:500, message:"Server weg"}});
  d = await ctx.ohGesundheitLaden();
  assert.equal(d, null);
  assert.equal(SW().msg, "Fehler: Server weg");
  assert.equal(SW().daten, null);
  assert.equal(SW().laeuft, false, "der Ladezustand endet auch im Fehlerfall");

  // 7) Ohne conversation_id wird keine Sitzung abgefragt
  reset({anchor:{sandbox_id:"sb-1", at:T}, sb:sandbox});
  await ctx.ohGesundheitLaden();
  assert.equal(ctx.stub.calls.some(c => c.startsWith("fetch:")), false);

  // 8) Keine Secrets: fremde Felder kommen nicht durch den Sammler
  reset({anchor, sb:Object.assign({}, sandbox, {api_key:"sk-live-1", token:"ghp_x"}), convList:[conv]});
  d = await ctx.ohGesundheitLaden();
  assert.equal(/sk-live-1|ghp_x/.test(JSON.stringify(d)), false, "keine Secrets im Ergebnis");

  console.log("sandbox-gesundheit-laden.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
