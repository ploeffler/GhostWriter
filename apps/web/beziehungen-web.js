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
    heads[it.id] = {name:it.name, relations:head.relations || []};
  }));
  BEZ_CACHE.heads = heads; BEZ_CACHE.for = key;
  return heads;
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
