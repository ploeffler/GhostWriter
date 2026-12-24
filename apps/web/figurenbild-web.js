/* ---------- Figurenbilder in der eigenen Web-App (#951 Gruppe 3, 1.9.4) ----------
   Zeigt die abgelegten Varianten je Figur, wählt eine Variante (nur Idee oder gewählt, nie Referenzfreigabe) und
   speichert den Bildstil. Neue Bilder entstehen weiterhin im Chat; die App startet keinen Bilddienst. */
const KI_FIG_STATUS = ["idee", "gewaehlt"];
const KI_FIG_MEDIA = [["", "nicht festgelegt"], ["foto", "fotorealistisch"], ["comic", "Comic"], ["illustration", "Illustration"], ["aquarell", "Aquarell"], ["frei", "frei beschrieben"]];
async function kiFigurenData(){
  const out = [];
  for (const c of charItems()){
    let data = {figur:c.id, bilder:[]};
    try { data = window.jsyaml.load((await getFile(`characters/${c.id}/bilder.yml`, S.readRef, true)).text) || data; } catch (e) {}
    out.push({id:c.id, name:c.name || c.id, path:c.path, bilder:Array.isArray(data.bilder) ? data.bilder : []});
  }
  return out;
}
async function kiFigurenStyle(){
  try { return window.jsyaml.load((await getFile("images/stil.yml", S.readRef, true)).text) || {}; } catch (e) { return {}; }
}
function kiFigurenPickInputs(figure, image, status){
  if (!figure || !image) return {problem:"Figur und Bild fehlen."};
  if (!KI_FIG_STATUS.includes(status)) return {problem:"Nur „Idee“ oder „Gewählt“ ist in der App möglich; die Referenzfreigabe bleibt ein eigener Schritt."};
  return {figure, image, status};
}
async function kiFigurenPick(figure, image, status){
  const {problem} = kiFigurenPickInputs(figure, image, status); if (problem) return problem;
  const path = `characters/${figure}/bilder.yml`;
  let data = {};
  try { data = window.jsyaml.load((await getFile(path, S.readRef, true)).text) || {}; } catch (e) {}
  const hit = (data.bilder || []).find(i => i.id === image);
  if (!hit) return "Bild nicht gefunden. Bitte die Figurenbilder neu laden.";
  hit.status = status;
  await commit([{path, content:window.jsyaml.dump(data, {lineWidth:-1})}], `Figurenbild ${image} für „${figure}“ auf ${status} gesetzt`, {action:"figurenbild.pick"});
  KI.msg = `${image} ist jetzt „${status}“. Eine Referenzfreigabe ist damit nicht erteilt.`;
  return "";
}
function kiFigurenStyleInputs(form){
  const val = n => ((form.querySelector(`[name="${n}"]`) || {}).value || "").trim();
  const style = {};
  const medium = val("medium"); if (medium) style.medium = medium;
  for (const k of ["realismus", "farbigkeit", "licht", "ausschnitt", "hintergrund", "freitext"]){ const v = val(k); if (v) style[k] = v; }
  for (const k of ["merkmale", "ausschluesse"]){ const v = val(k); if (v) style[k] = v.split(/[,;]/).map(x => x.trim()).filter(Boolean); }
  if (!Object.keys(style).length) return {problem:"Mindestens ein Stilfeld ausfüllen."};
  return {style};
}
async function kiFigurenStyleSave(form){
  const {style, problem} = kiFigurenStyleInputs(form); if (problem) return problem;
  let old = {}; try { old = window.jsyaml.load((await getFile("images/stil.yml", S.readRef, true)).text) || {}; } catch (e) {}
  const merged = Object.assign({}, old, style);
  await commit([{path:"images/stil.yml", content:window.jsyaml.dump(merged, {lineWidth:-1})}], "Bildstil des Buchs gespeichert", {action:"figurenbild.stil.save"});
  KI.msg = "Bildstil gespeichert. Er gilt für neue Figurenbilder.";
  return "";
}
async function kiFigurenPanel(){
  const items = await kiFigurenData(), style = await kiFigurenStyle();
  const rows = items.map(c => {
    const variants = c.bilder.length ? c.bilder.map(b => `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:4px 0;font-size:var(--font-13)"><code>${esc(b.id)}</code> <span class="res ${b.status === "gewaehlt" ? "passed" : ""}">${esc(b.status || "idee")}</span><span class="dim">${esc((b.prompt || "").slice(0, 90))}${(b.prompt || "").length > 90 ? " …" : ""}</span>${b.status !== "gewaehlt" ? `<button class="btn" data-ki-fig-pick data-figure="${esc(c.id)}" data-image="${esc(b.id)}" data-status="gewaehlt">Als gewählt</button>` : ""}${b.status !== "idee" ? `<button class="btn" data-ki-fig-pick data-figure="${esc(c.id)}" data-image="${esc(b.id)}" data-status="idee">Als Idee</button>` : ""}</div>`).join("")
      : '<p class="dim" style="font-size:var(--font-13);margin:4px 0">Noch keine Variante. Neue Bilder entstehen im Chat.</p>';
    return `<details style="margin:8px 0"><summary><b>${esc(c.name)}</b> <span class="dim">· ${c.bilder.length} Variante${c.bilder.length === 1 ? "" : "n"}</span></summary>${variants}</details>`;
  }).join("");
  const styleForm = `<form data-ki-fig-style><div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0"><label class="dim">Medium</label><select class="in" name="medium" style="max-width:200px">${kiOptions(KI_FIG_MEDIA, style.medium || "")}</select></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">${[["realismus", "Realismus"], ["farbigkeit", "Farbigkeit"], ["licht", "Licht"], ["ausschnitt", "Ausschnitt"], ["hintergrund", "Hintergrund"]].map(([k, label]) => `<input class="in" name="${k}" value="${esc(style[k] || "")}" placeholder="${label}" style="max-width:220px">`).join("")}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><input class="in" name="merkmale" value="${esc((style.merkmale || []).join(", "))}" placeholder="Merkmale (Komma)" style="max-width:320px"><input class="in" name="ausschluesse" value="${esc((style.ausschluesse || []).join(", "))}" placeholder="Ausschlüsse (Komma)" style="max-width:320px"></div>
    <textarea class="in" name="freitext" rows="2" placeholder="Freitext" style="width:100%;max-width:760px;margin-top:6px">${esc(style.freitext || "")}</textarea>
    <button class="btn" data-ki-fig-style-save style="margin-top:6px">Bildstil speichern</button></form>`;
  return `<section class="card"><b>Figurenbilder</b><p class="dim" style="margin:6px 0">Varianten je Figur. „Gewählt“ ist nur eine Auswahl, keine Referenzfreigabe.
    <b>Gezielte Änderung (<code>figurenbild.change</code>) geht nur im Chat:</b> sie braucht einen Bilddienst, und diese App ruft keinen auf. Im Chat entsteht die Änderung als neue Variante mit dem bisherigen Bild als Eingabe; hier wählst du sie danach aus.</p>${rows || '<p class="dim">Keine Figuren im Buch.</p>'}</section>
    <section class="card"><b>Bildstil</b><p class="dim" style="margin:6px 0">Gilt für neue Figurenbilder. Leere Felder bleiben unverändert.</p>${styleForm}</section>`;
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "figurenbild.pick": d => { KI.tab = "figurenbild"; KI.msg = ""; if (d && d.figure && d.image_id) return kiFigurenPick(d.figure, d.image_id, d.status || "gewaehlt").then(p => { if (p) S.msg = {kind:"warn", html:esc(p)}; return kiView(); }); return kiView(); },
  "figurenbild.stil.save": () => { KI.tab = "figurenbild"; KI.msg = ""; return kiView(); }
});
document.addEventListener("click", async ev => {
  const pick = ev.target.closest && ev.target.closest("[data-ki-fig-pick]");
  const save = ev.target.closest && ev.target.closest("[data-ki-fig-style-save]");
  if (!pick && !save) return;
  ev.preventDefault();
  try {
    const problem = pick ? await kiFigurenPick(pick.dataset.figure, pick.dataset.image, pick.dataset.status) : await kiFigurenStyleSave(pick ? null : (save.closest("form") || document));
    if (problem) S.msg = {kind:"warn", html:esc(problem)};
    await kiView();
  } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; await kiView(); }
});
