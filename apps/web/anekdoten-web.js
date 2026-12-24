/* ---------- Anekdoten in der eigenen Web-App (#951 Gruppe 3, 1.9.4; Einbau 2.0.0, #1873) ----------
   Erfasst eigene Erlebnisse im Original unter `anekdoten/`, merkt sie für einen Abschnitt vor, zeigt offene
   Platzhalter und hält den Einbau fest (`anecdote.use`): Fassung, Wahrheitsgehalt, Ersetzungen und Einverständnis
   wie in `scripts/anekdoten.py use`. Der Text im Abschnitt entsteht als Vorschlag im Chat; die App schreibt kein
   Manuskript. */
const ANEK_FASSUNG = [["anonymisiert", "anonymisiert"], ["abgewandelt", "abgewandelt"], ["original", "original (mit Einverständnis)"]];
const ANEK_WAHRHEIT = [["woertlich", "wörtlich (belegt)"], ["frei", "frei erzählt (Kern wahr)"], ["anlass", "nur als Anlass (fiktionalisiert)"]];
const ANEK_EINVERSTAENDNIS = [["anonymisiert", "Personen anonymisiert"], ["liegt_vor", "Einverständnis liegt vor"], ["nicht_noetig", "nicht nötig (Begründung nötig)"]];
function anekOptions(list, selected){
  return list.map(([v, l]) => `<option value="${v}"${v === selected ? " selected" : ""}>${esc(l)}</option>`).join("");
}
function anekSectionOptions(selected){
  const out = [];
  chapters().forEach((c, ci) => (c.sections || []).forEach((s, si) => {
    out.push(`<option value="${esc(s.id)}"${s.id === selected ? " selected" : ""}>${ci + 1}.${si + 1} ${esc(s.title)}</option>`);
  }));
  return out.join("");
}
function anekSectionLabel(id){
  for (const [ci, c] of chapters().entries()){
    const si = (c.sections || []).findIndex(s => s.id === id);
    if (si >= 0) return `${ci + 1}.${si + 1} ${c.sections[si].title}`;
  }
  return String(id || "");
}

async function kiAnekdotenData(){
  let files = [];
  try { files = (await listDir("anekdoten", S.readRef)).filter(e => /^anek-[0-9]{3,}(-[a-z0-9-]+)?\.yml$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name)); } catch (e) {}
  const out = [];
  for (const e of files){
    try { const d = window.jsyaml.load((await getFile(e.path || `anekdoten/${e.name}`, S.readRef, true)).text) || {}; out.push(Object.assign({file:e.name}, d)); } catch (err) {}
  }
  return out;
}
function kiAnekdotenNextId(items){
  const max = Math.max(0, ...(items || []).map(a => Number((/^anek-(\d+)/.exec(a.id || "") || [])[1]) || 0));
  return "anek-" + String(max + 1).padStart(3, "0");
}
function kiAnekdotenInputs(form, id){
  const val = n => ((form.querySelector(`[name="${n}"]`) || {}).value || "").trim();
  const titel = val("titel"), text = val("text");
  if (!titel) return {problem:"Bitte einen Titel angeben."};
  if (!text) return {problem:"Bitte das Erlebnis im Originaltext angeben."};
  const personen = val("personen").split(/\n/).map(x => x.trim()).filter(Boolean).map(x => { const m = /^([^:]+):\s*(.*)$/.exec(x); return m ? {name:m[1].trim(), rolle:m[2].trim()} : {name:x}; });
  const data = {id, titel, text, erfasst_am:new Date().toISOString().slice(0, 10), von:S.login || ""};
  if (val("kurzfassung")) data.kurzfassung = val("kurzfassung");
  if (personen.length) data.personen = personen;
  if (val("ort")) data.ort = val("ort");
  if (val("zeit")) data.zeit = val("zeit");
  const themen = val("themen").split(/[,;]/).map(x => x.trim()).filter(Boolean); if (themen.length) data.themen = themen;
  if (val("quelle")) data.quelle = val("quelle");
  return {data};
}
async function kiAnekdoteCapture(form, id){
  const {data, problem} = kiAnekdotenInputs(form, id); if (problem) return problem;
  await commit([{path:`anekdoten/${id}.yml`, content:window.jsyaml.dump(data, {lineWidth:-1})}], `Anekdote „${data.titel}“ erfasst`, {action:"anecdote.capture"});
  KI.msg = `Anekdote ${id} erfasst. Sie steht nur im Buch, nicht in Leser-Ansichten oder Auflagen.`;
  return "";
}
async function kiAnekdotePlan(id, section){
  if (!id || !section) return "Anekdote und Abschnitt fehlen.";
  const path = `anekdoten/${id}.yml`;
  let data = {}; try { data = window.jsyaml.load((await getFile(path, S.readRef, true)).text) || {}; } catch (e) {}
  if (!data.id) return "Anekdote nicht gefunden.";
  data.eingeplant_fuer = section;
  await commit([{path, content:window.jsyaml.dump(data, {lineWidth:-1})}], `Anekdote ${id} für Abschnitt ${section} vorgemerkt`, {action:"anecdote.plan"});
  KI.msg = `${id} ist für ${section} vorgemerkt.`;
  return "";
}
/* Einbau festhalten wie `anekdoten.py use`: Prüfungen und Hinweise wörtlich wie im Skript, der Text bleibt unberührt */
function anekUseCheck(entry, data, book){
  if (!data.section) return {problem:"Bitte einen Abschnitt wählen."};
  for (const u of entry.verwendungen || [])
    if (u.abschnitt === data.section && u.buch === book) return {problem:`Schon in ${anekSectionLabel(data.section)} verwendet (${u.am}); nichts doppelt festhalten.`};
  const warnings = (entry.verwendungen || []).map(u => `Schon verwendet: ${u.buch}, ${anekSectionLabel(u.abschnitt)} (${u.fassung}, ${u.am})`);
  if (data.fassung === "original" && data.einverstaendnis === "anonymisiert")
    return {problem:"Fassung „original“ kann nicht „anonymisiert“ sein: Einverständnis „liegt vor“ oder „nicht nötig“ mit Begründung wählen."};
  if (data.einverstaendnis === "nicht_noetig" && !data.notiz) return {problem:"„nicht nötig“ braucht eine Begründung."};
  for (const r of data.ersetzungen) if (!r.original || !r.im_buch) return {problem:"Ersetzung als „Original=Im Buch“ angeben."};
  if (data.fassung !== "original" && !data.ersetzungen.length && (entry.personen || []).length)
    warnings.push("Keine Ersetzungen angegeben, obwohl der Eintrag Personen nennt: Namen im Text prüfen.");
  return {warnings};
}
function anekUseEntry(entry, data, book, am){
  const use = {abschnitt:data.section, buch:book, fassung:data.fassung, wahrheit:data.wahrheit};
  if (data.ersetzungen.length) use.ersetzungen = data.ersetzungen;
  use.einverstaendnis = Object.assign({stand:data.einverstaendnis}, data.notiz ? {notiz:data.notiz} : {});
  use.am = am;
  const out = Object.assign({}, entry, {verwendungen:(entry.verwendungen || []).concat([use]), eingeplant_fuer:null});
  return out;
}
async function kiAnekdoteUse(form, id){
  const val = n => ((form.querySelector(`[name="${n}"]`) || {}).value || "").trim();
  const path = `anekdoten/${id}.yml`;
  let entry = {}; try { entry = window.jsyaml.load((await getFile(path, S.readRef, true)).text) || {}; } catch (e) {}
  if (!entry.id) return "Anekdote nicht gefunden.";
  const ersetzungen = val("ersetzungen").split(/\n/).map(x => x.trim()).filter(Boolean).map(x => {
    const i = x.indexOf("="); return i < 0 ? {original:"", im_buch:""} : {original:x.slice(0, i).trim(), im_buch:x.slice(i + 1).trim()};
  });
  const data = {section:val("abschnitt"), fassung:val("fassung") || "anonymisiert", wahrheit:val("wahrheit") || "frei",
    einverstaendnis:val("einverstaendnis") || "anonymisiert", notiz:val("notiz"), ersetzungen};
  const book = ((S.cfg.project || {}).title_short || (S.cfg.project || {}).working_title || (S.cfg.project || {}).title || S.repo || "");
  const check = anekUseCheck(entry, data, book); if (check.problem) return check.problem;
  const next = anekUseEntry(entry, data, book, new Date().toISOString().slice(0, 10));
  await commit([{path, content:window.jsyaml.dump(next, {lineWidth:-1})}], `Anekdote „${entry.titel || id}“ für Abschnitt ${anekSectionLabel(data.section)} verwendet`, {action:"anecdote.use"});
  KI.msg = `Einbau für ${anekSectionLabel(data.section)} festgehalten.` + (check.warnings.length ? " " + check.warnings.join(" ") : "")
    + " Der Text im Abschnitt entsteht als Vorschlag im Chat; die App schreibt kein Manuskript.";
  return "";
}
async function kiAnekdotenMarkers(){
  await loadSecFiles(allSecs(), "Abschnitte werden geprüft");
  const out = [];
  for (const {c, s} of allSecs()){
    const t = (cached(s.path) || {}).text || "", ms = msOf(t);
    for (const m of ms.matchAll(/\[PLATZHALTER-ANEKDOTE(?::\s*([^\]]+))?\]/g)) out.push({section:s.id, title:s.title, hint:(m[1] || "").trim()});
  }
  return out;
}
function anekUseForm(a){
  const sec = a.eingeplant_fuer || "";
  return `<form data-ki-anek-use="${esc(a.id)}" style="margin-top:8px;border-top:0.5px solid var(--border);padding-top:8px">
    <p class="dim" style="margin:0 0 6px;font-size:var(--font-12)">Einbau festhalten: Fassung, Wahrheitsgehalt, Ersetzungen und Einverständnis. Der Text im Abschnitt entsteht als Vorschlag im Chat.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><select class="in" name="abschnitt" style="max-width:320px">${anekSectionOptions(sec)}</select>
      <select class="in" name="fassung" style="max-width:220px">${anekOptions(ANEK_FASSUNG, "anonymisiert")}</select>
      <select class="in" name="wahrheit" style="max-width:240px">${anekOptions(ANEK_WAHRHEIT, "frei")}</select>
      <select class="in" name="einverstaendnis" style="max-width:260px">${anekOptions(ANEK_EINVERSTAENDNIS, "anonymisiert")}</select></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><input class="in" name="notiz" placeholder="Begründung (bei „nicht nötig“)" style="max-width:360px"></div>
    <textarea class="in" name="ersetzungen" rows="2" placeholder="Ersetzungen, je Zeile Original=Im Buch" style="width:100%;max-width:520px;margin-top:6px"></textarea>
    <button class="btn pri" data-ki-anek-use-save="${esc(a.id)}" style="margin-top:6px">Einbau festhalten</button></form>`;
}
async function kiAnekdotenPanel(){
  const items = await kiAnekdotenData(), markers = await kiAnekdotenMarkers(), next = kiAnekdotenNextId(items);
  const list = items.length ? items.map(a => `<details style="margin:6px 0"><summary><b>${esc(a.titel || a.id)}</b> <span class="dim">· ${esc(a.id)}${a.eingeplant_fuer ? ` · vorgemerkt für ${esc(a.eingeplant_fuer)}` : ""}${a.verwendungen && a.verwendungen.length ? " · verwendet" : ""}</span></summary><p style="white-space:pre-wrap;font-size:var(--font-13)">${esc(a.text || "")}</p><p class="dim" style="font-size:var(--font-12)">${[a.ort, a.zeit, (a.themen || []).join(", ")].filter(Boolean).map(x => esc(x)).join(" · ")}</p>${(a.verwendungen || []).map(u => `<p class="dim" style="font-size:var(--font-12)">verwendet in ${esc(anekSectionLabel(u.abschnitt))} · ${esc(u.fassung)} · ${esc(u.wahrheit)} · ${esc(u.am)}</p>`).join("")}${anekUseForm(a)}</details>`).join("")
    : '<p class="dim">Noch keine Anekdote erfasst.</p>';
  const capture = `<section class="card"><b>Anekdote erfassen</b><p class="dim" style="margin:6px 0">Im Original mit echten Namen, Orten und Zeit. Anonymisiert oder abgewandelt wird erst beim Einbau im Chat.</p>
    <form data-ki-anek="capture"><div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0"><input class="in" name="titel" placeholder="Titel" style="max-width:320px"><input class="in" name="ort" placeholder="Ort" style="max-width:180px"><input class="in" name="zeit" placeholder="Zeit (ungenau erlaubt)" style="max-width:200px"></div>
    <textarea class="in" name="text" rows="5" placeholder="Das Erlebnis im Originaltext" style="width:100%;max-width:760px"></textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><input class="in" name="kurzfassung" placeholder="Kurzfassung (optional)" style="max-width:320px"><input class="in" name="themen" placeholder="Themen (Komma)" style="max-width:260px"><input class="in" name="quelle" placeholder="Quelle (optional)" style="max-width:220px"></div>
    <textarea class="in" name="personen" rows="2" placeholder="Personen, je Zeile Name: Rolle" style="width:100%;max-width:760px;margin-top:6px"></textarea>
    <button class="btn pri" data-ki-anek-save style="margin-top:6px">Anekdote ${esc(next)} erfassen</button></form></section>`;
  const markerRows = markers.length ? markers.map(m => `<tr><td><code>${esc(m.section)}</code></td><td>${esc(m.title)}</td><td class="dim">${esc(m.hint || "ohne Hinweis")}</td></tr>`).join("") : '<tr><td colspan="3" class="dim">Keine offenen Anekdoten-Platzhalter.</td></tr>';
  return `<section class="card"><b>Anekdoten</b>${list}</section>${capture}
    <section class="card"><b>Offene Platzhalter</b><table class="kv"><thead><tr><th>Abschnitt</th><th>Titel</th><th>Hinweis</th></tr></thead><tbody>${markerRows}</tbody></table><p class="dim" style="font-size:var(--font-12);margin-top:6px">Der Einbau hält Fassung, Wahrheit und Einverständnis fest; der Text im Abschnitt entsteht als Vorschlag im Chat.</p></section>`;
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "anecdote.capture": d => { KI.tab = "anekdoten"; KI.msg = ""; return kiView(); },
  "anecdote.show": () => { KI.tab = "anekdoten"; KI.msg = ""; return kiView(); },
  "anecdote.suggest": () => { KI.tab = "anekdoten"; KI.msg = ""; return kiView(); },
  "anecdote.use": d => { KI.tab = "anekdoten"; KI.msg = ""; return kiView(); },
  "anecdote.plan": d => { KI.tab = "anekdoten"; KI.msg = ""; if (d && d.id && (d.section || d.section_id)) return kiAnekdotePlan(d.id, d.section || d.section_id).then(p => { if (p) S.msg = {kind:"warn", html:esc(p)}; return kiView(); }); return kiView(); }
});
document.addEventListener("click", async ev => {
  const use = ev.target.closest && ev.target.closest("[data-ki-anek-use-save]");
  if (use){
    ev.preventDefault();
    try {
      const problem = await kiAnekdoteUse(use.closest("form") || document, use.dataset.kiAnekUseSave || "");
      if (problem) S.msg = {kind:"warn", html:esc(problem)};
      await kiView();
    } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; await kiView(); }
    return;
  }
  const save = ev.target.closest && ev.target.closest("[data-ki-anek-save]");
  if (!save) return;
  ev.preventDefault();
  try {
    const items = await kiAnekdotenData(), problem = await kiAnekdoteCapture(save.closest("form") || document, kiAnekdotenNextId(items));
    if (problem) S.msg = {kind:"warn", html:esc(problem)};
    await kiView();
  } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; await kiView(); }
});
