/* Beziehungen zwischen Figuren als Chips im Kopf der Figurenseite (#1499, Q370).
   Quelle der Arten ist templates/figuren/beziehungsarten.yml (dieselbe Datei nutzt scripts/characters.py).
   Eigene Angaben stehen im Profil, die Gegenrichtung wird aus den Profilen der anderen Figuren
   abgeleitet und gekennzeichnet; gleiche Bedeutung ergibt eine Zeile, Widersprüche bekommen „?“. */
const BEZ_FILE = "templates/figuren/beziehungsarten.yml", BEZ_MAX = 5;
const BEZ_CACHE = {table:null, heads:null, for:""};

function bezNorm(s){ return String(s == null ? "" : s).trim().replace(/\.+$/, "").replace(/\s+/g, " ").toLowerCase(); }

function bezChip(to, name, label, derived, conflict){
  const mark = conflict ? "?" : "";
  const title = conflict ? `Widersprüchliche Angaben zu ${name}: ${label}`
    : derived ? `Aus dem Profil von ${name} abgeleitet` : `${label} ${name}`;
  return {to, name, label, derived, conflict, aria:`${mark}${label} ${name}${mark}, Figur öffnen`, title};
}

/* Eigene und eingehende Beziehungen einer Figur zu Chips auflösen. heads: {id: {name, relations}} */
function bezChips(id, heads, table){
  id = String(id || ""); heads = heads || {}; table = table || {};
  const own = ((heads[id] || {}).relations || []).filter(r => r && r.to && r.kind);
  const incoming = {};
  Object.keys(heads).forEach(oid => {
    if (oid === id) return;
    ((heads[oid] || {}).relations || []).forEach(r => {
      if (r && String(r.to) === id && r.kind) (incoming[oid] = incoming[oid] || []).push(String(r.kind));
    });
  });
  const targets = [];
  own.forEach(r => { const t = String(r.to); if (targets.indexOf(t) < 0) targets.push(t); });
  Object.keys(incoming).forEach(oid => { if (targets.indexOf(oid) < 0) targets.push(oid); });
  const chips = [], seen = {};
  targets.forEach(to => {
    const name = String((heads[to] || {}).name || to);
    const ownKinds = own.filter(r => String(r.to) === to).map(r => String(r.kind)), incKinds = (incoming[to] || []).slice();
    const used = {}, seenOwn = {}, seenIn = {};
    ownKinds.forEach(kind => {
      const row = table[bezNorm(kind)], mkey = to + "|" + (row ? row.bedeutung : "art:" + bezNorm(kind));
      if (seenOwn[mkey]) return;
      seenOwn[mkey] = 1;
      let match = -1;
      incKinds.forEach((k, i) => {
        if (match >= 0 || used[i]) return;
        const krow = table[bezNorm(k)], conv = krow ? table[bezNorm(krow.gegen)] : null;
        if (row && conv && conv.bedeutung === row.bedeutung) match = i;
      });
      if (match >= 0){ used[match] = 1; chips.push(bezChip(to, name, row.art, false, false)); return; }
      const knownInc = incKinds.some(k => table[bezNorm(k)]);
      chips.push(bezChip(to, name, row ? row.art : "Beziehung zu " + name, false, !!(row && knownInc)));
    });
    incKinds.forEach((k, i) => {
      if (used[i]) return;
      const row = table[bezNorm(k)], mkey = to + "|" + (row ? row.bedeutung : "art:" + bezNorm(k));
      if (seen[mkey] || seenIn[mkey]) return;
      seenIn[mkey] = 1;
      const knownOwn = ownKinds.some(x => table[bezNorm(x)]);
      chips.push(bezChip(to, name, row ? row.gegen : "Beziehung zu " + name, true, !!(row && knownOwn)));
    });
    Object.keys(seenOwn).concat(Object.keys(seenIn)).forEach(k => { seen[k] = 1; });
  });
  return chips;
}

async function bezTable(){
  if (BEZ_CACHE.table) return BEZ_CACHE.table;
  const f = await getFile(BEZ_FILE, null, true).catch(() => null);
  const d = f && window.jsyaml && window.jsyaml.load ? window.jsyaml.load(f.text || "") : null, t = {};
  ((d && d.arten) || []).forEach(row => {
    if (row && row.art && row.gegen && row.bedeutung) t[bezNorm(row.art)] = {art:String(row.art), gegen:String(row.gegen), bedeutung:String(row.bedeutung)};
  });
  BEZ_CACHE.table = t;
  return t;
}

/* Figuren des Bandes samt Beziehungen; einmal je Branch und Lesestand. */
async function bezHeads(){
  const key = S.book.branch + "|" + S.readRef;
  if (BEZ_CACHE.for === key && BEZ_CACHE.heads) return BEZ_CACHE.heads;
  const {items:all} = await allChars(), heads = {};
  await Promise.all(all.map(async it => {
    const head = it._series ? charParts(it._text).head : charParts(await charFile(it)).head;
    heads[it.id] = {name:it.name, role:head.role || "", relations:head.relations || []};
  }));
  BEZ_CACHE.heads = heads; BEZ_CACHE.for = key;
  return heads;
}

/* Beziehungsnetz als Menüpunkt der Buchseite (#645, #1500): Figuren im Kreis, beliebige Beziehungen,
   Filter nach Kapitel und Zeitraum aus der Chronologie. Dieselbe Einteilung wie scripts/family_tree.py. */
const BEZ_NET_BOX = {w:150, h:46, margin:36};
const BEZ_NET_COLOR = {"elternteil":"#555555", "ehe":"#8a5a2b", "geschwister":"#777777", "freundschaft":"#2f7d32",
  "arbeit":"#1d76db", "dienst":"#6f42c1", "lehre":"#0f766e", "mentorat":"#b45309", "gegnerschaft":"#b91c1c",
  "nachbarschaft":"#6b7280", "sonstig":"#999999"};
const BEZ_NET_LABEL = {"elternteil":"Eltern-Kind", "ehe":"Ehe/Partnerschaft", "geschwister":"Geschwister",
  "freundschaft":"Freundschaft", "arbeit":"Arbeit", "dienst":"Dienst", "lehre":"Lehre", "mentorat":"Mentorat",
  "gegnerschaft":"Gegnerschaft", "nachbarschaft":"Nachbarschaft", "sonstig":"Sonstige Beziehung"};
const BEZ_NET_SYMMETRIC = ["ehe", "geschwister", "freundschaft", "arbeit", "gegnerschaft", "nachbarschaft", "sonstig"];
const BEZ_NET_ROLE = {main:"Hauptfigur", supporting:"Nebenfigur", minor:"Randfigur"};
const BEZ_NET_UNCERTAIN = /vermutlich|unsicher|angeblich|unbest(?:ä|ae)tigt|uncertain|reported/i;

function bezNetClean(text){
  return bezNorm(text).replace(/vermutlich|unsicher|angeblich|unbest(?:ä|ae)tigt|uncertain|reported/g, " ").replace(/\s+/g, " ").trim();
}

function bezNetCategory(kind, table){
  const row = table[bezNorm(kind)] || table[bezNetClean(kind)];
  if (row){
    const cat = row.bedeutung === "kind" ? "elternteil" : row.bedeutung;
    return {category:cat, label:row.art, directed:BEZ_NET_SYMMETRIC.indexOf(row.bedeutung) < 0};
  }
  const low = bezNetClean(kind);
  if (/vater|mutter|eltern|elternteil|parent|father|mother/.test(low)) return {category:"elternteil", label:kind, directed:true};
  if (/sohn|tochter|kind|son|daughter|child/.test(low)) return {category:"elternteil", label:kind, directed:true};
  if (/ehefrau|ehemann|ehepartner|gatte|gattin|gemahl|spouse|husband|wife|verheiratet|married/.test(low)) return {category:"ehe", label:kind, directed:false};
  if (/bruder|schwester|geschwister|brother|sister|sibling/.test(low)) return {category:"geschwister", label:kind, directed:false};
  return {category:"sonstig", label:kind, directed:false};
}

function bezNetStatus(chron){
  const out = {};
  ((chron && chron.entries) || []).forEach(e => {
    if (!e || ["birth", "death"].indexOf(e.kind) < 0 || ["uncertain", "reported"].indexOf(e.status) < 0) return;
    (e.characters || []).forEach(c => { if (out[c] !== "uncertain") out[c] = e.status; });
  });
  return out;
}

function bezNetGraph(heads, table, ids, chron){
  heads = heads || {}; table = table || {}; ids = ids || Object.keys(heads);
  const wanted = new Set(ids), merged = {}, edges = [];
  ids.forEach(id => {
    ((heads[id] || {}).relations || []).forEach(rel => {
      const to = String((rel && rel.to) || ""), kind = String((rel && rel.kind) || "").trim();
      if (!to || to === id || !heads[to] || !wanted.has(to) || !kind) return;
      const cat = bezNetCategory(kind, table), key = [id, to].sort().join("|") + "|" + cat.category;
      let e = merged[key];
      if (!e){ e = {a:[id, to].sort()[0], b:[id, to].sort()[1], labels:[], category:cat.category,
                    directed:cat.directed, unsure:false}; merged[key] = e; edges.push(e); }
      if (e.labels.indexOf(cat.label) < 0) e.labels.push(cat.label);
      e.unsure = e.unsure || BEZ_NET_UNCERTAIN.test(kind);
      e.directed = e.directed || cat.directed;
    });
  });
  const linked = new Set();
  edges.forEach(e => { linked.add(e.a); linked.add(e.b); });
  const nodes = ids.filter(id => linked.has(id));
  const isolated = ids.filter(id => !linked.has(id)).map(id => String((heads[id] || {}).name || id));
  return {nodes, edges, isolated, status:bezNetStatus(chron)};
}

function bezNetShort(text, n){
  text = String(text == null ? "" : text);
  return text.length > n ? text.slice(0, n - 1) + "…" : text;
}

function bezNetSvg(graph, heads){
  if (!graph.edges.length) return '<p class="gw-bez-net-empty">Keine Beziehungen im gewählten Ausschnitt.</p>';
  const ids = graph.nodes, n = ids.length, radius = n <= 1 ? 0 : Math.max(130, 60 + n * 22);
  const width = Math.max(420, 2 * (radius + BEZ_NET_BOX.w / 2 + BEZ_NET_BOX.margin));
  const height = Math.max(260, 2 * (radius + BEZ_NET_BOX.h / 2 + BEZ_NET_BOX.margin) + 130);
  const cx = BEZ_NET_BOX.margin + radius + BEZ_NET_BOX.w / 2, cy = BEZ_NET_BOX.margin + 30 + radius + BEZ_NET_BOX.h / 2;
  const pos = {}, centers = {};
  ids.forEach((id, i) => {
    const angle = -Math.PI / 2 + (n ? 2 * Math.PI * i / n : 0);
    pos[id] = {x:cx + radius * Math.cos(angle) - BEZ_NET_BOX.w / 2, y:cy + radius * Math.sin(angle) - BEZ_NET_BOX.h / 2};
    centers[id] = {x:pos[id].x + BEZ_NET_BOX.w / 2, y:pos[id].y + BEZ_NET_BOX.h / 2};
  });
  let out = `<svg class="gw-bez-net-svg" viewBox="0 0 ${width.toFixed(0)} ${height.toFixed(0)}" role="img" aria-label="Beziehungsnetz">`;
  out += `<text x="${BEZ_NET_BOX.margin}" y="26" font-size="17" fill="#222">Beziehungsnetz</text>`;
  out += `<text x="${BEZ_NET_BOX.margin}" y="44" font-size="11" fill="#666">Nur belegte Angaben aus characters/ und relations – nichts ergänzt. Gestrichelt: unsichere Angabe.</text>`;
  const many = graph.edges.length > 24;
  graph.edges.forEach(e => {
    const a = centers[e.a], b = centers[e.b];
    if (!a || !b) return;
    const color = BEZ_NET_COLOR[e.category] || "#777777", label = e.labels.join(" · ");
    const dash = e.unsure ? ' stroke-dasharray="5 4"' : "";
    out += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${color}" stroke-width="1.6"${dash}><title>${esc(label)}</title></line>`;
    if (!many) out += `<text x="${((a.x + b.x) / 2).toFixed(1)}" y="${((a.y + b.y) / 2).toFixed(1)}" text-anchor="middle" font-size="9" fill="${color}" paint-order="stroke" stroke="#ffffff" stroke-width="3">${esc(label)}</text>`;
  });
  ids.forEach(id => {
    const p = pos[id], head = heads[id] || {}, st = graph.status[id];
    const note = st === "uncertain" ? " (unsicher)" : st === "reported" ? " (Angabe)" : "";
    const dashed = st === "uncertain" ? ' stroke-dasharray="5 4"' : "";
    const name = String(head.name || id);
    out += `<rect x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" width="${BEZ_NET_BOX.w}" height="${BEZ_NET_BOX.h}" rx="8" fill="#f7f7f4" stroke="#333" stroke-width="1.2"${dashed}><title>${esc(name + note)}</title></rect>`;
    out += `<text x="${(p.x + BEZ_NET_BOX.w / 2).toFixed(1)}" y="${(p.y + 20).toFixed(1)}" text-anchor="middle" font-size="12" fill="#111">${esc(bezNetShort(name + note, 20))}</text>`;
    const role = BEZ_NET_ROLE[head.role] || head.role || "";
    if (role) out += `<text x="${(p.x + BEZ_NET_BOX.w / 2).toFixed(1)}" y="${(p.y + 35).toFixed(1)}" text-anchor="middle" font-size="9" fill="#666">${esc(role)}</text>`;
  });
  const cats = Array.from(new Set(graph.edges.map(e => e.category))).sort();
  const legend = cats.map(c => BEZ_NET_LABEL[c] || c).join(" · ");
  out += `<text x="${BEZ_NET_BOX.margin}" y="${height - 34}" font-size="10" fill="#666">${esc(legend)}</text>`;
  out += `<text x="${BEZ_NET_BOX.margin}" y="${height - 20}" font-size="10" fill="#666">Gestrichelt: unsichere Angabe · (unsicher)/(Angabe): Geburt oder Tod so belegt.</text>`;
  return out + "</svg>";
}

function bezNetTable(graph, heads){
  const name = id => String(((heads || {})[id] || {}).name || id);
  let out = '<table class="gw-bez-net-table"><caption>Beziehungen als Tabelle</caption><thead><tr><th>Figur</th><th>Beziehung</th><th>Figur</th><th>Hinweis</th></tr></thead><tbody>';
  if (!graph.edges.length) out += '<tr><td colspan="4">Keine Beziehungen im gewählten Ausschnitt.</td></tr>';
  graph.edges.forEach(e => {
    out += `<tr><td>${esc(name(e.a))}</td><td>${esc(e.labels.join(" · "))}</td><td>${esc(name(e.b))}</td><td>${e.unsure ? "unsicher" : ""}</td></tr>`;
  });
  out += "</tbody></table>";
  if (graph.isolated.length) out += `<p class="dim">Ohne Beziehung: ${esc(graph.isolated.join(", "))}</p>`;
  return out;
}

function bezNetFilter(heads, chron, chapter, from, to){
  const all = Object.keys(heads || {});
  if (!chapter && !from && !to) return all;
  const lo = from && typeof GW_CHRONO !== "undefined" ? (GW_CHRONO.interval(String(from)) || [null, null])[0] : null;
  const hi = to && typeof GW_CHRONO !== "undefined" ? (GW_CHRONO.interval(String(to)) || [null, null])[1] : null;
  const keep = new Set();
  ((chron && chron.entries) || []).forEach(e => {
    if (!e || !e.characters) return;
    if (chapter && String(e.chapter || "") !== String(chapter)) return;
    const b = typeof GW_CHRONO !== "undefined" ? GW_CHRONO.bounds(e, 0) : [null, null];
    const start = b && b[0], end = b && b[1], startLo = start ? start[0] : null, endHi = end ? end[1] : null;
    if ((lo != null || hi != null) && startLo == null) return;
    if (lo != null && endHi != null && endHi < lo) return;
    if (hi != null && startLo != null && startLo > hi) return;
    (e.characters || []).forEach(c => { if (heads[c]) keep.add(c); });
  });
  return all.filter(id => keep.has(id));
}

function bezNetShell(){
  return '<div class="gw-bez-net">'
    + '<div class="gw-bez-net-bar">'
    + '<label>Kapitel <select data-bez-chapter><option value="">Alle Kapitel</option></select></label>'
    + '<label>von <input type="number" data-bez-from min="1" max="9999" placeholder="Jahr"></label>'
    + '<label>bis <input type="number" data-bez-to min="1" max="9999" placeholder="Jahr"></label>'
    + '</div>'
    + '<div class="gw-bez-net-graph" data-bez-graph><p class="dim">Beziehungsnetz wird geladen …</p></div>'
    + '<details class="gw-bez-net-list"><summary>Als Tabelle</summary><div data-bez-table></div></details>'
    + '<p class="dim" data-bez-note></p></div>';
}

async function bezNetRender(pane){
  const box = pane && pane.querySelector ? pane.querySelector("[data-bez-graph]") : null;
  if (!box) return;
  try {
    const [table, heads, chron] = await Promise.all([
      bezTable(), bezHeads(),
      typeof tlYaml === "function" ? tlYaml("story/chronology.yml").catch(() => null) : Promise.resolve(null)
    ]);
    const chapter = (pane.querySelector("[data-bez-chapter]") || {}).value || "";
    const from = ((pane.querySelector("[data-bez-from]") || {}).value || "").trim();
    const to = ((pane.querySelector("[data-bez-to]") || {}).value || "").trim();
    const ids = bezNetFilter(heads, chron, chapter, from, to);
    const graph = bezNetGraph(heads, table, ids, chron);
    box.innerHTML = bezNetSvg(graph, heads);
    const list = pane.querySelector("[data-bez-table]"); if (list) list.innerHTML = bezNetTable(graph, heads);
    const note = pane.querySelector("[data-bez-note]");
    if (note) note.textContent = `${ids.length} Figuren · ${graph.edges.length} Beziehungen`
      + (chapter || from || to ? " im gewählten Ausschnitt" : "") + ". Nur belegte Angaben; gestrichelt: unsicher.";
  } catch (e) {
    box.innerHTML = '<p class="dim">Beziehungsnetz konnte nicht gelesen werden.</p>';
  }
}

function bezNetTab(frame, right){
  if (!right || !right.querySelector) return;
  const tabs = right.querySelector(".gw-tabs");
  if (!tabs || tabs.querySelector('[data-btab="rel"]')) return;
  const pane = document.createElement("div");
  pane.className = "gw-pane"; pane.dataset.bpane = "rel"; pane.id = "gw-bpane-rel";
  pane.setAttribute("role", "tabpanel"); pane.setAttribute("aria-labelledby", "gw-btab-rel");
  pane.innerHTML = bezNetShell();
  right.appendChild(pane);
  const sel = pane.querySelector("[data-bez-chapter]");
  const chapters = (typeof S !== "undefined" && S.struct) || [];
  if (sel) sel.insertAdjacentHTML("beforeend", chapters.map(c => `<option value="${esc(c.id)}">${esc(c.title || c.id)}</option>`).join(""));
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "gw-tab"; btn.dataset.btab = "rel"; btn.id = "gw-btab-rel";
  btn.setAttribute("role", "tab"); btn.setAttribute("aria-controls", "gw-bpane-rel"); btn.setAttribute("aria-selected", "false");
  btn.title = "Beziehungen";
  btn.innerHTML = '<i class="ti ti-share gw-tab-i" aria-hidden="true"></i><span class="gw-tab-l">Beziehungen</span>';
  const hist = tabs.querySelector('[data-btab="history"]');
  tabs.insertBefore(btn, hist || null);
  pane.addEventListener("change", () => bezNetRender(pane).catch(() => {}));
  bezNetRender(pane).catch(() => {});
  if (typeof bookTab === "function" && typeof BOOK_WIDE !== "undefined" && BOOK_WIDE.tab === "rel") bookTab(frame, "rel");
}

if (typeof BOOK_TABS !== "undefined" && !BOOK_TABS.some(t => t[0] === "rel")) BOOK_TABS.push(["rel", "Beziehungen", "share"]);
const bezBookTabsOriginal = typeof bookTabs === "function" ? bookTabs : null;
if (bezBookTabsOriginal && !bezBookTabsOriginal.bezNet){
  const bezBookTabsWrapped = function(frame, right){ bezBookTabsOriginal(frame, right); bezNetTab(frame, right); };
  bezBookTabsWrapped.bezNet = true;
  bookTabs = bezBookTabsWrapped;
}

function bezChipHtml(c){
  const mark = c.conflict ? "?" : "";
  return `<a class="gw-bez-chip${c.derived ? " derived" : ""}${c.conflict ? " conflict" : ""}" href="#gw-rels" data-bez="${esc(c.to)}" aria-label="${esc(c.aria)}" title="${esc(c.title)}">`
    + (c.derived ? '<span class="gw-bez-d" aria-hidden="true">↩</span>' : "")
    + `<span>${esc(mark + c.label + " · " + c.name + mark)}</span></a>`;
}

function bezHtml(chips){
  if (!chips.length) return '<p class="gw-bez-empty">Noch keine Beziehungen. <a class="gw-bez-add" href="#gw-rels">Beziehung eintragen</a></p>';
  const rest = chips.slice(BEZ_MAX);
  return '<span class="gw-bez-row">' + chips.slice(0, BEZ_MAX).map(bezChipHtml).join("") + "</span>"
    + (rest.length ? `<details class="gw-bez-more"><summary>+${rest.length} mehr</summary><span class="gw-bez-row">${rest.map(bezChipHtml).join("")}</span></details>` : "");
}

/* Chips in den Kopf der Figurenseite setzen (nach der Kopfzeile mit Foto, Name und Buttons). */
async function bezPanel(root){
  const box = root && root.querySelector ? root.querySelector("#gw-figur") : null;
  if (!box || !box.dataset || !box.dataset.id || box.querySelector("[data-bezblock]")) return;
  const id = String(box.dataset.id);
  const [table, heads] = await Promise.all([bezTable().catch(() => ({})), bezHeads().catch(() => ({}))]);
  if (!box.isConnected || box.querySelector("[data-bezblock]")) return;
  const block = document.createElement("div");
  block.className = "gw-bez"; block.dataset.bezblock = "1";
  block.setAttribute("role", "group"); block.setAttribute("aria-label", "Beziehungen");
  block.innerHTML = bezHtml(bezChips(id, heads, table));
  block.addEventListener("click", ev => {
    const a = ev.target.closest && ev.target.closest("[data-bez]");
    if (!a || typeof act !== "function") return;
    ev.preventDefault();
    act({action:"view.character", data:{character_id:a.dataset.bez}, text:"Figur öffnen"});
  });
  const head = box.firstElementChild;
  if (head) box.insertBefore(block, head.nextSibling); else box.appendChild(block);
}

{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
    if (prev) prev(name, root);
    if (name === "figur-bearbeiten") bezPanel(root).catch(() => {});
  }; }
