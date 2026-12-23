/* ---------- Breite Abschnittsseite (#756 Teil 1: B1 = Q90, B2 = Q91, B3 = Q92) ----------
   Ab 1400 px bekommt die Abschnittsseite drei Spalten: links die Abschnitte des Kapitels (Status-Punkt, Fortschritt, Vor/Zurück), in der Mitte der Text in Lesebreite,
   rechts Reiter (Hinweise, Figuren & Orte). „Seitenspalten ausblenden“ in den Einstellungen (#1308) blendet beide Seiten aus. Darunter bleibt alles wie bisher gestapelt, am Handy unverändert.

   Umsetzung ohne Änderung am Widget „abschnitt-bearbeiten“ (ghostwriter-ui): afterRender ordnet die vorhandenen Blöcke von `.gw-lockable` nur um. Die Blöcke tragen keine
   Kennungen, deshalb erkennt wideRole sie an ihren Inhalten (#gw-goal, #gw-ms, #gw-chars, #gw-fc, data-gw-checks, .gw-mk, data-gw-if, data-task, #gw-save). Stimmen Blockfolge
   oder Anzahl nicht (ändert ghostwriter-ui das Widget), bleibt die Seite einspaltig wie bisher (data-wide="off"); die Blockfolge prüft tests/abschnitt-breit.test.cjs gegen die
   mitgelieferte Laufzeit. Unter 1400 px stehen die Hüllen auf display:contents und die Blöcke behalten per `order` ihre alte Reihenfolge. Die Knoten werden nur verschoben,
   nie ersetzt: Ereignisbehandler des Widgets (Speichern, Sperren, Freigaben) bleiben erhalten. Muss vor editor-web.js geladen werden (der Editor setzt sich auf #gw-ms,
   nachdem der Block verschoben ist). */
const WIDE_ORDER = ["goal", "marker", "checks", "hints", "chars", "ms", "fc", "steer", "save"];
const WIDE_MAIN = ["goal", "ms", "fc", "steer", "save"];
const WIDE_ICON = {hints:"message-exclamation", chars:"masks-theater"};
const WIDE_TABS = [["hints", "Hinweise", ["checks", "marker", "hints"]], ["chars", "Figuren & Orte", ["chars"]]];
const WIDE_EMPTY = {hints: "Keine offenen Marker und keine Hinweise.", chars: "Für diesen Abschnitt sind keine Figuren und Orte eingerichtet."};
const WIDE = {tab: "hints"};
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
  return {chapterId: c.id, chapterNo: ci + 1, chapterTitle: c.title, secs, subs: wideSubs(), done, total: secs.length, pct: secs.length ? Math.round(100 * done / secs.length) : 0, prev: at > 0 ? secs[at - 1] : null, next: at >= 0 && at < secs.length - 1 ? secs[at + 1] : null};
}
function wideOpen(id, no, title){ window.sendPrompt(GW.message(`Abschnitt ${no} „${title}“ bearbeiten`, "view.section", {section_id: id})); }
function wideNav(d){
  const st = s => typeof ST === "function" ? ST(s) : s, nav = document.createElement("nav"); nav.className = "gw-secnav"; nav.setAttribute("aria-label", "Abschnitte des Kapitels");
  nav.innerHTML = `<div class="gw-side-h gw-side-head">Gliederung</div><button type="button" class="link gw-sn-chap" data-wsec-chapter="${esc(d.chapterId)}">Kapitel ${d.chapterNo}: ${esc(d.chapterTitle)}</button>`
    + `<div class="gw-sn-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${d.total}" aria-valuenow="${d.done}" aria-label="Abgeschlossene Abschnitte"><i style="width:${d.pct}%"></i></div>`
    + `<div class="gw-sn-count dim">${d.done} von ${d.total} abgeschlossen</div>`
    + `<ul class="gw-sn-list">${d.secs.map(s => `<li><button type="button" class="gw-sn-item${s.current ? " cur" : ""}" data-wsec="${esc(s.id)}" data-no="${esc(s.no)}"${s.current ? ' aria-current="page"' : ""} title="${esc(st(s.status))}"><span class="gw-dot gw-dot-${wideDot(s.status)}" aria-hidden="true"></span><span class="gw-sn-no">${esc(s.no)}</span><span class="gw-sn-t">${esc(s.title)}</span><span class="sr-only"> (${esc(st(s.status))})</span></button>${s.current && d.subs && d.subs.length ? `<ul class="gw-sn-sub" data-wsubbox aria-label="Unterabschnitte">${wsubList(d.subs)}</ul>` : ""}</li>`).join("")}</ul>`
    + (WSUB_ON() ? `<div class="gw-sn-add"><button type="button" class="link" data-wsub-add>Unterabschnitt einfügen</button></div>` : "")
    + `<div class="gw-sn-step"><button type="button" class="btn" data-wsec="${d.prev ? esc(d.prev.id) : ""}" data-no="${d.prev ? esc(d.prev.no) : ""}"${d.prev ? "" : " disabled"}>‹ Zurück</button><button type="button" class="btn" data-wsec="${d.next ? esc(d.next.id) : ""}" data-no="${d.next ? esc(d.next.no) : ""}"${d.next ? "" : " disabled"}>Weiter ›</button></div>`;
  const byId = new Map(d.secs.map(s => [s.id, s]));
  nav.addEventListener("click", ev => {
    const b = ev.target.closest && ev.target.closest("button"); if (!b || b.disabled) return;
    if (b.dataset.wsecChapter) return window.sendPrompt(GW.message(`Kapitel ${d.chapterNo} „${d.chapterTitle}“ öffnen`, "view.chapter", {chapter_id: b.dataset.wsecChapter}));
    const s = byId.get(b.dataset.wsec); if (s && !s.current){ store.set("gw.book.chap", d.chapterId); wideOpen(s.id, s.no, s.title); }
  });
  nav.addEventListener("click", ev => {
    const sub = ev.target.closest && ev.target.closest("[data-wsub]");
    if (sub){ wideJump(Number(sub.dataset.wsub) || 0, Number(sub.dataset.wsubend) || 0); return; }
    const add = ev.target.closest && ev.target.closest("[data-wsub-add]");
    if (add) wsubForm(nav, add);
  });
  return nav;
}
function wideTab(wrap, id){
  WIDE.tab = id; if (id === "chars") wideChronology(wrap);
  wrap.querySelectorAll(".gw-tab").forEach(t => { const on = t.dataset.tab === id; t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1; });
  wrap.querySelectorAll(".gw-pane").forEach(p => p.classList.toggle("on", p.dataset.pane === id));
}
function wideApply(root){
  const wrap = root.querySelector("#gw-abschnitt"), lock = wrap && wrap.querySelector(":scope > .gw-lockable"); if (!wrap || !lock) return;
  const c = wideClassify(lock); if (!c.ok){ wrap.dataset.wide = "off"; return; }
  const head = wrap.firstElementChild; if (head && head !== lock) head.classList.add("gw-sec-head");   // #1501: Titelblock im Raster über der Textspalte
  const main = document.createElement("div"), side = document.createElement("div"), tabs = document.createElement("div");
  main.className = "gw-col gw-col-main"; side.className = "gw-col gw-col-side"; tabs.className = "gw-tabs"; tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", "Angaben zum Abschnitt");
  const panes = {}, byRole = {}; c.kids.forEach((el, i) => { el.style.order = String((i + 1) * 10); byRole[c.roles[i]] = el; });
  const count = {hints: (byRole.marker ? byRole.marker.querySelectorAll(".gw-mk").length : 0) + (byRole.hints ? byRole.hints.querySelectorAll(".ti-text-spellcheck").length : 0), chars: byRole.chars ? byRole.chars.querySelectorAll("#gw-chars input:checked:not([data-place-sentinel])").length : 0};
  WIDE_TABS.forEach(([id, label, roles]) => {
    const p = document.createElement("div"); p.className = "gw-pane"; p.dataset.pane = id; p.id = "gw-pane-" + id; p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", "gw-tab-" + id); panes[id] = p;
    roles.forEach(r => { if (byRole[r]) p.appendChild(byRole[r]); });
    if (!roles.some(r => byRole[r])){ const e = document.createElement("p"); e.className = "gw-pane-empty dim"; e.textContent = WIDE_EMPTY[id]; p.appendChild(e); }
    const t = document.createElement("button"); t.type = "button"; t.className = "gw-tab"; t.id = "gw-tab-" + id; t.dataset.tab = id; t.setAttribute("role", "tab"); t.setAttribute("aria-controls", p.id);
    t.innerHTML = `<i class="ti ti-${WIDE_ICON[id]} gw-tab-i" aria-hidden="true"></i><span class="gw-tab-l"></span>`; t.lastChild.textContent = label + (count[id] ? ` (${count[id]})` : ""); t.title = label; tabs.appendChild(t);
  });
  tabs.addEventListener("click", ev => { const t = ev.target.closest && ev.target.closest(".gw-tab"); if (t){ if (wrap.classList.contains("gw-side-off")) wideFold(wrap, false); wideTab(wrap, t.dataset.tab); } });
  tabs.addEventListener("keydown", ev => {
    const ids = WIDE_TABS.map(t => t[0]), at = ids.indexOf(WIDE.tab), k = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0; if (!k) return;
    ev.preventDefault(); wideTab(wrap, ids[(at + k + ids.length) % ids.length]); const t = wrap.querySelector(".gw-tab[aria-selected=true]"); if (t) t.focus();
  });
  const fold = foldButton(() => wideFold(wrap, !wrap.classList.contains("gw-side-off"))); fold.dataset.wfold = "1";
  side.appendChild(foldRow(fold)); side.appendChild(tabs); Object.values(panes).forEach(p => side.appendChild(p));
  WIDE_MAIN.forEach(r => { if (byRole[r]) main.appendChild(byRole[r]); });
  lock.appendChild(main); lock.appendChild(side);
  /* „Seitenspalten ausblenden“ kommt aus den Einstellungen (#1308) und gilt schon beim Aufbau, damit nichts aufblitzt. */
  wrap.classList.toggle("gw-texton", store.get("gw.wide.text") === "1");
  const nd = wideNavData(); if (nd){ const nav = wideNav(nd), hint = wideDragHint(); if (hint) nav.appendChild(hint); wrap.insertBefore(nav, lock); }
  if (nd){ wideNeighbors(main, byRole.ms, nd); wideChat(main, nd, byRole.ms); }
  wideJumps(byRole); wideSubWatch(wrap, byRole);
  const sepL = wideSep(wrap, "list", "Breite der Abschnittsliste"), sepS = wideSep(wrap, "side", "Breite der Reiterspalte"); wrap.insertBefore(sepL, lock); lock.insertBefore(sepS, side);
  wideRestore(wrap);
  wrap.classList.add("gw-wide"); wrap.dataset.wide = "on"; wideTab(wrap, WIDE_TABS.some(t => t[0] === WIDE.tab) ? WIDE.tab : "hints");
  const one = root.closest ? root.closest(".one") : null; if (one) one.classList.add("one-wide");   /* Rand kommt aus den Einstellungen (#1383), nicht von hier */
}

/* ----- B2 (Q91): Nachbarabsätze, Infokarte, Chronologie, Sprung zur Stelle ----- */
const wideIsWide = () => typeof matchMedia === "function" && matchMedia("(min-width:1400px)").matches;
/* erster bzw. letzter Absatz eines Manuskripts (Kommentare zählen nicht); leer, wenn es keinen Text gibt */
function widePara(text, last){
  const ps = String(text || "").replace(/<!--[\s\S]*?-->/g, "").split(/\n[ \t]*\n/).map(p => p.trim()).filter(p => p && p !== "Offen.");   // „Offen.“ steht in leeren Abschnittsdateien
  return ps.length ? ps[last ? ps.length - 1 : 0] : "";
}
const wideClip = (t, last, n) => t.length <= n ? t : last ? "… " + t.slice(-n).replace(/^\S*\s/, "") : t.slice(0, n).replace(/\s\S*$/, "") + " …";
function wideNbBox(kind, s){
  const el = document.createElement("aside"); el.className = "gw-nb gw-nb-" + kind; el.setAttribute("aria-label", kind === "prev" ? "Ende des vorigen Abschnitts" : "Anfang des nächsten Abschnitts");
  el.innerHTML = `<div class="gw-nb-h dim">${kind === "prev" ? "Ende des vorigen Abschnitts" : "Anfang des nächsten Abschnitts"} · <button type="button" class="link" data-wnb="${esc(s.id)}">${esc(s.no)} ${esc(s.title)}</button></div><p class="gw-nb-t dim" data-wnb-t>…</p>`;
  el.querySelector("[data-wnb]").addEventListener("click", () => wideOpen(s.id, s.no, s.title)); return el;
}
async function wideFillNb(el, s, kind){   // liest die Nachbardatei (auch aus dem Gerätespeicher) und setzt den Absatz; Fehler lassen „…“ stehen
  const t = el.querySelector("[data-wnb-t]");
  try {
    const f = await getFile(s.path, S.readRef, false, true), p = widePara(msOf(f.text), kind === "prev");
    t.textContent = p ? wideClip(p, kind === "prev", 600) : "Noch kein Text."; t.classList.toggle("gw-nb-empty", !p);
  } catch (e) { t.textContent = "Nicht lesbar."; }
}
function wideNeighbors(main, msEl, nd){
  const secs = (S.struct || [])[S.chap] ? S.struct[S.chap].sections : [], by = id => secs.find(x => x.id === id), pick = (n, k) => n ? Object.assign({path: (by(n.id) || {}).path}, n) : null;
  const at = {prev:pick(nd.prev), next:pick(nd.next)}, order = Number(msEl.style.order) || 60, boxes = [];
  for (const kind of ["prev", "next"]){
    if (!at[kind] || !at[kind].path) continue;
    const el = wideNbBox(kind, at[kind]); el.style.order = String(order + (kind === "prev" ? -5 : 5)); main.appendChild(el); boxes.push([el, at[kind], kind]);
  }
  const run = () => boxes.forEach(([el, s, kind]) => { if (!el.dataset.wnbDone){ el.dataset.wnbDone = "1"; wideFillNb(el, s, kind); } });
  if (wideIsWide()) run(); else if (typeof matchMedia === "function"){ const mq = matchMedia("(min-width:1400px)"), on = () => { if (mq.matches){ run(); mq.removeEventListener("change", on); } }; mq.addEventListener("change", on); }   // erst lesen, wenn die Seite breit wird
}
/* ----- Q244 (#1052): Assistent unten in der mittleren Spalte -----
   Nutzt die OpenHands-Sitzung des Buchs aus #1143. Kontext sind nur der geöffnete Abschnitt und seine Nachbarabsätze,
   nie das ganze Buch. Antworten mit ALT/NEU werden über die Vorschlags-Übernahme aus #1051 bestätigt.
   #1502: keine Figurenrolle und keine Figuren-Konversation; „Neuer Chat“ beginnt eine frische Buchsitzung. */
const WCHAT_CLIP = 6000, WCHAT_NB = 600;
/* #1502: Der Abschnitts-Chat ist der Assistent des Autors, nie eine Figur. Die Rolle steht in jedem Prompt,
   damit auch ein alter Verlauf ohne sie nicht in eine Figurenrolle rutscht. */
const WCHAT_ROLE = "Du bist der Assistent des Autors und sprichst als du selbst; keine Figurenrolle, sofern nicht ausdrücklich gebeten. Du kennst den geöffneten Abschnitt, seine Nachbarabsätze und das Buch; erfinde nichts, was nicht belegt ist. Antworte sachlich auf Deutsch.";
const WCHAT_FIGURE = /^(?:Vorbereitung )?Figurengespräch /;
/* Figurenzüge aus Altverläufen bleiben draußen (#1502); der Figurenchat zeigt sie weiter auf der Figurenseite. */
function wideChatVisible(m){
  if (!m || m.kind !== "message") return m;
  const t = String(m.text || "").trim();
  if (WCHAT_FIGURE.test(t)) return null;
  if (m.from !== "du" && t === "BEREIT") return null;
  return m;
}
/* Ohne eigene Buchsitzung und nach „Neuer Chat“ beginnt die nächste Nachricht eine frische Konversation.
   So wird nie die zuletzt gestartete Figuren-Konversation weitergeführt (#1502). */
function wideChatStartOpts(own, fresh){ return own && !fresh ? null : {newSession:true}; }
function wideChatClip(t, n){ t = String(t || "").trim(); return t.length <= n ? t : t.slice(0, n).replace(/\s\S*$/, "") + " …"; }
function wideChatContext(sec, prev, next, text){
  const head = `Abschnitt ${sec.no} „${sec.title}“`;
  const parts = [`${head}:\n${wideChatClip(text, WCHAT_CLIP)}`];
  if (prev && prev.text) parts.push(`Voriger Abschnitt ${prev.no} „${prev.title}“ (Ende):\n${wideChatClip(prev.text, WCHAT_NB)}`);
  if (next && next.text) parts.push(`Nächster Abschnitt ${next.no} „${next.title}“ (Anfang):\n${wideChatClip(next.text, WCHAT_NB)}`);
  return {label: head + ((prev && prev.text) || (next && next.text) ? " und Nachbarn" : ""), text: parts.join("\n\n")};
}
function wideChatPrompt(ctx, msg){
  return `${WCHAT_ROLE}\n\nKontext (nur dieser Abschnitt und seine Nachbarabsätze, nie das ganze Buch):\n\n${ctx}\n\nAuftrag:\n${String(msg || "").trim()}\n\nAntworte auf Deutsch. Wenn du eine Textänderung vorschlägst, gib sie NUR als\n<<<ALT\n<alter Text>\nALT>>>\n<<<NEU\n<neuer Text>\nNEU>>>\naus; sonst nur eine Erklärung ohne Änderung.`;
}
function wideChatProposal(text){
  const body = String(text || ""), pick = re => { const m = re.exec(body); return m ? m[1].trim() : ""; };
  const alt = pick(/<<<ALT\r?\n?([\s\S]*?)ALT>>>/), neu = pick(/<<<NEU\r?\n?([\s\S]*?)NEU>>>/);
  return alt && neu ? {alt, neu} : null;
}
function wideChatNeighbor(nd, kind){
  const n = nd[kind]; if (!n) return null;
  const secs = (S.struct || [])[S.chap] ? S.struct[S.chap].sections : [], s = secs.find(x => x.id === n.id);
  return s && s.path ? {id:s.id, path:s.path, no:n.no, title:n.title} : null;
}
async function wideChatNeighborText(s, kind){
  try { const f = await getFile(s.path, S.readRef, false, true); return Object.assign({}, s, {text: widePara(msOf(f.text), kind === "prev")}); }
  catch (e) { return null; }
}
async function wideChatMakeProposal(text, say){
  const a = typeof GW_EDITOR !== "undefined" ? GW_EDITOR.active : null;
  if (!a || !a.editor) return say("Der Editor ist nicht offen.");
  const cm = a.editor.codemirror, v = cm.getValue(), p = wideChatProposal(text);
  let old = p && p.alt, neu = p && p.neu, anchor = null;
  if (old && neu){
    const f = anchorFind(v, {quote:markSpace(old).slice(0, 2000), before:"", after:"", paragraph:1}, typeof sha16 === "function" ? await sha16(v) : null);
    if (f.status !== "exact" && f.status !== "moved") return say("Der alte Text steht nicht eindeutig im Abschnitt. Bitte die Stelle markieren.");
    anchor = anchorOf(v, f.from, f.to, typeof sha16 === "function" ? await sha16(v) : null);
  } else {
    old = cm.getSelection(); neu = String(text || "").trim();
    if (!old) return say("Markiere die Stelle im Text oder lass die Antwort mit ALT/NEU kommen.");
    anchor = anchorOf(v, cm.indexFromPos(cm.getCursor("from")), cm.indexFromPos(cm.getCursor("to")), typeof sha16 === "function" ? await sha16(v) : null);
  }
  if (!anchor || typeof markKiProposal !== "function") return say("Die Vorschlags-Übernahme ist nicht verfügbar.");
  markKiProposal(a.editor, anchor, old, {neu}, "chat");
}
function wideChat(main, nd, msEl){
  const sec = nd.secs.find(s => s.current); if (!sec || !main) return;
  const panel = document.createElement("section"); panel.className = "gw-wchat"; panel.setAttribute("aria-label", "Assistent zum Abschnitt");
  panel.style.order = String((Number(msEl.style.order) || 60) + 15);
  panel.innerHTML = `<details${wideIsWide() ? " open" : ""}><summary><b>Assistent</b></summary>`
    + `<p class="dim gw-wchat-ctx">Kontext: ${esc(sec.no)} „${esc(sec.title)}“${nd.prev || nd.next ? " und Nachbarabsätze" : ""}</p>`
    + `<div class="gw-wchat-hint" role="status"></div>`
    + `<div class="gw-wchat-log" role="log" aria-live="polite"><p class="dim">Verlauf wird geladen …</p></div>`
    + `<p class="dim gw-wchat-cost"></p>`
    + `<label class="gw-wchat-in"><span class="sr-only">Nachricht an den Assistenten</span><textarea rows="3" placeholder="Frage oder Auftrag zum Abschnitt …"></textarea></label>`
    + `<div class="gw-wchat-actions"><button type="button" class="btn pri" data-wchat="send">Senden</button> <button type="button" class="btn" data-wchat="new">Neuer Chat</button> <button type="button" class="btn" data-wchat="refresh">Verlauf neu laden</button> <button type="button" class="link" data-wchat="settings">Einstellungen</button> <button type="button" class="link" data-wchat="queue">Warteschlange</button></div>`
    + `<p class="dim gw-wchat-msg" role="status" aria-live="polite"></p></details>`;
  main.appendChild(panel);
  const hint = panel.querySelector(".gw-wchat-hint"), log = panel.querySelector(".gw-wchat-log"), cost = panel.querySelector(".gw-wchat-cost"),
    ta = panel.querySelector("textarea"), send = panel.querySelector('[data-wchat="send"]'), msg = panel.querySelector(".gw-wchat-msg");
  /* #1870: Ist OpenHands nicht eingerichtet, geht derselbe Auftrag mit dem Abschnitt als Text an die
     eingeschaltete Verbindung (GW_PORTS.ai). Der Weg wird bei jeder Aktion neu bestimmt, damit eine gerade
     eingerichtete Verbindung ohne Neuladen greift. Geschrieben wird auf keinem Weg etwas. */
  const weg = () => typeof gwAntwortWeg === "function" ? gwAntwortWeg()
    : (typeof ohKey === "function" && !!ohKey() && typeof ohConsentOk === "function" && ohConsentOk() ? "openhands" : "keiner");
  const kann = () => weg() === "direkt" ? true : weg() === "openhands" && !!ohKey() && ohConsentOk() && !ohQuotaBlocksStart();
  const uebernahme = () => { try { return typeof aiLaufUebernahme === "function" ? String(aiLaufUebernahme() || "") : ""; } catch (e) { return ""; } };
  let msgs = [], busy = false, loaded = false, loading = false, fresh = false, ownBook = false, direkt = [];
  const say = t => { if (msg) msg.textContent = t; };
  const sync = () => { send.disabled = !loaded || busy || !kann() || !ta.value.trim(); };
  const queueButton = () => { const q = panel.querySelector('[data-wchat="queue"]'); if (q) q.hidden = weg() === "direkt"; };
  const renderDirekt = () => {
    loaded = true; msgs = direkt.slice(); ownBook = true;
    log.innerHTML = msgs.length ? msgs.map((m, i) => m.kind === "message"
      ? `<div class="gw-wchat-m ${m.from === "du" ? "me" : "agent"}"><b>${esc(m.from)}</b><div>${esc(m.text)}</div>${m.from === "Agent" ? `<button type="button" class="link" data-wchat-prop="${i}">Als Vorschlag übernehmen</button>` : ""}</div>`
      : `<div class="gw-wchat-a dim">${esc(m.text)}</div>`).join("") : `<p class="dim">Noch kein Verlauf.</p>`;
    log.scrollTop = log.scrollHeight;
    hint.textContent = weg() === "direkt"
      ? (uebernahme() || "Ohne OpenHands geht der Abschnitt als Text an die eingeschaltete Verbindung; die Position entscheidet.")
      : gwAntwortGrund();
    cost.textContent = "";
    queueButton(); sync();
  };
  const render = st => {
    if (weg() === "direkt") return renderDirekt();
    loaded = true;
    Object.assign(OH_LAST, {text:st.text, messages:st.messages || [], ui_url:st.ui_url || "", error:st.error || "", cost:st.cost || "", tokens:st.tokens, profile:st.profile || "", state:st.state});
    const raw = st.messages || [];
    const hadFigure = raw.some(m => m && m.kind === "message" && WCHAT_FIGURE.test(String(m.text || "").trim()));
    if (hadFigure) fresh = true;   // ein Verlauf mit Figurenzügen wird nicht weitergeführt
    msgs = raw.map(wideChatVisible).filter(Boolean);
    ownBook = !!st.own;
    log.innerHTML = msgs.length ? msgs.map((m, i) => m.kind === "message"
      ? `<div class="gw-wchat-m ${m.from === "du" ? "me" : "agent"}"><b>${esc(m.from)}</b><div>${esc(m.text)}</div>${m.from === "Agent" ? `<button type="button" class="link" data-wchat-prop="${i}">Als Vorschlag übernehmen</button>` : ""}</div>`
      : `<div class="gw-wchat-a dim">${esc(m.text)}</div>`).join("") : `<p class="dim">Noch kein Verlauf.</p>`;
    if (hadFigure) log.insertAdjacentHTML("afterbegin", `<p class="dim gw-wchat-note">Figurenzüge sind ausgeblendet. Die nächste Nachricht beginnt eine neue Sitzung ohne Figurenrolle.</p>`);
    log.scrollTop = log.scrollHeight;
    const own = st.own || (st.book && st.book === ohConsentBook());
    hint.textContent = !ohKey() ? "Kein OpenHands-Schlüssel. Einstellungen › KI." : !ohConsentOk() ? (typeof ohConsentWhy === "function" ? ohConsentWhy() : "Zustimmung der Bibliothek fehlt. Bucheinstellungen › Cloud-Übertragung (Buch).") : ohQuotaBlocked() ? (ohQuotaBlocksStart() ? "Sandbox-Kontingent erschöpft: neue Sandbox gesperrt; bitte später oder die Warteschlange nutzen." : "Sandbox-Kontingent erschöpft; die bestehende Sandbox wird weiter genutzt oder beim Start geprüft.") : "";
    cost.textContent = "Kosten: " + (OH_LAST.cost || "noch keine Sitzung") + " · Guthaben: " + ohCreditText(OH_CREDITS) + " · Profil: " + (OH_LAST.profile || "Default");
    if (!hint.textContent) hint.textContent = st.state === "err" ? ((st.text || "Nicht erreichbar.") + (st.error ? " · " + st.error : "") + " Bitte die Warteschlange nutzen.")
      : st.state === "none" ? (own ? "Sitzung bereit." : "Noch keine Sitzung für dieses Buch. Die erste Nachricht startet sie.")
      : ohRunning(st.text) ? "Läuft …" : "Bereit.";
    queueButton(); sync();
  };
  const load = async () => {
    if (weg() === "direkt"){ renderDirekt(); return; }
    if (weg() === "keiner"){
      loaded = true; log.innerHTML = `<p class="dim">Noch kein Verlauf.</p>`;
      hint.textContent = gwAntwortGrund(); cost.textContent = ""; sync(); return;
    }
    if (loading) return; loading = true;
    hint.textContent = "Verlauf wird geladen …";
    try {
      const [st] = await Promise.all([ohStatus(), ohCreditsLoad(), typeof ohConsentLoad === "function" ? ohConsentLoad() : null]);
      if (!st.own && st.state !== "none" && st.book !== ohConsentBook()){ st.messages = []; st.state = "none"; st.text = "keine Sitzung für dieses Buch"; }
      render(st);
    } catch (e) { hint.textContent = (e && e.message) || "Verlauf nicht erreichbar. Bitte die Warteschlange nutzen."; }
    loading = false;
  };
  const wait = async () => {
    for (let i = 0; i < 40; i++){
      await new Promise(done => setTimeout(done, 3000));
      if (!panel.isConnected) break;
      let st; try { st = await ohStatus(); } catch (e) { say((e && e.message) || "Antwort nicht erreichbar."); break; }
      if (!st.own && st.state !== "none" && st.book !== ohConsentBook()){ st.messages = []; st.state = "none"; st.text = "keine Sitzung für dieses Buch"; }
      render(st);
      if (st.state === "err" || !ohRunning(st.text)) break;
    }
  };
  const newChat = () => {
    fresh = true; loaded = true; msgs = []; direkt = [];
    log.innerHTML = `<p class="dim">Neuer Chat: Die nächste Nachricht beginnt eine neue Sitzung.</p>`;
    hint.textContent = "Neuer Chat: Die nächste Nachricht beginnt eine neue Sitzung.";
    say(""); sync();
  };
  const start = async () => {
    const text = ta.value.trim(); if (!text || send.disabled) return;
    busy = true; sync(); say("Wird gesendet …");
    try {
      const prev = wideChatNeighbor(nd, "prev"), next = wideChatNeighbor(nd, "next");
      const [pt, nt] = await Promise.all([prev ? wideChatNeighborText(prev, "prev") : null, next ? wideChatNeighborText(next, "next") : null]);
      const ctx = wideChatContext(sec, pt, nt, wideText());
      const prompt = wideChatPrompt(ctx.text, text);
      if (weg() === "direkt"){
        direkt.push({kind:"message", from:"du", text});
        ta.value = ""; renderDirekt(); say("Gesendet. Die Antwort läuft …");
        const r = await gwAntwortZug(prompt, {art:"chat", system:WCHAT_ROLE,
          lebt:() => panel.isConnected, melde:x => { if (x && x.text) hint.textContent = String(x.text); }});
        if (!r.text){ say(r.offen ? "Die Antwort ist noch nicht da. Bitte „Verlauf neu laden“." : "Der Dienst hat keinen Text geliefert."); return; }
        direkt.push({kind:"message", from:"Agent", text:r.text});
        renderDirekt(); say("Antwort ist da. „Als Vorschlag übernehmen“ setzt eine Änderung erst nach deiner Bestätigung.");
        return;
      }
      const anker = typeof GW_PORTS !== "undefined" ? GW_PORTS.buchAnker : null;
      if (anker && typeof anker.senden === "function"){
        if (fresh && typeof anker.verwerfen === "function") anker.verwerfen();
        const r = await anker.senden(prompt);
        if (!r || !r.ok) throw {message:(r && r.hinweis) || "Der Buch-Anker hat nicht geantwortet."};
      } else await ohStart(prompt, wideChatStartOpts(ownBook, fresh) || undefined);
      fresh = false;
      ta.value = ""; say("Gesendet. Die Antwort läuft …"); await wait();
    } catch (e) {
      say((e && e.message) || "Senden fehlgeschlagen.");
      if (weg() === "direkt" && e && e.einstellungen === "ki") hint.textContent = String(e.message || "");
    } finally { busy = false; sync(); }
  };
  panel.addEventListener("click", async ev => {
    const b = ev.target.closest && ev.target.closest("[data-wchat]");
    if (b){
      if (b.dataset.wchat === "send") return start();
      if (b.dataset.wchat === "new") return newChat();
      if (b.dataset.wchat === "refresh") return load();
      if (b.dataset.wchat === "settings") return GW_PORTS.views && GW_PORTS.views.settings ? GW_PORTS.views.settings("ki") : show("settings", "ki");
      if (b.dataset.wchat === "queue") return window.sendPrompt(GW.message("Warteschlange öffnen", "view.queue", {}));
    }
    const p = ev.target.closest && ev.target.closest("[data-wchat-prop]"); if (!p) return;
    const m = msgs[Number(p.dataset.wchatProp)]; if (m) await wideChatMakeProposal(m.text, say);
  });
  ta.addEventListener("input", sync); ta.addEventListener("keydown", ev => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)){ ev.preventDefault(); start(); } });
  sync();
  const det = panel.querySelector("details"), ensure = () => { if (det.open && !loaded) load(); };
  det.addEventListener("toggle", ensure);
  if (det.open) load();
  else if (typeof matchMedia === "function"){ const mq = matchMedia("(min-width:1400px)"), on = () => { if (mq.matches){ det.open = true; ensure(); mq.removeEventListener("change", on); } }; mq.addEventListener("change", on); }
}

/* Chronologie bei Figuren & Orte: Einträge von story/chronology.yml, die in diesem Kapitel erzählt werden oder eine Figur dieses Abschnitts betreffen (nur lesend, aus zeitleiste-web.js) */
function wideChronRows(entries, chapterId, chars, names, places){
  const sort = typeof tlSort === "function" ? tlSort : () => 0, lab = typeof tlLabel === "function" ? tlLabel : e => String(e.date || "");
  return (entries || []).filter(e => e && e.id && (e.chapter === chapterId || (e.characters || []).some(c => chars.has(c)))).sort(sort)
    .map(e => ({id:e.id, label:lab(e), what:e.what || "", people:(e.characters || []).map(c => names.get(c) || c).join(", "), place:places.get(e.place) || e.place || "", here:e.chapter === chapterId}));
}
async function wideChronology(wrap){
  const pane = wrap.querySelector('.gw-pane[data-pane="chars"]'); if (!pane || pane.dataset.chron) return; pane.dataset.chron = "1";
  const box = document.createElement("div"); box.className = "gw-chron"; box.style.order = "1000"; box.innerHTML = `<div class="gw-lbl">Chronologie</div><p class="dim">Wird gelesen …</p>`; pane.appendChild(box);
  try {
    const y = typeof tlYaml === "function" ? await tlYaml("story/chronology.yml") : null, pl = typeof tlYaml === "function" ? await tlYaml("story/places.yml") : null;
    if (!box.isConnected) return;
    const names = new Map(((S.cfg && S.cfg.characters) || []).filter(c => c && c.id).map(c => [c.id, c.name || c.id])), places = new Map((((pl && pl.places) || []).filter(x => x && x.id)).map(x => [x.id, x.name || x.id]));
    const chars = new Set(Array.from(wrap.querySelectorAll("#gw-chars input:checked")).map(i => i.value)), cid = (((S.struct || [])[S.chap]) || {}).id;
    const rows = wideChronRows((y && y.entries) || [], cid, chars, names, places);
    box.innerHTML = `<div class="gw-lbl">Chronologie <span class="gw-hint">dieses Kapitels und der Figuren des Abschnitts</span></div>` + (rows.length
      ? `<ul class="gw-list">${rows.slice(0, 12).map(r => `<li><b>${esc(r.label)}</b> · ${esc(r.what)}${r.people || r.place ? ` <span class="dim">(${esc([r.people, r.place].filter(Boolean).join(" · "))})</span>` : ""}</li>`).join("")}</ul>${rows.length > 12 ? `<p class="dim">und ${rows.length - 12} weitere</p>` : ""}`
      : `<p class="dim">${y ? "Keine Einträge für dieses Kapitel oder diese Figuren." : "Noch keine Chronologie im Buch."}</p>`)
      + `<button type="button" class="link" data-wtimeline>Ganze Zeitleiste</button>`;
    const b = box.querySelector("[data-wtimeline]"); if (b) b.addEventListener("click", () => window.sendPrompt(GW.message("Zeitleiste zeigen", "view.timeline", {})));
  } catch (e) { box.innerHTML = `<div class="gw-lbl">Chronologie</div><p class="dim">Nicht lesbar.</p>`; }
}
/* Sprung zur Stelle: ein Klick auf einen Marker oder Hinweis markiert die Stelle im Editor (bzw. im Textfeld) */
function wideJump(from, to){
  const a = typeof GW_EDITOR !== "undefined" ? GW_EDITOR.active : null;
  if (a && a.editor){ const cm = a.editor.codemirror; cm.focus(); cm.setSelection(cm.posFromIndex(from), cm.posFromIndex(to)); cm.scrollIntoView({from:cm.posFromIndex(from), to:cm.posFromIndex(to)}, 120); return true; }
  const ta = document.getElementById("gw-ms"); if (!ta) return false; ta.focus(); ta.setSelectionRange(from, to); return true;
}
const wideText = () => { const a = typeof GW_EDITOR !== "undefined" ? GW_EDITOR.active : null; if (a && a.editor) return a.editor.value(); const ta = document.getElementById("gw-ms"); return ta ? ta.value : ""; };
function wideJumps(byRole){
  const rows = byRole.marker ? Array.from(byRole.marker.querySelectorAll(".gw-mk")) : [];
  rows.forEach((el, i) => {
    el.setAttribute("role", "button"); el.tabIndex = 0; el.title = "Zur Stelle im Text springen"; el.classList.add("gw-jump");
    const go = () => { const ms = Array.from(wideText().matchAll(MARKER_RE))[i]; if (ms) wideJump(ms.index, ms.index + ms[0].length); };
    el.addEventListener("click", go); el.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " "){ ev.preventDefault(); go(); } });
  });
  const hints = byRole.hints ? Array.from(byRole.hints.querySelectorAll(".ti-text-spellcheck")).map(i => i.parentElement) : [];
  hints.forEach(el => {
    const q = /„([\s\S]*)“\s*$/.exec(el.textContent.trim()); if (!q || !q[1]) return;
    el.classList.add("gw-jump"); el.setAttribute("role", "button"); el.tabIndex = 0; el.title = "Zur Stelle im Text springen";
    const go = () => { const at = wideText().indexOf(q[1]); if (at >= 0) wideJump(at, at + q[1].length); };
    el.addEventListener("click", go); el.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " "){ ev.preventDefault(); go(); } });
  });
}
/* Figuren und Orte als Chips mit Suchfeld (#1498): Die vorhandenen Kontrollkästchen bleiben die Datenquelle für das Speichern,
   sichtbar sind nur die gewählten Einträge. Vorschläge kommen lokal aus der Auswahl; unbekannte Figuren führen bewusst zum Anlegen. */
function updateChipTab(root){
  const t = root.querySelector('.gw-tab[data-tab="chars"] .gw-tab-l'); if (!t) return;
  const n = root.querySelectorAll("#gw-chars input:checked:not([data-place-sentinel])").length, label = (WIDE_TABS.find(x => x[0] === "chars") || ["", "Figuren & Orte"])[1];
  t.textContent = label + (n ? ` (${n})` : "");
}
function chipsField(box, cfg){
  const {inputs, names, idPrefix, hint, placeholder, state, stateInBox, label, onOpen, onCreate, onChange} = cfg;
  box.textContent = ""; box.style.display = "block"; box.style.gap = "0"; box.classList.add("gw-chipbox");
  if (label){ const h = document.createElement("div"); h.className = "gw-lbl"; h.textContent = label; box.appendChild(h); }
  const chips = document.createElement("div"); chips.className = "gw-chips"; chips.setAttribute("role", "list");
  const input = document.createElement("input"); input.type = "text"; input.className = "gw-chip-in"; input.placeholder = placeholder; input.autocomplete = "off";
  input.setAttribute("role", "combobox"); input.setAttribute("aria-label", label || placeholder); input.setAttribute("aria-haspopup", "listbox"); input.setAttribute("aria-autocomplete", "list"); input.setAttribute("aria-expanded", "false"); input.setAttribute("aria-controls", idPrefix + "-sug"); input.setAttribute("aria-describedby", idPrefix + "-hint");
  const hintEl = document.createElement("span"); hintEl.id = idPrefix + "-hint"; hintEl.className = "gw-hint"; hintEl.textContent = hint;
  const list = document.createElement("ul"); list.id = idPrefix + "-sug"; list.className = "gw-chip-sug"; list.setAttribute("role", "listbox"); list.hidden = true;
  box.append(chips, input, hintEl, list); if (state && stateInBox) box.appendChild(state);

  const selected = () => inputs.filter(i => i.checked), nameOf = i => names.get(i.value) || i.value;
  let options = [], active = -1;
  function drawChips(){
    chips.textContent = "";
    selected().forEach(i => {
      const chip = document.createElement("span"); chip.className = "gw-chip"; chip.setAttribute("role", "listitem");
      let name;
      if (onOpen){
        name = document.createElement("button"); name.type = "button"; name.className = "gw-chip-name"; name.textContent = nameOf(i); name.title = `Figur „${nameOf(i)}“ öffnen`; name.setAttribute("aria-label", name.title);
        name.addEventListener("click", () => onOpen(i));
      } else { name = document.createElement("span"); name.className = "gw-chip-name"; name.textContent = nameOf(i); }
      const x = document.createElement("button"); x.type = "button"; x.className = "gw-chip-x"; x.textContent = "×"; x.setAttribute("aria-label", `${nameOf(i)} entfernen`);
      x.addEventListener("click", () => { i.checked = false; drawChips(); input.focus(); });
      chip.append(name, x); chips.append(chip);
    });
    if (onChange) onChange();
  }
  function hide(){ list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); options = []; active = -1; }
  function choose(i){ i.checked = true; input.value = ""; hide(); drawChips(); input.focus(); }
  function setActive(k){
    if (!options.length) return;
    active = (k + options.length) % options.length;
    options.forEach((o, j) => { o.li.classList.toggle("on", j === active); o.li.setAttribute("aria-selected", String(j === active)); });
    input.setAttribute("aria-activedescendant", options[active].li.id);
  }
  function renderSuggestions(){
    const q = input.value.trim(), needle = q.toLocaleLowerCase("de");
    list.textContent = ""; options = []; active = -1;
    if (needle.length < 3){ hide(); return; }
    const exact = inputs.some(i => nameOf(i).toLocaleLowerCase("de") === needle);
    inputs.filter(i => !i.checked && nameOf(i).toLocaleLowerCase("de").includes(needle)).slice(0, 8).forEach(i => {
      const li = document.createElement("li"); li.id = idPrefix + "-opt-" + String(i.value).replace(/[^a-z0-9-]/gi, "-"); li.setAttribute("role", "option"); li.textContent = nameOf(i);
      li.addEventListener("mousedown", ev => ev.preventDefault()); li.addEventListener("click", () => choose(i));
      list.appendChild(li); options.push({li, pick: () => choose(i)});
    });
    if (!exact && onCreate){
      const li = document.createElement("li"); li.id = idPrefix + "-new"; li.setAttribute("role", "option"); li.textContent = `Neue Figur anlegen: „${q}“`;
      li.addEventListener("mousedown", ev => ev.preventDefault());
      li.addEventListener("click", () => { const n = input.value.trim(); if (!n) return; hide(); input.value = ""; onCreate(n); });
      list.appendChild(li); options.push({li, pick: () => li.click()});
    }
    list.hidden = false; input.setAttribute("aria-expanded", "true");
  }
  input.addEventListener("input", renderSuggestions);
  input.addEventListener("keydown", ev => {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp"){
      ev.preventDefault(); if (list.hidden) renderSuggestions(); setActive(active + (ev.key === "ArrowDown" ? 1 : -1)); return;
    }
    if (ev.key === "Enter" || ev.key === ","){
      ev.preventDefault();
      const q = input.value.trim(), exact = inputs.find(i => nameOf(i).toLocaleLowerCase("de") === q.toLocaleLowerCase("de"));
      if (active >= 0) options[active].pick(); else if (exact) choose(exact); else renderSuggestions();
      return;
    }
    if (ev.key === "Escape"){ hide(); return; }
    if (ev.key === "Backspace" && !input.value){ const s = selected(); if (s.length){ s[s.length - 1].checked = false; drawChips(); } }
  });
  input.addEventListener("blur", () => setTimeout(hide, 120));
  drawChips();
}
function charPicker(root){
  const box = root.querySelector("#gw-chars"); if (!box || box.dataset.chips) return;
  const inputs = Array.from(box.querySelectorAll('input[type="checkbox"]')); if (!inputs.length) return;
  box.dataset.chips = "1";
  const names = new Map(inputs.map(i => { const l = i.closest("label"); return [i.value, (l ? l.textContent : i.value).trim() || i.value]; }));
  const state = document.createElement("div"); state.className = "gw-chip-state"; state.hidden = true;
  inputs.forEach(i => { const l = i.closest("label"); if (l) l.remove(); else i.remove(); i.tabIndex = -1; state.appendChild(i); });
  chipsField(box, {inputs, names, idPrefix: "gw-char", hint: "Mit Kommas oder der Eingabetaste trennen", placeholder: "Figur suchen …", state, stateInBox: true,
    onOpen: i => window.sendPrompt(GW.message(`Figur „${names.get(i.value) || i.value}“ zeigen`, "view.character", {character_id: i.value})),
    onCreate: n => window.sendPrompt(GW.message(`Figur „${n}“ anlegen`, "character.create", {name: n, role: "supporting"})),
    onChange: () => updateChipTab(root)});
}
async function placePicker(root){
  let charsBox = root.querySelector("#gw-chars");
  const pane = root.querySelector('.gw-pane[data-pane="chars"]'), ms = root.querySelector("#gw-ms");
  if ((!charsBox && !pane && !ms) || (charsBox && charsBox.dataset.places)) return;
  const wrap = root.querySelector("#gw-abschnitt"), sid = wrap && wrap.dataset.sectionId;
  if (!sid || typeof tlYaml !== "function") return;
  let data; try { data = await tlYaml("story/places.yml"); } catch (e) { return; }
  const places = ((data && data.places) || []).filter(p => p && p.id); if (!places.length) return;
  const box = document.createElement("div"); box.id = "gw-places"; box.className = "gw-places";
  if (charsBox) charsBox.parentElement.insertBefore(box, charsBox.nextSibling);
  else if (pane){ const chron = pane.querySelector(".gw-chron"); pane.insertBefore(box, chron || null); }
  else ms.parentElement.parentElement.insertBefore(box, ms.parentElement);
  if (!charsBox){ charsBox = document.createElement("div"); charsBox.id = "gw-chars"; charsBox.hidden = true; (box.parentElement || root).appendChild(charsBox); }
  charsBox.dataset.places = "1";
  let state = charsBox.querySelector(".gw-chip-state"); if (!state){ state = document.createElement("div"); state.className = "gw-chip-state"; state.hidden = true; charsBox.appendChild(state); }
  const sentinel = document.createElement("input"); sentinel.type = "checkbox"; sentinel.value = "place:"; sentinel.checked = true; sentinel.dataset.placeSentinel = "1"; state.appendChild(sentinel);
  const inputs = places.map(p => { const i = document.createElement("input"); i.type = "checkbox"; i.value = "place:" + p.id; i.dataset.place = "1"; i.checked = (p.sections || []).includes(sid); state.appendChild(i); return i; });
  const names = new Map(places.map((p, k) => [inputs[k].value, p.name || p.id]));
  chipsField(box, {inputs, names, idPrefix: "gw-place", hint: "Mit Kommas oder der Eingabetaste trennen", placeholder: "Ort suchen …", label: "Orte in diesem Abschnitt",
    onChange: () => updateChipTab(root)});
}
/* ---------- Feingliederung in der linken Spalte und im Editor (#1086, Q180) ----------
   Nur wenn `structure.subsections` eingeschaltet ist (#707); sonst bleibt die Seite unverändert. Unterabschnitte (`###`)
   und ihre Bildzähler kommen aus dem Editortext, nicht aus der Datei, und folgen beim Tippen (entprellt). Die Einheiten
   bildet wsubUnits() wie images.subsection_units(): Überschriften 1–2 beenden einen Unterabschnitt, der Text vor der
   ersten `###`-Überschrift ist eine eigene Einheit. Gezählt wird wie in images.IMAGE_REF nur der Verweis im Text. */
const WSUB_ON = () => !!(S.cfg && S.cfg.structure && S.cfg.structure.subsections);
const WSUB_REF = /!\[[^\]]*\]\(bild:(img-[a-z0-9][a-z0-9-]*)\)(?:\{[^}]*\})?/g;
function wsubUnits(text){
  const t = String(text || ""), re = /^(#{1,3})[ \t]+(.*?)[ \t#]*$/gm, out = [];
  let title = null, start = 0, head = -1, m;
  while ((m = re.exec(t))){
    out.push({title, from: start, to: m.index, head});
    title = m[1].length === 3 ? (m[2].trim() || null) : null;
    head = m[1].length === 3 ? m.index : -1;
    start = m.index + m[0].length;
  }
  out.push({title, from: start, to: t.length, head});
  return out;
}
const wsubMedia = (text, u) => (String(text || "").slice(u.from, u.to).match(WSUB_REF) || []).length;
const wsubLabel = n => n > 1 ? String(n) : n === 0 ? "0/1" : "1";
function wideSubs(text){
  if (!WSUB_ON()) return [];
  let t = text;
  if (t == null){ try { t = wideText(); } catch (e) { return []; } }
  return wsubUnits(t).filter(u => u.title).map(u => { const nl = t.indexOf("\n", u.head); return {title:u.title, head:u.head, end:nl < 0 ? t.length : nl, media:wsubMedia(t, u)}; });
}
function wsubList(subs){
  return subs.map(s => `<li><button type="button" class="gw-sn-subitem${s.media > 1 ? " warn" : ""}" data-wsub="${s.head}" data-wsubend="${s.end}" title="Zum Unterabschnitt springen"><span class="gw-sn-subt">${esc(s.title)}</span><span class="gw-sn-subm${s.media > 1 ? " warn" : ""}"${s.media > 1 ? ' title="mehr als ein Medium (erlaubt ist eines)"' : ""}>${esc(wsubLabel(s.media))}</span></button></li>`).join("");
}
/* Medienwarnung je Unterabschnitt, gleiche Regel wie images.placement_problems() */
function wsubWarnings(text){
  const t = String(text || "");
  return wsubUnits(t).map(u => ({title:u.title, n:wsubMedia(t, u)})).filter(u => u.n > 1)
    .map(u => `${u.title ? `Unterabschnitt „${u.title}“` : "Vor dem ersten Unterabschnitt"}: ${u.n} Medien, erlaubt ist eines.`);
}
function wsubCursor(text){
  const a = typeof GW_EDITOR !== "undefined" ? GW_EDITOR.active : null;
  if (a && a.editor){ const cm = a.editor.codemirror; return cm.indexFromPos(cm.getCursor()); }
  const ta = document.getElementById("gw-ms"); return ta ? ta.selectionStart : String(text || "").length;
}
/* Text und Cursor setzen, gleich ob der Markdown-Editor oder das einfache Textfeld aktiv ist */
function wsubWrite(text, caret){
  const a = typeof GW_EDITOR !== "undefined" ? GW_EDITOR.active : null;
  if (a && a.editor){ a.editor.value(text); const cm = a.editor.codemirror; cm.setCursor(cm.posFromIndex(caret)); cm.focus(); return; }
  const ta = document.getElementById("gw-ms"); if (!ta) return;
  ta.value = text; ta.focus(); ta.setSelectionRange(caret, caret); ta.dispatchEvent(new Event("input", {bubbles:true}));
}
/* „Unterabschnitt einfügen“: `### Titel` an der Cursorstelle (ohne Bildplatzhalter, Entscheidung Peter), danach dorthin springen */
function wsubInsert(title){
  const name = String(title || "").trim().replace(/\s+/g, " "); if (!name) return false;
  const text = typeof wideText === "function" ? wideText() : "", at = wsubCursor(text), line = "### " + name;
  const before = text.slice(0, at), after = text.slice(at);
  const lead = before && !/\n$/.test(before) ? "\n" : "", tail = after && !/^\n/.test(after) ? "\n" : "";
  wsubWrite(before + lead + line + tail + after, (before + lead + line).length);
  return true;
}
/* kleiner Dialog unter dem Knopf: Titel eingeben, Enter oder „Einfügen“; Escape bricht ab */
function wsubForm(_nav, button){
  const box = button.parentElement, old = box.querySelector(".gw-sn-form");
  if (old){ old.querySelector("input").focus(); return; }
  const f = document.createElement("form");
  f.className = "gw-sn-form";
  f.innerHTML = `<label class="sr-only" for="gw-wsub-title">Titel des Unterabschnitts</label><input id="gw-wsub-title" name="title" type="text" maxlength="120" placeholder="Titel des Unterabschnitts" autocomplete="off"><button type="submit" class="btn">Einfügen</button><button type="button" class="btn" data-wsub-cancel>Abbrechen</button>`;
  f.addEventListener("submit", ev => { ev.preventDefault(); const field = f.querySelector("input"); if (wsubInsert(field.value)) f.remove(); else field.focus(); });
  f.querySelector("[data-wsub-cancel]").addEventListener("click", () => f.remove());
  f.addEventListener("keydown", ev => { if (ev.key === "Escape"){ ev.preventDefault(); f.remove(); button.focus(); } });
  box.appendChild(f); f.querySelector("input").focus();
}
/* Zähler und Warnung folgen dem Tippen (entprellt); der Markdown-Editor meldet jede Änderung als input am Textfeld */
function wideSubWatch(wrap, byRole){
  if (!WSUB_ON()) return;
  const ta = document.getElementById("gw-ms"); if (!ta) return;
  const box = wrap.querySelector("[data-wsubbox]"), ms = byRole && byRole.ms, warn = ms ? document.createElement("p") : null;
  if (warn){ warn.className = "gw-wsub-warn"; warn.setAttribute("role", "status"); warn.hidden = true; ms.appendChild(warn); }
  const update = () => {
    let t = ""; try { t = wideText(); } catch (e) { return; }
    const subs = wideSubs(t), w = wsubWarnings(t);
    if (box && box.isConnected && subs.length) box.innerHTML = wsubList(subs);
    if (warn){ warn.textContent = w.join(" "); warn.hidden = !w.length; }
  };
  let timer = 0;
  ta.addEventListener("input", () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = 0; update(); }, 300); });
  update();
}

/* ---------- Breite Buchansicht (#1300): Kapitel | Buchkarte | Reiter ----------
   Dieselbe Bauart wie die Abschnittsseite: ab 1400 px drei Spalten, darunter gestapelt. Die vorhandenen
   Blöcke der Projektübersicht werden nur verschoben; Kapitel bleiben bedienbar. Die Abschnitte stehen links
   in der Sitemap, der Fortschritt „x von y“ in der Kapitelzeile (#1490). Reiter rechts nehmen Chronologie,
   Figuren, Warteschlange, Rückgaben, Stil und Verlauf auf; die Quellen stehen in den Bucheinstellungen (#1492).
   Neue Inhalte entstehen nicht. */
const BOOK_TABS = [["chron", "Chronologie", "timeline"], ["chars", "Figuren", "masks-theater"],
  ["queue", "Warteschlange", "list-check"], ["checkin", "Rückgaben", "inbox"], ["style", "Stil", "palette"], ["history", "Verlauf", "history"]];
const BOOK_WIDE = {tab:"chron"};
function bookWideRows(){
  return (S.struct || []).map((c, ci) => {
    const secs = (c.sections || []).map((s, si) => {
      let status = s.status || "planned";
      try { const f = typeof cached === "function" ? cached(s.path) : null, h = f && f.text ? front(f.text) : null; if (h && h.status) status = h.status; } catch (e) {}
      return {id:s.id, no:`${ci + 1}.${si + 1}`, title:s.title, status, path:s.path};
    });
    const done = secs.filter(s => s.status === "approved").length;
    return {id:c.id, no:ci + 1, title:c.title, secs, done, total:secs.length, pct:secs.length ? Math.round(100 * done / secs.length) : 0};
  });
}
/* #1455: Linke Spalte als Sitemap. Kapitel sind Überschriften, ihre Abschnitte zugeklappt; das aktuelle Kapitel
   ist offen und markiert. Der Kapiteltitel öffnet das Kapitel, das Pfeilchen klappt nur die Abschnitte auf und zu. */
function bookOpenMap(){
  try { const v = JSON.parse(store.get("gw.book.open") || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch (e) { return {}; }
}
function bookCurrentChapter(rows){
  if (typeof S !== "undefined" && S && S.chap != null && rows[S.chap]) return rows[S.chap].id;
  return (typeof store !== "undefined" && store.get("gw.book.chap")) || "";
}
function bookSubs(s){
  if (!WSUB_ON()) return [];
  const f = typeof cached === "function" ? cached(s.path) : null;
  const t = f && f.text ? (typeof msOf === "function" ? msOf(f.text) : f.text) : "";
  return t ? wsubUnits(t).filter(u => u.title) : [];
}
function bookSitemap(left, rows, matter){
  const cur = bookCurrentChapter(rows), openMap = bookOpenMap(), old = left.querySelector(".gw-bw-sn");
  (matter || []).forEach(m => { if (m.parentElement) m.parentElement.removeChild(m); });
  if (old) old.remove();
  const nav = document.createElement("nav"); nav.className = "gw-bw-sn"; nav.setAttribute("aria-label", "Buchnavigation");
  (matter || []).forEach(m => nav.appendChild(m));
  rows.forEach(row => {
    const node = document.createElement("div"); node.className = "gw-bw-sn-node"; if (row.id === cur) node.classList.add("cur");
    const head = document.createElement("div"); head.className = "gw-bw-sn-head";
    const open = openMap[row.id] != null ? openMap[row.id] === "1" : row.id === cur;
    const tog = document.createElement("button"); tog.type = "button"; tog.className = "gw-bw-sn-tog"; tog.dataset.btog = row.id;
    tog.setAttribute("aria-expanded", String(open)); tog.setAttribute("aria-controls", "gw-bw-sn-secs-" + row.id);
    tog.title = open ? "Abschnitte ausblenden" : "Abschnitte anzeigen";
    const ti = document.createElement("i"); ti.className = "ti ti-chevron-" + (open ? "down" : "right"); ti.setAttribute("aria-hidden", "true"); tog.appendChild(ti);
    const title = document.createElement("button"); title.type = "button"; title.className = "gw-bw-sn-title"; title.dataset.bchapter = row.id; title.title = "Kapitel öffnen";
    if (row.id === cur) title.setAttribute("aria-current", "page");
    const no = document.createElement("span"); no.className = "gw-bw-sn-no"; no.textContent = String(row.no);
    const tt = document.createElement("span"); tt.className = "gw-bw-sn-t"; tt.textContent = row.title;
    title.appendChild(no); title.appendChild(tt); head.appendChild(tog); head.appendChild(title);
    const box = document.createElement("div"); box.className = "gw-bw-sn-secs"; box.id = "gw-bw-sn-secs-" + row.id; box.hidden = !open;
    if (!row.secs.length){ const p = document.createElement("p"); p.className = "dim"; p.textContent = "Noch keine Abschnitte."; box.appendChild(p); }
    const ul = document.createElement("ul");
    row.secs.forEach(s => {
      const li = document.createElement("li");
      const b = document.createElement("button"); b.type = "button"; b.className = "gw-bw-sn-sec"; b.dataset.bsec = s.id; b.dataset.bno = s.no;
      b.dataset.bch = row.id; b.dataset.btitle = s.title; b.title = typeof ST === "function" ? ST(s.status) : s.status;
      const dot = document.createElement("span"); dot.className = "gw-dot gw-dot-" + wideDot(s.status); dot.setAttribute("aria-hidden", "true");
      const sno = document.createElement("span"); sno.className = "gw-bw-sn-sno"; sno.textContent = s.no;
      const st = document.createElement("span"); st.className = "gw-bw-sn-st"; st.textContent = s.title;
      b.appendChild(dot); b.appendChild(sno); b.appendChild(st); li.appendChild(b);
      const subs = bookSubs(s);
      if (subs.length){
        const sul = document.createElement("ul"); sul.className = "gw-bw-sn-sub";
        subs.forEach(u => {
          const sli = document.createElement("li"), sb = document.createElement("button"); sb.type = "button"; sb.className = "gw-bw-sn-subitem";
          sb.dataset.bsec = s.id; sb.dataset.bno = s.no; sb.dataset.bch = row.id; sb.dataset.btitle = s.title; sb.textContent = u.title;
          sli.appendChild(sb); sul.appendChild(sli);
        });
        li.appendChild(sul);
      }
      ul.appendChild(li);
    });
    box.appendChild(ul); node.appendChild(head); node.appendChild(box); nav.appendChild(node);
  });
  nav.addEventListener("click", ev => {
    const t = ev.target.closest && ev.target.closest("[data-btog]");
    if (t){
      const on = t.getAttribute("aria-expanded") !== "true", box = t.closest(".gw-bw-sn-node").querySelector(".gw-bw-sn-secs");
      t.setAttribute("aria-expanded", String(on)); t.title = on ? "Abschnitte ausblenden" : "Abschnitte anzeigen";
      const icon = t.querySelector(".ti"); if (icon) icon.className = "ti ti-chevron-" + (on ? "down" : "right");
      if (box) box.hidden = !on;
      openMap[t.dataset.btog] = on ? "1" : "0"; store.set("gw.book.open", JSON.stringify(openMap)); return;
    }
    const b = ev.target.closest && ev.target.closest("[data-bchapter]");
    if (b){ store.set("gw.book.chap", b.dataset.bchapter); return window.sendPrompt(GW.message(`Kapitel „${b.querySelector(".gw-bw-sn-t").textContent}“ öffnen`, "view.chapter", {chapter_id:b.dataset.bchapter})); }
    const s = ev.target.closest && ev.target.closest("[data-bsec]");
    if (s){ store.set("gw.book.chap", s.dataset.bch); wideOpen(s.dataset.bsec, s.dataset.bno, s.dataset.btitle); }
  });
  left.appendChild(nav); BOOK_WIDE.matter = matter || [];
}
/* #1455/#1818: Prüfungen als Akkordeon. Der Schlüssel für auf/zu wird mitgegeben (Buch, Kapitel, Abschnitt getrennt). */
function bookChecksAcc(card, opt){
  const o = opt || {}, d = document.createElement("details");
  d.className = "gw-bw-checkacc" + (o.className ? " " + o.className : "");
  if (o.id) d.id = o.id;
  const s = document.createElement("summary"), i = document.createElement("i"), l = document.createElement("span");
  i.className = "ti ti-chevron-right gw-bw-acc-i"; i.setAttribute("aria-hidden", "true"); l.textContent = "Prüfungen";
  s.appendChild(i); s.appendChild(l); d.appendChild(s); d.appendChild(card);
  const key = o.key || "gw.book.checks";
  d.open = store.get(key) === "1";
  d.addEventListener("toggle", () => store.set(key, d.open ? "1" : ""));
  return d;
}
/* #1818: dasselbe Akkordeon in der Kapitel- und Abschnittsansicht. Die Karte kommt aus checksCard(),
   der Bereich wird mitgegeben; ein Wechsel zeichnet nur die Karte neu, nicht die Ansicht. */
let CHK_PENDING = "";
async function pruefungenKarte(holder, opt){
  if (!holder || !holder.isConnected) return;
  let html;
  try { html = await checksCard(opt); } catch (e) { holder.innerHTML = `<p class="dim">Prüfungen sind nicht lesbar.</p>`; return; }
  if (!holder.isConnected) return;
  holder.innerHTML = "";
  if (opt.nachricht){ const n = document.createElement("div"); n.innerHTML = opt.nachricht; holder.appendChild(n); }   // #1818: Meldung über der Karte
  const bau = document.createElement("div"); bau.innerHTML = html;
  const karte = bau.firstElementChild; if (!karte) return;
  holder.appendChild(bookChecksAcc(karte, {key: opt.key, className: "gw-chk-acc", id: opt.id}));
  const sel = holder.querySelector("#chk-scope");
  if (sel){
    sel.dataset.chkWired = "1";
    sel.addEventListener("change", () => pruefungenKarte(holder, Object.assign({}, opt, {scope: sel.value})));
  }
  if (typeof wireCheckTable === "function") wireCheckTable(holder);
  if (typeof wireCheckTags === "function") wireCheckTags(holder);
  if (typeof kiWire === "function") kiWire();
  if (CHK_PENDING){ const k = CHK_PENDING; CHK_PENDING = ""; if (typeof chkScroll === "function") chkScroll(k); }
}
function pruefungenEinsetzen(box, holder, ziel, davor){
  if (ziel && davor && ziel.before) ziel.before(holder);
  else if (ziel && ziel.after) ziel.after(holder);
  else box.insertBefore(holder, box.firstChild);
}
/* #1818: Abschnittsansicht – Bereich ist dieser Abschnitt, keine Auswahl, vor dem Text. */
function abschnittChecksApply(root){
  if (typeof checksCard !== "function" || typeof bookChecksAcc !== "function") return false;
  const box = root && root.querySelector && root.querySelector("#gw-abschnitt");
  if (!box || box.querySelector("#gw-chk-section")) return false;
  const id = box.dataset && box.dataset.sectionId; if (!id) return false;
  const ms = box.querySelector("#gw-ms"), ziel = (ms && ms.closest && (ms.closest(".gw-f") || ms)) || box.querySelector("[data-gw-head]");
  const holder = document.createElement("div"); holder.id = "gw-chk-section"; holder.className = "gw-chk-holder";
  pruefungenEinsetzen(box, holder, ziel, true);
  const scopes = chkScopes().filter(x => x.id === id);
  pruefungenKarte(holder, {scope: id, scopes: scopes.length ? scopes : undefined, fixed: true, id: "gw-chk-section-card", key: "gw.section.checks"});
  if (ms){   /* #1818: ungespeicherter Text – der Hinweis nennt, dass eine Prüfung den gespeicherten Stand liest */
    const hinweis = document.createElement("p");
    hinweis.className = "dim gw-chk-unsaved"; hinweis.id = "gw-chk-unsaved"; hinweis.hidden = true;
    hinweis.textContent = "Ungespeicherte Änderungen: Eine Prüfung liest den gespeicherten Stand.";
    holder.after(hinweis);
    const start = ms.value;
    ms.addEventListener("input", () => { hinweis.hidden = ms.value === start; });
  }
  return true;
}
/* #1818: nur die Karte im Abschnitt neu zeichnen; der ungespeicherte Text und die Ansicht bleiben stehen. */
GW_PORTS.chkAuffrischen = nachricht => {
  const holder = document.getElementById("gw-chk-section");
  if (!holder || !S.sec) return false;
  pruefungenKarte(holder, {scope: S.sec.id, fixed: true, id: "gw-chk-section-card", key: "gw.section.checks", nachricht: nachricht || ""});
  return true;
};
/* #1818: Klick auf ein Prüf-Tag in Kapitel oder Abschnitt öffnet das Akkordeon dort statt im Buch. */
GW_PORTS.checkTags = (scope, kind) => {
  const host = document.getElementById("gw-chk-chapter") || document.getElementById("gw-chk-section");
  if (!host) return false;
  const acc = host.querySelector("details.gw-chk-acc"); if (acc) acc.open = true;
  const sel = host.querySelector("#chk-scope");
  if (sel && scope && sel.value !== scope && Array.from(sel.options || []).some(o => o.value === scope)){
    CHK_PENDING = kind; sel.value = scope; sel.dispatchEvent(new Event("change"));
  } else if (typeof chkScroll === "function") chkScroll(kind);
  return true;
};
function bookFigureInitials(name){ return String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase() || "?"; }
function bookFigureAvatar(r){
  if (r && r.C_PORTRAIT) return `<img class="gw-bw-fig-av" src="${esc(r.C_PORTRAIT)}" alt="" loading="lazy">`;
  return `<span class="gw-bw-fig-av gw-bw-fig-av-ph" aria-hidden="true">${esc(bookFigureInitials(r && r.C_NAME))}</span>`;
}
function bookCharList(pane){
  pane.innerHTML = `<p class="dim">Figuren werden geladen …</p>`;
  const render = (rows, err) => {
    if (typeof pane.isConnected !== "undefined" && !pane.isConnected) return;
    if (err){ pane.innerHTML = `<p class="dim">Figuren konnten nicht geladen werden.</p>`; return; }
    if (!rows || !rows.length){
      pane.innerHTML = `<p class="dim">Noch keine Figuren.</p><button type="button" class="btn" data-bfig-open>Figuren öffnen und anlegen</button>`;
      const b = pane.querySelector("[data-bfig-open]"); if (b) b.addEventListener("click", () => window.sendPrompt(GW.message("Figuren öffnen", "view.characters", {})));
      return;
    }
    pane.innerHTML = `<ul class="gw-bw-figs">${rows.map(r => `<li><button type="button" class="gw-bw-fig" data-bfig="${esc(r.C_ID)}">${bookFigureAvatar(r)}<span class="gw-bw-fig-n">${esc(r.C_NAME)}</span><span class="gw-bw-fig-r">${esc(r.C_ROLE || "")}</span><span class="gw-bw-fig-s">${esc(r.C_USED || r.C_SOURCE_TEXT || "")}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></button></li>`).join("")}</ul>`;
    pane.querySelectorAll("[data-bfig]").forEach(b => b.addEventListener("click", () => window.sendPrompt(GW.message(`Figur „${b.querySelector(".gw-bw-fig-n").textContent}“ öffnen`, "view.character", {character_id:b.dataset.bfig}))));
  };
  if (typeof charListData === "function") charListData().then(d => render((d && d.CHARACTERS) || [])).catch(() => render([], true));
  else render([]);
}
function bookTab(frame, id){
  const tabs = frame.querySelectorAll("[data-btab]"), panes = frame.querySelectorAll("[data-bpane]");
  if (!tabs.length) return;
  const have = Array.from(tabs).map(t => t.dataset.btab); if (!have.includes(id)) id = have[0];
  BOOK_WIDE.tab = id;
  tabs.forEach(t => { const on = t.dataset.btab === id; t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1; });
  panes.forEach(p => p.classList.toggle("on", p.dataset.bpane === id));
  if (id === "history" && typeof bookVerlaufOpen === "function") bookVerlaufOpen(frame.querySelector('[data-bpane="history"]'));
}
function bookChronYear(e){
  if (typeof tlRel === "function" && tlRel(e)) return "Erzählzeit";
  const start = typeof tlBounds === "function" ? tlBounds(e)[0] : null;
  return start ? String(new Date(start[0]).getUTCFullYear()) : "Ohne Datum";
}
function bookChronPanel(node){
  const box = document.createElement("div"); box.className = "gw-bw-chron";
  const title = (node.textContent || "Chronologie").trim();
  box.innerHTML = `<div class="gw-bw-chron-h"><h3 class="gw-bw-chron-title"></h3><button type="button" class="link" data-bchron-open>Alle öffnen</button></div><p class="dim">Wird gelesen …</p>`;
  box.querySelector(".gw-bw-chron-title").textContent = title;
  box.querySelector("[data-bchron-open]").addEventListener("click", () => window.sendPrompt(GW.message("Zeitleiste zeigen", "view.timeline", {})));
  box.addEventListener("click", ev => {
    const b = ev.target.closest && ev.target.closest("[data-bchron-chapter]"); if (!b) return;
    store.set("gw.book.chap", b.dataset.bchronChapter);
    window.sendPrompt(GW.message(`Kapitel „${b.querySelector(".gw-bw-chron-ch").textContent}“ öffnen`, "view.chapter", {chapter_id:b.dataset.bchronChapter}));
  });
  bookChronFill(box);
  return box;
}
async function bookChronFill(box){
  const wait = box.querySelector("p.dim");
  try {
    if (typeof tlYaml !== "function") throw new Error("keine Zeitleiste");
    const y = await tlYaml("story/chronology.yml");
    if (typeof box.isConnected !== "undefined" && !box.isConnected) return;
    const entries = ((y && y.entries) || []).filter(e => e && e.id);
    if (!entries.length){ wait.textContent = y ? "Noch keine Einträge in der Chronologie." : "Noch keine Chronologie im Buch."; return; }
    entries.sort(typeof tlSort === "function" ? tlSort : (a, b) => String(a.id).localeCompare(String(b.id)));
    const chapters = new Map((S.struct || []).map((c, i) => [c.id, `Kapitel ${i + 1}${c.title ? " · " + c.title : ""}`]));
    const groups = new Map();
    for (const e of entries){
      const year = bookChronYear(e); if (!groups.has(year)) groups.set(year, []);
      groups.get(year).push(e);
    }
    const row = e => {
      const label = typeof tlLabel === "function" ? tlLabel(e) : (e.date_text || e.date || "ohne Datum");
      const what = e.what || "Ohne Beschreibung", ch = chapters.get(e.chapter);
      const content = `<span class="gw-bw-chron-date">${esc(label)}</span><span class="gw-bw-chron-what">${esc(what)}</span>${ch ? `<span class="gw-bw-chron-ch">${esc(ch)}</span>` : ""}`;
      return ch ? `<button type="button" class="gw-bw-chron-row" data-bchron-chapter="${esc(e.chapter)}">${content}</button>` : `<div class="gw-bw-chron-row is-static">${content}</div>`;
    };
    const list = document.createElement("div"); list.className = "gw-bw-chron-list"; list.tabIndex = 0; list.setAttribute("role", "region");
    list.setAttribute("aria-label", box.querySelector(".gw-bw-chron-title").textContent);
    for (const [year, rows] of groups){
      const sec = document.createElement("section"), h = document.createElement("h4");
      h.className = "gw-bw-chron-year"; h.textContent = year; sec.appendChild(h);
      sec.insertAdjacentHTML("beforeend", rows.map(row).join("")); list.appendChild(sec);
    }
    wait.replaceWith(list);
  } catch (e) { if (typeof box.isConnected !== "undefined" && box.isConnected) wait.textContent = "Chronologie konnte nicht gelesen werden."; }
}
function bookTabs(frame, right){
  const nodes = Array.from(right.children), tabs = document.createElement("div"), panes = new Map();
  tabs.className = "gw-tabs"; tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", "Angaben zum Buch");
  const add = (id, label, icon, node) => {
    let p = panes.get(id);
    if (!p){ p = document.createElement("div"); p.className = "gw-pane"; p.dataset.bpane = id; p.id = "gw-bpane-" + id; p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", "gw-btab-" + id); panes.set(id, p); }
    if (node) p.appendChild(node);
  };
  nodes.forEach(node => {
    if (node.matches && node.matches('[data-gw-if="CHRONOLOGY_TEXT"]')){ const p = bookChronPanel(node); node.remove(); add("chron", "Chronologie", "timeline", p); }
    else {
      const head = (node.querySelector && node.querySelector("b") || {}).textContent || "";
      if (/Hintergrund-Warteschlange/.test(head)) add("queue", "Warteschlange", "list-check", node);
      else if (/Rückgaben/.test(head)) add("checkin", "Rückgaben", "inbox", node);
      else if (/PDF-Stil/.test(head)) add("style", "Stil", "palette", node);
      else add("history", "Verlauf", "history", node);
    }
  });
  add("chars", "Figuren", "masks-theater", null);   // #1455: Liste statt Link mit Anzahl
  add("history", "Verlauf", "history", null);       // #1457: Prüfungen und abgeschlossene Pakete, lädt beim Öffnen
  for (const [id, label, icon] of BOOK_TABS){
    const p = panes.get(id); if (!p) continue;
    const t = document.createElement("button"); t.type = "button"; t.className = "gw-tab"; t.dataset.btab = id; t.id = "gw-btab-" + id;
    t.setAttribute("role", "tab"); t.setAttribute("aria-controls", p.id); t.title = label;
    t.innerHTML = `<i class="ti ti-${icon} gw-tab-i" aria-hidden="true"></i><span class="gw-tab-l"></span>`; t.lastChild.textContent = label;
    tabs.appendChild(t); right.appendChild(p);
  }
  if (!tabs.children.length) return;
  bookCharList(panes.get("chars"));
  if (typeof bookVerlaufInit === "function") bookVerlaufInit(panes.get("history"));
  const fold = foldButton(() => bookFold(frame, !frame.classList.contains("gw-side-off"))); fold.dataset.bfold = "1";
  BOOK_WIDE.foldRow = foldRow(fold);
  right.insertBefore(BOOK_WIDE.foldRow, right.firstChild); right.insertBefore(tabs, BOOK_WIDE.foldRow.nextSibling);
  BOOK_WIDE.tabs = tabs; BOOK_WIDE.main = frame.querySelector(".gw-bw-main");
  tabs.addEventListener("click", ev => { const t = ev.target.closest && ev.target.closest(".gw-tab"); if (t){ if (frame.classList.contains("gw-side-off")) bookFold(frame, false); bookTab(frame, t.dataset.btab); } });
  tabs.addEventListener("keydown", ev => {
    const ids = Array.from(tabs.querySelectorAll(".gw-tab")).map(t => t.dataset.btab), at = ids.indexOf(BOOK_WIDE.tab), k = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
    if (!k) return; ev.preventDefault(); bookTab(frame, ids[(at + k + ids.length) % ids.length]); const t = tabs.querySelector('[aria-selected="true"]'); if (t) t.focus();
  });
  bookTab(frame, BOOK_WIDE.tab);
}
function bookSep(frame, left, right, kind, label){
  const c = WIDE_COLS[kind], el = document.createElement("div"); el.className = "gw-sep"; el.dataset.sep = kind; el.tabIndex = 0;
  el.setAttribute("role", "separator"); el.setAttribute("aria-orientation", "vertical"); el.setAttribute("aria-label", label + " (Pfeiltasten ändern, Doppelklick setzt zurück)");
  el.setAttribute("aria-valuemin", String(c.min)); el.setAttribute("aria-valuemax", String(c.max)); el.setAttribute("aria-valuenow", String(c.def));
  const cur = () => Number(el.getAttribute("aria-valuenow")) || c.def;
  el.addEventListener("keydown", ev => {
    const step = ev.shiftKey ? 48 : 16, dir = kind === "list" ? 1 : -1;
    const d = ev.key === "ArrowRight" ? step * dir : ev.key === "ArrowLeft" ? -step * dir : ev.key === "Home" ? null : ev.key === "End" ? null : undefined; if (d === undefined) return;
    ev.preventDefault(); wideSet(frame, kind, d === null ? (ev.key === "Home" ? c.min : c.max) : cur() + d, true);
  });
  el.addEventListener("dblclick", () => wideSet(frame, kind, c.def, true));
  el.addEventListener("pointerdown", ev => {
    if (ev.button) return; ev.preventDefault(); el.classList.add("drag"); try { el.setPointerCapture(ev.pointerId); } catch (e) {}
    const move = e => wideSet(frame, kind, kind === "list" ? e.clientX - left.getBoundingClientRect().left : right.getBoundingClientRect().right - e.clientX, false);
    const up = () => { el.classList.remove("drag"); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); wideSet(frame, kind, cur(), true); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  });
  return el;
}
function bookFold(frame, off){
  frame.classList.toggle("gw-side-off", off); store.set("gw.wide.sideoff", off ? "1" : "");
  const b = frame.querySelector("[data-bfold]"); foldSet(b, off);
  const sep = frame.querySelector('.gw-sep[data-sep="side"]'); if (sep) sep.hidden = off;
  // #1455: Ohne rechte Spalte entfallen ihre Rasterspuren; der Ausklappknopf bleibt in der Mitte erreichbar.
  if (b){
    if (off){ const main = frame.querySelector(".gw-bw-main"); if (main && b.parentElement !== main) main.insertBefore(b, main.firstChild); }
    else if (BOOK_WIDE.foldRow && b.parentElement !== BOOK_WIDE.foldRow) BOOK_WIDE.foldRow.appendChild(b);
  }
}
function bookRestore(frame){
  const list = Number(store.get(WIDE_COLS.list.key)) || WIDE_COLS.list.def, side = Number(store.get(WIDE_COLS.side.key)) || WIDE_COLS.side.def;
  const box = frame.getBoundingClientRect ? frame.getBoundingClientRect() : null, width = box && box.width ? box.width - 2 * wideMargin() : 0;
  const fit = !width || wideFit(width, list, side);
  for (const k of Object.keys(WIDE_COLS)) wideSet(frame, k, fit ? (store.get(WIDE_COLS[k].key) || WIDE_COLS[k].def) : WIDE_COLS[k].def, !fit);
  bookFold(frame, store.get("gw.wide.sideoff") === "1");
}
function bookWatchWidth(){
  if (typeof window === "undefined" || typeof matchMedia !== "function" || BOOK_WIDE.mq) return;
  BOOK_WIDE.mq = matchMedia("(min-width:1400px)");
  const on = () => {
    if (S.view !== "project" || typeof show !== "function" || BOOK_WIDE.resize) return;
    BOOK_WIDE.resize = true;
    Promise.resolve(show("project")).finally(() => { BOOK_WIDE.resize = false; });
  };
  if (BOOK_WIDE.mq.addEventListener) BOOK_WIDE.mq.addEventListener("change", on);
}
function bookWideApply(root){
  bookWatchWidth();
  const frame = root.querySelector ? root.querySelector("#gw-frame") : null; if (!frame || frame.dataset.bookwide) return;
  if (typeof matchMedia === "function" && !matchMedia("(min-width:1400px)").matches) return;   // unter 1400 px bleibt die gestapelte Ansicht unverändert
  const one = root.closest ? root.closest(".one") : null, left = document.createElement("div"), main = document.createElement("div"), right = document.createElement("div");
  left.className = "gw-bw-col gw-bw-left"; main.className = "gw-bw-col gw-bw-main"; right.className = "gw-bw-col gw-bw-right";
  const kids = Array.from(frame.children), matter = [], chapters = [];
  // #1381: Spalten zuerst anhängen, dann füllen. Bricht danach etwas ab, bleiben Kapitel und Abschnitte sichtbar,
  // statt in Containern zu hängen, die nie im Dokument landen.
  frame.appendChild(left); frame.appendChild(main); frame.appendChild(right);
  kids.forEach(el => { el.style.order = ""; });
  kids.forEach(el => {
    const ifv = el.getAttribute("data-gw-if") || "";
    if (ifv === "CHAPTERS") chapters.push(el);
    else if (ifv === "MATTER_FRONT" || ifv === "MATTER_BACK") matter.push(el);
    else if (ifv === "CHRONOLOGY_TEXT") right.appendChild(el);
    else main.appendChild(el);
  });
  main.querySelectorAll('[data-gw-if="CHECKS_RECENT_TEXT"]').forEach(el => el.remove());   // #1457: nur breit, der Reiter ersetzt den Hinweis
  const goal = Array.from(root.children).find(el => el.hasAttribute && el.hasAttribute("data-gw-goal")); if (goal) main.appendChild(goal);
  if (one) Array.from(one.children).filter(el => el !== root && el.classList && el.classList.contains("card")).forEach(el => {
    const head = (el.querySelector("b") || {}).textContent || "";
    if (el.classList.contains("chk-card")) main.appendChild(bookChecksAcc(el));
    else if (el.id === "gw-review-card" || /Warteschlange|Rückgaben|PDF-Stil/.test(head)) right.appendChild(el);
  });
  const rows = bookWideRows();
  bookSitemap(left, rows, matter); gwSideHead(left);   // #1577: Überschrift der linken Spalte
  chapters.forEach(el => main.appendChild(el));   // #1455: Kapitelboxen unter die Prüfungen
  main.querySelectorAll("button.gw-ch[data-id]").forEach(btn => btn.addEventListener("click", () => store.set("gw.book.chap", btn.dataset.id)));
  bookTabs(frame, right);
  const sepL = bookSep(frame, left, right, "list", "Breite der Kapitelspalte"), sepS = bookSep(frame, left, right, "side", "Breite der Reiterspalte");
  frame.insertBefore(sepL, main); frame.insertBefore(sepS, right);
  frame.classList.add("gw-book-wide"); frame.dataset.bookwide = "on";
  if (one) one.classList.add("one-wide");   /* Rand kommt aus den Einstellungen (#1383), nicht von hier */
  frame.classList.toggle("gw-texton", store.get("gw.wide.text") === "1");
  bookRestore(frame);
}
/* #1381: Die Buchansicht zeichnet nach, wenn die Struktur erst nach dem Aufbau eintrifft (später Ladevorgang, Reload, Deep-Link). */
function bookWideRefresh(){
  if (typeof document === "undefined" || !document.querySelector || typeof S === "undefined") return false;
  if (typeof matchMedia === "function" && !matchMedia("(min-width:1400px)").matches) return false;
  const frame = document.querySelector("#gw-frame"); if (!frame) return false;
  const left = frame.querySelector(".gw-bw-left");
  if (!left){   // Aufbau kam vor den Kapiteln: Ansicht neu zeichnen, sobald es welche gibt (einmal, keine Schleife)
    if ((S.struct || []).length && S.view === "project" && typeof show === "function" && !BOOK_WIDE.again){
      BOOK_WIDE.again = true;
      Promise.resolve(show("project")).finally(() => { BOOK_WIDE.again = false; });
    }
    return true;
  }
  const main = frame.querySelector(".gw-bw-main"); if (!main) return true;
  bookSitemap(left, bookWideRows(), BOOK_WIDE.matter || []);
  return true;
}
GW_PORTS.onBookStruct = () => bookWideRefresh();

{ const previous = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
  if (previous) previous(name, root); if (name === "abschnitt-bearbeiten"){ wideApply(root); charPicker(root); placePicker(root).catch(() => {}); abschnittChecksApply(root); }
  else if (name === "projektuebersicht") setTimeout(() => { if (root && root.isConnected) bookWideApply(root); }, 0);
}; }
