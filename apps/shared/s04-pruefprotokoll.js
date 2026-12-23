/* ---------- Prüfprotokoll (wie scripts/checks.py) ---------- */
const whenOf = e => (String(e.date || "") + (e.time ? " " + e.time : "")).trim();
function label(kind){ if (kind.startsWith("analysis:")){ const a = kind.slice(9); return ["Analyse " + (ANA[a] || a), ANA_SHORT[a] || "A"]; } return LABEL[kind] || [kind, kind[0].toUpperCase()]; }
function resolve(scope){ const sc = Array.isArray(scope) ? scope : [scope]; return allSecs().filter(({c, s}) => sc.includes("book") || sc.includes(c.id) || sc.includes(s.id)).map(({s}) => s.id); }
function nowDigest(id){ const x = allSecs().find(v => v.s.id === id); const f = x && cached(x.s.path); return f && f.dg; }
function stateOf(e, hit){
  const saved = e.digests || {}, cov = hit.filter(i => i in saved);
  if (!cov.length) return "unknown";
  let unknown = false;
  for (const i of cov){ const n = nowDigest(i); if (!n){ unknown = true; continue; } if (n !== saved[i]) return "changed"; }
  return unknown ? "unknown" : "current";
}
function localize(t){
  const [name, short] = label(t.CK_KIND), mark = MARK[t.CK_RESULT] || "";
  let suf = {changed:"*", unknown:"?"}[t.CK_STATE] || ""; if (mark === "?" && suf === "?") suf = "";
  return Object.assign(t, {CK_LABEL:name, CK_SHORT:short, CK_MARK:mark, CK_RESULT_TEXT:RES[t.CK_RESULT] || t.CK_RESULT, CK_STATE_TEXT:STATE[t.CK_STATE],
    CK_TEXT:`${name}: ${RES[t.CK_RESULT] || t.CK_RESULT}, ${t.CK_WHEN || t.CK_DATE} · ${STATE[t.CK_STATE]}` + (t.CK_PARTIAL ? " · teilweise" : ""),
    CK_TAG:short + mark + suf, CK_PILL:(name + " " + mark + suf).trim()});
}
function touching(unit){ const out = []; S.checks.forEach((e, i) => { const hit = resolve(e.scope || []).filter(x => unit.has(x)); if (hit.length) out.push([i, e, hit]); }); return out; }
function mkTag(e, hit, unit){ return localize({CK_KIND:e.kind, CK_RESULT:e.result, CK_DATE:String(e.date || ""), CK_WHEN:whenOf(e), CK_REPORT:e.report || "", CK_STATE:stateOf(e, hit), CK_PARTIAL:hit.length < unit.size ? "1" : "", CK_ID:String(e.id || ""), CK_NOTE:e.note || ""}); }
const kindOrder = k => { const i = EDITORIAL.indexOf(k); return i < 0 ? 99 : i; };
function tagsFor(ids){
  const unit = new Set(ids); if (!unit.size || !S.checks.length) return [];
  const latest = {};
  for (const [i, e, hit] of touching(unit)){ const r = rankOf(e, i); if (!latest[e.kind] || r >= latest[e.kind][0]) latest[e.kind] = [r, e, hit]; }
  return Object.entries(latest).sort((a, b) => (kindOrder(a[0]) - kindOrder(b[0])) || a[0].localeCompare(b[0])).map(([, v]) => mkTag(v[1], v[2], unit));
}
function supersededBy(hits, k){   // spätere Prüfung derselben Art, die alles abdeckt, was dieser Eintrag in der Einheit prüfte (hits: neueste zuerst)
  const [, e, hit] = hits[k], mine = new Set(hit);
  for (const [, l, lhit] of hits.slice(0, k)) if (l.kind === e.kind && [...mine].every(x => lhit.includes(x))) return l;
  return null;
}
function historyFor(ids){
  const unit = new Set(ids); if (!unit.size || !S.checks.length) return [];
  const hits = touching(unit).sort((a, b) => rankOf(b[1], b[0]).localeCompare(rankOf(a[1], a[0])));
  const seen = new Set(), out = [];
  hits.forEach(([, e, hit], k) => {
    if (!seen.has(e.kind)){ seen.add(e.kind); return; }
    const later = supersededBy(hits, k), sup = later ? (whenOf(later) + " " + (MARK[later.result] || "")).trim() : "", t = mkTag(e, hit, unit);
    t.CK_SUPERSEDED = sup; t.CK_NOTE = sup ? "ersetzt durch spätere Prüfung " + sup + (e.note ? " · " + e.note : "") : (e.note || "");   // wie scripts/checks.py history()
    out.push(t);
  });
  return out;
}
/* Offene Hinweise je Einheit (#362, #437, wie scripts/checks.py open_notes): neuester Eintrag je Prüfart, ein Bericht zählt nur einmal.
   null, wenn kein Eintrag `notes` führt – dann nichts anzeigen statt raten. */
function openNotes(ids){
  const unit = new Set(ids); if (!unit.size || !S.checks.length) return null;
  const latest = {};
  for (const [i, e] of touching(unit)){ const r = rankOf(e, i); if (!latest[e.kind] || r >= latest[e.kind][0]) latest[e.kind] = [r, e]; }
  const perReport = {};
  for (const [r, e] of Object.values(latest)){
    const k = e.report ? "report:" + e.report : "kind:" + e.kind;
    if (!perReport[k] || r >= perReport[k][0]) perReport[k] = [r, e];
  }
  const found = Object.values(perReport).map(([, e]) => e.notes).filter(n => Number.isInteger(n));
  return found.length ? found.reduce((a, b) => a + b, 0) : null;
}
/* Buchweite Prüfungen, deren Text sich seither geändert hat (#538, wie checks.py book_stale). */
function bookStale(){
  if (!S.checks.length) return [];
  const ids = allSecs().map(v => v.s.id), latest = {};
  S.checks.forEach((e, i) => {
    if (!(e.scope || []).includes("book")) return;
    const r = rankOf(e, i);
    if (!latest[e.kind] || r >= latest[e.kind][0]) latest[e.kind] = [r, e];
  });
  return Object.entries(latest).sort((a, b) => a[0].localeCompare(b[0]))
    .filter(([, [, e]]) => stateOf(e, ids) === "changed").map(([kind]) => ({kind, label:label(kind)[0]}));
}
/* „Handlungsbedarf“ je Kapitel (#538, wie checks.py chapter_need_parts): nicht bestanden, seit Prüfung geändert, offene Hinweise. */
function chapterNeedParts(tags, notes){
  const parts = [];
  for (const t of tags || []){
    if (t.CK_RESULT === "failed") parts.push((t.CK_LABEL || label(t.CK_KIND)[0]) + " nicht bestanden");
    else if (t.CK_STATE === "changed") parts.push((t.CK_LABEL || label(t.CK_KIND)[0]) + ": Text seit der Prüfung geändert, neu prüfen");
  }
  if (notes) parts.push(plural(notes, "offener Hinweis", "offene Hinweise"));
  return parts;
}
/* Block `TODO` der Projektübersicht (#593, wie checks.py todo_widget): buchweite Prüfungen zuerst, dann je Kapitel. */
const TODO_MAX = 8;
function todoItems(rows, stale){
  const out = [];
  for (const b of stale || []) out.push({TODO_TEXT:"Buch neu prüfen (" + b.label + ")", TODO_ACTION:"", TODO_ARGS:"{}", TODO_ACTION2:"", TODO_ARGS2:"{}"});
  for (const r of rows){
    const parts = chapterNeedParts(r.CHAPTER_CHECKS, r.CHAPTER_NOTES);
    if (!parts.length) continue;
    out.push({TODO_TEXT:"Kapitel " + r.CHAPTER_NUMBER + ": " + parts.join(" · "), TODO_ACTION:"view.chapter",
      TODO_ARGS:JSON.stringify({chapter_id:r.CHAPTER_ID}), TODO_ACTION2:r.CHAPTER_NOTES ? "view.notes_review" : "", TODO_ARGS2:"{}"});
  }
  return out.slice(0, TODO_MAX);
}
const pick = (list, keys) => JSON.stringify(list.map(t => Object.fromEntries(keys.map(k => [k, t[k] || ""]))));
const J_FULL = ["CK_TAG","CK_PILL","CK_TEXT","CK_RESULT","CK_STATE","CK_REPORT"], J_SLIM = ["CK_TAG","CK_TEXT","CK_RESULT","CK_STATE","CK_REPORT"];
const J_HIST = ["CK_KIND","CK_LABEL","CK_WHEN","CK_DATE","CK_TAG","CK_MARK","CK_TEXT","CK_RESULT","CK_STATE","CK_REPORT","CK_ID","CK_NOTE"];
function recentText(){
  const seen = new Set(), out = [];
  S.checks.map((e, i) => [i, e]).sort((a, b) => rankOf(b[1], b[0]).localeCompare(rankOf(a[1], a[0]))).forEach(([, e]) => { if (seen.has(e.kind) || out.length >= 3) return; seen.add(e.kind); out.push(`${label(e.kind)[0]} ${MARK[e.result] || ""} ${e.date || ""}`.trim()); });
  return out.join(" · ");
}

