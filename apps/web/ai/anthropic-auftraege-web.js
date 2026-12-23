/* Auftragsanbindung für Anthropic (#1584, Q413): Chat, Recherche und Analyse eines Abschnitts.
   Die Anfrage und den Lauf führt `anthropic-web.js` (A1/A2); hier steht nur, was je Auftragsart gefragt
   wird und wie der Abschnitt als Zusammenhang mitgeht. Formulare rufen `gwAnthropicAuftragStart` und
   bekommen eine Kennung aus dem Rahmen (#1264) – Status, Ergebnis und Abbruch bleiben dort.

   Was hier gilt:
   - Der Auftrag gehört dem Autor. Ohne Text startet nichts; die Meldung sagt das im Klartext.
   - Der Abschnitt ergänzt die Frage, er ersetzt sie nicht.
   - Je Auftragsart ein eigener Systemtext: Recherche verlangt Quellen, Analyse Stellen mit Zitat.
   - Welche Arten es gibt, steht in `GW_ANTHROPIC_TASKS` (A1/A2); eine Art außerhalb dieser Liste lehnt der
     Rahmen im Klartext ab, und es geht keine Anfrage hinaus. Kapitel (Q414) und buchweite Läufe (Q421)
     bauen auf dieser Anbindung auf. */
const GW_ANTHROPIC_SYSTEM = Object.freeze({
  chat: "Du hilfst beim Schreiben eines Buchs. Antworte knapp und auf Deutsch. Erfinde keine Stellen aus dem Buch und keine Tatsachen; was du nicht weißt, sagst du.",
  recherche: "Du recherchierst Fakten für ein Buch. Nenne zu jeder Aussage eine Quelle, wenn du eine kennst; ohne Quelle sagst du es ausdrücklich. Erfinde keine Titel, Zahlen oder Zitate.",
  analyse: "Du prüfst einen Buchabschnitt. Nenne konkrete Stellen mit kurzem Zitat und was daran auffällt: Wiederholungen, Sprünge, unklare Bezüge, Tempowechsel. Keine Note, keine Nacherzählung des Inhalts.",
  kapitel: "Du überarbeitest ein Kapitel eines Buchs. Gib ausschließlich den überarbeiteten Text zurück – ohne Vorrede, ohne Nachwort, ohne Anführungszeichen um den ganzen Text, ohne Liste deiner Änderungen. Inhalt, Handlung, Figuren, Perspektive und Zeit bleiben; du glättest Sprache, Rhythmus und Übergänge. Erfinde nichts hinzu und lasse nichts weg.",
  figur: "Du bist eine Figur aus einem Buch und antwortest in ihrer Stimme, in der ersten Person und auf Deutsch. Du weißt nur, was diese Figur weiß, und erfindest keine Ereignisse, die im Buch nicht stehen. Bleib knapp; wenn etwas außerhalb ihres Wissens liegt, sagt die Figur das."
});
/* Der Abschnitt als Zusammenhang, mit Titel wenn vorhanden. */
function gwAnthropicKontext(opts){
  const text = String((opts && opts.abschnitt) || "").trim();
  if (!text) return "";
  const titel = String((opts && opts.titel) || "").trim();
  return "Abschnitt" + (titel ? " „" + titel + "“" : "") + ":\n" + text;
}
/* Dieselbe Grenze, die ein Teil im buchweiten Lauf haben darf (`GW_ANTHROPIC_BUCH_GRENZEN.zeichenJeTeil`).
   Ein längerer Abschnitt geht nicht als Anfrage hinaus; die Meldung sagt es, statt den Fehler des
   Anschlusses zu zeigen. */
const GW_ANTHROPIC_ABSCHNITT_MAX = 24000;
/* Aus Frage, Abschnitt und Wahl wird der Auftrag: Art, Text, Systemtext, Modell, Obergrenze. */
function gwAnthropicAufgabe(prompt, opts){
  opts = opts || {};
  const art = String(opts.art || "chat");
  const abschnitt = String(opts.abschnitt || "").trim();
  if (abschnitt.length > GW_ANTHROPIC_ABSCHNITT_MAX)
    throw {code:"ai_lauf", error_class:"invalid",
      message:"Der Abschnitt ist zu lang für eine Anfrage (" + abschnitt.length + " Zeichen, höchstens " +
        GW_ANTHROPIC_ABSCHNITT_MAX + "). Bitte teilen – ein buchweiter Lauf schickt Teile in dieser Größe."};
  const frage = String(prompt || "").trim(), kontext = gwAnthropicKontext(opts);
  return {
    art,
    text: [frage, kontext].filter(Boolean).join("\n\n"),
    /* Beim Figurengespräch gehört Name, Rolle und Wissen der Figur in den Systemtext; ohne diese Angaben
       bleibt es beim allgemeinen Text. Sonst antwortete eine Figur, die nicht weiß, wer sie ist. */
    system: art === "figur" && typeof gwAnthropicFigurSystem === "function" ? gwAnthropicFigurSystem(opts)
      : GW_ANTHROPIC_SYSTEM[art] || GW_ANTHROPIC_SYSTEM.chat,
    model: String(opts.model || ""),
    maxTokens: Number(opts.maxTokens) || 0
  };
}
/* Voraussetzung jedes Auftrags über diesen Anschluss (Q429): ohne Schlüssel wird nichts gestartet,
   und der Rahmen sagt das vorher im Klartext. */
const GW_ANTHROPIC_NEEDS = ["anthropicKey"];
/* Der Weg über den Rahmen: gleiche Form wie jeder Lauf, geführt von `anthropic-web.js`. */
function gwAnthropicWeg(){ return gwExecutorWrap(gwExecutorMake(GW_ANTHROPIC_PROVIDER)); }
/* Ein Auftrag über den Rahmen. */
/* #1820: Vor dem Senden frisch lesen. Anthropic hat keinen Arbeitsordner; der Abschnitt ist der Text, den
   diese Seite geladen hat. Ist der Branch auf GitHub weiter, geht der neue Text mit – die Eingabe des Autors
   bleibt, getauscht wird nur der Buchtext. */
async function gwAnthropicFrisch(opts){
  const o = Object.assign({}, opts || {});
  if (!o.pfad || typeof gwAbgleichDateiFrisch !== "function") return {opts:o, abgleich:""};
  const frisch = await gwAbgleichDateiFrisch(o.pfad, o);
  if (!frisch || typeof frisch.text !== "string") return {opts:o, abgleich:"Abgleich fehlgeschlagen: der Abschnitt konnte nicht neu gelesen werden; der bisher geladene Text geht mit."};
  if (frisch.text === String(o.abschnitt || "")) return {opts:o, abgleich:"Stand aktuell."};
  return {opts:Object.assign({}, o, {abschnitt:frisch.text, commit:frisch.commit}),
    abgleich:"Stand wurde aktualisiert: der Abschnitt wurde neu gelesen."};
}
async function gwAnthropicAuftragStart(prompt, opts){
  const frisch = await gwAnthropicFrisch(opts);
  const o = frisch.opts;
  const aufgabe = gwAnthropicAufgabe(prompt, o);
  return gwAnthropicWeg().start(aufgabe.text, Object.assign({}, o,
    {art:aufgabe.art, system:aufgabe.system, model:aufgabe.model, maxTokens:aufgabe.maxTokens,
     abgleich:frisch.abgleich, needs:GW_ANTHROPIC_NEEDS}));
}

/* ---------- Kapitelüberarbeitung (Q414): Vorschlag zuerst, Änderungspaket erst nach Bestätigung ----------
   Der Lauf liefert Text. Dieser Text ist ein Vorschlag und liegt nur im Speicher; das Buch und der
   Arbeits-Branch bleiben unberührt, bis der Autor ausdrücklich bestätigt (`bestaetigt:true`). Erst dann
   schreibt `gwAnthropicPaketSchreiben` die Datei auf den Arbeits-Branch und öffnet das Änderungspaket –
   übernommen ins Buch wird es wie jedes Paket erst mit dem Merge. */
const GW_ANTHROPIC_PAKET_AKTION = "ai.kapitel.uebernahme";
async function gwAnthropicKapitelStart(prompt, opts){
  const frisch = await gwAnthropicFrisch(opts);
  const o = frisch.opts;
  const aufgabe = gwAnthropicAufgabe(prompt, Object.assign({}, o, {art:"kapitel"}));
  return gwAnthropicWeg().start(aufgabe.text, Object.assign({}, o,
    {art:"kapitel", system:aufgabe.system, model:aufgabe.model, maxTokens:aufgabe.maxTokens,
     abgleich:frisch.abgleich, needs:GW_ANTHROPIC_NEEDS}));
}
/* Aus dem Lauf wird der Vorschlag: was war da, was soll hin, wohin gehört es. Nichts wird geschrieben. */
async function gwAnthropicPaketVorschlag(id, opts){
  opts = opts || {};
  const res = await gwAnthropicWeg().result(id);
  const neu = String((res && res.text) || "").trim(), alt = String(opts.abschnitt || "");
  /* Ein halbes Kapitel ist kein Vorschlag: bei `max_tokens` bricht das Modell mitten im Text ab. */
  const abgeschnitten = String((res && res.stop_reason) || "") === "max_tokens";
  const hinweis = abgeschnitten
    ? "Die Antwort ist an der Ausgabegrenze abgeschnitten; so lässt sich das Kapitel nicht übernehmen. Bitte in kleineren Teilen überarbeiten lassen."
    : !neu ? "Der Lauf hat keinen Text geliefert; es gibt nichts zu übernehmen."
    : neu === alt.trim() ? "Der Vorschlag entspricht dem Abschnitt; es gibt nichts zu ändern."
    : String((res && res.error_class) || "") ? "Der Lauf ist mit einem Fehler zu Ende gegangen; bitte prüfen."
    : "";
  return {id:String(id || ""), art:"kapitel", pfad:String(opts.pfad || ""), titel:String(opts.titel || ""),
    abschnitt:alt, alt, neu, hinweis, abgeschnitten, usage:(res && res.usage) || {},
    error_class:String((res && res.error_class) || "")};
}
/* Vorschlag und zwischenzeitliche Änderung zusammenführen; `null` heißt: kein Vergleich möglich,
   `{ok:false}`: beide ändern dieselbe Stelle verschieden. */
function gwAnthropicZusammenfuehren(alt, jetzt, neu){
  if (typeof merge3 !== "function") return null;
  let stuecke;
  try { stuecke = merge3(alt, jetzt, neu); } catch (e) { return null; }
  if (!Array.isArray(stuecke)) return null;
  if (stuecke.some(t => t && typeof t === "object" && t.conflict)) return {ok:false};
  return {ok:true, text:stuecke.join("\n\n")};
}
/* Erst nach Bestätigung: Datei auf den Arbeits-Branch, dann Änderungspaket. Ohne `bestaetigt:true` nichts. */
async function gwAnthropicPaketSchreiben(vorschlag, opts){
  opts = opts || {};
  const refuse = message => ({code:"ai_lauf", error_class:"invalid", message});
  if (!vorschlag || typeof vorschlag !== "object" || !String(vorschlag.neu || "").trim())
    throw refuse("Der Vorschlag ist leer; es wird nichts geschrieben.");
  if (!String(vorschlag.pfad || "").trim())
    throw refuse("Dem Vorschlag fehlt die Datei; es wird nichts geschrieben.");
  if (vorschlag.abgeschnitten === true)
    throw refuse("Der Vorschlag ist an der Ausgabegrenze abgeschnitten; ein halbes Kapitel wird nicht geschrieben.");
  if (opts.bestaetigt !== true)
    throw refuse("Der Vorschlag wird erst nach deiner Bestätigung geschrieben. Ohne Bestätigung bleibt das Buch unverändert.");
  const git = typeof GW_PORTS === "object" && GW_PORTS ? GW_PORTS.git : null;
  if (!git || typeof git.pushFiles !== "function")
    throw refuse("Ohne Git-Anschluss lässt sich kein Änderungspaket anlegen.");
  const branch = String(opts.branch || "").trim();
  if (!branch) throw refuse("Ohne Arbeits-Branch lässt sich kein Änderungspaket anlegen.");
  /* Der Vorschlag entstand aus einem bestimmten Text. Ist die Datei auf dem Branch inzwischen anders, wird
     zusammengeführt (#662, `merge3`): die Arbeit von eben bleibt stehen, der Vorschlag kommt dazu. Nur wo
     beide dieselbe Stelle verschieden geändert haben, wird nichts geschrieben. */
  const alt = String(vorschlag.alt || "");
  let inhalt = String(vorschlag.neu || "");
  if (alt.trim() && typeof git.getFile === "function"){
    let jetzt = null;
    try { jetzt = await git.getFile(vorschlag.pfad, branch, {optional:true}); }
    catch (e) { throw refuse("Der Abschnitt lässt sich auf dem Arbeits-Branch nicht prüfen; es wird nichts geschrieben."); }
    if (jetzt && String(jetzt.text || "").trimEnd() !== alt.trimEnd()){
      const zusammen = gwAnthropicZusammenfuehren(alt, String(jetzt.text || ""), inhalt);
      if (!zusammen || !zusammen.ok)
        throw refuse("Der Abschnitt hat sich seit dem Vorschlag geändert, und beide Fassungen ändern dieselbe Stelle; es wird nichts geschrieben. Bitte den Vorschlag neu erzeugen.");
      inhalt = zusammen.text;
    }
  }
  const nachricht = String(opts.nachricht || ("Kapitel überarbeitet: " + (vorschlag.titel || vorschlag.pfad)));
  await git.pushFiles(branch, [{path:vorschlag.pfad, content:inhalt}], nachricht, GW_ANTHROPIC_PAKET_AKTION);
  let url = "";
  if (typeof git.createPR === "function"){
    try {
      const pr = await git.createPR({head:branch, base:String(opts.base || ""), title:nachricht,
        body:"Überarbeiteter Kapiteltext aus einem Vorschlag. Inhalt und Handlung bleiben; ins Buch kommt er erst mit dem Merge des Pakets."});
      url = String((pr && (pr.html_url || pr.url)) || "");
    } catch (e) { url = ""; }   // ein bestehendes Paket zum selben Branch bleibt gültig
  }
  return {ok:true, branch, pfad:vorschlag.pfad, url, nachricht};
}

/* ---------- Figurengespräch (Q414): mehrere Züge, kein Änderungspaket ----------
   Die Figur antwortet; nichts davon wird geschrieben. Der Verlauf geht als Nachrichtenliste mit, damit
   die Figur beim nächsten Zug ihre eigenen Worte kennt. */
function gwAnthropicFigurSystem(opts){
  opts = opts || {};
  const name = String(opts.figur || "").trim(), rolle = String(opts.rolle || "").trim(),
    wissen = String(opts.wissen || "").trim();
  return GW_ANTHROPIC_SYSTEM.figur + (name ? "\n\nFigur: " + name + (rolle ? " (" + rolle + ")" : "") : "") +
    (wissen ? "\nWas die Figur weiß: " + wissen : "");
}
function gwAnthropicFigurVerlauf(verlauf, frage){
  const out = Array.isArray(verlauf) ? verlauf.map(z => ({role:String((z && z.role) || "user"), content:String((z && z.content) || "")})) : [];
  const text = String(frage || "").trim();
  if (!text) return out;
  /* Anthropic verlangt abwechselnde Rollen. Endet der Verlauf schon mit einer Frage (die Figur hat nicht
     geantwortet, etwa nach einem Fehler), wird der neue Zug angehängt statt eine zweite Frage zu öffnen. */
  const letzte = out[out.length - 1];
  if (letzte && letzte.role === "user"){
    out[out.length - 1] = {role:"user", content:(letzte.content ? letzte.content + "\n\n" : "") + text};
    return out;
  }
  out.push({role:"user", content:text});
  return out;
}
/* Grenzen für den Verlauf: ein Figurengespräch wächst sonst bis über die Kontextgrenze und endet im
   Fehler. Für die Anfrage bleibt der jüngste Teil; die erste Nachricht ist immer eine Frage. Der Verlauf
   beim Autor bleibt vollständig – gekürzt wird nur, was hinausgeht. */
const GW_ANTHROPIC_VERLAUF_MAX = 12, GW_ANTHROPIC_VERLAUF_ZEICHEN = 12000;
function gwAnthropicVerlaufKuerzen(messages, opts){
  opts = opts || {};
  const alle = Array.isArray(messages) ? messages : [];
  const maxN = Number(opts.maxNachrichten) > 0 ? Math.floor(Number(opts.maxNachrichten)) : GW_ANTHROPIC_VERLAUF_MAX;
  const maxZ = Number(opts.maxZeichen) > 0 ? Math.floor(Number(opts.maxZeichen)) : GW_ANTHROPIC_VERLAUF_ZEICHEN;
  let out = alle.slice();
  const zeichen = liste => liste.reduce((n, z) => n + String((z && z.content) || "").length, 0);
  while (out.length > maxN) out.shift();
  while (out.length > 1 && zeichen(out) > maxZ) out.shift();
  while (out.length && out[0].role !== "user") out.shift();
  if (!out.length && alle.length) out = [alle[alle.length - 1]];
  return out;
}
async function gwAnthropicFigurWeiter(verlauf, frage, opts){
  opts = opts || {};
  const messages = gwAnthropicVerlaufKuerzen(gwAnthropicFigurVerlauf(verlauf, frage), opts);
  if (!messages.length)
    throw {code:"ai_lauf", error_class:"invalid", message:"Bitte eine Frage an die Figur eintragen."};
  return gwAnthropicWeg().start(String(frage || ""), Object.assign({}, opts,
    {art:"figur", system:gwAnthropicFigurSystem(opts), messages, needs:GW_ANTHROPIC_NEEDS}));
}
async function gwAnthropicFigurStart(frage, opts){
  return gwAnthropicFigurWeiter([], frage, opts || {});
}
/* Die Antwort der Figur und der gewachsene Verlauf für den nächsten Zug. */
async function gwAnthropicFigurAntwort(id, verlauf, frage){
  const res = await gwAnthropicWeg().result(id);
  const text = String((res && res.text) || "").trim();
  const out = gwAnthropicFigurVerlauf(verlauf, frage);
  if (text) out.push({role:"assistant", content:text});
  /* Bei `max_tokens` endet die Antwort mitten im Satz. Sie bleibt im Verlauf – als Gesprächsbeitrag ist
     sie brauchbar –, aber die Ansicht soll es sagen können. */
  const abgeschnitten = String((res && res.stop_reason) || "") === "max_tokens";
  return {text, verlauf:out, abgeschnitten, error_class:String((res && res.error_class) || ""),
    hinweis: abgeschnitten ? "Die Antwort ist an der Ausgabegrenze abgeschnitten; bitte weiterfragen." : ""};
}
