/* Repository-Abgleich (#1820, Q507): der erste Schritt beim Öffnen, Verbinden und vor dem ersten Senden.
   Eine Regel für alle Verbindungen: den aktuellen Commit des gelesenen Branches holen, mit dem Stand der
   Verbindung vergleichen, bei Abweichung aktualisieren, das Ergebnis anzeigen. Erst danach geht ein Auftrag hinaus.

   Zwei Wege, ein Baustein:
   - **OpenHands** hat einen Arbeitsordner. Der Abgleich ist ein Befehl für die Laufzeit des Anker-Gesprächs
     (`POST {conversation_url}/bash/execute_bash_command`, Antwort `BashOutput`): `git fetch`, den Branch
     wählen, nur vorspulen (`git merge --ff-only`), danach den Commit im Ordner nennen. Kein Modellaufruf,
     keine neue Sandbox; ein solcher Befehl zählt als Aktivität.
   - **Anthropic** hat keinen Arbeitsordner: dort wird der Text vor dem Senden über die GitHub-Verbindung
     frisch gelesen (`gwAbgleichTeileFrisch`); ungespeicherte Eingaben des Autors bleiben unberührt.

   Grenzen (START.md, „Standabgleich“): nie `reset --hard`, nie Force. Sind Änderungen nicht gespeichert
   oder ist der Branch auseinandergelaufen, hält der Abgleich an und meldet es, statt etwas zu überschreiben. */
const GW_ABGLEICH_MARKE = "GW-ABGLEICH";
const GW_ABGLEICH_RUHE_MS = 60000;

/* Kurzform eines Commits; alles andere (etwa ein Branch-Name) ergibt "". */
function gwAbgleichKurz(sha){
  const s = String(sha || "").trim();
  return /^[0-9a-f]{7,40}$/i.test(s) ? s.slice(0, 7) : "";
}
/* Uhrzeit für die Anzeige, in der Zeitzone des Geräts. */
function gwAbgleichZeit(jetzt){
  const d = jetzt instanceof Date ? jetzt : new Date(jetzt === undefined ? Date.now() : jetzt);
  const p = n => (n < 10 ? "0" : "") + n;
  return isFinite(d.getTime()) ? p(d.getHours()) + ":" + p(d.getMinutes()) : "";
}
/* Der Befehl für die Laufzeit. Er endet immer mit Exit 0 und schreibt eine Marke; so ist auch ein halber
   Lauf auswertbar, ohne die Ausgabe zu raten. Der Branch-Name wird geprüft, nicht zitiert geraten. */
function gwAbgleichBefehl(branch){
  const b = String(branch || "").trim();
  if (b && (!/^[A-Za-z0-9._][A-Za-z0-9._\/-]*$/.test(b) || b.includes(".."))){
    const fehler = new Error("Der Branch-Name enthält unerwartete Zeichen; es wird nichts ausgeführt.");
    fehler.code = "abgleich";
    throw fehler;
  }
  /* Doppelte Anführungszeichen: `$(...)` und `$nach` sollen in der Laufzeit entstehen. */
  const marke = zustand => 'echo "' + GW_ABGLEICH_MARKE + " " + zustand + '"';
  return [
    "git rev-parse --git-dir >/dev/null 2>&1 || { " + marke("fehler kein-ordner") + "; exit 0; }",
    "git fetch origin --prune >/dev/null 2>&1 || { " + marke("fehler fetch $(git rev-parse --short HEAD)") + "; exit 0; }",
    b ? "git checkout -q '" + b + "' >/dev/null 2>&1 || { " + marke("keine_spur") + "; exit 0; }" : "",
    "fern=$(git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null) || { " + marke("fehler keine-fernspur $(git rev-parse --short HEAD)") + "; exit 0; }",
    "[ -z \"$(git status --porcelain)\" ] || { " + marke("schmutzig $(git rev-parse --short HEAD)") + "; exit 0; }",
    "vor=$(git rev-parse --short HEAD)",
    "git merge --ff-only \"$fern\" >/dev/null 2>&1 || { " + marke("divergiert $(git rev-parse --short HEAD)") + "; exit 0; }",
    "nach=$(git rev-parse --short HEAD)",
    /* Liegt der Ordner vor dem entfernten Branch, ist das kein Fehler – aber es gehört in die Meldung. */
    "[ \"$(git rev-list --count HEAD --not \"$fern\" 2>/dev/null || echo 0)\" = \"0\" ] || { " + marke("voraus $nach $(git rev-list --count HEAD --not \"$fern\")") + "; exit 0; }",
    "[ \"$vor\" = \"$nach\" ] && " + marke("aktuell $nach") + " || " + marke("aktualisiert $nach")
  ].filter(Boolean).join("; ");
}
/* Ausgabe des Befehls wird zum Zustand: {state, sha, zeile}. Ohne Marke bleibt es „unbekannt“. */
function gwAbgleichAuswertung(text){
  const zeilen = String(text || "").split("\n");
  for (let i = zeilen.length - 1; i >= 0; i--){
    const m = new RegExp(GW_ABGLEICH_MARKE + "\\s+([A-Za-z_ä]+)(?:\\s+([0-9a-f]{4,40}))?(?:\\s+(\\d+))?", "i").exec(zeilen[i]);
    if (m) return {state: m[1].toLowerCase(), sha: m[2] || "", anzahl: Number(m[3]) || 0, zeile: zeilen[i].trim()};
  }
  return {state:"unbekannt", sha:"", zeile:""};
}
/* Ergebnis in Alltagssprache. `opts.zeit` ergänzt die Uhrzeit, `opts.ort` nennt den Arbeitsordner nur im
   Fehlerfall – ein Pfad gehört nicht in eine Meldung, die der Autor liest. */
function gwAbgleichText(ergebnis, opts){
  const e = ergebnis || {}, o = opts || {}, kurz = gwAbgleichKurz(e.sha);
  const stand = kurz ? (o.zeit ? " (" + kurz + ", " + o.zeit + ")" : " (" + kurz + ")") : "";
  const alt = kurz ? ", Stand von " + kurz : "";
  switch (e.state){
    case "aktuell": return "Stand aktuell" + stand + ".";
    case "aktualisiert": return "Stand wurde aktualisiert" + stand + ".";
    case "schmutzig": return "Abgleich angehalten: nicht gespeicherte Änderungen im Arbeitsordner" + alt + ". Nichts wurde überschrieben – erst sichern, dann „Erneut versuchen“.";
    case "divergiert": return "Abgleich angehalten: der Branch ist auseinandergelaufen" + alt + ". Nichts wurde zusammengeführt und nichts überschrieben; bitte im Repository klären.";
    case "keine_spur": return "Abgleich ohne Wirkung: der Branch liegt im Arbeitsordner nicht vor. Es wurde nichts geändert.";
    case "voraus": return "Der Arbeitsordner ist dem entfernten Branch voraus" + stand + (e.anzahl ? " (" + e.anzahl + " eigene Commits)" : "")
      + ". Nichts wurde zusammengeführt und nichts überschrieben; der entfernte Stand bleibt, wie er ist.";
    case "fehler": return "Abgleich fehlgeschlagen" + alt + ". „Erneut versuchen“ liest den Stand noch einmal.";
    default: return "Abgleich ohne Antwort: der Stand im Arbeitsordner ist unbekannt. „Erneut versuchen“ liest ihn noch einmal.";
  }
}
/* Darf der Abgleich jetzt laufen? Höchstens einmal je Ruhezeit und Gespräch; `force` überspringt die Ruhe. */
function gwAbgleichFaellig(stand, id, jetzt, force){
  if (force) return true;
  const s = stand || {}, t = jetzt === undefined ? Date.now() : jetzt;
  if (!s.id || s.id !== id || !Number.isFinite(s.at)) return true;
  return t - s.at >= GW_ABGLEICH_RUHE_MS;
}
/* ---- Weg ohne Arbeitsordner: Text vor dem Senden frisch lesen (Anthropic) ---- */
function gwAbgleichLeseRef(opts){
  const o = opts || {};
  if (o.ref) return String(o.ref);
  const s = (typeof S !== "undefined" && S) || {};
  return String(s.readRef || (s.book && s.book.branch) || "");
}
/* Eine Datei neu lesen. Fehlt der Leser oder die Datei, bleibt der alte Text stehen (null). */
async function gwAbgleichDateiFrisch(pfad, opts){
  if (!pfad || typeof getFile !== "function") return null;
  const ref = gwAbgleichLeseRef(opts);
  if (!ref) return null;
  try {
    const f = await getFile(String(pfad), ref, false, false);
    return {pfad:String(pfad), text:String((f && f.text) || ""), commit:String((f && f.commit) || "")};
  } catch (e) { return null; }
}
/* Freigegebene Teile neu lesen, ohne die Eingaben des Autors anzutasten. */
async function gwAbgleichTeileFrisch(teile, opts){
  const liste = Array.isArray(teile) ? teile : [], raus = [], geaendert = [], fehlt = [];
  for (const teil of liste){
    const frisch = await gwAbgleichDateiFrisch(teil && teil.pfad, opts);
    if (!frisch || !frisch.text){ raus.push(teil); fehlt.push(String((teil && teil.pfad) || "")); continue; }
    const neu = frisch.text !== String((teil && teil.text) || "");
    if (neu) geaendert.push(frisch.pfad);
    raus.push(Object.assign({}, teil, {text:frisch.text, geaendert:neu, commit:frisch.commit}));
  }
  return {teile:raus, geaendert, fehlt:fehlt.filter(Boolean), hinweis:gwAbgleichTeileText(geaendert, fehlt.filter(Boolean))};
}
function gwAbgleichTeileText(geaendert, fehlt){
  const g = Array.isArray(geaendert) ? geaendert : [], f = Array.isArray(fehlt) ? fehlt : [];
  if (g.length) return "Stand wurde aktualisiert: neu gelesen " + g.join(", ") + ".";
  if (f.length) return "Nicht neu gelesen (nicht erreichbar): " + f.join(", ") + ". Der bisher geladene Text geht mit.";
  return "Stand aktuell.";
}
