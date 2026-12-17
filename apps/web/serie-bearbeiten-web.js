/* ---------- Serie anlegen und bearbeiten (#951 1c, series.create.open, series.create, series.edit.open, series.update) ----------
   „Neue Serie“ im Bücherregal und „Bearbeiten“ auf der Seite einer Serie zeigen das Formular „serie-bearbeiten“. Gespeichert wird wie mit scripts/series.py (START.md, „Serien“):
   series/<ser-id>/series.yml auf dem Standard-Branch (kein Arbeits-Branch, kein Buchtext), ein Commit mit „Serie „Titel“ angelegt“ bzw. „… geändert“. Die ID entsteht aus dem Titel
   („ser-“ + Kurzform, höchstens 40 Zeichen) und bleibt beim Bearbeiten. Serien gibt es nur in Bibliotheken: In einem Einzelbuch kommt statt des Formulars der Hinweis auf die Umwandlung.
   Gemeinsam genutzt von den Bandaktionen (serSave, serLoad): Lesen frisch vom Standard-Branch, Schreiben mit einem Commit. */
const SER_KINDS = ["continuous", "standalone"];
const SER_KEYS = ["id", "title", "subtitle", "kind", "description", "issn", "also_in_series", "ai", "volumes"];
/* ID aus dem Titel wie scripts/series.py create(): ser- + Slug (höchstens 40 Zeichen, ohne Randstriche) */
function serIdFromTitle(title){ return "ser-" + (bookSlug(title).slice(0, 40).replace(/^-+|-+$/g, "") || "serie"); }
/* Datei wie series.py save(): feste Schlüsselfolge, leere optionale Felder entfallen, Unbekanntes bleibt hinten */
function serDump(s){
  const out = {};
  SER_KEYS.forEach(k => { if (k in s && (s[k] || ["id", "title", "kind", "volumes"].includes(k) || s[k] === false)) out[k] = s[k]; });
  Object.keys(s).forEach(k => { if (!SER_KEYS.includes(k)) out[k] = s[k]; });
  return window.jsyaml.dump(out, {lineWidth:-1});
}
async function serIsLibrary(def){
  const cfg = window.jsyaml.load((await getFile("ghostwriter.yml", def, true)).text) || {};
  return !(((cfg.structure || {}).chapters || []).length);
}
const SER_NOT_LIBRARY = "<b>Serien gibt es nur in einer Bibliothek.</b> Dieses Repository ist ein einzelnes Buch. Wandle es zuerst in eine Bibliothek um (Actions → „In Bibliothek umwandeln“, siehe docs/UPDATES.md).";
/* Alle Serien des Standard-Branchs frisch gelesen: [{id, dir, title, data}] */
async function serKnown(){
  const dirs = (await listDefault("series")).filter(e => e.type === "dir" || (e.type == null && !String(e.name).includes(".")));
  return (await pool(dirs, 6, async d => { const y = await serYaml(`series/${d.name}/series.yml`); return y ? {id:y.id || d.name, dir:d.name, title:y.title || d.name, data:y} : null; })).filter(Boolean);
}
/* Eine Serie für eine Änderung frisch lesen; Serien nur in Bibliotheken, Schreibrecht nötig */
async function serLoad(sid){
  needWrite();
  const info = await GW_PORTS.git.repoInfo(S.owner, S.repo);
  if (info && info.permissions && info.permissions.push === false) throw {message:"Dein GitHub-Zugang hat kein Schreibrecht an diesem Repository."};
  const def = await defaultBranch();
  if (!(await serIsLibrary(def))) throw {message:"Serien gibt es nur in einer Bibliothek. Dieses Repository ist ein einzelnes Buch."};
  if (!sid) return {def};
  const y = await serYaml(`series/${sid}/series.yml`); if (!y) throw {message:"Die Serie „" + sid + "“ ist nicht lesbar (series/" + sid + "/series.yml)."};
  return {def, s:Object.assign({}, y, {id:y.id || sid})};
}
async function serSave(def, s, message, action){
  await GW_PORTS.git.pushFiles(def, [{path:`series/${s.id}/series.yml`, content:serDump(s)}], message, action);
  S.seriesFor = null;
  if (S.lib){   // das Bücherregal zeigt die Änderung sofort; „Neu laden“ holt später library.json
    const list = S.lib.series || (S.lib.series = []), row = list.find(x => x.id === s.id), nv = {id:s.id, title:s.title, volumes:s.volumes || []};
    if (row) Object.assign(row, nv); else list.push(nv);
  }
}
async function serFormData(sid, draft, soft){
  draft = draft || {}; let cur = {};
  if (sid){ const y = await serYaml(`series/${sid}/series.yml`); if (!y && !soft) throw {message:"Die Serie „" + sid + "“ ist nicht lesbar (series/" + sid + "/series.yml)."}; cur = y || {}; }
  const pick = (k, d) => draft[k] !== undefined ? draft[k] : cur[k] !== undefined ? cur[k] : d;
  const also = draft.also_in_series !== undefined ? draft.also_in_series : cur.also_in_series;
  return Object.assign(base(), {SERIES_ID:sid || "", SERIES_TITLE:pick("title", ""), SERIES_SUBTITLE:pick("subtitle", ""), SERIES_KIND:SER_KINDS.includes(pick("kind", "")) ? pick("kind", "") : "continuous",
    SERIES_DESCRIPTION:pick("description", ""), SERIES_ISSN:pick("issn", ""), SERIES_ALSO:also === false || also === "false" ? "false" : "true", ERROR_TEXT:draft.error || "",
    TAKEN:(await serKnown()).filter(k => k.id !== sid).map(k => ({TAKEN_TITLE:k.title}))});
}
async function serEditOpen(sid, from){
  S.from = from; S.msg = null; busy("Formular wird geladen …");
  try {
    if (!(await serIsLibrary(await defaultBranch()))){ S.msg = {kind:"info", html:SER_NOT_LIBRARY}; return back(); }
    form("serie-bearbeiten", await serFormData(sid));
  } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; return back(); }
}
function serCreateOpen(){ return serEditOpen("", S.view === "library" || !S.book ? {view:"library"} : here()); }
function serUpdateOpen(data){ return serEditOpen(String((data && data.series_id) || ""), {view:"series", arg:data && data.series_id}); }
/* Eingaben prüfen wie series.py create()/update(); liefert {title, subtitle, kind, description, issn, also} oder wirft {message} */
function serFields(d){
  const f = {title:String(d.title || "").trim(), subtitle:String(d.subtitle || "").trim(), kind:String(d.kind || "continuous"), description:String(d.description || "").trim(), issn:String(d.issn || "").trim(),
    also:!(d.also_in_series === false || d.also_in_series === "false" || d.also_in_series === "nein")};
  if (!f.title) throw {message:"Titel der Serie fehlt"};
  if (!SER_KINDS.includes(f.kind)) throw {message:"Art: " + SER_KINDS.join(", ")};
  return f;
}
async function serSubmit(d, sid){
  const again = msg => serFormData(sid, Object.assign({}, d, {error:msg}), true).then(x => { S.msg = null; form("serie-bearbeiten", x); });
  busy(sid ? "Serie wird gespeichert …" : "Serie wird angelegt …");
  let f; try { f = serFields(d); } catch (e) { return again(e.message); }
  try {
    const {def, s:old} = await serLoad(sid), known = await serKnown(), s = old ? Object.assign({}, old) : {id:serIdFromTitle(f.title), volumes:[]};
    if (!sid){
      const dup = known.find(k => k.id === s.id || k.title.toLowerCase() === f.title.toLowerCase());
      if (dup) return again(`Es gibt schon eine Serie „${dup.title}“ (${dup.id})`);
    } else if (known.some(k => k.id !== sid && k.title.toLowerCase() === f.title.toLowerCase())) return again("Es gibt schon eine Serie mit diesem Titel");
    Object.assign(s, {title:f.title, subtitle:f.subtitle, kind:f.kind, description:f.description});
    if (f.issn) s.issn = f.issn; else delete s.issn;
    if (f.also) delete s.also_in_series; else s.also_in_series = false;   // Vorgabe: an
    await serSave(def, s, sid ? `Serie „${s.title}“ geändert` : `Serie „${s.title}“ angelegt`, sid ? "series.update" : "series.create");
    S.msg = {kind:"ok", html:`<b>Serie „${esc(s.title)}“ ${sid ? "gespeichert" : "angelegt"}.</b>` + (sid ? "" : " Füge Bände auf der Seite der Serie hinzu.")};
    S.from = null; return show("series", s.id);
  } catch (e) {
    S.msg = {kind:"err", html:"<b>Nicht gespeichert.</b> " + esc(errText(e))}; const f2 = S.from; S.from = null; return show((f2 && f2.view) || "library", f2 && f2.arg);
  }
}
/* KI-Zugänge der Serie (#1440, Q346): series/<id>/series.yml → ai.accesses und ai.default_provider.
   Fehlt der Block, erbt die Serie von der Bibliothek; ausdrücklich leer heißt „nichts“ (enabled:false, leere Werte). */
async function serAiLoad(sid){
  const y = await serYaml(`series/${sid}/series.yml`), ai = y && y.ai && typeof y.ai === "object" && !Array.isArray(y.ai) ? y.ai : {};
  return {accesses:ai.accesses && typeof ai.accesses === "object" && !Array.isArray(ai.accesses) ? ai.accesses : {}, default_provider:String(ai.default_provider || "")};
}
async function serAiSave(sid, block){
  const {def, s:old} = await serLoad(sid), s = Object.assign({}, old);
  block = block || {};
  const accesses = block.accesses && typeof block.accesses === "object" ? block.accesses : {};
  if (!Object.keys(accesses).length && !block.default_provider) delete s.ai;
  else {
    const ai = {};
    if (Object.keys(accesses).length) ai.accesses = accesses;
    if (block.default_provider) ai.default_provider = block.default_provider;
    s.ai = ai;
  }
  await serSave(def, s, `KI-Zugänge der Serie „${s.title}“ geändert`, "series.update");
  return s.ai || {};
}
GW_PORTS.series = Object.assign(GW_PORTS.series || {}, {ai:serAiLoad, aiSave:serAiSave});
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"series.create.open": () => serCreateOpen(), "series.create": data => serSubmit(data || {}, ""),
  "series.edit.open": data => serUpdateOpen(data), "series.update": data => serSubmit(data || {}, String((data && data.series_id) || ""))});
