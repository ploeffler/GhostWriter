/* Gemeinsamer KI-Kern der Web-App (#1216 U0, V0-Vertrag aus Q271).
   Registry GW_AI, einheitliche Fehlerklassen, Verbrauchsfelder und Modellliste. Noch keine
   Anbieteranfrage. Gemeinsame Schlüsselablage bleibt ausschließlich im Browser (#1732). */
const GW_AI_OPERATIONS = Object.freeze(["capabilities", "submit", "poll", "continue", "cancel", "usage"]);
const GW_AI_STATUSES = Object.freeze(["ok", "pending", "uncertain", "error", "capability_missing"]);
const GW_AI_ERROR_CLASSES = Object.freeze(["auth", "rate_limit", "quota", "budget", "unavailable", "invalid", "capability_missing", "unknown"]);
const GW_AI_DEFAULT_MODELS = Object.freeze({anthropic: "claude-haiku-5-5", openai: "gpt-4o-mini", google: "gemini-2.0-flash"});
const GW_AI_USAGE_FIELDS = Object.freeze([
  "job_id", "attempt", "dispatch_id", "repository_id", "provider", "model", "effort", "execution", "pricing",
  "base_commit", "content_hash", "sandbox_start", "sandbox_reuse", "sandbox_resume", "sandbox_id", "start_task_id",
  "quota_before", "quota_after", "reuse_fallback", "warm_pool", "resource_state", "container_size", "usage_intervals",
  "tool_calls", "web_searches", "input_tokens", "cached_input_tokens", "cache_write_tokens", "output_tokens",
  "reasoning_tokens", "wait_ms", "duration_ms", "polls", "retries", "error_code", "error_class", "cancelled",
  "dispatch_uncertain", "conflicts", "resumes", "price_source_at", "cost_usd", "cost_status", "cost_missing",
  "accepted", "rework"
]);

/* Gemeinsame Ablage hat Vorrang; alte Einzelfelder bleiben nur lesbarer Rückfall.
   Ein ausdrücklich leerer Eintrag sperrt auch den Rückfall, falls das Bereinigen
   eines alten Felds am Gerätespeicher scheitert. Werte niemals protokollieren. */
const GW_KI_KEYS = "gw.ki.keys";
const GW_KI_LEGACY_KEYS = Object.freeze(Object.assign(Object.create(null), {
  ANTHROPIC_API_KEY:"gw_anthropic_key", GEMINI_API_KEY:"gw_google_key", OPENAI_API_KEY:"gw_openai_key"
}));
/* Ein Schlüsselname je Dienst (#1868): der KEY_NAME der eingetragenen Verbindung gilt, sonst der feste Name.
   Ältere Fassungen legten denselben Schlüssel unter dem Kurznamen (`anthropic`, `openai`, `google`) ab;
   diese Einträge bleiben lesbar und werden beim Löschen mit entfernt. Werte niemals protokollieren. */
const GW_KI_KEY_NAMES = Object.freeze(Object.assign(Object.create(null), {
  anthropic:"ANTHROPIC_API_KEY", openai:"OPENAI_API_KEY", google:"GEMINI_API_KEY",
  openhands:"OPENHANDS_API_KEY", local:"LOCAL_API_KEY"
}));
const GW_KI_KEY_ALIASES = Object.freeze(Object.assign(Object.create(null), {
  ANTHROPIC_API_KEY:["anthropic"], OPENAI_API_KEY:["openai"], GEMINI_API_KEY:["google"],
  LOCAL_API_KEY:["OPEN_WEBUI_API_KEY"], OPENHANDS_API_KEY:[]
}));
function gwKiKeyName(provider){
  const id = String(provider || "").trim();
  if (GW_KI_KEY_NAMES[id]) return GW_KI_KEY_NAMES[id];
  return /^[A-Z][A-Z0-9_]*$/.test(id) ? id : "";
}
/* Ein Weg für alle Dienste: der eingetragene KEY_NAME, dann der feste Name, dann alte Kurznamen und Altfelder.
   Ein ausdrücklich leerer Eintrag sperrt die Rückfälle, damit ein gelöschter Schlüssel nicht wiederkehrt. */
function gwKiKeyFor(provider, keyName){
  const name = String(keyName || "").trim() || gwKiKeyName(provider);
  if (!name) return "";
  try {
    if (typeof store === "undefined" || !store) return "";
    const keys = gwKiKeys(), namen = [name], kanonisch = gwKiKeyName(provider);
    if (kanonisch && kanonisch !== name) namen.push(kanonisch);
    for (const n of namen){
      if (Object.prototype.hasOwnProperty.call(keys, n)) return typeof keys[n] === "string" ? keys[n].trim() : "";
      for (const alias of GW_KI_KEY_ALIASES[n] || []) if (typeof keys[alias] === "string" && keys[alias].trim()) return keys[alias].trim();
    }
    for (const n of namen){
      const legacy = GW_KI_LEGACY_KEYS[n];
      const value = legacy ? String(store.get(legacy) || "").trim() : "";
      if (value) return value;
    }
    return "";
  } catch (e) { return ""; }
}
/* Löschen entfernt den Schlüssel überall: gemeinsamer Name, alte Kurznamen und Altfeld (#1868). */
function gwKiKeyForWrite(provider, key, keyName){
  const name = String(keyName || "").trim() || gwKiKeyName(provider);
  if (!name) return false;
  const ok = gwKiKeyWrite(name, key);
  try {
    if (typeof store !== "undefined" && store){
      const keys = gwKiKeys(); let changed = false;
      for (const alias of GW_KI_KEY_ALIASES[name] || []) if (Object.prototype.hasOwnProperty.call(keys, alias)){ delete keys[alias]; changed = true; }
      if (changed) store.set(GW_KI_KEYS, JSON.stringify(keys));
    }
  } catch (e) { /* Die gemeinsame Ablage bleibt gültig. */ }
  return ok;
}
function gwKiKeys(){
  try {
    if (typeof store === "undefined" || !store) return {};
    const value = JSON.parse(store.get(GW_KI_KEYS) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch (e) { return {}; }
}
function gwKiKey(name, legacy){
  try {
    if (typeof store === "undefined" || !store) return "";
    const keys = gwKiKeys();
    if (Object.prototype.hasOwnProperty.call(keys, name)) return typeof keys[name] === "string" ? keys[name].trim() : "";
    const old = legacy || GW_KI_LEGACY_KEYS[name];
    return old ? String(store.get(old) || "").trim() : "";
  } catch (e) { return ""; }
}
function gwKiKeyWrite(name, key, legacy){
  const value = String(key || "").trim();
  try {
    if (typeof store === "undefined" || !store || !/^[A-Za-z][A-Za-z0-9_]*$/.test(String(name || ""))) return false;
    const keys = gwKiKeys(), old = legacy || GW_KI_LEGACY_KEYS[name];
    if (value || old) keys[name] = value; else delete keys[name];
    store.set(GW_KI_KEYS, JSON.stringify(keys));
    let oldCleared = !old;
    if (old) { try { store.set(old, ""); oldCleared = true; } catch (e) { /* Der leere gemeinsame Eintrag verhindert den Rückfall. */ } }
    if (!value && oldCleared && old) {
      delete keys[name];
      try { store.set(GW_KI_KEYS, JSON.stringify(keys)); } catch (e) { /* Der sichere Leer-Eintrag bleibt bestehen. */ }
    }
    return value !== "";
  } catch (e) { return false; }
}

const GW_AI = {
  providers: {},
  operations: GW_AI_OPERATIONS,
  statuses: GW_AI_STATUSES,
  errorClasses: GW_AI_ERROR_CLASSES,
  usageFields: GW_AI_USAGE_FIELDS,
  models: GW_AI_DEFAULT_MODELS,
  defaultModels: GW_AI_DEFAULT_MODELS,

  register(provider, adapter) {
    const id = String(provider || "").trim();
    if (!/^[a-z][a-z0-9_-]*$/.test(id)) throw new Error("GW_AI: ungültiger Anbietername: " + id);
    if (!adapter || typeof adapter !== "object") throw new Error("GW_AI: Adapter fehlt: " + id);
    if (this.providers[id]) throw new Error("GW_AI: Anbieter bereits registriert: " + id);
    this.providers[id] = adapter;
    return adapter;
  },

  get(provider) { return this.providers[String(provider || "")] || null; },
  has(provider) { return Boolean(this.get(provider)); },
  list() { return Object.keys(this.providers); },

  errorClass(error) {
    const code = String((error && (error.code || error.error_code)) || "").toLowerCase();
    if (code.includes("capability_missing") || code.includes("capability-missing")) return "capability_missing";
    if (code.includes("quota")) return "quota";
    if (code.includes("budget")) return "budget";
    if (code.includes("rate") || code.includes("limit")) return "rate_limit";
    if (code.includes("auth") || code.includes("forbidden") || code.includes("unauthorized")) return "auth";
    const status = Number(error && (error.status || error.statusCode));
    if (status === 401 || status === 403) return "auth";
    if (status === 402) return "budget";
    if (status === 429) return "rate_limit";
    if (status >= 500 || status === 0) return "unavailable";
    if (status >= 400) return "invalid";
    return "unknown";
  },

  usage(values) {
    const out = {};
    for (const key of GW_AI_USAGE_FIELDS) {
      if (values && values[key] !== undefined && values[key] !== null) out[key] = values[key];
    }
    return out;
  },

  quota(values) {
    const out = {};
    for (const key of ["used_today", "daily_limit", "remaining", "reset_at"]) {
      if (values && values[key] !== undefined && values[key] !== null) out[key] = values[key];
    }
    return out;
  },

  cost(values, prices) {
    const usage = this.usage(values || {});
    if (usage.cost_usd !== undefined) return usage.cost_usd;
    const input = Number(prices && prices.input), output = Number(prices && prices.output);
    const tin = Number(usage.input_tokens), tout = Number(usage.output_tokens);
    if (![input, output, tin, tout].every(Number.isFinite)) return null;
    return Math.round(((tin * input + tout * output) / 1000000) * 1e6) / 1e6;
  },

  result(operation, status, external_ids, usage, extra) {
    const out = {operation, status, external_ids: external_ids || {}, usage: this.usage(usage || {})};
    if (extra && extra.error_class) out.error_class = extra.error_class;
    if (extra && extra.message) out.message = extra.message;
    if (extra && extra.capabilities) out.capabilities = extra.capabilities;
    return out;
  }
};
