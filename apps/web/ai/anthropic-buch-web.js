/* Buchweite Läufe über den Anthropic-Anschluss (#1584, Q421).
   Der Autor gibt Teile des Buchs frei (Pfad, Titel, Text); hier wird daraus ein Plan, der jeden Teil einzeln
   schickt, die Vorschläge sammelt und erst nach Bestätigung als Änderungspaket schreibt. Gelesen wird nur,
   was im Plan steht – kein Durchsuchen des Buchs, kein Nachladen.

   Grenzen, bewusst benannt (auch `gwAnthropicBuchGrenzen()`):
   - **Umfang:** höchstens `GW_ANTHROPIC_BUCH_GRENZEN.teile` Teile je Lauf, `zeichenJeTeil` Zeichen je Teil
     und `zeichenGesamt` Zeichen zusammen. Was nicht passt, steht in `weggelassen` mit Grund und wird nicht
     geschickt – der Autor entscheidet, was er teilt.
   - **Kein Schreiben:** der Lauf schreibt nie selbst. Ergebnis sind Vorschläge; das Änderungspaket entsteht
     mit `gwAnthropicBuchPaket` und nur mit `bestaetigt:true`.
   - **Kein Fortsetzen:** ein Abbruch stoppt zwischen den Teilen; fertige Vorschläge bleiben, offene Teile
     werden nicht mehr geschickt.
   - **Grenze zu OpenHands:** OpenHands arbeitet im Arbeits-Branch, kann bauen, prüfen und Tests laufen
     lassen; dieser Weg liest und formuliert nur. Für Umbauten über Dateien hinweg, Prüfläufe und alles, was
     das Repository verändert, bleibt OpenHands der Anschluss.
   - **Kosten:** Token werden gezählt und im Hinweis genannt; Preise stehen in der Kostenzeile, hier wird
     nichts geschätzt (`capabilities().cost` bleibt deshalb `false`). */
const GW_ANTHROPIC_BUCH_GRENZEN = Object.freeze({teile:12, zeichenJeTeil:24000, zeichenGesamt:120000});
const GW_ANTHROPIC_BUCH_AKTION = "ai.buch.uebernahme";
const GW_ANTHROPIC_BUCH_RUNS = Object.create(null);
const GW_ANTHROPIC_BUCH_LETZTE = 10;

/* Die Grenzen als Klartext, für Ansichten und Tests. */
function gwAnthropicBuchGrenzen(){
  return [
    "Höchstens " + GW_ANTHROPIC_BUCH_GRENZEN.teile + " Teile je Lauf, " + GW_ANTHROPIC_BUCH_GRENZEN.zeichenJeTeil +
      " Zeichen je Teil, " + GW_ANTHROPIC_BUCH_GRENZEN.zeichenGesamt + " Zeichen zusammen.",
    "Gelesen wird nur, was der Plan umfasst; das Buch wird nicht durchsucht.",
    "Der Lauf schreibt nichts; das Änderungspaket entsteht erst nach Bestätigung.",
    "Ein Abbruch stoppt zwischen den Teilen; fertige Vorschläge bleiben, offene Teile werden nicht geschickt.",
    "Für Umbauten über Dateien hinweg, Prüfläufe und alles, was das Repository verändert, bleibt OpenHands der Anschluss."
  ];
}
/* Aus den freigegebenen Teilen wird der Plan: was mitgeht, was warum zu Hause bleibt. */
function gwAnthropicBuchPlan(teile, opts){
  opts = opts || {};
  const maxTeile = Math.max(1, Number(opts.maxTeile) || GW_ANTHROPIC_BUCH_GRENZEN.teile);
  const maxZeichen = Math.max(1000, Number(opts.maxZeichen) || GW_ANTHROPIC_BUCH_GRENZEN.zeichenJeTeil);
  const maxGesamt = Math.max(maxZeichen, Number(opts.maxZeichenGesamt) || GW_ANTHROPIC_BUCH_GRENZEN.zeichenGesamt);
  const plan = {teile:[], weggelassen:[], zeichen:0, grenzen:{teile:maxTeile, zeichenJeTeil:maxZeichen, zeichenGesamt:maxGesamt}, hinweis:""};
  for (const roh of (Array.isArray(teile) ? teile : [])){
    const pfad = String((roh && roh.pfad) || "").trim(), text = String((roh && roh.text) || "");
    if (!pfad || !text.trim()){ plan.weggelassen.push({pfad, grund:"leer"}); continue; }
    if (plan.teile.length >= maxTeile){
      plan.weggelassen.push({pfad, grund:"über der Zahl der Teile (" + maxTeile + ")"}); continue;
    }
    if (text.length > maxZeichen){
      plan.weggelassen.push({pfad, grund:"größer als " + maxZeichen + " Zeichen"}); continue;
    }
    if (plan.zeichen + text.length > maxGesamt){
      plan.weggelassen.push({pfad, grund:"über dem Gesamtumfang (" + maxGesamt + " Zeichen)"}); continue;
    }
    plan.teile.push({pfad, titel:String((roh && roh.titel) || ""), text, zeichen:text.length});
    plan.zeichen += text.length;
  }
  plan.hinweis = plan.teile.length ? "" : "Kein Teil passt in die Grenzen; es gibt nichts zu schicken.";
  return plan;
}
/* #1820: Vor dem Lauf jeden freigegebenen Teil neu lesen. Der Plan entsteht aus dem frischen Text; was
   sich geändert hat, steht im Hinweis. Ein Teil, der sich nicht lesen lässt, geht mit dem alten Text mit. */
async function gwAnthropicBuchPlanFrisch(teile, opts){
  const o = opts || {};
  if (typeof gwAbgleichTeileFrisch !== "function")
    return {plan:gwAnthropicBuchPlan(teile, o), abgleich:"", geaendert:[]};
  const frisch = await gwAbgleichTeileFrisch(teile, o);
  return {plan:gwAnthropicBuchPlan(frisch.teile, o), abgleich:frisch.hinweis, geaendert:frisch.geaendert};
}
function gwAnthropicBuchId(){
  return "buch-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}
/* Token zählen, Kosten nicht schätzen: Preise stehen in der Kostenzeile. */
function gwAnthropicBuchKosten(usage, anfragen){
  const ein = Number(usage && usage.input_tokens) || 0, aus = Number(usage && usage.output_tokens) || 0;
  return ein + " Eingabe- und " + aus + " Ausgabe-Token in " + (Number(anfragen) || 0) +
    " Anfragen. Preise stehen in der Kostenzeile; hier wird nichts geschätzt.";
}
/* Ein buchweiter Lauf: Teil für Teil, mit Zwischenstand, Abbruch und gesammelten Vorschlägen. */
function gwAnthropicBuchStart(plan, prompt, opts){
  opts = opts || {};
  /* Vor dem ersten Teil prüfen (Q429): fehlt der Schlüssel, wird kein Lauf angelegt und nichts gesendet. */
  const fehlt = gwExecutorCheck(gwExecutorMake(GW_ANTHROPIC_PROVIDER), GW_ANTHROPIC_NEEDS);
  if (fehlt) throw fehlt;
  const lauf = {id:gwAnthropicBuchId(), plan:plan || {teile:[], weggelassen:[], zeichen:0}, status:"pending",
    teile:[], usage:{input_tokens:0, output_tokens:0}, abgebrochen:false, message:"", aktiv:null,
    started_at:Date.now(), duration_ms:0, hinweis:""};
  GW_ANTHROPIC_BUCH_RUNS[lauf.id] = lauf;
  const fertig = (async () => {
    try {
      for (const teil of lauf.plan.teile){
        if (lauf.abgebrochen) break;
        const aufgabe = gwAnthropicAufgabe(prompt, {art:"kapitel", abschnitt:teil.text, titel:teil.titel});
        const started = gwAnthropicRunStart({art:"kapitel", text:aufgabe.text, system:aufgabe.system,
          model:opts.model, maxTokens:opts.maxTokens}, opts);
        lauf.aktiv = started.run;
        const run = await started.done;
        lauf.aktiv = null;
        const neu = String(run.text || "").trim(), alt = teil.text;
        /* `max_tokens` heißt: der Teil ist an der Ausgabegrenze abgeschnitten und kein Vorschlag. */
        const abgeschnitten = String(run.stop_reason || "") === "max_tokens";
        lauf.teile.push({pfad:teil.pfad, titel:teil.titel, alt, neu, abgeschnitten,
          error_class:String(run.error_class || ""), message:String(run.message || ""),
          hinweis: abgeschnitten ? "Der Teil ist an der Ausgabegrenze abgeschnitten; so lässt er sich nicht übernehmen."
            : !neu ? "Der Lauf hat keinen Text geliefert; es gibt nichts zu übernehmen."
            : neu === alt.trim() ? "Der Vorschlag entspricht dem Teil; es gibt nichts zu ändern."
            : run.error_class ? "Der Teil ist mit einem Fehler zu Ende gegangen; bitte prüfen." : ""});
        lauf.usage.input_tokens += Number((run.usage && run.usage.input_tokens) || 0);
        lauf.usage.output_tokens += Number((run.usage && run.usage.output_tokens) || 0);
      }
      lauf.status = lauf.abgebrochen ? "canceled" : "done";
    } catch (e) {
      lauf.status = "err";
      lauf.message = String((e && e.message) || "Der buchweite Lauf ist gescheitert.");
    }
    lauf.duration_ms = Date.now() - lauf.started_at;
    lauf.hinweis = gwAnthropicBuchKosten(lauf.usage, lauf.teile.length);
    return lauf;
  })();
  lauf.done = fertig;
  return lauf;
}
function gwAnthropicBuchStatus(id){
  const lauf = GW_ANTHROPIC_BUCH_RUNS[String(id || "")];
  if (!lauf) return {state:"none", text:"Kein Lauf gestartet.", progress:null, elapsed:0, url:""};
  const total = lauf.plan.teile.length, done = lauf.teile.length;
  const state = lauf.status === "pending" ? "running" : lauf.status;
  const text = lauf.status === "pending" ? "Teil " + Math.min(done + 1, total) + " von " + total + " läuft."
    : lauf.status === "canceled" ? "Abgebrochen nach " + done + " von " + total + " Teilen."
    : lauf.status === "err" ? (lauf.message || "Der Lauf ist gescheitert.")
    : "Fertig: " + done + " von " + total + " Teilen vorgeschlagen.";
  return {state, text, progress:{done, total}, elapsed:Math.max(0, Date.now() - lauf.started_at), url:""};
}
function gwAnthropicBuchErgebnis(id){
  const lauf = GW_ANTHROPIC_BUCH_RUNS[String(id || "")];
  if (!lauf) return {teile:[], usage:{input_tokens:0, output_tokens:0}, kosten_hinweis:"", abgebrochen:false, hinweis:""};
  return {teile:lauf.teile.slice(), usage:{input_tokens:lauf.usage.input_tokens, output_tokens:lauf.usage.output_tokens},
    kosten_hinweis:gwAnthropicBuchKosten(lauf.usage, lauf.teile.length), abgebrochen:!!lauf.abgebrochen,
    weggelassen:(lauf.plan.weggelassen || []).slice(),
    hinweis: lauf.teile.length ? "" : (lauf.plan.hinweis || "Es gibt noch nichts zu übernehmen.")};
}
function gwAnthropicBuchAbbrechen(id){
  const lauf = GW_ANTHROPIC_BUCH_RUNS[String(id || "")];
  if (!lauf || lauf.status !== "pending") return {stopped:false, text:"Dieser Lauf läuft nicht mehr."};
  lauf.abgebrochen = true;
  if (lauf.aktiv) gwAnthropicAbort(lauf.aktiv);
  return {stopped:true, text:"Lauf abgebrochen. Fertige Teile bleiben als Vorschlag; offene Teile werden nicht mehr geschickt."};
}
/* Änderungspaket aus dem Lauf – nur nach Bestätigung, eine Datei je geändertem Teil. */
async function gwAnthropicBuchPaket(id, opts){
  opts = opts || {};
  const refuse = message => ({code:"ai_lauf", error_class:"invalid", message});
  const ergebnis = gwAnthropicBuchErgebnis(id);
  /* Ein abgeschnittener Teil ist ein halber Text; er geht nicht ins Änderungspaket. */
  const halbe = ergebnis.teile.filter(t => t.abgeschnitten).map(t => t.pfad);
  if (halbe.length)
    throw refuse("An der Ausgabegrenze abgeschnitten: " + halbe.join(", ") +
      ". Diese Teile werden nicht geschrieben; bitte in kleineren Teilen überarbeiten lassen.");
  const dateien = ergebnis.teile.filter(t => String(t.neu || "").trim() && t.neu.trim() !== String(t.alt || "").trim())
    .map(t => ({path:t.pfad, content:t.neu}));
  const uebersprungen = ergebnis.teile.filter(t => !String(t.neu || "").trim() || t.neu.trim() === String(t.alt || "").trim())
    .map(t => t.pfad);
  if (!ergebnis.teile.length) throw refuse("Der Lauf hat keine Teile geliefert; es wird nichts geschrieben.");
  if (!dateien.length) throw refuse("Kein Teil ist geändert; es wird nichts geschrieben.");
  if (opts.bestaetigt !== true)
    throw refuse("Das Änderungspaket entsteht erst nach deiner Bestätigung. Ohne Bestätigung bleibt das Buch unverändert.");
  const git = typeof GW_PORTS === "object" && GW_PORTS ? GW_PORTS.git : null;
  if (!git || typeof git.pushFiles !== "function")
    throw refuse("Ohne Git-Anschluss lässt sich kein Änderungspaket anlegen.");
  const branch = String(opts.branch || "").trim();
  if (!branch) throw refuse("Ohne Arbeits-Branch lässt sich kein Änderungspaket anlegen.");
  const nachricht = String(opts.nachricht || ("Buchweite Überarbeitung: " + dateien.length + " Teile"));
  await git.pushFiles(branch, dateien, nachricht, GW_ANTHROPIC_BUCH_AKTION);
  let url = "";
  if (typeof git.createPR === "function"){
    try {
      const pr = await git.createPR({head:branch, base:String(opts.base || ""), title:nachricht,
        body:"Überarbeitete Teile aus einem buchweiten Lauf. Gelesen wurde nur, was im Plan stand; ins Buch kommt der Text erst mit dem Merge des Pakets."});
      url = String((pr && (pr.html_url || pr.url)) || "");
    } catch (e) { url = ""; }   // ein bestehendes Paket zum selben Branch bleibt gültig
  }
  return {ok:true, branch, dateien:dateien.map(d => d.path), uebersprungen, url, nachricht,
    kosten_hinweis:ergebnis.kosten_hinweis};
}
/* Ausführer im Rahmen (#1264): Fortschritt ja, Abbrechen ja, Zusammenfassung ja, Kosten nein (nur Token). */
function gwAnthropicBuchExecutor(){
  const laufVon = id => GW_ANTHROPIC_BUCH_RUNS[String(id || "")];
  return {
    name: "anthropic-buch",
    capabilities: () => ({progress:true, cancel:true, cost:false, summary:true,
      repoWrite:false, streaming:false, longRuns:false}),
    async start(prompt, opts){
      opts = opts || {};
      const frisch = await gwAnthropicBuchPlanFrisch(opts.teile, opts), plan = frisch.plan;
      if (!plan.teile.length)
        throw {code:"ai_lauf", error_class:"invalid", message:plan.hinweis || "Bitte Teile des Buchs freigeben."};
      const lauf = gwAnthropicBuchStart(plan, prompt, opts);
      lauf.abgleich = frisch.abgleich;
      const ids = Object.keys(GW_ANTHROPIC_BUCH_RUNS);
      while (ids.length > GW_ANTHROPIC_BUCH_LETZTE) delete GW_ANTHROPIC_BUCH_RUNS[ids.shift()];
      return lauf.id;
    },
    async status(id){ return gwAnthropicBuchStatus(id); },
    async result(id){
      const ergebnis = gwAnthropicBuchErgebnis(id);
      const geaendert = ergebnis.teile.filter(t => String(t.neu || "").trim() && t.neu.trim() !== String(t.alt || "").trim());
      return {text: ergebnis.teile.length ? geaendert.length + " von " + ergebnis.teile.length + " Teilen mit Vorschlag." : "",
        summary: ergebnis.hinweis || null, messages: [], teile:ergebnis.teile, usage:ergebnis.usage,
        kosten_hinweis:ergebnis.kosten_hinweis, abgebrochen:ergebnis.abgebrochen, weggelassen:ergebnis.weggelassen};
    },
    async cancel(id){
      const lauf = laufVon(id);
      if (!lauf) return {stopped:false, text:"Diesen Lauf gibt es nicht."};
      return gwAnthropicBuchAbbrechen(id);
    }
  };
}
if (typeof GW_EXECUTORS === "object" && GW_EXECUTORS && typeof GW_EXECUTORS.register === "function")
  GW_EXECUTORS.register("anthropic-buch", gwAnthropicBuchExecutor);
