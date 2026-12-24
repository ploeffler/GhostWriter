/* ---------- Kapitel-Formulare (#1873 Teil C, chapter.texts.update, chapter.sections.add) ----------
   Zwei Aktionen, die es bisher nur im Chat gab:
   - `chapter.texts.update` ändert nur „Ziel des Kapitels“ und „Kurzbeschreibung“ der Kapitel-README (kein Titel, kein
     ghostwriter.yml) und speichert mit einem Commit.
   - `chapter.sections.add` legt mehrere vorgeschlagene Abschnitte am Ende des Kapitels an (ein Commit), wie
     scripts/sections.py: neue Abschnittsdatei aus der Vorlage, Eintrag in `structure.chapters`, README-Tabelle neu.
   Die Formulare baut die App selbst; die Vorlagen `kapitelrecherche`/`abschnitt-anlegen` kennen diese Felder nicht. */
function ktxRead(path){ return getFile(path, S.readRef, true).then(f => f ? f.text : null).catch(() => null); }

async function ktxTextsUpdate(data){
  data = data || {}; busy("Ziel und Kurzbeschreibung werden gespeichert …");
  const ci = chIndex(data.chapter_id);
  try {
    const work = await prepareWork(); await loadBookData(work);
    const c = chapters()[ci]; if (!c) throw {message:"Kapitel nicht gefunden."};
    const rp = c.path + "/README.md", cur = await getFile(rp, work, true).then(f => f.text).catch(() => null);
    if (cur == null) throw {message:"Die Kapitel-README fehlt."};
    const summary = String(data.summary == null ? "" : data.summary), goal = String(data.goal == null ? "" : data.goal);
    let next = cur;
    if (summary.trim() !== part(cur, "Kurzbeschreibung")) next = readmeSet(next, "Kurzbeschreibung", summary);
    if (goal.trim() !== part(cur, "Ziel des Kapitels")) next = readmeSet(next, "Ziel des Kapitels", goal);
    const r = await commit(next === cur ? [] : [{path:rp, content:next}], `Ziel und Kurzbeschreibung von Kapitel ${ci + 1} „${c.title}“ gespeichert`, {action:"chapter.texts.update"});
    S.msg = savedMsg("Ziel und Kurzbeschreibung gespeichert.", r);
  } catch (e) { S.msg = failMsg(e); }
  S.from = null; return show("chapter", ci);
}

async function ktxSectionsAdd(data){
  data = data || {}; busy("Abschnitte werden angelegt …");
  const ci = chIndex(data.chapter_id);
  try {
    const work = await prepareWork(); await loadBookData(work);
    const c = chapters()[ci]; if (!c) throw {message:"Kapitel nicht gefunden."};
    const list = (Array.isArray(data.sections) ? data.sections : []).map(x => x || {});
    if (!list.length) throw {message:"Mindestens einen Abschnitt angeben."};
    list.forEach((x, i) => { if (!String(x.title || "").trim()) throw {message:`Abschnitt ${i + 1}: Titel fehlt`}; });
    const gy = (await getFile("ghostwriter.yml", work, true)).text, st = splitStructure(gy);
    const nums = c.sections.map(s => +((/sections\/(\d+)-/.exec(s.path) || [])[1] || 0));
    let fn = Math.max(c.sections.length, ...nums, 0);
    const files = {"ghostwriter.yml": null}, orig = {"ghostwriter.yml": gy}, ids = new Set(allSecs().map(v => v.s.id)), created = [];
    for (const x of list){
      fn += 1;
      const title = String(x.title).trim(), sl = slug(title);
      let id = `sec-${pad2(ci + 1)}-${pad2(fn)}-${sl}`; for (let k = 2; ids.has(id); k++) id = `sec-${pad2(ci + 1)}-${pad2(fn)}-${sl}-${k}`;
      ids.add(id);
      const path = `${c.path}/sections/${pad2(fn)}-${sl}.md`, num = `${ci + 1}.${c.sections.length + created.length + 1}`;
      st.chs[ci].secs.push(secEntry(st, id, title, path));
      files[path] = `---\nid: ${id}\nnumber: "${num}"\ntitle: ${yq(title)}\nstatus: planned\nfact_check: optional   # disabled | optional | requested\napprovals:\n  writing: false\n  section: false\n---\n\n# ${num} ${title}\n\n## Ziel des Abschnitts\n\n${String(x.goal || "").trim() || "Offen."}\n\n## Kurzbeschreibung\n\n${String(x.summary || "").trim() || "Offen."}\n\n## Recherche- und Brainstorming-Ergebnisse\n\nWerden in separaten Laufdateien dokumentiert.\n\n## Manuskript\n\nNoch nicht begonnen.\n`;
      orig[path] = null; created.push({id, title, path});
    }
    files["ghostwriter.yml"] = joinStructure(st);
    S.cfg.structure = window.jsyaml.load(files["ghostwriter.yml"]).structure; buildStruct();
    await renumber([c.id], files, work, orig);
    const r = await commit(changed(files, orig), created.length === 1 ? `Abschnitt „${created[0].title}“ in Kapitel ${ci + 1} angelegt` : `${created.length} Abschnitte in Kapitel ${ci + 1} angelegt`, {action:"chapter.sections.add"});
    S.msg = savedMsg(created.length === 1 ? `Abschnitt „${created[0].title}“ angelegt.` : `${created.length} Abschnitte angelegt.`, r);
  } catch (e) { S.msg = failMsg(e); }
  S.from = null; return show("chapter", ci);
}

/* ---------- Formulare (eigene Darstellung; die Vorlagen kennen die Felder nicht) ---------- */
const ktxEsc = v => typeof esc === "function" ? esc(v) : String(v == null ? "" : v);
async function ktxOpenTexts(chapterId){
  const ci = chIndex(chapterId), c = chapters()[ci]; if (!c) return show("chapter", ci);
  busy("Kapitel wird geladen …");
  const r = (await ktxRead(c.path + "/README.md")) || "";
  S.from = {view:"chapter", arg:ci}; S.msg = null;
  $("app").innerHTML = `<div id="gw-ktx"><div class="one"><div class="card">
    <div class="row" style="display:flex;gap:8px;align-items:center"><button class="btn" data-ktx="back">‹ Zurück</button><b>Kapitel ${ci + 1} „${ktxEsc(c.title)}“ · Ziel und Kurzbeschreibung</b></div>
    <label class="dim" style="display:block;margin-top:10px">Kurzbeschreibung</label><textarea data-ktx="summary" rows="3" style="width:100%;box-sizing:border-box">${ktxEsc(part(r, "Kurzbeschreibung"))}</textarea>
    <label class="dim" style="display:block;margin-top:10px">Ziel des Kapitels</label><textarea data-ktx="goal" rows="3" style="width:100%;box-sizing:border-box">${ktxEsc(part(r, "Ziel des Kapitels"))}</textarea>
    <div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="btn" data-ktx="save-texts">Speichern</button></div>
  </div></div></div>`;
  const box = $("app").querySelector("#gw-ktx"); if (!box) return;
  box.addEventListener("click", ev => {
    const b = ev.target.closest ? ev.target.closest("[data-ktx]") : null; if (!b) return;
    const what = b.getAttribute("data-ktx");
    if (what === "back"){ S.msg = null; return show("chapter", ci); }
    if (what === "save-texts"){ const v = k => { const el = box.querySelector(`[data-ktx="${k}"]`); return el ? el.value : ""; }; return ktxTextsUpdate({chapter_id:c.id, summary:v("summary"), goal:v("goal")}); }
  });
}
async function ktxOpenSections(chapterId){
  const ci = chIndex(chapterId), c = chapters()[ci]; if (!c) return show("chapter", ci);
  S.from = {view:"chapter", arg:ci}; S.msg = null;
  const row = () => `<div class="ktx-row" style="display:flex;gap:8px;margin-top:8px"><input data-ktx-title placeholder="Titel" style="flex:1"><input data-ktx-summary placeholder="Kurzbeschreibung (optional)" style="flex:2"><button class="btn" data-ktx="remove">–</button></div>`;
  $("app").innerHTML = `<div id="gw-ktx"><div class="one"><div class="card">
    <div class="row" style="display:flex;gap:8px;align-items:center"><button class="btn" data-ktx="back">‹ Zurück</button><b>Kapitel ${ci + 1} „${ktxEsc(c.title)}“ · Abschnitte ergänzen</b></div>
    <p class="dim" style="margin:8px 0">Neue Abschnitte kommen ans Ende des Kapitels. Das Manuskript bleibt leer („Noch nicht begonnen“).</p>
    <div id="ktx-rows">${row()}</div>
    <div style="display:flex;justify-content:space-between;margin-top:10px"><button class="btn" data-ktx="add">Weiterer Abschnitt</button><button class="btn" data-ktx="save-sections">Anlegen</button></div>
  </div></div></div>`;
  const box = $("app").querySelector("#gw-ktx"); if (!box) return;
  const rows = () => box.querySelector("#ktx-rows");
  box.addEventListener("click", ev => {
    const b = ev.target.closest ? ev.target.closest("[data-ktx]") : null; if (!b) return;
    const what = b.getAttribute("data-ktx");
    if (what === "back"){ S.msg = null; return show("chapter", ci); }
    if (what === "add"){ rows().insertAdjacentHTML("beforeend", row()); return; }
    if (what === "remove"){ const r = b.closest(".ktx-row"); if (r && rows().querySelectorAll(".ktx-row").length > 1) r.remove(); return; }
    if (what === "save-sections"){
      const list = [...rows().querySelectorAll(".ktx-row")].map(r => ({title:(r.querySelector("[data-ktx-title]") || {}).value || "", summary:(r.querySelector("[data-ktx-summary]") || {}).value || ""})).filter(x => String(x.title).trim());
      return ktxSectionsAdd({chapter_id:c.id, sections:list});
    }
  });
}

GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "chapter.texts.update": data => ktxTextsUpdate(data),
  "chapter.sections.add": data => ktxSectionsAdd(data),
  "chapter.texts.open": data => ktxOpenTexts(String((data && data.chapter_id) || "")),
  "chapter.sections.open": data => ktxOpenSections(String((data && data.chapter_id) || ""))
});
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
  if (prev) prev(name, root);
  if (name !== "chapter" || !root || !root.insertAdjacentHTML) return;
  let id = ""; try { const el = root.querySelector("#gw-kapitel[data-chapter-id]"); id = el ? el.getAttribute("data-chapter-id") : ((chapters()[S.chap] || {}).id || ""); } catch (e) {}
  if (!id || (root.previousElementSibling && root.previousElementSibling.hasAttribute && root.previousElementSibling.hasAttribute("data-ktx-open"))) return;
  const bar = `<div class="row" data-ktx-open style="display:flex;gap:8px;justify-content:flex-end;margin:0 0 8px"><button class="btn" data-ktx-act="texts">Ziel &amp; Kurzbeschreibung</button><button class="btn" data-ktx-act="sections">Abschnitte ergänzen</button></div>`;
  try {
    root.insertAdjacentHTML("beforebegin", bar);
    const host = root.previousElementSibling;
    if (host && host.querySelectorAll) host.querySelectorAll("[data-ktx-act]").forEach(b => b.addEventListener("click", () => { const a = b.getAttribute("data-ktx-act"); S.from = {view:"chapter", arg:chIndex(id)}; if (a === "texts") ktxOpenTexts(id); else ktxOpenSections(id); }));
  } catch (e) {}
}; }
