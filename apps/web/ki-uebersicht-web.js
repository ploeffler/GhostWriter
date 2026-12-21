/* ---------- Übersicht der KI-Verbindungen im Reiter „KI“ (#1710, A3) ----------
   Eine Zeile je Verbindung, mit dem, was sich ohne Modellaufruf sagen lässt: Status, Modell, Antwortzeit der
   Prüfung, Platzhalter für Guthaben/Limit (kommt mit A4, #1711), letzter Fehler im Klartext und je Zeile ein
   Knopf „Prüfen“. Geprüft wird kostenlos: die Prüfung liest Schlüsselart, Modellliste und Abkündigungsdatum
   und ruft kein Modell auf. Der Schlüsselwert verlässt diese Datei nie, nur seine Art wird angezeigt.
   Diese Datei zeichnet nur; die Verbindungen selbst und ihre Reihenfolge stehen in ki-zugangszeilen-web.js. */
const KIU_STATUS = Object.freeze(["eingerichtet", "nicht geprüft", "ok", "Fehler", "nicht eingerichtet", "nicht prüfbar", "aus"]);
const KIU_STAND = Object.create(null);
function kiuLeeren(){ for (const k of Object.keys(KIU_STAND)) delete KIU_STAND[k]; }
function kiuStand(id){ return KIU_STAND[String(id || "")] || null; }
function kiuMerken(id, stand){ const k = String(id || ""); if (k) KIU_STAND[k] = stand; return KIU_STAND[k]; }
/* Art der Prüfung: Anthropic prüft selbst (A3); OpenHands hat den Sandbox-Block; die übrigen kommen mit B1–B3. */
function kiuPruefArt(type){
  if (type === "anthropic") return "models";
  if (type === "openhands") return "sandbox";
  return "";
}
function kiuUnpruefbarText(type){
  if (type === "openhands") return "Für OpenHands gilt der Sandbox-Block weiter unten; eine Modellprüfung gibt es hier nicht.";
  if (type === "google") return "Für Google kommt die Prüfung mit B2 (#1713).";
  if (type === "openai") return "Für OpenAI kommt die Prüfung mit B1 (#1712).";
  return "Für OpenAI-kompatible Verbindungen kommt die Prüfung mit B3 (#1714).";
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
  const hatSchluessel = keySet || !!(row.type !== "openai_compatible" && row.maxKeySet);
  if (!row.enabled) return {state:"aus", tone:"idle", text:"aus"};
  if (!art || art === "sandbox") return {state:"nicht prüfbar", tone:art === "sandbox" ? "idle" : "warn",
    text:"nicht prüfbar", why:kiuUnpruefbarText(row.type)};
  if (!keySet && row.type !== "openai_compatible") return {state:"nicht eingerichtet", tone:"idle", text:"nicht eingerichtet",
    why:"Kein Schlüssel hinterlegt; er liegt nur in diesem Browser."};
  if (st && st.state === "ok") return {state:"ok", tone:"ok", text:"ok", why:st.text || ""};
  if (st && st.state === "Fehler") return {state:"Fehler", tone:"warn", text:"Fehler", why:st.text || ""};
  return {state:"nicht geprüft", tone:"idle", text:"nicht geprüft", why:hatSchluessel ? "Noch nicht geprüft." : ""};
}
/* Prüfung einer Zeile: kostenlos, ohne Modellaufruf. Ergebnis geht in den Stand, nie in eine Ausgabe mit Schlüssel. */
async function kiuPruefen(row, o){
  o = o || {};
  row = row || {};
  const art = kiuPruefArt(row.type);
  if (art !== "models"){
    const stand = {state:"nicht prüfbar", text:kiuUnpruefbarText(row.type), at:Date.now(), ms:null, model:String(row.model || "")};
    kiuMerken(row.id, stand);
    return stand;
  }
  const check = o.check || (typeof gwAnthropicCheck === "function" ? gwAnthropicCheck : null);
  if (!check){
    const stand = {state:"Fehler", text:"Die Prüfung ist in dieser Fassung nicht geladen.", at:Date.now(), ms:null, model:String(row.model || "")};
    kiuMerken(row.id, stand);
    return stand;
  }
  let r;
  try { r = await check({fetch:o.fetch, model:row.model, key:o.key}); }
  catch (e) { r = {ok:false, message:String((e && e.message) || "Die Prüfung ist gescheitert."), duration_ms:null}; }
  const stand = {state:r && r.ok ? "ok" : "Fehler", text:String((r && r.message) || ""),
    at:Date.now(), ms:Number(r && r.duration_ms) >= 0 ? Number(r.duration_ms) : null,
    model:String((r && r.model) || row.model || ""), key_kind:String((r && r.key_kind) || ""),
    deprecated_at:String((r && r.deprecated_at) || ""), models_count:r && Array.isArray(r.models) ? r.models.length : null};
  kiuMerken(row.id, stand);
  return stand;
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
   sperre (während einer Prüfung), pruefbar nur informativ. */
function kiuTabelle(o){
  o = o || {};
  const rows = o.rows || [], sperre = o.sperre ? " disabled" : "";
  const body = rows.map(row => {
    const st = kiuZustand(row, o), stand = kiuStand(row.id), art = kiuPruefArt(row.type);
    const aktiv = o.aktiv && o.aktiv === row.id ? ` <span class="dim">· aktiv</span>` : "";
    const name = `${esc(row.name || kiuArtName(row.type))}<div class="dim">${esc(kiuArtName(row.type))}${row.platz ? " · Position " + esc(String(row.platz)) : ""}${aktiv}</div>`;
    const status = `${kiuPunkt(st.tone)} ${esc(st.text)}${st.why ? `<div class="dim">${esc(st.why)}</div>` : ""}`;
    const modell = `${row.model ? esc(row.model) : '<span class="dim">kein Modell</span>'}${stand && stand.ms != null ? `<div class="dim">Antwortzeit ${esc(kiuMs(stand.ms))}</div>` : (stand && stand.state === "Fehler" ? "" : `<div class="dim">noch keine Antwortzeit</div>`)}`;
    const limit = `<span class="dim" title="Guthaben oder Limit folgt mit A4 (#1711)">–</span>`;
    const fehler = stand && stand.state === "Fehler" ? `<span style="color:var(--text-danger-strong)">${esc(stand.text || "Fehler")}</span>` : `<span class="dim">–</span>`;
    const aktion = art === "sandbox"
      ? `<a class="btn" href="#setohcheck" data-act="set-oh-check">Sandbox-Block</a>`
      : art === "" ? `<span class="dim" title="${esc(kiuUnpruefbarText(row.type))}">nicht prüfbar</span>`
      : `<button class="btn" data-act="kiu-check" data-id="${esc(row.id)}"${sperre}>Prüfen</button>`;
    return `<tr><td>${name}</td><td>${status}</td><td>${modell}</td><td>${limit}</td><td>${fehler}</td><td>${aktion}</td></tr>`;
  }).join("");
  return `<table class="kv"><tr><td class="dim">Verbindung</td><td class="dim">Status</td><td class="dim">Modell und Antwortzeit</td><td class="dim">Guthaben oder Limit</td><td class="dim">Letzter Fehler</td><td class="dim">Aktionen</td></tr>${body}</table>`;
}
/* Die Karte für den Reiter „KI“: Überschrift, Satz zur kostenlosen Prüfung, „Alle prüfen“, Tabelle, Statuszeile. */
function kiuCard(o){
  o = o || {};
  const rows = o.rows || [], offen = rows.filter(r => kiuPruefArt(r.type)).length;
  const sperre = o.sperre ? " disabled" : "";
  const alle = offen ? `<button class="btn" data-act="kiu-check-all"${sperre}>Alle prüfen</button>` : "";
  return `<section class="card"><b>Übersicht der Verbindungen</b>
    <p class="dim" style="margin:6px 0">Eine Zeile je Verbindung mit Status, Modell und Antwortzeit. <b>Prüfen kostet nichts:</b> es liest Schlüsselart, Modellliste und Abkündigungsdatum und ruft kein Modell auf. Der Schlüssel bleibt in diesem Browser und steht in keiner Meldung. Guthaben oder Limit folgt mit A4.</p>
    ${alle}
    ${kiuTabelle(Object.assign({}, o, {rows}))}
    <div class="dim" id="setkiu" role="status" style="margin-top:6px">${esc(o.hinweis || "")}</div></section>`;
}
