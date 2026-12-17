/* ---------- Netz: online/offline und Erreichbarkeit von GitHub (#662, #1454) ----------
   navigator.onLine allein ist nur ein Hinweis (WLAN ohne Internet meldet „online“). Darum zusätzlich eine kleine Anfrage an GitHub
   ohne Token und ohne Zählung gegen das Limit (rate_limit), mit Zeitlimit: beim Start, bei online/offline, beim Zurückkehren in die App und
   nach einem Netzfehler mit wachsendem Abstand. Kein Dauerabfragen.

   Gemeldet wird ein Ausfall erst, wenn zwei Beobachtungen ihn stützen: netFailed() prüft nach einem einzelnen Netzfehler sofort nach und
   zeigt die Leiste erst, wenn auch diese Prüfung scheitert. Umgekehrt nimmt jede erfolgreiche Antwort aus ports-web.js (rest) die Leiste
   über netOk() sofort weg – gelesen wird schließlich gerade. Jede Beobachtung erhöht NET.gen; ein spätes Ergebnis einer älteren Prüfung
   verwirft sich selbst und überschreibt keinen neueren Erfolg. */
const NET = {wasDown:false, online:typeof navigator === "undefined" ? true : navigator.onLine !== false, github:null, timer:0, wait:10000,
  gen:0, zweifel:false, shown:"", el:null};
const NET_WAIT_MIN = 10000, NET_WAIT_MAX = 300000, NET_SOFORT = 400, NET_TICK_MIN = 2000;
async function netProbe(){
  if (NET.online === false){ NET.gen++; NET.github = false; NET.wasDown = true; netRender(); return false; }
  const gen = NET.gen;
  const ctl = typeof AbortController === "undefined" ? null : new AbortController(), to = ctl ? setTimeout(() => ctl.abort(), 5000) : 0;
  let ok = false;
  try { const r = await fetch("https://api.github.com/rate_limit", {cache:"no-store", signal:ctl && ctl.signal, headers:{Accept:"application/vnd.github+json"}}); ok = r.status < 500; }
  catch (e) { ok = false; }
  finally { if (to) clearTimeout(to); }
  if (gen !== NET.gen) return NET.github === true;   // inzwischen eine neuere Beobachtung: dieses Ergebnis ist überholt
  NET.gen++; NET.zweifel = false;
  if (ok) netUp(); else { NET.github = false; NET.wasDown = true; netRender(); netSchedule(); }
  return ok;
}
/* Erreichbarkeit ist belegt: Leiste weg, Backoff zurück, Wartendes von selbst hochladen. Ohne Änderung kein Rendern (kein Flackern). */
function netUp(){
  const war = NET.wasDown || NET.github === false;
  NET.github = true; NET.wasDown = false; NET.wait = NET_WAIT_MIN;
  clearTimeout(NET.timer); NET.timer = 0;
  netRender(); netSchedule();
  if (war && typeof GW_PORTS !== "undefined" && GW_PORTS.outbox){ if (typeof obRender === "function") obRender(); GW_PORTS.outbox.flush(); }
  if (war && typeof memFlush === "function") memFlush();
}
/* Von ports-web.js bei jeder erfolgreichen Antwort, auch beim Schreiben (#1454). */
function netOk(){ NET.gen++; NET.zweifel = false; netUp(); }
function netSchedule(delay){
  clearTimeout(NET.timer); NET.timer = 0;
  if (NET.online === false) return;                                            // der Browser meldet sich über online/offline
  const d = delay === undefined ? (NET.github === false ? NET.wait : 0) : delay;
  if (!d) return;
  NET.timer = setTimeout(() => { NET.timer = 0; return netProbe(); }, Math.max(NET_TICK_MIN, d));
  if (delay === undefined && NET.github === false) NET.wait = Math.min(NET.wait * 2, NET_WAIT_MAX);   // 10 s, 20 s, … höchstens 5 min
}
function netRender(){
  const el = $("net"); if (!el) return;
  const msg = NET.online === false ? "Offline – gelesen werden kann, was schon geladen ist. Abschnittstexte kannst du weiter schreiben: Sie werden auf diesem Gerät gesichert und hochgeladen, sobald wieder Netz da ist. Alles andere (Figuren, Gliederung, Freigaben) geht erst wieder mit Netz."
    : NET.github === false ? "Online, aber GitHub ist gerade nicht erreichbar. Abschnittstexte werden auf diesem Gerät gesichert und später hochgeladen; alles andere geht erst wieder, wenn GitHub antwortet." : "";
  const st = msg && S.stale ? " Angezeigt wird der Stand vom " + new Date(S.stale).toLocaleString("de-DE", {day:"numeric", month:"numeric", hour:"2-digit", minute:"2-digit"}) + " Uhr." : "";
  const text = msg + st;
  if (NET.el === el && NET.shown === text && el.hidden === !text) return;   // gleicher Text am gleichen Element: nichts schreiben
  NET.el = el; NET.shown = text;
  el.hidden = !text; el.className = "netbar" + (text ? " off" : ""); el.textContent = text;
}
/* Von ports-web.js bei einem Netzfehler ohne Antwort: erst nachprüfen, dann melden. */
function netFailed(){
  NET.gen++;
  if (NET.online === false) return;                     // dann steht schon „Offline“
  if (NET.github === false){ netSchedule(); return; }   // Ausfall bestätigt: ruhiger Backoff
  if (NET.zweifel) return;                              // Nachprüfung läuft schon
  NET.zweifel = true; netSchedule(NET_SOFORT);
}
