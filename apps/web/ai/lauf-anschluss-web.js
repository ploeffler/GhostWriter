/* Anschlussschicht für Läufe (#1390): Formulare kennen nur start, status, result, cancel und capabilities.
   Wie ein Lauf zustande kommt, entscheidet der Anschluss, nicht die Ansicht. Erste Umsetzung ist OpenHands
   (Agenten-Lauf in der Cloud, kein Modellschlüssel des Autors); die Action des Buchs bleibt der Rückfall.
   Weitere Umsetzungen (Anthropic, OpenAI) gehören hierher, nicht in die Formulare.

   Regeln, die hier gelten und nicht je Pfad:
   - Der Prompt gehört dem Autor. Scheitert die Zustellung, bleibt er im Formular; der Fehler trägt ihn in `prompt`.
   - Ein Wiederholversuch bei der bekannten vorübergehenden Meldung (#1387), nach kurzer Wartezeit. Vorher wird
     geprüft, ob der erste Versuch doch angekommen ist – es entsteht keine zweite Konversation.
   - Meldungen im Klartext; der Originaltext des Anbieters bleibt als Zusatz.
   - Was ein Anschluss nicht kann, steht in capabilities(), nicht als Sonderfall in der Ansicht. */
/* Executor und Weg sind getrennt (#1264): OpenHands und weitere Executoren liegen hinter dem Rahmen in
   executor-web.js; hier steht nur, welcher Weg gilt, was bei Fehlern passiert und wie die Formulare ihn sehen. */
const AI_LAUF_TRANSIENT = /git provider authentication issue when getting remote url/i;
const AI_LAUF_PLAIN = [
  [/git provider authentication issue when getting remote url/i,
   "Der Auftrag ist noch nicht bei OpenHands angekommen. Der Zugriff ist vorhanden; die App versucht es noch einmal."],
  [/daily sandbox limit|sandbox-kontingent/i, "Das Tageskontingent für Sandboxes ist erschöpft. Bestehende Sitzungen bleiben nutzbar."],
  [/schlüssel abgelehnt|http 401|http 403/i, "OpenHands hat den Schlüssel abgelehnt. Prüfe ihn in Einstellungen › KI."]
];
/* #1430: Der Weg folgt der vorhandenen Verbindung (Schlüssel und Zustimmung der Bibliothek), nicht einer Konstante.
   AI_LAUF_WEG ist nur eine ausdrückliche Übersteuerung (use); ohne sie entscheidet aiLaufWegAuto() bei jedem Aufruf neu. */
let AI_LAUF_WEG = "", AI_LAUF_WAIT = 4000;
function aiLaufWegSet(name){ AI_LAUF_WEG = name === "openhands" ? "openhands" : name === "action" ? "action" : ""; }
function aiLaufWegAuto(){
  try { return typeof ohKey === "function" && ohKey() && typeof ohConsentOk === "function" && ohConsentOk() ? "openhands" : "action"; }
  catch (e) { return "action"; }
}
function aiLaufWeg(){ return AI_LAUF_WEG || aiLaufWegAuto(); }
function aiLaufWaitSet(ms){ AI_LAUF_WAIT = Math.max(0, Number(ms) || 0); }
function aiLaufPlain(text){
  const t = String(text || "");
  for (const [re, de] of AI_LAUF_PLAIN) if (re.test(t)) return de;
  return "";
}
function aiLaufTransient(e){ return AI_LAUF_TRANSIENT.test(String((e && (e.original || e.message)) || e || "")); }
/* Fehler der Schicht: Klartext vorn, Originaltext als Zusatz, der Prompt bleibt erhalten. */
function aiLaufError(e, opts){
  opts = opts || {};
  if (e && e.code === "ai_lauf") return e;
  const original = String((e && (e.original || e.message)) || e || "").trim();
  const text = opts.retried
    ? "Der Auftrag ist noch nicht bei OpenHands angekommen; auch der zweite Versuch ist gescheitert. Er bleibt im Formular stehen und lässt sich später erneut senden."
    : aiLaufPlain(original) || "Der Auftrag konnte nicht zugestellt werden.";
  return Object.assign({}, e || {}, {code:"ai_lauf", message:text + (original ? " Originaltext: " + original.slice(0, 200) : ""),
    original, prompt:String(opts.prompt || ""), retried:!!opts.retried});
}
const aiLaufPause = ms => new Promise(done => setTimeout(done, ms));
/* Ein Wiederholversuch, kurz gewartet: `landed` prüft, ob der erste Versuch doch angekommen ist. */
async function aiLaufMitWiederholung(run, landed, opts){
  try { return await run(); }
  catch (e){
    if (!aiLaufTransient(e)) throw e;
    await aiLaufPause(AI_LAUF_WAIT);
    let id = "";
    if (landed){ try { id = await landed(); } catch (err) { id = ""; } }
    if (id) return id;
    try { return await run(); }
    catch (e2){ throw aiLaufError(e2, {prompt:opts && opts.prompt, retried:true}); }
  }
}
/* Angekommen? Eine wartende Start-Task wird aufgelöst, statt eine zweite Konversation zu starten. */
async function aiLaufOhLanded(){
  const key = ohSandboxKey(), book = ohConsentBook(), p = ohPendingGet(key, book);
  if (!p || !p.task) return "";
  const run = await ohPendingResolve(key, book).catch(() => null);
  if (!run || !run.id) return "";
  return ohAdoptStart(run, {key, book, anchor:ohAnchorGet(key), sandbox_id:run.sandbox, profile:ohProfileGet(book)});
}
function aiLaufStateText(st){
  const s = String(st || "").toLowerCase();
  if (!s) return "Zustand unbekannt";
  if (/error|failed/.test(s)) return "Fehler im Lauf";
  if (ohRunning(s)) return "Lauf läuft";
  if (/finish|complete|done/.test(s)) return "Lauf beendet";
  return "Zustand " + s;
}
/* Rückfall: die Action des Buchs (analyse.yml). Sie liefert beim Start keine Kennung; status/result finden
   den Lauf über die jüngste Ausführung des Branches. Fortschritt kommt aus den Schritten der Action. */
function aiLaufAction(){
  const workflow = "analyse.yml";
  const runOf = async id => {
    const runs = await GW_PORTS.git.listRuns(workflow, {perPage:10, branch:S.book.branch});
    return (id && runs.find(r => String(r.id) === String(id))) || runs[0] || null;
  };
  return {
    name: "action",
    capabilities: () => ({progress:true, cancel:true, cost:false, summary:false, repoWrite:true}),
    async start(prompt, opts){
      opts = opts || {};
      if (!opts.inputs) throw {message:"Dieser Anschluss braucht die Felder des Formulars (Art und Bereich)."};
      await GW_PORTS.git.dispatch(workflow, S.book.branch, opts.inputs);
      return "";
    },
    async status(id){
      const run = await runOf(id);
      if (!run) return {state:"queued", text:"Warte auf den Lauf …", progress:null, elapsed:0, url:""};
      let steps = [];
      try { steps = await GW_PORTS.git.runJobs(run.id); } catch (e) {}
      const done = steps.filter(j => j.status === "completed").length;
      const state = run.status === "completed" ? (run.conclusion === "success" ? "done" : run.conclusion === "cancelled" ? "canceled" : "err") : "running";
      return {state, text:run.status === "completed" ? "Lauf beendet (" + (run.conclusion || "ohne Ergebnis") + ")" : "Lauf läuft",
        progress:steps.length ? {done, total:steps.length} : null,
        elapsed:run.created ? Math.max(0, Date.now() - Date.parse(run.created)) : 0, url:run.url || ""};
    },
    async result(){
      return {text:"", summary:null, note:"Das Ergebnis steht unter analysis/ im Änderungspaket."};
    },
    async cancel(id){
      if (!id) return {stopped:false, text:"Der Lauf ist noch nicht sichtbar. Bitte kurz warten; abgebrochen wird nichts."};
      await GW_PORTS.git.cancelRun(id);
      return {stopped:true, text:"Lauf abgebrochen. Bereits committete Teile bleiben im Arbeits-Branch."};
    }
  };
}
function aiLaufImpl(){ return aiLaufWeg() === "openhands" ? gwExecutorMake("openhands") : aiLaufAction(); }
/* ---------- Rückfall über die Positionen (#1711, A4) ----------
   Die Formulare kennen weiter nur `start`. Welche Verbindung wirklich antwortet, entscheidet die Kette der
   eingeschalteten Verbindungen in ihrer Position (aus der Bibliothek, `kiAccessList`). Vor jedem Versuch wird
   Budget reserviert; scheitert der Lauf am Schlüssel, am Guthaben, an der Erreichbarkeit oder am Limit, wird
   die Reservierung freigegeben und derselbe Auftrag geht an die nächste Position. Die Meldung nennt, wer
   übernommen hat und warum (`aiLaufUebernahme`). Ohne eingeschaltete Verbindung bleibt alles wie bisher. */
const AI_LAUF_VERBINDUNG = Object.create(null);
let AI_LAUF_UEBERNAHME = "";
function aiLaufVerbindungen(){
  try { if (typeof kiAccessList === "function") return kiAccessList().filter(r => r && r.enabled); } catch (e) {}
  return [];
}
function aiLaufSchluessel(row){
  try { if (row && row.key_name && typeof kiKeyValue === "function") return String(kiKeyValue(row.key_name) || ""); } catch (e) {}
  return "";
}
function aiLaufImplFuer(row){
  const art = String((row && row.type) || "openai_compatible"), da = typeof GW_EXECUTORS === "object" && GW_EXECUTORS && GW_EXECUTORS.has(art);
  return gwExecutorMake(da ? art : "openai_compatible");
}
function aiLaufOpts(row, opts, res){
  const o = Object.assign({}, opts || {});
  o.key = aiLaufSchluessel(row) || o.key || "";
  o.model = String((row && row.model) || o.model || "");
  o.base_url = String((row && row.base_url) || o.base_url || "");
  o.verbindung = row;
  o.budget = res;
  return o;
}
function aiLaufUebernahme(){ return AI_LAUF_UEBERNAHME; }
function aiLaufMerk(id, row, text, schaetzung){
  const k = String(id || "");
  if (k) AI_LAUF_VERBINDUNG[k] = {row, text:String(text || ""), schaetzung:Number(schaetzung) || 0};
  AI_LAUF_UEBERNAHME = String(text || "");
}
/* ---------- Zustimmung vor jedem Lauf (#1743) ----------
   Ein Lauf schickt Buchinhalte an einen Anbieter. Die Cloud-Zustimmung der Bibliothek gilt deshalb für jede
   kostenpflichtige Verbindung wie für OpenHands (#1584, #1712, #1713) und wird hier geprüft, nicht in den
   Formularen: vor HTTP, vor der Budgetreservierung und vor dem Sandbox-/Konversationsstart, für jede
   Rückfallposition. Eigene OpenAI-kompatible Server laufen im eigenen Netz und brauchen sie nicht; die
   GitHub-Action des Buchs bleibt unverändert (#1584). */
function aiLaufEigener(row){
  if (typeof budgetEigener === "function") return budgetEigener(row);
  return String((row && row.type) || "") === "openai_compatible";
}
function aiLaufZustimmungOk(){
  if (typeof ohConsentOk !== "function") return false;
  try { return ohConsentOk() === true; } catch (e) { return false; }
}
function aiLaufZustimmungWarum(){
  try { const w = typeof ohConsentWhy === "function" ? String(ohConsentWhy() || "") : ""; if (w) return w; } catch (e) {}
  return "Die Bibliothek hat die Cloud-Übertragung nicht erlaubt; der Haken steht im geöffneten Buch unter Bucheinstellungen › Cloud-Übertragung (Buch).";
}
function aiLaufName(row){ return String((row && (row.name || row.id)) || "Verbindung"); }
/* ---------- Paar aus Verbindung und Modell (#1822) ----------
   Ein OpenHands-Lauf braucht beides; die Sandbox lehnt sonst ab. Geprüft wird vor dem Start und ohne Netz,
   mit derselben Auflösung wie ohAiConfig(): Buch vor Serie vor Bibliothek, Vorgabemodell des Programms zuletzt. */
function aiLaufPaar(){
  let provider = "", model = "";
  try {
    const r = typeof kiResolveRole === "function" ? kiResolveRole("default") : null;
    provider = String((r && r.provider) || "").trim();
    model = String((r && r.model) || "").trim();
  } catch (e) {}
  if (provider && !model && typeof KI_DEFAULT_MODELS === "object" && KI_DEFAULT_MODELS) model = String(KI_DEFAULT_MODELS[provider] || "");
  return {provider, model, ok:!!(provider && model)};
}
function aiLaufPaarText(){
  return "Für OpenHands fehlt noch die Verbindung mit Modell. Trag beides in Einstellungen › KI ein – für das Buch, die Serie oder die Bibliothek; ohne Modell startet kein Auftrag.";
}
function aiLaufPaarGrund(){
  const p = aiLaufPaar();
  return p.provider ? "Zur Verbindung „" + p.provider + "“ ist kein Modell eingetragen." : "Es ist keine Verbindung gewählt.";
}
/* Der Weg dorthin steht als Ziel bei: das Formular hängt „Einstellungen › KI“ als Schaltfläche an. */
function aiLaufSetupFehler(){
  return {code:"ai_setup", setup:true, einstellungen:"ki", message:"Kein Lauf gestartet. " + aiLaufPaarGrund() + " " + aiLaufPaarText()};
}
function aiLaufPaarFehler(row){
  let name = "";
  try { name = String((aiLaufImplFuer(row) || {}).name || ""); } catch (e) {}
  return name === "openhands" && !aiLaufPaar().ok ? aiLaufPaarText() : "";
}
/* Bleibt nur OpenHands übrig und fehlt das Paar, wird nichts versucht und nichts reserviert. Kann eine andere
   Position übernehmen, fällt OpenHands mit demselben Satz aus der Kette. */
function aiLaufVorab(rows){
  const offen = (rows || []).filter(row => !aiLaufPaarFehler(row));
  if (rows && rows.length) return offen.length ? null : aiLaufSetupFehler();
  let name = "";
  try { name = String((aiLaufImpl() || {}).name || ""); } catch (e) {}
  return name === "openhands" && !aiLaufPaar().ok ? aiLaufSetupFehler() : null;
}
function aiLaufZustimmungGrund(row){
  return "Position " + ((row && row.platz) || "?") + " (" + aiLaufName(row) + "): Zustimmung fehlt.";
}
function aiLaufZustimmungFehler(gesperrt){
  const wer = (gesperrt || []).map(row => aiLaufName(row) + (row.platz ? " (Position " + row.platz + ")" : "")).join(", ");
  return {code:"ai_lauf", zustimmung:false,
    message:"Ohne Zustimmung startet nichts: " + aiLaufZustimmungWarum() + (wer ? " Betroffen: " + wer + "." : "")};
}
/* #1870: „Sofort“ braucht die Antwort direkt in der App. OpenHands und die GitHub-Action arbeiten im
   Repository und geben ihr Ergebnis nicht an das Formular zurück; mit `nurDirekt` fallen sie aus der Kette,
   statt einen Agentenlauf zu starten. Die Ansicht entscheidet das nicht selbst. */
const AI_LAUF_DIREKT = Object.freeze(["anthropic", "openai", "google", "openai_compatible"]);
function aiLaufDirekt(name){ return AI_LAUF_DIREKT.indexOf(String(name || "")) >= 0; }
function aiLaufNurDirekt(rows, opts){
  const liste = Array.isArray(rows) ? rows : [];
  if (!(opts && opts.nurDirekt)) return liste;
  return liste.filter(row => aiLaufDirekt(String((aiLaufImplFuer(row) || {}).name || "")));
}
async function aiLaufMitRueckfall(prompt, opts){
  const rows = aiLaufNurDirekt(aiLaufVerbindungen(), opts);
  if (!rows.length){
    const impl = aiLaufImpl();
    if (opts && opts.nurDirekt && !aiLaufDirekt(String(impl.name || "")))
      throw {code:"ai_setup", setup:true, einstellungen:"ki",
        message:"Für diesen Auftrag antwortet kein Dienst direkt in der App. OpenHands und die GitHub-Action arbeiten im Repository und liefern kein Ergebnis an das Formular. Schalte in Einstellungen › KI eine Verbindung mit Schlüssel ein."};
    /* Ein ausdrücklich gewählter OpenHands-Weg geht nicht an der Zustimmung vorbei. */
    if (String(impl.name || "") === "openhands" && !aiLaufZustimmungOk()) throw aiLaufZustimmungFehler([]);
    const vorab = aiLaufVorab(rows);
    if (vorab) throw vorab;
    return gwExecutorWrap(impl).start(prompt, opts);
  }
  /* Frisch lesen: die Zustimmung kann seit dem Öffnen des Buchs widerrufen worden sein. */
  if (typeof ohConsentLoad === "function") await ohConsentLoad().catch(() => null);
  const offen = aiLaufZustimmungOk(), gesperrt = [];
  const kette = budgetKette(rows).filter(row => {
    if (offen || aiLaufEigener(row)) return true;
    gesperrt.push(row);
    return false;
  });
  if (!kette.length) throw aiLaufZustimmungFehler(gesperrt);
  /* Zustimmung vor Modell: ohne sie geht ohnehin nichts hinaus (#1743), der Hinweis auf das Paar käme sonst zu früh. */
  const vorab = aiLaufVorab(kette);
  if (vorab) throw vorab;
  const lauf = await budgetLauf(kette, {
    jetzt: opts && opts.jetzt,
    kann: row => {
      const fehlt = aiLaufPaarFehler(row);
      if (fehlt) return fehlt;
      return gwExecutorCheck(aiLaufImplFuer(row), (opts && opts.needs) || []);
    },
    start: async (row, res) => ({id:await gwExecutorWrap(aiLaufImplFuer(row)).start(prompt, aiLaufOpts(row, opts, res))})
  });
  if (gesperrt.length){
    const teile = gesperrt.map(aiLaufZustimmungGrund);
    teile.push("Position " + lauf.verbindung.platz + " (" + aiLaufName(lauf.verbindung) + ") übernimmt den Auftrag.");
    if (lauf.text) teile.push(lauf.text);
    lauf.text = teile.join(" ");
  }
  aiLaufMerk(lauf.id, lauf.verbindung, lauf.text, lauf.reservierung && lauf.reservierung.kosten);
  return lauf.id;
}
/* Der Anschluss, der einen Lauf begonnen hat: die Verbindung, sonst der bisherige Weg. */
function aiLaufImplVon(id){
  const e = AI_LAUF_VERBINDUNG[String(id || "")];
  return e && e.row ? aiLaufImplFuer(e.row) : aiLaufImpl();
}
/* GW_PORTS.ai: der Anschluss, den die Formulare sehen. Die Umsetzung folgt der Einstellung, nicht dem Aufrufer. */
function aiLaufAnschluss(){
  return {
    provider: () => aiLaufImpl().name,
    use: name => aiLaufWegSet(name),
    capabilities: () => aiLaufImpl().capabilities(),
    uebernahme: () => aiLaufUebernahme(),
    /* Wer den Lauf begonnen hat (#1869): die Verbindung der Kennung, sonst der bisherige Weg. */
    dienst: id => { const e = AI_LAUF_VERBINDUNG[String(id || "")]; return e && e.row ? aiLaufName(e.row) : aiLaufImpl().name; },
    /* Kann eine eingeschaltete Verbindung diesen Auftrag? Nur für Hinweise vor dem Start (#1869); die
       verbindliche Prüfung bleibt in aiLaufMitRueckfall. */
    moeglich: needs => {
      const rows = aiLaufVerbindungen(), liste = rows.length ? rows : [null];
      return liste.some(row => {
        if (row && aiLaufPaarFehler(row)) return false;
        return !gwExecutorCheck(row ? aiLaufImplFuer(row) : aiLaufImpl(), needs);
      });
    },
    /* Der Rahmen prüft `opts.needs` vor dem Start (#1264); ohne Angabe bleibt alles wie bisher. */
    start: (prompt, opts) => aiLaufMitRueckfall(prompt, opts),
    status: id => aiLaufImplVon(id).status(id),
    /* Kosten, die der Anbieter erst im Ergebnis nennt, werden nachgebucht (#1711). */
    result: async id => {
      const res = await aiLaufImplVon(id).result(id);
      const e = AI_LAUF_VERBINDUNG[String(id || "")], usd = res && res.usage && res.usage.cost_usd;
      if (e && usd != null) budgetNachziehen(e.row, {eur:budgetEurAusUsd(usd), vorher:(e.schaetzung || 0)});
      return res;
    },
    cancel: id => aiLaufImplVon(id).cancel(id)
  };
}
