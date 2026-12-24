/* ---------- Varianten eines Abschnitts oder Kapitels (#646, #1873 Teil C) ----------
   Eine Variante ist eine alternative Fassung des Manuskripts, keine Freigabe. Die Regeln sind dieselben wie in
   scripts/variants.py: die Fassung liegt in `varianten/<ziel-id>.yml` (Schema `schemas/variants.schema.json`), getrennt
   von Manuskript, Freigaben und Auflagen. „Übernehmen“ schreibt nur `## Manuskript`, setzt den Abschnitt auf `revision`,
   nimmt Abschnitts- und Kapitelfreigaben zurück und lässt die Variante als `adopted` stehen (eine frühere wird `superseded`).
   Verworfen bleibt die Datei erhalten. Die App zeigt eine eigene Ansicht (kein ghostwriter-ui-Widget): die Vorlage
   `varianten` gibt es in der eingebauten UI-Laufzeit nicht. */
const VNT_FOLDER = "varianten";
const VNT_STATUS = {open:"offen", working:"in Arbeit", adopted:"übernommen", discarded:"verworfen", superseded:"ersetzt"};
const VNT_RESET = ["ready_for_assembly", "assembly", "review", "ready_for_approval", "approved"];

const vntYaml = () => window.jsyaml;
function vntNow(){ return new Date().toISOString().slice(0, 19) + "Z"; }
function vntNewId(){
  const b = new Uint8Array(4);
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(b);
  else for (let i = 0; i < 4; i++) b[i] = Math.floor(Math.random() * 256);
  return "var-" + [...b].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function vntDigest(sections){
  const text = Object.keys(sections).map(sid => sid + "\0" + sections[sid]).join("\n\0\n");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return "sha256:" + [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 16);
}
function vntPath(id){ return VNT_FOLDER + "/" + id + ".yml"; }
async function vntRead(path){ try { const f = await getFile(path, S.readRef, true); return f ? f.text : null; } catch (e) { return null; } }

/* Ziele wie variants.py targets(): Kapitel und Abschnitte mit Nummer, Kapitel und Abschnittsliste. */
function vntTargets(){
  const out = {};
  (S.struct || []).forEach((c, ci) => {
    out[c.id] = {kind:"chapter", id:c.id, number:String(ci + 1), title:c.title, chapter:c, sections:c.sections || []};
    (c.sections || []).forEach((s, si) => { out[s.id] = {kind:"section", id:s.id, number:`${ci + 1}.${si + 1}`, title:s.title, chapter:c, sections:[s]}; });
  });
  return out;
}
function vntLocate(key){
  key = String(key == null ? "" : key).trim().replace(/^(Kapitel|Abschnitt)\s+/i, "");
  const all = vntTargets();
  if (all[key]) return all[key];
  if (/^\d+\.\d+$/.test(key)){ const hit = Object.values(all).find(x => x.kind === "section" && x.number === key); if (hit) return hit; }
  if (/^\d+$/.test(key)){ const hit = Object.values(all).find(x => x.kind === "chapter" && x.number === key); if (hit) return hit; }
  throw {message:`Ziel „${key}“ nicht gefunden: Abschnitt N.M, Abschnitts-ID, Kapitelnummer oder Kapitel-ID angeben.`};
}
const vntTargetLabel = t => t.kind === "chapter" ? `Kapitel ${t.number} „${t.title}“` : `Abschnitt ${t.number} „${t.title}“`;
const vntSectionIds = t => t.sections.map(s => s.id);

/* Manuskript wie render_view.section_file(): alles nach „## Manuskript“. */
function vntManuscript(text){
  const i = String(text || "").indexOf("\n## Manuskript\n");
  return i < 0 ? "" : text.slice(i + "\n## Manuskript\n".length).trim();
}
async function vntCurrent(target){
  const out = {};
  for (const sec of target.sections){ const t = await vntRead(sec.path); out[sec.id] = vntManuscript(t); }
  return out;
}
function vntCheckSections(target, sections){
  const want = new Set(vntSectionIds(target)), have = new Set(Object.keys(sections || {}));
  const missing = [...want].filter(x => !have.has(x)), extra = [...have].filter(x => !want.has(x));
  if (missing.length || extra.length) throw {message:"Abschnitte der Variante passen nicht zum Ziel" + (missing.length || extra.length ? " (" + [missing.length ? "fehlt: " + missing.join(", ") : "", extra.length ? "unbekannt: " + extra.join(", ") : ""].filter(Boolean).join("; ") + ")" : "")};
  for (const sid of Object.keys(sections)) if (typeof sections[sid] !== "string") throw {message:`Abschnitt ${sid}: Text fehlt`};
}
const vntClean = (target, sections) => { const out = {}; vntSectionIds(target).forEach(sid => { out[sid] = String(sections[sid]).trim(); }); return out; };

async function vntLoad(id){
  const text = await vntRead(vntPath(id));
  if (text == null) return {format:1, target:id, kind:"", base:"", updated:"", variants:[]};
  const d = vntYaml().load(text);
  if (!d || typeof d !== "object" || !Array.isArray(d.variants)) throw {message:`${vntPath(id)}: keine gültige Variantendatei`};
  return d;
}
function vntDump(d){
  const out = {format:1, target:d.target, kind:d.kind, base:d.base || "", updated:d.updated || "", variants:(d.variants || []).map(v => {
    const o = {id:v.id, label:v.label, status:v.status, created_at:v.created_at, updated_at:v.updated_at, sections:v.sections};
    if (v.note) o.note = v.note;
    if (v.adopted_at) o.adopted_at = v.adopted_at;
    if (v.discarded_at) o.discarded_at = v.discarded_at;
    if (v.discarded_reason) o.discarded_reason = v.discarded_reason;
    return o;
  })};
  return vntYaml().dump(out, {lineWidth:-1, noRefs:true});
}
function vntNextLabel(d){
  const used = new Set((d.variants || []).map(v => String(v.label || "")));
  for (let i = 0; i < 26; i++){ const l = String.fromCharCode(65 + i); if (!used.has(l)) return l; }
  return "V" + ((d.variants || []).length + 1);
}
async function vntFind(variantId){
  const entries = (await listDefault(VNT_FOLDER)).filter(e => /\.yml$/.test(e.name));
  for (const e of entries){
    const text = await vntRead(VNT_FOLDER + "/" + e.name); if (text == null) continue;
    let d; try { d = vntYaml().load(text); } catch (x) { continue; }
    if (!d || !Array.isArray(d.variants)) continue;
    const index = d.variants.findIndex(v => v && v.id === variantId);
    if (index >= 0) return {targetId:d.target || e.name.replace(/\.yml$/, ""), data:d, index, variant:d.variants[index]};
  }
  throw {message:`Variante „${variantId}“ nicht gefunden.`};
}
async function vntSave(target, data, message, action){
  const r = await commit([{path:vntPath(target.id), content:vntDump(data)}], message, {action});
  S.msg = savedMsg("Variante gespeichert.", r);
  return r;
}
async function vntDone(target){ return show("variants", target.id); }

/* ---------- Aktionen ---------- */
async function vntCreate(data){
  data = data || {}; busy("Variante wird angelegt …");
  try {
    const target = vntLocate(data.target || data.target_id || "");
    const file = await vntLoad(target.id);
    let sections = data.sections;
    if (sections == null && data.from){ const src = await vntFind(String(data.from)); sections = JSON.parse(JSON.stringify(src.variant.sections)); }
    if (sections == null) sections = await vntCurrent(target);
    vntCheckSections(target, sections);
    sections = vntClean(target, sections);
    const label = String(data.label || "").trim() || vntNextLabel(file);
    if ((file.variants || []).some(v => String(v.label) === label)) throw {message:`Variante „${label}“ gibt es für dieses Ziel schon.`};
    const stamp = vntNow(), variant = {id:vntNewId(), label, status:"open", created_at:stamp, updated_at:stamp, sections};
    if (String(data.note || "").trim()) variant.note = String(data.note).trim();
    file.format = 1; file.target = target.id; file.kind = target.kind;
    if (!file.base) file.base = await vntDigest(await vntCurrent(target));
    file.updated = stamp;
    file.variants = file.variants || []; file.variants.push(variant);
    await vntSave(target, file, `Variante „${label}“ für ${vntTargetLabel(target)} angelegt`, "variant.create");
  } catch (e) { S.msg = failMsg(e); }
  return data.target ? vntDoneSafe(data.target) : back();
}
function vntDoneSafe(key){ try { return show("variants", vntLocate(key).id); } catch (e) { return back(); } }

async function vntUpdate(data){
  data = data || {}; busy("Variante wird gespeichert …");
  let target = null;
  try {
    const found = await vntFind(String(data.variant || ""));
    target = vntLocate(found.targetId);
    if (found.variant.status === "adopted") throw {message:"Eine übernommene Fassung wird nicht nachträglich geändert; lege eine neue Variante an."};
    let sections = data.sections != null ? data.sections : found.variant.sections;
    vntCheckSections(target, sections); sections = vntClean(target, sections);
    const label = String(data.label == null ? "" : data.label).trim();
    if (label && found.data.variants.some((v, i) => i !== found.index && String(v.label) === label)) throw {message:`Variante „${label}“ gibt es für dieses Ziel schon.`};
    const stamp = vntNow();
    Object.assign(found.variant, {sections, status:"working", updated_at:stamp});
    if (label) found.variant.label = label;
    if (data.note != null) found.variant.note = String(data.note).trim();
    found.data.updated = stamp;
    await vntSave(target, found.data, `Variante „${found.variant.label}“ geändert`, "variant.update");
  } catch (e) { S.msg = failMsg(e); }
  return target ? vntDone(target) : back();
}
async function vntContinue(data){
  busy("Variante wird geöffnet …"); let target = null;
  try {
    const found = await vntFind(String((data && data.variant) || ""));
    target = vntLocate(found.targetId);
    if (found.variant.status === "adopted") throw {message:"Diese Fassung ist bereits übernommen."};
    const stamp = vntNow();
    Object.assign(found.variant, {status:"working", updated_at:stamp}); delete found.variant.discarded_at; delete found.variant.discarded_reason;
    found.data.updated = stamp;
    await vntSave(target, found.data, `Variante „${found.variant.label}“ weiter ausarbeiten`, "variant.continue");
  } catch (e) { S.msg = failMsg(e); }
  return target ? vntDone(target) : back();
}
async function vntDiscard(data){
  data = data || {}; busy("Variante wird verworfen …"); let target = null;
  try {
    const found = await vntFind(String(data.variant || ""));
    target = vntLocate(found.targetId);
    if (found.variant.status === "adopted") throw {message:"Eine übernommene Fassung wird nicht verworfen."};
    const reason = String(data.reason || "").trim();
    if (!reason) throw {message:"Zum Verwerfen gehört ein Grund."};
    const stamp = vntNow();
    Object.assign(found.variant, {status:"discarded", discarded_at:stamp, discarded_reason:reason, updated_at:stamp});
    found.data.updated = stamp;
    await vntSave(target, found.data, `Variante „${found.variant.label}“ verworfen`, "variant.discard");
  } catch (e) { S.msg = failMsg(e); }
  return target ? vntDone(target) : back();
}

/* Manuskript ersetzen wie variants.py _replace_manuscript() */
function vntReplaceManuscript(text, manuscript){
  const m = /^## Manuskript[ \t]*\n/m.exec(text);
  if (!m) throw {message:"Abschnittsdatei hat keinen Abschnitt „## Manuskript“."};
  const start = m.index + m[0].length, rest = text.slice(start), n = /^## /m.exec(rest);
  const end = n ? start + n.index : text.length, body = String(manuscript).trim();
  const prefix = text.slice(0, start), suffix = text.slice(end);
  return prefix + (body ? "\n" + body : "") + (suffix.trim() ? "\n\n" + suffix.replace(/^\n+/, "") : "\n");
}
/* Offener Checkout sperrt das Kapitel (scripts/checkout.py, checkouts.yml). */
async function vntCheckoutLock(chapterId){
  const text = await vntRead("checkouts.yml"); if (!text) return "";
  let d; try { d = vntYaml().load(text) || {}; } catch (e) { return ""; }
  for (const e of d.checkouts || []){
    if (!e || e.status !== "ausgecheckt") continue;
    const back = new Set((e.zurueckgeholt || []).flatMap(r => (r && r.chapters) || [])), b = e.bereich || {};
    if ((b.book ? !back.has(chapterId) : (b.chapters || []).includes(chapterId) && !back.has(chapterId))) return `Das Kapitel ist ausgecheckt${e.gegenleser ? " an " + e.gegenleser : ""} (${e.id}); erst den Checkout beenden.`;
  }
  return "";
}
async function vntAdopt(data){
  data = data || {}; busy("Variante wird übernommen …"); let target = null;
  try {
    if (!(data.confirm === true || data.confirm === "true")) throw {message:"Übernehmen nur mit ausdrücklicher Bestätigung."};
    const found = await vntFind(String(data.variant || ""));
    target = vntLocate(found.targetId);
    if (found.variant.status === "discarded") throw {message:"Eine verworfene Fassung wird nicht übernommen; „Weiterarbeiten“ öffnet sie wieder."};
    if (found.variant.status === "adopted") throw {message:"Diese Fassung ist bereits übernommen."};
    const lock = await vntCheckoutLock(target.chapter.id); if (lock) throw {message:lock};
    vntCheckSections(target, found.variant.sections);
    const current = await vntCurrent(target), curDigest = await vntDigest(current);
    if (found.data.base && curDigest !== found.data.base && !(data.force === true || data.force === "true")) throw {message:"Der aktuelle Text hat sich seit Anlage der Variante geändert. Neu vergleichen oder mit „trotzdem übernehmen“ bestätigen."};
    const waived = ((S.cfg && S.cfg.workflow) || {}).require_section_writing_approval === false;
    const texts = {}, heads = {};
    for (const sec of target.sections){ const t = await vntRead(sec.path); if (t == null) throw {message:`${sec.path}: Abschnittsdatei nicht lesbar`}; texts[sec.id] = t; heads[sec.id] = front(t); if (!((heads[sec.id].approvals || {}).writing) && !waived) throw {message:`Abschnitt ${sec.id}: Schreibfreigabe fehlt; Variante nicht übernommen.`}; }
    const files = {}, changedIds = [];
    for (const sec of target.sections){
      const sid = sec.id, next = fmSet(fmSet(vntReplaceManuscript(texts[sid], found.variant.sections[sid]), "status", "revision"), "section", "false");
      if (next !== texts[sid]){ files[sec.path] = next; changedIds.push(sid); }
    }
    const by = await login().catch(() => "chat"), commitSha = S.head || "0000000", at = vntNow();
    const approvalsText = await vntRead("approvals.yml");
    let approvals = null; try { approvals = approvalsText ? (vntYaml().load(approvalsText) || {entries:[]}) : {entries:[]}; } catch (e) { approvals = {entries:[]}; }
    if (!Array.isArray(approvals.entries)) approvals.entries = [];
    const addRevoke = (kind, id, note) => approvals.entries.push({kind, id, action:"revoked", at, by, commit:commitSha, note});
    let approvalsChanged = false;
    for (const sec of target.sections){
      const h = heads[sec.id];
      if ((h.approvals || {}).section || h.status === "approved"){ addRevoke("section", sec.id, "Variante übernommen; Abschnittsfreigabe zurückgenommen"); approvalsChanged = true; }
    }
    const ch = target.chapter, chapterReset = VNT_RESET.includes(ch.status) || !!(ch.status === "approved");
    if (chapterReset){
      addRevoke("chapter", ch.id, "Variante übernommen; Kapitelfreigabe zurückgenommen"); approvalsChanged = true;
      const gy = await vntRead("ghostwriter.yml");
      if (gy != null) files["ghostwriter.yml"] = vntChapterStatus(gy, ch.id, "in_progress");
    }
    if (approvalsChanged) files["approvals.yml"] = vntYaml().dump(approvals, {lineWidth:-1, noRefs:true});
    const readmePath = ch.path + "/README.md", readme = await vntRead(readmePath);
    if (readme != null){
      let r = readme.replace(/(^## Kapitelstatus\n\n)`[^`]+`/m, "$1`in_progress`");
      const numOf = sid => target.kind === "chapter" ? `${target.number}.${target.sections.findIndex(s => s.id === sid) + 1}` : target.number;
      changedIds.forEach(sid => { r = r.replace(new RegExp("^(\\| " + numOf(sid).replace(".", "\\.") + " \\|.*\\| )`[^`]+`( \\|)$", "m"), "$1`revision`$2"); });
      if (r !== readme) files[readmePath] = r;
    }
    const stamp = vntNow();
    found.data.variants.forEach((v, i) => { if (i === found.index) Object.assign(v, {status:"adopted", adopted_at:stamp, updated_at:stamp}); else if (v.status === "adopted") Object.assign(v, {status:"superseded", updated_at:stamp}); });
    found.data.updated = stamp;
    files[vntPath(target.id)] = vntDump(found.data);
    const list = Object.keys(files).map(path => ({path, content:files[path]}));
    const r = await commit(list, `Variante „${found.variant.label}“ für ${vntTargetLabel(target)} übernommen`, {action:"variant.adopt"});
    S.msg = savedMsg("Variante übernommen.", r);
    S.sec = null;
  } catch (e) { S.msg = failMsg(e); }
  return target ? vntDone(target) : back();
}
/* Kapitelstatus in ghostwriter.yml ändern, Kommentare und Reihenfolge bleiben (wie variants.py _chapter_status). */
function vntChapterStatus(text, chId, status){
  const st = splitStructure(text), c = st.chs.find(b => b.id === chId);
  if (!c) return text;
  const pad = " ".repeat(st.K), line = pad + "status: " + status;
  const i = c.head.findIndex(l => new RegExp("^" + pad + "status:").test(l));
  if (i >= 0) c.head[i] = line;
  else { const p = c.head.findIndex(l => new RegExp("^" + pad + "path:").test(l)); c.head.splice(p >= 0 ? p + 1 : c.head.length, 0, line); }
  return joinStructure(st);
}

/* ---------- Ansicht (eigene Darstellung, kein ghostwriter-ui-Widget) ---------- */
const vntEsc = v => typeof esc === "function" ? esc(v) : String(v == null ? "" : v);
function vntViewHtml(target, file, current){
  const rows = (file.variants || []).map(v => {
    const st = VNT_STATUS[v.status] || v.status, on = v.status !== "adopted" && v.status !== "discarded";
    return `<div class="card" data-variant-id="${vntEsc(v.id)}" style="margin-bottom:12px">
      <div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap"><b>Variante ${vntEsc(v.label)}</b><span class="dim">${vntEsc(st)}</span><span class="dim" style="margin-left:auto">${vntEsc(v.updated_at || "")}</span></div>
      ${v.note ? `<p class="dim" style="margin:6px 0">${vntEsc(v.note)}</p>` : ""}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
        ${on ? `<button class="btn" data-vnt="continue" data-id="${vntEsc(v.id)}">Weiterarbeiten</button>` : ""}
        ${on ? `<button class="btn" data-vnt="adopt" data-id="${vntEsc(v.id)}">Übernehmen</button>` : ""}
        ${on ? `<button class="btn" data-vnt="discard" data-id="${vntEsc(v.id)}">Verwerfen</button>` : ""}
      </div></div>`;
  }).join("");
  const sec = target.sections.map(s => `<label class="dim" style="display:block;margin-top:8px">${vntEsc(s.title)}</label>
    <textarea class="gw-in" data-vnt-sec="${vntEsc(s.id)}" rows="6" style="width:100%;box-sizing:border-box;font-family:var(--font-mono-plain)">${vntEsc(current[s.id] || "")}</textarea>`).join("");
  return `<div class="one"><div class="row" style="display:flex;gap:8px;align-items:center;margin-bottom:10px">
      <button class="btn" data-vnt="back">‹ Zurück</button>
      <b>Varianten · ${vntEsc(vntTargetLabel(target))}</b>
    </div>
    ${rows || `<p class="dim">Noch keine Variante. Lege unten eine an; sie ändert das Manuskript nicht.</p>`}
    <div class="card" style="margin-top:12px"><b>Neue Variante</b>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
        <input class="gw-in" data-vnt="label" placeholder="Name (A, B …)" style="width:120px">
        <input class="gw-in" data-vnt="note" placeholder="Notiz (optional)" style="flex:1;min-width:160px">
      </div>
      ${sec}
      <div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="btn" data-vnt="create">Variante anlegen</button></div>
    </div></div>`;
}
function vntCollect(root){
  const val = k => { const el = root.querySelector(`[data-vnt="${k}"]`); return el ? el.value : ""; };
  const sections = {};
  root.querySelectorAll("[data-vnt-sec]").forEach(t => { sections[t.getAttribute("data-vnt-sec")] = t.value; });
  return {label:val("label"), note:val("note"), sections};
}
async function vntView(key){
  S.msg = S.msg || null; crumbs();
  let target;
  try { target = vntLocate(key); } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; return show("project"); }
  busy("Varianten werden geladen …");
  try {
    const file = await vntLoad(target.id), current = await vntCurrent(target);
    const app = $("app"); app.innerHTML = msgBox() + `<div id="gw-vnt">${vntViewHtml(target, file, current)}</div>`;
    const root = app.querySelector("#gw-vnt");
    if (!root) return;
    root.addEventListener("click", async ev => {
      const b = ev.target.closest ? ev.target.closest("[data-vnt]") : null; if (!b) return;
      const what = b.getAttribute("data-vnt"), id = b.getAttribute("data-id") || "";
      if (what === "back"){ S.msg = null; return back(); }
      if (what === "create"){ const d = vntCollect(root); return vntCreate(Object.assign({target:target.id}, d)); }
      if (what === "continue"){ return vntContinue({variant:id}); }
      if (what === "adopt"){
        const ok = typeof window.confirm === "function" ? window.confirm("Variante übernehmen? Das schreibt den Text in das Manuskript und nimmt Abschnitts- und Kapitelfreigaben zurück.") : true;
        return ok ? vntAdopt({variant:id, confirm:true}) : null;
      }
      if (what === "discard"){ const reason = typeof window.prompt === "function" ? window.prompt("Grund für das Verwerfen:") : ""; if (!reason) return null; return vntDiscard({variant:id, reason}); }
      return null;
    });
  } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; $("app").innerHTML = msgBox(); }
}

/* „Varianten“ in Abschnitts- und Kapitelansicht (die Vorlagen kennen den Knopf nicht). */
function vntTargetFor(name, root){
  try {
    if (name === "section"){ const el = root.querySelector("#gw-abschnitt[data-section-id]"); return el ? el.getAttribute("data-section-id") : (S.sec && S.sec.id) || ""; }
    if (name === "chapter"){ const el = root.querySelector("#gw-kapitel[data-chapter-id]"); return el ? el.getAttribute("data-chapter-id") : ((chapters()[S.chap] || {}).id || ""); }
  } catch (e) {}
  return "";
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {variants: vntView});
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "variant.open": data => { const id = String((data && (data.target || data.target_id)) || ""); S.from = here(); return show("variants", id); },
  "variant.create": data => vntCreate(data),
  "variant.update": data => vntUpdate(data),
  "variant.continue": data => vntContinue(data),
  "variant.discard": data => vntDiscard(data),
  "variant.adopt": data => vntAdopt(data)
});
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
  if (prev) prev(name, root);
  if (name !== "section" && name !== "chapter") return;
  const id = vntTargetFor(name, root); if (!id || !root || !root.insertAdjacentHTML) return;
  if (root.previousElementSibling && root.previousElementSibling.hasAttribute && root.previousElementSibling.hasAttribute("data-vnt-bar")) return;
  const btn = `<div class="row" data-vnt-bar style="display:flex;justify-content:flex-end;margin:0 0 8px"><button class="btn" data-vnt-open="${vntEsc(id)}">Varianten</button></div>`;
  try { root.insertAdjacentHTML("beforebegin", btn); const b = root.previousElementSibling && root.previousElementSibling.querySelector ? root.previousElementSibling.querySelector("[data-vnt-open]") : null; if (b) b.addEventListener("click", () => { S.from = here(); show("variants", id); }); } catch (e) {}
}; }
