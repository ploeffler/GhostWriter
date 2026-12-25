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

/* ---------- Bibliotheksweite Plugins (#1579, Stufe 2): Einschalten per Klick ----------
   Ein Plugin mit `level: library` (z. B. sammelband) wird nicht je Buch, sondern für die ganze Bibliothek
   in assistant.yml auf dem Standard-Branch eingeschaltet (Kernschalter #1883). Die Karte zeigt die
   eingetragenen und die eingespielten Plugins (`.ghostwriter/plugins/<name>/plugin.yml`), dazu die bekannten
   bibliotheksweiten Plugins aus LIB_PLUGIN_KNOWN auch ohne Eintrag (#1918); ein Klick
   schreibt `plugins.<name>.enabled`. Nur `level: library` lässt sich hier einschalten. Das Programm selbst
   holt der nächste Update-Lauf. */
const LIB_PLUGIN_TOKEN = /^[a-z][a-z0-9-]*$/;
/* Bekannte bibliotheksweite Plugins (#1918, Q575): stehen hier fest, damit sich ein Plugin auch in einer
   Bibliothek ohne Eintrag in assistant.yml und ohne eingespielte Datei einschalten lässt; bisher zeigte die
   Karte in diesem Fall nur einen Leertext ohne Kästchen (Henne-Ei). */
const LIB_PLUGIN_KNOWN = [{name:"sammelband", level:"library", title:{de:"Sammelband", en:"Collected volume"}}];
function libPluginEntries(){
  const p = SET.assistant && SET.assistant.plugins;
  return p && typeof p === "object" && !Array.isArray(p) ? p : {};
}
async function libPluginsData(){
  const entries = libPluginEntries();
  let dirs = new Set();
  try {
    const rows = await GW_PORTS.git.listDir(".ghostwriter/plugins", "");
    dirs = new Set((rows || []).filter(f => f && f.type === "dir" && LIB_PLUGIN_TOKEN.test(f.name)).map(f => f.name));
  } catch (e) { dirs = new Set(); }
  const known = {};
  LIB_PLUGIN_KNOWN.forEach(k => { known[k.name] = k; });
  const names = [...new Set([...Object.keys(entries), ...dirs, ...Object.keys(known)])].filter(n => LIB_PLUGIN_TOKEN.test(n)).sort();
  const metas = {};
  await Promise.all(names.map(async n => {
    if (!dirs.has(n)) { metas[n] = null; return; }
    try {
      const f = await getFile(`.ghostwriter/plugins/${n}/plugin.yml`, "", false, false, {optional:true});
      metas[n] = f ? (window.jsyaml.load(f.text) || {}) : null;
    } catch (e) { metas[n] = null; }
  }));
  return names.map(n => {
    const meta = metas[n] || known[n] || {}, entry = entries[n] || {}, level = String(meta.level || "book");
    return {name:n, installed:!!metas[n], level, version:String(meta.version || ""),
      title:String(((meta.title || {}).de) || n), enabled:entry.enabled === true, allowed:level === "library"};
  });
}
function libPluginsCardHtml(rows, pluginsFile){
  const on = rows.filter(r => r.enabled && r.allowed).length;
  const body = rows.length ? `<table class="kv"><tr><th>Plugin</th><th>Zustand</th><th>Eingeschaltet</th></tr>${rows.map(r => {
    const state = !r.allowed ? `<span class="dim">kein bibliotheksweites Plugin (level: ${esc(r.level)})</span>`
      : !r.installed ? `<span class="dim">fehlt noch – wird beim nächsten Update-Lauf eingespielt</span>`
      : r.enabled ? "eingeschaltet" : "aus";
    const box = r.allowed
      ? `<input type="checkbox" data-act="lib-plugin-toggle" data-name="${esc(r.name)}" ${r.enabled ? "checked" : ""} aria-label="${esc(r.title)} einschalten">`
      : `<span class="dim">–</span>`;
    return `<tr><td><b>${esc(r.title)}</b><div class="dim"><code>${esc(r.name)}</code>${r.version ? " · " + esc(r.version) : ""}</div></td><td>${state}</td><td>${box}</td></tr>`;
  }).join("")}</table>` : `<p class="dim" style="margin:6px 0">Kein bibliotheksweites Plugin bekannt.</p>`;
  const missing = !pluginsFile
    ? `<p class="dim" style="margin:6px 0">Die Datei <code>ghostwriter-plugins.yml</code> (Karte „Plugin-Quelle und Stand“) entsteht erst beim ersten Update-Lauf nach dem Einschalten; bis dahin steht nur der Eintrag in <code>assistant.yml</code>.</p>`
    : "";
  return `<section class="card"><b>Plugins der Bibliothek</b><p class="dim" style="margin:6px 0">Ein bibliotheksweites Plugin arbeitet mit mehreren Büchern, etwa der Sammelband (Kapitel mehrerer Bücher als Verweis, ohne Kopie). Eingeschaltet wird es hier in <code>assistant.yml</code>; je Buch gilt weiter <code>ghostwriter.yml</code> → <code>plugins</code>.</p>${body}${missing}<div id="libplugins" class="dim" role="status" style="margin-top:6px">${on ? on + " eingeschaltet" : ""}</div></section>`;
}
async function libPluginsCard(){
  try { return libPluginsCardHtml(await libPluginsData(), SET.libFiles ? SET.libFiles.plugins : null); }
  catch (e) { return `<section class="card"><b>Plugins der Bibliothek</b><p class="dim">Die bibliotheksweiten Plugins sind nicht lesbar: ${esc(typeof errText === "function" ? errText(e) : ((e && e.message) || String(e)))}</p></section>`; }
}
/* assistant.yml: plugins.<name>.enabled setzen, alles andere bleibt (Kommentare gehen beim Schreiben verloren). */
function libPluginYaml(text, name, on){
  const doc = (window.jsyaml.load(String(text || "")) || {});
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw {message:"assistant.yml ist kein Objekt."};
  const plugins = doc.plugins && typeof doc.plugins === "object" && !Array.isArray(doc.plugins) ? doc.plugins : {};
  plugins[name] = Object.assign({}, plugins[name] && typeof plugins[name] === "object" ? plugins[name] : {}, {enabled:!!on});
  doc.plugins = plugins;
  return window.jsyaml.dump(doc, {lineWidth:-1, noArrayIndent:true});
}
async function libPluginToggle(name, on){
  if (!LIB_PLUGIN_TOKEN.test(String(name || ""))) throw {message:"Unbekannter Plugin-Name."};
  const denied = typeof roleWhy === "function" ? roleWhy("assistant.profile.save") : "";
  if (denied) throw {message:denied};
  const cur = await libReadFile("assistant.yml");
  if (!cur || cur.error) throw {message:"assistant.yml ist nicht lesbar; im Chat mit „Profil“ anlegen."};
  const text = libPluginYaml(cur.text || "", name, on);
  await commitDefault([{path:"assistant.yml", content:text}],
    `Bibliothek: Plugin „${name}“ ${on ? "eingeschaltet" : "ausgeschaltet"}`, "assistant.profile.save");
  SET.assistant = window.jsyaml.load(text) || SET.assistant;
  return true;
}
document.addEventListener("change", async ev => {
  const el = ev.target;
  if (!el || !el.dataset || el.dataset.act !== "lib-plugin-toggle") return;
  const name = el.dataset.name, on = !!el.checked, out = $("libplugins");
  el.disabled = true; if (out) out.textContent = "Wird gespeichert …";
  try {
    await libPluginToggle(name, on);
    if (out) out.textContent = on ? `„${name}“ eingeschaltet. Das Programm holt der nächste Update-Lauf.` : `„${name}“ ausgeschaltet.`;
  } catch (e) {
    el.checked = !on;
    if (out) out.textContent = "Nicht gespeichert: " + (typeof errText === "function" ? errText(e) : ((e && e.message) || String(e)));
  }
  el.disabled = false;
});
