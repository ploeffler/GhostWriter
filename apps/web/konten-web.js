/* ---------- Mehrere GitHub-Konten auf einem Gerät (#964, Q117) ----------
   Die Konten liegen als Liste in localStorage („gw.accounts“: Login, Kennung, Token, Ablauf, hinzugefügt am). Der Token des aktiven Kontos steht weiterhin unter „gw.token“, damit der
   übrige Code unverändert bleibt; der Wechsel setzt ihn um (ohne Abmelden, ohne Offline-Bestand zu löschen). Token werden nie angezeigt, nie protokolliert und nie in Fehlermeldungen
   genannt: Ansicht und Prüfungen sehen nur accPublic() (Login, Kennung, Ablauf, aktiv). Eingetragen wird ein Konto, sobald GitHub es für den Token bestätigt hat (webAccount in ports-web.js
   ruft accRemember). Ein vorhandenes „gw.token“ wird dabei als erstes Konto übernommen („gw.accLegacy“ merkt es sich: nur dessen Konto darf den älteren, noch nicht nach Konto
   getrennten Offline-Bestand lesen, snap-web.js). Offline-Bestand (snap-web.js) und Outbox (outbox-web.js) sind je Konto getrennt; „Konto entfernen“ löscht nur dessen Token und Bestand.
   „Konto hinzufügen“ läuft über die geführte Einrichtung (wizard-web.js, Schritt „Token“). */
const ACC_KEY = "gw.accounts", ACC_LEGACY = "gw.accLegacy";
function accRead(){
  try { const a = JSON.parse(store.get(ACC_KEY) || "[]"); return Array.isArray(a) ? a.filter(x => x && Number.isSafeInteger(x.user_id) && x.user_id > 0 && typeof x.token === "string" && x.token) : []; } catch (e) { return []; }
}
const accWrite = list => store.set(ACC_KEY, JSON.stringify(list));
const accActiveEntry = () => { const t = token(); return t ? accRead().find(x => x.token === t) || null : null; };
const accActiveId = () => { const a = accActiveEntry(); return a ? a.user_id : 0; };
/* Aktives Konto für Sitzungsschutz und Prüfungen (#1460): Login und Kennung, nie der Token */
const accActive = () => { const a = accActiveEntry(); return a ? {login:a.login, user_id:a.user_id} : null; };
const accReposKey = id => "gw.repos." + id;
function accRepos(){
  const id = accActiveId();
  if (!id) return [];
  try {
    const list = JSON.parse(store.get(accReposKey(id)) || "[]");
    if (!Array.isArray(list) || list.some(x => !x || typeof x.repo !== "string" ||
        !/^[\w.-]+\/[\w.-]+$/.test(x.repo) || !Number.isFinite(x.lastUsed))) return [];
    const seen = new Set();
    return list.sort((a, b) => b.lastUsed - a.lastUsed).filter(({repo}) => {
      const key = repo.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 10).map(({repo, lastUsed}) => ({repo, lastUsed}));
  } catch (e) { return []; }
}
function accRememberRepo(repo, previous){
  const id = accActiveId();
  if (!id) return;
  const keys = [repo.toLowerCase(), previous.toLowerCase()];
  const list = accRepos().filter(x => !keys.includes(x.repo.toLowerCase()));
  store.set(accReposKey(id), JSON.stringify([{repo, lastUsed:Date.now()}, ...list].slice(0, 10)));
  store.set("gw.repo", repo); // Vorauswahl in der vorhandenen geführten Einrichtung
}
function accForgetRepo(repo){
  const id = accActiveId();
  if (!id) return;
  store.set(accReposKey(id), JSON.stringify(accRepos().filter(x => x.repo !== repo)));
  if ((store.get("gw.repo") || "").toLowerCase() === repo.toLowerCase()) store.set("gw.repo", "");
}
function accLegacyRepo(){
  const list = accRead();
  return (!list.length || (list.length === 1 && accLegacyActive())) ? store.get("gw.repo") || "" : "";
}
/* Was Ansichten, Prüfungen und Meldungen sehen dürfen: ohne Token */
const accPublic = () => accRead().map(x => ({login:x.login, user_id:x.user_id, expires:x.expires || "", added:x.added || 0, active:x.token === token()}));
/* Schlüsselpräfix des Offline-Bestands (snap-web.js): „u<Kennung>:“ des aktiven Kontos, ohne bekanntes Konto leer */
const accSnapPrefix = () => { const id = accActiveId(); return id ? "u" + id + ":" : ""; };
const accLegacyId = () => String(store.get(ACC_LEGACY) || "");
const accLegacyActive = () => { const id = accActiveId(); return !!id && String(id) === accLegacyId(); };
/* Von webAccount aufgerufen, wenn GitHub das Konto zum aktuellen Token bestätigt hat */
function accRemember(t, account){
  if (!t || !account || !Number.isSafeInteger(account.user_id) || account.user_id <= 0) return;
  const list = accRead(), exp = (typeof LAST_HDR !== "undefined" && LAST_HDR.expires) || "";
  const i = list.findIndex(x => x.user_id === account.user_id), old = i >= 0 ? list[i] : null;
  const entry = {login:account.login, user_id:account.user_id, token:t, expires:exp || (old && old.expires) || "", added:(old && old.added) || Date.now()};
  if (!list.length && !store.get(ACC_LEGACY)) store.set(ACC_LEGACY, String(account.user_id));   // das bisher einzige Konto: seinen Offline-Bestand übernehmen
  if (old && old.token === t && old.login === account.login && (!exp || old.expires === exp)) return accSync();
  if (i >= 0) list[i] = entry;
  else {
    if (list.length) store.set("gw.repo", "");
    list.push(entry);
  }
  accWrite(list); accSync();
}
/* Kopfzeile: aktives Konto immer sichtbar */
function accSync(){
  const b = typeof $ === "function" ? $("accbtn") : null; if (!b) return;
  const a = accActiveEntry(), n = accRead().length;
  b.hidden = !n;   // auch ohne aktives Konto (nach „Entfernen“) bleibt der Weg zu den übrigen offen
  b.title = a ? `Konto: ${a.login} (Konten wechseln)` : "Konten"; b.setAttribute("aria-label", b.title);
  const s = b.querySelector && b.querySelector("span"); if (s) s.textContent = a ? a.login : "Konten";
}
async function accSwitch(id){
  if (typeof WEB_WRITE_GUARD !== "undefined" && WEB_WRITE_GUARD) throw {message:"Es werden gerade Änderungen hochgeladen. Bitte kurz warten, dann wechseln."};
  const a = accRead().find(x => x.user_id === id); if (!a) throw {message:"Dieses Konto ist auf diesem Gerät nicht gespeichert."};
  if (GW_PORTS.repoOpeningBook) throw {message:"Das Buch wird gerade geöffnet. Bitte kurz warten."};
  store.set("gw.repo", "");
  store.set(TOKEN_KEY, a.token); clearWebAccount();
  S.owner = ""; S.repo = ""; S.login = a.login; S.role = null; S.lib = null; S.book = null; S.series = null; S.files.clear(); S.idx = null; S.msg = {kind:"ok", html:`Konto gewechselt: <b>${esc(a.login)}</b>. Der Offline-Bestand und wartende Änderungen der anderen Konten bleiben erhalten.`};
  accSync();
  return show("connect");
}
/* Konto entfernen: nur dessen Token und Offline-Bestand; wartende Änderungen (Outbox) bleiben liegen und werden nur unter diesem Konto hochgeladen */
async function accRemove(id){
  const list = accRead(), a = list.find(x => x.user_id === id); if (!a) return false;
  const was = a.token === token();
  if (was && GW_PORTS.repoOpeningBook) return false;
  // Der Offline-Speicher ermittelt den alten Kontobezug vor dem Löschen der Kennung.
  const clearing = GW_PORTS.snap && GW_PORTS.snap.clear && GW_PORTS.snap.clear(id);
  accWrite(list.filter(x => x.user_id !== id));
  store.set(accReposKey(id), "");
  store.set("gw.repo", "");
  if (accLegacyId() === String(id)) store.set(ACC_LEGACY, "");
  if (was){ if (typeof GW_PORTS.git.clearAccount === "function") GW_PORTS.git.clearAccount(); store.set(TOKEN_KEY, ""); S.login = ""; S.role = null; S.owner = ""; S.lib = null; S.book = null; S.series = null; S.files.clear(); }
  accSync();
  await clearing;
  return true;
}
const accDate = ms => ms ? new Date(ms).toLocaleDateString("de-DE") : "";
const accExpiry = x => { const m = /(\d{4}-\d{2}-\d{2})/.exec(x || ""); return m ? deDate(m[1]) : ""; };
async function accountsView(){
  if (!ACC_VIEW.back || S.view !== "konten") ACC_VIEW.back = {view:S.view || "connect", arg:S.view === "section" ? S.sec && S.sec.id : S.chap};
  S.view = "konten"; crumbs();
  const list = accPublic(), nOb = (await OB.all().catch(() => [])).length;
  const rows = list.map(a => `<tr><td><b>${esc(a.login)}</b>${a.active ? ' <span class="dim">· aktiv</span>' : ""}<div class="dim">GitHub-Kennung ${a.user_id}${accExpiry(a.expires) ? " · Token läuft ab am " + esc(accExpiry(a.expires)) : ""}${a.added ? " · hinzugefügt " + esc(accDate(a.added)) : ""}</div></td>
    <td style="text-align:right;white-space:nowrap">${a.active ? "" : `<button class="btn" data-act="acc-switch" data-id="${a.user_id}">Wechseln</button> `}<button class="btn" data-act="acc-remove" data-id="${a.user_id}">Entfernen</button></td></tr>`).join("");
  $("app").innerHTML = `<div class="one"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:var(--font-20)">Konten auf diesem Gerät</b><button class="btn" data-act="acc-back">Zurück</button></div>${msgBox()}
    <section class="card">${list.length ? `<table class="kv">${rows}</table>` : '<p class="dim">Noch kein Konto gespeichert. Melde dich an.</p>'}
      <div style="margin-top:12px"><button class="btn pri" data-act="acc-add">Konto hinzufügen</button></div>
      <p class="dim" style="font-size:var(--font-12);margin:10px 0 0">Der Wechsel geht ohne Abmelden. Der Offline-Bestand jedes Kontos bleibt erhalten; wartende Änderungen${nOb ? " (" + nOb + " auf diesem Gerät)" : ""} werden nur unter dem Konto hochgeladen, unter dem sie entstanden sind. „Entfernen“ löscht den Token, den Repository-Verlauf und den Offline-Bestand dieses Kontos.</p></section>
    <section class="card"><b>Sicherheit</b><p class="dim" style="font-size:var(--font-13);margin:6px 0 0">Jeder weitere Token liegt in diesem Browser auf diesem Gerät. Wer das Gerät oder den Browser nutzen kann, kann ihn verwenden. Wähle eine kurze Ablaufzeit (zum Beispiel 30 Tage) und gib nur die Repositories frei, die du brauchst. Ein klassischer Token ist nur für Repositories fremder Konten nötig, bei denen du Mitarbeiter bist. Entferne Konten, die du nicht mehr brauchst. Tokens werden nie angezeigt oder protokolliert.</p></section></div>`;
  window.scrollTo(0, 0);
}
const ACC_VIEW = {back:null};
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {konten:accountsView});
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); accSync(); }; }
document.addEventListener("click", async ev => {
  const g = ev.target.closest && ev.target.closest("#accbtn"); if (g){ ev.preventDefault(); S.msg = null; return accountsView(); }
  const b = ev.target.closest && ev.target.closest("[data-act^='acc-']"); if (!b) return;
  const a = b.dataset.act, id = Number(b.dataset.id);
  if (a === "acc-back"){ ev.preventDefault(); const k = ACC_VIEW.back || {view:"connect"}; ACC_VIEW.back = null; S.msg = null; return show(k.view, k.arg); }
  if (a === "acc-switch"){ ev.preventDefault(); try { ACC_VIEW.back = null; return await accSwitch(id); } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; return accountsView(); } }
  if (a === "acc-remove"){
    ev.preventDefault(); const x = accPublic().find(y => y.user_id === id); if (!x) return;
    if (!confirm(`Konto „${x.login}“ von diesem Gerät entfernen? Sein Token, sein Repository-Verlauf und sein Offline-Bestand werden gelöscht. Wartende Änderungen bleiben liegen und werden nur unter diesem Konto hochgeladen.`)) return;
    const was = x.active;
    if (!await accRemove(id)){ S.msg = {kind:"err", html:"Das Buch wird gerade geöffnet. Bitte kurz warten."}; return accountsView(); } S.msg = {kind:"ok", html:`Konto <b>${esc(x.login)}</b> entfernt.`};
    return was ? (ACC_VIEW.back = null, show("connect")) : accountsView();
  }
  if (a === "acc-add"){ ev.preventDefault(); if (typeof wizStart !== "function") return; await wizStart({view:"konten"}); WIZ.retoken = true; WIZ.login = ""; WIZ.avatar = ""; return wizGo(2); }
});
accSync();
