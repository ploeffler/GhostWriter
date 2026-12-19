// Buchweite Läufe über den Anthropic-Anschluss (Q421 zu #1584): Teile, Zwischenstand, Abbruch, Kosten, Paket.
// Aufruf: node apps/web/tests/anthropic-buch.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(WEB, name), "utf8");
const KEY = "sk-ant-secret-123456";
const TEILE = [
  {pfad:"buch/kapitel/01.md", titel:"Ankunft", text:"Sie kam am Abend an und blieb im Tor stehen."},
  {pfad:"buch/kapitel/02.md", titel:"Der Regen", text:"Der Regen fiel seit dem Morgen. Sie schwieg."},
  {pfad:"buch/kapitel/03.md", titel:"Abschied", text:"Am Ende ging sie ohne ein Wort."}
];

function make(over){
  over = over || {};
  const calls = {requests: [], pushed: [], prs: []};
  const stored = Object.assign({}, over.stored === undefined ? {[("gw_anthropic_key")]: KEY} : over.stored);
  let n = 0;
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, AbortController, setTimeout,
    store: {get: k => (k in stored ? stored[k] : null), set: (k, v) => { stored[k] = v; }},
    fetch: async (url, init) => {
      n += 1;
      calls.requests.push({url, init, n});
      if (over.fetch) return over.fetch(url, init, calls, n);
      const text = "Überarbeitet " + n + ": " + (over.antwort || "Der Text steht glatter da.");
      return {ok:true, status:200, json: async () => ({id:"msg_" + n, model:"claude-haiku-5-5", stop_reason:"end_turn",
        content:[{type:"text", text}], usage:{input_tokens:100, output_tokens:40}})};
    }
  };
  ctx.GW_PORTS = {
    git: {
      async pushFiles(branch, files, message, action){ calls.pushed.push({branch, files, message, action}); },
      async createPR(o){ calls.prs.push(o); return {html_url:"https://github.com/x/y/pull/2"}; }
    }
  };
  vm.createContext(ctx);
  vm.runInContext([read("ai/provider-core-web.js"), read("ai/executor-web.js"), read("ai/anthropic-web.js"),
    read("ai/anthropic-auftraege-web.js"), read("ai/anthropic-buch-web.js")].join("\n") +
    "\nthis.api={GW_EXECUTORS, gwExecutorMake, gwAnthropicBuchPlan, gwAnthropicBuchStart, gwAnthropicBuchStatus," +
    " gwAnthropicBuchErgebnis, gwAnthropicBuchAbbrechen, gwAnthropicBuchPaket, gwAnthropicBuchGrenzen," +
    " gwAnthropicBuchKosten, GW_ANTHROPIC_BUCH_GRENZEN};", ctx);
  return {ctx, calls, api: ctx.api};
}
const warte = async (impl, id) => { for (let i = 0; i < 200; i++){ const st = await impl.status(id); if (st.state !== "running") return st; await new Promise(r => setTimeout(r, 5)); } return impl.status(id); };
const body = c => JSON.parse(c.init.body);
const plain = o => JSON.parse(JSON.stringify(o));

(async () => {
  // 1. Plan: Grenzen, und was warum zu Hause bleibt
  let t = make();
  const plan = t.api.gwAnthropicBuchPlan(TEILE, {});
  assert.equal(plan.teile.length, 3);
  assert.equal(plan.zeichen, TEILE.reduce((s, x) => s + x.text.length, 0));
  assert.deepEqual(plain(plan.weggelassen), []);
  const knapp = t.api.gwAnthropicBuchPlan(TEILE.concat([{pfad:"buch/kapitel/04.md", text:"x".repeat(50)}]), {maxTeile:3});
  assert.deepEqual(plain(knapp.weggelassen), [{pfad:"buch/kapitel/04.md", grund:"über der Zahl der Teile (3)"}]);
  const gross = t.api.gwAnthropicBuchPlan([{pfad:"a.md", text:"x".repeat(2001)}], {maxZeichen:2000});
  assert.match(gross.weggelassen[0].grund, /größer als 2000/);
  const leer = t.api.gwAnthropicBuchPlan([{pfad:"", text:"Text"}, {pfad:"b.md", text:"   "}], {});
  assert.deepEqual(plain(leer.weggelassen.map(w => w.grund)), ["leer", "leer"]);
  assert.match(t.api.gwAnthropicBuchPlan([], {}).hinweis, /Kein Teil passt/);

  // 2. Lauf in Teilen: eine Anfrage je Teil, Zwischenstand, gesammelte Vorschläge
  t = make();
  const impl = t.api.gwExecutorMake("anthropic-buch");
  const id = await impl.start("Glätte die Übergänge.", {teile:TEILE});
  const st = await warte(impl, id);
  assert.equal(st.state, "done");
  assert.deepEqual(plain(st.progress), {done:3, total:3});
  assert.match(st.text, /3 von 3 Teilen/);
  assert.equal(t.calls.requests.length, 3, "ein Aufruf je Teil");
  const ersterBody = body(t.calls.requests[0]);
  assert.match(ersterBody.system, /ausschließlich den überarbeiteten Text/);
  assert.match(ersterBody.messages[0].content, /Sie kam am Abend an/);
  assert.match(ersterBody.messages[0].content, /Glätte die Übergänge/);
  assert.match(body(t.calls.requests[2]).messages[0].content, /Am Ende ging sie ohne ein Wort/);
  const ergebnis = await impl.result(id);
  assert.equal(ergebnis.teile.length, 3);
  assert.deepEqual(plain(ergebnis.teile.map(x => x.pfad)), TEILE.map(x => x.pfad));
  assert.match(ergebnis.teile[1].neu, /Überarbeitet 2/);
  assert.equal(ergebnis.teile[1].alt, TEILE[1].text);
  assert.match(ergebnis.text, /3 von 3 Teilen mit Vorschlag/);
  assert.equal(t.calls.pushed.length, 0, "der Lauf schreibt nichts");

  // 3. Kosten-Hinweis: Token gezählt, Preise nicht geschätzt
  assert.deepEqual(plain(ergebnis.usage), {input_tokens:300, output_tokens:120});
  assert.match(ergebnis.kosten_hinweis, /300 Eingabe- und 120 Ausgabe-Token in 3 Anfragen/);
  assert.match(ergebnis.kosten_hinweis, /hier wird nichts geschätzt/);
  assert.equal(t.api.gwExecutorMake("anthropic-buch").capabilities().cost, false, "Kosten nicht zugesagt");

  // 4. Zusagen des Ausführers: Fortschritt, Abbruch, Zusammenfassung – kein Schreibzugriff
  const caps = t.api.gwExecutorMake("anthropic-buch").capabilities();
  assert.deepEqual(plain(caps), {progress:true, cancel:true, cost:false, summary:true,
    repoWrite:false, streaming:false, longRuns:false});
  assert.ok(t.api.GW_EXECUTORS.names().includes("anthropic-buch"), "im Rahmen angemeldet");
  assert.ok(t.api.GW_EXECUTORS.names().includes("openhands"), "OpenHands bleibt daneben");

  // 5. Abbruch zwischen den Teilen: fertige bleiben, offene gehen nicht mehr hinaus
  t = make({fetch: (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener("abort", () => { const e = new Error("aborted"); e.name = "AbortError"; reject(e); });
    setTimeout(() => resolve({ok:true, status:200, json: async () => ({model:"claude-haiku-5-5",
      content:[{type:"text", text:"Vorschlag"}], usage:{input_tokens:10, output_tokens:5}})}), 15);
  })});
  const breit = t.api.gwExecutorMake("anthropic-buch");
  const langId = await breit.start("Kürzen.", {teile:TEILE});
  await new Promise(r => setTimeout(r, 5));
  assert.equal((await breit.status(langId)).state, "running");
  const gestoppt = await breit.cancel(langId);
  assert.equal(gestoppt.stopped, true);
  assert.match(gestoppt.text, /offene Teile werden nicht mehr geschickt/);
  const nachAbbruch = await warte(breit, langId);
  assert.equal(nachAbbruch.state, "canceled");
  assert.match(nachAbbruch.text, /Abgebrochen nach \d von 3 Teilen/);
  const teilErgebnis = await breit.result(langId);
  assert.equal(teilErgebnis.abgebrochen, true);
  assert.ok(t.calls.requests.length < 3, "offene Teile wurden nicht mehr geschickt: " + t.calls.requests.length);
  assert.equal((await breit.cancel(langId)).stopped, false, "ein beendeter Lauf lässt sich nicht abbrechen");

  // 6. Änderungspaket erst nach Bestätigung – dann alle geänderten Teile in einem Paket
  t = make();
  const buch = t.api.gwExecutorMake("anthropic-buch");
  const paketId = await buch.start("Glätten.", {teile:TEILE});
  await warte(buch, paketId);
  await assert.rejects(() => t.api.gwAnthropicBuchPaket(paketId, {branch:"arbeit"}),
    e => e.error_class === "invalid" && /erst nach deiner Bestätigung/.test(e.message));
  assert.equal(t.calls.pushed.length, 0, "ohne Bestätigung kein Schreiben");
  await assert.rejects(() => t.api.gwAnthropicBuchPaket(paketId, {bestaetigt:true}),
    e => /Arbeits-Branch/.test(e.message));
  const paket = await t.api.gwAnthropicBuchPaket(paketId, {bestaetigt:true, branch:"arbeit", base:"main"});
  assert.equal(paket.ok, true);
  assert.equal(paket.branch, "arbeit");
  assert.deepEqual(plain(paket.dateien), TEILE.map(x => x.pfad));
  assert.equal(paket.url, "https://github.com/x/y/pull/2");
  assert.match(paket.kosten_hinweis, /Eingabe-/);
  assert.equal(t.calls.pushed.length, 1, "ein Schreibvorgang");
  assert.equal(t.calls.pushed[0].files.length, 3);
  assert.equal(t.calls.pushed[0].action, "ai.buch.uebernahme");
  assert.equal(t.calls.prs.length, 1);
  assert.match(t.calls.prs[0].body, /erst mit dem Merge/);

  // 7. Unveränderte Teile kommen nicht ins Paket
  t = make({fetch: async () => ({ok:true, status:200, json: async () => ({model:"claude-haiku-5-5",
    content:[{type:"text", text:"Schon gut so."}], usage:{input_tokens:5, output_tokens:2}})})});
  const gleich = t.api.gwExecutorMake("anthropic-buch");
  const gleichId = await gleich.start("Prüfen.", {teile:[{pfad:"a.md", text:"Schon gut so."}]});
  await warte(gleich, gleichId);
  await assert.rejects(() => t.api.gwAnthropicBuchPaket(gleichId, {bestaetigt:true, branch:"arbeit"}),
    e => /Kein Teil ist geändert/.test(e.message));
  assert.equal(t.calls.pushed.length, 0);

  // 8. Grenzen zu OpenHands benannt
  const grenzen = t.api.gwAnthropicBuchGrenzen();
  assert.ok(grenzen.length >= 5);
  assert.ok(grenzen.some(g => /OpenHands/.test(g)), "Grenze zu OpenHands benannt");
  assert.ok(grenzen.some(g => /schreibt nichts/.test(g)));
  assert.ok(grenzen.some(g => /Abbruch/.test(g)));

  // 9. Leerer Auftrag ohne Teile: Klartext vor dem Start
  t = make();
  await assert.rejects(() => t.api.gwExecutorMake("anthropic-buch").start("Glätten.", {}),
    e => /Kein Teil passt/.test(e.message));
  assert.equal(t.calls.requests.length, 0);

  // 9. Abgeschnittener Teil: erkannt, im Hinweis genannt, nicht geschrieben
  t = make({fetch: async (url, init, calls, n) => ({ok:true, status:200, json: async () => ({id:"msg_" + n,
    model:"claude-haiku-5-5", stop_reason:n === 2 ? "max_tokens" : "end_turn",
    content:[{type:"text", text:"Überarbeitet " + n + ": Der Text steht glatter da."}], usage:{input_tokens:10, output_tokens:5}})})});
  const halbPlan = t.api.gwAnthropicBuchPlan(TEILE, {});
  const halbLauf = t.api.gwAnthropicBuchStart(halbPlan, "Glätte die Übergänge.", {});
  await halbLauf.done;
  const halbErgebnis = t.api.gwAnthropicBuchErgebnis(halbLauf.id);
  assert.deepEqual(plain(halbErgebnis.teile.map(x => !!x.abgeschnitten)), [false, true, false],
    "nur der abgeschnittene Teil ist markiert");
  assert.match(halbErgebnis.teile[1].hinweis, /abgeschnitten/, "der Hinweis sagt es im Klartext");
  const vorher = t.calls.pushed.length;
  await assert.rejects(() => t.api.gwAnthropicBuchPaket(halbLauf.id, {bestaetigt:true, branch:"arbeit"}),
    e => /abgeschnitten/.test(e.message) && /buch\/kapitel\/02\.md/.test(e.message),
    "das Paket nennt den abgeschnittenen Teil und wird nicht geschrieben");
  assert.equal(t.calls.pushed.length, vorher, "kein Schreibaufruf mit einem halben Teil");

  console.log("anthropic-buch.test.cjs: ok");
})();
