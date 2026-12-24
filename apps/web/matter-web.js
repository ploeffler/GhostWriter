/* ---------- Vor- und Nachspann (#951, view.matter) ----------
   „Vor- und Nachspann“ in der Projektübersicht zeigt die Liste der möglichen Teile (Widget „vor-nachspann“), ein Teil öffnet sich mit dem Widget „teil-bearbeiten“.
   Nur lesend, wie scripts/render_view.py matter_view(): Ziel, Manuskript, offene Marker, Freigaben, Verfasser und Ort/Datum, Begriffe des Glossars. Anlegen und Speichern
   (matter.create, matter.update) macht matter-bearbeiten-web.js (#951). Der Vergleich der Glossarbegriffe mit der Serie (Block SERIES_TERMS) und das Speichern des Glossars stehen in matter-glossar-web.js. */
/* Art → [Bereich, Vorgabetitel, Hinweis]; Reihenfolge = Reihenfolge im Buch (MATTER in scripts/render_view.py) */
const MATTER_KINDS = {
  dedication:["front", "Widmung", "eigene Seite nach der Titelei, ohne Überschrift"], foreword:["front", "Vorwort", "vor dem Prolog bzw. Kapitel 1; optional von einer anderen Person"],
  prologue:["front", "Prolog", "erzählerischer Einstieg vor Kapitel 1"], epilogue:["back", "Epilog", "Ausklang nach dem letzten Kapitel"],
  afterword:["back", "Nachwort", "Nachbetrachtung nach dem Epilog"], glossary:["back", "Glossar", "Begriffe zum Nachschlagen, alphabetisch"], acknowledgments:["back", "Danksagung", "Dank am Ende des Buchs"]};
const MATTER_SIGNED_KINDS = ["foreword", "afterword"], MATTER_GHOST = ["prologue", "epilogue", "foreword", "afterword"], MATTER_RESEARCH_KINDS = MATTER_GHOST.concat(["glossary"]);
const matterItems = () => ["front_matter", "back_matter"].flatMap(k => ((S.cfg.structure || {})[k] || []).filter(i => i && i.id));
/* Teil eines Plugins (#1825): kein Manuskript, kein Abschluss; den Text liefert der Hook back_matter des Plugins */
const matterPlugin = i => !!i && i.kind === "plugin";
/* Eintrag nach Art (dedication), ID (mat-widmung), Dateiname (widmung) oder Titel (Widmung) */
function matterFind(key){
  const k = String(key || "").trim().toLowerCase();
  return matterItems().find(i => [i.kind, i.id, String(i.id).slice(4), String(i.title || "").toLowerCase(), (MATTER_KINDS[i.kind] || [])[1] && MATTER_KINDS[i.kind][1].toLowerCase()].includes(k)) || null;
}
const MATTER_ENTRY = /^[-*]\s+(?:\*\*(.+?)\*\*|([^:]+?))\s*:\s+(.*)$/;
function glossaryEntries(text){   // [Einleitung, [[Begriff, Erklärung]]] aus `- Begriff: Erklärung`; eingerückte Folgezeilen gehören zur Erklärung
  const intro = [], entries = [];
  for (const line of String(text || "").split("\n")){
    const m = MATTER_ENTRY.exec(line);
    if (m) entries.push([(m[1] || m[2]).trim(), m[3].trim()]);
    else if (entries.length && /^[ \t]/.test(line) && line.trim()) entries[entries.length - 1][1] += " " + line.trim();
    else if (!entries.length || line.trim()) intro.push(line);
  }
  return [intro.join("\n").trim(), entries];
}
const germanKey = t => { const f = t.toLowerCase().replace(/ß/g, "ss"); return f.normalize("NFD").replace(/[̀-ͯ]/g, "") + "\u0000" + f; };
async function matterText(item, seen){   // seen: Stand merken, auf dem das Formular beruht (matter.update prüft, ob der Teil inzwischen geändert wurde)
  try { const f = await getFile(item.path, S.readRef); if (seen) S.matterSeen = {path:item.path, text:f.text, sha:f.sha || ""}; return f.text; } catch (e) { if (seen) S.matterSeen = null; return ""; }
}
async function matterListData(){
  const have = new Map(matterItems().map(i => [i.kind, i])), parts = [];
  for (const [kind, [area, title, hint]] of Object.entries(MATTER_KINDS)){
    const i = have.get(kind), t = i ? await matterText(i) : "", h = front(t), stale = i && h.stale;
    parts.push({PART_KIND:kind, PART_TITLE:i ? (i.title || title) + (stale ? " ⚠ veraltet" : "") : title, PART_AREA:area, PART_ID:i ? i.id : "", PART_STATUS:i ? h.status || i.status || "planned" : "", PART_HINT:hint});
  }
  for (const i of matterItems().filter(matterPlugin))   // Teile aus Plugins (#1825): ohne Datei und ohne Abschluss
    parts.push({PART_KIND:"plugin", PART_TITLE:i.title || i.part, PART_AREA:"back", PART_ID:i.id, PART_STATUS:"plugin",
      PART_HINT:`Teil des Plugins „${i.plugin}“ (Teil „${i.part}“); den Text liefert das Plugin, eine Freigabe braucht er nicht.`});
  return {PROJECT_TITLE_SHORT:shortTitle(), PARTS:parts};
}
async function matterPartData(item){
  const t = await matterText(item, true), h = front(t), ms = msOf(t), kind = item.kind, ap = h.approvals || {}, waived = ((S.cfg.workflow || {}).require_section_writing_approval === false);
  const empty = !ms || EMPTY_MS.includes(ms.trim()), gm = /^## Ziel\n\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(t), goal0 = gm ? gm[1].trim() : "", goal = goal0.startsWith("<") ? "" : goal0;
  const markers = [...ms.matchAll(MARKER_RE)].map(m => ({MARKER_TYPE:MK[m[1]], MARKER_LABEL:MK_LABEL[MK[m[1]]], MARKER_TEXT:(m[2] || "").trim() || "–"}));
  const [intro, entries] = kind === "glossary" ? glossaryEntries(empty ? "" : ms) : ["", []], st = staleOf(t), n = markers.length;
  return Object.assign({PROJECT_TITLE_SHORT:shortTitle(), MATTER_ID:item.id, MATTER_KIND:kind, MATTER_TITLE:item.title || "", MATTER_AREA_TEXT:(MATTER_KINDS[kind] || [])[0] === "front" ? "Vorspann" : "Nachspann",
    MATTER_STATUS:h.status || item.status || "planned", MATTER_GOAL:goal, MATTER_MANUSCRIPT:kind === "glossary" || empty ? "" : ms,
    MARKER_COUNT_TEXT:n ? `${n} offene${n === 1 ? "r" : ""} Marker` : "keine offenen Marker", APPROVAL_WRITING:String(!!ap.writing || waived), APPROVAL_SECTION:String(!!ap.section),
    SIGNED:MATTER_SIGNED_KINDS.includes(kind) ? "1" : "", BYLINE:h.byline || "", PLACE_DATE:h.place_date || "", GLOSSARY:kind === "glossary" ? "1" : "", GLOSSARY_INTRO:intro,
    RESEARCH:MATTER_RESEARCH_KINDS.includes(kind) ? "1" : "", GHOSTWRITING:MATTER_GHOST.includes(kind) ? "1" : "",
    PERSONAL_NOTE:["dedication", "acknowledgments"].includes(kind) ? "Persönlicher Teil: Du schreibst den Text selbst." : "",
    STALE_TEXT:st ? staleHint(st) : "", STALE_NONE:st ? "" : "1", STALE_ARGS:JSON.stringify({section_id:item.id}),
    MARKERS:markers, GLOSSARY_ENTRIES:entries.slice().sort((a, b) => germanKey(a[0]) < germanKey(b[0]) ? -1 : 1).map(([a, b]) => ({G_TERM:a, G_TEXT:b}))}, kind === "glossary" ? await matterSeriesTerms(entries) : {});   // Begriffe der Serie (#116, #951)
}
async function matterView(id){
  if (!S.book){ S.msg = {kind:"info", html:esc("Vor- und Nachspann gehören zu einem Buch. Öffne zuerst ein Buch.")}; return show("library"); }
  S.chap = null; S.sec = null; crumbs(); busy("Vor- und Nachspann werden geladen …");
  try {
    if (!id) return widget("vor-nachspann", await matterListData());
    const item = matterFind(id);
    if (matterPlugin(item)){   // #1825: kein Formular; der Text kommt aus den Einstellungen des Plugins
      S.msg = {kind:"info", html:esc(`${item.title || item.part}: Teil des Plugins „${item.plugin}“ (Teil „${item.part}“). Den Text liefert das Plugin, eine Freigabe braucht er nicht; ändern lässt er sich in den Einstellungen des Plugins.`)};
      return show("matter");
    }
    if (!item){ S.msg = {kind:"err", html:esc(`Das Buch enthält „${id}“ noch nicht. Vorhandene Teile: ${matterItems().map(i => i.title).join(", ") || "keine"}. Anlegen geht im Chat.`)}; return show("matter"); }
    const data = await matterPartData(item);
    return widget("teil-bearbeiten", data, item.kind === "glossary" && typeof matterSuggestCard === "function" ? matterSuggestCard(item) : "");   // Vorschläge (#1873, matter.glossary.suggest)
  } catch (e) { S.msg = {kind:"err", html:"<b>Vor- und Nachspann ließen sich nicht laden.</b> " + esc(errText(e))}; return show("project"); }
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {matter:matterView});
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"view.matter": data => { S.msg = null; return show("matter", data && data.matter_id); }});
