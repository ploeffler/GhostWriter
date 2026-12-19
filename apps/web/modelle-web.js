/* ---------- Modell im Browser (#525, #662) ----------
   Ein Sprachmodell läuft auf diesem Gerät (WebGPU, Transformers.js). Nichts davon läuft ohne ausdrücklichen Klick: Laufzeit (Skript von cdn.jsdelivr.net) und Gewichte
   (huggingface.co) werden erst nach „Herunterladen“ geladen und bleiben im Cache dieses Browsers; Buchtext verlässt das Gerät nie. Die KI schlägt nur vor: Es wird nichts
   automatisch gespeichert, ein Vorschlag wird erst nach eigenem Klick übernommen (Kopieren). Die Liste steht in modelle.json (Format wie faehigkeiten.json). */
const MDL = {list:null, rt:null, loaded:null, pipe:null, busy:false, progress:{}, abort:null, msg:null, probe:{}, timing:{}, lastGen:null, chat:[], back:null, force:false, startCheck:null, extraFiles:[]};
const MDL_KEY = "gw.model", MDL_DONE = "gw.model.done.", MDL_RUN = "gw.model.run", MDL_PHASE = "gw.model.phase", MDL_CRASH = "gw.model.crashes.", MDL_STARTCRASH = "gw.model.startcrash.", MDL_CRASHAT = "gw.model.crashat.", MDL_PROBESHOW = "gw.model.probemodelle", MDL_BLOCKSHOW = "gw.model.gesperrte", MDL_PHASEAT = "gw.model.phaseat", MDL_LASTFILE = "gw.model.lastfile", MDL_LASTFAIL = "gw.model.lastfail.";   // Downloadabschluss, Laufzeitphase und Absturzmarker (#774, #840)
const MDL_TASKS = {
  lektorat: {de:"Lektorat", sys:"Du bist ein sorgfältiger Lektor. Verbessere Rechtschreibung, Grammatik und Ausdruck des Textes. Erhalte Inhalt, Handlung, Ton und Erzählstimme. Erfinde nichts dazu. Antworte nur mit dem überarbeiteten Text."},
  zusammenfassen: {de:"Zusammenfassen", sys:"Fasse den Text in wenigen Sätzen zusammen. Erfinde nichts dazu. Antworte nur mit der Zusammenfassung."},
  uebersetzen: {de:"Übersetzen", sys:"Übersetze den Text sinngemäß in die gewünschte Sprache, mit natürlichem Ausdruck. Erfinde nichts dazu. Antworte nur mit der Übersetzung."},
  frei: {de:"Freie Frage", sys:"Du hilfst beim Schreiben eines Buches. Antworte knapp und auf Deutsch. Erfinde keine Angaben über Personen oder Orte."}
};
async function mdlList(){ if (!MDL.list){ MDL.list = await fetch("modelle.json").then(r => r.json()).catch(() => ({models:[], runtime:{}})); } return MDL.list; }
/* Passt ein Modell auf das Gerät? Gleiche Auswertung wie die Matrix in den Einstellungen (setEval). */
function mdlFit(m, d){
  const need = m.requires && m.requires.maxStorageBufferMiB;
  // Puffergröße der GPU (#937): Geräte mit höchstens diesem Wert stürzen beim Start dieses Modells ab – als „geht nicht“ sperren, nicht ausblenden
  if (need != null && d && d.maxStorageBuffer != null && d.maxStorageBuffer <= need * 1048576)
    return {r:"nein", why:`Die Puffergröße dieses Geräts (${Math.round(d.maxStorageBuffer / 1048576)} MiB) reicht für dieses Modell nicht; der Start stürzt dort ab (#937).`};
  const req = Object.assign({}, m.requires); delete req.maxStorageBufferMiB;   // oben geprüft; setEval kennt nur Felder des Geräts
  return setEval({requires:req, reason:m.reason}, d);
}
/* Probemodelle (#878, Stufe „probe“): nie ein Vorschlag, in der Liste nur mit dem Schalter „Probemodelle zeigen“. */
const mdlIsProbe = m => m.tier === "probe";
const mdlVisible = (models, show) => show ? models : models.filter(m => !mdlIsProbe(m));
/* Gesperrte Modelle (#944): ausgeblendet wird nur, was mdlGate sicher sperrt (deviceMemory unter 8 GB, Bedarf größer als verfügbar, #865); unbekannter oder an der Obergrenze gemeldeter
   Speicher blendet nie etwas aus. Modelle, die schon (teilweise) auf dem Gerät liegen, geladen sind oder zu denen gerade eine Meldung gehört (keep), bleiben sichtbar.
   Mit „show“ bleibt die Liste vollständig (Grund und „Trotzdem herunterladen“ wie vorher, #851). Ergebnis: shown = angezeigte Modelle, blocked = alle gesperrten (ohne keep), hidden = davon ausgeblendet. */
function mdlHideBlocked(models, dev, show, keep){
  const k = new Set(keep || []), blocked = models.filter(m => !k.has(m.id) && mdlGate(m, dev).blocked), hidden = show ? [] : blocked;
  return {shown:models.filter(m => !hidden.includes(m)), blocked, hidden};
}
const mdlBlockLine = (n, show) => `<div class="dim" style="margin:6px 0">${show ? `${n} ${n === 1 ? "Modell braucht" : "Modelle brauchen"} mehr Speicher, als dieses Gerät hat.` : `${n} ${n === 1 ? "Modell" : "Modelle"} ausgeblendet (zu wenig Speicher oder zu kleine Puffergröße).`} <button class="btn" data-mdl="block-show">${show ? "ausblenden" : "anzeigen"}</button></div>`;
function mdlPick(models, d){   // bestes passendes: erst stark (wenn passend), sonst Standard, sonst Notbehelf; Probemodelle nie
  const ok = models.filter(m => !mdlIsProbe(m) && mdlFit(m, d).r !== "nein" && !mdlGate(m, d).blocked), by = t => ok.find(m => m.tier === t);   // #851: ein Modell, das sicher nicht startet, wird nicht vorgeschlagen
  return (d.memoryGB && d.memoryGB >= 8 && d.storageFreeGB >= 10 ? by("stark") : null) || by("standard") || by("notbehelf") || null;
}
const mdlSize = m => fmtBytes(m.sizeBytes);
const mdlGB = v => (v / 1e9).toFixed(1).replace(".", ",") + " GB";
const mdlRateText = v => v == null ? "nicht messbar" : v.toFixed(1).replace(".", ",") + " Token/s";   // #1368: ungültige Messung wird benannt, nicht als Zahl gezeigt
/* Antworten in Werkzeugform je Modellformat lesen (nur ergänzend; der feste Ablauf braucht sie nicht).
   gemma: <|tool_call>call:name{key:<|"|>wert<|"|>,n:3}<tool_call|>   qwen: <tool_call><function=name><parameter=key>wert</parameter></function></tool_call>
   hermes und pythonic (#878): siehe unten; Formate nach den Chat-Vorlagen von Qwen2.5 und LFM2 (nicht live gegen die Repos geprüft). */
function mdlParseTools(text, fmt){
  const out = [], s = String(text || "");
  if (fmt === "gemma"){
    for (const m of s.matchAll(/<\|tool_call>\s*call:([\w.-]+)\{([\s\S]*?)\}\s*<tool_call\|>/g)){
      const args = {};
      for (const kv of m[2].matchAll(/([\w.-]+):(?:<\|"\|>([\s\S]*?)<\|"\|>|([^,}]+))/g)){ const v = kv[2] != null ? kv[2] : kv[3].trim(); args[kv[1]] = /^-?\d+(\.\d+)?$/.test(v) && kv[2] == null ? Number(v) : v; }
      out.push({name:m[1], args});
    }
  } else if (fmt === "qwen"){
    for (const m of s.matchAll(/<tool_call>\s*<function=([\w.-]+)>([\s\S]*?)<\/function>\s*<\/tool_call>/g)){
      const args = {}; for (const p of m[2].matchAll(/<parameter=([\w.-]+)>\s*([\s\S]*?)\s*<\/parameter>/g)) args[p[1]] = p[2];
      out.push({name:m[1], args});
    }
  } else if (fmt === "hermes"){   // Qwen2.5: <tool_call>{"name":"…","arguments":{…}}</tool_call>
    for (const m of s.matchAll(/<tool_call>\s*(\{[\s\S]*?\})\s*<\/tool_call>/g)){
      try {
        const j = JSON.parse(m[1]); let args = j.arguments != null ? j.arguments : (j.parameters != null ? j.parameters : {});
        if (typeof args === "string") args = JSON.parse(args);
        if (typeof j.name === "string" && j.name && args && typeof args === "object" && !Array.isArray(args)) out.push({name:j.name, args});
      } catch (e) {}   // kaputtes JSON ergibt keinen Aufruf
    }
  } else if (fmt === "pythonic"){   // LFM2: <|tool_call_start|>[name(arg="…", n=3)]<|tool_call_end|>
    for (const m of s.matchAll(/<\|tool_call_start\|>\s*\[([\s\S]*?)\]\s*<\|tool_call_end\|>/g)){
      const calls = mdlPyCalls(m[1]); if (calls) out.push(...calls);   // ein kaputter Block ergibt gar keinen Aufruf
    }
  }
  return out;
}
/* Aufrufliste im Python-Stil lesen: name(key="Text", n=3, ok=True), …; nur Zeichenketten, Zahlen, True/False/None. Bei jedem Formfehler null. */
function mdlPyCalls(s){
  const calls = []; let i = 0; const n = s.length, ws = () => { while (i < n && /\s/.test(s[i])) i++; };
  while (true){
    ws(); if (i >= n) break; if (s[i] === ","){ i++; continue; }
    const nm = /^[A-Za-z_][\w.-]*/.exec(s.slice(i)); if (!nm) return null; i += nm[0].length; ws(); if (s[i] !== "(") return null; i++;
    const args = {};
    while (true){
      ws(); if (i >= n) return null; if (s[i] === ")"){ i++; break; }
      const k = /^[A-Za-z_]\w*/.exec(s.slice(i)); if (!k) return null; i += k[0].length; ws(); if (s[i] !== "=") return null; i++; ws();
      let v;
      if (s[i] === '"' || s[i] === "'"){
        const q = s[i++]; let t = ""; while (i < n && s[i] !== q){ if (s[i] === "\\" && i + 1 < n){ const c = s[i + 1]; t += c === "n" ? "\n" : c === "t" ? "\t" : c; i += 2; } else t += s[i++]; }
        if (i >= n) return null; i++; v = t;
      } else { const x = /^(-?\d+(?:\.\d+)?|True|False|None)/.exec(s.slice(i)); if (!x) return null; i += x[0].length; v = x[0] === "True" ? true : x[0] === "False" ? false : x[0] === "None" ? null : Number(x[0]); }
      args[k[0]] = v; ws(); if (s[i] === ","){ i++; continue; } if (s[i] === ")"){ i++; break; } return null;
    }
    calls.push({name:nm[0], args});
  }
  return calls.length ? calls : null;
}
function mdlMessages(task, text, extra){   // Nachrichtenliste für das Modell
  const t = MDL_TASKS[task] || MDL_TASKS.frei;
  return [{role:"system", content:t.sys}, {role:"user", content:(extra ? extra + "\n\n" : "") + text}];
}
async function mdlRuntime(){
  if (MDL.rt) return MDL.rt;
  const l = await mdlList(), url = l.runtime && l.runtime.url; if (!url) throw new Error("Keine Laufzeit in modelle.json.");
  MDL.rt = await import(url);
  return MDL.rt;
}
/* Zustand eines Modells auf diesem Gerät (#758): „complete“ nur, wenn der Download einmal ganz durchgelaufen ist (Marke MDL_DONE), „partial“, wenn Dateien im Cache liegen,
   aber die Marke fehlt (abgebrochen oder unterbrochen), sonst „none“. Fertige Dateien bleiben beim Fortsetzen im Cache und werden nicht neu geladen. */
async function mdlHasFiles(m){ try { if (!window.caches) return false; const c = await caches.open("transformers-cache"), keys = await c.keys(); return keys.some(r => r.url.includes("/" + m.repo + "/")); } catch (e) { return false; } }
async function mdlState(m){ const has = await mdlHasFiles(m); if (!has) return "none"; return store.get(MDL_DONE + m.id) ? "complete" : "partial"; }
async function mdlCached(m){ return (await mdlState(m)) === "complete"; }
let mdlLock = null;
async function mdlWake(on){   // Bildschirm anlassen, solange der Download läuft (wo der Browser es kann)
  try {
    if (!on){ if (mdlLock){ const l = mdlLock; mdlLock = null; await l.release(); } return; }
    if (navigator.wakeLock && !mdlLock){ mdlLock = await navigator.wakeLock.request("screen"); mdlLock.addEventListener && mdlLock.addEventListener("release", () => { mdlLock = null; }); }
  } catch (e) { mdlLock = null; }
}
const mdlPhase = v => { try { store.set(MDL_PHASE, v); store.set(MDL_PHASEAT, v ? new Date().toISOString().slice(0, 19).replace("T", " ") + " UTC" : ""); if (v === "start") store.set(MDL_LASTFILE, ""); } catch (e) {} };
/* Volle Fehlermeldung samt Aufrufliste (#937): nicht kürzen, die Meldung allein nennt oft nicht, welche Bindung oder welcher Puffer gemeint ist. */
function mdlErrText(e){ const msg = String((e && e.message) || e), st = e && e.stack ? String(e.stack) : ""; return st ? (st.includes(msg) ? st : msg + "\n" + st) : msg; }
/* Letzter Fehler je Modell (#937): „Ausnahme“ hat einen Fehlertext, „Tab-Absturz“ (erst beim nächsten Seitenstart erkannt) nur Phase, Zeitmarke und letzte Datei. */
function mdlLastFail(id, kind, phase, file, at, text){ try { store.set(MDL_LASTFAIL + id, JSON.stringify({kind, phase: phase || "", file: file || "", at: at || mdlStamp(), msg: String(text || "").slice(0, 4000)})); } catch (e) {} }
function mdlLastFailRead(id){ try { const v = store.get(MDL_LASTFAIL + id); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
function mdlLastFailLine(id, f){ return `${id}: ${f.kind}, Phase ${f.phase || "–"}, Zeit ${f.at || "–"}, letzte Datei ${f.file || "–"}` + (f.msg ? "\n" + f.msg : ""); }
const mdlFileUrl = (m, path) => "https://huggingface.co/" + m.repo + "/resolve/main/" + path;
/* Freier Platz vorab (#774): zu wenig Platz meldet sich vor dem Download, nicht erst als Absturz. Fragt außerdem dauerhaften Speicher an. */
async function mdlPreflight(m){
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
  try {
    if (navigator.storage && navigator.storage.estimate){
      const e = await navigator.storage.estimate(), frei = (e.quota || 0) - (e.usage || 0);
      if (e.quota && frei < m.sizeBytes * 1.3) return `Zu wenig freier Speicher: ${fmtBytes(frei)} frei, ${mdlSize(m)} nötig.`;
    }
  } catch (e) {}
  return "";
}
/* Dateien einzeln gestreamt in den Cache der Laufzeit schreiben (#774, Stufe 2): Die Antwort wird durchgereicht und nie als Ganzes in den JavaScript-Speicher gelesen.
   Schlüssel ist die Anfrage-URL wie bei Transformers.js (so zählt auch mdlHasFiles). Fehlt eine Datei hier, lädt from_pretrained sie danach wie bisher selbst. */
async function mdlPrefetch(m, onBytes){
  if (!m.files || !m.files.length || !window.caches || typeof fetch !== "function") return;
  const cache = await caches.open("transformers-cache"), total = m.files.reduce((a, f) => a + f.size, 0);
  let done = 0; const ctl = new AbortController(); MDL.fetchAbort = ctl;
  for (const f of m.files){
    if (MDL.cancel) throw new Error("abgebrochen");
    const url = mdlFileUrl(m, f.path);
    if (await cache.match(url)){ done += f.size; onBytes(done, total, f.path); continue; }
    mdlPhase("datei:" + f.path);
    const res = await fetch(url, {signal:ctl.signal});
    if (!res.ok || !res.body) throw new Error("Datei nicht ladbar: " + f.path + " (" + res.status + ")");
    let got = 0; const base = done;
    const counter = new TransformStream({transform(chunk, c){ if (MDL.cancel){ ctl.abort(); c.error(new Error("abgebrochen")); return; } got += chunk.byteLength; MDL.lastTick = Date.now(); onBytes(base + got, total, f.path); c.enqueue(chunk); }});
    const headers = {"content-type": res.headers.get("content-type") || "application/octet-stream"}; const len = res.headers.get("content-length"); if (len) headers["content-length"] = len;
    await cache.put(url, new Response(res.body.pipeThrough(counter), {headers}));   // ein Abbruch mitten in der Datei hinterlässt keinen Eintrag
    done = base + f.size;
  }
  MDL.fetchAbort = null;
}
function mdlStartCheck(m, dev){
  const onnx = (m.files || []).filter(f => /\.onnx(?:_data(?:_\d+)?)?$/.test(f.path)).reduce((n, f) => n + f.size, 0), bytes = onnx || m.sizeBytes || 0, required = bytes * 2.5;   // ohne Dateiliste (Probemodelle) zählt die Gesamtgröße
  const available = dev.memoryGB == null ? null : dev.memoryGB * 1e9 * (dev.mobile ? 0.35 : 0.6);
  // deviceMemory meldet der Browser nur bis 8 (Obergrenze): 8 heißt „8 oder mehr“, dann sagt die Prüfung nichts Sicheres (#851)
  const need = m.requires && m.requires.maxStorageBufferMiB, bufShort = need != null && dev.maxStorageBuffer != null && dev.maxStorageBuffer <= need * 1048576;   // #937: Start stürzt auf solchen GPUs ab
  return {bytes, required, available, unknown:available == null, insufficient:available != null && required > available, conclusive:available != null && dev.memoryGB < 8, bufShort, bufAvailable:dev.maxStorageBuffer};
}
/* Startprüfung schon in der Modellliste (#851): gesperrt nur bei bekannter und sicherer Unterdeckung; unbekannter oder an der Obergrenze gemeldeter Speicher sperrt nie. */
function mdlGate(m, dev){ const c = mdlStartCheck(m, dev); c.blocked = (c.insufficient && c.conclusive) || c.bufShort; return c; }
function mdlGateText(g){
  if (g.bufShort) return `Dieses Gerät meldet eine Puffergröße von ${Math.round(g.bufAvailable / 1048576)} MiB; der Start dieses Modells stürzt dort ab (#937).`;
  return `Zum Starten werden etwa ${mdlGB(g.required)} Arbeitsspeicher gebraucht, auf diesem Gerät sind höchstens etwa ${mdlGB(g.available)} verfügbar.`;
}
function mdlNoModelHint(models, dev){   // kein Modell besteht die Startprüfung: klar sagen, bevor etwas heruntergeladen wird
  models = models.filter(m => !mdlIsProbe(m));   // Probemodelle werden nie vorgeschlagen, zählen hier also nicht
  const startable = models.filter(m => mdlFit(m, dev).r !== "nein" && !mdlGate(m, dev).blocked);
  if (startable.length || !models.some(m => mdlGate(m, dev).blocked)) return "";
  return `<div class="note warn"><b>Modell im Browser geht auf diesem Gerät nicht</b> (zu wenig Arbeitsspeicher). Nutze den Chat mit GhostWriter oder einen Rechner. Die gesperrten Modelle sind ausgeblendet; mit „anzeigen“ erscheinen sie mit Grund, „Trotzdem herunterladen“ ist dann möglich, der Start gelingt aber vermutlich nicht.</div>`;
}
/* Zeitpunkt und App-Version eines Abbruchs (#851): die Zähler allein trennen alte von neuen Abbrüchen nicht. */
function mdlStamp(){ return new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC · App " + (typeof APP_VERSION !== "undefined" ? APP_VERSION : "?") + (typeof APP_BUILD !== "undefined" ? " (Bau " + APP_BUILD + ")" : ""); }
const mdlMarkCrash = id => { try { store.set(MDL_CRASHAT + id, mdlStamp()); } catch (e) {} };
async function mdlDownload(m){
  if (MDL.busy) return; MDL.busy = true; MDL.cancel = false; MDL.msg = null; S.msg = null; MDL.lastTick = Date.now();
  const fehl = await mdlPreflight(m);
  if (fehl){ MDL.msg = {kind:"err", html:esc(fehl)}; MDL.busy = false; if (S.view === "model") modelView(); return; }
  MDL.lastFile = ""; MDL.progress = {pct:0, file:"", loaded:0, total:m.sizeBytes, m:m.id}; store.set(MDL_RUN, m.id); mdlPhase("start");
  if (S.view === "model") modelView();   // Balken und „Abbrechen“ sofort zeigen (#758)
  mdlWake(true);
  let phase = "dateien", rt, files = {}, done = false, crashCounted = false, startMemory = false;
  try {
    rt = await mdlRuntime();
    await mdlPrefetch(m, (l, t, file) => { MDL.progress = {pct:Math.min(99, Math.round(l / t * 100)), file, loaded:l, total:t, m:m.id}; mdlTick(); });
    if (MDL.cancel) throw new Error("abgebrochen");
    MDL.progress = {pct:100, file:"", loaded:m.sizeBytes, total:m.sizeBytes, m:m.id};
    store.set(MDL_DONE + m.id, "1"); done = true; mdlPhase("sitzung");
    MDL.starting = false; if (S.view === "model") await modelView();
    MDL.startCheck = mdlStartCheck(m, await setDevice());
    if ((MDL.startCheck.insufficient && MDL.startCheck.conclusive || MDL.startCheck.bufShort) && !MDL.force){   // #865/#937: nur sichere Unterdeckung oder zu kleine Puffergröße sperren
      const f = mdlGB, sc = MDL.startCheck;
      const why = sc.bufShort ? `Dieses Gerät meldet eine Puffergröße von ${Math.round(sc.bufAvailable / 1048576)} MiB; der Start dieses Modells stürzt dort ab (#937).`
        : `Für den Modellstart werden schätzungsweise ${f(sc.required)} Arbeitsspeicher benötigt; verfügbar sind höchstens ${f(sc.available)}.`;
      MDL.msg = {kind:"warn", startMemory:true, startAction:true, modelId:m.id, html:`Der Download ist vollständig. ${why} Der Start wurde noch nicht versucht.`};
      S.msg = {kind:"warn", html:MDL.msg.html};
      startMemory = true;
      mdlPhase("");
    } else {
    phase = "sitzung"; MDL.starting = true; MDL.progress = {pct:100, file:"", loaded:m.sizeBytes, total:m.sizeBytes, m:m.id}; if (S.view === "model") modelView();
    const tLoad = performance.now();
    const model = await rt[m.class].from_pretrained(m.repo, {dtype:m.dtype, device:"webgpu", progress_callback: p => {
      if (MDL.cancel) throw new Error("abgebrochen");   // beendet den Download an der nächsten Meldung; fertige Dateien bleiben im Cache
      MDL.lastTick = Date.now();
      if (p.file && p.file !== MDL.lastFile){ MDL.lastFile = p.file; try { store.set(MDL_LASTFILE, p.file); } catch (e) {} }   // letzte Datei merken: bleibt nach einem Tab-Absturz erhalten (#937)
      if (p.status === "progress" && p.file){ files[p.file] = {l:p.loaded, t:p.total}; const extra = !(m.files || []).some(f => f.path === p.file); if (extra && !MDL.extraFiles.includes(p.file)) MDL.extraFiles.push(p.file); MDL.progress.file = extra ? p.file : ""; mdlTick(); }
    }});
    if (MDL.cancel) throw new Error("abgebrochen");
    phase = "prozessor"; mdlPhase("prozessor");
    let proc; try { proc = await rt.AutoProcessor.from_pretrained(m.repo); } catch (pe) { if (!rt.AutoTokenizer) throw pe; proc = await rt.AutoTokenizer.from_pretrained(m.repo); }   // reine Textmodelle (Probemodelle) haben keine preprocessor_config.json (#923): dann genügt der Tokenizer
    MDL.timing[m.id] = {loadSec:(performance.now() - tLoad) / 1000};
    MDL.pipe = {model, proc, m}; MDL.loaded = m.id; store.set(MDL_KEY, m.id); store.set(MDL_DONE + m.id, "1"); store.set(MDL_CRASH + m.id, ""); store.set(MDL_STARTCRASH + m.id, ""); store.set(MDL_CRASH + "phase." + m.id, ""); store.set(MDL_CRASHAT + m.id, ""); store.set(MDL_LASTFAIL + m.id, "");
    MDL.msg = {kind:"ok", html:`<b>${esc(m.name.de)}</b> ist geladen und liegt im Speicher dieses Browsers.`};
    }
  } catch (e) {
    if (MDL.cancel) MDL.msg = {kind:"info", html:done ? "Der Modellstart wurde abgebrochen. Die heruntergeladenen Dateien bleiben erhalten; du kannst den Start erneut versuchen." : "Der Download wurde abgebrochen. Fertig geladene Dateien bleiben erhalten; „Download fortsetzen“ lädt nur den Rest."};
    else { MDL.msg = {kind:"err", startCrash:phase !== "dateien", startAction:phase !== "dateien", modelId:m.id, html:esc((phase === "dateien" ? "Der Modelldownload" : "Der Modellstart") + " ist fehlgeschlagen: " + (e && e.message || e)) + (done ? " Der vollständige Download bleibt gespeichert. Du kannst den Modellstart erneut versuchen." : " Fertig geladene Dateien bleiben erhalten; „Download fortsetzen“ lädt nur den Rest.")}; mdlLastFail(m.id, "Ausnahme", phase, MDL.lastFile, null, mdlErrText(e)); if (phase !== "dateien") { crashCounted = true; mdlMarkCrash(m.id); const n = Number(store.get(MDL_STARTCRASH + m.id) || 0) + 1; store.set(MDL_STARTCRASH + m.id, String(n)); store.set(MDL_CRASH + "phase." + m.id, phase); mdlPhase(phase); S.msg = {kind:"warn", html:mdlStartNotice(m.id, MDL.msg.html)}; } if (typeof errLog === "function") errLog(e, {schritt:"modell"}); }
  }
  MDL.busy = false; MDL.cancel = false; MDL.starting = false; MDL.force = false; MDL.fetchAbort = null; MDL.progress = {}; store.set(MDL_RUN, ""); if (!crashCounted) mdlPhase(""); mdlWake(false); if (S.view === "model" || startMemory) modelView();
}
function mdlProgLabel(p){ return MDL.starting ? "Modell wird gestartet …" : p.pct >= 100 ? "Heruntergeladen" : !p.loaded ? "wird geladen …" : `${p.pct || 0} % · ${fmtBytes(p.loaded)} von ${fmtBytes(p.total)}`; }
function mdlTick(){ const el = $("mdlprog"); if (!el) return; const p = MDL.progress; if (!MDL.starting) el.value = p.pct || 0; const t = $("mdlproglabel"); if (t) t.textContent = MDL.starting && p.file ? "lädt nach: " + p.file : mdlProgLabel(p); }
async function mdlDelete(m){
  try { const c = await caches.open("transformers-cache"); for (const r of await c.keys()) if (r.url.includes("/" + m.repo + "/")) await c.delete(r); } catch (e) {}
  if (MDL.loaded === m.id){ MDL.pipe = null; MDL.loaded = null; } store.set(MDL_KEY, ""); store.set(MDL_DONE + m.id, "");
  MDL.msg = {kind:"ok", html:"Das Modell wurde von diesem Gerät gelöscht."}; modelView();
}
/* Messwerte einer Antwort (#1368): Tokenzahl zuerst aus dem nativen Generierungsergebnis (Ausgabe-IDs abzüglich Eingabe), sonst aus dem neu
   tokenisierten Text als Schätzung, sonst unbekannt. Prompt-Token und Stream-Teilstücke sind kein Ersatz für die Tokenzahl.
   Die Rate gilt nur, wenn Zähler und Zeitbasis zusammenpassen: mindestens zwei nichtleere Token-Ereignisse, positive Dauer zwischen erstem und
   letztem Ereignis und mehr als ein Token. Sonst „nicht messbar“ (tps null mit Grund), die Gesamtzeit bleibt gültig. */
function mdlGenStats(res, inputs, tok, out, t){
  const dims = res && Array.isArray(res.dims) ? res.dims : null, inDims = inputs && inputs.input_ids && Array.isArray(inputs.input_ids.dims) ? inputs.input_ids.dims : null;
  let tokens = null, tokensFrom = "unbekannt";
  if (dims && dims.length && inDims && inDims.length){ tokens = Math.max(0, dims[dims.length - 1] - inDims[inDims.length - 1]); tokensFrom = "native"; }
  else { try { const ids = tok && tok.encode ? tok.encode(out) : null; if (ids && ids.length){ tokens = ids.length; tokensFrom = "schätzung"; } } catch (e) {} }
  const ev = t.ev || 0, dur = t.first != null && t.last != null ? (t.last - t.first) / 1000 : null;
  let tps = null, why = "";
  if (ev < 2) why = "weniger als zwei Token-Ereignisse";
  else if (!(dur > 0)) why = "keine positive Dauer zwischen erstem und letztem Token-Ereignis";
  else if (tokens != null && tokens <= 1) why = "höchstens ein Token";
  else tps = (ev - 1) / dur;   // Intervall zwischen erstem und letztem Ereignis: so viele Token-Abstände wie Ereignisse minus eins
  return {ttftSec:t.first == null ? null : (t.first - t.t0) / 1000, totalSec:(t.t1 - t.t0) / 1000, tokens, tokensFrom, events:ev, eventSpanSec:dur,
    tps, tpsFrom:tps == null ? "" : "Token-Ereignisse", tpsWhy:why};
}
async function mdlGenerate(messages, onText, maxTokens, opts){   // opts.tools: Werkzeugliste für die Chat-Vorlage des Modells (Probelauf)
  if (!MDL.pipe) throw new Error("Es ist kein Modell geladen.");
  const rt = await mdlRuntime(), {model, proc, m} = MDL.pipe, tok = proc.tokenizer || proc, o = opts || {};
  const tmpl = {add_generation_prompt:true}; if (o.tools) tmpl.tools = o.tools; if (m && m.thinking === false) tmpl.enable_thinking = false;   // Denkmodus aus, wo das Modell ihn kennt
  MDL.lastGen = null;
  try {
  const tmplText = {...tmpl, tokenize:false};   // immer Text verlangen: ein Tokenizer liefert ohne dieses Flag Token-IDs, daraus wurde eine leere Eingabe (#936)
  const prompt = (proc.tokenizer && proc.apply_chat_template ? proc : tok).apply_chat_template(messages, tmplText);
  if (typeof prompt !== "string") throw new Error("Die Chat-Vorlage des Modells hat keinen Text geliefert (Typ " + (Array.isArray(prompt) ? "Liste" : typeof prompt) + ").");
  const inputs = proc.tokenizer ? await proc(prompt, null, null, {add_special_tokens:false}).catch(() => tok(prompt, {add_special_tokens:false})) : tok(prompt, {add_special_tokens:false});   // reiner Tokenizer: direkt aufrufen (#923)
  let out = "", first = null, last = null, ev = 0; const t0 = performance.now(); MDL.abort = new rt.InterruptableStoppingCriteria();
  const streamer = new rt.TextStreamer(tok, {skip_prompt:true, skip_special_tokens:o.keepSpecial ? false : true, callback_function: t => {
    const now = performance.now();
    if (String(t) !== ""){ if (first == null) first = now; last = now; ev++; }   // leere Teilstücke sind kein Token-Ereignis
    out += t; if (onText) onText(out);
  }});
  let res = null;
  try { res = await model.generate({...inputs, max_new_tokens:maxTokens || 700, do_sample:false, streamer, stopping_criteria:MDL.abort}); } finally { MDL.abort = null; }
  MDL.lastGen = mdlGenStats(res, inputs, tok, out, {first, last, ev, t0, t1:performance.now()});
  return out.trim();
  } catch (e) { if (m) mdlLastFail(m.id, "Ausnahme", "antworten", "", null, mdlErrText(e)); throw e; }
}
async function mdlProbe(m){   // Probelauf: kurzer Auftrag; Zahlen aus derselben Messung wie die Messseite (#1368), nicht aus der Teilstückzahl
  const txt = await mdlGenerate(mdlMessages("uebersetzen", "Der Hund lief durch den Garten.", "Übersetze ins Englische."), null, 24), g = MDL.lastGen || {};
  MDL.probe[m.id] = {sec:g.totalSec, tokens:g.tokens, tokensFrom:g.tokensFrom, text:txt, tps:g.tps, tpsWhy:g.tpsWhy};
  return MDL.probe[m.id];
}
function mdlCrashMsg(ph, n){   // Absturz erkennen und benennen (#774): wiederholt an derselben Stelle heißt „Gerät schafft es nicht“
  if (ph === "sitzung" || ph === "prozessor") return {kind:"warn", startCrash:true, html:`Der Modellstart wurde unterbrochen${n > 1 ? ` (${n} Startabbrüche)` : ""}. Der vollständige Download bleibt gespeichert. Versuche es erneut oder lösche das Modell, um Speicherplatz freizugeben.`};
  const wo = ph === "sitzung" ? "beim Starten des Modells" : ph && ph.startsWith("datei:") ? "bei der Datei " + ph.slice(6) : "";
  if (n >= 2 && ph && ph !== "start") return {kind:"warn", html:`Der Download ist ${n} Mal an derselben Stelle abgestürzt${wo ? " (" + esc(wo) + ")" : ""}. Wahrscheinlich reicht der Arbeitsspeicher dieses Geräts nicht. Weitere Versuche helfen vermutlich nicht; nutze den Chat mit GhostWriter oder einen Rechner. „Diagnose kopieren“ hilft bei der Fehlersuche.`, repeat:true};
  return {kind:"warn", html:`Der letzte Download wurde unterbrochen${wo ? " (" + esc(wo) + ")" : ""}, etwa durch Neuladen, App-Wechsel oder Speichermangel. Fertig geladene Dateien bleiben erhalten; „Download fortsetzen“ lädt nur den Rest.`};
}
function mdlStartNotice(id, html){ return `${html}<div style="margin-top:8px"><button class="btn" data-mdl="diag">Diagnose kopieren</button> <button class="btn" data-mdl="goto-model" data-id="${esc(id)}">Zum Modell</button></div>`; }
function mdlCheckCrash(){
  if (MDL.busy) return false;
  if (MDL.crashChecked) return false; MDL.crashChecked = true;
  const id = store.get(MDL_RUN); if (!id) return false;
  const ph = store.get(MDL_PHASE), phAt = store.get(MDL_PHASEAT), lastFile = store.get(MDL_LASTFILE); store.set(MDL_RUN, ""); mdlPhase("");
  mdlLastFail(id, "Tab-Absturz", ph, lastFile, (phAt ? phAt + ", erkannt " : "erkannt ") + mdlStamp(), "keine Ausnahme: die Seite wurde beendet, bevor ein Fehler gemeldet wurde");
  if (ph === "sitzung" || ph === "prozessor"){
    const n = Number(store.get(MDL_STARTCRASH + id) || 0) + 1; store.set(MDL_STARTCRASH + id, String(n)); store.set(MDL_CRASH + "phase." + id, ph); mdlMarkCrash(id); MDL.msg = Object.assign(mdlCrashMsg(ph, n), {startAction:true, modelId:id}); S.msg = {kind:"warn", html:mdlStartNotice(id, MDL.msg.html)}; MDL.crashModel = id; return true;
  }
  const n = Number(store.get(MDL_CRASH + id) || 0) + 1; store.set(MDL_CRASH + id, String(n)); store.set(MDL_CRASH + "phase." + id, ph); mdlMarkCrash(id); MDL.msg = mdlCrashMsg(ph, n); return true;
}
/* Diagnose zum Kopieren (#774): nur Gerätewerte und Modellzustand, keine Buchinhalte. */
async function mdlDiagnose(){
  const dev = await setDevice(), l = await mdlList(), est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate().catch(() => ({})) : {}, pm = (typeof performance !== "undefined" && performance.memory) || {};
  const cacheBytes = async m => { try { const c = await caches.open("transformers-cache"), keys = await c.keys(); let n = 0; for (const r of keys) if (r.url.includes("/" + m.repo + "/")){ const v = await c.match(r); if (!v) continue; const len = Number(v.headers.get("content-length")); if (len){ n += len; continue; } if (!v.body) continue; const reader = v.body.getReader(); while (true){ const part = await reader.read(); if (part.done) break; n += part.value.byteLength; } } return n; } catch (e) { return 0; } };
  const models = await Promise.all(l.models.map(async m => { const check = mdlStartCheck(m, dev); return `${m.id}: ${store.get(MDL_CRASH + m.id) || 0} Downloadabbrüche, ${store.get(MDL_STARTCRASH + m.id) || 0} Startabbrüche, letzte Phase ${store.get(MDL_CRASH + "phase." + m.id) || "–"}, letzter Abbruch ${store.get(MDL_CRASHAT + m.id) || "–"}, Startbedarf ${fmtBytes(check.required)}, verfügbar ${check.unknown ? "unbekannt" : fmtBytes(check.available)}, Cache ${fmtBytes(await cacheBytes(m))}`; }));
  const rows = [["App-Version", (typeof APP_VERSION !== "undefined" ? APP_VERSION : "?") + (typeof APP_BUILD !== "undefined" ? " (Bau " + APP_BUILD + ")" : "")], ["Modelle", models.join("; ")], ["Letzter Fehler je Modell", l.models.map(m => mdlLastFailRead(m.id) ? mdlLastFailLine(m.id, mdlLastFailRead(m.id)) : "").filter(Boolean).join("\n") || "keiner"], ["Nachgeladene Dateien beim Modellstart", MDL.extraFiles.join(", ") || "keine bekannt"],
    ["Speicher frei/Kontingent", `${fmtBytes((est.quota || 0) - (est.usage || 0))} / ${fmtBytes(est.quota || 0)}`], ["Arbeitsspeicher (deviceMemory)", String(navigator.deviceMemory || "unbekannt")], ["Kerne", String(navigator.hardwareConcurrency || "unbekannt")],
    ["WebGPU maxBufferSize", String(dev.maxBuffer || "–")], ["WebGPU maxStorageBufferBindingSize", String(dev.maxStorageBuffer || "–")], ["JS-Heap belegt", pm.usedJSHeapSize ? fmtBytes(pm.usedJSHeapSize) : "–"],
    ["Dauerhaft angefordert", String(dev.persisted)], ["Mobilgerät", String(!!dev.mobile)], ["Browser", typeof errBrowser === "function" ? errBrowser() : "–"]];
  return "GhostWriter Modell-Diagnose\n" + rows.map(r => r[0] + ": " + r[1]).join("\n");
}
async function modelView(){
  if (!MDL.back || S.view !== "model") MDL.back = {view:S.view || "connect", arg:S.view === "section" ? S.sec && S.sec.id : S.chap};
  S.view = "model"; crumbs();
  mdlCheckCrash();
  const [l, dev] = await Promise.all([mdlList(), setDevice()]), pick = mdlPick(l.models, dev), webgpu = dev.webgpu, showProbe = !!store.get(MDL_PROBESHOW);
  const rows = [], vis = mdlVisible(l.models, showProbe), showBlocked = !!store.get(MDL_BLOCKSHOW), states = {};
  for (const m of vis) states[m.id] = await mdlState(m);
  const keep = vis.filter(m => states[m.id] !== "none" || MDL.loaded === m.id || (MDL.msg && MDL.msg.modelId === m.id)).map(m => m.id), hid = mdlHideBlocked(vis, dev, showBlocked, keep);   // #944
  for (const m of hid.shown){
    const fit = mdlFit(m, dev), state = states[m.id], cached = state === "complete", partial = state === "partial", loaded = MDL.loaded === m.id, big = m.sizeBytes > 1.5e9, gate = mdlGate(m, dev);
    const blocked = MDL.msg?.startAction && MDL.msg.modelId === m.id;
    const act = MDL.busy ? '<span class="dim">Download oder Modellstart läuft …</span>' : blocked ? `<button class="btn" data-mdl="try" data-id="${m.id}">Trotzdem versuchen</button> <button class="btn" data-mdl="delete" data-id="${m.id}">Löschen (Platz freigeben)</button>` : loaded ? `<button class="btn" data-mdl="probe" data-id="${m.id}">Probelauf</button> <button class="btn" data-mdl="delete" data-id="${m.id}">Löschen</button>`
      : fit.r === "nein" ? `<span class="dim" title="${esc(fit.why)}">geht auf diesem Gerät nicht</span>` : cached ? `<button class="btn pri" data-mdl="load" data-id="${m.id}">Laden</button> <button class="btn" data-mdl="delete" data-id="${m.id}">Löschen</button>`
      : partial ? `<button class="btn pri" data-mdl="load" data-id="${m.id}">Download fortsetzen</button> <button class="btn" data-mdl="delete" data-id="${m.id}">Löschen</button>`
      : gate.blocked ? `<button class="btn" data-mdl="download-anyway" data-id="${m.id}">Trotzdem herunterladen (${mdlSize(m)})</button>`   // #851: Grund steht in der Zeile, kein Hauptknopf
      : `<button class="btn pri" data-mdl="download" data-id="${m.id}">${mdlSize(m)} herunterladen</button>`;
    const pr = MDL.probe[m.id];
    rows.push(`<tr><td><b>${esc(m.name.de)}</b>${mdlIsProbe(m) ? ' <span class="dim">(Probemodell)</span>' : ""}${pick && pick.id === m.id ? ' <span class="dim">(Vorschlag für dieses Gerät)</span>' : ""}<div class="dim">${esc(m.note.de)}<br>Lizenz ${esc(m.license)} · ${mdlSize(m)}${cached ? " · liegt auf diesem Gerät" : partial ? " · Download unvollständig" : ""}</div>${fit.r === "nein" ? `<div class="dim">${esc(fit.why)}</div>` : fit.r === "eingeschraenkt" ? `<div class="dim">${esc(fit.why)}</div>` : ""}${gate.blocked ? `<div class="dim">${esc(mdlGateText(gate))}</div>` : ""}${pr ? `<div class="dim">Probelauf: ${mdlRateText(pr.tps)}, „${esc(pr.text)}“</div>` : ""}</td><td style="white-space:nowrap">${act}</td></tr>`);
  }
  const p = MDL.progress, prog = MDL.busy ? `<div style="margin:8px 0">${MDL.starting ? '<progress id="mdlprog" style="width:100%"></progress>' : `<progress id="mdlprog" max="100" value="${p.pct || 0}" style="width:100%"></progress>`}<div class="dim" id="mdlproglabel">${MDL.starting && p.file ? `lädt nach: ${esc(p.file)}` : mdlProgLabel(p)}</div><div class="dim">App offen und Bildschirm an lassen, bis der Download fertig ist.</div><button class="btn" data-mdl="cancel">Abbrechen</button></div>` : "";
  const chat = MDL.loaded ? mdlChatHtml() : '<p class="dim">Zum Chatten zuerst ein Modell laden.</p>';
  $("app").innerHTML = `<div class="one"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:var(--font-20)">Modell im Browser</b><button class="btn" data-act="mdl-back">Zurück</button></div>${msgBox()}${mdlNoModelHint(l.models, dev)}${MDL.msg && !MDL.msg.startCrash && !MDL.msg.startMemory ? `<div class="note ${MDL.msg.kind}">${MDL.msg.html}</div>` : ""}
    <section class="card"><b>Wie das funktioniert</b><p class="dim" style="margin:6px 0">Das Modell läuft auf diesem Gerät. Dein Text wird <b>nicht ins Netz geschickt</b>. Heruntergeladen werden nur das Programm für das Modell (von ${esc((l.runtime && l.runtime.host) || "cdn.jsdelivr.net")}) und die Modelldatei (von huggingface.co), und zwar erst, wenn du auf „Herunterladen“ klickst. Das Modell schlägt nur vor; gespeichert wird nichts von allein.</p>
    ${webgpu ? "" : '<div class="note warn">Dieses Gerät meldet kein WebGPU. Ohne WebGPU läuft das Modell nicht oder sehr langsam; nutze dann den Chat mit GhostWriter.</div>'}${dev.shaderF16 ? "" : webgpu ? '<div class="note warn">WebGPU ohne „shader-f16“: die kleinen Modelle brauchen es.</div>' : ""}</section>
    <section class="card"><b>Modelle</b>${dev.mobile ? '<div class="note warn">Auf Handys stürzt der Download großer Modelle oft ab (zu wenig Arbeitsspeicher pro Tab). Besser am Rechner oder im Chat mit GhostWriter.</div>' : ""}${prog}${hid.blocked.length ? mdlBlockLine(hid.blocked.length, showBlocked) : ""}<table class="kv">${rows.join("")}</table></section><section class="card"><b>Chat</b>${chat}</section><section class="card"><button class="btn" data-mdl="diag">Diagnose kopieren</button> <span class="dim">Gerätewerte und Modellzustand, keine Buchinhalte.</span>
    <div style="margin-top:10px"><button class="btn" data-mdl="probe-show" aria-pressed="${showProbe}">Probemodelle zeigen: ${showProbe ? "an" : "aus"}</button><div class="dim">Sehr kleine Modelle zum Ausprobieren: nur einfache Aufgaben, nie ein Vorschlag. Für die Messung am Handy und am Rechner.</div>${typeof plbOpenButton === "function" ? plbOpenButton() : ""}${typeof formulierungView === "function" ? `<div style="margin-top:8px"><button class="btn" data-mdl="formulierung">Formulierungshilfe öffnen</button> <span class="dim">Ein Absatz rein, Vorschlag mit Textvergleich zurück; übernommen wird nur nach Klick. Nur mit geladenem Modell.</span></div>` : ""}</div></section></div>`;
  window.scrollTo(0, 0);
}
function mdlChatHtml(){
  const hist = MDL.chat.map(c => `<div style="margin:8px 0"><div class="dim">${c.role === "user" ? "Du (" + esc(MDL_TASKS[c.task] ? MDL_TASKS[c.task].de : "Frage") + ")" : "Vorschlag des Modells – bitte prüfen"}</div><div ${c.live ? "data-live" : ""} style="white-space:pre-wrap;${c.role === "user" ? "" : "background:var(--card2,var(--surface-chat));padding:8px;border-radius:6px"}">${esc(c.text)}</div>${c.role === "ai" && !c.live ? `<button class="btn" data-mdl="copy" data-i="${MDL.chat.indexOf(c)}">Vorschlag kopieren</button>` : ""}</div>`).join("");
  return `${hist}<form id="fMdl"><select id="mdlTask">${Object.entries(MDL_TASKS).map(([k, v]) => `<option value="${k}">${v.de}</option>`).join("")}</select> <input id="mdlExtra" placeholder="Hinweis, z. B. Zielsprache" style="width:40%"><textarea id="mdlText" rows="5" style="width:100%;margin-top:6px" placeholder="Text einfügen …"></textarea>
    <div class="row" style="gap:8px;margin-top:6px"><button class="btn pri" type="submit" ${MDL.busy ? "disabled" : ""}>Vorschlag erzeugen</button> ${MDL.abort ? '<button class="btn" type="button" data-mdl="stop">Anhalten</button>' : ""}</div><div class="dim">Das Modell kann Fehler machen und Angaben erfinden. Nichts wird automatisch ins Buch übernommen.</div></form>`;
}
async function mdlAsk(task, text, extra){
  MDL.chat.push({role:"user", task, text}); const ai = {role:"ai", text:"…", live:true}; MDL.chat.push(ai); MDL.busy = true; modelView();
  try { ai.text = await mdlGenerate(mdlMessages(task, text, extra), t => { ai.text = t; const el = document.querySelector("[data-live]"); if (el) el.textContent = t; }); }
  catch (e) { ai.text = "Das Modell konnte nicht antworten: " + (e && e.message || e); }
  ai.live = false; MDL.busy = false; modelView();
}
document.addEventListener("visibilitychange", () => {   // zurück in der App: Bildschirmsperre neu anfordern, hängenden Download melden (#758)
  if (document.visibilityState !== "visible" || !MDL.busy || MDL.cancel) return;
  mdlWake(true);
  if (Date.now() - (MDL.lastTick || 0) > 20000){ MDL.msg = {kind:"warn", html:"Der Download scheint ins Stocken geraten zu sein (die App war im Hintergrund). Mit „Abbrechen“ beenden und danach „Download fortsetzen“ wählen; fertige Dateien bleiben erhalten."}; if (S.view === "model") modelView(); }
});
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {model:modelView});
document.addEventListener("click", async ev => {
  const g = ev.target.closest && ev.target.closest("#modelbtn"); if (g){ ev.preventDefault(); return modelView(); }
  const a = ev.target.closest && ev.target.closest("[data-act]");
  if (a && a.dataset.act === "mdl-back"){ ev.preventDefault(); const k = MDL.back || {view:"connect"}; MDL.back = null; return show(k.view, k.arg); }
  const b = ev.target.closest && ev.target.closest("[data-mdl]"); if (!b) return; ev.preventDefault();
  const k = b.dataset.mdl, l = await mdlList(), m = l.models.find(x => x.id === b.dataset.id);
  if ((k === "download" || k === "download-anyway") && m){
    if (k === "download-anyway" && !confirm("Dieses Gerät hat laut Prüfung vermutlich zu wenig Arbeitsspeicher, um das Modell zu starten. Trotzdem herunterladen?")) return;
    if (m.sizeBytes > 1.5e9 && !confirm(`${mdlSize(m)} herunterladen? Das ist viel Datenvolumen; im WLAN ist es besser. Der Download kommt von huggingface.co, die Modelldatei bleibt im Speicher dieses Browsers.`)) return;
    return mdlDownload(m);
  }
  if ((k === "try" || k === "load") && m){ MDL.force = k === "try"; MDL.crashModel = null; return mdlDownload(m); }
  if (k === "goto-model"){ MDL.back = {view:"connect", arg:null}; S.msg = {kind:"warn", html:MDL.msg.html}; return modelView(); }
  if (k === "delete" && m){ if (confirm("Das Modell von diesem Gerät löschen?")){ MDL.crashModel = null; MDL.msg = null; S.msg = null; mdlDelete(m); } return; }
  if (k === "probe" && m){ MDL.msg = {kind:"info", html:"Probelauf läuft …"}; MDL.busy = true; modelView(); try { const r = await mdlProbe(m); MDL.msg = {kind:"ok", html:`Probelauf: ${mdlRateText(r.tps)}` + (r.tps == null ? " (" + esc(r.tpsWhy || "keine gültige Zeit- und Zählbasis") + ")" : "") + "."}; } catch (e) { MDL.msg = {kind:"err", html:esc("Der Probelauf ist fehlgeschlagen: " + (e && e.message || e))}; } MDL.busy = false; return modelView(); }
  if (k === "cancel"){ if (MDL.abort){ try { MDL.abort.interrupt(); } catch (e) {} return; } MDL.cancel = true; MDL.msg = {kind:"info", html:"Wird abgebrochen …"}; const t = $("mdlproglabel"); if (t) t.textContent = "wird abgebrochen …"; return; }
  if (k === "block-show"){ store.set(MDL_BLOCKSHOW, store.get(MDL_BLOCKSHOW) ? "" : "1"); return modelView(); }
  if (k === "probe-show"){ store.set(MDL_PROBESHOW, store.get(MDL_PROBESHOW) ? "" : "1"); return modelView(); }
  if (k === "probelauf"){ return typeof probelaufView === "function" ? probelaufView() : undefined; }
  if (k === "formulierung"){ return GW_PORTS.views && GW_PORTS.views.formulierung ? GW_PORTS.views.formulierung() : undefined; }
  if (k === "diag"){ try { await navigator.clipboard.writeText(await mdlDiagnose()); b.textContent = "Kopiert"; } catch (e) { b.textContent = "Nicht möglich"; } return; }
  if (k === "stop"){ try { MDL.abort && MDL.abort.interrupt(); } catch (e) {} return; }
  if (k === "copy"){ try { await navigator.clipboard.writeText(MDL.chat[Number(b.dataset.i)].text); b.textContent = "Kopiert"; } catch (e) { b.textContent = "Nicht möglich"; } }
});
document.addEventListener("submit", ev => {
  if (ev.target.id !== "fMdl") return; ev.preventDefault();
  const text = $("mdlText").value.trim(); if (!text || MDL.busy) return; mdlAsk($("mdlTask").value, text, $("mdlExtra").value.trim());
});
