/* ---------- Hinweisliste je Abschnitt (#1031, Q166): Bemerkungen zu Textstellen ohne KI ----------
   Der Autor markiert eine Stelle im Editor, wählt „Bemerkung“ und hält fest, was ihm dazu einfällt: Notiz, Frage oder Änderungsauftrag. Die Hinweise stehen
   versioniert in `hinweisliste/<abschnitts-id>.yml` (Schema `schemas/section-notes.schema.json`, Format wie `scripts/section_notes.py`), eine Datei je Abschnitt. Das Erfassen
   ändert den Manuskripttext nie und ruft keine KI auf. Die Dateien sind privater Buchinhalt: sie liegen im Arbeits-Branch bzw. Änderungspaket des Buchs, nie im Programm-Repository.

   Speichern: jede Änderung der Liste (neuer Hinweis, erledigt, wieder öffnen, Stelle neu setzen) liest die Datei frisch vom Arbeits-Branch, wendet nur diese eine Änderung darauf an
   und schreibt sie in einem eigenen Commit (wie jede Änderung über `commit`, mit Änderungspaket). Gleiche Kennung = derselbe Hinweis (`hw-xxxxxxxx`, auf dem Gerät erzeugt):
   Wiederholen legt nichts doppelt an. Ohne Netz geht die Datei in die Outbox (`localCommit`); beim Hochladen führt `hwMergeTexts` beide Stände ohne Verlust und ohne Doppelung nach
   Kennung zusammen (jüngeres `updated` gewinnt, wie `section_notes.merge_notes`). Eine unlesbare Datei wird nie überschrieben.

   Fundstelle: wie in markieren-web.js (`anchorOf`/`anchorFind`), bezogen auf den gespeicherten Text. Beim Anzeigen wird sie dem heutigen Text zugeordnet, nur lesend (`hwResolve`):
   found, check (Zitat steht einmal, Umgebung geändert), ambiguous, changed (nur der Anfang führt zu einer Stelle: Vorschlag), lost. Nur `found` gilt als zugeordnet; alles andere wird gezeigt
   und braucht „Stelle neu setzen“ durch den Autor. Ein Hinweis verschwindet nie, auch nicht bei gelöschter Textstelle. Erledigt wird nur durch ausdrückliches Klicken. */
const HW_FOLDER = "hinweisliste", HW_KINDS = ["note", "question", "change_request"];
const HW_KIND_DE = {note:"Notiz", question:"Frage", change_request:"Änderungsauftrag"}, HW_STATE_DE = {open:"offen", done:"erledigt"};
const HW_RES_DE = {found:"", section:"", check:"Umgebung geändert – Stelle prüfen", ambiguous:"mehrdeutig – Stelle wählen", changed:"Wortlaut geändert – Stelle prüfen", lost:"Textstelle nicht mehr vorhanden – Hinweis bleibt erhalten"};
const HW_ID = /^hw-[0-9a-f]{8}$/, HW_SEC = /^(sec|mat)-[a-z0-9][a-z0-9-]*$/, HW_TEXT_MAX = 4000;
const hwPath = sid => HW_FOLDER + "/" + sid + ".yml";
const hwIs = p => /^hinweisliste\/(sec|mat)-[a-z0-9][a-z0-9-]*\.yml$/.test(String(p));
const hwStamp = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");
const hwYaml = () => window.jsyaml;

/* ----- Datei lesen und schreiben (rein) ----- */
const HW_NOTE_KEYS = ["id", "kind", "text", "state", "created", "updated", "author", "anchor", "done_at", "done_note"];
const HW_ANCHOR_KEYS = ["quote", "before", "after", "paragraph", "base", "base_commit", "reviewed"];
const hwStr = v => v == null ? "" : v instanceof Date ? v.toISOString().replace(/\.\d+Z$/, "Z") : String(v);
/* Ein Hinweis in fester Schlüsselfolge; null, wenn er nicht dem Schema entspricht (dann wird die Datei nicht angefasst) */
function hwClean(n){
  if (!n || typeof n !== "object" || !HW_ID.test(n.id) || !HW_KINDS.includes(n.kind) || typeof n.text !== "string" || !n.text.trim() || n.text.length > HW_TEXT_MAX || !["open", "done"].includes(n.state) || !n.created) return null;
  const out = {};
  for (const k of HW_NOTE_KEYS){
    if (n[k] == null || n[k] === "") continue;
    if (k === "anchor"){
      const a = n.anchor; if (!a || typeof a !== "object" || typeof a.quote !== "string" || !a.quote) return null;
      const c = {}; for (const j of HW_ANCHOR_KEYS) if (a[j] != null && (a[j] !== "" || j === "before" || j === "after")) c[j] = j === "paragraph" ? Number(a[j]) : j === "reviewed" ? hwStr(a[j]) : a[j];
      out.anchor = c;
    } else out[k] = k === "created" || k === "updated" || k === "done_at" ? hwStr(n[k]) : n[k];
  }
  return out;
}
/* {notes, section} oder {error}; ein leerer Text ist eine leere Liste */
function hwParse(text){
  if (!String(text || "").trim()) return {notes:[], section:""};
  let d; try { const y = hwYaml(); d = y.load(String(text), {schema:y.JSON_SCHEMA}); } catch (e) { return {error:"Die Datei ist kein gültiges YAML."}; }
  if (!d || typeof d !== "object" || !Array.isArray(d.notes)) return {error:"Die Datei ist keine Hinweisliste."};
  const notes = []; for (const n of d.notes){ const c = hwClean(n); if (!c) return {error:"Ein Hinweis in der Datei entspricht nicht dem Format."}; notes.push(c); }
  return {notes, section:typeof d.section === "string" ? d.section : ""};
}
function hwDump(sid, notes){
  return hwYaml().dump({format:1, section:sid, notes:notes.map(n => hwClean(n) || n)}, {lineWidth:-1, noRefs:true, sortKeys:false});
}
const hwMoment = v => { const t = Date.parse(hwStr(v)); return Number.isNaN(t) ? -Infinity : t; };
/* Zwei Stände derselben Liste vereinen (wie section_notes.merge_notes): gleiche Kennung = derselbe Hinweis, der Stand mit dem jüngeren `updated` (sonst `created`) gilt, bei Gleichstand `ours`;
   die Reihenfolge von `ours` bleibt, neue Hinweise von `theirs` folgen */
function hwMerge(ours, theirs){
  const out = ours.map(n => Object.assign({}, n)), at = new Map(out.map((n, i) => [n.id, i]));
  for (const o of theirs){
    const i = at.get(o.id);
    if (i == null){ at.set(o.id, out.length); out.push(Object.assign({}, o)); }
    else if (hwMoment(o.updated || o.created) > hwMoment(out[i].updated || out[i].created)) out[i] = Object.assign({}, o);
  }
  return out;
}
/* Lokale Datei und Stand auf GitHub zusammenführen (Outbox): Text der vereinten Liste; der Text auf GitHub unverändert, wenn dort schon alles steht; null, wenn eine Seite nicht lesbar ist */
function hwMergeTexts(localText, remoteText){
  const l = hwParse(localText), r = hwParse(remoteText); if (l.error || r.error) return null;
  const merged = hwMerge(r.notes, l.notes);
  return JSON.stringify(merged) === JSON.stringify(r.notes) ? remoteText : hwDump(l.section || r.section, merged);
}
/* Eine Änderung auf eine frisch gelesene Liste anwenden; nie mehr als diese eine Änderung (add, state, anchor) */
function hwApply(notes, op){
  const list = notes.map(n => Object.assign({}, n)), at = list.findIndex(n => n.id === op.id || (op.note && n.id === op.note.id));
  if (op.type === "add"){ if (at < 0) list.push(op.note); return list; }
  if (at < 0) throw {message:"Den Hinweis gibt es in der gespeicherten Liste nicht mehr. Lade den Abschnitt neu."};
  const n = list[at];
  if (op.type === "state"){
    n.state = op.state; n.updated = op.at; delete n.done_at; delete n.done_note;
    if (op.state === "done"){ n.done_at = op.at; if (op.note) n.done_note = op.note; }
  } else if (op.type === "anchor"){ n.anchor = Object.assign({}, op.anchor, {reviewed:op.at.slice(0, 10)}); n.updated = op.at; }
  return list;
}
function hwId(taken){
  for (;;){
    const b = new Uint8Array(4); (typeof crypto !== "undefined" ? crypto : window.crypto).getRandomValues(b);
    const id = "hw-" + [...b].map(x => x.toString(16).padStart(2, "0")).join(""); if (!taken || !taken.has(id)) return id;
  }
}
function hwNew(kind, text, anchor, author, taken, when){
  const n = {id:hwId(taken), kind, text:String(text || "").trim(), state:"open", created:when || hwStamp()};
  if (author) n.author = author;
  if (anchor) n.anchor = anchor;
  return n;
}
/* Fundstelle dem heutigen Text zuordnen (nur lesend); nur `found` gilt als zugeordnet */
function hwResolve(a, text, baseNow){
  if (!a) return {status:"section"};
  const f = anchorFind(text, a, baseNow), para = h => markParaAt(text, h.from).n;
  if (f.status === "exact") return {status:"found", from:f.from, to:f.to, paragraph:para(f)};
  if (f.status === "moved") return {status:anchorCtx(text, f, a) ? "found" : "check", from:f.from, to:f.to, paragraph:para(f)};
  if (f.status === "partial") return {status:"changed", from:f.from, to:f.to, paragraph:para(f)};
  if (f.status === "ambiguous" && f.hits.length > 1) return {status:"ambiguous", candidates:[...new Set(f.hits.map(para))]};
  return {status:"lost"};
}
function hwDescribe(r){
  let t = HW_RES_DE[r.status] || "";
  if (r.status === "ambiguous" && r.candidates && r.candidates.length) t += " (Absätze " + r.candidates.join(", ") + ")";
  else if ((r.status === "changed" || r.status === "check") && r.paragraph) t += " (Absatz " + r.paragraph + ")";
  return t;
}
/* Fundstelle für einen neuen Hinweis: bezogen auf den gespeicherten Text `saved` (die Datei wird beim Speichern des Abschnitts so geschrieben). {anchor} oder {error} */
function hwAnchorFor(saved, a, baseSaved){
  const f = anchorFind(saved, a, baseSaved);
  if (f.status !== "exact" && f.status !== "moved") return {error:f.status === "ambiguous" ? "Die Stelle kommt im gespeicherten Text mehrfach vor. Markiere ein längeres Stück." : "Diese Stelle steht noch nicht im gespeicherten Text. Speichere den Abschnitt zuerst und setze die Bemerkung dann."};
  if (f.hits.length !== 1 && !anchorCtx(saved, f, a)) return {error:"Die Stelle ist im gespeicherten Text nicht eindeutig. Speichere den Abschnitt zuerst und markiere sie noch einmal."};
  return {anchor:anchorOf(saved, f.from, f.to, baseSaved)};
}

/* ----- Zugriff auf die Datei im Buch ----- */
const HW = {sid:"", path:"", notes:[], error:"", ready:false, local:false, showDone:false, busy:false, msg:null, el:null, token:0};
const hwNoFile = e => !!(e && (e.status === 404 || e.code === "http_404"));
const hwNet = e => !!(e && (e.code === "offline" || e.code === "server_unavailable"));
async function hwRead(path, ref, fresh, allowStale){   // {text, sha} oder null, wenn es die Datei (noch) nicht gibt
  try { const f = await getFile(path, ref, fresh, allowStale); return {text:f.text, sha:f.sha || null}; }
  catch (e) { if (hwNoFile(e)) return null; throw e; }
}
async function hwLoad(){
  const sid = HW.sid, path = HW.path, my = ++HW.token;
  try {
    const f = await hwRead(path, S.readRef, false, true), p = f ? hwParse(f.text) : {notes:[]};
    if (my !== HW.token) return;
    if (p.error){ HW.error = p.error; HW.notes = []; } else { HW.error = ""; HW.notes = p.notes; }
  } catch (e) { if (my !== HW.token) return; HW.error = "Die Hinweisliste kann gerade nicht gelesen werden (" + String(errText(e)).replace(/\.$/, "") + ")."; HW.notes = []; }
  try { const o = GW_PORTS.outbox && S.book ? await GW_PORTS.outbox.overlay(S.book.branch) : []; HW.local = o.some(f => f.path === path); } catch (e) { HW.local = false; }
  HW.ready = true; if (sid === HW.sid) hwDraw();
}
/* Eine Änderung speichern. Frisch lesen, nur diese Änderung anwenden, schreiben; bei „Branch inzwischen geändert“ erneut. Ohne Netz in die Outbox (wie saveSection). */
async function hwSave(op, what){
  if (HW.error) throw {message:"Die Hinweisliste ist nicht lesbar und bleibt unverändert."};
  const sid = HW.sid, path = HW.path, netErr = hwNet;
  const attempt = async local => {
    const work = local ? workOf(S.book) : await prepareWork();
    let cur = null;
    try { cur = await hwRead(path, local ? S.readRef : work, !local, local); } catch (e) { if (!local) throw e; }   // offline unbekannt: die Outbox führt beim Hochladen nach Kennung zusammen
    const p = cur ? hwParse(cur.text) : {notes:[]};
    if (p.error) throw {message:"Die Hinweisliste auf GitHub ist nicht lesbar (" + p.error + ") und bleibt unverändert."};
    const text = hwDump(sid, hwApply(p.notes, op));
    if (cur && JSON.stringify(hwParse(text).notes) === JSON.stringify(p.notes)) return {nothing:true};
    const files = [{path, content:text}];
    return local ? await localCommit(files, what, {action:"hinweis.update", seen:{[path]:cur ? cur.sha : null}, base:{[path]:cur ? cur.text : ""}}) : await commit(files, what, {action:"hinweis.update"});
  };
  const canLocal = !!GW_PORTS.outbox, local = canLocal && (GW_PORTS.outbox.offline() || await GW_PORTS.outbox.pending(S.book.branch));
  for (let i = 0; ; i++){
    try { try { return await attempt(!!local); } catch (e) { if (local || !canLocal || !netErr(e)) throw e; return await attempt(true); } }
    catch (e) { if (i < 2 && e && e.status === 422) continue; throw e; }
  }
}
async function hwDo(op, what, done){
  if (HW.busy) return; HW.busy = true; HW.msg = {kind:"info", text:"Wird gespeichert …"}; hwDraw();
  try {
    needWrite();
    const r = await hwSave(op, what);
    HW.msg = r.nothing ? {kind:"info", text:"Keine Änderung – nichts gespeichert."}
      : r.local ? {kind:"warn", text:done + " Nur auf diesem Gerät gespeichert, noch nicht hochgeladen. Es wird hochgeladen, sobald GitHub wieder erreichbar ist."}
      : r.pr ? {kind:"ok", html:`${esc(done)} Änderungspaket <a href="${esc(r.pr.url)}" target="_blank" rel="noopener">#${r.pr.number}</a> ist offen.`}
      : {kind:"warn", text:done + " Gespeichert auf dem Arbeits-Branch; das Änderungspaket konnte nicht angelegt werden: " + (r.note || "")};
    HW.busy = false; await hwLoad(); return true;
  } catch (e) { HW.msg = {kind:"err", text:"Nicht gespeichert. " + (e && e.message && !e.code ? e.message : errText(e))}; HW.busy = false; hwDraw(); return false; }
}

/* ----- Anzeige ----- */
const hwEd = () => GW_EDITOR && GW_EDITOR.active && GW_EDITOR.active.editor && document.contains(GW_EDITOR.active.editor.codemirror.getWrapperElement()) ? GW_EDITOR.active.editor : null;
const hwSaved = () => (S.secFile && typeof S.secFile.text === "string") ? msOf(S.secFile.text) : "";
const hwText = () => { const ed = hwEd(); return ed ? ed.value() : hwSaved(); };
let hwBaseMemo = {t:null, b:null};
async function hwBase(t){ if (hwBaseMemo.t === t) return hwBaseMemo.b; const b = typeof sha16 === "function" ? await sha16(t) : null; hwBaseMemo = {t, b}; return b; }
const hwShort = (t, n) => { t = String(t).replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + " …" : t; };
/* Ein Hinweis wird erst erledigt, wenn der Autor klickt. Hat sich die gebundene Stelle aber tatsächlich
   geändert oder ist sie verschwunden, nennt die Liste das als Vorschlag, und der Klick trägt den Befund als
   Notiz ein. Bei mehrdeutiger, unveränderter oder schon erledigter Stelle gibt es keinen Vorschlag (#1035). */
function hwDoneVorschlag(n, r){
  if (!n || n.state !== "open" || !n.anchor || !r) return null;
  const q = hwShort(n.anchor.quote, 60);
  if (r.status === "changed") return {grund:"changed", hinweis:"Die Stelle steht in neuer Fassung im Text.", note:`Stelle geändert: „${q}“ steht in neuer Fassung.`};
  if (r.status === "lost") return {grund:"lost", hinweis:"Die Stelle steht nicht mehr im Text.", note:`Stelle nicht mehr im Text: „${q}“.`};
  return null;
}
function hwVorschlagZahl(notes, text, base){
  return (notes || []).filter(n => hwDoneVorschlag(n, hwResolve(n.anchor, text, base))).length;
}
function hwItem(n, text, base, open){
  const r = hwResolve(n.anchor, text, base), warn = hwDescribe(r), a = n.anchor, v = hwDoneVorschlag(n, r), jump = a && (r.status === "found" || r.status === "check" || r.status === "changed");
  return `<li class="gw-hw-i${n.state === "done" ? " done" : ""}" data-id="${esc(n.id)}"><div class="gw-hw-top"><b class="gw-hw-k">${esc(HW_KIND_DE[n.kind])}</b> <span class="dim">${esc(HW_STATE_DE[n.state])}${n.created ? " · " + esc(String(n.created).slice(0, 10)) : ""}${n.author ? " · " + esc(n.author) : ""}</span></div>`
    + `<p class="gw-hw-t">${esc(n.text)}</p>`
    + (a ? `<p class="gw-hw-q dim">Stelle: „${esc(hwShort(a.quote, 90))}“${r.status === "found" && r.paragraph ? ` (Absatz ${r.paragraph})` : ""}</p>` : `<p class="gw-hw-q dim">zum ganzen Abschnitt</p>`)
    + (warn ? `<p class="gw-hw-w" role="note">⚠ ${esc(warn)}</p>` : "")
    + (v ? `<p class="gw-hw-v dim" role="note">${esc(v.hinweis)} „Erledigt“ trägt den Befund als Notiz ein.</p>` : "")
    + (n.done_note ? `<p class="gw-hw-q dim">erledigt: ${esc(n.done_note)}</p>` : "")
    + `<div class="gw-hw-a">${jump ? `<button type="button" class="link" data-hw="jump">Zur Stelle</button>` : ""}`
    + (n.state === "open" ? `<button type="button" class="link" data-hw="done">Erledigt</button>` : `<button type="button" class="link" data-hw="reopen">Wieder öffnen</button>`)
    + (a && r.status !== "found" ? `<button type="button" class="link" data-hw="reanchor" title="Markiere zuerst die richtige Stelle im Text">Stelle neu setzen</button>` : "")
    + (n.state === "open" && typeof memOpen === "function" ? `<button type="button" class="link" data-hw="remember" title="In die Merkliste für den nächsten Einstieg im Chat; der Hinweis wird nicht kopiert">Für später merken</button>` : "") + `</div></li>`;
}
async function hwDraw(){
  const el = HW.el; if (!el || !document.contains(el)) return;
  const text = hwText(), base = await hwBase(text), shown = HW.notes.filter(n => HW.showDone || n.state === "open"), open = HW.notes.filter(n => n.state === "open").length, done = HW.notes.length - open;
  if (HW.el !== el) return;
  const vor = hwVorschlagZahl(HW.notes, text, base), m = HW.msg;
  el.innerHTML = `<div class="gw-hw-head"><b>Hinweise zu diesem Abschnitt</b> <span class="dim">${HW.ready ? (open ? open + " offen" : "keine offen") + (vor ? `, ${vor} mit geänderter Stelle` : "") : "wird gelesen …"}</span></div>`
    + (HW.local ? `<p class="gw-hw-w" role="status">⬆ Nur auf diesem Gerät gespeichert, noch nicht hochgeladen.</p>` : "")
    + (HW.error ? `<p class="gw-hw-w" role="alert">${esc(HW.error)} Es wird nichts gespeichert, damit nichts verloren geht.</p>` : "")
    + (shown.length ? `<ul class="gw-hw-l">${shown.map(n => hwItem(n, text, base)).join("")}</ul>` : HW.ready && !HW.error ? `<p class="dim">Noch keine Hinweise. Markiere im Text eine Stelle und wähle „Bemerkung“, oder halte etwas zum ganzen Abschnitt fest.</p>` : "")
    + `<div class="gw-hw-foot">${done ? `<label class="gw-hw-dn"><input type="checkbox" data-hw="showdone"${HW.showDone ? " checked" : ""}> Erledigte zeigen (${done})</label>` : ""}<button type="button" class="btn" data-hw="whole"${HW.error || HW.busy ? " disabled" : ""}>Hinweis zum ganzen Abschnitt</button></div>`
    + (m ? `<p class="gw-hw-m ${esc(m.kind)}" role="status">${m.html || esc(m.text)}</p>` : "");
}
function hwBind(el){
  el.addEventListener("click", async ev => {
    const b = ev.target.closest && ev.target.closest("[data-hw]"); if (!b || b.disabled) return;
    const act = b.dataset.hw, li = b.closest("[data-id]"), id = li && li.dataset.id, note = id && HW.notes.find(n => n.id === id);
    if (act === "showdone"){ HW.showDone = b.checked; return hwDraw(); }
    if (act === "whole") return hwForm(null);
    if (!note || HW.busy) return;
    if (act === "jump"){ const r = hwResolve(note.anchor, hwText(), await hwBase(hwText())); if (r.from != null && typeof wideJump === "function" && hwEd()) wideJump(r.from, r.to); return; }
    if (act === "remember") return memOpen({text:"", scope:"section", note:id});
    if (act === "done"){
      const t = hwText(), v = hwDoneVorschlag(note, hwResolve(note.anchor, t, await hwBase(t)));
      return hwDo({type:"state", id, state:"done", at:hwStamp(), note:v ? v.note : ""}, `Hinweis ${id} erledigt`,
        v ? "Als erledigt gespeichert; der Befund steht als Notiz dabei." : "Als erledigt gespeichert.");
    }
    if (act === "reopen") return hwDo({type:"state", id, state:"open", at:hwStamp()}, `Hinweis ${id} wieder geöffnet`, "Wieder geöffnet.");
    if (act === "reanchor"){
      const ed = hwEd(), sel = ed && markSelection(ed);
      if (!sel || !sel.text.trim()){ HW.msg = {kind:"warn", text:"Markiere zuerst im Text die richtige Stelle und wähle dann „Stelle neu setzen“."}; return hwDraw(); }
      const saved = hwSaved(), got = hwAnchorFor(saved, anchorOf(sel.value, sel.from, sel.to, await hwBase(sel.value)), await hwBase(saved));
      if (got.error){ HW.msg = {kind:"warn", text:got.error}; return hwDraw(); }
      return hwDo({type:"anchor", id, anchor:got.anchor, at:hwStamp()}, `Hinweis ${id}: Stelle neu gesetzt`, `Stelle neu gesetzt auf „${hwShort(got.anchor.quote, 60)}“.`);
    }
  });
}
/* Formular für einen neuen Hinweis; mit Auswahl `sel` an die Stelle gebunden, ohne zum ganzen Abschnitt */
async function hwForm(sel){
  if (HW.error || HW.busy) return;
  const ed = hwEd(); if (typeof bsClose === "function") bsClose(); markClosePanel(false);
  const a = sel ? anchorOf(sel.value, sel.from, sel.to, await hwBase(sel.value)) : null; if (sel && !a) return;
  const p = document.createElement("section"); p.className = "gw-bs gw-hwp"; p.setAttribute("aria-label", "Neuer Hinweis");
  p.innerHTML = `<div class="gw-bs-head"><b>Neuer Hinweis</b> <button type="button" class="link" data-hwf="close">Schließen</button></div>`
    + (a ? `<p class="dim gw-mkp-q">Stelle: „${esc(hwShort(a.quote, 120))}“</p>` : `<p class="dim gw-mkp-q">Gilt für den ganzen Abschnitt.</p>`)
    + `<label class="gw-bs-row" for="gw-hw-kind"><span>Art</span><select class="in" id="gw-hw-kind">${HW_KINDS.map(k => `<option value="${k}">${HW_KIND_DE[k]}</option>`).join("")}</select></label>`
    + `<label class="gw-bs-row" for="gw-hw-text"><span>Text</span><textarea class="in" id="gw-hw-text" rows="3" maxlength="${HW_TEXT_MAX}" placeholder="Was fällt dir dazu ein?"></textarea></label>`
    + `<div class="gw-bs-check" role="status" aria-live="polite"></div>`
    + `<div class="gw-bs-actions"><button type="button" class="btn pri" data-hwf="save">Hinweis speichern</button> <button type="button" class="btn" data-hwf="close">Abbrechen</button></div>`;
  const host = ed ? ed.codemirror.getWrapperElement().parentNode : HW.el; if (ed) host.before(p); else HW.el.before(p);
  MARK_UI.panel = p; MARK_UI.ed = ed;
  const kind = p.querySelector("#gw-hw-kind"), txt = p.querySelector("#gw-hw-text"), msg = p.querySelector(".gw-bs-check");
  const close = focus => { markClosePanel(focus); };
  const go = async () => {
    const text = txt.value.trim(); if (!text){ msg.textContent = "Schreibe zuerst, was du festhalten möchtest."; txt.focus(); return; }
    let anchor = null;
    if (a){
      const saved = hwSaved(), got = hwAnchorFor(saved, a, await hwBase(saved)); if (got.error){ msg.textContent = got.error; return; }
      anchor = got.anchor;
    }
    const note = hwNew(kind.value, text, anchor, S.login && S.login !== "chat" && /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(S.login) ? S.login : "", new Set(HW.notes.map(n => n.id)));
    const ok = await hwDo({type:"add", note}, `Hinweis ${note.id} zu Abschnitt ${S.secNo || ""}`.trim(), "Hinweis gespeichert.");
    if (ok) close(true); else msg.textContent = HW.msg && HW.msg.text || "Nicht gespeichert.";
  };
  p.addEventListener("click", ev => { const b = ev.target.closest && ev.target.closest("[data-hwf]"); if (!b) return; if (b.dataset.hwf === "close") close(true); else go(); });
  p.addEventListener("keydown", ev => { if (ev.key === "Escape"){ ev.stopPropagation(); close(true); } });
  txt.focus();
}
MARK_ACTIONS.push({id:"bemerkung", label:"Bemerkung", title:"Bemerkung zur markierten Stelle festhalten (ohne KI)", run:(ed, sel) => hwForm(sel)});
MARK_ON.push(ed => {   // Stellen neu zuordnen, wenn sich der Text ändert
  let t = null; const on = () => { clearTimeout(t); t = setTimeout(hwDraw, 400); };
  ed.codemirror.on("change", on); hwDraw();
  return () => { clearTimeout(t); ed.codemirror.off("change", on); };
});
function hwMount(root){
  const sec = S.sec; HW.token++; HW.el = null;
  if (!sec || !HW_SEC.test(String(sec.id)) || !sec.path) return;
  const wrap = root.querySelector("#gw-abschnitt") || root, host = wrap.querySelector('.gw-pane[data-pane="hints"]') || wrap.querySelector(".gw-lockable") || wrap;
  if (HW.sid !== sec.id){ HW.sid = sec.id; HW.notes = []; HW.error = ""; HW.ready = false; HW.msg = null; HW.showDone = false; }
  HW.path = hwPath(sec.id); HW.busy = false;
  const el = document.createElement("section"); el.className = "gw-hw"; el.setAttribute("aria-label", "Hinweisliste dieses Abschnitts"); hwBind(el); host.appendChild(el); HW.el = el;
  hwDraw(); hwLoad();
}
{ const previous = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
  if (previous) previous(name, root); if (name === "abschnitt-bearbeiten") hwMount(root);
}; }
