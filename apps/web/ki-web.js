/* ---------- KI-Aktionen in der eigenen Web-App (#951 Gruppe 3, 1.9.2) ----------
   Analyse und Recherche starten die Actions des Buch-Repositorys; die Kapitelüberarbeitung prüft die Voraussetzungen
   und reiht die Rundumprüfung ein. Die KI selbst läuft nicht im Browser: die Action nutzt den eingestellten Anbieter
   und legt ihre Ergebnisse ins Änderungspaket. Nichts am Buch wird ohne Übernahme geändert. */
const KI = {tab:"analysis", msg:"", kind:"", scope:"book", section:"", chapter:"", style:null, anekdote:"", back:null, open:false, busy:false};
const KI_KINDS = [["characters", "Figuren"], ["summaries", "Kurzbeschreibungen"], ["style", "Stil"], ["places", "Schauplätze"],
  ["timeline", "Zeitleiste"], ["continuity", "Widersprüche"], ["language", "Sprache"], ["tension", "Spannung und Tempo"],
  ["chronology", "Chronologie"], ["portraits", "Figurenbilder"]];
const KI_READY = new Set(["writing", "revision", "fact_check", "ready_for_approval", "approved"]);
const KI_ANALYSIS_WORKFLOW = "analyse.yml", KI_RESEARCH_WORKFLOW = "research.yml";

function kiOptions(items, selected){
  return items.map(([value, label]) => `<option value="${esc(value)}"${String(value) === String(selected) ? " selected" : ""}>${esc(label)}</option>`).join("");
}
function kiChapterOptions(){
  return chapters().map((c, i) => [String(i + 1), `${i + 1}. ${c.title}`]);
}
function kiSectionOptions(){
  return allSecs().map(({c, s}) => {
    const ci = chapters().indexOf(c), si = (c.sections || []).indexOf(s);
    return [s.id, `${ci + 1}.${si + 1} ${s.title}`];
  });
}
function kiAnalysisInputs(form){
  const kinds = [...form.querySelectorAll('input[name="kind"]:checked')].map(x => x.value);
  if (!kinds.length) return {problem:"Bitte mindestens eine Analyse wählen."};
  const scope = ((form.querySelector('[name="scope"]') || {}).value || "book").trim() || "book";
  const profile = !!(form.querySelector('[name="prompt_profile"]') || {}).checked;
  const low = !!(form.querySelector('[name="confirm_low_budget"]') || {}).checked;
  return {inputs:{kind:kinds.join(","), scope, prompt_profile:profile ? "true" : "false", confirm_low_budget:low ? "true" : "false"}};
}
/* Der Auftrag ist das Wertvolle: aus den Formularfeldern ein lesbarer Prompt. Er geht an die Anschlussschicht
   (#1390) und bleibt bei einer fehlgeschlagenen Zustellung im Formular stehen (die Felder werden nie geleert). */
function kiAnalysisPrompt(inputs){
  const labels = String(inputs.kind || "").split(",").filter(Boolean).map(k => (KI_KINDS.find(x => x[0] === k) || [k, k])[1]);
  return `Analysiere ${inputs.scope === "book" ? "das ganze Buch" : "Kapitel " + inputs.scope}: ${labels.join(", ")}.`;
}
async function kiStartAnalysis(form){
  const {inputs, problem} = kiAnalysisInputs(form); if (problem) return problem;
  await GW_PORTS.ai.start(kiAnalysisPrompt(inputs), {inputs});   // Umsetzung bis Q329: die Action des Buchs
  if (inputs.scope === "book" && typeof wholeBookStarted === "function") wholeBookStarted(inputs);
  KI.msg = inputs.scope === "book" ? "Ganze-Buch-Lauf gestartet. Fortschritt und Abbruch stehen unten." : "Analyse gestartet. Der Lauf erscheint unten und unter „Ausgabe und Läufe“.";
  return "";
}
function wholeBookPanel(){
  if (typeof WB === "undefined" || !WB.started) return "";
  const p = WB.progress || {done:0,total:0}, pct = p.total ? Math.min(100, Math.round(100 * p.done / p.total)) : 0;
  const elapsed = wbDuration(Date.now() - WB.started), running = WB.active && WB.status !== "completed";
  const steps = (WB.steps || []).map(j => {
    const icon = j.status !== "completed" ? "ti-loader-2" : j.conclusion === "success" ? "ti-check" : j.conclusion === "skipped" ? "ti-minus" : "ti-x";
    return `<div style="display:flex;gap:6px;align-items:flex-start;font-size:13px"><i class="ti ${icon}" aria-hidden="true"></i><span><b style="font-weight:500">${esc(j.name)}</b> <span class="dim">${esc(j.status === "completed" ? (j.conclusion || "fertig") : j.status)}</span></span></div>`;
  }).join("");
  return `<section class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>Ganzes Buch jetzt</b><span class="dim" style="font-size:12px">${running ? "läuft" : "beendet"}</span></div>
    <p class="dim" style="margin:6px 0">Ein Lauf über alle Abschnitte. Die App muss offen bleiben; es gibt keinen dauerhaften Hintergrundlauf. Für große Bücher bleibt die Warteschlange der robuste Weg.</p>
    <progress max="100" value="${pct}" style="width:100%"></progress>
    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:13px;margin:4px 0 8px"><span>${p.done} von ${p.total || "?"} Einheiten (geschätzt aus dem Zwischenspeicher)</span><span>Dauer ${esc(elapsed)}</span></div>
    <div style="font-size:13px;margin-bottom:6px">Kosten: ${esc(WB.cost || "werden nach dem Lauf aus den Kostendateien gelesen")}</div>
    ${WB.msg ? `<div class="note ${WB.error ? "err" : running ? "info" : "ok"}" role="status">${esc(WB.msg)}</div>` : ""}
    ${steps ? `<div style="display:flex;flex-direction:column;gap:4px;margin:8px 0">${steps}</div>` : ""}
    ${running ? `<button class="btn" data-act="wb-cancel"${WB.canceled ? " disabled" : ""}>${WB.canceled ? "Abbruch angefordert …" : "Abbrechen"}</button>` : `<button class="btn" data-act="wb-restart">Erneut starten</button>`}
    <p class="dim" style="font-size:12px;margin:8px 0 0">Abbrechen beendet den Lauf, bevor Vorschläge übernommen werden. Es wird nichts am Buch geändert.</p></section>`;
}
function kiResearchInputs(form){
  const section = ((form.querySelector('[name="section"]') || {}).value || "").trim();
  if (!section) return {problem:"Bitte einen Abschnitt wählen."};
  const question = ((form.querySelector('[name="question"]') || {}).value || "").trim();
  const provider = ((form.querySelector('[name="provider"]') || {}).value || "").trim();
  const model = ((form.querySelector('[name="model"]') || {}).value || "").trim();
  const low = !!(form.querySelector('[name="confirm_low_budget"]') || {}).checked;
  return {inputs:{section, question, provider, model, confirm_low_budget:low ? "true" : "false"}};
}
async function kiStartResearch(form){
  const {inputs, problem} = kiResearchInputs(form); if (problem) return problem;
  await GW_PORTS.git.dispatch(KI_RESEARCH_WORKFLOW, S.book.branch, inputs);
  KI.msg = "Recherche gestartet. Das Ergebnis kommt ins Änderungspaket.";
  return "";
}
function kiRevisionIssues(chapter){
  const secs = (chapter && chapter.sections) || [];
  if (!secs.length) return ["Das Kapitel hat keine Abschnitte."];
  const issues = [];
  secs.forEach((s, si) => {
    const f = cached(s.path), t = f ? f.text : "", st = f ? (front(t).status || s.status) : s.status;
    if (!KI_READY.has(st)) issues.push(`${si + 1}. ${s.title}: Status „${st || "unbekannt"}“ ist vor dem Schreiben.`);
    const ms = msOf(t).trim();
    if (!ms || ms === "Noch nicht begonnen.") issues.push(`${si + 1}. ${s.title}: Manuskript fehlt.`);
  });
  return issues;
}
function kiRevisionInputs(form){
  const chapter = ((form.querySelector('[name="chapter"]') || {}).value || "").trim();
  if (!/^\d+$/.test(chapter)) return {problem:"Bitte ein Kapitel wählen."};
  return {inputs:{review:chapter}};
}
async function kiStartRevision(form){
  const {inputs, problem} = kiRevisionInputs(form); if (problem) return problem;
  await GW_PORTS.git.dispatch(KI_ANALYSIS_WORKFLOW, S.book.branch, inputs);
  KI.msg = "Rundumprüfung eingereiht. Die KI-Überarbeitung selbst bleibt im Chat.";
  return "";
}
function kiGhUrl(path, ref){
  const enc = s => String(s).split("/").map(encodeURIComponent).join("/");
  return `https://github.com/${S.owner}/${S.repo}/blob/${enc(ref || S.readRef || S.book.branch)}/${enc(path)}`;
}
async function kiAnalysisResults(){
  const out = [];
  for (const [kind, label] of KI_KINDS){
    let files = [];
    try { files = (await GW_PORTS.git.listDir(`analysis/${kind}`, S.readRef)).filter(e => /^run-\d+\.md$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name)); } catch (e) {}
    if (!files.length) continue;
    const last = files[files.length - 1];
    let text = "";
    try { text = (await getFile(`analysis/${kind}/${last.name}`, S.readRef, true)).text; } catch (e) {}
    out.push({kind, label, name:last.name, text, path:`analysis/${kind}/${last.name}`});
  }
  return out;
}
function kiTabButton(tab, text){
  return `<button class="btn${KI.tab === tab ? " pri" : ""}" data-act="ki-tab" data-tab="${tab}">${text}</button>`;
}
async function kiPanel(){
  if (!S.book) return "";
  if (!S.cfg) await loadBookData();
  if (KI.tab === "revision") await loadSecFiles(allSecs(), "Kapitel werden geprüft");
  const results = KI.tab === "analysis" ? await kiAnalysisResults() : [];
  const kindBoxes = KI_KINDS.map(([k, label]) => `<label style="display:inline-block;margin:2px 12px 2px 0;font-size:13px"><input type="checkbox" name="kind" value="${k}"${KI.kind === k ? " checked" : ""}> ${esc(label)}</label>`).join("");
  const scope = KI.scope === "book" ? "book" : (chkScopeNumber(KI.scope) || "book");
  const analysisForm = `<form data-ki="analysis">
    <div>${kindBoxes}</div>
    <div style="margin:8px 0"><label class="dim" for="ki-scope">Bereich</label> <select id="ki-scope" class="in" name="scope" style="max-width:320px">${kiOptions([["book", "Ganzes Buch"], ...kiChapterOptions()], scope)}</select></div>
    <label style="display:block;font-size:13px"><input type="checkbox" name="prompt_profile"> Prompt-Profil erstellen (nur Metadaten im Laufprotokoll)</label>
    <label style="display:block;font-size:13px"><input type="checkbox" name="confirm_low_budget"> Auch starten, wenn weniger als 10 % des KI-Budgets übrig sind</label>
    <button class="btn pri" data-ki-start="analysis" style="margin-top:8px">Analyse starten</button></form>`;
  const researchForm = `<form data-ki="research">
    <div style="margin:6px 0"><label class="dim" for="ki-section">Abschnitt</label> <select id="ki-section" class="in" name="section" style="max-width:420px">${kiOptions(kiSectionOptions(), KI.section)}</select></div>
    <div style="margin:6px 0"><textarea class="in" name="question" rows="2" placeholder="Fragestellung (leer = aus Ziel und Kurzbeschreibung des Abschnitts)" style="width:100%;max-width:720px"></textarea></div>
    <div style="margin:6px 0"><label class="dim">Anbieter</label> <select class="in" name="provider" style="max-width:220px">${kiOptions([["", "Einstellung des Buchs"], ["anthropic", "Anthropic"], ["openai", "OpenAI"], ["google", "Google Gemini"]], "")}</select>
      <input class="in" name="model" placeholder="Modell (leer = Einstellung)" style="max-width:280px;margin-left:8px"></div>
    <label style="display:block;font-size:13px"><input type="checkbox" name="confirm_low_budget"> Auch starten, wenn weniger als 10 % des KI-Budgets übrig sind</label>
    <button class="btn pri" data-ki-start="research" style="margin-top:8px">Recherche starten</button></form>`;
  const revRows = chapters().map((c, i) => {
    const issues = kiRevisionIssues(c);
    return `<tr><td><b>${i + 1}. ${esc(c.title)}</b></td><td>${issues.length ? `<span class="res failed">${issues.length} Hinweis${issues.length === 1 ? "" : "e"}</span>` : '<span class="res passed">bereit</span>'}</td><td class="dim">${issues.length ? esc(issues.slice(0, 3).join(" · ")) + (issues.length > 3 ? " …" : "") : "Alle Abschnitte haben Text."}</td></tr>`;
  }).join("");
  const revForm = `<form data-ki="revision">
    <div style="margin:6px 0"><label class="dim" for="ki-chapter">Kapitel</label> <select id="ki-chapter" class="in" name="chapter" style="max-width:360px">${kiOptions(kiChapterOptions(), KI.chapter)}</select></div>
    <div class="dim" style="font-size:12px;margin:6px 0">Die Rundumprüfung prüft Verfügbarkeit, Freigaben, Veraltet-Markierungen und Sprache ohne KI. Die eigentliche Überarbeitung mit KI bleibt im Chat.</div>
    <button class="btn pri" data-ki-start="revision">Rundumprüfung einreihen</button></form>`;
  const resultHtml = results.length ? results.map(r => `<details style="margin:6px 0"><summary><b>${esc(r.label)}</b> <span class="dim">· ${esc(r.name)}</span></summary><pre style="white-space:pre-wrap;font-size:12px;max-height:360px;overflow:auto">${esc((r.text || "").slice(0, 6000))}</pre><p class="dim" style="font-size:12px"><a href="${esc(kiGhUrl(r.path))}" target="_blank" rel="noopener">Auf GitHub öffnen</a></p></details>`).join("")
    : '<p class="dim">Noch keine Analyse in diesem Buch. Starte oben eine Analyse; das Ergebnis erscheint nach dem Lauf.</p>';
  const tabs = [["analysis", "Analyse"], ["research", "Recherche"], ["revision", "Kapitelüberarbeitung"]];
  if (typeof lektoratPanel === "function") tabs.push(["lektorat", "Lektorat"]);
  if (typeof kiImportPanel === "function") tabs.push(["import", "Import"]);
  if (typeof kiFigurenPanel === "function") tabs.push(["figurenbild", "Figurenbilder"]);
  if (typeof kiAnekdotenPanel === "function") tabs.push(["anekdoten", "Anekdoten"]);
  if (!tabs.some(t => t[0] === KI.tab)) KI.tab = "analysis";
  const tabBody = KI.tab === "analysis" ? `<section class="card"><b>Analyse starten</b><p class="dim" style="margin:6px 0">Liest das Buch oder ein Kapitel mit der eingestellten KI und legt Vorschläge unter <code>analysis/</code> ab. Nichts am Buch wird geändert; übernommen wird im Chat.</p>${analysisForm}</section>
      ${wholeBookPanel()}
      <section class="card"><b>Letzte Ergebnisse</b>${resultHtml}</section>`
    : KI.tab === "research" ? `<section class="card"><b>Recherche starten</b><p class="dim" style="margin:6px 0">Die Action sucht mit dem eingestellten Anbieter im Netz und legt die Recherche mit Quellen ins Änderungspaket. Übernommen wird erst mit deiner Bestätigung.</p>${researchForm}</section>`
    : KI.tab === "revision" ? `<section class="card"><b>Kapitelüberarbeitung vorbereiten</b><p class="dim" style="margin:6px 0">Prüft die Voraussetzungen und reiht die Rundumprüfung ein. Die KI-Überarbeitung selbst bleibt im Chat.</p>${revForm}</section>
       <section class="card"><b>Kapitel</b><table class="kv"><thead><tr><th>Kapitel</th><th>Stand</th><th>Hinweise</th></tr></thead><tbody>${revRows || '<tr><td colspan="3" class="dim">Keine Kapitel.</td></tr>'}</tbody></table></section>`
    : KI.tab === "lektorat" ? await lektoratPanel()
    : KI.tab === "import" ? await kiImportPanel()
    : KI.tab === "figurenbild" ? await kiFigurenPanel()
    : await kiAnekdotenPanel();
  return `<div class="ki-panel" data-gw-ki-panel>
    <div class="ki-tabs">${tabs.map(([id, label]) => kiTabButton(id, label)).join("")}</div>
    ${KI.msg ? `<div class="note info" role="status">${esc(KI.msg)}</div>` : ""}${msgBox()}
    ${tabBody}</div>`;
}
async function kiInline(){
  if (!S.book){ S.msg = {kind:"info", html:"Zuerst ein Buch öffnen."}; return show("project"); }
  KI.open = true;
  if (S.view !== "project"){ KI.open = false; await show("project"); KI.open = true; }
  const doc = typeof document !== "undefined" ? document : null;
  const body = doc && doc.getElementById && doc.getElementById("gw-ki-body");
  if (!body){ S.msg = {kind:"err", html:"Die KI-Aktionen sind nicht in der Prüfungen-Karte eingebettet."}; return show("project"); }
  if (KI.busy) return;
  KI.busy = true;
  try {
    body.innerHTML = await kiPanel(); body.dataset.kiLoaded = "1";
    const acc = doc.getElementById("gw-ki-acc"); if (acc) acc.open = true;
    const panel = body.querySelector("[data-gw-ki-panel]"); if (panel && panel.scrollIntoView) panel.scrollIntoView({block:"start", behavior:"smooth"});
    return body.innerHTML;
  } finally { KI.busy = false; }
}
async function kiView(){ return kiInline(); }
function kiWire(){
  const doc = typeof document !== "undefined" ? document : null;
  const acc = doc && doc.getElementById && doc.getElementById("gw-ki-acc");
  if (!acc || !acc.dataset || acc.dataset.kiWired) return;
  acc.dataset.kiWired = "1";
  acc.addEventListener("toggle", () => {
    KI.open = !!acc.open;
    const body = doc.getElementById("gw-ki-body");
    if (acc.open && body && !body.dataset.kiLoaded && !KI.busy) kiInline();
  });
}
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
  if (prev) prev(name, root);
  if (name !== "projektuebersicht") return;
  kiWire();
  const body = typeof document !== "undefined" && document.getElementById && document.getElementById("gw-ki-body");
  if (KI.open && body && !body.dataset.kiLoaded && !KI.busy) kiInline();
}; }
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "analysis.open": d => { KI.tab = "analysis"; KI.kind = (d && d.kind) || ""; KI.scope = (d && d.scope) || "book"; KI.msg = ""; return kiView(); },
  "analysis.start": d => { KI.tab = "analysis"; KI.kind = (d && d.kind) || ""; KI.scope = (d && d.scope) || "book"; KI.msg = ""; return kiView(); },
  "chapter.research.open": d => { KI.tab = "research"; KI.section = (d && (d.section_id || d.section)) || ""; KI.msg = ""; return kiView(); },
  "chapter.research.start": d => { const id = d && (d.section_id || d.section); if (id) return webResearch(id, !!(d && d.confirm_low_budget)); KI.tab = "research"; return kiView(); },
  "chapter.revision.start": d => { KI.tab = "revision"; const c = String((d && (d.chapter_id || d.chapter)) || ""); KI.chapter = /^\d+$/.test(c) ? c : String(chkScopeNumber(c) || ""); KI.msg = ""; return kiView(); }
});
document.addEventListener("click", async ev => {
  const t = ev.target.closest && ev.target.closest("[data-act]");
  if (t && t.dataset.act === "ki-tab"){ ev.preventDefault(); KI.tab = t.dataset.tab; KI.msg = ""; return kiView(); }
  if (t && t.dataset.act === "wb-cancel"){ ev.preventDefault(); if (typeof wholeBookCancel === "function") return wholeBookCancel(); }
  if (t && t.dataset.act === "wb-restart"){ ev.preventDefault(); if (typeof wholeBookRestart === "function") return wholeBookRestart(); }
  const b = ev.target.closest && ev.target.closest("[data-ki-start]"); if (!b) return;
  ev.preventDefault();
  const kind = b.dataset.kiStart, form = b.closest("form");
  b.disabled = true; b.textContent = "Wird gestartet …";
  try {
    const problem = kind === "analysis" ? await kiStartAnalysis(form) : kind === "research" ? await kiStartResearch(form) : await kiStartRevision(form);
    if (problem){ b.disabled = false; b.textContent = "Starten"; S.msg = {kind:"warn", html:esc(problem)}; return kiView(); }
    await kiView();
  } catch (e) {
    b.disabled = false; b.textContent = "Starten";
    S.msg = {kind:"err", html:esc(errText(e))}; await kiView();
  }
});
