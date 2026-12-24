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
  const talkHost = document.createElement("div"); talkHost.className = "gw-talk-host"; talkHost.dataset.talkHost = "1";
  const beforeHint = panel.querySelector(".gw-wchat-hint");
  if (beforeHint && beforeHint.parentNode === panel && typeof panel.insertBefore === "function") panel.insertBefore(talkHost, beforeHint);
  else if (typeof panel.appendChild === "function") panel.appendChild(talkHost);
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
        const ctx = talkActiveContext(id) || context;   // #431: die Stelle im Buch gilt als Spoilergrenze
        direkt.push({kind:"message", from:"du", text}); talkNote(id, "user", "du", text);
        ta.value = ""; render(null); say("Gesendet. Die Antwort läuft …");
        const r = await gwAntwortZug(figureChatDirektPrompt(name, text, ctx),
          {art:"figur", system:figureChatDirektSystem(name, ctx), messages,
           lebt:() => panel.isConnected, melde:x => { if (x && x.text) hint.textContent = String(x.text); }});
        if (!r.text){ say(r.offen ? "Die Antwort ist noch nicht da. Bitte „Verlauf neu laden“." : "Der Dienst hat keinen Text geliefert."); return; }
        direkt.push({kind:"message", from:name, text:r.text}); talkNote(id, "assistant", name, r.text);
        verlauf = typeof gwAntwortVerlauf === "function" ? gwAntwortVerlauf(verlauf, text) : [];
        verlauf.push({role:"assistant", content:r.text});
        render(null); say("Antwort ist da.");
        return;
      }
      await ohStartFigure(id, name, text, talkActiveContext(id) || context); ta.value = ""; say("Gesendet. Die Antwort läuft …"); await wait();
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
  if (typeof talkMount === "function") talkMount(talkHost, id, name).catch(() => {});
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

/* ---------- Geführtes Figurengespräch (#431, #1624, #1891) ----------
   Die Widgets `figurengespraech` (Steuerkarte) und `gespraechsansicht` (Verlauf mit Ausbeute) aus ghostwriter-ui
   steuern das Gespräch; die Antworten der Figur stehen im Chat. Figur und Stelle bestimmen den Wissensstand, die
   Stelle gilt als Spoilergrenze und geht in jede Frage mit. „Wissen einschränken“ schreibt Bände und gesperrte
   Abschnitte der Figur (character.update). Übernommen wird nur Angekreuztes und erst nach dem Klick: Erkenntnisse
   ins Figurenprofil (character.talk.apply), Fundstücke (character.talk.capture), Sitzungssicherung als Paket
   (character.talk.save). Das Manuskript bleibt unberührt; ohne Haken wird nichts gesichert und nichts übernommen. */
const TALK_FIELDS = {traits:"Eigenschaften", voice:"Sprechweise", short:"Ein Satz", appearance:"Aussehen", age:"Alter",
  description:"Beschreibung", notes:"Notizen", relation:"Beziehung"};
const TALK_KINDS = {anekdote:"Anekdote", eigenschaft:"Figur-Eigenschaft", chronologie:"Chronologie", widerspruch:"Widerspruch", recherche:"Recherche"};
const TALK_KEY = "gw.figurengespraech";
const TALK_KNOW = new Map(), TALK_TURNS = new Map();
let TALK = null, TALK_WAIT = 3000, TALK_TRIES = 20;

function talkBookKey(){ return typeof S !== "undefined" && S.book ? S.owner + "/" + S.repo + "#" + S.book.branch : ""; }
function talkStoreAll(){
  try { const o = JSON.parse(store.get(TALK_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; }
}
function talkBlank(key){
  return {key, figure:"", until:"", phase:"start", eval:false, insights:[], fund:null, saved:false, session:"", at:0};
}
function talkState(){
  const key = talkBookKey();
  if (!key) return talkBlank("");
  if (!TALK || TALK.key !== key) TALK = Object.assign(talkBlank(key), talkStoreAll()[key] || {});
  return TALK;
}
function talkPersist(){
  const st = talkState();
  if (!st.key) return;
  const all = talkStoreAll(); all[st.key] = st;
  try { store.set(TALK_KEY, JSON.stringify(all)); } catch (e) {}
}
function talkClear(){
  const st = talkState();
  Object.assign(st, talkBlank(st.key));
  TALK_KNOW.clear(); TALK_TURNS.delete(talkBookKey());
  talkPersist();
}
/* Verlauf der Fragen und Antworten je Buch und Figur; über OpenHands gilt der echte Verlauf. */
function talkTurns(id){
  const key = talkBookKey() + "#" + String(id || "");
  if (!TALK_TURNS.has(key)) TALK_TURNS.set(key, []);
  return TALK_TURNS.get(key);
}
function talkNote(id, role, name, text){
  const t = String(text || "").trim();
  if (!t) return;
  talkTurns(id).push({role:role === "assistant" ? "assistant" : "user", name:String(name || ""), content:t});
}
async function talkTranscript(id){
  const weg = typeof gwAntwortWeg === "function" ? gwAntwortWeg() : "keiner";
  if (weg === "openhands"){
    const st = await ohStatusFigure(id).catch(() => null), msgs = (st && st.messages) || [];
    const out = msgs.map(figureChatVisible).filter(m => m && m.kind === "message" && String(m.text || "").trim())
      .map(m => ({role:m.from === "du" ? "user" : "assistant", name:String(m.from || ""), content:String(m.text)}));
    if (out.length) return out;
  }
  return talkTurns(id).slice();
}
/* Stelle im Buch: „bis Ende Kapitel N“ und jeder Abschnitt, Wert wie `characters.py interview --bis`. */
function talkPlaces(){
  const out = [], chs = typeof chapters === "function" ? chapters() : [];
  chs.forEach((c, ci) => {
    out.push({P_VALUE:String(ci + 1), P_LABEL:`bis Ende Kapitel ${ci + 1}: ${c.title || ""}`.replace(/: $/, "")});
    (c.sections || []).forEach((s, si) => out.push({P_VALUE:`${ci + 1}.${si + 1}`, P_LABEL:`${ci + 1}.${si + 1} ${s.title || ""}`.trim()}));
  });
  return out;
}
function talkLimit(until){
  const m = /^(\d+)(?:\.(\d+))?$/.exec(String(until || "").trim());
  return m ? {ch:Number(m[1]), sec:m[2] ? Number(m[2]) : 0} : null;
}
function talkUntilText(until){
  const v = String(until || "").trim();
  if (!v) return "ganzes Buch";
  const hit = talkPlaces().find(p => p.P_VALUE === v);
  return hit ? hit.P_LABEL : v;
}
function talkFigure(nameOrId){
  const key = String(nameOrId || "").trim().toLowerCase();
  if (!key) return null;
  const figs = charItems();
  return figs.find(c => String(c.id).toLowerCase() === key) || figs.find(c => String(c.name || "").toLowerCase() === key) || null;
}
/* Wissensstand wie `characters.knowledge`: Ereignisse bis zur Stelle, belegt über `characters`, sonst angenähert
   über den Auftritt der Figur im Abschnitt. Ereignisse nach der Stelle zählen nicht (Spoilerschutz). */
async function talkKnowledge(item, until){
  const key = talkBookKey() + "|" + item.id + "|" + String(until || ""), hit = TALK_KNOW.get(key);
  if (hit) return hit;
  const lim = talkLimit(until), secs = [];
  (typeof chapters === "function" ? chapters() : []).forEach((c, ci) => (c.sections || []).forEach((s, si) => {
    const n = ci + 1, m = si + 1;
    if (!lim || n < lim.ch || (n === lim.ch && (!lim.sec || m <= lim.sec))) secs.push(s);
  }));
  const heads = await pool(secs, 8, async s => { try { return front((await getFile(s.path, S.readRef, true)).text) || {}; } catch (e) { return {}; } });
  const appears = new Set(secs.filter((s, i) => ((heads[i] || {}).characters || []).includes(item.id)).map(s => s.id));
  let events = [];
  try {
    const tl = window.jsyaml.load((await getFile("story/timeline.yml", S.readRef, true)).text) || {};
    events = (tl.events || []).filter(e => e && secs.some(s => s.id === e.section));
  } catch (e) { events = []; }
  let sure = 0, near = 0;
  for (const ev of events){
    if ("characters" in ev){ if ((ev.characters || []).includes(item.id)) sure++; }
    else if (appears.has(ev.section)) near++;
  }
  const res = {count:sure + near, sure, near};
  TALK_KNOW.set(key, res);
  return res;
}
async function talkKnowledgeText(item, until){
  const k = await talkKnowledge(item, until);
  if (!k.count) return "keine Ereignisse bis hierher";
  return plural(k.count, "Ereignis", "Ereignisse") + " (" + k.sure + " belegt, " + k.near + " angenähert)";
}
function talkContext(until){
  return until
    ? "Wissensstand: bis " + talkUntilText(until) + ". Kenne nur, was bis dahin geschieht, und verrate nichts aus späteren Kapiteln (Spoilerschutz)."
    : "Wissensstand: das ganze Buch.";
}
/* Gilt die Spoilergrenze für diese Figur? Dann geht sie in jede Frage aus dem Chatfeld mit. */
function talkActiveContext(id){
  const st = talkState();
  if (!st.figure || st.figure !== String(id || "") || st.phase !== "active" || !st.until) return "";
  return talkContext(st.until);
}
function talkInsightRows(list, head){
  return (list || []).map((ins, i) => {
    const f = String((ins && ins.field) || ""), cur = head ? head[f] : null;
    const curText = Array.isArray(cur) ? cur.join(", ") : (cur == null ? "" : String(cur));
    return {I_IDX:i, I_FIELD:f, I_FIELD_TEXT:TALK_FIELDS[f] || f, I_TEXT:String((ins && ins.text) || ""), I_CURRENT:curText || "–"};
  });
}
function talkFundTarget(target){
  const t = String(target || "");
  if (TALK_FIELDS[t]) return TALK_FIELDS[t];
  if (t === "widerspruch") return "Widerspruchsnotiz";
  if (t === "story/timeline.yml") return "story/timeline.yml (Vorschlag)";
  return t || "Feld der Figur";
}
async function talkPortrait(item, head){
  try {
    const refs = await refImages().catch(() => []);
    return await portraitData(portraitOf(item.id, head || {}, refs), 96);
  } catch (e) { return ""; }
}
async function talkCardData(){
  const st = talkState(), item = talkFigure(st.figure), head = item ? charParts(await charFile(item)).head : {};
  const until = String(st.until || ""), ser = await loadSeries().catch(() => null);
  const sk = head.series_knowledge || {}, vols = (ser && ser.volumes) || [];
  const figures = charItems().slice()
    .sort((a, b) => (a.id === st.figure ? -1 : b.id === st.figure ? 1 : String(a.name || a.id).localeCompare(String(b.name || b.id), "de")))
    .map(c => ({F_ID:c.id, F_NAME:c.name || c.id, F_PORTRAIT:""}));
  return {
    SLICE:"",
    TALK_PHASE:["start", "active", "insights", "fund"].includes(st.phase) ? st.phase : "start",
    TALK_FIGURE_ID:item ? item.id : "", TALK_FIGURE_NAME:item ? (item.name || item.id) : "", TALK_PORTRAIT:item ? await talkPortrait(item, head) : "",
    TALK_UNTIL:until, TALK_UNTIL_TEXT:talkUntilText(until),
    TALK_KNOWLEDGE_TEXT:item && until ? await talkKnowledgeText(item, until).catch(() => "") : "",
    TALK_EVAL:st.eval ? "1" : "", TALK_SAVE:"", TALK_TAKE:"",
    SK_ENABLED:ser && vols.length ? "1" : "", SK_VOLUME_LIST:(sk.volumes || []).join(","),
    SK_BLOCKED:(sk.blocked || []).join(", "), SK_SAVED:"",
    FUND_KIND:st.fund ? String(st.fund.kind || "") : "", FUND_KIND_TEXT:st.fund ? (TALK_KINDS[st.fund.kind] || "") : "",
    FUND_TARGET:st.fund ? String(st.fund.target || "") : "", FUND_TARGET_TEXT:st.fund ? talkFundTarget(st.fund.target) : "",
    FUND_SOURCE:st.fund ? String(st.fund.source || "") : "", FUND_TEXT:st.fund ? String(st.fund.text || "") : "",
    FIGURES:figures, PLACES:talkPlaces(), INSIGHTS:talkInsightRows(st.insights, head),
    SK_VOLUMES:vols.map((b, i) => ({SKV_N:String(i + 1), SKV_LABEL:"Band " + (i + 1) + (S.book && b === S.book.branch ? " (dieser Band)" : "")}))
  };
}
async function talkMount(host, id){
  if (!talkRealHost(host)) return;
  const st = talkState();
  if (!st.key) return;
  if (!st.figure){ st.figure = String(id || ""); st.at = st.at || Date.now(); talkPersist(); }
  await talkPaint(host);
}
/* Nur im echten Dokument zeichnen; Prüfungen und Fremdrahmen reichen einfache Objekte herein. */
function talkRealHost(host){
  return !!(host && host.isConnected && typeof Element !== "undefined" && host instanceof Element);
}
async function talkPaint(host){
  if (!talkRealHost(host)) return;
  const st = talkState();
  host.innerHTML = `<div class="gw-talk-card" role="region" aria-label="Figurengespräch"></div>`
    + `<div class="row" style="gap:8px;flex-wrap:wrap;margin:6px 0">`
    + `<button type="button" class="btn" data-talk="yield">Ausbeute lesen</button>`
    + `<button type="button" class="btn" data-talk="view">Gesprächsansicht</button>`
    + `<button type="button" class="btn" data-talk="new">Neues Gespräch</button></div>`
    + `<p class="dim gw-talk-msg" role="status" aria-live="polite">${st.phase === "insights" ? "Ausbeute geprüft: übernommen wird nur Angekreuztes und erst nach „Ausführen“." : ""}</p>`;
  const card = host.querySelector ? host.querySelector(".gw-talk-card") : null;
  if (!card) return;
  try {
    if (!window.GW || typeof window.GW.render !== "function") throw {message:"Die Darstellungslaufzeit der Widgets fehlt."};
    window.GW.render("figurengespraech", await talkCardData(), card, "de");
    if (typeof applyNa === "function") applyNa(card);
  } catch (e) { card.innerHTML = `<div class="note err">Die Steuerkarte ließ sich nicht darstellen: ${esc((e && e.message) || e)}</div>`; }
}
/* ---------- Aktionen character.talk.* ---------- */
async function talkShow(id, msg){
  if (msg) S.msg = msg;
  if (S.view === "talk") return show("talk");
  if (!id) return;
  S.from = {view:"characters"};
  try { return await form("figur-bearbeiten", await charEditData(id)); }
  catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; return show("characters"); }
}
async function talkSend(id, name, text, until){
  const ctx = talkContext(until), msg = String(text || "").trim();
  if (!msg) return "";
  talkNote(id, "user", "du", msg);
  if (typeof gwAntwortWeg === "function" && gwAntwortWeg() === "direkt"){
    const hist = talkTurns(id).slice(0, -1).map(t => ({role:t.role, content:t.content}));
    const r = await gwAntwortZug(figureChatDirektPrompt(name, msg, ctx),
      {art:"figur", system:figureChatDirektSystem(name, ctx), messages:gwAntwortVerlauf(hist, figureChatDirektPrompt(name, msg, ctx))});
    if (r && r.text) talkNote(id, "assistant", name, r.text);
    return (r && r.text) || "";
  }
  await ohStartFigure(id, name, msg, ctx);
  return "";
}
function talkYieldPrompt(name, until){
  return "Ausbeute Figurengespräch " + (String(name || "").trim() || "Figur") + (until ? " bis " + talkUntilText(until) : "") + "\n\n"
    + "Beende das Rollenspiel. Lies den bisherigen Verlauf und schlage nur vor, was die Figur im Gespräch Neues gezeigt hat. "
    + "Antworte ausschließlich mit einem JSON-Objekt, ohne weiteren Text:\n"
    + '{"insights":[{"field":"traits","text":"…"}],"fund":null}\n'
    + "Erlaubte Felder: " + Object.keys(TALK_FIELDS).join(", ") + ". Höchstens fünf Vorschläge, jeder ein Satz, nichts erfinden. "
    + 'Nur wenn es ein Fundstück gibt: {"kind":"anekdote|eigenschaft|chronologie|widerspruch|recherche","target":"anekdoten/|story/timeline.yml|widerspruch|recherche/|<Feld der Figur>","text":"…"}. '
    + "Schreibe keine Dateien und ändere nichts.";
}
/* Ausbeute aus einer Antwort lesen: JSON im Text oder im Codeblock, Felder und Fundstück geprüft. */
function talkParseYield(text){
  const raw = String(text || ""), cands = [];
  for (const m of raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) cands.push(m[1]);
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  if (a >= 0 && b > a) cands.push(raw.slice(a, b + 1));
  for (const c of cands){
    let obj;
    try { obj = JSON.parse(String(c).trim()); } catch (e) { continue; }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) continue;
    const insights = (Array.isArray(obj.insights) ? obj.insights : [])
      .filter(x => x && TALK_FIELDS[String(x.field || "")] && String(x.text || "").trim())
      .slice(0, 8).map(x => ({field:String(x.field), text:String(x.text).trim()}));
    const f = obj.fund;
    const fund = f && typeof f === "object" && TALK_KINDS[String(f.kind || "")] && String(f.text || "").trim()
      ? {kind:String(f.kind), target:String(f.target || ""), text:String(f.text).trim()} : null;
    if (!insights.length && !fund) continue;
    return {insights, fund};
  }
  return null;
}
async function talkYield(id, name, until){
  const prompt = talkYieldPrompt(name, until);
  if (typeof gwAntwortWeg === "function" && gwAntwortWeg() === "direkt"){
    const hist = talkTurns(id).map(t => ({role:t.role, content:t.content}));
    const r = await gwAntwortZug(prompt, {art:"figur", system:gwAntwortSystem("figur"), messages:gwAntwortVerlauf(hist, prompt)});
    if (r && r.text) talkNote(id, "assistant", name, r.text);
    return (r && r.text) || "";
  }
  const rec = ohFigureGet(id);
  if (!rec || !rec.conversation_id) return "";
  const item = await ohSessionRecord(rec.conversation_id).catch(() => null);
  await ohSend(rec.conversation_id, prompt, item);
  return "";
}
/* Ausbeute aus dem Verlauf holen; ohne brauchbare Antwort bleibt es beim Gespräch. */
async function talkCollect(id, name){
  const st = talkState();
  const weg = typeof gwAntwortWeg === "function" ? gwAntwortWeg() : "keiner";
  let got = null;
  for (let i = 0; i < (weg === "openhands" ? TALK_TRIES : 1); i++){
    if (weg === "openhands"){
      if (TALK_WAIT) await new Promise(done => setTimeout(done, TALK_WAIT));
      const hist = await talkTranscript(id).catch(() => []), last = hist[hist.length - 1];
      if (last && last.role === "assistant"){ got = talkParseYield(last.content); if (got) break; }
      const stt = await ohStatusFigure(id).catch(() => null);
      if (stt && stt.state === "err") break;
    } else {
      const hist = talkTurns(id), last = hist[hist.length - 1];
      if (last && last.role === "assistant") got = talkParseYield(last.content);
      break;
    }
  }
  if (got){ st.insights = got.insights; st.fund = got.fund; st.phase = got.fund ? "fund" : "insights"; talkPersist(); }
  return got;
}
async function talkStart(d){
  const fig = talkFigure(d && d.figure);
  if (!fig) return talkShow(talkState().figure, {kind:"warn", html:"Bitte eine Figur wählen."});
  const st = talkState();
  st.figure = fig.id; st.until = String((d && d.until) || "").trim(); st.phase = "active";
  st.insights = []; st.fund = null; st.saved = false; st.session = ""; st.eval = false; st.at = Date.now();
  talkPersist();
  let sent = "";
  try { sent = await talkSend(fig.id, fig.name, "Beginne das Gespräch in deiner Rolle mit einem Satz und warte dann auf meine Frage.", st.until); }
  catch (e) { return talkShow(fig.id, {kind:"warn", html:"Das Gespräch ist eingerichtet, die erste Nachricht ging nicht hinaus: " + esc((e && e.message) || e)}); }
  return talkShow(fig.id, {kind:"ok", html:`Figurengespräch mit <b>${esc(fig.name)}</b> begonnen, Wissensstand ${esc(talkUntilText(st.until))}. `
    + "Die Antworten stehen im Chat; die Stelle gilt als Spoilergrenze." + (sent ? "" : " Senden im Chat.")});
}
async function talkEnd(){
  const st = talkState(), fig = talkFigure(st.figure);
  if (!fig) return talkShow("", {kind:"warn", html:"Es läuft kein Figurengespräch."});
  try { await talkYield(fig.id, fig.name, st.until); }
  catch (e) { return talkShow(fig.id, {kind:"err", html:"Die Ausbeute ließ sich nicht holen: " + esc((e && e.message) || e)}); }
  const got = await talkCollect(fig.id, fig.name);
  if (!got) return talkShow(fig.id, {kind:"warn", html:"<b>Gespräch beendet.</b> Die Ausbeute kam noch nicht als Vorschläge zurück. „Ausbeute lesen“ liest sie aus dem Verlauf; übernommen wird nur, was du ankreuzt."});
  return talkShow(fig.id, {kind:"ok", html:`<b>Gespräch beendet.</b> ${got.insights.length ? plural(got.insights.length, "Vorschlag", "Vorschläge") + " fürs Profil" : "Keine Vorschläge fürs Profil"}`
    + (got.fund ? ", ein Fundstück" : "") + ". Nichts ist übernommen; bitte einzeln ankreuzen und „Ausführen“."});
}
async function talkUntil(d){
  const st = talkState(), fig = talkFigure(st.figure);
  if (!fig) return talkShow("", {kind:"warn", html:"Es läuft kein Figurengespräch."});
  const until = String((d && d.until) || "").trim();
  if (until && until !== "book" && !talkLimit(until)) return talkShow(fig.id, {kind:"warn", html:"Die Stelle muss ein Abschnitt (2.3) oder ein Kapitel (2) sein."});
  st.until = until === "book" ? "" : until; st.phase = "active"; talkPersist();
  try { await talkSend(fig.id, fig.name, "Neue Stelle: " + talkUntilText(st.until) + ". Lies den Buchstand bis dorthin neu und führe das Gespräch mit dieser Grenze weiter.", st.until); }
  catch (e) { return talkShow(fig.id, {kind:"warn", html:"Stelle gesetzt, die Nachricht ging nicht hinaus: " + esc((e && e.message) || e)}); }
  return talkShow(fig.id, {kind:"ok", html:`Stelle geändert: ${esc(talkUntilText(st.until))}. Die Figur kennt nur, was bis dahin geschieht.`});
}
async function talkSwitch(d){
  const st = talkState(), old = talkFigure(st.figure), fig = talkFigure(d && d.figure);
  if (!fig) return talkShow(old ? old.id : "", {kind:"warn", html:"Bitte die Figur wählen, zu der gewechselt werden soll."});
  st.figure = fig.id; st.until = String((d && d.until) || "").trim(); st.phase = "active";
  st.insights = []; st.fund = null; st.saved = false; st.session = ""; st.eval = false; st.at = Date.now();
  talkPersist();
  try { await talkSend(fig.id, fig.name, "Beginne das Gespräch in deiner Rolle mit einem Satz und warte dann auf meine Frage.", st.until); }
  catch (e) { return talkShow(fig.id, {kind:"warn", html:"Gewechselt, die erste Nachricht ging nicht hinaus: " + esc((e && e.message) || e)}); }
  return talkShow(fig.id, {kind:"ok", html:`Figur gewechselt: <b>${esc(fig.name)}</b>.`
    + (old && old.id !== fig.id ? " Die Erkenntnisse der vorigen Figur sind verworfen; übernommen wurde nichts." : "")});
}
/* Nur die angekreuzten Erkenntnisse; Listenfelder ergänzen, Textfelder ersetzen. */
function talkApplyPatch(head, choices){
  const patch = {}, h = head || {};
  for (const c of choices || []){
    const f = String((c && c.field) || ""), t = String((c && c.text) || "").trim();
    if (!TALK_FIELDS[f] || !t) continue;
    if (f === "traits"){
      const cur = Array.isArray(h.traits) ? h.traits.slice() : (h.traits ? String(h.traits).split(",").map(x => x.trim()).filter(Boolean) : []);
      const add = t.split(",").map(x => x.trim()).filter(x => x && !cur.includes(x));
      patch.traits = cur.concat(add).join(", ");
    } else patch[f] = t;
  }
  return patch;
}
async function talkWriteFigure(id, patch, message, action){
  needWrite();
  const it = charItems().find(c => c.id === id);
  if (!it) throw {message:"Figur nicht gefunden."};
  const cur = await charFile(it), {head, desc, notes} = charParts(cur), {text} = charApply(head, desc, notes, patch);
  const files = changed({[it.path]:text}, {[it.path]:cur});
  if (!files.length) return {nothing:true};
  return commit(files, message, {action});
}
async function talkApply(d){
  const st = talkState(), fig = talkFigure((d && d.figure) || st.figure);
  if (!fig) return talkShow("", {kind:"warn", html:"Bitte eine Figur wählen."});
  const choices = Array.isArray(d && d.choices) ? d.choices : [];
  if (!choices.length) return talkShow(fig.id, {kind:"info", html:"Nichts ausgewählt: es wird nichts übernommen."});
  const head = charParts(await charFile(fig)).head, patch = talkApplyPatch(head, choices);
  if (!Object.keys(patch).length) return talkShow(fig.id, {kind:"info", html:"Keine gültige Erkenntnis angekreuzt: es wird nichts übernommen."});
  let r;
  try { r = await talkWriteFigure(fig.id, patch, `Erkenntnisse aus dem Figurengespräch in „${fig.name || fig.id}“ übernommen`, "character.talk.apply"); }
  catch (e) { return talkShow(fig.id, failMsg(e)); }
  const msg = savedMsg(`Erkenntnisse in „${fig.name || fig.id}“ übernommen.`, r);
  return talkShow(fig.id, {kind:msg.kind, html:msg.html + " Nur die angekreuzten Felder; das Manuskript bleibt unverändert."});
}
async function talkWriteAnecdote(fig, text){
  needWrite();
  const entries = await GW_PORTS.git.listDir("anekdoten", S.readRef).catch(() => []);
  const nums = entries.map(e => { const m = /^anek-(\d+)-/.exec(String(e.name || "")); return m ? Number(m[1]) : 0; });
  const titel = "Fundstück aus dem Gespräch mit " + (fig.name || fig.id);
  const id = "anek-" + String(Math.max(0, ...nums) + 1).padStart(3, "0") + "-" + (tagSlug(titel) || "fundstueck");
  const data = {id, titel, text:String(text).trim(), quelle:"Gespräch mit " + (fig.name || fig.id), erfasst_am:new Date().toISOString().slice(0, 10)};
  const yml = window.jsyaml.dump(data, {lineWidth:-1});
  return commit([{path:"anekdoten/" + id + ".yml", content:yml}], `Anekdote aus dem Figurengespräch mit „${fig.name || fig.id}“ erfasst`, {action:"character.talk.capture"});
}
async function talkCapture(d){
  const st = talkState(), fig = talkFigure((d && d.figure) || st.figure);
  if (!fig) return talkShow("", {kind:"warn", html:"Bitte eine Figur wählen."});
  const decision = String((d && d.decision) || ""), kind = String((d && d.kind) || ""), text = String((d && d.text) || "").trim();
  st.fund = {kind, target:String((d && d.target) || ""), text, decision, source:"Gespräch mit " + (fig.name || fig.id)};
  st.phase = "insights";
  if (decision !== "apply"){
    if (decision === "discard") st.fund = null;
    talkPersist();
    return talkShow(fig.id, {kind:"info", html: decision === "discard" ? "Fundstück verworfen; geschrieben wurde nichts."
      : "Das Fundstück bleibt in der Ausbeute; geschrieben wurde nichts."});
  }
  if (!text) return talkShow(fig.id, {kind:"warn", html:"Bitte den Inhalt des Fundstücks eintragen; geschrieben wurde nichts."});
  try {
    if (kind === "anekdote"){
      const r = await talkWriteAnecdote(fig, text);
      st.fund = null; talkPersist();
      return talkShow(fig.id, savedMsg("Anekdote aus dem Gespräch erfasst.", r));
    }
    if (kind === "eigenschaft"){
      const field = TALK_FIELDS[st.fund.target] ? st.fund.target : "notes";
      const r = await talkWriteFigure(fig.id, {[field]:text}, `Figur „${fig.name || fig.id}“: Fundstück aus dem Figurengespräch übernommen`, "character.talk.capture");
      st.fund = null; talkPersist();
      return talkShow(fig.id, savedMsg(`„${TALK_FIELDS[field]}“ in „${fig.name || fig.id}“ übernommen.`, r));
    }
  } catch (e) { return talkShow(fig.id, failMsg(e)); }
  talkPersist();
  return talkShow(fig.id, {kind:"warn", html:`Ein Fundstück der Art „${esc(TALK_KINDS[kind] || kind)}“ schreibt die Web-App nicht selbst; es bleibt in der Ausbeute und wird im Chat übernommen.`});
}
async function talkEvaluate(d){
  const st = talkState(), fig = talkFigure(st.figure);
  st.eval = !!(d && (d.evaluate === true || d.evaluate === "true"));
  talkPersist();
  if (!fig) return talkShow("", {kind:"warn", html:"Es läuft kein Figurengespräch."});
  const msg = st.eval ? "Werte dieses Gespräch für das Buch aus; schlage Fundstücke vor, schreibe nichts ohne Bestätigung."
    : "Keine Auswertung mehr; nur Rollenspiel.";
  try { await talkSend(fig.id, fig.name, msg, st.until); }
  catch (e) { return talkShow(fig.id, {kind:"warn", html:"Schalter gesetzt, die Nachricht ging nicht hinaus: " + esc((e && e.message) || e)}); }
  return talkShow(fig.id, {kind:"info", html: st.eval ? "Auswertung an: die Figur schlägt Fundstücke vor, geschrieben wird nichts." : "Auswertung aus: nur Rollenspiel."});
}
function talkSessionId(fig, at){
  const d = new Date(at || Date.now()), p = n => String(n).padStart(2, "0");
  const stamp = d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + "-" + p(d.getUTCHours()) + p(d.getUTCMinutes());
  return ("figur-" + (tagSlug((fig && fig.name) || "figur") || "figur") + "-" + stamp).slice(0, 79);
}
function talkCanonical(value){ return JSON.stringify(value, null, 2) + "\n"; }
async function talkSha256(text){
  const c = typeof window !== "undefined" ? window.crypto : null;
  if (!c || !c.subtle) throw {message:"Die Sicherung braucht einen sicheren Kontext (https); hier lässt sich der Prüfwert nicht bilden."};
  const d = await c.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
}
/* Sitzungssicherung wie `scripts/chat_backup.py`: Branch ghostwriter/chat/<session>, `session.json` und der
   Verlauf unter `conversation/`, die Prüfwert-Ablage daneben; übernommen wird im Chat mit „Session übernehmen“. */
async function talkBackup(fig){
  needWrite();
  const st = talkState(), base = S.book && S.book.branch, turns = await talkTranscript(fig.id);
  if (!base) throw {message:"Ein Figurengespräch braucht ein geöffnetes Buch (Repository und Branch)."};
  if (!turns.length) throw {message:"Es gibt noch keinen Gesprächsbeitrag zum Sichern."};
  const session = st.session || talkSessionId(fig, st.at || Date.now()), branch = "ghostwriter/chat/" + session;
  const head = (await GW_PORTS.git.getFile("ghostwriter.yml", base)).commit;
  if (!head) throw {message:"Der Stand des Buch-Branch ließ sich nicht lesen; bitte erneut versuchen."};
  const context = {project:S.owner + "/" + S.repo, figure:fig.name || fig.id, until:st.until || "book"};
  const info = {format_version:1, session, base, source_commit:head, context};
  const conv = {context, coverage:{description:"Figurengespräch aus der Web-App; Beiträge vollständig, Ausbeute ungeprüft.", gaps:[]},
    messages:turns.map((t, i) => ({id:"m" + String(i + 1).padStart(4, "0"), role:t.role, content:t.content}))};
  const convText = talkCanonical(conv), digest = await talkSha256(convText);
  const files = [{path:`conversations/${session}/session.json`, content:talkCanonical(info)},
    {path:`conversations/${session}/conversation/latest.json`, content:convText},
    {path:`conversations/${session}/conversation/${digest}.json`, content:convText}];
  const open = (await GW_PORTS.git.listPRs({state:"open", head:branch})).find(p => p.head && p.head.ref === branch);
  if (!open) await GW_PORTS.git.createBranch(branch, base);
  await GW_PORTS.git.pushFiles(branch, files, `Chat-Sicherung: ${session}${open ? " fortgeschrieben" : ""} (Figurengespräch mit ${fig.name || fig.id})`);
  if (!open) await GW_PORTS.git.createPR({head:branch, base, title:`Chat-Sicherung: ${session}`,
    body:`Sicherung des Figurengesprächs mit „${fig.name || fig.id}“, Wissensstand ${talkUntilText(st.until)}.\n\n`
      + "Gesichert sind die Beiträge und die Ausbeute; übernommen wird im Chat mit „Session übernehmen“. Am Manuskript wurde nichts geändert.\n\n"
      + GW_PORTS.agent});
  st.session = session; st.saved = true; talkPersist();
  return {branch, session, created:!open};
}
async function talkSave(d){
  const st = talkState(), fig = talkFigure((d && d.figure) || st.figure);
  if (!fig) return talkShow("", {kind:"warn", html:"Es läuft kein Figurengespräch."});
  try {
    const r = await talkBackup(fig);
    return talkShow(fig.id, {kind:"ok", html:`<b>Gespräch gesichert.</b> Änderungspaket <a href="https://github.com/${esc(S.owner)}/${esc(S.repo)}/tree/${esc(r.branch)}" target="_blank" rel="noopener">${esc(r.session)}</a>`
      + (r.created ? " ist offen" : " ist fortgeschrieben") + "; übernommen wird im Chat mit „Session übernehmen“."});
  } catch (e) { return talkShow(fig.id, failMsg(e)); }
}
async function talkReadYield(){
  const st = talkState(), fig = talkFigure(st.figure);
  if (!fig) return talkShow("", {kind:"warn", html:"Es läuft kein Figurengespräch."});
  const got = await talkCollect(fig.id, fig.name);
  if (!got) return talkShow(fig.id, {kind:"warn", html:"Im Verlauf steht noch keine Ausbeute als JSON. Die Antwort der Figur muss zuerst da sein."});
  return talkShow(fig.id, {kind:"ok", html:`Ausbeute gelesen: ${plural(got.insights.length, "Vorschlag", "Vorschläge")}` + (got.fund ? " und ein Fundstück" : "") + ". Übernommen wird nur Angekreuztes."});
}
/* ---------- Gesprächsansicht (Widget `gespraechsansicht`) ---------- */
async function talkViewData(){
  const st = talkState(), item = talkFigure(st.figure), head = item ? charParts(await charFile(item)).head : {};
  const until = String(st.until || ""), turns = item ? await talkTranscript(item.id) : [];
  const rows = turns.map(t => ({T_ROLE:t.role === "user" ? "author" : "figure", T_NAME:t.role === "user" ? "Du" : (item ? (item.name || item.id) : "Figur"), T_TEXT:t.content}));
  const at = st.at ? new Date(st.at) : new Date();
  return {
    SLICE:"",
    TA_FIGURE_ID:item ? item.id : "", TA_FIGURE_NAME:item ? (item.name || item.id) : "", TA_PORTRAIT:item ? await talkPortrait(item, head) : "",
    TA_UNTIL:until, TA_UNTIL_TEXT:talkUntilText(until),
    TA_KNOWLEDGE_TEXT:item && until ? await talkKnowledgeText(item, until).catch(() => "") : "",
    TA_DATE_TEXT:"Gespräch vom " + String(at.getDate()).padStart(2, "0") + "." + String(at.getMonth() + 1).padStart(2, "0") + "." + at.getFullYear(),
    TA_SAVED:st.saved ? "1" : "", TA_EMPTY:rows.length ? "" : "1",
    TURNS:rows, INSIGHTS:talkInsightRows(st.insights, head),
    FIGURES:charItems().map(c => ({F_ID:c.id, F_NAME:c.name || c.id})), PLACES:talkPlaces()
  };
}
async function talkView(){
  if (!S.book){ S.msg = {kind:"info", html:esc("Ein Figurengespräch gehört zu einem Buch. Öffne zuerst ein Buch.")}; return show("library"); }
  crumbs(); busy("Gesprächsansicht wird geladen …");
  try { return widget("gespraechsansicht", await talkViewData()); }
  catch (e) { S.msg = {kind:"err", html:"<b>Die Gesprächsansicht ließ sich nicht laden.</b> " + esc(errText(e))}; return show("characters"); }
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {talk:talkView});
/* Die Karte schickt ein Fundstück der Art „anekdote“ als `anecdote.capture`. Mit Text aus dem Gespräch übernimmt
   das die Steuerkarte; ohne Text bleibt es beim Erfassen in der Anekdotenansicht. */
const talkAnecdotePrev = GW_PORTS.actions && GW_PORTS.actions["anecdote.capture"];
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "character.talk.start": d => talkStart(d || {}),
  "character.talk.end": () => talkEnd(),
  "character.talk.until": d => talkUntil(d || {}),
  "character.talk.switch": d => talkSwitch(d || {}),
  "character.talk.apply": d => talkApply(d || {}),
  "character.talk.capture": d => talkCapture(d || {}),
  "character.talk.evaluate": d => talkEvaluate(d || {}),
  "character.talk.save": d => talkSave(d || {}),
  "anecdote.capture": d => (d && String(d.text || "").trim())
    ? talkCapture(Object.assign({}, d, {kind:"anekdote"}))
    : (talkAnecdotePrev ? talkAnecdotePrev(d) : talkShow("", {kind:"info", html:"Anekdoten erfasst du in der Anekdotenansicht."}))
});
if (typeof document !== "undefined" && typeof document.addEventListener === "function")
  document.addEventListener("click", ev => {
    const b = ev.target && ev.target.closest ? ev.target.closest("[data-talk]") : null;
    if (!b) return;
    ev.preventDefault();
    const st = talkState(), fig = talkFigure(st.figure), kind = b.dataset.talk;
    if (kind === "view") return show("talk");
    if (kind === "new"){ talkClear(); return talkShow(fig ? fig.id : "", {kind:"info", html:"Neues Gespräch vorbereitet: Figur und Stelle wählen."}); }
    if (kind === "yield") return talkReadYield();
  });
