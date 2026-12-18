// Kapitel-Schlagworte (#1489): Farben und Anzahl werden erklärt. Aufruf: node apps/web/tests/kapitel-tags.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "kapitel-tags-web.js"), "utf8");
const ctx = {GW_PORTS:{afterRender:null}, S:{cfg:{project:{language:"de"}}}};
vm.createContext(ctx);
vm.runInContext(src, ctx);

assert.equal(ctx.kapitelTagType("gw-tag anek"), "anek");
assert.equal(ctx.kapitelTagType("gw-tag med"), "med");
assert.equal(ctx.kapitelTagType("gw-tag recht"), "recht");
assert.equal(ctx.kapitelTagType("gw-tag"), "quelle");

let t = ctx.kapitelTagInfo("quelle", 1, "de");
assert.match(t.title, /1 offene Quellenprüfung/);
assert.match(t.title, /gelb/);
assert.match(t.title, /Quelle prüfen/);
t = ctx.kapitelTagInfo("med", 2, "de");
assert.match(t.title, /2 offene Medizinprüfungen/);
assert.match(t.title, /rot/);
t = ctx.kapitelTagInfo("anek", 0, "de");
assert.match(t.title, /Anekdote/);
assert.match(t.title, /neutral/);
t = ctx.kapitelTagInfo("recht", 1, "en");
assert.match(t.title, /1 open legal check/);
assert.match(t.title, /orange/);
assert.equal(ctx.kapitelTagInfo("unbekannt", 1, "de").name, "Quelle");

ctx.S.cfg.project.language = "en";
assert.equal(ctx.kapitelTagsLang(), "en");
ctx.S.cfg.project.language = "de";
assert.equal(ctx.kapitelTagsLang(), "de");

assert.match(src, /name === "kapitelansicht"/, "Hilfe wird nach der Kapitelansicht angebunden");
assert.match(src, /aria-label/, "Tags bekommen einen Screenreader-Namen");
console.log("kapitel-tags.test.cjs: ok");
