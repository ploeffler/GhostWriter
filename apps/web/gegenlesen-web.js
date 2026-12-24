/* ---------- Gegenlesen in der eigenen Web-App (#1873 B, checkout.end, checkout.return, checkout.aufbau) ----------
   Auschecken startet die Action „Auschecken zum Gegenlesen“ (runs-web.js). Hier kommt der Rückweg:
   - checkout.end: Checkout ausdrücklich beenden oder abbrechen, mit Grund und als eigene Auswahl mit Bestätigung.
     Wie scripts/checkout.py end: nur `status` und `beendet` ändern sich, alles andere in checkouts.yml bleibt stehen
     (Zeilenänderung statt Neuschreiben, danach Prüfung des Ergebnisses). Nie durch Zeit oder Chatende.
   - checkout.return: Rückgabe einchecken. Die App lädt die Datei (DOCX, PDF, Foto) unter `.ghostwriter/eingang/` in den
     Arbeits-Branch und startet die Action „Rückgabe einchecken“ (`checkin.yml`, scripts/checkin.py). Zuordnung, Befunde
     und Ablage entstehen dort; der Checkout bleibt bestehen.
   - checkout.aufbau: ausgewählte Aufbau-Änderungen einer Rückgabe übernehmen, nur bei beendetem Checkout und nur mit
     ausdrücklicher Bestätigung; die Action führt `checkin.py aufbau … --apply … --confirm` aus (scripts/sections.py).
   Die Widgets „checkouts“ und „rueckgabe“ schicken dieselben Aktionen; ein Klick ohne Grund öffnet hier das Formular. */
const GL = {end:"", msg:"", ids:{}};

function glEntry(entry){ return entry && entry.id ? entry : null; }
/* Bereich wie checkout.py scope_text: „ganzes Buch“ bzw. „Kapitel 3–5“. */
function glScope(entry){
  const ids = chapters().map(c => c.id), chs = ((entry.bereich || {}).chapters) || [];
  if ((entry.bereich || {}).book) return "ganzes Buch";
  const nums = chs.map(c => ids.indexOf(c) + 1).filter(n => n > 0).sort((a, b) => a - b);
  if (!nums.length) return chs.join(", ") || "unbekannt";
  const runs = []; let start = nums[0];
  nums.forEach((n, i) => { const next = nums[i + 1]; if (next !== n + 1){ runs.push(start === n ? String(start) : `${start}–${n}`); start = next; } });
  return "Kapitel " + runs.join(", ");
}
/* Frist wie checkout.py overdue: Tage über der Frist, nie automatisch entsperrt. */
function glDue(entry){
  const frist = String(entry.frist || ""); if (!/^\d{4}-\d{2}-\d{2}$/.test(frist)) return {text:"", late:0};
  const days = Math.floor((Date.now() - Date.parse(frist + "T00:00:00Z")) / 86400000);
  return days > 0 ? {text:`Frist ${deDate(frist)} · ${plural(days, "Tag", "Tage")} über`, late:days} : {text:`Frist ${deDate(frist)}`, late:0};
}
function glRuns(cfg){ return ((cfg && cfg.structure) || {}).chapters || []; }
async function glReturns(id){
  try { return (await GW_PORTS.git.listDir(`checkouts/${id}`, S.readRef)).filter(e => e.dir).map(e => e.name).sort(); } catch (e) { return []; }
}
/* Nur die beabsichtigten Felder ändern (checkout.py end): `status` ersetzen und `beendet` anhängen, sonst nichts. */
function glEndText(text, id, ended){
  const lines = text.split("\n"), idOf = l => { const m = /^\s*-\s+id:\s*(.+?)\s*$/.exec(l); return m ? m[1].replace(/^['"]|['"]$/g, "") : null; };
  const start = lines.findIndex(l => idOf(l) === id);
  if (start < 0) throw {message:`Der Checkout ${id} steht nicht in checkouts.yml.`};
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) if (/^- /.test(lines[i]) || (/^\S/.test(lines[i]) && lines[i].trim())){ end = i; break; }
  const indent = (/^(\s*)/.exec(lines[start])[1]) + "  ";
  let statusLine = -1, beendetLine = -1;
  for (let i = start + 1; i < end; i++){
    if (new RegExp("^" + indent + "status:").test(lines[i])) statusLine = i;
    if (new RegExp("^" + indent + "beendet:").test(lines[i])) beendetLine = i;
  }
  if (statusLine < 0) throw {message:`Der Eintrag ${id} hat keine Statuszeile; bitte im Chat beenden.`};
  if (beendetLine >= 0) throw {message:`Der Checkout ${id} ist schon beendet.`};
  const block = window.jsyaml.dump({beendet:ended}, {lineWidth:-1}).replace(/\n$/, "").split("\n").map(l => indent + l);
  const insertAt = (() => { let i = end; while (i > start + 1 && !lines[i - 1].trim()) i--; return i; })();
  lines.splice(insertAt, 0, ...block);
  lines[statusLine] = `${indent}status: ${ended.abgebrochen ? "abgebrochen" : "beendet"}`;
  return lines.join("\n");
}
/* Ergebnis prüfen: genau ein Eintrag geändert, und dort nur `status` und `beendet`. */
function glEndCheck(before, after, id){
  const a = (window.jsyaml.load(before) || {}).checkouts || [], b = (window.jsyaml.load(after) || {}).checkouts || [];
  if (a.length !== b.length) throw {message:"checkouts.yml ließ sich nicht sicher ändern; bitte im Chat beenden."};
  a.forEach((e, i) => {
    const n = b[i];
    if (JSON.stringify(e) === JSON.stringify(n)) return;
    if (e.id !== id || n.id !== id) throw {message:"checkouts.yml ließ sich nicht sicher ändern; bitte im Chat beenden."};
    const rest = Object.assign({}, n); delete rest.status; delete rest.beendet;
    const old = Object.assign({}, e); delete old.status;
    if (JSON.stringify(rest) !== JSON.stringify(old)) throw {message:"checkouts.yml ließ sich nicht sicher ändern; bitte im Chat beenden."};
  });
}
/* checkout.end: mit Grund sofort ausführen (der zweite Klick im Formular ist die Bestätigung), ohne Grund das Formular zeigen. */
async function glEnd(d){
  const id = String((d && d.id) || ""), reason = String((d && d.reason) || "").trim(), abort = !!(d && d.abort);
  if (!reason){ GL.end = id; GL.msg = ""; return show("checkouts"); }
  busy("Checkout wird beendet …");
  try {
    const work = await prepareWork(), cur = await getFile("checkouts.yml", work, true), text = cur.text;
    const entry = ((window.jsyaml.load(text) || {}).checkouts || []).find(e => e.id === id);
    if (!entry) throw {message:`Der Checkout ${id} steht nicht in checkouts.yml.`};
    if ((entry.status || "ausgecheckt") !== "ausgecheckt") throw {message:`${id} ist schon ${entry.status}.`};
    if (!S.role || !S.role.write) throw {message:"Nur Eigentümer und wer ausgecheckt hat, dürfen einen Checkout beenden."};
    const next = glEndText(text, id, {zeit:new Date().toISOString().replace(/\.\d+Z$/, "Z"), von:S.login || "", grund:reason, abgebrochen:abort});
    glEndCheck(text, next, id);
    const what = `${id} ${abort ? "abgebrochen" : "beendet"}`;
    S.msg = savedMsg(`${what}: ${reason}`, await commit(changed({"checkouts.yml":next}, {"checkouts.yml":text}), what, {action:"checkout.end"}));
  } catch (e) { S.msg = failMsg(e); }
  GL.end = ""; show("checkouts");
}
/* Datei in den Arbeits-Branch legen (binär über git/blobs; pushFiles der Anschlüsse nimmt nur Text). */
async function glPushDatei(branch, path, b64, message, action){
  const base = `/repos/${S.owner}/${S.repo}`, ref = await rest("GET", `${base}/git/ref/heads/${encPath(branch)}`), head = ref.object.sha;
  const parent = await rest("GET", `${base}/git/commits/${head}`);
  const blob = await rest("POST", `${base}/git/blobs`, {content:b64, encoding:"base64"});
  const tree = await rest("POST", `${base}/git/trees`, {base_tree:parent.tree.sha, tree:[{path, mode:"100644", type:"blob", sha:blob.sha}]});
  const msg = message + "\n\n" + GW_PORTS.agent + (action ? `\nGhostWriter-Aktion: ${action}` : "");
  const commit = await rest("POST", `${base}/git/commits`, {message:msg, tree:tree.sha, parents:[head]});
  await rest("PATCH", `${base}/git/refs/heads/${encPath(branch)}`, {sha:commit.sha, force:false});
}
const glB64 = buf => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
const glSafeName = n => String(n || "rueckgabe").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "rueckgabe";
/* checkout.return: Datei ablegen und die Action starten; sie ordnet zu, schreibt Befunde und räumt die Ablage. */
async function glReturn(d){
  const file = d && d.file, id = String((d && d.checkout) || "");
  if (!file) return "Bitte eine Rückgabe wählen (DOCX, PDF, Foto oder Scan).";
  if (file.size > 20 * 1024 * 1024) return "Die Datei ist größer als 20 MB. Bitte im Chat mit GhostWriter einchecken.";
  needWrite(); busy("Rückgabe wird abgelegt …");
  try {
    const work = await prepareWork(), path = `.ghostwriter/eingang/${glSafeName(file.name)}`;
    await glPushDatei(work, path, glB64(await file.arrayBuffer()), `Rückgabe ${file.name} abgelegt (Einchecken startet)`, "checkout.return");
    await GW_PORTS.git.dispatch("checkin.yml", work, {aufgabe:"einchecken", dateien:path, checkout:id, ordner:"", ids:"", dry_run:"false"});
    GL.msg = `<b>Rückgabe abgelegt, Einchecken gestartet.</b> Die Action ordnet die Seiten zu und schreibt die Befunde; das Ergebnis erscheint als Änderungspaket und unter <button class="link" data-act="gl-runs">Ausgabe und Läufe</button>. Der Checkout bleibt bestehen, bis du ihn beendest.`;
  } catch (e) { GL.msg = `<b>Nicht eingecheckt.</b> ${esc(errText(e))}`; }
  return "";
}
/* checkout.aufbau: Auswahl der Rückgabe übernehmen (nur bei beendetem Checkout, nur mit Bestätigung). */
async function glAufbau(d){
  const folder = String((d && d.folder) || ""), ids = Array.isArray(d && d.ids) ? d.ids.map(String) : String((d && d.ids) || "").split(",").map(x => x.trim()).filter(Boolean);
  if (!/^checkouts\/GW-[A-Z0-9]{4}\/rueckgabe-[\d-]+$/.test(folder)) return "Bitte eine Rückgabe wählen.";
  if (!ids.length) return "Bitte mindestens eine Aufbau-Änderung auswählen.";
  needWrite(); busy("Aufbau-Änderungen werden übernommen …");
  try {
    const work = await prepareWork();
    await GW_PORTS.git.dispatch("checkin.yml", work, {aufgabe:"aufbau", dateien:"", checkout:"", ordner:folder, ids:ids.join(","), dry_run:"false"});
    GL.msg = `<b>Übernahme gestartet.</b> Die Action führt <code>checkin.py aufbau</code> aus und committet das Ergebnis auf dem Arbeits-Branch; den Stand siehst du unter <button class="link" data-act="gl-runs">Ausgabe und Läufe</button>. Das Buch selbst ändert sich erst mit „Buchänderungen übernehmen“.`;
  } catch (e) { GL.msg = `<b>Nicht gestartet.</b> ${esc(errText(e))}`; }
  return "";
}
async function glReturnReport(folder){
  try { return window.jsyaml.load((await getFile(folder + "/rueckgabe.yml", S.readRef, true)).text) || {}; } catch (e) { return null; }
}
async function checkoutsView(){
  if (!S.book){ S.msg = {kind:"info", html:esc("Das Gegenlesen gehört zu einem Buch. Öffne zuerst ein Buch.")}; return show("library"); }
  S.chap = null; S.sec = null; crumbs(); busy("Checkouts werden gelesen …");
  const file = await getFile("checkouts.yml", S.readRef, true).catch(() => null);
  const all = file ? ((window.jsyaml.load(file.text) || {}).checkouts || []) : [], cos = all.filter(e => e && e.id);
  const canEnd = !!(S.role && S.role.write);
  const rows = [];
  for (const e of cos.slice().reverse()){
    const due = glDue(e), open = (e.status || "ausgecheckt") === "ausgecheckt", rets = await glReturns(e.id);
    const retRows = [];
    for (const r of rets){
      const report = await glReturnReport(`checkouts/${e.id}/${r}`), aufbau = (report && report.aufbau) || [], todo = aufbau.filter(a => (a.status || "offen") === "offen");
      const boxes = todo.map(a => `<label style="display:block;font-size:var(--font-13)"><input type="checkbox" data-gl-aufbau="${esc(a.id)}" data-gl-folder="checkouts/${esc(e.id)}/${esc(r)}"> ${esc(a.art || "")} · ${esc(a.titel || a.alt || a.abschnitt || "")}</label>`).join("");
      retRows.push(`<li><div><b>${esc(r)}</b> <span class="w">· ${esc((report && report.datum) ? deDate(report.datum) : "")}${report && report.art ? " · " + esc(report.art) : ""}</span></div>
        <div class="dim" style="font-size:var(--font-12)">${esc(plural((report && report.befunde) || 0, "Befund", "Befunde"))}${aufbau.length ? ` · ${plural(aufbau.length, "Aufbau-Änderung", "Aufbau-Änderungen")}, ${todo.length} offen` : ""}</div>
        <div style="margin-top:4px"><button class="btn" data-act="checkin" data-f="${esc(`checkouts/${e.id}/${r}`)}">Rückgabe ansehen</button></div>
        ${boxes ? `<div style="margin-top:6px"><div class="dim" style="font-size:var(--font-12)">${open ? "Erst den Checkout beenden, dann lassen sich Aufbau-Änderungen übernehmen." : "Auswählen, was übernommen wird (nur mit Bestätigung):"}</div>${boxes}
          <button class="btn" data-gl-aufbau-start="${esc(`checkouts/${e.id}/${r}`)}" ${open || !canEnd ? "disabled" : ""}>Ausgewählte Aufbau-Änderungen übernehmen</button></div>` : ""}</li>`);
    }
    const endForm = GL.end === e.id ? `<form data-gl-end="${esc(e.id)}" style="margin-top:8px">
        <div style="margin:4px 0"><input class="in" name="reason" placeholder="Grund (Pflicht), z. B. „Gegenlesen abgeschlossen“" style="max-width:460px"></div>
        <label style="font-size:var(--font-13)"><input type="checkbox" name="abort"> abbrechen statt beenden (nichts übernommen)</label>
        <div style="margin-top:6px"><button class="btn pri" data-gl-end-go="${esc(e.id)}">Ja, ${esc(e.id)} beenden</button> <button class="btn" data-gl-end-cancel>Zurück</button></div>
        <div class="dim" style="font-size:var(--font-12);margin-top:4px">Die Sperre fällt damit für alle Abschnitte des Bereichs. Freigaben ändert das nicht.</div></form>` : "";
    rows.push(`<li style="margin-bottom:14px"><div><b>${esc(e.id)}</b> <span class="w">· ${esc(glScope(e))} · ${open ? "ausgecheckt" : esc(e.status || "")}${e.gegenleser ? " an " + esc(e.gegenleser) : ""}${e.zeit ? " seit " + esc(deDate(e.zeit)) : ""}</span></div>
      ${due.text ? `<div class="dim" style="font-size:var(--font-12)${due.late ? ";color:var(--err)" : ""}">${esc(due.text)}</div>` : ""}
      <div style="margin-top:4px">${open && canEnd ? `<button class="btn" data-gl-end-open="${esc(e.id)}">Checkout beenden</button>` : ""}
        <label class="btn" style="cursor:pointer">Rückgabe einchecken<input type="file" hidden data-gl-return="${esc(e.id)}" accept=".docx,.pdf,.jpg,.jpeg,.png,.tif,.tiff,.bmp,.webp"></label></div>
      ${endForm}${retRows.length ? `<ul style="margin:8px 0 0;padding-left:18px">${retRows.join("")}</ul>` : ""}</li>`);
  }
  const html = `<div class="one"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:var(--font-20)">Checkouts<span class="dim" style="font-size:var(--font-14);font-weight:400"> · ${esc(S.book.title_short || S.book.title || "")}</span></b><span><button class="btn" data-act="gl-runs">Ausgabe und Läufe</button> <button class="btn" data-go="project">Zurück</button></span></div>
    ${GL.msg ? `<div class="note info" role="status" style="margin-bottom:10px">${GL.msg}</div>` : ""}${msgBox()}
    <section class="card"><b>Bereiche zum Gegenlesen</b><p class="dim" style="margin:6px 0">Auschecken sperrt einen Bereich und baut DOCX und PDF; <button class="link" data-act="checkout.start">Auschecken zum Gegenlesen</button>. Eine Rückgabe (DOCX, PDF, Foto) wird über die Kennung dem Checkout zugeordnet; der Checkout bleibt bestehen, bis du ihn ausdrücklich beendest. Beenden, Einchecken und Übernehmen sind eigene Schritte mit Bestätigung.</p>
      ${cos.length ? `<ul style="margin:0;padding-left:18px">${rows.join("")}</ul>` : '<p class="dim">Kein Checkout in diesem Buch.</p>'}</section></div>`;
  $("app").innerHTML = html; crumbs(); window.scrollTo(0, 0);
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {checkouts:checkoutsView});
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "checkout.end": d => glEnd(d || {}),
  "checkout.return": d => glReturn(d || {}),
  "checkout.aufbau": d => glAufbau(d || {}),
  "view.checkouts": () => { GL.msg = ""; GL.end = ""; return checkoutsView(); },
  "gl-runs": () => runsView()
});
document.addEventListener("click", async ev => {
  const t = ev.target.closest ? ev.target.closest("[data-act],[data-gl-end-open],[data-gl-end-go],[data-gl-end-cancel],[data-gl-aufbau-start]") : null; if (!t) return;
  if (t.dataset.glEndOpen){ ev.preventDefault(); GL.end = t.dataset.glEndOpen; GL.msg = ""; return checkoutsView(); }
  if (t.dataset.glEndCancel){ ev.preventDefault(); GL.end = ""; return checkoutsView(); }
  if (t.dataset.glEndGo){
    ev.preventDefault(); const id = t.dataset.glEndGo, form = t.closest("form"), reason = ((form.querySelector('[name="reason"]') || {}).value || "").trim(), abort = !!(form.querySelector('[name="abort"]') || {}).checked;
    if (!reason){ GL.msg = "Bitte einen Grund angeben."; return checkoutsView(); }
    t.disabled = true; t.textContent = "Wird beendet …"; return glEnd({id, reason, abort});
  }
  if (t.dataset.glAufbauStart){
    ev.preventDefault(); const folder = t.dataset.glAufbauStart, ids = [...document.querySelectorAll("[data-gl-aufbau]")].filter(x => x.checked && x.dataset.glFolder === folder).map(x => x.dataset.glAufbau);
    const problem = await glAufbau({folder, ids}); if (problem){ GL.msg = esc(problem); return checkoutsView(); }
    return checkoutsView();
  }
});
document.addEventListener("change", async ev => {
  const i = ev.target.closest ? ev.target.closest("[data-gl-return]") : null; if (!i || !i.files || !i.files.length) return;
  const problem = await glReturn({file:i.files[0], checkout:i.dataset.glReturn}); if (problem) GL.msg = esc(problem);
  return checkoutsView();
});
