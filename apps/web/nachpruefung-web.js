/* ---------- Gebündelte Nachprüfungsgruppen (#1035, Stufe 2) ----------
   Nach einer Änderung sind oft mehrere Prüfarten betroffen: der Text ist seit der Prüfung geändert, ein Befund blieb offen, eine Prüfung ist nicht bestanden.
   Statt jede Prüfart einzeln anzustoßen, zeigt die Kapitelansicht eine **Nachprüfung als Gruppe**: ein Lesedurchgang, je Prüfart ein Eintrag. Zusammen gehört,
   was in einem Durchgang gelesen werden kann (Sprache, Schlusskorrektur, Qualität, Buchgedächtnis). Struktur und Analysen brauchen einen eigenen Arbeitsgang;
   sie stehen daneben als „eigene Prüfung“ und werden nicht mitgezählt.

   Grundlage sind allein die Fingerabdrücke im Prüfprotokoll (`stateOf`, wie `scripts/checks.py`): geändert oder nicht bestanden. Ohne Prüfeintrag gibt es keine
   Nachprüfung (dann fehlt die erste Prüfung), ohne Fingerabdruck keine Behauptung („Stand unbekannt“ zählt nicht als fällig). Die Gruppe trägt selbst nichts ein:
   „Für den Chat merken“ füllt nur die Merkliste vor, und der Eintrag im Prüfprotokoll entsteht erst nach dem Lesen (`checks.py record`). Kein erfundener Befund,
   keine automatische Erledigung ohne Klick. Der Ablauf samt Testkapitel steht in `docs/QUALITAETSSICHERUNG.md`. */
const NP_ZUSAMMEN = ["language", "proofreading", "quality_correction", "story_memory"];
const npArtName = kind => {
  const k = String(kind || "");
  if (k.startsWith("analysis:")){ const a = k.slice(9); return "Analyse " + ((typeof ANA !== "undefined" && ANA[a]) || a); }
  return (typeof KIND_LONG !== "undefined" && KIND_LONG[k]) || (typeof label === "function" ? label(k)[0] : k);
};
const npList = names => {
  const n = (names || []).filter(Boolean);
  return n.length < 2 ? (n[0] || "") : n.slice(0, -1).join(", ") + " und " + n[n.length - 1];
};
const npSecs = (ids, labels) => (ids || []).map(id => (labels && labels[id]) || id).join(", ");
const npName = a => (a && (a.name || npArtName(a.kind))) || "";
/* Je Prüfart den neuesten Eintrag für diese Einheit (wie `tagsFor`), dazu die Abschnitte, deren Text sich seither geändert hat. */
function npArten(ids){
  const unit = new Set(ids || []), latest = {};
  ((typeof S !== "undefined" && S.checks) || []).forEach((e, i) => {
    if (!e || !e.kind) return;
    const hit = resolve(e.scope || []).filter(x => unit.has(x));
    if (!hit.length) return;
    const r = rankOf(e, i);
    if (!latest[e.kind] || r >= latest[e.kind][0]) latest[e.kind] = [r, e, hit];
  });
  return Object.keys(latest).sort((a, b) => kindOrder(a) - kindOrder(b) || a.localeCompare(b)).map(k => {
    const e = latest[k][1], hit = latest[k][2];
    return {kind:k, name:npArtName(k), result:e.result, state:stateOf(e, hit), sections:hit.filter(sid => stateOf(e, [sid]) === "changed")};
  });
}
/* Fällig ist, was „seit Prüfung geändert“ oder „nicht bestanden“ ist. Hat sich Text geändert, kommen die beiden Nachprüfungen dazu, die die
   Lektoratsanleitung nach einer Korrektur vorsieht (Schlusskorrektur und Qualität, `docs/LEKTORAT.md`, Schritt 6) – ein Durchgang statt drei.
   Fehlt eine davon oder ist sie überholt, gilt sie als fällig; ist sie schon aktuell, wird sie nicht wiederholt.
   null, wenn nichts fällig ist oder es noch keine Prüfung gibt. */
function npGruppe(arten){
  const alle = (arten || []).filter(a => a && a.kind), stand = new Map(alle.map(a => [a.kind, a]));
  const faellig = alle.filter(a => a.state === "changed" || a.result === "failed");
  if (!faellig.length) return null;
  const abschnitte = [...new Set(faellig.reduce((all, a) => all.concat(a.sections || []), []))].sort();
  const geaendert = faellig.some(a => a.state === "changed"), byKind = new Map();
  for (const a of faellig) if (NP_ZUSAMMEN.includes(a.kind)) byKind.set(a.kind, a);
  if (geaendert) for (const k of ["proofreading", "quality_correction"]){
    const alt = stand.get(k);
    if (!byKind.has(k) && (!alt || alt.state !== "current")) byKind.set(k, {kind:k, name:npArtName(k), result:"passed", state:"changed", sections:abschnitte, ergaenzt:true});
  }
  return {arten:[...byKind.values()].sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind)), eigen:faellig.filter(a => !NP_ZUSAMMEN.includes(a.kind)), abschnitte};
}
function npGrundText(list){
  const geaendert = (list || []).filter(a => a.result !== "failed").map(npName), offen = (list || []).filter(a => a.result === "failed").map(npName), out = [];
  if (geaendert.length) out.push("Text seit der Prüfung geändert: " + npList(geaendert));
  if (offen.length) out.push("nicht bestanden: " + npList(offen));
  return out.join("; ");
}
const npGrundKurz = list => {
  const geaendert = (list || []).some(a => a.result !== "failed"), offen = (list || []).some(a => a.result === "failed");
  return geaendert && offen ? "Text seit der Prüfung geändert, nicht bestanden" : offen ? "nicht bestanden" : "Text seit der Prüfung geändert";
};
/* Ein Satz für die Anzeige: was in einem Durchgang zusammen geprüft wird, warum, und was einen eigenen Schritt braucht. */
function npText(g, opt){
  if (!g) return "";
  const o = opt || {}, teile = [];
  if (g.arten.length) teile.push("Nachprüfung als Gruppe: " + npList(g.arten.map(npName)) + " in einem Durchgang"
    + (g.abschnitte.length ? " für " + (g.abschnitte.length === 1 ? "Abschnitt " : "Abschnitte ") + npSecs(g.abschnitte, o.labels) : "")
    + " (" + npGrundKurz(g.arten) + ").");
  if (g.eigen.length) teile.push("Eigene Prüfung nötig: " + npList(g.eigen.map(npName)) + " (" + npGrundKurz(g.eigen) + ").");
  return teile.join(" ");
}
/* Handliste für die Merkliste (eine Zeile): der Durchgang mit den Kennungen, der Grund und der Hinweis, dass nichts automatisch eingetragen wird. */
function npMerkText(g, opt){
  if (!g) return "";
  const o = opt || {}, teile = [];
  const arten = g.arten.map(a => npName(a) + " (" + a.kind + ")");
  const secs = g.abschnitte.length ? " für " + (g.abschnitte.length === 1 ? "Abschnitt " : "Abschnitte ") + npSecs(g.abschnitte, o.labels) : "";
  teile.push((o.chapter ? o.chapter + ": " : "") + "Nachprüfung" + (g.arten.length ? " in einem Durchgang: " + npList(arten) + secs : "") + ".");
  const grund = npGrundText(g.arten.concat(g.eigen)); if (grund) teile.push("Grund: " + grund + ".");
  if (g.eigen.length) teile.push("Eigene Prüfung: " + npList(g.eigen.map(a => npName(a) + " (" + a.kind + ")")) + ".");
  teile.push("Einträge erst nach dem Lesen im Prüfprotokoll (checks.py record); nichts wird automatisch eingetragen.");
  return teile.join(" ");
}
/* Der Klick merkt die Gruppe nur vor. Eingetragen wird nichts. */
function npMerken(g, opt){
  if (!g || typeof memOpen !== "function") return false;
  memOpen({text:npMerkText(g, opt), scope:"chapter"});
  return true;
}
/* Abschnittsnummern aus den Bereichen der Prüfkarte („Abschnitt 3.2“), sonst bleibt die Kennung stehen. */
function npLabels(){
  const out = {};
  try { (typeof chkScopes === "function" ? chkScopes() : []).forEach(s => { const x = /^Abschnitt (\S+)$/.exec(s.label || ""); if (x) out[s.id] = x[1]; }); } catch (e) {}
  return out;
}
function npKapitelIndex(box){
  const id = box && box.dataset ? box.dataset.chapterId : "";
  if (id && typeof chapters === "function"){ const i = chapters().findIndex(c => c.id === id); if (i >= 0) return i; }
  return typeof S !== "undefined" && S.chap != null ? S.chap : -1;
}
function npPanel(g, opt){
  const el = document.createElement("section");
  el.id = "gw-np"; el.className = "gw-np"; el.setAttribute("aria-label", "Fällige Nachprüfung");
  el.innerHTML = `<div class="gw-np-head"><b>Fällige Nachprüfung</b> <span class="dim">als Gruppe, ein Durchgang</span></div>`
    + `<p class="gw-np-t">${esc(npText(g, opt))}</p>`
    + `<p class="dim gw-np-h">Eingetragen wird erst nach dem Lesen im Prüfprotokoll; nichts wird automatisch erledigt.</p>`
    + `<div class="gw-np-a"><button type="button" class="btn" data-np="merken">Für den Chat merken</button></div>`;
  el.addEventListener("click", ev => { const b = ev.target.closest && ev.target.closest("[data-np]"); if (b) npMerken(g, opt); });
  return el;
}
function npMount(root){
  const box = root && root.querySelector ? root.querySelector("#gw-kapitel") : null;
  if (!box || box.querySelector("#gw-np")) return;
  const ci = npKapitelIndex(box), c = ci >= 0 && typeof chapters === "function" ? chapters()[ci] : null;
  if (!c) return;
  const g = npGruppe(npArten((c.sections || []).map(s => s.id)));
  if (!g) return;
  const el = npPanel(g, {labels:npLabels(), chapter:"Kapitel " + (ci + 1) + " „" + (c.title || "") + "“"});
  const holder = box.querySelector("#gw-chk-chapter");
  if (holder && holder.parentNode) holder.parentNode.insertBefore(el, holder); else box.insertBefore(el, box.firstChild);
}
{ const previous = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
  if (previous) previous(name, root);
  if (name === "kapitelansicht") setTimeout(() => { if (root && root.isConnected) npMount(root); }, 0);
}; }
