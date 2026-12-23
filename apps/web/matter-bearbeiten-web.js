/* ---------- Vor- und Nachspann anlegen und speichern (#951 1c, matter.create, matter.update) ----------
   „Anlegen“ in der Liste „Vor- und Nachspann“ und „Speichern“ im Formular eines Teils (Widgets „vor-nachspann“, „teil-bearbeiten“). Wie scripts/matter.py add (START.md, „Vor- und Nachspann“):
   matter/<datei>.md aus der Vorlage templates/matter.md plus der Eintrag in structure.front_matter bzw. back_matter von ghostwriter.yml, ein Commit auf dem Arbeits-Branch (Änderungspaket).
   Speichern ändert Titel (Kopf der Datei, Überschrift und ghostwriter.yml im selben Commit; ID und Dateiname bleiben), Ziel, Manuskript sowie bei Vorwort und Nachwort Verfasser und
   Ort/Datum (nur im Kopf, nie im Text). `approvals` bleibt immer unberührt; ein abgeschlossener Teil (approvals.section) behält seinen Text, bis er wieder geöffnet wird. Das Glossar
   (matter.glossary.update, Abgleich mit der Serie) speichert matter-glossar-web.js über matterSave. Gelesen wird frisch vom Arbeits-Branch, ghostwriter.yml wird nur an der betroffenen Stelle geändert (der Rest bleibt Zeichen für Zeichen). */
const MATTER_FILES = {dedication:"widmung", foreword:"vorwort", prologue:"prolog", epilogue:"epilog", afterword:"nachwort", glossary:"glossar", acknowledgments:"danksagung"};
const MATTER_AREA_KEY = {front:"front_matter", back:"back_matter"};
const MATTER_GOAL_TEXT = "<Was soll dieser Teil leisten? Bei Widmung und Danksagung: an wen?>", MATTER_GLOSSARY_GOAL = "Begriffe, die Leserinnen und Leser nachschlagen können.";
const matterOne = t => String(t == null ? "" : t).replace(/\s+/g, " ").trim();
const matterYaml = (k, v) => window.jsyaml.dump({[k]:v}, {lineWidth:-1}).replace(/\n+$/, "");
/* Art aus „dedication“ oder dem deutschen Namen („Widmung“) wie kind_of() in scripts/matter.py */
function matterKind(name){
  const k = String(name || "").trim().toLowerCase(), hit = Object.keys(MATTER_KINDS).find(x => x === k || MATTER_KINDS[x][1].toLowerCase() === k);
  if (!hit) throw {message:`Unbekannte Art „${name || ""}“; möglich: ` + Object.keys(MATTER_KINDS).map(x => `${x} (${MATTER_KINDS[x][1]})`).join(", ")};
  return hit;
}
/* Datei eines neuen Teils aus templates/matter.md */
function matterFile(kind, title){
  const id = "mat-" + MATTER_FILES[kind], goal = kind === "glossary" ? MATTER_GLOSSARY_GOAL : MATTER_GOAL_TEXT;
  return `---\nid: ${id}\nkind: ${kind}\n${matterYaml("title", title)}\nstatus: planned\napprovals:\n  writing: false\n  section: false\n---\n\n# ${title}\n\n## Ziel\n\n${goal}\n\n## Manuskript\n\nNoch nicht begonnen.\n`;
}
/* Block `  <key>:` mit den Einträgen wie area_block() in scripts/matter.py */
function matterAreaBlock(key, items){   // Plugin-Teil (#1825): plugin und part statt path
  return `  ${key}:\n` + items.map(i => `  - id: ${i.id}\n    kind: ${i.kind}\n    ${matterYaml("title", i.title)}\n`
    + (i.kind === "plugin" ? `    plugin: ${i.plugin}\n    part: ${i.part}\n` : `    path: ${i.path}\n`)).join("");
}
/* structure.<key> ersetzen bzw. vor `  chapters:` einfügen (set_area() in scripts/matter.py); der Rest von ghostwriter.yml bleibt Zeichen für Zeichen */
function matterSetArea(text, key, items){
  const block = matterAreaBlock(key, items), m = new RegExp("^  " + key + ":.*\\n(?:(?:  [ -].*|\\s*)\\n)*", "m").exec(text);
  if (m) return text.slice(0, m.index) + block + text.slice(m.index + m[0].length);
  let c = /^  chapters:/m.exec(text);
  if (!c || !/^structure:\s*$/m.test(text.slice(0, c.index))) throw {message:"ghostwriter.yml: structure.chapters nicht gefunden"};
  if (key === "front_matter"){ const b = /^  back_matter:/m.exec(text); if (b && b.index < c.index) c = b; }   // Vorspann vor einem schon vorhandenen Nachspann
  return text.slice(0, c.index) + block + text.slice(c.index);
}
const matterUnsafe = {message:"ghostwriter.yml ließ sich nicht sicher ändern; bitte im Chat mit GhostWriter anlegen."};
const matterCore = i => (i.kind === "plugin" ? {id:i.id, kind:i.kind, title:i.title, plugin:i.plugin, part:i.part} : {id:i.id, kind:i.kind, title:i.title, path:i.path});
const matterPlain = i => { const keys = Object.keys(i); return i.kind === "plugin"
  ? keys.length === 5 && ["id", "kind", "title", "plugin", "part"].every(k => i[k] != null)
  : keys.length === 4 && ["id", "kind", "title", "path"].every(k => i[k] != null); };
/* Titel eines Eintrags in ghostwriter.yml ändern, nur dessen Zeile; danach gegengeprüft: sonst bleibt alles unverändert (wirft) */
function matterRetitle(gy, id, title){
  const L = gy.split("\n"), i = L.findIndex(l => new RegExp("^\\s*- id:\\s*[\"']?" + id + "[\"']?\\s*$").test(l)); if (i < 0) throw matterUnsafe;
  const dash = L[i].indexOf("-"); let j = i + 1;
  while (j < L.length && (L[j].trim() === "" || ind(L[j]) > dash)) j++;
  const t = L.findIndex((l, n) => n > i && n < j && /^\s+title:/.test(l)); if (t < 0) throw matterUnsafe;
  L[t] = L[t].match(/^\s*/)[0] + matterYaml("title", title);
  const out = L.join("\n"), before = window.jsyaml.load(gy) || {}, after = window.jsyaml.load(out) || {}, want = JSON.parse(JSON.stringify(before));
  for (const k of ["front_matter", "back_matter"]) ((want.structure || {})[k] || []).forEach(x => { if (x && x.id === id) x.title = title; });
  if (JSON.stringify(after) !== JSON.stringify(want)) throw matterUnsafe;
  return out;
}
/* Kopffeld setzen bzw. (null) entfernen; neue Felder stehen vor `approvals`/`stale`, `approvals` bleibt unberührt */
function matterHeadSet(text, key, value){
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text); if (!m) throw {message:"Der Kopf der Datei ist nicht lesbar."};
  const lines = m[1].split("\n"), i = lines.findIndex(l => l.startsWith(key + ":")), line = value == null ? null : matterYaml(key, value);
  if (i >= 0){ let j = i + 1; while (j < lines.length && /^[ \t]/.test(lines[j])) j++; lines.splice(i, j - i, ...(line == null ? [] : [line])); }
  else if (line != null){ const a = lines.findIndex(l => /^(approvals|stale):/.test(l)); lines.splice(a < 0 ? lines.length : a, 0, line); }
  return "---\n" + lines.join("\n") + "\n---\n" + text.slice(m[0].length);
}
/* Ziel: Block `## Ziel` ersetzen (leer = Platzhalter der Vorlage, der als „kein Ziel“ gilt) */
function matterSetGoal(md, goal, kind){
  const b = block(md, "Ziel"); if (!b) return md;
  const tail = md.slice(b.end); return md.slice(0, b.start) + "\n" + (goal.replace(/\s+$/, "") || (kind === "glossary" ? MATTER_GLOSSARY_GOAL : MATTER_GOAL_TEXT)) + "\n" + (tail ? "\n" : "") + tail;
}
/* Manuskript: alles nach `## Manuskript` ersetzen (es ist der letzte Block; Überschriften im Text bleiben heil) */
function matterSetManuscript(md, text){
  const k = "\n## Manuskript\n", i = md.indexOf(k); if (i < 0) throw {message:"Die Datei hat keinen Block „Manuskript“."};
  return md.slice(0, i + k.length) + "\n" + (text.trim() || "Noch nicht begonnen.") + "\n";
}
const matterNorm = t => EMPTY_MS.includes(String(t || "").trim()) ? "" : String(t || "").trim();
const matterGoalOf = md => { const m = /^## Ziel\n\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(md), g = m ? m[1].trim() : ""; return g.startsWith("<") ? "" : g; };
const matterLabel = (kind, title) => MATTER_KINDS[kind][1] + (title === MATTER_KINDS[kind][1] ? "" : ` „${title}“`);

async function matterCreate(d){
  busy("Teil wird angelegt …");
  let kind = null;
  try {
    kind = matterKind(d && d.kind); const [area, defTitle] = MATTER_KINDS[kind], title = matterOne(d.title) || defTitle;
    const work = await prepareWork(); await loadBookData(work);
    if (matterItems().some(i => i.kind === kind)) throw {message:`${defTitle} gibt es schon.`};
    const path = `matter/${MATTER_FILES[kind]}.md`;
    if (await getFile(path, work, true).then(() => true, () => false)) throw {message:`${path} gibt es schon, steht aber nicht in ghostwriter.yml; bitte prüfen.`};
    const key = MATTER_AREA_KEY[area], order = Object.keys(MATTER_KINDS).filter(k => MATTER_KINDS[k][0] === area), have = ((S.cfg.structure || {})[key] || []).filter(Boolean);
    if (!have.every(matterPlain)) throw matterUnsafe;
    const items = have.map(matterCore).concat([{id:"mat-" + MATTER_FILES[kind], kind, title, path}]).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    const gy = (await getFile("ghostwriter.yml", work, true)).text, next = matterSetArea(gy, key, items);
    const back = (((window.jsyaml.load(next) || {}).structure || {})[key] || []);
    if (back.length !== items.length || back.some((b, n) => !matterPlain(b) || JSON.stringify(matterCore(b)) !== JSON.stringify(items[n]))) throw matterUnsafe;
    const label = matterLabel(kind, title), files = {"ghostwriter.yml":next, [path]:matterFile(kind, title)}, orig = {"ghostwriter.yml":gy, [path]:null};
    const r = await commit(changed(files, orig), `${label} angelegt`, {action:"matter.create"});
    S.msg = savedMsg(`${label} angelegt.`, r);
  } catch (e) { S.msg = failMsg(e); kind = null; }
  S.from = null; show("matter", kind || undefined);
}
/* Teil speichern; fürs Glossar ersetzt opts.glossary(md, ap, h) den Textblock (matter-glossar-web.js), opts.what(kind, title) liefert die Commit-Nachricht (Vorgabe: „<Teil> gespeichert“) */
async function matterSave(d, action, opts){
  busy("Wird gespeichert …");
  opts = opts || {}; let kind = null;
  try {
    const work = await prepareWork(); await loadBookData(work);
    const item = matterFind(d && d.matter_id); if (!item) throw {message:"Der Teil ist nicht (mehr) im Buch."};
    kind = item.kind;
    const cur = await getFile(item.path, work, true), seen = S.matterSeen;
    if (seen && seen.path === item.path && seen.sha && cur.sha && seen.sha !== cur.sha && seen.text !== cur.text) throw {message:"Der Teil wurde inzwischen an anderer Stelle geändert. Lade ihn neu (deine Eingaben vorher kopieren)."};
    const h = front(cur.text), ap = h.approvals || {}, title = d.title == null ? item.title : matterOne(d.title); let md = cur.text;
    if (!title) throw {message:"Der Titel darf nicht leer sein."};
    if (title !== item.title || title !== h.title){
      md = matterHeadSet(md, "title", title);
      const hd = new RegExp("^# " + String(item.title).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[ \\t]*$", "m"); md = md.replace(hd, () => "# " + title);
    }
    if (d.goal != null && String(d.goal).trim() !== matterGoalOf(md)) md = matterSetGoal(md, String(d.goal).trim(), kind);
    if (kind === "glossary" && opts.glossary) md = opts.glossary(md, ap, h);
    else if (kind !== "glossary" && d.manuscript != null && matterNorm(d.manuscript) !== matterNorm(msOf(md))){
      if (ap.section) throw {message:"Der Teil ist abgeschlossen. Den Text kannst du erst ändern, wenn du ihn wieder öffnest."};
      md = matterSetManuscript(md, String(d.manuscript));
    }
    for (const k of ["byline", "place_date"]){
      if (d[k] == null) continue; const v = matterOne(d[k]);
      if (!MATTER_SIGNED_KINDS.includes(kind)){ if (v) throw {message:"Verfasser und Ort/Datum gibt es nur bei Vorwort und Nachwort."}; continue; }
      if (v !== (h[k] || "")) md = matterHeadSet(md, k, v || null);
    }
    const files = {[item.path]:md}, orig = {[item.path]:cur.text};
    if (title !== item.title){ const gy = (await getFile("ghostwriter.yml", work, true)).text; orig["ghostwriter.yml"] = gy; files["ghostwriter.yml"] = matterRetitle(gy, item.id, title); }
    const what = opts.what ? opts.what(kind, title) : `${matterLabel(kind, title)} gespeichert`, r = await commit(changed(files, orig), what, {action});
    S.msg = savedMsg(`${what}.`, r);
  } catch (e) { S.msg = failMsg(e); }
  S.from = null; show("matter", kind || undefined);
}
const matterUpdate = d => matterSave(d, "matter.update");
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"matter.create": data => matterCreate(data), "matter.update": data => matterUpdate(data)});
