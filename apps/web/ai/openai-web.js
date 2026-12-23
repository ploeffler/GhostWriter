/* OpenAI-Anschluss über die Responses API (#1712, B1): die Verbindung selbst, nicht der Lauf.
   Der Schlüssel liegt nur in diesem Browser (nicht geräteübergreifend, nicht im Repository) und taucht in
   keiner Meldung und keinem Protokoll auf: Fehlertexte werden bereinigt, bevor sie irgendwohin gehen.
   Die Anfrage geht direkt aus dem Browser an OpenAI; CORS erlaubt das samt `Authorization` (Q442, geprüft
   am 21.12.2026), ein Proxy ist nicht nötig.

   Was hier bewusst gilt (Befund Q442):
   - Fähigkeiten nennt der Anbieter nicht: `GET /v1/models` liefert nur Namen. Einzige Fähigkeitsquelle
     bleibt `GW_AI_DEFAULT_MODELS`; was dort nicht steht, gilt als „nicht geprüft“.
   - Werkzeuge kommen nur mit, wenn der KI-Verbindung Connectoren zugewiesen sind (#1716, Q476). Sie stehen
     als `mcp`-Werkzeug in der Anfrage; Erlaubnisliste, Hauptschalter, Tageslimit und Rückfall ohne Werkzeuge
     kommen aus `ai/connectoren-aufruf-web.js`. Ohne Connectoren bleibt `tools_off: true` stehen.
   - Die feste Antwortform geht über `text.format` (json_schema), wenn der Auftrag ein Schema mitbringt.

   Schnittstelle (feste Namen und Formen, Ansichten und Tests bauen dagegen):

   - `gwOpenaiConnect(opts)` → `Promise<{ok, model, text, message, error_class}>`, Verbindungstest.
   - `gwOpenaiSend(task, opts)` → `Promise<run>`; `task`: `{art, text?, system?, messages?, model?, maxTokens?, schema?}`,
     `art` aus `GW_OPENAI_TASKS`; `opts` wie bei `connect` (plus `signal`, `verbindung?`, `jetzt?`, `timeout_ms?`).
     `run`: `{id, provider:"openai", model, status, text, usage, error_class, message, stop_reason, tools_off,
     started_at, duration_ms, json, protokoll, ohne_werkzeuge, werkzeug_grund, hinweis, server}`.
     `protokoll` trägt `{zeit, connector, werkzeug, ok, grund}`, nie ein Token.
   - `gwOpenaiAbort(run)` → `boolean`.
   - `gwOpenaiCheck(opts)` → kostenlose Prüfung für die Übersicht (#1710): liest nur Schlüsselart und
     Modellliste, macht keinen Modellaufruf und sagt das im Klartext. Nie mit Schlüssel.
   - `gwOpenaiExecutor()` → Ausführer im Rahmen (#1264), angemeldet als `openai`. */
const GW_OPENAI_URL = "https://api.openai.com/v1/responses";
const GW_OPENAI_MODELS_URL = "https://api.openai.com/v1/models";
/* Der Schlüssel liegt dort, wo die Liste der Verbindungen ihn ablegt (#1709 A2): im Gerätespeicher unter
   dem KEY_NAME der Verbindung. Das frühere eigene Feld bleibt als Rückfall lesbar, damit ein schon
   eingetragener Schlüssel nicht verloren geht; geschrieben wird nur an der gemeinsamen Stelle. */
const GW_OPENAI_KEY = "gw_openai_key";
const GW_OPENAI_KEY_NAME = "OPENAI_API_KEY";
const GW_OPENAI_KEYS = "gw.ki.keys";
const GW_OPENAI_TEST_PROMPT = "Antworte mit einem einzigen Wort: bereit.";
const GW_OPENAI_MAX_TOKENS = 4096;
const GW_OPENAI_PROVIDER = "openai";
const GW_OPENAI_TASKS = Object.freeze(["chat", "analyse", "recherche", "kapitel", "figur"]);
const GW_OPENAI_RUNS = Object.create(null);
/* Dieselben Auftragsarten wie bei Claude (#1584): je Art ein Systemtext. Die Sätze sind Vorgaben an die
   Antwort, nicht an den Anbieter, deshalb stehen sie hier noch einmal und nicht in einem gemeinsamen Modul. */
const GW_OPENAI_SYSTEM = Object.freeze({
  chat: "Du hilfst beim Schreiben eines Buchs. Antworte knapp und auf Deutsch. Erfinde keine Stellen aus dem Buch und keine Tatsachen; was du nicht weißt, sagst du.",
  recherche: "Du recherchierst Fakten für ein Buch. Nenne zu jeder Aussage eine Quelle, wenn du eine kennst; ohne Quelle sagst du es ausdrücklich. Erfinde keine Titel, Zahlen oder Zitate.",
  analyse: "Du prüfst einen Buchabschnitt. Nenne konkrete Stellen mit kurzem Zitat und was daran auffällt: Wiederholungen, Sprünge, unklare Bezüge, Tempowechsel. Keine Note, keine Nacherzählung des Inhalts.",
  kapitel: "Du überarbeitest ein Kapitel eines Buchs. Gib ausschließlich den überarbeiteten Text zurück – ohne Vorrede, ohne Nachwort, ohne Anführungszeichen um den ganzen Text, ohne Liste deiner Änderungen. Inhalt, Handlung, Figuren, Perspektive und Zeit bleiben; du glättest Sprache, Rhythmus und Übergänge. Erfinde nichts hinzu und lasse nichts weg.",
  figur: "Du bist eine Figur aus einem Buch und antwortest in ihrer Stimme, in der ersten Person und auf Deutsch. Du weißt nur, was diese Figur weiß, und erfindest keine Ereignisse, die im Buch nicht stehen. Bleib knapp; wenn etwas außerhalb ihres Wissens liegt, sagt die Figur das."
});

function gwOpenaiKeystore(){
  try {
    const raw = (typeof store !== "undefined" && store && store.get(GW_OPENAI_KEYS)) || "{}";
    const map = JSON.parse(raw);
    return map && typeof map === "object" ? map : {};
  } catch (e) { return {}; }
}
/* Ein Weg für alle Dienste (#1868): der KEY_NAME der Verbindung, dann der feste Name, dann alte Kurznamen. */
function gwOpenaiKey(){ return typeof gwKiKeyFor === "function" ? gwKiKeyFor(GW_OPENAI_KEY_NAME, typeof kiKeyNameFor === "function" ? kiKeyNameFor("openai") : "") : gwKiKey(GW_OPENAI_KEY_NAME, GW_OPENAI_KEY); }
/* Leerer Wert löscht gemeinsam und sperrt den alten Rückfall. */
function gwOpenaiKeyWrite(key){ return typeof gwKiKeyForWrite === "function" ? gwKiKeyForWrite(GW_OPENAI_KEY_NAME, key, typeof kiKeyNameFor === "function" ? kiKeyNameFor("openai") : "") : gwKiKeyWrite(GW_OPENAI_KEY_NAME, key, GW_OPENAI_KEY); }
function gwOpenaiRedact(text, key){
  const t = String(text == null ? "" : text), k = String(key || "");
  return k.length >= 8 ? t.split(k).join("***") : t;
}
/* Schlüsselart im Klartext (#1710): OpenAI-Schlüssel und Sitzungs-Token sehen verschieden aus, und ein
   Sitzungs-Token taugt hier nicht. Erkannt wird nur die Form, nie der Wert. */
function gwOpenaiKeyKind(key){
  const k = String(key || "").trim();
  if (!k) return "kein Schlüssel";
  if (k.startsWith("sk-admin-")) return "Admin-Schlüssel";
  if (k.startsWith("sk-proj-")) return "Projekt-Schlüssel";
  if (k.startsWith("sk-svcacct-")) return "Dienstkonto-Schlüssel";
  if (k.startsWith("sk-")) return "API-Schlüssel";
  if (k.startsWith("sess-")) return "Sitzungs-Token (kein API-Schlüssel)";
  return "unbekannte Form";
}
function gwOpenaiDefaultModel(){
  return typeof GW_AI_DEFAULT_MODELS === "object" && GW_AI_DEFAULT_MODELS ? String(GW_AI_DEFAULT_MODELS.openai || "") : "";
}
function gwOpenaiBody(opts){
  opts = opts || {};
  const messages = Array.isArray(opts.messages) && opts.messages.length ? opts.messages : null;
  const body = {
    model: String(opts.model || gwOpenaiDefaultModel() || ""),
    input: messages || String(opts.prompt || ""),
    max_output_tokens: Number(opts.maxTokens) > 0 ? Math.floor(Number(opts.maxTokens)) : GW_OPENAI_MAX_TOKENS
  };
  if (opts.system) body.instructions = String(opts.system);
  if (opts.temperature !== undefined) body.temperature = Number(opts.temperature);
  /* Connectoren (#1716, Q476): `tools` kommen fertig aus connectoren-aufruf-web.js. */
  if (opts.mcp && opts.mcp.body && typeof opts.mcp.body === "object") Object.assign(body, opts.mcp.body);
  /* Feste Antwortform: das Modell antwortet dann in genau diesem Schema. */
  if (opts.schema && typeof opts.schema === "object")
    body.text = {format:{type:"json_schema", name:String(opts.schemaName || "antwort"), schema:opts.schema, strict:true}};
  return body;
}
function gwOpenaiOriginal(payload){
  if (!payload) return "";
  if (typeof payload === "string") return payload;
  const err = payload.error;
  if (err && typeof err === "object") return String(err.message || err.code || err.type || "");
  return String(payload.message || "");
}
/* Klartext vorn, Originaltext als Zusatz, Fehlerklasse aus dem gemeinsamen Kern. */
function gwOpenaiError(status, payload, opts){
  opts = opts || {};
  const code = Number(status) || 0;
  let original = gwOpenaiRedact(gwOpenaiOriginal(payload), opts.key).slice(0, 200);
  /* Auch ein Connector-Token darf in keiner Meldung stehen (#1716). */
  if (typeof opts.redact === "function") original = String(opts.redact(original)).slice(0, 200);
  const said = String(original).toLowerCase();
  let text;
  if (opts.missing) text = "Kein OpenAI-Schlüssel hinterlegt. Trage ihn in Einstellungen › KI ein; er wird nur in diesem Browser gespeichert.";
  else if (opts.bad_kind) text = "Das ist ein Sitzungs-Token, kein API-Schlüssel. Lege in OpenAI einen API-Schlüssel an und trage den ein.";
  else if (code === 401 || code === 403) text = "OpenAI hat den Schlüssel abgelehnt. Prüfe ihn in Einstellungen › KI.";
  else if (code === 402 || /insufficient_quota|quota|billing|guthaben/.test(said)) text = "Das Guthaben bei OpenAI reicht nicht. Lade es auf oder arbeite mit OpenHands.";
  else if (code === 429) text = "OpenAI bremst gerade (zu viele Anfragen). Warte kurz und versuche es erneut.";
  else if (code === 413 || /context_length|too large|too long|maximum context/.test(said)) text = "Die Anfrage ist zu groß für das Modell. Kürze den Text oder nimm ein größeres Modell.";
  else if (code >= 500) text = "OpenAI ist gerade nicht erreichbar. Versuche es später erneut.";
  else if (opts.timeout) text = "OpenAI hat nicht rechtzeitig geantwortet (Zeitüberschreitung).";
  else if (opts.aborted) text = "Die Anfrage wurde abgebrochen.";
  else if (opts.network) text = "Keine Verbindung zu OpenAI. Prüfe das Netz.";
  else text = "OpenAI hat die Anfrage abgelehnt.";
  const cls = opts.missing || opts.bad_kind ? "auth" : (opts.network || opts.timeout) ? "unavailable" : GW_AI.errorClass({status:code});
  const fehler = Object.assign({code:"ai_lauf", status:code, error_class:cls},
    {message:text + (original ? " Originaltext: " + original : ""), original});
  if (opts.timeout) fehler.timeout = true;
  return fehler;
}
/* Antworttext aus der Responses-API: Nachrichtenblöcke mit `output_text`, sonst das Feld `output_text`. */
function gwOpenaiText(payload){
  const out = [];
  const items = payload && Array.isArray(payload.output) ? payload.output : [];
  for (const item of items) {
    if (!item || item.type !== "message" || !Array.isArray(item.content)) continue;
    for (const part of item.content) if (part && (part.type === "output_text" || part.type === "text")) out.push(String(part.text || ""));
  }
  if (!out.length && payload && typeof payload.output_text === "string") out.push(payload.output_text);
  return out.join("");
}
function gwOpenaiUsage(payload){
  const u = (payload && payload.usage) || {};
  const out = {};
  const pairs = [["input_tokens","input_tokens"], ["output_tokens","output_tokens"],
    ["total_tokens","total_tokens"]];
  for (const [from, to] of pairs) {
    const n = Number(u[from]);
    if (Number.isFinite(n) && n >= 0) out[to] = n;
  }
  const cached = Number((u.input_tokens_details || {}).cached_tokens);
  if (Number.isFinite(cached) && cached >= 0) out.cached_input_tokens = cached;
  const reasoning = Number((u.output_tokens_details || {}).reasoning_tokens);
  if (Number.isFinite(reasoning) && reasoning >= 0) out.reasoning_tokens = reasoning;
  return out;
}
/* Warum das Modell aufgehört hat: `max_tokens` heißt, die Antwort ist an der Ausgabegrenze abgeschnitten. */
function gwOpenaiStopReason(payload){
  const reason = String(((payload || {}).incomplete_details || {}).reason || "");
  if (!reason && (payload || {}).status === "completed") return "completed";
  return reason === "max_output_tokens" ? "max_tokens" : reason;
}
async function gwOpenaiRequest(opts){
  opts = opts || {};
  const key = String(opts.key || gwOpenaiKey() || "").trim();
  if (!key) throw gwOpenaiError(401, null, {missing:true});
  const send = opts.fetch || (typeof fetch === "function" ? fetch : null);
  if (!send) throw {code:"ai_lauf", error_class:"unavailable", message:"Dieser Browser kann die Anfrage nicht senden."};
  const body = gwOpenaiBody(opts);
  if (!body.model) throw {code:"ai_lauf", error_class:"invalid", message:"Bitte ein Modell wählen."};
  const headers = {"content-type":"application/json", "authorization":"Bearer " + key};
  if (opts.mcp && opts.mcp.headers && typeof opts.mcp.headers === "object") Object.assign(headers, opts.mcp.headers);
  let res;
  try {
    res = await send(GW_OPENAI_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: opts.signal
    });
  } catch (e) {
    const name = String((e && e.name) || "");
    if (name === "AbortError" || (opts.signal && opts.signal.aborted)) {
      if (typeof opts.zeitAbgelaufen === "function" && opts.zeitAbgelaufen())
        throw gwOpenaiError(0, null, {timeout:true, key, redact:opts.redact});
      throw gwOpenaiError(0, null, {aborted:true, key, redact:opts.redact});
    }
    throw gwOpenaiError(0, (e && e.message) || "", {network:true, key, redact:opts.redact});
  }
  const payload = await (typeof res.json === "function" ? res.json().catch(() => null) : null);
  const status = Number(res.status) || (payload ? 200 : 0);
  const ok = res.ok === undefined ? status === 200 : !!res.ok;
  if (!ok) throw gwOpenaiError(status, payload, {key, redact:opts.redact});
  if (!payload) throw gwOpenaiError(status, "Antwort ohne Inhalt", {key, redact:opts.redact});
  const mitWerkzeugen = !!(opts.mcp && opts.mcp.body && Array.isArray(opts.mcp.body.tools) && opts.mcp.body.tools.length);
  return {ok:true, id:String(payload.id || ""), model:String(payload.model || body.model), text:gwOpenaiText(payload),
    output:Array.isArray(payload.output) ? payload.output : [],
    stop_reason:gwOpenaiStopReason(payload), usage:gwOpenaiUsage(payload), tools_off:!mitWerkzeugen};
}
async function gwOpenaiConnect(opts){
  return gwOpenaiTest(opts);
}
function gwOpenaiRunId(){
  return "oai-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}
/* Connectoren (#1716, Q476): die Werkzeugfelder kommen aus dem gemeinsamen Modul. Ohne Verbindung oder ohne
   geladenes Modul bleibt der Lauf unverändert. */
function gwOpenaiMcpBauen(opts){
  if (typeof buildMcpTools !== "function" || !opts || !opts.verbindung) return null;
  try {
    return buildMcpTools("openai", {verbindung:opts.verbindung,
      jetzt:opts.jetzt, connectoren:opts.connectoren, kosten:opts.connectorKosten}) || null;
  } catch (e){
    return {tools:{body:{}, headers:{}, server:[], pruef:{}}, protokoll:[], release:() => false,
      leer:true, redact:text => String(text == null ? "" : text)};
  }
}
/* Ein eigenes Zeitfenster je Versuch: der Nutzer bricht über den Lauf ab, die Zeit über den Versuch. */
function gwOpenaiZeitfenster(controller, ms){
  const inner = typeof AbortController === "function" ? new AbortController() : null;
  let abgelaufen = false, timer = null;
  const onAbort = () => { try { if (inner) inner.abort(); } catch (e) {} };
  if (inner && controller && controller.signal && typeof controller.signal.addEventListener === "function")
    controller.signal.addEventListener("abort", onAbort);
  if (inner && Number(ms) > 0)
    timer = setTimeout(() => { abgelaufen = true; try { inner.abort(); } catch (e) {} }, Math.floor(Number(ms)));
  return {
    signal: inner ? inner.signal : (controller ? controller.signal : undefined),
    zeitAbgelaufen: () => abgelaufen,
    stop(){
      if (timer) clearTimeout(timer);
      if (inner && controller && controller.signal && typeof controller.signal.removeEventListener === "function")
        controller.signal.removeEventListener("abort", onAbort);
    }
  };
}
async function gwOpenaiMcpVersuch(task, opts, mcp, controller, ms, schema){
  const zeit = gwOpenaiZeitfenster(controller, ms);
  try {
    return await gwOpenaiRequest({key:opts.key, fetch:opts.fetch, model:task.model || opts.model,
      system:task.system, maxTokens:task.maxTokens, prompt:task.text, messages:task.messages,
      schema, temperature:task.temperature,
      mcp:mcp && !mcp.leer ? mcp.tools : null,
      redact:mcp && typeof mcp.redact === "function" ? mcp.redact : null,
      signal:zeit.signal, zeitAbgelaufen:zeit.zeitAbgelaufen});
  } finally { zeit.stop(); }
}
function gwOpenaiRueckfallGrund(e){
  if (!e) return "Fehler";
  if (e.werkzeug_grund) return String(e.werkzeug_grund);
  const msg = String(e.message || "");
  if (e.timeout || /Zeitüberschreitung/i.test(msg)) return "Zeitüberschreitung";
  if (e.code === "ai_budget" || /Limit|Budget/i.test(msg)) return "Limit erschöpft";
  if (/nicht erlaubt|nicht zugewiesen/i.test(msg)) return "Werkzeug nicht erlaubt";
  if (/Form|Schema|JSON/i.test(msg)) return "Form verletzt";
  return "Fehler";
}
/* Werkzeugaufrufe aus der Antwort: `mcp_call`-Einträge. Ausgaben selbst werden nicht übernommen. */
function gwOpenaiMcpAufrufe(payload){
  const items = payload && Array.isArray(payload.output) ? payload.output : [];
  const aufrufe = [];
  for (const item of items){
    if (!item || item.type !== "mcp_call") continue;
    const fehler = !!(item.error && (item.error.message || item.error.type || item.error.code));
    const status = String(item.status || "");
    aufrufe.push({connector:String(item.server_label || ""), werkzeug:String(item.name || ""),
      ok:!fehler && status !== "failed" && status !== "incomplete",
      grund:fehler ? "Werkzeug meldet Fehler" : status === "incomplete" ? "unvollständig" : "ausgeführt"});
  }
  return aufrufe;
}
/* Rückfall ohne Werkzeuge: Grund ins Protokoll, Reserven frei, dieselbe Anfrage noch einmal ohne `tools`. */
async function gwOpenaiMcpRueckfall(task, opts, mcp, controller, run, grund, schema){
  if (controller && controller.signal && controller.signal.aborted)
    throw gwOpenaiError(0, null, {aborted:true, key:opts.key,
      redact:mcp && typeof mcp.redact === "function" ? mcp.redact : null});
  const fb = typeof fallbackOhneWerkzeuge === "function"
    ? fallbackOhneWerkzeuge(run, {mcp, grund})
    : {grund};
  if (typeof fallbackOhneWerkzeuge !== "function" && mcp && typeof mcp.release === "function") mcp.release(false);
  const g = String(fb.grund || grund || "Fehler");
  run.ohne_werkzeuge = true;
  run.werkzeug_grund = g;
  run.tools_off = true;
  run.hinweis = "Ohne Werkzeuge geantwortet: " + g + ". Der Lauf hat die Connectoren nicht genutzt.";
  const out = await gwOpenaiMcpVersuch(task, opts, null, controller, 0, schema);
  if (schema && typeof mcpFormVerwerten === "function"){
    const form = mcpFormVerwerten(out, {schema});
    if (!form.ok) throw {code:"ai_lauf", error_class:"invalid",
      message:(form.message || "Die Antwort entspricht nicht der festen Form.") + " Auch ohne Werkzeuge kam keine gültige Antwort."};
    out.json = form.json;
  }
  return out;
}
/* Ein Lauf, der schon läuft: der Lauf selbst und das Ende als Zusage. */
function gwOpenaiRunStart(task, opts){
  task = task || {}; opts = opts || {};
  const run = {id:gwOpenaiRunId(), provider:GW_OPENAI_PROVIDER, model:"", status:"pending", text:"",
    usage:{}, error_class:"", message:"", stop_reason:"", tools_off:true, started_at:Date.now(), duration_ms:0,
    json:null, protokoll:[], ohne_werkzeuge:false, werkzeug_grund:"", hinweis:"", server:[]};
  const art = String(task.art || "chat");
  if (GW_OPENAI_TASKS.indexOf(art) < 0) {
    run.status = "error";
    run.error_class = "capability_missing";
    run.message = "Diese Auftragsart (" + art + ") führt der direkte OpenAI-Anschluss nicht; nimm OpenHands.";
    run.duration_ms = Date.now() - run.started_at;
    return {run, done:Promise.resolve(run)};
  }
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  if (controller) GW_OPENAI_RUNS[run.id] = controller;
  const done = (async () => {
    const mcp = gwOpenaiMcpBauen(opts);
    const aktiv = !!(mcp && !mcp.leer);
    if (mcp && Array.isArray(mcp.protokoll)) run.protokoll = mcp.protokoll;
    if (aktiv){ run.server = mcp.tools.server.slice(); run.tools_off = false; }
    /* Zugewiesen, aber keiner bereit (aus, Limit, Token): der Lauf geht ohne Werkzeuge, und der Grund
       steht am Lauf – der Rückfall ist nicht nur ein Fehlerfall. */
    if (mcp && !aktiv && run.protokoll.some(z => z.ok === false)){
      const abgelehnt = run.protokoll.find(z => z.ok === false);
      run.ohne_werkzeuge = true;
      run.werkzeug_grund = String(abgelehnt.grund || "");
      run.hinweis = "Ohne Werkzeuge geantwortet: " + run.werkzeug_grund + ".";
    }
    const schema = task.schema || opts.schema || null;
    const mitSystem = Object.assign({}, task, {system:task.system || GW_OPENAI_SYSTEM[art] || GW_OPENAI_SYSTEM.chat});
    const ms = Number(opts.timeout_ms) > 0 ? Number(opts.timeout_ms)
      : (typeof GW_MCP_ZEIT_MS === "number" ? GW_MCP_ZEIT_MS : 120000);
    try {
      let out = await gwOpenaiMcpVersuch(mitSystem, opts, aktiv ? mcp : null, controller, aktiv ? ms : 0, schema);
      if (aktiv){
        const aufrufe = gwOpenaiMcpAufrufe(out);
        const pruef = typeof mcpAufrufePruefen === "function" ? mcpAufrufePruefen(aufrufe, mcp.tools) : {ok:true, grund:"", text:""};
        if (typeof mcpAntwortProtokoll === "function") mcpAntwortProtokoll(run.protokoll, null, aufrufe);
        if (!pruef.ok) throw {code:"ai_lauf", error_class:"invalid", message:pruef.text, werkzeug_grund:pruef.grund};
        if (typeof mcp.release === "function") mcp.release(aufrufe.length > 0);
      }
      if (schema && typeof mcpFormVerwerten === "function"){
        const form = mcpFormVerwerten(out, {schema});
        if (!form.ok) throw {code:"ai_lauf", error_class:"invalid", message:form.message, werkzeug_grund:form.grund};
        out.json = form.json;
      }
      run.model = out.model; run.text = out.text; run.usage = out.usage; run.status = "ok";
      run.stop_reason = out.stop_reason; run.json = out.json || null; run.tools_off = out.tools_off === true;
    } catch (e) {
      const abgebrochen = !!(controller && controller.signal && controller.signal.aborted);
      if (aktiv && !abgebrochen){
        try {
          const out = await gwOpenaiMcpRueckfall(mitSystem, opts, mcp, controller, run,
            gwOpenaiRueckfallGrund(e), schema);
          run.model = out.model; run.text = out.text; run.usage = out.usage; run.status = "ok";
          run.stop_reason = out.stop_reason; run.json = out.json || null;
        } catch (e2) {
          run.status = "error";
          run.error_class = String((e2 && e2.error_class) || "unknown");
          run.message = String((e2 && e2.message) || "Die Anfrage ist gescheitert.");
        }
      } else {
        run.status = "error";
        run.error_class = String((e && e.error_class) || "unknown");
        run.message = String((e && e.message) || "Die Anfrage ist gescheitert.");
      }
    }
    run.duration_ms = Date.now() - run.started_at;
    delete GW_OPENAI_RUNS[run.id];
    return run;
  })();
  return {run, done};
}
async function gwOpenaiSend(task, opts){
  const started = gwOpenaiRunStart(task, opts);
  await started.done;
  return started.run;
}
function gwOpenaiAbort(run){
  const controller = run && GW_OPENAI_RUNS[run.id];
  if (!controller) return false;
  controller.abort();
  return true;
}
/* Verbindungstest: eine winzige Anfrage. Liefert ok oder einen Klartext, nie den Schlüssel. */
async function gwOpenaiTest(opts){
  opts = opts || {};
  try {
    const out = await gwOpenaiRequest(Object.assign({}, opts, {maxTokens:Math.min(Number(opts.maxTokens) || 16, 64),
      messages:null, prompt:String(opts.prompt || GW_OPENAI_TEST_PROMPT)}));
    return {ok:true, model:out.model, text:out.text, usage:out.usage};
  } catch (e) {
    return {ok:false, error_class:String((e && e.error_class) || "unknown"),
      message:String((e && e.message) || "Der Verbindungstest ist gescheitert.")};
  }
}
function gwOpenaiListModels(opts){
  opts = opts || {};
  const key = String(opts.key || gwOpenaiKey() || "").trim();
  const send = opts.fetch || (typeof fetch === "function" ? fetch : null);
  if (!send) return Promise.reject({code:"ai_lauf", error_class:"unavailable", message:"Dieser Browser kann die Anfrage nicht senden."});
  return send(GW_OPENAI_MODELS_URL, {method:"GET", headers:{authorization:"Bearer " + key}, signal:opts.signal})
    .then(async res => {
      const payload = await (typeof res.json === "function" ? res.json().catch(() => null) : null);
      const status = Number(res.status) || (payload ? 200 : 0);
      const ok = res.ok === undefined ? status === 200 : !!res.ok;
      if (!ok) throw gwOpenaiError(status, payload, {key});
      const data = payload && Array.isArray(payload.data) ? payload.data : [];
      return data.map(m => ({id:String((m && m.id) || ""), created:Number((m && m.created) || 0),
        owned_by:String((m && m.owned_by) || ""), shutdown_date:String((m && m.shutdown_date) || "")}))
        .filter(m => m.id);
    });
}
/* Kostenlose Prüfung für die Übersicht (#1710): liest Schlüsselart und Modellliste, kein Modellaufruf,
   keine Kosten. Ehrlich heißt hier: was die Liste nicht sagt, wird als „nicht geprüft“ benannt. */
async function gwOpenaiCheck(opts){
  opts = opts || {};
  const started = Date.now();
  const key = String(opts.key || gwOpenaiKey() || "").trim();
  const model = String(opts.model || gwOpenaiDefaultModel() || "");
  const kind = gwOpenaiKeyKind(key);
  const base = {provider:GW_OPENAI_PROVIDER, kind, model, models:[], elapsed_ms:0, free:true};
  if (!key)
    return Object.assign(base, {ok:false, state:"missing", error_class:"auth",
      message:"Kein OpenAI-Schlüssel hinterlegt. Die Prüfung macht keinen Modellaufruf und kostet nichts."});
  if (kind === "Sitzungs-Token (kein API-Schlüssel)")
    return Object.assign(base, {ok:false, state:"error", error_class:"auth",
      message:"Das ist ein Sitzungs-Token, kein API-Schlüssel. Die Prüfung macht keinen Modellaufruf und kostet nichts."});
  try {
    const models = await gwOpenaiListModels({key, fetch:opts.fetch, signal:opts.signal});
    const ids = models.map(m => m.id);
    const known = models.find(m => m.id === model) || null;
    const parts = ["Die Prüfung liest nur Schlüssel und Modellliste; sie macht keinen Modellaufruf und kostet nichts."];
    parts.push(kind + " erkannt, " + ids.length + " Modell(e) in der Liste.");
    if (!model) parts.push("Es ist kein Modell gesetzt; GW_AI_DEFAULT_MODELS bleibt die Quelle.");
    else if (known) parts.push("Das gesetzte Modell " + model + " steht in der Liste." +
      (known.shutdown_date ? " Abkündigung: " + known.shutdown_date + "." : ""));
    else parts.push("Das gesetzte Modell " + model + " steht nicht in der Liste; prüfe den Namen.");
    parts.push("Was dieses Modell kann, sagt die Liste nicht; Fähigkeiten stehen nur in GW_AI_DEFAULT_MODELS und gelten hier als nicht geprüft.");
    return Object.assign(base, {ok:!!(model && known), state:model && known ? "ok" : "warn", models:ids,
      shutdown_date:known ? known.shutdown_date : "", elapsed_ms:Date.now() - started, message:parts.join(" ")});
  } catch (e) {
    return Object.assign(base, {ok:false, state:"error", error_class:String((e && e.error_class) || "unknown"),
      elapsed_ms:Date.now() - started,
      message:String((e && e.message) || "Die Prüfung ist gescheitert.") + " Kein Modellaufruf, keine Kosten."});
  }
}

/* ---------- Ausführer im Rahmen (#1264) ----------
   Zusagen knapp und ehrlich: eine Anfrage je Lauf (kein Fortschritt, kein Live-Text, keine langen Läufe),
   Abbrechen geht, Kosten kommen später, kein Schreibzugriff aufs Repository. Werkzeuge bleiben aus (#1716). */
const GW_OPENAI_RUN_LIMIT = 20;
const GW_OPENAI_LAST = Object.create(null);
function gwOpenaiRemember(run){
  if (!run || !run.id) return;
  GW_OPENAI_LAST[run.id] = run;
  const ids = Object.keys(GW_OPENAI_LAST);
  while (ids.length > GW_OPENAI_RUN_LIMIT) delete GW_OPENAI_LAST[ids.shift()];
}
/* Der fehlende Schlüssel ist Lage der App, nicht Zusage des Anschlusses (Q429): Klartext vor dem Start. */
if (typeof GW_EXECUTOR_FEHLT === "object" && GW_EXECUTOR_FEHLT && !GW_EXECUTOR_FEHLT.openaiKey)
  GW_EXECUTOR_FEHLT.openaiKey = {wort:"der OpenAI-Schlüssel",
    hinweis:"Trage ihn unter Einstellungen › KI ein; er bleibt in diesem Browser."};
function gwOpenaiExecutor(){
  const plainError = (error_class, message) => ({code:"ai_lauf", error_class, message});
  return {
    name: GW_OPENAI_PROVIDER,
    capabilities: () => ({progress:false, cancel:true, cost:false, summary:false,
      repoWrite:false, streaming:false, longRuns:false}),
    needs: () => ["openaiKey"],
    satisfies: need => need === "openaiKey" ? !!String(gwOpenaiKey() || "").trim() : false,
    async start(prompt, opts){
      opts = opts || {};
      const text = String(prompt || "").trim();
      if (!text) throw plainError("invalid", "Bitte den Auftrag eintragen.");
      if (!String(opts.key || gwOpenaiKey() || "").trim()) throw gwOpenaiError(401, null, {missing:true});
      const art = String(opts.art || "chat");
      if (GW_OPENAI_TASKS.indexOf(art) < 0) {
        throw plainError("capability_missing",
          "Diese Auftragsart (" + art + ") kann der direkte OpenAI-Anschluss nicht; nimm OpenHands.");
      }
      const started = gwOpenaiRunStart({art, text, system:opts.system, model:opts.model,
        maxTokens:opts.maxTokens, messages:opts.messages, schema:opts.schema}, opts);
      gwOpenaiRemember(started.run);
      started.done.then(run => gwOpenaiRemember(run), () => {});
      return started.run.id;
    },
    async status(id){
      const run = GW_OPENAI_LAST[String(id || "")];
      if (!run) return {state:"none", text:"Kein Lauf gestartet.", progress:null, elapsed:0, url:""};
      const state = run.status === "pending" ? "running" : run.status === "ok" ? "done" : "err";
      const text = run.status === "pending" ? "OpenAI arbeitet."
        : run.status === "ok" ? "Antwort ist da." : (run.message || "Der Lauf ist gescheitert.");
      return {state, text, progress:null, elapsed:Math.max(0, Date.now() - run.started_at), url:""};
    },
    async result(id){
      const run = GW_OPENAI_LAST[String(id || "")];
      if (!run) return {text:"", summary:null, messages:[]};
      return {text:run.text || "", summary:null, messages:[], usage:run.usage || {},
        model:run.model || "", error_class:run.error_class || "", stop_reason:run.stop_reason || "",
        tools_off:run.tools_off === true,
        protokoll:Array.isArray(run.protokoll) ? run.protokoll.slice() : [],
        ohne_werkzeuge:run.ohne_werkzeuge === true, werkzeug_grund:run.werkzeug_grund || "",
        hinweis:run.hinweis || "", server:Array.isArray(run.server) ? run.server.slice() : [],
        json:run.json || null};
    },
    async cancel(id){
      const run = GW_OPENAI_LAST[String(id || "")];
      if (!run || !gwOpenaiAbort(run)) return {stopped:false, text:"Dieser Lauf läuft nicht mehr."};
      return {stopped:true, text:"Lauf abgebrochen. Die Antwort kommt nicht mehr."};
    }
  };
}
if (typeof GW_EXECUTORS === "object" && GW_EXECUTORS && typeof GW_EXECUTORS.register === "function")
  GW_EXECUTORS.register(GW_OPENAI_PROVIDER, gwOpenaiExecutor);
