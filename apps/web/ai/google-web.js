/* Google-Anschluss über die Gemini API (#1713, B2 zu #1707): die Verbindung selbst, nicht der Lauf.
   Der Schlüssel liegt nur in diesem Browser (nicht geräteübergreifend, nicht im Repository) und taucht in
   keiner Meldung und keinem Protokoll auf: Fehlertexte werden bereinigt, bevor sie irgendwohin gehen.
   Die Anfrage geht direkt aus dem Browser an Google; CORS erlaubt das (vorbildlich geprüft in Q442:
   `access-control-allow-headers: content-type,x-goog-api-key`, auch für die Modellliste).

   Hinweis, den die App und die Anleitung nennen (Entscheidung Peter, 21.12.2026): Google empfiehlt für den
   Betrieb serverseitige Schlüssel über einen Proxy. Hier trägt der Nutzer seinen eigenen Schlüssel ein, er
   steht nicht im Quelltext; der Browser-Aufruf bleibt trotzdem eine Abweichung von dieser Empfehlung.

   Schnittstelle (feste Namen und Formen – Übersicht A3, Ansichten und Tests bauen dagegen):

   - `gwGoogleCheck(opts)` → `Promise<{ok, state, latency_ms, key_kind, model, model_ok, models, count, message, error_class}>`
     **Kostenlose Prüfung für die Übersicht (Q445):** liest nur `GET /v1beta/models`. Kein Modellaufruf, keine
     Tokens, keine Kosten. `state`: `ok`, `error` oder `missing` (nicht eingerichtet).
   - `gwGoogleModels(opts)` → `Promise<{ok, models, count, message, error_class}>`
     Dieselbe Abfrage ohne Urteil: die Modellliste der Verbindung.
   - `gwGoogleConnect(opts)` → `Promise<{ok, model, text, message, error_class}>`
     Verbindungstest mit einer winzigen Anfrage (kostet Tokens; die kostenlose Prüfung ist `gwGoogleCheck`).
   - `gwGoogleSend(task, opts)` → `Promise<run>`
     Ein Auftrag, ein Lauf: Kontextpaket hinein, feste Antwortform zurück. `task`: `{art, text?, system?,
     parts?, model?, maxTokens?, temperature?}`; `art` aus `GW_GOOGLE_TASKS`. `run`:
     `{id, provider:"google", model, status, text, usage, error_class, message, stop_reason, started_at,
     duration_ms}`. `stop_reason` ist der Grund, warum das Modell aufgehört hat; `MAX_TOKENS` heißt: die
     Antwort ist an der Ausgabegrenze abgeschnitten.
   - `gwGoogleAbort(run)` → `boolean`
     Bricht einen laufenden Auftrag ab (wahr, wenn er noch lief).
   - Fehlerformat, überall dasselbe: `{code:"ai_lauf", status, error_class, message, original}` –
     `error_class` aus `GW_AI.errorClass`, `message` im Klartext mit `Originaltext: …` als Zusatz,
     `original` bereits bereinigt (Schlüssel als `***`).

   Die Anfrage selbst liegt hier; wer den Lauf führt (Schleife, Status, Kosten), entscheidet der Anschluss. */
const GW_GOOGLE_BASE = "https://generativelanguage.googleapis.com/v1beta";
const GW_GOOGLE_KEY = "gw_google_key";
const GW_GOOGLE_TEST_PROMPT = "Antworte mit einem einzigen Wort: bereit.";
const GW_GOOGLE_MAX_TOKENS = 4096;
const GW_GOOGLE_PROVIDER = "google";
/* Der Hinweis des Anbieters, an einer Stelle: App (Zeile der Verbindung) und Anleitung zitieren ihn. */
const GW_GOOGLE_HINWEIS = "Der Schlüssel bleibt in diesem Browser. Google empfiehlt für den Betrieb serverseitige Schlüssel über einen Proxy.";
/* Auftragsarten, die der Anschluss führt: eine Anfrage je Auftrag. Alles andere meldet die Grenze im Klartext,
   bevor eine Anfrage hinausgeht. */
const GW_GOOGLE_TASKS = Object.freeze(["chat", "analyse", "recherche", "kapitel", "figur"]);
const GW_GOOGLE_RUNS = Object.create(null);

/* Ein Weg für alle Dienste (#1868): der KEY_NAME der Verbindung, dann der feste Name, dann alte Kurznamen. */
function gwGoogleKey(){ return typeof gwKiKeyFor === "function" ? gwKiKeyFor("GEMINI_API_KEY", typeof kiKeyNameFor === "function" ? kiKeyNameFor("google") : "") : gwKiKey("GEMINI_API_KEY", GW_GOOGLE_KEY); }
/* Leerer Wert löscht gemeinsam und sperrt den alten Rückfall. */
function gwGoogleKeyWrite(key){ return typeof gwKiKeyForWrite === "function" ? gwKiKeyForWrite("GEMINI_API_KEY", key, typeof kiKeyNameFor === "function" ? kiKeyNameFor("google") : "") : gwKiKeyWrite("GEMINI_API_KEY", key, GW_GOOGLE_KEY); }
/* Der Schlüssel darf nie in einer Meldung stehen, auch wenn der Anbieter ihn zurückspiegelt. */
function gwGoogleRedact(text, key){
  const t = String(text == null ? "" : text), k = String(key || "");
  return k.length >= 8 ? t.split(k).join("***") : t;
}
/* Schlüsselart im Klartext: Google-API-Schlüssel beginnen mit „AIza“, OAuth-Zugangstoken mit „ya29.“. */
function gwGoogleKeyKind(key){
  const k = String(key || "").trim();
  if (!k) return "";
  if (/^AIza[0-9A-Za-z_-]{20,}$/.test(k)) return "API-Schlüssel";
  if (/^ya29\./.test(k) || /^AQ\./.test(k)) return "OAuth-Zugangstoken (kein API-Schlüssel)";
  return "unbekannte Schlüsselart";
}
function gwGoogleModel(model){
  const fallback = typeof GW_AI_DEFAULT_MODELS === "object" && GW_AI_DEFAULT_MODELS ? GW_AI_DEFAULT_MODELS.google : "";
  const name = String(model || fallback || "").trim();
  return name.replace(/^models\//, "");
}
function gwGoogleBody(opts){
  opts = opts || {};
  const contents = Array.isArray(opts.messages) && opts.messages.length ? gwGoogleContents(opts.messages)
    : [{role:"user", parts:Array.isArray(opts.parts) && opts.parts.length ? opts.parts : [{text:String(opts.text || "")}]}];
  const body = {contents};
  const config = {};
  const max = Number(opts.maxTokens);
  config.maxOutputTokens = max > 0 ? Math.floor(max) : GW_GOOGLE_MAX_TOKENS;
  if (opts.temperature !== undefined && Number.isFinite(Number(opts.temperature))) config.temperature = Number(opts.temperature);
  body.generationConfig = config;
  if (opts.system) body.systemInstruction = {parts:[{text:String(opts.system)}]};
  return body;
}
/* Nachrichten der festen Form auf Googles Rollen abbilden: assistant heißt dort „model“. */
function gwGoogleContents(messages){
  return (messages || []).map(m => ({role:m && m.role === "assistant" ? "model" : "user",
    parts:[{text:String((m && m.content) || "")}]}));
}
function gwGoogleUrl(model, method){
  return GW_GOOGLE_BASE + "/models/" + encodeURIComponent(gwGoogleModel(model)) + ":" + method;
}
function gwGoogleHeaders(key){
  return {"content-type":"application/json", "x-goog-api-key":String(key || "")};
}
function gwGoogleOriginal(payload){
  if (!payload) return "";
  if (typeof payload === "string") return payload;
  const err = payload.error;
  if (err && typeof err === "object") return String(err.message || err.status || err.code || "");
  return String(payload.message || "");
}
/* Klartext vorn, Originaltext als Zusatz, Fehlerklasse aus dem gemeinsamen Kern. */
function gwGoogleError(status, payload, opts){
  opts = opts || {};
  const code = Number(status) || 0;
  const original = gwGoogleRedact(gwGoogleOriginal(payload), opts.key).slice(0, 200);
  const said = String(original).toLowerCase();
  let text;
  if (opts.missing) text = "Kein Google-Schlüssel hinterlegt. Trage ihn in Einstellungen › KI ein; er wird nur in diesem Browser gespeichert.";
  else if (code === 401 || code === 403 || /api key not valid|api_key_invalid|permission_denied/.test(said)) text = "Google hat den Schlüssel abgelehnt. Prüfe ihn in Einstellungen › KI.";
  else if (/quota|kontingent/.test(said)) text = "Das Kontingent bei Google ist erschöpft. Prüfe das Abrechnungskonto oder arbeite mit OpenHands.";
  else if (code === 429) text = "Google bremst gerade (zu viele Anfragen). Warte kurz und versuche es erneut.";
  else if (code === 404 || /not found|is not supported/.test(said)) text = "Dieses Modell kennt Google nicht. Wähle ein anderes Modell in Einstellungen › KI.";
  else if (code === 413 || /too large|too long|exceeds the maximum|token count/.test(said)) text = "Die Anfrage ist zu groß für das Modell. Kürze den Text oder nimm ein größeres Modell.";
  else if (/safety|blocked|recitation/.test(said)) text = "Google hat die Antwort aus Sicherheitsgründen angehalten. Formuliere den Auftrag anders.";
  else if (code >= 500) text = "Google ist gerade nicht erreichbar. Versuche es später erneut.";
  else if (opts.aborted) text = "Die Anfrage wurde abgebrochen.";
  else if (opts.network) text = "Keine Verbindung zu Google. Prüfe das Netz.";
  else if (code === 400) text = "Google hat die Anfrage abgelehnt.";
  else text = "Google hat die Anfrage nicht beantwortet.";
  const cls = (opts.missing || /api key not valid|api_key_invalid|invalid api key|permission_denied|unauthenticated/.test(said)) ? "auth"
    : /quota/.test(said) ? "quota" : opts.network ? "unavailable" : GW_AI.errorClass({status:code});
  return Object.assign({code:"ai_lauf", status:code, error_class:cls},
    {message:text + (original ? " Originaltext: " + original : ""), original});
}
/* Antwortteile: nur sichtbarer Text, keine Denkteile. */
function gwGoogleText(payload){
  const cand = payload && Array.isArray(payload.candidates) ? payload.candidates[0] : null;
  const parts = cand && cand.content && Array.isArray(cand.content.parts) ? cand.content.parts : [];
  return parts.filter(p => p && p.thought !== true).map(p => String(p.text || "")).join("");
}
function gwGoogleStop(payload){
  const cand = payload && Array.isArray(payload.candidates) ? payload.candidates[0] : null;
  return String((cand && cand.finishReason) || "");
}
function gwGoogleUsage(payload){
  const u = (payload && payload.usageMetadata) || {};
  const out = {};
  for (const [from, to] of [["promptTokenCount","input_tokens"], ["candidatesTokenCount","output_tokens"],
    ["cachedContentTokenCount","cached_input_tokens"], ["thoughtsTokenCount","reasoning_tokens"]]) {
    const n = Number(u[from]);
    if (Number.isFinite(n) && n >= 0) out[to] = n;
  }
  return out;
}
async function gwGoogleFetchJson(url, key, opts){
  const send = (opts && opts.fetch) || (typeof fetch === "function" ? fetch : null);
  if (!send) throw {code:"ai_lauf", error_class:"unavailable", message:"Dieser Browser kann die Anfrage nicht senden."};
  let res;
  try {
    res = await send(url, {method:"GET", headers:gwGoogleHeaders(key), signal:opts && opts.signal});
  } catch (e) {
    const name = String((e && e.name) || "");
    if (name === "AbortError" || (opts && opts.signal && opts.signal.aborted)) throw gwGoogleError(0, null, {aborted:true, key});
    throw gwGoogleError(0, (e && e.message) || "", {network:true, key});
  }
  const payload = await (typeof res.json === "function" ? res.json().catch(() => null) : null);
  const status = Number(res.status) || (payload ? 200 : 0);
  const ok = res.ok === undefined ? status === 200 : !!res.ok;
  if (!ok) throw gwGoogleError(status, payload, {key});
  return payload;
}
/* Eine Anfrage: Antworttext, Modell, Verbrauch. Fehler kommen als Klartext der Schicht, nie mit Schlüssel. */
async function gwGoogleRequest(opts){
  opts = opts || {};
  const key = String(opts.key || gwGoogleKey() || "").trim();
  if (!key) throw gwGoogleError(401, null, {missing:true});
  const send = opts.fetch || (typeof fetch === "function" ? fetch : null);
  if (!send) throw {code:"ai_lauf", error_class:"unavailable", message:"Dieser Browser kann die Anfrage nicht senden."};
  const model = gwGoogleModel(opts.model);
  if (!model) throw {code:"ai_lauf", error_class:"invalid", message:"Bitte ein Modell wählen."};
  const body = gwGoogleBody(opts);
  let res;
  try {
    res = await send(gwGoogleUrl(model, "generateContent"), {
      method:"POST", headers:gwGoogleHeaders(key), body:JSON.stringify(body), signal:opts.signal});
  } catch (e) {
    const name = String((e && e.name) || "");
    if (name === "AbortError" || (opts.signal && opts.signal.aborted)) throw gwGoogleError(0, null, {aborted:true, key});
    throw gwGoogleError(0, (e && e.message) || "", {network:true, key});
  }
  const payload = await (typeof res.json === "function" ? res.json().catch(() => null) : null);
  const status = Number(res.status) || (payload ? 200 : 0);
  const ok = res.ok === undefined ? status === 200 : !!res.ok;
  if (!ok) throw gwGoogleError(status, payload, {key});
  if (!payload) throw gwGoogleError(status, "Antwort ohne Inhalt", {key});
  const stop = gwGoogleStop(payload);
  if (!gwGoogleText(payload) && stop && stop !== "STOP") throw gwGoogleError(status, {error:{message:stop}}, {key});
  return {ok:true, model:String((payload && payload.modelVersion) || model), text:gwGoogleText(payload),
    stop_reason:stop, usage:gwGoogleUsage(payload)};
}
/* Die Modellliste der Verbindung: nur Lesen, keine Tokens (§ kostenlose Prüfung). */
async function gwGoogleModelList(opts){
  opts = opts || {};
  const key = String(opts.key || gwGoogleKey() || "").trim();
  if (!key) throw gwGoogleError(401, null, {missing:true});
  const url = GW_GOOGLE_BASE + "/models?pageSize=" + (Number(opts.pageSize) > 0 ? Math.floor(Number(opts.pageSize)) : 200);
  const payload = await gwGoogleFetchJson(url, key, opts);
  const items = payload && Array.isArray(payload.models) ? payload.models : [];
  const models = items.map(m => ({id:String((m && m.name) || "").replace(/^models\//, ""),
    name:String((m && m.displayName) || ""), input_tokens:Number((m && m.inputTokenLimit) || 0) || null,
    output_tokens:Number((m && m.outputTokenLimit) || 0) || null,
    methods:(m && Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : []).map(String)}))
    .filter(m => m.id);
  return {models, count:models.length};
}
/* Kostenlose Prüfung für die Übersicht (Q445): Schlüssel lesen, Modellliste lesen, Urteil im Klartext.
   Kein Modellaufruf, keine Tokens. „nicht abfragbar“ wird gesagt, nicht verschwiegen. */
async function gwGoogleCheck(opts){
  opts = opts || {};
  const key = String(opts.key || gwGoogleKey() || "").trim();
  const started = Date.now();
  if (!key) return {ok:false, state:"missing", latency_ms:0, key_kind:"", model:gwGoogleModel(opts.model),
    model_ok:null, models:[], count:0, error_class:"auth",
    message:"Nicht eingerichtet: kein Google-Schlüssel in diesem Browser. " + GW_GOOGLE_HINWEIS};
  try {
    const list = await gwGoogleModelList(Object.assign({}, opts, {key}));
    const latency = Math.max(0, Date.now() - started), model = gwGoogleModel(opts.model);
    const drin = !!model && list.models.some(m => m.id === model);
    const kind = gwGoogleKeyKind(key);
    const saetze = ["Google antwortet in " + latency + " ms.",
      kind === "API-Schlüssel" ? "Der Schlüssel ist ein API-Schlüssel." :
        kind === "OAuth-Zugangstoken (kein API-Schlüssel)" ? "Der Schlüssel ist ein OAuth-Zugangstoken, kein API-Schlüssel." :
        "Die Schlüsselart ist unbekannt (Google-API-Schlüssel beginnen mit „AIza“).",
      model ? (drin ? "Das Modell " + model + " steht in der Liste." :
        "Das Modell " + model + " steht nicht in der Liste (" + list.count + " abfragbar).") :
        "Kein Modell gesetzt; die Liste hat " + list.count + " Einträge.",
      "Abkündigungsdaten nennt die Modellliste nicht – dazu ist nichts abfragbar."];
    return {ok:true, state:"ok", latency_ms:latency, key_kind:kind, model, model_ok:model ? drin : null,
      models:list.models, count:list.count, error_class:"", message:saetze.join(" ")};
  } catch (e) {
    return {ok:false, state:"error", latency_ms:Math.max(0, Date.now() - started), key_kind:gwGoogleKeyKind(key),
      model:gwGoogleModel(opts.model), model_ok:null, models:[], count:0,
      error_class:String((e && e.error_class) || "unknown"),
      message:String((e && e.message) || "Die kostenlose Prüfung ist gescheitert.")};
  }
}
async function gwGoogleModels(opts){
  opts = opts || {};
  const key = String(opts.key || gwGoogleKey() || "").trim();
  if (!key) return {ok:false, models:[], count:0, error_class:"auth",
    message:"Kein Google-Schlüssel hinterlegt. Trage ihn in Einstellungen › KI ein; er wird nur in diesem Browser gespeichert."};
  try {
    const list = await gwGoogleModelList(Object.assign({}, opts, {key}));
    return {ok:true, models:list.models, count:list.count, error_class:"", message:""};
  } catch (e) {
    return {ok:false, models:[], count:0, error_class:String((e && e.error_class) || "unknown"),
      message:String((e && e.message) || "Die Modellliste ist nicht abfragbar.")};
  }
}
function gwGoogleRunId(){
  return "goog-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}
/* Ein Lauf, der schon läuft: der Lauf selbst und das Ende als Zusage. */
function gwGoogleRunStart(task, opts){
  task = task || {}; opts = opts || {};
  const run = {id:gwGoogleRunId(), provider:GW_GOOGLE_PROVIDER, model:"", status:"pending", text:"",
    usage:{}, error_class:"", message:"", stop_reason:"", started_at:Date.now(), duration_ms:0};
  const art = String(task.art || "chat");
  if (GW_GOOGLE_TASKS.indexOf(art) < 0) {
    run.status = "error";
    run.error_class = "capability_missing";
    run.message = "Diese Auftragsart (" + art + ") ist hier nicht angebunden; sie kommt mit dem Ausbau der Verbindungen.";
    run.duration_ms = Date.now() - run.started_at;
    return {run, done:Promise.resolve(run)};
  }
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  if (controller) GW_GOOGLE_RUNS[run.id] = controller;
  const done = (async () => {
    try {
      const out = await gwGoogleRequest({key:opts.key, fetch:opts.fetch, model:task.model || opts.model,
        system:task.system, maxTokens:task.maxTokens, temperature:task.temperature,
        text:task.text, messages:task.messages, parts:task.parts,
        signal:controller ? controller.signal : opts.signal});
      run.model = out.model; run.text = out.text; run.usage = out.usage; run.status = "ok";
      run.stop_reason = out.stop_reason;
    } catch (e) {
      run.status = "error";
      run.error_class = String((e && e.error_class) || "unknown");
      run.message = String((e && e.message) || "Die Anfrage ist gescheitert.");
    }
    run.duration_ms = Date.now() - run.started_at;
    delete GW_GOOGLE_RUNS[run.id];
    return run;
  })();
  return {run, done};
}
/* Ein Auftrag, ein Lauf: Kontextpaket hinein, feste Antwortform zurück. */
async function gwGoogleSend(task, opts){
  const started = gwGoogleRunStart(task, opts);
  await started.done;
  return started.run;
}
/* Bricht einen Lauf ab; wahr, wenn er noch lief. */
function gwGoogleAbort(run){
  const controller = run && GW_GOOGLE_RUNS[run.id];
  if (!controller) return false;
  controller.abort();
  return true;
}
/* Verbindungstest mit einer winzigen Anfrage. Liefert ok oder einen Klartext, nie den Schlüssel.
   Kostenlos prüfen ist `gwGoogleCheck`; dieser Test kostet ein paar Tokens. */
async function gwGoogleTest(opts){
  opts = opts || {};
  try {
    const out = await gwGoogleRequest(Object.assign({}, opts, {maxTokens:Math.min(Number(opts.maxTokens) || 16, 64),
      text:String(opts.prompt || GW_GOOGLE_TEST_PROMPT)}));
    return {ok:true, model:out.model, text:out.text, usage:out.usage};
  } catch (e) {
    return {ok:false, error_class:String((e && e.error_class) || "unknown"),
      message:String((e && e.message) || "Der Verbindungstest ist gescheitert.")};
  }
}
async function gwGoogleConnect(opts){
  return gwGoogleTest(opts);
}

/* ---------- Ausführer im Rahmen (#1264) ----------
   Dieselben Zusagen wie beim Anthropic-Anschluss, genauso knapp und ehrlich: keine Fortschrittsanzeige
   (eine Anfrage, kein Einheitenzähler), Abbrechen geht, Kosten kommen mit der Kostenzeile (Preise fehlen
   hier), kein Schreibzugriff aufs Repository, kein Live-Text, keine langen Läufe. Ohne Schlüssel startet
   hier nichts; dann bleibt OpenHands der Weg. */
const GW_GOOGLE_RUN_LIMIT = 20;
const GW_GOOGLE_LAST = Object.create(null);
function gwGoogleRemember(run){
  if (!run || !run.id) return;
  GW_GOOGLE_LAST[run.id] = run;
  const ids = Object.keys(GW_GOOGLE_LAST);
  while (ids.length > GW_GOOGLE_RUN_LIMIT) delete GW_GOOGLE_LAST[ids.shift()];
}
function gwGoogleExecutor(){
  const plainError = (error_class, message) => ({code:"ai_lauf", error_class, message});
  return {
    name: GW_GOOGLE_PROVIDER,
    capabilities: () => ({progress:false, cancel:true, cost:false, summary:false,
      repoWrite:false, streaming:false, longRuns:false}),
    needs: () => ["googleKey"],
    satisfies: need => need === "googleKey" ? !!String(gwGoogleKey() || "").trim() : false,
    async start(prompt, opts){
      opts = opts || {};
      const text = String(prompt || "").trim();
      if (!text) throw plainError("invalid", "Bitte den Auftrag eintragen.");
      if (!String(opts.key || gwGoogleKey() || "").trim()) throw gwGoogleError(401, null, {missing:true});
      const art = String(opts.art || "chat");
      if (GW_GOOGLE_TASKS.indexOf(art) < 0) {
        throw plainError("capability_missing",
          "Diese Auftragsart (" + art + ") kann der direkte Google-Anschluss nicht; nimm OpenHands.");
      }
      const started = gwGoogleRunStart({art, text, system:opts.system, model:opts.model,
        maxTokens:opts.maxTokens, temperature:opts.temperature, messages:opts.messages, parts:opts.parts}, opts);
      gwGoogleRemember(started.run);
      started.done.then(run => gwGoogleRemember(run), () => {});
      return started.run.id;
    },
    async status(id){
      const run = GW_GOOGLE_LAST[String(id || "")];
      if (!run) return {state:"none", text:"Kein Lauf gestartet.", progress:null, elapsed:0, url:""};
      const state = run.status === "pending" ? "running" : run.status === "ok" ? "done" : "err";
      const text = run.status === "pending" ? "Google arbeitet."
        : run.status === "ok" ? "Antwort ist da." : (run.message || "Der Lauf ist gescheitert.");
      return {state, text, progress:null, elapsed:Math.max(0, Date.now() - run.started_at), url:""};
    },
    async result(id){
      const run = GW_GOOGLE_LAST[String(id || "")];
      if (!run) return {text:"", summary:null, messages:[]};
      return {text:run.text || "", summary:null, messages:[], usage:run.usage || {},
        model:run.model || "", error_class:run.error_class || "", stop_reason:run.stop_reason || ""};
    },
    async cancel(id){
      const run = GW_GOOGLE_LAST[String(id || "")];
      if (!run || !gwGoogleAbort(run)) return {stopped:false, text:"Dieser Lauf läuft nicht mehr."};
      return {stopped:true, text:"Lauf abgebrochen. Die Antwort kommt nicht mehr."};
    }
  };
}
if (typeof GW_EXECUTORS === "object" && GW_EXECUTORS && typeof GW_EXECUTORS.register === "function")
  GW_EXECUTORS.register(GW_GOOGLE_PROVIDER, gwGoogleExecutor);
