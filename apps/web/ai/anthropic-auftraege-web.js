/* Auftragsanbindung für Anthropic (#1584, Q413): Chat, Recherche und Analyse eines Abschnitts.
   Die Anfrage und den Lauf führt `anthropic-web.js` (A1/A2); hier steht nur, was je Auftragsart gefragt
   wird und wie der Abschnitt als Zusammenhang mitgeht. Formulare rufen `gwAnthropicAuftragStart` und
   bekommen eine Kennung aus dem Rahmen (#1264) – Status, Ergebnis und Abbruch bleiben dort.

   Was hier gilt:
   - Der Auftrag gehört dem Autor. Ohne Text startet nichts; die Meldung sagt das im Klartext.
   - Der Abschnitt ergänzt die Frage, er ersetzt sie nicht.
   - Je Auftragsart ein eigener Systemtext: Recherche verlangt Quellen, Analyse Stellen mit Zitat.
   - Arten, die A1/A2 nicht führt (`kapitel`, `figur`, buchweit), meldet der Rahmen im Klartext; es geht
     keine Anfrage hinaus. */
const GW_ANTHROPIC_SYSTEM = Object.freeze({
  chat: "Du hilfst beim Schreiben eines Buchs. Antworte knapp und auf Deutsch. Erfinde keine Stellen aus dem Buch und keine Tatsachen; was du nicht weißt, sagst du.",
  recherche: "Du recherchierst Fakten für ein Buch. Nenne zu jeder Aussage eine Quelle, wenn du eine kennst; ohne Quelle sagst du es ausdrücklich. Erfinde keine Titel, Zahlen oder Zitate.",
  analyse: "Du prüfst einen Buchabschnitt. Nenne konkrete Stellen mit kurzem Zitat und was daran auffällt: Wiederholungen, Sprünge, unklare Bezüge, Tempowechsel. Keine Note, keine Nacherzählung des Inhalts."
});
/* Der Abschnitt als Zusammenhang, mit Titel wenn vorhanden. */
function gwAnthropicKontext(opts){
  const text = String((opts && opts.abschnitt) || "").trim();
  if (!text) return "";
  const titel = String((opts && opts.titel) || "").trim();
  return "Abschnitt" + (titel ? " „" + titel + "“" : "") + ":\n" + text;
}
/* Aus Frage, Abschnitt und Wahl wird der Auftrag: Art, Text, Systemtext, Modell, Obergrenze. */
function gwAnthropicAufgabe(prompt, opts){
  opts = opts || {};
  const art = String(opts.art || "chat");
  const frage = String(prompt || "").trim(), kontext = gwAnthropicKontext(opts);
  return {
    art,
    text: [frage, kontext].filter(Boolean).join("\n\n"),
    system: GW_ANTHROPIC_SYSTEM[art] || GW_ANTHROPIC_SYSTEM.chat,
    model: String(opts.model || ""),
    maxTokens: Number(opts.maxTokens) || 0
  };
}
/* Ein Auftrag über den Rahmen: gleiche Form wie jeder Lauf, geführt von `anthropic-web.js`. */
async function gwAnthropicAuftragStart(prompt, opts){
  opts = opts || {};
  const aufgabe = gwAnthropicAufgabe(prompt, opts);
  const weg = gwExecutorWrap(gwExecutorMake(GW_ANTHROPIC_PROVIDER));
  return weg.start(aufgabe.text, Object.assign({}, opts,
    {art:aufgabe.art, system:aufgabe.system, model:aufgabe.model, maxTokens:aufgabe.maxTokens}));
}
