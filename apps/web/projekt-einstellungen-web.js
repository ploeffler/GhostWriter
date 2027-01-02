/* ---------- Bucheinstellungen und Ausgabeoptionen (#1059, #951 Gruppe 1b: project.settings.open/update, project.output.open/update) ----------
   Die Formulare sind die Widgets „projekteinstellungen“ und „ausgabeoptionen“ (ghostwriter-ui). Die Werte kommen aus ghostwriter.yml des Buchs (templates/ui/BEFUELLUNG.md, Aktionstabelle;
   Vorbild für die Daten: scripts/render_view.py project_settings_view und output_view). Gespeichert wird ein Commit auf den Arbeits-Branch (Änderungspaket) wie bei den übrigen
   Änderungen der App: nur die Felder, die sich gegenüber dem Buch wirklich ändern, und nur dort im Text, wo sie stehen (Kommentare und Reihenfolge der Datei bleiben). Stand der Datei,
   auf dem das Formular beruht, wird mitgemerkt: wurde ghostwriter.yml inzwischen geändert, wird nichts überschrieben. Vor dem Schreiben prüft die App das Ergebnis gegen
   schemas/ghostwriter.schema.json des Buchs (Aufzählungen, Bereiche, Muster, unbekannte Felder) und mit den Regeln aus scripts/validate_project.py (ISBN-Prüfziffer, Rückenbreite). */
const PS_DEFAULT = {page_size:"a5", font:"serif", font_size:11, title_page:true, imprint:true, toc:true, toc_depth:1, heading_font:"same", margins:"standard", line_spacing:1.1, paragraph:"indent",
  hyphenation:true, chapter_start:"any", running_heads:"sections", page_numbers:"header", initials:false, formats:["pdf", "docx", "epub"], glossary_marks:"arrow", title_style:"classic", proof_mark:"line", pdf_cover:"proof"};
const PS_SOURCES_DEFAULT = {notes:"footnotes", style:"notes", bibliography:{scope:"cited", group:"book"}};
const PS_FIXED = [["ai_settings", "hallucination_policy", "Halluzinationen"], ["ai_settings", "source_policy", "Quellen"], ["ai_settings", "uncertainty_policy", "Unsicherheiten"], ["ai_settings", "creativity", "Kreativität"],
  ["ai_settings", "web_research", "Internetrecherche"], ["workflow", "require_section_writing_approval", "Schreiben je Abschnitt erlauben"], ["workflow", "require_section_approval", "Abschluss je Abschnitt"],
  ["workflow", "require_chapter_approval", "Abschluss je Kapitel"]];
const PS_FIXED_TEXT = {strict:"strikt ausgeschlossen", required:"Pflicht", explicit:"ausdrücklich kennzeichnen", balanced:"ausgewogen", research:"bei Rechercheaufträgen", standard:"vermeiden", recommended:"empfohlen",
  normal:"kennzeichnen, wo nötig", conservative:"zurückhaltend", creative:"frei", mandatory:"bei jedem Auftrag"};
const PS_BACK_TEMPLATE = "# Rückseite des Umschlags\n\nTexte für die Rückseite (scripts/build_cover.py). Nur die beiden Abschnitte\nunten werden gesetzt; diese Einleitung nicht.\n\n## Klappentext\n\n<Worum geht es, für wen ist das Buch, was nimmt man mit? Etwa 80–150 Wörter.>\n\n## Über die Autorin\n\n<Zwei, drei Sätze zur Person. Die Überschrift darf auch „Über den Autor“ lauten.>\n";
const psEq = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
const psNum = v => v == null || v === "" ? "" : String(v);
const psBool = v => v ? "true" : "false";
const psIsbnOk = v => {   // wie isbn_ok() in scripts/validate_project.py
  const d = String(v || "").replace(/[ -]/g, "").toUpperCase(); let s = 0;
  if (/^\d{13}$/.test(d)){ for (let i = 0; i < 13; i++) s += Number(d[i]) * (i % 2 ? 3 : 1); return s % 10 === 0; }
  if (/^\d{9}[\dX]$/.test(d)){ for (let i = 0; i < 10; i++) s += (10 - i) * (d[i] === "X" ? 10 : Number(d[i])); return s % 11 === 0; }
  return false;
};
const psIndent = l => l.length - l.trimStart().length;
/* ghostwriter.yml frisch lesen (Stand merken, auf dem das Formular beruht) */
async function psLoad(){
  const f = await getFile("ghostwriter.yml", S.readRef, true), cfg = window.jsyaml.load(f.text) || {};
  S.psSeen = {text:f.text, sha:f.sha || ""}; return cfg;
}
function psFixedRows(cfg){
  const rows = [];
  for (const [block, key, label] of PS_FIXED){
    const v = (cfg[block] || {})[key]; if (v === undefined || v === null) continue;
    const text = v === true ? "Pflicht" : v === false ? "aus" : (PS_FIXED_TEXT[v] || String(v));
    rows.push({FIXED_LABEL:label, FIXED_VALUE:typeof v === "boolean" ? text : `${text} (${v})`});
  }
  return rows;
}
async function psUpdateHint(){
  try { const st = window.jsyaml.load((await getFile(".ghostwriter/update.yml", S.readRef)).text) || {}, n = (st.skipped_workflows || []).length;
    return n ? `${n} Workflow-Datei(en) wurden nicht aktualisiert; dafür braucht das Repository das Secret GHOSTWRITER_UPDATE_TOKEN (docs/UPDATES.md).` : ""; } catch (e) { return ""; }
}
async function psSettingsData(){
  const cfg = await psLoad(), ts = Object.assign({}, PS_DEFAULT, cfg.typesetting || {}), lim = cfg.limits || {}, src = cfg.sources || {}, bib = src.bibliography || {};
  return Object.assign(base(), {FACT_CHECK_DEFAULT:(cfg.workflow || {}).fact_checking_default || "optional", PAGE_SIZE:ts.page_size, FONT:ts.font, FONT_SIZE:String(ts.font_size),
    TITLE_PAGE:psBool(ts.title_page), IMPRINT:psBool(ts.imprint), TOC:psBool(ts.toc), TOC_DEPTH:String(ts.toc_depth),
    SOURCES_NOTES:src.notes || PS_SOURCES_DEFAULT.notes, SOURCES_STYLE:src.style || PS_SOURCES_DEFAULT.style, SOURCES_BIB_GROUP:bib.group || PS_SOURCES_DEFAULT.bibliography.group, SOURCES_BIB_SCOPE:bib.scope || PS_SOURCES_DEFAULT.bibliography.scope,
    UPDATES_AUTO:psBool((cfg.updates || {}).auto !== false),
    CHANGES_AUTO_MERGE:psBool((cfg.changes || {}).auto_merge === true), GW_UPDATE_HINT:await psUpdateHint(), LIMIT_BUDGET:psNum(lim.ai_budget_monthly), LIMIT_MINUTES:psNum(lim.actions_minutes_monthly),
    ACTIONS_BUDGET_FIELD:"1", LIMIT_ACTIONS_BUDGET:psNum(lim.actions_budget_monthly), FIXED:psFixedRows(cfg)});
}
/* Rückseitentexte aus cover/rueckseite.md wie build_cover.back_texts() (Platzhalter der Vorlage zählen als leer) */
function psBackTexts(text){
  const part = re => { const m = new RegExp("^## " + re + "[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))", "m").exec(text || ""); const v = m ? m[1].trim() : ""; return v.startsWith("<") ? "" : v; };
  return [part("Klappentext"), part("Über")];
}
async function psOutputData(){
  const cfg = await psLoad(); let back = null;
  try { const f = await getFile("cover/rueckseite.md", S.readRef, true); back = {text:f.text, sha:f.sha || ""}; } catch (e) {}
  S.psSeenBack = back;
  const [blurb, bio] = psBackTexts(back ? back.text : "");
  return {OUTPUT_JSON:JSON.stringify({typesetting:Object.assign({}, PS_DEFAULT, cfg.typesetting || {}), publication:cfg.publication || {}, print:cfg.print || {}, cover:cfg.cover || {}, blurb, author_bio:bio})};
}
async function psOpen(widgetName, load, what, keepMsg){
  if (!S.book){ S.msg = {kind:"info", html:esc(`${what} gehören zu einem Buch. Öffne zuerst ein Buch.`)}; return show("library"); }
  S.from = here(); if (!keepMsg) S.msg = null; busy(`${what} werden geladen …`);
  if (widgetName === "projekteinstellungen") S.psGeneralDirty = false;
  try { return form(widgetName, await load()); }
  catch (e) { S.msg = {kind:"err", html:`<b>${esc(what)} ließen sich nicht laden.</b> ${esc(errText(e))}`}; S.from = null; return show("project"); }
}

/* ---- ein Feld in einem Block auf oberster Ebene von ghostwriter.yml setzen oder entfernen (value === undefined), alles andere bleibt Zeichen für Zeichen ---- */
function psTopRange(L, top){
  const re = new RegExp("^" + top + ":(\\s|$)"), s = L.findIndex(l => re.test(l)); if (s < 0) return null;
  let e = s + 1; while (e < L.length && (L[e].trim() === "" || /^\s/.test(L[e]) || /^-(\s|$)/.test(L[e]) || /^#/.test(L[e]))) e++;
  while (e - 1 > s && (L[e - 1].trim() === "" || /^#/.test(L[e - 1]))) e--;   // Leerzeilen und Kommentare vor dem nächsten Block gehören nicht dazu
  return [s, e];
}
function psSet(gy, top, child, value){
  const L = gy.split("\n"), r = psTopRange(L, top), dump = ind => window.jsyaml.dump({[child]:value}, {lineWidth:-1, indent:2}).replace(/\n$/, "").split("\n").map(l => " ".repeat(ind) + l);
  if (!r){
    if (value === undefined) return gy;
    const add = [top + ":", ...dump(2)], at = L.findIndex(l => /^structure:/.test(l));
    if (at >= 0) L.splice(at, 0, ...add, ""); else { while (L.length && L[L.length - 1].trim() === "") L.pop(); L.push(...add, ""); }
    return L.join("\n");
  }
  if (!/^[^:]+:\s*(#.*)?$/.test(L[r[0]])){   // Block steht in einer Zeile ({…}): den ganzen Block neu schreiben
    const obj = Object.assign({}, (window.jsyaml.load(L.slice(r[0], r[1]).join("\n")) || {})[top] || {}); if (value === undefined) delete obj[child]; else obj[child] = value;
    L.splice(r[0], r[1] - r[0], ...(Object.keys(obj).length ? window.jsyaml.dump({[top]:obj}, {lineWidth:-1, indent:2}).replace(/\n$/, "").split("\n") : [])); return L.join("\n");
  }
  let ci = 2; for (let i = r[0] + 1; i < r[1]; i++){ if (L[i].trim() && !/^\s*#/.test(L[i]) && /^\s/.test(L[i])){ ci = psIndent(L[i]); break; } }
  const key = new RegExp("^ {" + ci + "}" + child + ":(\\s|$)"); let i = -1; for (let k = r[0] + 1; k < r[1]; k++){ if (key.test(L[k])){ i = k; break; } }
  if (i >= 0){
    let j = i + 1; while (j < r[1] && (L[j].trim() === "" || psIndent(L[j]) > ci || (psIndent(L[j]) === ci && /^\s*-(\s|$)/.test(L[j])))) j++;
    while (j - 1 > i && L[j - 1].trim() === "") j--;
    L.splice(i, j - i, ...(value === undefined ? [] : dump(ci)));
  } else if (value !== undefined){
    let last = r[1]; while (last > r[0] + 1 && L[last - 1].trim() === "") last--; L.splice(last, 0, ...dump(ci));
  }
  const rr = psTopRange(L, top);   // Block ohne Inhalt entfernen (z. B. limits: nach dem Löschen des letzten Felds)
  if (rr && value === undefined && L.slice(rr[0] + 1, rr[1]).every(l => l.trim() === "" || /^\s*#/.test(l))) L.splice(rr[0], rr[1] - rr[0]);
  return L.join("\n");
}
/* ---- Prüfung gegen die Schema-Teilmenge, die ghostwriter.schema.json für diese Blöcke verwendet ---- */
function psCheck(sc, v, path, out){
  if (!sc) return;
  const types = [].concat(sc.type || []), tOf = x => x === null ? "null" : Array.isArray(x) ? "array" : typeof x === "number" ? (Number.isInteger(x) ? "integer" : "number") : typeof x;
  if (types.length && !types.some(t => t === tOf(v) || (t === "number" && tOf(v) === "integer"))){ out.push(`${path}: falscher Typ (erwartet ${types.join(" oder ")})`); return; }
  if (sc.enum && !sc.enum.some(x => x === v)){ out.push(`${path}: „${v}“ ist nicht erlaubt (erlaubt: ${sc.enum.join(", ")})`); return; }
  if (typeof v === "string" && sc.minLength && v.length < sc.minLength) out.push(`${path}: Text zu kurz`);
  if (typeof v === "string" && sc.pattern && !new RegExp(sc.pattern).test(v)) out.push(`${path}: „${v}“ hat nicht das erwartete Format`);
  if (typeof v === "number"){
    if (!Number.isFinite(v)){ out.push(`${path}: endliche Zahl erforderlich`); return; }
    if (sc.minimum != null && v < sc.minimum) out.push(`${path}: ${v} ist kleiner als ${sc.minimum}`);
    if (sc.maximum != null && v > sc.maximum) out.push(`${path}: ${v} ist größer als ${sc.maximum}`);
    if (sc.exclusiveMinimum != null && v <= sc.exclusiveMinimum) out.push(`${path}: ${v} muss größer als ${sc.exclusiveMinimum} sein`);
  }
  if (Array.isArray(v)){
    if (sc.items) v.forEach((x, k) => psCheck(sc.items, x, `${path}[${k}]`, out));
    if (sc.uniqueItems && new Set(v.map(x => JSON.stringify(x))).size !== v.length) out.push(`${path}: Einträge doppelt`);
  }
  if (v && typeof v === "object" && !Array.isArray(v)){
    (sc.required || []).forEach(k => { if (!(k in v)) out.push(`${path}: ${k} fehlt`); });
    for (const k of Object.keys(v)){ if (sc.properties && sc.properties[k]) psCheck(sc.properties[k], v[k], `${path}.${k}`, out); else if (sc.additionalProperties === false) out.push(`${path}: unbekanntes Feld „${k}“`); else if (sc.additionalProperties && typeof sc.additionalProperties === "object") psCheck(sc.additionalProperties, v[k], `${path}.${k}`, out); }
  }
}
async function psValidate(cfg, work, touched){
  const out = [];
  let schema = null; try { schema = JSON.parse((await getFile("schemas/ghostwriter.schema.json", work, true)).text); } catch (e) {}
  if (schema && schema.properties){
    for (const top of ["typesetting", "publication", "print", "cover", "updates", "changes", "limits", "sources"]) if (cfg[top] !== undefined) psCheck(schema.properties[top], cfg[top], top, out);
    if (cfg.workflow && cfg.workflow.fact_checking_default !== undefined) psCheck(((schema.properties.workflow || {}).properties || {}).fact_checking_default, cfg.workflow.fact_checking_default, "workflow.fact_checking_default", out);
  }
  const pub = cfg.publication || {}, pr = cfg.print || {}, ts = cfg.typesetting || {};
  for (const f of ["isbn_print", "isbn_ebook"]) if (pub[f] && !psIsbnOk(pub[f])) out.push(`publication.${f}: ${pub[f]} ist keine gültige ISBN (Prüfziffer)`);
  if (pr.profile && ["bod", "custom"].includes(pr.profile) && pr.spine_mm == null && pr.paper_mm_per_page == null) out.push(`print: bei ${pr.profile} die Rückenbreite angeben (spine_mm)`);
  if (pr.paper && pr.profile !== "kdp") out.push("print.paper gilt nur für das Profil kdp");
  if ((ts.formats || []).includes("cover") && !pr.profile) out.push("typesetting.formats enthält cover, aber print.profile fehlt (kdp, bod oder custom)");
  for (const f of ["image", "author_image", "front"]) if (touched.cover && touched.cover.includes(f) && (cfg.cover || {})[f]){ try { await getFile(cfg.cover[f], work, true); } catch (e) { out.push(`cover.${f}: ${cfg.cover[f]} fehlt im Buch`); } }
  return {errors:out, checked:!!schema};
}
/* Änderungen eines Blocks gegen den Stand des Buchs: [{top, key, value|undefined}] – nur wo sich der wirksame Wert ändert; Vorgaben werden nicht ausgeschrieben */
function psDiff(cfg, group, fields, defaults){
  const out = [], cur = cfg[group] || {};
  for (const [k, v] of Object.entries(fields || {})){
    const nv = v === null ? undefined : v, eff = k in cur ? cur[k] : defaults ? defaults[k] : undefined;
    if (!psEq(eff, nv)) out.push({top:group, key:k, value:nv});
  }
  return out;
}
/* Abschnitt „## <Überschrift>“ in cover/rueckseite.md ersetzen (oder anhängen) */
function psSection(md, headRe, headNew, value){
  const re = new RegExp("(^## " + headRe + "[^\\n]*\\n)([\\s\\S]*?)(?=^## |(?![\\s\\S]))", "m");
  if (re.test(md)) return md.replace(re, (m, h) => h + "\n" + value.trim() + "\n\n").replace(/\n{3,}/g, "\n\n").replace(/\n*$/, "\n");
  return md.replace(/\n*$/, "\n\n") + "## " + headNew + "\n\n" + value.trim() + "\n";
}
async function psSave(kind, d){
  const label = kind === "settings" ? "Bucheinstellungen" : "Ausgabeoptionen", action = `project.${kind === "settings" ? "settings" : "output"}.update`;
  busy("Wird gespeichert …");
  let ok = false;
  try {
    const work = await prepareWork(), cur = await getFile("ghostwriter.yml", work, true), seen = S.psSeen;
    if (seen && seen.sha && cur.sha && seen.sha !== cur.sha && seen.text !== cur.text) throw {message:`${label}: ghostwriter.yml wurde inzwischen an anderer Stelle geändert. Öffne das Formular neu (deine Eingaben vorher notieren).`};
    const cfg0 = window.jsyaml.load(cur.text) || {}, ch = [];
    d = d || {};
    if (kind === "settings"){
      if (d.fact_checking_default !== undefined && d.fact_checking_default !== ((cfg0.workflow || {}).fact_checking_default || "optional")) ch.push({top:"workflow", key:"fact_checking_default", value:d.fact_checking_default});
      ch.push(...psDiff(cfg0, "typesetting", d.typesetting, PS_DEFAULT));
      if (d.updates && "auto" in d.updates && (d.updates.auto !== false) !== ((cfg0.updates || {}).auto !== false)) ch.push({top:"updates", key:"auto", value:!!d.updates.auto});
      if (d.changes && "auto_merge" in d.changes && !!d.changes.auto_merge !== ((cfg0.changes || {}).auto_merge === true)) ch.push({top:"changes", key:"auto_merge", value:!!d.changes.auto_merge});
      ch.push(...psDiff(cfg0, "limits", d.limits, null));
      const src0 = cfg0.sources || {};
      for (const key of ["notes", "style"]) if (d.sources && d.sources[key] !== undefined && d.sources[key] !== (src0[key] || PS_SOURCES_DEFAULT[key])) ch.push({top:"sources", key, value:d.sources[key]});
      if (d.sources && d.sources.bibliography){
        const bib0 = src0.bibliography || {}, bib = Object.assign({}, bib0);
        let changed = false;
        for (const key of ["scope", "group"]) if (d.sources.bibliography[key] !== undefined &&
          d.sources.bibliography[key] !== (bib0[key] || PS_SOURCES_DEFAULT.bibliography[key])){ bib[key] = d.sources.bibliography[key]; changed = true; }
        if (changed) ch.push({top:"sources", key:"bibliography", value:bib});
      }
    } else {
      for (const g of ["typesetting", "publication", "print", "cover"]) ch.push(...psDiff(cfg0, g, d[g], g === "typesetting" ? PS_DEFAULT : null));
    }
    let gy = cur.text;
    for (const c of ch) gy = psSet(gy, c.top, c.key, c.value);
    const cfg1 = window.jsyaml.load(gy) || {};
    for (const c of ch){ const got = (cfg1[c.top] || {})[c.key]; if (!psEq(got, c.value)) throw {message:`${label}: das Feld ${c.top}.${c.key} ließ sich nicht sicher schreiben. Es wurde nichts gespeichert.`}; }
    const files = {"ghostwriter.yml":gy}, orig = {"ghostwriter.yml":cur.text};
    if (kind === "output" && (d.blurb !== undefined || d.author_bio !== undefined)){
      const old = await getFile("cover/rueckseite.md", work, true).then(f => f, () => null), seenB = S.psSeenBack;
      if (old && seenB && seenB.sha && old.sha && seenB.sha !== old.sha && seenB.text !== old.text) throw {message:"Ausgabeoptionen: cover/rueckseite.md wurde inzwischen an anderer Stelle geändert. Öffne das Formular neu."};
      const [b0, a0] = psBackTexts(old ? old.text : ""); let md = old ? old.text : PS_BACK_TEMPLATE;
      if (d.blurb !== undefined && String(d.blurb).trim() !== b0) md = psSection(md, "Klappentext", "Klappentext", String(d.blurb));
      if (d.author_bio !== undefined && String(d.author_bio).trim() !== a0) md = psSection(md, "Über", "Über die Autorin", String(d.author_bio));
      if (md !== (old ? old.text : PS_BACK_TEMPLATE) || (!old && (b0 || a0 || d.blurb || d.author_bio))){ files["cover/rueckseite.md"] = md; orig["cover/rueckseite.md"] = old ? old.text : null; }
    }
    if (!ch.length && Object.keys(files).length === 1){ S.msg = {kind:"info", html:esc("Keine Änderungen – nichts gespeichert.")}; }
    else {
      const touched = {}; ch.forEach(c => { (touched[c.top] = touched[c.top] || []).push(c.key); });
      const v = await psValidate(cfg1, work, touched);
      if (v.errors.length) throw {message:`${label} nicht gespeichert: ` + v.errors.join("; ")};
      const r = await commit(changed(files, orig), `${label} geändert`, {action});
      S.msg = savedMsg(`${label} gespeichert.` + (v.checked ? "" : " (Das Schema des Buchs war nicht lesbar; die Werte wurden nur mit den Regeln der App geprüft.)"), r); ok = true;
    }
  } catch (e) { S.msg = failMsg(e); }
  S.psSeen = null; S.psSeenBack = null;
  if (kind === "output" && ok) return psOpen("ausgabeoptionen", psOutputData, "Ausgabeoptionen", true);   // danach das Formular (BEFUELLUNG.md)
  S.from = null; return show("project");
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "project.settings.open": () => psOpen("projekteinstellungen", psSettingsData, "Bucheinstellungen"),
  "project.settings.update": data => psSave("settings", data),
  "project.output.open": () => psOpen("ausgabeoptionen", psOutputData, "Ausgabeoptionen"),
  "project.output.update": data => psSave("output", data)
});

/* Vier weitere Buchformulare (#1060). Native Web-Formulare verwenden denselben
   Datenvertrag wie die Chat-Widgets; keine Zugangsschlüssel im Browserformular. */
/* Buchangaben, deren Ort die Datei bestimmt (#1382): KI-Verbindung, Plugins und Widerspruch stehen in ghostwriter.yml
   und damit hier, nicht in den allgemeinen Einstellungen. */
const PS_EXTRA = {website:"Website (Buch)", ai_disclosure:"KI-Angabe im Buch", rules:"Grundregeln", analysis:"Analyse-Einstellungen", providers:"KI-Verbindungen des Buchs",
  provider:"KI-Verbindung (Buch)", plugins:"Plugins im Buch", consent:"Cloud-Übertragung (Buch)"};
/* Tabs der Bucheinstellungen (#1920): Allgemein ist das Widget, die übrigen Seiten stehen als Reiter darüber.
   Die drei KI-Unterseiten teilen sich einen Reiter, behalten aber ihre getrennten Speicherwege. */
const PS_TABS = [{key:"general", label:"Allgemein"}, {key:"website", label:"Website"}, {key:"ki", label:"KI"}, {key:"rules", label:"Grundregeln"},
  {key:"analysis", label:"Analyse"}, {key:"plugins", label:"Plugins"}, {key:"consent", label:"Cloud"}];
const PS_TAB_ALIAS = {providers:"ki", provider:"ki", ai_disclosure:"ki"};
/* Die Website des Buchs speichert mit derselben Aktion wie die Bucheinstellungen (#1766, Q480). */
const PS_EXTRA_ACTION = {website:"project.settings.update"};
function psTabOf(kind){ return PS_TAB_ALIAS[kind] || kind; }
function psTabTitle(kind){ return kind === "ki" ? "KI" : PS_EXTRA[kind] || kind; }
function psTabButtons(active){
  return PS_TABS.map(t => `<button type="button" class="set-tab${t.key === active ? " on" : ""}" role="tab" id="ps-tab-${t.key}" aria-selected="${t.key === active}" aria-controls="ps-panel-${t.key}" data-ps-tab="${t.key}">${esc(t.label)}</button>`).join("");
}
function psTabBar(active){
  return `<div class="set-tabs ps-tabs" role="tablist" aria-label="Bucheinstellungen">${psTabButtons(active)}</div>`;
}
function psTabGo(key){
  if (!PS_TABS.some(t => t.key === key)) return;
  const st = S.psExtra, dirty = S.view === "project-settings-extra" ? !!(st && st.dirty) : !!S.psGeneralDirty;
  if (dirty && !confirm("Änderungen in diesem Reiter sind nicht gespeichert. Trotzdem wechseln?")) return;
  S.psGeneralDirty = false;
  if (key === "general") return psOpen("projekteinstellungen", psSettingsData, "Bucheinstellungen");
  return psExtraOpen(key);
}
function psBindTabs(root){
  const bar = root && root.querySelector ? root.querySelector(".ps-tabs") : null;
  if (!bar) return;
  bar.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-ps-tab]"); if (b) psTabGo(b.dataset.psTab); });
  bar.addEventListener("keydown", e => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const bs = [...bar.querySelectorAll("[data-ps-tab]")], i = bs.indexOf(document.activeElement);
    const n = e.key === "Home" ? 0 : e.key === "End" ? bs.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + bs.length) % bs.length;
    e.preventDefault(); bs[n].focus(); bs[n].click();
  });
}
function psBindDirty(st, form){
  if (!form || !form.addEventListener) return;
  const mark = () => { st.dirty = true; };
  form.addEventListener("input", mark); form.addEventListener("change", mark);
}
const PS_RULES = {
  facts:{nonfiction:{ai_settings:{hallucination_policy:"strict", source_policy:"required", uncertainty_policy:"explicit"}}, fiction:{ai_settings:{hallucination_policy:"standard", source_policy:"recommended", uncertainty_policy:"normal"}}},
  creativity:{careful:{ai_settings:{creativity:"conservative", web_research:"mandatory"}}, balanced:{ai_settings:{creativity:"balanced", web_research:"research"}}, free:{ai_settings:{creativity:"creative", web_research:"research"}}},
  approvals:{strict:{workflow:{require_section_writing_approval:true, require_section_approval:true, require_chapter_approval:true}}, quick:{workflow:{require_section_writing_approval:false, require_section_approval:true, require_chapter_approval:true}}}
};
const PS_LEVELS = {facts:{nonfiction:"Sachbuch – Quellen Pflicht, nichts erfinden", fiction:"Erzählung – Handlung darf erfunden sein, echte Tatsachen bleiben belegt"}, creativity:{careful:"Zurückhaltend – Recherche bei jedem Auftrag", balanced:"Ausgewogen – Recherche bei Rechercheaufträgen", free:"Frei – mehr eigene Ideen, Recherche bleibt"}, approvals:{strict:"Streng – Schreiben je Abschnitt erlauben", quick:"Zügig – ohne Schreibfreigabe; Abschnitt und Kapitel abschließen bleibt Pflicht"}};
const PS_RANK = {hallucination_policy:["off", "standard", "strict"], source_policy:["optional", "recommended", "required"], uncertainty_policy:["off", "normal", "explicit"], creativity:["creative", "balanced", "conservative"], web_research:["none", "research", "mandatory"], require_section_writing_approval:[false,true], require_section_approval:[false,true], require_chapter_approval:[false,true]};
const psClone = v => JSON.parse(JSON.stringify(v));
const psScope = () => [S.owner, S.repo, S.book && S.book.branch].join("/");
const psLines = v => [...new Set((Array.isArray(v) ? v : String(v || "").split(/\n/)).map(x => String(x).trim()).filter(Boolean))];
const psSelect = (name, label, values, value) => `<label>${esc(label)}<select class="in" name="${esc(name)}">${Object.entries(values).map(([v,t]) => `<option value="${esc(v)}"${String(value) === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
const psInput = (name, label, value, type, attrs) => `<label>${esc(label)}<input class="in" name="${esc(name)}" type="${type || "text"}" value="${esc(psNum(value))}" ${attrs || ""}></label>`;
const psArea = (name, label, value) => `<label>${esc(label)}<textarea class="in" rows="4" name="${esc(name)}">${esc(value || "")}</textarea></label>`;
const psCheckBox = (name, label, value) => `<label><input type="checkbox" name="${esc(name)}"${value ? " checked" : ""}> ${esc(label)}</label>`;
function psRuleLevel(cfg, group){
  for (const [level, spec] of Object.entries(PS_RULES[group])) if (Object.entries(spec).every(([top, fields]) => Object.entries(fields).every(([k,v]) => ((cfg[top] || {})[k] === undefined && top === "workflow" ? true : (cfg[top] || {})[k]) === v))) return level;
  return "";
}
function psRulePlan(cfg, answers, policy){
  const ch = [], groups = [];
  for (const [g, level] of Object.entries(answers || {})){
    if (!Object.hasOwn(PS_RULES, g) || !Object.hasOwn(PS_RULES[g], level)) throw {message:"Unbekannte Stufe der Grundregeln."};
    const changes = [], relaxes = [];
    for (const [top, fields] of Object.entries(PS_RULES[g][level])) for (const [key, value] of Object.entries(fields)){
      const old = (cfg[top] || {})[key] === undefined && top === "workflow" ? true : (cfg[top] || {})[key];
      if (!psEq(old, value)) changes.push({top,key,value});
      const ref = top === "workflow" ? true : policy[key], rank = PS_RANK[key];
      if (!rank || !rank.includes(ref)) throw {message:`Programmvorgabe für ${key} fehlt. Grundregeln nicht gespeichert.`};
      if (rank.indexOf(value) < rank.indexOf(ref)) relaxes.push(`${top}.${key}`);
    }
    if (changes.length || (cfg.rules || {})[g] !== level){ ch.push(...changes, {top:"rules",key:g,value:level}); groups.push({group:g,level,relaxes,changes}); }
  }
  return {changes:ch, groups};
}
function psDisclosureSettings(cfg){
  const s = Object.assign({mode:"functions",placement:((cfg.typesetting || {}).imprint === false ? "page" : "imprint"),name_services:false,text:""},cfg.ai_disclosure || {});
  if (s.mode === "none") s.mode = "functions"; return s;
}
function psMinimum(cfg, functions){
  const en = String((cfg.project || {}).language || "de").toLowerCase().startsWith("en"), author = String((cfg.project || {}).author || "").trim();
  const fs = functions && functions.length ? functions : en ? ["spelling","grammar","punctuation","source research"] : ["Rechtschreibung","Grammatik","Zeichensetzung","Quellenrecherche"];
  const join = fs.length === 1 ? fs[0] : fs.slice(0,-1).join(", ") + (en ? " and " : " und ") + fs.at(-1);
  return en ? `Functions of an AI were used in creating this book, for example for ${join}. ` + (author ? `${author} has reviewed all content and is responsible for the text.` : "All content has been reviewed; the author is responsible for the text.")
    : `Bei der Entstehung dieses Buchs wurden Funktionen einer KI genutzt, etwa für ${join}. ` + (author ? `${author} hat alle Inhalte geprüft und trägt die Verantwortung für den Text.` : "Alle Inhalte wurden geprüft; die Verantwortung für den Text trägt der Autor bzw. die Autorin.");
}
async function psUsage(cfg){
  const used = {}, kinds = {research:"Recherche",brainstorming:"Ideensammlung",writing:"Textentwürfe","fact-check":"Faktenprüfung"};
  const paths = [...((cfg.structure || {}).chapters || []).map(c => c.path), "matter"];
  const scan = async (dir, task, depth) => {
    let rows; try { rows = await GW_PORTS.git.listDir(dir, S.readRef); } catch (e) { if (e && (e.status === 404 || e.code === "http_404")) return; throw e; }
    for (const f of rows){
      if (f.type === "dir" && depth) await scan(f.path, task, depth - 1);
      if (f.type !== "file" || !/^run-.*\.md$/.test(f.name)) continue;
      const text = (await getFile(f.path,S.readRef,true)).text, m = /^---\n([\s\S]*?)\n---\n/.exec(text), h = m ? window.jsyaml.load(m[1]) || {} : {};
      if ((h.status || "completed") !== "completed" || !String(h.provider || "").trim() || String(h.provider).startsWith("<")) continue;
      const t = ({research:"Recherche",chapter_research:"Recherche",brainstorming:"Ideensammlung",writing:"Textentwürfe",fact_check:"Faktenprüfung"})[h.type] || task;
      (used[t] = used[t] || new Set()).add(String(h.provider).trim());
    }
  };
  for (const path of paths) for (const [dir, task] of Object.entries(kinds)) await scan(`${path}/${dir}`,task,dir === "research" ? 1 : 0);
  return Object.fromEntries(Object.entries(used).map(([k,v]) => [k,[...v].sort()]));
}
function psSuggest(used, mode, named, catalog){
  if (!["short","detailed"].includes(mode) || !Object.keys(used).length) return "";
  const order = ["Recherche","Ideensammlung","Textentwürfe","Faktenprüfung"].filter(t => used[t]);
  const names = Object.fromEntries([...(catalog.providers || []),...(catalog.special || []),...(catalog.search_tools || [])].map(p => {
    const name = String(p.name || p.id), m = /([^(]+?)\s*\(([^/)]+)/.exec(name), product = m ? m[2].trim() : "";
    return [p.id,m ? [m[1],...["App","lokal","offene Modelle","App / Website"].includes(product) ? [] : [product]].join(" ") : name];
  }));
  const join = xs => xs.length === 1 ? xs[0] : xs.slice(0,-1).join(", ") + " und " + xs.at(-1);
  const who = (ids, dat) => join([...new Set(ids.filter(i => i !== "chat").map(i => names[i] || i))].sort().concat(ids.includes("chat") ? [dat ? "einem Chat-Assistenten" : "ein Chat-Assistent"] : []));
  if (mode === "detailed") return "Darüber hinaus wurden KI-Werkzeuge eingesetzt:\n\n" + order.map(t => `- ${t}` + (named ? ` (mit ${who(used[t],true)})` : "")).join("\n");
  return `Darüber hinaus wurden KI-Werkzeuge für ${join(order)} eingesetzt` + (named ? ` (${who([...new Set(order.flatMap(t => used[t]))],false)})` : "") + ".";
}
function psAnalysisFields(d){
  const out = {}, allowed = ["provider","model","merge_model","price_input_per_mtok","price_output_per_mtok","parallel","languagetool","expected_head_sha"];
  if (!d || typeof d !== "object" || Array.isArray(d) || Object.keys(d).some(k => !allowed.includes(k))) throw {message:"Unbekannte Analyse-Einstellung."};
  for (const k of ["provider","model","merge_model"]) if (k in d) out[k] = String(d[k] || "").trim() || null;
  for (const k of ["price_input_per_mtok","price_output_per_mtok","parallel"]) if (k in d){ const v = d[k]; out[k] = v === "" || v == null ? null : typeof v === "boolean" ? NaN : Number(String(v).replace(",",".")); if (out[k] !== null && !Number.isFinite(out[k])) throw {message:`${k}: ungültige Zahl`}; }
  if (d.languagetool !== undefined){
    if (!d.languagetool || typeof d.languagetool !== "object" || Array.isArray(d.languagetool) || Object.keys(d.languagetool).some(k => !["language","words","disabled_rules"].includes(k))) throw {message:"Unbekannte LanguageTool-Einstellung."};
    out.languagetool = {};
    if ("language" in d.languagetool) out.languagetool.language = String(d.languagetool.language || "").trim() || null;
    for (const k of ["words","disabled_rules"]) if (k in d.languagetool) out.languagetool[k] = psLines(d.languagetool[k]);
  }
  return out;
}
function psAnalysisChanges(cfg, d){
  const fields = psAnalysisFields(d), lt = fields.languagetool;
  if (lt){ const old = Object.assign({},(cfg.analysis || {}).languagetool || {}); for (const [k,v] of Object.entries(lt)) if (v === null || Array.isArray(v) && !v.length) delete old[k]; else old[k] = v; fields.languagetool = Object.keys(old).length ? old : null; }
  return psDiff(cfg,"analysis",fields,null);
}
function psProviderChanges(cfg,d){
  const ap = cfg.ai_providers || {}, allowed = ["available","services","roles","queue_agent","search_tools","expected_head_sha"];
  if (!d || typeof d !== "object" || Array.isArray(d) || Object.keys(d).some(k => !allowed.includes(k))) throw {message:"Unbekannte Einstellung der KI-Verbindungen."};
  const fields = {};
  if (d.available !== undefined){ if (!Array.isArray(d.available)) throw {message:"Verfügbare Dienste müssen eine Liste sein."}; fields.available = [...new Set(d.available.map(String))]; }
  if (d.services !== undefined){
    if (!d.services || typeof d.services !== "object" || Array.isArray(d.services)) throw {message:"Dienste müssen ein Objekt sein."};
    const services = psClone(ap.services || {}), keys = ["access","model","github_connected","plan","tier","monthly_cost","note","api_key_secret","price_input_per_mtok","price_output_per_mtok","price_per_1k_searches"];
    for (const [id, input] of Object.entries(d.services)){
      if (!/^[a-z0-9][a-z0-9_-]*$/i.test(id) || !input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(k => !keys.includes(k))) throw {message:"Unbekanntes Feld einer KI-Verbindung. Nur Secret-Namen angeben, keine Schlüssel."};
      const s = Object.assign({},services[id] || {});
      for (const [k,v] of Object.entries(input)){ if (v === null || v === "") delete s[k]; else s[k] = v; }
      if (s.api_key_secret && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(s.api_key_secret)) throw {message:"Nur den Namen des GitHub-Secrets angeben, niemals den API-Schlüssel."};
      if (Object.keys(s).length) services[id] = s; else delete services[id];
    }
    fields.services = services;
  }
  for (const [role,provider] of Object.entries(d.roles || {})){
    if (!["default","research","brainstorming","writing","revision","fact_check"].includes(role)) throw {message:"Unbekannte Dienst-Aufgabe."};
    const row = Object.assign({},ap[role] || {});
    row.provider = String(provider || "");
    /* Kein erfundener Modellname (#1305): bekannte Anbieter bekommen ihr Standardmodell (wie KI_DEFAULT_MODELS),
       „chat“ und unbekannte Dienste behalten „native“ als Kennzeichen für „kein Modell“. Ein vorhandenes Modell bleibt stehen. */
    if (!row.model) row.model = PS_ROLE_MODEL[row.provider] || "native";
    fields[role] = row;
  }
  if (d.queue_agent !== undefined) fields.queue_processing = Object.assign({},ap.queue_processing || {},{agent:String(d.queue_agent || "manual")});
  if (d.search_tools !== undefined){ if (!Array.isArray(d.search_tools)) throw {message:"Suchwerkzeuge müssen eine Liste sein."}; fields.research = Object.assign({},ap.research || {},fields.research || {},{search_tools:psLines(d.search_tools)}); }
  return psDiff(cfg,"ai_providers",fields,{available:[],services:{}});
}
/* ---------- Website des Buchs (#1766, Q480, Q489) ----------
   public.show/content/downloads/notices/license im Buch und public je Kapitel/Abschnitt (Schema seit #1005),
   geöffnet über „Website (Buch)“ in den Bucheinstellungen. Gespeichert wird ein Commit auf dem Arbeits-Branch,
   und zwar nur, was sich gegenüber dem Buch wirklich ändert: die Felder unter `public` und je Kapitel/Abschnitt
   genau dessen eine Zeile (psVisibleSet). Danach wird das Ergebnis gegen den erwarteten Stand geprüft
   (psWebWant); stimmt etwas nicht, wird nichts geschrieben.
   „Im Regal als Einzelbuch zeigen“ (#1792) steht nur bei einem Buch in einer Reihe und erst, wenn das Schema des
   Buchs `public.standalone` kennt; sonst schreibt die App ein Feld, das scripts/validate_project.py ablehnt.
   „Auswahl als PDF anbieten“ (#829, Q613) steht, sobald das Schema `public.select_pdf` kennt; ein vorhandenes Feld
   bleibt unangetastet, wenn der Schalter nicht angeboten wird. */
const PS_WEB_CONTENT = {"": "Vorgabe: nur abgeschlossene Abschnitte", approved: "Nur abgeschlossene Abschnitte", draft: "Alle Abschnitte mit Text, unfertige als „Entwurf“",
  edition: "Stand der letzten Auflage", excerpt: "Leseprobe (erstes Kapitel)", listing: "Nur Buchseite ohne Text"};
const PS_WEB_FORMATS = [["pdf", "PDF"], ["epub", "EPUB"], ["docx", "DOCX"]];
const PS_WEB_VIS = [["", "wie die Ebene darüber"], ["true", "zeigen"], ["false", "verbergen"]];
const psVisValue = v => v === "true" ? true : v === "false" ? false : null;
const psVisText = v => v === true ? "true" : v === false ? "false" : "";
const psCanon = v => Array.isArray(v) ? v.map(psCanon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, psCanon(v[k])])) : v;
/* Reihe des offenen Buchs aus library.json (S.book.series) oder aus den Bänden der Serien; leer = Einzelbuch. */
function psWebSeries(){
  const book = S.book || {}, list = (S.lib && S.lib.series) || [], id = book.series || "";
  const found = id ? list.find(x => x && x.id === id) : list.find(x => x && Array.isArray(x.volumes) && book.branch && x.volumes.includes(book.branch));
  const sid = id || (found && found.id) || "";
  return sid ? {id:sid, title:(found && found.title) || sid} : null;
}
/* Kennt das Schema dieses Buchs ein Feld unter `public`? Sonst darf die App es nicht schreiben. */
async function psPublicKnown(field){
  try {
    const schema = JSON.parse((await getFile("schemas/ghostwriter.schema.json", S.readRef, true)).text), pub = ((schema || {}).properties || {}).public || {};
    return !!((pub.properties || {})[field]);
  } catch (e) { return false; }
}
function psWebPublic(cfg){
  const pub = cfg.public || {}, list = v => Array.isArray(v) ? v.map(String) : [];
  return {show: pub.show === true, content: typeof pub.content === "string" ? pub.content : "", downloads: list(pub.downloads),
    notices: list(pub.notices), license: typeof pub.license === "string" ? pub.license : "", standalone: pub.standalone === true,
    select_pdf: pub.select_pdf === true};
}
function psWebChapters(cfg){
  return (((cfg.structure || {}).chapters) || []).map(ch => ({id: ch.id, title: ch.title || ch.id, public: typeof ch.public === "boolean" ? ch.public : null,
    sections: (ch.sections || []).map(s => ({id: s.id, title: s.title || s.id, public: typeof s.public === "boolean" ? s.public : null}))}));
}
/* Nur geänderte Felder: eine fehlende Angabe ist die Vorgabe (aus, approved, keine Downloads/Hinweise/Lizenz) und wird nicht ausgeschrieben.
   `standalone` und `select_pdf` werden nur verglichen, wenn das Formular sie anbietet (Schema kennt das Feld). */
function psWebChanges(cfg, d){
  const pub = cfg.public || {}, now = psWebPublic(cfg), want = (d && d.public) || {}, changes = [], clean = v => (v === false || v === "" || (Array.isArray(v) && !v.length) ? undefined : v);
  const next = {show: want.show === true, content: String(want.content || ""), downloads: (want.downloads || []).map(String),
    notices: psLines(want.notices), license: String(want.license || "").trim()};
  if (want.standalone !== undefined) next.standalone = want.standalone === true;
  if (want.select_pdf !== undefined) next.select_pdf = want.select_pdf === true;
  for (const key of ["show", "content", "downloads", "notices", "license", "standalone", "select_pdf"]){
    if (next[key] === undefined) continue;
    const cur = key in pub ? now[key] : key === "show" || key === "standalone" || key === "select_pdf" ? false : key === "content" || key === "license" ? "" : [];
    if (!psEq(cur, next[key])) changes.push({top:"public", key, value: clean(next[key])});
  }
  const current = {};
  psWebChapters(cfg).forEach(ch => { current[ch.id] = ch.public; ch.sections.forEach(s => { current[s.id] = s.public; }); });
  const visibility = [];
  for (const v of (d && d.visibility) || []){
    if (!v || typeof v.id !== "string" || !(v.id in current)) throw {message:`Website: ${v && v.id} gehört nicht zu diesem Buch.`};
    const value = v.value === true ? true : v.value === false ? false : null;
    if (!psEq(current[v.id], value)) visibility.push({id: v.id, value});
  }
  return {changes, visibility};
}
/* Erwarteter Stand nach dem Speichern; die Gegenprüfung vor dem Commit vergleicht ihn mit der neuen Datei. */
function psWebWant(cfg, changes, visibility){
  const want = psClone(cfg);
  for (const c of changes){
    if (c.value === undefined){ if (want[c.top]){ delete want[c.top][c.key]; if (!Object.keys(want[c.top]).length) delete want[c.top]; } }
    else (want[c.top] = want[c.top] || {})[c.key] = c.value;
  }
  for (const v of visibility) for (const ch of ((want.structure || {}).chapters) || []){
    if (ch.id === v.id){ if (v.value === null) delete ch.public; else ch.public = v.value; }
    for (const s of ch.sections || []) if (s.id === v.id){ if (v.value === null) delete s.public; else s.public = v.value; }
  }
  return want;
}
/* `public` an einem Kapitel oder Abschnitt setzen bzw. entfernen (null); nur diese eine Zeile ändert sich. */
function psVisibleSet(text, id, value){
  const L = text.split("\n"), i = L.findIndex(l => new RegExp("^\\s*- id:\\s*[\"']?" + id + "[\"']?\\s*$").test(l));
  if (i < 0) throw {message:`ghostwriter.yml: ${id} nicht gefunden; die Sichtbarkeit wurde nicht geändert.`};
  const dash = L[i].indexOf("-"), field = " ".repeat(dash + 2), own = new RegExp("^" + field + "public:(\\s|$)"), line = `${field}public: ${value === true ? "true" : "false"}`;
  let j = i + 1; while (j < L.length && (L[j].trim() === "" || psIndent(L[j]) > dash)) j++;
  const hit = L.findIndex((l, k) => k > i && k < j && own.test(l));
  if (hit >= 0){ if (value === null) L.splice(hit, 1); else L[hit] = line; return L.join("\n"); }
  if (value === null) return text;
  let at = i;   // hinter dem letzten Feld des Eintrags und vor einem verschachtelten Block (sections:)
  for (let k = i + 1; k < j; k++) if (psIndent(L[k]) === dash + 2 && /^[a-z_]+:/.test(L[k].trim()) && !/^sections:/.test(L[k].trim())) at = k;
  L.splice(at + 1, 0, line);
  return L.join("\n");
}
function psWebHtml(cfg, o){
  o = o || {};
  const w = psWebPublic(cfg), formats = [...new Set([...PS_WEB_FORMATS.map(f => f[0]), ...w.downloads])];
  const dl = formats.map(id => psCheckBox("dl_" + id, (PS_WEB_FORMATS.find(f => f[0] === id) || [id, id])[1], w.downloads.includes(id))).join("");
  const vis = (name, value) => `<select class="in" name="${esc(name)}">${PS_WEB_VIS.map(([v, t]) => `<option value="${v}"${psVisText(value) === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  const shelf = !o.inSeries ? "" : o.standaloneKnown
    ? psCheckBox("standalone", "Im Regal als Einzelbuch zeigen (public.standalone)", w.standalone)
      + '<p class="dim">Das Buch bekommt im Regal eine eigene Kachel statt der Reihenkachel. Es bleibt Band der Reihe: Figuren, Wissen und Gestaltung ändern sich nicht.</p>'
    : '<p class="dim">Der Schalter „Im Regal als Einzelbuch zeigen“ erscheint, sobald das Schema dieses Buchs <code>public.standalone</code> kennt (#1792).</p>';
  const pdf = !o.selectPdfKnown ? '<p class="dim">Der Schalter „Auswahl als PDF anbieten“ erscheint, sobald das Schema dieses Buchs <code>public.select_pdf</code> kennt (#829).</p>'
    : psCheckBox("select_pdf", "Auswahl als PDF anbieten (public.select_pdf)", w.select_pdf)
      + '<p class="dim">Je Kapitel entsteht ein PDF im Satz der Auflagen, dazu eine Auswahlseite, die gewählte Kapitel im Browser zu einer PDF zusammenfügt. Nur was die Website zeigt; ohne <code>pandoc</code> und <code>xelatex</code> entsteht keine Auswahl.</p>';
  let html = '<p>Was auf der öffentlichen Website dieses Buchs steht (<code>public</code> in <code>ghostwriter.yml</code>). Alles ist standardmäßig aus; das erste Einschalten braucht eine ausdrückliche Freigabe.</p>'
    + psCheckBox("show", "Buch auf der Website zeigen (public.show)", w.show)
    + shelf
    + pdf
    + psSelect("content", "Inhalt (public.content)", PS_WEB_CONTENT, w.content)
    + `<div><b>Downloads (public.downloads)</b><div class="row" style="gap:14px;flex-wrap:wrap;margin-top:4px">${dl}</div><p class="dim">Verlinkt die Formate aus der letzten Auflage (Release).</p></div>`
    + psArea("notices", "Hinweise auf der Buchseite (public.notices, einer je Zeile)", w.notices.join("\n"))
    + psInput("license", "Lizenzangabe in der Fußzeile (public.license, leer = Lizenz der Bibliothek)", w.license)
    + '<h3>Kapitel und Abschnitte</h3><p class="dim">Ohne Angabe erbt der Abschnitt vom Kapitel und das Kapitel vom Buch (public.content). „zeigen“ stellt den Text auch ohne Abschluss als „Entwurf“ dar, ohne Freigabe zu erzeugen; „verbergen“ verbirgt auch einen abgeschlossenen Abschnitt.</p>';
  psWebChapters(cfg).forEach((ch, i) => {
    html += `<div class="card" style="margin:8px 0"><label>Kapitel ${i + 1}: ${esc(ch.title)}${vis("ch_" + i, ch.public)}</label>`;
    ch.sections.forEach((s, k) => { html += `<label style="margin-left:16px">${i + 1}.${k + 1} ${esc(s.title)}${vis(`sec_${i}_${k}`, s.public)}</label>`; });
    html += "</div>";
  });
  return html;
}

async function psExtraOpen(kind, keepMsg){
  const tab = psTabOf(kind);
  if (!S.book){ S.msg = {kind:"info",html:esc("Öffne zuerst ein Buch.")}; return show("library"); }
  S.from = here(); if (!keepMsg) S.msg = null; busy(`${psTabTitle(tab)} werden geladen …`);
  try {
    const scope = psScope(), cfg = await psLoad(), a = await GW_PORTS.git.account({fresh:true});
    const st = {kind:tab,focus:kind !== tab ? kind : "",cfg,scope,account:a,seen:S.psSeen,readRef:S.readRef,head:S.head || "",used:{},catalog:{}};
    if (tab === "rules") st.policy = (window.jsyaml.load((await getFile("workflow.yml",S.readRef,true)).text) || {}).global_ai_policy || {};
    if (tab === "ki"){
      try { st.catalog = window.jsyaml.load((await getFile("providers.yml",S.readRef,true)).text) || {}; } catch (e) { st.catalog = {}; }
      try { st.used = await psUsage(cfg); } catch (e) { st.used = {}; }
    }
    if (tab === "plugins") st.plugins = await pluginData();
    if (tab === "website"){
      st.inSeries = !!psWebSeries(); st.standaloneKnown = st.inSeries ? await psPublicKnown("standalone") : false;
      st.selectPdfKnown = await psPublicKnown("select_pdf");
    }
    if (scope !== psScope()) throw {message:"Buch gewechselt. Bitte neu öffnen."};
    S.psExtra = st; return psExtraRender(st);
  } catch (e){ S.msg = failMsg(e); return show("project"); }
}
const PS_ROLE_MODEL = {anthropic:"claude-3-5-haiku-latest", openai:"gpt-4o-mini", google:"gemini-2.0-flash"};
const PS_ROLE_LABEL = {default:"Vorgabe",research:"Recherche",brainstorming:"Ideensammlung",writing:"Schreiben",revision:"Überarbeitung",fact_check:"Faktencheck"};
/* Alte Werte wie „native“ oder „openhands“ bleiben stehen und werden benannt, nicht still umgeschrieben (#1305). */
function psLegacyRoles(ap){
  return Object.keys(PS_ROLE_LABEL).filter(r => {
    const v = (ap || {})[r] || {}, bad = ["native", "openhands"];
    return bad.includes(String(v.model || "")) || bad.includes(String(v.provider || ""));
  });
}
function psLegacyHint(ap){
  const rs = psLegacyRoles(ap);
  if (!rs.length) return "";
  return `<p class="dim" role="status">Altwerte: ${esc(rs.map(r => PS_ROLE_LABEL[r]).join(", "))} nennen „native“ als Modell oder „openhands“ als Verbindung. Beides ist kein Modellname; die Einträge bleiben stehen, bis du sie hier änderst.</p>`;
}
function psProvidersHtml(st){
  const ap = st.cfg.ai_providers || {}, rows = [...(st.catalog.providers || []),...(st.catalog.search_tools || []),...(st.catalog.queue_agents || [])].filter(p => p.id !== "manual"); st.services = rows;
  let html = '<p>Hier stehen die Dienste des Buchs. Nur den Namen eines GitHub-Secrets eintragen, niemals seinen Schlüssel. <a target="_blank" rel="noopener" href="https://github.com/' + esc(S.owner + "/" + S.repo) + '/settings/secrets/actions">GitHub-Secrets öffnen</a></p>';
  rows.forEach((p,i) => { const s = (ap.services || {})[p.id] || {}; html += `<details class="card"><summary>${esc(p.name || p.id)}</summary>` + psCheckBox(`available_${i}`,"Für dieses Buch verfügbar",(ap.available || []).includes(p.id))
    + psSelect(`access_${i}`,"Zugriffsart",Object.fromEntries((p.access && p.access.length ? p.access : ["api","app","local","cli","web","github"]).map(v => [v,v])),s.access || (p.access || ["api"])[0])
    + psInput(`model_${i}`,"Modell",s.model) + psInput(`secret_${i}`,"Name des GitHub-Secrets",s.api_key_secret,"text",'autocomplete="off" pattern="[A-Za-z_][A-Za-z0-9_]*"') + psCheckBox(`github_${i}`,"App mit GitHub verbunden",s.github_connected)
    + psInput(`plan_${i}`,"Plan",s.plan) + psCheckBox(`free_${i}`,"Gratiskonto",s.tier === "free") + psInput(`cost_${i}`,"Monatliche Kosten",s.monthly_cost,"number",'min="0" step="any"') + psArea(`note_${i}`,"Bemerkung",s.note) + '</details>'; });
  const opts = Object.assign({"":"Wie Vorgabe",chat:"Aktueller Chat"},Object.fromEntries(rows.map(p => [p.id,p.name || p.id])));
  for (const role of Object.keys(PS_ROLE_LABEL)) html += psSelect(`role_${role}`,PS_ROLE_LABEL[role],opts,(ap[role] || {}).provider || "");
  html += psLegacyHint(ap);
  html += psSelect("queue_agent","Agent für die Warteschlange",Object.assign({manual:"von Hand"},Object.fromEntries((st.catalog.queue_agents || []).map(p => [p.id,p.name || p.id]))),(ap.queue_processing || {}).agent || "manual") + psArea("search_tools","Suchwerkzeuge (Dienst-IDs, eine je Zeile)",((ap.research || {}).search_tools || []).join("\n"));
  return html;
}
function psProviderHtml(){
  /* Buchwert aus ghostwriter.yml; gespeichert wird mit der Buch-Logik in einstellungen-web.js (project.providers.update). */
  const p = kiProvider();
  /* Dieselben Zeilen wie Bibliothek und Serie (#1440): das Buch sieht die wirksamen Werte mit Herkunft und
     überschreibt nur Verbindung und Modell; die URL des eigenen Servers steht in der Zeile des Servers. */
  const zeilen = `<div style="margin-top:10px"><b>KI-Verbindungen</b><p class="dim" style="margin:6px 0">Gleiche Zeilen wie in Bibliothek und Serie. Hier nur zur Ansicht: das Buch überschreibt Verbindung und Modell, Schlüssel und URL kommen aus Serie oder Bibliothek.</p>
      ${kizTabelle({level:"book", defs:kiAccessRows(), eigen:{}, geerbt:kizEbene({defs:kiAccessRows(), lib:kiAccessRaw(), serie:kiSeriesAi().accesses || {}}), prefix:"ki-buch", status:kiAccessStatus})}</div>`;
  return `<p class="dim">KI-Verbindung und Modell des Buchs aus <code>ghostwriter.yml</code> (Herkunft: ${esc(kiOriginText(p.origin))}). Ohne eigene Angabe gilt der Standard der Bibliothek.</p>${kiLegacyHint()}
    <label>KI-Verbindung<select class="in" id="ki-prov">${kiProviderOptions()}</select></label>
    <label>Modell${kiModelBox(p.provider, p.model, "in")}</label>` + zeilen;
}
function psDisclosureHtml(st){
  const a = psDisclosureSettings(st.cfg);
  return `<p>Die Mindestangabe und das Kennzeichen „KI-unterstützt“ bleiben immer im Buch.</p><blockquote id="psMinimum">${esc(psMinimum(st.cfg,a.functions))}</blockquote>` + psSelect("mode","Angabe",{functions:"Nur Mindestangabe",short:"Mindestangabe und ein Satz",detailed:"Mindestangabe und je Aufgabe",custom:"Mindestangabe und eigener Text"},a.mode)
    + psSelect("placement","Ort",{imprint:"Impressum",foreword:"Vorwort",afterword:"Nachwort",page:"Eigene Seite am Ende"},a.placement) + psCheckBox("name_services","Dienste im Zusatz namentlich nennen",a.name_services) + psArea("functions","Funktionen im Mustersatz (eine je Zeile, leer = Vorgabe)",(a.functions || []).join("\n"))
    + `<p class="dim">Protokollierte Aufgaben: ${esc(Object.keys(st.used).join(", ") || "keine abgeschlossenen KI-Läufe")}</p><button class="btn" type="button" id="psSuggest">Zusatz aus den Läufen vorschlagen</button>` + psArea("text","Zusatz (Speichern bestätigt diesen Wortlaut)",a.text) + '<p class="dim">Vorgaben von Verlagen und Plattformen sowie gesetzliche Kennzeichnungspflichten bitte selbst prüfen.</p>';
}
function psKiRender(st){
  S.view = "project-settings-extra";
  $("app").innerHTML = `<div class="one">${msgBox()}${psTabBar("ki")}<div id="ps-panel-ki" role="tabpanel" aria-labelledby="ps-tab-ki">
    <h2>KI</h2>
    <form id="psKiProviders" class="card" data-ps-part="providers" style="display:grid;gap:14px"><h3>KI-Verbindungen des Buchs</h3>${psProvidersHtml(st)}<div id="psKiErrProviders" role="alert"></div><div class="row"><button class="btn pri" type="submit">Speichern</button></div></form>
    <form id="psKiProvider" class="card" data-ps-part="provider" style="display:grid;gap:14px"><h3>KI-Verbindung (Buch)</h3>${psProviderHtml()}<div id="psKiErrProvider" role="alert"></div><div class="row"><button class="btn pri" type="submit">Speichern</button></div></form>
    <form id="psKiDisclosure" class="card" data-ps-part="ai_disclosure" style="display:grid;gap:14px"><h3>KI-Angabe im Buch</h3>${psDisclosureHtml(st)}<div id="psKiErrDisclosure" role="alert"></div><div class="row"><button class="btn pri" type="submit">Speichern</button></div></form>
  </div></div>`;
  crumbs(); window.scrollTo(0,0);
  const part = kind => Object.assign({}, st, {kind});
  for (const [id, kind, err] of [["psKiProviders","providers","psKiErrProviders"],["psKiProvider","provider","psKiErrProvider"],["psKiDisclosure","ai_disclosure","psKiErrDisclosure"]]){
    const f = $(id); if (!f) continue; psBindDirty(st, f);
    f.onsubmit = async e => { e.preventDefault(); if (!e.currentTarget.reportValidity()) return;
      try {
        if (kind === "provider") return await kiSaveProvider(true);
        return await psExtraSave(kind, psExtraInput(part(kind), e.currentTarget), {keep:true, form:id, err});
      } catch (x){ $(err).textContent = errText(x); } };
  }
  const f = $("psKiDisclosure");
  if (f && f.elements && f.elements.mode){
    const refresh = clear => {
      if (clear) f.elements.text.value = "";
      f.elements.text.disabled = f.elements.mode.value === "functions";
      $("psSuggest").disabled = !["short","detailed"].includes(f.elements.mode.value);
      $("psMinimum").textContent = psMinimum(st.cfg,psLines(f.elements.functions.value));
    };
    f.elements.mode.onchange = () => refresh(true); f.elements.name_services.onchange = () => refresh(true); f.elements.functions.oninput = () => refresh(false); refresh(false);
    $("psSuggest").onclick = () => { const text = psSuggest(st.used,f.elements.mode.value,f.elements.name_services.checked,st.catalog); if (text) f.elements.text.value = text; else $("psKiErrDisclosure").textContent = "Für diesen Modus und die protokollierten Läufe gibt es keinen Zusatz vorzuschlagen."; };
  }
  psBindTabs($("app"));
  const focusId = {providers:"psKiProviders", provider:"psKiProvider", ai_disclosure:"psKiDisclosure"}[st.focus], target = focusId && $(focusId);
  if (target && target.scrollIntoView) target.scrollIntoView({block:"start"});
}
function psExtraRender(st){
  const cfg = st.cfg, kind = st.kind; let html = "";
  if (kind === "ki" || kind === "providers" || kind === "provider" || kind === "ai_disclosure") return psKiRender(Object.assign({}, st, {kind:"ki", focus:kind === "ki" ? st.focus : kind}));
  if (kind === "plugins"){   /* Plugin-Auswahl des Buchs: Schalter und Speichern liegen in einstellungen-web.js (#1382). */
    S.view = "project-settings-extra";
    $("app").innerHTML = `<div class="one">${msgBox()}${psTabBar("plugins")}<div id="ps-panel-plugins" role="tabpanel" aria-labelledby="ps-tab-plugins">${pluginBody(st.plugins)}<div class="row" style="margin-top:12px"><button class="btn" id="psExtraCancel">Zurück zu Allgemein</button></div></div></div>`;
    crumbs(); window.scrollTo(0,0);
    $("psExtraCancel").onclick = () => psTabGo("general");
    psBindTabs($("app"));
    return;
  }
  if (kind === "website"){
    st.chapters = psWebChapters(cfg);
    st.formats = [...new Set([...PS_WEB_FORMATS.map(f => f[0]), ...psWebPublic(cfg).downloads])];
    html = psWebHtml(cfg, {inSeries:st.inSeries, standaloneKnown:st.standaloneKnown, selectPdfKnown:st.selectPdfKnown});
  } else if (kind === "analysis"){
    const a = cfg.analysis || {}, lt = a.languagetool || {};
    html = psSelect("provider","Verbindung",{"":"automatisch",anthropic:"Anthropic",openai:"OpenAI"},a.provider || "") + psInput("model","Modell (leer = Vorgabe)",a.model) + psInput("merge_model","Modell zum Zusammenführen (leer = Vorgabe)",a.merge_model)
      + psInput("price_input_per_mtok","Preis je Million Eingabe-Tokens (Buchwährung)",a.price_input_per_mtok,"number",'min="0" step="any"') + psInput("price_output_per_mtok","Preis je Million Ausgabe-Tokens (Buchwährung)",a.price_output_per_mtok,"number",'min="0" step="any"')
      + psInput("parallel","Parallele Aufträge (1–16, leer = Vorgabe)",a.parallel,"number",'min="1" max="16" step="1"') + psInput("lt_language","LanguageTool-Sprache (leer = Buchsprache)",lt.language) + psArea("lt_words","Eigene Wörter (eines je Zeile)",(lt.words || []).join("\n")) + psArea("lt_rules","Ausgeschaltete LanguageTool-Regeln (eine je Zeile)",(lt.disabled_rules || []).join("\n"));
  } else if (kind === "rules"){
    html = '<p>Jede Stufe setzt die Regeln ihrer Gruppe gemeinsam. Lockern braucht einen zweiten, ausdrücklichen Klick. Abschnitt und Kapitel abschließen bleibt immer Pflicht.</p>';
    for (const g of Object.keys(PS_RULES)) html += psSelect(g,({facts:"Faktentreue",creativity:"Kreativität und Recherche",approvals:"Freigaben"})[g],Object.assign({"":"Eigene Werte beibehalten"},PS_LEVELS[g]),psRuleLevel(cfg,g));
  } else if (kind === "consent"){
    /* Freigabe-Haken und Widerspruch (#1238, Q397): der Haken steht hier, im Buch. Die Zustimmung selbst gilt für die
       Bibliothek und bleibt in ai.yml (#1384); ein Buch kann nur widersprechen, nie erlauben (#1301). */
    const lib = ohConsentLib(), libText = !lib ? "noch nicht erteilt" : lib.granted === true ? `erteilt${lib.granted_at ? " am " + esc(lib.granted_at) : ""}${lib.granted_by ? " von " + esc(lib.granted_by) : ""}` : `widerrufen${lib.revoked_at ? " am " + esc(lib.revoked_at) : ""}${lib.revoked_by ? " von " + esc(lib.revoked_by) : ""}`;
    const canWrite = typeof ohConsentCanWrite === "function" ? ohConsentCanWrite() : true;
    html = `<p>Die Zustimmung der Bibliothek gilt für alle Bücher und steht in <code>ai.yml</code>: <b>${libText}</b>. Dieses Buch kann nur widersprechen; es kann nie erlauben, was die Bibliothek verbietet.</p>`
      + `<label style="display:flex;gap:8px;align-items:flex-start;font-size:var(--font-13);margin:8px 0"><input type="checkbox" data-act="lib-cloud-consent"${lib && lib.granted === true ? " checked" : ""}${canWrite ? "" : " disabled"}><span>Buchinhalte und Aufträge dürfen an OpenHands Cloud gehen<div class="dim">Gilt für alle Bücher dieser Bibliothek. Widerruf sperrt sofort jeden neuen Lauf; laufende Sitzungen werden nicht abgebrochen.</div></span></label>`
      + `<p class="dim">Neue Bücher erben die Zustimmung und fragen nicht erneut; ein Widerspruch des Buchs hat Vorrang. Ohne Zustimmung der Bibliothek startet nichts. Ohne geöffnetes Buch gibt es diesen Haken nicht.</p>`
      + psCheckBox("optout","Dieses Buch widerspricht der Cloud-Übertragung",cfg.cloud_consent === false)
      + `<p class="dim">Mit Widerspruch starten für dieses Buch keine OpenHands-Aufträge. Gespeichert wird <code>cloud_consent: false</code> in <code>ghostwriter.yml</code>; Aufheben entfernt den Eintrag.</p>`;
  }
  S.view = "project-settings-extra";
  $("app").innerHTML = `<div class="one">${msgBox()}${psTabBar(psTabOf(kind))}<form id="psExtraForm" class="card" style="display:grid;gap:14px" role="tabpanel" aria-labelledby="ps-tab-${psTabOf(kind)}"><h2>${esc(psTabTitle(kind))}</h2>${html}<div id="psExtraError" role="alert"></div><div class="row"><button class="btn" type="button" id="psExtraCancel">Zurück zu Allgemein</button><button class="btn pri" type="submit">Speichern</button></div></form></div>`;
  crumbs(); window.scrollTo(0,0);
  $("psExtraCancel").onclick = () => psTabGo("general");
  psBindTabs($("app")); psBindDirty(st, $("psExtraForm"));
  $("psExtraForm").onsubmit = async e => { e.preventDefault(); const f = e.currentTarget; if (!f.reportValidity()) return;
    try {
      /* Der Widerspruch speichert mit seiner bestehenden Buch-Logik; die Felder sind nur umgehängt (#1382). */
      if (kind === "consent") return await ohBookConsentSet(f.elements.optout.checked, true);
      return psExtraSave(kind,psExtraInput(st,f),{keep:true});
    } catch (x){ $("psExtraError").textContent = errText(x); } };
}
function psExtraInput(st,f){
  const val = k => f.elements[k].value, ck = k => f.elements[k].checked, kind = st.kind;
  if (kind === "website"){
    const visibility = [];
    (st.chapters || []).forEach((ch, i) => {
      visibility.push({id:ch.id, value:psVisValue(val("ch_" + i))});
      ch.sections.forEach((s, k) => visibility.push({id:s.id, value:psVisValue(val(`sec_${i}_${k}`))}));
    });
    const pub = {show:ck("show"), content:val("content"), downloads:(st.formats || []).filter(id => ck("dl_" + id)), notices:val("notices"), license:val("license")};
    /* Der Regal-Schalter zählt nur, wenn das Formular ihn zeigt (#1792). */
    if (st.inSeries && st.standaloneKnown) pub.standalone = ck("standalone");
    /* Der Schalter „Auswahl als PDF anbieten“ zählt nur, wenn das Formular ihn zeigt (#829); sonst bleibt das Feld, wie es ist. */
    if (st.selectPdfKnown) pub.select_pdf = ck("select_pdf");
    return {public:pub, visibility};
  }
  if (kind === "rules") return {step:"rules",answers:Object.fromEntries(Object.keys(PS_RULES).filter(g => val(g)).map(g => [g,val(g)]))};
  if (kind === "analysis") return {provider:val("provider"),model:val("model"),merge_model:val("merge_model"),price_input_per_mtok:val("price_input_per_mtok"),price_output_per_mtok:val("price_output_per_mtok"),parallel:val("parallel"),languagetool:{language:val("lt_language"),words:val("lt_words"),disabled_rules:val("lt_rules")}};
  if (kind === "ai_disclosure") return {mode:val("mode"),placement:val("placement"),name_services:ck("name_services"),functions:psLines(val("functions")),text:val("text")};
  const old = st.cfg.ai_providers || {}, known = new Set(st.services.map(p => p.id)), available = (old.available || []).filter(id => !known.has(id)), services = {};
  st.services.forEach((p,i) => {
    if (!ck(`available_${i}`)) return; available.push(p.id);
    const before = (old.services || {})[p.id] || {}, input = {access:val(`access_${i}`),model:val(`model_${i}`),api_key_secret:val(`secret_${i}`),github_connected:ck(`github_${i}`),plan:val(`plan_${i}`),tier:ck(`free_${i}`) ? "free" : null,monthly_cost:val(`cost_${i}`) === "" ? null : Number(val(`cost_${i}`)),note:val(`note_${i}`)}, changed = {};
    for (const [k,v] of Object.entries(input)){
      const fallback = k === "access" ? (p.access || ["api"])[0] : k === "github_connected" ? false : k === "monthly_cost" || k === "tier" ? null : "";
      if (!psEq(v,before[k] === undefined ? fallback : before[k]) || k === "access" && !(old.available || []).includes(p.id)) changed[k] = v;
    }
    if (Object.keys(changed).length) services[p.id] = changed;
  });
  const roles = {};
  for (const r of ["default","research","brainstorming","writing","revision","fact_check"]) if (val(`role_${r}`) !== ((old[r] || {}).provider || "")) roles[r] = val(`role_${r}`);
  const data = {available,services,roles};
  if (val("queue_agent") !== ((old.queue_processing || {}).agent || "manual")) data.queue_agent = val("queue_agent");
  const search = psLines(val("search_tools")); if (!psEq(search,(old.research || {}).search_tools || [])) data.search_tools = search;
  return data;
}
/* Persönliches Freigaberecht: dieselbe Herkunftsprüfung wie approval_authority.py,
   Eigentümer oder nachweisbarer Team-Eintrag, sonst geprüfte Bevollmächtigung. */
async function psRulesActor(cfg,ledger){
  const me = await rest("GET","/user"), info = await GW_PORTS.git.repoInfo(S.owner,S.repo);
  if (!dlgPerson(me) || !((info || {}).permissions || {}).push) throw {message:"Persönliches Konto mit Schreibrecht erforderlich."};
  if (await dlgIsOwner(info,me)) return me.login;
  const validTeam = c => { const mine = (c.team || []).filter(e => String(e.github || "").toLowerCase() === me.login.toLowerCase()); return mine.length === 1 && mine[0].role === "editor" && mine[0].approve === true; };
  if (validTeam(cfg)){
    const branch = S.book.branch, list = await rest("GET",`${repoBase()}/commits?sha=${encodeURIComponent(branch)}&path=ghostwriter.yml&per_page=100&page=1`); let setter = null, ended = false;
    if (!Array.isArray(list) || !list.length) throw {message:"Herkunft des Team-Eintrags nicht prüfbar."};
    for (const c of list){ const y = window.jsyaml.load((await getFile("ghostwriter.yml",c.sha,true)).text) || {}; if (!validTeam(y)){ ended = true; break; } setter = c; }
    if (setter && (ended || list.length < 100)){
      if (await dlgIsOwner(info,setter.author)) return me.login;
      const prs = await rest("GET",`${repoBase()}/commits/${setter.sha}/pulls`);
      for (const p of prs || []){ const pr = await rest("GET",`${repoBase()}/pulls/${p.number}`); if (pr.merged_at && ((pr.base || {}).repo || {}).id === info.id && await dlgIsOwner(info,pr.merged_by)) return me.login; }
    }
  }
  const d = (ledger.authority || {}).delegation;
  if (d && Number.isInteger(d.pull_request) && Number.isInteger(d.review_id)){
    const expected = {ghostwriter_delegation:1,repository_id:info.id,delegate_id:me.id,delegate_login:me.login,book_branch:S.book.branch,permission:"approve"};
    const v = await dlgCheck(info,d.pull_request,d.review_id,expected); if (v.ok) return me.login;
  }
  throw {message:"Persönliches Freigaberecht konnte nicht verifiziert werden. Eigentümer oder gültige Bevollmächtigung erforderlich."};
}
async function psExtraSave(kind,d,opts){
  const st = S.psExtra, keep = !!(opts && opts.keep), part = !!(st && st.kind === "ki" && ["providers","provider","ai_disclosure"].includes(kind));
  if (st && st.saving) return;
  if (st) st.saving = true;
  const form = typeof $ === "function" ? $((opts && opts.form) || "psExtraForm") : null;
  const submit = form && form.querySelector ? form.querySelector('button[type="submit"]') : null;
  const label = submit && submit.textContent;
  if (submit){ submit.disabled = true; submit.textContent = "Wird hochgeladen …"; }
  try {
    needWrite(); const denied = roleWhy(PS_EXTRA_ACTION[kind] || `project.${kind}.update`); if (denied) throw {message:denied};
    if (!st || (!part && st.kind !== kind) || st.scope !== psScope()) throw {message:"Buch gewechselt. Formular neu öffnen."};
    const a = await GW_PORTS.git.account({fresh:true});
    if (a.user_id !== st.account.user_id || a.key !== st.account.key) throw {message:"Konto gewechselt. Formular neu öffnen."};
    return await GW_PORTS.git.withAccount(a,async guard => {
      const work = await prepareWork(), cur = await getFile("ghostwriter.yml",work,true); guard();
      if (st.scope !== psScope() || cur.text !== st.seen.text) throw {message:"Buch oder ghostwriter.yml wurde inzwischen geändert. Formular neu öffnen; Eingaben vorher notieren."};
      const head = cur.commit || S.head || "", expected = d.expected_head_sha || (st.readRef === work ? st.seen.commit || st.head : "");
      if (expected && (!/^[a-f0-9]{7,40}$/.test(String(expected)) || !String(head).startsWith(String(expected)))) throw {message:"Der bestätigte Stand wurde inzwischen geändert. Formular neu öffnen."};
      const cfg = window.jsyaml.load(cur.text) || {}, files = {}, orig = {"ghostwriter.yml":cur.text}; let changes = [], visibility = [];
      if (kind === "website"){
        if (Object.keys(d).some(k => !["public", "visibility", "expected_head_sha"].includes(k))) throw {message:"Unbekannte Website-Eingabe."};
        ({changes, visibility} = psWebChanges(cfg, d));
      }
      else if (kind === "analysis") changes = psAnalysisChanges(cfg,d);
      else if (kind === "providers") changes = psProviderChanges(cfg,d);
      else if (kind === "ai_disclosure"){
        const allowed = ["mode","placement","name_services","functions","text","use_suggestion","expected_head_sha"];
        if (Object.keys(d).some(k => !allowed.includes(k))) throw {message:"Unbekannte KI-Angabe."};
        const old = psDisclosureSettings(cfg), fields = {};
        for (const k of ["mode","placement","name_services","functions","text"]) if (d[k] !== undefined) fields[k] = d[k];
        if (fields.mode === "none") fields.mode = "functions";
        if (fields.functions !== undefined){ fields.functions = psLines(fields.functions); if (!fields.functions.length) fields.functions = null; }
        const mode = fields.mode || old.mode, named = fields.name_services === undefined ? old.name_services : fields.name_services;
        if (d.text === undefined && (mode !== old.mode || named !== old.name_services)) fields.text = "";
        if (d.use_suggestion){ const suggestion = psSuggest(st.used,mode,named,st.catalog); if (!suggestion) throw {message:"Keine KI-Läufe protokolliert; kein Zusatz vorzuschlagen."}; fields.text = suggestion; }
        if (mode === "functions") fields.text = "";
        if (fields.text !== undefined) fields.text = String(fields.text).trim();
        changes = psDiff(cfg,"ai_disclosure",fields,{mode:"functions",placement:old.placement,name_services:false,text:""});
      } else {
        if (d.step !== undefined && d.step !== "rules" || Object.keys(d).some(k => !["step","answers","expected_head_sha"].includes(k))) throw {message:"Unbekannte Grundregeln-Eingabe."};
        const policy = (window.jsyaml.load((await getFile("workflow.yml",work,true)).text) || {}).global_ai_policy || {}, plan = psRulePlan(cfg,d.answers,policy);
        changes = plan.changes;
        if (plan.groups.length){
          const old = await getFile("approvals.yml",work,true).catch(e => { if (e.status === 404 || e.code === "http_404") return {text:"entries: []\n"}; throw e; }), ledger = window.jsyaml.load(old.text) || {}, entries = psClone(ledger.entries || []);
          if (!Array.isArray(entries)) throw {message:"Freigabeprotokoll ungültig."};
          const relaxed = plan.groups.filter(g => g.relaxes.length);
          if (relaxed.length){
            // Keine vom Aktionsaufrufer gelieferte confirmed-Flag akzeptieren: zweiter Klick bindet exakt diese Änderung.
            if (!confirm("Grundregeln lockern?\n\n" + relaxed.map(g => `${g.group}: ${PS_LEVELS[g.group][g.level]}\n${g.relaxes.join(", ")}`).join("\n\n") + "\n\nDiese Änderung wird als deine ausdrückliche Bestätigung protokolliert.")) return;
          }
          let by = null;
          for (const g of plan.groups){
            const previous = entries.filter(e => e.kind === "rules" && e.id === "rules-" + g.group).at(-1);
            const action = g.relaxes.length ? "granted" : previous && previous.action === "granted" ? "revoked" : null;
            if (action){
              if (!/^[a-f0-9]{40}$/.test(head)) throw {message:"Bestätigter Commit fehlt."};
              if (g.relaxes.length && !by) by = await psRulesActor(cfg,ledger);
              entries.push({kind:"rules",id:"rules-" + g.group,action,at:new Date().toISOString(),by:by || a.login,commit:head,note:`Stufe ${g.level}: ` + g.changes.map(c => `${c.top}.${c.key}→${c.value}`).join(", ")});
            }
          }
          if (!psEq(entries,ledger.entries || [])){ ledger.entries = entries; files["approvals.yml"] = window.jsyaml.dump(ledger,{lineWidth:-1}); orig["approvals.yml"] = old.text; }
        }
      }
      let text = cur.text; changes.forEach(c => { text = psSet(text,c.top,c.key,c.value); });
      visibility.forEach(v => { text = psVisibleSet(text,v.id,v.value); });
      const out = window.jsyaml.load(text) || {}, errors = [], schema = JSON.parse((await getFile("schemas/ghostwriter.schema.json",work,true)).text);
      for (const top of [...new Set(changes.map(c => c.top))]) if (out[top] !== undefined) psCheck(schema.properties[top],out[top],top,errors);
      if (errors.length) throw {message:PS_EXTRA[kind] + " nicht gespeichert: " + errors.join("; ")};
      for (const c of changes) if (!psEq((out[c.top] || {})[c.key],c.value)) throw {message:"Änderung ließ sich nicht sicher schreiben."};
      /* Gegenprüfung der Sichtbarkeit (#1766): die Datei muss genau dem erwarteten Stand entsprechen, sonst nichts schreiben. */
      if (kind === "website" && JSON.stringify(psCanon(out)) !== JSON.stringify(psCanon(psWebWant(cfg,changes,visibility))))
        throw {message:PS_EXTRA[kind] + ": die Sichtbarkeit ließ sich nicht sicher schreiben. Es wurde nichts gespeichert."};
      files["ghostwriter.yml"] = text; guard(); if (st.scope !== psScope()) throw {message:"Buch gewechselt."};
      const diff = changed(files,orig);
      if (!diff.length) S.msg = {kind:"info",html:"Keine Änderungen – nichts gespeichert."};
      else S.msg = savedMsg(`${PS_EXTRA[kind]} gespeichert.`,await commit(diff,`${PS_EXTRA[kind]} geändert`,{action:PS_EXTRA_ACTION[kind] || `project.${kind}.update`,expected_head_sha:head}));
      S.psExtra = null;
      if (keep) return psExtraOpen(part ? "ki" : kind, true);
      return show("project");
    });
  } catch (e){ S.msg = failMsg(e); const err = (opts && opts.err) || "psExtraError"; if (typeof $ === "function" && $(err)) $(err).textContent = errText(e); else return show("project"); }
  finally { if (st) st.saving = false; if (submit && submit.isConnected){ submit.disabled = false; submit.textContent = label || "Speichern"; } }
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "project.ai_disclosure.open": () => psExtraOpen("ai_disclosure"),
  "project.ai_disclosure.update": data => psExtraSave("ai_disclosure",data || {}),
  "project.rules.open": () => psExtraOpen("rules"),
  "project.rules.update": data => psExtraSave("rules",data || {}),
  "project.analysis.open": () => psExtraOpen("analysis"),
  "project.analysis.update": data => psExtraSave("analysis",data || {}),
  "project.providers.open": () => psExtraOpen("providers"),
  "project.providers.update": data => psExtraSave("providers",data || {})
});

const psPreviousRender = GW_PORTS.afterRender;
GW_PORTS.afterRender = function(name, root){
  if (psPreviousRender) psPreviousRender(name, root);
  if (name !== "projekteinstellungen" || !root) return;
  /* Die KI-Angabe steht im Reiter KI (#1920); die Schaltfläche des Widgets entfällt hier. */
  const disclosure = root.querySelector ? root.querySelector('[data-a="project.ai_disclosure.open"]') : null;
  if (disclosure) disclosure.remove();
  const bar = document.createElement("div"); bar.className = "set-tabs ps-tabs"; bar.setAttribute("role", "tablist"); bar.setAttribute("aria-label", "Bucheinstellungen");
  bar.innerHTML = psTabButtons("general");
  root.insertBefore(bar, root.firstChild);
  psBindTabs(root);
  const form = root.matches && root.matches("form") ? root : root.querySelector ? root.querySelector("form") : null;
  if (form){
    if (!form.id) form.id = "ps-panel-general";
    form.setAttribute("role", "tabpanel"); form.setAttribute("aria-labelledby", "ps-tab-general");
    form.addEventListener("input", () => { S.psGeneralDirty = true; });
  }
};

/* ---------- KI-Vorschlag für Beschreibung und Klappentext (#1578, Q399) ----------
   Neben „Beschreibung“ im Formular „Projektdaten bearbeiten“ steht ein kleines KI-Symbol. Ein Klick bietet
   „Beschreibung“, „Klappentext“ oder „Beide“; der Auftrag geht über den vorhandenen Anschluss (GW_PORTS.ai),
   das Ergebnis erscheint als Vorschlag mit bisher und neu. Geschrieben wird erst mit „Übernehmen“ – ein Klick,
   kein Automatismus. Ohne eingerichtete KI oder ohne Schreibrecht gibt es kein Symbol.
   Der Klappentext gehört nicht in ghostwriter.yml, sondern in den Abschnitt „## Klappentext“ von
   cover/rueckseite.md (wie die Ausgabeoptionen, psSection/psBackTexts). */
const PSK_ARTEN = [["beschreibung", "Beschreibung"], ["klappentext", "Klappentext"], ["beide", "Beide"]];
const PSK_TEXT = {description:"Beschreibung", description_short:"Kurzbeschreibung", blurb:"Klappentext"};
const PSK_ABFRAGEN = 90;
/* #1870: Der Buchkontext geht im Auftrag mit; er kommt aus dem, was das Formular ohnehin geladen hat. */
const PSK_KONTEXT_MAX = 12000;
let PSK_WARTE_MS = 4000;
const PSK = {offen:false, art:"", state:"", hinweis:"", vorschlag:null, id:"", timer:null, altDesc:"", altShort:"", altBlurb:""};
function pskFeld(id){
  try { const e = document.getElementById(id); return e && e.value != null ? String(e.value) : ""; } catch (e) { return ""; }
}
/* Welche Verbindung arbeitet (#1870): die erste eingeschaltete KI-Verbindung der Bibliothek; OpenHands nur,
   wenn es dafür eingerichtet ist. Die Sperre „ohne OpenHands-Schlüssel kein Vorschlag“ ist damit weg. */
function pskVerbindung(){
  const rows = (() => { try { return typeof kiAccessList === "function" ? kiAccessList().filter(r => r && r.enabled) : []; } catch (e) { return []; } })();
  const eigen = row => { try { return typeof budgetEigener === "function" ? budgetEigener(row) : String((row && row.type) || "") === "openai_compatible"; } catch (e) { return false; } };
  if (rows.length) return {rows, eigene:rows.some(eigen)};
  if (typeof ohKey === "function" && ohKey()) return {rows:[], eigene:false};
  return null;
}
/* Ohne KI-Verbindung, ohne Zustimmung der Bibliothek (nur bei fremden Diensten) oder ohne Schreibrecht
   gibt es keinen Vorschlag. */
function pskGrund(){
  const v = pskVerbindung();
  if (!v) return "Keine KI-Verbindung eingerichtet. Einstellungen › KI.";
  if (!v.eigene && typeof ohConsentOk === "function" && !ohConsentOk()) return "Die Zustimmung der Bibliothek zur Cloud-Übertragung fehlt (Bucheinstellungen › Cloud-Übertragung).";
  const why = typeof roleWhy === "function" ? roleWhy("project.update") : "";
  return why || "";
}
function pskFelder(art){
  if (art === "klappentext") return ["blurb"];
  if (art === "beide") return ["description", "description_short", "blurb"];
  return ["description", "description_short"];
}
function pskKurz(text, max){
  const t = String(text == null ? "" : text).replace(/\s+/g, " ").trim(), n = Number(max) || 240;
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
}
/* Der Buchkontext als Text: Profil, Gliederung mit Kurzbeschreibungen und Figuren. Kein Dateizugriff,
   damit auch ein Dienst ohne Lesezugriff aufs Repository arbeiten kann (#1870). */
function pskBuchinhalt(){
  const cfg = (S && S.cfg) || {}, pr = cfg.project || {}, b = (S && S.book) || {}, zeilen = [];
  const kopf = [pr.title || b.title, pr.author, pr.language ? "Sprache " + pr.language : "",
    pr.book_type ? "Art " + pr.book_type : "", pr.target_audience ? "Zielgruppe " + pr.target_audience : ""].filter(Boolean);
  if (kopf.length) zeilen.push("Buch: " + kopf.join(" · "));
  for (const feld of ["narrative_voice", "voice", "style", "style_notes", "tone"])
    if (typeof pr[feld] === "string" && pr[feld].trim()) zeilen.push("Profil " + feld + ": " + pskKurz(pr[feld], 400));
  if (typeof pr.description === "string" && pr.description.trim()) zeilen.push("Bisherige Beschreibung: " + pskKurz(pr.description, 800));
  const chs = typeof chapters === "function" ? chapters() : [];
  if (chs.length) zeilen.push("Gliederung:");
  chs.forEach((c, i) => {
    if (!c) return;
    zeilen.push(`${i + 1}. ${pskKurz(c.title || c.id, 160)}`);
    (c.sections || []).forEach((s, n) => {
      const kurz = pskKurz((s && (s.short_description || s.summary || s.goal)) || "", 200);
      zeilen.push(`   ${i + 1}.${n + 1} ${pskKurz((s && (s.title || s.id)) || "", 160)}${kurz ? " – " + kurz : ""}`);
    });
  });
  const figuren = (Array.isArray(cfg.characters) ? cfg.characters : []).filter(x => x && (x.id || x.name))
    .map(x => pskKurz(x.name || x.id, 80));
  if (figuren.length) zeilen.push("Figuren: " + figuren.join(", "));
  const text = zeilen.join("\n");
  return text.length > PSK_KONTEXT_MAX ? text.slice(0, PSK_KONTEXT_MAX).trimEnd() + "\n[gekürzt]" : text;
}
/* Der Auftragssatz nennt Umfang, Stilquelle, Grenzen und trägt den Buchinhalt mit; gespeichert wird nichts. */
function pskAuftrag(art){
  const b = S.book || {}, title = b.title || b.title_short || S.repo || "dieses Buch", felder = pskFelder(art);
  const was = art === "klappentext" ? "einen Klappentext für die Rückseite"
    : art === "beide" ? "eine Beschreibung, eine Kurzbeschreibung und einen Klappentext" : "eine Beschreibung und eine Kurzbeschreibung";
  return `Erstelle aus dem bisherigen Buchinhalt von „${title}“ ${was}. `
    + "Der Buchinhalt steht am Ende dieses Auftrags; lies keine Dateien und greife nicht auf das Repository zu. Stil und Erzählstimme folgen dem Buchprofil. "
    + "Keine Floskeln und keine KI-typischen Muster: keine zusammenfassenden Formeln, keine Dreierreihen von Adjektiven, keine Moral am Ende, kein Satz, der nur ankündigt, was später kommt. "
    + "Verrate nichts, was das Buch nicht freigibt (Wendungen, Auflösung, Ende). Beschreibung 3 bis 5 Sätze, Kurzbeschreibung ein Satz, Klappentext 80 bis 150 Wörter. "
    + `Speichere nichts und ändere keine Datei. Antworte am Ende mit genau einem \`\`\`json-Block mit den Schlüsseln ${felder.join(", ")}.`
    + "\n\n--- Buchinhalt ---\n" + pskBuchinhalt();
}
/* Antwort auf die Felder zurückführen: JSON-Block (auch ohne schließende Marke), sonst nichts. */
function pskParse(text){
  const t = String(text == null ? "" : text), m = /```json\s*([\s\S]*?)```/i.exec(t) || /```json\s*([\s\S]*)$/i.exec(t);
  if (!m) return {ok:false, grund:"Die Antwort enthielt keinen lesbaren Vorschlag (JSON-Block fehlt)."};
  try {
    const o = JSON.parse(String(m[1]).trim()), felder = {};
    for (const k of Object.keys(PSK_TEXT)) if (typeof o[k] === "string" && o[k].trim()) felder[k] = o[k].trim();
    if (!Object.keys(felder).length) return {ok:false, grund:"Der Vorschlag war leer."};
    return {ok:true, felder};
  } catch (e) { return {ok:false, grund:"Der Vorschlag ließ sich nicht lesen: " + ((e && e.message) || e)}; }
}
function pskVorschlagHtml(){
  const v = PSK.vorschlag, rows = Object.keys(v).map(k => {
    const alt = k === "blurb" ? PSK.altBlurb : k === "description" ? PSK.altDesc : PSK.altShort;
    return `<div style="margin:6px 0"><b>${esc(PSK_TEXT[k])}</b>`
      + `<p class="dim" style="margin:2px 0">bisher: ${alt ? esc(alt) : "noch nicht gefüllt"}</p>`
      + `<p style="margin:2px 0">${esc(v[k])}</p></div>`;
  }).join("");
  return `<div style="flex:1;min-width:240px"><b>Vorschlag aus dem Buchinhalt</b>${rows}`
    + `<div class="row" style="gap:8px;margin-top:6px"><button type="button" class="btn pri" data-psk="take">Übernehmen</button> <button type="button" class="btn" data-psk="drop">Verwerfen</button> <span class="dim">Gespeichert wird erst mit „Übernehmen“.</span></div></div>`;
}
function pskHtml(){
  if (pskGrund() && !PSK.vorschlag) return "";
  const icon = `<button type="button" class="btn" data-psk="start" title="Beschreibung aus dem Buchinhalt erstellen (KI)" aria-label="Beschreibung aus dem Buchinhalt erstellen (KI)" style="padding:2px 6px;line-height:1"><i class="ti ti-sparkles" aria-hidden="true"></i></button>`;
  let inhalt = "";
  if (PSK.vorschlag) inhalt = pskVorschlagHtml();
  else if (PSK.state === "laeuft") inhalt = `<p class="dim" role="status" style="margin:0">${esc(PSK.hinweis)}</p>`;
  else if (PSK.offen) inhalt = `<span class="dim">Was soll entstehen?</span> `
    + PSK_ARTEN.map(([id, label]) => `<button type="button" class="btn" data-psk="art" data-art="${id}">${esc(label)}</button>`).join(" ")
    + ` <button type="button" class="btn" data-psk="drop">Abbrechen</button>`;
  else if (PSK.hinweis) inhalt = `<p class="dim" role="status" style="margin:0">${esc(PSK.hinweis)}</p>`;
  return `<div id="psk-box" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:0 0 6px">${icon}${inhalt}</div>`;
}
function pskNeu(){
  try { const box = document.getElementById("psk-box"); if (box) box.innerHTML = pskHtml(); } catch (e) {}
}
/* Ein Lauf: Auftrag starten und den Vorschlag abholen. Der Anschluss entscheidet, wie das geht (#1390). */
async function pskStart(art){
  const grund = pskGrund(); if (grund) return {ok:false, grund};
  PSK.art = art; PSK.offen = false; PSK.vorschlag = null; PSK.state = "laeuft"; PSK.hinweis = "Der Auftrag läuft …";
  PSK.altDesc = pskFeld("gw-desc"); PSK.altShort = pskFeld("gw-dshort");
  const back = await getFile("cover/rueckseite.md", S.readRef, true).then(f => f, () => null);
  PSK.altBlurb = psBackTexts(back ? back.text : "")[0];
  pskNeu();
  try { PSK.id = String((await GW_PORTS.ai.start(pskAuftrag(art), {inputs:{kind:"beschreibung", art}})) || ""); }
  catch (e) { PSK.state = ""; PSK.hinweis = "Der Auftrag ist nicht angekommen: " + ((e && e.message) || e); pskNeu(); return {ok:false}; }
  if (!PSK.id){ PSK.state = ""; PSK.hinweis = "Der Anschluss hat keine Kennung geliefert; einen Vorschlag kann die App so nicht abholen. Nutze den Chat mit GhostWriter."; pskNeu(); return {ok:false}; }
  return pskWarte(1);
}
async function pskWarte(n){
  const st = await GW_PORTS.ai.status(PSK.id).then(x => x, e => ({state:"err", text:String((e && e.message) || e)}));
  if (st.state === "running" || st.state === "queued"){
    PSK.hinweis = (st.text || "Der Lauf läuft") + " – das Formular bleibt offen.";
    pskNeu();
    if (n >= PSK_ABFRAGEN){ PSK.state = ""; PSK.hinweis = "Der Lauf dauert länger als erwartet. Öffne das Formular neu und sieh im Chat nach; übernommen wurde nichts."; pskNeu(); return {ok:false}; }
    return new Promise(res => { PSK.timer = setTimeout(async () => { res(await pskWarte(n + 1)); }, PSK_WARTE_MS); });
  }
  PSK.state = "";
  if (st.state === "err" || st.state === "gone" || st.state === "canceled"){
    PSK.hinweis = "Der Lauf ist nicht durchgelaufen: " + (st.text || "ohne Meldung") + ". Übernommen wurde nichts."; pskNeu(); return {ok:false};
  }
  const res = await GW_PORTS.ai.result(PSK.id).then(x => x, () => null), p = pskParse(res && res.text);
  if (!p.ok){ PSK.hinweis = p.grund + " Übernommen wurde nichts."; pskNeu(); return {ok:false}; }
  PSK.vorschlag = p.felder; PSK.hinweis = ""; pskNeu(); return {ok:true, felder:p.felder};
}
/* Wurde im Formular etwas geändert, seit der Vorschlag angefordert wurde? Dann wird nichts überschrieben. */
function pskGeaendert(){ return pskFeld("gw-desc") !== PSK.altDesc || pskFeld("gw-dshort") !== PSK.altShort; }
/* Übernehmen schreibt Beschreibung und Kurzbeschreibung in ghostwriter.yml und den Klappentext in
   cover/rueckseite.md – nur die betroffenen Felder, auf dem Arbeits-Branch, als Änderungspaket. */
async function pskUebernehmen(){
  const v = PSK.vorschlag;
  if (!v) return {ok:false, grund:"Es liegt kein Vorschlag vor."};
  if (PSK.state === "laeuft") return {ok:false, grund:"Der Lauf ist noch nicht beendet."};
  if (pskGeaendert()) return {ok:false, grund:"Das Formular hat ungespeicherte Änderungen. Bitte erst speichern oder das Formular neu öffnen; übernommen wurde nichts."};
  busy("Wird übernommen …");
  try {
    const work = await prepareWork(), cur = await getFile("ghostwriter.yml", work, true);
    let gy = cur.text;
    if (v.description !== undefined) gy = projectSet(gy, "description", yq(v.description));
    if (v.description_short !== undefined) gy = projectSet(gy, "description_short", yq(v.description_short));
    const files = {"ghostwriter.yml":gy}, orig = {"ghostwriter.yml":cur.text};
    if (v.blurb !== undefined){
      const old = await getFile("cover/rueckseite.md", work, true).then(f => f, () => null);
      files["cover/rueckseite.md"] = psSection(old ? old.text : PS_BACK_TEMPLATE, "Klappentext", "Klappentext", v.blurb);
      orig["cover/rueckseite.md"] = old ? old.text : null;
    }
    const r = await commit(changed(files, orig), "Beschreibung und Klappentext aus dem Buchinhalt übernommen", {action:"project.update"});
    S.msg = savedMsg("Vorschlag übernommen.", r);
    PSK.vorschlag = null; PSK.art = ""; PSK.hinweis = ""; S.from = null;
    return {ok:true, r};
  } catch (e) { S.msg = failMsg(e); return {ok:false, grund:errText(e)}; }
}
function pskVerwerfen(){
  if (PSK.state === "laeuft") return {ok:false, grund:"Der Lauf läuft noch."};
  PSK.vorschlag = null; PSK.art = ""; PSK.offen = false; PSK.hinweis = "Verworfen: nichts wurde gespeichert."; return {ok:true};
}
/* Einbau: nur im Formular „Projektdaten bearbeiten“, direkt hinter der Bezeichnung „Beschreibung“. */
function pskEinbau(name, root){
  if (name !== "projektdaten-bearbeiten" || !root || typeof root.querySelector !== "function") return false;
  if (pskGrund()) return false;
  const lab = root.querySelector('label[for="gw-desc"]'); if (!lab) return false;
  if (root.querySelector("#psk-box")) return false;
  if (typeof lab.insertAdjacentHTML !== "function") return false;
  lab.insertAdjacentHTML("afterend", pskHtml()); return true;
}
const pskPreviousRender = GW_PORTS.afterRender;
GW_PORTS.afterRender = function(name, root){
  if (pskPreviousRender) pskPreviousRender(name, root);
  pskEinbau(name, root);
};
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("click", async ev => {
  const b = ev.target && ev.target.closest ? ev.target.closest("[data-psk]") : null; if (!b) return; ev.preventDefault();
  const k = b.dataset.psk;
  if (k === "start"){ PSK.offen = true; PSK.hinweis = ""; return pskNeu(); }
  if (k === "art"){ await pskStart(b.dataset.art); return pskNeu(); }
  if (k === "drop"){ pskVerwerfen(); return pskNeu(); }
  if (k === "take"){ const r = await pskUebernehmen(); if (r.ok) return show("project"); PSK.hinweis = r.grund || ""; return pskNeu(); }
});
