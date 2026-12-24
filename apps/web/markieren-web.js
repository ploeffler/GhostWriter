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
/* ----- KI-Aufträge an der Markierung (#1051, Q239) -----
   Recherche und Prüfen gehen in die Hintergrund-Warteschlange; kurzes Umformulieren läuft sofort, wenn ein Modell
   erreichbar ist (S.sample). Das Ergebnis erscheint als Vorschlag alt/neu; übernommen wird nur nach Klick, je Stelle. */
const MARK_KI = {
  research:{label:"KI: Recherche", go:"Recherche starten", placeholder:"z. B. Jahr und Ort prüfen"},
  rewrite:{label:"KI: Umformulieren", go:"Vorschlag holen", placeholder:"z. B. kürzer, aktiver, ohne Floskel"},
  check:{label:"KI: Prüfen", go:"Prüfung starten", placeholder:"z. B. Fakten, Kontinuität, Sprache"},
  chat:{label:"Chat-Vorschlag", go:"", placeholder:""}
};
/* ---------- Der Weg eines KI-Auftrags an der Markierung (#1872) ----------
   Ein Auftrag läuft dort, wo er antworten kann: zuerst OpenHands (liest das Repository selbst), sonst die
   eingeschaltete Verbindung in ihrer Reihenfolge, zuletzt das Modell im Browser. „Recherche“ braucht eine
   Websuche; ein direkter Modellaufruf hat keine. Ohne sie nennt die Ansicht den Grund und bietet den Weg über
   die Action des Buchs an. Geschrieben wird auf keinem Weg etwas: das Ergebnis ist ein Vorschlag und kommt erst
   nach Klick ins Buch. Schreibfreigabe, abgeschlossene Abschnitte und die Zustimmung der Bibliothek prüfen
   `markKiSection` und der gemeinsame Anschluss (`GW_PORTS.ai`) vor jedem Lauf. */
const MARK_KI_ARTEN = typeof FRM_ARTEN !== "undefined" ? FRM_ARTEN : [];
function markKiWeg(){
  try { if (typeof gwAntwortWeg === "function"){ const w = String(gwAntwortWeg() || ""); if (w === "openhands" || w === "direkt") return w; } } catch (e) {}
  try { if (typeof mdlGenerate === "function" && typeof MDL === "object" && MDL && MDL.pipe) return "browser"; } catch (e) {}
  return "keiner";
}
function markKiRechercheWeg(){ return markKiWeg() === "openhands" ? "openhands" : "keiner"; }
function markKiGrund(){
  let grund = "";
  try { if (typeof gwAntwortGrund === "function") grund = String(gwAntwortGrund() || ""); } catch (e) {}
  return (grund || "Kein KI-Dienst eingerichtet.") + " Ein geladenes Modell im Browser (Einstellungen › Modell) gilt ebenfalls.";
}
function markKiLaeuftText(weg){
  return weg === "openhands" ? "OpenHands arbeitet am Auftrag …" : weg === "browser" ? "Das Modell formuliert …" : "Der Dienst antwortet …";
}
/* Die Rolle beim Dienst: Recherche und Prüfung haben einen eigenen Systemtext, Umformulieren bleibt beim
   allgemeinen; die Anweisung selbst steht im Auftrag und gilt in jedem Fall. */
const MARK_KI_ROLLE = {research:"recherche", check:"analyse", rewrite:"chat"};
/* Ein Auftrag, ein Ergebnis: `opts.art` wählt die Rolle, `opts.system` den Systemtext, `opts.maxTokens` die Länge. */
async function markKiZug(prompt, opts){
  opts = opts || {}; const weg = markKiWeg();
  if (weg === "keiner") throw {code:"ai_setup", setup:true, einstellungen:"ki", message:markKiGrund()};
  if (weg === "browser"){
    const out = await mdlGenerate([{role:"user", content:String(prompt || "")}], null, opts.maxTokens || 700, {});
    return {text:String(out || ""), weg};
  }
  const art = MARK_KI_ROLLE[String(opts.art || "")] || "chat";
  const r = await gwAntwortZug(String(prompt || ""), {art, system:opts.system});
  return {text:String((r && r.text) || ""), weg, cost:(r && r.stand && r.stand.cost) || null, offen:!!(r && r.offen)};
}

async function markKiSection(kind){
  if (!S.sec) return {ok:false, msg:"Bitte zuerst einen Abschnitt öffnen."};
  const x = allSecs().find(v => v.s.id === S.sec.id); if (!x) return {ok:false, msg:"Abschnitt nicht gefunden."};
  try {
    const f = await getFile(x.s.path, S.readRef, true), h = front(f.text), ap = h.approvals || {};
    if (ap.section) return {ok:false, msg:"Der Abschnitt ist abgeschlossen. Zum Bearbeiten zuerst wieder öffnen."};
    if (kind === "rewrite" || kind === "chat"){
      const waived = (((S.cfg || {}).workflow || {}).require_section_writing_approval === false);
      if (!(ap.writing || waived)) return {ok:false, msg:"KI-Änderungen sind für diesen Abschnitt nicht erlaubt. Erlaube zuerst das Schreiben."};
    }
    return {ok:true};
  } catch (e) { return {ok:false, msg:"Rechte nicht prüfbar: " + ((e && e.message) || e)}; }
}
/* Das Formular eines KI-Auftrags: Anweisung, bei „Umformulieren“ die vier Arten der Formulierungshilfe und,
   wenn „Recherche“ keinen Dienst mit Websuche hat, der Weg über GitHub als eigener Knopf. */
function markKiPanelHtml(kind, info, a, ohneRecherche, grund){
  const quote = String((a && a.quote) || "");
  const arten = kind === "rewrite" && MARK_KI_ARTEN.length
    ? `<label class="gw-bs-row" for="gw-ki-art"><span>Art</span><select class="in" id="gw-ki-art">${MARK_KI_ARTEN.map(x => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join("")}</select></label>`
    : "";
  return `<div class="gw-bs-head"><b>${esc(info.label)}</b> <button type="button" class="link" data-ki="close">Schließen</button></div>`
    + `<p class="dim gw-mkp-q">Markiert: „${esc(quote.length > 160 ? quote.slice(0, 160) + " …" : quote)}“</p>`
    + arten
    + `<label class="gw-bs-row" for="gw-ki-instr"><span>Anweisung <span class="dim">(freiwillig)</span></span><input class="in" id="gw-ki-instr" maxlength="300" autocomplete="off" placeholder="${esc(info.placeholder)}"></label>`
    + `<div class="gw-bs-check" role="status" aria-live="polite">${esc(grund || "")}</div>`
    + `<div class="gw-bs-actions">`
    + `<button type="button" class="btn pri" data-ki="go"${ohneRecherche ? " hidden" : ""}>${esc(info.go)}</button>`
    + (kind === "research" ? `<button type="button" class="btn" data-ki="queue"${ohneRecherche ? "" : " hidden"}>Über GitHub einreihen</button>` : "")
    + `<button type="button" class="btn" data-ki="close">Abbrechen</button></div>`;
}
async function markOpenKi(ed, sel, kind){
  if (typeof bsClose === "function") bsClose();
  markClosePanel(false);
  const cm = ed.codemirror, info = MARK_KI[kind];
  const a = anchorOf(sel.value, sel.from, sel.to, typeof sha16 === "function" ? await sha16(sel.value) : null); if (!a) return;
  /* „Recherche“ ohne Dienst mit Websuche: der Grund steht sofort da, der Weg über GitHub ist ein eigener Klick. */
  const ohneRecherche = kind === "research" && markKiRechercheWeg() === "keiner";
  const grund = ohneRecherche ? "Kein Dienst mit Websuche eingeschaltet. " + markKiGrund() : "";
  const p = document.createElement("section"); p.className = "gw-bs gw-mkp"; p.setAttribute("aria-label", info.label);
  p.innerHTML = markKiPanelHtml(kind, info, a, ohneRecherche, grund);
  cm.getWrapperElement().parentNode.before(p); MARK_UI.panel = p; MARK_UI.ed = ed; MARK_UI.sel = a;
  const instr = p.querySelector("#gw-ki-instr"), go = p.querySelector('[data-ki="go"]'), art = p.querySelector("#gw-ki-art");
  const status = t => { const el = p.querySelector(".gw-bs-check"); if (el) el.textContent = t; };
  /* Der Auftrag: eigene Anweisung, sonst die Art der Formulierungshilfe (Vorschlag 5 des Issues: ein Weg). */
  const auftrag = () => {
    const eigen = String(instr.value || "").trim();
    let hinweis = "";
    if (art && typeof frmArt === "function"){ try { hinweis = frmArt(art.value).hinweis; } catch (e) {} }
    return kiTextPrompt(kind, a, eigen || hinweis);
  };
  const check = async () => {
    const name = p.dataset.name; if (!name) return;
    status("Wird nachgesehen …");
    try {
      const r = await kiTextCheck(S.sec && S.sec.id, name);
      if (r.status === "done") return markKiProposal(ed, a, r.alt || a.quote, {neu:r.neu, befund:r.befund, cost:r.cost, job:name}, kind);
      status(r.status === "waiting_budget" ? "Der Auftrag wartet auf KI-Budget." : r.status === "open" ? "Der Auftrag läuft noch." : "Noch kein Ergebnis. Später noch einmal nachsehen.");
    } catch (e) { status("Nachsehen fehlgeschlagen: " + ((e && e.message) || e)); }
  };
  const queue = async () => {
    if (go) go.disabled = true; status("Der Auftrag wird eingereiht …");
    try {
      const q = await kiTextQueue(kind, a, String(instr.value || "").trim());
      p.dataset.name = q.name;
      p.innerHTML = `<div class="gw-bs-head"><b>${esc(info.label)}</b> <button type="button" class="link" data-ki="close">Schließen</button></div>`
        + `<p class="dim gw-mkp-q">Markiert: „${esc(a.quote.length > 160 ? a.quote.slice(0, 160) + " …" : a.quote)}“</p>`
        + `<div class="gw-bs-check" role="status" aria-live="polite">In der Warteschlange: ${esc(q.name)}. Das Ergebnis kommt ins Änderungspaket${q.pr ? ` <a href="${esc(q.pr.url)}" target="_blank" rel="noopener">#${esc(q.pr.number)}</a>` : ""}.${q.local ? " Nur auf diesem Gerät gespeichert, noch nicht hochgeladen." : ""}</div>`
        + `<div class="gw-bs-actions"><button type="button" class="btn" data-ki="check">Nachsehen</button> <button type="button" class="btn" data-ki="close">Schließen</button></div>`;
    } catch (e) { if (go) go.disabled = false; status((e && e.message) || "Der Auftrag ließ sich nicht einreihen."); }
  };
  const start = async () => {
    if (cm.getOption("readOnly")) return status("Der Text ist gesperrt.");
    const v = cm.getValue(), f = anchorFind(v, a, typeof sha16 === "function" ? await sha16(v) : null);
    if (f.status === "gone") return status("Die markierte Stelle ist nicht mehr vorhanden. Markiere sie neu.");
    if (f.status === "ambiguous") return status("Die markierte Stelle kommt mehrfach vor. Markiere sie neu.");
    if (f.status === "partial") return status("Der markierte Text wurde inzwischen geändert. Markiere die Stelle neu.");
    const ok = await markKiSection(kind); if (!ok.ok) return status(ok.msg);
    const weg = kind === "research" ? markKiRechercheWeg() : markKiWeg();
    if (weg === "keiner"){ status("Kein Dienst: " + markKiGrund()); if (kind === "research"){ if (go) go.hidden = true; const q = p.querySelector('[data-ki="queue"]'); if (q) q.hidden = false; } return; }
    if (go) go.disabled = true; status(markKiLaeuftText(weg));
    try {
      const r = await markKiZug(auftrag(), {art:kind, maxTokens:900});
      const text = String(r.text || ""), parsed = kiTextParse(text), neu = String(parsed.neu || "").trim();
      if (r.offen || (!text && !parsed.befund)){ if (go) go.disabled = false; return status("Der Lauf ist noch nicht zu Ende. Sieh später noch einmal nach."); }
      if (!neu) return markKiProposal(ed, a, a.quote, {neu:"", befund:parsed.befund || kiTextPlain(text), cost:r.cost}, kind);
      return markKiProposal(ed, a, a.quote, {neu, befund:parsed.befund, cost:r.cost}, kind);
    } catch (e) { if (go) go.disabled = false; status((e && e.message) || "Der Auftrag ließ sich nicht ausführen."); }
  };
  p.addEventListener("click", async ev => {
    const b = ev.target.closest && ev.target.closest("[data-ki]"); if (!b) return;
    if (b.dataset.ki === "close") return markClosePanel(true);
    if (b.dataset.ki === "go") return start();
    if (b.dataset.ki === "queue") return queue();
    if (b.dataset.ki === "check") return check();
  });
  p.addEventListener("keydown", ev => { if (ev.key === "Escape"){ ev.stopPropagation(); markClosePanel(true); } });
  instr.focus();
}
function markKiApplyRange(text, anchor, neu, baseNow){
  const f = anchorFind(text, anchor, baseNow);
  if (f.status !== "exact" && f.status !== "moved") return {ok:false, status:f.status};
  return {ok:true, from:f.from, to:f.to, text:text.slice(0, f.from) + neu + text.slice(f.to)};
}
function markKiProposal(ed, anchor, oldText, data, kind){
  const cm = ed.codemirror, info = MARK_KI[kind] || {label:"Vorschlag"}, neu = String(data.neu || "").trim(), old = String(oldText || "");
  markClosePanel(false);
  const p = document.createElement("section"); p.className = "gw-bs gw-mkp"; p.setAttribute("aria-label", info.label + " – Vorschlag");
  p.innerHTML = `<div class="gw-bs-head"><b>Vorschlag · ${esc(info.label)}</b> <button type="button" class="link" data-ki="close">Schließen</button></div>`
    + `<p class="dim gw-mkp-q">Markiert: „${esc(old.length > 160 ? old.slice(0, 160) + " …" : old)}“</p>`
    + `<div class="gw-bs-src"><b>Alt</b>\n${esc(old)}</div>`
    + `<div class="gw-bs-src"><b>Neu</b>\n${esc(neu || "(keine Änderung vorgeschlagen)")}</div>`
    + (data.befund ? `<div class="gw-bs-src"><b>Befund</b>\n${esc(data.befund)}</div>` : "")
    + (data.cost != null && data.cost !== "" ? `<p class="dim" style="margin:6px 0">Kosten laut Lauf: ${esc(String(data.cost).replace(".", ","))}</p>` : "")
    + `<div class="gw-bs-check" data-ki-msg role="status" aria-live="polite"></div>`
    + `<div class="gw-bs-actions">${neu ? '<button type="button" class="btn pri" data-ki="apply">Übernehmen</button> ' : ""}<button type="button" class="btn" data-ki="close">Verwerfen</button></div>`;
  cm.getWrapperElement().parentNode.before(p); MARK_UI.panel = p; MARK_UI.ed = ed; MARK_UI.sel = anchor;
  const msg = p.querySelector("[data-ki-msg]");
  p.addEventListener("click", async ev => {
    const b = ev.target.closest && ev.target.closest("[data-ki]"); if (!b) return;
    if (b.dataset.ki === "close") return markClosePanel(true);
    if (b.dataset.ki !== "apply") return;
    const ok = await markKiSection(kind); if (!ok.ok){ if (msg) msg.textContent = ok.msg; return; }
    const v = cm.getValue(), r = markKiApplyRange(v, anchor, neu, typeof sha16 === "function" ? await sha16(v) : null);
    if (!r.ok){ if (msg) msg.textContent = r.status === "gone" ? "Die Stelle ist nicht mehr vorhanden. Nichts übernommen." : "Die Stelle ist nicht mehr eindeutig. Nichts übernommen; markiere sie neu."; return; }
    cm.replaceRange(neu, cm.posFromIndex(r.from), cm.posFromIndex(r.to)); markClosePanel(true);
    if (data && data.job && typeof kiTextForget === "function" && S.sec) kiTextForget(S.sec.id, data.job);
    if (typeof markKiJobsDraw === "function") markKiJobsDraw();
  });
  p.addEventListener("keydown", ev => { if (ev.key === "Escape"){ ev.stopPropagation(); markClosePanel(true); } });
  const apply = p.querySelector('[data-ki="apply"]'); if (apply) apply.focus();
}
for (const kind of ["research", "rewrite", "check"]) MARK_ACTIONS.push({id:"ki-" + kind, label:MARK_KI[kind].label, title:MARK_KI[kind].label + " an der markierten Stelle", run:(ed, sel) => markOpenKi(ed, sel, kind)});
function markBarUpdate(ed){
  const bar = MARK_UI.bar; if (!bar) return;
  const cm = ed.codemirror, sel = markSelection(ed), show = !!sel.text.trim() && !cm.getOption("readOnly");
  bar.hidden = !show; if (!show) return;
  bar.querySelector(".gw-selbar-q").textContent = "Markiert: „" + (markSpace(sel.text).trim().length > 40 ? markSpace(sel.text).trim().slice(0, 40) + " …" : markSpace(sel.text).trim()) + "“";
}
/* ---------- Aufträge an dieser Stelle bleiben sichtbar (#1872) ----------
   Ein eingereihter Auftrag wird im Browser gemerkt und beim Öffnen des Abschnitts wieder gezeigt: offen, fertig
   oder weg. „Nachsehen“ holt den Vorschlag an die gemerkte Fundstelle; eingesetzt wird er erst nach Klick. */
const MARK_JOBS = {el:null, ed:null, msg:""};
function markKiJobsHtml(list){
  const li = list.map(j => {
    const art = (MARK_KI[j.kind] || {}).label || "KI-Auftrag";
    const quote = j.anchor && j.anchor.quote ? markSpace(j.anchor.quote).trim() : "";
    const kurz = quote.length > 80 ? quote.slice(0, 80) + " …" : quote;
    return `<li data-name="${esc(j.name)}"><span class="dim">${esc(art)}</span> „${esc(kurz)}“ <button type="button" class="btn" data-mkjob="check" data-name="${esc(j.name)}">Nachsehen</button> <button type="button" class="link" data-mkjob="forget" data-name="${esc(j.name)}">Entfernen</button></li>`;
  }).join("");
  return `<div class="row" style="gap:8px"><b>Aufträge an Stellen in diesem Abschnitt</b></div>`
    + `<p class="dim" style="margin:6px 0">Sie bleiben hier, auch nach Schließen und Neuladen. Eingesetzt wird nur nach Klick.</p>`
    + `<ul style="margin:6px 0;padding-left:18px">${li}</ul>`
    + `<div class="gw-bs-check" role="status" aria-live="polite">${esc(MARK_JOBS.msg || "")}</div>`;
}
function markKiJobsMount(ed){
  const sec = S.sec; if (!sec || typeof kiTextJobsOf !== "function") return null;
  const list = kiTextJobsOf(sec.id);
  if (!list.length){ if (MARK_JOBS.el){ MARK_JOBS.el.remove(); MARK_JOBS.el = null; } return null; }
  const cm = ed && ed.codemirror, wrap = cm && typeof cm.getWrapperElement === "function" ? cm.getWrapperElement() : null;
  if (!wrap || !wrap.parentNode) return null;
  if (!MARK_JOBS.el || MARK_JOBS.el.parentNode !== wrap.parentNode){
    const el = document.createElement("section");
    el.className = "card gw-mkjobs"; el.setAttribute("aria-label", "Aufträge an Stellen in diesem Abschnitt");
    el.addEventListener("click", markKiJobsKlick);
    wrap.parentNode.insertBefore(el, wrap.nextSibling);
    MARK_JOBS.el = el;
  }
  MARK_JOBS.ed = ed; MARK_JOBS.el.innerHTML = markKiJobsHtml(list);
  return MARK_JOBS.el;
}
function markKiJobsDraw(){ return MARK_JOBS.ed ? markKiJobsMount(MARK_JOBS.ed) : null; }
async function markKiJobsKlick(ev){
  const b = ev.target.closest && ev.target.closest("[data-mkjob]"); if (!b) return;
  if (ev.preventDefault) ev.preventDefault();
  const sec = S.sec, ed = MARK_JOBS.ed, name = String(b.dataset.name || "");
  if (!sec || !ed || !name) return;
  if (b.dataset.mkjob === "forget"){ kiTextForget(sec.id, name); MARK_JOBS.msg = "Entfernt: " + name + "."; return markKiJobsDraw(); }
  const rec = kiTextJobsOf(sec.id).find(j => j.name === name); if (!rec) return;
  MARK_JOBS.msg = "Wird nachgesehen …"; markKiJobsDraw();
  try {
    const r = await kiTextCheck(sec.id, name);
    if (r.status === "done"){
      MARK_JOBS.msg = ""; markKiJobsDraw();
      const a = rec.anchor || {quote:"", before:"", after:"", paragraph:1};
      return markKiProposal(ed, a, a.quote || "", {neu:r.neu, befund:r.befund, cost:r.cost, job:name}, rec.kind);
    }
    MARK_JOBS.msg = r.status === "open" || r.status === "waiting_budget" ? "Der Auftrag läuft noch."
      : r.status === "failed" ? "Der Lauf ist fehlgeschlagen." : "Kein Ergebnis gefunden. Der Auftrag bleibt bis „Entfernen“ stehen.";
    markKiJobsDraw();
  } catch (e) { MARK_JOBS.msg = "Nachsehen fehlgeschlagen: " + ((e && e.message) || e); markKiJobsDraw(); }
}
MARK_ON.push(ed => {
  markKiJobsMount(ed);
  return () => { if (MARK_JOBS.el && MARK_JOBS.el.parentNode) MARK_JOBS.el.remove(); MARK_JOBS.el = null; MARK_JOBS.ed = null; MARK_JOBS.msg = ""; };
});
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
