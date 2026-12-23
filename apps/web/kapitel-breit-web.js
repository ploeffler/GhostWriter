/* Kapitelansicht und Figurenseite ab 1400 px (#1488, Q363).
   Kapitel: Sitemap links, Kapitel in der Mitte, Reiter rechts. Figur: Orte links, Figur mit Gespräch
   in der Mitte, Chronologie der Figur rechts. Die Spaltenmechanik steht in spaltengeruest-web.js. */
const KAP_WIDE = {tab:"chars"};

function kapFigureIds(c){
  const ids = new Set();
  (c.sections || []).forEach(s => {
    try { const f = typeof cached === "function" ? cached(s.path) : null, h = f && f.text ? front(f.text) : null; (h && h.characters || []).forEach(id => ids.add(id)); } catch (e) {}
  });
  return ids;
}
function kapCharList(pane, c, tabs){
  pane.innerHTML = `<p class="dim">Figuren werden geladen …</p>`;
  const render = rows => {
    if (typeof pane.isConnected !== "undefined" && !pane.isConnected) return;
    const ids = kapFigureIds(c), list = rows.filter(r => ids.has(r.C_ID));
    if (!list.length){ pane.innerHTML = `<p class="dim">Keine Figuren in diesem Kapitel.</p>`; return; }
    pane.innerHTML = `<ul class="gw-bw-figs">${list.map(r => `<li><button type="button" class="gw-bw-fig" data-kfig="${esc(r.C_ID)}"><span class="gw-bw-fig-n">${esc(r.C_NAME)}</span><span class="gw-bw-fig-r">${esc(r.C_ROLE || "")}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></button></li>`).join("")}</ul>`;
    pane.querySelectorAll("[data-kfig]").forEach(b => b.addEventListener("click", () => window.sendPrompt(GW.message(`Figur „${b.querySelector(".gw-bw-fig-n").textContent}“ öffnen`, "view.character", {character_id:b.dataset.kfig}))));
    const t = tabs && tabs.querySelector('[data-ktab="chars"] .gw-tab-l'); if (t) t.textContent = `Figuren (${list.length})`;
  };
  if (typeof charListData === "function") charListData().then(d => render((d && d.CHARACTERS) || [])).catch(() => { pane.innerHTML = `<p class="dim">Figuren konnten nicht geladen werden.</p>`; });
  else render([]);
}
async function kapChronList(pane, c, tabs){
  pane.innerHTML = `<p class="dim">Chronologie wird gelesen …</p>`;
  try {
    const y = typeof tlYaml === "function" ? await tlYaml("story/chronology.yml") : null, pl = typeof tlYaml === "function" ? await tlYaml("story/places.yml") : null;
    if (typeof pane.isConnected !== "undefined" && !pane.isConnected) return;
    const names = new Map(((S.cfg && S.cfg.characters) || []).filter(x => x && x.id).map(x => [x.id, x.name || x.id]));
    const places = new Map((((pl && pl.places) || []).filter(x => x && x.id)).map(x => [x.id, x.name || x.id]));
    const rows = typeof wideChronRows === "function" ? wideChronRows((y && y.entries) || [], c.id, new Set(), names, places) : [];
    if (!rows.length){ pane.innerHTML = `<p class="dim">${y ? "Keine Einträge für dieses Kapitel." : "Noch keine Chronologie im Buch."}</p>`; return; }
    pane.innerHTML = `<ul class="gw-side-list">${rows.map(r => `<li><b>${esc(r.label)}</b> · ${esc(r.what)}${r.people || r.place ? ` <span class="dim">(${esc([r.people, r.place].filter(Boolean).join(" · "))})</span>` : ""}</li>`).join("")}</ul>`;
    const t = tabs && tabs.querySelector('[data-ktab="chron"] .gw-tab-l'); if (t) t.textContent = `Chronologie (${rows.length})`;
  } catch (e) { pane.innerHTML = `<p class="dim">Chronologie ist nicht lesbar.</p>`; }
}
function kapTabs(wrap, right, c){
  const tabs = document.createElement("div"); tabs.className = "gw-tabs"; tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", "Angaben zum Kapitel");
  const panes = {}, defs = [["chars", "Figuren", "masks-theater"], ["chron", "Chronologie", "timeline"]];
  defs.forEach(([id, label, icon]) => {
    const p = document.createElement("div"); p.className = "gw-pane"; p.dataset.kpane = id; p.id = "gw-kpane-" + id;
    p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", "gw-ktab-" + id); panes[id] = p;
    const t = document.createElement("button"); t.type = "button"; t.className = "gw-tab"; t.dataset.ktab = id; t.id = "gw-ktab-" + id;
    t.setAttribute("role", "tab"); t.setAttribute("aria-controls", p.id); t.title = label;
    t.innerHTML = `<i class="ti ti-${icon} gw-tab-i" aria-hidden="true"></i><span class="gw-tab-l"></span>`; t.lastChild.textContent = label;
    tabs.appendChild(t);
  });
  const on = id => {
    KAP_WIDE.tab = id;
    tabs.querySelectorAll("[data-ktab]").forEach(t => { const sel = t.dataset.ktab === id; t.setAttribute("aria-selected", String(sel)); t.tabIndex = sel ? 0 : -1; });
    Object.entries(panes).forEach(([k, p]) => p.classList.toggle("on", k === id));
    if (id === "chars" && !panes.chars.dataset.loaded){ panes.chars.dataset.loaded = "1"; kapCharList(panes.chars, c, tabs); }
    if (id === "chron" && !panes.chron.dataset.loaded){ panes.chron.dataset.loaded = "1"; kapChronList(panes.chron, c, tabs); }
  };
  tabs.addEventListener("click", ev => { const t = ev.target.closest && ev.target.closest("[data-ktab]"); if (t){ if (wrap.classList.contains("gw-side-off")) wideFold(wrap, false); on(t.dataset.ktab); } });
  tabs.addEventListener("keydown", ev => {
    const ids = defs.map(d => d[0]), at = ids.indexOf(KAP_WIDE.tab), k = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
    if (!k) return; ev.preventDefault(); on(ids[(at + k + ids.length) % ids.length]); const t = tabs.querySelector('[aria-selected="true"]'); if (t) t.focus();
  });
  right.appendChild(tabs); defs.forEach(([id]) => right.appendChild(panes[id]));
  const fold = gwSideFold(wrap, tabs); fold.dataset.kfold = "1";
  on(KAP_WIDE.tab);
}
function kapitelWideApply(root){
  const wrap = root && root.querySelector ? root.querySelector("#gw-kapitel") : null;
  if (!wrap || wrap.dataset.kapwide) return;
  if (typeof matchMedia === "function" && !matchMedia("(min-width:1400px)").matches) return;
  const ci = S.chap, c = ci != null && ci >= 0 ? chapters()[ci] : null; if (!c) return;
  const main = document.createElement("div"), left = document.createElement("div"), right = document.createElement("div");
  Array.from(wrap.children).forEach(el => main.appendChild(el));
  gwSideGrid(wrap, left, main, right, "Breite der Kapitelspalte", "Breite der Reiterspalte");
  bookSitemap(left, bookWideRows(), []); gwSideHead(left);   // #1577: Überschrift der linken Spalte
  kapTabs(wrap, right, c);
  wrap.classList.toggle("gw-texton", store.get("gw.wide.text") === "1");
  wideRestore(wrap);
  wrap.classList.add("gw-kap-wide"); wrap.dataset.kapwide = "on";
  const one = root.closest ? root.closest(".one") : null; if (one) one.classList.add("one-wide");
}
function figureWideApply(root){
  const wrap = root && root.querySelector ? root.querySelector("#gw-figur") : null;
  if (!wrap || wrap.dataset.figwide) return;
  if (typeof matchMedia === "function" && !matchMedia("(min-width:1400px)").matches) return;
  const main = document.createElement("div"), left = document.createElement("div"), right = document.createElement("div");
  Array.from(wrap.children).forEach(el => main.appendChild(el));
  gwSideGrid(wrap, left, main, right, "Breite der Ortsspalte", "Breite der Chronologiespalte");
  left.innerHTML = `<div class="gw-side-h">Orte</div><p class="dim">Orte werden gelesen …</p>`;
  right.innerHTML = `<div class="gw-side-h">Chronologie</div><p class="dim">Chronologie wird gelesen …</p>`;
  const fold = gwSideFold(wrap, right), placeFold = () => { if (!wrap.classList.contains("gw-side-off")) right.insertBefore(fold, right.firstChild); };
  placeFold();
  const id = String(wrap.dataset.id || "").trim();
  if (typeof tlYaml === "function") Promise.all([tlYaml("story/places.yml"), tlYaml("story/chronology.yml")]).then(([pl, y]) => {
    if (typeof left.isConnected !== "undefined" && !left.isConnected) return;
    const places = ((pl && pl.places) || []).filter(x => x && x.id);
    left.innerHTML = `<div class="gw-side-h">Orte</div>` + (places.length
      ? `<ul class="gw-side-list">${places.map(x => `<li><b>${esc(x.name || x.id)}</b>${x.description ? ` <span class="dim">${esc(x.description)}</span>` : ""}</li>`).join("")}</ul>`
      : `<p class="dim">Noch keine Orte im Buch.</p>`);
    const names = new Map(((S.cfg && S.cfg.characters) || []).filter(x => x && x.id).map(x => [x.id, x.name || x.id]));
    const pmap = new Map(places.map(x => [x.id, x.name || x.id]));
    const rows = id && typeof wideChronRows === "function" ? wideChronRows((y && y.entries) || [], "", new Set([id]), names, pmap) : [];
    right.innerHTML = `<div class="gw-side-h">Chronologie</div>` + (rows.length
      ? `<ul class="gw-side-list">${rows.map(r => `<li><b>${esc(r.label)}</b> · ${esc(r.what)}${r.people || r.place ? ` <span class="dim">(${esc([r.people, r.place].filter(Boolean).join(" · "))})</span>` : ""}</li>`).join("")}</ul>`
      : `<p class="dim">${y ? "Keine Chronologie-Einträge zu dieser Figur." : "Noch keine Chronologie im Buch."}</p>`);
    placeFold();
  }).catch(() => { left.innerHTML = `<div class="gw-side-h">Orte</div><p class="dim">Orte sind nicht lesbar.</p>`; right.innerHTML = `<div class="gw-side-h">Chronologie</div><p class="dim">Chronologie ist nicht lesbar.</p>`; placeFold(); });
  wrap.classList.toggle("gw-texton", store.get("gw.wide.text") === "1");
  wideRestore(wrap);
  wrap.classList.add("gw-fig-wide"); wrap.dataset.figwide = "on";
  const one = root.closest ? root.closest(".one") : null; if (one) one.classList.add("one-wide");
}

/* #1818: dasselbe Akkordeon „Prüfungen“ in der Kapitelansicht, unter dem Kopf und vor den Abschnitten.
   Bereich ist dieses Kapitel; seine Abschnitte stehen zur Auswahl. Der Zustand steht je Gerät in localStorage. */
function kapitelChecksApply(root){
  if (typeof checksCard !== "function" || typeof bookChecksAcc !== "function") return false;
  const box = root && root.querySelector && root.querySelector("#gw-kapitel");
  if (!box || box.querySelector("#gw-chk-chapter")) return false;
  const id = box.dataset && box.dataset.chapterId; if (!id) return false;
  const holder = document.createElement("div"); holder.id = "gw-chk-chapter"; holder.className = "gw-chk-holder";
  pruefungenEinsetzen(box, holder, box.querySelector("[data-gw-head]"), false);
  pruefungenKarte(holder, {scope: id, scopes: chkScopesKapitel(id), local: true, id: "gw-chk-chapter-card", key: "gw.chapter.checks"});
  return true;
}
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
  if (prev) prev(name, root);
  if (name === "kapitelansicht") setTimeout(() => { if (root && root.isConnected){ kapitelWideApply(root); kapitelChecksApply(root); } }, 0);
  else if (name === "figur-bearbeiten") setTimeout(() => { if (root && root.isConnected) figureWideApply(root); }, 0);
}; }
