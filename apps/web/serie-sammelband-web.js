/* ---------- Sammelband (#951 1c, series.omnibus.edit.open, series.omnibus.update) ----------
   „Sammelband“ auf der Seite einer Serie zeigt das Formular „sammelband“ (Titel, Untertitel, Bände mit gewählter Auflage, Teile der Bände, Vor- und Nachwort, ISBN). Gespeichert wird wie mit
   scripts/series.py omnibus-update (START.md, „Serien“): series/<ser-id>/omnibus.yml auf dem Standard-Branch, ein Commit, danach wieder das Formular. Jede inhaltliche Änderung setzt
   die Freigabe zurück (status: draft). Freigeben, Freigabe zurücknehmen und Veröffentlichen (series.omnibus.approve, .revoke, .publish, #1873 Teil C) setzen nur den Status bzw. die nächste
   Auflage (current_edition + 1) und brauchen eine ausdrückliche Bestätigung; den Bau prüft weiterhin `scripts/build_omnibus.py --check`, die Veröffentlichung baut die Action.
   Gelesen wird frisch vom Standard-Branch. Die Knöpfe dazu setzt die App an die Serienansicht (die Vorlage „sammelband“ fehlt in der eingebauten UI-Laufzeit). */
const OM_KEEP = {dedication:"Widmung", foreword:"Vorwort", prologue:"Prolog", epilogue:"Epilog", afterword:"Nachwort", acknowledgments:"Danksagung"};
const OM_FIELDS = ["title", "subtitle", "status", "volumes", "keep_matter", "foreword", "afterword", "publication", "typesetting", "formats", "current_edition"];
const omStable = v => JSON.stringify(v === undefined ? null : v, (k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x);
const omEmpty = v => v == null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);
const omLast = b => { const e = b && b.last_edition && b.last_edition.number, all = ((b && b.editions) || []).map(x => Number(x && typeof x === "object" ? (x.number || x.edition) : x)).filter(Boolean); return Number(e) || (all.length ? Math.max(...all) : 0); };
/* Datei wie series.py omnibus_save(): feste Schlüsselfolge, leere Felder entfallen (0 bleibt), Unbekanntes entfällt, status mindestens draft */
function omDump(om){
  const data = {}; OM_FIELDS.forEach(k => { if (k in om && !omEmpty(om[k])) data[k] = om[k]; }); if (!data.status) data.status = "draft";
  const out = {}; OM_FIELDS.forEach(k => { if (k in data) out[k] = data[k]; });
  return window.jsyaml.dump(out, {lineWidth:-1, noArrayIndent:true});
}
async function omFormData(sid){
  const sy = await serYaml(`series/${sid}/series.yml`); if (!sy) throw {message:"Die Serie „" + sid + "“ ist nicht lesbar (series/" + sid + "/series.yml)."};
  const om = (await serYaml(`series/${sid}/omnibus.yml`)) || {}, has = Object.keys(om).length > 0, title = sy.title || sid;
  const picked = new Map((om.volumes || []).map(v => v && typeof v === "object" ? [v.branch, v.edition || ""] : [v, ""])), books = new Map(((S.lib && S.lib.books) || []).map(b => [b.branch, b]));
  const keep = om.keep_matter !== undefined ? om.keep_matter || [] : ["prologue", "epilogue"], pub = om.publication || {}, edition = Number(om.current_edition) || 0;
  const vols = (sy.volumes || []).map((br, n) => { const b = books.get(br) || {}, last = omLast(b);
    return {OV_NUMBER:n + 1, OV_BRANCH:br, OV_TITLE:b.title || br, OV_LAST:last, OV_ON:picked.has(br) ? "1" : "", OV_EDITION:picked.get(br) || "", OV_TEXT:last ? `neueste Auflage ${last}` : "noch keine Auflage"}; });
  return Object.assign(base(), {SERIES_ID:sy.id || sid, SERIES_TITLE:title, OMNIBUS_TITLE:om.title || `${title} – Sammelband`, OMNIBUS_SUBTITLE:om.subtitle || "", OMNIBUS_STATE:has ? om.status || "" : "",
    OMNIBUS_FOREWORD:om.foreword || "", OMNIBUS_AFTERWORD:om.afterword || "", OMNIBUS_ISBN_PRINT:pub.isbn_print || "", OMNIBUS_ISBN_EBOOK:pub.isbn_ebook || "", OMNIBUS_EDITION:String(edition),
    OMNIBUS_TAG:`${bookSlug(title)}-sammelband-auflage-${edition + 1}`, OVOLUMES:vols, KEEP:Object.keys(OM_KEEP).map(k => ({K_KIND:k, K_LABEL:OM_KEEP[k], K_ON:keep.includes(k) ? "1" : ""}))});
}
async function omEditOpen(data, keepMsg){
  const sid = String((data && data.series_id) || ""); S.from = {view:"series", arg:sid}; if (!keepMsg) S.msg = null; busy("Formular wird geladen …");
  try {
    if (!(await serIsLibrary(await defaultBranch()))){ S.msg = {kind:"info", html:SER_NOT_LIBRARY}; return back(); }
    form("sammelband", await omFormData(sid));
  } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; return back(); }
}
/* Eingaben anwenden wie series.py omnibus_update(); liefert die neue omnibus.yml als Objekt oder wirft {message} */
function omApply(s, old, d){
  const vols = (s.volumes || []).slice(), om = old && Object.keys(old).length ? Object.assign({}, old) : {title:`${s.title} – Sammelband`, status:"draft", current_edition:0};
  const before = {}; OM_FIELDS.filter(k => k !== "status" && k !== "current_edition").forEach(k => { before[k] = omStable(om[k]); });
  for (const k of ["title", "subtitle", "foreword", "afterword"]) if (d[k] != null) om[k] = String(d[k]).trim();
  if (d.keep_matter != null) om.keep_matter = Array.from(d.keep_matter).map(String);
  if (d.publication != null){ const p = {}; Object.keys(d.publication).forEach(k => { const v = String(d.publication[k] == null ? "" : d.publication[k]).trim(); if (v) p[k] = v; }); om.publication = p; }
  if (d.volumes != null){
    const out = [];
    for (let v of d.volumes){
      v = v && typeof v === "object" ? v : {branch:v};
      if (!vols.includes(v.branch)) throw {message:`„${v.branch}“ ist kein Band der Serie`};
      const e = v.edition ? Number(v.edition) : 0; if (v.edition && !Number.isInteger(e)) throw {message:`Auflage „${v.edition}“ ist keine ganze Zahl`};
      out.push(e ? {branch:v.branch, edition:e} : {branch:v.branch});
    }
    om.volumes = out.sort((a, b) => vols.indexOf(a.branch) - vols.indexOf(b.branch));
  }
  if (!om.title) throw {message:"Titel des Sammelbands fehlt"};
  if (!om.volumes || !om.volumes.length) throw {message:"Mindestens ein Band wählen"};
  if (Object.keys(before).some(k => omStable(om[k]) !== before[k])) om.status = "draft";
  return om;
}
async function omUpdate(d){
  const sid = String((d && d.series_id) || ""); busy("Sammelband wird gespeichert …");
  try {
    const {def, s} = await serLoad(sid), old = await serYaml(`series/${s.id}/omnibus.yml`), om = omApply(s, old, d || {}), was = old && old.status === "approved";
    await GW_PORTS.git.pushFiles(def, [{path:`series/${s.id}/omnibus.yml`, content:omDump(om)}], `Sammelband der Serie „${s.title}“ ${old && Object.keys(old).length ? "geändert" : "angelegt"}`, "series.omnibus.update");
    S.seriesFor = null;
    S.msg = {kind:"ok", html:`<b>Sammelband „${esc(om.title)}“ gespeichert.</b>` + (was && om.status === "draft" ? " Die Freigabe wurde zurückgesetzt; geprüft und freigegeben wird im Chat." : om.status === "draft" ? " Er ist ein Entwurf; geprüft und freigegeben wird im Chat." : "")};
  } catch (e) { S.msg = {kind:"err", html:"<b>Nicht gespeichert.</b> " + esc(errText(e))}; }
  return omEditOpen({series_id:sid}, true);
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"series.omnibus.edit.open": data => omEditOpen(data), "series.omnibus.update": data => omUpdate(data)});

/* ---------- Freigeben, Freigabe zurücknehmen, Veröffentlichen (#1873 Teil C) ----------
   Wie series.py omnibus_approve()/omnibus_publish(): nur der Status bzw. die nächste Auflage in omnibus.yml, ein Commit
   auf dem Standard-Branch. Freigeben und Veröffentlichen dürfen nur Freigabeberechtigte (Rolle, #762); alle drei
   verlangen eine ausdrückliche Bestätigung. Den Bau prüft weiterhin build_omnibus.py --check; das Veröffentlichen
   baut und veröffentlicht die Action. */
async function omStatus(data, mode){
  const sid = String((data && data.series_id) || "");
  busy(mode === "publish" ? "Auflage wird vorbereitet …" : mode === "revoke" ? "Freigabe wird zurückgenommen …" : "Sammelband wird freigegeben …");
  try {
    if (!(data && (data.confirm === true || data.confirm === "true"))) throw {message:"Nur mit ausdrücklicher Bestätigung."};
    if (mode !== "revoke"){ const rw = typeof roleWhy === "function" ? roleWhy("series.omnibus.approve") : ""; if (rw) throw {message:rw}; }
    const {def, s} = await serLoad(sid), om = await serYaml(`series/${s.id}/omnibus.yml`);
    if (!om || !Object.keys(om).length) throw {message:"Es gibt noch keinen Sammelband dieser Serie"};
    if (mode === "publish"){
      if (om.status !== "approved") throw {message:"Der Sammelband ist nicht freigegeben"};
      om.current_edition = (Number(om.current_edition) || 0) + 1;
    } else om.status = mode === "revoke" ? "draft" : "approved";
    const action = `series.omnibus.${mode}`;
    await GW_PORTS.git.pushFiles(def, [{path:`series/${s.id}/omnibus.yml`, content:omDump(om)}],
      mode === "publish" ? `Nächste Auflage des Sammelbands der Serie „${s.title}“ vorbereitet (Auflage ${om.current_edition})` : mode === "revoke" ? `Freigabe des Sammelbands der Serie „${s.title}“ zurückgenommen` : `Sammelband der Serie „${s.title}“ freigegeben`, action);
    S.seriesFor = null;
    S.msg = {kind:"ok", html:mode === "publish" ? `<b>Auflage ${esc(String(om.current_edition))} vorbereitet.</b> Die Action „Sammelband veröffentlichen“ baut und veröffentlicht sie.`
      : mode === "revoke" ? `<b>Freigabe zurückgenommen.</b> Der Sammelband der Serie „${esc(s.title)}“ ist wieder ein Entwurf.`
      : `<b>Sammelband freigegeben.</b> Veröffentlichen stößt die nächste Auflage an.`};
  } catch (e) { S.msg = {kind:"err", html:"<b>Nicht gespeichert.</b> " + esc(errText(e))}; }
  return show("series", sid);
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "series.omnibus.approve": data => omStatus(data, "approve"),
  "series.omnibus.revoke": data => omStatus(data, "revoke"),
  "series.omnibus.publish": data => omStatus(data, "publish")
});
/* Knöpfe an der Serienansicht, solange es einen Sammelband gibt (die Vorlage „sammelband“ fehlt in der UI-Laufzeit). */
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
  if (prev) prev(name, root);
  if (name !== "serie" || !root || !root.insertAdjacentHTML) return;
  const sid = S.series && S.series.id; if (!sid) return;
  Promise.resolve().then(async () => {
    try {
      const om = await serYaml(`series/${sid}/omnibus.yml`);
      if (!om || !Object.keys(om).length || !root.isConnected || (root.previousElementSibling && root.previousElementSibling.hasAttribute && root.previousElementSibling.hasAttribute("data-om-actions"))) return;
      const ap = om.status === "approved";
      const b = (act, label) => `<button class="btn" data-om-act="${act}" data-series="${esc(sid)}">${label}</button>`;
      const bar = `<div class="row" data-om-actions style="display:flex;gap:8px;justify-content:flex-end;margin:0 0 8px">${ap ? b("revoke", "Freigabe zurücknehmen") + b("publish", "Veröffentlichen") : b("approve", "Sammelband freigeben")}</div>`;
      root.insertAdjacentHTML("beforebegin", bar);
      const host = root.previousElementSibling;
      if (host && host.querySelectorAll) host.querySelectorAll("[data-om-act]").forEach(btn => btn.addEventListener("click", () => {
        const act = btn.getAttribute("data-om-act"), label = act === "publish" ? "Nächste Auflage vorbereiten?" : act === "revoke" ? "Freigabe des Sammelbands zurücknehmen?" : "Sammelband freigeben?";
        if (typeof window.confirm === "function" && !window.confirm(label)) return;
        GW_PORTS.actions[`series.omnibus.${act}`]({series_id:sid, confirm:true});
      }));
    } catch (e) {}
  });
}; }
