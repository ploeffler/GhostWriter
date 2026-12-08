/* ---------- Markieren im Editor und „Marker setzen“ (#756 Teil 1, B3 = Q92) ----------
   Eine Auswahl im Editor zeigt eine kleine Leiste über dem Editor mit Aufträgen an die Markierung. Der erste Auftrag ist „Marker setzen“ (ohne KI): Art wählen
   (Quelle, Medizin, Recht, Kontinuität prüfen, Platzhalter-Anekdote), freiwillige Notiz, der Marker `[QUELLE PRÜFEN: Notiz]` steht danach hinter der Markierung. Weitere
   Aufträge hängen sich über MARK_ACTIONS an (Q166: „Bemerkung“); es gibt nur diesen einen Auswahl-Mechanismus.

   Stabile Fundstelle (Grundlage für Marker, Bemerkungen und die späteren KI-Aufträge): Die Markierung wird beim Öffnen des Formulars als Fundstelle festgehalten – markierter Text
   (Leerraum zusammengefasst), bis 60 Zeichen davor und danach im selben Absatz, Absatznummer und die Prüfsumme des Texts (`base`, wie `dg` einer Abschnittsdatei). Das Format ist
   das `anchor` aus schemas/section-notes.schema.json (#1031). Gesetzt wird nur, wo die Stelle sicher wiedergefunden wird (anchorFind): gleiche Prüfsumme oder genau ein Treffer;
   bei geändertem Text nur mit Bestätigung am Textanfang, bei mehreren oder keinem Treffer gar nicht. Nie still an ähnlichem Text befestigen.
   Gespeichert wird wie jede Textänderung über „Speichern“ des Abschnitts (Arbeits-Branch, Änderungspaket, offline die Outbox; Konflikte über merge3.js/konflikt-web.js). */
const MARK_TYPES = Object.keys(MK).map(text => ({text, key: MK[text], label: MK_LABEL[MK[text]]}));
const MARK_ON = [];        // Funktionen ed → Aufräumfunktion, beim Anhängen an den Editor aufgerufen (Hinweisliste: Stellen neu prüfen)
const MARK_ACTIONS = [];   // {id, label, title, run(ed, sel)}; sel = {from, to, text}
const markSpace = t => String(t).replace(/\s+/g, " ");
const markEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MARK_CTX = 60, MARK_HEAD = 40;
/* Absätze (durch Leerzeilen getrennt) als [Anfang, Ende]; Nummern zählen nur Absätze mit Text */
function markParas(text){
  const out = [], re = /\n[ \t]*\n/g; let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)){ out.push([last, m.index]); last = m.index + m[0].length; }
  out.push([last, text.length]); return out;
}
const markParaAt = (text, pos) => { const ps = markParas(text); let n = 0, hit = ps[ps.length - 1]; for (const p of ps){ if (text.slice(p[0], p[1]).trim()) n++; if (pos <= p[1]){ hit = p; break; } } return {start: hit[0], end: hit[1], n}; };
/* Fundstelle einer Auswahl [from, to] im Text; base = Prüfsumme des Texts (z. B. sha16), null ohne Angabe */
function anchorOf(text, from, to, base){
  const quote = markSpace(text.slice(from, to)).trim().slice(0, 2000); if (!quote) return null;
  const p = markParaAt(text, from), a = {quote, before: markSpace(text.slice(Math.max(p.start, from - MARK_CTX), from)), after: markSpace(text.slice(to, Math.min(markParaAt(text, to).end, to + MARK_CTX))), paragraph: p.n || 1};
  if (base) a.base = base; return a;
}
/* Umgebung stimmt: der Text davor endet mit `before`, der danach beginnt mit `after` (im selben Absatz, Leerraum zusammengefasst); fehlt eine Angabe, muss dort der Absatz enden bzw. beginnen.
   Wie section_notes.py (`endswith`/`startswith`), damit auch Fundstellen von dort mit anderer Länge der Umgebung gelten. */
function anchorCtx(text, h, a){
  const left = markSpace(text.slice(markParaAt(text, h.from).start, h.from)), right = markSpace(text.slice(h.to, markParaAt(text, h.to).end));
  return (a.before ? left.endsWith(a.before) : !left.trim()) && (a.after ? right.startsWith(a.after) : !right.trim());
}
const markRe = words => new RegExp(words.map(markEsc).join("\\s+"), "g");
/* Fundstelle wiederfinden: {status, from, to, hits}. status: exact (gleiche Prüfsumme, eindeutig), moved (Text geändert, aber genau ein Treffer bzw. genau einer mit gleicher Umgebung),
   partial (Zitat selbst geändert, nur der Anfang kommt genau einmal vor; from/to = der Anfang), ambiguous (mehrere Treffer), gone (nichts gefunden) */
function anchorFind(text, a, baseNow){
  const words = String(a.quote || "").split(/\s+/).filter(Boolean); if (!words.length) return {status:"gone", hits:[]};
  const scan = ws => Array.from(text.matchAll(markRe(ws))).map(m => ({from: m.index, to: m.index + m[0].length}));
  const hits = scan(words), same = !!a.base && a.base === baseNow;
  const ctxOk = h => anchorCtx(text, h, a);
  if (hits.length === 1) return Object.assign({status: same ? "exact" : "moved", hits}, hits[0]);
  if (hits.length > 1){
    const fit = hits.filter(ctxOk), byPara = fit.filter(h => markParaAt(text, h.from).n === a.paragraph), one = fit.length === 1 ? fit[0] : byPara.length === 1 ? byPara[0] : null;
    return one ? Object.assign({status: same ? "exact" : "moved", hits}, one) : {status:"ambiguous", hits};
  }
  const head = words.join(" ").slice(0, MARK_HEAD).split(" ").filter(Boolean); if (head.length && head.join(" ") !== words.join(" ")){ head.pop(); }
  const hh = head.length ? scan(head) : [];
  return hh.length === 1 ? Object.assign({status:"partial", hits:hh}, hh[0]) : {status: hh.length > 1 ? "ambiguous" : "gone", hits:hh};
}
/* Marker-Text: `[QUELLE PRÜFEN: Notiz]`; die Notiz darf weder „]“ noch einen Zeilenumbruch enthalten */
function markText(type, note){
  const t = MARK_TYPES.find(x => x.key === type || x.text === type); if (!t) return null;
  const n = String(note || "").replace(/\]/g, ")").replace(/\s+/g, " ").trim();
  return "[" + t.text + (n ? ": " + n : "") + "]";
}
/* Text mit Marker hinter der Stelle [to]: genau ein Leerzeichen davor, wenn dort kein Leerraum steht, und eines danach, wenn ein Wort folgt */
function markInsert(text, to, marker){
  const prev = text[to - 1], next = text[to], pre = to > 0 && prev !== undefined && !/\s/.test(prev) ? " " : "", post = next !== undefined && !/[\s.,;:!?)\]»“"']/.test(next) ? " " : "";
  return {from: to, to, text: pre + marker + post};
}
/* ----- Oberfläche ----- */
const MARK_UI = {bar: null, panel: null, ed: null, sel: null};
function markClosePanel(focus){ if (MARK_UI.panel) MARK_UI.panel.remove(); const ed = MARK_UI.ed; MARK_UI.panel = null; MARK_UI.sel = null; if (focus && ed) ed.codemirror.focus(); }
function markSelection(ed){ const cm = ed.codemirror, v = cm.getValue(), from = cm.indexFromPos(cm.getCursor("from")), to = cm.indexFromPos(cm.getCursor("to")); return {from, to, text: v.slice(from, to), value: v}; }
async function markOpenMarker(ed, sel){
  if (typeof bsClose === "function") bsClose();
  markClosePanel(false); const cm = ed.codemirror;
  const a = anchorOf(sel.value, sel.from, sel.to, typeof sha16 === "function" ? await sha16(sel.value) : null); if (!a) return;
  const p = document.createElement("section"); p.className = "gw-bs gw-mkp"; p.setAttribute("aria-label", "Marker setzen");
  p.innerHTML = `<div class="gw-bs-head"><b>Marker setzen</b> <button type="button" class="link" data-mk="close">Schließen</button></div>`
    + `<p class="dim gw-mkp-q">Markiert: „${esc(a.quote.length > 120 ? a.quote.slice(0, 120) + " …" : a.quote)}“</p>`
    + `<label class="gw-bs-row" for="gw-mk-type"><span>Art</span><select class="in" id="gw-mk-type">${MARK_TYPES.map(t => `<option value="${esc(t.key)}">${esc(t.label)}</option>`).join("")}</select></label>`
    + `<label class="gw-bs-row" for="gw-mk-note"><span>Notiz <span class="dim">(freiwillig)</span></span><input class="in" id="gw-mk-note" maxlength="300" autocomplete="off" placeholder="z. B. Jahr nachprüfen"></label>`
    + `<div class="gw-bs-src gw-mkp-prev" aria-label="So steht der Marker im Text"></div><div class="gw-bs-check" role="status" aria-live="polite"></div>`
    + `<div class="gw-bs-actions"><button type="button" class="btn pri" data-mk="apply">Marker setzen</button> <button type="button" class="btn" data-mk="close">Abbrechen</button></div>`;
  cm.getWrapperElement().parentNode.before(p); MARK_UI.panel = p; MARK_UI.ed = ed; MARK_UI.sel = a;
  const type = p.querySelector("#gw-mk-type"), note = p.querySelector("#gw-mk-note"), prev = p.querySelector(".gw-mkp-prev"), msg = p.querySelector(".gw-bs-check"), apply = p.querySelector('[data-mk="apply"]');
  let partial = false;
  const refresh = () => { prev.textContent = markText(type.value, note.value) || ""; partial = false; apply.textContent = "Marker setzen"; msg.textContent = ""; };
  refresh(); type.addEventListener("change", refresh); type.addEventListener("input", refresh); note.addEventListener("input", refresh);
  const go = async () => {
    if (cm.getOption("readOnly")){ msg.textContent = "Der Text ist gesperrt."; return; }
    const v = cm.getValue(), f = anchorFind(v, a, typeof sha16 === "function" ? await sha16(v) : null), m = markText(type.value, note.value); if (!m) return;
    if (f.status === "ambiguous" || f.status === "gone"){ msg.textContent = f.status === "gone" ? "Die markierte Stelle ist im Text nicht mehr vorhanden. Markiere sie neu." : "Die markierte Stelle kommt jetzt mehrfach vor. Markiere sie neu, damit der Marker an die richtige Stelle kommt."; return; }
    if (f.status === "partial" && !partial){ partial = true; apply.textContent = "Trotzdem setzen"; msg.textContent = "Der markierte Text wurde inzwischen geändert; nur sein Anfang kommt genau einmal vor. Der Marker käme hinter diesen Anfang."; return; }
    const r = markInsert(v, f.to, m); cm.replaceRange(r.text, cm.posFromIndex(r.from), cm.posFromIndex(r.to)); markClosePanel(true);
  };
  p.addEventListener("click", ev => { const b = ev.target.closest && ev.target.closest("[data-mk]"); if (!b) return; if (b.dataset.mk === "close") markClosePanel(true); else go(); });
  p.addEventListener("keydown", ev => { if (ev.key === "Escape"){ ev.stopPropagation(); markClosePanel(true); } else if (ev.key === "Enter" && ev.target === note){ ev.preventDefault(); go(); } });
  type.focus();
}
MARK_ACTIONS.push({id: "marker", label: "Marker setzen", title: "Marker an der markierten Stelle setzen (ohne KI)", run: (ed, sel) => markOpenMarker(ed, sel)});
function markBarUpdate(ed){
  const bar = MARK_UI.bar; if (!bar) return;
  const cm = ed.codemirror, sel = markSelection(ed), show = !!sel.text.trim() && !cm.getOption("readOnly");
  bar.hidden = !show; if (!show) return;
  bar.querySelector(".gw-selbar-q").textContent = "Markiert: „" + (markSpace(sel.text).trim().length > 40 ? markSpace(sel.text).trim().slice(0, 40) + " …" : markSpace(sel.text).trim()) + "“";
}
function markAttach(ed){
  const cm = ed.codemirror, bar = document.createElement("div"); bar.className = "gw-selbar"; bar.hidden = true; bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "Aufträge an die Markierung");
  bar.innerHTML = `<span class="gw-selbar-q dim"></span>` + MARK_ACTIONS.map(a => `<button type="button" class="btn" data-sel="${esc(a.id)}" title="${esc(a.title || a.label)}">${esc(a.label)}</button>`).join("");
  bar.addEventListener("mousedown", ev => ev.preventDefault());   // die Auswahl bleibt beim Klick auf die Leiste erhalten
  bar.addEventListener("click", ev => { const b = ev.target.closest && ev.target.closest("[data-sel]"); if (!b) return; const a = MARK_ACTIONS.find(x => x.id === b.dataset.sel), sel = markSelection(ed); if (a && sel.text.trim()) a.run(ed, sel); });
  cm.getWrapperElement().parentNode.before(bar); MARK_UI.bar = bar;
  const on = () => markBarUpdate(ed); cm.on("cursorActivity", on);
  const hooks = MARK_ON.map(f => { try { return f(ed); } catch (e) { return null; } }).filter(f => typeof f === "function");
  // Marker im Text hervorheben (nur Darstellung, der Text bleibt unverändert)
  const MRE = /\[(?:PLATZHALTER-ANEKDOTE|QUELLE PRÜFEN|MEDIZIN PRÜFEN|RECHT PRÜFEN|KONTINUITÄT PRÜFEN)(?::[^\]]*)?\]/;
  const overlay = {token(stream){ if (stream.match(MRE)) return "gw-marker"; while (stream.next() != null && !stream.match(MRE, false)){} return null; }};
  cm.addOverlay(overlay); on();
  return () => { hooks.forEach(f => f()); cm.off("cursorActivity", on); cm.removeOverlay(overlay); bar.remove(); markClosePanel(false); if (MARK_UI.bar === bar) MARK_UI.bar = null; };
}
