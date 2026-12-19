/* Sandbox-Wächter (#1408, Q395): Zustand der Sandbox einer Bibliothek prüfen und eine pausierte Sandbox wecken,
   bevor der Buch-Anker (`buch-anker-web.js`) ein Gespräch baut oder sendet. Kein Anlegen, kein Löschen, kein
   Dauerlauf: geprüft wird nur, wenn ohnehin gesendet wird; das Vorwärmen beim Tabwechsel bleibt `vorwaermen-web.js`. */
function sandboxWachText(state){
  switch (String(state || "").toLowerCase()){
    case "running": return "Sandbox ist bereit.";
    case "starting": return "Sandbox startet noch.";
    case "paused": return "Sandbox ist pausiert und wird geweckt.";
    case "missing": return "Sandbox ist nicht mehr vorhanden.";
    case "none": return "Für dieses Buch gibt es noch keine Sandbox.";
    default: return "Zustand der Sandbox unbekannt.";
  }
}
function sandboxWachWeckenNoetig(state){ return String(state || "").toLowerCase() === "paused"; }
/* Weckt nur, wenn die Sandbox pausiert ist, und meldet den Zustand danach. Fehler bleiben still: der Aufrufer
   entscheidet, ob er trotzdem sendet (OpenHands setzt beim Senden selbst fort). */
async function sandboxWachPruefen(anker){
  const rec = anker || (typeof ohAnchorGet === "function" ? ohAnchorGet(typeof ohSandboxKey === "function" ? ohSandboxKey() : "") : null);
  if (!rec || !rec.sandbox_id) return {state:"none", sandbox_id:"", text:sandboxWachText("none")};
  let st;
  try { st = await ohSandboxState(rec); } catch (e) { return {state:"unbekannt", sandbox_id:rec.sandbox_id, text:sandboxWachText("")}; }
  const state = (st && st.state) || "unbekannt";
  if (!sandboxWachWeckenNoetig(state)) return {state, sandbox_id:(st && st.sandbox_id) || rec.sandbox_id, text:sandboxWachText(state)};
  try { await ohSandboxResume(rec.sandbox_id); return {state:"running", sandbox_id:rec.sandbox_id, text:sandboxWachText("running"), geweckt:true}; }
  catch (e) { return {state, sandbox_id:rec.sandbox_id, text:"Sandbox ließ sich nicht wecken; sie wird beim Senden fortgesetzt.", geweckt:false, fehler:(e && e.message) || ""}; }
}
