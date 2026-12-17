/* ---------- Anekdoten in der eigenen Web-App (#951 Gruppe 3, 1.9.4) ----------
   Erfasst eigene Erlebnisse im Original unter `anekdoten/`, merkt sie für einen Abschnitt vor und zeigt offene
   Platzhalter. Der Einbau in den Manuskripttext bleibt im Chat: Dort werden Fassung, Wahrheit und Einverständnis
   ausdrücklich gewählt. */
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
async function kiAnekdotenMarkers(){
  await loadSecFiles(allSecs(), "Abschnitte werden geprüft");
  const out = [];
  for (const {c, s} of allSecs()){
    const t = (cached(s.path) || {}).text || "", ms = msOf(t);
    for (const m of ms.matchAll(/\[PLATZHALTER-ANEKDOTE(?::\s*([^\]]+))?\]/g)) out.push({section:s.id, title:s.title, hint:(m[1] || "").trim()});
  }
  return out;
}
async function kiAnekdotenPanel(){
  const items = await kiAnekdotenData(), markers = await kiAnekdotenMarkers(), next = kiAnekdotenNextId(items);
  const list = items.length ? items.map(a => `<details style="margin:6px 0"><summary><b>${esc(a.titel || a.id)}</b> <span class="dim">· ${esc(a.id)}${a.eingeplant_fuer ? ` · vorgemerkt für ${esc(a.eingeplant_fuer)}` : ""}${a.verwendungen && a.verwendungen.length ? " · verwendet" : ""}</span></summary><p style="white-space:pre-wrap;font-size:var(--font-13)">${esc(a.text || "")}</p><p class="dim" style="font-size:var(--font-12)">${[a.ort, a.zeit, (a.themen || []).join(", ")].filter(Boolean).map(x => esc(x)).join(" · ")}</p></details>`).join("")
    : '<p class="dim">Noch keine Anekdote erfasst.</p>';
  const capture = `<section class="card"><b>Anekdote erfassen</b><p class="dim" style="margin:6px 0">Im Original mit echten Namen, Orten und Zeit. Anonymisiert oder abgewandelt wird erst beim Einbau im Chat.</p>
    <form data-ki-anek="capture"><div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0"><input class="in" name="titel" placeholder="Titel" style="max-width:320px"><input class="in" name="ort" placeholder="Ort" style="max-width:180px"><input class="in" name="zeit" placeholder="Zeit (ungenau erlaubt)" style="max-width:200px"></div>
    <textarea class="in" name="text" rows="5" placeholder="Das Erlebnis im Originaltext" style="width:100%;max-width:760px"></textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><input class="in" name="kurzfassung" placeholder="Kurzfassung (optional)" style="max-width:320px"><input class="in" name="themen" placeholder="Themen (Komma)" style="max-width:260px"><input class="in" name="quelle" placeholder="Quelle (optional)" style="max-width:220px"></div>
    <textarea class="in" name="personen" rows="2" placeholder="Personen, je Zeile Name: Rolle" style="width:100%;max-width:760px;margin-top:6px"></textarea>
    <button class="btn pri" data-ki-anek-save style="margin-top:6px">Anekdote ${esc(next)} erfassen</button></form></section>`;
  const markerRows = markers.length ? markers.map(m => `<tr><td><code>${esc(m.section)}</code></td><td>${esc(m.title)}</td><td class="dim">${esc(m.hint || "ohne Hinweis")}</td></tr>`).join("") : '<tr><td colspan="3" class="dim">Keine offenen Anekdoten-Platzhalter.</td></tr>';
  return `<section class="card"><b>Anekdoten</b>${list}</section>${capture}
    <section class="card"><b>Offene Platzhalter</b><table class="kv"><thead><tr><th>Abschnitt</th><th>Titel</th><th>Hinweis</th></tr></thead><tbody>${markerRows}</tbody></table><p class="dim" style="font-size:var(--font-12);margin-top:6px">Der Einbau mit Fassung, Wahrheit und Einverständnis bleibt im Chat.</p></section>`;
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "anecdote.capture": d => { KI.tab = "anekdoten"; KI.msg = ""; return kiView(); },
  "anecdote.show": () => { KI.tab = "anekdoten"; KI.msg = ""; return kiView(); },
  "anecdote.suggest": () => { KI.tab = "anekdoten"; KI.msg = ""; return kiView(); },
  "anecdote.plan": d => { KI.tab = "anekdoten"; KI.msg = ""; if (d && d.id && (d.section || d.section_id)) return kiAnekdotePlan(d.id, d.section || d.section_id).then(p => { if (p) S.msg = {kind:"warn", html:esc(p)}; return kiView(); }); return kiView(); }
});
document.addEventListener("click", async ev => {
  const save = ev.target.closest && ev.target.closest("[data-ki-anek-save]");
  if (!save) return;
  ev.preventDefault();
  try {
    const items = await kiAnekdotenData(), problem = await kiAnekdoteCapture(save.closest("form") || document, kiAnekdotenNextId(items));
    if (problem) S.msg = {kind:"warn", html:esc(problem)};
    await kiView();
  } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; await kiView(); }
});
