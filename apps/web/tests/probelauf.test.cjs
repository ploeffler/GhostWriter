// Messseite für kleine Modelle (#878, Q52, #1368): Aufgabensatz, Auswertung mit festen Beispielausgaben, Tokenzahl mit Zählweise, gültige Zeitmessung,
// Roh-Antworten, Ergebnistext, Kaltlauf/Warmlauf/Schema-Gegenprobe und Abbruch. Aufruf: node apps/web/tests/probelauf.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");
const set = JSON.parse(harness.read("probelauf-aufgaben.json")), txt = JSON.parse(harness.read("probelauf-aufgaben-text.json")), list = JSON.parse(harness.read("modelle.json"));
const escHtml = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const clock = {t:0}, perf = {now:() => clock.t};
const ctx = {fmtBytes: n => String(n), store:{d:{}, set(k, v){ this.d[k] = v; }, get(k){ return this.d[k] || ""; }}, GW_PORTS:{}, fetch: async u => ({json: async () => String(u).includes("probelauf-aufgaben-text") ? txt : String(u).includes("probelauf") ? set : list}), $: () => null, esc: escHtml, window:{}, console, S:{view:"model"}, navigator:{}, document:{addEventListener(){}, visibilityState:"visible"}, setTimeout, Date, performance:perf, TransformStream, Response, AbortController, Promise};
vm.createContext(ctx); ctx.APP_VERSION = "1.8.1"; ctx.APP_BUILD = "abc123def456";
const m = harness.read("einstellungen-web.js").match(/function setEval[\s\S]*?\n}\n/); assert.ok(m);
vm.runInContext(m[0] + "\n" + harness.read("modelle-web.js") + "\n" + harness.read("probelauf-web.js") + "\nthis.api = {plbTools, plbMessages, plbEvaluate, plbSummary, plbRun, plbMedian, plbNorm, plbLoad, plbOpenButton, probelaufView, plbGenLine, plbRawText, PLB, MDL, mdlGenerate, mdlGenStats, plbTextLoad, plbTextMessages, plbTextNorm, plbDist, plbTextExtra, plbTextCut, plbTextEvaluate, plbTextSummary, plbTextRun, plbSchemaLine, plbDenkHinweis, plbMitHinweis};", ctx);
const api = ctx.api, J = v => JSON.parse(JSON.stringify(v));

// Aufgabensatz: rund 20 deutsche und 5 englische Befehle, kleine Werkzeugliste, jede Erwartung passt zu einem Werkzeug und seinen Parametern
const de = set.tasks.filter(t => t.lang === "de"), en = set.tasks.filter(t => t.lang === "en");
assert.ok(de.length >= 20 && en.length === 5, "20 deutsche und 5 englische Befehle");
assert.ok(set.tools.length <= 8, "Werkzeugliste klein halten"); assert.equal(new Set(set.tasks.map(t => t.id)).size, set.tasks.length, "eindeutige Kennungen");
for (const t of set.tasks){ const tool = set.tools.find(x => x.name === t.expect.tool); assert.ok(tool, t.id + ": Werkzeug vorhanden"); assert.deepEqual(Object.keys(t.expect.args).sort(), Object.keys(tool.parameters).sort(), t.id + ": Parameter passen"); assert.ok(t.prompt.length > 5); }
for (const t of set.tools) assert.ok(t.description.de && t.description.en, t.name + " DE/EN");
assert.ok(set.system.de && set.system.en);
assert.ok(!/https?:|upload/i.test(harness.read("probelauf-web.js").replace(/kein Upload|nichts wird hochgeladen|Nichts wird hochgeladen/gi, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/hochgeladen/g, "")), "kein Netzzugriff in der Messseite außer dem Laden der Aufgaben");

// Textkorpus (#1369, Q322): 20 bis 30 deutsche Absätze für Korrektur und Umformulierung, ohne Werkzeuge im Textpfad
const TT = txt.aufgaben;
const kind = k => TT.filter(t => t.art === k);
assert.ok(TT.length >= 20 && TT.length <= 30, "20 bis 30 Absätze");
assert.ok(kind("korrektur").length >= 12 && kind("umformulierung").length >= 12, "Korrektur und Umformulierung ausgewogen");
assert.equal(new Set(TT.map(t => t.id)).size, TT.length, "eindeutige Kennungen"); assert.ok(TT.every(t => /^[a-z]{2}\d{2}$/.test(t.id)), "stabile Kennungen wie kt01");
assert.ok(!("tools" in txt) && !("werkzeuge" in txt), "kein Werkzeugschema im Textkorpus"); assert.ok(!/tools/i.test(txt.rahmen + txt.system.de), "Auftrag nennt kein Werkzeug");
assert.ok(/\{auftrag\}/.test(txt.rahmen) && /\{eingabe\}/.test(txt.rahmen), "Rahmen setzt Auftrag und Eingabe ein"); assert.match(txt.rahmen, /nur den fertigen Absatz/);
assert.ok(txt.regeln.normalisierung.length >= 2 && txt.regeln.zulaessig.length >= 2 && txt.regeln.fehlfaelle.length >= 2 && txt.regeln.editierdistanz, "Korpusregeln dokumentiert");
for (const t of TT){
  for (const k of ["auftrag", "eingabe", "referenz"]) assert.ok(typeof t[k] === "string" && t[k].length > 20, t.id + ": " + k);
  assert.ok(typeof t.thema === "string" && t.thema.length > 4, t.id + ": thema");
  assert.ok(Array.isArray(t.varianten) && Array.isArray(t.schutz) && t.schutz.length > 0, t.id + ": Varianten und Schutzangaben");
  for (const s of t.schutz){ assert.ok(t.referenz.includes(s), t.id + ": Schutzangabe steht in der Referenz: " + s); for (const v of t.varianten) assert.ok(v.includes(s), t.id + ": Variante enthält " + s); }
  assert.equal(t.eingabe === t.referenz, t.unveraendert === true, t.id + ": Eingabe und Referenz nur bei unveränderten Absätzen gleich");
  if (t.art === "korrektur"){ assert.ok(Array.isArray(t.fehler) && (t.fehler.length > 0 || t.unveraendert === true), t.id + ": Fehlerliste oder bereits korrekt"); for (const f of t.fehler) assert.ok(f.art && f.stelle, t.id + ": Fehlerart und Stelle"); }
  else assert.ok(t.varianten.length > 0, t.id + ": Umformulierung mit zugelassener Variante");
}
const arten = new Set(kind("korrektur").flatMap(t => t.fehler.map(f => f.art)));
for (const a of ["Tippfehler", "Komma", "Groß-/Kleinschreibung", "Schiefer Satz"]) assert.ok(arten.has(a), "Fehlerart vertreten: " + a);
assert.ok(TT.filter(t => t.unveraendert).length >= 2, "bereits korrekte Absätze mit Eigennamen und Fachsprache");
assert.ok(kind("umformulierung").some(t => /„[^“]+“[^.]*fragte/.test(t.referenz)), "Dialog mit erhaltener Stimme");
assert.ok(kind("umformulierung").some(t => t.schutz.includes("nicht")), "Negation geschützt"); assert.ok(kind("umformulierung").some(t => /Mühlbach/.test(t.referenz)), "Ortsnamen geschützt");
assert.ok(!/https?:|upload/i.test(harness.read("probelauf-aufgaben-text.json")), "Textkorpus ohne Netzzugriff");

// Werkzeugliste im Format der Chat-Vorlagen, Nachrichten
const tools = J(api.plbTools(set)); assert.equal(tools.length, set.tools.length); assert.equal(tools[0].type, "function"); assert.deepEqual(tools[2].function.parameters.required, ["nummer", "titel"]);
assert.equal(api.plbMessages(set, set.tasks[0])[0].role, "system"); assert.equal(api.plbMessages(set, set.tasks[0])[1].content, set.tasks[0].prompt);

// Auswertung mit festen Beispielausgaben (Qwen-Format, wie die Chat-Vorlage von Qwen3.5 es verlangt)
const call = (name, args) => "<tool_call>\n<function=" + name + ">\n" + Object.entries(args).map(([k, v]) => "<parameter=" + k + ">\n" + v + "\n</parameter>\n").join("") + "</function>\n</tool_call>";
const T = id => set.tasks.find(t => t.id === id);
let e = api.plbEvaluate(T("de01"), call("kapitel_oeffnen", {nummer:3}) + "<|im_end|>", "qwen"); assert.deepEqual([e.valid, e.toolOk, e.paramsOk], [true, true, true]);
e = api.plbEvaluate(T("de01"), call("kapitel_oeffnen", {nummer:4}), "qwen"); assert.deepEqual([e.valid, e.toolOk, e.paramsOk], [true, true, false], "richtiges Werkzeug, falscher Parameter");
e = api.plbEvaluate(T("de01"), call("suchen", {anfrage:"3"}), "qwen"); assert.deepEqual([e.valid, e.toolOk, e.paramsOk], [true, false, false], "falsches Werkzeug"); assert.equal(e.called, "suchen");
e = api.plbEvaluate(T("de01"), "Kapitel 3 ist jetzt offen.", "qwen"); assert.deepEqual([e.valid, e.toolOk, e.paramsOk], [false, false, false], "Fließtext ist kein Aufruf");
e = api.plbEvaluate(T("de01"), "<tool_call>kaputt", "qwen"); assert.equal(e.valid, false, "kaputte Ausgabe");
e = api.plbEvaluate(T("de07"), call("abschnitt_umbenennen", {nummer:"2,1", titel:"„Die Abreise“"}), "qwen"); assert.equal(e.paramsOk, true, "Anführungszeichen und Dezimalkomma werden angeglichen");
e = api.plbEvaluate(T("de13"), call("satz_kuerzen", {text:"Er ging die Straße entlang."}), "qwen"); assert.equal(e.paramsOk, true, "„*“: beliebiger Text");
e = api.plbEvaluate(T("de13"), call("satz_kuerzen", {text:" "}), "qwen"); assert.equal(e.paramsOk, false, "„*“ verlangt nicht leeren Text");
e = api.plbEvaluate(T("de01"), call("kapitel_oeffnen", {nummer:3}), "unbekannt"); assert.equal(e.valid, false, "unbekanntes Format ergibt keinen Aufruf");
const ga = '<|tool_call>call:suchen{anfrage:<|"|>Großmutter<|"|>}<tool_call|>'; e = api.plbEvaluate(T("de10"), ga, "gemma"); assert.equal(e.paramsOk, true);
e = api.plbEvaluate(T("de01"), '<tool_call>\n{"name": "kapitel_oeffnen", "arguments": {"nummer": 3}}\n</tool_call>', "hermes"); assert.deepEqual([e.valid, e.toolOk, e.paramsOk], [true, true, true], "hermes (Qwen2.5)");
e = api.plbEvaluate(T("de07"), '<|tool_call_start|>[abschnitt_umbenennen(nummer="2.1", titel="Die Abreise")]<|tool_call_end|>', "pythonic"); assert.deepEqual([e.valid, e.toolOk, e.paramsOk], [true, true, true], "pythonic (LFM2)");
e = api.plbEvaluate(T("de01"), '<|tool_call_start|>[kapitel_oeffnen(nummer=3]<|tool_call_end|>', "pythonic"); assert.equal(e.valid, false, "kaputte pythonic-Ausgabe");
// Median: ungültige Werte fallen heraus (#1368)
assert.equal(api.plbMedian([3, 1, 2]), 2); assert.equal(api.plbMedian([1, 2, 3, 4]), 2.5); assert.equal(api.plbMedian([null]), null);
assert.equal(api.plbMedian([null, 4, 2, null, NaN]), 3, "nur gültige Werte zählen"); assert.equal(api.plbMedian([null, null]), null);

// Messvertrag (#1368): Tokenzahl, Zählweise und Rate getrennt prüfen
const tok7 = {encode: s => Array.from(String(s)).slice(0, 7)}, T0 = {first:100, last:250, ev:2, t0:0, t1:300};
let g = api.mdlGenStats({dims:[1, 20]}, {input_ids:{dims:[1, 3]}}, tok7, "abcdefgh", T0);
assert.deepEqual([g.tokens, g.tokensFrom, g.ttftSec, g.totalSec, g.tps], [17, "native", 0.1, 0.3, 1 / 0.15], "native Ausgabe-IDs abzüglich Eingabe, Rate aus dem Ereignisintervall");
assert.equal(g.events, 2); assert.equal(g.eventSpanSec, 0.15); assert.equal(g.tpsFrom, "Token-Ereignisse");
g = api.mdlGenStats(undefined, {input_ids:{dims:[1, 3]}}, tok7, "abcdefgh", T0);
assert.deepEqual([g.tokens, g.tokensFrom, g.tps], [7, "schätzung", 1 / 0.15], "ohne nativen Zähler: neu tokenisiert und als Schätzung gekennzeichnet");
g = api.mdlGenStats(undefined, {}, null, "abcdefgh", T0);
assert.deepEqual([g.tokens, g.tokensFrom], [null, "unbekannt"], "ohne Zähler und ohne Tokenizer: unbekannt");
g = api.mdlGenStats({dims:[1, 20]}, {input_ids:{dims:[1, 3]}}, tok7, "abcdefgh", {first:100, last:100, ev:2, t0:0, t1:300});
assert.deepEqual([g.tps, g.totalSec], [null, 0.3], "identische Zeitmarken: Rate nicht messbar, Gesamtzeit gültig"); assert.match(g.tpsWhy, /keine positive Dauer/);
g = api.mdlGenStats({dims:[1, 20]}, {input_ids:{dims:[1, 3]}}, tok7, "abcdefgh", {first:100, last:250, ev:1, t0:0, t1:300});
assert.equal(g.tps, null); assert.match(g.tpsWhy, /weniger als zwei Token-Ereignisse/);
g = api.mdlGenStats({dims:[1, 2]}, {input_ids:{dims:[1, 1]}}, {encode: () => [1]}, "a", {first:100, last:250, ev:2, t0:0, t1:300});
assert.deepEqual([g.tokens, g.tps], [1, null], "0/1 Token: nicht messbar"); assert.match(g.tpsWhy, /höchstens ein Token/);
g = api.mdlGenStats({dims:[1, 20]}, {input_ids:{dims:[1, 3]}}, tok7, "abcdefgh", {first:null, last:null, ev:0, t0:0, t1:300});
assert.deepEqual([g.ttftSec, g.tps, g.tokens], [null, null, 17], "ohne Ereignis: keine Zeit bis zum ersten Textstück, Rate nicht messbar");
assert.match(api.plbGenLine(g), /nicht messbar \(weniger als zwei Token-Ereignisse\)/); assert.match(api.plbGenLine(null), /nicht erfasst/);

// Lauf mit Attrappe: je Aufgabe eine richtige Antwort, außer einer; Zeitgeber läuft kontrolliert
const answer = t => t.expect.tool === "kapitel_oeffnen" ? call(t.expect.tool, {nummer:t.expect.args.nummer}) : call(t.expect.tool, Object.fromEntries(Object.entries(t.expect.args).map(([k, v]) => [k, v === "*" ? "Beispiel" : v])));
let seenTools = null, seenThinking = null;
ctx.setDevice = async () => ({mobile:true, memoryGB:6, cores:8, webgpu:true, shaderF16:true});
const q = list.models.find(x => x.id === "qwen35-08b");
api.MDL.timing[q.id] = {loadSec:12.5};
ctx.mdlRuntime = async () => ({InterruptableStoppingCriteria: class { interrupt(){} }, TextStreamer: class { constructor(tok, o){ this.cb = o.callback_function; this.skip = o.skip_special_tokens; } }});
const proc = Object.assign(async () => ({input_ids:{dims:[1, 3]}}), {tokenizer:{encode: s => Array.from(String(s)).slice(0, 7)}, apply_chat_template: (msgs, o) => { seenTools = o.tools; seenThinking = o.enable_thinking; return "P"; }});
// Reihenfolge der Aufrufe: Kaltlauf, Warmlauf, Schema-Gegenprobe (alle erste Aufgabe), dann die übrigen Aufgaben
const order = [0, 0, 0].concat(set.tasks.map((_, i) => i).slice(1));
let calls = 0;
const fakeGen = (native, events) => async o => {
  const t = set.tasks[order[Math.min(calls, order.length - 1)]]; calls++;
  const a = answer(t), n = events == null ? 2 : events;
  for (let k = 0; k < n; k++){ clock.t += k ? 150 : 50; o.streamer.cb(n === 1 ? a : (k === 0 ? a.slice(0, 20) : a.slice(20))); }
  return native === false ? undefined : {dims:[1, 20]};
};
api.MDL.pipe = {m:q, proc, model:{generate: fakeGen(true)}};
(async () => {
  const s0 = await api.plbLoad(); assert.equal(s0.tasks.length, set.tasks.length);
  clock.t = 0; calls = 0;
  const r = await api.plbRun(q, () => {});
  assert.equal(r.results.length, set.tasks.length + 2, "Kaltlauf, Warmlauf und Schema-Gegenprobe kommen zu den Aufgaben");
  const kalt = r.results.filter(x => x.gruppe === "kalt"), warm = r.results.filter(x => x.gruppe === "warm"), gegen = r.results.filter(x => x.gruppe === "schema-gegenprobe"), auf = r.results.filter(x => x.gruppe === "aufgaben");
  assert.equal(kalt.length, 1); assert.equal(warm.length, 1); assert.equal(gegen.length, 1); assert.equal(auf.length, set.tasks.length - 1);
  assert.equal(kalt[0].kalt, true, "der erste Lauf der Sitzung ist der Kaltlauf"); assert.equal(warm[0].kalt, false);
  assert.equal(kalt[0].schema, true); assert.equal(gegen[0].schema, false, "Schema-Gegenprobe ohne Werkzeugschema");
  assert.equal(seenTools.length, set.tools.length, "Werkzeugliste geht an die Chat-Vorlage"); assert.equal(seenThinking, false, "Denkmodus aus");
  assert.ok(r.results.every(x => x.ev.paramsOk), "alle Antworten der Attrappe richtig");
  assert.deepEqual([kalt[0].gen.tokens, kalt[0].gen.tokensFrom], [17, "native"], "Tokenzahl aus dem nativen Ergebnis");
  assert.equal(kalt[0].gen.ttftSec, 0.05); assert.equal(kalt[0].gen.totalSec, 0.2); assert.ok(Math.abs(kalt[0].gen.tps - 1 / 0.15) < 1e-9);
  assert.equal(r.cache, "none"); assert.equal(r.max, 160); assert.equal(r.schema, true);
  r.results[4].ev = {...r.results[4].ev, valid:false, toolOk:false, paramsOk:false};
  const text = api.plbSummary(r);
  assert.match(text, /^GhostWriter Messseite \(Probelauf\)\nApp-Version: 1\.8\.1 \(Bau abc123def456\)\nModell: qwen35-08b \(onnx-community\/Qwen3\.5-0\.8B-Text-ONNX, q4f16, Stufe mini\)/);
  assert.match(text, /Gerät: Handy, deviceMemory 6 GB, Kerne 8, WebGPU ja, shader-f16 ja/); assert.match(text, /Ladezeit \(Modellstart\): 12,5 s/); assert.match(text, /Startbedarf laut Prüfung: \d/);
  assert.match(text, /Gewichte im Cache: nicht gefunden/);
  assert.match(text, /Einstellungen: greedy \(do_sample:false\), Denkmodus aus, Werkzeugschema mit, höchstens 160 neue Token/);
  assert.match(text, /Zeit bis zum ersten sichtbaren Textstück \(Median, Kaltlauf\): 0,05 s/);
  assert.match(text, /Zeit bis zum ersten sichtbaren Textstück \(Median, Warmlauf\): 0,05 s/);
  // #1366, Punkt 4: die Gegenprobe steht als eigene Zeile mit und ohne Werkzeugschema
  assert.match(text, /Zeit bis zum ersten Textstück mit und ohne Werkzeugschema: mit 0,05 s, ohne 0,05 s/);
  assert.match(api.plbSchemaLine(J(r).results.filter(x => x.gruppe !== "schema-gegenprobe")), /\(Gegenprobe nicht gelaufen\)$/, "ohne Gegenprobe nennt die Zeile den Grund");
  assert.equal(api.plbSchemaLine([]), "", "ohne jede Messung keine Zeile");
  assert.match(text, /Ende-zu-Ende-Zeit \(Median, Warmlauf\): 0,20 s/);
  assert.match(text, /Token pro Sekunde \(Median, Warmlauf\): 6,7 Token\/s/);
  assert.match(text, /Zählweise der Tokenzahl: 27 native, 0 Schätzung, 0 unbekannt/);
  // #1391: Denkmodus-Hinweis nur bei auffällig langer Dauer oder eingeschaltetem Denken, direkt unter der Dauer
  assert.equal(api.plbDenkHinweis(5, {thinking:false}), "", "kurze Messung ohne Denkmodus: kein Hinweis");
  assert.match(api.plbDenkHinweis(42, {thinking:false}), /^Auffällig lange Dauer: Modelle mit Denkmodus brauchen ein Vielfaches an Zeit/);
  assert.match(api.plbDenkHinweis(5, {thinking:true}), /^Denkmodus ist an: /);
  assert.equal(text.includes("Denkmodus brauchen"), false, "0,20 s lösen keinen Hinweis aus");
  const slow = J(r); slow.results.filter(x => x.gruppe === "warm").forEach(x => { x.gen.totalSec = 42; });
  const sl = api.plbSummary(slow).split("\n"), si = sl.findIndex(l => l.startsWith("Ende-zu-Ende-Zeit (Median, Warmlauf):"));
  assert.match(sl[si], /42,00 s/); assert.match(sl[si + 1], /think: false/);
  assert.match(text, new RegExp("Aufgaben: " + set.tasks.length + "\\nGültiger Werkzeugaufruf: " + (set.tasks.length - 1) + " von " + set.tasks.length + "\\n"));
  assert.match(text, /de01: richtig \| erstes sichtbares Textstück 0,05 s, Ende-zu-Ende 0,20 s, Token 17 \(native\), Rate 6,7 Token\/s aus 2 Token-Ereignissen/);
  assert.match(text, /de01 \(Warmlauf\): richtig/);
  assert.match(text, /Roh-Antworten \(erste drei, neutrale Prüfaufgaben\):/);
  assert.match(text, /kalt \(de01, Werkzeugschema mit\):/); assert.match(text, /warm \(de01, Werkzeugschema mit\):/); assert.match(text, /schema-gegenprobe \(de01, Werkzeugschema ohne\):/);
  assert.match(text, /Kaltlauf mit definiertem Neustart/);
  assert.ok(!text.includes(set.tasks[0].prompt), "kein Aufgabentext im Ergebnis, nur Kennungen und Roh-Antworten");
  assert.ok(!text.includes("Großmutter"), "keine fremden Buchinhalte im Bericht");
  // Roh-Antwort: leer, abgebrochen, abgeschnitten, Ausnahme gekennzeichnet
  assert.match(api.plbRawText({out:""}, 160), /^\(leer\)$/);
  assert.match(api.plbRawText({out:"Text", aborted:true}, 160), /^Text\n\(abgebrochen\)$/);
  assert.match(api.plbRawText({out:"Text", gen:{tokens:160}}, 160), /möglicherweise abgeschnitten \(Grenze 160 Token\)/);
  assert.match(api.plbRawText({out:"", error:"GPU verloren"}, 160), /^\(Ausnahme\) GPU verloren$/);

  // genau ein Chunk trotz mehrerer Token: Tokenzahl bekannt, Rate nicht messbar
  calls = 0; clock.t = 0; api.MDL.pipe.model.generate = fakeGen(true, 1);
  const r1 = await api.plbRun(q, () => {}), t1 = api.plbSummary(r1);
  assert.equal(r1.results[0].gen.tokens, 17); assert.equal(r1.results[0].gen.events, 1); assert.equal(r1.results[0].gen.tps, null);
  assert.match(t1, /Rate nicht messbar \(weniger als zwei Token-Ereignisse\)/); assert.match(t1, /Token pro Sekunde \(Median, Warmlauf\): nicht messbar/);

  // fehlender nativer Zähler: Schätzung wird benannt; identische Zeitmarken bleiben nicht messbar
  calls = 0; clock.t = 0; api.MDL.pipe.model.generate = fakeGen(false);
  const r2 = await api.plbRun(q, () => {}), t2 = api.plbSummary(r2);
  assert.deepEqual([r2.results[0].gen.tokens, r2.results[0].gen.tokensFrom], [7, "schätzung"]);
  assert.match(t2, /Token 7 \(schätzung\)/); assert.match(t2, /Zählweise der Tokenzahl: 0 native, 27 Schätzung, 0 unbekannt/);
  api.MDL.pipe.model.generate = async o => { o.streamer.cb("a"); o.streamer.cb("b"); return {dims:[1, 20]}; }; clock.t = 5;
  const r3 = await api.plbRun(q, () => {});
  assert.equal(r3.results[0].gen.tps, null); assert.match(api.plbSummary(r3), /keine positive Dauer zwischen erstem und letztem Token-Ereignis/);

  // Abbruch: Teilergebnis als abgebrochen, danach ein sauberer Folgelauf
  calls = 0; clock.t = 0;
  api.MDL.pipe.model.generate = async o => { const t = set.tasks[order[Math.min(calls, order.length - 1)]]; calls++; clock.t += 100; o.streamer.cb(answer(t).slice(0, 10)); clock.t += 100; o.streamer.cb(answer(t).slice(10)); if (calls === 5) api.PLB.stop = true; return {dims:[1, 20]}; };
  const ra = await api.plbRun(q, () => {});
  assert.equal(ra.stopped, true); assert.ok(ra.results.length < set.tasks.length + 2, "Abbruch beendet die Messung vorzeitig");
  assert.equal(ra.results[ra.results.length - 1].aborted, true, "das Teilergebnis ist als abgebrochen gekennzeichnet");
  assert.match(api.plbRawText(ra.results[ra.results.length - 1], ra.max), /abgebrochen/);
  calls = 0; clock.t = 0; api.MDL.pipe.model.generate = fakeGen(true);
  const rf = await api.plbRun(q, () => {});
  assert.equal(rf.stopped, false); assert.equal(rf.results.length, set.tasks.length + 2, "der Folgelauf läuft vollständig");

  // Fehler einer Aufgabe bricht die Messung nicht ab
  calls = 0; api.MDL.pipe.model.generate = async () => { throw new Error("GPU verloren"); };
  const re = await api.plbRun(q, () => {}), te = api.plbSummary(re);
  assert.equal(re.results.length, set.tasks.length + 2); assert.match(te, /Fehler: GPU verloren/); assert.match(te, /Messwerte: nicht erfasst/);
  // #936: reiner Tokenizer (Probemodelle): ohne tokenize:false liefert apply_chat_template Token-IDs; mdlGenerate muss Text verlangen
  let tokFlag = "unset", tokIn = null;
  const tokOnly = Object.assign(o => { tokIn = o; return {input_ids:{dims:[1, 2]}}; }, {encode: s => [1], apply_chat_template: (msgs, o) => { tokFlag = o.tokenize; return o.tokenize === false ? "<|im_start|>text" : [101, 102, 103]; }});
  api.MDL.pipe = {m:q, proc:tokOnly, model:{generate: async o => { o.streamer.cb("ok"); }}};
  assert.equal(await api.mdlGenerate([{role:"user", content:"Hallo"}], null, 8), "ok"); assert.equal(tokFlag, false, "Tokenizer-Weg verlangt tokenize:false"); assert.equal(tokIn, "<|im_start|>text", "der Tokenizer bekommt Text, keine IDs");
  tokOnly.apply_chat_template = () => [1, 2]; await assert.rejects(() => api.mdlGenerate([{role:"user", content:"x"}], null, 8), /keinen Text geliefert/);
  // #937: volle erste Fehlermeldung samt Aufrufliste, nicht gekürzt; Folgeaufgaben mit gleicher Meldung verweisen darauf
  const longMsg = "failed to call OrtRun(). " + "ERROR_MESSAGE: Shape mismatch attempting to re-use buffer. {1,0,1536} != {1,1,1536}. ".repeat(4);
  calls = 0; api.MDL.pipe = {m:q, proc, model:{generate: async () => { const e = new Error(longMsg); e.stack = "Error: " + longMsg + "\n    at Session.run (ort.js:1:2)"; throw e; }}};
  const r4 = await api.plbRun(q, () => {}), t4 = api.plbSummary(r4);
  assert.ok(longMsg.length > 150 && t4.includes("Fehler: " + longMsg), "Meldung länger als 150 Zeichen steht vollständig da");
  assert.match(t4, /Erste Fehlermeldung \(de01, vollständig\):\nError: failed to call OrtRun[\s\S]*at Session\.run \(ort\.js:1:2\)/); assert.match(t4, /de02: kein gültiger Aufruf \| [^\n]*Fehler: wie bei de01/);
  const fl = JSON.parse(ctx.store.get("gw.model.lastfail." + q.id)); assert.deepEqual([fl.kind, fl.phase], ["Ausnahme", "antworten"]); assert.ok(fl.msg.includes("Shape mismatch"), "Diagnose behält den Fehlertext");
  // Ansicht: ohne Modell ein Hinweis, mit Modell Start, Schema-Umschalter, Roh-Antworten sicher und Kopieren
  const el = {innerHTML:""}; ctx.$ = id => id === "app" ? el : null; ctx.crumbs = () => {}; ctx.msgBox = () => ""; ctx.window.scrollTo = () => {};
  api.MDL.pipe = null; api.MDL.loaded = null; await api.probelaufView(); assert.match(el.innerHTML, /Kein Modell geladen/); assert.ok(!el.innerHTML.includes('data-plb="run"'));
  api.MDL.pipe = {m:q}; api.MDL.loaded = q.id; api.PLB.text = text; api.PLB.raw = [{id:"de01", gruppe:"kalt", text:"<script>alert(1)</script>"}];
  await api.probelaufView();
  assert.match(el.innerHTML, /data-plb="run"/); assert.match(el.innerHTML, /data-plb="copy"/); assert.match(el.innerHTML, /Werkzeugschema: an/); assert.match(el.innerHTML, /Nichts wird hochgeladen/);
  assert.match(el.innerHTML, /Roh-Antworten \(erste drei\)/); assert.ok(el.innerHTML.includes("&lt;script&gt;alert(1)&lt;/script&gt;") && !el.innerHTML.includes("<script>alert(1)</script>"), "Roh-Antwort wird sicher als Text gezeigt");
  assert.match(api.plbOpenButton(), /data-mdl="probelauf"/);

  // Textpfad (#1369): Korpusauswahl, kein Werkzeugschema, Distanz, Fehlfälle, Abbruch und Folgelauf
  api.PLB.txt = null; api.PLB.mode = "text";
  const T0 = TT[0], UT = TT.find(t => t.varianten.length);
  assert.equal(api.plbTextNorm("  Zwei\nTage  "), "Zwei Tage", "Normalisierung: ein Leerraum, außen getrimmt");
  assert.equal(api.plbTextNorm("„Nein“"), api.plbTextNorm('"Nein"'), "Anführungszeichen vereinheitlicht"); assert.equal(api.plbTextNorm("Ärger"), "Ärger", "Umlaute bleiben");
  assert.equal(api.plbDist("Haus", "Haus"), 0); assert.equal(api.plbDist("Haus", "Maus"), 1); assert.equal(api.plbDist("", "abc"), 3);
  const tm = api.plbTextMessages(txt, T0); assert.equal(tm[0].role, "system"); assert.equal(tm[1].role, "user");
  assert.ok(tm[1].content.includes(T0.auftrag) && tm[1].content.includes(T0.eingabe), "Auftrag und Eingabe stehen im Prompt");
  assert.ok(!tm[1].content.includes(T0.referenz), "die Referenz geht nicht an das Modell");
  let ev = api.plbTextEvaluate(txt, T0, T0.referenz, {tokens:5}, 400); assert.deepEqual([ev.status, ev.dist, ev.exact], ["zulaessig", 0, true], "Referenz ist zulässig");
  ev = api.plbTextEvaluate(txt, UT, UT.varianten[0], {tokens:5}, 400); assert.deepEqual([ev.status, ev.variante], ["zulaessig", true], "zugelassene Variante ist zulässig");
  ev = api.plbTextEvaluate(txt, T0, T0.referenz.replace("Am Samstag", "Samstags"), {tokens:5}, 400); assert.equal(ev.status, "stil", "andere Formulierung ohne Faktenverlust"); assert.ok(ev.dist > 0 && ev.share > 0, "Distanz und Anteil stehen da");
  ev = api.plbTextEvaluate(txt, T0, T0.referenz.replace("über Nacht", "am Abend"), {tokens:5}, 400); assert.equal(ev.status, "inhaltsbruch", "fehlende Schutzangabe"); assert.deepEqual(J(ev.fehlend), ["über Nacht"]);
  ev = api.plbTextEvaluate(txt, T0, "Korrigierter Absatz:\n" + T0.referenz, {tokens:5}, 400); assert.deepEqual([ev.status, ev.extra], ["zusatztext", "Vorrede"], "Vorrede wird markiert");
  ev = api.plbTextEvaluate(txt, T0, "## Absatz\n" + T0.referenz, {tokens:5}, 400); assert.equal(ev.status, "zusatztext", "Überschrift wird markiert");
  ev = api.plbTextEvaluate(txt, T0, T0.referenz.slice(0, 40), {tokens:5}, 400); assert.deepEqual([ev.status, ev.cut], ["abgeschnitten", "ohne Satzschluss"]);
  ev = api.plbTextEvaluate(txt, T0, T0.referenz, {tokens:400}, 400); assert.equal(ev.status, "abgeschnitten", "Token-Grenze gilt als abgeschnitten");
  ev = api.plbTextEvaluate(txt, T0, "   ", null, 400); assert.equal(ev.status, "abbruch", "leere Antwort ist ein Abbruch");

  // Lauf: erster Absatz kalt, warm und mit Schema nur als Zeitdiagnose, danach alle Absätze; der Textpfad übergibt keine Werkzeugliste
  let n2 = 0, tSteps = 0; seenTools = "unset"; ctx.setDevice = async () => ({mobile:false, memoryGB:8, cores:8, webgpu:true, shaderF16:true});
  const textGen = async o => { const t = n2 < 3 ? TT[0] : TT[n2 - 2]; n2++; o.streamer.cb(t.referenz.slice(0, 30)); o.streamer.cb(t.referenz.slice(30)); };
  api.MDL.pipe = {m:q, proc, model:{generate: textGen}};
  const rt = await api.plbTextRun(q, () => tSteps++);
  assert.equal(rt.results.length, TT.length + 2, "Kaltlauf, Warmlauf, Schema-Gegenprobe und alle Absätze");
  assert.deepEqual(J(rt.results.map(x => x.gruppe)).slice(0, 3), ["kalt", "warm", "schema-gegenprobe"]);
  assert.deepEqual([rt.schema, rt.max], [false, api.PLB.maxText], "Textpfad ohne Werkzeugschema, eigene Token-Grenze");
  assert.ok(rt.results.every(x => x.ev.status === "zulaessig"), "alle Antworten der Attrappe zulässig");
  assert.equal(seenTools, undefined, "der Textlauf übergibt keine Werkzeugliste an die Chat-Vorlage"); assert.equal(seenThinking, false, "Denkmodus bleibt aus");
  assert.ok(rt.results[0].gen.ttftSec != null && rt.results[0].gen.tokens === 7, "Tokenzahl und Laufzeiten aus derselben Messung wie im Werkzeugmodus");
  assert.ok(rt.results[2].schema === true && rt.results[2].gen && rt.results[2].gen.totalSec >= 0, "Schema-Gegenprobe dient der Zeitdiagnose");
  const ts = api.plbTextSummary(rt);
  assert.match(ts, /^GhostWriter Messseite \(Textaufgaben\)/); assert.match(ts, new RegExp("Absätze: " + TT.length));
  assert.match(ts, new RegExp("Zulässig: " + TT.length + " von " + TT.length)); assert.match(ts, /Zeichen-Editierdistanz: Median 0/);
  assert.match(ts, /Zeit bis zum ersten Textstück mit und ohne Werkzeugschema: mit \S+ s, ohne \S+ s/, "Textlauf nennt die Gegenprobe in einer Zeile");
  assert.match(ts, /Werkzeugschema aus \(Textpfad\)/); assert.match(ts, /Normalisierung: NFC, ein Leerraum/); assert.match(ts, /zählt nicht in die Textabnahme/);
  assert.ok(!ts.includes(TT[0].eingabe) && !ts.includes(TT[1].eingabe), "kein Aufgabentext im Ergebnis, nur Kennungen");
  assert.equal(ts.includes("Denkmodus brauchen"), false, "kurze Textmessung ohne Denkmodus: kein Hinweis");
  const slowT = J(rt); slowT.results.filter(x => x.gruppe === "warm").forEach(x => { x.gen.totalSec = 42; });
  const tsl = api.plbTextSummary(slowT).split("\n"), tsi = tsl.findIndex(l => l.startsWith("Ende-zu-Ende-Zeit (Median, Warmlauf):"));
  assert.match(tsl[tsi + 1], /Auffällig lange Dauer: .*think: false/, "auch die Textmessung nennt den Hinweis");
  // Abbruch: Teilergebnis als abgebrochen, danach kein weiterer Absatz, Folgelauf läuft sauber
  n2 = 0; api.MDL.pipe = {m:q, proc, model:{generate: async o => { if (n2 === 4) api.PLB.stop = true; const t = n2 < 3 ? TT[0] : TT[n2 - 2]; n2++; o.streamer.cb(t.referenz); }}};
  const rAbb = await api.plbTextRun(q, () => {});
  assert.ok(rAbb.stopped, "Lauf gilt als angehalten"); assert.ok(rAbb.results.length < TT.length + 2, "nach dem Abbruch folgt kein weiterer Absatz");
  assert.equal(rAbb.results[rAbb.results.length - 1].ev.status, "abbruch", "Teilergebnis gilt als abgebrochen"); assert.match(api.plbTextSummary(rAbb), /abgebrochen/);
  n2 = 0; api.MDL.pipe = {m:q, proc, model:{generate: textGen}}; const rFolge = await api.plbTextRun(q, () => {});
  assert.ok(!rFolge.stopped && rFolge.results.length === TT.length + 2 && rFolge.results.every(x => x.ev.status === "zulaessig"), "Folgelauf funktioniert");
  // Ansicht im Textmodus: Umschalter, Textlauf-Knopf, kein Schema-Schalter
  api.PLB.mode = "text"; api.MDL.pipe = {m:q}; api.MDL.loaded = q.id; api.PLB.text = ts; await api.probelaufView();
  assert.match(el.innerHTML, /data-plb="run-text"/); assert.match(el.innerHTML, /data-plb="mode"/); assert.ok(!el.innerHTML.includes('data-plb="schema"'), "kein Schema-Schalter im Textmodus");
  assert.match(el.innerHTML, new RegExp(TT.length + " deutsche Absätze")); assert.match(el.innerHTML, /Nichts wird hochgeladen/);
  api.PLB.mode = "tools";
  console.log("probelauf.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
