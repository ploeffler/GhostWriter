// Begriffe der KI-Verbindungen (#1708, Q443): „Verbindung“ statt Zugang, Anbieter, KI-Dienst und Ausführer;
// „Ausführer“ und „Executor“ nur in der Darstellung „erweitert“. Aufruf: node apps/web/tests/ki-begriffe.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {}));
  const ctx = {
    S: o.S || {}, store: {get: k => (mem.has(k) ? mem.get(k) : null), set: (k, v) => mem.set(k, String(v))},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), $: () => null,
    document: {addEventListener(){}, getElementById: () => null}, window: {scrollTo(){}}, settingsView: () => {}, librarySettingsView: () => {},
    GW_PORTS: {}, console, confirm: () => true, fetch: async () => ({status:200, ok:true, json: async () => ({data:[]})})
  };
  harness.settings(ctx, "kiStatus, kiBody, kiZugangBody, kiServerAltCard, kiKeysBlock, kiLibraryProviderCard, kiExecutorCard, kiLegacyHint, kiAccessStatus, kiAccessCard, kiKeyNamesCard, kiAccessList, kizTabelle, kizReihen, KI_ACCESS_DEFS, SET_TABS, LIBSET_TABS, SET, S", null, ["kontingent-web.js"]);
  return {ctx, api: ctx.api, mem};
}
/* Alte Begriffe, die in der Oberfläche nicht mehr vorkommen dürfen. „Ausführer“ und „Executor“ gelten nur in „erweitert“. */
const ALT = /\bZugang\b|\bZugänge\b|\bAnbieter\b|KI-Dienst|\bAusführer|\bAusführender|Executor/;
const ohneText = html => String(html).replace(/<[^>]+>/g, " ");
const pruefe = (html, wo, alt) => {
  const m = (alt || ALT).exec(ohneText(html));
  assert.equal(m, null, wo + ": alter Begriff „" + (m && m[0]) + "“ steht noch in der Oberfläche");
};

// Reiter „KI“ ohne Buch: kein alter Begriff, „Verbindung“ steht da
let {api} = make();
const ki = api.kiBody();
pruefe(ki, "Reiter KI ohne Buch");
assert.match(ki, /KI-Verbindungen \(Bibliothek\)/, "die Verbindungen der Bibliothek werden benannt");

// Reiter „KI“ mit Buch: der Weg zum Buchformular nennt „KI-Verbindung (Buch)“
({api} = make({S:{book:{slug:"b"}}}));
const kiBuch = api.kiBody();
pruefe(kiBuch, "Reiter KI mit Buch");
assert.match(kiBuch, /KI-Verbindung \(Buch\)/);

// Darstellung „erweitert“: „Ausführer“ ist dort erlaubt, die alten Wörter bleiben trotzdem draußen
api.SET.assistant = {display:"erweitert"};
const kiErw = api.kiBody();
assert.match(kiErw, /<b>Ausführender Dienst<\/b>/, "in „erweitert“ steht der Ausführer");
pruefe(kiErw, "Reiter KI erweitert", /\bZugang\b|\bZugänge\b|\bAnbieter\b|KI-Dienst/);
api.SET.assistant = {};

// Bibliothek-Einstellungen: Verbindung und Modell, ohne Ausführer
const lib = api.kiLibraryProviderCard();
pruefe(lib, "Bibliothek-Einstellungen");
assert.match(lib, /<b>KI-Verbindung \(Bibliothek\)<\/b>/);

// Reiter „Verbindungen“ in den Bibliothek-Einstellungen (#1773)
pruefe(api.kiZugangBody(), "Reiter Verbindungen");
assert.match(api.kiZugangBody(), /KI-Verbindungen/);

// Reiterleisten: Geräte-Einstellungen und Bibliothek-Einstellungen getrennt (#1773)
assert.equal(api.SET_TABS.map(t => t.title).join("|"), "Konto|Darstellung|App und Gerät|Erweitert|Fehlermeldungen");
assert.equal(api.LIBSET_TABS.map(t => t.title).join("|"), "Bibliothek|KI|Verbindungen|Connectoren|Website");
const srcE = harness.read("einstellungen-web.js");
assert.match(srcE, /" Verbindungen bereit"/, "der Status zählt Verbindungen");
assert.match(srcE, /" Verbindungen, Schlüssel fehlt"/, "der Status nennt fehlende Schlüssel an Verbindungen");
assert.equal(/" [^"\n]*(Zugängen|Zugänge,|Anbieter-\/Modellpaar)[^"\n]*"/.test(srcE), false, "keine alten Begriffe in den Statusmeldungen");

// Zeilen der Bibliothek: Spaltenkopf „Verbindung“, keine alten Begriffe
const tabelle = api.kizTabelle({level:"library", defs:[{id:"anthropic", name:"Claude (Anthropic)"}], eigen:{}, prefix:"ki-access"});
assert.match(tabelle, /<td class="dim">Verbindung<\/td>/, "Spaltenkopf heißt Verbindung");
pruefe(tabelle, "Zeilen der Bibliothek");

// Zeichenketten der Oberflächentexte: keine alten Begriffe (Kennungen und Kommentare bleiben außen vor)
for (const f of ["ki-web.js", "ki-zugangszeilen-web.js"]){
  const src = harness.read(f).replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal(/"[^"\n]*(Zugang|Zugänge|Anbieter|KI-Dienst)[^"\n]*"/.test(src), false, f + ": kein alter Begriff in einer Zeichenkette");
}
console.log("ki-begriffe: ok");
