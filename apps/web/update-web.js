/* Updates der installierbaren Web-App (#839). Nur auf ausdrücklichen Klick wird neu geladen. */
const UPD = {registration:null, ready:false, active:false, version:"", build:"", checked:Number(store.get("gw.updCheck") || 0), applying:false, dismissed:false};
const UPD_INTERVAL = 30 * 60 * 1000;
function updOffline(){ return NET.online === false || (typeof navigator !== "undefined" && navigator.onLine === false); }
// Nur eine andere Version ist eine neue Version; ein neuer Bau derselben Version heißt Fassung (#1672).
function updGleicherStand(version){ return typeof APP_VERSION !== "undefined" && !!version && version === APP_VERSION; }
function updText(version, build){
  const v = version || UPD.version || "", kurz = (build || UPD.build || "").slice(0, 12);
  if (updGleicherStand(v)) return `Neue Fassung${kurz ? " (Bau " + kurz + ")" : ""} bereit.`;
  return `Neue Version${v ? " " + v : ""} verfügbar.`;
}
function updBanner(){
  const el = $("update"); if (!el) return;
  const dismissed = (UPD.dismissed || (UPD.build && store.get("gw.updLater") === UPD.build)) && !UPD.active;
  el.hidden = dismissed || (!UPD.ready && !UPD.active);
  if (el.hidden) return;
  const text = UPD.active ? `${updGleicherStand(UPD.version) ? "Neue Fassung" : "Neue Version"} ist aktiv. Bitte lade diesen Tab neu.` : `${updText()} Nicht hochgeladene Änderungen bleiben auf diesem Gerät gespeichert.`;
  el.innerHTML = `${esc(text)} <button class="btn" data-act="upd-apply">${UPD.active ? "Jetzt neu laden" : "Jetzt aktualisieren"}</button>${UPD.active ? "" : ' <button class="link" data-act="upd-later">Später</button>'}`;
}
function updMarkReady(version, build){ if (build && UPD.build && build !== UPD.build) UPD.dismissed = false; UPD.ready = true; UPD.active = false; UPD.version = version || UPD.version; UPD.build = build || UPD.build; updBanner(); }
function updSettingsHtml(result){
  if (result.state === "neu") return `${esc(updText(result.version, result.build))} <button class="btn" data-act="set-update-apply">Jetzt neu starten</button>`;
  if (result.state === "offline") return "Offline – Prüfen geht erst wieder mit Netz.";
  if (result.state === "fehler") return "Die Fassung konnte gerade nicht geprüft werden. Bitte später erneut versuchen.";
  return "Du hast die neueste Fassung.";
}
async function updReadVersion(){
  const r = await fetch("version.json", {cache:"no-store"});
  if (!r || !r.ok) throw new Error("version.json nicht erreichbar");
  const data = await r.json();
  if (!data || typeof data.build !== "string" || typeof data.version !== "string") throw new Error("version.json ungültig");
  return data;
}
async function updCheck(force=false){
  if (updOffline()) return {state:"offline", version:UPD.version, build:UPD.build};
  if (!force && Date.now() - UPD.checked < UPD_INTERVAL) return {state:UPD.state || "aktuell", version:UPD.version, build:UPD.build, skipped:true};
  UPD.checked = Date.now(); store.set("gw.updCheck", String(UPD.checked));
  try { if (UPD.registration && UPD.registration.update) await UPD.registration.update(); } catch (e) { /* Die Versionsdatei kann trotzdem erreichbar sein. */ }
  try {
    const data = await updReadVersion(); UPD.version = data.version; UPD.build = data.build;
    if (data.build !== APP_BUILD){ updMarkReady(data.version, data.build); UPD.state = "neu"; return {state:"neu", version:data.version, build:data.build}; }
    if (UPD.registration && UPD.registration.waiting){ updMarkReady(data.version, data.build); UPD.state = "neu"; return {state:"neu", version:data.version, build:data.build}; }
    UPD.ready = false; UPD.active = false; UPD.state = "aktuell"; updBanner();
    return {state:"aktuell", version:data.version, build:data.build};
  } catch (e) {
    UPD.state = updOffline() ? "offline" : "fehler";
    return {state:UPD.state, version:UPD.version, build:UPD.build};
  }
}
function updWatch(reg){
  UPD.registration = reg;
  const waiting = () => { if (reg.waiting && navigator.serviceWorker.controller) updMarkReady(UPD.version, UPD.build); };
  reg.addEventListener("updatefound", () => {
    const worker = reg.installing; if (!worker) return;
    worker.addEventListener("statechange", () => { if (worker.state === "installed" && navigator.serviceWorker.controller) updReadVersion().then(v => updMarkReady(v.version, v.build)).catch(() => updMarkReady()); });
  });
  waiting();
}
function updInit(){
  // „Später“ gilt bis zum nächsten Öffnen; danach darf der Hinweis wieder erscheinen.
  store.set("gw.updLater", "");
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1"))
    navigator.serviceWorker.register("sw.js").then(reg => { updWatch(reg); return updCheck(false); }).catch(() => updCheck(false));
  else updCheck(false);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) updCheck(false); });
  navigator.serviceWorker && navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (UPD.applying){ location.reload(); return; }
    UPD.active = true; UPD.ready = true; updBanner();
  });
}
function updEditorDirty(){
  const a = typeof GW_EDITOR !== "undefined" && (GW_EDITOR.field || GW_EDITOR.active);
  return !!(a && a.area && a.area.value !== a.initial);
}
async function updApply(){
  if (updEditorDirty()) return {state:"ungespeichert"};
  try {
    const items = typeof OB !== "undefined" && OB.all ? await OB.all() : [];
    if (items.length && GW_PORTS.outbox && GW_PORTS.outbox.flush) await GW_PORTS.outbox.flush();
    const pending = typeof OB !== "undefined" && OB.all ? await OB.all() : [];
    if (pending.length && !confirm(`${pending.length === 1 ? "Eine Änderung liegt" : pending.length + " Änderungen liegen"} noch nicht hochgeladen auf diesem Gerät. Sie bleiben beim Neuladen in der Outbox erhalten und können später hochgeladen werden. Trotzdem aktualisieren?`)) return {state:"abgebrochen"};
  } catch (e) { return {state:"fehler"}; }
  const waiting = UPD.registration && UPD.registration.waiting;
  if (!waiting){ location.reload(); return {state:"neu laden"}; }
  UPD.applying = true;
  const changed = new Promise(resolve => {
    const done = () => resolve(true);
    navigator.serviceWorker.addEventListener("controllerchange", done, {once:true});
    setTimeout(() => resolve(false), 10000);
  });
  waiting.postMessage({type:"SKIP_WAITING"});
  await changed;
  location.reload();
  return {state:"aktualisiert"};
}
async function updResetShell(reload=true){
  const names = await caches.keys();
  await Promise.all(names.filter(n => n.startsWith("gw-web-")).map(n => caches.delete(n)));
  if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations){
    const root = new URL("./", location.href).pathname;
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.filter(r => { try { const p = new URL(r.scope).pathname; return p === root || p.startsWith(root); } catch (e) { return false; } }).map(r => r.unregister()));
  }
  if (reload) location.reload();
  return names.filter(n => n.startsWith("gw-web-"));
}
document.addEventListener("click", async ev => {
  const b = ev.target.closest && ev.target.closest('[data-act^="upd-"]'); if (!b) return;
  ev.preventDefault();
  if (b.dataset.act === "upd-later"){ UPD.dismissed = true; if (UPD.build) store.set("gw.updLater", UPD.build); const el = $("update"); if (el) el.hidden = true; }
  if (b.dataset.act === "upd-apply"){
    const r = await updApply();
    if (r.state === "ungespeichert"){ const el = $("update"); if (el) el.textContent = "Bitte speichere den geänderten Abschnitt, bevor du aktualisierst."; }
  }
});
updInit();
