/* ---------- Breite Abschnittsseite (#756 Teil 1: B1 = Q90, B2 = Q91, B3 = Q92) ----------
   Ab 1400 px bekommt die Abschnittsseite drei Spalten: links die Abschnitte des Kapitels (Status-Punkt, Fortschritt, Vor/Zurück), in der Mitte der Text in Lesebreite,
   rechts Reiter (Infos, Hinweise, Figuren & Orte). „Nur Text“ blendet die Seitenspalten aus. Darunter bleibt alles wie bisher gestapelt, am Handy unverändert.

   Umsetzung ohne Änderung am Widget „abschnitt-bearbeiten“ (ghostwriter-ui): afterRender ordnet die vorhandenen Blöcke von `.gw-lockable` nur um. Die Blöcke tragen keine
   Kennungen, deshalb erkennt wideRole sie an ihren Inhalten (#gw-goal, #gw-ms, #gw-chars, #gw-fc, data-gw-checks, .gw-mk, data-gw-if, data-task, #gw-save). Stimmen Blockfolge
   oder Anzahl nicht (ändert ghostwriter-ui das Widget), bleibt die Seite einspaltig wie bisher (data-wide="off"); die Blockfolge prüft tests/abschnitt-breit.test.cjs gegen die
   mitgelieferte Laufzeit. Unter 1400 px stehen die Hüllen auf display:contents und die Blöcke behalten per `order` ihre alte Reihenfolge. Die Knoten werden nur verschoben,
   nie ersetzt: Ereignisbehandler des Widgets (Speichern, Sperren, Freigaben) bleiben erhalten. Muss vor editor-web.js geladen werden (der Editor setzt sich auf #gw-ms,
   nachdem der Block verschoben ist). */
const WIDE_ORDER = ["goal", "marker", "checks", "hints", "chars", "ms", "fc", "steer", "save"];
const WIDE_MAIN = ["ms", "steer", "save"];
const WIDE_TABS = [["info", "Infos", ["goal", "checks", "fc"]], ["hints", "Hinweise", ["marker", "hints"]], ["chars", "Figuren & Orte", ["chars"]]];
const WIDE_EMPTY = {info: "Keine Angaben.", hints: "Keine offenen Marker und keine Hinweise.", chars: "Für diesen Abschnitt sind keine Figuren und Orte eingerichtet."};
const WIDE = {tab: "info"};
const wideHas = (el, sel) => !!el.querySelector(sel);
function wideRole(el){
  const a = (el.getAttribute && el.getAttribute("data-gw-if")) || "";
  if (wideHas(el, "#gw-ms")) return "ms";
  if (wideHas(el, "#gw-goal")) return "goal";
  if (wideHas(el, "#gw-fc")) return "fc";
  if (a === "CHARACTERS_ENABLED" || wideHas(el, "#gw-chars")) return "chars";
  if (a === "CHECKS_JSON" || wideHas(el, "[data-gw-checks]")) return "checks";
  if (a === "MARKERS" || wideHas(el, ".gw-mk")) return "marker";
  if (a === "HINTS") return "hints";
  if (wideHas(el, "[data-task]")) return "steer";
  if (wideHas(el, "#gw-save")) return "save";
  return "other";
}
/* {kids, roles, ok}: ok nur, wenn jeder Block erkannt ist, keiner doppelt vorkommt, die Pflichtblöcke da sind und die Folge der erwarteten entspricht */
function wideClassify(lockable){
  const kids = Array.from(lockable.children), roles = kids.map(wideRole);
  const ok = roles.length > 0 && roles.every(r => r !== "other") && new Set(roles).size === roles.length && ["goal", "ms", "fc", "save"].every(r => roles.includes(r))
    && roles.every((r, i) => i === 0 || WIDE_ORDER.indexOf(roles[i - 1]) < WIDE_ORDER.indexOf(r));
  return {kids, roles, ok};
}
const wideDot = st => ({approved: "ok", ready_for_approval: "ready", writing: "work", in_progress: "work", revision: "work", research: "work"}[st] || "plan");
/* Daten der linken Spalte: Abschnitte des Kapitels mit Status (aus der gelesenen Abschnittsdatei, sonst aus dem Index) und Fortschritt */
function wideNavData(){
  const ci = S.chap, c = ci != null && ci >= 0 ? chapters()[ci] : null; if (!c || !S.sec) return null;
  const statusOf = s => { const f = s.id === S.sec.id ? S.secFile : (typeof cached === "function" ? cached(s.path) : null); try { const h = f && f.text ? front(f.text) : null; if (h && h.status) return h.status; } catch (e) {} return s.status || "planned"; };
  const secs = (c.sections || []).map((s, i) => ({id: s.id, no: `${ci + 1}.${i + 1}`, title: s.title, status: statusOf(s), current: s.id === S.sec.id}));
  const done = secs.filter(s => s.status === "approved").length, at = secs.findIndex(s => s.current);
  return {chapterId: c.id, chapterNo: ci + 1, chapterTitle: c.title, secs, done, total: secs.length, pct: secs.length ? Math.round(100 * done / secs.length) : 0, prev: at > 0 ? secs[at - 1] : null, next: at >= 0 && at < secs.length - 1 ? secs[at + 1] : null};
}
function wideOpen(id, no, title){ window.sendPrompt(GW.message(`Abschnitt ${no} „${title}“ bearbeiten`, "view.section", {section_id: id})); }
function wideNav(d){
  const st = s => typeof ST === "function" ? ST(s) : s, nav = document.createElement("nav"); nav.className = "gw-secnav"; nav.setAttribute("aria-label", "Abschnitte des Kapitels");
  nav.innerHTML = `<button type="button" class="link gw-sn-chap" data-wsec-chapter="${esc(d.chapterId)}">Kapitel ${d.chapterNo}: ${esc(d.chapterTitle)}</button>`
    + `<div class="gw-sn-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${d.total}" aria-valuenow="${d.done}" aria-label="Abgeschlossene Abschnitte"><i style="width:${d.pct}%"></i></div>`
    + `<div class="gw-sn-count dim">${d.done} von ${d.total} abgeschlossen</div>`
    + `<ul class="gw-sn-list">${d.secs.map(s => `<li><button type="button" class="gw-sn-item${s.current ? " cur" : ""}" data-wsec="${esc(s.id)}" data-no="${esc(s.no)}"${s.current ? ' aria-current="page"' : ""} title="${esc(st(s.status))}"><span class="gw-dot gw-dot-${wideDot(s.status)}" aria-hidden="true"></span><span class="gw-sn-no">${esc(s.no)}</span><span class="gw-sn-t">${esc(s.title)}</span><span class="sr-only"> (${esc(st(s.status))})</span></button></li>`).join("")}</ul>`
    + `<div class="gw-sn-step"><button type="button" class="btn" data-wsec="${d.prev ? esc(d.prev.id) : ""}" data-no="${d.prev ? esc(d.prev.no) : ""}"${d.prev ? "" : " disabled"}>‹ Zurück</button><button type="button" class="btn" data-wsec="${d.next ? esc(d.next.id) : ""}" data-no="${d.next ? esc(d.next.no) : ""}"${d.next ? "" : " disabled"}>Weiter ›</button></div>`;
  const byId = new Map(d.secs.map(s => [s.id, s]));
  nav.addEventListener("click", ev => {
    const b = ev.target.closest && ev.target.closest("button"); if (!b || b.disabled) return;
    if (b.dataset.wsecChapter) return window.sendPrompt(GW.message(`Kapitel ${d.chapterNo} „${d.chapterTitle}“ öffnen`, "view.chapter", {chapter_id: b.dataset.wsecChapter}));
    const s = byId.get(b.dataset.wsec); if (s && !s.current) wideOpen(s.id, s.no, s.title);
  });
  return nav;
}
function wideTab(wrap, id){
  WIDE.tab = id;
  wrap.querySelectorAll(".gw-tab").forEach(t => { const on = t.dataset.tab === id; t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1; });
  wrap.querySelectorAll(".gw-pane").forEach(p => p.classList.toggle("on", p.dataset.pane === id));
}
function wideApply(root){
  const wrap = root.querySelector("#gw-abschnitt"), lock = wrap && wrap.querySelector(":scope > .gw-lockable"); if (!wrap || !lock) return;
  const c = wideClassify(lock); if (!c.ok){ wrap.dataset.wide = "off"; return; }
  const main = document.createElement("div"), side = document.createElement("div"), tabs = document.createElement("div"), bar = document.createElement("div");
  main.className = "gw-col gw-col-main"; side.className = "gw-col gw-col-side"; tabs.className = "gw-tabs"; tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", "Angaben zum Abschnitt");
  const panes = {}, byRole = {}; c.kids.forEach((el, i) => { el.style.order = String(i + 1); byRole[c.roles[i]] = el; });
  const count = {info: 0, hints: (byRole.marker ? byRole.marker.querySelectorAll(".gw-mk").length : 0) + (byRole.hints ? byRole.hints.querySelectorAll(".ti-text-spellcheck").length : 0), chars: byRole.chars ? byRole.chars.querySelectorAll("#gw-chars label").length : 0};
  WIDE_TABS.forEach(([id, label, roles]) => {
    const p = document.createElement("div"); p.className = "gw-pane"; p.dataset.pane = id; p.id = "gw-pane-" + id; p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", "gw-tab-" + id); panes[id] = p;
    roles.forEach(r => { if (byRole[r]) p.appendChild(byRole[r]); });
    if (!roles.some(r => byRole[r])){ const e = document.createElement("p"); e.className = "gw-pane-empty dim"; e.textContent = WIDE_EMPTY[id]; p.appendChild(e); }
    const t = document.createElement("button"); t.type = "button"; t.className = "gw-tab"; t.id = "gw-tab-" + id; t.dataset.tab = id; t.setAttribute("role", "tab"); t.setAttribute("aria-controls", p.id);
    t.textContent = label + (count[id] ? ` (${count[id]})` : ""); tabs.appendChild(t);
  });
  tabs.addEventListener("click", ev => { const t = ev.target.closest && ev.target.closest(".gw-tab"); if (t) wideTab(wrap, t.dataset.tab); });
  tabs.addEventListener("keydown", ev => {
    const ids = WIDE_TABS.map(t => t[0]), at = ids.indexOf(WIDE.tab), k = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0; if (!k) return;
    ev.preventDefault(); wideTab(wrap, ids[(at + k + ids.length) % ids.length]); const t = wrap.querySelector(".gw-tab[aria-selected=true]"); if (t) t.focus();
  });
  side.appendChild(tabs); Object.values(panes).forEach(p => side.appendChild(p));
  bar.className = "gw-textbar"; bar.innerHTML = `<button type="button" class="gw-mini" data-wtext aria-pressed="false" title="Seitenspalten aus- und einblenden">Nur Text</button>`;
  main.appendChild(bar); WIDE_MAIN.forEach(r => { if (byRole[r]) main.appendChild(byRole[r]); });
  lock.appendChild(main); lock.appendChild(side);
  const textOn = store.get("gw.wide.text") === "1"; wrap.classList.toggle("gw-texton", textOn); bar.firstChild.setAttribute("aria-pressed", String(textOn));
  bar.firstChild.addEventListener("click", () => { const on = !wrap.classList.contains("gw-texton"); wrap.classList.toggle("gw-texton", on); bar.firstChild.setAttribute("aria-pressed", String(on)); store.set("gw.wide.text", on ? "1" : ""); });
  const nd = wideNavData(); if (nd) wrap.insertBefore(wideNav(nd), lock);
  wrap.classList.add("gw-wide"); wrap.dataset.wide = "on"; wideTab(wrap, WIDE_TABS.some(t => t[0] === WIDE.tab) ? WIDE.tab : "info");
  const one = root.closest ? root.closest(".one") : null; if (one) one.classList.add("one-wide");
}
{ const previous = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
  if (previous) previous(name, root); if (name === "abschnitt-bearbeiten") wideApply(root);
}; }
