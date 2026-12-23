/* Anthropic-Anschluss über die Messages API (#1584, Q412): die Verbindung selbst, nicht der Lauf.
   Der Schlüssel liegt nur in diesem Browser (nicht geräteübergreifend, nicht im Repository) und taucht in
   keiner Meldung und keinem Protokoll auf: Fehlertexte werden bereinigt, bevor sie irgendwohin gehen.
   Die Anfrage geht direkt aus dem Browser an Anthropic; der Kopf `anthropic-dangerous-direct-browser-access`
   ist dafür nötig.

   Schnittstelle (Schritt A1, feste Namen und Formen – Ansichten und Tests bauen dagegen):

   - `gwAnthropicConnect(opts)` → `Promise<{ok, model, text, message, error_class}>`
     Verbindungstest: eine winzige Anfrage. `ok:false` mit Klartext in `message`, nie mit Schlüssel.
     `opts`: `{key?, model?, fetch?, prompt?, maxTokens?}`.
   - `gwAnthropicSend(task, opts)` → `Promise<run>`
     Ein Auftrag, ein Lauf. `task`: `{art, text?, system?, messages?, model?, maxTokens?, schema?}`; `art` aus
     `GW_ANTHROPIC_TASKS`. `opts` wie bei `connect` (plus `signal`, `verbindung?`, `jetzt?`, `timeout_ms?`).
     `run`:
     `{id, provider:"anthropic", model, status, text, usage, error_class, message, stop_reason,
     started_at, duration_ms, json, protokoll, ohne_werkzeuge, werkzeug_grund, hinweis, server}`,
     `status` aus `GW_AI_STATUSES`. `stop_reason` ist der Grund, warum das Modell
     aufgehört hat; `max_tokens` heißt: die Antwort ist an der Ausgabegrenze abgeschnitten. A1 führt eine
     Anfrage je Auftrag aus; Änderungspaket, Zwischenstand und Kosten folgen in A2.
   - `gwAnthropicAbort(run)` → `boolean`
     Bricht einen laufenden Auftrag ab (wahr, wenn er noch lief). Der Lauf endet dann mit `status:"error"`
     und dem Klartext „Die Anfrage wurde abgebrochen.“
   - Fehlerformat, überall dasselbe: `{code:"ai_lauf", status, error_class, message, original}` –
     `error_class` aus `GW_AI.errorClass`, `message` im Klartext mit `Originaltext: …` als Zusatz,
     `original` bereits bereinigt (Schlüssel als `***`).
   - Auftragsarten, die A1 noch nicht führt (`kapitel`, `figur`, buchweite Läufe), enden sofort mit
     `status:"error"`, `error_class:"capability_missing"` und einem Satz, der auf A2 verweist; es geht
     keine Anfrage hinaus.

   Connectoren im Lauf (#1716, B5): Ist eine KI-Verbindung mit zugewiesenen Connectoren im Auftrag
   (`opts.verbindung`), baut `ai/connectoren-aufruf-web.js` die Felder `mcp_servers`, `tools` und den
   Beta-Kopf. Der Lauf schickt sie mit, prüft die Werkzeugnutzung in der Antwort und fällt bei Fehler,
   Zeitüberschreitung, erschöpftem Limit, nicht erlaubtem Werkzeug oder verletzter Antwortform **ohne
   Werkzeuge** zurück: dieselbe Anfrage noch einmal, ohne `mcp_servers`/`tools`, mit dem Grund im
   Protokoll. `run.protokoll` trägt `{zeit, connector, werkzeug, ok, grund}`, nie ein Token;
   `run.ohne_werkzeuge` und `run.werkzeug_grund` sagen, ob der Rückfall gegriffen hat.

   Die Anfrage selbst liegt hier; wer den Lauf führt (Änderungspaket, Status, Kosten), entscheidet der
   Anschluss in lauf-anschluss-web.js. */
const GW_ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const GW_ANTHROPIC_VERSION = "2023-06-01";
const GW_ANTHROPIC_KEY = "gw_anthropic_key";
const GW_ANTHROPIC_TEST_PROMPT = "Antworte mit einem einzigen Wort: bereit.";
const GW_ANTHROPIC_MAX_TOKENS = 4096;
const GW_ANTHROPIC_PROVIDER = "anthropic";
/* Auftragsarten, die der Anschluss führt: eine Anfrage je Auftrag. Alles andere (buchweite Läufe, Q421)
   meldet die Grenze im Klartext, bevor eine Anfrage hinausgeht. */
const GW_ANTHROPIC_TASKS = Object.freeze(["chat", "analyse", "recherche", "kapitel", "figur"]);
const GW_ANTHROPIC_RUNS = Object.create(null);

/* Ein Weg für alle Dienste (#1868): der KEY_NAME der Verbindung, dann der feste Name, dann alte Kurznamen. */
function gwAnthropicKey(){ return typeof gwKiKeyFor === "function" ? gwKiKeyFor("ANTHROPIC_API_KEY", typeof kiKeyNameFor === "function" ? kiKeyNameFor("anthropic") : "") : gwKiKey("ANTHROPIC_API_KEY", GW_ANTHROPIC_KEY); }
/* Leerer Wert löscht gemeinsam und sperrt den alten Rückfall. */
function gwAnthropicKeyWrite(key){ return typeof gwKiKeyForWrite === "function" ? gwKiKeyForWrite("ANTHROPIC_API_KEY", key, typeof kiKeyNameFor === "function" ? kiKeyNameFor("anthropic") : "") : gwKiKeyWrite("ANTHROPIC_API_KEY", key, GW_ANTHROPIC_KEY); }
/* Der Schlüssel darf nie in einer Meldung stehen, auch wenn ein Anbieter ihn zurückspiegelt. */
function gwAnthropicRedact(text, key){
  const t = String(text == null ? "" : text), k = String(key || "");
  return k.length >= 8 ? t.split(k).join("***") : t;
}
function gwAnthropicBody(opts){
  opts = opts || {};
  const fallback = typeof GW_AI_DEFAULT_MODELS === "object" && GW_AI_DEFAULT_MODELS ? GW_AI_DEFAULT_MODELS.anthropic : "";
  const messages = Array.isArray(opts.messages) && opts.messages.length
    ? opts.messages
    : [{role:"user", content:String(opts.prompt || "")}];
  const body = {
    model: String(opts.model || fallback || ""),
    max_tokens: Number(opts.maxTokens) > 0 ? Math.floor(Number(opts.maxTokens)) : GW_ANTHROPIC_MAX_TOKENS,
    messages
  };
  if (opts.system) body.system = String(opts.system);
  if (opts.temperature !== undefined) body.temperature = Number(opts.temperature);
  /* Connectoren (#1716): `mcp_servers` und `tools` kommen fertig aus connectoren-aufruf-web.js. */
  if (opts.mcp && opts.mcp.body && typeof opts.mcp.body === "object") Object.assign(body, opts.mcp.body);
  /* Feste Antwortform: nur mit Schema; der alte Beta-Weg `output_format` wird nicht benutzt. */
  if (opts.schema) body.output_config = {format:{type:"json_schema", schema:opts.schema}};
  return body;
}
function gwAnthropicOriginal(payload){
  if (!payload) return "";
  if (typeof payload === "string") return payload;
  const err = payload.error;
  if (err && typeof err === "object") return String(err.message || err.type || "");
  return String(payload.message || "");
}
/* Klartext vorn, Originaltext als Zusatz, Fehlerklasse aus dem gemeinsamen Kern. */
function gwAnthropicError(status, payload, opts){
  opts = opts || {};
  const code = Number(status) || 0;
  let original = gwAnthropicRedact(gwAnthropicOriginal(payload), opts.key).slice(0, 200);
  /* Auch ein Connector-Token darf in keiner Meldung stehen (#1716). */
  if (typeof opts.redact === "function") original = String(opts.redact(original)).slice(0, 200);
  const said = String(original).toLowerCase();
  let text;
  if (opts.missing) text = "Kein Anthropic-Schlüssel hinterlegt. Trage ihn in Einstellungen › KI ein; er wird nur in diesem Browser gespeichert.";
  else if (code === 401 || code === 403) text = "Anthropic hat den Schlüssel abgelehnt. Prüfe ihn in Einstellungen › KI.";
  else if (code === 402 || /credit|guthaben|balance/.test(said)) text = "Das Guthaben bei Anthropic reicht nicht. Lade es auf oder arbeite mit OpenHands.";
  else if (code === 429) text = "Anthropic bremst gerade (zu viele Anfragen). Warte kurz und versuche es erneut.";
  else if (code === 413 || /too large|too long|too many tokens|context length/.test(said)) text = "Die Anfrage ist zu groß für das Modell. Kürze den Text oder nimm ein größeres Modell.";
  else if (code >= 500) text = "Anthropic ist gerade nicht erreichbar. Versuche es später erneut.";
  else if (opts.timeout) text = "Anthropic hat nicht rechtzeitig geantwortet (Zeitüberschreitung).";
  else if (opts.aborted) text = "Die Anfrage wurde abgebrochen.";
  else if (opts.network) text = "Keine Verbindung zu Anthropic. Prüfe das Netz.";
  else text = "Anthropic hat die Anfrage abgelehnt.";
  const cls = opts.missing ? "auth" : (opts.network || opts.timeout) ? "unavailable" : GW_AI.errorClass({status:code});
  const fehler = Object.assign({code:"ai_lauf", status:code, error_class:cls},
    {message:text + (original ? " Originaltext: " + original : ""), original});
  if (opts.timeout) fehler.timeout = true;
  return fehler;
}
function gwAnthropicText(payload){
  const blocks = payload && Array.isArray(payload.content) ? payload.content : [];
  return blocks.filter(b => b && b.type === "text").map(b => String(b.text || "")).join("");
}
function gwAnthropicUsage(payload){
  const u = (payload && payload.usage) || {};
  const out = {};
  for (const [from, to] of [["input_tokens","input_tokens"], ["output_tokens","output_tokens"],
    ["cache_creation_input_tokens","cache_write_tokens"], ["cache_read_input_tokens","cached_input_tokens"]]) {
    const n = Number(u[from]);
    if (Number.isFinite(n) && n >= 0) out[to] = n;
  }
  return out;
}
/* Eine Anfrage: Antworttext, Modell, Verbrauch. Fehler kommen als Klartext der Schicht, nie mit Schlüssel. */
async function gwAnthropicRequest(opts){
  opts = opts || {};
  const key = String(opts.key || gwAnthropicKey() || "").trim();
  if (!key) throw gwAnthropicError(401, null, {missing:true});
  const send = opts.fetch || (typeof fetch === "function" ? fetch : null);
  if (!send) throw {code:"ai_lauf", error_class:"unavailable", message:"Dieser Browser kann die Anfrage nicht senden."};
  const body = gwAnthropicBody(opts);
  if (!body.model) throw {code:"ai_lauf", error_class:"invalid", message:"Bitte ein Modell wählen."};
  const headers = {
    "content-type": "application/json",
    "x-api-key": key,
    "anthropic-version": GW_ANTHROPIC_VERSION,
    "anthropic-dangerous-direct-browser-access": "true"
  };
  if (opts.mcp && opts.mcp.headers && typeof opts.mcp.headers === "object") Object.assign(headers, opts.mcp.headers);
  let res;
  try {
    res = await send(GW_ANTHROPIC_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: opts.signal
    });
  } catch (e) {
    const name = String((e && e.name) || "");
    if (name === "AbortError" || (opts.signal && opts.signal.aborted)) {
      if (typeof opts.zeitAbgelaufen === "function" && opts.zeitAbgelaufen())
        throw gwAnthropicError(0, null, {timeout:true, key, redact:opts.redact});
      throw gwAnthropicError(0, null, {aborted:true, key, redact:opts.redact});
    }
    throw gwAnthropicError(0, (e && e.message) || "", {network:true, key, redact:opts.redact});
  }
  const payload = await (typeof res.json === "function" ? res.json().catch(() => null) : null);
  const status = Number(res.status) || (payload ? 200 : 0);
  const ok = res.ok === undefined ? status === 200 : !!res.ok;
  if (!ok) throw gwAnthropicError(status, payload, {key, redact:opts.redact});
  if (!payload) throw gwAnthropicError(status, "Antwort ohne Inhalt", {key, redact:opts.redact});
  return {ok:true, id:String(payload.id || ""), model:String(payload.model || body.model), text:gwAnthropicText(payload),
    content:Array.isArray(payload.content) ? payload.content : [],
    stop_reason:String(payload.stop_reason || ""), usage:gwAnthropicUsage(payload)};
}
/* Verbindungstest unter dem festen Namen der Schnittstelle. */
async function gwAnthropicConnect(opts){
  return gwAnthropicTest(opts);
}
function gwAnthropicRunId(){
  return "ant-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}
/* Connectoren (#1716): die Werkzeugfelder kommen aus dem gemeinsamen Modul. Ohne Verbindung oder ohne
   geladenes Modul bleibt der Lauf unverändert. */
function gwAnthropicMcpBauen(opts){
  if (typeof buildMcpTools !== "function" || !opts || !opts.verbindung) return null;
  try {
    return buildMcpTools("anthropic", {verbindung:opts.verbindung,
      jetzt:opts.jetzt, connectoren:opts.connectoren, kosten:opts.connectorKosten}) || null;
  } catch (e){
    return {tools:{body:{}, headers:{}, server:[], pruef:{}}, protokoll:[], release:() => false,
      leer:true, redact:text => String(text == null ? "" : text)};
  }
}
/* Ein eigenes Zeitfenster je Versuch: der Nutzer bricht über den Lauf ab, die Zeit über den Versuch. */
function gwAnthropicZeitfenster(controller, ms){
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
async function gwAnthropicMcpVersuch(task, opts, mcp, controller, ms, schema){
  const zeit = gwAnthropicZeitfenster(controller, ms);
  try {
    return await gwAnthropicRequest({key:opts.key, fetch:opts.fetch, model:task.model || opts.model,
      system:task.system, maxTokens:task.maxTokens, prompt:task.text, messages:task.messages,
      mcp:mcp && !mcp.leer ? mcp.tools : null, schema,
      redact:mcp && typeof mcp.redact === "function" ? mcp.redact : null,
      signal:zeit.signal, zeitAbgelaufen:zeit.zeitAbgelaufen});
  } finally { zeit.stop(); }
}
function gwAnthropicRueckfallGrund(e){
  if (!e) return "Fehler";
  const msg = String(e.message || "");
  if (e.timeout || /Zeitüberschreitung/i.test(msg)) return "Zeitüberschreitung";
  if (e.code === "ai_budget" || /Limit|Budget/i.test(msg)) return "Limit erschöpft";
  if (/nicht erlaubt/i.test(msg)) return "Werkzeug nicht erlaubt";
  return "Fehler";
}
/* Rückfall ohne Werkzeuge: Grund ins Protokoll, Reserven frei, dieselbe Anfrage noch einmal ohne
   `mcp_servers`/`tools`. Die feste Antwortform gilt weiter. */
async function gwAnthropicMcpRueckfall(task, opts, mcp, controller, run, ms, grund, schema){
  if (controller && controller.signal && controller.signal.aborted)
    throw gwAnthropicError(0, null, {aborted:true, key:opts.key,
      redact:mcp && typeof mcp.redact === "function" ? mcp.redact : null});
  const fb = typeof fallbackOhneWerkzeuge === "function"
    ? fallbackOhneWerkzeuge(run, {mcp, grund})
    : {grund};
  if (typeof fallbackOhneWerkzeuge !== "function" && mcp && typeof mcp.release === "function") mcp.release(false);
  const g = String(fb.grund || grund || "Fehler");
  run.ohne_werkzeuge = true;
  run.werkzeug_grund = g;
  run.hinweis = "Ohne Werkzeuge geantwortet: " + g + ". Der Lauf hat die Connectoren nicht genutzt.";
  const out = await gwAnthropicMcpVersuch(task, opts, null, controller, ms, schema);
  if (schema && typeof mcpFormVerwerten === "function"){
    const form = mcpFormVerwerten(out, {schema});
    if (!form.ok) throw {code:"ai_lauf", error_class:"invalid",
      message:(form.message || "Die Antwort entspricht nicht der festen Form.") + " Auch ohne Werkzeuge kam keine gültige Antwort."};
    out.json = form.json;
  }
  return out;
}
/* Ein Lauf, der schon läuft: der Lauf selbst und das Ende als Zusage. So kann die Laufschicht den Zustand
   abfragen, während die Antwort noch unterwegs ist. */
function gwAnthropicRunStart(task, opts){
  task = task || {}; opts = opts || {};
  const run = {id:gwAnthropicRunId(), provider:GW_ANTHROPIC_PROVIDER, model:"", status:"pending", text:"",
    usage:{}, error_class:"", message:"", stop_reason:"", started_at:Date.now(), duration_ms:0,
    protokoll:[], ohne_werkzeuge:false, werkzeug_grund:"", hinweis:"", server:[], json:null};
  const art = String(task.art || "chat");
  if (GW_ANTHROPIC_TASKS.indexOf(art) < 0) {
    run.status = "error";
    run.error_class = "capability_missing";
    run.message = "Diese Auftragsart (" + art + ") ist noch nicht angebunden; sie kommt mit dem echten Anschluss (A2).";
    run.duration_ms = Date.now() - run.started_at;
    return {run, done:Promise.resolve(run)};
  }
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  if (controller) GW_ANTHROPIC_RUNS[run.id] = controller;
  const done = (async () => {
    const mcp = gwAnthropicMcpBauen(opts);
    const aktiv = !!(mcp && !mcp.leer);
    if (mcp && Array.isArray(mcp.protokoll)) run.protokoll = mcp.protokoll;
    if (aktiv) run.server = mcp.tools.server.slice();
    /* Zugewiesen, aber keiner bereit (aus, Limit, Token): der Lauf geht ohne Werkzeuge, und der Grund
       steht am Lauf – der Rückfall ist nicht nur ein Fehlerfall. */
    if (mcp && !aktiv && run.protokoll.some(z => z.ok === false)){
      const abgelehnt = run.protokoll.find(z => z.ok === false);
      run.ohne_werkzeuge = true;
      run.werkzeug_grund = String(abgelehnt.grund || "");
      run.hinweis = "Ohne Werkzeuge geantwortet: " + run.werkzeug_grund + ".";
    }
    const schema = task.schema || opts.schema || null;
    const ms = Number(opts.timeout_ms) > 0 ? Number(opts.timeout_ms)
      : (typeof GW_MCP_ZEIT_MS === "number" ? GW_MCP_ZEIT_MS : 120000);
    try {
      let out = await gwAnthropicMcpVersuch(task, opts, aktiv ? mcp : null, controller, aktiv ? ms : 0, schema);
      if (aktiv){
        const aufrufe = typeof mcpAntwortAufrufe === "function" ? mcpAntwortAufrufe(out.content) : [];
        if (typeof mcpAntwortProtokoll === "function") mcpAntwortProtokoll(run.protokoll, out.content, aufrufe);
        const pruef = typeof mcpAufrufePruefen === "function" ? mcpAufrufePruefen(aufrufe, mcp.tools) : {ok:true, grund:""};
        const form = typeof mcpFormVerwerten === "function" ? mcpFormVerwerten(out, {schema}) : {ok:true, json:null};
        if (!pruef.ok || !form.ok){
          out = await gwAnthropicMcpRueckfall(task, opts, mcp, controller, run, ms,
            !pruef.ok ? pruef.grund : "Form verletzt", schema);
          run.json = out.json == null ? null : out.json;
        } else {
          mcp.release(aufrufe.length > 0);
          if (form.json !== null) run.json = form.json;
        }
      } else if (schema && typeof mcpFormVerwerten === "function"){
        const form = mcpFormVerwerten(out, {schema});
        if (!form.ok) throw {code:"ai_lauf", error_class:"invalid",
          message:form.message || "Die Antwort entspricht nicht der festen Form."};
        run.json = form.json;
      }
      /* `max_tokens` heißt: die Antwort ist an der Ausgabegrenze abgeschnitten. Der Lauf merkt es sich,
         damit niemand einen halben Text für voll nimmt. */
      run.model = out.model; run.text = out.text; run.usage = out.usage; run.status = "ok";
      run.stop_reason = out.stop_reason;
    } catch (e) {
      /* Ein Fehler mit Werkzeugen ist kein endgültiger Fehler: erst ohne Werkzeuge versuchen. Ein Abbruch
         durch den Nutzer bleibt ein Abbruch. */
      if (aktiv && !run.ohne_werkzeuge && !(controller && controller.signal && controller.signal.aborted)){
        try {
          const out = await gwAnthropicMcpRueckfall(task, opts, mcp, controller, run, ms,
            gwAnthropicRueckfallGrund(e), schema);
          run.model = out.model; run.text = out.text; run.usage = out.usage; run.status = "ok";
          run.stop_reason = out.stop_reason; run.json = out.json == null ? null : out.json;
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
    delete GW_ANTHROPIC_RUNS[run.id];
    return run;
  })();
  return {run, done};
}
/* Ein Auftrag, ein Lauf: schickt genau eine Anfrage und wartet auf die Antwort. */
async function gwAnthropicSend(task, opts){
  const started = gwAnthropicRunStart(task, opts);
  await started.done;
  return started.run;
}
/* Bricht einen Lauf ab; wahr, wenn er noch lief. */
function gwAnthropicAbort(run){
  const controller = run && GW_ANTHROPIC_RUNS[run.id];
  if (!controller) return false;
  controller.abort();
  return true;
}

/* ---------- Kostenlose Prüfung (#1710, A3) ----------
   Liest nur: Schlüsselart, Modellliste, Abkündigungsdatum. Es geht kein Modellaufruf hinaus, also entstehen
   keine Kosten; das sagt der Klartext auch. Der Schlüssel selbst wird nie zurückgegeben, nur seine Art. */
const GW_ANTHROPIC_MODELS_URL = "https://api.anthropic.com/v1/models?limit=100";
function gwAnthropicKeyKind(key){
  const k = String(key || "").trim();
  if (!k) return "kein Schlüssel";
  if (/^sk-ant-admin/.test(k)) return "Admin-Schlüssel";
  if (/^sk-ant-oat/.test(k)) return "Abo-Token (OAuth), kein API-Schlüssel";
  if (/^sk-ant-api/.test(k)) return "API-Schlüssel";
  if (/^sk-ant-/.test(k)) return "unbekannte Schlüsselform (beginnt mit sk-ant-)";
  if (/^sk-/.test(k)) return "unbekannte Schlüsselform (beginnt mit sk-)";
  return "unbekannte Schlüsselform";
}
/* Ein Modell gilt als abgekündigt, wenn die Liste ein Datum dazu nennt. Fehlt das Feld, wird nichts behauptet. */
function gwAnthropicDeprecated(entry){
  if (!entry || typeof entry !== "object") return "";
  for (const f of ["deprecated_at", "retirement_at", "deprecated"]) {
    const v = entry[f];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (v === true) return "ohne Datum";
  }
  return "";
}
async function gwAnthropicCheck(opts){
  opts = opts || {};
  const t0 = Date.now();
  const key = String(opts.key || gwAnthropicKey() || "").trim();
  const model = String(opts.model || (typeof GW_AI_DEFAULT_MODELS === "object" && GW_AI_DEFAULT_MODELS ? GW_AI_DEFAULT_MODELS.anthropic || "" : "")).trim();
  const out = {ok:false, free:true, key_kind:gwAnthropicKeyKind(key), model, model_listed:null, models:[],
    deprecated_at:"", duration_ms:0, checked_at:t0, message:"", error_class:"", original:""};
  const finish = () => { out.duration_ms = Date.now() - t0; return out; };
  if (!key){
    out.error_class = "auth";
    out.message = "Kein Anthropic-Schlüssel hinterlegt. Trage ihn in Einstellungen › KI ein; er wird nur in diesem Browser gespeichert.";
    return finish();
  }
  const send = opts.fetch || (typeof fetch === "function" ? fetch : null);
  if (!send){
    out.error_class = "unavailable";
    out.message = "Dieser Browser kann die Anfrage nicht senden.";
    return finish();
  }
  let res;
  try {
    res = await send(GW_ANTHROPIC_MODELS_URL, {method:"GET",
      headers:{"x-api-key":key, "anthropic-version":GW_ANTHROPIC_VERSION, "anthropic-dangerous-direct-browser-access":"true"},
      signal:opts.signal});
  } catch (e) {
    const err = gwAnthropicError(0, (e && e.message) || "", {network:true, key});
    out.error_class = err.error_class; out.message = err.message; out.original = err.original || "";
    return finish();
  }
  const payload = await (typeof res.json === "function" ? res.json().catch(() => null) : null);
  const status = Number(res.status) || (payload ? 200 : 0);
  const ok = res.ok === undefined ? status === 200 : !!res.ok;
  if (!ok){
    const err = gwAnthropicError(status, payload, {key});
    out.error_class = err.error_class; out.message = err.message; out.original = err.original || "";
    return finish();
  }
  const data = payload && Array.isArray(payload.data) ? payload.data : [];
  const list = data.filter(x => x && x.id).map(x => ({id:String(x.id), name:String(x.display_name || "")}));
  out.models = list.map(x => x.id);
  const hit = model ? data.find(x => x && String(x.id) === model) : null;
  out.model_listed = model ? !!hit : null;
  out.deprecated_at = gwAnthropicDeprecated(hit);
  out.ok = true;
  const teile = ["Schlüsselart: " + out.key_kind + "."];
  teile.push(model
    ? (hit ? "Modell " + model + " steht in der Liste." : "Modell " + model + " steht nicht in der Liste.")
    : "Kein Modell eingetragen; die Liste ist abfragbar.");
  teile.push(list.length ? list.length + " Modelle abfragbar." : "Die Liste kam leer zurück.");
  teile.push(out.deprecated_at ? "Abkündigung: " + out.deprecated_at + "." : "Kein Abkündigungsdatum genannt.");
  out.message = teile.join(" ") + " Die Prüfung ruft kein Modell auf und kostet nichts.";
  return finish();
}

/* Verbindungstest: eine winzige Anfrage. Liefert ok oder einen Klartext, nie den Schlüssel. */
async function gwAnthropicTest(opts){
  opts = opts || {};
  try {
    const out = await gwAnthropicRequest(Object.assign({}, opts, {maxTokens:Math.min(Number(opts.maxTokens) || 16, 64),
      messages:[{role:"user", content:String(opts.prompt || GW_ANTHROPIC_TEST_PROMPT)}]}));
    return {ok:true, model:out.model, text:out.text, usage:out.usage};
  } catch (e) {
    return {ok:false, error_class:String((e && e.error_class) || "unknown"),
      message:String((e && e.message) || "Der Verbindungstest ist gescheitert.")};
  }
}

/* ---------- Ausführer im Rahmen (#1264) ----------
   Derselbe Anschluss als Executor für die Laufschicht. Die Zusagen sind bewusst knapp und ehrlich:
   keine Fortschrittsanzeige (eine Anfrage, kein Einheitenzähler), Abbrechen geht, Kosten kommen mit der
   Kostenzeile (Preise fehlen hier), kein Schreibzugriff aufs Repository, kein Live-Text, keine langen Läufe.
   Ohne Schlüssel startet hier nichts; dann bleibt OpenHands der Weg. */
const GW_ANTHROPIC_RUN_LIMIT = 20;
const GW_ANTHROPIC_LAST = Object.create(null);
function gwAnthropicRemember(run){
  if (!run || !run.id) return;
  GW_ANTHROPIC_LAST[run.id] = run;
  const ids = Object.keys(GW_ANTHROPIC_LAST);
  while (ids.length > GW_ANTHROPIC_RUN_LIMIT) delete GW_ANTHROPIC_LAST[ids.shift()];
}
function gwAnthropicExecutor(){
  const plainError = (error_class, message) => ({code:"ai_lauf", error_class, message});
  return {
    name: GW_ANTHROPIC_PROVIDER,
    capabilities: () => ({progress:false, cancel:true, cost:false, summary:false,
      repoWrite:false, streaming:false, longRuns:false}),
    needs: () => ["anthropicKey"],
    satisfies: need => need === "anthropicKey" ? !!String(gwAnthropicKey() || "").trim() : false,
    async start(prompt, opts){
      opts = opts || {};
      const text = String(prompt || "").trim();
      if (!text) throw plainError("invalid", "Bitte den Auftrag eintragen.");
      if (!String(opts.key || gwAnthropicKey() || "").trim()) throw gwAnthropicError(401, null, {missing:true});
      const art = String(opts.art || "chat");
      if (GW_ANTHROPIC_TASKS.indexOf(art) < 0) {
        throw plainError("capability_missing",
          "Diese Auftragsart (" + art + ") kann der direkte Anthropic-Anschluss nicht; nimm OpenHands.");
      }
      const started = gwAnthropicRunStart({art, text, system:opts.system, model:opts.model,
        maxTokens:opts.maxTokens, messages:opts.messages, schema:opts.schema}, opts);
      gwAnthropicRemember(started.run);
      started.done.then(run => gwAnthropicRemember(run), () => {});
      return started.run.id;
    },
    async status(id){
      const run = GW_ANTHROPIC_LAST[String(id || "")];
      if (!run) return {state:"none", text:"Kein Lauf gestartet.", progress:null, elapsed:0, url:""};
      const state = run.status === "pending" ? "running" : run.status === "ok" ? "done" : "err";
      const text = run.status === "pending" ? "Anthropic arbeitet."
        : run.status === "ok" ? "Antwort ist da." : (run.message || "Der Lauf ist gescheitert.");
      return {state, text, progress:null, elapsed:Math.max(0, Date.now() - run.started_at), url:""};
    },
    async result(id){
      const run = GW_ANTHROPIC_LAST[String(id || "")];
      if (!run) return {text:"", summary:null, messages:[]};
      return {text:run.text || "", summary:null, messages:[], usage:run.usage || {},
        model:run.model || "", error_class:run.error_class || "", stop_reason:run.stop_reason || "",
        json:run.json == null ? null : run.json,
        protokoll:Array.isArray(run.protokoll) ? run.protokoll.slice() : [],
        ohne_werkzeuge:run.ohne_werkzeuge === true, werkzeug_grund:run.werkzeug_grund || "",
        hinweis:run.hinweis || ""};
    },
    async cancel(id){
      const run = GW_ANTHROPIC_LAST[String(id || "")];
      if (!run || !gwAnthropicAbort(run)) return {stopped:false, text:"Dieser Lauf läuft nicht mehr."};
      return {stopped:true, text:"Lauf abgebrochen. Die Antwort kommt nicht mehr."};
    }
  };
}
if (typeof GW_EXECUTORS === "object" && GW_EXECUTORS && typeof GW_EXECUTORS.register === "function")
  GW_EXECUTORS.register(GW_ANTHROPIC_PROVIDER, gwAnthropicExecutor);
