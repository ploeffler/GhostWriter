/* ---------- Neue Auflage (#1873 B, edition.create) ----------
   Eine Auflage ist ein unveränderlicher Stand des Buchs (START.md, „Neue Auflage“). Die App prüft die Voraussetzungen,
   stellt die Release Notes zusammen, zeigt beides zur Freigabe und legt dann das Auflagen-Änderungspaket an:
   Branch `ghostwriter/auflagen/<Buch>/auflage-N` vom Buch-Branch (der Name trägt das Buch, #1940; das eigene
   Unterverzeichnis `auflagen/` hält den Arbeits-Branch `ghostwriter/<Buch>` frei), ein Commit „Auflage N vorbereitet“ mit `project.current_edition: N`
   in ghostwriter.yml und den Release Notes in editions/auflage-N.md, Pull Request „Auflage N: <Name>“ in den Buch-Branch.
   Gemergt wird nie automatisch; nach dem Merge baut die Action „Auflage veröffentlichen“ (edition.yml) die Dateien.
   Geprüft wird wie scripts/assemble.py check mit dem, was der Index ohnehin führt (Status, Freigaben, Marker je Abschnitt);
   die vollständige Satzprüfung bleibt bei der Action. Probedruck und Vorabfassung stehen daneben (runs-web.js). */
const AU = {step:"form", name:"", tag:"", date:"", formats:[], notes:"", problems:null, period:"", msg:""};
const auEditionNo = () => Number((((S.cfg || {}).project) || {}).current_edition || 0) + 1;
const auShort = () => ((S.cfg || {}).project || {}).title_short || ((S.cfg || {}).project || {}).title || ((S.cfg || {}).project || {}).working_title || "";
const auSuffix = () => { const p = (S.cfg || {}).project || {}; return p.translation_of ? `-${slug(String(p.language || "").split("-")[0]) || "xx"}` : ""; };
const auDefaults = () => { const n = auEditionNo(), short = auShort() || "Buch"; return {name:`${short} – Auflage ${n}`, tag:`${tagSlug(short) + auSuffix()}-auflage-${n}`, date:new Date().toISOString().slice(0, 10),
  formats:(((S.cfg || {}).typesetting || {}).formats) || ["pdf", "epub", "docx"]}; };
const AU_FORMATS = [["pdf", "PDF"], ["pdf_print", "Druck-PDF"], ["docx", "DOCX"], ["epub", "EPUB"]];
const MARKER_NAME = {anekdote:"Platzhalter-Anekdote", quelle:"Quelle prüfen", medizin:"Medizin prüfen", recht:"Recht prüfen", kontinuitaet:"Kontinuität prüfen"};
/* Voraussetzungen wie assemble.py problems, aus dem Index (Status, Freigaben, Marker je Abschnitt) und dem Vor- und Nachspann. */
function auCheck(){
  const idx = S.idx || {}, chs = (idx.chapters || []).length ? idx.chapters : (S.struct || []), out = [];
  if (!(idx.chapters || []).length) out.push("Die Übersichtsdatei des Buchs (ghostwriter-index.json) fehlt; ohne sie lässt sich die Auflage nicht prüfen. Bitte „Übersichtsdatei aktualisieren“ laufen lassen.");
  if (!auShort()) out.push("Das Buch hat noch keinen Titel; Name und Tag der Auflage entstehen aus dem (Kurz-)Titel.");
  const approved = chs.filter(c => c.status === "approved");
  if (!approved.length) out.push(`Kein Kapitel ist abgeschlossen (0 von ${chs.length}); eine Auflage enthält nur abgeschlossene Kapitel.`);
  for (const c of approved){
    const open = (c.sections || []).filter(s => s.status !== "approved");
    if (open.length) out.push(`Kapitel ${c.number || ""} „${c.title}“ ist abgeschlossen, enthält aber nicht abgeschlossene Abschnitte: ` + open.map(s => `${s.number || ""} „${s.title}“`).join("; "));
    const marks = Object.entries(c.markers || {}).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${MARKER_NAME[k] || k} (${v})`);
    if (marks.length) out.push(`Offene Marker in Kapitel ${c.number || ""} „${c.title}“: ${marks.join(", ")}`);
  }
  for (const m of (idx.matter || [])){
    if (m.status !== "approved") continue;
    const marks = Object.entries(m.markers || {}).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${MARKER_NAME[k] || k} (${v})`);
    if (marks.length) out.push(`Offene Marker in „${m.title}“: ${marks.join(", ")}`);
  }
  return out;
}
/* Änderungen seit der letzten Auflage für die Release Notes (ohne automatische Commits der Actions). */
async function auCommits(){
  const last = ((((S.book || {}).editions) || []).filter(e => e && (e.date || e.published)).pop() || {}), date = last.date || last.published || "";
  const since = /^\d{4}-\d{2}-\d{2}/.test(date) ? new Date(date).toISOString() : new Date(Date.now() - 90 * 86400000).toISOString();
  let list = [];
  try { list = await rest("GET", `/repos/${S.owner}/${S.repo}/commits?sha=${encodeURIComponent(S.book.branch)}&since=${encodeURIComponent(since)}&per_page=100`); } catch (e) { return {lines:[], period:""}; }
  const skip = /^(Übersichtsdatei|Kosten|Buchverlauf|Zeitleiste|Bücherregal|Sitzung|Bereich zum Gegenlesen|Rückgabe|Auflage \d+ vorbereitet)/i;
  const lines = (Array.isArray(list) ? list : []).filter(c => {
    const m = String((c.commit || {}).message || ""), who = ((c.author || {}).login) || "";
    return m && !/^Merge /.test(m) && !skip.test(m) && !/\[bot\]$/.test(who) && who !== "github-actions";
  }).map(c => String((c.commit || {}).message || "").split("\n")[0].trim());
  return {lines:[...new Set(lines)].slice(0, 40), period:deDate(since.slice(0, 10))};
}
async function auflageOpen(){
  if (!S.book){ S.msg = {kind:"info", html:esc("Eine Auflage gehört zu einem Buch. Öffne zuerst ein Buch.")}; return show("library"); }
  S.chap = null; S.sec = null; crumbs(); busy("Auflage wird vorbereitet …");
  const def = auDefaults(), c = await auCommits();
  AU.step = "form"; AU.problems = null; AU.msg = "";
  AU.name = AU.name || def.name; AU.tag = AU.tag || def.tag; AU.date = AU.date || def.date;
  AU.formats = AU.formats.length ? AU.formats : def.formats.slice();
  AU.notes = AU.notes || (c.lines.length ? c.lines.map(l => `- ${l}`).join("\n") : "");
  AU.period = c.period;
  return auflageView();
}
function auflageView(){
  const n = auEditionNo(), def = auDefaults(), checked = f => AU.formats.includes(f) ? "checked" : "";
  const formats = AU_FORMATS.map(f => `<label style="margin-right:10px;font-size:var(--font-13)"><input type="checkbox" data-au-fmt value="${f[0]}" ${checked(f[0])}> ${f[1]}</label>`).join("");
  const problems = AU.problems;
  const list = problems && problems.length ? `<div class="note warn" style="margin:6px 0"><b>So lässt sich noch keine Auflage anlegen:</b><ul style="margin:6px 0 0;padding-left:18px">${problems.map(p => `<li>${esc(p)}</li>`).join("")}</ul></div>` : "";
  const form = `<form data-au-form>
    <div style="margin:6px 0"><label class="dim" style="font-size:var(--font-12)">Name</label><br><input class="in" name="name" value="${esc(AU.name)}" style="max-width:420px"></div>
    <div style="margin:6px 0"><label class="dim" style="font-size:var(--font-12)">Tag</label><br><input class="in" name="tag" value="${esc(AU.tag)}" style="max-width:420px"></div>
    <div style="margin:6px 0"><label class="dim" style="font-size:var(--font-12)">Erscheinungsdatum</label><br><input class="in" name="date" value="${esc(AU.date)}" placeholder="JJJJ-MM-TT" style="max-width:180px"></div>
    <div style="margin:6px 0">${formats}</div>
    <div style="margin:6px 0"><label class="dim" style="font-size:var(--font-12)">Release Notes${AU.period ? ` (aus den Änderungen seit ${esc(AU.period)} zusammengestellt, änderbar)` : ""}</label><br>
      <textarea class="in" name="notes" rows="8" style="width:100%;max-width:760px">${esc(AU.notes)}</textarea></div>
    <div style="margin-top:8px"><button class="btn pri" data-au-review>Auflage prüfen</button></div></form>`;
  const confirm = `<div class="note info" style="margin:6px 0"><b>Auflage ${n}: ${esc(AU.name)}</b>
      <div style="margin-top:4px">Tag <code>${esc(AU.tag)}</code> · ${esc(AU.date)} · ${esc(AU.formats.join(", ") || "keine Formate")}</div>
      <div class="dim" style="font-size:var(--font-12);margin-top:4px">Angelegt wird ein Änderungspaket (Branch <code>ghostwriter/auflagen/${esc(S.book.branch)}/auflage-${n}</code>, Release Notes in <code>editions/auflage-${n}.md</code>). Übernommen wird es erst mit deiner Bestätigung; danach baut die Action „Auflage veröffentlichen“ die Dateien, den Tag <code>${esc(AU.tag)}</code> und ein im Repository sichtbares Release.</div>
      <details style="margin-top:6px"><summary>Release Notes ansehen</summary><pre style="white-space:pre-wrap;font-size:var(--font-12);max-height:280px;overflow:auto">${esc(AU.notes || "–")}</pre></details></div>
    <button class="btn pri" data-au-create>Ja, Auflagen-Änderungspaket anlegen</button> <button class="btn" data-au-back>Noch ändern</button>`;
  const html = `<div class="one"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:var(--font-20)">Neue Auflage<span class="dim" style="font-size:var(--font-14);font-weight:400"> · ${esc(S.book.title_short || S.book.title || "")}</span></b><button class="btn" data-go="project">Zurück</button></div>
    ${AU.msg ? `<div class="note ${AU.step === "confirm" ? "info" : "err"}" role="status" style="margin-bottom:10px">${AU.msg}</div>` : ""}${msgBox()}
    <section class="card"><b>Auflage ${n} vorbereiten</b><p class="dim" style="margin:6px 0">Eine Auflage ist ein unveränderlicher Stand des Buchs mit PDF, DOCX und EPUB. Sie enthält nur abgeschlossene Kapitel und Abschnitte und keine offenen Marker. Eine veröffentlichte Auflage bleibt unverändert; Korrekturen sammeln sich bis zur nächsten Auflage. Ohne Auflage zum Prüfen: <button class="link" data-act="edition.proof">Probedruck</button> oder <button class="link" data-act="edition.preview">Vorabfassung</button>.</p>
      ${list}${AU.step === "confirm" ? confirm : form}</section></div>`;
  $("app").innerHTML = html; crumbs(); window.scrollTo(0, 0);
}
function auReadForm(){
  const f = document.querySelector("[data-au-form]"); if (!f) return;
  const val = n => ((f.querySelector(`[name="${n}"]`) || {}).value || "").trim();
  AU.name = val("name"); AU.tag = val("tag"); AU.date = val("date"); AU.notes = (f.querySelector('[name="notes"]') || {}).value || "";
  AU.formats = [...document.querySelectorAll("[data-au-fmt]")].filter(x => x.checked).map(x => x.value);
}
/* edition.create: Änderungspaket anlegen. Prüfung und Freigabe sind vorher passiert (zwei Schritte). */
async function auflageCreate(d){
  const n = auEditionNo(), name = String((d && d.name) || AU.name).trim(), tag = String((d && d.tag) || AU.tag).trim(), date = String((d && d.date) || AU.date).trim();
  const notes = String((d && d.notes) != null ? d.notes : AU.notes).trim(), formats = (d && d.formats) || AU.formats;
  if (!name || !tag) return "Bitte Name und Tag angeben.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Das Erscheinungsdatum bitte als JJJJ-MM-TT angeben.";
  if (!formats.length) return "Bitte mindestens ein Format wählen.";
  const problems = auCheck(); if (problems.length){ AU.problems = problems; AU.step = "form"; AU.msg = ""; return auflageView(); }
  // Paketname trägt das Buch: `ghostwriter/auflagen/<Buch>/auflage-N` (#1940). Zwei Bücher einer Bibliothek
  // können so gleichzeitig eine Auflage N offen haben; `approval_authority.context` liest daraus den Buchbranch.
  // Das eigene Verzeichnis `auflagen/` ist nötig, weil `git branch ghostwriter/<Buch>/…` abgelehnt wird,
  // solange der Arbeits-Branch `ghostwriter/<Buch>` existiert.
  const branch = `ghostwriter/auflagen/${S.book.branch}/auflage-${n}`;
  busy("Auflagen-Änderungspaket wird angelegt …");
  try {
    needWrite();
    const w = roleWhy("edition.create"); if (w) throw {message:w};
    const mine = p => !p.base || !p.base.ref || p.base.ref === S.book.branch;   // die Abfrage ist schon auf das Buch beschränkt
    const open = (await GW_PORTS.git.listPRs({state:"open", base:S.book.branch, perPage:100})).filter(mine)
      .find(p => (p.head || {}).ref === branch || new RegExp(`^Auflage ${n}:`).test(String(p.title || "")));
    if (open) throw {message:`Für Auflage ${n} ist schon ein Änderungspaket offen (#${open.number}). Bitte dort weiterarbeiten.`};
    const cfgFile = await getFile("ghostwriter.yml", S.book.branch, true);
    if (Number((((window.jsyaml.load(cfgFile.text) || {}).project || {}).current_edition || 0)) !== n - 1) throw {message:`Die Auflagenzählung in ghostwriter.yml ist nicht mehr ${n - 1}. Bitte die Seite neu laden.`};
    const cfgText = setProjectFields(cfgFile.text, {current_edition:n});
    const included = ((S.cfg.structure || {}).chapters || []).map((c, i) => `${i + 1} „${c.title || ""}“`).join(", ");
    const md = [`# Auflage ${n}: ${name}`, "", `- Tag: \`${tag}\``, `- Erscheinungsdatum: ${date}`, `- Formate: ${formats.join(", ")}`, "",
      "## Release Notes", "", notes || "Keine Anmerkungen.", "", "## Enthalten", "",
      ((S.idx.chapters || []).filter(c => c.status === "approved").map(c => `Kapitel ${c.number} „${c.title}“`).join(", ") || included), ""].join("\n");
    await GW_PORTS.git.createBranch(branch, S.book.branch);
    await GW_PORTS.git.pushFiles(branch, [{path:"ghostwriter.yml", content:cfgText}, {path:`editions/auflage-${n}.md`, content:md}],
      `Auflage ${n} vorbereitet`, "edition.create");
    await GW_PORTS.git.createPR({head:branch, base:S.book.branch, title:`Auflage ${n}: ${name}`,
      body:`Angelegt mit ${GW_PORTS.agent} (Aktion edition.create).\n\nTag \`${tag}\`, Erscheinungsdatum ${date}, Formate: ${formats.join(", ")}.\n\nRelease Notes: \`editions/auflage-${n}.md\`.\n\nNach der Übernahme baut die Action „Auflage veröffentlichen“ (edition.yml) die Dateien, den Tag und das Release. Veröffentlichte Auflagen bleiben unverändert.`});
    AU.step = "form"; AU.msg = ""; AU.notes = ""; AU.name = ""; AU.tag = "";
    S.msg = {kind:"ok", html:`<b>Auflage ${n} vorbereitet.</b> Das Änderungspaket <a href="https://github.com/${esc(S.owner)}/${esc(S.repo)}/compare/${esc(S.book.branch)}...${esc(branch)}" target="_blank" rel="noopener">ghostwriter/auflagen/${esc(S.book.branch)}/auflage-${n}</a> ist offen. Übernommen wird es in der Buchübersicht; danach baut die Action „Auflage veröffentlichen“ die Dateien und legt Tag und Release an.`};
    return show("project");
  } catch (e) { AU.msg = `<b>Nicht angelegt.</b> ${esc(errText(e))}`; AU.step = "form"; return auflageView(); }
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {auflage:auflageView});
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "edition.create.open": () => auflageOpen(),
  "edition.create": d => auflageCreate(d || {})
});
document.addEventListener("click", async ev => {
  const t = ev.target.closest ? ev.target.closest("[data-au-review],[data-au-create],[data-au-back]") : null; if (!t) return;
  ev.preventDefault();
  if (t.dataset.auReview !== undefined){
    auReadForm(); AU.problems = auCheck();
    if (AU.problems.length){ AU.step = "form"; AU.msg = ""; return auflageView(); }
    AU.step = "confirm"; AU.msg = "";
    return auflageView();
  }
  if (t.dataset.auBack !== undefined){ AU.step = "form"; AU.msg = ""; return auflageView(); }
  const data = {name:AU.name, tag:AU.tag, date:AU.date, formats:AU.formats, notes:AU.notes};
  return act({action:"edition.create", data, text:"Neue Auflage anlegen"});
});
/* Einstiege in der Projektübersicht (#1873 B): Karte, Checkouts und Auflage ohne Chat. Der Haken in
   apps/shared/s06-darstellung.js blendet die Karte nur ein, wenn die App sie kennt (Claude-App: nein). */
GW_PORTS.workCards = async function(){
  if (!S.book) return "";
  const b = (id, label, act, hint) => `<div style="margin:2px 0"><button class="btn" data-act="${act}">${label}</button> <span class="dim" style="font-size:var(--font-12)">${hint}</span></div>`;
  return `<div class="card" style="margin-top:16px"><b>Ohne Chat</b><p class="dim" style="margin:2px 0 6px">Arbeitsmittel, die keinen KI-Dienst brauchen:</p>
    ${b("", "Karte der Schauplätze", "view.map", "Orte mit Lage, Routen je Figur und wer wann wo war")}
    ${b("", "Checkouts", "view.checkouts", "Gegenlesen ausgeben, Rückgabe einchecken, Checkout beenden")}
    ${b("", "Neue Auflage vorbereiten", "edition.create.open", "prüfen, Release Notes bearbeiten, Änderungspaket anlegen")}</div>`;
};
