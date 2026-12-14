/* ---------- Schreibziele und Fortschritt (#656) ----------
   Die Rohzahlen stehen in library.json (progress: words, sections, history, goals). Die App rechnet
   Rest, nötiges und tatsächliches Tempo beim Anzeigen aus; so veraltet die Datei nicht durch den Kalender.
   Bücherregal und Projektübersicht bekommen eine kleine Karte mit Verlaufskurve. Keine Erinnerungen. */
function goalNumber(n){ return fmtNum(Math.max(0, Math.round(+n || 0))); }
function goalDate(iso){ return deDate(iso || ""); }
function goalStats(progress, goals, now){
  const p = progress || {}, g = goals || p.goals || {}, words = +p.words || 0;
  const points = (p.history || []).filter(x => x && x.date).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const day = now ? new Date(now) : new Date(), iso = d => d.toISOString().slice(0, 10);
  const before = days => { const cut = new Date(day); cut.setDate(cut.getDate() - days); const key = iso(cut);
    const earlier = points.filter(x => String(x.date) <= key); return earlier.length ? earlier[earlier.length - 1] : (points[0] || null); };
  const week = before(7), month = before(28);
  const actualDay = week ? Math.max(0, Math.round((words - (+week.words || 0)) / 7)) : 0;
  const actualWeek = month ? Math.max(0, Math.round((words - (+month.words || 0)) / 4)) : 0;
  const target = +g.words > 0 ? +g.words : null;
  const remaining = target ? Math.max(0, target - words) : null;
  const percent = target ? Math.min(100, Math.round(100 * words / target)) : null;
  let days = null;
  if (g.deadline){ const end = new Date(String(g.deadline) + "T00:00:00Z"); if (!Number.isNaN(end.getTime())) days = Math.ceil((end - day) / 86400000); }
  let neededDay = null, neededWeek = null;
  if (remaining != null && days != null && days > 0){ neededDay = Math.ceil(remaining / days); neededWeek = Math.ceil(remaining / (days / 7)); }
  else if (remaining != null && days != null) neededDay = remaining;
  else if (+g.words_per_day > 0){ neededDay = +g.words_per_day; neededWeek = neededDay * 7; }
  else if (+g.words_per_week > 0){ neededWeek = +g.words_per_week; neededDay = Math.ceil(neededWeek / 7); }
  let state = "none";
  if (target && words >= target) state = "done";
  else if (days != null && days < 0 && (remaining || 0) > 0) state = "overdue";
  else if (neededDay != null && actualDay >= neededDay) state = "on_track";
  else if (neededWeek != null && actualWeek >= neededWeek) state = "on_track";
  else if (neededDay != null || neededWeek != null) state = "behind";
  else if (target || g.deadline) state = "open";
  const stateText = {done:"Ziel erreicht", overdue:"überfällig", on_track:"im Plan", behind:"hinter dem Plan", open:"Ziel offen", none:"kein Ziel"}[state];
  const label = g.label || "Schreibziel", pieces = [];
  if (target){ pieces.push(`${label}: ${goalNumber(target)} Wörter` + (g.deadline ? ` bis ${goalDate(g.deadline)}` : ""));
    if (remaining != null) pieces.push(`noch ${goalNumber(remaining)}`); }
  else if (g.deadline) pieces.push(`${label} bis ${goalDate(g.deadline)}`);
  else pieces.push(`${goalNumber(words)} Wörter`);
  if (neededDay != null && state !== "overdue") pieces.push(`nötig ${goalNumber(neededDay)}/Tag`);
  pieces.push(`aktuell ${goalNumber(actualDay)}/Tag`);
  if (state === "overdue") pieces.push(stateText);
  return {text:pieces.join(" · "), state, stateText, label, target, remaining, percent,
    neededDay, neededWeek, actualDay, actualWeek, words, deadline:g.deadline || "", sections:p.sections || {}, history:points};
}
function goalSpark(history){
  const points = (history || []).filter(x => x && x.date); if (points.length < 2) return "";
  const w = 120, h = 28, pad = 2, values = points.map(x => +x.words || 0), lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1, step = (w - 2 * pad) / (points.length - 1);
  const line = values.map((v, i) => `${(pad + i * step).toFixed(1)},${(h - pad - (v - lo) / span * (h - 2 * pad)).toFixed(1)}`).join(" ");
  return `<svg class="gw-goal-spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${line}"></polyline></svg>`;
}
function goalBox(progress, goals, compact){
  if (!progress) return "";
  const st = goalStats(progress, goals);
  const bar = st.percent == null ? "" : `<div class="gw-goal-bar" title="${st.percent}%"><i style="width:${st.percent}%"></i></div>`;
  return `<div class="gw-goal ${esc(st.state)}" data-gw-goal="1"><div class="gw-goal-head"><b>${esc(st.label)}</b>`
    + `<span class="dim">${esc(st.stateText)}</span></div>${bar}<div class="gw-goal-meta">${esc(st.text)}</div>`
    + (compact ? "" : goalSpark(st.history)) + `</div>`;
}
function goalShelf(root){
  const books = ((S.lib && S.lib.books) || []), byBranch = new Map(books.map(b => [b.branch, b]));
  (root.querySelectorAll ? root.querySelectorAll(".gw-card") : []).forEach(card => {
    const book = card.querySelector(".gw-book"), b = book && byBranch.get(book.dataset.branch);
    if (!b || !b.progress || card.querySelector("[data-gw-goal]")) return;
    card.insertAdjacentHTML("beforeend", goalBox(b.progress, b.progress.goals));
  });
}
function goalProject(root){
  const d = S.projectGoal;
  if (!d || !d.PROGRESS || root.querySelector("[data-gw-goal]")) return;
  root.insertAdjacentHTML("beforeend", goalBox(d.PROGRESS, d.GOALS));
}
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
  if (prev) prev(name, root);
  if (name === "buecherregal") goalShelf(root);
  if (name === "projektuebersicht") goalProject(root);
}; }
