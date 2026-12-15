/* Kopfzeile: Status der KI-Verbindungen (#1324). Nutzt den vorhandenen Zustand aus `kiStatus()` und
   den lokalen Konversations-/Sandboxzustand; keine zusätzlichen Netzabfragen, keine Schlüssel.
   Groß: Verbindung, Modell und Zustand, klein: nur die Lampe. */
function kiHeaderProvider(st){
  try { if (typeof kiProvider === "function"){ const p = kiProvider(); if (p && p.provider) return String(p.provider); } } catch (e) {}
  return /^OpenHands\b/i.test(String((st && st.text) || "")) ? "openhands" : "";
}
function kiHeaderCheck(){
  try { if (typeof ohCheckGet === "function"){ const c = ohCheckGet(); if (c) return c; } } catch (e) {}
  return typeof OH_CHECK !== "undefined" ? OH_CHECK : null;
}
function kiHeaderConv(){
  try { if (typeof ohSessionConv === "function") return ohSessionConv(); } catch (e) {}
  try { if (typeof ohConv === "function") return ohConv(); } catch (e) {}
  return null;
}
/* Grün ist nur eine wache, aktive Konversation (#1324, Entscheidung 15.12.2026).
   Schlafend, nicht gestartet oder nur ein Schlüssel sind grau; starten/prüfen ist gelb, Fehler rot. */
function kiHeaderConversation(st){
  const chk = kiHeaderCheck() || {}, text = String((st && st.text) || "OpenHands");
  if (chk.state === "busy") return {state:"busy", text:"OpenHands wird geprüft …"};
  if (chk.state === "err") return {state:"err", text:"OpenHands: " + (chk.text || "Fehler")};
  if (typeof OH_LAST !== "undefined" && OH_LAST && OH_LAST.state === "err") return {state:"err", text:"OpenHands: " + (OH_LAST.text || "Fehler")};
  if (!kiHeaderConv()) return {state:"none", text:text + " · nicht gestartet"};
  const sb = String(chk.sandbox || "").toLowerCase();
  if (sb === "running") return {state:"ok", text:text + " · aktiv"};
  if (sb === "paused") return {state:"none", text:text + " · schlafend"};
  if (sb === "starting") return {state:"busy", text:text + " · startet"};
  if (sb === "error") return {state:"err", text:text + " · Fehler"};
  if (sb === "missing") return {state:"none", text:text + " · Sandbox fehlt"};
  if (sb === "none") return {state:"none", text:text + " · nicht gestartet"};
  return {state:"none", text:text + " · Zustand unbekannt"};
}
function kiHeaderState(){
  let st;
  try { st = typeof kiStatus === "function" ? kiStatus() : {state:"none", text:"KI nicht eingerichtet"}; }
  catch (e) { st = {state:"err", text:(e && e.message) || "KI-Status nicht lesbar"}; }
  const state = st && st.state ? st.state : "none", text = String((st && st.text) || "");
  if (state === "err") return {state:"err", text:text || "KI-Fehler"};
  if (state === "busy") return {state:"busy", text:text || "wird geprüft"};
  if (state === "warn"){
    if (/kein Schlüssel|nicht konfiguriert|nicht eingerichtet|unbekannt/i.test(text)) return {state:"none", text:text || "nicht konfiguriert"};
    return {state:"err", text:text || "Fehler"};
  }
  if (state === "none") return {state:"none", text:text || "KI nicht eingerichtet"};
  if (state === "ok"){
    if (kiHeaderProvider(st) === "openhands") return kiHeaderConversation(st);
    return {state:"none", text:text + " · keine aktive Konversation"};
  }
  return {state:"none", text:text || "KI nicht eingerichtet"};
}
function kiHeaderLabel(state){
  return state === "ok" ? "aktiv" : state === "err" ? "Fehler" : state === "busy" ? "startet oder wird geprüft" : "nicht aktiv";
}
function kiHeaderRender(){
  const btn = typeof document !== "undefined" && document.getElementById ? document.getElementById("kistatus") : null;
  if (!btn) return null;
  const h = kiHeaderState(), label = kiHeaderLabel(h.state), text = h.text || label;
  btn.dataset.state = h.state;
  btn.title = "KI-Verbindung: " + label + " · " + text + " · Klicken für Einstellungen";
  btn.setAttribute("aria-label", "KI-Verbindung: " + label + ". " + text + ". Klicken für die KI-Einstellungen.");
  const span = btn.querySelector && btn.querySelector(".kistatus-text");
  if (span) span.textContent = text;
  return h;
}
function kiHeaderOpen(){
  if (typeof GW_PORTS !== "undefined" && GW_PORTS.views && GW_PORTS.views.settings) return GW_PORTS.views.settings("ki");
  if (typeof show === "function") return show("settings", "ki");
}
function kiHeaderInit(){
  const btn = typeof document !== "undefined" && document.getElementById ? document.getElementById("kistatus") : null;
  if (!btn || btn.dataset.kibound) return;
  btn.dataset.kibound = "1";
  btn.addEventListener("click", kiHeaderOpen);
}
if (typeof GW_PORTS !== "undefined"){
  const prev = GW_PORTS.afterRender;
  GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); kiHeaderRender(); };
}
if (typeof document !== "undefined" && document.addEventListener){
  document.addEventListener("DOMContentLoaded", () => { kiHeaderInit(); kiHeaderRender(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) kiHeaderRender(); });
}
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("focus", kiHeaderRender);
kiHeaderInit();
kiHeaderRender();
