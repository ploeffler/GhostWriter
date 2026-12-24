/* ---------- Bilder eines Abschnitts (#951, view.images; Ablage, Lage und Einfügen #1873 A) ----------
   Der Knopf „Bilder“ im Abschnitt zeigt die Bilder des Abschnitts (auch eines Teils von Vor- und Nachspann, `mat-…`) mit dem Widget „bilder“ aus ghostwriter-ui.
   Gelesen aus dem Bildordner des Abschnitts (<kapitel>/images/<abschnitt-id>/img-*.yml bzw. matter/images/<teil-id>/) und der Abschnittsdatei, wie in scripts/render_view.py images_view().
   Schreibend wie scripts/images.py: `image.add` legt ein Bild ab (Datei, `img-….yml`, bei KI-Bildern das Auftragsprotokoll `run-NNN.md`), `image.layout` speichert
   Lage und Breite, `image.place` setzt `![](bild:img-…)` als eigenen Absatz in den Text. Der Bild-Auftrag (`image.prompt`) wird hier zusammengesetzt wie in
   scripts/images.py (Stil, Szene, Figuren) und nur angezeigt und kopiert; erzeugen lässt sich das Bild im Chat oder bei einem Bilddienst. */
const IMG_REF = /!\[([^\]]*)\]\(bild:(img-[a-z0-9][a-z0-9-]*)\)(\{[^}]*\})?/g;
const IMG_SOURCE = {chat:"im Chat erzeugt", copy:"Prompt kopiert", own:"eigenes Bild"};
const IMG_POSITIONS = ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"];
const IMG_POSITION_DE = {"top-left":"oben links", "top-center":"oben mittig", "top-right":"oben rechts",
  "bottom-left":"unten links", "bottom-center":"unten mittig", "bottom-right":"unten rechts"};
const IMG_MAX_BYTES = 20000000;   // wie media_policy.MAX_UPLOAD_BYTES: kein größerer Upload im Browser
/* Abschnitt oder Teil nach ID: {item, folder} mit Bildordner relativ zum Projekt.
   Die Abschnittsansicht, die den Knopf „Bilder“ zeigt, kennt das Buch aus chapters() (S.struct: ghostwriter.yml, sonst der Index); dieselbe Quelle gilt hier,
   zuerst. Nur auf cfg.structure zu schauen fand Abschnitte nicht, die allein im Index stehen (#1024). Vor- und Nachspann stehen in cfg.structure. */
function imgTarget(id){
  const st = S.cfg.structure || {}, lists = [typeof chapters === "function" ? chapters() : [], st.chapters || []];
  for (const list of lists) for (const ch of list || []) for (const s of ch.sections || []) if (s.id === id) return {item:s, folder:`${ch.path}/images/${s.id}`};
  for (const key of ["front_matter", "back_matter"]) for (const it of st[key] || []) if (it.id === id) return {item:it, folder:`matter/images/${it.id}`};
  return null;
}
/* Nur Zahlen und Art des Ziels, nie Kennungen oder Titel: genügt, um aus einer Fehlermeldung zu sehen, ob Struktur oder Übergabe fehlte (#1024) */
function imgMissing(id){
  const chs = typeof chapters === "function" ? chapters() : [], st = S.cfg.structure || {}, kind = !id ? "ohne Kennung" : /^mat-/.test(String(id)) ? "Vor-/Nachspann" : "Abschnitt";
  const secs = chs.reduce((n, c) => n + (c.sections || []).length, 0), mat = ["front_matter", "back_matter"].reduce((n, k) => n + (st[k] || []).length, 0);
  return {message:`Abschnitt bzw. Teil „${id || ""}“ nicht gefunden (Ziel: ${kind}; geladen: ${chs.length} Kapitel, ${secs} Abschnitte, ${mat} Teile). Bitte das Buch neu öffnen und „Bilder“ erneut antippen.`};
}
async function imagesData(id){
  const tg = imgTarget(id); if (!tg) throw imgMissing(id);
  const t = (await getFile(tg.item.path, S.readRef)).text, head = front(t), used = new Set([...msOf(t).matchAll(IMG_REF)].map(m => m[2]));
  const entries = (await listDir(tg.folder, S.readRef)).filter(e => /^img-.+\.yml$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));
  const metas = (await pool(entries, 8, async e => { const m = window.jsyaml.load((await getFile(e.path || `${tg.folder}/${e.name}`, S.readRef)).text) || {}; return m.id ? m : Object.assign({id:e.name.replace(/\.yml$/, "")}, m); })).filter(Boolean);
  const names = new Map(charItems().map(c => [c.id, c.name || c.id]));
  return {PROJECT_TITLE_SHORT:shortTitle(), TARGET_ID:tg.item.id, TARGET_TITLE:tg.item.title || tg.item.id, IMAGE_STYLE:((S.cfg.images || {}).style) || "",
    TARGET_CHARACTERS:(head.characters || []).map(c => names.get(c) || c).join(", "),
    IMAGES:metas.filter(m => !m.section_id || m.section_id === tg.item.id).map(m => ({I_ID:m.id, I_CAPTION:m.caption || "", I_STATE:m.status || "draft", I_SOURCE:IMG_SOURCE[m.source] || "",
      I_SIZE:m.width_px ? `${m.width_px} × ${m.height_px} px` : "", I_IN_TEXT:used.has(m.id) ? "1" : "", I_POSITION:m.position || "", I_WIDTH:Math.round(Number(m.width_pct) || 100)}))};
}
async function imagesView(id){
  if (!S.book){ S.msg = {kind:"info", html:esc("Bilder gehören zu einem Buch. Öffne zuerst ein Buch.")}; return show("library"); }
  S.imgSec = id;   // Ziel für Lage und Einfügen: das Widget schickt bei image.layout keine Abschnittskennung mit
  crumbs(); busy("Bilder werden geladen …");
  try { const d = await imagesData(id); return widget("bilder", d, imgAddCard(id) + imgPromptCard(imgPromptSeed(id, d))); }
  catch (e) { S.msg = {kind:"err", html:"<b>Die Bilder ließen sich nicht laden.</b> " + esc(errText(e))}; return show(S.sec ? "section" : "project", S.sec ? S.sec.id : undefined); }
}

/* ---------- Reine Rechnungen (ohne Netz und DOM, geprüft in apps/web/tests/bilder.test.cjs) ---------- */
/* Kennung wie tag_slug() in scripts/render_view.py: Umlaute ausschreiben, Akzente weg, nur a–z, 0–9 und „-“, höchstens 40 Zeichen */
function imgSlug(text){
  const t = String(text == null ? "" : text).replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss");
  return t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase().replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
}
/* Absätze mit ihrer Stelle im Text: für „nach Absatz 3“ und die Zuordnung zum Unterabschnitt */
function imgParas(ms){
  const t = String(ms == null ? "" : ms), out = [], re = /\n{2,}/g; let start = 0, m;
  while ((m = re.exec(t))){ out.push({text:t.slice(start, m.index), at:start}); start = m.index + m[0].length; }
  out.push({text:t.slice(start), at:start});
  return out;
}
/* Unterabschnitte wie subsection_units() in scripts/images.py (#707): Ebene 3 beginnt einen, Ebenen 1–2 beenden ihn */
function imgUnits(text){
  const t = String(text == null ? "" : text), out = [], re = /^#{1,3}[ \t]+.*$/gm; let title = null, start = 0, m;
  while ((m = re.exec(t))){
    out.push({title, start, text:t.slice(start, m.index)});
    title = /^###[ \t]/.test(m[0]) ? (m[0].slice(3).replace(/[ \t#]+$/, "").trim() || null) : null;
    start = m.index + m[0].length;
  }
  out.push({title, start, text:t.slice(start)});
  return out;
}
/* Lage und Breite setzen, wie layout() in scripts/images.py: „text“ entfernt die Lage, Breite 10–100 */
function imgLayoutNext(meta, position, width){
  const next = Object.assign({}, meta || {});
  if (position != null && position !== ""){
    const p = String(position);
    if (p === "text") delete next.position;
    else if (IMG_POSITIONS.includes(p)) next.position = p;
    else throw {message:"Lage: " + IMG_POSITIONS.map(x => IMG_POSITION_DE[x]).join(", ") + " oder an der Stelle im Text"};
  }
  if (width != null && width !== ""){
    const w = Number(width);
    if (!Number.isInteger(w) || w < 10 || w > 100) throw {message:"Breite in Prozent: 10 bis 100"};
    next.width_pct = w;
  }
  return next;
}
function imgLayoutText(meta){
  return `${IMG_POSITION_DE[(meta || {}).position] || "an der Stelle im Text"}, ${(meta || {}).width_pct == null ? 100 : meta.width_pct} % der Seitenbreite`;
}
/* Bild als eigenen Absatz einfügen: where = "start" | "end" | n (nach Absatz n). Höchstens ein Medium je Abschnitt
   (mit Feingliederung je Unterabschnitt), jedes Bild nur einmal im Buch – wie placement_problems() in scripts/images.py. */
function imgPlaceText(ms, id, where, subsections){
  const text = String(ms == null ? "" : ms), iid = String(id || "");
  if (!/^img-[a-z0-9][a-z0-9-]*$/.test(iid)) throw {message:"Bild-Kennung fehlt oder ist ungültig."};
  if (new RegExp("bild:" + iid + "(?![a-z0-9-])").test(text)) throw {message:`Das Bild ${iid} steht schon im Text.`};
  if (!text.trim()) return `![](bild:${iid})`;   // leerer Abschnitt: das Bild ist der erste Absatz
  const paras = imgParas(text), n = where === "start" ? 0 : where === "end" ? paras.length : Number(where);
  if (!Number.isInteger(n) || n < 0 || n > paras.length) throw {message:"Bitte die Stelle im Text wählen."};
  const at = n === paras.length ? text.length : paras[n].at, unit = imgUnits(text).filter(u => u.start <= at).pop() || {text};
  const hier = subsections ? [...unit.text.matchAll(IMG_REF)].length : [...text.matchAll(IMG_REF)].length;
  if (hier) throw {message:`Im ${subsections ? "Unterabschnitt" : "Abschnitt"} steht schon ein Bild; erlaubt ist eines. Ein zweites gehört in einen eigenen ${subsections ? "Unterabschnitt" : "Abschnitt"}.`};
  const out = paras.map(p => p.text); out.splice(n, 0, `![](bild:${iid})`);
  return out.join("\n\n");
}
/* Kennungen im Bildordner: Beschreibungen und Bilddateien, damit keine zweite Datei gleichen Namens entsteht */
function imgTaken(names){
  const out = new Set();
  for (const n of names || []){ const m = /^(img-[a-z0-9][a-z0-9-]*?)\.(?:yml|png|jpg)$/.exec(String(n)); if (m) out.add(m[1]); }
  return out;
}
function imgNextId(taken, caption, title){
  const base = "img-" + (imgSlug(caption || title) || "bild");
  const has = id => taken && typeof taken.has === "function" ? taken.has(id) : (taken || []).includes(id);
  let id = base, n = 2;
  while (has(id)){ id = `${base}-${n}`; n++; }
  return id;
}
function imgNextRun(names){
  const n = Math.max(0, ...(names || []).map(x => { const m = /^run-(\d{3})\.md$/.exec(String(x)); return m ? Number(m[1]) : 0; }));
  return "run-" + String(n + 1).padStart(3, "0");
}
/* Bildbeschreibung wie add() in scripts/images.py; Feldreihenfolge und -namen wie im Schema (schemas/image.schema.json) */
function imgMetaNew(o){
  const ext = o.ext, resized = !!o.resized;
  const meta = {id:o.id, section_id:o.section_id, file:o.id + ext, caption:String(o.caption || "").trim(), alt:String(o.alt || o.caption || "").trim(),
    status:"draft", ai_generated:(o.source || "chat") !== "own", source:o.source || "chat",
    original_file:(resized ? "originals/" + o.id + ext : o.id + ext), original_sha256:o.sha};
  if (o.prompt) meta.prompt = String(o.prompt).trim();
  if (o.run) meta.run = o.run;
  if (o.credit) meta.credit = String(o.credit).trim();
  if (o.w){ meta.width_px = o.w; meta.height_px = o.h; }
  return meta;
}
/* Auftragsprotokoll run-NNN.md: unveränderlich, deshalb nur beim Anlegen (wie add() in scripts/images.py) */
function imgRunMd(o){
  const now = new Date(), iso = now.toISOString().replace(/\.\d{3}Z$/, "");
  const head = {id:o.run, type:"illustration", section_id:o.section_id, status:"completed", date:iso.slice(0, 10), created_at:iso,
    provider:o.provider || "chat", model:"", source:o.source || "chat", characters:[], variants:1, selected:o.id + o.ext, visual_references:[]};
  return "---\n" + window.jsyaml.dump(head, {lineWidth:-1, noRefs:true}) + "---\n\n"
    + `# Bildauftrag ${String(o.run).slice(4)}\n\n## Prompt\n\n${String(o.prompt || "").trim() || "(nicht festgehalten)"}\n\n`
    + `## Ergebnis\n\nAusgewählt: \`${o.id}${o.ext}\` aus 1 Variante(n). Status: Entwurf, Freigabe offen.\n`;
}
function imgFileProblem(file){
  if (!file) return "Bitte eine Bilddatei wählen (PNG oder JPEG).";
  if (!/\.(png|jpe?g)$/i.test(String(file.name || ""))) return "Nur PNG oder JPEG.";
  if (Number(file.size) > IMG_MAX_BYTES) return "Die Bilddatei ist größer als 20 MB.";
  if (typeof file.arrayBuffer !== "function") return "Die Datei ließ sich nicht lesen.";
  return "";
}
const imgExt = name => /\.jpe?g$/i.test(String(name || "")) ? ".jpg" : ".png";
const imgMaxPx = () => Math.max(1, Number((S.cfg && S.cfg.images || {}).max_px) || 3000);
function imgB64(bytes){
  let s = ""; const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(s);
}
async function imgSha256(bytes){
  if (typeof crypto === "undefined" || !crypto.subtle) throw {message:"Dieser Browser kann keine Prüfsumme berechnen. Bitte die App über https öffnen."};
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join("");
}

/* ---------- Ablage, Lage und Einfügen (Netz) ---------- */
/* Beschreibung eines Bildes frisch vom Arbeits-Branch: {tg, path, meta, text} */
async function imgLocate(work, imageId, sectionId){
  const id = String(imageId || "");
  if (!/^img-[a-z0-9][a-z0-9-]*$/.test(id)) throw {message:"Bild-Kennung fehlt oder ist ungültig."};
  const tg = imgTarget(sectionId || S.imgSec);
  if (!tg) throw imgMissing(sectionId || S.imgSec);
  const path = `${tg.folder}/${id}.yml`, f = await getFile(path, work, true).catch(e => { throw {message:`Die Beschreibung ${path} ließ sich nicht lesen: ${errText(e)}`}; });
  const meta = window.jsyaml.load(f.text) || {};
  if (meta.id && meta.id !== id) throw {message:`Die Beschreibung ${path} gehört zu ${meta.id}.`};
  return {tg, path, meta, text:f.text};
}
async function imgSaveLayout(d){
  busy("Lage wird gespeichert …");
  let back = (d && d.section_id) || S.imgSec;
  try {
    const work = await prepareWork(), loc = await imgLocate(work, d && d.image_id, d && d.section_id);
    back = loc.tg.item.id;
    const next = imgLayoutNext(loc.meta, d && d.position, d && d.width), text = window.jsyaml.dump(next, {lineWidth:-1, noRefs:true});
    // nur schreiben, wenn sich ein Wert ändert: sonst würde die Datei nur neu formatiert
    const files = JSON.stringify(next) === JSON.stringify(loc.meta) ? [] : [{path:loc.path, content:text}];
    const r = files.length ? await commit(files, `Bild „${loc.meta.caption || next.id}“: Platzierung geändert`, {action:"image.layout"}) : {nothing:true};
    S.msg = savedMsg(`Bild „${loc.meta.caption || next.id}“: ${imgLayoutText(next)}.`, r);
  } catch (e) { S.msg = failMsg(e); }
  return back ? show("images", back) : show("project");
}
/* Bild ablegen: Datei unverändert (bei Verkleinerung unter originals/), Beschreibung und bei KI-Bildern das Protokoll in einem Commit */
async function imgAdd(d){
  busy("Bild wird abgelegt …");
  const secId = (d && d.section_id) || S.imgSec;
  try {
    const tg = imgTarget(secId); if (!tg) throw imgMissing(secId);
    const file = d && d.file, problem = imgFileProblem(file); if (problem) throw {message:problem};
    const caption = String((d && d.caption) || "").trim(); if (!caption) throw {message:"Bitte eine Bildunterschrift angeben."};
    const source = ["chat", "copy", "own"].includes(d && d.source) ? d.source : "chat";
    const bytes = new Uint8Array(await file.arrayBuffer()), maxPx = imgMaxPx(), dim = await imgSize(file);
    let out = {bytes, w:dim.w, h:dim.h, resized:false};
    if (Math.max(dim.w, dim.h) > maxPx){
      if (!d.confirmResize) throw {message:`Das Bild ist größer als ${maxPx} px. Verkleinern ausdrücklich bestätigen; das Original bleibt erhalten.`};
      out = await imgShrink(file, maxPx);
    }
    const ext = imgExt(file.name), work = await prepareWork();
    const names = (await listDir(tg.folder, work).catch(() => [])).map(e => e.name);
    const id = imgNextId(imgTaken(names), caption, tg.item.title), sha = await imgSha256(bytes);
    const run = source === "own" ? "" : imgNextRun(names);
    const meta = imgMetaNew({id, section_id:tg.item.id, ext, caption, alt:d.alt, source, prompt:d.prompt, credit:d.credit, run, sha, w:out.w, h:out.h, resized:out.resized});
    const files = [{path:`${tg.folder}/${id}${ext}`, b64:imgB64(out.bytes)}];
    if (out.resized) files.push({path:`${tg.folder}/originals/${id}${ext}`, b64:imgB64(bytes)});
    files.push({path:`${tg.folder}/${id}.yml`, content:window.jsyaml.dump(meta, {lineWidth:-1, noRefs:true})});
    if (run) files.push({path:`${tg.folder}/${run}.md`, content:imgRunMd({id, ext, run, section_id:tg.item.id, source, prompt:d.prompt})});
    const r = await commit(files, `Bild „${caption}“ abgelegt`, {action:"image.add"});
    S.msg = savedMsg(`Bild ${id} abgelegt (Entwurf, ${out.w} × ${out.h} px${out.resized ? ", verkleinert" : ""}). In den Text kommt es mit „In den Text“.`, r);
    return show("images", tg.item.id);
  } catch (e) { S.msg = failMsg(e); return show(secId ? "images" : "project", secId); }
}
/* Stelle im Text wählen (der Knopf „In den Text“ im Widget schickt image.place ohne Abschnitt) */
async function imgPlaceView(d){
  const id = String((d && d.image_id) || ""), secId = (d && d.section_id) || S.imgSec;
  crumbs(); busy("Abschnitt wird geladen …");
  try {
    const tg = imgTarget(secId); if (!tg) throw imgMissing(secId);
    const f = await getFile(tg.item.path, S.readRef, true), paras = imgParas(msOf(f.text));
    const opts = [`<option value="start">Am Anfang</option>`].concat(paras.map((p, i) => {
      const t = p.text.replace(/\s+/g, " ").trim().slice(0, 60) || "(leer)";
      return `<option value="${i + 1}"${i === paras.length - 1 ? " selected" : ""}>Nach Absatz ${i + 1}: ${esc(t)}${p.text.length > 60 ? " …" : ""}</option>`;
    }), [`<option value="end">Am Ende</option>`]);
    S.view = "images-place";
    $("app").innerHTML = `<div class="one">${msgBox()}<section class="card"><b>Bild in den Text setzen</b>
      <p class="dim">${esc(id)} in Abschnitt „${esc(tg.item.title || tg.item.id)}“. Die Zeile <code>![](bild:${esc(id)})</code> kommt als eigener Absatz in den Text; erlaubt ist ein Bild je Abschnitt.</p>
      <label class="dim" for="img-wo">Stelle</label> <select class="in" id="img-wo" name="wo" style="max-width:520px">${opts.join("")}</select>
      <div class="row" style="margin-top:8px;gap:8px"><button class="btn pri" data-img-place-save="${esc(id)}" data-img-place-sec="${esc(tg.item.id)}">Einfügen</button>
      <button class="btn" data-go="back">Abbrechen</button></div></section></div>`;
    window.scrollTo(0, 0);
  } catch (e) { S.msg = failMsg(e); return show("images", secId); }
}
async function imgPlaceSave(id, secId){
  busy("Bild wird eingefügt …");
  try {
    const work = await prepareWork(), tg = imgTarget(secId); if (!tg) throw imgMissing(secId);
    const cur = await getFile(tg.item.path, work, true), ap = front(cur.text).approvals || {};
    if (ap.section) throw {message:"Der Abschnitt ist abgeschlossen. Ein Bild lässt sich erst einfügen, wenn er wieder geöffnet ist."};
    const wo = ($("img-wo") || {}).value || "end", ms = imgPlaceText(msOf(cur.text), id, wo, !!((S.cfg.structure || {}).subsections));
    const text = setBlock(cur.text, "Manuskript", ms), files = changed({[tg.item.path]:text}, {[tg.item.path]:cur.text});
    const name = await getFile(`${tg.folder}/${id}.yml`, work, true).then(f => (window.jsyaml.load(f.text) || {}).caption, () => "") || id;
    const r = files.length ? await commit(files, `Bild „${name}“ in Abschnitt „${tg.item.title || tg.item.id}“ eingefügt`, {action:"image.place"}) : {nothing:true};
    S.msg = savedMsg(`Bild „${name}“ eingefügt.`, r);
  } catch (e) { S.msg = failMsg(e); }
  return show("images", secId);
}
/* Größe und Verkleinerung im Browser (canvas): das Original bleibt unverändert erhalten */
async function imgSize(file){
  if (typeof createImageBitmap === "function"){ const b = await createImageBitmap(file), s = {w:b.width, h:b.height}; if (b.close) b.close(); return s; }
  const url = URL.createObjectURL(file);
  try { return await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok({w:im.naturalWidth, h:im.naturalHeight}); im.onerror = () => no({message:"Das Bild lässt sich nicht lesen."}); im.src = url; }); }
  finally { URL.revokeObjectURL(url); }
}
async function imgShrink(file, maxPx){
  const b = await createImageBitmap(file), scale = maxPx / Math.max(b.width, b.height);
  const w = Math.max(1, Math.round(b.width * scale)), h = Math.max(1, Math.round(b.height * scale));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d").drawImage(b, 0, 0, w, h); if (b.close) b.close();
  const mime = imgExt(file.name) === ".jpg" ? "image/jpeg" : "image/png";
  const blob = await new Promise(ok => c.toBlob(ok, mime, 0.9));
  if (!blob) throw {message:"Das Bild ließ sich nicht verkleinern."};
  return {bytes:new Uint8Array(await blob.arrayBuffer()), w, h, resized:true};
}

/* ---------- Bild-Auftrag (#1873, image.prompt; wie build_prompt() in scripts/images.py) ----------
   Der Auftrag ist Text und braucht keinen KI-Dienst: Bildstil des Buchs, die Szene, für jede beteiligte Figur ihre
   feste Bildbeschreibung (`visual`, sonst `appearance`, sonst `short`) und die Vorgaben der Art. Bei einer Grafik
   sind die angegebenen Beschriftungen erwünscht. Angezeigt und kopiert wird der Auftrag; geschrieben wird nichts,
   erzeugen lässt sich das Bild im Chat oder bei einem Bilddienst. */
function imgPromptText(o){
  o = o || {};
  const kind = o.kind === "graphic" ? "graphic" : "illustration";
  const labels = (Array.isArray(o.labels) ? o.labels : String(o.labels || "").split(",")).map(x => String(x).trim()).filter(Boolean);
  if (labels.length && kind !== "graphic") throw {message:"Beschriftungen gibt es nur bei Grafiken."};
  const scene = String(o.scene || "").trim();
  if (!scene) throw {message:"Bitte die Szene beschreiben."};
  const parts = [];
  if (String(o.style || "").trim()) parts.push(`Stil: ${String(o.style).trim()}`);
  parts.push(`${kind === "graphic" ? "Grafik" : "Szene"}: ${scene}`);
  const chars = (o.characters || []).filter(c => c && c.name);
  if (chars.length) parts.push("Figuren (immer genau so darstellen):\n" + chars.map(c => `- ${c.name}: ${String(c.look || "").trim()}`.replace(/: $/, "")).join("\n"));
  if (kind === "graphic"){
    parts.push(labels.length ? "Beschriftungen genau so und gut lesbar (keine weiteren Texte, keine Logos):\n" + labels.map(l => `- „${l}“`).join("\n")
      : "Beschriftungen nur, wo sie zum Verständnis nötig sind, gut lesbar und richtig geschrieben; keine Logos.");
    parts.push("Klare, sachliche Darstellung. Hochformat oder Querformat passend zum Inhalt.");
  } else {
    parts.push("Ohne Schrift, Buchstaben oder Logos im Bild. Hochformat oder Querformat passend zur Szene.");
  }
  return parts.join("\n\n");
}
/* Namen (oder Kennungen) aus dem Formular zu Figuren des Buchs; unbekannte Namen sind ein Fehler wie im Skript */
function imgPromptResolve(names){
  const list = charItems(), out = [];
  for (const raw of names || []){
    const k = String(raw || "").trim().toLowerCase(); if (!k) continue;
    const hit = list.find(c => [String(c.id), String(c.id).replace(/^char-/, ""), String(c.name || "")].map(x => x.toLowerCase()).includes(k));
    if (!hit) throw {message:`Figur „${raw}“ nicht gefunden.`};
    out.push(hit.id);
  }
  return out;
}
/* Feste Bildbeschreibung je Figur aus ihrem Kopf (character_file in scripts/render_view.py) */
async function imgPromptChars(ids){
  const byId = new Map(charItems().map(c => [c.id, c])), out = [];
  for (const id of ids || []){
    const c = byId.get(id); if (!c) continue;
    let head = {};
    try { head = charParts(await charFile(c)).head || {}; } catch (e) { head = {}; }
    out.push({name:c.name || c.id, look:String(head.visual || head.appearance || head.short || "")});
  }
  return out;
}
/* Angaben des Auftrags für den Abschnitt: Stil des Buchs, Szene und Figuren (aus dem Kopf des Abschnitts, sonst aus dem Auftrag) */
async function imgPromptData(id, d){
  const tg = imgTarget(id); if (!tg) throw imgMissing(id);
  const head = front((await getFile(tg.item.path, S.readRef, true)).text), a = d || {};
  const ids = Array.isArray(a.characters) && a.characters.length ? imgPromptResolve(a.characters) : (head.characters || []);
  const characters = await imgPromptChars(ids);
  return {id:tg.item.id, style:String(((S.cfg || {}).images || {}).style || ""), scene:String(a.scene || ""),
    kind:a.kind === "graphic" ? "graphic" : "illustration", labels:Array.isArray(a.labels) ? a.labels.join(", ") : String(a.labels || ""),
    characters, names:characters.map(c => c.name)};
}
/* Vorgaben für das Formular: Figuren des Abschnitts, dazu Szene und Art aus dem Auftrag, der die Ansicht geöffnet hat */
function imgPromptSeed(id, d){
  const a = S.imgPromptArgs && S.imgPromptArgs.section_id === id ? S.imgPromptArgs : {};
  const secNames = String((d && d.TARGET_CHARACTERS) || "").split(",").map(x => x.trim()).filter(Boolean);
  return {id, scene:String(a.scene || ""), kind:a.kind === "graphic" ? "graphic" : "illustration",
    labels:Array.isArray(a.labels) ? a.labels.join(", ") : String(a.labels || ""),
    names:Array.isArray(a.characters) && a.characters.length ? a.characters : secNames};
}
/* Der Auftrag wird gesetzt, gezeigt und kopiert; gespeichert wird dabei nichts */
async function imgPromptBuild(form, id){
  const val = n => ((form.querySelector(`[name="${n}"]`) || {}).value || "").trim();
  const p = await imgPromptData(id, {scene:val("scene"), kind:val("kind"), labels:val("labels"),
    characters:val("characters") ? val("characters").split(",").map(x => x.trim()).filter(Boolean) : null});
  const text = imgPromptText(p);
  S.imgPrompt = {id, text};
  const out = document.getElementById("img-prompt-out");
  if (out){ out.textContent = text; out.style.display = "block"; }
  form.querySelectorAll("[data-img-prompt-copy], [data-img-prompt-use]").forEach(b => { b.hidden = false; });
  return text;
}
function imgPromptCard(p){
  p = p || {};
  const opt = (v, label, on) => `<option value="${v}"${on ? " selected" : ""}>${esc(label)}</option>`;
  return `<section class="card" style="margin-top:12px"><b>Bild-Auftrag</b>
    <p class="dim">Setzt den Auftrag zusammen wie <code>scripts/images.py prompt</code>: Bildstil des Buchs, die Szene und die feste Bildbeschreibung jeder beteiligten Figur.
    Die App erzeugt kein Bild; den Auftrag gibst du im Chat oder bei einem Bilddienst ab und legst das Ergebnis unter „Bild hinzufügen“ ab. Hier wird nichts gespeichert.</p>
    <form data-img-prompt="${esc(p.id || "")}" style="display:flex;flex-direction:column;gap:6px;max-width:760px">
      <textarea class="in" name="scene" rows="3" placeholder="Szene beschreiben, z. B. „Der Leuchtturm bei Sturm von der Mole aus“">${esc(p.scene || "")}</textarea>
      <div class="row" style="gap:8px;flex-wrap:wrap"><select class="in" name="kind" style="max-width:240px">${opt("illustration", "Illustration (Szene, ohne Schrift)", p.kind !== "graphic")}${opt("graphic", "Grafik (Diagramm, Karte)", p.kind === "graphic")}</select>
      <input class="in" name="labels" value="${esc(p.labels || "")}" placeholder="Beschriftungen, nur bei Grafik (Komma)" style="max-width:320px">
      <input class="in" name="characters" value="${esc((p.names || []).join(", "))}" placeholder="Figuren (Komma, leer = Figuren des Abschnitts)" style="max-width:320px"></div>
      <div class="row" style="gap:8px"><button type="button" class="btn pri" data-img-prompt-build>Auftrag zusammensetzen</button><button type="button" class="btn" data-img-prompt-copy hidden>Kopieren</button><button type="button" class="btn" data-img-prompt-use hidden>Als Prompt beim Ablegen</button></div>
    </form>
    <pre id="img-prompt-out" style="white-space:pre-wrap;margin:8px 0 0;display:none"></pre></section>`;
}
async function imgPromptCopy(){
  const text = String((S.imgPrompt && S.imgPrompt.text) || "");
  if (!text) throw {message:"Bitte zuerst den Auftrag zusammensetzen."};
  try { await navigator.clipboard.writeText(text); S.msg = {kind:"ok", html:"Der Bild-Auftrag steht in der Zwischenablage."}; }
  catch (e) { S.msg = {kind:"warn", html:"Kopieren ging nicht. Der Auftrag steht unter dem Formular und lässt sich dort markieren."}; }
}

/* ---------- Formular unter den Bildern ---------- */
function imgAddCard(id){
  const src = Object.keys(IMG_SOURCE).map(k => `<option value="${k}">${esc(IMG_SOURCE[k])}</option>`).join("");
  return `<section class="card" style="margin-top:12px"><b>Bild hinzufügen</b>
    <p class="dim">Eigenes Bild oder ein Bild, das du im Chat erzeugt hast: es wird als Entwurf abgelegt und erst nach der Freigabe ins Buch übernommen.
    Größer als ${imgMaxPx()} px wird es nur nach deiner Bestätigung verkleinert; das Original bleibt erhalten.</p>
    <form data-img-add="${esc(id || "")}" style="display:flex;flex-direction:column;gap:6px;max-width:760px">
      <input type="file" name="datei" accept="image/png,image/jpeg" required>
      <input class="in" name="caption" placeholder="Bildunterschrift (Pflicht)" required>
      <input class="in" name="alt" placeholder="Alternativtext für Screenreader (leer = Bildunterschrift)">
      <div class="row" style="gap:8px;flex-wrap:wrap"><select class="in" name="source" style="max-width:220px">${src}</select>
      <input class="in" name="credit" placeholder="Bildnachweis (optional)" style="max-width:240px"></div>
      <textarea class="in" name="prompt" rows="2" placeholder="Bild-Auftrag, mit dem es erzeugt wurde (optional, steht im Auftragsprotokoll)"></textarea>
      <label class="dim"><input type="checkbox" name="resize"> Verkleinern erlauben, falls das Bild die Höchstkante überschreitet</label>
      <div><button type="button" class="btn pri" data-img-add-save>Bild ablegen</button></div>
    </form></section>`;
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {images:imagesView});
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "view.images": data => { S.msg = null; const id = data && data.section_id; if (!id){ S.msg = {kind:"info", html:esc("Bilder zeigt die App je Abschnitt: im Abschnitt auf „Bilder“ tippen.")}; return show("project"); } return show("images", id); },
  "image.add": data => { const id = (data && data.section_id) || (S.sec && S.sec.id); if (!id){ S.msg = {kind:"info", html:esc("Bilder legt die App je Abschnitt ab: im Abschnitt auf „Bilder“ tippen.")}; return show("project"); } S.msg = null; return show("images", id); },
  "image.layout": data => imgSaveLayout(data || {}),
  "image.place": data => imgPlaceView(data || {}),
  "image.prompt": data => {   // #1873: Auftrag zusammensetzen (kein KI-Dienst nötig, nichts wird geschrieben)
    const id = (data && data.section_id) || (S.sec && S.sec.id) || S.imgSec;
    if (!id){ S.msg = {kind:"info", html:esc("Den Bild-Auftrag setzt die App je Abschnitt zusammen: im Abschnitt auf „Bilder“ tippen.")}; return show("project"); }
    S.msg = null; S.imgPromptArgs = data || {}; return show("images", id);
  }
});
if (typeof document !== "undefined" && document.addEventListener){
  document.addEventListener("click", async ev => {
    const add = ev.target.closest && ev.target.closest("[data-img-add-save]");
    if (add){
      ev.preventDefault();
      const form = add.closest("form") || document, val = n => ((form.querySelector(`[name="${n}"]`) || {}).value || "").trim();
      const pick = form.querySelector('[name="datei"]'), file = pick && pick.files && pick.files[0];
      await imgAdd({section_id:add.dataset.imgAdd || S.imgSec, file, caption:val("caption"), alt:val("alt"), source:val("source") || "chat",
        credit:val("credit"), prompt:val("prompt"), confirmResize:!!(form.querySelector('[name="resize"]') || {}).checked});
      return;
    }
    const place = ev.target.closest && ev.target.closest("[data-img-place-save]");
    if (place){ ev.preventDefault(); await imgPlaceSave(place.dataset.imgPlaceSave, place.dataset.imgPlaceSec); }
    const build = ev.target.closest && ev.target.closest("[data-img-prompt-build]");
    if (build){
      ev.preventDefault();
      const form = build.closest("form") || document;
      try { await imgPromptBuild(form, (form.dataset && form.dataset.imgPrompt) || S.imgSec); }
      catch (e) { S.msg = {kind:"warn", html:esc(errText(e))}; }
      return;
    }
    const copy = ev.target.closest && ev.target.closest("[data-img-prompt-copy]");
    if (copy){ ev.preventDefault(); try { await imgPromptCopy(); } catch (e) { S.msg = {kind:"warn", html:esc(errText(e))}; } return; }
    const use = ev.target.closest && ev.target.closest("[data-img-prompt-use]");
    if (use){   // der Auftrag wandert in das Feld „Bild-Auftrag“ beim Ablegen; gespeichert wird weiterhin nichts
      ev.preventDefault();
      const text = String((S.imgPrompt && S.imgPrompt.text) || ""), field = document.querySelector('[data-img-add] [name="prompt"]');
      if (!text) S.msg = {kind:"warn", html:esc("Bitte zuerst den Auftrag zusammensetzen.")};
      else if (field){ field.value = text; S.msg = {kind:"ok", html:"Der Auftrag steht beim Ablegen im Feld „Bild-Auftrag“."}; }
      else S.msg = {kind:"warn", html:esc("Das Feld „Bild-Auftrag“ steht nicht auf dieser Seite.")};
    }
  });
}
