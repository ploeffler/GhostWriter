// KI-Zugangszeilen für Bibliothek, Serie und Buch (#1440, Q346). Aufruf: node apps/web/tests/ki-zugangszeilen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const DEFS = [
  {id:"openhands", type:"openhands", name:"OpenHands", model:"deepseek", key_name:"OPENHANDS_API_KEY", base_url:"https://app.all-hands.dev", once:true, platz:1},
  {id:"local", type:"openai_compatible", name:"Eigener Server (OpenAI-kompatibel)", model:"", key_name:"LOCAL_API_KEY", base_url:"http://127.0.0.1:3000/api", platz:2}
];
function make(els){
  const ctx = {esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), KI_SRV_DEFAULT:"http://127.0.0.1:3000/api", console};
  vm.createContext(ctx);
  vm.runInContext(read("ki-zugangszeilen-web.js") + "\nthis.api = {kizReihe, kizReihen, kizEbene, kizWirksam, kizTabelle, kizWerte, kizBlock, kizHerkunftText};", ctx);
  ctx.api.els = els || {};
  return ctx.api;
}
const J = x => JSON.parse(JSON.stringify(x));
const leser = els => id => (id in els ? els[id] : "");

(async () => {
  let api = make();
  // Feldweise: eigener Wert (auch leer) vor geerbtem vor Vorgabe; Herkunft je Feld
  // #1391: Hinweis auf den Denkmodus steht bei der Verbindung zum eigenen Server, nicht bei anderen Anbietern
  assert.match(api.kizTabelle({defs:DEFS, eigen:{}}), /think: false/);
  assert.match(api.kizTabelle({defs:DEFS, eigen:{}}), /Modell mit <code>think: false<\/code> an/);
  assert.equal(api.kizTabelle({defs:[DEFS[0]], eigen:{}}).includes("think: false"), false, "ohne eigenen Server kein Hinweis");
  let r = api.kizReihe(DEFS[0], {model:"eigen"}, {model:"geerbt", key_name:"LIB_KEY", enabled:true});
  assert.equal(r.model, "eigen"); assert.equal(r.origin.model, "own");
  assert.equal(r.key_name, "LIB_KEY"); assert.equal(r.origin.key_name, "inherit");
  assert.equal(r.enabled, true); assert.equal(r.origin.enabled, "inherit");
  assert.equal(r.base_url, "https://app.all-hands.dev"); assert.equal(r.origin.base_url, "default");
  r = api.kizReihe(DEFS[0], {model:""}, {model:"geerbt"});   // ausdrücklich leer = nichts
  assert.equal(r.model, ""); assert.equal(r.origin.model, "own");
  r = api.kizReihe(DEFS[0], {enabled:false}, {enabled:true});
  assert.equal(r.enabled, false); assert.equal(r.origin.enabled, "own");

  // Ebenen: Buch vor Serie vor Bibliothek, je Feld
  let reihen = api.kizEbene({defs:DEFS, lib:{openhands:{enabled:true, model:"lib-m", boss:true}, local:{enabled:true, base_url:"http://srv:1/v1"}},
    serie:{openhands:{model:"ser-m"}}, buch:{local:{model:"buch-m"}}});
  assert.equal(reihen.openhands.model, "ser-m"); assert.equal(reihen.openhands.origin.model, "inherit", "im Buch ist der Serienwert geerbt");
  const nurSerie = api.kizReihen(DEFS, {openhands:{model:"ser-m"}}, api.kizReihen(DEFS, {openhands:{model:"lib-m"}}, {}));
  assert.equal(nurSerie.openhands.model, "ser-m"); assert.equal(nurSerie.openhands.origin.model, "own", "in der Serie ist es der eigene Wert");
  assert.equal(reihen.openhands.key_name, "OPENHANDS_API_KEY"); assert.equal(reihen.openhands.origin.key_name, "inherit", "KEY_NAME kommt aus der Bibliothek");
  assert.equal(reihen.local.model, "buch-m"); assert.equal(reihen.local.base_url, "http://srv:1/v1"); assert.equal(reihen.local.origin.base_url, "inherit");
  assert.equal(reihen.local.origin.model, "own");

  // Wirksame Verbindung: die eingeschaltete mit der kleinsten Position, sonst keiner (#1709)
  const VORN = [Object.assign({}, DEFS[0], {platz:2}), Object.assign({}, DEFS[1], {platz:1})];
  let w = api.kizWirksam(api.kizReihen(VORN, {openhands:{enabled:true}, local:{enabled:true, base_url:"http://x/v1", model:"lm"}}, {}), VORN);
  assert.equal(w.id, "local", "Position 1 antwortet zuerst"); assert.equal(w.model, "lm"); assert.equal(w.base_url, "http://x/v1");
  w = api.kizWirksam(api.kizReihen(DEFS, {openhands:{enabled:true}}, {}), DEFS);
  assert.equal(w.id, "openhands", "die erste eingeschaltete nach Position");
  assert.equal(api.kizWirksam(api.kizReihen(VORN, {openhands:{enabled:true}, local:{enabled:false}}, {}), VORN).id, "openhands", "die ausgeschaltete Position 1 wird übersprungen");
  assert.equal(api.kizWirksam(api.kizReihen(DEFS, {openhands:{enabled:false}}, {}), DEFS), null, "nichts eingeschaltet");

  // Tabelle der Bibliothek: an/aus, URL in der Zeile des eigenen Servers, Modelle je Zugang
  let html = api.kizTabelle({level:"library", defs:DEFS, eigen:{openhands:{enabled:true, model:"m1"}, local:{enabled:true, base_url:"http://srv:1/api"}}, prefix:"ki-access",
    status:c => ({tone:c.enabled ? "ok" : "aus", text:c.enabled ? "an" : "aus"})});
  assert.match(html, /id="ki-access-on-openhands" checked/);
  assert.match(html, /id="ki-access-model-openhands"[^>]*value="m1"/);
  assert.match(html, /id="ki-access-url-local"[^>]*value="http:\/\/srv:1\/api"/);
  assert.equal(/id="ki-access-url-openhands"/.test(html), false, "nur der eigene Server hat eine URL");
  assert.match(html, /data-act="ki-access-models" data-id="openhands"/);
  assert.match(html, /data-act="ki-access-models" data-id="local"/);
  assert.match(html, /id="ki-access-msg-openhands" role="status"><\/div>/, "Meldung zu „Modelle holen“ steht in der Zeile des Zugangs (#1362)");
  assert.match(html, /Verbindung<\/td><td class="dim">Modell · Adresse/);
  assert.match(html, /<td class="dim">Position<\/td>/, "die Reihenfolge steht in der Tabelle (#1709)");
  assert.match(html, /id="ki-access-pos-openhands"[^>]*value="1"/);
  assert.equal(/data-act="ki-access-del"/.test(html), false, "die eingebauten Verbindungen lassen sich nicht löschen");
  assert.match(html, /font-size:var\(--font-13\)/, "Schriftgröße aus dem Design-Vertrag");

  // Tabelle der Serie: erben/an/aus, geerbter Wert als Platzhalter mit Herkunft
  const geerbt = api.kizReihen(DEFS, {openhands:{enabled:true, model:"lib-m", boss:true}, local:{enabled:true, model:"lib-local-m", base_url:"http://lib/api"}}, {});
  html = api.kizTabelle({level:"series", defs:DEFS, eigen:{openhands:{model:"ser-m"}}, geerbt, prefix:"ki-ser"});
  assert.match(html, /id="ki-ser-on-openhands"[\s\S]*?<option value="" selected>erben \(an\)<\/option>/);
  assert.match(html, /id="ki-ser-on-local"[\s\S]*?<option value="" selected>erben \(an\)<\/option>/);
  assert.match(html, /id="ki-ser-model-openhands"[^>]*value="ser-m"/);
  assert.match(html, /id="ki-ser-model-local"[^>]*value=""[^>]*placeholder="lib-local-m"/, "geerbtes Modell als Platzhalter");
  assert.match(html, /aus Bibliothek: http:\/\/lib\/api/, "geerbte URL mit Herkunft");
  assert.match(html, /1<div class="dim">aus Bibliothek<\/div>/, "die Serie erbt die Position der Bibliothek");
  assert.match(html, /id="ki-ser-msg-openhands" role="status">/, "auch die Serienzeile hat den eigenen Platz (#1362)");

  // Tabelle des Buchs: nur Anzeige, gleiche Spalten
  html = api.kizTabelle({level:"book", defs:DEFS, eigen:{}, geerbt, prefix:"ki-buch"});
  assert.equal(/<input id="ki-buch-model/.test(html), false, "das Buch überschreibt hier nichts");
  assert.match(html, /lib-m/); assert.match(html, /aus Bibliothek|aus Serie oder Bibliothek/);

  // Werte lesen: nur gesetzte Felder; die Serie schreibt weder Chef noch Position (#1709)
  let werte = api.kizWerte({level:"series", defs:DEFS, geerbt, prefix:"ki-ser",
    leser:leser({"ki-ser-on-openhands":"an", "ki-ser-model-openhands":"neu", "ki-ser-key-openhands":"MY_KEY", "ki-ser-on-local":"aus", "ki-ser-url-local":"http://neu/api", "ki-ser-pos-openhands":"1"})});
  assert.deepEqual(J(werte.openhands), {enabled:true, model:"neu", key_name:"MY_KEY"});
  assert.deepEqual(J(werte.local), {enabled:false, base_url:"http://neu/api"});
  werte = api.kizWerte({level:"series", defs:DEFS, geerbt, prefix:"ki-ser", leser:leser({})});
  assert.deepEqual(J(werte.openhands), {}, "ohne Eingabe schreibt die Serie nichts");
  assert.deepEqual(J(werte.local), {});

  // Block: nur überschriebene Verbindungen, ohne default_provider
  let block = api.kizBlock(DEFS, {openhands:{enabled:true, model:"neu"}, local:{}}, geerbt);
  assert.deepEqual(J(block), {accesses:{openhands:{enabled:true, model:"neu"}}});
  block = api.kizBlock(DEFS, {openhands:{}, local:{enabled:true}}, geerbt);
  assert.deepEqual(J(block), {accesses:{local:{enabled:true}}});
  block = api.kizBlock(DEFS, {openhands:{enabled:false}, local:{enabled:false}}, geerbt);
  assert.deepEqual(J(block), {accesses:{openhands:{enabled:false}, local:{enabled:false}}}, "ausdrücklich aus");

  // Rundlauf: gespeicherter Block ergibt dieselben wirksamen Werte wie vorher
  const gespeichert = {accesses:{openhands:{model:"neu"}}};
  const danach = api.kizReihen(DEFS, gespeichert.accesses, api.kizReihen(DEFS, {openhands:{enabled:true, model:"lib-m"}, local:{enabled:true}}, {}));
  assert.equal(danach.openhands.model, "neu"); assert.equal(danach.openhands.origin.model, "own");
  assert.equal(danach.local.enabled, true); assert.equal(danach.local.origin.enabled, "inherit");
  console.log("ki-zugangszeilen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
