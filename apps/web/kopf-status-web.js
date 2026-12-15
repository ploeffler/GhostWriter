/* Kopfzeile: Status der KI-Verbindungen (#1324). Nutzt den vorhandenen Zustand aus `kiStatus()`;
   keine zusätzlichen Netzabfragen, keine Schlüssel. Groß: Verbindung und Modell, klein: nur die Lampe. */
function kiHeaderState(){
  let st;
  try { st = typeof kiStatus === "function" ? kiStatus() : {state:"none", text:"KI nicht eingerichtet"}; }
  catch (e) { st = {state:"err", text:(e && e.message) || "KI-Status nicht lesbar"}; }
  let state = st && st.state ? st.state : "none", text = String((st && st.text) || "");
  if (typeof OH_CHECK !== "undefined" && OH_CHECK && OH_CHECK.state === "busy") state = "busy";
  if (state === "warn" && /kein Schlüssel|nicht konfiguriert|nicht eingerichtet|unbekannt/i.test(text)) state = "none";
  else if (state === "warn") state = "err";
  if (state === "none" && !text) text = "KI nicht eingerichtet";
  return {state, text};
}
function kiHeaderLabel(state){
  return state === "ok" ? "verbunden" : state === "err" ? "Fehler" : state === "busy" ? "wird geprüft" : "nicht verbunden";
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
