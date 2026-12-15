/* Figurengespräch auf der Figuren-Detailseite (#1286): eigener Chatbereich wie beim Abschnitt,
   aber mit Figur und Rolle als Kontext. Das Gespräch läuft in der OpenHands-Sitzung des Buchs. */
function figureChatPrompt(name, text){
  const who = String(name || "").trim(), msg = String(text || "").trim();
  return `Figurengespräch ${who}\n\nAntworte in der Rolle von ${who}. Bleib bei Profil und Buchstand; erfinde nichts, was nicht belegt ist.\n\n${msg}`;
}
function figureChatPanel(root){
  const box = root && root.querySelector && root.querySelector("#gw-figur");
  if (!box || box.querySelector("[data-figchat]")) return;
  const name = ((box.querySelector("#f-name") || {}).value || "").trim() || box.dataset.id || "Figur";
  const panel = document.createElement("section"); panel.className = "gw-wchat"; panel.setAttribute("aria-label", "Figurengespräch"); panel.dataset.figchat = "1";
  panel.innerHTML = `<details open><summary><b>Figurengespräch</b> <span class="dim">OpenHands</span></summary>`
    + `<p class="dim gw-wchat-ctx">Figur: ${esc(name)}</p>`
    + `<div class="gw-wchat-hint" role="status"></div>`
    + `<div class="gw-wchat-log" role="log" aria-live="polite"><p class="dim">Verlauf wird geladen …</p></div>`
    + `<p class="dim gw-wchat-cost"></p>`
    + `<label class="gw-wchat-in"><span class="sr-only">Nachricht an die Figur</span><textarea rows="3" placeholder="Frage an ${esc(name)} …"></textarea></label>`
    + `<div class="gw-wchat-actions"><button type="button" class="btn pri" data-figchat="send">Senden</button> <button type="button" class="btn" data-figchat="refresh">Verlauf neu laden</button> <button type="button" class="link" data-figchat="settings">Einstellungen</button></div>`
    + `<p class="dim gw-wchat-msg" role="status" aria-live="polite"></p></details>`;
  const head = box.querySelector(":scope > div");
  box.insertBefore(panel, head && head.nextSibling);
  const hint = panel.querySelector(".gw-wchat-hint"), log = panel.querySelector(".gw-wchat-log"), cost = panel.querySelector(".gw-wchat-cost"),
    ta = panel.querySelector("textarea"), send = panel.querySelector('[data-figchat="send"]'), msg = panel.querySelector(".gw-wchat-msg");
  let busy = false, loaded = false, loading = false;
  const say = t => { if (msg) msg.textContent = t; };
  const sync = () => { send.disabled = !loaded || busy || !ohKey() || !ohConsentOk() || ohQuotaBlocksStart() || !ta.value.trim(); };
  const render = st => {
    loaded = true;
    Object.assign(OH_LAST, {text:st.text, messages:st.messages || [], ui_url:st.ui_url || "", error:st.error || "", cost:st.cost || "", tokens:st.tokens, profile:st.profile || "", state:st.state});
    const msgs = st.messages || [];
    log.innerHTML = msgs.length ? msgs.map(m => m.kind === "message"
      ? `<div class="gw-wchat-m ${m.from === "du" ? "me" : "agent"}"><b>${esc(m.from)}</b><div>${esc(m.text)}</div></div>`
      : `<div class="gw-wchat-a dim">${esc(m.text)}</div>`).join("") : `<p class="dim">Noch kein Verlauf.</p>`;
    log.scrollTop = log.scrollHeight;
    hint.textContent = !ohKey() ? "Kein OpenHands-Schlüssel. Einstellungen › KI." : !ohConsentOk() ? "Zustimmung für dieses Buch fehlt. Einstellungen › KI." : ohQuotaBlocked() ? (ohQuotaBlocksStart() ? "Sandbox-Kontingent erschöpft: neue Sandbox gesperrt; bitte später oder die Warteschlange nutzen." : "Sandbox-Kontingent erschöpft; die bestehende Sandbox wird weiter genutzt oder beim Start geprüft.") : "";
    cost.textContent = "Kosten: " + (OH_LAST.cost || "noch keine Sitzung") + " · Guthaben: " + ohCreditText(OH_CREDITS) + " · Profil: " + (OH_LAST.profile || "Default");
    if (!hint.textContent) hint.textContent = st.state === "err" ? ((st.text || "Nicht erreichbar.") + (st.error ? " · " + st.error : "") + " Bitte die Warteschlange nutzen.")
      : st.state === "none" ? "Noch keine Sitzung für dieses Buch. Die erste Nachricht startet sie."
      : ohRunning(st.text) ? "Läuft …" : "Bereit.";
    sync();
  };
  const load = async () => {
    if (loading) return; loading = true;
    hint.textContent = "Verlauf wird geladen …";
    try { render(await ohStatus()); }
    catch (e) { hint.textContent = (e && e.message) || "Verlauf nicht erreichbar. Bitte die Warteschlange nutzen."; }
    loading = false;
  };
  const wait = async () => {
    for (let i = 0; i < 40; i++){
      await new Promise(done => setTimeout(done, 3000));
      if (!panel.isConnected) break;
      let st; try { st = await ohStatus(); } catch (e) { say((e && e.message) || "Antwort nicht erreichbar."); break; }
      render(st);
      if (st.state === "err" || !ohRunning(st.text)) break;
    }
  };
  const start = async () => {
    const text = ta.value.trim(); if (!text) return;
    busy = true; sync(); say("Wird gesendet …");
    try { await ohStart(figureChatPrompt(name, text)); ta.value = ""; say("Gesendet. Die Antwort läuft …"); await wait(); }
    catch (e) { say((e && e.message) || "Senden fehlgeschlagen."); }
    busy = false; sync();
  };
  panel.addEventListener("click", ev => {
    const b = ev.target.closest && ev.target.closest("[data-figchat]"); if (!b) return;
    if (b.dataset.figchat === "send") return start();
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
