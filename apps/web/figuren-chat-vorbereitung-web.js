/* Figurengespräch vorbereiten (#1452): Beim Öffnen der Figurenseite den vorhandenen Gesprächsraum
   reaktivieren oder auf der Bibliotheks-Sandbox anlegen und den technischen Vorlauf starten. Die
   Benutzerfrage geht danach über denselben Nachrichtenpfad an dieselbe Konversation. Der Vorlauf ist
   vom Benutzerauftrag getrennt; verspätete Ergebnisse eines alten Kontos oder Buchs werden verworfen. */
const FIG_VORBEREITUNG = new Map();
const FIG_VORBEREITUNG_WATCH = new Set();
const FIG_VORBEREITUNG_WAIT = 3000, FIG_VORBEREITUNG_TRIES = 40;

function figureVorbereitungPrompt(name, context){
  const who = String(name || "").trim() || "Figur";
  const repo = typeof S !== "undefined" && S.owner && S.repo ? S.owner + "/" + S.repo : "";
  const branch = typeof S !== "undefined" && S.book && S.book.branch ? S.book.branch : "";
  const lines = [
    "Vorbereitung Figurengespräch " + who,
    "",
    "Das ist ein technischer Vorlauf, keine Frage an dich. Antworte noch nicht in der Rolle und beginne keine Textarbeit.",
    "Lies zuerst den aktuellen Stand des Buch-Repositorys" + (repo ? " " + repo : "") + (branch ? " (Branch " + branch + ")" : "") + " neu.",
    "Lade die Figurenanleitung docs/start/figuren.md; fehlt sie noch, die Regeln für Buchtext aus START.md.",
    "Ändere keine Dateien; lies nur.",
    "Warte danach auf die Frage des Autors. Wenn du bereit bist und nichts zu melden hast, antworte nur mit BEREIT.",
    "",
    context ? String(context).trim() : ""
  ];
  return lines.filter((l, i) => l !== "" || i === 1).join("\n");
}
function figureVorbereitungGen(){
  const account = typeof accActiveId === "function" ? accActiveId() : "";
  const book = typeof ohConsentBook === "function" ? ohConsentBook() : "";
  const sandbox = typeof ohSandboxKey === "function" ? ohSandboxKey() : "";
  return account + "|" + book + "|" + sandbox;
}
function figureVorbereitungKey(id){ return ohFigureKey(id); }
function figureVorbereitungState(id){
  const e = FIG_VORBEREITUNG.get(figureVorbereitungKey(id));
  return e ? {state:e.state, text:e.text, at:e.at || 0} : {state:"idle", text:"Gesprächsraum wird vorbereitet …", at:0};
}
function figureVorbereitungLaeuft(id){
  const e = FIG_VORBEREITUNG.get(figureVorbereitungKey(id));
  return e && e.promise ? e.promise : null;
}
function figureVorbereitungReset(id){ FIG_VORBEREITUNG.delete(figureVorbereitungKey(id)); }
function figureVorbereitungNotify(key, e){
  const st = {state:e.state, text:e.text, at:e.at || 0};
  FIG_VORBEREITUNG_WATCH.forEach(fn => { try { fn(key, st); } catch (err) {} });
}
function figureVorbereitungSet(key, state, text, gen){
  let e = FIG_VORBEREITUNG.get(key);
  if (!e){ e = {key:key}; FIG_VORBEREITUNG.set(key, e); }
  if (gen && e.gen && e.gen !== gen) return false;   // verspätetes Ergebnis eines alten Kontos/Buchs
  e.key = key; e.state = state; e.text = text; e.at = Date.now();
  if (gen) e.gen = gen;
  figureVorbereitungNotify(key, e);
  return true;
}
function figureVorbereitungWatch(fn){
  FIG_VORBEREITUNG_WATCH.add(fn);
  return () => FIG_VORBEREITUNG_WATCH.delete(fn);
}
function figureVorbereitungSendbar(id){
  const st = figureVorbereitungState(id);
  return st.state === "ready" || st.state === "err";
}
function figureVorbereitungChain(e, work){
  const p = work().catch(err => figureVorbereitungFail(e, err));
  e.promise = p;
  p.then(() => { if (e.promise === p) e.promise = null; });
  return p;
}
/* Eine laufende Vorbereitung je Figur: mehrere Render und parallele Aktionen teilen sich den Versuch.
   Wechselt Konto oder Buch, werden die alten Ergebnisse verworfen und der neue Lauf schließt sich an. */
function figureVorbereitungStart(id, name, context){
  const key = figureVorbereitungKey(id), gen = figureVorbereitungGen(), cur = FIG_VORBEREITUNG.get(key);
  /* #1870: Ohne OpenHands antwortet der eingerichtete Dienst mit dem mitgeschickten Text; es gibt keinen
     Gesprächsraum und keine Sandbox vorzubereiten. */
  if (typeof gwAntwortWeg === "function" && gwAntwortWeg() === "direkt"){
    figureVorbereitungSet(key, "ready", "bereit", gen);
    return Promise.resolve(figureVorbereitungState(id));
  }
  if (typeof ohKey === "function" && !ohKey()){
    figureVorbereitungSet(key, "none", "nicht verbunden", gen);
    return Promise.resolve(figureVorbereitungState(id));
  }
  if (cur && cur.promise){
    if (cur.gen === gen) return cur.promise;
    figureVorbereitungSet(key, "sandbox", "Gesprächsraum wird hergestellt …", gen);
    const previous = cur.promise.catch(() => {});
    return figureVorbereitungChain(cur, () => previous.then(() => ohWithLock(() => figureVorbereitungRun(key, id, name, context, gen))));
  }
  if (cur && cur.state === "ready" && cur.gen === gen) return Promise.resolve(figureVorbereitungState(id));
  if (cur && cur.state === "init" && cur.conv && cur.gen === gen)
    return figureVorbereitungChain(cur, () => ohWithLock(() => figureVorbereitungWait(key, cur.conv, gen, FIG_VORBEREITUNG_WAIT)));
  const e = cur || {};
  FIG_VORBEREITUNG.set(key, e);
  figureVorbereitungSet(key, "sandbox", "Gesprächsraum wird hergestellt …", gen);
  return figureVorbereitungChain(e, () => ohWithLock(() => figureVorbereitungRun(key, id, name, context, gen)));
}
function figureVorbereitungFail(e, err){
  if (err && err.stale) return;
  if (err && err.pending){ figureVorbereitungSet(e.key, "init", "Gespräch startet noch …", e.gen); return; }
  figureVorbereitungSet(e.key, "err", (err && err.message) || "Gesprächsraum nicht bereit.", e.gen);
}
async function figureVorbereitungRun(key, id, name, context, gen){
  const stale = () => figureVorbereitungGen() !== gen;
  if (typeof ohConsentLoad === "function") await ohConsentLoad();
  if (stale()) throw {stale:true};
  if (typeof ohConsentOk === "function" && !ohConsentOk()) throw {message:"Ohne Zustimmung der Bibliothek wird nichts vorbereitet. Einstellungen › KI."};
  if (typeof S !== "undefined" && !S.book) throw {message:"Ein Figurengespräch braucht ein geöffnetes Buch (Repository und Branch)."};
  const rec = ohFigureGet(id);
  if (rec && rec.conversation_id){
    let item = null;
    try { item = await ohSessionRecord(rec.conversation_id); } catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    if (stale()) throw {stale:true};
    if (item){
      if (ohRunning(item.execution_status)){
        figureVorbereitungSet(key, "init", "Gespräch läuft …", gen);
        await figureVorbereitungWait(key, rec.conversation_id, gen);
        return;
      }
      figureVorbereitungSet(key, "init", "Gespräch wird vorbereitet …", gen);
      const entry = FIG_VORBEREITUNG.get(key); if (entry) entry.conv = rec.conversation_id;
      await ohSend(rec.conversation_id, figureVorbereitungPrompt(name, context), item);
      if (stale()) throw {stale:true};
      await figureVorbereitungWait(key, rec.conversation_id, gen, FIG_VORBEREITUNG_WAIT);
      return;
    }
    ohFigureDel(id);
  }
  const prompt = figureVorbereitungPrompt(name, context);
  let budget = 1, conv;
  for (;;){
    try { conv = await ohFigureStartNew(id, name, prompt, {phase:phase => {
      figureVorbereitungSet(key, phase === "sandbox" ? "sandbox" : "init",
        phase === "sandbox" ? "Sandbox wird vorbereitet …" : "Gespräch startet …", gen);
    }}); break; }
    catch (e){
      const retry = budget > 0 && ((typeof aiLaufTransient === "function" && aiLaufTransient(e))
        || (typeof ohFigureCloneFailure === "function" && ohFigureCloneFailure(e)));
      if (!retry) throw e;
      budget--;
      if (typeof aiLaufPause === "function") await aiLaufPause(typeof AI_LAUF_WAIT !== "undefined" ? AI_LAUF_WAIT : 0);
      const landed = await ohFigureLanded(id, name).catch(() => "");
      if (landed){ conv = landed; break; }
    }
  }
  const entry = FIG_VORBEREITUNG.get(key); if (entry) entry.conv = conv;
  if (stale()) throw {stale:true};
  await figureVorbereitungWait(key, conv, gen, FIG_VORBEREITUNG_WAIT);
}
/* „bereit“ erst nach belegtem Abschluss des Vorlaufs. Bleibt der Lauf offen, bleibt die Lampe im
   Startzustand und behauptet nichts. */
async function figureVorbereitungWait(key, conv, gen, pause){
  for (let i = 0; i < FIG_VORBEREITUNG_TRIES; i++){
    const wait = i === 0 ? (pause || 0) : FIG_VORBEREITUNG_WAIT;
    if (wait) await new Promise(done => setTimeout(done, wait));
    if (figureVorbereitungGen() !== gen) throw {stale:true};
    let item;
    try { item = await ohSessionRecord(conv); }
    catch (e){
      if (e.status === 404 || e.status === 410){ figureVorbereitungSet(key, "err", "Das Figurengespräch ist nicht mehr vorhanden.", gen); return; }
      throw e;
    }
    if (figureVorbereitungGen() !== gen) throw {stale:true};
    if (!ohRunning(item.execution_status)){
      const status = String(item.execution_status || "").toLowerCase();
      if (status === "error" || status === "failed") figureVorbereitungSet(key, "err", "Der Vorlauf ist mit einem Fehler beendet. Bitte „Verlauf neu laden“.", gen);
      else figureVorbereitungSet(key, "ready", "bereit", gen);
      return;
    }
  }
  figureVorbereitungSet(key, "init", "Gespräch startet noch …", gen);
}
