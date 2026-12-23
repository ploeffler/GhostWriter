/* Kapitelüberarbeitung mit KI (#1870, Teil C).
   Die Vorprüfung (Rundumprüfung ohne KI) bleibt in `ki-web.js`; hier steht die eigentliche Überarbeitung.
   Ein Kapitel geht Abschnitt für Abschnitt über `GW_PORTS.ai`; welcher Dienst arbeitet, entscheidet die Kette
   der eingeschalteten Verbindungen (#1711), nicht diese Ansicht. Der Text geht mit, damit auch ein Dienst ohne
   Lesezugriff aufs Repository arbeiten kann.

   Was hier gilt:
   - Das Ergebnis ist ein Vorschlag im Speicher. Das Buch und der Arbeits-Branch bleiben unberührt, bis der
     Autor ausdrücklich „Übernehmen“ wählt; erst dann entsteht über `commit()` ein Änderungspaket.
   - Ein an der Ausgabegrenze abgeschnittener Abschnitt ist ein halber Text und wird nie geschrieben.
   - Ohne Text wird nichts gestartet; die Meldung sagt im Klartext, was fehlt.
   - Zustimmung der Bibliothek, Schreibrecht und Tageslimit gelten wie auf jedem anderen Weg. */
const KI_KAP = {chapter:"", hinweis:"", plan:null, teile:[], laeuft:false, abgebrochen:false};
const KI_KAP_ZEICHEN = 24000;
const KI_KAP_ABFRAGEN = 120;
let KI_KAP_WARTE_MS = 4000;
const KI_KAP_AKTION = "ai.kapitel.uebernahme";

/* Direkte Verbindungen der Bibliothek: OpenHands arbeitet im Arbeits-Branch und liefert keinen Vorschlag
   im Formular; für die Überarbeitung mit Vorschlag braucht es einen Dienst, der Text zurückgibt. */
function kiKapitelDienste(){
  const rows = (() => { try { return typeof kiAccessList === "function" ? kiAccessList().filter(r => r && r.enabled) : []; } catch (e) { return []; } })();
  const eigen = row => { try { return typeof budgetEigener === "function" ? budgetEigener(row) : String((row && row.type) || "") === "openai_compatible"; } catch (e) { return false; } };
  const direkt = rows.filter(r => String((r && (r.type || r.id)) || "") !== "openhands");
  return {rows:direkt, alle:rows, eigene:direkt.some(eigen)};
}
/* Der Grund steht vor dem Start im Klartext; ein Klick auf „Starten“ ohne Voraussetzung erklärt nichts. */
function kiKapitelGrund(){
  if (!S.book) return "Zuerst ein Buch öffnen.";
  const write = typeof roleWhy === "function" ? roleWhy("section.update") : "";
  if (write) return write;
  const v = kiKapitelDienste();
  if (!v.rows.length)
    return v.alle.length
      ? "Für einen Vorschlag im Formular fehlt eine direkte KI-Verbindung; OpenHands überarbeitet im Arbeits-Branch. Einstellungen › KI."
      : "Keine KI-Verbindung eingerichtet. Einstellungen › KI.";
  if (!v.eigene && typeof ohConsentOk === "function" && !ohConsentOk())
    return "Die Zustimmung der Bibliothek zur Cloud-Übertragung fehlt (Bucheinstellungen › Cloud-Übertragung).";
  return "";
}
/* Der Plan: je Abschnitt Pfad, Titel und Manuskript. Was nicht mitgeht, steht mit Grund daneben. */
function kiKapitelPlan(nr){
  const c = chapters()[Number(nr) - 1], plan = {chapter:String(nr || ""), titel:(c && c.title) || "", teile:[], weggelassen:[]};
  if (!c) return plan;
  (c.sections || []).forEach(s => {
    const f = typeof cached === "function" ? cached(s.path) : null, text = f && f.text ? msOf(f.text).trim() : "";
    if (!text || text === "Noch nicht begonnen."){ plan.weggelassen.push({pfad:s.path, titel:s.title || "", grund:"Manuskript fehlt"}); return; }
    if (text.length > KI_KAP_ZEICHEN){ plan.weggelassen.push({pfad:s.path, titel:s.title || "", grund:"größer als " + KI_KAP_ZEICHEN + " Zeichen"}); return; }
    plan.teile.push({pfad:s.path, titel:s.title || "", alt:text});
  });
  return plan;
}
/* Der Auftragssatz nennt Grenzen und Umfang; die Regeln stehen im Text, damit jeder Dienst sie sieht. */
function kiKapitelAuftrag(plan, teil){
  const b = (S && S.book) || {}, titel = plan.titel || "das Kapitel";
  return `Überarbeite den Abschnitt „${teil.titel}“ aus dem Kapitel „${titel}“ des Buchs „${b.title || b.title_short || S.repo || "dieses Buch"}“. `
    + "Gib ausschließlich den überarbeiteten Text zurück – ohne Vorrede, ohne Nachwort, ohne Anführungszeichen um den ganzen Text, ohne Liste deiner Änderungen. "
    + "Inhalt, Handlung, Figuren, Perspektive und Zeit bleiben; du glättest Sprache, Rhythmus und Übergänge. Erfinde nichts hinzu und lass nichts weg. "
    + "Keine Floskeln und keine KI-typischen Muster: keine zusammenfassenden Formeln, keine Dreierreihen, keine Moral am Ende. "
    + "Speichere nichts und ändere keine Datei.\n\n--- Abschnitt ---\n" + teil.alt;
}
/* Aus Lauf und Text wird der Vorschlag. Nichts wird geschrieben. */
function kiKapitelVorschlag(teil, res){
  const neu = String((res && res.text) || "").trim(), alt = String(teil.alt || "").trim();
  const abgeschnitten = String((res && res.stop_reason) || "") === "max_tokens";
  const fehler = String((res && res.error_class) || "");
  return {pfad:teil.pfad, titel:teil.titel, alt:teil.alt, neu, abgeschnitten, error_class:fehler,
    model:String((res && res.model) || ""),
    hinweis: abgeschnitten ? "An der Ausgabegrenze abgeschnitten; so lässt sich der Abschnitt nicht übernehmen."
      : fehler ? "Der Lauf ist mit einem Fehler zu Ende gegangen; bitte prüfen."
      : !neu ? "Der Lauf hat keinen Text geliefert; es gibt nichts zu übernehmen."
      : neu === alt ? "Der Vorschlag entspricht dem Abschnitt; es gibt nichts zu ändern." : ""};
}
function kiKapitelNeu(){
  try { const box = document.getElementById("ki-kap-status"); if (box) box.innerHTML = kiKapitelStatusHtml(); } catch (e) {}
}
const kiKapitelPause = ms => new Promise(done => setTimeout(done, ms));
/* Ein Lauf bis zum Ende abwarten: Zustand fragen, kurz warten, Ergebnis holen. */
async function kiKapitelWarteAuf(id){
  for (let n = 0; n < KI_KAP_ABFRAGEN; n++){
    const st = await GW_PORTS.ai.status(id).catch(e => ({state:"err", text:errText(e)}));
    if (st.state !== "running" && st.state !== "queued"){
      if (st.state === "err" || st.state === "gone" || st.state === "canceled")
        throw {message:"Der Lauf ist nicht durchgelaufen: " + (st.text || "ohne Meldung")};
      return await GW_PORTS.ai.result(id).catch(() => null);
    }
    await kiKapitelPause(KI_KAP_WARTE_MS);
  }
  throw {message:"Der Lauf dauert länger als erwartet. Bitte das Formular neu öffnen; übernommen wurde nichts."};
}
/* Ein Kapitel: Abschnitt für Abschnitt, mit Zwischenstand. Abbrechen stoppt vor dem nächsten Abschnitt. */
async function kiKapitelStart(nr){
  const grund = kiKapitelGrund(); if (grund) return {ok:false, grund};
  const plan = kiKapitelPlan(nr);
  KI_KAP.chapter = plan.chapter; KI_KAP.plan = plan; KI_KAP.teile = []; KI_KAP.abgebrochen = false;
  if (!plan.teile.length){
    KI_KAP.hinweis = "Kein Abschnitt dieses Kapitels hat Text; es gibt nichts zu überarbeiten."; kiKapitelNeu();
    return {ok:false, grund:KI_KAP.hinweis};
  }
  KI_KAP.laeuft = true;
  try {
    for (let i = 0; i < plan.teile.length; i++){
      if (KI_KAP.abgebrochen) break;
      const teil = plan.teile[i];
      KI_KAP.hinweis = "Abschnitt " + (i + 1) + " von " + plan.teile.length + " läuft …"; kiKapitelNeu();
      try {
        const id = String((await GW_PORTS.ai.start(kiKapitelAuftrag(plan, teil),
          {art:"kapitel", inputs:{kind:"kapitel", chapter:plan.chapter, section:teil.pfad}})) || "");
        if (!id) throw {message:"Der Anschluss hat keine Kennung geliefert; einen Vorschlag kann die App so nicht abholen."};
        KI_KAP.teile.push(kiKapitelVorschlag(teil, await kiKapitelWarteAuf(id)));
      } catch (e) {
        KI_KAP.teile.push({pfad:teil.pfad, titel:teil.titel, alt:teil.alt, neu:"", abgeschnitten:false,
          error_class:"", hinweis:"Der Abschnitt ist nicht bearbeitet worden: " + errText(e)});
      }
      kiKapitelNeu();
    }
  } finally { KI_KAP.laeuft = false; }
  const offen = kiKapitelOffen();
  KI_KAP.hinweis = KI_KAP.abgebrochen ? "Abgebrochen. Fertige Vorschläge bleiben; offene Abschnitte wurden nicht geschickt."
    : offen ? "" : "Kein Abschnitt hat einen Vorschlag ergeben.";
  kiKapitelNeu();
  return {ok:true};
}
async function kiKapitelStartForm(form){
  const nr = String(((form && form.querySelector('[name="chapter"]')) || {}).value || "").trim();
  if (!/^\d+$/.test(nr)) return "Bitte ein Kapitel wählen.";
  const r = await kiKapitelStart(nr);
  return r.ok ? "" : (r.grund || "Es wurde nichts gestartet.");
}
function kiKapitelVerwerfen(){
  if (KI_KAP.laeuft) return {ok:false, grund:"Der Lauf läuft noch."};
  KI_KAP.teile = []; KI_KAP.plan = null; KI_KAP.hinweis = "Verworfen: nichts wurde gespeichert.";
  kiKapitelNeu();
  return {ok:true};
}
/* Übernehmen: nur geänderte, nicht abgeschnittene Vorschläge gehen als Änderungspaket auf den Arbeits-Branch.
   Der Klick ist die Bestätigung; ohne ihn wird nichts geschrieben. */
async function kiKapitelPaket(){
  if (KI_KAP.laeuft) return {ok:false, grund:"Der Lauf läuft noch."};
  const alle = KI_KAP.teile || [], halbe = alle.filter(t => t.abgeschnitten).map(t => t.titel || t.pfad);
  if (halbe.length) return {ok:false, grund:"An der Ausgabegrenze abgeschnitten: " + halbe.join(", ") + ". Diese Abschnitte werden nicht geschrieben."};
  const dateien = alle.filter(t => String(t.neu || "").trim() && t.neu.trim() !== String(t.alt || "").trim()
    && !t.error_class).map(t => ({path:t.pfad, content:t.neu}));
  if (!dateien.length) return {ok:false, grund: "Kein Abschnitt ist geändert; es wird nichts geschrieben."};
  const modell = (alle.find(t => t.model) || {}).model || "";
  try {
    const r = await commit(dateien, "Kapitelüberarbeitung übernommen (" + dateien.length + " Abschnitte)",
      {action:KI_KAP_AKTION, ki:{model:modell, art:"kapitel"}});
    KI_KAP.teile = []; KI_KAP.plan = null;
    S.msg = savedMsg("Kapitelüberarbeitung übernommen.", r);
    return {ok:true, r};
  } catch (e) { return {ok:false, grund:errText(e)}; }
}
/* Abschnitte mit einem brauchbaren Vorschlag: geändert, nicht abgeschnitten, ohne Fehler. */
function kiKapitelOffen(){
  return (KI_KAP.teile || []).filter(t => String(t.neu || "").trim() && t.neu.trim() !== String(t.alt || "").trim()
    && !t.abgeschnitten && !t.error_class).length;
}
function kiKapitelVorschlagHtml(t){
  const neu = String(t.neu || "").trim(), gleich = neu && neu === String(t.alt || "").trim();
  return `<div class="card" style="margin:8px 0"><b>${esc(t.titel || t.pfad)}</b>`
    + (t.hinweis ? ` <span class="dim">${esc(t.hinweis)}</span>` : "")
    + (neu && !gleich && !t.abgeschnitten && !t.error_class
      ? `<details style="margin-top:6px"><summary>Vorschlag ansehen</summary><p style="white-space:pre-wrap;margin:6px 0">${esc(neu)}</p></details>` : "")
    + `</div>`;
}
/* Was nicht mitgeht, steht mit Grund da: der Autor soll sehen, welcher Abschnitt fehlt. */
function kiKapitelWeggelassenHtml(){
  const weg = (KI_KAP.plan && KI_KAP.plan.weggelassen) || [];
  if (!weg.length) return "";
  return `<p class="dim" style="margin:6px 0">Nicht mitgeschickt: `
    + weg.map(t => esc(t.titel || t.pfad) + " (" + esc(t.grund) + ")").join(", ") + `</p>`;
}
function kiKapitelStatusHtml(){
  const v = KI_KAP;
  let out = v.hinweis ? `<p class="dim" role="status" style="margin:6px 0">${esc(v.hinweis)}</p>` : "";
  out += kiKapitelWeggelassenHtml();
  if (v.teile.length){
    out += v.teile.map(kiKapitelVorschlagHtml).join("");
    const offen = kiKapitelOffen();
    if (offen) out += `<div class="row" style="gap:8px;margin-top:6px"><button type="button" class="btn pri" data-kap="take">Übernehmen</button>`
      + ` <button type="button" class="btn" data-kap="drop">Verwerfen</button>`
      + ` <span class="dim">${offen} von ${v.teile.length} Abschnitten mit Vorschlag. Geschrieben wird erst mit „Übernehmen“.</span></div>`;
    else if (!v.laeuft) out += `<div class="row" style="gap:8px;margin-top:6px"><button type="button" class="btn" data-kap="drop">Verwerfen</button></div>`;
  }
  return out;
}
/* Der Reiter „Kapitelüberarbeitung“ bekommt die eigentliche Überarbeitung; die Vorprüfung bleibt darüber. */
function kiKapitelPanel(){
  const grund = kiKapitelGrund();
  if (grund && !KI_KAP.teile.length){
    /* Nur wenn es an der Verbindung liegt, führt der Knopf dorthin; bei fehlendem Schreibrecht wäre er falsch. */
    const einrichten = /KI-Verbindung|Zustimmung/.test(grund);
    return `<section class="card"><b>Kapitel mit KI überarbeiten</b><p class="dim" style="margin:6px 0">${esc(grund)}</p>`
      + (einrichten ? `<button class="btn" data-act="ki-setup">Einstellungen › KI</button>` : "") + `</section>`;
  }
  const laeuft = KI_KAP.laeuft;
  return `<section class="card"><b>Kapitel mit KI überarbeiten</b>`
    + `<p class="dim" style="margin:6px 0">Jeder Abschnitt des Kapitels geht einzeln über die eingeschaltete KI-Verbindung; das Ergebnis ist ein Vorschlag. Geschrieben wird erst mit „Übernehmen“ als Änderungspaket, übernommen ins Buch erst mit dessen Merge.</p>`
    + `<form data-ki="kapitel"><div style="margin:6px 0"><label class="dim" for="ki-kap-chapter">Kapitel</label> `
    + `<select id="ki-kap-chapter" class="in" name="chapter" style="max-width:360px">${kiOptions(kiChapterOptions(), KI_KAP.chapter || KI.chapter)}</select></div>`
    + `<button class="btn pri" data-ki-start="kapitel"${laeuft ? " disabled" : ""}>Kapitel überarbeiten lassen</button>`
    + (laeuft ? ` <button type="button" class="btn" data-kap="stop">Abbrechen</button>` : "")
    + `</form><div id="ki-kap-status" role="status">${kiKapitelStatusHtml()}</div></section>`;
}
document.addEventListener("click", async ev => {
  const b = ev.target && ev.target.closest ? ev.target.closest("[data-kap]") : null; if (!b) return;
  ev.preventDefault();
  const k = b.dataset.kap;
  if (k === "take"){ const r = await kiKapitelPaket(); if (!r.ok) S.msg = {kind:"warn", html:esc(r.grund || "")}; return kiView(); }
  if (k === "drop"){ kiKapitelVerwerfen(); return kiKapitelNeu(); }
  if (k === "stop"){ KI_KAP.abgebrochen = true; KI_KAP.hinweis = "Wird nach dem laufenden Abschnitt angehalten …"; return kiKapitelNeu(); }
});
