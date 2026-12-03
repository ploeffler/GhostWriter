// Karte „Hinweisdurchsicht“ steht oben in der Projektübersicht (#966). Aufruf: node apps/web/tests/hinweis-oben.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const shared = f => fs.readFileSync(path.join(__dirname, "..", "..", "shared", f), "utf8");
// einfache Knoten: parentElement, insertAdjacentHTML mit Protokoll der Reihenfolge
function node(name, parent){ const n = {name, parentElement:parent || null, kids:[], inserted:[]}; if (parent) parent.kids.push(n);
  n.insertAdjacentHTML = (pos, html) => { n.inserted.push(pos + ":" + html); }; return n; }
function run(withPending, html){
  const gw = node("gw"), head = node("head", gw), row = node("row", head), cost = node("cost", row), coins = node("coins", cost), pend = withPending ? node("pend", gw) : null, icon = pend ? node("icon", pend) : null;
  gw.querySelector = sel => sel === ".ti-git-pull-request" ? icon : sel === ".ti-coins" ? coins : null;
  const ctx = {$: () => gw, esc: String, Promise, Array, Object, String, JSON}; vm.runInNewContext(shared("s14-rueckgabe.js") + "\n;this.f = placeReviewCard;", ctx);
  ctx.f(html); return {gw, head, pend};
}
let r = run(true, "<x/>"); assert.deepEqual(r.pend.inserted, ["afterend:<x/>"], "mit offenen Änderungen direkt hinter dem Hinweis"); assert.deepEqual(r.head.inserted, []);
r = run(false, "<x/>"); assert.deepEqual(r.head.inserted, ["afterend:<x/>"], "ohne offene Änderungen direkt hinter dem Projektkopf");
r = run(true, ""); assert.deepEqual(r.pend.inserted, [], "ohne Durchsicht nichts einfügen");
// Verdrahtung: Karte nicht mehr unten über extra, sondern nach dem Rendern
const dar = shared("s06-darstellung.js"); assert.match(dar, /rv = await reviewCard\(true\)/); assert.match(dar, /placeReviewCard\(rv\)/);
assert.doesNotMatch(dar, /queueCard\(\) \+ await reviewCard\(\)/);
console.log("hinweis-oben.test.cjs: ok");
