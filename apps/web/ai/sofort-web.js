/* Gemeinsamer Weg der „Sofort“-Aktionen (#1870, Teil A): ein Modellaufruf, der direkt in der App antwortet.
   KI-Entwurf, Recherche ohne Internet, Figuren vorschlagen, Rückfrage der Hinweisdurchsicht und das kurze
   Umformulieren an der Markierung rufen alle `S.sample(messages, opts)` auf. Welcher Dienst antwortet,
   entscheidet hier die Reihenfolge der Verbindungen aus der Bibliothek (Position 1 zuerst), nicht die Ansicht.

   Was hier gilt und nicht in den Ansichten:
   - Nur Dienste, die direkt antworten (Anthropic, OpenAI, Google, OpenAI-kompatible). OpenHands arbeitet im
     Repository und liefert kein Ergebnis an das Formular; es fällt mit `nurDirekt` aus der Kette, statt einen
     Agentenlauf zu starten. Die GitHub-Action bleibt der Weg für alles, was ins Repository schreibt.
   - Zustimmung der Bibliothek, Tageslimit und Schlüssel gelten wie bei jedem anderen Lauf: gestartet wird über
     `GW_PORTS.ai`, also über dieselbe Kette mit Reservierung und Rückfall (`aiLaufMitRueckfall`).
   - Kein Dienst, kein Knopf ohne Grund: `gwSofortGrund()` nennt den Grund im Klartext und `gwSofortSetupHtml()`
     führt zu Einstellungen › KI.
   - Ein Fehler trägt Klartext und Klasse; der Auftrag bleibt im Formular, weil die Ansicht ihn behält.
   - `opts.tools` wird nicht ausgewertet: Ein direkter Modellaufruf hat keinen Repository-Zugriff. Die Ansicht
     darf Werkzeuge mitgeben, sie gehen nicht hinaus.

   Der Chat (antworten-web.js, `gwAntwortZug`) geht durch dieselbe Kette, darf aber zuerst OpenHands nehmen:
   Er hält den Verlauf im Blick und braucht kein Ergebnis im Formular. Hier ist OpenHands bewusst draußen. */
const GW_SOFORT_ARTEN = Object.freeze(["anthropic", "openai", "google", "openai_compatible"]);
const GW_SOFORT_TAKT_MS = 400, GW_SOFORT_ZEIT_MS = 180000;
const GW_SOFORT_FEHLER = Object.freeze({
  auth: "Der Schlüssel wurde abgelehnt. Prüfe ihn in Einstellungen › KI.",
  rate_limit: "Der Dienst bremst gerade (zu viele Anfragen). Warte kurz und versuche es erneut.",
  quota: "Das Guthaben beim Dienst reicht nicht. Lade es auf oder nimm eine andere Verbindung.",
  budget: "Das Tageslimit dieser Verbindung ist erreicht. Weiter geht es am nächsten Tag oder mit einer anderen Verbindung.",
  unavailable: "Der Dienst ist gerade nicht erreichbar. Versuche es später erneut.",
  invalid: "Der Dienst hat den Auftrag nicht angenommen; er ist vermutlich zu groß. Kürze den Text.",
  capability_missing: "Dieser Dienst kann den Auftrag nicht. Nimm eine andere Verbindung in Einstellungen › KI."
});

function gwSofortArt(row){
  try { if (typeof kiAccessType === "function") return String(kiAccessType(row) || ""); } catch (e) {}
  return String((row && (row.type || row.id)) || "");
}
/* Die eingeschalteten Verbindungen, die selbst antworten – in ihrer Reihenfolge (Position 1 zuerst). */
function gwSofortKette(){
  let rows = [];
  try { rows = typeof kiAccessList === "function" ? kiAccessList() : []; } catch (e) { rows = []; }
  return (Array.isArray(rows) ? rows : []).filter(row => row && row.enabled && GW_SOFORT_ARTEN.indexOf(gwSofortArt(row)) >= 0);
}
function gwSofortBereit(){ return gwSofortKette().length > 0; }
/* Kurzform für die Vorlagen: „Sofort“ ist möglich. In der Claude-Fassung fehlt diese Datei; dort gilt S.sample. */
function gwSofortDa(){ return gwSofortBereit(); }
function gwSofortName(row){ return String((row && (row.name || row.id)) || "Verbindung"); }
/* Für Hinweise: wer zuerst gefragt wird. */
function gwSofortErste(){
  const kette = gwSofortKette();
  return kette.length ? {name:gwSofortName(kette[0]), platz:Number(kette[0].position || kette[0].platz) || 1} : null;
}
function gwSofortGrund(){
  return "Kein KI-Dienst eingeschaltet, der sofort antwortet. „Sofort“ braucht eine Verbindung mit Schlüssel – "
    + "Anthropic, OpenAI, Google oder ein eigener OpenAI-kompatibler Server. OpenHands und die GitHub-Action "
    + "arbeiten im Repository und liefern kein Ergebnis in die App. Trage den Schlüssel in Einstellungen › KI ein "
    + "und schalte die Verbindung dort ein.";
}
function gwSofortFehler(){
  return {code:"ai_setup", setup:true, einstellungen:"ki", message:gwSofortGrund()};
}
/* Der Weg zu den Einstellungen als Knopf; die Ansichten hängen ihn an ihre Meldung. */
function gwSofortSetupHtml(){
  return '<button class="link" data-act="set-ai-setup">Einstellungen › KI</button>';
}
/* Meldung einer Ansicht: Grund im Klartext und der Knopf zu den Einstellungen, wenn kein Dienst antwortet. */
function gwSofortMeldung(){
  return esc(gwSofortGrund()) + " " + gwSofortSetupHtml();
}
/* `S.sample` nach einer Änderung an den Einstellungen neu setzen; ohne Dienst bleibt es leer, damit die
   Ansichten den Knopf sperren und den Grund nennen können. */
function gwSofortAuffrischen(){
  if (typeof S === "object" && S) S.sample = gwSofortBereit() ? gwSofortSample : null;
  return !!(typeof S === "object" && S && S.sample);
}
/* Aus Nachrichten und Wahl wird der Auftrag: Frage, Systemtext, Verlauf. Ein einzelner Text bleibt ein
   einzelner Zug; ein Verlauf geht als Liste mit, damit ein Figurengespräch seine eigenen Worte kennt. */
function gwSofortAufgabe(messages, opts){
  opts = opts || {};
  const liste = (Array.isArray(messages) ? messages : []).filter(m => m && typeof m === "object");
  const system = String(opts.system || liste.filter(m => m.role === "system").map(m => String(m.content || "")).join("\n\n")).trim();
  const zug = liste.filter(m => m.role === "user" || m.role === "assistant")
    .map(m => ({role:m.role, content:String(m.content || "")})).filter(m => m.content.trim());
  const frage = zug.filter(m => m.role === "user").pop();
  const text = String((frage && frage.content) || opts.prompt || "").trim();
  return {text, system, messages:zug.length > 1 ? zug : []};
}
/* Warten, bis der Dienst geantwortet hat. Die direkten Anschlüsse melden den Zustand, die Antwort selbst
   steht im Ergebnis; ohne Ende kommt der Klartext der Zeitüberschreitung statt eines hängenden Formulars. */
async function gwSofortWarten(id, opts){
  const frist = Date.now() + (Number(opts && opts.zeit_ms) > 0 ? Number(opts.zeit_ms) : GW_SOFORT_ZEIT_MS);
  for (;;){
    const st = await GW_PORTS.ai.status(id);
    const state = String((st && st.state) || "");
    if (state !== "running" && state !== "queued" && state !== "pending") return {st, state};
    if (Date.now() > frist)
      throw {code:"ai_lauf", error_class:"unavailable", timeout:true,
        message:"Der KI-Dienst hat nicht rechtzeitig geantwortet (Zeitüberschreitung). Der Auftrag bleibt im Formular; versuche es erneut."};
    await new Promise(done => setTimeout(done, GW_SOFORT_TAKT_MS));
  }
}
/* `S.sample`: eine Frage, eine Antwort. Ergebnis wie bei den anderen Läufen: Text, Modell, Verbrauch. */
async function gwSofortSample(messages, opts){
  opts = opts || {};
  if (!gwSofortBereit()) throw gwSofortFehler();
  const auf = gwSofortAufgabe(messages, opts);
  if (!auf.text) throw {code:"ai_lauf", error_class:"invalid", message:"Bitte den Auftrag eintragen."};
  const id = String((await GW_PORTS.ai.start(auf.text, {art:"chat", system:auf.system, messages:auf.messages,
    model:String(opts.model || ""), maxTokens:Number(opts.maxTokens) || 0, nurDirekt:true, needs:[]})) || "");
  if (!id) throw {code:"ai_lauf", message:"Der KI-Dienst hat keinen Lauf begonnen. Prüfe die Verbindung in Einstellungen › KI."};
  const {st, state} = await gwSofortWarten(id, opts);
  const res = await GW_PORTS.ai.result(id);
  const text = String((res && res.text) || ""), klasse = String((res && res.error_class) || "");
  if (klasse || state === "err")
    throw {code:"ai_lauf", error_class:klasse || "unknown",
      message:GW_SOFORT_FEHLER[klasse] || String((st && st.text) || "") || "Der Dienst hat den Auftrag nicht beendet."};
  if (!text.trim())
    throw {code:"ai_lauf", error_class:"invalid", message:"Der KI-Dienst hat keinen Text geliefert. Bitte noch einmal versuchen."};
  /* Ohne Live-Ausgabe kommt der Text am Ende in einem Zug; die Ansicht zeigt ihn dann vollständig. */
  try { if (typeof opts.onText === "function") opts.onText({text}); } catch (e) {}
  const usd = res && res.usage ? Number(res.usage.cost_usd) : NaN;
  const uebernahme = typeof GW_PORTS.ai.uebernahme === "function" ? String(GW_PORTS.ai.uebernahme() || "") : "";
  return {text, model:String((res && res.model) || ""), usage:(res && res.usage) || {},
    cost:Number.isFinite(usd) ? usd : "", stop_reason:String((res && res.stop_reason) || ""),
    hinweis:String((res && res.hinweis) || ""), uebernahme};
}
GW_PORTS.sofort = {
  bereit: gwSofortBereit, grund: gwSofortGrund, meldung: gwSofortMeldung, erste: gwSofortErste,
  kette: () => gwSofortKette().map(row => ({name:gwSofortName(row), art:gwSofortArt(row)})),
  auffrischen: gwSofortAuffrischen, sample: gwSofortSample
};
