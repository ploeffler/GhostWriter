/* ---------- Bilder eines Abschnitts (#951, view.images) ----------
   Der Knopf „Bilder“ im Abschnitt zeigt die Bilder des Abschnitts (auch eines Teils von Vor- und Nachspann, `mat-…`) mit dem Widget „bilder“ aus ghostwriter-ui.
   Gelesen aus dem Bildordner des Abschnitts (<kapitel>/images/<abschnitt-id>/img-*.yml bzw. matter/images/<teil-id>/) und der Abschnittsdatei, wie in scripts/render_view.py images_view().
   Nur lesend: Freigeben, Lage ändern, Bild erzeugen oder hochladen bleiben im Chat (die Knöpfe image.* sind über das Knopf-Inventar ausgegraut). */
const IMG_REF = /!\[([^\]]*)\]\(bild:(img-[a-z0-9][a-z0-9-]*)\)(\{[^}]*\})?/g;
const IMG_SOURCE = {chat:"im Chat erzeugt", copy:"Prompt kopiert", own:"eigenes Bild"};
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
  crumbs(); busy("Bilder werden geladen …");
  try { return widget("bilder", await imagesData(id)); }
  catch (e) { S.msg = {kind:"err", html:"<b>Die Bilder ließen sich nicht laden.</b> " + esc(errText(e))}; return show(S.sec ? "section" : "project", S.sec ? S.sec.id : undefined); }
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {images:imagesView});
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"view.images": data => { S.msg = null; const id = data && data.section_id; if (!id){ S.msg = {kind:"info", html:esc("Bilder zeigt die App je Abschnitt: im Abschnitt auf „Bilder“ tippen.")}; return show("project"); } return show("images", id); }});
