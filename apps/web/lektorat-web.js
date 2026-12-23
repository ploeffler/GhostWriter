/* ---------- Lektorat-Fundstellen und Faktencheck (#1161, Q243) ----------
   Liest den neuesten Sprachlauf analysis/language/run-NNN.json als strukturierte Liste. Jede Fundstelle lässt sich
   einzeln übernehmen (als Hinweis in story/hints.yml) oder verwerfen; der Manuskripttext bleibt unverändert.
   Widersprüche stehen getrennt. Der Faktencheck ist eine eigene Zeile und startet nur mit einem Anbieter mit Websuche;
   ohne einen solchen bleibt der Weg über die Warteschlange. */
const LEK = {run:"", items:[], decisions:{}, msg:"", loadedFor:"", continuity:[]};
const LEK_KIND = {ai_pattern:"KI-typisches Muster", long_sentence:"Langer Satz", repetition:"Wortwiederholung", same_start:"Gleiche Satzanfänge",
  filler:"Füllwörter", spelling:"Rechtschreibung", grammar:"Grammatik", punctuation:"Zeichensetzung", typography:"Typografie"};

function lektoratParseRun(data){
  data = data || {};
  return {run:String(data.run || ""), items:Array.isArray(data.items) ? data.items.filter(x => x && x.where && x.text) : [],
    continuity:Array.isArray(data.continuity) ? data.continuity : []};
}
function lektoratDiff(item){
  return {alt:String((item && item.quote) || ""), neu:String((item && item.text) || "")};
}
function lektoratHintsAdd(have, item, section){
  const hints = ((have && have.hints) || []).filter(h => !(h.source === "language" && h.section === section));
  const next = Math.max(0, ...hints.map(h => Number(String(h.id || "").slice(3)) || 0)) + 1;
  hints.push({id:`hi-${String(next).padStart(3, "0")}`, section, source:"language", kind:item.kind || "ai_pattern", text:item.text, quote:item.quote || ""});
  return {hints};
}
function lektoratMarkApplied(have, run){
  return {runs:Array.from(new Set(((have && have.runs) || []).concat(run ? [run] : []))).sort()};
}
function lektoratSectionId(where){
  const chs = chapters();
  for (let ci = 0; ci < chs.length; ci++) for (let si = 0; si < ((chs[ci].sections) || []).length; si++)
    if (`${ci + 1}.${si + 1}` === String(where)) return chs[ci].sections[si].id;
  const hit = allSecs().find(v => v.s.title === where || v.s.id === where);
  return hit ? hit.s.id : "";
}
async function lektoratLoad(force){
  const key = [S.owner, S.repo, S.readRef, S.book && S.book.branch].join("|");
  if (!force && LEK.loadedFor === key) return;
  LEK.loadedFor = key; LEK.run = ""; LEK.items = []; LEK.continuity = []; LEK.decisions = {};
  const files = (await listDir("analysis/language", S.readRef)).filter(e => /^run-\d+\.json$/.test(e.name)).sort((a, b) => b.name.localeCompare(a.name));
  if (!files.length) return;
  try {
    const text = (await getFile(`analysis/language/${files[0].name}`, S.readRef, true)).text;
    const parsed = lektoratParseRun(JSON.parse(text));
    LEK.run = parsed.run || files[0].name.replace(/\.json$/, ""); LEK.items = parsed.items;
  } catch (e) { LEK.msg = "Der Sprachlauf ist nicht lesbar: " + (typeof errText === "function" ? errText(e) : String(e)); }
  try {
    const cf = (await listDir("analysis/continuity", S.readRef)).filter(e => /^run-\d+\.json$/.test(e.name)).sort((a, b) => b.name.localeCompare(a.name));
    if (cf.length) LEK.continuity = lektoratParseRun(JSON.parse((await getFile(`analysis/continuity/${cf[0].name}`, S.readRef, true)).text)).items;
  } catch (e) {}
}
function lektoratRow(item, i){
  const d = lektoratDiff(item), decision = LEK.decisions[i] || "";
  return `<tr data-lek-row="${i}"><td data-label="Stelle"><b>${esc(item.where || "")}</b><div class="dim">${esc(LEK_KIND[item.kind] || item.kind || "")}</div></td>
    <td data-label="Befund">${esc(item.text || "")}<div class="dim">${esc(d.alt ? "ALT: „" + d.alt + "“" : "")}</div><div class="dim">${esc(d.neu ? "NEU: " + d.neu : "")}</div></td>
    <td data-label="Entscheidung">${decision === "applied" ? '<span class="res passed">übernommen</span>' : decision === "discarded" ? '<span class="dim">verworfen</span>' : `<button class="btn" data-lek="apply" data-i="${i}">Übernehmen</button> <button class="btn" data-lek="discard" data-i="${i}">Verwerfen</button>`}</td></tr>`;
}
/* Faktencheck (#1871 Teil B): Die App ruft selbst keine Websuche auf; ein Faktencheck ohne Quellen wäre geraten.
   Er läuft deshalb über die Recherche des Buchs (GitHub) und nennt die Grenze. */
async function lektoratFactRow(){
  const opts = (typeof kiSectionOptions === "function" ? kiSectionOptions() : []).map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`).join("");
  return `<section class="card"><b>Faktencheck</b>
    <p class="dim" style="margin:6px 0">Eigene Zeile, getrennt von den sprachlichen Hinweisen. Quellen und Widersprüche werden im Ergebnis ausgewiesen.</p>
    <table class="kv"><tr><td><b>Faktencheck</b><div class="dim">Recherche des Buchs (GitHub), mit Quellen</div></td><td><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><select id="lek-fact-section" class="in" style="max-width:360px">${opts}</select><button class="btn pri" data-lek="fact" title="Startet die Recherche des Buchs über GitHub; Quellen und Widersprüche kommen ins Änderungspaket.">Faktencheck starten</button></div></td></tr></table>
    <p class="dim" style="margin:6px 0">Die App selbst ruft keine Websuche auf; ein Faktencheck ohne Quellen wäre geraten. Deshalb bleibt dieser Weg bei der Recherche des Buchs.</p></section>`;
}
async function lektoratPanel(){
  if (!S.book) return '<section class="card"><p class="dim">Zuerst ein Buch öffnen.</p></section>';
  await lektoratLoad();
  const rows = LEK.items.length ? LEK.items.map(lektoratRow).join("") : '<tr><td colspan="3" class="dim">Kein Sprachlauf gefunden. Starte unter „Analyse“ die Art „Sprache“.</td></tr>';
  const cont = LEK.continuity.length ? LEK.continuity.map(it => `<div style="margin:6px 0"><b>${esc(it.where || "")}</b> ${esc(it.text || "")}${(it.facts || []).length ? `<div class="dim">${it.facts.map(f => esc([f.about, f.fact, f.where, f.quote].filter(Boolean).join(" · "))).join("<br>")}</div>` : ""}</div>`).join("") : '<p class="dim">Keine Widersprüche im neuesten Lauf.</p>';
  return `<section class="card"><b>Lektorat-Fundstellen</b><p class="dim" style="margin:6px 0">Strukturierte Liste aus <code>analysis/language/${esc(LEK.run || "run-NNN")}.json</code>. Übernehmen legt nur einen Hinweis in <code>story/hints.yml</code> ab; der Text bleibt unverändert.</p>
    ${LEK.msg ? `<div class="note info" role="status">${esc(LEK.msg)}</div>` : ""}
    <div class="chk-wrap"><table class="kv"><thead><tr><th>Stelle</th><th>Befund</th><th>Entscheidung</th></tr></thead><tbody>${rows}</tbody></table></div></section>
    <section class="card"><b>Widersprüche (getrennt)</b>${cont}</section>${await lektoratFactRow()}`;
}
async function lektoratApply(i){
  const it = LEK.items[i]; if (!it) throw {message:"Fundstelle nicht gefunden."};
  const section = lektoratSectionId(it.where); if (!section) throw {message:"Abschnitt zur Fundstelle nicht gefunden."};
  const work = await prepareWork(), path = "story/hints.yml";
  const cur = await getFile(path, work, true).catch(() => null), have = (cur && window.jsyaml.load(cur.text || "")) || {};
  const next = lektoratHintsAdd(have, it, section), text = window.jsyaml.dump(next, {lineWidth:-1, noRefs:true});
  const apPath = "analysis/language/applied.yml", apCur = await getFile(apPath, work, true).catch(() => null), apHave = (apCur && window.jsyaml.load(apCur.text || "")) || {};
  const apText = window.jsyaml.dump(lektoratMarkApplied(apHave, LEK.run), {lineWidth:-1, noRefs:true});
  const r = await commit([{path, content:text}, {path:apPath, content:apText}], `Lektorat-Hinweis ${it.where} übernommen`, {action:"analysis.apply"});
  LEK.decisions[i] = "applied"; LEK.msg = "Hinweis übernommen; der Manuskripttext ist unverändert.";
  S.msg = savedMsg("Lektorat-Hinweis übernommen.", r);
  return r;
}
async function lektoratFactStart(){
  const section = (($("lek-fact-section") || {}).value || "").trim(); if (!section) throw {message:"Bitte einen Abschnitt wählen."};
  await GW_PORTS.git.dispatch(KI_RESEARCH_WORKFLOW, S.book.branch, {section, question:"Faktencheck: Prüfe die belegbaren Aussagen dieses Abschnitts, nenne Quellen und trenne belegte Fakten von Widersprüchen und Unsicherheiten. Erfinde keine Quellen."});
  LEK.msg = "Faktencheck gestartet. Das Ergebnis mit Quellen kommt ins Änderungspaket.";
  return kiView();
}
/* ---------- Prüfungen direkt (#1871, Q541 Teil A, Q542 Teil B) ----------
   Struktur, Schlusskorrektur, Sprachlektorat, Gedächtnis und Qualität laufen über „Gleich jetzt“. Ergebnis ist ein
   Prüfbericht in editorial/ samt Eintrag in editorial/checks.yml und, soweit die Antwort Befunde nennt, eine
   Befunddatei für die Hinweisdurchsicht. Dazu kommen die Widersprüche je Abschnitt und Kapitel (Teil B); sie laufen
   als Prüfart analysis:continuity und sagen ihre Grenze: das ganze Buch deckt nur die Analyse über die Action ab.
   Der Manuskripttext bleibt unverändert; ein Bericht ist keine Freigabe.

   Der direkte Weg ruft nur Verbindungen mit eigenem Aufruf (lokaler Server, Anthropic, OpenAI, Google). OpenHands
   arbeitet als Agent im Repository und gibt sein Ergebnis nicht an das Formular zurück (#1870); solange es dafür
   keinen beschlossenen Weg gibt, bleibt es bei der Aktion bzw. beim Klartext. Der Knopf nennt vor dem Start die
   Quelle. Ganze Buch-Läufe folgen in #1160. */
const PRUEF_KI = {
  struktur: {kind:"structure", label:"Strukturlektorat", art:"aufbau", kiArt:"struktur",
    regeln:"Du bist Lektor für Struktur. Prüfe Leseversprechen, Kausalität, Motivation, Figurenentwicklung, Chronologie, Wissensstände, Tempo, Übergänge und Informationsverteilung. Satzpolitur zurückstellen, wenn Passagen strukturell geändert werden müssten. Keine neue Handlung oder Strukturentscheidung erfinden."},
  schluss: {kind:"proofreading", label:"Schlusskorrektur", art:"sprache", kiArt:"korrektur",
    regeln:"Du bist Korrektor. Prüfe Rechtschreibung, Grammatik, Zeichensetzung, fehlende oder doppelte Wörter, Namen, Zahlen, Schreibweisen, Verweise, Überschriften und Absatzmarkierungen. Nenne jede Stelle auffindbar. Größere Struktur- oder Stimmprobleme nur melden, nicht still überarbeiten."},
  gedaechtnis: {kind:"story_memory", label:"Buchgedächtnis", art:"kontinuitaet", kiArt:"gedaechtnis",
    regeln:"Du prüfst die Kontinuität. Prüfe den mitgeschickten Text auf Widersprüche bei Figuren, Orten, Zeiten, Gegenständen, Fakten und Wissensständen. Grundlage ist nur dieser Text; Widersprüche zu nicht mitgeschickten Teilen kannst du nicht feststellen und behauptest du nicht. Unbelegtes als Frage kennzeichnen, nichts erfinden."},
  qualitaet: {kind:"quality_correction", label:"Qualitätsprüfung", art:"buchweit", kiArt:"qualitaet",
    regeln:"Du prüfst die redaktionelle Qualität. Bewerte die fünf Kriterien Erzählstimme, Kontinuität/Buchgedächtnis, Figurenwissen, Tempo/Spannung und Sprache je mit Belegstelle auf der Skala 4 erfüllt, 3 trägt, 2 schwach, 1 verfehlt. Alle mindestens 3: bestanden (alle 4) oder bestanden mit Hinweisen (mindestens eine 3). Ein Kriterium unter 3: nicht bestanden. Blockierende Befunde bleiben blockierend."},
  sprache: {kind:"language", label:"Sprachlektorat", art:"sprache", kiArt:"sprache",
    regeln:"Du bist Lektor für Sprache. Prüfe Wortwahl, Satzbau, Rhythmus, Wiederholungen, Füllwörter, gleiche Satzanfänge, Zeitform, Erzählhaltung und Ton; dazu Rechtschreibung, Grammatik und Zeichensetzung. Melde, was die Stimme trägt, und schlage keine neue Handlung und keine Struktur vor. Größere Struktur- oder Stimmprobleme nur melden, nicht still überarbeiten. Die überarbeitete Fassung bleibt der Weg über die KI-Aktion Lektorat."},
  widersprueche: {kind:"analysis:continuity", label:"Widersprüche", art:"kontinuitaet", kiArt:"widersprueche",
    grenze:"Nur der genannte Bereich geprüft; Widersprüche über das ganze Buch zeigt die Analyse Widersprüche über die Action.",
    regeln:"Du prüfst die Widersprüche. Vergleiche nur den mitgeschickten Text mit sich selbst: Figuren, Orte, Zeiten, Gegenstände, Zahlen, Fakten und Wissensstände. Widersprüche zwischen nicht mitgeschickten Teilen kannst du nicht feststellen und behauptest du nicht; nenne diese Grenze im Bericht. Jeder Befund nennt beide Stellen."}
};
const PRUEF_FORMAT = `Antworte auf Deutsch und NUR in diesem Format:
<<<BERICHT
<Markdown-Bericht: Buch und Umfang, geprüfte Textfassung, Befunde mit Fundstelle und Schweregrad, offene Punkte, Gesamteinschätzung>
BERICHT>>>
<<<BEFUNDE
[{"abschnitt":"<Nummer wie 1.2 aus der Abschnittsliste>","schweregrad":"gering|mittel|wesentlich|blockierend","art":"rechtschreibung|zeichensetzung|grammatik|wiederholung|satzbau|sprache|fakt|kontinuitaet|ton|aufbau|buchweit","befund":"<was offen ist>","richtung":"<mögliche Änderungsrichtung>"}]
BEFUNDE>>>
<<<ERGEBNIS
passed | passed_with_notes | failed | incomplete
ERGEBNIS>>>
Ändere nichts am Text. Erfinde keine Stellen, Zitate, Zahlen oder Quellen. Ist nichts offen, schreibe in BEFUNDE [].`;
const PRUEF_ARTEN = ["rechtschreibung", "zeichensetzung", "grammatik", "wiederholung", "satzbau", "sprache", "fakt", "kontinuitaet", "ton", "aufbau", "buchweit"];
const PRUEF_SCHWERE = ["gering", "mittel", "wesentlich", "blockierend"];
const PRUEF_RESULT_MAP = {"passed":"passed", "bestanden":"passed", "passed with notes":"passed_with_notes",
  "bestanden mit hinweisen":"passed_with_notes", "failed":"failed", "nicht bestanden":"failed",
  "incomplete":"incomplete", "unvollständig":"incomplete", "unvollstaendig":"incomplete",
  "nicht vollständig prüfbar":"incomplete", "nicht vollstaendig pruefbar":"incomplete",
  "unknown":"unknown", "unbekannt":"unknown"};
const PRUEF_RESULT_TEXT = {passed:"bestanden", passed_with_notes:"bestanden mit Hinweisen", failed:"nicht bestanden", incomplete:"unvollständig", unknown:"Ergebnis unbekannt"};
const PRUEF_HEAD = "# Prüfprotokoll (#331): gelaufene Prüfungen mit Umfang, Fassung und Ergebnis.\n# Ein Eintrag ist keine Freigabe. Pflege: python3 scripts/checks.py record …\n";
const PRUEF_RE = {bericht:/<<<BERICHT\n?([\s\S]*?)BERICHT>>>/, befund:/<<<BEFUNDE\n?([\s\S]*?)BEFUNDE>>>/, ergebnis:/<<<ERGEBNIS\n?([\s\S]*?)ERGEBNIS>>>/};
function pruefErgebnis(raw){
  const k = String(raw || "").toLowerCase().replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim();
  return PRUEF_RESULT_MAP[k] || "unknown";
}
function pruefParse(text){
  const body = String(text || ""), pick = re => { const m = re.exec(body); return m ? m[1].trim() : ""; };
  const raw = pick(PRUEF_RE.befund);
  let befunde = null;
  if (raw){ try { const d = JSON.parse(raw); if (Array.isArray(d)) befunde = d; } catch (e) {} }
  return {bericht:pick(PRUEF_RE.bericht) || body.trim(), ergebnis:pruefErgebnis(pick(PRUEF_RE.ergebnis)), befunde};
}
function pruefZiel(scope){
  const t = typeof kiScopeTarget === "function" ? kiScopeTarget(scope) : null;
  return t && (t.kind === "section" || t.kind === "chapter") ? t : null;
}
function pruefKiQuelle(){ return typeof kiQuelle === "function" ? kiQuelle() : {kind:"none", why:"Keine KI-Quelle."}; }
/* Nur Verbindungen mit eigenem Aufruf liefern eine Antwort ins Formular. OpenHands arbeitet als Agent im
   Repository (#1870); es wird hier nicht als Prüfdienst angeboten, sondern im Klartext genannt. */
function pruefDirekt(q){ return !!q && (q.kind === "proxy" || (q.kind === "key" && q.provider !== "openhands")); }
function pruefKiReady(art, scope){
  if (!PRUEF_KI[art] || !pruefZiel(scope)) return false;
  return pruefDirekt(pruefKiQuelle());
}
function pruefKiWhy(art, scope){
  if (!PRUEF_KI[art]) return "Diesen Auftrag gibt es hier nicht.";
  if (!pruefZiel(scope)) return "Prüfungen gibt es je Abschnitt und je Kapitel, nicht für das ganze Buch.";
  const q = pruefKiQuelle();
  if (q.kind === "key" && q.provider === "openhands")
    return "OpenHands arbeitet im Repository und gibt sein Ergebnis nicht an das Formular zurück. Wähle für diese Prüfung eine Verbindung mit eigenem Aufruf oder starte die Prüfung über den Chat mit GhostWriter.";
  if (q.kind === "webgpu") return "Prüfberichte brauchen einen lokalen Server oder einen Schlüssel; das Modell im Browser ist dafür zu klein.";
  return q.why || "Keine KI-Quelle.";
}
function pruefQuelleLabel(){ return pruefKiQuelle().label || "die App-KI"; }
async function pruefText(scope, ref){
  const t = pruefZiel(scope); if (!t) throw {message:"Bereich nicht gefunden."};
  const teile = [], ids = [], texte = {}; let commit = "";
  if (t.kind === "chapter"){
    const ci = chapters().indexOf(t.chapter);
    for (const [si, s] of (t.chapter.sections || []).entries()){
      const f = await getFile(s.path, ref, true), ms = msOf(f.text);
      commit = commit || String(f.commit || "");
      const nr = `${ci + 1}.${si + 1}`;
      ids.push({id:s.id, nr}); texte[s.id] = ms;
      if (ms.trim()) teile.push(`## ${nr} ${s.title}\n\n${ms}`);
    }
  } else {
    const ci = chapters().indexOf(t.chapter), si = (t.chapter.sections || []).indexOf(t.section), nr = `${ci + 1}.${si + 1}`;
    const f = await getFile(t.section.path, ref, true), ms = msOf(f.text);
    commit = String(f.commit || "");
    ids.push({id:t.section.id, nr}); texte[t.section.id] = ms;
    if (ms.trim()) teile.push(`## ${nr} ${t.section.title}\n\n${ms}`);
  }
  return {text:teile.join("\n\n"), ids, texte, commit, label:t.label};
}
function pruefAuftrag(meta, t){
  return `BEREICH: ${t.label}\nAUFGABE: ${meta.label}. ${meta.regeln}\n\nABSCHNITTE (Nummer = Kennung für Befunde)\n${t.ids.map(x => `${x.nr} = ${x.id}`).join("\n")}\n\nTEXT\n${t.text}`;
}
function pruefAbschnitt(w, t){
  const v = String(w == null ? "" : w).trim(); if (!v) return "";
  const sid = typeof lektoratSectionId === "function" ? lektoratSectionId(v) : "";
  if (sid) return sid;
  if (t.ids.some(x => x.id === v)) return v;
  return t.ids.length === 1 ? t.ids[0].id : "";
}
function pruefBefunde(list, t, meta){
  const out = [];
  (list || []).forEach(b => {
    if (!b || typeof b !== "object") return;
    const befund = String(b.befund || "").trim(), abschnitt = pruefAbschnitt(b.abschnitt, t);
    if (!befund || !abschnitt) return;
    out.push({abschnitt, schweregrad:PRUEF_SCHWERE.includes(String(b.schweregrad || "")) ? String(b.schweregrad) : "mittel",
      art:PRUEF_ARTEN.includes(String(b.art || "")) ? String(b.art) : meta.art, befund, richtung:String(b.richtung || "").trim()});
  });
  return out;
}
function pruefBefundYml(bericht, befunde){
  return window.jsyaml.dump({bericht, befunde:befunde.map((b, i) => {
    const e = {id:`b-${String(i + 1).padStart(3, "0")}`, abschnitt:b.abschnitt, schweregrad:b.schweregrad, art:b.art, befund:b.befund};
    if (b.richtung) e.richtung = b.richtung;
    e.status = "offen";
    return e;
  })}, {lineWidth:-1, noRefs:true});
}
function pruefJetzt(){
  const d = new Date(), p = n => String(n).padStart(2, "0");
  return {date:`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time:`${p(d.getHours())}:${p(d.getMinutes())}`};
}
async function pruefPfad(meta, scope, endung, work){
  const basis = `editorial/pruefung-${meta.kiArt}-${slug(scope)}-${pruefJetzt().date}`;
  const da = new Set((await listDir("editorial", work)).map(e => e.name));
  let pfad = basis + endung, n = 2;
  while (da.has(pfad.replace(/^editorial\//, ""))) pfad = `${basis}-${n++}${endung}`;
  return pfad;
}
async function pruefEintrag(entries, meta, scope, p, bericht, t){
  const nums = entries.map(e => (/^pr-(\d+)$/.exec(String((e && e.id) || "")) || [])[1]).filter(Boolean).map(Number);
  const jetzt = pruefJetzt(), eintrag = {id:`pr-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, "0")}`,
    kind:meta.kind, scope:[scope], date:jetzt.date, time:jetzt.time, result:p.ergebnis};
  if (/^[0-9a-f]{7,40}$/.test(String(t.commit || ""))) eintrag.commit = String(t.commit);
  const dg = {};
  for (const x of t.ids){ const d = await sha16(t.texte[x.id] || ""); if (d) dg[x.id] = d; }
  if (Object.keys(dg).length) eintrag.digests = dg;
  eintrag.report = bericht;
  if (p.befunde) eintrag.notes = p.befunde.length;
  if (p.note) eintrag.note = p.note;
  return eintrag;
}
async function pruefDateien(meta, scope, t, p, q, r, work){
  const berichtPfad = await pruefPfad(meta, scope, ".md", work), befundPfad = berichtPfad.replace(/\.md$/, ".yml");
  const befunde = p.befunde ? pruefBefunde(p.befunde, t, meta) : null, hinweise = [];
  if (r.truncated) hinweise.push(`Text gekürzt: geprüft wurden nur die ersten ${KI_SHORT_MAX.toLocaleString("de-DE")} Zeichen.`);
  if (meta.grenze) hinweise.push(meta.grenze);
  if (p.ergebnis === "unknown") hinweise.push("Ergebnis aus der Antwort nicht lesbar.");
  if (befunde && befunde.length < p.befunde.length) hinweise.push(`${p.befunde.length - befunde.length} ${p.befunde.length - befunde.length === 1 ? "Befund" : "Befunde"} ohne gültige Abschnittsangabe nicht übernommen.`);
  const entries = await pruefBestand(work);
  const eintrag = await pruefEintrag(entries, meta, scope, Object.assign({}, p, {befunde, note:hinweise.join(" ")}), berichtPfad, t);
  const md = [`# Prüfbericht: ${meta.label} für ${t.label}`, "",
    `- Bereich: ${t.label}`, `- Abschnitte: ${t.ids.map(x => x.nr).join(", ")}`,
    `- Geprüfte Fassung: ${eintrag.commit || "Arbeitsstand"}`, `- Quelle: ${q.label || "KI"}${r.model ? " (" + r.model + ")" : ""}`,
    `- Datum: ${eintrag.date}, ${eintrag.time}`, `- Ergebnis: ${PRUEF_RESULT_TEXT[p.ergebnis] || p.ergebnis}`,
    ...(hinweise.length ? [`- Grenze: ${hinweise.join(" ")}`] : []), "", p.bericht, ""].join("\n");
  const files = [{path:berichtPfad, content:md}];
  if (befunde) files.push({path:befundPfad, content:pruefBefundYml(berichtPfad, befunde)});
  files.push({path:"editorial/checks.yml", content:PRUEF_HEAD + window.jsyaml.dump({checks:entries.concat([eintrag])}, {lineWidth:-1, noRefs:true})});
  return {files, eintrag, berichtPfad, befunde};
}
async function pruefBestand(work){
  const cur = await getFile("editorial/checks.yml", work, true).catch(() => null);
  const have = (cur && window.jsyaml.load(cur.text || "")) || {};
  return Array.isArray(have.checks) ? have.checks : [];
}
async function pruefKurz(art, text){
  const q = pruefKiQuelle();
  if (!pruefDirekt(q)) throw {message:pruefKiWhy(art, "")};
  return kiKurz(art, text, {source:q});
}
async function pruefKiRun(art, scope){
  const meta = PRUEF_KI[art]; if (!meta) return;
  if (!pruefKiReady(art, scope)){ if (typeof kiToast === "function") kiToast(pruefKiWhy(art, scope), "warn"); return; }
  const zurueck = typeof chkZurueck === "function" ? chkZurueck() : null;
  if (typeof secKeepSet === "function") secKeepSet();
  busy(meta.label + " läuft über " + pruefQuelleLabel() + ", höchstens 60 Sekunden …");
  try {
    const work = await prepareWork(), t = await pruefText(scope, work);
    if (!String(t.text).trim()) throw {message:"Dieser Bereich hat noch keinen Text, der geprüft werden kann."};
    const r = await pruefKurz(art, pruefAuftrag(meta, t)), q = r.source || pruefKiQuelle(), p = pruefParse(r.text);
    if (r.truncated && (p.ergebnis === "passed" || p.ergebnis === "passed_with_notes")) p.ergebnis = "incomplete";
    const gebaut = await pruefDateien(meta, scope, t, p, q, r, work);
    const res = await commit(gebaut.files, `${meta.label}: Prüfbericht für ${t.label}`, {action:"analysis.short", ki:{model:r.model, art:meta.kiArt}});
    S.msg = savedMsg(`${meta.label}: Prüfbericht im Buch (${PRUEF_RESULT_TEXT[p.ergebnis] || p.ergebnis}).`, res);
  } catch (e) { S.msg = failMsg(e); }
  const behalten = zurueck && zurueck[0] === "section" ? secKeepTake(zurueck[1]) : null;
  if (behalten){
    SEC_DRAFT = null; $("app").innerHTML = ""; $("app").appendChild(behalten); crumbs(); window.scrollTo(0, 0);
    if (GW_PORTS.chkAuffrischen) GW_PORTS.chkAuffrischen(msgBox());
    S.msg = null; return;
  }
  return zurueck ? show(zurueck[0], zurueck[1]) : show("project");
}
if (typeof GW_PORTS !== "undefined" && typeof KI_SHORT_TASKS !== "undefined"){
  Object.keys(PRUEF_KI).forEach(art => { KI_SHORT_TASKS[art] = {label:PRUEF_KI[art].label, max:1800, sys:PRUEF_KI[art].regeln + "\n\n" + PRUEF_FORMAT}; });
  const vorherKi = GW_PORTS.kiShort || {ready:() => false, why:() => ""};
  GW_PORTS.kiShort = {ready:(art, scope) => PRUEF_KI[art] ? pruefKiReady(art, scope) : vorherKi.ready(art, scope),
    why:(art, scope) => PRUEF_KI[art] ? pruefKiWhy(art, scope) : vorherKi.why(art, scope),
    quelle:art => PRUEF_KI[art] ? pruefQuelleLabel() : (typeof vorherKi.quelle === "function" ? vorherKi.quelle(art) : "")};
  const vorherAkt = GW_PORTS.actions && GW_PORTS.actions["analysis.short"];
  GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"analysis.short":d => {
    const art = String((d && d.art) || "");
    return PRUEF_KI[art] ? pruefKiRun(art, String((d && d.scope) || "")) : vorherAkt ? vorherAkt(d) : undefined;
  }});
}
document.addEventListener("click", async ev => {
  const b = ev.target.closest && ev.target.closest("[data-lek]"); if (!b) return;
  ev.preventDefault();
  if (b.dataset.lek === "discard"){ LEK.decisions[b.dataset.i] = "discarded"; return kiView(); }
  if (b.dataset.lek === "apply"){
    b.disabled = true; b.textContent = "Wird übernommen …";
    try { await lektoratApply(Number(b.dataset.i)); } catch (e) { LEK.msg = typeof errText === "function" ? errText(e) : String(e); }
    return kiView();
  }
  if (b.dataset.lek === "fact"){
    b.disabled = true; b.textContent = "Wird gestartet …";
    try { await lektoratFactStart(); } catch (e) { LEK.msg = typeof errText === "function" ? errText(e) : String(e); return kiView(); }
  }
});
