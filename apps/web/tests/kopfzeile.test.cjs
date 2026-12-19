// Kopfzeile (#1486): App und Repository zweizeilig, Symbole und Kontenname auf einer Linie.
// Aufruf: node apps/web/tests/kopfzeile.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const root = path.join(__dirname, ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");

const el = {textContent:"", title:"", classList:{on:false, toggle(c, v){ this.on = v; }}};
const gear = {classList:{on:false, toggle(c, v){ this.on = v; }}, title:""};
const ctx = {S:{owner:"", repo:""}, APP_VERSION:"1.9.20", APP_BUILD:"abc123def456", esc:String,
  $: id => id === "vers" ? el : null,
  setInterval(){}, document:{addEventListener(){}, getElementById:id => id === "gear" ? gear : null},
  GW_PORTS:{git:{getFile: async () => ({text:"# x\nversion: 1.9.19\n"})}}};
vm.createContext(ctx);
vm.runInContext(read("kopfzeile-web.js") + "\n" + read("version-web.js") + "\nthis.api = {kopfzeileVersion, verShow, VER};", ctx);
const api = ctx.api;

assert.equal(api.kopfzeileVersion("1.9.20", "1.9.19", "o/r").text, "App 1.9.20\nRepository 1.9.19");
assert.equal(api.kopfzeileVersion("1.9.20", null, "o/r").text, "App 1.9.20\nRepository ?");
assert.equal(api.kopfzeileVersion("1.9.20", null, "").text, "App 1.9.20", "ohne Repository bleibt es eine Zeile");
assert.equal(api.kopfzeileVersion("2.0.0", "1.9.18", "o/r").warn, true);

api.VER.repo = "o/r"; api.VER.ver = "1.9.19"; api.verShow();
assert.equal(el.textContent, "App 1.9.20\nRepository 1.9.19");
assert.equal(gear.classList.on, false);

const css = read("kopfzeile.css");
assert.match(css, /\.vers\{[^}]*white-space:pre-line/, "Version muss den Zeilenumbruch behalten");
assert.match(css, /header \.gear\{[^}]*align-items:center/, "Symbole und Kontenname stehen mittig auf einer Linie");
assert.match(css, /header \.gear\{[^}]*min-height:32px/, "alle Kopfzeilen-Knöpfe haben dieselbe Höhe");

const src = read("index.src.html");
// #1572 (Q386): Konto, Bevollmächtigungen und Merken stehen rechts in der Symbolgruppe; links bleiben
// Marke, Version, Kontingent und KI-Status.
const head = src.slice(src.indexOf("<header>"), src.indexOf("</header>"));
assert.deepEqual([...head.matchAll(/id="([A-Za-z]+)"/g)].map(m => m[1]),
  ["home", "vers", "ohquota", "kistatus", "memBtn", "micbtn", "modelbtn", "runsbtn", "delegbtn", "accbtn", "gear"],
  "Reihenfolge der Kopfzeile");
assert.match(head, /<div class="tools">[\s\S]*id="memBtn"[\s\S]*id="gear"[\s\S]*<\/div>/,
  "die rechte Symbolgruppe steht in einem eigenen Block");
assert.match(css, /header \.tools\{[^}]*margin-left:auto/, "die Symbolgruppe steht rechts");
assert.doesNotMatch(css, /#micbtn\{margin-left:auto\}/, "Sprachnotizen gehören in die rechte Gruppe");
assert.ok(src.indexOf("@@include kopfzeile-web.js@@") >= 0, "kopfzeile-web.js muss eingebunden sein");
assert.ok(src.indexOf("@@include kopfzeile-web.js@@") < src.indexOf("@@include version-web.js@@"), "kopfzeile-web.js vor version-web.js einbinden");

console.log("kopfzeile.test.cjs: ok");
