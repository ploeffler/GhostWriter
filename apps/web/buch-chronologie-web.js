/* ---------- Buchchronologie: Kalendertage, Sortierung und maßstäbliche Achse auch vor Christus (#1204) ----------
   In `story/chronology.yml` steht die historische Zählung mit Vorzeichen: „0058“ = 58 n. Chr., „-0058“ = 58 v. Chr.
   Ein Jahr 0 gibt es nicht; ISO zählt anders (-0058 wäre dort 59 v. Chr.). Gerechnet wird wie in `scripts/chronology.py`
   mit Tagesnummern (1 = 1.1.1) und der astronomischen Zählung (Jahr 0 = 1 v. Chr.), damit Abstände und Sortierung über
   die Zeitenwende stimmen. Nichts wird in positive Ersatzjahre umgedeutet.
   Die Zeitleiste (`zeitleiste-web.js`) zeigt ihre Grafik noch mit dem Widget „zeitleiste“; dessen Rechnung liest
   Datumsangaben ohne Vorzeichen. Dieses Modul liefert die Rechnung und eine eigene Achse, die v. Chr. richtig
   beschriftet, ohne Jahr 0 und maßstäblich; es ist reine Rechnung ohne eigene Ansicht. */
const GW_CHRONO = (() => {
  const fd = (a, b) => Math.floor(a / b);
  const RX = /^(-?)(\d{4})(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?$/;
  const DIM = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const MONTHS = {de: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
    en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]};
  const MAX_DAY = 3652059;   // wie datetime.date.max, für offene Enden und Einträge ohne Datum
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));

  function leap(y){ return y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0); }
  function daysInMonth(y, m){ return m === 2 && leap(y) ? 29 : DIM[m - 1]; }

  /* Tage seit 1970-01-01 (Howard Hinnant), auch für Jahre ≤ 0; Python teilt abrundend, JS über fd() ebenfalls */
  function daysFromCivil(y, m, d){
    y -= m <= 2 ? 1 : 0;
    const era = fd(y, 400), yoe = y - era * 400,
      doy = fd(153 * (m + (m > 2 ? -3 : 9)) + 2, 5) + d - 1,
      doe = yoe * 365 + fd(yoe, 4) - fd(yoe, 100) + doy;
    return era * 146097 + doe - 719468;
  }
  function civilFromDays(z){
    z += 719468;
    const era = fd(z, 146097), doe = z - era * 146097,
      yoe = fd(doe - fd(doe, 1460) + fd(doe, 36524) - fd(doe, 146096), 365),
      y = yoe + era * 400, doy = doe - (365 * yoe + fd(yoe, 4) - fd(yoe, 100)),
      mp = fd(5 * doy + 2, 153), d = doy - fd(153 * mp + 2, 5) + 1, m = mp + (mp < 10 ? 3 : -9);
    return [y + (m <= 2 ? 1 : 0), m, d];
  }

  const BASE = daysFromCivil(1, 1, 1);
  const ordinal = (y, m, d) => daysFromCivil(y, m, d) - BASE + 1;
  const civil = n => civilFromDays(n - 1 + BASE);

  /* „1944“, „-0058-05“ → {year: astronomisch, month, day}; null bei ungültiger Angabe oder Jahr 0 */
  function parse(text){
    const m = RX.exec(String(text == null ? "" : text).trim());
    if (!m) return null;
    const year = +m[2];
    if (!year) return null;
    const astro = m[1] ? 1 - year : year, month = m[3] ? +m[3] : null, day = m[4] ? +m[4] : null;
    if (day && day > daysInMonth(astro, month)) return null;
    return {year: astro, month, day};
  }

  /* „-0058“ → [1.1., 31.12.58 v. Chr.] als Tagesnummern; leer oder unlesbar → null */
  function interval(text){
    const p = parse(text);
    if (!p) return null;
    if (p.month == null) return [ordinal(p.year, 1, 1), ordinal(p.year, 12, 31)];
    if (p.day == null) return [ordinal(p.year, p.month, 1), ordinal(p.year, p.month, daysInMonth(p.year, p.month))];
    const o = ordinal(p.year, p.month, p.day);
    return [o, o];
  }

  const iso = n => {
    const [y, m, d] = civil(n), p = x => String(x).padStart(2, "0");
    return (y <= 0 ? "-" + String(1 - y).padStart(4, "0") : String(y).padStart(4, "0")) + "-" + p(m) + "-" + p(d);
  };
  const yearLabel = (y, lang) => y > 0 ? String(y) : `${1 - y} ${lang === "en" ? "BC" : "v. Chr."}`;

  /* Datum lesbar: n. Chr. wie gespeichert, v. Chr. als „12. Mai 58 v. Chr.“ bzw. „12 May 58 BC“ */
  function label(text, lang){
    const t = String(text == null ? "" : text).trim();
    if (!t || t[0] !== "-") return t;
    const p = parse(t);
    if (!p) return t;
    const months = MONTHS[lang === "en" ? "en" : "de"], year = yearLabel(p.year, lang);
    if (p.day && p.month) return lang === "en" ? `${p.day} ${months[p.month - 1]} ${year}` : `${p.day}. ${months[p.month - 1]} ${year}`;
    if (p.month) return `${months[p.month - 1]} ${year}`;
    return year;
  }

  /* Zeitraum eines Eintrags [Beginn, Ende]; Ende null = offen; relative Erzählzeit zählt ab `epochDay` */
  function bounds(e, epochDay){
    if (!e) return [null, null];
    if (Number.isInteger(e.day)){
      if (!Number.isInteger(epochDay)) return [null, null];
      const s = [epochDay + e.day, epochDay + e.day];
      return e.kind === "span" ? [s, Number.isInteger(e.day_to) ? [epochDay + e.day_to, epochDay + e.day_to] : null] : [s, s];
    }
    if (e.kind === "span") return [interval(e.from), interval(e.to)];
    const d = interval(e.date);
    return [d, d];
  }

  /* wie scripts/chronology.py sort_key: nach Beginn, dann Ende, dann ID; ohne Datum ans Ende */
  function compare(a, b, epochDay){
    const sa = bounds(a, epochDay)[0], sb = bounds(b, epochDay)[0];
    if (!sa !== !sb) return sa ? -1 : 1;
    if (sa){
      const da = (sa[0] - sb[0]) || (sa[1] - sb[1]);
      if (da) return da;
    }
    return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
  }
  const sort = (list, epochDay) => (list || []).slice().sort((a, b) => compare(a, b, epochDay));

  /* Achsenstriche je Jahr ab dem Beginn: höchstens `max` Striche, Schrittweite aus einer runden Reihe, ohne Jahr 0
     (gleiche Rechnung wie der Export in scripts/chronology.py) */
  function ticks(lo, hi, max){
    const a = civil(lo)[0], b = civil(hi)[0], n = Math.max(1, max || 8);
    const step = [1, 2, 5, 10, 20, 25, 50, 100, 250, 500, 1000, 2000, 5000].find(s => (b - a) / s <= n) || 10000;
    const out = [];
    for (let y = a; y <= b; y += step) if (y !== 0) out.push({day: ordinal(y, 1, 1), year: y, label: yearLabel(y)});
    return out;
  }

  /* Maßstab: Tagesnummer → x zwischen 0 und width; außerhalb begrenzt */
  function scale(lo, hi, width){
    const a = lo, b = hi > lo ? hi : lo + 1;
    return d => width * (Math.min(b, Math.max(a, d)) - a) / (b - a);
  }

  /* Eigene Achse ohne Widget: Striche mit Jahresbeschriftung, Breite `width` */
  function axisHTML(lo, hi, opts){
    const o = opts || {}, width = o.width || 640, pos = scale(lo, hi, width);
    const marks = ticks(lo, hi, o.maxTicks).map(t => {
      const x = pos(t.day).toFixed(1);
      return `<line x1="${x}" y1="22" x2="${x}" y2="30"/><text x="${x}" y="16" text-anchor="middle">${esc(t.label)}</text>`;
    });
    return `<div class="gw-chr-achse" role="img" aria-label="${esc(o.label || "Zeitleiste")}">`
      + `<svg viewBox="0 0 ${width} 32" width="${width}" height="32">${marks.join("")}</svg></div>`;
  }

  return {parse, interval, iso, civil, ordinal, yearLabel, label, bounds, sort, compare, ticks, scale, axisHTML, MAX_DAY, daysInMonth};
})();

