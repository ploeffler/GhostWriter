/* ---------- Serienansicht (#742, #955) ----------
   „Serie öffnen ›“ im Bücherregal zeigt die Serie mit dem Widget „serie“ aus ghostwriter-ui: Titel, Art, Bände in Reihenfolge (die Zeile öffnet den Band), Figuren und Begriffe der Serie, Sammelband.
   Gelesen aus series/<ser-id>/ auf dem Standard-Branch (series.yml, characters/char-*.md, glossary.yml, omnibus.yml); die Bände aus library.json.
   Titel, Bände und Reihenfolge ändert serie-bearbeiten-web.js bzw. serie-baende-web.js, den Sammelband (Formular, Speichern) serie-sammelband-web.js (#951); Freigeben und Veröffentlichen des Sammelbands bleiben im Chat (Knopf-Inventar, applyNa). */
const SER_KIND = {continuous:"durchgehende Handlung", standalone:"eigenständige Bände"};
async function serYaml(path){ try { return window.jsyaml.load((await getFile(path, null, true)).text) || {}; } catch (e) { return null; } }
/* Gesamtfortschritt der Serie als Text hinter der Bandzahl (#955): Mittel der Bandfortschritte der gefundenen Bände */
function serProgress(rows){ const f = rows.filter(v => v.V_STATE_TEXT !== "nicht gefunden"); return f.length ? " · " + Math.round(f.reduce((n, v) => n + (+v.V_PROGRESS || 0), 0) / f.length) + " % geschrieben" : ""; }
async function seriesData(id){
  const sy = await serYaml(`series/${id}/series.yml`); if (!sy) throw {message:"Die Serie „" + id + "“ ist nicht lesbar (series/" + id + "/series.yml)."};
  const books = new Map(((S.lib && S.lib.books) || []).map(b => [b.branch, b])), vols = sy.volumes || [], inLib = ((S.lib && S.lib.series) || []).find(s => s.id === id);
  const rows = vols.map((br, n) => { const b = books.get(br);
    if (!b) return {V_NUMBER:n + 1, V_BRANCH:br, V_TITLE:br, V_TITLE_SHORT:br.split("/").pop(), V_STATE:"setup", V_STATE_TEXT:"nicht gefunden", V_PROGRESS:0, V_PROGRESS_TEXT:"", V_EDITION_TEXT:""};
    const r = bookRow(b); return {V_NUMBER:n + 1, V_BRANCH:br, V_TITLE:r.BOOK_TITLE, V_TITLE_SHORT:r.BOOK_TITLE_SHORT, V_STATE:r.BOOK_STATE, V_STATE_TEXT:r.BOOK_STATE_TEXT, V_PROGRESS:r.BOOK_PROGRESS, V_PROGRESS_TEXT:r.BOOK_PROGRESS_TEXT, V_EDITION_TEXT:r.BOOK_EDITION_TEXT}; });
  const files = (await listDefault(`series/${id}/characters`)).filter(e => /^char-.+\.md$/.test(e.name));
  const chars = (await pool(files, 8, async e => { try { const h = front((await getFile(e.path || `series/${id}/characters/${e.name}`, null, true)).text); return {SC_ID:h.id || e.name.replace(/\.md$/, ""), SC_NAME:h.name || e.name.replace(/\.md$/, ""), SC_ROLE:h.role || "", SC_SHORT:h.short_description || h.description || ""}; } catch (x) { return null; } })).filter(Boolean);
  const gl = await serYaml(`series/${id}/glossary.yml`), terms = ((gl && gl.terms) || []).map(t => ({ST_TERM:t.term || "", ST_TEXT:t.text || ""}));
  const om = await serYaml(`series/${id}/omnibus.yml`);
  const d = {LANGUAGE:"de", LIBRARY_NAME:S.owner + "/" + S.repo, SERIES_ID:sy.id || id, SERIES_TITLE:sy.title || (inLib && inLib.title) || id, SERIES_SUBTITLE:sy.subtitle || "", SERIES_DESCRIPTION:sy.description || "",
    SERIES_KIND_TEXT:SER_KIND[sy.kind] || SER_KIND.continuous, VOLUME_COUNT_TEXT:plural(rows.length, "Band", "Bände") + serProgress(rows), VOLUMES:rows};
  const used = new Set(((S.lib && S.lib.series) || []).flatMap(x => x.volumes || []).concat(vols)), cands = ((S.lib && S.lib.books) || []).filter(b => b && b.branch && !used.has(b.branch));
  if (cands.length) d.CANDIDATES = cands.map(b => ({C_BRANCH:b.branch, C_TITLE:b.title_short || b.title || b.branch}));   // Bücher ohne Serie: „Band hinzufügen“ (#951)
  if (chars.length) d.SERIES_CHARACTERS = chars;
  if (terms.length) d.SERIES_TERMS = terms;
  if (om && Object.keys(om).length) Object.assign(d, {OMNIBUS_STATE:om.status === "approved" ? "approved" : "draft", OMNIBUS_TITLE:om.title || "", OMNIBUS_TEXT:`${plural((om.volumes || []).length, "Band", "Bände")} · ${om.status === "approved" ? "freigegeben" : "Entwurf"}${om.current_edition ? " · Auflage " + om.current_edition : ""}`});
  return d;
}
async function seriesView(id){
  S.book = null; S.chap = null; S.sec = null; S.series = {id, title:id}; crumbs(); busy("Serie wird geladen …");
  try { const d = await seriesData(id); S.series = {id, title:d.SERIES_TITLE}; return widget("serie", d); }
  catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; S.series = null; show("library"); }
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {series:seriesView});
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"view.series": data => { S.msg = null; return show("series", data && data.series_id); }});
