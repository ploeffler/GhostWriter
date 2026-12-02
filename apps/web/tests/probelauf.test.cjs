// Messseite für kleine Modelle (#878, Q52): Aufgabensatz, Auswertung mit festen Beispielausgaben, Ergebnistext, Lauf mit Attrappe. Aufruf: node apps/web/tests/probelauf.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const dir = path.join(__dirname, "..");
const rd = n => fs.readFileSync(path.join(dir, n), "utf8");
const set = JSON.parse(rd("probelauf-aufgaben.json")), list = JSON.parse(rd("modelle.json"));
const ctx = {fmtBytes: n => String(n), store:{d:{}, set(k, v){ this.d[k] = v; }, get(k){ return this.d[k] || ""; }}, GW_PORTS:{}, fetch: async u => ({json: async () => String(u).includes("probelauf") ? set : list}), $: () => null, esc: String, window:{}, console, S:{view:"model"}, navigator:{}, document:{addEventListener(){}, visibilityState:"visible"}, setTimeout, Date, performance, TransformStream, Response, AbortController, Promise};
vm.createContext(ctx); ctx.APP_VERSION = "1.8.1"; ctx.APP_BUILD = "abc123def456";
const m = rd("einstellungen-web.js").match(/function setEval[\s\S]*?\n}\n/); assert.ok(m);
vm.runInContext(m[0] + "\n" + rd("modelle-web.js") + "\n" + rd("probelauf-web.js") + "\nthis.api = {plbTools, plbMessages, plbEvaluate, plbSummary, plbRun, plbMedian, plbNorm, plbLoad, plbOpenButton, probelaufView, PLB, MDL, mdlGenerate};", ctx);
const api = ctx.api, J = v => JSON.parse(JSON.stringify(v));

// Aufgabensatz: rund 20 deutsche und 5 englische Befehle, kleine Werkzeugliste, jede Erwartung passt zu einem Werkzeug und seinen Parametern
const de = set.tasks.filter(t => t.lang === "de"), en = set.tasks.filter(t => t.lang === "en");
assert.ok(de.length >= 20 && en.length === 5, "20 deutsche und 5 englische Befehle");
assert.ok(set.tools.length <= 8, "Werkzeugliste klein halten"); assert.equal(new Set(set.tasks.map(t => t.id)).size, set.tasks.length, "eindeutige Kennungen");
for (const t of set.tasks){ const tool = set.tools.find(x => x.name === t.expect.tool); assert.ok(tool, t.id + ": Werkzeug vorhanden"); assert.deepEqual(Object.keys(t.expect.args).sort(), Object.keys(tool.parameters).sort(), t.id + ": Parameter passen"); assert.ok(t.prompt.length > 5); }
for (const t of set.tools) assert.ok(t.description.de && t.description.en, t.name + " DE/EN");
assert.ok(set.system.de && set.system.en);
assert.ok(!/https?:|upload/i.test(fs.readFileSync(path.join(dir, "probelauf-web.js"), "utf8").replace(/kein Upload|nichts wird hochgeladen|Nichts wird hochgeladen/gi, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/hochgeladen/g, "")), "kein Netzzugriff in der Messseite außer dem Laden der Aufgaben");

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
assert.equal(api.plbMedian([3, 1, 2]), 2); assert.equal(api.plbMedian([1, 2, 3, 4]), 2.5); assert.equal(api.plbMedian([null]), null);

// Lauf mit Attrappe: das Modell antwortet auf jede Aufgabe richtig, außer bei einer; Ergebnistext zum Kopieren
const answer = t => t.expect.tool === "kapitel_oeffnen" ? call(t.expect.tool, {nummer:t.expect.args.nummer}) : call(t.expect.tool, Object.fromEntries(Object.entries(t.expect.args).map(([k, v]) => [k, v === "*" ? "Beispiel" : v])));
let seenTools = null, seenThinking = null, n = 0;
ctx.setDevice = async () => ({mobile:true, memoryGB:6, cores:8, webgpu:true, shaderF16:true});
const q = list.models.find(x => x.id === "qwen35-08b");
api.MDL.timing[q.id] = {loadSec:12.5};
// echte mdlGenerate gegen nachgemachte Laufzeit: Werkzeuge und Denkmodus gehen an die Chat-Vorlage, Zeiten werden gemessen
ctx.mdlRuntime = async () => ({InterruptableStoppingCriteria: class { interrupt(){} }, TextStreamer: class { constructor(tok, o){ this.cb = o.callback_function; this.skip = o.skip_special_tokens; } }});
const proc = Object.assign(async () => ({input_ids:[1]}), {tokenizer:{encode: s => Array.from(s).slice(0, 7)}, apply_chat_template: (msgs, o) => { seenTools = o.tools; seenThinking = o.enable_thinking; return "P"; }});
api.MDL.pipe = {m:q, proc, model:{generate: async o => { const t = api.PLB.set.tasks[n++]; o.streamer.cb(answer(t).slice(0, 20)); o.streamer.cb(answer(t).slice(20)); }}};
(async () => {
  const s0 = await api.plbLoad(); assert.equal(s0.tasks.length, set.tasks.length);
  const r = await api.plbRun(q, () => {});
  assert.equal(r.results.length, set.tasks.length); assert.ok(r.results.every(x => x.ev.paramsOk), "alle Antworten der Attrappe richtig");
  assert.equal(seenThinking, false, "Denkmodus aus"); assert.equal(seenTools.length, set.tools.length, "Werkzeugliste geht an die Chat-Vorlage");
  assert.ok(r.results[0].gen.ttftSec != null && r.results[0].gen.tokens === 7 && r.results[0].gen.totalSec >= 0, "Zeit bis zum ersten Token und Tokenzahl gemessen");
  r.results[3].ev = {...r.results[3].ev, valid:false, toolOk:false, paramsOk:false};
  const text = api.plbSummary(r);
  assert.match(text, /^GhostWriter Messseite \(Probelauf\)\nApp-Version: 1\.8\.1 \(Bau abc123def456\)\nModell: qwen35-08b \(onnx-community\/Qwen3\.5-0\.8B-Text-ONNX, q4f16, Stufe probe\)/);
  assert.match(text, /Gerät: Handy, deviceMemory 6 GB, Kerne 8, WebGPU ja, shader-f16 ja/); assert.match(text, /Ladezeit: 12,5 s/); assert.match(text, /Startbedarf laut Prüfung: \d/);
  assert.match(text, new RegExp("Aufgaben: " + set.tasks.length + "\\nGültiger Werkzeugaufruf: " + (set.tasks.length - 1) + " von " + set.tasks.length + "\\n")); assert.match(text, /de04: kein gültiger Aufruf/); assert.match(text, /de01: richtig/);
  assert.ok(!text.includes("Großmutter") && !text.includes(set.tasks[0].prompt), "kein Aufgabentext im Ergebnis, nur Kennungen");
  // Fehler einer Aufgabe bricht die Messung nicht ab
  n = 0; api.MDL.pipe.model.generate = async () => { throw new Error("GPU verloren"); };
  const r2 = await api.plbRun(q, () => {}); assert.equal(r2.results.length, set.tasks.length); assert.match(api.plbSummary(r2), /Fehler: GPU verloren/);
  // #936: reiner Tokenizer (Probemodelle): ohne tokenize:false liefert apply_chat_template Token-IDs; mdlGenerate muss Text verlangen
  let tokFlag = "unset", tokIn = null;
  const tokOnly = Object.assign(o => { tokIn = o; return {input_ids:[1, 2]}; }, {encode: s => [1], apply_chat_template: (msgs, o) => { tokFlag = o.tokenize; return o.tokenize === false ? "<|im_start|>text" : [101, 102, 103]; }});
  api.MDL.pipe = {m:q, proc:tokOnly, model:{generate: async o => { o.streamer.cb("ok"); }}};
  assert.equal(await api.mdlGenerate([{role:"user", content:"Hallo"}], null, 8), "ok"); assert.equal(tokFlag, false, "Tokenizer-Weg verlangt tokenize:false"); assert.equal(tokIn, "<|im_start|>text", "der Tokenizer bekommt Text, keine IDs");
  tokOnly.apply_chat_template = () => [1, 2]; await assert.rejects(() => api.mdlGenerate([{role:"user", content:"x"}], null, 8), /keinen Text geliefert/);
  // #937: volle erste Fehlermeldung samt Aufrufliste, nicht gekürzt; Folgeaufgaben mit gleicher Meldung verweisen darauf
  const longMsg = "failed to call OrtRun(). " + "ERROR_MESSAGE: Shape mismatch attempting to re-use buffer. {1,0,1536} != {1,1,1536}. ".repeat(4);
  n = 0; api.MDL.pipe = {m:q, proc, model:{generate: async () => { const e = new Error(longMsg); e.stack = "Error: " + longMsg + "\n    at Session.run (ort.js:1:2)"; throw e; }}};
  const r3 = await api.plbRun(q, () => {}), t3 = api.plbSummary(r3);
  assert.ok(longMsg.length > 150 && t3.includes("Fehler: " + longMsg), "Meldung länger als 150 Zeichen steht vollständig da");
  assert.match(t3, /Erste Fehlermeldung \(de01, vollständig\):\nError: failed to call OrtRun[\s\S]*at Session\.run \(ort\.js:1:2\)/); assert.match(t3, /de02: kein gültiger Aufruf – Fehler: wie bei de01/);
  const fl = JSON.parse(ctx.store.get("gw.model.lastfail." + q.id)); assert.deepEqual([fl.kind, fl.phase], ["Ausnahme", "antworten"]); assert.ok(fl.msg.includes("Shape mismatch"), "Diagnose behält den Fehlertext");
  // Ansicht ohne Modell: Hinweis statt Knopf; mit Modell: Start und Kopieren
  const el = {innerHTML:""}; ctx.$ = id => id === "app" ? el : null; ctx.crumbs = () => {}; ctx.msgBox = () => ""; ctx.window.scrollTo = () => {};
  api.MDL.pipe = null; api.MDL.loaded = null; await api.probelaufView(); assert.match(el.innerHTML, /Kein Modell geladen/); assert.ok(!el.innerHTML.includes('data-plb="run"'));
  api.MDL.pipe = {m:q}; api.MDL.loaded = q.id; api.PLB.text = text; await api.probelaufView(); assert.match(el.innerHTML, /data-plb="run"/); assert.match(el.innerHTML, /data-plb="copy"/); assert.match(el.innerHTML, /Nichts wird hochgeladen/);
  assert.match(api.plbOpenButton(), /data-mdl="probelauf"/);
  console.log("probelauf.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
