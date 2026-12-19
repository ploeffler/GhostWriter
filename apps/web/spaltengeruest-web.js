/* Spaltengerüst (#1488, Q363): Raster, Trenngriffe, Einklappen und „Seitenspalten ausblenden“.
   Ausgelagert aus abschnitt-breit-web.js, damit Kapitel- und Figurenseite dieselbe Mechanik nutzen. */
/* ----- Spalten einklappen und ziehen (#1050): Breiten und Zustand pro Gerät in localStorage (store), Grenzen wie im Issue ----- */
const WIDE_COLS = {list:{key:"gw.wide.list", def:250, min:160, max:360, cls:"--gw-list"}, side:{key:"gw.wide.side", def:360, min:260, max:520, cls:"--gw-side"}};
/* #1497: Seitenleisten-Symbol statt Pfeil, in Buch- und Abschnittsansicht gleich. Der Pfeil las sich wie
   „weitere Reiter“; das Symbol zeichnet das CSS (.gw-fold in abschnitt.css) und füllt die Leiste je nach Zustand. */
function foldSet(button, off){
  if (!button) return;
  const l = off ? "Reiterspalte ausklappen" : "Reiterspalte einklappen";
  button.title = l; button.setAttribute("aria-label", l); button.setAttribute("aria-expanded", String(!off));
}
function foldButton(onclick){
  const b = document.createElement("button"); b.type = "button"; b.className = "gw-fold";
  b.addEventListener("click", onclick);
  return b;
}
/* Eigene Zeile über den Reitern: ganz rechts im Eck und außerhalb der Reiterreihe, die waagerecht scrollt (#1497). */
function foldRow(button){
  const r = document.createElement("div"); r.className = "gw-fold-row"; r.appendChild(button);
  return r;
}
const wideClamp = (c, v) => Math.min(c.max, Math.max(c.min, Math.round(Number(v) || c.def)));
function wideSet(wrap, kind, v, save){
  const c = WIDE_COLS[kind], n = wideClamp(c, v); wrap.style.setProperty(c.cls, n + "px"); if (save) store.set(c.key, n === c.def ? "" : String(n));
  const sep = wrap.querySelector(`.gw-sep[data-sep="${kind}"]`); if (sep) sep.setAttribute("aria-valuenow", String(n)); return n;
}
function wideFold(wrap, off){
  wrap.classList.toggle("gw-side-off", off); store.set("gw.wide.sideoff", off ? "1" : "");
  const b = wrap.querySelector("[data-wfold]"); foldSet(b, off);
  const sep = wrap.querySelector('.gw-sep[data-sep="side"]'); if (sep) sep.hidden = off;
  const home = b && b._gwFoldHome, main = wrap.querySelector(":scope > .gw-side-main, :scope > .gw-lockable > .gw-col-main") || wrap.querySelector(":scope > .gw-lockable");
  if (b && home && main){ if (off && b.parentElement !== main) main.insertBefore(b, main.firstChild); else if (!off && b.parentElement !== home) home.appendChild(b); }
}
/* Äußerer Abstand des Buchinhalts (#1383): je Gerät in den Einstellungen gewählt, mindestens 15 px.
   Gesetzt wird er dort an der Wurzel (--gw-margin); hier wird er nur gelesen, um die Spaltenbreiten zu prüfen. */
const WIDE_MARGIN_KEY = "gw.margin", WIDE_MARGIN_OLD = "gw.wide.margin", WIDE_MARGIN_MIN = 15, WIDE_MARGIN_MAX = 240, WIDE_MARGIN_DEF = 24;
function wideMargin(){
  const raw = store.get(WIDE_MARGIN_KEY), old = raw == null || raw === "" ? store.get(WIDE_MARGIN_OLD) : raw;
  if (old == null || old === "") return WIDE_MARGIN_DEF;
  const v = Math.round(Number(old));
  return Number.isFinite(v) ? Math.min(WIDE_MARGIN_MAX, Math.max(WIDE_MARGIN_MIN, v)) : WIDE_MARGIN_DEF;
}
/* Gespeicherte Spaltenbreiten fallen auf die Vorgaben zurück, wenn der Text zu schmal würde (#1306).
   Abgezogen werden zwei Griffe (je 10 px) und zwei Spaltenabstände (je 12 px). */
const WIDE_TEXT_MIN = 560;
function wideFit(width, list, side){ return (Number(width) || 0) - list - side - 44 >= WIDE_TEXT_MIN; }
function wideRestore(wrap){
  const list = Number(store.get(WIDE_COLS.list.key)) || WIDE_COLS.list.def, side = Number(store.get(WIDE_COLS.side.key)) || WIDE_COLS.side.def;
  const box = wrap.getBoundingClientRect ? wrap.getBoundingClientRect() : null, width = box && box.width ? box.width - 2 * wideMargin() : 0;
  const fit = !width || wideFit(width, list, side);
  for (const k of Object.keys(WIDE_COLS)) wideSet(wrap, k, fit ? (store.get(WIDE_COLS[k].key) || WIDE_COLS[k].def) : WIDE_COLS[k].def, !fit);
  wideFold(wrap, store.get("gw.wide.sideoff") === "1");
}
/* Einmaliger Hinweis auf das Ziehen der Spalten (#1306). */
function wideDragHint(){
  if (store.get("gw.wide.hint") === "1") return null;
  store.set("gw.wide.hint", "1");
  const p = document.createElement("p"); p.className = "gw-drag-hint dim"; p.textContent = "Spalten lassen sich ziehen."; return p;
}
function wideSep(wrap, kind, label){
  const c = WIDE_COLS[kind], el = document.createElement("div"); el.className = "gw-sep"; el.dataset.sep = kind; el.tabIndex = 0;
  el.setAttribute("role", "separator"); el.setAttribute("aria-orientation", "vertical"); el.setAttribute("aria-label", label + " (Pfeiltasten ändern, Doppelklick setzt zurück)");
  el.setAttribute("aria-valuemin", String(c.min)); el.setAttribute("aria-valuemax", String(c.max)); el.setAttribute("aria-valuenow", String(c.def));
  const cur = () => Number(el.getAttribute("aria-valuenow")) || c.def;
  el.addEventListener("keydown", ev => {
    const step = ev.shiftKey ? 48 : 16, dir = kind === "list" ? 1 : -1;   // rechts = Liste breiter, Reiter schmaler
    const d = ev.key === "ArrowRight" ? step * dir : ev.key === "ArrowLeft" ? -step * dir : ev.key === "Home" ? null : ev.key === "End" ? null : undefined; if (d === undefined) return;
    ev.preventDefault(); wideSet(wrap, kind, d === null ? (ev.key === "Home" ? c.min : c.max) : cur() + d, true);
  });
  el.addEventListener("dblclick", () => wideSet(wrap, kind, c.def, true));
  el.addEventListener("pointerdown", ev => {
    if (ev.button) return; ev.preventDefault(); el.classList.add("drag"); try { el.setPointerCapture(ev.pointerId); } catch (e) {}
    const side = wrap.querySelector(":scope > .gw-side-right, :scope > .gw-lockable > .gw-col-side, :scope > .gw-side-main") || wrap.querySelector(":scope > .gw-lockable"), nav = wrap.querySelector(":scope > .gw-secnav, :scope > .gw-side-left");
    const move = e => { const w = kind === "list" ? e.clientX - (nav ? nav.getBoundingClientRect().left : 0) : (side ? side.getBoundingClientRect().right : 0) - e.clientX; wideSet(wrap, kind, w, false); };
    const up = () => { el.classList.remove("drag"); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); wideSet(wrap, kind, cur(), true); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  });
  return el;
}
/* Überschrift der linken Spalte (#1577): „Gliederung“ in Buch-, Kapitel- und Abschnittsansicht gleich.
   Sie steht oben in der Spalte und bleibt beim Scrollen der Spalte stehen (sticky, CSS .gw-side-head). */
function gwSideHead(left){
  if (!left) return null;
  const old = left.querySelector(".gw-side-head"); if (old) return old;
  const h = document.createElement("div"); h.className = "gw-side-h gw-side-head"; h.textContent = "Gliederung";
  left.insertBefore(h, left.firstChild); return h;
}
/* Kapitel- und Figurenseite (#1488): dieselben drei Spuren wie Buch und Abschnitt, nur mit eigenen Inhalten. */
function gwSideGrid(wrap, left, main, right, listLabel, sideLabel){
  wrap.classList.add("gw-side-grid");
  left.classList.add("gw-side-left"); main.classList.add("gw-side-main"); right.classList.add("gw-side-right");
  wrap.appendChild(left); wrap.appendChild(main); wrap.appendChild(right);
  const sepL = wideSep(wrap, "list", listLabel), sepS = wideSep(wrap, "side", sideLabel);
  wrap.insertBefore(sepL, main); wrap.insertBefore(sepS, right);
  return {left, main, right, sepL, sepS};
}
function gwSideFold(wrap, where){
  const b = foldButton(() => wideFold(wrap, !wrap.classList.contains("gw-side-off")));
  b.dataset.wfold = "1"; b.classList.add("gw-side-fold"); where.appendChild(b); b._gwFoldHome = where; return b;
}
