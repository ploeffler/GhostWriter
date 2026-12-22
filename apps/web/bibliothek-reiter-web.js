/* Reiter der Bibliothek-Einstellungen (#1773, Q485). Die Seite trug ihre Karten bisher untereinander; jetzt
   gliedert sie wie die Geräte-Einstellungen: Reiter mit Ampelpunkt, der zuletzt offene Reiter bleibt auf dem
   Gerät gemerkt (gw.libset.tab). Alles, was für das Repository gilt – KI, Verbindungen, Connectoren –, steht
   hier; die Geräte-Einstellungen behalten Konto, Darstellung, App und Gerät, Erweitert und Fehlermeldungen.
   Alte Sprungziele (settingsView("ki") usw.) öffnen den passenden Reiter. „Website“ hängt sich ein, sobald die
   Seiten-Einstellungen ihre Karte liefern (websiteTabHtml, Q479). */
const LIBSET_TABS = [
  {key:"bibliothek", icon:"ti-books", title:"Bibliothek"},
  {key:"ki", icon:"ti-robot", title:"KI"},
  {key:"zugang", icon:"ti-lock", title:"Verbindungen"},
  {key:"connectoren", icon:"ti-package", title:"Connectoren"},
  {key:"website", icon:"ti-layout", title:"Website", needs:() => typeof websiteTabHtml === "function"}
];
const LIBSET_TAB_KEY = "gw.libset.tab";
/* Alte Namen aus den Geräte-Einstellungen und aus Rücksprüngen der KI-Karten. */
const LIBSET_ALIAS = {
  bibliothek:"bibliothek", plugins:"bibliothek",
  ki:"ki",
  zugang:"zugang", verbindungen:"zugang", modelle:"zugang",
  connectoren:"connectoren",
  website:"website"
};
function libsetTabs(){
  return LIBSET_TABS.filter(t => { try { return !t.needs || t.needs(); } catch (e) { return false; } });
}
function libsetTabFrom(v){
  const k = String(v == null ? "" : v).trim(), tabs = libsetTabs();
  const key = tabs.some(t => t.key === k) ? k : LIBSET_ALIAS[k] || "";
  return tabs.some(t => t.key === key) ? key : "";
}
/* Ampel je Reiter: Bibliothek (Repository und Bücher), KI (was gerade arbeitet), Verbindungen (Schlüssel auf
   diesem Gerät), Connectoren (angelegt und bereit), Website (ohne eigene Prüfung). */
function libsetStatus(o){
  o = o || {};
  const out = {}, repo = String(o.repo || ""), books = Number(o.books || 0);
  out.bibliothek = repo
    ? {state:"ok", text:repo + (books ? ` · ${books} Bücher` : " · kein Buch")}
    : {state:"none", text:"kein Repository verbunden"};
  try { out.ki = typeof kiStatus === "function" ? kiStatus() : {state:"none", text:"KI nicht eingerichtet"}; }
  catch (e) { out.ki = {state:"err", text:"KI-Status nicht lesbar"}; }
  const keys = typeof kiKeys === "function" ? Object.keys(kiKeys()).length : 0;
  out.zugang = keys
    ? {state:"ok", text:`${keys} Schlüssel gespeichert · nur auf diesem Gerät`}
    : {state:"none", text:"keine Schlüssel · nur auf diesem Gerät"};
  if (typeof connectorenLaden === "function" && typeof connectorZustand === "function"){
    const cs = connectorenLaden();
    const bereit = cs.filter(c => { try { return connectorZustand(c).state === "bereit"; } catch (e) { return false; } }).length;
    out.connectoren = cs.length ? {state: bereit ? "ok" : "warn", text:`${cs.length} angelegt, ${bereit} bereit`} : {state:"none", text:"Standard aus"};
  } else out.connectoren = {state:"none", text:"Standard aus"};
  out.website = {state:"none", text:"Angaben zur Seite"};
  return out;
}
function libsetTabButton(t, state, active){
  const text = (state && state.text) || "";
  return `<button type="button" class="set-tab libset-tab${active ? " on" : ""}" role="tab" id="libsettab-${t.key}" data-act="libset-tab" data-tab="${t.key}" aria-selected="${active ? "true" : "false"}" aria-controls="libset-${t.key}" title="${esc(t.title + (text ? ": " + text : ""))}"><i class="ti ${t.icon}" aria-hidden="true"></i><span>${esc(t.title)}</span><span class="set-st ${(state && state.state) || "none"}" aria-hidden="true"><span class="set-dot"></span></span></button>`;
}
function libsetPanel(t, state, active, body){
  const text = (state && state.text) || "";
  return `<section class="set-panel" id="libset-${t.key}" data-libset="${t.key}" role="tabpanel" aria-labelledby="libsettab-${t.key}"${active ? "" : " hidden"}>${text ? `<p class="set-tabstate"><span class="set-st ${state.state}"><span class="set-dot"></span>${esc(text)}</span></p>` : ""}${body || ""}</section>`;
}
function libsetTabsHtml(status, active, tabs){
  return (tabs || libsetTabs()).map(t => libsetTabButton(t, (status || {})[t.key], t.key === active)).join("");
}
function libsetPanelsHtml(status, active, body, tabs){
  return (tabs || libsetTabs()).map(t => libsetPanel(t, (status || {})[t.key], t.key === active, (body || {})[t.key])).join("");
}
/* Reiterwechsel ohne neue Netzanfrage: Panels und Ampeln stehen schon im DOM. */
function libsetShow(k){
  const tabs = libsetTabs();
  if (!tabs.some(t => t.key === k)) return false;
  store.set(LIBSET_TAB_KEY, k);
  tabs.forEach(t => { const p = document.getElementById("libset-" + t.key); if (p) p.hidden = t.key !== k; });
  const btns = document.querySelectorAll ? document.querySelectorAll(".libset-tab") : [];
  Array.prototype.forEach.call(btns, b => {
    const on = b.dataset.tab === k;
    if (b.classList && b.classList.toggle) b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  return true;
}
/* Sprungziel aus den Karten der Bibliothek (z. B. Zustimmung im Reiter KI) auf den Reiter „Verbindungen“. */
function libsetZugangKlick(ev){
  const b = ev.target.closest && ev.target.closest("[data-act]");
  if (!b || b.dataset.act !== "libset-zugang") return false;
  ev.preventDefault();
  return librarySettingsView("zugang");
}
function libsetTabKlick(ev){
  const b = ev.target.closest && ev.target.closest("[data-act]");
  if (!b || b.dataset.act !== "libset-tab") return false;
  ev.preventDefault();
  return libsetShow(b.dataset.tab);
}
/* „Bekannte Repositories“ kommt aus „Konto“ (#1773). Der Rücksprung nach dem Eintragen liegt in konten-web.js
   (`accRepoBack` springt nach Konto oder in die Kontenliste). In den Bibliothek-Einstellungen bleibt der Klick
   deshalb hier und zeichnet den Reiter „Bibliothek“ neu; geprüft und gespeichert wird mit denselben Funktionen
   (accRepoCheck, accRepoAdd, accForgetRepo). */
async function libsetRepoKlick(ev){
  if (typeof S === "undefined" || !S || S.view !== "library-settings") return false;
  const b = ev.target.closest && ev.target.closest("[data-act]");
  if (!b) return false;
  const a = b.dataset.act;
  if (a !== "acc-repo-add" && a !== "acc-repo-del") return false;
  ev.preventDefault(); ev.stopPropagation();
  if (a === "acc-repo-del"){
    if (typeof accForgetRepo === "function") accForgetRepo(b.dataset.repo);
    S.msg = {kind:"ok", html:`<b>${esc(b.dataset.repo)}</b> aus der Liste genommen.`};
    return librarySettingsView("bibliothek");
  }
  const own = $("setrepos"); if (own) own.textContent = "Wird geprüft …";
  try {
    if (typeof accRepoCheck !== "function") throw {message:"Bekannte Repositories lassen sich hier nicht prüfen."};
    const name = await accRepoCheck((($("accRepoIn") || {}).value || ""));
    accRepoAdd(name);
    S.msg = {kind:"ok", html:`<b>${esc(name)}</b> steht oben in der Liste.`};
  } catch (e) { S.msg = {kind:"err", html:esc(typeof errText === "function" ? errText(e) : ((e && e.message) || String(e)))}; }
  return librarySettingsView("bibliothek");
}
document.addEventListener("click", ev => { if (libsetZugangKlick(ev)) return; if (libsetTabKlick(ev)) return; }, false);
document.addEventListener("click", ev => { libsetRepoKlick(ev).catch(e => { if (typeof failMsg === "function") S.msg = failMsg(e); }); }, true);
