/* ---------- Zeitleiste (#951, view.timeline) ----------
   „Zeitleiste zeigen“ in der Projektübersicht zeigt die Chronologie des Buchs (story/chronology.yml) mit dem Widget „zeitleiste“ aus ghostwriter-ui.
   Die Daten entstehen im Browser wie in scripts/chronology.py widget_values(): Einträge nach Datum geordnet, Spur je Figur, Kapitelband, Erzählzeit (epoch, day, time).
   Nur lesend. Die Prüfung der Daten (Überschneidungen, Lücken, Widersprüche) läuft weiter im Chat („Chronologie prüfen“); hier gibt es keine Hinweise (Block FINDINGS bleibt leer). */
const TL_BASE = Date.UTC(2001, 0, 1), TL_DAY = 86400000;
const tlMs = (y, m, d) => { const x = new Date(0); x.setUTCFullYear(y, m - 1, d); return x.getTime(); };
const tlIso = ms => new Date(ms).toISOString().slice(0, 10);
const tlText = v => v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? "" : String(v).trim();
/* „1944“ → 1.1.–31.12.1944, „1944-05“ → Mai, „1944-05-12“ → der Tag; leer oder unlesbar → null. Ergebnis: [früh, spät] als Millisekunden */
function tlInterval(v){
  const t = tlText(v); if (!t) return null; const p = t.split("-").map(Number); if (!p.length || p.some(x => !Number.isInteger(x))) return null;
  if (p.length === 1) return [tlMs(p[0], 1, 1), tlMs(p[0], 12, 31)];
  if (p.length === 2) return [tlMs(p[0], p[1], 1), tlMs(p[0], p[1] + 1, 0)];
  const d = tlMs(p[0], p[1], p[2]); return [d, d];
}
const tlRel = e => Number.isInteger(e.day);
const tlDayIv = n => { const d = TL_BASE + n * TL_DAY; return [d, d]; };
const tlDayLabel = n => n === 0 ? "Tag 0" : `Tag ${n > 0 ? "+" : "−"}${Math.abs(n)}`;
function tlBounds(e){   // [Beginn, Ende]; Ende null = offen; beides null = ohne Datum
  if (tlRel(e)){ const s = tlDayIv(e.day); return e.kind === "span" ? [s, Number.isInteger(e.day_to) ? tlDayIv(e.day_to) : null] : [s, s]; }
  if (e.kind === "span") return [tlInterval(e.from), tlInterval(e.to)];
  const d = tlInterval(e.date); return [d, d];
}
function tlSort(a, b){
  const sa = tlBounds(a)[0], sb = tlBounds(b)[0];
  if (!sa !== !sb) return sa ? -1 : 1;   // ohne Datum ans Ende
  if (sa && (sa[0] !== sb[0] || sa[1] !== sb[1])) return sa[0] - sb[0] || sa[1] - sb[1];
  return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
}
function tlLabel(e){
  const timeText = x => x.time ? x.time + (x.time_to ? "–" + x.time_to : "") : "";
  if (tlRel(e)){
    let t = tlDayLabel(e.day);
    if (e.kind === "span" && Number.isInteger(e.day_to)) t += "–" + tlDayLabel(e.day_to).split(" ").slice(1).join(" ");
    if (e.date_text) t += " · " + e.date_text; else if (e.time) t += ", " + timeText(e);
    return (e.estimated ? "~" : "") + t;
  }
  let t;
  if (e.date_text) t = e.date_text; else if (e.kind === "span") t = `${tlText(e.from) || "?"}–${tlText(e.to)}`; else t = tlText(e.date) || "ohne Datum";
  return (e.estimated && !e.date_text ? "~" : "") + t;
}
/* Minuten im Tag für Zeitpunkte der Erzählzeit (#394): mit `time` die Uhrzeit, sonst gleichmäßig zwischen den Nachbarn desselben Tags */
function tlDayMinutes(list){
  const days = new Map(), out = new Map();
  for (const e of list.slice().sort(tlSort)){ if (e.kind === "span") continue; const k = tlBounds(e)[0][0]; if (!days.has(k)) days.set(k, []); days.get(k).push(e); }
  for (const items of days.values()){
    const known = items.map(e => e.time ? +String(e.time).slice(0, 2) * 60 + +String(e.time).slice(3, 5) : null);
    let i = 0;
    while (i < items.length){
      if (known[i] !== null){ out.set(items[i].id, known[i]); i++; continue; }
      let j = i; while (j < items.length && known[j] === null) j++;
      const lo = i ? known[i - 1] : 0, hi = Math.max(j < items.length ? known[j] : 1440, lo);
      for (let k = i, n = 1; k < j; k++, n++) out.set(items[k].id, lo + (hi - lo) * n / (j - i + 1));
      i = j;
    }
  }
  return out;
}
async function tlYaml(path){ try { return window.jsyaml.load((await getFile(path, S.readRef, true)).text) || null; } catch (e) { return null; } }
async function timelineData(){
  const data = (await tlYaml("story/chronology.yml")) || {entries:[]}, pl = await tlYaml("story/places.yml");
  const names = new Map((S.cfg.characters || []).filter(c => c && c.id).map(c => [c.id, c.name || c.id]));
  const places = new Map((((pl && pl.places) || []).filter(x => x && x.id)).map(x => [x.id, x.name || x.id]));
  const entries = (data.entries || []).filter(e => e && e.id).sort(tlSort);
  const chapters = new Map(((S.cfg.structure || {}).chapters || []).map((c, n) => [c.id, [n + 1, c.title]]));
  const dayMin = tlDayMinutes(entries.filter(e => tlBounds(e)[0] && tlRel(e)));
  const lanes = [], band = new Map(), rows = [];
  for (const e of entries){
    const [start, end] = tlBounds(e), keys = (e.characters || []).length ? e.characters.slice() : ["@none"];
    for (const k of keys) if (!lanes.includes(k)) lanes.push(k);
    const ch = chapters.get(e.chapter), span = e.kind === "span";
    const row = {id:e.id, kind:e.kind, lo:start ? tlIso(start[0]) : "", hi:start ? tlIso(start[1]) : "", end_lo:end && span ? tlIso(end[0]) : "", end_hi:end && span ? tlIso(end[1]) : "",
      open:span && !!start && !end, label:tlLabel(e), what:e.what || "", status:e.status || "", estimated:!!e.estimated, lanes:keys,
      people:(e.characters || []).map(c => names.get(c) || c).join(", "), place:places.get(e.place) || e.place || "", chapter:ch ? `${ch[0]}: ${ch[1]}` : "", source:e.source || "", flag:false};
    if (tlRel(e) && dayMin.has(e.id)) row.minutes = Math.round(dayMin.get(e.id));
    rows.push(row);
    if (ch && start){ const last = (end || start)[1], b = band.get(ch[0]); band.set(ch[0], b ? [Math.min(b[0], start[0]), Math.max(b[1], last)] : [start[0], last]); }
  }
  const json = {entries:rows, lanes:lanes.map(k => ({key:k, label:k === "@none" ? "Ohne Figur" : names.get(k) || k})),
    chapters:[...band.entries()].sort((a, b) => a[0] - b[0]).map(([n, [lo, hi]]) => ({label:"K" + n, lo:tlIso(lo), hi:tlIso(hi)}))};
  if (data.epoch) json.epoch = {base:tlIso(TL_BASE), label:data.epoch.label || ""};
  return {PROJECT_TITLE_SHORT:shortTitle(), COUNT_TEXT:`${plural(entries.length, "Eintrag", "Einträge")}`, TIMELINE_JSON:JSON.stringify(json),
    EMPTY_TEXT:entries.length ? "" : "Noch keine Chronologie. Sie entsteht im Chat aus Figuren, Schauplätzen, Quellen, Recherche und gesicherten Sitzungen; gespeichert wird nur, was du auswählst.", FINDINGS:[]};
}
async function timelineView(){
  if (!S.book){ S.msg = {kind:"info", html:esc("Die Zeitleiste gehört zu einem Buch. Öffne zuerst ein Buch.")}; return show("library"); }
  S.chap = null; S.sec = null; crumbs(); busy("Zeitleiste wird geladen …");
  try {
    const d = await timelineData();
    const hint = d.EMPTY_TEXT ? `<p class="dim" style="margin-top:10px">Gerade im Chat erstellt? Die Zeitleiste liest den Buch-Branch. Ein offenes Änderungspaket musst du zuerst übernehmen: in der Projektübersicht unter „Offene Pakete“, Gesprächssicherungen im Chat mit „Session übernehmen“.</p>` : "";
    return widget("zeitleiste", d, hint + `<p class="dim" style="margin-top:10px">Hinweise zur Chronologie (Überschneidungen, Lücken, Widersprüche) gibt es im Chat mit „Chronologie prüfen“.</p>`);
  }
  catch (e) { S.msg = {kind:"err", html:"<b>Die Zeitleiste ließ sich nicht laden.</b> " + esc(errText(e))}; return show("project"); }
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {timeline:timelineView});
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"view.timeline": () => { S.msg = null; return show("timeline"); }});
