/* Design-Auswahl (#1448): vier Varianten aus #1447, Helligkeit getrennt.
   Vorrang: lokale Wahl dieser Instanz → bestätigte Profil-Vorgabe → zuletzt gewählte Gestaltung des
   Geräts (nur beim Start und offline, #1033) → Standard.
   Profil: profil/<login>.yml im Bibliotheks-Repository, ausschließlich design und updated. */
const GW_DESIGNS = [
  {id:"standard", label:"Standard"},
  {id:"papier", label:"Papier"},
  {id:"kontrast", label:"Hoher Kontrast"},
  {id:"ozean", label:"Ozean"}
];
const GW_DESIGN_IDS = GW_DESIGNS.map(d => d.id);
const GW_THEMES = [["auto", "Automatisch"], ["light", "Hell"], ["dark", "Dunkel"]];
const GW_DESIGN_LOCAL_KEY = "gw.design.local.", GW_DESIGN_PROFILE_KEY = "gw.design.profile.", GW_DESIGN_THEME_KEY = "gw.design.theme", GW_DESIGN_LAST_KEY = "gw.design.last";
const GW_DESIGN = {inst:"", profile:null, loaded:false, loading:false, error:""};

function gwDesignRead(key){ try { return typeof store !== "undefined" && store ? store.get(key) : null; } catch (e) { return null; } }
function gwDesignWrite(key, value){ try { if (typeof store !== "undefined" && store) store.set(key, value); } catch (e) {} }
function gwDesignEsc(value){ return typeof esc === "function" ? esc(value) : String(value == null ? "" : value); }
function gwDesignLabel(id){ const d = GW_DESIGNS.find(x => x.id === id); return d ? d.label : "Standard"; }
function gwDesignInstance(){
  const id = typeof accActiveId === "function" ? accActiveId() : 0;
  const repo = typeof S !== "undefined" && S && S.owner && S.repo ? String(S.owner + "/" + S.repo).toLowerCase() : "";
  return (id ? "u" + id : "lokal") + ":" + (repo || "ohne-repo");
}
function gwDesignLogin(){
  try { if (typeof accActive === "function"){ const a = accActive(); if (a && a.login) return String(a.login); } } catch (e) {}
  return typeof S !== "undefined" && S && S.login ? String(S.login) : "";
}
function gwDesignProfilePath(login){
  const l = String(login || "").toLowerCase();
  return /^[a-z0-9-]+$/.test(l) ? "profil/" + l + ".yml" : "";
}
function gwDesignJson(key){
  const raw = gwDesignRead(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
function gwDesignLocal(){
  const o = gwDesignJson(GW_DESIGN_LOCAL_KEY + gwDesignInstance());
  return o && GW_DESIGN_IDS.includes(o.design) ? o : null;
}
/* Zuletzt gewählte Gestaltung dieses Geräts (#1033): sie wird gemalt, solange die Instanz (Konto und
   Repository) noch nicht feststeht oder ihre Vorgabe nicht gelesen ist, also beim Start und offline.
   Ist die Instanz bekannt und gelesen, gilt allein ihre Wahl – Standard, wenn sie keine hat. */
function gwDesignLast(){
  const o = gwDesignJson(GW_DESIGN_LAST_KEY);
  return o && GW_DESIGN_IDS.includes(o.design) ? o.design : "";
}
function gwDesignLastSet(design){
  gwDesignWrite(GW_DESIGN_LAST_KEY, JSON.stringify({design:GW_DESIGN_IDS.includes(design) ? design : "standard", at:Date.now()}));
}
function gwDesignInstanzOffen(instance){ return !instance || /:ohne-repo$/.test(instance); }
function gwDesignProfileCached(){
  const o = gwDesignJson(GW_DESIGN_PROFILE_KEY + gwDesignInstance());
  return o && GW_DESIGN_IDS.includes(o.design) ? o : null;
}
function gwDesignProfileCache(p){
  gwDesignWrite(GW_DESIGN_PROFILE_KEY + gwDesignInstance(), p ? JSON.stringify({design:p.design, updated:p.updated || "", at:p.at || Date.now(), sha:p.sha || ""}) : "");
}
function gwDesignProfile(){
  const inst = gwDesignInstance();
  if (GW_DESIGN.inst !== inst){ GW_DESIGN.inst = inst; GW_DESIGN.profile = gwDesignProfileCached(); GW_DESIGN.loaded = false; GW_DESIGN.error = ""; }
  return GW_DESIGN.profile;
}
function gwDesignTheme(){
  const v = gwDesignRead(GW_DESIGN_THEME_KEY);
  return v === "light" || v === "dark" ? v : "auto";
}
function gwDesignOn(){
  const local = gwDesignLocal(), profile = gwDesignProfile(), theme = gwDesignTheme(), instance = gwDesignInstance(), last = gwDesignLast();
  if (local) return {design:local.design, source:"local", local:local.design, profile:profile ? profile.design : "", theme, instance};
  if (profile && GW_DESIGN_IDS.includes(profile.design)) return {design:profile.design, source:"profile", local:"", profile:profile.design, theme, instance};
  if (last && (gwDesignInstanzOffen(instance) || !!GW_DESIGN.error)) return {design:last, source:"last", local:"", profile:"", theme, instance};
  return {design:"standard", source:"standard", local:"", profile:"", theme, instance};
}
function gwDesignApply(){
  const on = gwDesignOn(), root = typeof document !== "undefined" ? document.documentElement : null;
  if (root && root.setAttribute && root.removeAttribute){
    if (on.design === "standard") root.removeAttribute("data-design");
    else root.setAttribute("data-design", on.design);
    if (on.theme === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", on.theme);
  }
  return on;
}
function gwDesignStart(){ return gwDesignApply(); }
function gwDesignSetLocal(design){
  if (!GW_DESIGN_IDS.includes(design)) design = "standard";
  gwDesignWrite(GW_DESIGN_LOCAL_KEY + gwDesignInstance(), JSON.stringify({design, at:Date.now()}));
  gwDesignLastSet(design);
  return gwDesignApply();
}
function gwDesignResetLocal(){
  gwDesignWrite(GW_DESIGN_LOCAL_KEY + gwDesignInstance(), "");
  return gwDesignApply();
}
function gwDesignSetTheme(theme){
  gwDesignWrite(GW_DESIGN_THEME_KEY, theme === "light" || theme === "dark" ? theme : "auto");
  return gwDesignApply();
}
/* Nur design und updated; jede andere Zeile wird abgelehnt, damit nichts stillschweigend übernommen wird. */
function gwDesignProfileParse(text){
  const data = {};
  for (const raw of String(text == null ? "" : text).split(/\r?\n/)){
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!m) return {error:"Zeile nicht lesbar: " + line.slice(0, 60)};
    const key = m[1];
    if (key !== "design" && key !== "updated") return {error:"unbekanntes Feld: " + key};
    if (Object.prototype.hasOwnProperty.call(data, key)) return {error:"Feld doppelt: " + key};
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    data[key] = value;
  }
  if (!data.design) return {error:"design fehlt"};
  if (!GW_DESIGN_IDS.includes(data.design)) return {error:"unbekannte Design-ID: " + data.design};
  if (!data.updated) return {error:"updated fehlt"};
  if (!/^\d{4}-\d{2}-\d{2}T/.test(data.updated) || Number.isNaN(Date.parse(data.updated))) return {error:"updated ist kein Zeitpunkt"};
  return {design:data.design, updated:data.updated};
}
async function gwDesignProfileRead(){
  const path = gwDesignProfilePath(gwDesignLogin());
  if (!path) return {error:"Ohne angemeldetes Konto gibt es keine Profil-Vorgabe."};
  const branch = await defaultBranch();
  const file = await GW_PORTS.git.getFile(path, branch, {optional:true});
  if (!file){ gwDesignProfileCache(null); return null; }
  const parsed = gwDesignProfileParse(file.text);
  if (parsed.error) return {error:parsed.error, path};
  const out = {design:parsed.design, updated:parsed.updated, at:Date.now(), path, sha:file.sha || ""};
  gwDesignProfileCache(out);
  return out;
}
async function gwDesignRefresh(force){
  const inst = gwDesignInstance();
  gwDesignProfile();
  gwDesignApply();
  if (!force && (GW_DESIGN.loaded || GW_DESIGN.loading)) return gwDesignOn();
  if (GW_DESIGN.loading) return gwDesignOn();
  GW_DESIGN.loading = true;
  try {
    const p = await gwDesignProfileRead();
    if (gwDesignInstance() !== inst) return gwDesignApply();
    if (p && p.error){ GW_DESIGN.error = p.error; GW_DESIGN.profile = null; gwDesignProfileCache(null); }
    else { GW_DESIGN.error = ""; GW_DESIGN.profile = p; }
    GW_DESIGN.loaded = true;
  } catch (e) {
    if (gwDesignInstance() !== inst) return gwDesignApply();
    GW_DESIGN.error = typeof errText === "function" ? errText(e) : (e && e.message) || "Profil-Vorgabe nicht erreichbar";
    GW_DESIGN.loaded = true;
  } finally { GW_DESIGN.loading = false; }
  const on = gwDesignApply();
  if (on.source === "local" || on.source === "profile") gwDesignLastSet(on.design);
  if (typeof document !== "undefined" && document.getElementById && document.getElementById("gw-design-state")) gwDesignCardRefresh();
  return on;
}
async function gwDesignProfileSave(design){
  if (!GW_DESIGN_IDS.includes(design)) throw {message:"Unbekanntes Design."};
  if (typeof needWrite === "function") needWrite();
  const path = gwDesignProfilePath(gwDesignLogin());
  if (!path) throw {message:"Zum Speichern der Profil-Vorgabe bitte anmelden."};
  const branch = await defaultBranch();
  const current = await GW_PORTS.git.getFile(path, branch, {optional:true}).catch(() => null);
  const head = await GW_PORTS.git.getFile("ghostwriter.yml", branch, {optional:true}).catch(() => null);
  const updated = new Date().toISOString();
  const text = "design: " + design + "\nupdated: \"" + updated + "\"\n";
  try {
    await GW_PORTS.git.pushFiles(branch, [{path, content:text}], "Profil-Vorgabe Design: " + design, "profile.design.update", undefined, current ? current.commit : head && head.commit);
  } catch (e) {
    if (e && (e.code === "offline" || e.code === "server_unavailable") && GW_PORTS.outbox && GW_PORTS.outbox.add){
      const known = gwDesignProfile();
      const pending = await GW_PORTS.outbox.add({repo:S.owner + "/" + S.repo, book:{branch, work_branch:branch}, files:[{path, content:text}],
        message:"Profil-Vorgabe Design: " + design, action:"profile.design.update",
        seen:{[path]:(current && current.sha) || (known && known.sha) || null}, base:{[path]:current ? current.text : null}});
      return {queued:true, pending, design};
    }
    if (e && (e.code === "http_409" || e.code === "http_422")) throw {code:"conflict", message:"Die Profil-Vorgabe wurde inzwischen geändert. Deine lokale Wahl bleibt erhalten; lade die Einstellungen neu."};
    throw e;
  }
  const p = {design, updated, at:Date.now(), path, sha:""};
  GW_DESIGN.inst = gwDesignInstance(); GW_DESIGN.profile = p; GW_DESIGN.loaded = true; GW_DESIGN.error = "";
  gwDesignProfileCache(p);
  gwDesignLastSet(design);
  gwDesignResetLocal();
  return p;
}
function gwDesignStatusHtml(){
  const on = gwDesignOn(), profile = gwDesignProfile();
  let text = "";
  if (on.source === "local"){
    text = "<b>Nur dieses Gerät:</b> " + gwDesignLabel(on.design) + ".";
    if (profile) text += " Profil-Vorgabe: " + gwDesignLabel(profile.design) + ".";
    else if (!GW_DESIGN.error) text += " Keine Profil-Vorgabe.";
  } else if (on.source === "profile"){
    text = "<b>Profil-Vorgabe:</b> " + gwDesignLabel(on.design);
    if (profile && profile.updated) text += " (Stand " + gwDesignEsc(String(profile.updated).slice(0, 10)) + ")";
    text += ". Gilt auf allen Geräten ohne eigene Wahl.";
  } else if (on.source === "last"){
    text = "<b>Zuletzt gewählt:</b> " + gwDesignLabel(on.design) + ". Gilt, bis die Wahl dieses Buchs gelesen ist.";
  } else text = GW_DESIGN.error ? "<b>Standard.</b>" : "<b>Standard.</b> Keine Profil-Vorgabe.";
  if (GW_DESIGN.error) text += " <span class=\"dim\">Profil-Vorgabe nicht gelesen: " + gwDesignEsc(GW_DESIGN.error) + "</span>";
  return text;
}
function gwDesignEinstellungHtml(){
  const on = gwDesignOn(), local = gwDesignLocal(), canProfile = !!gwDesignProfilePath(gwDesignLogin());
  const designs = GW_DESIGNS.map(d => `<option value="${d.id}"${on.design === d.id ? " selected" : ""}>${gwDesignEsc(d.label)}</option>`).join("");
  const themes = GW_THEMES.map(([v, t]) => `<option value="${v}"${on.theme === v ? " selected" : ""}>${gwDesignEsc(t)}</option>`).join("");
  return `<section class="card" data-gw-design-einstellung="1"><b>Design</b>`
    + `<p class="dim" style="margin:6px 0">Gilt für die Arbeitsoberfläche. Die Helligkeit ist davon getrennt und bleibt auf diesem Gerät.</p>`
    + `<label class="gw-design-row">Design <select data-act="gw-design">${designs}</select></label>`
    + `<label class="gw-design-row">Helligkeit <select data-act="gw-design-theme">${themes}</select></label>`
    + `<div id="gw-design-state" class="dim" role="status" style="margin:6px 0">${gwDesignStatusHtml()}</div>`
    + `<div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" data-act="gw-design-profile"${canProfile ? "" : " disabled"}>Als Profil-Vorgabe speichern</button>`
    + `<button class="btn" data-act="gw-design-reset"${local ? "" : " disabled"}>Profil-Vorgabe verwenden</button>`
    + `<button class="btn" data-act="gw-design-refresh">Profil neu laden</button></div><div id="gw-design-msg" class="dim" role="status" style="margin-top:6px"></div></section>`;
}
function gwDesignMsg(text, kind){
  const el = typeof document !== "undefined" && document.getElementById ? document.getElementById("gw-design-msg") : null;
  if (el){ el.className = kind === "err" ? "note err" : "dim"; el.textContent = text || ""; }
}
function gwDesignCardRefresh(){
  const doc = typeof document !== "undefined" && document.getElementById ? document : null;
  if (!doc) return;
  const state = doc.getElementById("gw-design-state");
  if (state) state.innerHTML = gwDesignStatusHtml();
  const on = gwDesignOn(), design = doc.querySelector('[data-act="gw-design"]'), theme = doc.querySelector('[data-act="gw-design-theme"]');
  if (design) design.value = on.design;
  if (theme) theme.value = on.theme;
  const reset = doc.querySelector('[data-act="gw-design-reset"]');
  if (reset) reset.disabled = !gwDesignLocal();
}
function gwDesignBind(){
  if (typeof document === "undefined" || !document.addEventListener) return;
  document.addEventListener("change", ev => {
    const el = ev.target && ev.target.closest ? ev.target.closest('[data-act="gw-design"],[data-act="gw-design-theme"]') : null;
    if (!el) return;
    if (el.getAttribute("data-act") === "gw-design-theme") gwDesignSetTheme(el.value);
    else gwDesignSetLocal(el.value);
    gwDesignCardRefresh();
    gwDesignMsg("");
  });
  document.addEventListener("click", ev => {
    const b = ev.target && ev.target.closest ? ev.target.closest('[data-act="gw-design-profile"],[data-act="gw-design-reset"],[data-act="gw-design-refresh"]') : null;
    if (!b) return;
    const act = b.getAttribute("data-act");
    if (act === "gw-design-profile"){
      gwDesignMsg("Profil-Vorgabe wird gespeichert …");
      gwDesignProfileSave(gwDesignOn().design)
        .then(p => { gwDesignCardRefresh(); gwDesignMsg(p && p.queued ? "Profil-Vorgabe ist vorgemerkt und wird hochgeladen, sobald Netz da ist. Die lokale Wahl bleibt." : "Profil-Vorgabe gespeichert. Sie gilt auf allen Geräten ohne eigene Wahl."); })
        .catch(e => gwDesignMsg(typeof errText === "function" ? errText(e) : (e && e.message) || "Nicht gespeichert.", "err"));
    } else if (act === "gw-design-reset"){
      gwDesignResetLocal();
      gwDesignRefresh(true).then(() => { gwDesignCardRefresh(); gwDesignMsg("Profil-Vorgabe gilt wieder."); })
        .catch(e => gwDesignMsg(typeof errText === "function" ? errText(e) : (e && e.message) || "Nicht geladen.", "err"));
    } else {
      gwDesignMsg("Profil-Vorgabe wird geladen …");
      gwDesignRefresh(true).then(() => { gwDesignCardRefresh(); gwDesignMsg("Profil-Vorgabe geladen."); })
        .catch(e => gwDesignMsg(typeof errText === "function" ? errText(e) : (e && e.message) || "Nicht geladen.", "err"));
    }
  });
}
if (typeof document !== "undefined" && document.addEventListener) gwDesignBind();
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("online", () => { gwDesignRefresh(true).catch(() => {}); });
