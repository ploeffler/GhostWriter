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
/* Erste Umsetzung: OpenHands. Start über ohStart (Zustimmung, Kontingent, Sandbox je Bibliothek);
   Fortschritt in Einheiten gibt es dort nicht, deshalb capabilities().progress = false. */
function aiLaufOh(){
  return {
    name: "openhands",
    capabilities: () => ({progress:false, cancel:false, cost:true, summary:false}),
    async start(prompt, opts){
      const text = String(prompt || "").trim();
      if (!text) throw {message:"Bitte den Auftrag eintragen."};
      return ohStart(text, opts || {});
    },
    async status(id){
      if (!id) return {state:"none", text:"Kein Lauf gestartet.", progress:null, elapsed:0, url:""};
      const item = await ohSessionRecord(id).catch(() => null);
      if (!item) return {state:"gone", text:"Diese Sitzung gibt es nicht mehr.", progress:null, elapsed:0, url:""};
      const st = String(item.execution_status || item.status || ""), at = Date.parse(item.created_at) || 0;
      return {state:/error|failed/i.test(st) ? "err" : ohRunning(st) ? "running" : "done", text:aiLaufStateText(st),
        progress:null, elapsed:at ? Math.max(0, Date.now() - at) : 0, url:item.conversation_ui_url || "",
        cost:item.metrics ? ohCostText(item.metrics) : ""};
    },
    async result(id){
      if (!id) return {text:"", summary:null, messages:[]};
      const ev = await ohFetch("/api/v1/conversation/" + encodeURIComponent(id) + "/events/search?limit=50&sort_order=TIMESTAMP_DESC").catch(() => null);
      const messages = ohHistory(ohEventList(ev)), last = messages.filter(m => m.kind === "message" && m.from !== "du").pop();
      const item = await ohSessionRecord(id).catch(() => null);
      return {text:last ? last.text : "", summary:null, messages, cost:item && item.metrics ? ohCostText(item.metrics) : ""};
    },
    /* Anhalten ist über die bekannten Endpunkte nicht belegt (docs/openhands-api-notes.md). Die App sagt das
       im Klartext, statt einen Abbruch vorzutäuschen; committete Teile bleiben in jedem Fall im Arbeits-Branch. */
    async cancel(){
      return {stopped:false, text:"Diesen Lauf kann die App nicht anhalten. Bereits committete Teile bleiben im Arbeits-Branch; beende den Rest in OpenHands Cloud."};
    }
  };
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
    capabilities: () => ({progress:true, cancel:true, cost:false, summary:false}),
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
function aiLaufImpl(){ return aiLaufWeg() === "openhands" ? aiLaufOh() : aiLaufAction(); }
/* GW_PORTS.ai: der Anschluss, den die Formulare sehen. Die Umsetzung folgt der Einstellung, nicht dem Aufrufer. */
function aiLaufAnschluss(){
  return {
    provider: () => aiLaufImpl().name,
    use: name => aiLaufWegSet(name),
    capabilities: () => aiLaufImpl().capabilities(),
    start: (prompt, opts) => aiLaufImpl().start(prompt, opts),
    status: id => aiLaufImpl().status(id),
    result: id => aiLaufImpl().result(id),
    cancel: id => aiLaufImpl().cancel(id)
  };
}
