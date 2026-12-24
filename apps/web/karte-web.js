/* ---------- Karte der Schauplätze (#1873 B, view.map) ----------
   „Karte zeigen“ zeigt die Orte aus story/places.yml mit ihrer Lage und die Stationen aus story/chronology.yml
   („wer war wann wo“). Die App rechnet dasselbe wie scripts/places_map.py (Web-Mercator, Gradnetz, Maßstab,
   Unschärfekreis aus `accuracy`, Route je Figur, Orte ohne Koordinate getrennt) und zeichnet das SVG selbst:
   das Widget „karte“ der Oberfläche erwartet ein fertiges SVG aus Python. Ohne KI, ohne Netz, ohne Kartenkacheln.
   Filter je Figur, Kapitel und Zeitraum wie bei `places_map.py text`; nur lesend. */
const KT_SOURCE_COLOR = {confirmed:"#2f6f4e", text:"#3d6fa8", derived:"#a8782f", estimate:"#8a4fa8"};
const KT_SOURCE_TEXT = {confirmed:"bestätigt", text:"aus der Vorlage", derived:"hergeleitet", estimate:"geschätzt"};
const KT_ROUTE_COLORS = ["#c0392b", "#1f77b4", "#2ca02c", "#9467bd", "#e67e22", "#17becf", "#8c564b", "#d62728"];
const KT_EARTH_M = 6371008.8, KT_UNIT_M = {m:1, km:1000, sm:1852};
const KT = {character:"", chapter:"", from:"", to:""};
const ktM = (v, u) => Number(v || 0) * (KT_UNIT_M[u || "m"] || 1);
/* Web-Mercator wie places_map.merc; auf ±85° begrenzt. */
const ktMerc = lat => Math.log(Math.tan(Math.PI / 4 + (Math.max(Math.min(lat, 85), -85) * Math.PI / 180) / 2));
/* Nächstkleinere runde Zahl aus 1, 2, 5 · 10^n (places_map.nice). */
function ktNice(value, steps){
  if (!(value > 0)) return 1;
  const exp = Math.floor(Math.log10(value)); let best = Math.pow(10, exp);
  for (const s of steps || [1, 2, 5]) if (s * Math.pow(10, exp) <= value) best = s * Math.pow(10, exp);
  return best;
}
const ktCoord = pos => {   // 45°40,0′ N, 13°23,0′ E wie places_map.coord_text
  const one = (v, p, n) => { const a = Math.abs(v); let deg = Math.floor(a), mins = Math.round((a - deg) * 600) / 10; if (mins >= 60){ deg += 1; mins = 0; } return `${deg}°${mins.toFixed(1).padStart(4, "0").replace(".", ",")}′ ${v >= 0 ? p : n}`; };
  return `${one(pos.lat, "N", "S")}, ${one(pos.lon, "E", "W")}`;
};
const ktAccuracy = pos => pos.accuracy == null || pos.accuracy === "" ? "" : `±${String(pos.accuracy).replace(".", ",")} ${pos.accuracy_unit || "m"}`;
function ktChapterSections(cfg, chapterId){
  const ch = ((cfg.structure || {}).chapters || []).find(c => c.id === chapterId);
  return ch ? new Set([chapterId].concat((ch.sections || []).map(s => s.id))) : null;
}
/* --from/--to wie places_map.parse_bound: Datum (Jahr, Monat, Tag) oder Erzähltag. Ergebnis: [früh, spät] in ms. */
function ktBound(text, upper){
  const s = String(text == null ? "" : text).trim().replace("−", "-"); if (!s) return null;
  if (/^-?\d+$/.test(s) && (s.startsWith("-") || s.length < 4)){ const d = TL_BASE + Number(s) * TL_DAY; return [d, d]; }
  const iv = tlInterval(s); return iv ? (upper ? iv[1] : iv[0]) : null;
}
/* Orte und Stationen filtern (places_map.select): mit Lage, ohne Lage, Stationen [Eintrag, Ort, Beginn, Ende]. */
function ktSelect(places, entries, cfg, opt){
  opt = opt || {};
  const byId = new Map(places.map(p => [p.id, p])), byName = new Map();
  places.forEach(p => [p.name].concat(p.aliases || []).forEach(n => { const k = String(n || "").trim().toLowerCase(); if (k && !byName.has(k)) byName.set(k, p); }));
  const find = ref => byId.get(ref) || byName.get(String(ref || "").trim().toLowerCase()) || null;
  const lo = ktBound(opt.from), hi = ktBound(opt.to, true), secs = opt.chapter ? ktChapterSections(cfg, opt.chapter) : null;
  const stations = [];
  for (const e of entries.slice().sort(tlSort)){
    const place = find(e.place); if (!place) continue;
    if (opt.character && !(e.characters || []).includes(opt.character)) continue;
    if (opt.chapter && e.chapter !== opt.chapter) continue;
    const [start, end] = tlBounds(e);
    if (lo || hi){
      if (!start) continue;
      const last = end ? end[1] : (lo && !hi ? start[1] : Infinity);
      if ((hi && start[0] > hi) || (lo && last < lo)) continue;
    }
    stations.push([e, place, start, end]);
  }
  const used = new Set(stations.map(s => s[1].id));
  let shown = places;
  if (opt.character || lo || hi) shown = places.filter(p => used.has(p.id));
  else if (opt.chapter) shown = places.filter(p => used.has(p.id) || (secs && (p.sections || []).some(x => secs.has(x))));
  const hasPos = p => p.position && typeof p.position === "object" && Number.isFinite(Number(p.position.lat)) && Number.isFinite(Number(p.position.lon));
  return {withPos:shown.filter(hasPos), without:shown.filter(p => !hasPos(p)), stations};
}
/* Route je Figur (places_map.routes): Orte mit Lage in zeitlicher Reihenfolge, gleicher Ort hintereinander einmal. */
function ktRoutes(stations, character){
  const out = new Map();
  for (const [e, place, start] of stations){
    if (!start || !place.position) continue;
    for (const c of e.characters || []){
      if (character && c !== character) continue;
      const seq = out.get(c) || []; if (!seq.length || seq[seq.length - 1].id !== place.id) seq.push(place);
      out.set(c, seq);
    }
  }
  return [...out.entries()].filter(([, seq]) => seq.length > 1);
}
/* Gemeinsame Projektion (places_map.map_layout): X/Y, Ränder, Maßstab, Gradnetz. */
function ktLayout(places, width){
  if (!places.length) return null;
  width = width || 900;
  let lats = places.map(p => Number(p.position.lat)), lons = places.map(p => Number(p.position.lon));
  let lat0 = Math.min(...lats), lat1 = Math.max(...lats), lon0 = Math.min(...lons), lon1 = Math.max(...lons);
  const span = Math.max(lat1 - lat0, (lon1 - lon0) * Math.cos((lat0 + lat1) / 2 * Math.PI / 180), 0.02);
  const pad = span * 0.15, cosC = Math.max(Math.cos((lat0 + lat1) / 2 * Math.PI / 180), 0.1);
  lat0 = Math.max(lat0 - pad, -85); lat1 = Math.min(lat1 + pad, 85);
  lon0 -= pad / cosC; lon1 += pad / cosC;
  if (lat1 - lat0 < span){ const mid = (lat0 + lat1) / 2; lat0 = mid - span / 2; lat1 = mid + span / 2; }
  if (lon1 - lon0 < span / cosC){ const mid = (lon0 + lon1) / 2; lon0 = mid - span / cosC / 2; lon1 = mid + span / cosC / 2; }
  const xSpan = (lon1 - lon0) * Math.PI / 180, ySpan = ktMerc(lat1) - ktMerc(lat0), margin = 40, inner = width - 2 * margin;
  let k = inner / xSpan;
  const heightInner = Math.min(Math.max(ySpan * k, 260), 900);
  if (ySpan) k = Math.min(k, heightInner / ySpan);
  const offX = margin + (inner - xSpan * k) / 2, offY = margin + (heightInner - ySpan * k) / 2;
  return {X:lon => offX + (lon - lon0) * Math.PI / 180 * k, Y:lat => offY + (ktMerc(lat1) - ktMerc(lat)) * k,
    width, height: Math.round(heightInner + 2 * margin + 20), margin, inner, k, lat0, lat1, lon0, lon1, midLat:(lat0 + lat1) / 2};
}
/* Karte als SVG (places_map.svg_map): Gradnetz, Maßstab, Unschärfekreise, Routen, Orte. */
function ktSvg(places, routeMap, names, width){
  const layout = ktLayout(places, width); if (!layout) return "";
  const {X, Y, margin, inner, k, lat0, lat1, lon0, lon1} = layout, width2 = layout.width, height = layout.height;
  const e = x => esc(String(x == null ? "" : x));
  const degLabel = (v, p, n) => { let t = String(Math.abs(v).toFixed(4)).replace(/0+$/, "").replace(/\.$/, ""); return `${t.replace(".", ",")}° ${v >= 0 ? p : n}`; };
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width2} ${height}" role="img" aria-label="Karte der Schauplätze" font-family="system-ui,sans-serif">`,
    `<rect x="0" y="0" width="${width2}" height="${height}" fill="#f7f8fa"/>`];
  const step = ktNice(Math.max(lat1 - lat0, lon1 - lon0) / 5);
  for (let g = Math.ceil(lat0 / step) * step; g <= lat1; g += step){
    const y = Y(g);
    parts.push(`<line x1="${margin}" y1="${y.toFixed(1)}" x2="${width2 - margin}" y2="${y.toFixed(1)}" stroke="#dde1e6"/><text x="${margin - 4}" y="${(y + 3).toFixed(1)}" font-size="10" text-anchor="end" fill="#777">${degLabel(g, "N", "S")}</text>`);
  }
  for (let g = Math.ceil(lon0 / step) * step; g <= lon1; g += step){
    const x = X(g);
    parts.push(`<line x1="${x.toFixed(1)}" y1="${margin}" x2="${x.toFixed(1)}" y2="${height - margin - 20}" stroke="#dde1e6"/><text x="${x.toFixed(1)}" y="${margin - 6}" font-size="10" text-anchor="middle" fill="#777">${degLabel(g, "E", "W")}</text>`);
  }
  const mPerPx = KT_EARTH_M * Math.cos(layout.midLat * Math.PI / 180) / k, barM = ktNice(mPerPx * inner / 5), barPx = barM / mPerPx, by = height - margin + 2;
  parts.push(`<line x1="${margin}" y1="${by}" x2="${(margin + barPx).toFixed(1)}" y2="${by}" stroke="#333" stroke-width="3"/><text x="${margin}" y="${by + 14}" font-size="10" fill="#333">${barM >= 1000 ? `${barM / 1000} km` : `${barM} m`}</text>`);
  routeMap.forEach(([c, seq], n) => {
    const color = KT_ROUTE_COLORS[n % KT_ROUTE_COLORS.length], pts = seq.map(p => `${X(Number(p.position.lon)).toFixed(1)},${Y(Number(p.position.lat)).toFixed(1)}`).join(" ");
    parts.push(`<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-opacity="0.8" stroke-linejoin="round"><title>${e(names.get(c) || c)}</title></polyline>`);
  });
  for (const p of places){
    const pos = p.position, x = X(Number(pos.lon)), y = Y(Number(pos.lat)), src = pos.source || null;
    const color = KT_SOURCE_COLOR[src] || "#666666", acc = pos.accuracy == null || pos.accuracy === "" ? 0 : ktM(pos.accuracy, pos.accuracy_unit);
    const rAcc = acc * k / (KT_EARTH_M * Math.max(Math.cos(Number(pos.lat) * Math.PI / 180), 0.01));
    const tip = `<title>${e(p.name)}: ${e(ktCoord(pos))} · ${e(KT_SOURCE_TEXT[src] || "Herkunft offen")} ${e(ktAccuracy(pos))}</title>`;
    if (rAcc >= 3) parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${Math.min(rAcc, width2).toFixed(1)}" fill="${color}" fill-opacity="0.12" stroke="${color}" stroke-opacity="0.4"/>`);
    parts.push(src === "estimate" || !src ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#fff" stroke="${color}" stroke-width="2" stroke-dasharray="2 2">${tip}</circle>`
      : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${color}">${tip}</circle>`);
    parts.push(`<text x="${(x + 8).toFixed(1)}" y="${(y + 4).toFixed(1)}" font-size="12" fill="#222">${e(p.name)}</text>`);
  }
  parts.push("</svg>");
  return parts.join("");
}
async function ktYaml(path){ try { return window.jsyaml.load((await getFile(path, S.readRef, true)).text) || null; } catch (e) { return null; } }
async function karteData(opt){
  opt = Object.assign({}, KT, opt || {});
  const pl = (await ktYaml("story/places.yml")) || {}, ch = (await ktYaml("story/chronology.yml")) || {};
  const places = ((pl.places) || []).filter(p => p && p.id), entries = ((ch.entries) || []).filter(e => e && e.id);
  const names = new Map(((S.cfg.characters) || []).filter(c => c && c.id).map(c => [c.id, c.name || c.id]));
  const sel = ktSelect(places, entries, S.cfg || {}, opt), routeMap = ktRoutes(sel.stations, opt.character);
  const chapters = ((S.cfg.structure || {}).chapters || []);
  const chapterLabel = id => { const n = chapters.findIndex(c => c.id === id); return n < 0 ? (id || "") : `${n + 1}: ${chapters[n].title || ""}`; };
  const stations = sel.stations.map(([en, place, start]) => ({when:tlLabel(en), where:place.name || place.id, who:(en.characters || []).map(c => names.get(c) || c).join(", "),
    what:en.what || "", chapter:chapterLabel(en.chapter), hasPos:!!(place.position && place.position.lat != null)}));
  const routes = routeMap.map(([c, seq], n) => ({name:names.get(c) || c, color:KT_ROUTE_COLORS[n % KT_ROUTE_COLORS.length], places:seq.map(p => p.name || p.id).join(" → ")}));
  return {places:sel.withPos.map(p => ({id:p.id, name:p.name || p.id, position:ktCoord(p.position), source:KT_SOURCE_TEXT[p.position.source] || "Herkunft offen",
      accuracy:ktAccuracy(p.position), note:p.position.note || ""})), without:sel.without.map(p => ({id:p.id, name:p.name || p.id})),
    stations, routes, svg:ktSvg(sel.withPos, routeMap, names, 900),
    counts:{withPos:sel.withPos.length, without:sel.without.length, stations:sel.stations.length}};
}
async function karteView(){
  if (!S.book){ S.msg = {kind:"info", html:esc("Die Karte gehört zu einem Buch. Öffne zuerst ein Buch.")}; return show("library"); }
  S.chap = null; S.sec = null; crumbs(); busy("Karte wird gerechnet …");
  try {
    const d = await karteData(), chars = ((S.cfg.characters) || []).filter(c => c && c.id), chapters = ((S.cfg.structure || {}).chapters || []);
    const opt = (v, label, on) => `<option value="${esc(v)}" ${on ? "selected" : ""}>${esc(label)}</option>`;
    const filter = `<div class="row" style="gap:10px;flex-wrap:wrap;margin:6px 0">
      <select class="in" data-kt="character" style="max-width:220px">${opt("", "alle Figuren", !KT.character)}${chars.map(c => opt(c.id, c.name || c.id, KT.character === c.id)).join("")}</select>
      <select class="in" data-kt="chapter" style="max-width:240px">${opt("", "alle Kapitel", !KT.chapter)}${chapters.map((c, i) => opt(c.id, `${i + 1}: ${c.title || ""}`, KT.chapter === c.id)).join("")}</select>
      <input class="in" data-kt="from" value="${esc(KT.from)}" placeholder="von (1944, 1944-05 oder Tag −3)" style="max-width:220px">
      <input class="in" data-kt="to" value="${esc(KT.to)}" placeholder="bis" style="max-width:140px">
      <button class="btn" data-kt-apply>Filter anwenden</button></div>`;
    const list = rows => rows.length ? `<table class="kv">${rows.join("")}</table>` : "";
    const legend = `<p class="legend" style="font-size:var(--font-12);margin:6px 0">Herkunft der Koordinate: ${Object.keys(KT_SOURCE_COLOR).map(s => `<span style="color:${KT_SOURCE_COLOR[s]}">${s === "estimate" ? "◌" : "●"} ${esc(KT_SOURCE_TEXT[s])}</span>`).join(" · ")}${d.routes.length ? `<br>Routen: ${d.routes.map(r => `<span style="color:${r.color}">━ ${esc(r.name)}</span>`).join(" · ")}` : ""}</p>`;
    const html = `<div class="one"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:var(--font-20)">Karte der Schauplätze<span class="dim" style="font-size:var(--font-14);font-weight:400"> · ${esc(S.book.title_short || S.book.title || "")}</span></b><span><button class="btn" data-act="view.timeline">Zeitleiste</button> <button class="btn" data-go="project">Zurück</button></span></div>${msgBox()}
      <section class="card"><b>${plural(d.counts.withPos, "Ort", "Orte")} mit Lage · ${plural(d.counts.without, "Ort", "Orte")} ohne Koordinate · ${plural(d.counts.stations, "Station", "Stationen")}</b>${filter}
        ${d.svg ? `<div style="margin-top:8px">${d.svg}</div>` : `<p class="dim">Noch kein Ort mit Koordinate (<code>position</code> in <code>story/places.yml</code>).</p>`}${legend}
        <p class="dim" style="font-size:var(--font-12)">Erzeugt aus <code>story/places.yml</code> und <code>story/chronology.yml</code>; Arbeitsmittel, nie Teil des Buchs. Nur bestätigte Koordinaten hat der Autor geprüft.</p></section>
      ${d.places.length ? `<section class="card"><b>Orte mit Lage</b>${list(d.places.map(p => `<tr><td><b>${esc(p.name)}</b> <span class="dim">${esc(p.id)}</span></td><td>${esc(p.position)}<div class="dim">${esc([p.source, p.accuracy, p.note].filter(Boolean).join(" · "))}</div></td></tr>`))}</section>` : ""}
      ${d.without.length ? `<section class="card"><b>Ohne Koordinate</b><p class="dim" style="margin:6px 0">${d.without.map(p => `${esc(p.name)} <span class="dim">${esc(p.id)}</span>`).join(", ")}</p></section>` : ""}
      ${d.stations.length ? `<section class="card"><b>Wer war wann wo</b>${list(d.stations.map(s => `<tr><td>${esc(s.when)}</td><td><b>${esc(s.where)}</b>${s.hasPos ? "" : ' <span class="dim">(keine Lage)</span>'}<div class="dim">${esc([s.who, s.what, s.chapter].filter(Boolean).join(" · "))}</div></td></tr>`))}</section>` : '<section class="card"><b>Wer war wann wo</b><p class="dim">Keine Stationen: Einträge der Chronologie mit <code>place</code> fehlen.</p></section>'}
      ${d.routes.length ? `<section class="card"><b>Routen</b>${list(d.routes.map(r => `<tr><td><span style="color:${r.color}">━</span> <b>${esc(r.name)}</b></td><td>${esc(r.places)}</td></tr>`))}
        <p class="dim" style="font-size:var(--font-12);margin:6px 0">Eine Route verbindet nur Orte mit Koordinate; eine Station ohne Lage fehlt in der Linie, der Ort steht oben unter „Ohne Koordinate“.</p></section>` : ""}</div>`;
    $("app").innerHTML = html; crumbs(); window.scrollTo(0, 0);
  } catch (e) { S.msg = {kind:"err", html:"<b>Die Karte ließ sich nicht laden.</b> " + esc(errText(e))}; return show("project"); }
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {karte:karteView});
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"view.map": d => { const o = d || {}; KT.character = String(o.character || ""); KT.chapter = String(o.chapter || ""); KT.from = String(o.from || ""); KT.to = String(o.to || ""); return karteView(); }});
document.addEventListener("click", ev => {
  const b = ev.target.closest && ev.target.closest("[data-kt-apply]"); if (!b) return;
  ev.preventDefault();
  document.querySelectorAll("[data-kt]").forEach(el => { KT[el.dataset.kt] = el.value.trim(); });
  return karteView();
});
