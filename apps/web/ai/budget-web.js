/* ---------- Tages- und Kostenlimit je Verbindung (#1711, A4) ----------
   Jede Verbindung darf ein Tageslimit in Läufen (`limit_runs`) und eines in Euro (`limit_eur`) tragen.
   Vor einem Lauf wird Budget **reserviert**, nach dem Lauf **verbucht**: die Reservierung zählt sofort gegen
   das Limit, damit zwei gleichzeitige Läufe es nicht überschreiten. Der Zähler gilt je Kalendertag (Ortszeit);
   ein neuer Tag setzt ihn auf null, ohne dass jemand löschen muss.

   Regeln, die hier gelten und nicht in der Ansicht:
   - Kostenpflichtige Verbindungen starten ohne Limit nicht („ohne Limit kein Lauf“). Eigene Server
     (`openai_compatible`) laufen auch ohne Limit; sie kosten kein Guthaben.
   - Euro-Beträge sind eine **Näherung**: die Anbieter rechnen in US-Dollar, umgerechnet mit `GW_BUDGET_KURS_USD_EUR`.
     In Text steht deshalb „≈“, und der Kurs wird mitgenannt.
   - Steht ein Lauf nicht zustande (Schlüssel abgelehnt, Guthaben leer, nicht erreichbar), wird die Reservierung
     freigegeben und derselbe Auftrag geht an die nächste Position (`budgetLauf`).
   - Die Ablage ist der Browser (`gw_ai_budget`), nicht das Repository: Verbrauch ist Gerätezustand wie der
     Schlüssel und wird nie committet. */
const GW_BUDGET_KEY = "gw_ai_budget";
const GW_BUDGET_KURS_USD_EUR = 0.92;
const GW_BUDGET_EIGENE = ["openai_compatible"];
/* Eine Reservierung ohne Abschluss (Seite neu geladen, Browser zu) verfällt nach dieser Zeit, damit ein
   abgebrochener Lauf das Tageslimit nicht bis 0:00 blockiert. */
const GW_BUDGET_RESERVE_TTL_MS = 60 * 60 * 1000;
let GW_BUDGET_SPEICHER = null;

/* Ablage: `store` der App, sonst `localStorage`, sonst nur im Speicher (Tests, Vorschau). */
function budgetAblage(){
  try {
    if (typeof store === "object" && store && typeof store.get === "function" && typeof store.set === "function") return store;
  } catch (e) {}
  try {
    if (typeof localStorage === "object" && localStorage)
      return {get: k => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v)};
  } catch (e) {}
  return {get: () => GW_BUDGET_SPEICHER, set: (k, v) => { GW_BUDGET_SPEICHER = v; }};
}
/* Kalendertag in Ortszeit: „2026-12-21“. */
function budgetTag(jetzt){
  const d = jetzt === undefined || jetzt === null ? new Date() : new Date(jetzt);
  const p = n => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}
/* Stand laden; ein anderer Tag heißt: Zähler auf null. */
function budgetLaden(jetzt){
  const tag = budgetTag(jetzt);
  let s = null;
  try { s = JSON.parse(budgetAblage().get(GW_BUDGET_KEY) || "null"); } catch (e) { s = null; }
  if (!s || typeof s !== "object" || Array.isArray(s) || s.tag !== tag) s = {tag, rows:{}};
  if (!s.rows || typeof s.rows !== "object" || Array.isArray(s.rows)) s.rows = {};
  return s;
}
function budgetSpeichern(s){
  try { budgetAblage().set(GW_BUDGET_KEY, JSON.stringify(s)); } catch (e) {}
  return s;
}
function budgetZeileStand(s, id, jetzt){
  const k = String(id || "");
  if (!s.rows[k] || typeof s.rows[k] !== "object" || Array.isArray(s.rows[k])) s.rows[k] = {runs:0, eur:0, res:[]};
  const r = s.rows[k], jetztMs = jetzt === undefined || jetzt === null ? Date.now() : new Date(jetzt).getTime();
  r.runs = Number(r.runs) || 0;
  r.eur = Number(r.eur) || 0;
  if (!Array.isArray(r.res)) r.res = [];
  r.res = r.res.filter(x => x && Number.isFinite(Number(x.at)) && Math.abs(jetztMs - Number(x.at)) < GW_BUDGET_RESERVE_TTL_MS);
  return r;
}
function budgetResKosten(z){ return Math.round(z.res.reduce((a, r) => a + (Number(r && r.kosten) || 0), 0) * 100) / 100; }
/* Grenzen: nur Zahlen über 0 gelten als Limit; nichts gesetzt heißt „kein Limit“. */
function budgetGrenzen(row){
  row = row || {};
  const runs = Number(row.limit_runs), eur = Number(row.limit_eur);
  return {runs: Number.isFinite(runs) && runs > 0 ? Math.round(runs) : null,
    eur: Number.isFinite(eur) && eur > 0 ? Math.round(eur * 100) / 100 : null};
}
function budgetEigener(row){ return GW_BUDGET_EIGENE.includes(String((row || {}).type || "")); }
function budgetEurAusUsd(usd){
  const v = Number(usd);
  return Number.isFinite(v) ? Math.round(v * GW_BUDGET_KURS_USD_EUR * 100) / 100 : null;
}
function budgetEurText(v){ return String((Math.round((Number(v) || 0) * 100) / 100).toFixed(2)).replace(".", ",") + " €"; }
function budgetKursText(){ return "≈ aus US-Dollar umgerechnet, Kurs " + String(GW_BUDGET_KURS_USD_EUR).replace(".", ","); }
function budgetUhr(){ return "0:00"; }
/* Zustand einer Verbindung heute: Zähler, Reservierungen, Grenzen und ein Satz im Klartext. */
function budgetZustand(row, jetzt){
  row = row || {};
  const s = budgetLaden(jetzt), z = budgetZeileStand(s, row.id, jetzt), g = budgetGrenzen(row);
  const runs = z.runs + z.res.length, eur = Math.round((z.eur + budgetResKosten(z)) * 100) / 100;
  const eigen = budgetEigener(row), ohne = !g.runs && !g.eur;
  const voll = (g.runs != null && runs >= g.runs) || (g.eur != null && eur >= g.eur);
  const teile = [];
  if (g.runs != null) teile.push(runs + " von " + g.runs + " Läufen");
  else teile.push(runs + (runs === 1 ? " Lauf" : " Läufe"));
  if (g.eur != null) teile.push("≈ " + budgetEurText(eur) + " von " + budgetEurText(g.eur));
  let text = "Nutzung heute: " + teile.join(", ");
  let grund = "", why = "";
  if (ohne){
    grund = eigen ? "" : "kein-limit";
    text = eigen ? "kein Limit nötig – eigene Server laufen ohne"
      : "kein Limit gesetzt – ohne Limit startet kein Lauf";
    why = eigen ? "Der Server rechnet kein Guthaben ab." : "Trage ein Tageslimit ein (Einstellungen › KI, Verbindung); es bleibt im Browser.";
  } else if (voll){
    grund = "limit";
    text = "Limit erreicht, wieder ab " + budgetUhr();
    why = "Heute sind " + teile.join(", ") + " erreicht.";
  }
  return {ok:!grund, erreicht:voll, grund, text, why, runs, eur, limitRuns:g.runs, limitEur:g.eur,
    reserviert:z.res.length, gebucht:z.runs, eigen};
}
/* Reservieren: zählt sofort gegen das Limit, auch wenn der Lauf noch nicht geendet hat. */
function budgetReservieren(row, o){
  o = o || {};
  const s = budgetLaden(o.jetzt), z = budgetZeileStand(s, row.id, o.jetzt), g = budgetGrenzen(row);
  const kosten = Number(o.kosten) > 0 ? Math.round(Number(o.kosten) * 100) / 100 : 0;
  const runs = z.runs + z.res.length + 1, eur = Math.round((z.eur + budgetResKosten(z) + kosten) * 100) / 100;
  if (!budgetEigener(row) && !g.runs && !g.eur)
    throw {code:"ai_budget", message:"Ohne Limit kein Lauf: für „" + String(row.name || row.id) + "“ ist kein Tageslimit gesetzt. "
      + "Trage in Einstellungen › KI ein Limit in Läufen oder Euro ein; eigene Server (OpenAI-kompatibel) brauchen keins."};
  if ((g.runs != null && runs > g.runs) || (g.eur != null && eur > g.eur + 1e-9))
    throw {code:"ai_budget", message:"Limit erreicht: „" + String(row.name || row.id) + "“ hat heute "
      + (g.runs != null ? runs - 1 + " von " + g.runs + " Läufen" : "")
      + (g.runs != null && g.eur != null ? " und " : "")
      + (g.eur != null ? "≈ " + budgetEurText(eur - kosten) + " von " + budgetEurText(g.eur) : "")
      + " verbraucht. Weiter geht es wieder ab " + budgetUhr() + "."};
  const token = "r" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  z.res.push({t:token, kosten, at:o.jetzt === undefined || o.jetzt === null ? Date.now() : new Date(o.jetzt).getTime()});
  budgetSpeichern(s);
  return {token, id:String(row.id || ""), kosten, tag:s.tag};
}
/* Reservierung wieder freigeben (Lauf nicht zustande gekommen, nichts verbraucht). */
function budgetFreigeben(token, o){
  o = o || {};
  const t = String((token && token.token) || token || "");
  if (!t) return false;
  const s = budgetLaden(o.jetzt), getroffen = [];
  for (const id of Object.keys(s.rows)){
    const z = budgetZeileStand(s, id, o.jetzt), vorher = z.res.length;
    z.res = z.res.filter(r => r && r.t !== t);
    if (z.res.length !== vorher) getroffen.push(id);
  }
  if (getroffen.length) budgetSpeichern(s);
  return getroffen.length > 0;
}
function budgetVerbuchen(token, o){
  o = o || {};
  const t = String((token && token.token) || token || "");
  if (!t) return false;
  const s = budgetLaden(o.jetzt);
  for (const id of Object.keys(s.rows)){
    const z = budgetZeileStand(s, id, o.jetzt), treffer = z.res.find(r => r && r.t === t);
    if (!treffer) continue;
    z.res = z.res.filter(r => r && r.t !== t);
    if (o.erfolg !== false){
      const kosten = Number.isFinite(Number(o.kosten)) && Number(o.kosten) > 0 ? Math.round(Number(o.kosten) * 100) / 100 : treffer.kosten || 0;
      z.runs += 1;
      z.eur = Math.round((z.eur + kosten) * 100) / 100;
    }
    budgetSpeichern(s);
    return true;
  }
  return false;
}
/* Nachbuchen, wenn der Anbieter die Kosten erst im Ergebnis nennt: ergänzt nur die Differenz zur Schätzung. */
function budgetNachziehen(row, o){
  o = o || {};
  const eur = Number(o.eur);
  if (!row || !Number.isFinite(eur) || eur < 0) return false;
  const s = budgetLaden(o.jetzt), z = budgetZeileStand(s, row.id, o.jetzt);
  const alt = Number.isFinite(Number(o.vorher)) ? Number(o.vorher) : 0;
  z.eur = Math.round((z.eur + Math.max(0, eur - alt)) * 100) / 100;
  budgetSpeichern(s);
  return true;
}
/* Satz für die Übersicht (A3, Spalte „Guthaben oder Limit“). */
function budgetText(row, jetzt){
  const z = budgetZustand(row, jetzt);
  const g = budgetGrenzen(row);
  if (z.erreicht) return "Limit erreicht, wieder ab " + budgetUhr();
  if (!z.ok) return z.text;
  const teile = [];
  teile.push(g.runs != null ? z.runs + " von " + g.runs + " Läufen" : z.runs + (z.runs === 1 ? " Lauf" : " Läufe"));
  if (g.eur != null) teile.push("≈ " + budgetEurText(z.eur));
  return "Nutzung heute: " + teile.join(", ");
}
/* Ketten für den Rückfall: eingeschaltete Verbindungen in der Reihenfolge ihrer Position. */
function budgetKette(rows){
  return (Array.isArray(rows) ? rows : []).filter(r => r && r.enabled !== false)
    .map((r, i) => ({row:r, platz:Number(r.position || r.platz) > 0 ? Number(r.position || r.platz) : 1000 + i}))
    .sort((a, b) => a.platz - b.platz).map(x => Object.assign({}, x.row, {platz:x.platz}));
}
/* Warum eine Verbindung nicht übernimmt, in Worten. */
function budgetGrund(e){
  const cls = String((e && (e.error_class || (e.cause && e.cause.error_class))) || "");
  if (e && e.code === "ai_budget") return /Ohne Limit/.test(String((e && e.message) || "")) ? "kein Limit gesetzt" : "Limit erreicht";
  if (/^auth$/.test(cls) || /abgelehnt|401|403/i.test(String((e && e.message) || ""))) return "Schlüssel abgelehnt";
  if (/^(quota|budget)$/.test(cls) || /Guthaben/i.test(String((e && e.message) || ""))) return "Guthaben leer";
  if (/^(unavailable|rate_limit)$/.test(cls) || /nicht erreichbar|Netzwerk|CORS/i.test(String((e && e.message) || "")))
    return /rate_limit/.test(cls) ? "bremst gerade" : "nicht erreichbar";
  if (/capability_missing/.test(cls) || /kann .* nicht/i.test(String((e && e.message) || ""))) return "Fähigkeit fehlt";
  return "Fehler";
}
function budgetName(row){ return String((row && (row.name || row.id)) || "Verbindung"); }
/* Vorabprüfung: `kann(row)` sagt „darf“ (true, fehlend, null) oder „darf nicht“ (false, ein Text oder ein Objekt
   mit `message`). Der Grund aus dem Objekt steht dann im Klartext der Meldung (#1765). */
function budgetKannNein(antwort){
  if (antwort === false) return {grund:"Fähigkeit fehlt", text:""};
  if (typeof antwort === "string") return {grund:"Fähigkeit fehlt", text:antwort};
  if (antwort && typeof antwort === "object")
    return {grund:"Fähigkeit fehlt", text:String(antwort.message || (antwort.cause && antwort.cause.message) || "")};
  return null;
}
/* Der Rückfall: derselbe Auftrag, Position für Position. `o.start(row)` startet, `o.kann(row)` prüft vorab,
   `o.kosten(row, lauf)` nennt die Schätzung in Euro. Ergebnis nennt, wer übernommen hat und warum. */
async function budgetLauf(rows, o){
  o = o || {};
  const kette = budgetKette(rows), protokoll = [];
  for (const row of kette){
    if (typeof o.kann === "function"){
      let antwort = true;
      try { antwort = o.kann(row); } catch (e) { antwort = e || false; }
      const nein = budgetKannNein(antwort);
      if (nein){ protokoll.push({row, platz:row.platz, grund:nein.grund, text:nein.text}); continue; }
    }
    const kosten = typeof o.kosten === "function" ? Number(o.kosten(row)) || 0 : 0;
    let res;
    try { res = budgetReservieren(row, {jetzt:o.jetzt, kosten}); }
    catch (e){ protokoll.push({row, platz:row.platz, grund:budgetGrund(e), text:String(e.message || "")}); continue; }
    try {
      const lauf = await o.start(row, res);
      budgetVerbuchen(res, {kosten, jetzt:o.jetzt});
      const text = protokoll.length
        ? "Position " + row.platz + " (" + budgetName(row) + ") übernimmt den Auftrag. "
          + protokoll.map(p => "Position " + p.platz + " (" + budgetName(p.row) + "): " + p.grund
              + (p.text ? " – " + p.text : "")).join(" ")
        : "";
      return {id:(lauf && lauf.id !== undefined) ? lauf.id : lauf, verbindung:row, platz:row.platz,
        text, uebernahme:protokoll.length > 0, protokoll, reservierung:res};
    } catch (e){
      budgetFreigeben(res, {jetzt:o.jetzt});
      protokoll.push({row, platz:row.platz, grund:budgetGrund(e), text:String((e && e.message) || e)});
    }
  }
  const saetze = protokoll.map(p => "Position " + p.platz + " (" + budgetName(p.row) + "): " + p.grund
    + (p.text ? " – " + p.text : ""));
  throw {code:"ai_budget", message: saetze.length
      ? "Kein Lauf gestartet. " + saetze.join(" ") + " Prüfe Limit und Schlüssel in Einstellungen › KI."
      : "Kein Lauf gestartet: es ist keine Verbindung eingeschaltet. Schalte eine in Einstellungen › KI ein.",
    protokoll};
}
