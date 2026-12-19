/* Anthropic-Anschluss über die Messages API (#1584, Q412): die Verbindung selbst, nicht der Lauf.
   Der Schlüssel liegt nur in diesem Browser (nicht geräteübergreifend, nicht im Repository) und taucht in
   keiner Meldung und keinem Protokoll auf: Fehlertexte werden bereinigt, bevor sie irgendwohin gehen.
   Die Anfrage geht direkt aus dem Browser an Anthropic; der Kopf `anthropic-dangerous-direct-browser-access`
   ist dafür nötig. Wer den Lauf führt (Änderungspaket, Status, Kosten), entscheidet der Anschluss in
   lauf-anschluss-web.js – hier stehen nur Anfrage, Antwort, Verbindungstest und Klartextfehler. */
const GW_ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const GW_ANTHROPIC_VERSION = "2023-06-01";
const GW_ANTHROPIC_KEY = "gw_anthropic_key";
const GW_ANTHROPIC_TEST_PROMPT = "Antworte mit einem einzigen Wort: bereit.";
const GW_ANTHROPIC_MAX_TOKENS = 4096;

function gwAnthropicKey(){
  try { return String((typeof store !== "undefined" && store && store.get(GW_ANTHROPIC_KEY)) || ""); }
  catch (e) { return ""; }
}
/* Leerer Wert löscht den Schlüssel. Der Rückgabewert sagt nur, ob einer hinterlegt ist. */
function gwAnthropicKeyWrite(key){
  const value = String(key || "").trim();
  try {
    if (typeof store !== "undefined" && store) { store.set(GW_ANTHROPIC_KEY, value); return value !== ""; }
  } catch (e) { return false; }
  return false;
}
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
  const original = gwAnthropicRedact(gwAnthropicOriginal(payload), opts.key).slice(0, 200);
  const said = String(original).toLowerCase();
  let text;
  if (opts.missing) text = "Kein Anthropic-Schlüssel hinterlegt. Trage ihn in Einstellungen › KI ein; er wird nur in diesem Browser gespeichert.";
  else if (code === 401 || code === 403) text = "Anthropic hat den Schlüssel abgelehnt. Prüfe ihn in Einstellungen › KI.";
  else if (code === 402 || /credit|guthaben|balance/.test(said)) text = "Das Guthaben bei Anthropic reicht nicht. Lade es auf oder arbeite mit OpenHands.";
  else if (code === 429) text = "Anthropic bremst gerade (zu viele Anfragen). Warte kurz und versuche es erneut.";
  else if (code === 413 || /too large|too long|too many tokens|context length/.test(said)) text = "Die Anfrage ist zu groß für das Modell. Kürze den Text oder nimm ein größeres Modell.";
  else if (code >= 500) text = "Anthropic ist gerade nicht erreichbar. Versuche es später erneut.";
  else if (opts.aborted) text = "Die Anfrage wurde abgebrochen.";
  else if (opts.network) text = "Keine Verbindung zu Anthropic. Prüfe das Netz.";
  else text = "Anthropic hat die Anfrage abgelehnt.";
  const cls = opts.missing ? "auth" : opts.network ? "unavailable" : GW_AI.errorClass({status:code});
  return Object.assign({code:"ai_lauf", status:code, error_class:cls},
    {message:text + (original ? " Originaltext: " + original : ""), original});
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
  let res;
  try {
    res = await send(GW_ANTHROPIC_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": GW_ANTHROPIC_VERSION,
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify(body),
      signal: opts.signal
    });
  } catch (e) {
    const name = String((e && e.name) || "");
    if (name === "AbortError" || (opts.signal && opts.signal.aborted)) throw gwAnthropicError(0, null, {aborted:true, key});
    throw gwAnthropicError(0, (e && e.message) || "", {network:true, key});
  }
  const payload = await (typeof res.json === "function" ? res.json().catch(() => null) : null);
  const status = Number(res.status) || (payload ? 200 : 0);
  const ok = res.ok === undefined ? status === 200 : !!res.ok;
  if (!ok) throw gwAnthropicError(status, payload, {key});
  if (!payload) throw gwAnthropicError(status, "Antwort ohne Inhalt", {key});
  return {ok:true, id:String(payload.id || ""), model:String(payload.model || body.model), text:gwAnthropicText(payload),
    stop_reason:String(payload.stop_reason || ""), usage:gwAnthropicUsage(payload)};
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
