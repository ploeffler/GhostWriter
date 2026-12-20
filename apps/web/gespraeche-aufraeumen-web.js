/* Alte Gespräche nach Frist löschen (#1509). Gespräche sind flüchtig, Buchinhalte bleiben im Repository:
   gelöscht wird nur, was zur Bibliothek gehört, älter als die Frist und nicht in Arbeit ist. Der Anker bleibt
   der Griff zur Sandbox und wird ausgenommen; Sandboxes und Sitzungssicherungen in Git bleiben unberührt. */
const GW_CLEAN_DAYS_KEY = "gw.ki.cleanup.days", GW_CLEAN_AT_KEY = "gw.ki.cleanup.at", GW_CLEAN_FRISTEN = [30, 90, 180, 0];
let GW_CLEAN_MSG = "", GW_CLEAN_RUN = null;
function gwCleanDays(){ const raw = store.get(GW_CLEAN_DAYS_KEY); if (raw == null || raw === "") return 30; const n = Number(raw); return GW_CLEAN_FRISTEN.includes(n) ? n : 30; }
function gwCleanSetDays(n){ const v = Number(n); store.set(GW_CLEAN_DAYS_KEY, String(GW_CLEAN_FRISTEN.includes(v) ? v : 30)); return gwCleanDays(); }
function gwCleanText(){ return gwCleanDays() ? "Gespräche älter als " + gwCleanDays() + " Tage werden aufgeräumt." : "Gespräche werden nie automatisch gelöscht."; }
function gwCleanMessage(){ return GW_CLEAN_MSG; }
function gwCleanAt(c){
  const t = Date.parse((c && (c.updated_at || c.last_activity_at || c.created_at)) || 0);
  return Number.isFinite(t) ? t : 0;
}
function gwCleanRunning(c){ return /^(running|pending|starting|queued|waiting)$/i.test(String((c && (c.execution_status || c.status)) || "")); }
function gwCleanForeign(c){
  const repo = String((c && (c.selected_repository || (c.repository && c.repository.full_name))) || "");
  return !!repo && repo !== ohSandboxKey();
}
/* Ab etwa 22 Gesprächen bricht die Sandbox beim Anlegen neuer Arbeitsordner ab (Konto-Vorprüfung V3, #1581).
   Alte Gespräche allein schaffen keinen Platz, weil der Ordner bleibt (V3); deshalb nennt die Meldung den Stand. */
const GW_CLEAN_GRENZE = 22;
function gwCleanZuviele(n){ return Number(n) >= GW_CLEAN_GRENZE; }
function gwCleanVollText(n){
  return "Die Sandbox der Bibliothek hat " + n + " Gespräche; ab etwa " + GW_CLEAN_GRENZE
    + " bricht das Anlegen neuer Arbeitsordner ab. Alte Gespräche schaffen keinen Platz: In den Einstellungen › KI steht im Block „Sandbox und Verbindungscheck“ der Knopf „Neu initialisieren“ (neue Sandbox, frischer Klon; fragt vorher).";
}
/* Auswahl ohne Netz: nur alte, unbenutzte Gespräche der Bibliothek; der Anker bleibt. */
function gwCleanPick(items, now, anchorId){
  const days = gwCleanDays();
  if (!days) return [];
  const frist = now - days * 86400000;
  return (items || []).filter(c => {
    const id = c && (c.id || c.app_conversation_id);
    if (!id || id === anchorId) return false;
    if (gwCleanRunning(c) || gwCleanForeign(c)) return false;
    const at = gwCleanAt(c);
    return !!at && at < frist;
  });
}
async function gwCleanRun(){
  if (!ohKey() || !S.book) return 0;
  await ohConsentLoad();
  if (!ohConsentOk()) return 0;
  const anchor = ohAnchorGet(ohSandboxKey());
  if (!anchor || !anchor.sandbox_id) return 0;
  const items = await ohSandboxSessionList(anchor.sandbox_id);
  let n = 0;
  for (const c of gwCleanPick(items, Date.now(), anchor.conversation_id)){
    const id = c.id || c.app_conversation_id;
    try { await ohFetch("/api/v1/app-conversations/" + encodeURIComponent(id), {method:"DELETE"}); }
    catch (e) { continue; }   // still: der Eintrag bleibt für den nächsten Versuch
    if (typeof ohForget === "function") ohForget(id);
    if (typeof ohFigureDel === "function") ohFigureDel(id);
    n++;
  }
  if (n) GW_CLEAN_MSG = (n === 1 ? "1 altes Gespräch gelöscht" : n + " alte Gespräche gelöscht")
    + "; die Buchinhalte bleiben im Repository. Der Arbeitsordner in der Sandbox bleibt, bis sie neu aufgebaut wird.";
  const rest = (items ? items.length : 0) - n;
  if (gwCleanZuviele(rest)) GW_CLEAN_MSG = (GW_CLEAN_MSG ? GW_CLEAN_MSG + " " : "") + gwCleanVollText(rest);
  store.set(GW_CLEAN_AT_KEY, String(Date.now()));
  return n;
}
function gwCleanDue(now){
  const at = Number(store.get(GW_CLEAN_AT_KEY));
  return !(Number.isFinite(at) && at > 0 && (now || Date.now()) - at < 86400000);
}
/* Nach dem Anmelden einmal pro Tag im Hintergrund; Login und Oberfläche warten nicht. */
function gwCleanMaybe(){
  if (typeof S === "undefined" || !S.book || !ohKey()) return Promise.resolve(0);
  if (typeof document !== "undefined" && document.hidden) return Promise.resolve(0);
  if (!ohConsentOk() || !gwCleanDue()) return Promise.resolve(0);
  if (GW_CLEAN_RUN) return GW_CLEAN_RUN;
  const start = () => {
    GW_CLEAN_RUN = gwCleanRun().catch(() => 0).then(n => { GW_CLEAN_RUN = null; return n; });
    return GW_CLEAN_RUN;
  };
  if (typeof requestIdleCallback === "function") return new Promise(r => requestIdleCallback(() => r(start()), {timeout:5000}));
  return new Promise(r => setTimeout(() => r(start()), 3000));
}
if (typeof GW_PORTS !== "undefined"){
  const prev = GW_PORTS.afterRender;
  GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); gwCleanMaybe(); };
}
/* Zurück im Tab zählt wie ein neuer Anlauf (#1509); die Drosselung auf einen Lauf je Tag bleibt. */
if (typeof document !== "undefined" && document && typeof document.addEventListener === "function")
  document.addEventListener("visibilitychange", () => document.hidden ? Promise.resolve(0) : gwCleanMaybe());
