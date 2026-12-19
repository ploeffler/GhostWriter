// Modell im Browser (#525, #662): Modellliste, Passung zum Gerät, Auswahl, Werkzeug-Parser. Aufruf: node apps/web/tests/modelle.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");
const src = harness.read("modelle-web.js"), ev = harness.read("einstellungen-web.js");
const boot = harness.read("boot-web.js");
const list = JSON.parse(harness.read("modelle.json"));
const ctx = {fmtBytes: n => String(n), store:{d:{}, set(k, v){ this.d[k] = v; }, get(k){ return this.d[k] || ""; }}, GW_PORTS:{}, fetch: async () => ({json: async () => list}), $: () => null, esc: String, window:{}, console, S:{view:"model"}, navigator:{}, document:{addEventListener(){}, visibilityState:"visible"}, setTimeout, Date, performance, TransformStream, Response, AbortController, Promise};
vm.createContext(ctx); ctx.APP_VERSION = "1.7.1"; ctx.APP_BUILD = "abc123def456";
// setEval aus den Einstellungen (gleiche Auswertung wie die Matrix) herauslösen
const m = ev.match(/function setEval[\s\S]*?\n}\n/); assert.ok(m, "setEval gefunden");
vm.runInContext(m[0] + "\n" + src + "\nthis.api = {mdlFit, mdlPick, mdlParseTools, mdlMessages, MDL_TASKS, mdlList, mdlState, mdlDownload, MDL, mdlProgLabel, mdlCrashMsg, mdlPreflight, mdlPrefetch, mdlDiagnose, mdlStartCheck, mdlCheckCrash, mdlStartNotice, mdlGate, mdlGateText, mdlNoModelHint, modelView, mdlStamp, mdlIsProbe, mdlVisible, mdlGenerate, mdlHideBlocked, mdlGenStats, mdlProbe};", ctx);
const api = ctx.api;

// Liste: jedes Modell vollständig, Deutsch und Englisch, nur freie Lizenzen
assert.equal(list.runtime.version, "4.3.2"); assert.match(list.runtime.url, /transformers@4\.3\.2\/dist\/transformers\.min\.js$/, "eigenständige Browser-Fassung (#739): die .web-Fassung importiert onnxruntime-web ohne Pfad");
for (const mo of list.models){
  for (const k of ["id", "repo", "dtype", "class", "tier", "sizeBytes", "license", "requires", "toolFormat"]) assert.ok(mo[k] != null, mo.id + ": " + k);
  for (const k of ["name", "note", "reason"]) assert.ok(mo[k].de && mo[k].en, mo.id + ": " + k + " DE/EN");
  if (mo.license !== "Apache 2.0"){ assert.equal(mo.tier, "probe", mo.id + ": nicht freie Lizenz nur als Probemodell (#878)"); assert.equal(mo.licenseFree, false, mo.id); }
  assert.ok(["stark", "standard", "notbehelf", "mini", "probe"].includes(mo.tier), mo.id + ": unbekannte Stufe " + mo.tier);
}
const by = id => list.models.find(x => x.id === id);
const std = list.models.filter(x => x.tier !== "probe" && x.tier !== "mini");   // die großen Stufen; Probemodelle (#878) und die Mini-Stufe (#1110) haben eigene Prüfungen unten
const mini = list.models.filter(x => x.tier === "mini");

// Passung
const good = {webgpu:true, shaderF16:true, memoryGB:8, storageFreeGB:20};
assert.equal(api.mdlFit(by("gemma4-e2b"), good).r, "ok");
assert.equal(api.mdlFit(by("gemma4-e2b"), {...good, webgpu:false}).r, "nein");
assert.equal(api.mdlFit(by("gemma4-e2b"), {...good, shaderF16:false}).r, "nein");
assert.equal(api.mdlFit(by("gemma4-e2b"), {...good, storageFreeGB:1}).r, "nein");
assert.match(api.mdlFit(by("gemma4-e2b"), {...good, webgpu:false}).why, /6 GB/);
assert.equal(api.mdlFit(by("gemma4-e2b"), {...good, memoryGB:null}).r, "eingeschraenkt");
// #937: Qwen2.5 0.5B stürzt auf Geräten mit höchstens 512 MiB Puffergröße beim Start ab – dort sperren, nicht ausblenden
const q05 = by("qwen25-05b");
assert.equal(q05.requires.maxStorageBufferMiB, 512);
const klein = {...good, maxStorageBuffer:512 * 1048576};
assert.equal(api.mdlFit(q05, klein).r, "nein"); assert.match(api.mdlFit(q05, klein).why, /512 MiB.*#937/);
assert.equal(api.mdlFit(q05, {...good, maxStorageBuffer:1024 * 1048576}).r, "ok", "größerer Puffer: passt");
assert.equal(api.mdlFit(q05, {...good, maxStorageBuffer:null}).r, "ok", "unbekannte Puffergröße sperrt nicht");
assert.equal(api.mdlStartCheck(q05, klein).bufShort, true);
assert.equal(api.mdlGate(q05, klein).blocked, true); assert.match(api.mdlGateText(api.mdlGate(q05, klein)), /Puffergröße von 512 MiB/);
assert.equal(api.mdlGate(q05, {...klein, maxStorageBuffer:1024 * 1048576}).blocked, false);
assert.equal(api.mdlGate(by("qwen35-08b"), klein).blocked, false, "andere Modelle bleiben unberührt");

// Auswahl: viel Rechner → stark; mittel → Standard; klein → Notbehelf; nichts → null
assert.equal(api.mdlPick(list.models, good).id, "gemma4-e4b");
assert.equal(api.mdlPick(list.models, {...good, memoryGB:8, storageFreeGB:5}).id, "gemma4-e2b");   // 8 GB ist die Obergrenze des Browsers: nichts ist ausgeschlossen (#851)
assert.equal(api.mdlPick(list.models, {...good, memoryGB:6, storageFreeGB:5}).id, "qwen35-2b", "6 GB (nur gedacht): E2B startet sicher nicht, Qwen passt");
assert.equal(api.mdlPick(list.models, {...good, memoryGB:4, storageFreeGB:3, mobile:true}), null, "Handy mit 4 GB: kein Vorschlag; die Mini-Stufe folgt erst nach der Messung (#1110)");
assert.equal(api.mdlPick(list.models, {...good, memoryGB:null, storageFreeGB:3}).id, "qwen35-2b", "unbekannter Speicher sperrt nicht");
assert.equal(api.mdlPick(list.models, {...good, webgpu:false}), null);

// Werkzeugaufrufe je Format (Formate aus dem Test in #525)
const g = api.mdlParseTools('Ich suche.<|tool_call>call:suche{anfrage:<|"|>Wetter in Wien<|"|>,n:3}<tool_call|>', "gemma");
assert.deepEqual(JSON.parse(JSON.stringify(g)), [{name:"suche", args:{anfrage:"Wetter in Wien", n:3}}]);
const q = api.mdlParseTools("<tool_call>\n<function=suche>\n<parameter=anfrage>\nWetter\n</parameter>\n</function>\n</tool_call>", "qwen");
assert.deepEqual(JSON.parse(JSON.stringify(q)), [{name:"suche", args:{anfrage:"Wetter"}}]);
assert.equal(api.mdlParseTools("kein Aufruf", "gemma").length, 0);
assert.equal(api.mdlParseTools("<tool_call>kaputt", "qwen").length, 0);
// hermes (Qwen2.5) und pythonic (LFM2), #878 Q53: Beispielausgaben nach den Chat-Vorlagen
const jh = s => JSON.parse(JSON.stringify(s));
assert.deepEqual(jh(api.mdlParseTools('Gern.\n<tool_call>\n{"name": "suchen", "arguments": {"anfrage": "Großmutter", "n": 3}}\n</tool_call><|im_end|>', "hermes")), [{name:"suchen", args:{anfrage:"Großmutter", n:3}}]);
assert.deepEqual(jh(api.mdlParseTools('<tool_call>\n{"name": "a", "arguments": {}}\n</tool_call>\n<tool_call>\n{"name": "b", "arguments": "{\\"x\\": 1}"}\n</tool_call>', "hermes")), [{name:"a", args:{}}, {name:"b", args:{x:1}}], "mehrere Aufrufe, Argumente als JSON-Text");
for (const bad of ["kein Aufruf", "<tool_call>kaputt", '<tool_call>{"name": "a", "arguments": {</tool_call>', '<tool_call>{"arguments": {}}</tool_call>', '<tool_call>{"name": "a", "arguments": [1]}</tool_call>', '<tool_call>{"name": "a", "arguments": "kein json"}</tool_call>', '<tool_call>\n<function=a>\n</function>\n</tool_call>']) assert.equal(api.mdlParseTools(bad, "hermes").length, 0, bad);
assert.deepEqual(jh(api.mdlParseTools('<|tool_call_start|>[suchen(anfrage="Wetter in Wien", n=3, genau=True)]<|tool_call_end|><|im_end|>', "pythonic")), [{name:"suchen", args:{anfrage:"Wetter in Wien", n:3, genau:true}}]);
assert.deepEqual(jh(api.mdlParseTools('<|tool_call_start|>[a(x="1"), b(titel=\'Er sagte \\"hallo\\", ging\', k=-2.5)]<|tool_call_end|>', "pythonic")), [{name:"a", args:{x:"1"}}, {name:"b", args:{titel:'Er sagte "hallo", ging', k:-2.5}}], "mehrere Aufrufe, Komma und maskierte Anführungszeichen im Text");
assert.deepEqual(jh(api.mdlParseTools('<|tool_call_start|>[kapitel_oeffnen()]<|tool_call_end|>', "pythonic")), [{name:"kapitel_oeffnen", args:{}}], "Aufruf ohne Parameter");
for (const bad of ["kein Aufruf", "<|tool_call_start|>[suchen(anfrage=<|tool_call_end|>", '<|tool_call_start|>[suchen(anfrage="offen)]<|tool_call_end|>', "<|tool_call_start|>[suchen(anfrage=wort)]<|tool_call_end|>", "<|tool_call_start|>[suchen anfrage]<|tool_call_end|>", "<|tool_call_start|>[]<|tool_call_end|>", '<|tool_call_start|>[a(x="1"), b(]<|tool_call_end|>', "<tool_call>{\"name\": \"a\", \"arguments\": {}}</tool_call>"]) assert.equal(api.mdlParseTools(bad, "pythonic").length, 0, bad);
assert.equal(api.mdlParseTools('<|tool_call_start|>[a()]<|tool_call_end|>', "hermes").length, 0, "Formate bleiben getrennt"); assert.equal(api.mdlParseTools("x", "unbekannt").length, 0);

// Probemodelle (#878, Q52): Stufe „probe“, nie ein Vorschlag, nur mit Schalter sichtbar
const probes = list.models.filter(x => x.tier === "probe");
assert.deepEqual(probes.map(x => x.id).sort(), ["lfm2-700m", "qwen25-05b"], "Qwen3.5 0.8B ist in die Mini-Stufe gewechselt (#1110)");
for (const pm of probes){ assert.match(pm.class, /ForCausalLM$/, pm.id); assert.equal(pm.dtype, "q4f16", pm.id + ": kein Rückfall auf q4"); assert.equal(pm.requires.shaderF16, true, pm.id); assert.ok(pm.sizeBytes < 0.6e9, pm.id + " unter der Handy-Grenze"); assert.ok(pm.files || pm.sizeVerified === false, pm.id + ": ohne Dateiliste muss die Größe als ungeprüft stehen"); assert.ok(api.mdlIsProbe(pm)); }
for (const [id, cls, fmt, repo] of [["qwen25-05b", "Qwen2ForCausalLM", "hermes", "onnx-community/Qwen2.5-0.5B-Instruct"], ["lfm2-700m", "Lfm2ForCausalLM", "pythonic", "onnx-community/LFM2-700M-ONNX"]]){ const x = by(id); assert.ok(x, id); assert.equal(x.class, cls); assert.equal(x.toolFormat, fmt); assert.equal(x.repo, repo); assert.equal(x.tier, "probe"); }
assert.equal(by("lfm2-700m").license, "LFM Open License v1.0"); assert.equal(by("lfm2-700m").licenseFree, false); assert.equal(by("qwen25-05b").license, "Apache 2.0");
assert.deepEqual(api.mdlVisible(list.models, false).map(x => x.id), list.models.filter(x => x.tier !== "probe").map(x => x.id), "ohne Schalter fehlen nur die Probemodelle"); assert.equal(api.mdlVisible(list.models, true).length, list.models.length);
assert.equal(api.mdlPick(probes, good), null, "ein Probemodell wird nie vorgeschlagen, auch wenn es als einziges passt");
for (const dv of [good, {...good, memoryGB:6, storageFreeGB:5}, {...good, memoryGB:6, mobile:true, storageFreeGB:5}]) assert.ok(!probes.some(x => x.id === (api.mdlPick(list.models, dv) || {}).id), "Vorschlag ist nie ein Probemodell");

// Mini-Stufe (#1110, Q408): Qwen3.5 0.8B ist sichtbar und startet auf schwachen Handys, wird aber erst nach der Messung vorgeschlagen
assert.deepEqual(mini.map(x => x.id), ["qwen35-08b"], "genau ein Mini-Modell");
const q08 = by("qwen35-08b"), phone4 = {webgpu:true, shaderF16:true, memoryGB:4, storageFreeGB:20, mobile:true};
assert.equal(q08.tier, "mini"); assert.equal(q08.license, "Apache 2.0"); assert.equal(q08.toolFormat, "qwen"); assert.equal(q08.thinking, false); assert.equal(q08.audio, false);
assert.equal(q08.repo, "onnx-community/Qwen3.5-0.8B-Text-ONNX"); assert.equal(q08.class, "Qwen3_5ForCausalLM"); assert.equal(q08.requires.shaderF16, true);
assert.ok(q08.sizeBytes < 0.6e9, "Gewichte unter 0,6 GB"); assert.equal(q08.sizeBytes, q08.files.reduce((a, f) => a + f.size, 0), "Größe = Summe der Dateien");
assert.ok(q08.files.every(f => !f.path.includes("..") && f.size > 0)); assert.ok(!q08.files.some(f => /vision_encoder|fp16|quantized|model\.onnx$/.test(f.path)), "nur die q4f16-Dateien");
assert.ok(!api.mdlIsProbe(q08), "die Mini-Stufe ist kein Probemodell"); assert.ok(api.mdlVisible(list.models, false).some(x => x.id === "qwen35-08b"), "ohne Schalter sichtbar");
assert.equal(api.mdlFit(q08, phone4).r, "ok"); assert.equal(api.mdlGate(q08, phone4).blocked, false, "4-GB-Handy: Startbedarf unter der Grenze");
assert.ok(api.mdlStartCheck(q08, phone4).required <= 1.3e9, "Startbedarf höchstens 1,3 GB (#1110)");
assert.equal(api.mdlPick(list.models, phone4), null, "noch kein Vorschlag, bis die Messung am Handy vorliegt (#1110)");
assert.equal(api.mdlFit(q08, {...good, shaderF16:false}).r, "nein"); assert.match(api.mdlFit(q08, {...good, shaderF16:false}).why, /shader-f16/);
assert.equal(api.mdlNoModelHint(list.models, phone4), "", "die Mini-Stufe startet auf 4 GB, also kein „geht nicht“-Hinweis");
assert.match(api.mdlNoModelHint(list.models, {...good, memoryGB:2, storageFreeGB:3, mobile:true}), /geht auf diesem Gerät nicht/, "2 GB: auch die Mini-Stufe passt nicht");

// Nachrichten: Systemanweisung verbietet Erfinden; Hinweis wird vorangestellt
assert.match(boot, /await show\(view\); if \(typeof mdlCheckCrash === "function" && mdlCheckCrash\(\)\) await show\(view\)/, "App prüft Crashmarker beim Start und rendert Warnung erneut");
const msg = api.mdlMessages("lektorat", "Text.", "Hinweis");
assert.equal(msg[0].role, "system"); assert.match(msg[0].content, /Erfinde nichts/); assert.equal(msg[1].content, "Hinweis\n\nText.");


// Download (#758): Anzeige sofort, halbe Downloads, Abbrechen, 100 %, Wake Lock
(async () => {
  const m = by("gemma4-e2b"), views = [], keys = [];
  ctx.modelView = () => { views.push({busy:api.MDL.busy, pct:api.MDL.progress.pct}); };
  ctx.window.caches = ctx.caches = {open: async () => ({keys: async () => keys.map(url => ({url}))})};
  let locks = 0, released = 0; ctx.navigator.wakeLock = {request: async () => { locks++; return {release: async () => { released++; }, addEventListener(){}}; }};
  // Zustand: nichts / Dateien ohne Marke = unvollständig / mit Marke = vollständig
  assert.equal(await api.mdlState(m), "none");
  keys.push("https://huggingface.co/" + m.repo + "/resolve/main/config.json");
  assert.equal(await api.mdlState(m), "partial", "Dateien ohne Marke gelten nicht als vorhanden");
  ctx.store.set("gw.model.done." + m.id, "1");
  assert.equal(await api.mdlState(m), "complete");
  ctx.store.set("gw.model.done." + m.id, "");
  assert.equal(api.mdlProgLabel({}), "wird geladen …");
  const startFit = api.mdlStartCheck(m, {memoryGB:8, mobile:false});
  assert.equal(startFit.bytes, m.files.filter(f => /\.onnx(?:_data(?:_\d+)?)?$/.test(f.path)).reduce((n, f) => n + f.size, 0));
  assert.equal(startFit.required, startFit.bytes * 2.5); assert.equal(startFit.available, 4.8e9);
  assert.equal(api.mdlStartCheck(m, {memoryGB:8, mobile:true}).available, 2.8e9);
  assert.equal(api.mdlStartCheck(m, {memoryGB:null, mobile:true}).unknown, true);
  // Lauf mit nachgemachter Laufzeit: Balken ist vor dem Laden da, am Ende 100 %, Marke gesetzt, Sperre freigegeben
  let fromCalls = 0; ctx.setDevice = async () => ({memoryGB:8, mobile:false});
  ctx.mdlRuntime = async () => ({ME: {from_pretrained: async (repo, o) => { fromCalls++; o.progress_callback({status:"progress", file:"a", loaded:1e9, total:2.9e9}); return {}; }}, AutoProcessor: {from_pretrained: async () => ({})}});
  const mm = {...m, class:"ME", files:null};   // Dateiliste unten gesondert getestet
  await api.mdlDownload(mm);
  assert.equal(fromCalls, 1);
  assert.equal(views[0].busy, true, "Ansicht wird gleich nach dem Start gezeichnet, nicht erst am Ende");
  assert.equal(ctx.store.get("gw.model.done." + m.id), "1"); assert.equal(ctx.store.get("gw.model.run"), ""); assert.equal(api.MDL.loaded, m.id);
  assert.equal(locks, 1); assert.equal(released, 1);
  // #923: Probemodell ohne preprocessor_config.json: AutoProcessor wirft, der Tokenizer-Weg übernimmt
  ctx.store.set("gw.model.done." + m.id, ""); api.MDL.loaded = null; let tokCalls = 0;
  const fakeTok = () => ({}); fakeTok.apply_chat_template = () => "x";
  ctx.mdlRuntime = async () => ({ME: {from_pretrained: async () => ({})}, AutoProcessor: {from_pretrained: async () => { throw new Error("Could not locate file: preprocessor_config.json"); }}, AutoTokenizer: {from_pretrained: async () => { tokCalls++; return fakeTok; }}});
  await api.mdlDownload(mm);
  assert.equal(tokCalls, 1); assert.equal(api.MDL.loaded, m.id); assert.equal(api.MDL.pipe.proc, fakeTok); assert.notEqual(api.MDL.msg.kind, "err");
  // Abbrechen wirkt: der Download endet an der nächsten Fortschrittsmeldung, keine Marke, Meldung „abgebrochen“
  ctx.store.set("gw.model.done." + m.id, ""); api.MDL.loaded = null;
  ctx.mdlRuntime = async () => ({ME: {from_pretrained: async (repo, o) => { api.MDL.cancel = true; o.progress_callback({status:"progress", file:"a", loaded:1, total:2}); return {}; }}, AutoProcessor: {from_pretrained: async () => ({})}});
  await api.mdlDownload(mm);
  assert.equal(ctx.store.get("gw.model.done." + m.id), "1", "Modellstart-Abbruch behält den bereits vollständigen Download"); assert.equal(api.MDL.loaded, null); assert.match(api.MDL.msg.html, /abgebrochen/); assert.equal(api.MDL.busy, false);
  // #937: Ausnahme beim Start wird mit Phase, letzter Datei und vollem Fehlertext für die Diagnose festgehalten
  ctx.mdlRuntime = async () => ({ME: {from_pretrained: async (repo, o) => { o.progress_callback({status:"progress", file:"onnx/model_q4f16.onnx", loaded:1, total:2}); const e = new Error("createBindGroup " + "x".repeat(300)); e.stack = "Error: " + e.message + "\n    at A (b.js:1:1)"; throw e; }}});
  await api.mdlDownload(mm);
  { const lf = JSON.parse(ctx.store.get("gw.model.lastfail." + m.id)); assert.equal(lf.kind, "Ausnahme"); assert.equal(lf.phase, "sitzung"); assert.equal(lf.file, "onnx/model_q4f16.onnx"); assert.ok(lf.msg.includes("x".repeat(300)) && lf.msg.includes("at A (b.js:1:1)")); }
  assert.match(await api.mdlDiagnose(), /Letzter Fehler je Modell: [\s\S]*Ausnahme, Phase sitzung, Zeit [^\n]*letzte Datei onnx\/model_q4f16\.onnx\n[^\n]*createBindGroup/);
  // Fehler: Meldung nennt das Fortsetzen
  ctx.mdlRuntime = async () => ({ME: {from_pretrained: async () => { throw new Error("Netz weg"); }}});
  await api.mdlDownload(mm);
  assert.equal(api.MDL.msg.kind, "err"); assert.match(api.MDL.msg.html, /erneut versuchen/); assert.equal(ctx.store.get("gw.model.done." + m.id), "1");

  // Absturzmeldung (#774): erster Absturz nennt die Stelle, wiederholt an derselben Stelle kommt der Hinweis „Weitere Versuche helfen vermutlich nicht“
  assert.match(api.mdlCrashMsg("datei:onnx/x.onnx_data", 1).html, /unterbrochen.*onnx\/x\.onnx_data/);
  assert.ok(!api.mdlCrashMsg("datei:a", 1).repeat);
  const rep = api.mdlCrashMsg("sitzung", 2); assert.ok(rep.startCrash); assert.match(rep.html, /2 Startabbrüche/);
  ctx.store.set("gw.model.startcrash." + m.id, "0");
  ctx.store.set("gw.model.run", m.id); ctx.store.set("gw.model.phase", "sitzung");
  assert.equal(api.mdlCheckCrash(), true); assert.equal(ctx.store.get("gw.model.startcrash." + m.id), "1");
  assert.equal(api.mdlCheckCrash(), false, "Crash wird nur einmal gezählt");
  { const lf = JSON.parse(ctx.store.get("gw.model.lastfail." + m.id)); assert.equal(lf.kind, "Tab-Absturz", "ohne Ausnahme: Tab-Absturz (#937)"); assert.equal(lf.phase, "sitzung"); assert.match(lf.msg, /keine Ausnahme/); }
  assert.match(ctx.S.msg.html, /Diagnose kopieren[\s\S]*Zum Modell/);
  assert.equal(api.mdlCheckCrash(), false, "Modellansicht zählt den bereits beim Appstart erkannten Absturz nicht erneut");
  assert.equal(ctx.store.get("gw.model.crashes." + m.id), "");
  api.MDL.busy = true; ctx.store.set("gw.model.run", m.id); ctx.store.set("gw.model.phase", "sitzung");
  assert.equal(api.mdlCheckCrash(), false, "laufende Sitzung zählt nicht als Appstart-Absturz");
  api.MDL.busy = false; ctx.store.set("gw.model.run", "");
  assert.ok(!api.mdlCrashMsg("start", 3).repeat, "ohne Stelle kein Wiederholungshinweis");
  // Vorabprüfung: zu wenig Platz bricht vor dem Download ab; persist() wird angefragt
  let persisted = 0; ctx.navigator.storage = {persist: async () => { persisted++; return true; }, estimate: async () => ({quota:1e9, usage:0})};
  assert.match(await api.mdlPreflight(by("qwen35-2b")), /Zu wenig freier Speicher/); assert.equal(persisted, 1);
  ctx.navigator.storage.estimate = async () => ({quota:50e9, usage:1e9}); assert.equal(await api.mdlPreflight(by("qwen35-2b")), "");
  // Startspeicher: bekannte Unterdeckung blockiert vor from_pretrained, unbekannter Wert lässt den Versuch zu
  const restricted = {...m, id:"restricted", name:m.name, files:[{path:"onnx/a.onnx_data", size:1e9}], sizeBytes:1e9, class:"ME"};
  ctx.window.caches = null; ctx.navigator.storage.estimate = async () => ({quota:50e9, usage:0}); ctx.setDevice = async () => ({memoryGB:2, mobile:true});
  fromCalls = 0;
  await api.mdlDownload(restricted);
  assert.equal(fromCalls, 0, "bekannte Unterdeckung blockiert from_pretrained");
  assert.equal(ctx.store.get("gw.model.done." + m.id), "1", "vollständiger Download bleibt markiert");
  assert.ok(api.MDL.msg.startMemory);
  // #865: nach dem Download ist deviceMemory 8 (Obergrenze des Browsers) keine sichere Unterdeckung, der Start wird versucht; bei 4 GB (sicher) nicht
  const big = {...m, id:"big", name:m.name, files:[{path:"onnx/a.onnx_data", size:4e9}], sizeBytes:4e9, class:"ME"};
  ctx.mdlRuntime = async () => ({ME: {from_pretrained: async () => { fromCalls++; return {}; }}, AutoProcessor: {from_pretrained: async () => ({})}});
  assert.equal(api.mdlStartCheck(big, {memoryGB:8, mobile:false}).insufficient, true); assert.equal(api.mdlStartCheck(big, {memoryGB:8, mobile:false}).conclusive, false);
  ctx.setDevice = async () => ({memoryGB:8, mobile:false}); fromCalls = 0; api.MDL.msg = null; await api.mdlDownload(big);
  assert.equal(fromCalls, 1, "#865: bei deviceMemory 8 wird der Modellstart versucht"); assert.ok(!(api.MDL.msg && api.MDL.msg.startMemory), "keine Speichermeldung bei 8");
  ctx.setDevice = async () => ({memoryGB:4, mobile:false}); fromCalls = 0; await api.mdlDownload(big);
  assert.equal(fromCalls, 0, "bei 4 GB (sichere Unterdeckung) bleibt die Sperre"); assert.ok(api.MDL.msg.startMemory);
  ctx.window.caches = ctx.caches;
  ctx.setDevice = async () => ({memoryGB:null, mobile:true});
  assert.equal(api.mdlStartCheck(restricted, {memoryGB:null, mobile:true}).insufficient, false, "unbekannter Arbeitsspeicher blockiert den Start nicht");
  // Abbruch durch Speichermangel: kein Lauf, keine Marke
  ctx.navigator.storage.estimate = async () => ({quota:1e9, usage:0}); ctx.mdlRuntime = async () => { throw new Error("darf nicht laufen"); };
  await api.mdlDownload(mm); assert.match(api.MDL.msg.html, /Zu wenig/); assert.equal(api.MDL.busy, false); assert.equal(ctx.store.get("gw.model.run"), "");
  ctx.navigator.storage.estimate = async () => ({quota:50e9, usage:0});
  // Gestreamtes Schreiben (#774, Stufe 2): Fortschritt aus dem Zählstrom, vorhandene Dateien werden übersprungen, Abbruch hinterlässt keinen Eintrag
  const store2 = new Map(), fetched = []; let failAt = null;
  ctx.window.caches = ctx.caches = {open: async () => ({keys: async () => [...store2.keys()].map(url => ({url})), match: async u => store2.get(u) || undefined,
    put: async (u, res) => { const b = await res.arrayBuffer(); store2.set(u, b); }})};
  ctx.fetch = async url => { fetched.push(url); const chunk = new Uint8Array(10); return {ok:true, status:200, headers:{get: k => k === "content-length" ? "20" : null},
    body: new ReadableStream({start(c){ c.enqueue(chunk); if (failAt && url.endsWith(failAt)) c.error(new Error("Netz weg")); else { c.enqueue(chunk); c.close(); } }})}; };
  const pm = {...m, class:"ME", files:[{path:"config.json", size:20}, {path:"onnx/big.onnx_data", size:20}]}, ticks = [];
  await api.mdlPrefetch(pm, (l, t, f) => ticks.push([l, t, f]));
  assert.equal(fetched.length, 2); assert.deepEqual(ticks[ticks.length - 1].slice(0, 2), [40, 40]); assert.ok(store2.has("https://huggingface.co/" + m.repo + "/resolve/main/onnx/big.onnx_data"));
  fetched.length = 0; await api.mdlPrefetch(pm, () => {}); assert.equal(fetched.length, 0, "vorhandene Dateien werden nicht neu geladen");
  store2.delete("https://huggingface.co/" + m.repo + "/resolve/main/onnx/big.onnx_data"); failAt = "big.onnx_data";
  await assert.rejects(api.mdlPrefetch(pm, () => {}), /Netz weg/);
  assert.ok(!store2.has("https://huggingface.co/" + m.repo + "/resolve/main/onnx/big.onnx_data"), "abgebrochene Datei steht nicht im Cache");
  assert.equal(ctx.store.get("gw.model.phase"), "datei:onnx/big.onnx_data", "die Phasenmarke nennt die Datei");
  // Diagnose enthält Gerätewerte, keine Buchinhalte
  ctx.setDevice = async () => ({maxBuffer:1, maxStorageBuffer:2, mobile:true, persisted:true});
  assert.match(await api.mdlDiagnose(), /maxBufferSize: 1[\s\S]*Mobilgerät: true/);

  // Dateiliste je Modell (#774): Summe liegt nahe an sizeBytes, Pfade ohne Umweg über „..“
  for (const mo of std){ assert.ok(mo.files && mo.files.length, mo.id + " files"); const sum = mo.files.reduce((a, f) => a + f.size, 0); assert.ok(sum / mo.sizeBytes < 1.15 && sum / mo.sizeBytes > 0.95, mo.id + " Summe " + sum); assert.ok(mo.files.every(f => !f.path.includes("..") && f.size > 0), mo.id);
    // Bildteil weglassen (#851): Text-Klasse, keine vision_encoder-Dateien, Größe = Summe der Dateien. Transformers.js 4.3.2 (resolveTypeConfig) lädt für eine ...ForCausalLM-Klasse eines ...ForConditionalGeneration-Modells nur embed_tokens und decoder_model_merged.
    assert.match(mo.class, /ForCausalLM$/, mo.id); assert.ok(!mo.files.some(f => f.path.includes("vision_encoder")), mo.id + " ohne Bildteil"); assert.equal(mo.sizeBytes, sum, mo.id + " sizeBytes = Summe");
    for (const part of ["embed_tokens", "decoder_model_merged"]) assert.ok(mo.files.some(f => f.path.startsWith("onnx/" + part)), mo.id + " " + part); }
  // Startprüfung schon in der Liste (#851)
  const phone = {webgpu:true, shaderF16:true, memoryGB:4, storageFreeGB:20, mobile:true}, desk8 = {...good, mobile:false}, unknownMem = {...good, memoryGB:null, mobile:true};
  for (const mo of std){
    const gp = api.mdlGate(mo, phone); assert.equal(gp.conclusive, true); assert.equal(gp.blocked, true, mo.id + " auf dem Handy"); assert.equal(gp.available, 1.4e9);
    assert.equal(api.mdlGate(mo, desk8).blocked, false, mo.id + ": 8 GB ist Obergrenze, keine Sperre"); assert.equal(api.mdlGate(mo, desk8).conclusive, false);
    assert.equal(api.mdlGate(mo, unknownMem).blocked, false, mo.id + ": unbekannter Speicher sperrt nie");
  }
  assert.match(api.mdlGateText(api.mdlGate(by("qwen35-2b"), phone)), /Zum Starten werden etwa 3,\d GB Arbeitsspeicher gebraucht, auf diesem Gerät sind höchstens etwa 1,4 GB verfügbar/);
  assert.equal(api.mdlNoModelHint(list.models, phone), "", "die Mini-Stufe startet auf 4 GB, also kein „geht nicht“-Hinweis (#1110)");
  assert.match(api.mdlNoModelHint(list.models, {...phone, memoryGB:2}), /Modell im Browser geht auf diesem Gerät nicht[\s\S]*zu wenig Arbeitsspeicher[\s\S]*Chat mit GhostWriter oder einen Rechner/, "2 GB: auch die Mini-Stufe passt nicht");
  assert.equal(api.mdlNoModelHint(list.models, desk8), ""); assert.equal(api.mdlNoModelHint(list.models, unknownMem), "");
  assert.equal(api.mdlNoModelHint(list.models, {...good, webgpu:false}), "", "ohne WebGPU gilt der bekannte WebGPU-Hinweis, nicht der Speicherhinweis");
  // Ansicht: Handy ohne Vorschlag und ohne Hauptknopf zum Herunterladen, Rechner unverändert
  const appEl = {innerHTML:""}; ctx.$ = id => id === "app" ? appEl : null; ctx.crumbs = () => {}; ctx.msgBox = () => ""; ctx.window.scrollTo = () => {};
  ctx.window.caches = ctx.caches = {open: async () => ({keys: async () => []})}; api.MDL.list = list; api.MDL.msg = null; api.MDL.busy = false; ctx.S.view = "model";   // fetch ist weiter oben durch Attrappen ersetzt
  const render = async dev => { ctx.setDevice = async () => dev; await api.modelView(); return appEl.innerHTML; };
  // Gesperrte Modelle ausblenden (#944): Standard ausgeblendet mit einer Zeile und Umschalter; „anzeigen“ stellt die Zeilen mit Grund und „Trotzdem herunterladen“ wieder her
  let html = await render(phone);
  assert.ok(!html.includes("Modell im Browser geht auf diesem Gerät nicht"), "mit der Mini-Stufe entfällt der Hinweis „geht nicht“");
  assert.match(html, /3 Modelle ausgeblendet \(zu wenig Speicher oder zu kleine Puffergröße\)\.[^<]*<button class="btn" data-mdl="block-show">anzeigen<\/button>/, "Hinweiszeile mit Zahl und Umschalter");
  assert.ok(!html.includes("download-anyway") && !html.includes("Zum Starten werden etwa") && !html.includes("geht auf diesem Gerät nicht</span>"), "Handy: keine gesperrte Zeile, keine inaktiven Schaltflächen");
  assert.ok(!html.includes("Gemma 4 E2B") && !html.includes("Qwen3.5 2B"), "gesperrte Modelle nicht in der Liste");
  ctx.store.set("gw.model.gesperrte", "1"); html = await render(phone);
  assert.match(html, /3 Modelle brauchen mehr Speicher, als dieses Gerät hat\.[^<]*<button class="btn" data-mdl="block-show">ausblenden<\/button>/);
  assert.equal((html.match(/data-mdl="download-anyway"/g) || []).length, 1, "Qwen (Anforderung 4 GB erfüllt, Startprüfung nicht): „Trotzdem herunterladen“ bleibt erreichbar, aber kein Hauptknopf");
  assert.equal((html.match(/geht auf diesem Gerät nicht<\/span>/g) || []).length, 2, "E2B und E4B sind wie bisher schon durch die Anforderung (6 bzw. 8 GB) als „geht nicht“ markiert, mit Grund");
  assert.equal((html.match(/class="btn pri" data-mdl="download"/g) || []).length, 1, "nur die Mini-Stufe hat einen Hauptknopf zum Herunterladen");
  assert.ok(html.includes("Qwen3.5 0.8B (Mini)"), "Mini-Stufe steht auf dem Handy in der Liste"); assert.ok(!html.includes("Vorschlag für dieses Gerät"), "noch kein Vorschlag (#1110)");
  assert.equal((html.match(/Zum Starten werden etwa/g) || []).length, 3, "Grund mit Zahlen je Modell");
  ctx.store.set("gw.model.gesperrte", ""); html = await render(phone); assert.ok(!html.includes("download-anyway"), "Zustand wirkt wie bei „Probemodelle zeigen“ (gleicher Speicher)");
  // Ein Modell mit Dateien auf dem Gerät oder mit offener Meldung wird nie ausgeblendet; jede Gruppe zählt nur Modelle, die mdlGate sicher sperrt
  const hb = api.mdlHideBlocked(std, phone, false, []); assert.equal(hb.hidden.length, 3); assert.equal(hb.shown.length + hb.hidden.length, std.length); assert.deepEqual(hb.blocked.map(x => x.id), hb.hidden.map(x => x.id));
  assert.equal(api.mdlHideBlocked(std, phone, false, [hb.hidden[0].id]).hidden.length, 2, "keep bleibt sichtbar"); assert.equal(api.mdlHideBlocked(std, phone, true, []).shown.length, std.length, "mit Schalter vollständig"); assert.equal(api.mdlHideBlocked(std, phone, true, []).blocked.length, 3);
  assert.equal(api.mdlHideBlocked(std, desk8, false, []).hidden.length, 0, "8 GB (Obergrenze): nichts ausgeblendet"); assert.equal(api.mdlHideBlocked(std, unknownMem, false, []).hidden.length, 0, "unbekannter Speicher: nichts ausgeblendet");
  html = await render(desk8); assert.ok(!html.includes("block-show"), "ohne gesperrte Modelle keine Zeile");
  html = await render(desk8);
  assert.ok(!html.includes("geht auf diesem Gerät nicht (zu wenig")); assert.ok(!html.includes("download-anyway")); assert.equal((html.match(/class="btn pri" data-mdl="download"/g) || []).length, 4);
  assert.equal((html.match(/Vorschlag für dieses Gerät/g) || []).length, 1); assert.ok(html.includes("Gemma 4 E4B (stark)</b> <span"), "Vorschlag am starken Rechner unverändert");
  html = await render(unknownMem); assert.ok(!html.includes("download-anyway")); assert.ok(!html.includes("geht auf diesem Gerät nicht (zu wenig"));
  // Probemodelle: ohne Schalter unsichtbar, mit Schalter in der Liste mit Kennzeichnung, nie als Vorschlag
  html = await render(desk8); assert.ok(!html.includes("Qwen2.5 0.5B"), "Probemodelle ohne Schalter unsichtbar"); assert.ok(html.includes("Qwen3.5 0.8B (Mini)"), "Mini-Stufe ohne Schalter sichtbar"); assert.match(html, /Probemodelle zeigen: aus/);
  ctx.store.set("gw.model.probemodelle", "1"); html = await render(desk8);
  assert.match(html, /Qwen2\.5 0\.5B \(Probemodell\)<\/b> <span class="dim">\(Probemodell\)/); assert.match(html, /Probemodelle zeigen: an/); assert.equal((html.match(/Vorschlag für dieses Gerät/g) || []).length, 1, "weiter nur ein Vorschlag, kein Probemodell");
  assert.equal((html.match(/class="btn pri" data-mdl="download"/g) || []).length, 6); assert.match(html, /LFM2 700M \(Probemodell\)[\s\S]*Lizenz LFM Open License v1\.0/);
  ctx.store.set("gw.model.probemodelle", "");
  // #1368: Rate nur bei gültiger Basis; ungültige Probe zeigt „nicht messbar“ statt einer Zahl
  ctx.store.set("gw.model.probemodelle", "1"); api.MDL.probe[q08.id] = {tps:null, text:"x", tpsWhy:"weniger als zwei Token-Ereignisse"}; html = await render(desk8);
  assert.match(html, /Probelauf: nicht messbar, „x“/); delete api.MDL.probe[q08.id]; ctx.store.set("gw.model.probemodelle", "");
  ctx.$ = () => null;
  // Zeitpunkt und App-Version des letzten Abbruchs (#851)
  assert.match(api.mdlStamp(), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC · App 1\.7\.1 \(Bau abc123def456\)$/);
  assert.match(ctx.store.get("gw.model.crashat." + m.id), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC · App 1\.7\.1/, "Absturz am Start trägt Datum und Version");
  assert.match(await api.mdlDiagnose(), /App-Version: 1\.7\.1 \(Bau abc123def456\)[\s\S]*gemma4-e2b: [^;]*letzter Abbruch \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC · App 1\.7\.1[\s\S]*qwen35-2b: [^;]*letzter Abbruch –/);
  // #1368: Zähler und Zeitbasis auch für Normalaufrufe und den kurzen mdlProbe
  const gs = api.mdlGenStats({dims:[1, 30]}, {input_ids:{dims:[1, 5]}}, {encode: () => new Array(9).fill(0)}, "x".repeat(9), {first:100, last:400, ev:4, t0:0, t1:500});
  assert.deepEqual([gs.tokens, gs.tokensFrom, gs.events, gs.ttftSec, gs.totalSec, gs.tps], [25, "native", 4, 0.1, 0.5, 10], "native Tokenzahl, Rate aus dem Ereignisintervall");
  const gs2 = api.mdlGenStats(undefined, {input_ids:{dims:[1, 5]}}, {encode: () => new Array(9).fill(0)}, "x".repeat(9), {first:100, last:100, ev:1, t0:0, t1:500});
  assert.deepEqual([gs2.tokens, gs2.tokensFrom, gs2.tps], [9, "schätzung", null], "ein Ereignis und gleiche Zeitmarke: nicht messbar");
  const p2 = by("qwen35-08b");
  ctx.mdlRuntime = async () => ({InterruptableStoppingCriteria: class { interrupt(){} }, TextStreamer: class { constructor(t, o){ this.cb = o.callback_function; } }});
  const gp = {m:p2, proc:Object.assign(async () => ({input_ids:{dims:[1, 4]}}), {tokenizer:{encode: s => new Array(6).fill(0)}, apply_chat_template: () => "P"}), model:{generate: async o => { o.streamer.cb("ab"); o.streamer.cb("cd"); o.streamer.cb("ef"); return {dims:[1, 19]}; }}};
  api.MDL.pipe = gp;
  assert.equal(await api.mdlGenerate([{role:"user", content:"x"}], null, 8), "abcdef");
  assert.deepEqual([api.MDL.lastGen.tokens, api.MDL.lastGen.tokensFrom, api.MDL.lastGen.events], [15, "native", 3], "Normalaufruf zählt native Ausgabe-IDs abzüglich Eingabe");
  const pr = await api.mdlProbe(p2);
  assert.deepEqual([pr.tokens, pr.tokensFrom, pr.sec, pr.tps], [15, "native", api.MDL.lastGen.totalSec, api.MDL.lastGen.tps], "mdlProbe nutzt dieselbe Messung wie die Messseite, nicht die Teilstückzahl");
  gp.model.generate = async o => { o.streamer.cb("abcdef"); return {dims:[1, 19]}; };
  await api.mdlGenerate([{role:"user", content:"x"}], null, 8);
  assert.equal(api.MDL.lastGen.tps, null, "genau ein Textstück trotz mehrerer Token: nicht messbar");
  assert.match(api.MDL.lastGen.tpsWhy, /weniger als zwei Token-Ereignisse/);
  api.MDL.pipe = null; api.MDL.lastGen = null;
  console.log("modelle.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
