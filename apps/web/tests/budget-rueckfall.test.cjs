// Rückfall auf die nächste Position (#1711, A4): derselbe Auftrag, Klartext nennt Grund und Übernehmer.
// Aufruf: node apps/web/tests/budget-rueckfall.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");

const TAG = "2026-12-21T10:00:00";
function make(o){
  o = o || {};
  const speicher = Object.assign({}, o.speicher || {});
  const ctx = {console, store:{get:k => (k in speicher ? speicher[k] : null), set:(k, v) => { speicher[k] = v; }}};
  harness.run(ctx, ["ai/budget-web.js"]);
  return {ctx, speicher};
}
const fehler = (error_class, message) => Object.assign(new Error(message || "Fehler"), {code:"ai_lauf", error_class});

(async () => {
  const REIHE = [
    {id:"anthropic", name:"Claude", type:"anthropic", enabled:true, position:1, limit_runs:5},
    {id:"compat-2", name:"Eigener Server", type:"openai_compatible", enabled:true, position:2, base_url:"http://localhost:11434"}
  ];

  // 1. Position 1 lehnt den Schlüssel ab: Position 2 übernimmt, die Meldung nennt beides
  {
    const {ctx} = make();
    const gesehen = [];
    const lauf = await ctx.budgetLauf(REIHE, {jetzt:TAG, start:async row => {
      gesehen.push(row.id);
      if (row.id === "anthropic") throw fehler("auth", "Der Schlüssel wurde abgelehnt.");
      return {id:"lauf-2"};
    }});
    assert.equal(lauf.id, "lauf-2");
    assert.equal(lauf.verbindung.id, "compat-2");
    assert.deepEqual(gesehen, ["anthropic", "compat-2"]);
    assert.equal(lauf.uebernahme, true);
    assert.match(lauf.text, /Position 2 \(Eigener Server\) übernimmt/);
    assert.match(lauf.text, /Position 1 \(Claude\): Schlüssel abgelehnt/);
    // der gescheiterte Lauf verbraucht kein Budget
    assert.equal(ctx.budgetZustand(REIHE[0], TAG).runs, 0);
    // der übernommene Lauf ist gebucht
    assert.equal(ctx.budgetZustand(REIHE[1], TAG).runs, 1);
  }

  // 2. Position 1 ist am Limit: Position 2 übernimmt, ohne dass Position 1 angesprochen wird
  {
    const {ctx} = make();
    ctx.budgetVerbuchen(ctx.budgetReservieren(REIHE[0], {jetzt:TAG}), {jetzt:TAG});
    for (let i = 0; i < 4; i++) ctx.budgetVerbuchen(ctx.budgetReservieren(REIHE[0], {jetzt:TAG}), {jetzt:TAG});
    assert.equal(ctx.budgetZustand(REIHE[0], TAG).ok, false, "Limit 5 ist erreicht");
    const gesehen = [];
    const lauf = await ctx.budgetLauf(REIHE, {jetzt:TAG, start:async row => { gesehen.push(row.id); return {id:"lauf-3"}; }});
    assert.deepEqual(gesehen, ["compat-2"], "die volle Verbindung wird nicht angesprochen");
    assert.match(lauf.text, /Position 1 \(Claude\): Limit erreicht/);
  }

  // 3. Ohne Limit: kostenpflichtige Position 1 wird übergangen, der eigene Server läuft
  {
    const {ctx} = make();
    const ohneLimit = [{id:"openai", name:"OpenAI", type:"openai", enabled:true, position:1}, REIHE[1]];
    const lauf = await ctx.budgetLauf(ohneLimit, {jetzt:TAG, start:async () => ({id:"lauf-4"})});
    assert.equal(lauf.verbindung.id, "compat-2");
    assert.match(lauf.text, /Position 1 \(OpenAI\): kein Limit gesetzt/);
  }

  // 4. Fähigkeit fehlt: die Verbindung wird vor dem Start übergangen
  {
    const {ctx} = make();
    const lauf = await ctx.budgetLauf(REIHE, {jetzt:TAG,
      kann:row => row.id !== "anthropic",
      start:async () => ({id:"lauf-5"})});
    assert.equal(lauf.verbindung.id, "compat-2");
    assert.match(lauf.text, /Fähigkeit fehlt/);
  }

  // 4b. #1765: gibt die Vorabprüfung einen Grund zurück, steht er im Klartext
  {
    const {ctx} = make();
    const grund = {code:"ai_lauf", missing:["key"],
      message:"Für diesen Auftrag fehlt ein Schlüssel. Trage ihn in Einstellungen › KI ein. Gestartet wurde nichts."};
    const lauf = await ctx.budgetLauf(REIHE, {jetzt:TAG,
      kann:row => row.id === "anthropic" ? grund : null,
      start:async () => ({id:"lauf-5b"})});
    assert.equal(lauf.verbindung.id, "compat-2");
    assert.match(lauf.text, /Position 1 \(Claude\): Fähigkeit fehlt – Für diesen Auftrag fehlt ein Schlüssel/);
    assert.equal(lauf.protokoll[0].text, grund.message);
  }

  // 4c. #1765: auch wenn niemand übernimmt, bleibt der Grund in der Meldung
  {
    const {ctx} = make();
    const text = "Dieser Anschluss kann Werkzeuge nicht.";
    await assert.rejects(
      ctx.budgetLauf(REIHE, {jetzt:TAG, kann:() => text, start:async () => ({id:"x"})}),
      e => {
        assert.match(e.message, /Kein Lauf gestartet/);
        assert.match(e.message, /Fähigkeit fehlt – Dieser Anschluss kann Werkzeuge nicht\./);
        assert.match(e.message, /Einstellungen › KI/);
        assert.equal(e.protokoll.length, 2);
        return true;
      });
  }

  // 5. Alle scheitern: ein Klartext mit allen Gründen, Code ai_budget
  {
    const {ctx} = make();
    await assert.rejects(
      ctx.budgetLauf(REIHE, {jetzt:TAG, start:async row => { throw fehler(row.id === "anthropic" ? "quota" : "unavailable"); }}),
      e => {
        assert.equal(e.code, "ai_budget");
        assert.match(e.message, /Kein Lauf gestartet/);
        assert.match(e.message, /Guthaben leer/);
        assert.match(e.message, /nicht erreichbar/);
        assert.match(e.message, /Einstellungen › KI/);
        assert.equal(e.protokoll.length, 2);
        return true;
      });
    assert.equal(ctx.budgetZustand(REIHE[0], TAG).runs, 0, "keine Reservierung bleibt liegen");
    assert.equal(ctx.budgetZustand(REIHE[1], TAG).runs, 0);
  }

  // 6. Keine Verbindung eingeschaltet: eigener Klartext statt Absturz
  {
    const {ctx} = make();
    await assert.rejects(ctx.budgetLauf([], {jetzt:TAG, start:async () => ({id:"x"})}), e => {
      assert.equal(e.code, "ai_budget");
      assert.match(e.message, /keine Verbindung eingeschaltet/);
      return true;
    });
  }

  // 7. Verdrahtung im Anschluss: GW_PORTS.ai.start geht über die Kette und liefert die Kennung der übernehmenden Verbindung
  {
    const vm = require("node:vm");
    const ctx = {
      console, S:{book:{branch:"main"}}, GW_PORTS: {},
      store:(() => { const s = {}; return {get:k => (k in s ? s[k] : null), set:(k, v) => { s[k] = v; }}; })(),
      kiAccessList: () => [
        {id:"anthropic", name:"Claude", type:"anthropic", enabled:true, position:1, limit_runs:5, model:"claude-sonnet-4", key_name:"ANTHROPIC_API_KEY"},
        {id:"compat-2", name:"Eigener Server", type:"openai_compatible", enabled:true, position:2, model:"qwen", base_url:"http://localhost:11434"}
      ],
      kiKeyValue: key => (key === "ANTHROPIC_API_KEY" ? "sk-ant-test-123456" : ""),
      ohConsentOk: () => true, ohConsentWhy: () => ""
    };
    harness.run(ctx, ["ai/provider-core-web.js", "ai/executor-web.js", "ai/budget-web.js", "ai/lauf-anschluss-web.js"]);
    vm.runInContext(`GW_EXECUTORS.register("anthropic", () => ({name:"anthropic", capabilities:() => ({}),
      start: async () => { throw Object.assign(new Error("Der Schlüssel wurde abgelehnt."), {code:"ai_lauf", error_class:"auth"}); },
      status: async () => ({}), result: async () => ({}), cancel: async () => ({})}));
    GW_EXECUTORS.register("openai_compatible", () => ({name:"openai_compatible", capabilities:() => ({}),
      start: async (prompt, opts) => "lauf-" + opts.verbindung.id, status: async () => ({}), result: async () => ({}), cancel: async () => ({})}));
    this.anschluss = aiLaufAnschluss();`, ctx);
    const id = await ctx.anschluss.start("Bitte Kapitel prüfen.", {jetzt:TAG});
    assert.equal(id, "lauf-compat-2", "die zweite Position hat übernommen");
    assert.match(ctx.anschluss.uebernahme(), /Eigener Server/);
    assert.match(ctx.anschluss.uebernahme(), /Schlüssel abgelehnt/);
    assert.equal(ctx.budgetZustand({id:"anthropic", type:"anthropic", limit_runs:5}, TAG).runs, 0, "Position 1 verbraucht nichts");
    assert.equal(ctx.budgetZustand({id:"compat-2", type:"openai_compatible"}, TAG).runs, 1, "Position 2 ist gebucht");
  }

  console.log("budget-Rückfall: alle Prüfungen bestanden");
})().catch(e => { console.error(e && (e.stack || e.message || e)); process.exit(1); });
