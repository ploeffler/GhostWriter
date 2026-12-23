/* ---------- Übersicht der KI-Verbindungen im Reiter „KI“ (#1710, A3) ----------
   Eine Zeile je Verbindung, mit dem, was sich ohne Modellaufruf sagen lässt: Status, Modell, Antwortzeit der
   Prüfung, Platzhalter für Guthaben/Limit (kommt mit A4, #1711), letzter Fehler im Klartext und je Zeile ein
   Knopf „Prüfen“. Geprüft wird kostenlos: jede Art liest nur Schlüsselart und Modellliste und ruft kein Modell
   auf. Der Schlüsselwert verlässt diese Datei nie, nur seine Art wird angezeigt.
   Die Prüfungen selbst liegen bei den Anschlüssen (gwAnthropicCheck, gwOpenaiCheck, gwGoogleCheck,
   gwOpenAiKompatPruefen aus B1–B3); hier werden ihre Antworten auf eine Form gebracht.
   Diese Datei zeichnet nur; die Verbindungen und ihre Reihenfolge stehen in ki-zugangszeilen-web.js. */
const KIU_STAND = Object.create(null);
function kiuLeeren(){ for (const k of Object.keys(KIU_STAND)) delete KIU_STAND[k]; }
function kiuStand(id){ return KIU_STAND[String(id || "")] || null; }
function kiuMerken(id, stand){ const k = String(id || ""); if (k) KIU_STAND[k] = stand; return KIU_STAND[k]; }
/* Art der Prüfung je Verbindung: die drei Modellarten prüfen über ihre Modellliste, OpenHands hat den Sandbox-Block. */
function kiuPruefArt(type){
  if (type === "anthropic" || type === "openai" || type === "google" || type === "openai_compatible") return "models";
  if (type === "openhands") return "sandbox";
  return "";
}
function kiuPruefFn(row){
  const t = (row || {}).type;
  if (t === "anthropic") return typeof gwAnthropicCheck === "function" ? gwAnthropicCheck : null;
  if (t === "openai") return typeof gwOpenaiCheck === "function" ? gwOpenaiCheck : null;
  if (t === "google") return typeof gwGoogleCheck === "function" ? gwGoogleCheck : null;
  if (t === "openai_compatible") return typeof gwOpenAiKompatPruefen === "function" ? gwOpenAiKompatPruefen : null;
  return null;
}
function kiuUnpruefbarText(type){
  if (type === "openhands") return "Für OpenHands gilt der Sandbox-Block weiter unten; eine Modellprüfung gibt es hier nicht.";
  return "Diese Verbindung lässt sich in dieser Fassung nicht prüfen.";
}
function kiuArtName(type){
  if (type === "openhands") return "OpenHands";
  if (type === "anthropic") return "Claude (Anthropic)";
  if (type === "google") return "Google";
  if (type === "openai") return "OpenAI";
  return "OpenAI-kompatibel";
}
/* Eine Zeile in den Stand bringen: ohne Schlüssel „nicht eingerichtet“, sonst „nicht geprüft“. */
function kiuZustand(row, o){
  o = o || {};
  const st = kiuStand(row.id), art = kiuPruefArt(row.type);
  const keySet = typeof o.keySet === "function" ? !!o.keySet(row.key_name) : true;
  if (!row.enabled) return {state:"aus", tone:"idle", text:"aus"};
  if (art === "sandbox") return {state:"nicht prüfbar", tone:"idle", text:"nicht prüfbar", why:kiuUnpruefbarText(row.type)};
  if (!art) return {state:"nicht prüfbar", tone:"warn", text:"nicht prüfbar", why:kiuUnpruefbarText(row.type)};
  /* OpenAI-kompatible brauchen keinen Schlüssel; dort entscheidet die Adresse. */
  if (!keySet && row.type !== "openai_compatible") return {state:"nicht eingerichtet", tone:"idle", text:"nicht eingerichtet",
    why:"Kein Schlüssel hinterlegt; er liegt nur in diesem Browser."};
  if (st && st.state === "ok") return {state:"ok", tone:"ok", text:"ok", why:st.text || ""};
  if (st && st.state === "nicht eingerichtet") return {state:"nicht eingerichtet", tone:"idle", text:"nicht eingerichtet", why:st.text || ""};
  if (st && st.state === "Fehler") return {state:"Fehler", tone:"warn", text:"Fehler", why:st.text || ""};
  return {state:"nicht geprüft", tone:"idle", text:"nicht geprüft", why:"Noch nicht geprüft."};
}
/* Die Antworten der Anschlüsse sagen dasselbe verschieden (duration_ms, elapsed_ms, latency_ms; models oder count).
   Hier wird daraus eine Form: ok heißt ok, „missing“ heißt nicht eingerichtet, alles andere ist ein Fehler. */
function kiuAusPruefung(r, dauer){
  r = r || {};
  const ms = [r.duration_ms, r.elapsed_ms, r.latency_ms].map(Number).find(v => Number.isFinite(v) && v >= 0);
  const anzahl = Array.isArray(r.models) ? r.models.length : (Number.isFinite(Number(r.count)) ? Number(r.count) : null);
  const fehlt = r.state === "missing" || (!r.ok && r.error_class === "auth" && /Kein .*Schlüssel|Nicht eingerichtet/i.test(String(r.message || "")));
  return {state:r.ok ? "ok" : fehlt ? "nicht eingerichtet" : "Fehler", text:String(r.message || ""),
    ms:ms === undefined ? (Number.isFinite(Number(dauer)) ? Number(dauer) : null) : ms, model:String(r.model || ""),
    key_kind:String(r.key_kind || r.kind || ""), deprecated_at:String(r.deprecated_at || r.shutdown_date || ""),
    models_count:anzahl};
}
/* Prüfung einer Zeile: kostenlos, ohne Modellaufruf. Ergebnis geht in den Stand, nie in eine Ausgabe mit Schlüssel. */
async function kiuPruefen(row, o){
  o = o || {};
  row = row || {};
  const t0 = Date.now();
  if (kiuPruefArt(row.type) !== "models"){
    return kiuMerken(row.id, {state:"nicht prüfbar", text:kiuUnpruefbarText(row.type), at:Date.now(), ms:null, model:String(row.model || "")});
  }
  const fn = o.check || kiuPruefFn(row);
  if (!fn){
    return kiuMerken(row.id, {state:"Fehler", text:"Die Prüfung ist in dieser Fassung nicht geladen.", at:Date.now(), ms:null, model:String(row.model || "")});
  }
  const args = {model:row.model, key:o.key, fetch:o.fetch};
  if (row.type === "openai_compatible"){ args.base_url = row.base_url; args.name = row.name || "Der Server"; }
  let r;
  try { r = await fn(args); }
  catch (e) { r = {ok:false, message:String((e && e.message) || "Die Prüfung ist gescheitert."), error_class:String((e && e.error_class) || "unknown")}; }
  const stand = Object.assign(kiuAusPruefung(r, Date.now() - t0), {at:Date.now(), model:String((r && r.model) || row.model || "")});
  return kiuMerken(row.id, stand);
}
/* Alle Zeilen prüfen; nacheinander, damit die Zeilen nicht gleichzeitig um denselben Zustand streiten. */
async function kiuAlle(rows, o){
  const out = [];
  for (const row of rows || []) out.push({id:row.id, stand:await kiuPruefen(row, o)});
  return out;
}
function kiuMs(v){ return v == null ? "–" : (Number(v) >= 1000 ? (Number(v) / 1000).toFixed(1).replace(".", ",") + " s" : Math.round(Number(v)) + " ms"); }
function kiuPunkt(tone){
  const color = tone === "ok" ? "var(--status-ki-ok)" : tone === "warn" ? "var(--text-danger-strong)" : "var(--status-ki-idle)";
  return `<span style="color:${color}">●</span>`;
}
/* Die Tabelle. `o`: rows (Zeilen aus kizTabelle), aktiv (id der wirksamen Verbindung), keySet(key_name),
   sperre (während einer Prüfung). */
function kiuTabelle(o){
  o = o || {};
  const rows = o.rows || [], sperre = o.sperre ? " disabled" : "";
  const body = rows.map(row => {
    const st = kiuZustand(row, o), stand = kiuStand(row.id), art = kiuPruefArt(row.type);
    const aktiv = o.aktiv && o.aktiv === row.id ? ` <span class="dim">· aktiv</span>` : "";
    const dienst = typeof kidlZeile === "function" ? kidlZeile(row.type, {base_url:row.base_url}) : "";
    const name = `${esc(row.name || kiuArtName(row.type))}<div class="dim">${esc(kiuArtName(row.type))}${row.platz ? " · Position " + esc(String(row.platz)) : ""}${aktiv}</div>${dienst}`;
    const status = `${kiuPunkt(st.tone)} ${esc(st.text)}${st.why ? `<div class="dim">${esc(st.why)}</div>` : ""}`;
    const modell = `${row.model ? esc(row.model) : '<span class="dim">kein Modell</span>'}${stand && Number(stand.ms) > 0 ? `<div class="dim">Antwortzeit ${esc(kiuMs(stand.ms))}</div>` : `<div class="dim">noch keine Antwortzeit</div>`}`;
    /* Nutzung heute und Tageslimit je Verbindung (#1711, A4); die Rechnung liegt in budget-web.js. */
    const budget = typeof budgetText === "function" ? budgetText(row, o.jetzt) : "";
    const limit = budget
      ? `<span class="${/Limit erreicht/.test(budget) ? "" : "dim"}"${/Limit erreicht/.test(budget) ? ' style="color:var(--text-danger-strong)"' : ""}>${esc(budget)}</span>`
      : `<span class="dim">–</span>`;
    const fehler = stand && stand.state === "Fehler" ? `<span style="color:var(--text-danger-strong)">${esc(stand.text || "Fehler")}</span>` : `<span class="dim">–</span>`;
    /* Sprung in die Zeile derselben Verbindung (#1815): Modell, KEY_NAME, Position und Limit je Tag stehen dort. */
    const einstellungen = `<button class="link" data-act="kiu-open-access" data-id="${esc(row.id)}">Einstellungen</button>`;
    const aktion = art === "sandbox"
      ? `<div class="row" style="gap:6px;flex-wrap:nowrap;align-items:center"><a class="btn" href="#setohcheck" data-act="set-oh-check" style="white-space:nowrap">Sandbox-Block</a>${einstellungen}</div>`
      : art === "" ? `<div class="row" style="gap:6px;flex-wrap:nowrap;align-items:center"><span class="dim" title="${esc(kiuUnpruefbarText(row.type))}">nicht prüfbar</span>${einstellungen}</div>`
      : `<div class="row" style="gap:6px;flex-wrap:nowrap;align-items:center"><button class="btn" data-act="kiu-check" data-id="${esc(row.id)}"${sperre} style="white-space:nowrap">Prüfen</button>${einstellungen}</div>`;
    return `<tr><td>${name}</td><td>${status}</td><td>${modell}</td><td>${limit}</td><td>${fehler}</td><td>${aktion}</td></tr>`;
  }).join("");
  return `<table class="kv"><tr><td class="dim">Verbindung</td><td class="dim">Status</td><td class="dim">Modell und Antwortzeit</td><td class="dim">Nutzung heute und Limit</td><td class="dim">Letzter Fehler</td><td class="dim">Aktionen</td></tr>${body}</table>`;
}
/* Die Karte für den Reiter „KI“: Überschrift, Satz zur kostenlosen Prüfung, „Alle prüfen“, Tabelle, Statuszeile. */
function kiuCard(o){
  o = o || {};
  const rows = o.rows || [], offen = rows.filter(r => kiuPruefArt(r.type) === "models").length;
  const sperre = o.sperre ? " disabled" : "";
  const alle = offen ? `<button class="btn" data-act="kiu-check-all"${sperre}>Alle prüfen</button>` : "";
  return `<section class="card"><b>Übersicht der Verbindungen</b>
    <p class="dim" style="margin:6px 0">Eine Zeile je Verbindung mit Status, Modell und Antwortzeit. <b>Prüfen kostet nichts:</b> es liest Schlüsselart, Modellliste und Abkündigungsdatum und ruft kein Modell auf. Der Schlüssel bleibt in diesem Browser und steht in keiner Meldung. Die Spalte <b>Nutzung heute und Limit</b> zählt Läufe und Kosten des Tages; das Limit setzt die Bibliothek je Verbindung, es gilt ab 0:00 wieder neu.</p>
    ${alle}
    ${kiuTabelle(Object.assign({}, o, {rows}))}
    <div class="dim" id="setkiu" role="status" style="margin-top:6px">${esc(o.hinweis || "")}</div></section>`;
}
