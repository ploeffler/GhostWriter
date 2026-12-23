/* ---------- Sitzungsschutz (#1460, Teil 1): Zeitlimit, aktives Konto, Entwürfe ----------
   Regeln, die hier gelten und nicht in den Ansichten:
   - Die Frist zählt ab der letzten Bedienung (Tippen, Tastatur, Scrollen) und wird per Timer und bei der Rückkehr in die App geprüft.
     Vorgabe 30 Minuten; wählbar sind 15, 30, 60, 120 Minuten oder „aus“. Die Wahl bleibt auf diesem Gerät.
   - Am Fristablauf wird die Oberfläche sofort abgeschirmt, danach wird abgemeldet – nur das aktive Konto. Der Offline-Lesecache
     (snap-web.js) verschwindet dabei, ungesicherte Änderungen (Outbox) und Entwürfe (hier) bleiben.
   - Ungesicherte Editor-Eingaben werden vor dem Abmelden als Entwurf dieses Kontos abgelegt. Entwürfe hängen an der Kontokennung:
     ein anderes Konto bekommt sie weder angezeigt noch zugeordnet; nach der Anmeldung mit demselben Konto werden sie angeboten.
   - Der Sicherungsversuch vor dem Abmelden („Session sichern“) ist ein Anschluss, kein zweiter Sicherungsweg: Teil 2 setzt
     GW_PORTS.sitzung.sichern. Fehlt er, ist der Token abgelaufen oder wurde der KI-Schlüssel schon abgelehnt, wird trotzdem abgemeldet.
   - Ein 401 von GitHub führt zur Anmeldung statt zu einer scheiternden Aktion; die gemeldete Token-Ablaufzeit
     (github-authentication-token-expiration) wird vor jeder Nutzung geprüft. */
const SITZUNG_KEY = "gw.sitzung.frist", SITZUNG_LAST = "gw.sitzung.letzte", SITZUNG_OH = "gw.sitzung.ohAbgelehnt", SITZUNG_ENTWURF = "gw.entwuerfe";
const SITZUNG_MIN = [15, 30, 60, 120, 0], SITZUNG_STANDARD = 30, SITZUNG_TICK_MS = 15000, SITZUNG_SAVE_MS = 20000, SITZUNG_MERK_MS = 3000;
const SITZUNG = {last:0, geschrieben:0, tick:0, busy:null, abgeschirmt:false, gestartet:false, ohAbgelehnt:false, pruef:0, grenze:SITZUNG_SAVE_MS, aus:{}};

function sitzungMinuten(){
  const raw = store.get(SITZUNG_KEY);
  if (raw == null || raw === "") return SITZUNG_STANDARD;
  const v = Number(raw);
  return SITZUNG_MIN.includes(v) ? v : SITZUNG_STANDARD;
}
function sitzungMinutenSet(v){
  const n = Number(v), min = SITZUNG_MIN.includes(n) ? n : SITZUNG_STANDARD;
  store.set(SITZUNG_KEY, String(min));
  sitzungTick();
  return min;
}
function sitzungText(min){ return !min ? "aus" : min < 60 ? min + " Minuten" : min === 60 ? "1 Stunde" : "2 Stunden"; }
function sitzungLetzte(){ const v = Number(store.get(SITZUNG_LAST)); return Number.isFinite(v) && v > 0 ? v : 0; }
function sitzungMerken(at){
  SITZUNG.last = at;
  if (at - SITZUNG.geschrieben < SITZUNG_MERK_MS) return;
  SITZUNG.geschrieben = at; store.set(SITZUNG_LAST, String(at));
}
/* Abgelaufene Minuten seit der letzten Bedienung; 0 heißt „nicht abgelaufen“ oder „Frist aus“. */
function sitzungAbgelaufen(now){
  const min = sitzungMinuten();
  if (!min) return 0;
  const last = SITZUNG.last || sitzungLetzte();
  if (!last) return 0;
  const at = now || Date.now();
  return at - last >= min * 60000 ? Math.max(1, Math.floor((at - last) / 60000)) : 0;
}
function sitzungBedient(){
  if (SITZUNG.abgeschirmt || SITZUNG.busy) return;
  const at = Date.now();
  if (sitzungAbgelaufen(at)) return;   // eine verspätete Geste verlängert keine abgelaufene Sitzung
  sitzungMerken(at);
}
function sitzungTick(now){
  if (SITZUNG.busy || SITZUNG.abgeschirmt) return null;
  if (!token() && !(typeof accActiveId === "function" && accActiveId())) return null;
  const ab = sitzungAblauf();
  if (ab && (now || Date.now()) >= ab) return sitzungAbgelaufenToken();   // die gemeldete Ablaufzeit gilt, nicht erst der Fehler
  if (!sitzungAbgelaufen(now)) return null;
  return sitzungAbmelden({grund:"frist"});
}
/* GitHub meldet die Ablaufzeit im Kopf; sie steht im Kontoeintrag (konten-web.js, LAST_HDR). */
function sitzungZeit(x){
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(x || ""));
  if (!m) return 0;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return Number.isFinite(t) ? t : 0;
}
function sitzungAblauf(){
  if (typeof accRead !== "function") return 0;
  const a = accRead().find(x => x.token === token());
  return a ? sitzungZeit(a.expires) : 0;
}
function sitzungAblaufText(){ const at = sitzungAblauf(); return at ? new Date(at).toLocaleDateString("de-DE") : ""; }

/* ---------- Abschirmen: die Oberfläche verschwindet, bevor irgendetwas übertragen wird ---------- */
function sitzungAbschirmen(){
  if (SITZUNG.abgeschirmt) return;
  SITZUNG.abgeschirmt = true;
  if (typeof document === "undefined" || !document.createElement) return;
  const min = sitzungMinuten(), el = document.createElement("div");
  el.id = "gw-sitzung-schirm";
  el.setAttribute("role", "alertdialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-live", "assertive");
  el.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--surface-lock);color:var(--text-primary)";
  el.innerHTML = `<div style="max-width:420px;text-align:center"><b style="font-size:var(--font-18)">Sitzung abgelaufen</b>
    <p style="margin:10px 0 0">${min ? `Nach ${esc(sitzungText(min))} ohne Eingabe wird abgemeldet.` : "Die Sitzung wird abgemeldet."} Die Ansicht ist gesperrt; ungesicherte Entwürfe bleiben auf diesem Gerät.</p></div>`;
  const host = document.body || document.documentElement;
  if (!host || !host.appendChild) return;
  host.appendChild(el);
  const app = typeof $ === "function" ? $("app") : null;
  if (app && app.setAttribute){ app.setAttribute("aria-hidden", "true"); app.setAttribute("inert", ""); }
  try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
}
function sitzungAbschirmungWeg(){
  SITZUNG.abgeschirmt = false;
  if (typeof document === "undefined") return;
  const el = typeof $ === "function" ? $("gw-sitzung-schirm") : null;
  if (el && el.remove) el.remove(); else if (el && el.parentNode) el.parentNode.removeChild(el);
  const app = typeof $ === "function" ? $("app") : null;
  if (app && app.removeAttribute){ app.removeAttribute("aria-hidden"); app.removeAttribute("inert"); }
}

/* ---------- Entwürfe: ungesicherte Editor-Eingaben, je Konto ---------- */
function sitzungEntwuerfeAlle(){
  try { const o = JSON.parse(store.get(SITZUNG_ENTWURF) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}
function sitzungEntwuerfe(id){
  const who = id || (typeof accActiveId === "function" ? accActiveId() : 0);
  if (!who) return [];
  const list = sitzungEntwuerfeAlle()["u" + who];
  return Array.isArray(list) ? list.filter(d => d && typeof d.path === "string" && typeof d.text === "string") : [];
}
function sitzungEntwurfMerken(id, d){
  const all = sitzungEntwuerfeAlle(), key = "u" + id;
  const list = (Array.isArray(all[key]) ? all[key] : []).filter(x => !(x && x.repo === d.repo && x.branch === d.branch && x.path === d.path));
  all[key] = [d, ...list].slice(0, 10);
  store.set(SITZUNG_ENTWURF, JSON.stringify(all));
}
function sitzungEntwurfWeg(d){
  const id = typeof accActiveId === "function" ? accActiveId() : 0;
  if (!id || !d) return;
  const all = sitzungEntwuerfeAlle(), key = "u" + id;
  all[key] = (Array.isArray(all[key]) ? all[key] : []).filter(x => !(x && x.repo === d.repo && x.branch === d.branch && x.path === d.path));
  store.set(SITZUNG_ENTWURF, JSON.stringify(all));
}
/* Liest den offenen Abschnitt aus dem Formular, nicht aus dem Speicher: genau das, was beim Abmelden sonst verloren wäre. */
function sitzungEntwurfSichern(){
  if (typeof S === "undefined" || S.view !== "section" || !S.sec || typeof $ !== "function") return null;
  const el = $("gw-ms");
  if (!el || typeof el.value !== "string") return null;
  const base = S.secFile && typeof S.secFile.text === "string" ? S.secFile.text : "";
  const id = typeof accActiveId === "function" ? accActiveId() : 0;
  if (!id || el.value === base) return null;
  const val = k => { const f = $(k); return f && typeof f.value === "string" ? f.value : ""; };
  const d = {repo:(S.owner || "") + "/" + (S.repo || ""), branch:(S.book && S.book.branch) || "", path:S.sec.path, id:S.sec.id || "",
    text:el.value, goal:val("gw-goal"), summary:val("gw-summary"), at:Date.now()};
  sitzungEntwurfMerken(id, d);
  return d;
}

/* ---------- Sicherung vor dem Abmelden (Anschluss für Teil 2) ---------- */
function sitzungSicherungGrund(){
  if (!token()) return "no_token";
  const at = sitzungAblauf();
  if (at && Date.now() >= at) return "ablauf";
  if (SITZUNG.ohAbgelehnt || store.get(SITZUNG_OH) === "1") return "oh_abgelehnt";
  if (typeof NET !== "undefined" && (NET.online === false || NET.github === false)) return "offline";
  if (typeof GW_PORTS === "undefined" || !GW_PORTS.sitzung || typeof GW_PORTS.sitzung.sichern !== "function") return "kein_anschluss";
  return "";
}
const SITZUNG_GRUND = {
  no_token:"nicht angemeldet", ablauf:"Token abgelaufen", oh_abgelehnt:"KI-Schlüssel abgelehnt", offline:"keine Verbindung",
  kein_anschluss:"Sicherung noch nicht angeschlossen", timeout:"Zeitüberschreitung", fehler:"Fehler bei der Sicherung", fehlgeschlagen:"nicht bestätigt",
  keine_sitzung:"keine offene Sitzung", ohne_zustimmung:"keine Zustimmung zur Cloud-Übertragung", ohne_kontext:"kein Buch geöffnet",
  oeffentlich:"öffentliches Repository", laeuft:"Sicherung läuft bereits", unklar:"Ziel unklar", falsches_ziel:"anderes Ziel gesichert",
  ohne_commit:"Bestätigung ohne Commit"
};
/* Ein abgelehnter KI-Schlüssel wird gemerkt, damit kein zweiter Versuch startet (Teil 2 meldet ihn hierher). */
function sitzungOhMerken(v){ SITZUNG.ohAbgelehnt = !!v; store.set(SITZUNG_OH, v ? "1" : ""); }
/* Begrenzt warten: die Abschirmung darf nicht auf das Netz warten. */
function sitzungWettlauf(p, ms){
  return new Promise(resolve => {
    let fertig = false;
    const to = setTimeout(() => { if (!fertig){ fertig = true; resolve({ok:false, reason:"timeout"}); } }, Math.max(0, ms));
    Promise.resolve(p).then(v => { if (!fertig){ fertig = true; clearTimeout(to); resolve({ok:true, wert:v}); } },
      e => { if (!fertig){ fertig = true; clearTimeout(to); resolve({ok:false, reason:"fehler", fehler:e}); } });
  });
}
/* Genau ein Versuch; Erfolg nur bei bestätigter Speicherung, nie aus einem bloßen Sendestatus. */
async function sitzungSicherung(){
  const grund = sitzungSicherungGrund();
  if (grund) return {ok:false, reason:grund, text:"Die Sicherung vor dem Abmelden war nicht möglich (" + SITZUNG_GRUND[grund] + ")."};
  const r = await sitzungWettlauf(Promise.resolve().then(() => GW_PORTS.sitzung.sichern()), SITZUNG.grenze);
  if (!r.ok) return {ok:false, reason:r.reason, text:"Die Sicherung vor dem Abmelden wurde nicht bestätigt (" + SITZUNG_GRUND[r.reason] + ")."};
  const v = r.wert;
  if (v === true) return {ok:true, text:"Die Sitzung wurde gesichert."};
  if (v && v.ok) return {ok:true, text:v.text || "Die Sitzung wurde gesichert."};
  const why = (v && v.reason) || "fehlgeschlagen";
  return {ok:false, reason:why, text:(v && v.text) || "Die Sicherung vor dem Abmelden wurde nicht bestätigt (" + (SITZUNG_GRUND[why] || "nicht bestätigt") + ")."};
}

/* ---------- Abmelden: nur das aktive Konto ---------- */
async function sitzungKontoAbmelden(){
  const id = typeof accActiveId === "function" ? accActiveId() : 0;
  if (id){
    let ok = await accRemove(id, {keepRepos:true});
    if (!ok){ GW_PORTS.repoOpeningBook = false; ok = await accRemove(id, {keepRepos:true}); }   // die Frist hat Vorrang vor einem laufenden Öffnen
    if (!ok){                                                                  // Notweg: Token und Lesecache dieses Kontos direkt entfernen
      if (typeof accWrite === "function" && typeof accRead === "function") accWrite(accRead().filter(x => x.user_id !== id));
      if (GW_PORTS.snap && GW_PORTS.snap.clear) await GW_PORTS.snap.clear(id);
      if (GW_PORTS.git && GW_PORTS.git.clearAccount) GW_PORTS.git.clearAccount();
      store.set(TOKEN_KEY, "");
    }
  } else {
    if (GW_PORTS.git && GW_PORTS.git.clearAccount) GW_PORTS.git.clearAccount();
    store.set(TOKEN_KEY, ""); store.set("gw.repo", "");
    if (GW_PORTS.snap) await GW_PORTS.snap.clear();
  }
  S.login = ""; S.role = null; S.owner = ""; S.repo = ""; S.lib = null; S.book = null; S.series = null;
  S.sec = null; S.chap = null; S.idx = null; S.pr = null; S.msg = null;
  if (S.files && S.files.clear) S.files.clear();
}
function sitzungHinweis(o){
  const min = o.min === undefined ? sitzungMinuten() : o.min;
  const kopf = o.grund === "ablauf" ? "Der GitHub-Token ist abgelaufen" + (o.datum ? " (am " + o.datum + ")" : "") + ". Bitte melde dich mit einem neuen Token an."
    : o.grund === "abgelehnt" ? "Der GitHub-Token wurde abgelehnt. Bitte melde dich mit einem neuen Token an."
    : min ? "Nach " + sitzungText(min) + " ohne Eingabe abgemeldet." : "Abgemeldet.";
  const teile = [kopf, o.sicherung ? o.sicherung.text : ""];
  if (o.entwurf) teile.push("Deine ungesicherte Eingabe im Abschnitt „" + (o.entwurf.titel || o.entwurf.path) + "“ liegt auf diesem Gerät und wird nach der Anmeldung mit demselben Konto angeboten.");
  teile.push("Nicht hochgeladene Änderungen und Entwürfe bleiben auf diesem Gerät; sie werden nur unter dem Konto hochgeladen, unter dem sie entstanden sind.");
  return {kind:o.sicherung && o.sicherung.ok ? "ok" : "info", html:teile.filter(Boolean).map(esc).join("<br>")};
}
async function sitzungAbmelden(o){
  o = o || {};
  if (SITZUNG.busy) return SITZUNG.busy;
  if (!token() && !(typeof accActiveId === "function" && accActiveId())) return {ok:false, skipped:true};
  SITZUNG.busy = (async () => {
    sitzungAbschirmen();
    let entwurf = null;
    try { entwurf = sitzungEntwurfSichern(); } catch (e) { entwurf = null; }   // zuerst lokal, das geht ohne Netz
    if (entwurf && S.sec && S.sec.title) entwurf.titel = S.sec.title;
    let sicherung = null;
    if (o.sichern !== false){ try { sicherung = await sitzungSicherung(); } catch (e) { sicherung = {ok:false, reason:"fehler", text:"Die Sicherung vor dem Abmelden wurde nicht bestätigt."}; } }
    try { await sitzungKontoAbmelden(); } catch (e) {}
    store.set(SITZUNG_LAST, String(Date.now()));
    S.msg = sitzungHinweis({grund:o.grund || "frist", min:o.min || sitzungMinuten(), datum:o.datum, sicherung, entwurf});
    SITZUNG.busy = null; SITZUNG.abgeschirmt = false; SITZUNG.last = Date.now();
    sitzungAbschirmungWeg();
    try { await show("connect"); } catch (e) {}
    return {ok:true, sicherung, entwurf};
  })();
  return SITZUNG.busy;
}
/* 401 von GitHub: nicht das Buch zeigen, sondern die Anmeldung. */
function sitzungAbgelehnt(){ return sitzungAbmelden({grund:"abgelehnt", sichern:false}); }
function sitzungAbgelaufenToken(){ return sitzungAbmelden({grund:"ablauf", datum:sitzungAblaufText(), sichern:false}); }

/* ---------- Prüfung beim Start und bei der Rückkehr ---------- */
async function sitzungOhPruefen(){
  if (typeof ohKey !== "function" || typeof ohFetch !== "function" || !ohKey()) return;
  try { await ohFetch("/api/v1/users/me"); if (SITZUNG.ohAbgelehnt){ SITZUNG.ohAbgelehnt = false; store.set(SITZUNG_OH, ""); } }
  catch (e) { if (e && (e.status === 401 || e.status === 403)){ SITZUNG.ohAbgelehnt = true; store.set(SITZUNG_OH, "1"); } }
}
async function sitzungZugangPruefen(){
  if (SITZUNG.busy) return {ok:false, busy:true};
  if (!token()) return {ok:false, skipped:true};
  const at = sitzungAblauf();
  if (at && Date.now() >= at) return sitzungAbgelaufenToken();
  try { await GW_PORTS.git.account({fresh:true}); }
  catch (e) {
    if (e && (e.code === "http_401" || e.status === 401)) return sitzungAbgelehnt();
    return {ok:false, offline:true};   // Netz weg: der Offline-Bestand bleibt lesbar, abgemeldet wird nicht
  }
  await sitzungOhPruefen();
  return {ok:true};
}
function sitzungZurueck(){
  if (SITZUNG.abgeschirmt || SITZUNG.busy) return null;
  const now = Date.now();
  if (sitzungAbgelaufen(now)) return sitzungAbmelden({grund:"frist"});
  if (now - SITZUNG.pruef < 5000) return null;   // nicht bei jedem Fokus erneut fragen
  SITZUNG.pruef = now;
  return sitzungZugangPruefen();
}
/* Jede 401-Antwort von GitHub löst die Anmeldung aus, auch mitten in einer Aktion. */
function sitzungFetchWachen(ziel){
  const t = ziel || (typeof window !== "undefined" ? window : null);
  if (!t || typeof t.fetch !== "function" || t.fetch.gwSitzung) return false;
  const orig = t.fetch;
  const wrapped = async function(input, init){
    const r = await orig.call(this, input, init);
    try {
      const url = String((input && input.url) || input || "");
      if (r && r.status === 401 && /^https:\/\/api\.github\.com\//.test(url) && token()) sitzungAbgelehnt();
    } catch (e) {}
    return r;
  };
  wrapped.gwSitzung = true;
  t.fetch = wrapped;
  return true;
}
function sitzungStart(){
  if (SITZUNG.gestartet) return null;
  SITZUNG.gestartet = true;
  SITZUNG.ohAbgelehnt = store.get(SITZUNG_OH) === "1";
  const last = sitzungLetzte();
  SITZUNG.last = last || Date.now();
  if (!last) store.set(SITZUNG_LAST, String(SITZUNG.last));
  const leise = {passive:true};
  ["pointerdown", "keydown", "wheel", "scroll", "touchstart", "click", "change", "input"].forEach(ev => document.addEventListener(ev, () => sitzungBedient(), leise));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) return sitzungZurueck(); });
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("focus", () => sitzungZurueck());
  sitzungFetchWachen();
  SITZUNG.tick = setInterval(() => sitzungTick(), SITZUNG_TICK_MS);
  const abgelaufen = sitzungTick();   // Neustart nach langer Pause: sofort abmelden
  return abgelaufen || sitzungZugangPruefen();
}

/* ---------- Anzeige: Frist wählen, „auf allen Geräten abmelden“, Entwurf anbieten ---------- */
function sitzungKarteHtml(){
  const min = sitzungMinuten(), a = typeof accActive === "function" ? accActive() : null;
  const opt = SITZUNG_MIN.map(v => `<option value="${v}"${v === min ? " selected" : ""}>${esc(sitzungText(v))}</option>`).join("");
  return `<section class="card" id="gw-sitzung"><b>Sitzung auf diesem Gerät</b>
    <p class="dim" style="margin:6px 0">${a ? `Angemeldet als <b>${esc(a.login)}</b> (GitHub-Kennung ${a.user_id}). ` : ""}Nach dieser Zeit ohne Eingabe wird abgemeldet: Token und Offline-Bestand dieses Kontos verschwinden, das Buch ist nicht mehr zu sehen. Die Namen der bekannten Repositories bleiben gespeichert und erscheinen nach der Anmeldung mit demselben Konto wieder. Ungesicherte Änderungen und Entwürfe bleiben und sind nur unter demselben Konto sichtbar.</p>
    <label for="gw-sitzung-frist">Automatisch abmelden nach</label>
    <select class="in" id="gw-sitzung-frist" data-act="sitzung-frist" style="max-width:100%;min-height:40px;font-size:var(--font-16)">${opt}</select>
    <p class="dim" style="margin:10px 0 0"><b>Auf allen Geräten abmelden</b> – dieser Knopf meldet nur dieses Gerät ab. Andere Geräte lassen sich hier nicht abmelden:
      Ein persönlicher Token wird bei GitHub widerrufen (<a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">Fine-grained tokens</a>,
      <a href="https://github.com/settings/tokens" target="_blank" rel="noopener">klassische Tokens</a>); ein OpenHands-Schlüssel in den
      <a href="https://app.all-hands.dev/settings/api-keys" target="_blank" rel="noopener">OpenHands-Einstellungen</a>. Andere Geräte fallen bei ihrer nächsten Anfrage auf die Anmeldung zurück.</p></section>`;
}
function sitzungKarteEinsetzen(){
  if (typeof document === "undefined" || typeof S === "undefined" || S.view !== "konten" || !$("app")) return;
  if ($("gw-sitzung")) return;
  const one = $("app").querySelector && $("app").querySelector(".one");
  if (!one || !one.insertAdjacentHTML) return;
  one.insertAdjacentHTML("beforeend", sitzungKarteHtml());
}
function sitzungEntwurfHtml(d){
  return `<div class="note info" role="status" id="gw-sitzung-entwurf" style="margin:0 0 10px"><b>Entwurf von ${esc(new Date(d.at).toLocaleString("de-DE"))} vorhanden.</b>
    Eine ungesicherte Eingabe in diesem Abschnitt wurde beim Abmelden auf diesem Gerät behalten.
    <button class="link" data-act="sitzung-entwurf-nehmen">Entwurf übernehmen</button> · <button class="link" data-act="sitzung-entwurf-weg">Verwerfen</button></div>`;
}
function sitzungEntwurfAngebot(){
  if (typeof S === "undefined" || S.view !== "section" || !S.sec || typeof $ !== "function" || !$("app")) return;
  if ($("gw-sitzung-entwurf")) return;
  const el = $("gw-ms");
  if (!el || typeof el.value !== "string") return;
  const d = sitzungEntwuerfe().find(x => x.path === S.sec.path && x.branch === ((S.book && S.book.branch) || ""));
  if (!d || d.text === el.value || SITZUNG.aus[d.path]) return;
  const one = $("app").querySelector && $("app").querySelector(".one");
  if (!one || !one.insertAdjacentHTML) return;
  one.insertAdjacentHTML("afterbegin", sitzungEntwurfHtml(d));
}
function sitzungEntwurfNehmen(){
  if (typeof S === "undefined" || !S.sec || typeof $ !== "function") return false;
  const d = sitzungEntwuerfe().find(x => x.path === S.sec.path && x.branch === ((S.book && S.book.branch) || ""));
  if (!d) return false;
  const set = (k, v) => { const el = $(k); if (el && typeof v === "string"){ el.value = v; if (el.dispatchEvent && typeof Event === "function") el.dispatchEvent(new Event("input", {bubbles:true})); } };
  set("gw-ms", d.text); set("gw-goal", d.goal); set("gw-summary", d.summary);
  SITZUNG.aus[d.path] = true;
  const el = $("gw-sitzung-entwurf"); if (el && el.remove) el.remove();
  return true;
}
function sitzungEntwurfVerwerfen(){
  if (typeof S === "undefined" || !S.sec) return false;
  const d = sitzungEntwuerfe().find(x => x.path === S.sec.path && x.branch === ((S.book && S.book.branch) || ""));
  if (!d) return false;
  sitzungEntwurfWeg(d); SITZUNG.aus[d.path] = true;
  const el = $("gw-sitzung-entwurf"); if (el && el.remove) el.remove();
  return true;
}

GW_PORTS.sitzung = {
  start: sitzungStart, tick: sitzungTick, pruefen: sitzungZugangPruefen, abmelden: sitzungAbmelden, zurueck: sitzungZurueck,
  minuten: sitzungMinuten, setzen: sitzungMinutenSet, text: sitzungText, abgelaufen: sitzungAbgelaufen, ablauf: sitzungAblauf,
  entwuerfe: sitzungEntwuerfe, entwurfSichern: sitzungEntwurfSichern, entwurfNehmen: sitzungEntwurfNehmen, entwurfVerwerfen: sitzungEntwurfVerwerfen,
  karte: sitzungKarteHtml, grenze: ms => (SITZUNG.grenze = Math.max(0, Number(ms) || 0)),
  /* Der Sicherungsanschluss kommt aus einstellungen-web.js (Teil 2); ohne ihn wird trotzdem abgemeldet. */
  sichern: typeof sitzungSichernAnschluss === "function" ? sitzungSichernAnschluss : null, ohAbgelehnt: sitzungOhMerken
};
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); if (name === "abschnitt-bearbeiten") sitzungEntwurfAngebot(); }; }
{ const prev = GW_PORTS.views && GW_PORTS.views.konten;   // Karte in der Kontenansicht, ohne konten-web.js umzubauen
  if (prev) GW_PORTS.views.konten = async arg => { const r = await prev(arg); sitzungKarteEinsetzen(); return r; }; }
document.addEventListener("click", ev => {
  const b = ev.target && ev.target.closest && ev.target.closest("[data-act^='sitzung-']");
  if (!b) return;
  const a = b.dataset.act;
  if (a === "sitzung-entwurf-nehmen"){ ev.preventDefault(); return sitzungEntwurfNehmen(); }
  if (a === "sitzung-entwurf-weg"){ ev.preventDefault(); return sitzungEntwurfVerwerfen(); }
});
document.addEventListener("change", ev => {
  const t = ev.target;
  if (!t || !t.dataset || t.dataset.act !== "sitzung-frist") return;
  sitzungMinutenSet(t.value);
});
