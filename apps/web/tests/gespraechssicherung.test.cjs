// Offene Gesprächssicherungen in der Projektübersicht (#968). Aufruf: node apps/web/tests/gespraechssicherung.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
const src = read("s14-rueckgabe.js");
const pick = n => { const i = src.indexOf(n); let d = 0; for (let j = src.indexOf("{", i); j < src.length; j++){ if (src[j] === "{") d++; else if (src[j] === "}" && --d === 0) return src.slice(i, j + 1); } };
function make(listPRs){
  const calls = [], ctx = {S:{book:{branch:"buch/a"}}, GW_PORTS:{git:{listPRs: async q => { calls.push(q); return listPRs(q); }}}, esc:String, Array, String};
  vm.createContext(ctx); vm.runInContext(`const CHAT_PREFIX = "ghostwriter/chat/";\n` + ["async function chatBackups(", "async function chatBackupHint("].map(pick).join("\n") + "\nthis.api = {chatBackups, chatBackupHint};", ctx);
  return {ctx, calls};
}
const pr = (n, ref, base) => ({number:n, html_url:"https://github.com/o/r/pull/" + n, head:{ref}, base:{ref:base || "buch/a"}});
(async () => {
  // Filter: Präfix und Ziel-Branch; andere PRs (Arbeits-Branch, anderes Buch) zählen nicht
  let m = make(() => [pr(1, "ghostwriter/chat/abc"), pr(2, "ghostwriter/buch/a"), pr(3, "ghostwriter/chat/def", "buch/b"), pr(4, "ghostwriter/chat/ghi")]);
  const l = await m.ctx.api.chatBackups(); assert.deepEqual(l.map(p => p.number), [1, 4]); assert.equal(m.calls[0].base, "buch/a"); assert.equal(m.calls[0].perPage, 100);
  let h = await m.ctx.api.chatBackupHint(); assert.match(h, /2 Gesprächssicherungen noch nicht übernommen<\/b>/); assert.match(h, /href="https:\/\/github.com\/o\/r\/pull\/1"/); assert.match(h, /Session übernehmen/);
  // eine: Einzahl
  m = make(() => [pr(7, "ghostwriter/chat/x")]); h = await m.ctx.api.chatBackupHint(); assert.match(h, /<b>1 Gesprächssicherung noch nicht übernommen<\/b>/);
  // keine: nichts
  m = make(() => [pr(2, "ghostwriter/buch/a")]); assert.equal(await m.ctx.api.chatBackupHint(), "");
  // Lesefehler (offline, Rate-Limit): Hinweis ausgeblendet, kein Fehler
  m = make(() => { throw {code:"offline"}; }); assert.equal(await m.ctx.api.chatBackupHint(), "");
  // ohne Buch: nichts
  m = make(() => []); m.ctx.S.book = null; assert.equal(await m.ctx.api.chatBackupHint(), ""); assert.equal(m.calls.length, 0);
  // Reihenfolge: Hinweis vor der Durchsicht-Karte, beides über placeReviewCard hinter dem Hinweis auf offene Änderungen
  assert.match(read("s06-darstellung.js"), /rv = \(await chatBackupHint\(\)\) \+ \(await reviewCard\(true\)\)/);
  console.log("gespraechssicherung.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
