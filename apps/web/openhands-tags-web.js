/* #1734: Der Cloud-Start (POST /api/v1/app-conversations) kennt kein tags-Feld. Erst nach bestätigtem
   Start werden die Tags am Agent-Ressourcepfad gelesen und zusammengeführt (offizielles
   cookbook/conversation-tags): Cloud-GET ?ids= liefert conversation_url und session_api_key, dann
   Agent-GET, Agent-PATCH und Agent-GET zur Bestätigung. Best effort: ein Fehler ergibt eine Warnung,
   nie einen zweiten Start, und gibt weder Adresse noch Sitzungsschlüssel aus. */
const OH_TAGS_KEYS = ["auftrag", "buch", "figur", "release", "rolle", "serie", "sprache", "verbindung", "webapp"];
const OH_TAGS_AUFTRAEGE = ["buchanker", "buchsitzung", "figurengespraech", "sandboxanker"];
const OH_TAGS_ROLLEN = ["anker", "buch", "figur", "sandbox"];
let OH_TAG_LAST = {state:"none", text:"", id:""};
/* Kleinschreibung, Umlaute ersetzt, nur lesbare Zeichen, höchstens 256 Zeichen (Grenze des Agenten).
   Zugangsdaten und Adressen fallen weg, damit kein Geheimnis und keine fremde URL in einem Tag landet. */
function ohTagValue(value){
  if (typeof value !== "string" && typeof value !== "number") return "";
  const s = String(value).trim();
  if (!s || /(?:sk[-_]|bearer|api[-_]?key|password|secret|token|https?:|@)/i.test(s)) return "";
  return Array.from(s.toLowerCase().replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue").replace(/ß/g,"ss")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, ""))
    .slice(0, 256).join("");
}
function ohTagsBuild(values){
  const tags = {}, v = values || {};
  for (const key of OH_TAGS_KEYS){ const value = ohTagValue(v[key]); if (value) tags[key] = value; }
  return tags;
}
/* Stand vor dem POST als feste Kopie: ein späterer Konto- oder Buchwechsel ändert den Auftrag nicht mehr.
   Auftrag und Rolle sind feste Kennwerte, nie Prompt- oder Figurennamen; unsichere Figurenkennungen entfallen. */
function ohTagsContext(opts){
  const o = opts || {}, s = typeof S !== "undefined" && S ? S : {}, p = (s.cfg && s.cfg.project) || {};
  const app = typeof APP_VERSION !== "undefined" ? APP_VERSION : "";
  const repoVersion = typeof VER !== "undefined" && VER.repo === s.owner + "/" + s.repo ? VER.ver : "";
  const series = ((s.lib && s.lib.series) || []).find(x => x && Array.isArray(x.volumes) && s.book && x.volumes.includes(s.book.branch));
  const values = {release:repoVersion || app, webapp:app, buch:s.book && String(s.book.branch || "").replace(/^buch\//, ""),
    serie:series && series.id, verbindung:"openhands" + (o.model ? "-" + o.model : ""), sprache:p.language || "de"};
  if (OH_TAGS_AUFTRAEGE.includes(o.auftrag)) values.auftrag = o.auftrag;
  if (OH_TAGS_ROLLEN.includes(o.rolle)) values.rolle = o.rolle;
  if (/^(?:[0-9]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(String(o.figur || ""))) values.figur = o.figur;
  return ohTagsBuild(values);
}
/* Nur der Agent-Ressourcepfad dieser einen Konversation: kein fremder Wirt, kein Zusatz in der Adresse,
   keine Zugangsdaten in der Adresse. */
function ohTagAgentUrl(raw, id){
  const u = new URL(raw), same = s => String(s).replace(/-/g, "").toLowerCase();
  if (u.protocol !== "https:" || !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.all-hands\.dev$/i.test(u.hostname)
      || u.username || u.password || u.port || u.search || u.hash
      || !/^\/api\/conversations\/[a-z0-9-]+$/i.test(u.pathname)
      || same(u.pathname.split("/").pop()) !== same(id)) throw new Error("Tag-Adresse nicht erlaubt.");
  return u.href;
}
async function ohTagsApply(id, tags){
  const clean = ohTagsBuild(tags);
  if (!id || !Object.keys(clean).length) return {state:"none", id:id || "", text:""};
  let ctl, timer;
  try {
    ctl = new AbortController(); timer = setTimeout(() => ctl.abort(), 10000);
    const data = await ohFetch("/api/v1/app-conversations?ids=" + encodeURIComponent(id), {signal:ctl.signal});
    const items = Array.isArray(data) ? data : (data && (data.items || data.app_conversations)) || [];
    const conv = items.find(c => c && String(c.id).replace(/-/g, "") === String(id).replace(/-/g, ""));
    if (!conv || !conv.conversation_url || !conv.session_api_key) throw new Error("Agent nicht bereit.");
    const url = ohTagAgentUrl(conv.conversation_url, String(conv.id));
    const call = async (method, body) => {
      const r = await fetch(url, {method, signal:ctl.signal, cache:"no-store", credentials:"omit", redirect:"error",
        headers:{"X-Session-API-Key":conv.session_api_key, "Content-Type":"application/json"}, ...(body ? {body:JSON.stringify(body)} : {})});
      if (!r || !r.ok) throw new Error("Tag-Aufruf abgelehnt.");
      return r.json();
    };
    const current = await call("GET");
    if (!current || !current.tags || typeof current.tags !== "object" || Array.isArray(current.tags)) throw new Error("Tag-Stand nicht lesbar.");
    await call("PATCH", {tags:{...current.tags, ...clean}});   // PATCH ersetzt die ganze Map, deshalb zusammenführen
    const saved = await call("GET");                           // der Agent ist maßgeblich, die Cloud hinkt nach
    if (!saved || !saved.tags || Object.keys(clean).some(k => saved.tags[k] !== clean[k])) throw new Error("Tags nicht bestätigt.");
    OH_TAG_LAST = {state:"ok", id, text:"Konversationstags am Gespräch bestätigt."};
  } catch (e) {
    /* Weder Adresse noch Antwort ausgeben: beides kann den Sitzungsschlüssel enthalten. */
    OH_TAG_LAST = {state:"warn", id, text:"Das Gespräch ist gestartet; die Konversationstags konnten nicht bestätigt werden. Es wird kein zweites Gespräch gestartet."};
    if (typeof OH_LAST !== "undefined" && OH_LAST) OH_LAST.warn = OH_TAG_LAST.text;
  } finally { clearTimeout(timer); }
  return {...OH_TAG_LAST};
}
if (typeof GW_PORTS !== "undefined") GW_PORTS.openhandsTags = {status:() => ({...OH_TAG_LAST})};
