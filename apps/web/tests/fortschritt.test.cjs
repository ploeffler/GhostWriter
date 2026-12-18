// Fortschrittsseite und Release-Karte (#1395, Q381a/b): sechs Abschnitte, Live-Zustand, Auftragstext.
// Aufruf: node apps/web/tests/fortschritt.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const ctx = {S:{login:"ploeffler", owner:"ploeffler", repo:"GhostWriter", cfg:{project:{language:"de"}}, book:null, view:"fortschritt"},
  store:{m:{}, get(k){ return this.m[k] || ""; }, set(k, v){ this.m[k] = String(v || ""); }}, GW_PORTS:{views:{}, afterRender:null}, esc:String, console, setInterval, clearInterval};
vm.createContext(ctx);
vm.runInContext(read("fortschritt-web.js") + "\nthis.api = {fortschrittAllowed, fortschrittState, fortschrittRole, fortschrittLang, FT, releaseText, relInit, relTargetId, fortschrittStart, FORT_PLAN, FORT_DECIDED, FORT_T};", ctx);
const api = ctx.api;

assert.equal(api.fortschrittAllowed(), true, "Peter sieht die Seite");
ctx.S.login = "someone"; assert.equal(api.fortschrittAllowed(), false, "andere sehen sie nicht");
ctx.S.login = ""; ctx.S.owner = "other"; assert.equal(api.fortschrittAllowed(), false);
ctx.S.owner = "ploeffler"; assert.equal(api.fortschrittAllowed(), true, "ohne Anmeldung zählt der Eigentümer");
ctx.S.login = "ploeffler";
assert.equal(api.fortschrittState({state:"closed"}).key, "done");
assert.equal(api.fortschrittState({state:"open", labels:[{name:"in-arbeit:code"}]}).key, "run");
assert.equal(api.fortschrittState({state:"open", labels:[]}).key, "wait");
assert.equal(api.fortschrittState(null).key, "unknown");
assert.equal(api.fortschrittRole({labels:[{name:"in-arbeit:gw-code-3"}]}), "GW-CODE-3");
assert.equal(api.fortschrittRole({labels:[]}), "–");

const rel = api.relInit();
rel.target = "GW-CODEBOSS"; rel.checks = ["validate", "tests", "check_docs", "website", "verify"]; rel.extra = "Bitte zügig.";
rel.versions = [{version:"v1.9.20", milestone:"1.9.20", scope:"#1486, #1488", auto:true, publish:true, notes:"Kapitel zuerst."},
  {version:"v1.9.21", milestone:"1.9.21", scope:"#1496", auto:false, publish:false, notes:""}];
const one = api.releaseText(rel.versions[0]);
assert.match(one, /^## Auftrag an GW-CODEBOSS: v1\.9\.20/);
assert.match(one, /Umfang: #1486, #1488/);
assert.match(one, /Dauerfreigabe auto-merge bis v1\.9\.20/);
assert.match(one, /Prüfungen vor dem Hochladen: validate, Tests, check_docs, Website, verify/);
assert.match(one, /Zusatz: Bitte zügig\./);
assert.match(one, /Veröffentlichen: ja/);
assert.match(api.releaseText(rel.versions[1]), /Keine Dauerfreigabe auto-merge/);
assert.match(api.releaseText(rel.versions[1]), /Veröffentlichen: nein/);
rel.targetId = "https://app.all-hands.dev/conversations/1234abcd-1234-1234-1234-1234567890ab";
assert.equal(api.relTargetId(), "1234abcd-1234-1234-1234-1234567890ab", "ID aus einem Link");

ctx.store.m["gw.fort.lang"] = "en"; assert.equal(api.fortschrittLang(), "en"); assert.match(api.FT("title"), /Progress/);
ctx.store.m["gw.fort.lang"] = "de"; assert.match(api.FT("title"), /Fortschritt/);

api.fortschrittStart();
assert.equal(typeof ctx.GW_PORTS.afterRender, "function", "Anschluss an den Seitenaufbau");
assert.equal(typeof ctx.GW_PORTS.views.fortschritt, "function", "Ansicht ist angemeldet");
assert.equal(typeof ctx.GW_PORTS.views.release, "function", "Release-Ansicht ist angemeldet");

const src = read("fortschritt-web.js");
for (const s of ["Läuft gerade", "Reihenfolge im Auftrag", "Entschieden", "Offen und im Weg", "gwf-foot", "gwf-head"]) assert.match(src, new RegExp(s));
assert.match(src, /setInterval\(tick, 60000\)/, "Live-Abfrage jede Minute");
assert.match(src, /fortschrittSleep\(120\)/, "120 ms Abstand zwischen den Abfragen");
assert.match(src, /issues\/\$\{n\}/, "Zustand je Issue");
assert.match(src, /GW_PORTS\.views = Object\.assign/, "Ansichten angemeldet");
assert.match(src, /send-message/, "Zustellung über die vorhandene Schnittstelle");
assert.match(src, /fortschrittSleep\(1500\)/, "1,5 s Abstand je Version");
assert.match(read("boot-web.js"), /fortschrittStart\(\)/, "boot-web.js schließt die Seite an");

const css = read("fortschritt.css");
for (const c of ["#0f1216", "#161b22", "#1c232c", "#2a323d", "#e6edf3", "#8b98a5", "#58a6ff", "#3fb950", "#d29922", "#f85149"]) assert.ok(css.includes(c), "Farbe " + c);
assert.match(css, /max-width:1080px/); assert.match(css, /padding:24px/);
assert.doesNotMatch(css, /box-shadow|linear-gradient|radial-gradient/, "keine Schatten, keine Verläufe");
console.log("fortschritt.test.cjs: ok");
