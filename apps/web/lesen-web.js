/* ---------- Leseansicht (#1034, Q497): „Kapitel lesen“ und „Abschnitt lesen“ ----------
   „Kapitel lesen“ zeigt alle Abschnitte eines Kapitels in Buchreihenfolge als ein durchgehendes Dokument mit Überschriften,
   „Abschnitt lesen“ nur diesen Abschnitt im selben Lesemodus. Gelesen wird genau die eine Fassung, die die App sonst zeigt:
   der Arbeits-Branch, bei offenem Änderungspaket dessen Stand (S.readRef). Die Fassung steht im Kopf; Abschnitte und Bilder
   kommen alle aus dieser Fassung, verschiedene Stände werden nie gemischt. Was fehlt (Abschnitt, Bild, Hinweisliste), steht
   sichtbar an seiner Stelle; erfunden wird nichts.

   Text: derselbe Renderer wie in Bericht und Figurengespräch (`mdDoc`), keine zweite Renderlogik. Bilder: die Verweise
   `![Unterschrift](bild:img-…)` im Manuskript, die Beschreibung aus `<kapitel>/images/<abschnitt>/img-*.yml` (wie bilder-web.js)
   und die Bilddatei über den angemeldeten Zugriff (`GW_PORTS.git.getBlob`, also mit dem Token), nie über eine öffentliche URL.
   Position oben/unten setzt das Bild vor bzw. nach den Text, ohne Position steht es an seiner Stelle im Text; die
   Unterschrift kommt aus dem Verweis, sonst aus der Bildbeschreibung; die Breite aus `width_pct`. Reine Referenzbilder und
   nicht eingebundene Bilder werden nicht als Buchbilder eingefügt, nur genannt.

   Hinweise (#1031, nur wenn vorhanden): Markieren im Lesetext und „Bemerkung“ legt einen Hinweis in derselben Ablage an
   (`hinweisliste/<abschnitt>.yml`, gelesen und geschrieben über `hwParse`/`hwAnchorFor`/`hwSave` aus hinweise-web.js).
   Die Fundstelle bezieht sich auf den gespeicherten Text des Abschnitts, nicht auf Positionen im zusammengesetzten Dokument;
   der Lesetext wird dafür zeichenweise dem gespeicherten Text zugeordnet (lesenMapTok) und die Stelle im gespeicherten Text
   gesucht (lesenFind). Eine Markierung über zwei Abschnitte wird verständlich abgelehnt. */
const LESEN_BILD = /!\[([^\]]*)\]\(bild:(img-[a-z0-9][a-z0-9-]*)\)(?:\{[^}]*\})?/g;
const LESEN_TOK = "\u2063";   // unsichtbare Klammer um die laufende Nummer eines Bildverweises im Lesetext
const LESEN = {t:null, d:null, sel:null, range:null, timer:0};
const lesenHwDa = () => typeof hwParse === "function" && typeof hwSave === "function" && typeof hwNew === "function" && typeof anchorOf === "function" && typeof hwAnchorFor === "function";

/* ----- Ziel: Kapitel oder Abschnitt aus der Gliederung ----- */
function lesenTarget(arg){
  const a = arg || {};
  if (a.kind === "section"){
    const x = allSecs().find(v => v.s.id === a.id); if (!x) return null;
    const chs = chapters(), ci = Math.max(0, chs.findIndex(c => c.id === x.c.id)), si = Math.max(0, (x.c.sections || []).findIndex(s => s.id === x.s.id));
    return {kind:"section", chapterId:x.c.id, chapterPath:x.c.path, chapterNo:ci + 1, chapterTitle:x.c.title,
      title:x.s.title, no:`${ci + 1}.${si + 1}`, back:{view:"section", arg:x.s.id},
      secs:[{id:x.s.id, no:`${ci + 1}.${si + 1}`, title:x.s.title, path:x.s.path}]};
  }
  const ci = chapters().findIndex(c => c.id === (a.id != null ? a.id : a.chapterId)), c = ci >= 0 ? chapters()[ci] : null;
  if (!c) return null;
  return {kind:"chapter", chapterId:c.id, chapterPath:c.path, chapterNo:ci + 1, chapterTitle:c.title, title:c.title,
    back:{view:"chapter", arg:ci},
    secs:(c.sections || []).map((s, si) => ({id:s.id, no:`${ci + 1}.${si + 1}`, title:s.title, path:s.path}))};
}

/* ----- Lesen: Abschnittstext, Bilder, Hinweise; je Abschnitt ein eigener Fehler statt Abbruch ----- */
const lesenNoFile = e => !!(e && (e.status === 404 || e.code === "http_404"));
function lesenErr(e){
  if (gwNetErr(e)) return "kein Netz";
  if (lesenNoFile(e)) return "nicht gefunden";
  return String(typeof errText === "function" ? errText(e) : (e && e.message) || e).replace(/\.$/, "");
}
async function lesenAlle(list, n, fn){
  const out = new Array(list.length); let i = 0;
  await Promise.all(Array.from({length:Math.min(n, list.length)}, async () => {
    while (i < list.length){ const k = i++; try { out[k] = await fn(list[k]); } catch (e) { out[k] = {error:e}; } }
  }));
  return out;
}
async function lesenLoad(t){
  const ref = S.readRef || (S.book ? (S.pr ? workOf(S.book) : S.book.branch) : "");
  const d = {ref, head:S.head || "", pr:S.pr ? {number:S.pr.number, url:S.pr.url} : null, stale:S.stale || 0, secs:[], problems:[]};
  d.secs = await lesenAlle(t.secs, 5, s => lesenSec(s, t, ref, d));
  return d;
}
async function lesenSec(s, t, ref, d){
  const row = {id:s.id, no:s.no, title:s.title, path:s.path, text:"", src:"", reps:[], info:null, base:null,
    figures:[], extra:[], notes:[], noteErr:"", images:0, missing:0, err:"", msg:null};
  try { const f = await getFile(s.path, ref); row.text = msOf(f.text || ""); }
  catch (e){ row.err = lesenErr(e); d.problems.push(`Abschnitt ${s.no} „${s.title}“: ${row.err}`); return row; }
  try { await lesenBilder(row, t, ref, d); }
  catch (e){ d.problems.push(`Bilder in Abschnitt ${s.no}: ${lesenErr(e)}`); }
  if (lesenHwDa()){ try { row.base = await hwBase(row.text); } catch (e) { row.base = null; } }
  try { await lesenNotizen(row, ref, d); }
  catch (e){ row.noteErr = "Die Hinweisliste ist gerade nicht lesbar (" + lesenErr(e) + ")."; d.problems.push(`Hinweise in Abschnitt ${s.no}: ${lesenErr(e)}`); }
  return row;
}
/* Bilder eines Abschnitts: Beschreibungen wie bilder-web.js, Datei über den angemeldeten Zugriff */
async function lesenBilder(row, t, ref, d){
  const folder = `${t.chapterPath}/images/${row.id}`;
  let entries = [];
  try { entries = await listDir(folder, ref); }
  catch (e){ if (!lesenNoFile(e)) d.problems.push(`Bildordner von Abschnitt ${row.no} ist nicht lesbar (${lesenErr(e)}).`); }
  const metas = new Map();
  for (const e of (entries || []).filter(x => /^img-.+\.yml$/.test(x.name))){
    try {
      const m = window.jsyaml.load((await getFile(e.path || `${folder}/${e.name}`, ref)).text) || {};
      const id = m.id || e.name.replace(/\.yml$/, "");
      metas.set(id, Object.assign({folder}, m, {id}));
    } catch (e) { d.problems.push(`Bildbeschreibung ${e.name} in Abschnitt ${row.no} ist nicht lesbar.`); }
  }
  const used = new Set(), figs = [];
  for (const m of row.text.matchAll(LESEN_BILD)){
    const id = m[2], meta = metas.get(id); used.add(id);
    const fig = {id, caption:String(m[1] || "").trim(), position:String((meta && meta.position) || ""),
      width:Math.min(100, Math.max(10, Math.round(Number(meta && meta.width_pct) || 100))), url:"", error:""};
    if (!meta) fig.error = `Bild ${id} ist im Bildordner von Abschnitt ${row.no} nicht beschrieben.`;
    else if (!meta.file) fig.error = `Bild ${id} hat keine Bilddatei in der Beschreibung.`;
    else {
      try {
        const b = await GW_PORTS.git.getBlob(`${folder}/${meta.file}`, ref);
        if (!b || !b.b64) throw {message:"keine Bilddaten"};
        fig.url = `data:${b.mime || "image/jpeg"};base64,${b.b64}`;
      } catch (e) { fig.error = `Bild ${id} (${meta.file}) ließ sich nicht laden: ${lesenErr(e)}.`; }
    }
    if (!fig.caption) fig.caption = String((meta && meta.caption) || "");
    if (fig.error) d.problems.push(fig.error);
    figs.push(fig);
  }
  row.figures = figs;
  row.images = figs.filter(f => f.url).length;
  row.missing = figs.filter(f => !f.url).length;
  row.extra = [...metas.values()].filter(m => !used.has(m.id) && (!m.section_id || m.section_id === row.id)).map(m => m.id);
  if (row.extra.length) d.problems.push(`Abschnitt ${row.no}: ${plural(row.extra.length, "Bild ist", "Bilder sind")} nicht im Text eingebunden und deshalb nicht gezeigt (${row.extra.join(", ")}).`);
}
async function lesenNotizen(row, ref, d, fresh){
  row.notes = []; row.noteErr = "";
  if (!lesenHwDa()) return;
  let f = null;
  try { f = await getFile(hwPath(row.id), ref, !!fresh); }
  catch (e){ if (!lesenNoFile(e)) throw e; }
  if (!f) return;
  const p = hwParse(f.text);
  if (p.error){ row.noteErr = p.error + " Es wird nichts geändert."; d.problems.push(`Hinweisliste von Abschnitt ${row.no} ist nicht lesbar.`); return; }
  row.notes = p.notes;
}

/* ----- Text: derselbe Renderer, Bilder an ihrer Stelle, Zuordnung zum gespeicherten Text ----- */
/* Überschriften im Manuskript dürfen die Kapitel- und Abschnittsüberschrift nicht wiederholen:
   unter „Kapitel 1“ (h1) und „1.1 Titel“ (h2) beginnt der Text bei h3, im Abschnitt allein bei h2. */
function lesenShift(box, min){
  for (let l = 1; l < min; l++) box.querySelectorAll("h" + l).forEach(h => {
    const n = document.createElement("h" + min);
    for (const a of h.attributes) n.setAttribute(a.name, a.value);
    n.innerHTML = h.innerHTML; h.replaceWith(n);
  });
}
function lesenTextEl(row, t){
  const box = document.createElement("div"); box.className = "gw-lesen-text";
  const {src, reps} = lesenTokenize(row.text, row.figures);
  box.innerHTML = typeof mdDoc === "function" ? mdDoc(src) : "";
  lesenShift(box, t.kind === "chapter" ? 3 : 2);
  row.src = src; row.reps = reps; row.info = lesenMap(box, src, reps);
  lesenSetzeBilder(box, row.figures);
  row.figures.forEach(f => {
    if (!f.position) return;
    const el = lesenBildEl(f, true);
    if (/^top/.test(f.position)) box.insertBefore(el, box.firstChild); else box.appendChild(el);
  });
  return box;
}
/* Lesetext mit Platzhaltern: ein Bild ohne Position bekommt einen Platzhalter an seiner Stelle, ein oben/unten
   gestelltes wird dort entfernt und später als eigene Bildzeile gesetzt. */
function lesenTokenize(text, figures){
  const reps = []; let src = "", last = 0, n = 0;
  for (const m of String(text).matchAll(LESEN_BILD)){
    src += text.slice(last, m.index);
    const fig = figures && figures[n], tok = fig && !fig.position ? LESEN_TOK + n + LESEN_TOK : "";
    const tStart = src.length; src += tok;
    reps.push({tStart, tEnd:tStart + tok.length, oStart:m.index, oEnd:m.index + m[0].length});
    last = m.index + m[0].length; n++;
  }
  return {src:src + String(text).slice(last), reps};
}
function lesenBildEl(fig, block){
  const el = document.createElement(block ? "figure" : "span");
  el.className = "gw-lesen-bild" + (block ? "" : " inline") + (fig.url ? "" : " fehlt");
  el.setAttribute("data-bild", fig.id);
  if (fig.url){
    const img = document.createElement("img");
    img.src = fig.url; img.alt = fig.caption || fig.id; img.loading = "lazy";
    if (fig.width < 100) img.style.width = fig.width + "%";
    el.appendChild(img);
  } else {
    const p = document.createElement("span"); p.className = "gw-lesen-bild-fehlt"; p.setAttribute("role", "note");
    p.innerHTML = `<b>Bild fehlt: ${esc(fig.id)}</b>${fig.caption ? " – " + esc(fig.caption) : ""}<br><span class="dim">${esc(fig.error || "nicht ladbar")}</span>`;
    el.appendChild(p);
  }
  if (fig.caption){
    const c = document.createElement(block ? "figcaption" : "span");
    c.className = "gw-lesen-bild-t"; c.textContent = fig.caption; el.appendChild(c);
  }
  return el;
}
/* Verweise im Text durch das Bild ersetzen; ein Absatz, der nur aus dem Verweis besteht, wird zur Bildzeile */
function lesenSetzeBilder(box, figs){
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, null), nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  for (const first of nodes){
    let node = first;
    for (let guard = 0; guard < 20; guard++){
      const txt = node.nodeValue || "", i = txt.indexOf(LESEN_TOK);
      if (i < 0) break;
      const j = txt.indexOf(LESEN_TOK, i + 1); if (j < 0) break;
      const fig = figs[Number(txt.slice(i + 1, j))]; if (!fig) break;
      const parent = node.parentNode, rest = String(parent.textContent || "").split(txt.slice(i, j + 1)).join("").trim();
      const after = node.splitText(j + 1), tokNode = node.splitText(i);
      const el = lesenBildEl(fig, !rest);   // steht sonst nichts im Absatz, wird das Bild zur eigenen Bildzeile
      parent.replaceChild(el, tokNode);
      if (!rest && ["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6"].includes(parent.tagName)) parent.replaceWith(el);
      node = after;
    }
  }
}
/* Gerenderter Text → Stelle im Text mit Marken: der Renderer entfernt nur Markdown-Zeichen, die Zeichenfolge bleibt.
   Leerraum übernimmt die nächste offene Stelle der Quelle; nicht Zuordenbares bleibt -1. */
function lesenMapTok(text, src){
  const out = new Int32Array(text.length).fill(-1);
  let j = 0;
  for (let i = 0; i < text.length; i++){
    const c = text[i];
    if (/\s/.test(c)){ out[i] = j; continue; }
    let k = j, guard = 0;
    while (k < src.length && src[k] !== c && guard++ < 200) k++;
    if (k >= src.length || src[k] !== c) continue;   // nicht auffindbar: Stelle bleibt offen statt geraten
    out[i] = k; j = k + 1;
  }
  return out;
}
/* Stelle in der Quelle mit Marken → Stelle im gespeicherten Text (die Bildverweise haben im Lesetext eine andere Länge) */
function lesenOrig(reps, i){
  let off = 0;
  for (const r of reps){
    if (i <= r.tStart) return i + off;
    if (i < r.tEnd) return r.oStart;
    off = r.oEnd - r.tEnd;
  }
  return i + off;
}
function lesenMap(box, src, reps){
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, null), nodes = [];
  let len = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()){
    const up = n.parentElement;
    if (up && up.closest && up.closest("[data-bild]")) continue;
    const t = n.nodeValue || "";
    nodes.push({node:n, start:len, text:t, orig:new Int32Array(t.length).fill(-1)});
    len += t.length;
  }
  const flat = lesenMapTok(nodes.map(e => e.text).join(""), src);
  for (const e of nodes){
    for (let k = 0; k < e.text.length; k++){
      const v = flat[e.start + k];
      e.orig[k] = v >= 0 ? lesenOrig(reps, v) : -1;
    }
  }
  return {nodes, len};
}

/* ----- Hinweise: Markierungen im Lesetext und Liste je Abschnitt ----- */
function lesenMarken(row, el){
  if (!lesenHwDa() || !row.info) return;
  const ranges = [];
  for (const n of row.notes){
    if (n.state !== "open" || !n.anchor) continue;
    const r = hwResolve(n.anchor, row.text, row.base);
    if (r.status === "found" || r.status === "check") ranges.push({from:r.from, to:r.to, id:n.id});
  }
  if (!ranges.length) return;
  for (const e of row.info.nodes){
    if (!e.node.parentNode || !el.contains(e.node)) continue;
    const t = e.text, segs = []; let cur = null;
    for (let k = 0; k < t.length; k++){
      const o = e.orig[k], hit = o >= 0 ? ranges.find(x => o >= x.from && o < x.to) : null, key = hit ? hit.id : "";
      if (!cur || cur.key !== key){ cur = {key, from:k, to:k + 1}; segs.push(cur); } else cur.to = k + 1;
    }
    if (!segs.some(s => s.key)) continue;
    const frag = document.createDocumentFragment();
    for (const s of segs){
      const part = t.slice(s.from, s.to);
      if (!s.key){ frag.appendChild(document.createTextNode(part)); continue; }
      const m = document.createElement("mark"); m.className = "gw-lesen-mark"; m.dataset.hwid = s.key; m.textContent = part;
      frag.appendChild(m);
    }
    e.node.parentNode.replaceChild(frag, e.node);
  }
}
const lesenKurz = (t, n) => { const s = String(t || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + " …" : s; };
function lesenHwEl(row){
  const box = document.createElement("section"); box.className = "gw-lesen-hw";
  box.setAttribute("aria-label", "Hinweise zu Abschnitt " + row.no);
  if (!lesenHwDa()){
    box.innerHTML = `<p class="dim">Hinweise gibt es in dieser App-Fassung noch nicht.</p>`;
    return box;
  }
  const open = row.notes.filter(n => n.state === "open"), done = row.notes.filter(n => n.state === "done");
  const item = n => {
    const r = n.anchor ? hwResolve(n.anchor, row.text, row.base) : {status:"section"}, w = hwDescribe(r);
    const jump = !!n.anchor && (r.status === "found" || r.status === "check" || r.status === "changed");
    return `<li class="gw-lesen-hw-i${n.state === "done" ? " done" : ""}" data-hwid="${esc(n.id)}">`
      + `<div class="gw-lesen-hw-k"><b>${esc(HW_KIND_DE[n.kind] || n.kind)}</b> <span class="dim">${esc(HW_STATE_DE[n.state] || n.state)}${n.created ? " · " + esc(String(n.created).slice(0, 10)) : ""}${n.author ? " · " + esc(n.author) : ""}</span></div>`
      + `<p class="gw-lesen-hw-t">${esc(n.text)}</p>`
      + (n.anchor ? `<p class="dim gw-lesen-hw-q">Stelle: „${esc(lesenKurz(n.anchor.quote, 90))}“</p>` : `<p class="dim gw-lesen-hw-q">zum ganzen Abschnitt</p>`)
      + (w ? `<p class="gw-lesen-hw-w" role="note">⚠ ${esc(w)}</p>` : "")
      + (n.done_note ? `<p class="dim">erledigt: ${esc(n.done_note)}</p>` : "")
      + `<div class="gw-lesen-hw-a">${jump ? `<button type="button" class="link" data-lesen="hw-jump" data-hwid="${esc(n.id)}">Zur Stelle</button>` : ""}`
      + (n.state === "open" ? `<button type="button" class="link" data-lesen="hw-done" data-hwid="${esc(n.id)}">Erledigt</button>`
        : `<button type="button" class="link" data-lesen="hw-reopen" data-hwid="${esc(n.id)}">Wieder öffnen</button>`) + `</div></li>`;
  };
  box.innerHTML = `<div class="gw-lesen-hw-h"><b>Hinweise zu diesem Abschnitt</b> <span class="dim">${open.length ? plural(open.length, "offener Hinweis", "offene Hinweise") : "keine offenen"}</span></div>`
    + (row.noteErr ? `<p class="note warn" role="alert">${esc(row.noteErr)}</p>` : "")
    + (open.length ? `<ul class="gw-lesen-hw-l">${open.map(item).join("")}</ul>`
      : `<p class="dim">${row.noteErr ? "" : "Noch keine offenen Hinweise. Markiere im Text eine Stelle und wähle „Bemerkung“."}</p>`)
    + (done.length ? `<details class="gw-lesen-hw-d"><summary>Erledigte Hinweise (${done.length})</summary><ul class="gw-lesen-hw-l">${done.map(item).join("")}</ul></details>` : "")
    + (row.msg ? `<p class="note ${esc(row.msg.kind)}" role="status">${esc(row.msg.text)}</p>` : "");
  return box;
}

/* ----- Auswahl im Lesetext → Stelle im gespeicherten Text ----- */
const LESEN_MARKE = /^[ \t]*(?:#{1,6}|[-*+]|\d+[.)])[ \t]+/gm;
/* Senkrechte Striche trennen in Tabellenzeilen nur die Zellen; im Lesetext stehen sie nicht (#1817). */
function lesenPlain(s){
  return String(s).replace(LESEN_MARKE, "").replace(/^&gt;[ \t]?/gm, "").replace(/[*`]/g, "").replace(/\|/g, " ").replace(/\s+/g, " ").trim();
}
/* Markierten Text im gespeicherten Text suchen; zuerst rund um die zugeordnete Stelle, sonst im ganzen Abschnitt.
   Mehrdeutig heißt: nicht zuordnen (der Autor markiert länger), nie still an einer ähnlichen Stelle befestigen. */
function lesenFind(text, quote, near){
  const q = lesenPlain(quote); if (!q) return null;
  const scan = (a, b) => {
    const hits = [];
    for (let p = a; p < b && hits.length < 3; ){
      let hit = null;
      for (let n = q.length; n <= q.length + 60 && p + n <= text.length; n++){
        if (lesenPlain(text.slice(p, p + n)) === q){ hit = {from:p, to:p + n}; break; }
      }
      if (hit){
        while (hit.from < hit.to && /\s/.test(text[hit.from])) hit.from++;
        while (hit.to > hit.from && /\s/.test(text[hit.to - 1])) hit.to--;
        hits.push(hit); p = hit.to;
      } else p++;
    }
    return hits;
  };
  const win = scan(Math.max(0, near - 240), Math.min(text.length, near + 240));
  if (win.length === 1) return win[0];
  if (win.length > 1) return null;
  const all = scan(0, text.length);
  return all.length === 1 ? all[0] : null;
}
function lesenIndex(info, node, offset){
  for (const e of info.nodes) if (e.node === node) return e.start + offset;
  return -1;
}
function lesenFlatOrig(info, i){
  for (const e of info.nodes){
    if (i >= e.start && i < e.start + e.orig.length && e.orig[i - e.start] >= 0) return e.orig[i - e.start];
  }
  for (const e of info.nodes){
    if (e.start + e.orig.length <= i) continue;
    for (let k = Math.max(0, i - e.start); k < e.orig.length; k++) if (e.orig[k] >= 0) return e.orig[k];
  }
  return -1;
}
/* {from, to, quote} im gespeicherten Text oder {error} */
function lesenRange(row, sel){
  const body = document.querySelector(`[data-sid="${row.id}"] .gw-lesen-text`);
  if (!body || !row.src) return {error:"Die Stelle lässt sich in diesem Abschnitt nicht zuordnen. Lade die Leseansicht neu."};
  const info = lesenMap(body, row.src, row.reps);
  const a = lesenIndex(info, sel.anchorNode, sel.anchorOffset), b = lesenIndex(info, sel.focusNode, sel.focusOffset);
  if (a < 0 || b < 0) return {error:"Markiere den Text im Fließtext dieses Abschnitts."};
  const lo = Math.min(a, b), hi = Math.max(a, b), near = lesenFlatOrig(info, lo);
  if (near < 0) return {error:"Markiere den Text im Fließtext dieses Abschnitts."};
  const found = lesenFind(row.text, sel.toString(), near);
  if (!found) return {error:"Die Stelle ist im gespeicherten Text nicht eindeutig. Markiere ein längeres Stück oder lies den Abschnitt neu ein."};
  return {from:found.from, to:found.to, quote:lesenKurz(row.text.slice(found.from, found.to), 120)};
}

/* ----- Speichern in derselben Hinweisablage (#1031) ----- */
async function lesenSichern(sid, op, what){
  needWrite();
  const was = {sid:HW.sid, path:HW.path, error:HW.error};   // hwSave liest HW.sid/HW.path; danach gilt wieder der Editor
  HW.sid = sid; HW.path = hwPath(sid); HW.error = "";
  try { return await hwSave(op, what); }
  finally { HW.sid = was.sid; HW.path = was.path; HW.error = was.error; }
}
function lesenSavedText(r, done){
  if (r.nothing) return {kind:"info", text:"Keine Änderung – nichts gespeichert."};
  if (r.local) return {kind:"warn", text:done + " Nur auf diesem Gerät gespeichert, noch nicht hochgeladen."};
  if (r.pr) return {kind:"ok", text:done + " Das Änderungspaket #" + r.pr.number + " ist offen."};
  return {kind:"warn", text:done + " Gespeichert auf dem Arbeits-Branch; das Änderungspaket konnte nicht angelegt werden."};
}
const lesenAutor = () => S.login && S.login !== "chat" && /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(S.login) ? S.login : "";

/* ----- Darstellung ----- */
function lesenProbleme(d){
  const list = [...new Set(d.problems || [])];
  if (!list.length) return "";
  return `<div class="note warn gw-lesen-probleme" role="status"><b>Nicht vollständig.</b> Diese Ansicht zeigt nur, was gespeichert und ladbar ist; nichts wird ergänzt.`
    + `<ul>${list.map(p => `<li>${esc(p)}</li>`).join("")}</ul></div>`;
}
/* Zeile unter der Fassung: was wirklich in dieser Ansicht steht */
function lesenZaehlerText(t, d){
  const bilder = d.secs.reduce((n, r) => n + r.images, 0), fehlt = d.secs.filter(r => r.err).length;
  const bildFehlt = d.secs.reduce((n, r) => n + r.missing, 0), offen = d.secs.reduce((n, r) => n + r.notes.filter(x => x.state === "open").length, 0);
  return [plural(t.secs.length, "Abschnitt", "Abschnitte"), bilder ? plural(bilder, "Bild", "Bilder") : "keine Bilder",
    offen ? plural(offen, "offener Hinweis", "offene Hinweise") : "keine offenen Hinweise",
    fehlt ? `${fehlt} Abschnitt${fehlt === 1 ? "" : "e"} nicht ladbar` : "", bildFehlt ? `${bildFehlt} Bild${bildFehlt === 1 ? "" : "er"} fehlt` : ""].filter(Boolean).join(" · ");
}
function lesenZaehlerNeu(){
  const el = document.querySelector(".gw-lesen-zaehler");
  if (el && LESEN.t && LESEN.d) el.textContent = lesenZaehlerText(LESEN.t, LESEN.d);
}
function lesenKopf(t, d){
  const fassung = d.pr
    ? `Änderungspaket <a href="${esc(d.pr.url || "#")}" target="_blank" rel="noopener">#${esc(String(d.pr.number))}</a>, Arbeitsstand <code>${esc(d.ref)}</code>`
    : `Arbeitsstand <code>${esc(d.ref)}</code>`;
  const stand = d.head ? `, Commit <code>${esc(String(d.head).slice(0, 7))}</code>` : "";
  const alt = d.stale ? ` · <b>älterer Stand vom ${esc(typeof stamp === "function" ? stamp(d.stale) : String(d.stale))}</b>` : "";
  const titel = t.kind === "chapter" ? `Kapitel ${t.chapterNo}: ${t.chapterTitle}` : `${t.no} ${t.title}`;
  const unter = t.kind === "chapter"
    ? `Alle ${plural(t.secs.length, "Abschnitt", "Abschnitte")} dieses Kapitels in Buchreihenfolge als ein Dokument.`
    : "Nur dieser Abschnitt, im selben Lesemodus wie ein ganzes Kapitel.";
  const zaehler = lesenZaehlerText(t, d);
  return `<header class="gw-lesen-kopf">
    <div class="gw-lesen-kopf-t"><h1>${esc(titel)}</h1><p class="dim">${esc(unter)}</p></div>
    <div class="gw-lesen-knopfreihe">
      <button type="button" class="btn" data-lesen="zurueck">‹ ${t.kind === "chapter" ? "Zum Kapitel" : "Zum Abschnitt"}</button>
      <button type="button" class="btn" data-lesen="bearbeiten">${t.kind === "chapter" ? "Kapitel bearbeiten" : "Abschnitt bearbeiten"}</button>
    </div>
    <p class="gw-lesen-fassung" role="status">Gelesene Fassung: ${fassung}${stand}${alt}. <span class="dim">Alle Abschnitte und Bilder kommen aus dieser einen Fassung; verschiedene Stände werden nicht gemischt.</span></p>
    <p class="gw-lesen-zaehler dim">${esc(zaehler)}</p>
    ${lesenProbleme(d)}
  </header>`;
}
function lesenSecEl(row, t){
  const sec = document.createElement("section");
  sec.className = "gw-lesen-sec" + (row.err ? " fehlt" : "");
  sec.dataset.sid = row.id;
  sec.setAttribute("aria-label", t.kind === "chapter" ? `Abschnitt ${row.no} ${row.title}` : row.title);
  if (t.kind === "chapter"){
    const h = document.createElement("h2"); h.className = "gw-lesen-h"; h.id = "lesen-" + row.id;
    h.textContent = `${row.no} ${row.title}`; sec.appendChild(h);
  }
  if (row.err){
    const p = document.createElement("p"); p.className = "note warn"; p.setAttribute("role", "alert");
    p.innerHTML = `<b>Dieser Abschnitt fehlt in dieser Ansicht.</b> ${esc(row.err)}. Das Dokument ist damit unvollständig; die übrigen Abschnitte stehen wie gespeichert.`;
    sec.appendChild(p);
    return sec;
  }
  const body = lesenTextEl(row, t);
  sec.appendChild(body);
  lesenMarken(row, body);
  if (lesenHwDa()) sec.appendChild(lesenHwEl(row));
  return sec;
}
function lesenLeiste(){
  return `<div class="gw-lesen-meldung note" id="gw-lesen-meldung" role="status" hidden></div>
    <div class="gw-lesen-sel" id="gw-lesen-sel" hidden>
      <span class="gw-lesen-sel-t"></span>
      <button type="button" class="btn pri" data-lesen="bemerkung">Bemerkung</button>
      <button type="button" class="link" data-lesen="sel-weg">Auswahl aufheben</button>
    </div>`;
}
function lesenDraw(){
  const t = LESEN.t, d = LESEN.d; if (!t || !d) return;
  const app = $("app"); if (!app) return;
  app.innerHTML = `<div class="one"><div class="gw-lesen" id="gw-lesen"></div></div>`;
  const box = $("gw-lesen");
  box.innerHTML = lesenKopf(t, d) + `<article class="gw-lesen-doc" aria-label="${esc(t.kind === "chapter" ? "Kapitel als Lesetext" : "Abschnitt als Lesetext")}"></article>`;
  const docEl = box.querySelector(".gw-lesen-doc");
  d.secs.forEach(row => docEl.appendChild(lesenSecEl(row, t)));
  box.insertAdjacentHTML("beforeend", lesenLeiste());
  crumbs(); window.scrollTo(0, 0);
}
function lesenMeldung(kind, text){
  const el = $("gw-lesen-meldung"); if (!el) return;
  el.className = "note " + kind; el.textContent = text; el.hidden = false;
}
const lesenRow = sid => LESEN.d ? LESEN.d.secs.find(r => r.id === sid) : null;
function lesenRefresh(row){
  const old = document.querySelector(`[data-sid="${row.id}"]`), t = LESEN.t;
  if (!old || !t) return;
  old.replaceWith(lesenSecEl(row, t));
  lesenZaehlerNeu();
}

/* ----- Auswahl, Bemerkung, Hinweisliste ----- */
function lesenAuswahl(){
  const sel = typeof window !== "undefined" && window.getSelection ? window.getSelection() : null;
  const box = $("gw-lesen");
  if (!sel || !box || !sel.rangeCount || sel.isCollapsed) return null;
  const text = String(sel.toString() || "").trim();
  if (!text) return null;
  if (!box.contains(sel.anchorNode) || !box.contains(sel.focusNode)) return null;
  const secOf = node => { const el = node && (node.nodeType === 1 ? node : node.parentElement), s = el && el.closest ? el.closest("[data-sid]") : null; return s ? s.dataset.sid : ""; };
  return {sel, text, secA:secOf(sel.anchorNode), secB:secOf(sel.focusNode)};
}
function lesenSelZeigen(){
  const bar = $("gw-lesen-sel"); if (!bar) return;
  const s = lesenAuswahl(); LESEN.sel = s;
  if (!s){ bar.hidden = true; return; }
  bar.querySelector(".gw-lesen-sel-t").textContent = "„" + lesenKurz(s.text, 80) + "“" + (s.secA && s.secA === s.secB ? "" : " (über zwei Abschnitte)");
  bar.hidden = false;
}
function lesenForm(row, r){
  LESEN.range = {sid:row.id, from:r.from, to:r.to};
  const alt = document.querySelector(".gw-lesen-form"); if (alt) alt.remove();
  const p = document.createElement("section"); p.className = "gw-lesen-form"; p.dataset.sid = row.id;
  p.setAttribute("aria-label", "Neuer Hinweis");
  p.innerHTML = `<div class="gw-lesen-form-h"><b>Neuer Hinweis</b><button type="button" class="link" data-lesen="form-zu">Schließen</button></div>`
    + `<p class="dim">Stelle: „${esc(r.quote)}“</p>`
    + `<label class="gw-lesen-form-r" for="gw-lesen-art"><span>Art</span><select class="in" id="gw-lesen-art">${HW_KINDS.map(k => `<option value="${k}">${esc(HW_KIND_DE[k])}</option>`).join("")}</select></label>`
    + `<label class="gw-lesen-form-r" for="gw-lesen-text"><span>Text</span><textarea class="in" id="gw-lesen-text" rows="3" maxlength="${HW_TEXT_MAX}" placeholder="Was fällt dir dazu ein?"></textarea></label>`
    + `<p class="gw-lesen-form-m" role="status"></p>`
    + `<div class="gw-lesen-form-a"><button type="button" class="btn pri" data-lesen="form-speichern">Hinweis speichern</button> <button type="button" class="btn" data-lesen="form-zu">Abbrechen</button></div>`;
  const host = document.querySelector(`[data-sid="${row.id}"] .gw-lesen-hw`);
  if (host) host.before(p); else document.querySelector(".gw-lesen-doc").appendChild(p);
  const f = p.querySelector("textarea"); if (f && f.focus) f.focus();
}
async function lesenBemerkung(){
  const s = LESEN.sel;
  if (!s){ lesenMeldung("info", "Markiere zuerst im Text die Stelle."); return; }
  if (!s.secA || s.secA !== s.secB){ lesenMeldung("warn", "Die Markierung reicht über zwei Abschnitte. Markiere die Stelle innerhalb eines Abschnitts."); return; }
  const row = lesenRow(s.secA);
  if (!row || row.err){ lesenMeldung("warn", "Zu dieser Stelle gibt es keinen lesbaren Abschnitt."); return; }
  if (!lesenHwDa()){ lesenMeldung("warn", "Hinweise gibt es in dieser App-Fassung noch nicht."); return; }
  const r = lesenRange(row, s.sel);
  if (r.error){ lesenMeldung("warn", r.error); return; }
  lesenForm(row, r);
}
async function lesenSpeichern(row, form){
  const msg = form.querySelector(".gw-lesen-form-m"), txt = String((form.querySelector("textarea") || {}).value || "").trim();
  const kind = (form.querySelector("select") || {}).value || "note";
  if (!txt){ msg.textContent = "Schreibe zuerst, was du festhalten möchtest."; return; }
  const r = LESEN.range;
  if (!r || r.sid !== row.id){ msg.textContent = "Die Stelle ist verloren. Markiere sie noch einmal."; return; }
  try {
    const base = await hwBase(row.text);
    const anchor = anchorOf(row.text, r.from, r.to, base), got = hwAnchorFor(row.text, anchor, base);
    if (got.error){ msg.textContent = got.error; return; }
    const note = hwNew(kind, txt, got.anchor, lesenAutor(), new Set(row.notes.map(n => n.id)));
    const res = await lesenSichern(row.id, {type:"add", note}, `Hinweis ${note.id} zu Abschnitt ${row.no}`);
    row.msg = lesenSavedText(res, "Hinweis gespeichert.");
    await lesenNotizen(row, LESEN.d.ref, LESEN.d, true);
    lesenRefresh(row);
  } catch (e) { msg.textContent = "Nicht gespeichert. " + (e && e.message && !e.code ? e.message : lesenErr(e)); }
}
async function lesenHinweisStand(row, id, state){
  const note = row.notes.find(n => n.id === id); if (!note) return;
  try {
    const res = await lesenSichern(row.id, {type:"state", id, state, at:hwStamp()}, `Hinweis ${id} ${state === "done" ? "erledigt" : "wieder geöffnet"}`);
    row.msg = lesenSavedText(res, state === "done" ? "Als erledigt gespeichert." : "Wieder geöffnet.");
    await lesenNotizen(row, LESEN.d.ref, LESEN.d, true);
  } catch (e) { row.msg = {kind:"err", text:"Nicht gespeichert. " + lesenErr(e)}; }
  lesenRefresh(row);
}

/* ----- Ansicht und Knöpfe in Kapitel und Abschnitt ----- */
async function lesenView(arg){
  const t = lesenTarget(arg);
  if (!t){ S.msg = {kind:"err", html:esc("Für die Leseansicht fehlt das Kapitel oder der Abschnitt. Öffne das Buch neu.")}; return show("project"); }
  S.msg = null; crumbs(); busy(t.kind === "chapter" ? "Kapitel wird gelesen …" : "Abschnitt wird gelesen …");
  LESEN.t = t; LESEN.d = await lesenLoad(t); LESEN.sel = null; LESEN.range = null;
  lesenDraw();
}
/* Ungespeicherte Eingaben im Editor: erst als Entwurf sichern (vorhandener Ablauf), dann fragen */
function lesenVorWechsel(){
  if (typeof updEditorDirty !== "function" || !updEditorDirty()) return true;
  if (typeof sitzungEntwurfSichern === "function"){ try { sitzungEntwurfSichern(); } catch (e) {} }
  return typeof confirm !== "function" || confirm("Der Abschnitt hat ungespeicherte Eingaben. Sie werden als Entwurf auf diesem Gerät gesichert und beim nächsten Öffnen des Abschnitts angeboten. Die Leseansicht zeigt den gespeicherten Stand. Weiterlesen?");
}
function lesenKnopfKapitel(root){
  const wrap = root && root.querySelector ? root.querySelector("#gw-kapitel") : null;
  if (!wrap || wrap.querySelector("[data-lesen='chapter']")) return;
  const id = wrap.dataset.chapterId || "", c = chapters().find(x => x.id === id) || chapters()[S.chap] || null, n = c ? (c.sections || []).length : 0;
  const bar = document.createElement("div"); bar.className = "gw-lesen-auf-bar";
  const b = document.createElement("button"); b.type = "button"; b.className = "btn gw-lesen-auf"; b.dataset.lesen = "chapter";
  b.innerHTML = `<i class="ti ti-book-2" aria-hidden="true"></i> Kapitel lesen`;
  b.disabled = !n;
  b.title = n ? (n === 1 ? "Den Abschnitt dieses Kapitels als Dokument lesen" : `Alle ${n} Abschnitte dieses Kapitels als ein Dokument lesen`) : "Dieses Kapitel hat noch keine Abschnitte.";
  const hint = document.createElement("span"); hint.className = "dim";
  hint.textContent = n ? "Alle Abschnitte in einem Dokument, mit Bildern und Hinweisen." : "Noch keine Abschnitte.";
  bar.appendChild(b); bar.appendChild(hint);
  const ziel = wrap.querySelector("[data-gw-sections]") || wrap;
  ziel.insertBefore(bar, ziel.firstChild);
}
function lesenKnopfAbschnitt(root){
  const wrap = root && root.querySelector ? root.querySelector("#gw-abschnitt") : null;
  if (!wrap || wrap.querySelector("[data-lesen='section']")) return;
  const bilder = wrap.querySelector('.gw-sq[data-a="view.images"]'), row = bilder && bilder.parentElement;
  if (!row) return;
  const b = document.createElement("button"); b.type = "button"; b.className = "btn gw-lesen-auf";
  b.dataset.lesen = "section"; b.dataset.section = wrap.dataset.sectionId || "";
  b.innerHTML = `<i class="ti ti-book-open" aria-hidden="true"></i> Abschnitt lesen`;
  b.title = "Diesen Abschnitt als Lesetext öffnen, mit Bildern und Hinweisen";
  row.insertBefore(b, bilder.nextSibling);
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {lesen:lesenView});
{ const prev = GW_PORTS.afterRender;
  GW_PORTS.afterRender = (name, root) => {
    if (prev) prev(name, root);
    if (name === "kapitelansicht") lesenKnopfKapitel(root);
    else if (name === "abschnitt-bearbeiten") lesenKnopfAbschnitt(root);
  }; }
if (typeof document !== "undefined" && document.addEventListener){
  document.addEventListener("selectionchange", () => {
    if (!LESEN.d || !$("gw-lesen")) return;
    clearTimeout(LESEN.timer); LESEN.timer = setTimeout(lesenSelZeigen, 120);
  });
  document.addEventListener("click", async ev => {
    const b = ev.target && ev.target.closest && ev.target.closest("[data-lesen]"); if (!b || b.disabled) return;
    const act = b.dataset.lesen;
    if (act === "chapter" || act === "section"){          // Einstieg aus Kapitel- und Abschnittsansicht
      if (!lesenVorWechsel()) return;
      const kap = b.closest("#gw-kapitel");
      return show("lesen", act === "chapter" ? {kind:"chapter", id:(kap && kap.dataset.chapterId) || ""} : {kind:"section", id:b.dataset.section || ""});
    }
    if (!LESEN.d || !$("gw-lesen")) return;               // alles Weitere gehört zur offenen Leseansicht
    if (act === "zurueck" && LESEN.t) return show(LESEN.t.back.view, LESEN.t.back.arg);
    if (act === "bearbeiten" && LESEN.t) return show(LESEN.t.back.view, LESEN.t.back.arg);
    if (act === "sel-weg"){ LESEN.sel = null; const bar = $("gw-lesen-sel"); if (bar) bar.hidden = true; return; }
    if (act === "bemerkung") return lesenBemerkung();
    if (act === "form-zu"){ const f = b.closest(".gw-lesen-form"); if (f) f.remove(); return; }
    if (act === "form-speichern"){ const f = b.closest(".gw-lesen-form"), row = f && lesenRow(f.dataset.sid); if (row) await lesenSpeichern(row, f); return; }
    const sec = b.closest("[data-sid]"), row = sec && lesenRow(sec.dataset.sid);
    if (!row) return;
    if (act === "hw-done" || act === "hw-reopen") return lesenHinweisStand(row, b.dataset.hwid, act === "hw-done" ? "done" : "open");
    if (act === "hw-jump"){
      const m = sec.querySelector(`mark[data-hwid="${b.dataset.hwid}"]`);
      if (m && m.scrollIntoView) m.scrollIntoView({block:"center"});
      else lesenMeldung("info", "Die markierte Stelle ist im heutigen Text nicht eindeutig zugeordnet.");
      return;
    }
  });
}
