/* ---------- KI-Aktionen in der eigenen Web-App (#951 Gruppe 3, 1.9.2, #1389) ----------
   Analyse, Recherche und Kapitelüberarbeitung gehen über die Anschlussschicht (#1390). „Analyse starten“ schickt einen
   Auftragssatz über die OpenHands-Verbindung; ohne Verbindung bleibt die Action des Buchs der Weg. Die Karte zeigt
   Zähler und Stand aus dem Repository – nach einem Neuladen allein von dort, nie aus dem Gespräch. */
const KI = {tab:"analysis", msg:"", kind:"", scope:"book", section:"", chapter:"", style:null, anekdote:"", back:null, open:false, busy:false,
  runs:[], runState:{}, runJson:{}, runResult:{}, recherche:null};
const KI_KINDS = [["characters", "Figuren"], ["summaries", "Kurzbeschreibungen"], ["style", "Stil"], ["places", "Schauplätze"],
  ["timeline", "Zeitleiste"], ["continuity", "Widersprüche"], ["language", "Sprache"], ["tension", "Spannung und Tempo"],
  ["chronology", "Chronologie"], ["portraits", "Figurenbilder"]];
/* Arten mit Buchblick (#1389): Sie leben vom Vergleich über das ganze Buch und werden nur dafür angeboten. */
const KI_BOOK_ONLY = new Set(["characters", "continuity", "chronology", "timeline", "places", "style", "glossary", "portraits"]);
const KI_READY = new Set(["writing", "revision", "fact_check", "ready_for_approval", "approved"]);
const KI_ANALYSIS_WORKFLOW = "analyse.yml", KI_RESEARCH_WORKFLOW = "research.yml";
function kiAiPath(){
  try { if (GW_PORTS.ai && typeof GW_PORTS.ai.provider === "function") return String(GW_PORTS.ai.provider() || "action"); } catch (e) {}
  return "action";
}
/* „Analyse“ startet ein Skript und legt das Ergebnis unter analysis/ ab: Sie braucht Schreibzugriff aufs
   Repository (#1869). OpenHands und die GitHub-Action sagen ihn zu; Claude, OpenAI, Google und eigene Server
   liefern nur Text. Dann geht keine Anfrage hinaus, sondern der Klartext nennt den Weg. */
function kiAnalyseGrund(e){
  const namen = [];
  for (const p of ((e && e.protokoll) || [])){
    const n = String((p.row && (p.row.name || p.row.id)) || "").trim();
    if (n && !namen.includes(n)) namen.push(n);
  }
  return "Für „Analyse“ fehlt der Schreibzugriff aufs Repository. "
    + (namen.length ? namen.join(", ") + " können nur Text liefern" : "Claude, OpenAI, Google und eigene Server können nur Text liefern")
    + " und kein Skript starten; nichts wird unter analysis/ abgelegt. Nimm OpenHands oder die GitHub-Action des Buchs (Einstellungen › KI).";
}
function kiAnalyseOhneRepo(e){
  if (!e || e.code !== "ai_budget") return false;
  const text = String(e.message || "") + " " + ((e.protokoll || []).map(p => p.text || "").join(" "));
  return /Schreibzugriff aufs Repository/.test(text);
}
function kiAnalyseMoeglich(){
  try { if (GW_PORTS.ai && typeof GW_PORTS.ai.moeglich === "function") return GW_PORTS.ai.moeglich(["repoWrite"]) !== false; } catch (e) {}
  return true;
}
function kiAnalyseHatVerbindungen(){
  try { return typeof kiAccessList === "function" && (kiAccessList() || []).some(r => r && r.enabled); } catch (e) { return false; }
}
/* Wer den Lauf wirklich begonnen hat (#1869): die Verbindung der Kennung, sonst der Weg der App. */
function kiAnalyseWer(id){
  try { if (GW_PORTS.ai && typeof GW_PORTS.ai.dienst === "function") return String(GW_PORTS.ai.dienst(id) || ""); } catch (e) {}
  return kiAiPath() === "openhands" ? "openhands" : "action";
}
function kiAnalyseWegText(wer){
  if (wer === "openhands" || wer === "OpenHands") return "die OpenHands-Verbindung";
  if (wer === "action" || wer === "GitHub-Action") return "die GitHub-Action";
  return "die Verbindung „" + wer + "“";
}
function kiKindLabel(kind){ return (KI_KINDS.find(x => x[0] === kind) || [kind, kind])[1]; }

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
  let scope = ((form.querySelector('[name="scope"]') || {}).value || "book").trim() || "book";
  if (kinds.every(k => KI_BOOK_ONLY.has(k))) scope = "book";   // Buchblick-Arten kennen nur das ganze Buch (#1389)
  const profile = !!(form.querySelector('[name="prompt_profile"]') || {}).checked;
  const low = !!(form.querySelector('[name="confirm_low_budget"]') || {}).checked;
  return {inputs:{kind:kinds.join(","), scope, prompt_profile:profile ? "true" : "false", confirm_low_budget:low ? "true" : "false"}};
}
function kiScopeWord(scope){ return scope === "book" ? "das ganze Buch" : `Kapitel ${scope}`; }
/* Der Auftragssatz (#1389): aus dem Formular ein Satz, den die Sandbox wie im Chat versteht. Eine Art je Auftrag,
   damit ein Lauf abbrechbar und übersichtlich bleibt. Ergebnis und Befunde gehören ins Repository; die JSON-Meldung
   am Ende ist Anzeige, nicht Speicher. Er geht an die Anschlussschicht (#1390) und bleibt bei einer fehlgeschlagenen
   Zustellung im Formular stehen (die Felder werden nie geleert). */
function kiAnalysisPrompt(inputs){
  const kind = String(inputs.kind || "").split(",").filter(Boolean)[0] || "";
  const book = S.book || {}, title = book.title || book.title_short || S.repo || "dieses Buch";
  const where = `${S.owner}/${S.repo}, Branch ${S.readRef || book.branch || ""}`;
  const scope = inputs.scope || "book";
  return `Geh in das Buch „${title}“ (${where}) und führe im Umfang „${kiScopeWord(scope)}“ einen Lauf „${kiKindLabel(kind)}“ (${kind}) durch. `
    + `Starte dafür python3 scripts/analyze.py . run --kind ${kind} --scope ${scope}, prüfe die Fundstellen und lege das Ergebnis wie im Chat unter analysis/${kind}/ ab; committe es. Das Manuskript bleibt unverändert. `
    + "Melde am Ende genau einen ```json-Block mit den Schlüsseln kind, scope, blocks, findings, sections, duration_s, commit.";
}
async function kiStartAnalysis(form){
  const {inputs, problem} = kiAnalysisInputs(form); if (problem) return problem;
  const kinds = String(inputs.kind).split(",").filter(Boolean);
  if (typeof ohConsentLoad === "function") await ohConsentLoad().catch(() => null);
  /* Der Auftrag verlangt, was er braucht (#1869): Schreibzugriff aufs Repository. Ein Dienst ohne ihn wird
     ohne Anfrage übergangen; bleibt keiner, steht der Klartext vor dem Start. Ein buchweiter Lauf über
     OpenHands braucht zusätzlich die Sandbox des Buchs (Q429); über die Action läuft er im Repository. */
  const needs = ["repoWrite"].concat(kiAiPath() === "openhands" && inputs.scope === "book" ? ["sandbox"] : []);
  let erster = "";
  try {
    for (const kind of kinds){   // eine Art je Auftrag (#1389): eigener Satz, eigener Lauf
      const one = Object.assign({}, inputs, {kind});
      const id = String((await GW_PORTS.ai.start(kiAnalysisPrompt(one), {inputs:one, needs})) || "");
      if (!erster) erster = id;
      KI.runs = [{kind, label:kiKindLabel(kind), id, at:typeof nowIso === "function" ? nowIso() : ""}].concat(KI.runs || []).slice(0, 10);
    }
  } catch (e){
    if (kiAnalyseOhneRepo(e)) return kiAnalyseGrund(e);
    throw e;
  }
  const wer = kiAnalyseWer(erster), viaOpenHands = wer === "openhands" || wer === "OpenHands";
  if (!viaOpenHands && inputs.scope === "book" && typeof wholeBookStarted === "function") wholeBookStarted(inputs);
  KI.msg = `${kinds.length === 1 ? "Analyse" : kinds.length + " Analysen"} über ${kiAnalyseWegText(wer)} gestartet. `
    + (viaOpenHands ? "Der Stand steht unten; die Sandbox committet Ergebnis und Befunde ins Repository."
      : wer === "action" || wer === "GitHub-Action" ? "Die Action braucht ANTHROPIC_API_KEY oder OPENAI_API_KEY als Repository-Secret."
      : "Das Repository führt den Lauf aus; der Stand steht unten.");
  /* Hat eine andere Position übernommen (#1711), nennt der Satz sie und den Grund. */
  const uebernahme = GW_PORTS.ai && typeof GW_PORTS.ai.uebernahme === "function" ? String(GW_PORTS.ai.uebernahme() || "") : "";
  if (uebernahme) KI.msg += " " + uebernahme;
  return "";
}
function wholeBookPanel(){
  if (typeof WB === "undefined" || !WB.started) return "";
  const p = WB.progress || {done:0,total:0}, pct = p.total ? Math.min(100, Math.round(100 * p.done / p.total)) : 0;
  const elapsed = wbDuration(Date.now() - WB.started), running = WB.active && WB.status !== "completed";
  const steps = (WB.steps || []).map(j => {
    const icon = j.status !== "completed" ? "ti-loader-2" : j.conclusion === "success" ? "ti-check" : j.conclusion === "skipped" ? "ti-minus" : "ti-x";
    return `<div style="display:flex;gap:6px;align-items:flex-start;font-size:var(--font-13)"><i class="ti ${icon}" aria-hidden="true"></i><span><b style="font-weight:500">${esc(j.name)}</b> <span class="dim">${esc(j.status === "completed" ? (j.conclusion || "fertig") : j.status)}</span></span></div>`;
  }).join("");
  return `<section class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>Ganzes Buch jetzt</b><span class="dim" style="font-size:var(--font-12)">${running ? "läuft" : "beendet"}</span></div>
    <p class="dim" style="margin:6px 0">Ein Lauf über alle Abschnitte. Die App muss offen bleiben; es gibt keinen dauerhaften Hintergrundlauf. Für große Bücher bleibt die Warteschlange der robuste Weg.</p>
    <progress max="100" value="${pct}" style="width:100%"></progress>
    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:var(--font-13);margin:4px 0 8px"><span>${p.done} von ${p.total || "?"} Einheiten (geschätzt aus dem Zwischenspeicher)</span><span>Dauer ${esc(elapsed)}</span></div>
    <div style="font-size:var(--font-13);margin-bottom:6px">Kosten: ${esc(WB.cost || "werden nach dem Lauf aus den Kostendateien gelesen")}</div>
    ${WB.msg ? `<div class="note ${WB.error ? "err" : running ? "info" : "ok"}" role="status">${esc(WB.msg)}</div>` : ""}
    ${steps ? `<div style="display:flex;flex-direction:column;gap:4px;margin:8px 0">${steps}</div>` : ""}
    ${running ? `<button class="btn" data-act="wb-cancel"${WB.canceled ? " disabled" : ""}>${WB.canceled ? "Abbruch angefordert …" : "Abbrechen"}</button>` : `<button class="btn" data-act="wb-restart">Erneut starten</button>`}
    <p class="dim" style="font-size:var(--font-12);margin:8px 0 0">Abbrechen beendet den Lauf, bevor Vorschläge übernommen werden. Es wird nichts am Buch geändert.</p></section>`;
}
/* Die KI-Verbindungen der Bibliothek; ohne Einstellungen bleibt die Liste leer. */
function kiResearchVerbindungen(){
  try { if (typeof kiAccessList === "function") return kiAccessList().filter(r => r && r.enabled); } catch (e) {}
  return [];
}
function kiResearchVerbindung(id){
  const k = String(id || "").trim();
  return kiResearchVerbindungen().find(r => String(r.id) === k) || null;
}
function kiResearchEinheit(sectionId){
  const x = allSecs().find(q => q.s.id === String(sectionId || ""));
  if (!x) return null;
  return {kapitel:(x.c && x.c.id) || "", abschnitt:String(x.s.id || ""),
    ordner:String((x.c && x.c.path) || "") + "/research/" + String(x.s.id || ""), titel:String(x.s.title || "")};
}
function kiResearchInputs(form){
  const section = ((form.querySelector('[name="section"]') || {}).value || "").trim();
  if (!section) return {problem:"Bitte einen Abschnitt wählen."};
  const question = ((form.querySelector('[name="question"]') || {}).value || "").trim();
  const provider = ((form.querySelector('[name="provider"]') || {}).value || "").trim();
  const model = ((form.querySelector('[name="model"]') || {}).value || "").trim();
  const weg = ((form.querySelector('[name="weg"]') || {}).value || "connector").trim() === "action" ? "action" : "connector";
  const verbindung = ((form.querySelector('[name="verbindung"]') || {}).value || "").trim();
  const low = !!(form.querySelector('[name="confirm_low_budget"]') || {}).checked;
  return {inputs:{section, question, provider, model, weg, verbindung, confirm_low_budget:low ? "true" : "false"}};
}
/* Die Action bleibt der Ersatz: Sie sucht mit der eingestellten Verbindung im Netz und legt die Recherche
   ins Änderungspaket. */
async function kiResearchAction(inputs, grund){
  const {weg, verbindung, ...rest} = inputs;
  await GW_PORTS.git.dispatch(KI_RESEARCH_WORKFLOW, S.book.branch, rest);
  KI.msg = "Recherche gestartet. Das Ergebnis kommt ins Änderungspaket." + (grund ? " " + grund : "");
  return "";
}
/* Recherche über den Connector der gewählten Verbindung (#1717): Treffer sind Hinweise, der Volltext ist der
   Beleg. Ohne bereiten Connector oder bei einem Fehler übernimmt die Action als Ersatz. */
async function kiStartResearch(form){
  const {inputs, problem} = kiResearchInputs(form); if (problem) return problem;
  if (inputs.weg !== "connector") return kiResearchAction(inputs);
  const einheit = kiResearchEinheit(inputs.section);
  if (!einheit) return "Der gewählte Abschnitt wurde nicht gefunden.";
  const row = kiResearchVerbindung(inputs.verbindung) || kiResearchVerbindungen()[0] || null;
  const frage = inputs.question || einheit.titel;
  if (typeof connectorRechercheLauf !== "function")
    return kiResearchAction(inputs, "Der Connector ist in dieser Fassung nicht geladen; die Action ist der Ersatz.");
  let lauf;
  try {
    lauf = await connectorRechercheLauf(row, frage, {jetzt:typeof nowIso === "function" ? nowIso() : undefined});
  } catch (e) {
    KI.recherche = null;
    return kiResearchAction(inputs, "Der Connector ist nicht möglich: " + errText(e) + " Die Action ist der Ersatz.");
  }
  if (!lauf.ok){
    KI.recherche = null;
    return kiResearchAction(inputs, lauf.grund || "Kein Connector bereit; die Action ist der Ersatz.");
  }
  KI.recherche = Object.assign({}, lauf, {einheit, verbindung:row ? String(row.id) : "", zitat:null, abgelegt:null});
  KI.msg = "Recherche über den Connector „" + lauf.connector + "“ beendet: " + lauf.treffer.length +
    (lauf.treffer.length === 1 ? " Treffer" : " Treffer") + ", " + lauf.volltexte.length +
    (lauf.volltexte.length === 1 ? " Volltext" : " Volltexte") + " als Beleg. Treffer allein sind nur Hinweise.";
  return "";
}
function kiRechercheHtml(){
  const r = KI.recherche;
  if (!r) return "";
  const treffer = (r.treffer || []).map(t => `<tr><td><b>${esc(t.titel || "ohne Titel")}</b>${t.url ? `<div class="dim" style="font-size:var(--font-12)">${esc(t.url)}</div>` : ""}</td><td class="dim">${esc(t.auszug || "")}</td></tr>`).join("");
  const belege = (r.volltexte || []).map(v => `<tr><td><b>${esc(v.titel || v.url || "Volltext")}</b><div class="dim" style="font-size:var(--font-12)">${esc(v.url || "")}</div></td><td class="dim">${esc(v.datei || "noch nicht abgelegt")}</td><td class="dim">${String(v.text || "").length} Zeichen</td></tr>`).join("");
  const abgelegt = r.abgelegt
    ? `<div class="note ok" role="status">Abgelegt im Arbeits-Branch ${esc(r.abgelegt.branch)}: ${esc(r.abgelegt.datei)}${r.abgelegt.url ? ` · <a href="${esc(r.abgelegt.url)}" target="_blank" rel="noopener">Änderungspaket</a>` : ""}</div>`
    : "";
  const zitat = r.zitat
    ? `<div class="note ${r.zitat.ok ? "ok" : "err"}" role="status">${esc(r.zitat.text)}</div>`
    : "";
  return `<section class="card"><b>Recherche über Connector „${esc(r.connector)}“</b>
    <p class="dim" style="margin:6px 0">Frage: ${esc(r.frage)}. Treffer sind Hinweise; Beleg ist nur der gespeicherte Volltext mit Herkunft „Connector“. Ein wörtliches Zitat muss dort stehen.</p>
    ${treffer ? `<table class="kv"><thead><tr><th>Treffer (Hinweis)</th><th>Auszug</th></tr></thead><tbody>${treffer}</tbody></table>` : '<p class="dim">Die Suche hat keine Treffer geliefert.</p>'}
    <h4 style="margin:12px 0 6px">Belege (Volltext)</h4>
    ${belege ? `<table class="kv"><thead><tr><th>Quelle</th><th>Datei</th><th>Umfang</th></tr></thead><tbody>${belege}</tbody></table>` : `<p class="dim">${esc(r.hinweis || "Kein Volltext gespeichert.")}</p>`}
    <div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">
      <button class="btn pri" data-act="ki-recherche-ablegen"${r.volltexte && r.volltexte.length ? "" : " disabled"}>Volltexte und Fundliste ablegen</button>
    </div>${abgelegt}
    <div style="margin-top:12px"><label class="dim" for="ki-zitat">Wörtliches Zitat prüfen</label>
      <textarea class="in" id="ki-zitat" rows="2" placeholder="Text aus dem Volltext einfügen" style="width:100%;max-width:720px"></textarea>
      <button class="btn" data-act="ki-zitat-pruefen" style="margin-top:6px">Zitat prüfen</button></div>${zitat}
  </section>`;
}
async function kiRechercheAblegen(){
  const r = KI.recherche;
  if (!r || !r.ok) return;
  const work = typeof prepareWork === "function" ? await prepareWork() : S.readRef;
  const res = await connectorRechercheAblegen(r, {branch:work, base:S.book.branch, git:GW_PORTS.git,
    ordner:r.einheit.ordner, abschnitt:r.einheit.abschnitt, datum:typeof nowIso === "function" ? nowIso().slice(0, 10) : undefined});
  r.abgelegt = res;
  KI.msg = "Recherche abgelegt: " + res.datei + ". " + res.belege.length +
    (res.belege.length === 1 ? " Volltext" : " Volltexte") + " gelten als Beleg.";
  return kiView();
}
function kiZitatPruefen(){
  const r = KI.recherche;
  if (!r) return;
  const el = typeof document !== "undefined" && document.getElementById ? document.getElementById("ki-zitat") : null;
  r.zitat = connectorZitatPruefen(el ? el.value : "", r.volltexte);
  return kiView();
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
/* Stand der Analysen aus dem Repository (#1389): Zähler je Art, die neueste Durchsicht für den Verweis.
   Nach einem Neuladen kommt der Stand allein von hier – nichts wird aus dem Gespräch übernommen. */
async function kiAnalysisResults(){
  const runs = typeof kiRunSummaries === "function" ? await kiRunSummaries(S.readRef, KI_KINDS) : [];
  let review = "";
  try {
    const files = (await GW_PORTS.git.listDir("editorial", S.readRef)).filter(e => /^durchsicht-.*\.yml$/.test(e.name)).map(e => e.name).sort();
    if (files.length) review = "editorial/" + files[files.length - 1];
  } catch (e) {}
  return {runs, review};
}
function kiRunCountText(r){
  if (r.findings == null) return "noch kein Zähler im Lauf";
  const n = r.findings, m = r.sections;
  return `${n} Befund${n === 1 ? "" : "e"}` + (m == null ? "" : ` in ${m} Abschnitt${m === 1 ? "" : "en"}`);
}
/* Werkzeug-Protokoll eines Laufs (#1716, Q476): nur Zeit, Connector, Werkzeug, Ergebnis und Grund.
   Ein Token steht nie darin; Werkzeugausgaben selbst werden nicht angezeigt. */
function kiRunProtokollHtml(res){
  if (!res || typeof res !== "object") return "";
  const zeilen = Array.isArray(res.protokoll) ? res.protokoll : [];
  const ohne = res.ohne_werkzeuge === true;
  if (!zeilen.length && !ohne) return "";
  const rows = zeilen.map(z => `<tr><td class="dim">${esc(String(z.zeit || "").slice(11, 19))}</td><td>${esc(z.connector || "–")}</td><td>${esc(z.werkzeug || "–")}</td><td>${z.ok ? "ok" : "nein"}</td><td class="dim">${esc(z.grund || "")}</td></tr>`).join("");
  return `<details class="gw-mcp"><summary>Werkzeug-Protokoll${ohne ? " · ohne Werkzeuge" : ""}</summary>`
    + (ohne ? `<p class="dim" style="margin:6px 0">Rückfall ohne Werkzeuge: ${esc(res.werkzeug_grund || "Grund unbekannt")}</p>` : "")
    + (rows ? `<table class="kv"><thead><tr><th>Zeit</th><th>Connector</th><th>Werkzeug</th><th>Ergebnis</th><th>Grund</th></tr></thead><tbody>${rows}</tbody></table>` : "")
    + `</details>`;
}
function kiSessionRunsHtml(){
  const runs = (KI.runs || []).filter(r => r.id || r.at);
  if (!runs.length) return "";
  const rows = runs.map(r => {
    const st = (KI.runState || {})[r.id] || {}, js = (KI.runJson || {})[r.kind] || null;
    const res = (KI.runResult || {})[r.id] || null;
    const stand = st.text || (r.id ? "eingereiht" : "Satz abgeschickt");
    const count = js ? kiRunCountText({findings:js.findings, sections:js.sections}) + " (Meldung des Laufs)" : "";
    return `<tr><td><b>${esc(r.label)}</b></td><td>${esc(stand)}</td><td class="dim">${esc(count || "Zähler kommt aus dem Repository")}${res ? kiRunProtokollHtml(res) : ""}</td></tr>`;
  }).join("");
  return `<section class="card"><b>Gestartete Läufe</b>
    <p class="dim" style="margin:6px 0">Eine Art je Auftrag. Der Zähler aus der Meldung des Laufs ist Anzeige; maßgeblich bleibt der Lauf im Repository.</p>
    <table class="kv"><thead><tr><th>Art</th><th>Stand</th><th>Befunde</th></tr></thead><tbody>${rows}</tbody></table>
    <button class="btn" data-act="ki-run-refresh" style="margin-top:8px">Stand holen</button></section>`;
}
async function kiRunRefresh(){
  const runs = (KI.runs || []).filter(r => r.id);
  for (const r of runs){
    try {
      const st = await GW_PORTS.ai.status(r.id);
      KI.runState = Object.assign(KI.runState || {}, {[r.id]: st || {}});
      if (st && (st.state === "done" || st.state === "err")){
        const res = await GW_PORTS.ai.result(r.id).catch(() => null), js = kiRunJsonBlock(res && res.text);
        KI.runResult = Object.assign(KI.runResult || {}, {[r.id]: res || {}});
        if (js) KI.runJson = Object.assign(KI.runJson || {}, {[r.kind]: js});
      }
    } catch (e) { KI.runState = Object.assign(KI.runState || {}, {[r.id]: {state:"err", text:errText(e)}}); }
  }
  await kiView();
}
function kiTabButton(tab, text){
  return `<button class="btn${KI.tab === tab ? " pri" : ""}" data-act="ki-tab" data-tab="${tab}">${text}</button>`;
}
async function kiPanel(){
  if (!S.book) return "";
  if (!S.cfg) await loadBookData();
  if (typeof ohConsentLoad === "function") await ohConsentLoad().catch(() => null);   // #1430: der Weg hängt an der Zustimmung der Bibliothek
  if (KI.tab === "revision") await loadSecFiles(allSecs(), "Kapitel werden geprüft");
  const results = KI.tab === "analysis" ? await kiAnalysisResults() : {runs:[], review:""};
  const kindBoxes = KI_KINDS.map(([k, label]) => `<label style="display:inline-block;margin:2px 12px 2px 0;font-size:var(--font-13)"><input type="checkbox" name="kind" value="${k}"${KI.kind === k ? " checked" : ""}> ${esc(label)}</label>`).join("");
  const scope = KI.scope === "book" ? "book" : (chkScopeNumber(KI.scope) || "book");
  const aiHint = !kiAnalyseMoeglich()
    ? `<p class="note warn" style="font-size:var(--font-12);margin:6px 0">${esc(kiAnalyseGrund())}</p>`
    : !kiAnalyseHatVerbindungen() && kiAiPath() !== "openhands"
      ? `<p class="dim" style="font-size:var(--font-12);margin:6px 0">Diese Analyse startet über die GitHub-Action des Buchs; sie braucht <code>ANTHROPIC_API_KEY</code> oder <code>OPENAI_API_KEY</code> als Repository-Secret. Mit verbundener KI-Verbindung und Zustimmung (Einstellungen › KI) läuft sie dort.</p>`
      : "";
  const analysisForm = `<form data-ki="analysis">
    <div>${kindBoxes}</div>
    <div style="margin:8px 0"><label class="dim" for="ki-scope">Bereich</label> <select id="ki-scope" class="in" name="scope" style="max-width:320px">${kiOptions([["book", "Ganzes Buch"], ...kiChapterOptions()], scope)}</select>
      <span class="dim" style="font-size:var(--font-12);margin-left:8px">Figuren, Stil, Zeitleiste und verwandte Arten laufen immer über das ganze Buch.</span></div>
    <label style="display:block;font-size:var(--font-13)"><input type="checkbox" name="prompt_profile"> Prompt-Profil erstellen (nur Metadaten im Laufprotokoll)</label>
    <label style="display:block;font-size:var(--font-13)"><input type="checkbox" name="confirm_low_budget"> Auch starten, wenn weniger als 10 % des KI-Budgets übrig sind</label>
    <button class="btn pri" data-ki-start="analysis" style="margin-top:8px">Analyse starten</button>${aiHint}</form>`;
  const researchVerbindungen = kiResearchVerbindungen();
  const researchVerbindungWahl = researchVerbindungen.length
    ? researchVerbindungen.map(r => [String(r.id), (r.name || r.id) + (r.model ? " · " + r.model : "")])
    : [["", "keine Verbindung eingerichtet"]];
  const researchForm = `<form data-ki="research">
    <div style="margin:6px 0"><label class="dim" for="ki-section">Abschnitt</label> <select id="ki-section" class="in" name="section" style="max-width:420px">${kiOptions(kiSectionOptions(), KI.section)}</select></div>
    <div style="margin:6px 0"><textarea class="in" name="question" rows="2" placeholder="Fragestellung (leer = Titel des Abschnitts)" style="width:100%;max-width:720px"></textarea></div>
    <div style="margin:6px 0"><label class="dim" for="ki-weg">Weg</label> <select id="ki-weg" class="in" name="weg" style="max-width:340px">${kiOptions([["connector", "Connector der gewählten Verbindung"], ["action", "GitHub-Action (Ersatz)"]], "connector")}</select></div>
    <div style="margin:6px 0"><label class="dim" for="ki-verbindung">Verbindung</label> <select id="ki-verbindung" class="in" name="verbindung" style="max-width:340px">${kiOptions(researchVerbindungWahl, researchVerbindungen.length ? String(researchVerbindungen[0].id) : "")}</select>
      <span class="dim" style="font-size:var(--font-12);margin-left:8px">Gesucht wird über die Connectoren, die dieser Verbindung zugewiesen sind.</span></div>
    <div style="margin:6px 0"><label class="dim">Action: Verbindung</label> <select class="in" name="provider" style="max-width:220px">${kiOptions([["", "Einstellung des Buchs"], ["anthropic", "Anthropic"], ["openai", "OpenAI"], ["google", "Google Gemini"]], "")}</select>
      <input class="in" name="model" placeholder="Modell (leer = Einstellung)" style="max-width:280px;margin-left:8px"></div>
    <label style="display:block;font-size:var(--font-13)"><input type="checkbox" name="confirm_low_budget"> Auch starten, wenn weniger als 10 % des KI-Budgets übrig sind</label>
    <button class="btn pri" data-ki-start="research" style="margin-top:8px">Recherche starten</button></form>`;
  const revRows = chapters().map((c, i) => {
    const issues = kiRevisionIssues(c);
    return `<tr><td><b>${i + 1}. ${esc(c.title)}</b></td><td>${issues.length ? `<span class="res failed">${issues.length} Hinweis${issues.length === 1 ? "" : "e"}</span>` : '<span class="res passed">bereit</span>'}</td><td class="dim">${issues.length ? esc(issues.slice(0, 3).join(" · ")) + (issues.length > 3 ? " …" : "") : "Alle Abschnitte haben Text."}</td></tr>`;
  }).join("");
  const revForm = `<form data-ki="revision">
    <div style="margin:6px 0"><label class="dim" for="ki-chapter">Kapitel</label> <select id="ki-chapter" class="in" name="chapter" style="max-width:360px">${kiOptions(kiChapterOptions(), KI.chapter)}</select></div>
    <div class="dim" style="font-size:var(--font-12);margin:6px 0">Die Rundumprüfung prüft Verfügbarkeit, Freigaben, Veraltet-Markierungen und Sprache ohne KI. Die eigentliche Überarbeitung mit KI bleibt im Chat.</div>
    <button class="btn pri" data-ki-start="revision">Rundumprüfung einreihen</button></form>`;
  const runRows = results.runs.map(r => {
    const when = String(r.at || "").slice(0, 10), day = /^\d{4}-\d{2}-\d{2}$/.test(when) ? when.split("-").reverse().join(".") : "";
    const scopeText = r.scope && r.scope !== "book" ? `Kapitel ${r.scope}` : "ganzes Buch";
    return `<tr><td><b>${esc(r.label)}</b><div class="dim" style="font-size:var(--font-12)">${esc(scopeText)}${day ? " · " + esc(day) : ""}</div></td>
      <td>${esc(kiRunCountText(r))}</td><td class="dim">${esc(r.name)}</td>
      <td><a href="${esc(kiGhUrl(r.path))}" target="_blank" rel="noopener">Auf GitHub</a>${results.review ? ` · <button class="btn" data-act="review" data-f="${esc(results.review)}">Durchsicht</button>` : ""}</td></tr>`;
  }).join("");
  const resultHtml = results.runs.length ? `<table class="kv"><thead><tr><th>Art</th><th>Befunde</th><th>Lauf</th><th></th></tr></thead><tbody>${runRows}</tbody></table>
      <p class="dim" style="font-size:var(--font-12);margin:8px 0 0">Der Zähler kommt aus dem neuesten Lauf im Repository; nach einem Neuladen steht er genauso da.${results.review ? " Antworten stehen in der Hinweisdurchsicht." : " Die Durchsicht entsteht, sobald ein Lauf Befunde liefert."}</p>`
    : '<p class="dim">Noch keine Analyse in diesem Buch. Starte oben eine Analyse; der Stand erscheint nach dem Lauf und bleibt nach einem Neuladen.</p>';
  const tabs = [["analysis", "Analyse"], ["research", "Recherche"], ["revision", "Kapitelüberarbeitung"]];
  if (typeof lektoratPanel === "function") tabs.push(["lektorat", "Lektorat"]);
  if (typeof kiImportPanel === "function") tabs.push(["import", "Import"]);
  if (typeof kiFigurenPanel === "function") tabs.push(["figurenbild", "Figurenbilder"]);
  if (typeof kiAnekdotenPanel === "function") tabs.push(["anekdoten", "Anekdoten"]);
  if (!tabs.some(t => t[0] === KI.tab)) KI.tab = "analysis";
  const tabBody = KI.tab === "analysis" ? `<section class="card"><b>Analyse starten</b><p class="dim" style="margin:6px 0">Ein Klick schickt einen Auftragssatz über die Verbindung: Art, Umfang, Buch und Branch. Die Sandbox liest, prüft und committet das Ergebnis unter <code>analysis/</code>; nichts am Buch wird geändert.</p>${analysisForm}</section>
      ${kiSessionRunsHtml()}
      ${wholeBookPanel()}
      <section class="card"><b>Letzte Ergebnisse</b>${resultHtml}</section>`
    : KI.tab === "research" ? `<section class="card"><b>Recherche starten</b><p class="dim" style="margin:6px 0">Gesucht wird über die Connectoren der gewählten Verbindung. Ein Treffer ist ein Hinweis; Beleg ist nur der Volltext, den GhostWriter ins Repository legt (Herkunft „Connector“). Ist kein Connector bereit, übernimmt die GitHub-Action als Ersatz. Übernommen ins Manuskript wird erst nach deiner Bestätigung und Freigabe.</p>${researchForm}</section>${kiRechercheHtml()}`
    : KI.tab === "revision" ? `<section class="card"><b>Kapitelüberarbeitung vorbereiten</b><p class="dim" style="margin:6px 0">Prüft die Voraussetzungen und reiht die Rundumprüfung ein. Die Überarbeitung mit KI steht darunter (#1870).</p>${revForm}</section>
       ${typeof kiKapitelPanel === "function" ? kiKapitelPanel() : ""}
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
  const doc = typeof document !== "undefined" ? document : null;
  /* #1818: die KI-Aktionen stehen auch in Kapitel und Abschnitt; dort bleibt man, statt ins Buch zu springen. */
  const hier = !!(doc && doc.getElementById && doc.getElementById("gw-ki-body"));
  KI.open = true;
  if (!hier && S.view !== "project"){ KI.open = false; await show("project"); KI.open = true; }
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
  if (name !== "projektuebersicht" && name !== "kapitelansicht" && name !== "abschnitt-bearbeiten") return;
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
  if (t && t.dataset.act === "ki-setup"){ ev.preventDefault(); return typeof settingsView === "function" ? settingsView("ki") : null; }
  if (t && t.dataset.act === "ki-run-refresh"){ ev.preventDefault(); return kiRunRefresh(); }
  if (t && t.dataset.act === "ki-recherche-ablegen"){ ev.preventDefault(); return kiRechercheAblegen(); }
  if (t && t.dataset.act === "ki-zitat-pruefen"){ ev.preventDefault(); return kiZitatPruefen(); }
  if (t && t.dataset.act === "wb-cancel"){ ev.preventDefault(); if (typeof wholeBookCancel === "function") return wholeBookCancel(); }
  if (t && t.dataset.act === "wb-restart"){ ev.preventDefault(); if (typeof wholeBookRestart === "function") return wholeBookRestart(); }
  const b = ev.target.closest && ev.target.closest("[data-ki-start]"); if (!b) return;
  ev.preventDefault();
  const kind = b.dataset.kiStart, form = b.closest("form");
  b.disabled = true; b.textContent = "Wird gestartet …";
  try {
    const problem = kind === "analysis" ? await kiStartAnalysis(form) : kind === "research" ? await kiStartResearch(form)
      : kind === "kapitel" && typeof kiKapitelStartForm === "function" ? await kiKapitelStartForm(form)
      : await kiStartRevision(form);
    if (problem){ b.disabled = false; b.textContent = "Starten"; S.msg = {kind:"warn", html:esc(problem)}; return kiView(); }
    await kiView();
  } catch (e) {
    b.disabled = false; b.textContent = "Starten";
    /* Fehlt das Paar aus Verbindung und Modell (#1822), führt der Satz mit einer Schaltfläche direkt dorthin. */
    const einrichten = !!(e && (e.code === "ai_setup" || e.einstellungen === "ki"));
    S.msg = {kind:"err", html:esc(errText(e)) + (einrichten ? ` <button class="link" data-act="ki-setup">Einstellungen › KI</button>` : "")}; await kiView();
  }
});
