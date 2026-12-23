/* Figurengespräch auf der Figuren-Detailseite (#1286): eigener Chatbereich wie beim Abschnitt,
   aber mit Figur und Rolle als Kontext. Seit #1327 hat jede Figur eine eigene OpenHands-Konversation;
   die Bibliotheks-Sandbox bleibt gemeinsam, der Buchchat bleibt unberührt. Seit #1505 teilen sich die
   Figurengespräche den Arbeitsordner des Buch-Ankers, statt je Figur einen eigenen Checkout anzulegen.
   Seit #1870 antwortet ohne OpenHands der eingerichtete Dienst; dann gehen Angaben zur Figur und Frage als
   Text mit, und es entsteht kein Gesprächsraum. */
const FIGUR_NUR_LESEN = "Ändere keine Dateien; lies nur.";
function figureChatPrompt(name, text, context){
  const who = String(name || "").trim(), msg = String(text || "").trim();
  const base = `Figurengespräch ${who}\n\nLies vor deiner Antwort die Figurenanleitung docs/start/figuren.md und folge ihr. Sie gilt als Hintergrund; nenne sie nicht.\nAntworte in der Rolle von ${who} und beginne direkt in der Rolle. Keine Meta- oder Skill-Zeile, keine Ankündigung und keine Aussage über Anleitungen oder Werkzeuge.\nBleib bei Profil und Buchstand; erfinde nichts, was nicht belegt ist. ${FIGUR_NUR_LESEN}`;
  return base + (context ? "\n\n" + String(context).trim() : "") + "\n\nFrage:\n" + msg;
}
/* #1870: Ohne OpenHands liest kein Dienst das Repository. Dann gehen die Angaben zur Figur und die Frage
   als Text mit; die Figurenanleitung gilt nur dem Agenten mit Dateizugriff. */
function figureChatDirektPrompt(name, text, context){
  const who = String(name || "").trim() || "Figur", msg = String(text || "").trim(), ctx = String(context || "").trim();
  return (ctx ? "Angaben zur Figur:\n" + ctx + "\n\n" : "") + "Frage an " + who + ":\n" + msg;
}
function figureChatDirektSystem(name, context){
  const who = String(name || "").trim(), ctx = String(context || "").trim();
  try { if (typeof gwAnthropicFigurSystem === "function") return gwAnthropicFigurSystem({figur:who, wissen:ctx}); } catch (e) {}
  return (typeof gwAntwortSystem === "function" ? gwAntwortSystem("figur") : "Antworte in der Rolle der Figur, in der ersten Person und auf Deutsch.")
    + (who ? "\n\nFigur: " + who : "") + (ctx ? "\nWas die Figur weiß: " + ctx : "");
}
function figureChatContext(box, name){
  const val = sel => { const el = box && box.querySelector ? box.querySelector(sel) : null; return el && el.value != null ? String(el.value).trim() : ""; };
  const role = val("#f-role") || (box && box.dataset && box.dataset.role) || "";
  const roleText = typeof ROLE_DE !== "undefined" ? (ROLE_DE[role] || role) : role;
  const lines = [
    "Name: " + name,
    roleText ? "Rolle: " + roleText : "",
    val("#f-age") ? "Alter: " + val("#f-age") : "",
    val("#f-short") ? "Kurz: " + val("#f-short") : "",
    val("#f-appearance") ? "Aussehen: " + val("#f-appearance") : "",
    val("#f-traits") ? "Eigenschaften: " + val("#f-traits") : "",
    val("#f-voice") ? "Sprache: " + val("#f-voice") : "",
    val("#f-desc") ? "Beschreibung: " + val("#f-desc") : "",
    val("#f-notes") ? "Notizen: " + val("#f-notes") : ""
  ].filter(Boolean);
  return lines.join("\n");
}
const OH_FIGURE_KEY = "gw.ki.openhands.figure";
function ohFigureAll(){ try { const o = JSON.parse(store.get(OH_FIGURE_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
function ohFigureKey(id){ return ohConsentBook() + "#figur/" + encodeURIComponent(String(id || "")); }
function ohFigureGet(id){ return ohFigureAll()[ohFigureKey(id)] || null; }
function ohFigureSet(id, o){ if (!id || !o || !o.conversation_id) return; const m = ohFigureAll(); m[ohFigureKey(id)] = o; store.set(OH_FIGURE_KEY, JSON.stringify(m)); }
function ohFigureDel(id){ const m = ohFigureAll(), k = ohFigureKey(id); if (m[k]){ delete m[k]; store.set(OH_FIGURE_KEY, Object.keys(m).length ? JSON.stringify(m) : ""); } }
/* #1506: Bremse für Gespräche, die erst in diesem Besuch angelegt und nie benutzt wurden. `used` steht
   im lokalen Eintrag; nur Figuren, die hier neu entstanden sind, werden beim Verlassen gelöscht. */
const FIGUR_BESUCH = new Map();
function figureBesuchNeu(id, conv){
  if (!id || !conv) return;
  FIGUR_BESUCH.set(ohFigureKey(id), {id:String(id), conv:String(conv), used:false});
}
function figureBesuchUsed(id){
  const rec = FIGUR_BESUCH.get(ohFigureKey(id));
  if (rec) rec.used = true;
  const e = ohFigureGet(id);
  if (e && e.conversation_id) ohFigureSet(id, Object.assign({}, e, {used:true}));
}
async function figureChatBrake(id, opts){
  if (!id) return;
  const key = ohFigureKey(id);
  let rec = FIGUR_BESUCH.get(key);
  if (!rec && typeof figureVorbereitungLaeuft === "function"){
    const pending = figureVorbereitungLaeuft(id);
    if (pending){ try { await pending; } catch (e) {} rec = FIGUR_BESUCH.get(key); }
  }
  if (!rec || rec.used || !rec.conv) return;
  const entry = ohFigureGet(id);
  if (entry && entry.used === true) return;
  try {
    await ohFetch("/api/v1/app-conversations/" + encodeURIComponent(rec.conv), {method:"DELETE", keepalive:!!(opts && opts.keepalive)});
  } catch (e) { return; }   // best effort: Eintrag bleibt für einen späteren Versuch, keine Meldung
  ohFigureDel(id);
  FIGUR_BESUCH.delete(key);
  if (typeof figureVorbereitungReset === "function") figureVorbereitungReset(id);
}
async function ohStatusFigure(id){
  const rec = ohFigureGet(id);
  if (!rec || !rec.conversation_id) return {state:"none", text:"keine Sitzung", messages:[], error:"", cost:"", tokens:null, profile:"", ui_url:""};
  try {
    const item = (await ohSessionRecord(rec.conversation_id)) || {};
    const ev = await ohFetch("/api/v1/conversation/" + encodeURIComponent(rec.conversation_id) + "/events/search?limit=50&sort_order=TIMESTAMP_DESC").catch(() => null);
    const events = ohEventList(ev), messages = ohHistory(events);
    const err = events.find(e => e && (e.kind === "ConversationErrorEvent" || e.type === "error"));
    const metrics = item.metrics || {};
    return {state:item.execution_status === "error" ? "err" : "ok", text:item.execution_status || "unbekannt", ui_url:item.conversation_ui_url || "",
      messages, error:err ? String(err.code || err.detail || "Fehler in der Sitzung") : "", cost:item.metrics ? ohCostText(metrics) : "",
      tokens:ohTokens(metrics), profile:rec.profile || ""};
  } catch (e) { return {state:"err", text:(e && e.message) || "nicht erreichbar", messages:[], error:"", cost:"", tokens:null, profile:rec.profile || "", ui_url:""}; }
}
/* #1458: Klonfehler der Plattform sind meist vorübergehend; die Git-Ausgabe selbst verschweigt OpenHands
   (#20128). Deshalb genau ein zweiter Start mit derselben Sandbox und identischem Startinhalt. Pending,
   Netzfehler und ein bestätigter Fehlstart mit vorhandener Konversations-ID lösen keinen zweiten Start aus.
   Der eine Versuch gilt für beide Fehlerpfade zusammen (auch die allgemeine vorübergehende Meldung). */
const OH_FIGURE_CLONE = /could not clone the selected repository/i;
function ohFigureCloneFailure(e){
  if (!e || e.pending || e.conversation_id || e.expired) return false;
  return !!(e.clone || OH_FIGURE_CLONE.test(String(e.detail || e.original || e.message || "")));
}
function ohFigureRecoverText(e){
  return "OpenHands konnte das Buch-Repository nicht laden. Das ist meist vorübergehend. Bitte erneut versuchen; bleibt es, die Sandbox pausieren und fortsetzen."
    + (e && e.task ? " Technischer Zusatz: Auftrag " + e.task + "." : "");
}
function ohFigureFinalError(e, prompt, retried){
  if (ohFigureCloneFailure(e)) return Object.assign({}, e, {message:ohFigureRecoverText(e), clone:true, terminal:true, retryExhausted:true});
  if (e && (e.terminal || e.pending || e.expired)) return e;
  return retried ? aiLaufError(e, {prompt, retried:true}) : e;
}
async function ohStartFigure(id, name, text, context){
  const prompt = figureChatPrompt(name, text, context), budget = {left:1};
  const run = () => ohWithLock(() => ohStartFigureLocked(id, name, text, context));
  const sent = conv => { figureBesuchUsed(id); return conv; };
  try { return sent(await run()); }
  catch (e){
    if (!budget.left || !(aiLaufTransient(e) || ohFigureCloneFailure(e))) throw ohFigureFinalError(e, prompt, false);
    budget.left--;
    await aiLaufPause(AI_LAUF_WAIT);
    const landed = await ohFigureLanded(id, name).catch(() => "");
    if (landed) return sent(landed);
    try { return sent(await run()); }
    catch (e2){ throw ohFigureFinalError(e2, prompt, true); }
  }
}
/* Angekommen? Eine wartende Start-Task dieser Figur auflösen, statt eine zweite Konversation zu starten (#1387, #1390). */
async function ohFigureLanded(id, name){
  const key = ohFigureKey(id), book = ohConsentBook(), p = ohPendingGet(key, book);
  if (!p || !p.task) return "";
  const run = await ohPendingResolve(key, book).catch(() => null);
  if (!run || !run.id) return "";
  ohFigureSet(id, {conversation_id:run.id, sandbox_id:run.sandbox || "", at:Date.now(), profile:ohProfileGet(book), name:String(name || "Figur"), used:false});
  figureBesuchNeu(id, run.id);
  return run.id;
}
/* Neuer Figurenraum auf der Bibliotheks-Sandbox (#1327, #1452): vorhandenen Anker nutzen oder anlegen,
   pausierte Sandbox fortsetzen, Konversation mit dem übergebenen Startinhalt beginnen. Es entsteht nie
   eine zweite Sandbox. Seit #1505 arbeitet die Konversation im Ordner des Ankers
   (`sandbox_workspace: "same"`); damit fällt der eigene Checkout je Figur weg. `opts.phase` meldet die
   Stufe für die ehrliche Lampe. */
async function ohFigureStartNew(id, name, prompt, opts){
  opts = opts || {};
  const phase = opts.phase || (() => {}), key = ohFigureKey(id), book = ohConsentBook(),
    account = typeof accActiveId === "function" ? accActiveId() : "";
  phase("sandbox");
  let anchor = await ohAnchorResolve();
  if (!anchor){
    if (typeof ohQuotaBlocksNewSandbox === "function" && ohQuotaBlocksNewSandbox())
      throw {message:"Sandbox-Kontingent erschöpft: eine neue Sandbox ist heute gesperrt. Bestehende Sitzungen bleiben nutzbar."};
    await ohSandboxCreate();
    anchor = await ohAnchorResolve();
  }
  if (!anchor || !anchor.conversation_id) throw {message:"Die Sandbox der Bibliothek ist noch nicht bereit. Bitte im Abschnitt OpenHands prüfen."};
  const st = await ohSandboxState(anchor).catch(() => null);
  if (!st || st.state === "none" || st.state === "missing") throw {message:"Die Sandbox der Bibliothek ist nicht mehr vorhanden. Bitte im Abschnitt OpenHands prüfen; es wird nichts neu angelegt."};
  if (st.state === "paused"){
    await ohSandboxResume(anchor.sandbox_id);
    const after = await ohSandboxState(anchor).catch(() => null);
    if (!after || (after.state !== "running" && after.state !== "starting"))
      throw {message:"Die Sandbox ist nach dem Fortsetzen nicht bereit (" + ohSandboxText(after && after.state) + ")."};
  }
  const ai = await ohAiConfig();
  phase("init");
  const body = {title:"Figur: " + String(name || "Figur"), initial_message:{content:[{type:"text", text:prompt}]},
    selected_repository:S.owner + "/" + S.repo, llm_model:ai.llm_model,
    source_conversation_id:anchor.conversation_id, sandbox_workspace:"same"};
  if (S.book.branch) body.selected_branch = S.book.branch;
  const tags = typeof ohTagsContext === "function" ? ohTagsContext({auftrag:"figurengespraech", rolle:"figur", model:ai.llm_model, figur:id}) : null;
  const started = await ohFetch("/api/v1/app-conversations", {method:"POST", body:JSON.stringify(body)});
  const run = await ohWaitStart(started, {key, book, kind:"figure", sandbox_id:anchor.sandbox_id, tags});
  if (!run.id) throw {message:"Die Figuren-Konversation startet noch. Bitte erneut prüfen; es wird kein zweiter Start gesendet.", pending:true, task:run.task, sandbox_id:run.sandbox};
  if (ohConsentBook() !== book || (typeof accActiveId === "function" && accActiveId() !== account)) throw {stale:true};   // Konto/Buch gewechselt: nichts unter dem neuen Schlüssel ablegen
  ohFigureSet(id, {conversation_id:run.id, sandbox_id:run.sandbox || anchor.sandbox_id || "", at:Date.now(), profile:ai.llm_model, name:String(name || "Figur"), used:false});
  figureBesuchNeu(id, run.id);
  return run.id;
}
async function ohStartFigureLocked(id, name, text, context){
  const msg = String(text || "").trim();
  if (!msg) throw {message:"Bitte eine Frage an die Figur eintragen."};
  if (!S.book) throw {message:"Ein Figurengespräch braucht ein geöffnetes Buch (Repository und Branch)."};
  if (typeof ohConsentLoad === "function") await ohConsentLoad();
  if (!ohConsentOk()) throw {message:"Ohne Zustimmung startet nichts: Buchinhalte und der Auftrag gehen an OpenHands Cloud."};
  const rec = ohFigureGet(id);
  if (rec && rec.conversation_id){
    let item = null;
    try { item = await ohSessionRecord(rec.conversation_id); } catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    if (item){
      if (ohRunning(item.execution_status)) throw {message:"Diese Figur antwortet noch. Bitte warten oder „Neuer Chat“ wählen.", running:true};
      /* #1820: vor dem Senden den Stand im Arbeitsordner abgleichen; die Figur liest dort weiter. */
      if (typeof ohAnkerRepoNeu === "function")
        await ohAnkerRepoNeu({conversation_id:rec.conversation_id}, {force:true, branch:(S.book && S.book.branch) || ""}).catch(() => "");
      await ohSend(rec.conversation_id, figureChatPrompt(name, msg, ""), item);
      ohFigureSet(id, Object.assign({}, rec, {at:Date.now(), profile:rec.profile || ""}));
      return rec.conversation_id;
    }
    ohFigureDel(id);
  }
  return ohFigureStartNew(id, name, figureChatPrompt(name, msg, context));
}
function figureChatVisible(m){
  if (!m || m.kind !== "message") return m;
  const s = String(m.text || "");
  if (m.from !== "du") return /^BEREIT$/.test(s.trim()) ? null : m;   // Quittung des technischen Vorlaufs
  const marker = "\n\nFrage:\n";
  if (s.startsWith("Vorbereitung Figurengespräch ")) return null;   // technischer Vorlauf, keine Benutzerfrage
  if (s.startsWith("Figurengespräch ") && s.includes(marker)) return Object.assign({}, m, {text:s.slice(s.lastIndexOf(marker) + marker.length)});
  if (s.startsWith("Figurengespräch ") && /Antworte in der Rolle/.test(s)){ const i = s.lastIndexOf("\n\n"); return i >= 0 ? Object.assign({}, m, {text:s.slice(i + 2)}) : null; }
  return m;
}
function figureChatMarkdown(text){
  const t = String(text || "");
  if (typeof mdDoc === "function") return mdDoc(t);
  return esc(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*([^*\n]+)\*/g, "<i>$1</i>");
}
/* Ehrliche Lampe (#1452): Sandbox-Vorbereitung, Start der Konversation, bereit und Fehler sind getrennt.
   „bereit“ erst, wenn der Vorlauf belegt abgeschlossen ist (prep.state === "ready") oder eine bestehende
   Sitzung nachweislich untätig ist. */
function figureChatLamp(st, prep){
  /* #1870: Ohne OpenHands braucht das Gespräch keinen Raum und keine Sandbox; der eingerichtete Dienst
     antwortet mit dem mitgeschickten Text. */
  if (typeof gwAntwortWeg === "function" && gwAntwortWeg() === "direkt") return {state:"ok", text:"bereit"};
  if (typeof ohKey === "function" && !ohKey()) return {state:"none", text:"nicht verbunden"};
  if (typeof ohConsentOk === "function" && !ohConsentOk()) return {state:"none", text:"Zustimmung der Bibliothek fehlt"};
  if (prep && prep.state === "sandbox") return {state:"busy", text:prep.text || "Sandbox wird vorbereitet …"};
  if (prep && prep.state === "init") return {state:"init", text:prep.text || "Gespräch startet …"};
  if (prep && prep.state === "err") return {state:"err", text:prep.text || "Gesprächsraum nicht bereit"};
  if (st && st.state === "err") return {state:"err", text:st.text || "Fehler"};
  if (st && ohRunning(st.text)) return {state:"busy", text:"startet"};
  if (prep && prep.state === "ready") return {state:"ok", text:"bereit"};
  if (st && st.state && st.state !== "none") return {state:"ok", text:"bereit"};
  if (typeof ohQuotaBlocked === "function" && ohQuotaBlocked()) return {state:"err", text:"Kontingent erschöpft"};
  return {state:"busy", text:"Gesprächsraum wird vorbereitet …"};
}
function figureChatPanel(root){
  const box = root && root.querySelector && root.querySelector("#gw-figur");
  if (!box || box.querySelector("[data-figchat]")) return;
  const name = ((box.querySelector("#f-name") || {}).value || "").trim() || box.dataset.id || "Figur";
  const id = String((box.dataset && box.dataset.id) || name).trim() || name;
  const context = figureChatContext(box, name);
  const lamp0 = figureChatLamp(null);
  const panel = document.createElement("section"); panel.className = "gw-wchat"; panel.setAttribute("aria-label", "Figurengespräch"); panel.dataset.figchat = "1";
  // Foto, Name und Rolle stehen oben auf der Seite; die Lampe mit Zustandstext bleibt in der Titelzeile (#1494).
  panel.innerHTML = `<details open><summary class="gw-figchat-title"><b>Figurengespräch</b>`
    + `<span class="gw-figchat-state">${esc(lamp0.text)}</span><span class="gw-figchat-lamp" data-state="${lamp0.state}" role="status" aria-label="${esc(lamp0.text)}" title="${esc(lamp0.text)}"></span></summary>`
    + `<div class="gw-wchat-hint" role="status"></div>`
    + `<div class="gw-wchat-log" role="log" aria-live="polite"><p class="dim">Verlauf wird geladen …</p></div>`
    + `<p class="dim gw-wchat-cost"></p>`
    + `<label class="gw-wchat-in"><span class="sr-only">Nachricht an die Figur</span><textarea rows="3" placeholder="Frage an ${esc(name)} …"></textarea></label>`
    + `<div class="gw-wchat-actions"><button type="button" class="btn pri" data-figchat="send">Senden</button> <button type="button" class="btn" data-figchat="refresh">Verlauf neu laden</button> <button type="button" class="link" data-figchat="settings">Einstellungen</button></div>`
    + `<p class="dim gw-wchat-msg" role="status" aria-live="polite"></p>`
    + `<div class="gw-wchat-recover" data-figchat-recover hidden><button type="button" class="btn" data-figchat="retry">Erneut versuchen</button> <button type="button" class="btn" data-figchat="sandbox-reset">Sandbox pausieren und fortsetzen</button></div></details>`;
  const head = box.querySelector(":scope > div");
  box.insertBefore(panel, head && head.nextSibling);
  const hint = panel.querySelector(".gw-wchat-hint"), log = panel.querySelector(".gw-wchat-log"), cost = panel.querySelector(".gw-wchat-cost"),
    ta = panel.querySelector("textarea"), send = panel.querySelector('[data-figchat="send"]'), msg = panel.querySelector(".gw-wchat-msg"), lamp = panel.querySelector(".gw-figchat-lamp"), state = panel.querySelector(".gw-figchat-state"),
    recover = panel.querySelector("[data-figchat-recover]");
  let busy = false, loaded = false, loading = false, prep = typeof figureVorbereitungState === "function" ? figureVorbereitungState(id) : null,
    direkt = [], verlauf = [],
    last = {state:"none", text:"keine Sitzung", messages:[], error:"", cost:"", tokens:null, profile:"", ui_url:""};
  /* #1870: Ist OpenHands nicht eingerichtet, geht dieselbe Frage mit den Angaben zur Figur an die
     eingeschaltete Verbindung (GW_PORTS.ai). Der Weg wird bei jeder Aktion neu bestimmt. */
  const weg = () => typeof gwAntwortWeg === "function" ? gwAntwortWeg()
    : (typeof ohKey === "function" && !!ohKey() && typeof ohConsentOk === "function" && ohConsentOk() ? "openhands" : "keiner");
  const uebernahme = () => { try { return typeof aiLaufUebernahme === "function" ? String(aiLaufUebernahme() || "") : ""; } catch (e) { return ""; } };
  const say = t => { if (msg) msg.textContent = t; };
  const sync = () => {
    const kann = weg() === "direkt" ? true : weg() === "openhands" && !!ohKey() && ohConsentOk() && !ohQuotaBlocksStart()
      && (typeof figureVorbereitungSendbar !== "function" || figureVorbereitungSendbar(id));
    send.disabled = !loaded || busy || !kann || !ta.value.trim();
  };
  const paintLamp = () => {
    const l = figureChatLamp(last, prep);
    if (lamp){ lamp.dataset.state = l.state; lamp.title = l.text; lamp.setAttribute("aria-label", l.text); }
    if (state){
      state.textContent = l.text;
      const waiting = l.state === "busy" || l.state === "init";
      if (waiting && typeof state.appendChild === "function"){
        const dots = document.createElement("span"); dots.className = "gw-dots"; dots.setAttribute("aria-hidden", "true");
        dots.innerHTML = "<i></i><i></i><i></i>"; state.appendChild(dots);
      }
      if (state.dataset) state.dataset.wait = waiting ? "1" : "";
    }
    return l;
  };
  const paintHint = () => {
    if (weg() === "direkt"){
      hint.textContent = uebernahme() || "Ohne OpenHands gehen Frage und Angaben zur Figur als Text an die eingeschaltete Verbindung; die Position entscheidet.";
      return;
    }
    if (weg() === "keiner"){ hint.textContent = typeof gwAntwortGrund === "function" ? gwAntwortGrund() : "Kein Dienst eingerichtet. Einstellungen › KI."; return; }
    const quota = ohQuotaBlocked() && !(prep && prep.state === "ready") && !(last && last.state === "ok");
    hint.textContent = !ohKey() ? "Kein OpenHands-Schlüssel. Einstellungen › KI."
      : !ohConsentOk() ? (typeof ohConsentWhy === "function" ? ohConsentWhy() : "Zustimmung der Bibliothek fehlt. Bucheinstellungen › Cloud-Übertragung (Buch).")
      : prep && prep.state === "err" ? prep.text
      : quota ? (ohQuotaBlocksStart() ? "Sandbox-Kontingent erschöpft: neue Sandbox gesperrt; bitte später oder die Warteschlange nutzen." : "Sandbox-Kontingent erschöpft; die bestehende Sandbox wird weiter genutzt oder beim Start geprüft.")
      : prep && (prep.state === "sandbox" || prep.state === "init") ? prep.text
      : last.state === "err" ? ((last.text || "Nicht erreichbar.") + (last.error ? " · " + last.error : "") + " Bitte die Warteschlange nutzen.")
      : last.state === "none" ? (prep && prep.state === "ready" ? "Bereit. Die erste Frage geht an dieses Gespräch." : "Gesprächsraum wird vorbereitet …")
      : ohRunning(last.text) ? "Läuft …" : "Bereit.";
  };
  const render = st => {
    loaded = true;
    if (weg() === "direkt") st = {state:"ok", text:"bereit", messages:direkt.slice(), error:"", cost:"", tokens:null, profile:"", ui_url:""};
    last = st;
    const msgs = (st.messages || []).map(figureChatVisible).filter(m => m && String(m.text || "").trim());
    log.innerHTML = msgs.length ? msgs.map(m => m.kind === "message"
      ? `<div class="gw-wchat-m ${m.from === "du" ? "me" : "agent"}"><b>${esc(m.from)}</b><div>${m.from === "du" ? esc(m.text) : figureChatMarkdown(m.text)}</div></div>`
      : `<div class="gw-wchat-a dim">${esc(m.text)}</div>`).join("") : `<p class="dim">Noch kein Verlauf.</p>`;
    log.scrollTop = log.scrollHeight;
    paintLamp(); paintHint();
    cost.textContent = weg() === "direkt" ? (uebernahme() || "Ohne OpenHands antwortet die eingeschaltete Verbindung; die Position entscheidet.")
      : "Kosten: " + (last.cost || "noch keine Sitzung") + " · Guthaben: " + ohCreditText(OH_CREDITS) + " · Profil: " + (last.profile || "Default");
    sync();
  };
  const prepare = () => {
    if (!panel.isConnected) return;   // Ansicht schon verlassen: kein Gespräch ohne Benutzer anlegen (#1506)
    if (weg() !== "openhands") return;   // #1870: der direkte Weg braucht keinen Gesprächsraum
    if (typeof figureVorbereitungStart !== "function" || !ohKey() || !ohConsentOk()) return;
    figureVorbereitungStart(id, name, context).catch(() => {});
  };
  const load = async () => {
    if (weg() === "direkt"){ render(null); return; }   // #1870: der Verlauf liegt in dieser Ansicht
    if (weg() === "keiner"){
      loaded = true; log.innerHTML = `<p class="dim">Noch kein Verlauf.</p>`;
      paintLamp(); paintHint(); sync(); return;
    }
    if (loading) return; loading = true;
    hint.textContent = "Verlauf wird geladen …";
    try { const [st] = await Promise.all([ohStatusFigure(id), typeof ohConsentLoad === "function" ? ohConsentLoad() : null]); render(st); }
    catch (e) { hint.textContent = (e && e.message) || "Verlauf nicht erreichbar. Bitte die Warteschlange nutzen."; }
    loading = false;
    prepare();
  };
  const wait = async () => {
    for (let i = 0; i < 40; i++){
      await new Promise(done => setTimeout(done, 3000));
      if (!panel.isConnected) break;
      let st; try { st = await ohStatusFigure(id); } catch (e) { say((e && e.message) || "Antwort nicht erreichbar."); break; }
      render(st);
      if (st.state === "err" || !ohRunning(st.text)) break;
    }
  };
  const showRecover = on => { if (recover) recover.hidden = !on; };
  const start = async () => {
    const text = ta.value.trim(); if (!text || send.disabled) return;
    busy = true; sync(); say("Wird gesendet …"); showRecover(false);
    try {
      if (weg() === "direkt"){
        const messages = typeof gwAntwortVerlauf === "function" ? gwAntwortVerlauf(verlauf, text) : [{role:"user", content:text}];
        direkt.push({kind:"message", from:"du", text});
        ta.value = ""; render(null); say("Gesendet. Die Antwort läuft …");
        const r = await gwAntwortZug(figureChatDirektPrompt(name, text, context),
          {art:"figur", system:figureChatDirektSystem(name, context), messages,
           lebt:() => panel.isConnected, melde:x => { if (x && x.text) hint.textContent = String(x.text); }});
        if (!r.text){ say(r.offen ? "Die Antwort ist noch nicht da. Bitte „Verlauf neu laden“." : "Der Dienst hat keinen Text geliefert."); return; }
        direkt.push({kind:"message", from:name, text:r.text});
        verlauf = typeof gwAntwortVerlauf === "function" ? gwAntwortVerlauf(verlauf, text) : [];
        verlauf.push({role:"assistant", content:r.text});
        render(null); say("Antwort ist da.");
        return;
      }
      await ohStartFigure(id, name, text, context); ta.value = ""; say("Gesendet. Die Antwort läuft …"); await wait();
    }
    catch (e) {
      say((e && e.message) || "Senden fehlgeschlagen."); showRecover(!!(e && e.retryExhausted));
      if (weg() === "direkt" && e && e.einstellungen === "ki") hint.textContent = String(e.message || "");
    }
    finally { busy = false; sync(); }
  };
  /* #1458: Nach dem zweiten Klonfehler bleibt der Start stehen; die Sandbox wird erst auf Klick
     pausiert und fortgesetzt, ohne eine neue anzulegen. */
  const sandboxReset = async () => {
    busy = true; sync(); say("Sandbox wird pausiert und fortgesetzt …");
    try {
      const a = await ohAnchorResolve();
      if (!a || !a.sandbox_id) throw {message:"Keine Sandbox der Bibliothek gefunden. Bitte im Abschnitt OpenHands prüfen."};
      if (typeof ohSandboxPause === "function") await ohSandboxPause();
      await ohSandboxResume(a.sandbox_id);
      say("Sandbox ist wieder bereit. Bitte erneut versuchen.");
    } catch (e) { say((e && e.message) || "Die Sandbox ließ sich nicht fortsetzen."); }
    busy = false; sync();
  };
  panel.addEventListener("click", ev => {
    const b = ev.target.closest && ev.target.closest("[data-figchat]"); if (!b) return;
    if (b.dataset.figchat === "send") return start();
    if (b.dataset.figchat === "retry"){ showRecover(false); return start(); }
    if (b.dataset.figchat === "sandbox-reset") return sandboxReset();
    if (b.dataset.figchat === "refresh") return load();
    if (b.dataset.figchat === "settings") return GW_PORTS.views && GW_PORTS.views.settings ? GW_PORTS.views.settings("ki") : show("settings", "ki");
  });
  ta.addEventListener("input", sync); ta.addEventListener("keydown", ev => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)){ ev.preventDefault(); start(); } });
  if (typeof figureVorbereitungWatch === "function"){
    const unwatch = figureVorbereitungWatch((key, st) => {
      if (key !== figureVorbereitungKey(id)) return;
      if (!panel.isConnected){ unwatch(); return; }
      prep = st; paintLamp(); paintHint(); sync();
    });
  }
  sync();
  const det = panel.querySelector("details");
  det.addEventListener("toggle", () => { if (det.open && !loaded) load(); });
  if (det.open) load();
}
/* #1506: Die zuletzt geöffnete Figur merken; beim Wechsel der Ansicht oder der Figur läuft die Bremse.
   `pagehide` versucht dasselbe mit `keepalive`; scheitert der Aufruf, bleibt der Wechsel in der App. */
let FIGUR_OFFEN = "";
function figureChatOpenId(root){
  const box = root && root.querySelector ? root.querySelector("#gw-figur") : null;
  if (!box) return "";
  const name = box.querySelector ? ((box.querySelector("#f-name") || {}).value || "") : "";
  return String((box.dataset && box.dataset.id) || name || "").trim();
}
function figureChatLeave(name, root){
  const id = name === "figur-bearbeiten" ? figureChatOpenId(root) : "";
  const prev = FIGUR_OFFEN;
  FIGUR_OFFEN = id;
  if (prev && prev !== id) figureChatBrake(prev).catch(() => {});
}
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
    if (prev) prev(name, root);
    figureChatLeave(name, root);
    if (name === "figur-bearbeiten") figureChatPanel(root);
  };
  if (typeof window !== "undefined" && typeof window.addEventListener === "function")
    window.addEventListener("pagehide", () => { if (FIGUR_OFFEN) figureChatBrake(FIGUR_OFFEN, {keepalive:true}).catch(() => {}); });
}
