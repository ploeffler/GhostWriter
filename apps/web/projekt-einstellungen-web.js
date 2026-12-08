/* ---------- Bucheinstellungen und Ausgabeoptionen (#1059, #951 Gruppe 1b: project.settings.open/update, project.output.open/update) ----------
   Die Formulare sind die Widgets „projekteinstellungen“ und „ausgabeoptionen“ (ghostwriter-ui). Die Werte kommen aus ghostwriter.yml des Buchs (templates/ui/BEFUELLUNG.md, Aktionstabelle;
   Vorbild für die Daten: scripts/render_view.py project_settings_view und output_view). Gespeichert wird ein Commit auf den Arbeits-Branch (Änderungspaket) wie bei den übrigen
   Änderungen der App: nur die Felder, die sich gegenüber dem Buch wirklich ändern, und nur dort im Text, wo sie stehen (Kommentare und Reihenfolge der Datei bleiben). Stand der Datei,
   auf dem das Formular beruht, wird mitgemerkt: wurde ghostwriter.yml inzwischen geändert, wird nichts überschrieben. Vor dem Schreiben prüft die App das Ergebnis gegen
   schemas/ghostwriter.schema.json des Buchs (Aufzählungen, Bereiche, Muster, unbekannte Felder) und mit den Regeln aus scripts/validate_project.py (ISBN-Prüfziffer, Rückenbreite). */
const PS_DEFAULT = {page_size:"a5", font:"serif", font_size:11, title_page:true, imprint:true, toc:true, toc_depth:1, heading_font:"same", margins:"standard", line_spacing:1.1, paragraph:"indent",
  hyphenation:true, chapter_start:"any", running_heads:"sections", page_numbers:"header", initials:false, formats:["pdf", "docx", "epub"], glossary_marks:"arrow", title_style:"classic", proof_mark:"line", pdf_cover:"proof"};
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
  const cfg = await psLoad(), ts = Object.assign({}, PS_DEFAULT, cfg.typesetting || {}), lim = cfg.limits || {};
  return Object.assign(base(), {FACT_CHECK_DEFAULT:(cfg.workflow || {}).fact_checking_default || "optional", PAGE_SIZE:ts.page_size, FONT:ts.font, FONT_SIZE:String(ts.font_size),
    TITLE_PAGE:psBool(ts.title_page), IMPRINT:psBool(ts.imprint), TOC:psBool(ts.toc), TOC_DEPTH:String(ts.toc_depth), UPDATES_AUTO:psBool((cfg.updates || {}).auto !== false),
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
  if (typeof v === "string" && sc.pattern && !new RegExp(sc.pattern).test(v)) out.push(`${path}: „${v}“ hat nicht das erwartete Format`);
  if (typeof v === "number"){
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
    for (const k of Object.keys(v)){ if (sc.properties && sc.properties[k]) psCheck(sc.properties[k], v[k], `${path}.${k}`, out); else if (sc.additionalProperties === false) out.push(`${path}: unbekanntes Feld „${k}“`); }
  }
}
async function psValidate(cfg, work, touched){
  const out = [];
  let schema = null; try { schema = JSON.parse((await getFile("schemas/ghostwriter.schema.json", work, true)).text); } catch (e) {}
  if (schema && schema.properties){
    for (const top of ["typesetting", "publication", "print", "cover", "updates", "changes", "limits"]) if (cfg[top] !== undefined) psCheck(schema.properties[top], cfg[top], top, out);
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
  const label = kind === "settings" ? "Projekteinstellungen" : "Ausgabeoptionen", action = `project.${kind === "settings" ? "settings" : "output"}.update`;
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
  "project.settings.open": () => psOpen("projekteinstellungen", psSettingsData, "Projekteinstellungen"),
  "project.settings.update": data => psSave("settings", data),
  "project.output.open": () => psOpen("ausgabeoptionen", psOutputData, "Ausgabeoptionen"),
  "project.output.update": data => psSave("output", data)
});
