/* Kopfzeile: Status der KI-Verbindung (#1324, #1386). Quelle sind die Zustände der Verbindung aus
   `GW_PORTS.ai` (Q328/#1390) und der vorhandene Zustand aus `kiStatus()`; keine zusätzlichen Netzabfragen, keine Schlüssel.
   Vier Zustände auf einen Blick: nicht eingerichtet (gelb), bereit und nicht gestartet (grau), läuft (grün),
   Fehler (rot); dazwischen „startet oder wird geprüft“ (blau).
   Die Textzeile nennt den Zustand kurz und vollständig (#1487): „OpenHands: verbunden, Sandbox schläft“.
   Der Modellname steht nur im Tooltip, damit nichts abgeschnitten wird; groß: Text, klein: nur die Lampe. */
function kiHeaderProvider(st){
  try {
    const p = typeof kiAktivProvider === "function" ? kiAktivProvider() : (typeof kiProvider === "function" ? kiProvider() : null);
    if (p && p.provider) return String(p.provider);
  } catch (e) {}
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
/* Verbindung statt Schlüssel (#1386): Der Anschluss für Läufe sagt über `capabilities()`, ob eine Verbindung steht.
   Fehlt der Anschluss ganz (ältere Clients), entscheidet allein `kiStatus()`; so bleibt dort nichts fälschlich gelb. */
function kiHeaderConnection(){
  try {
    const ai = typeof GW_PORTS !== "undefined" ? GW_PORTS.ai : null;
    if (ai && typeof ai.capabilities === "function"){ const c = ai.capabilities(); return {caps: c && typeof c === "object" ? c : null}; }
  } catch (e) {}
  return {caps: null, unknown: true};
}
/* Bereit ist die Verbindung, wenn der Anschluss Fähigkeiten meldet; ältere Clients ohne Anschluss bleiben bei `kiStatus()`. */
const kiHeaderReady = conn => !!(conn && (conn.caps || conn.unknown));
/* „nicht eingerichtet“ gehört in die Textzeile; der Grund (kein Schlüssel, nur auf diesem Gerät) bleibt davor erhalten. */
function kiHeaderSetupText(text){
  const t = String(text || "").trim();
  if (/nicht eingerichtet/i.test(t)) return t;
  const base = t.replace(/\s*·\s*kein Schlüssel.*$/i, "").trim();
  return (base ? base + " · " : "") + "nicht eingerichtet";
}
/* Grün ist nur eine wache, aktive Konversation (#1324, Entscheidung 15.12.2026, #1386).
   Bereit ohne Sitzung ist grau; nicht eingerichtet ist gelb; starten/prüfen ist blau, Fehler rot. */
/* Kurz und eindeutig (#1487): Zustand direkt nach dem Anbieternamen, Modell nur im Tooltip (`detail`). */
function kiHeaderLine(phrase){ return "OpenHands: " + phrase; }
/* Dieselben Zustandsworte wie im Reiter KI (#1487): „Sandbox schläft“ statt „pausiert“ an einer Stelle gepflegt.
   Die Ersatzworte greifen nur, wenn das Modul allein geladen ist; der Test vergleicht beide Fassungen. */
function kiSbWort(st){
  if (typeof ohSandboxWort === "function") return ohSandboxWort(st);
  return st === "running" ? "läuft" : st === "paused" ? "schläft" : st === "starting" ? "startet" : st === "error" ? "Fehler" : st === "missing" ? "nicht mehr vorhanden" : st === "none" ? "keine" : "unbekannt";
}
/* Grund eines gescheiterten automatischen Aufbaus (#1487): Kontingent, doppelter Anker oder Fehler gehören in die
   Kopfzeile, nicht nur in den KI-Bereich der Einstellungen. */
function kiHeaderAuto(){
  try { if (typeof OH_AUTO !== "undefined" && OH_AUTO && OH_AUTO.text) return OH_AUTO; } catch (e) {}
  return null;
}
function kiHeaderConversation(st, conn){
  const chk = kiHeaderCheck() || {}, text = String((st && st.text) || "OpenHands"), sb = String(chk.sandbox || "").toLowerCase();
  /* #1487: Bei grauer Lampe sagt der Tooltip, was als Nächstes passiert – sonst liest sich
     „Sandbox schläft“ wie „keine Verbindung“. */
  const out = (state, phrase, hinweis) => ({state, text:kiHeaderLine(phrase), detail:text + " · " + phrase, hinweis:hinweis || ""});
  if (chk.state === "busy") return out("busy", "wird geprüft");
  if (chk.state === "err") return {state:"err", text:kiHeaderLine("Fehler"), detail:text + " · " + (chk.text || "Fehler")};
  if (typeof OH_LAST !== "undefined" && OH_LAST && OH_LAST.state === "err") return {state:"err", text:kiHeaderLine("Fehler"), detail:text + " · " + (OH_LAST.text || "Fehler")};
  if (sb === "error") return out("err", "Fehler");
  if (sb === "missing") return out("warn", "Sandbox fehlt – anlegen?", "„Sandbox anlegen“ im Reiter KI nennt Bibliothek, Buch, Repository, Branch und Kosten.");
  if (sb === "starting") return out("busy", "verbunden, Sandbox " + kiSbWort("starting"));
  if (!kiHeaderConv()){
    const auto = kiHeaderAuto(), astate = String((auto && auto.state) || "");
    if (astate === "error") return {state:"err", text:kiHeaderLine("Fehler"), detail:text + " · " + auto.text};
    if (astate === "quota") return {state:"warn", text:kiHeaderLine("Kontingent erschöpft"), detail:text + " · " + auto.text};
    if (astate === "conflict") return {state:"warn", text:kiHeaderLine("Anker doppelt"), detail:text + " · " + auto.text};
    /* #1677: Fehlt die Sandbox, sagt die Kopfzeile, was zu tun ist; angelegt wird nur über den Knopf im KI-Bereich. */
    if (astate === "none") return out("idle", "keine Sandbox – anlegen?", "„Sandbox anlegen“ im Reiter KI nennt Bibliothek, Buch, Repository, Branch und Kosten.");
    return kiHeaderReady(conn) ? out("idle", "verbunden, nicht gestartet", "Beim ersten Senden wird die Sitzung angelegt.")
      : {state:"warn", text:kiHeaderSetupText(text), detail:text + " · nicht eingerichtet"};
  }
  if (sb === "running") return out("ok", "verbunden, Sandbox " + kiSbWort("running"));
  if (sb === "paused") return out("idle", "verbunden, Sandbox " + kiSbWort("paused"), "Beim ersten Senden wird die Sandbox geweckt.");
  if (sb === "none") return out("idle", "keine Sandbox – anlegen?", "„Sandbox anlegen“ im Reiter KI nennt Bibliothek, Buch, Repository, Branch und Kosten.");
  return out("idle", "verbunden, Zustand unbekannt");
}
function kiHeaderState(){
  let st;
  try { st = typeof kiStatus === "function" ? kiStatus() : {state:"none", text:"KI nicht eingerichtet"}; }
  catch (e) { st = {state:"err", text:(e && e.message) || "KI-Status nicht lesbar"}; }
  const state = st && st.state ? st.state : "none", text = String((st && st.text) || ""), conn = kiHeaderConnection();
  if (state === "err") return {state:"err", text:kiHeaderLine("Fehler"), detail:text || "KI-Fehler"};
  if (state === "busy") return {state:"busy", text:kiHeaderLine("wird geprüft"), detail:text || "wird geprüft"};
  if (state === "warn"){
    if (/kein Schlüssel|nicht konfiguriert|nicht eingerichtet|unbekannt|fehlt/i.test(text)) return {state:"warn", text:kiHeaderSetupText(text)};
    return {state:"err", text:text || "Fehler"};
  }
  if (state === "none") return {state:"warn", text:kiHeaderSetupText(text || "KI nicht eingerichtet")};
  if (state === "ok"){
    if (kiHeaderProvider(st) === "openhands") return kiHeaderConversation(st, conn);
    return kiHeaderReady(conn) ? {state:"idle", text:text + " · verbunden, nicht gestartet"} : {state:"warn", text:kiHeaderSetupText(text)};
  }
  return {state:"warn", text:kiHeaderSetupText(text || "KI nicht eingerichtet")};
}
function kiHeaderLabel(state){
  return state === "ok" ? "läuft" : state === "err" ? "Fehler" : state === "busy" ? "startet oder wird geprüft"
    : state === "warn" ? "nicht eingerichtet" : "verbunden, nicht gestartet";
}
function kiHeaderRender(){
  const btn = typeof document !== "undefined" && document.getElementById ? document.getElementById("kistatus") : null;
  if (!btn) return null;
  const h = kiHeaderState(), label = kiHeaderLabel(h.state), text = h.text || label, detail = h.detail || text;
  btn.dataset.state = h.state;
  const hinweis = h.hinweis ? " · " + h.hinweis : "";
  btn.title = "KI-Verbindung: " + label + " · " + detail + hinweis + " · Klicken für Einstellungen";
  btn.setAttribute("aria-label", "KI-Verbindung: " + label + ". " + detail + ". " + (h.hinweis || "") + " Klicken für die KI-Einstellungen.");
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
/* #1487: Die Lampe zeigte den zuletzt gespeicherten Zustand, bis der Benutzer eine KI-Aktion auslöste.
   Beim Start, beim Zurückkehren in den Reiter und beim Fokus fragen wir den Zustand deshalb nach –
   ohne Sandbox-Start, ohne neue Sitzung, also ohne Kontingent (ohBookCheck, nur GETs, 60 s zwischengespeichert). */
let kiHeaderZuletzt = 0;
function kiHeaderRefresh(){
  const jetzt = Date.now();
  if (jetzt - kiHeaderZuletzt < 30000) return null;
  kiHeaderZuletzt = jetzt;
  try {
    if (typeof ohBookCheck !== "function" || typeof ohKey !== "function" || !ohKey()) return null;
    if (typeof S === "undefined" || !S.book) return null;
  } catch (e) { return null; }
  const vorher = typeof ohCheckGet === "function" ? ohCheckGet() : null;
  const zurueck = () => { if (vorher && typeof ohCheckWrite === "function") ohCheckWrite(vorher); return kiHeaderRender(); };
  return Promise.resolve().then(() => ohBookCheck({force:false})).then(r => (r && r.state === "err" ? zurueck() : kiHeaderRender())).catch(zurueck);
}
if (typeof GW_PORTS !== "undefined"){
  const prev = GW_PORTS.afterRender;
  GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); kiHeaderRender(); };
}
if (typeof document !== "undefined" && document.addEventListener){
  document.addEventListener("DOMContentLoaded", () => { kiHeaderInit(); kiHeaderRender(); kiHeaderRefresh(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden){ kiHeaderRender(); kiHeaderRefresh(); } });
}
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("focus", () => { kiHeaderRender(); kiHeaderRefresh(); });
kiHeaderInit();
kiHeaderRender();
