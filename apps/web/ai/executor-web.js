/* Executor-Rahmen (#1264): Ein Lauf braucht einen Executor, der fünf Dinge kann – Fähigkeiten nennen,
   starten, Zustand melden, Ergebnis holen, abbrechen. Welcher Executor läuft, entscheidet die Auswahl in
   lauf-anschluss-web.js, nicht das Formular. OpenHands ist der Standard und liegt hier; weitere Executoren
   (Claude Code, direkte API) melden sich mit derselben Form an, ohne dass der Autorenablauf sich ändert.

   Fähigkeiten sind Zusagen, keine Wünsche: Was ein Executor nicht kann, steht in capabilities(); ein Formular
   verlangt vor dem Start, was es braucht (`opts.needs`). Fehlt etwas, kommt der Klartext vor dem Start und
   nicht mitten im Lauf. Die vier Fähigkeiten der Oberfläche (progress, cancel, cost, summary) bleiben der
   Vertrag; zusätzliche Namen (repoWrite, streaming, longRuns) sind für spätere Executoren vorgesehen und
   gelten als nicht vorhanden, solange ein Executor sie nicht ausdrücklich zusagt.

   Neuer Executor: function meinExecutor(){ return {name:"mein", capabilities(){…}, start(){…}, status(){…},
   result(){…}, cancel(){…}}; } – dann gwExecutorRegister("mein", meinExecutor). */
const GW_EXECUTOR_FUNCTIONS = ["capabilities", "start", "status", "result", "cancel"];
const GW_EXECUTOR_NEEDS = {
  progress: "Einheiten-Fortschritt",
  cancel: "Abbrechen",
  cost: "Kostenanzeige",
  summary: "Zusammenfassung",
  repoWrite: "Schreibzugriff aufs Repository",
  streaming: "Live-Ausgabe",
  longRuns: "Lange Läufe"
};
const GW_EXECUTORS = (() => {
  const known = new Map();
  const fail = text => Object.assign({code:"ai_lauf", message:text}, {});
  return {
    register(name, make){
      const key = String(name || "").trim();
      if (!key || typeof make !== "function") throw fail("Ein Executor braucht einen Namen und eine Fabrik.");
      if (known.has(key)) throw fail("Den Executor „" + key + "“ gibt es schon.");
      known.set(key, make);
      return key;
    },
    names(){ return Array.from(known.keys()); },
    has(name){ return known.has(String(name || "").trim()); },
    make(name){
      const key = String(name || "").trim();
      if (!known.has(key)) {
        throw fail("Diesen Executor gibt es nicht: " + (key || "(leer)") + ". Bekannt: " + (Array.from(known.keys()).join(", ") || "keiner") + ".");
      }
      return known.get(key)();
    }
  };
})();
function gwExecutorMake(name){ return GW_EXECUTORS.make(name); }
function gwExecutorCaps(impl){
  try {
    const caps = impl && impl.capabilities();
    return caps && typeof caps === "object" ? caps : {};
  } catch (e) { return {}; }
}
function gwExecutorCan(impl, need){ return gwExecutorCaps(impl)[need] === true; }
function gwExecutorMissing(impl, needs){
  return (needs || []).filter(need => !gwExecutorCan(impl, need));
}
/* Vor dem Start: null, wenn alles zugesagt ist, sonst ein Fehler der Schicht im Klartext. */
function gwExecutorCheck(impl, needs){
  const missing = gwExecutorMissing(impl, needs);
  if (!missing.length) return null;
  const labels = missing.map(need => GW_EXECUTOR_NEEDS[need] || need);
  return {code:"ai_lauf", missing,
    message:"Dieser Anschluss kann " + labels.join(", ") + " nicht. Nimm einen anderen Anschluss oder verzichte auf diese Anforderung."};
}
/* Einheitliche Form nach außen: gleiche fünf Funktionen, Prüfung vor dem Start. */
function gwExecutorWrap(impl){
  const name = String((impl && impl.name) || "executor");
  for (const fn of GW_EXECUTOR_FUNCTIONS) {
    if (typeof (impl || {})[fn] !== "function") {
      throw {code:"ai_lauf", message:"Der Anschluss " + name + " ist unvollständig: " + fn + " fehlt."};
    }
  }
  return {
    name: () => name,
    capabilities: () => gwExecutorCaps(impl),
    check: needs => gwExecutorCheck(impl, needs),
    start: (prompt, opts) => {
      const bad = gwExecutorCheck(impl, (opts && opts.needs) || []);
      return bad ? Promise.reject(bad) : impl.start(prompt, opts);
    },
    status: id => impl.status(id),
    result: id => impl.result(id),
    cancel: id => impl.cancel(id)
  };
}
/* Standard-Executor: OpenHands. Start über ohStart (Zustimmung, Kontingent, Sandbox je Bibliothek);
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
GW_EXECUTORS.register("openhands", aiLaufOh);
