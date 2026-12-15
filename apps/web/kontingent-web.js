/* Sandbox-Kontingent eindeutig (#1319): verbraucht und frei getrennt nennen.
   Die Sperrlogik bleibt in einstellungen-web.js; hier wird nur die Anzeige präzisiert. */
function kontingentWerte(q){
  const n = v => v == null || v === "" ? null : (Number.isFinite(Number(v)) ? Number(v) : null);
  const limit = n(q && (q.daily_limit != null ? q.daily_limit : q.limit));
  let used = n(q && (q.used_today != null ? q.used_today : q.used));
  let remaining = n(q && (q.remaining != null ? q.remaining : q.remaining_runs));
  if (used == null && remaining != null && limit != null) used = limit - remaining;
  if (remaining == null && used != null && limit != null) remaining = limit - used;
  return {limit, used, remaining};
}
function ohQuotaRemaining(q){
  const w = kontingentWerte(q);
  return w.remaining != null ? Math.max(0, w.remaining) : null;
}
function ohQuotaText(q){
  const w = kontingentWerte(q);
  if (w.limit == null || w.used == null || w.remaining == null) return "Kontingent unbekannt";
  const reset = typeof ohQuotaReset === "function" ? ohQuotaReset(q) : "";
  return Math.max(0, w.used) + "/" + w.limit + " verbraucht · " + Math.max(0, w.remaining) + " frei" + (reset ? " · Reset: " + reset : "");
}
if (typeof ohQuotaShow === "function"){ try { ohQuotaShow(); } catch (e) {} }
