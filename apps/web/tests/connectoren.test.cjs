// Connectoren (#1715, B4): Standard aus, ohne Limit kein Aufruf, höchstens drei Zuweisungen,
// Token maskiert, Erlaubnisliste wirkt, „Prüfen“ ruft nur tools/list auf.
// Aufruf: node apps/web/tests/connectoren.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");

const TOKEN = "tvly-" + "test-token-1234567890";
const TAG = "2026-12-22T10:00:00";
const FILES = ["ai/connectoren-katalog-web.js", "ai/budget-web.js", "ai/connectoren-web.js"];

function make(o){
  o = o || {};
  const speicher = Object.assign({}, o.speicher || {});
  const ctx = {console, store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = v; }}};
  harness.run(ctx, FILES);
  return {ctx, speicher};
}
function bereit(ctx, extra){
  let c = ctx.connectorNeu("tavily");
  c = ctx.connectorTokenSetzen(c, TOKEN);
  c = ctx.connectorErlaubnisSetzen(c, ["tavily_search"]);
  c = ctx.connectorSichern(Object.assign({}, c, {an:true}, extra || {}));
  return c;
}

(async () => {
  // 1. Katalog: drei Token-Dienste, fal.ai ausgegraut; nur Katalog, keine freie Adresse
  let {ctx} = make();
  assert.deepEqual(Array.from(ctx.connectorenKatalogListe(), k => k.id), ["tavily", "apify", "elevenlabs", "fal"]);
  assert.equal(ctx.connectorKatalog("tavily").verfuegbar, true);
  assert.equal(ctx.connectorKatalog("apify").verfuegbar, true);
  assert.equal(ctx.connectorKatalog("fal").verfuegbar, false);
  assert.match(ctx.connectorKatalog("fal").grund, /OAuth/);
  assert.throws(() => ctx.connectorNeu("unbekannt"), e => {
    assert.equal(e.code, "ai_connector");
    assert.match(e.message, /steht nicht im Katalog/);
    return true;
  });
  assert.throws(() => ctx.connectorAnlegen("fal"), e => {
    assert.equal(e.code, "ai_connector");
    assert.match(e.message, /nicht nutzbar/);
    return true;
  });
  const angelegt = ctx.connectorAnlegen("tavily");
  assert.equal(angelegt.an, false);
  assert.throws(() => ctx.connectorAnlegen("tavily"), e => { assert.match(e.message, /bereits angelegt/); return true; });

  // 2. Standard aus
  const neu = ctx.connectorNeu("tavily");
  assert.equal(neu.an, false);
  assert.equal(neu.zuweisungen.length, 0);
  assert.equal(ctx.connectorZustand(neu, TAG).state, "aus");
  assert.equal(ctx.connectorZustand(neu, TAG).text, "aus");

  // 3. Ohne Limit läuft nichts, auch mit Token und Erlaubnisliste
  let c = bereit(ctx, {limit_aufrufe:null, limit_eur:null});
  const ohne = ctx.connectorZustand(c, TAG);
  assert.equal(ohne.state, "limit-fehlt");
  assert.match(ohne.why, /Ohne Limit startet kein Aufruf/);
  assert.throws(() => ctx.connectorReservieren(c, {jetzt:TAG}), e => {
    assert.equal(e.code, "ai_connector");
    assert.match(e.message, /Ohne Limit startet kein Aufruf/);
    return true;
  });

  // 4. Mit Limit: bereit, Reservieren zählt sofort, Verbuchen bleibt gezählt, Limit greift
  c = bereit(ctx, {limit_aufrufe:2});
  assert.equal(ctx.connectorZustand(c, TAG).state, "bereit");
  const res = ctx.connectorReservieren(c, {jetzt:TAG});
  assert.match(ctx.connectorNutzung(c, TAG).text, /1 von 2 Aufrufen/);
  ctx.connectorVerbuchen(res, {jetzt:TAG});
  assert.match(ctx.connectorNutzung(c, TAG).text, /1 von 2 Aufrufen/);
  const res2 = ctx.connectorReservieren(c, {jetzt:TAG});
  assert.throws(() => ctx.connectorReservieren(c, {jetzt:TAG}), e => { assert.match(e.message, /erreicht/); return true; });
  ctx.connectorVerbuchen(res2, {jetzt:TAG});
  assert.equal(ctx.connectorZustand(c, TAG).state, "limit-erreicht");

  // 5. Token maskiert: nie der Wert, nur die letzten vier Zeichen
  const maske = ctx.connectorTokenMaske(c);
  assert.ok(!maske.includes(TOKEN), "die Maske enthält nicht das Token");
  assert.ok(maske.endsWith(TOKEN.slice(-4)), "die Maske nennt die letzten vier Zeichen");
  assert.ok(!JSON.stringify(ctx.connectorZustand(c, TAG)).includes(TOKEN));
  assert.ok(!JSON.stringify(ctx.connectorNutzung(c, TAG)).includes(TOKEN));
  const cNeu = ctx.connectorTokenLoeschen(c);
  assert.equal(ctx.connectorTokenMaske(cNeu), "");
  assert.equal(ctx.connectorZustand(cNeu, TAG).state, "anmeldung-noetig");

  // 6. Erlaubnisliste wirkt: nur genannte Werkzeuge, Warnung bei schreibenden Namen und leerer Liste
  c = bereit(ctx, {limit_aufrufe:5});
  assert.equal(ctx.connectorWerkzeugErlaubt(c, "tavily_search"), true);
  assert.equal(ctx.connectorWerkzeugErlaubt(c, "tavily_delete"), false);
  assert.deepEqual(Array.from(ctx.connectorWerkzeugeFiltern(c, ["tavily_search", "tavily_delete"])), ["tavily_search"]);
  assert.equal(ctx.connectorAufrufErlaubt(c, "tavily_delete", null, TAG).ok, false);
  assert.match(ctx.connectorAufrufErlaubt(c, "tavily_delete", null, TAG).text, /nicht in der Erlaubnisliste/);
  const schreibend = ctx.connectorErlaubnisWarnung(Object.assign({}, c, {erlaubnis:["create_actor", "tavily_search"]}));
  assert.deepEqual(Array.from(schreibend.schreibend), ["create_actor"]);
  assert.match(schreibend.text, /ändern etwas beim Dienst/);
  const leer = ctx.connectorErlaubnisWarnung(Object.assign({}, c, {erlaubnis:[]}));
  assert.equal(leer.leer, true);
  assert.match(leer.text, /Erlaubnisliste ist leer/);
  assert.equal(ctx.connectorZustand(Object.assign({}, c, {erlaubnis:[]}), TAG).state, "erlaubnis-fehlt");

  // 7. Zuweisungen: Standard keine, höchstens drei, doppelt zählt nicht
  let z = ctx.connectorNeu("apify");
  assert.equal(z.zuweisungen.length, 0);
  z = ctx.connectorZuweisen(z, "anthropic");
  z = ctx.connectorZuweisen(z, "anthropic");
  assert.deepEqual(Array.from(z.zuweisungen), ["anthropic"], "dieselbe Verbindung wird nicht doppelt gezählt");
  z = ctx.connectorZuweisen(z, "openai");
  z = ctx.connectorZuweisen(z, "google");
  assert.throws(() => ctx.connectorZuweisen(z, "openhands"), e => {
    assert.equal(e.code, "ai_connector");
    assert.match(e.message, /Höchstens drei KI-Verbindungen/);
    return true;
  });
  assert.deepEqual(Array.from(z.zuweisungen), ["anthropic", "openai", "google"]);
  assert.match(ctx.connectorZuweisungHinweis({type:"openhands"}), /nur Erlaubnis und Anzeige/);
  z = ctx.connectorZuweisungEntfernen(z, "openai");
  assert.deepEqual(Array.from(z.zuweisungen), ["anthropic", "google"]);

  // 8. Prüfen: nur tools/list, kein Modellaufruf; Token nur im Kopf, nie im Ergebnis
  c = bereit(ctx, {limit_aufrufe:5});
  const calls = [];
  const fetchMock = async (url, opts) => {
    calls.push({url, opts});
    return {ok:true, status:200, json:async () => ({result:{tools:[{name:"tavily_search"}, {name:"tavily_extract"}]}})};
  };
  const pruef = await ctx.connectorPruefen(c, {fetch:fetchMock});
  assert.equal(pruef.ok, true);
  assert.equal(pruef.free, true);
  assert.deepEqual(Array.from(pruef.tools), ["tavily_search", "tavily_extract"]);
  assert.equal(calls.length, 1, "genau eine Anfrage");
  assert.equal(calls[0].url, "https://mcp.tavily.com/mcp/");
  const body = JSON.parse(calls[0].opts.body);
  assert.equal(body.method, "tools/list");
  assert.ok(!JSON.stringify(body).includes("messages"), "kein Modellaufruf");
  assert.equal(calls[0].opts.headers.Authorization, "Bearer " + TOKEN);
  assert.ok(!JSON.stringify(pruef).includes(TOKEN), "das Ergebnis trägt kein Token");
  assert.equal(ctx.connectorPruefText(c), pruef.text);

  // 9. Prüfen ohne CORS: nicht prüfbar, keine Anfrage
  const cors = await ctx.connectorPruefen(c, {fetch:fetchMock, cors:false});
  assert.equal(cors.ok, false);
  assert.equal(cors.state, "nicht-pruefbar");
  assert.match(cors.text, /CORS/);
  assert.equal(calls.length, 1, "bei verbotenem CORS wird nichts gesendet");

  // 10. Abgelehntes Token: Anmeldung nötig
  const abgelehnt = await ctx.connectorPruefen(c, {fetch:async () => ({ok:false, status:401, json:async () => ({})})});
  assert.equal(abgelehnt.state, "anmeldung-noetig");
  assert.match(abgelehnt.text, /HTTP 401/);

  // 11. Ohne fetch (Umgebung) bleibt „Prüfen“ nicht prüfbar, statt zu raten
  const ohneFetch = await ctx.connectorPruefen(c, {});
  assert.equal(ohneFetch.state, "nicht-pruefbar");

  // 12. Aufrufe je Lauf: Deckel greift, 0 heißt kein Deckel
  const lauf = ctx.connectorLauf({id:"tavily", aufrufe_lauf:2});
  assert.equal(ctx.connectorLaufErlaubt(lauf), true);
  ctx.connectorLaufZaehlen(lauf);
  ctx.connectorLaufZaehlen(lauf);
  assert.equal(ctx.connectorLaufErlaubt(lauf), false);
  assert.throws(() => ctx.connectorLaufZaehlen(lauf), e => { assert.match(e.message, /Aufrufe je Lauf erreicht/); return true; });
  assert.equal(ctx.connectorLaufErlaubt(ctx.connectorLauf({id:"tavily"})), true);

  // 13. Gesamtlimit über alle Connectoren
  ctx.connectorenGesamtSetzen({limit_aufrufe:1});
  c = bereit(ctx, {limit_aufrufe:5});
  const g1 = ctx.connectorReservieren(c, {jetzt:TAG});
  ctx.connectorVerbuchen(g1, {jetzt:TAG});
  assert.throws(() => ctx.connectorReservieren(c, {jetzt:TAG}), e => { assert.match(e.message, /Limit erreicht/); return true; });
  assert.equal(ctx.connectorenGesamtZustand(TAG).erreicht, true);

  console.log("connectoren.test.cjs: ok");
})();
