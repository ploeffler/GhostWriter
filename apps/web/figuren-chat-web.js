/* Figurengespräch auf der Figuren-Detailseite (#1286): eigener Chatbereich wie beim Abschnitt,
   aber mit Figur und Rolle als Kontext. Seit #1327 hat jede Figur eine eigene OpenHands-Konversation;
   die Bibliotheks-Sandbox bleibt gemeinsam, der Buchchat bleibt unberührt. */
function figureChatPrompt(name, text, context){
  const who = String(name || "").trim(), msg = String(text || "").trim();
  const base = `Figurengespräch ${who}\n\nAntworte in der Rolle von ${who}. Bleib bei Profil und Buchstand; erfinde nichts, was nicht belegt ist.`;
  return base + (context ? "\n\n" + String(context).trim() : "") + "\n\nFrage:\n" + msg;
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
  try { return await run(); }
  catch (e){
    if (!budget.left || !(aiLaufTransient(e) || ohFigureCloneFailure(e))) throw ohFigureFinalError(e, prompt, false);
    budget.left--;
    await aiLaufPause(AI_LAUF_WAIT);
    const landed = await ohFigureLanded(id, name).catch(() => "");
    if (landed) return landed;
    try { return await run(); }
    catch (e2){ throw ohFigureFinalError(e2, prompt, true); }
  }
}
/* Angekommen? Eine wartende Start-Task dieser Figur auflösen, statt eine zweite Konversation zu starten (#1387, #1390). */
async function ohFigureLanded(id, name){
  const key = ohFigureKey(id), book = ohConsentBook(), p = ohPendingGet(key, book);
  if (!p || !p.task) return "";
  const run = await ohPendingResolve(key, book).catch(() => null);
  if (!run || !run.id) return "";
  ohFigureSet(id, {conversation_id:run.id, sandbox_id:run.sandbox || "", at:Date.now(), profile:ohProfileGet(book), name:String(name || "Figur")});
  return run.id;
}
async function ohStartFigureLocked(id, name, text, context){
  const msg = String(text || "").trim();
  if (!msg) throw {message:"Bitte eine Frage an die Figur eintragen."};
  if (!S.book) throw {message:"Ein Figurengespräch braucht ein geöffnetes Buch (Repository und Branch)."};
  if (typeof ohConsentLoad === "function") await ohConsentLoad();
  if (!ohConsentOk()) throw {message:"Ohne Zustimmung startet nichts: Buchinhalte und der Auftrag gehen an OpenHands Cloud."};
  const key = ohFigureKey(id), book = ohConsentBook(), rec = ohFigureGet(id);
  let prompt = figureChatPrompt(name, msg, rec ? "" : context);
  if (rec && rec.conversation_id){
    let item = null;
    try { item = await ohSessionRecord(rec.conversation_id); } catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    if (item){
      if (ohRunning(item.execution_status)) throw {message:"Diese Figur antwortet noch. Bitte warten oder „Neuer Chat“ wählen.", running:true};
      await ohSend(rec.conversation_id, prompt, item);
      ohFigureSet(id, Object.assign({}, rec, {at:Date.now(), profile:rec.profile || ""}));
      return rec.conversation_id;
    }
    ohFigureDel(id);
  }
  prompt = figureChatPrompt(name, msg, context);
  let anchor = await ohAnchorResolve();
  if (!anchor){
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
  const body = {title:"Figur: " + String(name || "Figur"), initial_message:{content:[{type:"text", text:prompt}]},
    selected_repository:S.owner + "/" + S.repo, llm_model:ai.llm_model,
    source_conversation_id:anchor.conversation_id, sandbox_workspace:"new"};
  if (S.book.branch) body.selected_branch = S.book.branch;
  const started = await ohFetch("/api/v1/app-conversations", {method:"POST", body:JSON.stringify(body)});
  const run = await ohWaitStart(started, {key, book, kind:"figure", sandbox_id:anchor.sandbox_id});
  if (!run.id) throw {message:"Die Figuren-Konversation startet noch. Bitte erneut prüfen; es wird kein zweiter Start gesendet.", pending:true, task:run.task, sandbox_id:run.sandbox};
  ohFigureSet(id, {conversation_id:run.id, sandbox_id:run.sandbox || anchor.sandbox_id || "", at:Date.now(), profile:ai.llm_model, name:String(name || "Figur")});
  return run.id;
}
function figureChatVisible(m){
  if (!m || m.kind !== "message" || m.from !== "du") return m;
  const s = String(m.text || ""), marker = "\n\nFrage:\n";
  if (s.startsWith("Figurengespräch ") && s.includes(marker)) return Object.assign({}, m, {text:s.slice(s.lastIndexOf(marker) + marker.length)});
  if (s.startsWith("Figurengespräch ") && /Antworte in der Rolle/.test(s)){ const i = s.lastIndexOf("\n\n"); return i >= 0 ? Object.assign({}, m, {text:s.slice(i + 2)}) : null; }
  return m;
}
function figureChatInitials(name){
  return String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
}
function figureChatMarkdown(text){
  const t = String(text || "");
  if (typeof mdDoc === "function") return mdDoc(t);
  return esc(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*([^*\n]+)\*/g, "<i>$1</i>");
}
function figureChatLamp(st){
  if (typeof ohKey === "function" && !ohKey()) return {state:"none", text:"nicht verbunden"};
  if (typeof ohConsentOk === "function" && !ohConsentOk()) return {state:"none", text:"Zustimmung der Bibliothek fehlt"};
  if (st && st.state === "err") return {state:"err", text:st.text || "Fehler"};
  if (st && ohRunning(st.text)) return {state:"busy", text:"startet"};
  if (typeof ohQuotaBlocked === "function" && ohQuotaBlocked()) return {state:"err", text:"Kontingent erschöpft"};
  return {state:"ok", text:"bereit"};
}
function figureChatPanel(root){
  const box = root && root.querySelector && root.querySelector("#gw-figur");
  if (!box || box.querySelector("[data-figchat]")) return;
  const name = ((box.querySelector("#f-name") || {}).value || "").trim() || box.dataset.id || "Figur";
  const id = String((box.dataset && box.dataset.id) || name).trim() || name;
  const context = figureChatContext(box, name);
  const role = ((box.querySelector("#f-role") || {}).value || "").trim() || box.dataset.role || "";
  const roleText = typeof ROLE_DE !== "undefined" ? (ROLE_DE[role] || role) : role;
  const img = box.querySelector("figure img"), portrait = (img && img.src) || "";
  const lamp0 = figureChatLamp(null);
  const panel = document.createElement("section"); panel.className = "gw-wchat"; panel.setAttribute("aria-label", "Figurengespräch"); panel.dataset.figchat = "1";
  panel.innerHTML = `<details open><summary><b>Figurengespräch</b></summary>`
    + `<div class="gw-figchat-head"><span class="gw-figchat-ava">${portrait ? `<img src="${esc(portrait)}" alt="${esc(name)}">` : `<span aria-hidden="true">${esc(figureChatInitials(name))}</span>`}</span>`
    + `<div class="gw-figchat-meta"><b>${esc(name)}</b>${roleText ? `<span>${esc(roleText)}</span>` : ""}</div>`
    + `<span class="gw-figchat-state">${esc(lamp0.text)}</span><span class="gw-figchat-lamp" data-state="${lamp0.state}" role="status" aria-label="${esc(lamp0.text)}" title="${esc(lamp0.text)}"></span></div>`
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
  let busy = false, loaded = false, loading = false, last = {state:"none", text:"keine Sitzung", messages:[], error:"", cost:"", tokens:null, profile:"", ui_url:""};
  const say = t => { if (msg) msg.textContent = t; };
  const sync = () => { send.disabled = !loaded || busy || !ohKey() || !ohConsentOk() || ohQuotaBlocksStart() || !ta.value.trim(); };
  const render = st => {
    loaded = true;
    last = st;
    const msgs = (st.messages || []).map(figureChatVisible).filter(m => m && String(m.text || "").trim());
    log.innerHTML = msgs.length ? msgs.map(m => m.kind === "message"
      ? `<div class="gw-wchat-m ${m.from === "du" ? "me" : "agent"}"><b>${esc(m.from)}</b><div>${m.from === "du" ? esc(m.text) : figureChatMarkdown(m.text)}</div></div>`
      : `<div class="gw-wchat-a dim">${esc(m.text)}</div>`).join("") : `<p class="dim">Noch kein Verlauf.</p>`;
    log.scrollTop = log.scrollHeight;
    const lampState = figureChatLamp(st);
    if (lamp){ lamp.dataset.state = lampState.state; lamp.title = lampState.text; lamp.setAttribute("aria-label", lampState.text); }
    if (state) state.textContent = lampState.text;
    hint.textContent = !ohKey() ? "Kein OpenHands-Schlüssel. Einstellungen › KI." : !ohConsentOk() ? (typeof ohConsentWhy === "function" ? ohConsentWhy() : "Zustimmung der Bibliothek fehlt. Einstellungen › KI.") : ohQuotaBlocked() ? (ohQuotaBlocksStart() ? "Sandbox-Kontingent erschöpft: neue Sandbox gesperrt; bitte später oder die Warteschlange nutzen." : "Sandbox-Kontingent erschöpft; die bestehende Sandbox wird weiter genutzt oder beim Start geprüft.") : "";
    cost.textContent = "Kosten: " + (last.cost || "noch keine Sitzung") + " · Guthaben: " + ohCreditText(OH_CREDITS) + " · Profil: " + (last.profile || "Default");
    if (!hint.textContent) hint.textContent = st.state === "err" ? ((st.text || "Nicht erreichbar.") + (st.error ? " · " + st.error : "") + " Bitte die Warteschlange nutzen.")
      : st.state === "none" ? "Noch keine Sitzung für diese Figur. Die erste Nachricht startet sie."
      : ohRunning(st.text) ? "Läuft …" : "Bereit.";
    sync();
  };
  const load = async () => {
    if (loading) return; loading = true;
    hint.textContent = "Verlauf wird geladen …";
    try { const [st] = await Promise.all([ohStatusFigure(id), typeof ohConsentLoad === "function" ? ohConsentLoad() : null]); render(st); }
    catch (e) { hint.textContent = (e && e.message) || "Verlauf nicht erreichbar. Bitte die Warteschlange nutzen."; }
    loading = false;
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
    const text = ta.value.trim(); if (!text) return;
    busy = true; sync(); say("Wird gesendet …"); showRecover(false);
    try { await ohStartFigure(id, name, text, context); ta.value = ""; say("Gesendet. Die Antwort läuft …"); await wait(); }
    catch (e) { say((e && e.message) || "Senden fehlgeschlagen."); showRecover(!!(e && e.retryExhausted)); }
    busy = false; sync();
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
  sync();
  const det = panel.querySelector("details");
  det.addEventListener("toggle", () => { if (det.open && !loaded) load(); });
  if (det.open) load();
}
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); if (name === "figur-bearbeiten") figureChatPanel(root); }; }
