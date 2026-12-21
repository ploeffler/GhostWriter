/* OpenAI-kompatible Server als Verbindung (#1714, Q448): Chat Completions mit Adresse je Eintrag.
   Ein Ausführer für die Art `openai_compatible` – Open WebUI, Ollama, LM Studio oder ein eigener Server.
   Adresse, Modell und Token kommen je Aufruf aus der Verbindung (`opts.base_url`, `opts.model`, `opts.key`);
   hier wird nichts gespeichert. Der Token bleibt im Browser (Ablage der App über `key_name`) und taucht in
   keiner Meldung und keinem Protokoll auf: Fehlertexte werden bereinigt, das Modul ruft kein `console`.

   Adresse: Basis-URL **ohne** `/v1` (die App hängt `/v1/models` und `/v1/chat/completions` selbst an). Bei
   Open WebUI endet sie oft auf `/api`. Ein mitgegebenes `/v1` oder `/chat/completions` wird abgeschnitten.

   Fähigkeiten werden zurückhaltend gemeldet, weil die Schnittstelle selbst nichts zusagt: keine Werkzeuge,
   kein Bild, kein Live-Text, kein erzwungenes Antwortschema. Nur wenn der Aufrufer sagt, dass es Ollama ist
   (`opts.ollama`), wird `/api/show` gefragt und die dort gemeldeten Fähigkeiten weitergegeben.

   Klartext statt Technik:
   - `http` auf einer `https`-Seite: der Browser lässt das nicht zu – Meldung ohne Anfrage.
   - Netzwerkfehler: Adresse falsch, `http`/`https` passt nicht, oder der Ursprung ist nicht freigegeben
     (bei Ollama hilft `OLLAMA_ORIGINS`). Der Browser verrät nicht, welche der drei es ist.
   - Antwort ohne JSON: meist ein falscher Pfad oder eine Anmeldeseite. */
const GW_OPENAI_KOMPAT_ART = "openai_compatible";
const GW_OPENAI_KOMPAT_RUN_LIMIT = 20;
const GW_OPENAI_KOMPAT_RUNS = Object.create(null);
const GW_OPENAI_KOMPAT_LETZTE = Object.create(null);
const GW_OPENAI_KOMPAT_CORS_HINWEIS = "Der Server hat den Aufruf aus dem Browser nicht zugelassen oder ist nicht erreichbar. "
  + "Drei Ursachen prüfen: Adresse richtig, http/https passend, Ursprung freigegeben – bei Ollama hilft "
  + "OLLAMA_ORIGINS=https://ploeffler.github.io.";

/* Basis-URL ohne /v1: die Endpunkte hängt dieser Anschluss selbst an. */
function gwOpenAiKompatBase(base){
  let b = String(base || "").trim();
  if (!b) return "";
  b = b.replace(/\/+$/, "");
  b = b.replace(/\/chat\/completions$/i, "").replace(/\/models$/i, "");
  b = b.replace(/\/v1$/i, "");
  return b.replace(/\/+$/, "");
}
function gwOpenAiKompatUrl(base, pfad){ return gwOpenAiKompatBase(base) + "/v1" + pfad; }
/* Ein https-Blatt darf keine http-Adresse laden; das sagt der Browser erst als Netzwerkfehler. */
function gwOpenAiKompatHttpAufHttps(base){
  const page = typeof location === "object" && location ? String(location.protocol || "") : "";
  return page === "https:" && /^http:\/\//i.test(String(base || "").trim());
}
function gwOpenAiKompatRedact(text, key){
  let out = String(text == null ? "" : text);
  const k = String(key || "").trim();
  if (k && k.length >= 6) out = out.split(k).join("***");
  return out;
}
function gwOpenAiKompatError(status, payload, opts){
  opts = opts || {};
  const original = gwOpenAiKompatRedact(opts.text || (payload && (payload.error && (payload.error.message || payload.error)) || ""), opts.key);
  const name = String(opts.name || "Der Server");
  let message = name + " hat die Anfrage abgelehnt (HTTP " + status + ").";
  if (status === 401 || status === 403) message = "Der Token wurde abgelehnt. Bitte den Token dieser Verbindung prüfen.";
  else if (status === 402) message = "Das Guthaben dieser Verbindung reicht nicht.";
  else if (status === 429) message = name + " bremst gerade (zu viele Anfragen). Bitte kurz warten.";
  else if (status === 404) message = name + " kennt diesen Pfad nicht. Bitte die Adresse prüfen (ohne /v1; bei Open WebUI oft mit /api).";
  else if (status >= 500) message = name + " ist gerade nicht verfügbar (HTTP " + status + ").";
  else if (!status) message = GW_OPENAI_KOMPAT_CORS_HINWEIS;
  if (original) message += " Originaltext: " + original;
  return {code:"ai_lauf", status:Number(status) || 0, error_class:GW_AI.errorClass({status:Number(status) || 0, code:opts.code}),
    message, original};
}
/* Kopfzeilen: Token nur, wenn einer eingetragen ist (viele lokale Server brauchen keinen). */
function gwOpenAiKompatHeaders(opts){
  const h = {"content-type":"application/json", "accept":"application/json"};
  const key = String((opts && opts.key) || "").trim();
  if (key) h.authorization = "Bearer " + key;
  return h;
}
function gwOpenAiKompatFetch(opts){
  const f = opts && opts.fetch;
  return typeof f === "function" ? f : (typeof fetch === "function" ? fetch : null);
}
/* Gemeinsamer Aufruf: Netzwerkfehler werden zur Klartext-Meldung mit den drei Ursachen. */
async function gwOpenAiKompatCall(url, init, opts){
  opts = opts || {};
  const f = gwOpenAiKompatFetch(opts);
  if (!f) throw gwOpenAiKompatError(0, null, {name:String(opts.name || "Der Server"), key:opts.key,
    text:"Ohne fetch kann die App nicht anfragen."});
  let res;
  try { res = await f(url, init); }
  catch (e) {
    if (opts.signal && opts.signal.aborted) throw {code:"ai_lauf", status:0, error_class:"unknown", message:"Die Anfrage wurde abgebrochen.", original:""};
    throw gwOpenAiKompatError(0, null, {name:String(opts.name || "Der Server"), key:opts.key});
  }
  const text = typeof res.text === "function" ? await res.text().catch(() => "") : "";
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
  if (!res.ok) throw gwOpenAiKompatError(res.status, body, {name:String(opts.name || "Der Server"), key:opts.key, text: body ? "" : text});
  if (!body) throw {code:"ai_lauf", status:res.status, error_class:"invalid", original:gwOpenAiKompatRedact(text.slice(0, 200), opts.key),
    message:String(opts.name || "Der Server") + " hat keine gültige Antwort (kein JSON) geliefert. Bitte die Adresse prüfen: ohne /v1, bei Open WebUI oft mit /api."};
  return body;
}
/* Prüfung für die Übersicht (#1711 A3): nur die Modellliste, kein Modellaufruf, kein Buchinhalt. */
async function gwOpenAiKompatPruefen(opts){
  opts = opts || {};
  const name = String(opts.name || "Der Server");
  const base = gwOpenAiKompatBase(opts.base_url);
  if (!base) return {ok:false, name, models:[], count:0, error_class:"invalid",
    message:"Für " + name + " fehlt die Adresse (Basis-URL ohne /v1)."};
  if (gwOpenAiKompatHttpAufHttps(base)) return {ok:false, name, models:[], count:0, error_class:"invalid",
    message:"Die Seite läuft über https; der Browser lässt keine http-Adresse zu. Bitte " + name + " über https anbieten oder die App lokal über http öffnen."};
  try {
    const body = await gwOpenAiKompatCall(gwOpenAiKompatUrl(base, "/models"), {method:"GET", headers:gwOpenAiKompatHeaders(opts), cache:"no-store"}, Object.assign({}, opts, {name}));
    const raw = (body && (body.data || body.models || body.items)) || [];
    const models = [...new Set((Array.isArray(raw) ? raw : []).map(x => String(typeof x === "string" ? x : (x && (x.id || x.name || x.model)) || "").replace(/^models\//, "").trim()).filter(Boolean))];
    if (!models.length) return {ok:false, name, models:[], count:0, error_class:"invalid", message:name + " hat keine Modelle gemeldet."};
    return {ok:true, name, models, count:models.length, error_class:"",
      message:name + ": " + models.length + " Modell" + (models.length === 1 ? "" : "e") + " gemeldet."};
  } catch (e) {
    return {ok:false, name, models:[], count:0, error_class:String((e && e.error_class) || "unknown"),
      message:String((e && e.message) || GW_OPENAI_KOMPAT_CORS_HINWEIS)};
  }
}
/* Ollama kann mehr über seine Modelle sagen; nur auf ausdrückliche Angabe gefragt, sonst zurückhaltend. */
async function gwOpenAiKompatOllamaFaehigkeiten(opts){
  opts = opts || {};
  const base = gwOpenAiKompatBase(opts.base_url);
  if (!base || !opts.ollama || !String(opts.model || "").trim()) return null;
  try {
    const body = await gwOpenAiKompatCall(base + "/api/show", {method:"POST",
      headers:gwOpenAiKompatHeaders(opts), body:JSON.stringify({model:String(opts.model)})}, Object.assign({}, opts, {name:String(opts.name || "Ollama")}));
    const caps = Array.isArray(body && body.capabilities) ? body.capabilities.map(c => String(c)) : [];
    return {tools:caps.includes("tools"), vision:caps.includes("vision"), thinking:caps.includes("thinking"),
      structured:true, reported:caps};
  } catch (e) { return null; }
}
/* Fähigkeiten je Server, zurückhaltend: die Schnittstelle sagt selbst nichts zu. */
async function gwOpenAiKompatFaehigkeiten(opts){
  opts = opts || {};
  const prüfung = await gwOpenAiKompatPruefen(opts);
  const ollama = await gwOpenAiKompatOllamaFaehigkeiten(opts);
  return {art:GW_OPENAI_KOMPAT_ART, models:prüfung.count || 0, erreichbar:!!prüfung.ok,
    tools:!!(ollama && ollama.tools), vision:!!(ollama && ollama.vision), thinking:!!(ollama && ollama.thinking),
    structured:!!(ollama && ollama.structured), streaming:false,
    message:prüfung.message, reported:(ollama && ollama.reported) || []};
}
/* Ein Chat je Auftrag: Chat Completions, Antwort und Verbrauch im selben Lauf-Format wie die anderen Verbindungen. */
async function gwOpenAiKompatChat(task, opts){
  task = task || {}; opts = opts || {};
  const name = String(opts.name || "Der Server"), base = gwOpenAiKompatBase(opts.base_url);
  if (!base) throw {code:"ai_lauf", error_class:"invalid", message:"Für " + name + " fehlt die Adresse (Basis-URL ohne /v1)."};
  if (gwOpenAiKompatHttpAufHttps(base)) throw {code:"ai_lauf", error_class:"invalid",
    message:"Die Seite läuft über https; der Browser lässt keine http-Adresse zu. Bitte " + name + " über https anbieten oder die App lokal über http öffnen."};
  const model = String(task.model || opts.model || "").trim();
  if (!model) throw {code:"ai_lauf", error_class:"invalid", message:"Für " + name + " fehlt das Modell."};
  const messages = Array.isArray(task.messages) && task.messages.length ? task.messages
    : [{role:"user", content:String(task.text || "")}];
  if (!messages.length || !String(messages[messages.length - 1].content || "").trim())
    throw {code:"ai_lauf", error_class:"invalid", message:"Bitte den Auftrag eintragen."};
  const payload = {model, messages};
  if (task.system) payload.messages = [{role:"system", content:String(task.system)}].concat(messages);
  if (Number(task.maxTokens) > 0) payload.max_tokens = Math.round(Number(task.maxTokens));
  const body = await gwOpenAiKompatCall(gwOpenAiKompatUrl(base, "/chat/completions"),
    {method:"POST", headers:gwOpenAiKompatHeaders(opts), body:JSON.stringify(payload), signal:opts.signal},
    Object.assign({}, opts, {name}));
  const choice = (body.choices && body.choices[0]) || {};
  const text = String((choice.message && (choice.message.content || choice.message.reasoning)) || choice.text || "").trim();
  if (!text) throw {code:"ai_lauf", status:0, error_class:"invalid", message:name + " hat eine leere Antwort geliefert."};
  const u = body.usage || {};
  return {text, model:String(body.model || model), stop_reason:String(choice.finish_reason || ""),
    usage:{input_tokens:Number(u.prompt_tokens) || 0, output_tokens:Number(u.completion_tokens) || 0,
      total_tokens:Number(u.total_tokens) || 0}};
}
function gwOpenAiKompatRunId(){ return "oai-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8); }
function gwOpenAiKompatRemember(run){
  if (!run || !run.id) return;
  GW_OPENAI_KOMPAT_LETZTE[run.id] = run;
  const ids = Object.keys(GW_OPENAI_KOMPAT_LETZTE);
  while (ids.length > GW_OPENAI_KOMPAT_RUN_LIMIT) delete GW_OPENAI_KOMPAT_LETZTE[ids.shift()];
}
/* Ein Lauf je Auftrag; Kennung für die Laufschicht, Ende als Zusage. */
function gwOpenAiKompatRunStart(task, opts){
  task = task || {}; opts = opts || {};
  const run = {id:gwOpenAiKompatRunId(), provider:GW_OPENAI_KOMPAT_ART, model:String(task.model || opts.model || ""),
    status:"pending", text:"", usage:{}, error_class:"", message:"", started_at:Date.now(), duration_ms:0,
    base_url:String(opts.base_url || "")};
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  if (controller) GW_OPENAI_KOMPAT_RUNS[run.id] = controller;
  const done = (async () => {
    try {
      const out = await gwOpenAiKompatChat(task, Object.assign({}, opts, {signal:controller ? controller.signal : opts.signal}));
      run.text = out.text; run.model = out.model; run.usage = out.usage; run.status = "ok";
    } catch (e) {
      run.status = "error";
      run.error_class = String((e && e.error_class) || "unknown");
      run.message = String((e && e.message) || "Die Anfrage ist gescheitert.");
    }
    run.duration_ms = Date.now() - run.started_at;
    delete GW_OPENAI_KOMPAT_RUNS[run.id];
    return run;
  })();
  return {run, done};
}
async function gwOpenAiKompatSend(task, opts){
  const started = gwOpenAiKompatRunStart(task, opts);
  await started.done;
  return started.run;
}
function gwOpenAiKompatAbort(run){
  const controller = run && GW_OPENAI_KOMPAT_RUNS[run.id];
  if (!controller) return false;
  controller.abort();
  return true;
}
/* ---------- Ausführer im Rahmen (#1264) ----------
   Eine Anfrage je Auftrag: Fortschritt, Zusammenfassung, Live-Text und lange Läufe gibt es nicht, Abbrechen
   geht. Kosten nennt der Server nicht in Preisen, deshalb `cost:false`; Token stehen im Verbrauch. */
function gwOpenAiKompatExecutor(){
  const laufVon = id => GW_OPENAI_KOMPAT_LETZTE[String(id || "")];
  const refuse = (error_class, message) => ({code:"ai_lauf", error_class, message});
  return {
    name: GW_OPENAI_KOMPAT_ART,
    capabilities: () => ({progress:false, cancel:true, cost:false, summary:false,
      repoWrite:false, streaming:false, longRuns:false}),
    async start(prompt, opts){
      opts = opts || {};
      const text = String(prompt || "").trim();
      if (!text) throw refuse("invalid", "Bitte den Auftrag eintragen.");
      if (!gwOpenAiKompatBase(opts.base_url))
        throw refuse("invalid", "Für diesen Server fehlt die Adresse (Basis-URL ohne /v1).");
      if (gwOpenAiKompatHttpAufHttps(opts.base_url))
        throw refuse("invalid", "Die Seite läuft über https; der Browser lässt keine http-Adresse zu. Bitte den Server über https anbieten oder die App lokal über http öffnen.");
      const task = {text, model:opts.model, system:opts.system, maxTokens:opts.maxTokens, messages:opts.messages};
      const started = gwOpenAiKompatRunStart(task, opts);
      gwOpenAiKompatRemember(started.run);
      started.done.then(run => gwOpenAiKompatRemember(run), () => {});
      return started.run.id;
    },
    async status(id){
      const run = laufVon(id);
      if (!run) return {state:"none", text:"Kein Lauf gestartet.", progress:null, elapsed:0, url:""};
      const state = run.status === "pending" ? "running" : run.status === "ok" ? "done" : "err";
      const text = run.status === "pending" ? "Der Server arbeitet."
        : run.status === "ok" ? "Antwort ist da." : (run.message || "Der Lauf ist gescheitert.");
      return {state, text, progress:null, elapsed:Math.max(0, Date.now() - run.started_at), url:""};
    },
    async result(id){
      const run = laufVon(id);
      if (!run) return {text:"", summary:null, messages:[]};
      return {text:run.text || "", summary:null, messages:[], usage:run.usage || {},
        model:run.model || "", error_class:run.error_class || "", base_url:run.base_url};
    },
    async cancel(id){
      const run = laufVon(id);
      if (!run || !gwOpenAiKompatAbort(run)) return {stopped:false, text:"Dieser Lauf läuft nicht mehr."};
      return {stopped:true, text:"Lauf abgebrochen. Die Antwort kommt nicht mehr."};
    }
  };
}
if (typeof GW_EXECUTORS === "object" && GW_EXECUTORS && typeof GW_EXECUTORS.register === "function")
  GW_EXECUTORS.register(GW_OPENAI_KOMPAT_ART, gwOpenAiKompatExecutor);
