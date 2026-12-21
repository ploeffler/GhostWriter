// Tages- und Kostenlimit je Verbindung (#1711, A4): Reservieren vor dem Lauf, Verbuchen danach, neuer Tag = null.
// Aufruf: node apps/web/tests/budget.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");

function make(o){
  o = o || {};
  const speicher = Object.assign({}, o.speicher || {});
  const ctx = {
    console,
    store: {get: k => (k in speicher ? speicher[k] : null), set: (k, v) => { speicher[k] = v; }}
  };
  harness.run(ctx, ["ai/budget-web.js"]);
  return {ctx, speicher};
}
const ROW = x => Object.assign({id:"anthropic", name:"Claude (Anthropic)", type:"anthropic", enabled:true, position:1}, x);
const TAG = "2026-12-21T10:00:00";
const TAG2 = "2026-12-22T10:00:00";

(async () => {
  // 1. Kostenpflichtige Verbindung ohne Limit: kein Lauf, Klartext nennt den Weg
  let {ctx} = make();
  let z = ctx.budgetZustand(ROW(), TAG);
  assert.equal(z.ok, false);
  assert.equal(z.grund, "kein-limit");
  assert.match(z.text, /ohne Limit startet kein Lauf/);
  assert.throws(() => ctx.budgetReservieren(ROW(), {jetzt:TAG}), e => {
    assert.equal(e.code, "ai_budget");
    assert.match(e.message, /Ohne Limit kein Lauf/);
    assert.match(e.message, /Einstellungen › KI/);
    return true;
  });

  // 2. Eigener Server (openai_compatible) läuft ohne Limit
  const EIGEN = ROW({id:"compat-2", name:"Eigener Server", type:"openai_compatible", position:2, base_url:"http://localhost:11434"});
  assert.equal(ctx.budgetZustand(EIGEN, TAG).ok, true);
  const eigenRes = ctx.budgetReservieren(EIGEN, {jetzt:TAG});
  assert.ok(eigenRes.token, "Reservierung für den eigenen Server");
  ctx.budgetVerbuchen(eigenRes, {jetzt:TAG});

  // 3. Limit in Läufen: der erste Lauf geht, der zweite nicht
  const {ctx: c2} = make();
  const LIM = ROW({limit_runs:1});
  const r1 = c2.budgetReservieren(LIM, {jetzt:TAG});
  assert.throws(() => c2.budgetReservieren(LIM, {jetzt:TAG}), e => {
    assert.match(e.message, /Limit erreicht/);
    assert.match(e.message, /wieder ab 0:00/);
    return true;
  });
  c2.budgetVerbuchen(r1, {jetzt:TAG});

  // 4. Zwei parallele Läufe überschreiten das Limit nicht: die Reservierung zählt sofort
  const {ctx: c3} = make();
  const ZWEI = ROW({id:"openai", type:"openai", limit_runs:2});
  const a = c3.budgetReservieren(ZWEI, {jetzt:TAG});
  const b = c3.budgetReservieren(ZWEI, {jetzt:TAG});
  assert.throws(() => c3.budgetReservieren(ZWEI, {jetzt:TAG}), e => { assert.match(e.message, /Limit erreicht/); return true; }, "die dritte Reservierung wird abgewiesen");
  c3.budgetVerbuchen(a, {jetzt:TAG});
  c3.budgetVerbuchen(b, {jetzt:TAG});
  assert.equal(c3.budgetZustand(ZWEI, TAG).runs, 2);
  assert.equal(c3.budgetZustand(ZWEI, TAG).ok, false, "mit zwei von zwei Läufen ist das Limit erreicht");

  // 5. Freigeben: ein gescheiterter Lauf verbraucht nichts
  const {ctx: c4} = make();
  const FREI = ROW({limit_runs:1});
  const res = c4.budgetReservieren(FREI, {jetzt:TAG});
  assert.equal(c4.budgetZustand(FREI, TAG).runs, 1, "die Reservierung zählt");
  c4.budgetFreigeben(res, {jetzt:TAG});
  assert.equal(c4.budgetZustand(FREI, TAG).runs, 0, "nach dem Freigeben ist wieder Platz");
  assert.ok(c4.budgetReservieren(FREI, {jetzt:TAG}).token, "der Lauf lässt sich erneut reservieren");

  // 6. Kostenlimit in Euro: Umrechnung aus US-Dollar, Näherung wird gekennzeichnet
  const {ctx: c5} = make();
  const EURO = ROW({id:"google", type:"google", limit_eur:1});
  assert.equal(c5.budgetEurAusUsd(1), 0.92);
  assert.match(c5.budgetKursText(), /Kurs 0,92/);
  const e1 = c5.budgetReservieren(EURO, {jetzt:TAG, kosten:0.6});
  c5.budgetVerbuchen(e1, {jetzt:TAG, kosten:0.6});
  assert.equal(c5.budgetZustand(EURO, TAG).eur, 0.6);
  assert.throws(() => c5.budgetReservieren(EURO, {jetzt:TAG, kosten:0.6}), e => { assert.match(e.message, /Limit erreicht/); return true; });

  // 7. Anzeige: „Nutzung heute: X von Y Läufen, ≈ Z €“ und „Limit erreicht, wieder ab 0:00“
  const {ctx: c6} = make();
  const TEXT = ROW({limit_runs:5, limit_eur:2});
  const t1 = c6.budgetVerbuchen(c6.budgetReservieren(TEXT, {jetzt:TAG, kosten:0.38}), {jetzt:TAG, kosten:0.38});
  assert.ok(t1);
  assert.equal(c6.budgetText(TEXT, TAG), "Nutzung heute: 1 von 5 Läufen, ≈ 0,38 €");
  c6.budgetVerbuchen(c6.budgetReservieren(TEXT, {jetzt:TAG}), {jetzt:TAG});
  assert.match(c6.budgetText(TEXT, TAG), /Nutzung heute: 2 von 5 Läufen/);
  const VOLL = ROW({id:"openai", type:"openai", limit_runs:1});
  c6.budgetVerbuchen(c6.budgetReservieren(VOLL, {jetzt:TAG}), {jetzt:TAG});
  assert.equal(c6.budgetText(VOLL, TAG), "Limit erreicht, wieder ab 0:00");

  // 8. Neuer Tag: Zähler auf null, ohne dass jemand löscht
  const {ctx: c7} = make();
  const NEU = ROW({limit_runs:1});
  c7.budgetVerbuchen(c7.budgetReservieren(NEU, {jetzt:TAG}), {jetzt:TAG});
  assert.equal(c7.budgetZustand(NEU, TAG).ok, false);
  const morgen = c7.budgetZustand(NEU, TAG2);
  assert.equal(morgen.runs, 0, "am nächsten Tag zählt nichts mehr");
  assert.equal(morgen.ok, true);
  assert.ok(c7.budgetReservieren(NEU, {jetzt:TAG2}).token, "am nächsten Tag geht wieder ein Lauf");

  // 9. Verdorbene Ablage: der Zähler beginnt bei null statt zu werfen
  const broken = make({speicher:{"gw_ai_budget":"{kaputt"}});
  assert.equal(broken.ctx.budgetZustand(ROW({limit_runs:2}), TAG).runs, 0);

  // 10. Kette: eingeschaltete Verbindungen in der Reihenfolge ihrer Position, ausgeschaltete fallen weg
  const kette = ctx.budgetKette([
    {id:"b", name:"B", type:"openai", enabled:true, position:3},
    {id:"a", name:"A", type:"anthropic", enabled:true, position:1},
    {id:"x", name:"X", type:"google", enabled:false, position:2}
  ]);
  assert.deepEqual(kette.map(r => r.id), ["a", "b"]);
  assert.equal(kette[0].platz, 1);

  // 10b. Eine liegengebliebene Reservierung verfällt nach einer Stunde, damit sie den Tag nicht blockiert
  const {ctx: c9} = make();
  const LIEGEN = ROW({limit_runs:1});
  c9.budgetReservieren(LIEGEN, {jetzt:TAG});
  assert.equal(c9.budgetZustand(LIEGEN, TAG).ok, false, "die Reservierung zählt zunächst");
  const spaeter = "2026-12-21T11:30:00";
  assert.equal(c9.budgetZustand(LIEGEN, spaeter).runs, 0, "nach einer Stunde ist sie verfallen");
  assert.ok(c9.budgetReservieren(LIEGEN, {jetzt:spaeter}).token, "der Lauf geht wieder");

  // 11. Der Schlüsselwert taucht in keiner Meldung auf
  const {ctx: c8} = make();
  try { c8.budgetReservieren(ROW({name:"Claude", limit_runs:1}), {jetzt:TAG, kosten:5, key:"sk-ant-geheim-123456"}); }
  catch (e) { assert.ok(!String(e.message).includes("geheim")); }

  console.log("budget: alle Prüfungen bestanden");
})().catch(e => { console.error(e && (e.stack || e.message || e)); process.exit(1); });
