// Links zu den Diensten der KI-Verbindungen (#1747, Q473). Aufruf: node apps/web/tests/ki-dienstlinks.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
function make(){
  const ctx = {esc, KI_SRV_DEFAULT:"http://127.0.0.1:3000/api", URL, console};
  vm.createContext(ctx);
  const src = ["ki-dienstlinks-web.js", "ki-uebersicht-web.js", "ki-zugangszeilen-web.js"].map(read).join("\n");
  vm.runInContext(src + "\nthis.api = {KIDL_GEPRUEFT, KIDL_DIENSTE, KIDL_SPALTEN, kidlDienst, kidlLinks, kidlZeile, kidlTabelle, kidlHinweis, kidlHttps, kiuTabelle, kizTabelle};", ctx);
  return ctx.api;
}
const api = make();
const FEST = ["openhands", "anthropic", "google", "openai"];
const PFLICHT = ["start", "schluessel", "bedingungen", "datenschutz"];

// Je feste Art: Startseite, Schlüssel, Bedingungen und Datenschutz; OpenHands zusätzlich Kosten und Limits.
assert.equal(api.KIDL_GEPRUEFT, "2026-12-22");
for (const art of FEST){
  const links = api.kidlLinks(art), felder = links.map(l => l.feld);
  for (const f of PFLICHT) assert.ok(felder.includes(f), art + ": " + f + " fehlt");
  assert.equal(links.length, art === "openhands" ? 5 : 4, art + ": Zahl der Links");
  assert.equal(felder.includes("kosten"), art === "openhands", art + ": Kosten nur bei OpenHands");
  for (const l of links){
    assert.match(l.url, /^https:\/\//, art + " " + l.feld + ": nur https");
    assert.equal(/^\s*javascript:/i.test(l.url), false, art + " " + l.feld + ": kein javascript:");
    assert.ok(l.text.trim().length > 0, art + " " + l.feld + ": Text fehlt");
  }
  const html = api.kidlZeile(art);
  assert.match(html, /target="_blank"/, art + ": neues Fenster");
  assert.match(html, /rel="noopener noreferrer"/, art + ": rel");
  assert.match(html, /href="https:\/\//, art + ": echter Verweis");
}
assert.equal(api.kidlLinks("openhands").map(l => l.feld).join(","), PFLICHT.concat("kosten").join(","));
assert.match(api.kidlZeile("openhands"), /app\.all-hands\.dev\/settings\/api-keys/);
assert.match(api.kidlZeile("anthropic"), /platform\.claude\.com\/keys\/api-keys/);
assert.match(api.kidlZeile("google"), /aistudio\.google\.com\/app\/apikey/);
assert.match(api.kidlZeile("openai"), /platform\.openai\.com\/api-keys/);

// Eigene Adresse nur bei https; sonst ein Hinweis und kein Link.
const eigen = api.kidlLinks("openai_compatible", {base_url:"https://srv.example/v1"});
assert.equal(eigen.length, 1);
assert.equal(eigen[0].text, "Eigene Adresse");
assert.equal(eigen[0].url, "https://srv.example/v1");
assert.equal(api.kidlLinks("openai_compatible", {base_url:"http://127.0.0.1:3000/api"}).length, 0);
assert.equal(api.kidlHinweis("openai_compatible", {base_url:"https://srv.example/v1"}), "");
assert.match(api.kidlHinweis("openai_compatible", {base_url:"http://127.0.0.1:3000/api"}), /nur verlinkt, wenn sie mit https beginnt/);
assert.match(api.kidlHinweis("openai_compatible", {}), /keine festen Links/);
assert.equal(api.kidlLinks("openai_compatible", {base_url:"javascript:alert(1)"}).length, 0);
assert.equal(api.kidlLinks("openai_compatible", {base_url:"https://user:pass@srv.example"}).length, 0);
assert.equal(api.kidlLinks("openai_compatible", {base_url:"https://srv.example", key:"sk-geheim"}).some(l => l.url.includes("sk-geheim")), false);
assert.equal(api.kidlLinks("", {base_url:"https://srv.example"}).length, 0);
assert.equal(api.kidlLinks("unbekannt", {base_url:"https://srv.example"})[0].text, "Eigene Adresse");

// Die Tabelle für den Katalog (#1715): alle Arten, Prüfdatum, Hinweis zum eigenen Server.
const tabelle = api.kidlTabelle();
for (const name of ["OpenHands", "Claude (Anthropic)", "Google (Gemini)", "OpenAI", "OpenAI-kompatibel"]) assert.ok(tabelle.includes(name), name + " fehlt");
assert.match(tabelle, /Adressen geprüft am 22\.12\.2026/);
assert.match(tabelle, /keine festen Links/);

// Anzeige in der Übersicht der Verbindungen und in der Verbindungsliste.
const uebersicht = api.kiuTabelle({rows:[{id:"anthropic", type:"anthropic", name:"Claude", model:"m", enabled:true, platz:1}]});
assert.match(uebersicht, /platform\.claude\.com\/keys\/api-keys/);
assert.match(uebersicht, /rel="noopener noreferrer"/);
const defs = [
  {id:"openhands", type:"openhands", name:"OpenHands", key_name:"OPENHANDS_API_KEY", platz:1},
  {id:"local", type:"openai_compatible", name:"Eigener Server", key_name:"LOCAL_API_KEY", base_url:"http://127.0.0.1:3000/api", platz:2}
];
const liste = api.kizTabelle({defs, eigen:{}, geerbt:{}});
assert.match(liste, /app\.all-hands\.dev\/settings\/api-keys/);
assert.match(liste, /nur verlinkt, wenn sie mit https beginnt/);
const hrefs = [...liste.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
assert.ok(hrefs.length >= 4, "Links in der Liste");
for (const h of hrefs) assert.match(h, /^https:\/\//);

console.log("ki-dienstlinks: alle Prüfungen bestanden");
