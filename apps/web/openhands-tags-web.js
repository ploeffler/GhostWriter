/* #1734: Cloud-Starts kennen kein tags-Feld. Erst nach dem Start am Agent-Ressourcepfad
   vorhandene Tags lesen und zusammenführen (offizielles cookbook/conversation-tags).
   Best effort, kein neuer Start/Retry bei Fehlern; keine atomare Fremdschreiber-Garantie. */
let OH_TAG_LAST = {state:"none", text:"", id:""};
function ohTagValue(value){
  if (typeof value !== "string" && typeof value !== "number") return "";
  const s = String(value).trim();
  if (!s || /(?:sk[-_]|bearer|api[-_]?key|password|secret|https?:|@)/i.test(s)) return "";
  return Array.from(s.toLowerCase().replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue").replace(/ß/g,"ss")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9._-]+/g,"-").replace(/^-+|-+$/g,""))
    .slice(0,256).join("");
}
function ohTagsBuild(values){
  const tags = {}, allowed = ["release","webapp","buch","serie","kapitel","auftrag","rolle","figur","verbindung","stand","sprache"];
  for (const key of allowed){
    const value = ohTagValue(values && values[key]);
    if (value) tags[key] = value;
  }
  return tags;
}
/* Snapshot vor dem POST: späterer Konto-/Buchwechsel darf keine fremden Werte eintragen.
   Rollen sind feste Funktionsnamen, nie Figurenname/Prompt. Unsichere Figuren-Slugs entfallen. */
function ohTagsContext(opts){
  const o = opts || {}, s = typeof S !== "undefined" ? S : {}, p = s.cfg && s.cfg.project || {};
  const app = typeof APP_VERSION !== "undefined" ? APP_VERSION : "";
  const repoVersion = typeof VER !== "undefined" && VER.repo === s.owner + "/" + s.repo ? VER.ver : "";
  const chapter = Number.isInteger(s.chap) && s.chap >= 0 ? s.chap + 1 : "";
  const series = ((s.lib && s.lib.series) || []).find(x => x && Array.isArray(x.volumes) && s.book && x.volumes.includes(s.book.branch));
  const values = {release:repoVersion || app, webapp:app, buch:s.book && String(s.book.branch || "").replace(/^buch\//,""),
    serie:series && series.id, kapitel:o.kapitel || chapter, auftrag:o.auftrag,
    rolle:o.rolle, verbindung:o.model ? "openhands-" + o.model : "openhands", sprache:p.language || "de"};
  if (/^(?:[0-9]+|[0-9a-f]{8}-[0-9a-f-]{27,})$/i.test(String(o.figur || ""))) values.figur = o.figur;
  if (["entwurf","in-pruefung","uebernommen"].includes(o.stand)) values.stand = o.stand;
  return ohTagsBuild(values);
}
function ohTagAgentUrl(raw, id){
  const u = new URL(raw);
  if (u.protocol !== "https:" || !u.hostname.endsWith(".all-hands.dev") || u.username || u.password || u.port || u.search || u.hash
      || !/^\/api\/conversations\/[a-f0-9-]+$/i.test(u.pathname)
      || u.pathname.split("/").pop().replace(/-/g,"").toLowerCase() !== String(id).replace(/-/g,"").toLowerCase()) throw new Error("Tag-Adresse nicht erlaubt.");
  return u.href;
}
async function ohTagsApply(id, tags){
  tags = ohTagsBuild(tags);
  if (!id || !tags || !Object.keys(tags).length) return {state:"none", id:id || "", text:""};
  let ctl, timer;
  try {
    ctl = new AbortController(); timer = setTimeout(() => ctl.abort(), 10000);
    const data = await ohFetch("/api/v1/app-conversations?ids=" + encodeURIComponent(id), {signal:ctl.signal});
    const items = Array.isArray(data) ? data : data && data.items || [];
    const conv = items.find(c => c && String(c.id).replace(/-/g,"") === String(id).replace(/-/g,""));
    if (!conv || !conv.conversation_url || !conv.session_api_key) throw new Error("Agent nicht bereit.");
    const url = ohTagAgentUrl(conv.conversation_url, String(conv.id));
    const request = async (method, body) => {
      const r = await fetch(url, {method, signal:ctl.signal, cache:"no-store", credentials:"omit", redirect:"error",
        headers:{"X-Session-API-Key":conv.session_api_key, "Content-Type":"application/json"}, ...(body ? {body:JSON.stringify(body)} : {})});
      if (!r.ok) throw new Error("Tag-Aufruf abgelehnt.");
      return r.json();
    };
    const current = await request("GET");
    if (!current || !current.tags || typeof current.tags !== "object" || Array.isArray(current.tags)) throw new Error("Tag-Stand nicht lesbar.");
    const merged = {...current.tags, ...ohTagsBuild(tags)};
    await request("PATCH", {tags:merged});
    const saved = await request("GET");
    if (!saved || !saved.tags || Object.keys(tags).some(k => saved.tags[k] !== tags[k])) throw new Error("Tags nicht bestätigt.");
    OH_TAG_LAST = {state:"ok", id, text:"Konversationstags am Gesprächsraum bestätigt."};
  } catch (e) {
    /* Keine URL, API-Antwort oder Ausnahme ausgeben: sie könnte Session-Zugang enthalten. */
    OH_TAG_LAST = {state:"warn", id, text:"Das Gespräch ist gestartet; die Konversationstags konnten nicht bestätigt werden. Es wird kein zweites Gespräch gestartet."};
    if (typeof OH_LAST !== "undefined") OH_LAST.warn = OH_TAG_LAST.text;
  } finally { clearTimeout(timer); }
  return {...OH_TAG_LAST};
}
if (typeof GW_PORTS !== "undefined") GW_PORTS.openhandsTags = {status:() => ({...OH_TAG_LAST})};
