/* ---------- Einstellungen: Gruppen als Akkordeon (#1057, #662, #1112, #1298) ----------
   Sieben Gruppen nach Zweck (Konto und Repository, Aktualisieren, Darstellung und Antworten, KI, Dieses Gerät, Für Fachleute, Fehlermeldungen), jede mit Kurzstatus-Zeile und Statuspunkt.
   Eine Gruppe erscheint erst, wenn ihre Funktion umgesetzt ist (kein toter Knopf).
   Schlüssel und Token werden nie mit Wert angezeigt. Messwerte des Geräts werden nur hier angezeigt und nicht übertragen. */
const SET = {back:null};
let DEVICE_COARSE = "", LAST_HDR = {};
/* ---------- KI (#1112, Q199; #1125, Q211): Modell auf diesem Gerät, lokaler Server, Anbieter, Schlüssel im Browser ----------
   Schlüssel liegen nur in diesem Browser (localStorage, wie der GitHub-Token), werden nie angezeigt und nie protokolliert.
   Verbindung und Modell: mit offenem Buch ein Commit in ghostwriter.yml, ohne Buch ein Commit in ai.yml auf dem Standard-Branch
   (Standard der Bibliothek). Rangfolge Buch vor Bibliothek vor Programm (scripts/ai_services.py). Gespeichert wird erst nach
   Freigabefrage, mit derselben Rechteprüfung wie bei den Projekteinstellungen. */
const KI_KEYS_KEY = "gw.ki.keys", KI_SRV_KEY = "gw.ki.server";
const KI_PROVIDERS = {
  anthropic: {name:"Anthropic (Claude)", url:"https://api.anthropic.com/v1/models",
    headers:k => ({"x-api-key":k, "anthropic-version":"2023-06-01", "anthropic-dangerous-direct-browser-access":"true"})},
  openai: {name:"OpenAI", url:"https://api.openai.com/v1/models", headers:k => ({"Authorization":"Bearer " + k})},
  google: {name:"Google (Gemini)", url:"https://generativelanguage.googleapis.com/v1beta/models", headers:k => ({"x-goog-api-key":k})}
};
/* Agenten-Anbieter ohne eigenen Modell-Endpunkt: Schlüssel und Sandbox stehen im OpenHands-Abschnitt. */
const KI_AGENT_PROVIDERS = {openhands: {name:"OpenHands"}};
/* Verbindungen als Liste (#1322a, #1709 A2): vier feste Arten einmal (openhands, anthropic, google, openai),
   dazu OpenAI-kompatible beliebig oft (auch der eingebaute eigene Server `local`). Je Verbindung Modell,
   KEY_NAME und Position; Position 1 wird zuerst versucht. Die Verbindung gilt für die Bibliothek; Serie und
   Buch dürfen nur Modell und KEY_NAME überschreiben, nie die Verbindung. */
const KI_ACCESS_TYPES = [
  {id:"openhands", type:"openhands", name:"OpenHands", model:"deepseek-v4.1-flash", key_name:"OPENHANDS_API_KEY", base_url:"https://app.all-hands.dev", once:true},
  {id:"anthropic", type:"anthropic", name:"Anthropic", model:"claude-sonnet-5-5", key_name:"ANTHROPIC_API_KEY", once:true},
  {id:"google", type:"google", name:"Google", model:"gemini-3.8-flash", key_name:"GEMINI_API_KEY", once:true,
    hint:(typeof GW_GOOGLE_HINWEIS === "string" ? GW_GOOGLE_HINWEIS : "Der Schlüssel bleibt in diesem Browser.")},
  {id:"openai", type:"openai", name:"OpenAI", model:"gpt-6.1-sol", key_name:"OPENAI_API_KEY", once:true},
  {id:"local", type:"openai_compatible", name:"Eigener Server (OpenAI-kompatibel)", model:"", key_name:"LOCAL_API_KEY", base_url:"http://127.0.0.1:3000/api", once:false}
];
/* Alter Name der Vorgaben; die Zeilen selbst kommen aus kiAccessRows() (#1709). */
const KI_ACCESS_DEFS = KI_ACCESS_TYPES;
function kiProviderName(id){ return (KI_PROVIDERS[id] || KI_AGENT_PROVIDERS[id] || {}).name || id; }
/* Open WebUI bedient die OpenAI-Schnittstelle unter /api (#1378); LM Studio und Ollama brauchen keinen Zusatz. */
const KI_SRV_DEFAULT = "http://127.0.0.1:3000/api";
const KI_WEB_HINT = "Die Antwort ist eine Webseite statt Daten. Bei Open WebUI gehört /api an die Adresse, z. B. " + KI_SRV_DEFAULT + ".";
function kiKeys(){ try { const o = JSON.parse(store.get(KI_KEYS_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
/* Ein Schlüsselname je Dienst (#1868): der KEY_NAME der eingetragenen Verbindung gilt, sonst der feste Name
   des Dienstes. Alte Kurznamen (`anthropic`, `openai`, `google`) bleiben lesbar. */
function kiKeyNameFor(provider){
  const id = String(provider || "").trim();
  if (!id) return "";
  const kanonisch = typeof gwKiKeyName === "function" ? gwKiKeyName(id) : "";
  if (kanonisch && kanonisch === id) return id;
  let row = null;
  try { row = (typeof kiAccessList === "function" ? kiAccessList() : []).find(r => r && (r.id === id || r.type === id)); } catch (e) { row = null; }
  const def = KI_ACCESS_DEFS.find(d => d.id === id);
  return String((row && row.key_name) || (def && def.key_name) || kanonisch || id);
}
/* Vorgabemodell aus der Verbindung (#1868): dieselbe Liste, die das Verbindungsregister nennt. */
function kiDefaultModel(provider){
  const id = String(provider || "").trim();
  let row = null;
  try { row = (typeof kiAccessList === "function" ? kiAccessList() : []).find(r => r && r.id === id); } catch (e) { row = null; }
  const def = KI_ACCESS_DEFS.find(d => d.id === id);
  return String((row && row.model) || (def && def.model) || "");
}
function kiKeyValue(name){ if ((name === "OPENHANDS_API_KEY" || name === "openhands") && typeof ohKey === "function") return ohKey(); const target = kiKeyNameFor(name); if (typeof gwKiKeyFor === "function") return gwKiKeyFor(target); if (typeof gwKiKey === "function") return gwKiKey(target || name); const v = kiKeys()[target || name]; return typeof v === "string" ? v : ""; }
function kiKeySet(id){ return kiKeyValue(id).length > 0; }
function kiKeyWrite(id, value){ if ((id === "OPENHANDS_API_KEY" || id === "openhands") && typeof ohKeyWrite === "function") return ohKeyWrite(value); const target = kiKeyNameFor(id); if (typeof gwKiKeyForWrite === "function") return gwKiKeyForWrite(target, value); if (typeof gwKiKeyWrite === "function") return gwKiKeyWrite(target || id, value); const k = kiKeys(); const n = target || id; if (value) k[n] = value; else delete k[n]; store.set(KI_KEYS_KEY, JSON.stringify(k)); }
function kiLocalKey(){ return kiKeyValue("LOCAL_API_KEY"); }
function kiServer(){ try { const o = JSON.parse(store.get(KI_SRV_KEY) || "null") || {}; return {url:o.url || KI_SRV_DEFAULT, model:o.model || "", key:kiLocalKey()}; } catch (e) { return {url:KI_SRV_DEFAULT, model:"", key:kiLocalKey()}; } }
function kiOpenAiBase(url){ const u = String(url || "").trim().replace(/\/+$/, ""); return u.replace(/\/v1$/i, ""); }
function kiLibAi(){ return (SET.aiLib || {}); }
/* Rangfolge: Buch (ghostwriter.yml) vor Serie (series/<id>/series.yml) vor Repository (ai.yml) vor Programm.
   `origin` sagt, woher die Angabe kommt; die ausführliche Auflösung steht in kiResolveRole() (#1162). */
function kiProvider(){
  const r = kiResolveRole("default");
  return {provider:r.provider, model:r.model, origin:r.providerOrigin !== "none" ? r.providerOrigin : r.modelOrigin,
    providerOrigin:r.providerOrigin, modelOrigin:r.modelOrigin};
}
/* Kopfzeile, Statuszeile und Auswahl aus einer Quelle (#1815): die Auflösung Buch → Serie → Bibliothek,
   ohne Wahl die erste eingeschaltete Verbindung (kiWhoCurrent). */
function kiAktivProvider(){
  const p = kiProvider();
  if (p.provider) return p;
  const who = typeof kiWhoCurrent === "function" ? kiWhoCurrent() : "";
  return who ? {provider:who, model:"", origin:"library", providerOrigin:"library", modelOrigin:"none"} : p;
}
function kiOriginText(o){ return o === "book" ? "aus Buch" : o === "series" ? "aus Serie" : o === "library" ? "aus Bibliothek" : o === "program" ? "aus Programm" : "keine Angabe"; }
function kiLibServer(){ const s = kiLibAi().local_server || {}; return {url:String(s.url || ""), model:String(s.model || "")}; }
/* ---------- App-KI-Gateway und „Gleich jetzt“ (#1159, Q247) ----------
   Quellen in fester Reihenfolge: lokaler Proxy/Server, Schlüssel im Browser, geladenes WebGPU-Modell.
   Kurze Aufträge laufen direkt in der App, mit 60 s Zeitlimit und Abbruch über AbortController.
   Das Ergebnis ist ein Vorschlag; übernommen wird erst nach Klick, gespeichert erst mit „Speichern“. */
const KI_SHORT_TIMEOUT = 60000, KI_SHORT_MAX = 12000;
const KI_SHORT_TASKS = {
  lektorat: {label:"Lektorat", max:2000, sys:"Du bist ein sorgfältiger Lektor. Verbessere Rechtschreibung, Grammatik und Ausdruck des Textes. Erhalte Inhalt, Handlung, Ton und Erzählstimme. Erfinde nichts dazu. Antworte nur mit dem überarbeiteten Text."},
  zusammenfassung: {label:"Zusammenfassung", max:600, sys:"Fasse den Text in wenigen Sätzen zusammen. Erfinde nichts dazu. Antworte nur mit der Zusammenfassung."}
};
/* Vorgabemodell je Dienst aus der Verbindungsliste (#1868): Liste und Aufruf nennen dasselbe Modell.
   OpenHands bleibt außen vor; dort gilt das Modell der Verbindung. */
const KI_DEFAULT_MODELS = Object.fromEntries(KI_ACCESS_TYPES.filter(d => d.model && d.id !== "openhands").map(d => [d.id, d.model]));
/* Eigene Server kommen seit #1815 nur noch aus den eingeschalteten Verbindungen der Bibliothek; der Gerätewert
   `gw.ki.server` ist Altbestand und wird einmal zur Übernahme angeboten (kiServerAltCard). Vorgabe allein gilt nicht. */
function kiProxy(){
  let rows = [];
  try { rows = typeof kiAccessList === "function" ? kiAccessList() : []; } catch (e) { rows = []; }
  const hit = rows.filter(r => r && r.enabled && String(r.type) === "openai_compatible" && /^https?:\/\//i.test(String(r.base_url || "")))
    .sort((a, b) => (Number(a.position || a.platz) || 999) - (Number(b.position || b.platz) || 999))[0];
  if (!hit) return null;
  return {url:kiOpenAiBase(hit.base_url), model:String(hit.model || ""), name:String(hit.name || ""),
    key:String(hit.key_name ? kiKeyValue(hit.key_name) : kiLocalKey())};
}
function kiQuelle(){
  const proxy = kiProxy();
  if (proxy) return {kind:"proxy", label:proxy.name || "OpenAI-kompatible Schnittstelle", url:proxy.url, model:proxy.model, key:proxy.key, quality:"nicht angegeben", ready:true};
  const p = kiProvider();
  if (p.provider === "openhands" && kiKeySet("OPENHANDS_API_KEY")) return {kind:"key", label:"OpenHands", provider:"openhands", keyName:"OPENHANDS_API_KEY", model:p.model, quality:"nicht angegeben", ready:true};
  /* Ein Schlüssel zählt unter dem KEY_NAME der Verbindung; alte Kurznamen bleiben lesbar (#1868). */
  const provider = KI_PROVIDERS[p.provider] ? p.provider : Object.keys(KI_PROVIDERS).find(id => kiKeySet(id));
  if (provider && kiKeySet(provider)) return {kind:"key", label:KI_PROVIDERS[provider].name, provider, keyName:kiKeyNameFor(provider), model:p.provider === provider ? p.model : "", quality:"nicht angegeben", ready:true};
  if (typeof MDL !== "undefined" && MDL.pipe && MDL.loaded){
    const m = MDL.pipe.m, name = m && m.name ? (m.name.de || m.name) : MDL.loaded;
    const quality = m && m.tier ? ({stark:"stark", standard:"Standard", notbehelf:"Notbehelf", mini:"Mini", probe:"Probemodell"}[m.tier] || m.tier) : "unbekannt";
    return {kind:"webgpu", label:"Modell auf diesem Gerät", model:name, quality, ready:true};
  }
  return {kind:"none", label:"Keine KI-Quelle", ready:false,
    why:"Keine KI-Quelle: Richte in den Einstellungen einen lokalen Server oder einen Schlüssel ein, oder lade ein Modell im Browser."};
}
function kiShortReady(art, scope){
  if (!KI_SHORT_TASKS[art]) return false;
  const q = kiQuelle();
  if (q.kind === "none") return false;
  if (!scope || scope === "book") return false;
  if (art === "lektorat" && !allSecs().some(v => v.s.id === scope)) return false;
  return true;
}
function kiShortWhy(art, scope){
  if (!KI_SHORT_TASKS[art]) return "Diesen Auftrag gibt es hier nicht.";
  const q = kiQuelle();
  if (q.kind === "none") return q.why;
  if (!scope || scope === "book") return "Ganze-Buch-Läufe folgen in #1160; nutze für das ganze Buch die Warteschlange.";
  if (art === "lektorat" && !allSecs().some(v => v.s.id === scope)) return "Lektorat gibt es je Abschnitt, nicht für ein Kapitel.";
  return "";
}
function kiScopeTarget(scope){
  const ci = chapters().findIndex(c => c.id === scope);
  if (ci >= 0){ const c = chapters()[ci]; return {kind:"chapter", id:c.id, label:`Kapitel ${ci + 1}`, chapter:c}; }
  const x = allSecs().find(v => v.s.id === scope); if (!x) return null;
  const cix = chapters().indexOf(x.c), six = (x.c.sections || []).indexOf(x.s);
  return {kind:"section", id:x.s.id, label:`Abschnitt ${cix + 1}.${six + 1}`, section:x.s, chapter:x.c};
}
async function kiScopeText(scope, art){
  const t = kiScopeTarget(scope); if (!t) throw {message:"Bereich nicht gefunden."};
  if (t.kind === "chapter"){
    const parts = [];
    for (const s of (t.chapter.sections || [])){
      const f = await getFile(s.path, S.readRef), ms = msOf(f.text);
      if (ms.trim()) parts.push(`## ${t.chapter.sections.indexOf(s) + 1}. ${s.title}\n\n${ms}`);
    }
    const rf = await getFile(t.chapter.path + "/README.md", S.readRef).catch(() => null);
    return {text:parts.join("\n\n"), old:rf ? part(rf.text, "Kurzbeschreibung") : "", target:t, label:t.label};
  }
  const f = await getFile(t.section.path, S.readRef, true), ms = msOf(f.text);
  return {text:ms, old:art === "zusammenfassung" ? part(f.text, "Kurzbeschreibung") : ms, target:t, label:t.label};
}
async function kiFetchJson(url, opts, signal){
  let r;
  try { r = await fetch(url, Object.assign({}, opts, {signal, cache:"no-store"})); }
  catch (e) {
    if (signal && signal.aborted) throw {canceled:true, message:"Abgebrochen – nichts übernommen."};
    throw {message:"Keine Verbindung: Netzwerk oder Freigabe (CORS) verhindert den Aufruf."};
  }
  if (r.status === 401 || r.status === 403) throw {message:"Die KI-Verbindung hat die Anfrage abgelehnt (HTTP " + r.status + ").", status:r.status};
  if (r.status === 429) throw {message:"Die KI-Quelle meldet ein Limit (HTTP 429). Bitte später erneut versuchen.", status:429};
  if (!r.ok) throw {message:"Die KI-Quelle antwortet mit HTTP " + r.status + ".", status:r.status};
  try { return await r.json(); } catch (e) { throw {message:"Die KI-Quelle hat keine gültige Antwort geliefert."}; }
}
async function kiKurz(art, text, opts){
  const task = KI_SHORT_TASKS[art]; if (!task) throw {message:"Unbekannter KI-Auftrag."};
  const q = (opts && opts.source) || kiQuelle();
  if (q.kind === "none") throw {message:q.why || "Keine KI-Quelle."};
  const body = String(text || "").slice(0, KI_SHORT_MAX), ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); try { if (typeof MDL !== "undefined" && MDL.abort) MDL.abort.interrupt(); } catch (e) {} }, KI_SHORT_TIMEOUT);
  const stop = () => { ctl.abort(); try { if (typeof MDL !== "undefined" && MDL.abort) MDL.abort.interrupt(); } catch (e) {} };
  if (opts && opts.signal) opts.signal.addEventListener("abort", stop);
  try {
    let out = "";
    if (q.kind === "proxy"){
      const h = {"Content-Type":"application/json"}; if (q.key) h.Authorization = "Bearer " + q.key;
      const j = await kiFetchJson(q.url + "/v1/chat/completions", {method:"POST", headers:h,
        body:JSON.stringify({model:q.model || "local", messages:[{role:"system", content:task.sys}, {role:"user", content:body}], max_tokens:task.max, temperature:0})}, ctl.signal);
      out = (j && j.choices && j.choices[0] && (j.choices[0].message && j.choices[0].message.content || j.choices[0].text)) || "";
    } else if (q.kind === "key"){
      const key = kiKeyValue(q.keyName || q.provider), model = q.model || kiDefaultModel(q.provider) || KI_DEFAULT_MODELS[q.provider] || "";
      if (!key) throw {message:"Kein Schlüssel für " + q.label + " gespeichert."};
      if (!model) throw {message:"Für " + q.label + " ist kein Modell eingetragen."};
      if (q.provider === "anthropic"){
        const j = await kiFetchJson("https://api.anthropic.com/v1/messages", {method:"POST", headers:{"content-type":"application/json", "x-api-key":key, "anthropic-version":"2023-06-01", "anthropic-dangerous-direct-browser-access":"true"},
          body:JSON.stringify({model, max_tokens:task.max, system:task.sys, messages:[{role:"user", content:body}]})}, ctl.signal);
        out = (j && Array.isArray(j.content) ? j.content.map(x => x && x.text || "").join("") : "") || "";
      } else if (q.provider === "openai"){
        const j = await kiFetchJson("https://api.openai.com/v1/chat/completions", {method:"POST", headers:{"content-type":"application/json", "Authorization":"Bearer " + key},
          body:JSON.stringify({model, max_tokens:task.max, messages:[{role:"system", content:task.sys}, {role:"user", content:body}]})}, ctl.signal);
        out = (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "";
      } else if (q.provider === "google"){
        const j = await kiFetchJson("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {method:"POST", headers:{"content-type":"application/json", "x-goog-api-key":key},
          body:JSON.stringify({systemInstruction:{parts:[{text:task.sys}]}, contents:[{role:"user", parts:[{text:body}]}], generationConfig:{maxOutputTokens:task.max}})}, ctl.signal);
        out = (j && j.candidates && j.candidates[0] && j.candidates[0].content && (j.candidates[0].content.parts || []).map(x => x && x.text || "").join("")) || "";
      } else throw {message:"Für diese Verbindung gibt es keinen direkten Aufruf."};
    } else if (q.kind === "webgpu"){
      if (typeof mdlGenerate !== "function" || typeof mdlMessages !== "function") throw {message:"Das Modell im Browser ist nicht bereit."};
      out = await mdlGenerate(mdlMessages(art === "lektorat" ? "lektorat" : "zusammenfassen", body), null, task.max, {});
    } else throw {message:"Unbekannte KI-Quelle."};
    if (!String(out || "").trim()) throw {message:"Die KI hat keine Antwort geliefert."};
    return {text:String(out).trim(), source:q, model:q.model || kiDefaultModel(q.provider) || KI_DEFAULT_MODELS[q.provider] || "Standard", truncated:String(text || "").length > KI_SHORT_MAX};
  } catch (e) {
    if (timedOut) throw {message:"Zeitlimit von 60 Sekunden überschritten. Nichts übernommen.", timeout:true};
    if (ctl.signal.aborted) throw {canceled:true, message:"Abgebrochen – nichts übernommen."};
    throw e;
  } finally { clearTimeout(timer); }
}
const KI_MODAL = {open:false, art:"", scope:"", source:null, target:null, old:"", neu:"", label:"", ctl:null, busy:false, result:false, canceled:false, truncated:false, handlers:null, toastTimer:0};
function kiModalHost(){ return typeof document !== "undefined" && document.getElementById ? document.getElementById("ki-modal") : null; }
function kiModalBeforeUnload(e){ if (!KI_MODAL.open) return undefined; if (e){ e.preventDefault(); e.returnValue = ""; } return ""; }
function kiModalGuard(e){ const host = kiModalHost(); if (!host || !KI_MODAL.open) return; if (!host.contains(e.target)){ e.preventDefault(); e.stopPropagation(); } }
function kiModalKey(e){ if (e.key === "Escape"){ e.preventDefault(); kiModalCancel(); } }
function kiModalMeta(){
  const el = typeof document !== "undefined" && document.getElementById ? document.getElementById("ki-modal-meta") : null;
  if (!el) return;
  const q = KI_MODAL.source || {}, bits = ["Quelle: " + (q.label || "–"), "Modell: " + (q.model || "Standard"), "Qualität: " + (q.quality || "nicht angegeben")];
  bits.push("Kontext: höchstens " + KI_SHORT_MAX.toLocaleString("de-DE") + " Zeichen" + (KI_MODAL.truncated ? " (Text gekürzt)" : ""));
  el.textContent = bits.join(" · ");
}
function kiModalBusy(text){
  KI_MODAL.busy = true; KI_MODAL.result = false;
  const body = typeof document !== "undefined" && document.getElementById ? document.getElementById("ki-modal-body") : null;
  const pr = typeof document !== "undefined" && document.getElementById ? document.getElementById("ki-modal-progress") : null;
  if (pr){ pr.hidden = false; pr.removeAttribute("value"); }
  if (body) body.innerHTML = `<p class="dim" role="status"><span class="spin"></span> ${esc(text || "Wird vorbereitet …")}</p>`;
  kiModalMeta();
}
function kiModalProposal(){
  const body = typeof document !== "undefined" && document.getElementById ? document.getElementById("ki-modal-body") : null;
  const pr = typeof document !== "undefined" && document.getElementById ? document.getElementById("ki-modal-progress") : null;
  if (pr){ pr.hidden = true; pr.value = 100; }
  KI_MODAL.busy = false; KI_MODAL.result = true;
  if (body) body.innerHTML = `<div class="gw-bs-src"><b>Alt</b>\n${esc(KI_MODAL.old || "(leer)")}</div>`
    + `<div class="gw-bs-src"><b>Neu</b>\n${esc(KI_MODAL.neu || "(keine Änderung vorgeschlagen)")}</div>`
    + `<p class="dim" style="margin:8px 0">Übernehmen setzt den Vorschlag in das Formular; gespeichert wird erst mit „Speichern“.</p>`
    + `<div class="gw-bs-actions">${KI_MODAL.neu ? '<button type="button" class="btn pri" data-ki-modal="apply">Übernehmen</button> ' : ""}<button type="button" class="btn" data-ki-modal="discard">Verwerfen</button></div>`;
}
function kiModalError(e){
  const body = typeof document !== "undefined" && document.getElementById ? document.getElementById("ki-modal-body") : null;
  const pr = typeof document !== "undefined" && document.getElementById ? document.getElementById("ki-modal-progress") : null;
  if (pr) pr.hidden = true;
  KI_MODAL.busy = false; KI_MODAL.result = false;
  if (body) body.innerHTML = `<div class="note err" role="alert">${esc((e && e.message) || e || "Unbekannter Fehler.")}</div>`
    + `<div class="gw-bs-actions"><button type="button" class="btn" data-ki-modal="discard">Schließen</button></div>`;
}
function kiToast(text, kind){
  let el = typeof document !== "undefined" && document.getElementById ? document.getElementById("ki-toast") : null;
  if (!el && typeof document !== "undefined" && document.body){
    el = document.createElement("div"); el.id = "ki-toast"; document.body.appendChild(el);
  }
  if (!el) return;
  el.className = "note " + (kind || "info"); el.textContent = String(text || ""); el.hidden = false;
  clearTimeout(KI_MODAL.toastTimer);
  KI_MODAL.toastTimer = setTimeout(() => { el.hidden = true; }, 6000);
}
function kiModalOpen(o){
  const host = kiModalHost(); if (!host) return null;
  KI_MODAL.open = true; KI_MODAL.art = o.art; KI_MODAL.scope = o.scope; KI_MODAL.source = o.source || null;
  KI_MODAL.target = o.target || null; KI_MODAL.old = ""; KI_MODAL.neu = ""; KI_MODAL.label = o.label || "";
  KI_MODAL.canceled = false; KI_MODAL.result = false; KI_MODAL.busy = false; KI_MODAL.truncated = false; KI_MODAL.ctl = null;
  host.hidden = false;
  const title = typeof document !== "undefined" && document.getElementById ? document.getElementById("ki-modal-title") : null;
  if (title) title.textContent = (KI_SHORT_TASKS[o.art] || {}).label || "KI";
  if (typeof document !== "undefined" && document.body && document.body.classList) document.body.classList.add("ki-modal-open");
  KI_MODAL.handlers = {click:ev => { const b = ev.target.closest && ev.target.closest("[data-ki-modal]"); if (!b) return;
      if (b.dataset.kiModal === "cancel" || b.dataset.kiModal === "discard"){ ev.preventDefault(); b.dataset.kiModal === "cancel" ? kiModalCancel() : kiModalDiscard(); }
      else if (b.dataset.kiModal === "apply"){ ev.preventDefault(); kiModalApply(); } }, key:kiModalKey, guard:kiModalGuard, unload:kiModalBeforeUnload};
  if (typeof document !== "undefined" && document.addEventListener){ document.addEventListener("click", KI_MODAL.handlers.click); document.addEventListener("keydown", KI_MODAL.handlers.key, true); document.addEventListener("click", KI_MODAL.handlers.guard, true); }
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("beforeunload", KI_MODAL.handlers.unload);
  kiModalBusy("Text wird vorbereitet …");
  return host;
}
function kiModalClose(){
  const host = kiModalHost(); if (host) host.hidden = true;
  KI_MODAL.open = false; KI_MODAL.busy = false;
  if (typeof document !== "undefined" && document.body && document.body.classList) document.body.classList.remove("ki-modal-open");
  const h = KI_MODAL.handlers;
  if (h && typeof document !== "undefined" && document.removeEventListener){ document.removeEventListener("click", h.click); document.removeEventListener("keydown", h.key, true); document.removeEventListener("click", h.guard, true); }
  if (h && typeof window !== "undefined" && window.removeEventListener) window.removeEventListener("beforeunload", h.unload);
  KI_MODAL.handlers = null; KI_MODAL.ctl = null;
}
function kiModalCancel(){
  if (!KI_MODAL.open) return;
  const ctl = KI_MODAL.ctl; KI_MODAL.canceled = true;
  if (ctl) ctl.abort();
  try { if (typeof MDL !== "undefined" && MDL.abort) MDL.abort.interrupt(); } catch (e) {}
  kiModalClose();
  kiToast("Abgebrochen – Teilergebnis verworfen, nichts gespeichert.", "info");
}
function kiModalDiscard(){
  if (!KI_MODAL.open) return;
  kiModalClose();
  kiToast("Vorschlag verworfen – nichts geändert.", "info");
}
async function kiApplyManuscript(id, text){
  await show("section", id);
  const ta = typeof document !== "undefined" && document.getElementById ? document.getElementById("gw-ms") : null;
  if (!ta) throw {message:"Das Manuskriptfeld ist nicht offen."};
  const ed = typeof GW_EDITOR !== "undefined" && GW_EDITOR.active && GW_EDITOR.active.editor;
  if (ed) ed.value(text); else ta.value = text;
  ta.dispatchEvent(new Event("input", {bubbles:true}));
  if (ta.scrollIntoView) ta.scrollIntoView({behavior:"smooth", block:"center"});
}
async function kiApplySummarySection(id, text){
  await show("section", id);
  const el = typeof document !== "undefined" && document.getElementById ? document.getElementById("gw-summary") : null;
  if (!el) throw {message:"Das Feld „Kurzbeschreibung“ ist nicht offen."};
  el.value = text; el.dispatchEvent(new Event("input", {bubbles:true}));
  if (el.scrollIntoView) el.scrollIntoView({behavior:"smooth", block:"center"});
}
async function kiApplySummaryChapter(id, text){
  if (typeof act === "function") await act({action:"chapter.edit.open", data:{chapter_id:id}});
  const el = typeof document !== "undefined" && document.getElementById ? document.getElementById("gw-summary") : null;
  if (!el) throw {message:"Das Feld „Kurzbeschreibung“ ist nicht offen."};
  el.value = text; el.dispatchEvent(new Event("input", {bubbles:true}));
  if (el.scrollIntoView) el.scrollIntoView({behavior:"smooth", block:"center"});
}
async function kiModalApply(){
  const m = KI_MODAL; if (!m.neu || !m.target) return;
  const target = m.target, art = m.art, neu = m.neu;
  kiModalClose();
  try {
    if (art === "lektorat") await kiApplyManuscript(target.id, neu);
    else if (target.kind === "section") await kiApplySummarySection(target.id, neu);
    else await kiApplySummaryChapter(target.id, neu);
    kiToast("Vorschlag übernommen. Mit „Speichern“ wird er ins Buch geschrieben.", "ok");
  } catch (e) { kiToast("Übernehmen fehlgeschlagen: " + ((e && e.message) || e), "err"); }
}
async function kiShortRun(art, scope){
  if (!kiShortReady(art, scope)){ kiToast(kiShortWhy(art, scope), "warn"); return; }
  const q = kiQuelle(), target = kiScopeTarget(scope);
  if (!target){ kiToast("Bereich nicht gefunden.", "err"); return; }
  kiModalOpen({art, scope, source:q, target, label:target.label});
  const ctl = new AbortController(); KI_MODAL.ctl = ctl;
  try {
    kiModalBusy("Text wird vorbereitet …");
    const t = await kiScopeText(scope, art);
    if (KI_MODAL.canceled) return;
    if (!String(t.text || "").trim()) throw {message:"Dieser Bereich hat noch keinen Text, der bearbeitet werden kann."};
    KI_MODAL.old = t.old; KI_MODAL.truncated = String(t.text).length > KI_SHORT_MAX;
    kiModalBusy(art === "lektorat" ? "Text wird überarbeitet …" : "Zusammenfassung wird erstellt …");
    const r = await kiKurz(art, t.text, {source:q, signal:ctl.signal});
    if (KI_MODAL.canceled) return;
    KI_MODAL.neu = r.text; KI_MODAL.busy = false; KI_MODAL.result = true;
    kiModalProposal();
  } catch (e) {
    if (KI_MODAL.canceled) return;
    KI_MODAL.busy = false; kiModalError(e);
  }
}
if (typeof GW_PORTS !== "undefined"){
  GW_PORTS.kiShort = {ready:kiShortReady, why:kiShortWhy};
  GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"analysis.short": d => kiShortRun((d && d.art) || "", (d && d.scope) || "")});
}
function kiStatus(){
  /* Eine Quelle für Kopfzeile, Statuszeile und Auswahl (#1815): Buch → Serie → Bibliothek, ohne Wahl die erste
     eingeschaltete Verbindung. Altwerte wie „chat“ zählen nicht mehr. */
  const p = kiAktivProvider(), withKey = Object.keys(KI_PROVIDERS).filter(kiKeySet), oh = ohConv(), accesses = typeof kiAccessList === "function" ? kiAccessList().filter(a => a.enabled) : [];
  if (oh && OH_LAST.state === "err") return {state:"err", text:"OpenHands: " + (OH_LAST.text || "Fehler")};
  const chk = ohCheckGet() || OH_CHECK;
  if (chk.state === "err") return {state:"warn", text:"OpenHands-Prüfung: " + (chk.text || "Fehler")};
  const proxy = typeof kiProxy === "function" ? kiProxy() : null;
  const gewaehlt = p.provider ? (typeof kiAccessList === "function" ? kiAccessList().find(r => r.id === p.provider) : null) : null;
  /* Ein eigener Server wird mit seinem Namen genannt, nicht als „local · kein Schlüssel“ (#1815). */
  if (gewaehlt && String(gewaehlt.type) === "openai_compatible"){
    const name = String(gewaehlt.name || "OpenAI-kompatible Schnittstelle") + (gewaehlt.model ? " · " + gewaehlt.model : "");
    if (!gewaehlt.enabled) return {state:"warn", text:name + " · aus"};
    if (!gewaehlt.base_url) return {state:"warn", text:name + " · Adresse fehlt"};
    return {state:"ok", text:name};
  }
  if (proxy && !p.provider) return {state:"ok", text:(proxy.name || "OpenAI-kompatible Schnittstelle") + (proxy.model ? " · " + proxy.model : "")};
  if (!p.provider && accesses.length){
    const ready = accesses.filter(a => kiKeySet(a.key_name) || (kiAccessType(a) === "openai_compatible" && a.base_url)).length;
    return ready ? {state:"ok", text:ready + " von " + accesses.length + " Verbindungen bereit"} : {state:"warn", text:accesses.length + " Verbindungen, Schlüssel fehlt"};
  }
  if (!p.provider) return withKey.length ? {state:"ok", text:withKey.length + " Schlüssel im Browser"} : {state:"none", text:"nur auf diesem Gerät"};
  if (p.provider === "openhands") return ohKey() ? {state:"ok", text:"OpenHands" + (p.model ? " · " + p.model : "") + (p.origin === "library" ? " (Bibliothek)" : "")} : {state:"warn", text:"OpenHands · kein Schlüssel" + (p.origin === "library" ? " (Bibliothek)" : "")};
  if (!kiKeySet(p.provider)) return {state:"warn", text:p.provider + " · kein Schlüssel" + (p.origin === "library" ? " (Bibliothek)" : "")};
  return {state:"ok", text:p.provider + (p.model ? " · " + p.model : "") + (p.origin === "library" ? " (Bibliothek)" : "")};
}
/* ---------- OpenHands Cloud (#1126, Q212): Sitzung starten und Verlauf ansehen ----------
   Kein Modell-Endpunkt, sondern ein Agenten-Lauf in einem eigenen Sandkasten: Schlüssel und Sandbox im eigenen Abschnitt,
   im Verbindungs-Dropdown als Agenten-Verbindung wählbar (#1237).
   Schlüssel im Browser (wie die übrigen), nie angezeigt. Buchinhalte gehen an eine Fremd-Cloud: die Zustimmung gilt
   für die Bibliothek, ein Buch kann widersprechen (#1384). */
const OH_BASE = "https://app.all-hands.dev", OH_KEY_KEY = "gw.ki.openhands", OH_CONV_KEY = "gw.ki.openhands.conv", OH_CHECK_KEY = "gw.ki.openhands.check", OH_ANCHOR_KEY = "gw.ki.openhands.anchor", OH_BOOK_KEY = "gw.ki.openhands.book", OH_PROFILE_KEY = "gw.ki.openhands.profile", OH_PENDING_KEY = "gw.ki.openhands.pending", OH_METRICS_KEY = "gw.ki.openhands.metrics";
function ohKey(){ return store.get(OH_KEY_KEY) || ""; }
function ohKeyWrite(v){ store.set(OH_KEY_KEY, v || ""); ohCheckClear(); }
const OH_PENDING_TTL = 15 * 60 * 1000, OH_PENDING_NOTASK_TTL = 60 * 1000;
/* #1458: Die Plattform verschweigt die Git-Ausgabe und meldet immer denselben Klonfehler (OpenHands #20128).
   Er ist meist vorübergehend; erkannt wird nur dieser eindeutige Text, nicht „Branch fehlt“ oder „kein Zugriff“. */
const OH_CLONE_FAILURE = /could not clone the selected repository/i;
let OH_SERVER_ANCHOR = null, OH_SERVER_ANCHOR_KEY = "", OH_SERVER_ANCHOR_KNOWN = false;
function ohAnchors(){ try { const o = JSON.parse(store.get(OH_ANCHOR_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
function ohAnchorGet(book){ return ohAnchors()[book] || null; }
function ohAnchorSet(book, a){ if (!book || !a || !a.conversation_id || !a.sandbox_id) return; const o = ohAnchors(); o[book] = a; store.set(OH_ANCHOR_KEY, JSON.stringify(o)); }
function ohAnchorDel(book){ const o = ohAnchors(); if (o[book]){ delete o[book]; store.set(OH_ANCHOR_KEY, JSON.stringify(o)); } OH_SERVER_ANCHOR = null; OH_SERVER_ANCHOR_KEY = ""; OH_SERVER_ANCHOR_KNOWN = false; }
function ohPendingAll(){ try { const o = JSON.parse(store.get(OH_PENDING_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
function ohPendingGet(key, book){
  if (!key) return null;
  const o = ohPendingAll();
  if (o[key]) return o[key];
  return ohPendingAdopt(key, book);
}
/* A1 (bis 1.9.10) legte den wartenden Start unter dem Buchschlüssel ab. Übernommen wird nur der Eintrag
   des angefragten Buchs; fremde Buchschlüssel bleiben unangetastet. */
function ohPendingLegacyKeys(key){
  const o = ohPendingAll(), pre = key + "#";
  return Object.keys(o).filter(k => k.indexOf(pre) === 0 && o[k]);
}
function ohPendingAdopt(key, book){
  if (!book || book.indexOf(key + "#") !== 0) return null;
  const legacy = ohPendingAll()[book];
  if (!legacy) return null;
  ohPendingDel(book);
  if (ohPendingExpired(legacy)) return null;
  ohPendingSet(key, legacy);
  return ohPendingAll()[key] || null;
}
function ohPendingSet(key, p){ if (!key || !p) return; const o = ohPendingAll(); o[key] = Object.assign({at:Date.now()}, p); store.set(OH_PENDING_KEY, JSON.stringify(o)); }
function ohPendingDel(key){ const o = ohPendingAll(); if (o[key]){ delete o[key]; store.set(OH_PENDING_KEY, Object.keys(o).length ? JSON.stringify(o) : ""); } }
/* Aufheben, Ablauf und erledigte Starts räumen den Alt-Schlüssel des Buchs mit ab, sonst belebt ein späteres
   Lesen ihn wieder. Alt-Einträge anderer Bücher bleiben stehen; ohne Buchangabe werden alle geräumt. */
function ohPendingDrop(key, book){
  ohPendingDel(key);
  const keys = book && book.indexOf(key + "#") === 0 ? [book] : ohPendingLegacyKeys(key);
  keys.forEach(k => ohPendingDel(k));
}
/* Ohne Task (POST /app-conversations gescheitert) gibt es nichts abzuwarten: kürzere Sperre. */
function ohPendingExpired(p){
  const at = Number(p && p.at);
  if (!Number.isFinite(at)) return true;
  return Date.now() - at > (p && p.task ? OH_PENDING_TTL : OH_PENDING_NOTASK_TTL);
}
function ohPendingClear(key, book){ const had = !!ohPendingAll()[key] || ohPendingLegacyKeys(key).length > 0; ohPendingDrop(key, book); return had; }
function ohMetric(name){ try { const m = JSON.parse(store.get(OH_METRICS_KEY) || "{}") || {}; m[name] = Number(m[name] || 0) + 1; m.at = Date.now(); store.set(OH_METRICS_KEY, JSON.stringify(m)); } catch (e) {} }
function ohWithLock(run){
  if (typeof navigator !== "undefined" && navigator.locks && typeof navigator.locks.request === "function")
    return navigator.locks.request("gw-openhands:" + (ohSandboxKey() || "library"), run);
  return run();
}
let OH_REPO_META = null, OH_REPO_KEY = "";
async function ohRepoMeta(){
  const key = S.owner + "/" + S.repo;
  if (OH_REPO_META && OH_REPO_KEY === key) return OH_REPO_META;
  if (!S.owner || !S.repo || !GW_PORTS.git || typeof GW_PORTS.git.repoInfo !== "function") return null;
  try {
    const r = await GW_PORTS.git.repoInfo(S.owner, S.repo);
    if (r && Number.isSafeInteger(r.id)){ OH_REPO_META = {id:r.id, full_name:r.full_name || key}; OH_REPO_KEY = key; }
  } catch (e) {}
  return OH_REPO_KEY === key ? OH_REPO_META : null;
}
function ohConv(){ try { const o = JSON.parse(store.get(OH_CONV_KEY) || "null"); return o && typeof o === "object" ? o : null; } catch (e) { return null; } }
function ohConvWrite(o){ store.set(OH_CONV_KEY, o ? JSON.stringify(o) : ""); }
function ohBooks(){ try { const o = JSON.parse(store.get(OH_BOOK_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
function ohBookGet(book){ return book ? (ohBooks()[book] || null) : null; }
function ohBookSet(book, o){ if (!book || !o || !o.conversation_id) return; const m = ohBooks(); m[book] = o; store.set(OH_BOOK_KEY, JSON.stringify(m)); }
function ohBookDel(book){ const m = ohBooks(); if (m[book]){ delete m[book]; store.set(OH_BOOK_KEY, JSON.stringify(m)); } }
/* #1413: Nach „Neu initialisieren“ zeigt kein Buch mehr auf die alte Sandbox. */
function ohSessionForget(){ store.set(OH_BOOK_KEY, ""); store.set(OH_CONV_KEY, ""); }
function ohBookFor(id){ const m = ohBooks(); return Object.keys(m).find(k => m[k] && m[k].conversation_id === id) || ""; }
/* Sitzung des offenen Buchs; ohne Eintrag die zuletzt gestartete, als solche gekennzeichnet.
   Figuren-Konversationen gehören zur Figurenseite (#1502). OpenHands vergibt die Titel selbst, „Figur: “ taugt
   deshalb nicht als Merkmal; maßgeblich ist der Eintrag in OH_FIGURE_KEY je Buch und Figur. */
function ohSessionConv(){
  const bk = ohConsentBook(), own = ohBookGet(bk), last = ohConv();
  let figs = null;
  try { figs = JSON.parse(store.get(typeof OH_FIGURE_KEY === "string" ? OH_FIGURE_KEY : "gw.ki.openhands.figure") || "{}"); } catch (e) { figs = null; }
  const isFigure = id => !!(id && figs && typeof figs === "object" &&
    Object.keys(figs).some(k => k.indexOf(bk + "#figur/") === 0 && figs[k] && figs[k].conversation_id === id));
  if (own && own.conversation_id && !isFigure(own.conversation_id)) return {id:own.conversation_id, book:bk, at:own.at || 0, sandbox_id:own.sandbox_id || "", profile:own.profile || "", own:true};
  if (last && last.id && !isFigure(last.id)) return {id:last.id, book:last.book || "", at:last.at || 0, sandbox_id:last.sandbox_id || "", profile:last.profile || "", own:!!bk && last.book === bk};
  return null;
}
function ohRunning(status){ return ["running","starting","waiting","pending","in_progress"].includes(String(status || "").toLowerCase()); }
/* Fehlerfälle des Sende-Endpunkts (#1174): 404/409/410/422/502/503/504 verständlich machen. */
function ohSendError(e){
  const m = {404:"Sitzung oder Sandbox gibt es nicht mehr.", 409:"Die Sandbox läuft nicht oder der Agent nimmt den Auftrag nicht an.",
    410:"Die Sitzung ist archiviert.", 422:"Die Anfrage war ungültig.",
    502:"Der Agent ist gerade nicht erreichbar; Senden lässt sich wiederholen.",
    503:"Die Sandbox ist im Fehlerzustand.", 504:"Unklar, ob der Auftrag ankam; bitte zuerst den Verlauf prüfen."};
  if (e && e.status && m[e.status]) return {message:m[e.status] + " (HTTP " + e.status + ")", status:e.status};
  return e;
}
async function ohSessionRecord(id){
  const l = await ohFetch("/api/v1/app-conversations?ids=" + encodeURIComponent(id));
  return (Array.isArray(l) ? l : (l && (l.items || [])) || [])[0] || null;
}
async function ohSearchPages(path){
  const out = []; let next = "", n = 0;
  do {
    const sep = path.includes("?") ? "&" : "?";
    const r = await ohFetch(path + sep + "limit=50" + (next ? "&page_id=" + encodeURIComponent(next) : ""));
    const items = Array.isArray(r) ? r : ((r && (r.items || r.sessions || r.conversations || r.app_conversations)) || []);
    out.push(...items);
    next = (r && (r.next_page_id || r.next_page_token || r.next_page)) || "";
  } while (next && ++n < 20);
  return out;
}
/* Der lokale Anker ist nur Cache. Die Server-Suche findet ihn nach einem Gerätewechsel wieder. */
async function ohAnchorFind(){
  const key = ohSandboxKey();
  if (!key) return {anchor:null, candidates:[]};
  const title = "Anker: " + key;
  let items;
  try { items = await ohSearchPages("/api/v1/app-conversations/search?title__contains=" + encodeURIComponent(title)); }
  catch (e){ if (e && (e.status === 404 || e.status === 405)) return {anchor:null, candidates:[]}; throw e; }
  const norm = s => String(s == null ? "" : s).trim().toLowerCase();
  // Die Suche ist nur ein Teilstringfilter. Erst exakter Titel und Repository binden, dann die Sandbox prüfen.
  const found = items.filter(c => c && c.sandbox_id && (c.id || c.app_conversation_id) &&
      norm(c.title) === norm(title) && norm(c.selected_repository) === norm(key));
  // Erst prüfen, dann streiten: ein gescheiterter Kandidat darf keinen gültigen Anker blockieren.
  const valid = [];
  for (const c of found){
    if (/^(error|failed)$/.test(norm(c.execution_status || c.status))) continue;
    let sb = null;
    try { sb = await ohSandboxGet(c.sandbox_id); }
    catch (e){ if (e && (e.status === 404 || e.status === 410)) continue; throw e; }
    if (sb) valid.push(c);
  }
  if (valid.length > 1 && new Set(valid.map(c => String(c.sandbox_id))).size > 1)
    return {anchor:null, candidates:valid, conflict:true};
  OH_SERVER_ANCHOR_KEY = key; OH_SERVER_ANCHOR = null; OH_SERVER_ANCHOR_KNOWN = true;
  const c = valid[0];
  if (!c) return {anchor:null, candidates:found};
  const anchor = {conversation_id:c.id || c.app_conversation_id, sandbox_id:c.sandbox_id, at:Date.parse(c.created_at) || Date.now(),
    title:c.title || title, repo_id:c.repository_id || null, source:"server"};
  OH_SERVER_ANCHOR = anchor;
  return {anchor, candidates:valid};
}
async function ohAnchorResolve(){
  const key = ohSandboxKey(), local = ohAnchorGet(key);
  if (local && local.conversation_id && local.sandbox_id) return local;
  const found = await ohAnchorFind();
  if (found.conflict) throw {message:"Mehrere verschiedene Sandbox-Anker gefunden. Bitte im Abschnitt OpenHands prüfen; es wird nichts neu angelegt.", conflict:true, candidates:found.candidates};
  if (found.anchor){ ohAnchorSet(key, found.anchor); return found.anchor; }
  return local || null;
}
async function ohSend(id, text, rec){
  let c = rec || await ohSessionRecord(id);
  if (!c) throw {message:"Die Sitzung gibt es nicht mehr."};
  let st = String(c.sandbox_status || "");
  if (st === "PAUSED" && c.sandbox_id){
    await ohSandboxResume(c.sandbox_id);
    c = await ohSessionRecord(id); st = String((c && c.sandbox_status) || "");
    if (st !== "RUNNING") throw {message:"Die Sandbox ist nach dem Fortsetzen nicht bereit (" + (st ? ohSandboxText(st.toLowerCase()) : "Zustand unbekannt") + "). Bitte erneut versuchen."};
  }
  if (st && st !== "RUNNING") throw {message:"Die Sandbox ist " + ohSandboxText(st.toLowerCase()) + "; bitte kurz warten und erneut senden."};
  try {
    const r = await ohFetch("/api/v1/app-conversations/" + encodeURIComponent(id) + "/send-message", {method:"POST",
      body:JSON.stringify({role:"user", content:[{type:"text", text:String(text || "")}], run:true})});
    if (!r || r.success !== true) throw {message:"OpenHands hat den Auftrag nicht angenommen."};
    return r;
  } catch (e) { throw ohSendError(e); }
}
/* Verlauf (#1143): letzte 50 Ereignisse, älteste zuerst. Doppelungen werden über die Ereignis-ID vermieden;
   ActionEvent und ObservationEvent erscheinen nur als eine Transparenzzeile, nie mit Rohdaten. */
function ohEventList(r){ return (Array.isArray(r) ? r : (r && (r.items || r.events)) || []); }
function ohEventKind(e){
  const k = String((e && (e.kind || e.type)) || "");
  return k === "MessageEvent" || k === "message" ? "message"
    : k === "ActionEvent" || k === "action" ? "action"
    : k === "ObservationEvent" || k === "observation" ? "observation" : "";
}
function ohMessageText(e){
  const m = (e && (e.llm_message || e.message)) || {}, c = Array.isArray(m.content) ? m.content : (m.content != null ? [m.content] : []);
  return c.map(x => typeof x === "string" ? x : String((x && (x.text || x.thought)) || "")).filter(Boolean).join("\n").trim();
}
function ohActionLine(e){
  const t = String((e && (e.tool_name || (e.action && (e.action.kind || e.action.type)) || e.action_kind)) || "").toLowerCase();
  if (/bash|shell|command|terminal|execute/.test(t)) return "Agent führt einen Befehl aus …";
  if (/read|view|open/.test(t)) return "Agent liest eine Datei …";
  if (/write|edit|create|replace|patch/.test(t)) return "Agent bearbeitet eine Datei …";
  if (/search|grep|find|glob/.test(t)) return "Agent sucht im Repository …";
  return "Agent führt einen Schritt aus …";
}
function ohHistory(events){
  const seen = new Set(), out = [];
  for (const e of (events || []).slice().reverse()){
    const id = String((e && (e.id || e.event_id)) || ""), kind = ohEventKind(e);
    if (!kind || (id && seen.has(id))) continue;
    if (id) seen.add(id);
    if (kind === "message"){
      const text = ohMessageText(e); if (!text) continue;
      const m = e.llm_message || e.message || {};
      out.push({id, kind, from:(e.source || m.role) === "user" ? "du" : "Agent", text});
    } else if (kind === "action") out.push({id, kind, from:"", text:ohActionLine(e)});
    else out.push({id, kind, from:"", text:"Ergebnis liegt vor."});
  }
  return out;
}
function ohTokens(m){
  const t = (m && (m.token_usage || m.accumulated_token_usage)) || null;
  if (t == null) return null;
  if (typeof t === "number") return t;
  const n = t.total_tokens != null ? t.total_tokens : (Number(t.prompt_tokens || 0) + Number(t.completion_tokens || 0));
  return Number.isFinite(n) && n > 0 ? n : null;
}
function ohCostText(m){
  const c = Number(m && m.accumulated_cost), tok = ohTokens(m || {});
  return (Number.isFinite(c) ? "Kosten bisher: " + c.toFixed(4).replace(".", ",") + " USD" : "Kosten: unbekannt") + (tok != null ? " · " + tok + " Tokens" : "");
}
function ohCreditText(c){
  if (!c) return "nicht verfügbar";
  const v = c.credits != null ? c.credits : c.balance != null ? c.balance : c.remaining;
  if (v == null) return "nicht verfügbar";
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2).replace(".", ",") + " USD" : String(v);
}
async function ohCreditsLoad(){
  if (!ohKey()){ OH_CREDITS = null; return null; }
  try { OH_CREDITS = await ohFetch("/api/billing/credits"); } catch (e) { OH_CREDITS = null; }
  return OH_CREDITS;
}
function ohProfileGet(book){
  const b = book ? ohBookGet(book) : null;
  return (b && b.profile) || store.get(OH_PROFILE_KEY) || "";
}
function ohProfileSet(book, name){
  if (!name) return;
  store.set(OH_PROFILE_KEY, name);
  const b = book ? ohBookGet(book) : null;
  if (b){ b.profile = name; ohBookSet(book, b); }
}
/* Modell und Anbieter aus ai.yml (#1173, Abschnitt 8): kein Anbieterschlüssel im Browser,
   keine secrets beim Start. OpenHands bekommt das Modell als llm_model; die Verbindung steckt
   im Modellnamen (provider/model). Fehlt die Angabe, startet nichts und die App sagt warum. */
async function ohAiConfig(){
  await ohConsentLoad();
  const ai = SET.aiLib || {};
  /* Anbieter und Modell gelten als Paar je Ebene: Buch vor Serie vor Bibliothek (#1162); ein Modell einer
     Ebene zählt nur für ihre eigene oder die wirksame Verbindung, gemischt wird nichts (#1280, #1293). */
  const r = kiResolveRole("default");
  const provider = String(r.provider || "").trim();
  let model = String(r.model || "").trim();
  if (provider && !model) model = KI_DEFAULT_MODELS[provider] || "";
  if (!provider || !model) throw {setup:true, code:"ai_setup", einstellungen:"ki",
    message:typeof aiLaufPaarText === "function" ? aiLaufPaarText() : "Für OpenHands fehlt noch die Verbindung mit Modell. Trag beides in Einstellungen › KI ein – für das Buch, die Serie oder die Bibliothek; ohne Modell startet kein Auftrag."};
  return {provider, model, llm_model:model.startsWith(provider + "/") ? model : provider + "/" + model};
}
/* Tageskontingent (#1143, 5a): nur mit Schlüssel, nur in der Kopfzeile, kein Fehlerdialog. */
function ohQuotaRemaining(q){ if (!q || typeof q !== "object") return null; const n = Number(q.remaining != null ? q.remaining : q.remaining_runs); return Number.isFinite(n) ? n : null; }
function ohQuotaText(q){
  const rem = ohQuotaRemaining(q), lim = Number(q && (q.daily_limit != null ? q.daily_limit : q.limit));
  /* Im Kopf steht nur der Verbrauch (#1486); Rest und Reset stehen im Tooltip. */
  return rem == null || !Number.isFinite(lim) ? "" : (lim - rem) + "/" + lim + " verbraucht";
}
function ohQuotaBlocked(){ const rem = ohQuotaRemaining(OH_QUOTA); return rem != null && rem <= 0; }
function ohQuotaBlocksNewSandbox(){ return ohQuotaBlocked(); }
function ohHasOwnSession(book){
  const own = ohBookGet(book); if (own && own.conversation_id) return true;
  const last = ohConv(); return !!(last && last.id && last.book === book);
}
/* Nur eine echte Neuanlage ist gesperrt. Wiederverwendung und Senden bleiben bei 0 möglich. */
function ohQuotaBlocksStart(){
  if (!ohQuotaBlocked()) return false;
  const key = ohSandboxKey(), anchor = ohAnchorGet(key);
  if (anchor && (anchor.sandbox_id || anchor.conversation_id)) return false;
  if (ohHasOwnSession(ohConsentBook())) return false;
  // Ohne lokalen Anker entscheidet erst die Server-Suche; unbekannt blockiert nicht.
  return OH_SERVER_ANCHOR_KNOWN && OH_SERVER_ANCHOR_KEY === key && !OH_SERVER_ANCHOR;
}
function ohQuotaReset(q){
  const t = q && q.reset_at; if (!t) return "";
  const ms = new Date(t).getTime();
  return Number.isFinite(ms) ? fmtTime(ms) : String(t);
}
function ohQuotaShow(){
  const el = typeof document !== "undefined" && document.getElementById ? document.getElementById("ohquota") : null;
  if (!el) return;
  const text = ohKey() ? ohQuotaText(OH_QUOTA) : "";
  el.textContent = text;
  el.title = text && typeof ohQuotaTitle === "function" ? ohQuotaTitle(OH_QUOTA) : "";
  el.hidden = !text;
  if (el.classList && el.classList.toggle) el.classList.toggle("quota-low", !!text && ohQuotaRemaining(OH_QUOTA) <= 3);
}
async function ohQuotaLoad(){
  if (!ohKey()){ OH_QUOTA = null; ohQuotaShow(); return null; }
  try { const q = await ohFetch("/api/quota/status"); OH_QUOTA = q && typeof q === "object" ? q : null; }
  catch (e) { OH_QUOTA = null; }
  ohQuotaShow();
  return OH_QUOTA;
}
function ohConsentBook(){ return S.book ? S.owner + "/" + S.repo + "#" + S.book.branch : ""; }
/* Eine Sandbox je Bibliothek: alle Bücher und alle Sitzungen teilen sie und ihren Ordner (#1509 F2 A).
   Der Schlüssel hängt am Repository, nicht am offenen Buch (#1746): Sandbox, Anker und Prüfzustand gelten
   schon, sobald das Repository verbunden ist. */
function ohSandboxKey(){ return S && S.owner && S.repo ? S.owner + "/" + S.repo : ""; }
function ohSandboxLabel(){ return "Sandbox der Bibliothek"; }
function ohConsentLib(){ const c = SET.aiLib && SET.aiLib.cloud_consent; return c && typeof c === "object" && !Array.isArray(c) ? c : null; }
function ohBookOptOut(){ return !!(S.book && S.cfg && S.cfg.cloud_consent === false); }
function ohConsentCanWrite(){ return typeof roleWhy !== "function" || !roleWhy("project.providers.update"); }
/* Cloud-Zustimmung gilt für die Bibliothek (#1384): Lesen braucht keine Zustimmung, ein Lauf ist Nutzung und braucht sie.
   Ohne Zustimmung der Bibliothek startet nichts; ein Geräte-Ersatz gibt es nicht, ein Buch kann nur widersprechen. */
function ohConsentOk(){
  if (ohBookOptOut()) return false;
  const lib = ohConsentLib();
  return !!(lib && lib.granted === true);
}
function ohConsentWhy(){
  if (ohBookOptOut()) return "Dieses Buch widerspricht der Cloud-Übertragung (cloud_consent: false).";
  const lib = ohConsentLib();
  if (lib && lib.granted === false) return "Die Bibliothek hat die Zustimmung zur Cloud-Übertragung widerrufen.";
  if (lib && lib.granted === true) return "";
  return "Die Bibliothek hat die Cloud-Übertragung noch nicht erlaubt; der Haken steht in den Bibliothek-Einstellungen (oder im geöffneten Buch unter Bucheinstellungen › Cloud-Übertragung) und gilt für alle Bücher.";
}
/* Frisch geschriebenen Stand übernehmen und als geladen merken: ein erneutes Lesen dürfte ihn nicht überschreiben (#1384). */
function aiLibSet(ai){
  SET.aiLib = ai || {}; SET.aiLibFor = S.owner && S.repo ? S.owner + "/" + S.repo : "";
  /* Die Kopfzeile hängt an ai.yml (#1815): nach dem Laden neu zeichnen, nicht erst beim nächsten Klick. */
  if (typeof kiHeaderRender === "function") kiHeaderRender();
}
/* ai.yml einmal je Repository lesen, damit ein Lauf nicht auf einem leeren SET.aiLib entscheidet (#1384).
   Scheitert das Lesen, bleibt der bisherige Stand; die nächste Prüfung versucht es erneut. */
async function ohConsentLoad(){
  const repo = S.owner && S.repo ? S.owner + "/" + S.repo : "";
  if (!repo) return SET.aiLib || null;
  if (SET.aiLibFor === repo) return SET.aiLib || null;
  if (SET.aiLibLoading) return SET.aiLibLoading;
  SET.aiLibLoading = (async () => {
    try {
      const f = await getFile("ai.yml", "", true, false, {optional:true});
      const d = f && window.jsyaml && window.jsyaml.load ? window.jsyaml.load(f.text || "") : null;
      const ai = d && d.ai && typeof d.ai === "object" && !Array.isArray(d.ai) ? d.ai : {};
      SET.aiLib = Object.assign({}, SET.aiLib || {}, ai);
      SET.aiLibFor = repo;
    } catch (e) { /* ohne ai.yml bleibt es bei „noch nicht erlaubt“ */ }
    SET.aiLibLoading = null;
    return SET.aiLib || null;
  })();
  return SET.aiLibLoading;
}
async function ohFetch(path, opts){
  const key = ohKey(); if (!key) throw {message:"Kein OpenHands-Schlüssel gespeichert."};
  const o = Object.assign({cache:"no-store"}, opts || {}), h = {"Authorization":"Bearer " + key, "Content-Type":"application/json"};
  o.headers = Object.assign(h, o.headers || {});
  const r = await fetch(OH_BASE + path, o);
  if (r.status === 401 || r.status === 403) throw {message:"OpenHands hat den Schlüssel abgelehnt (HTTP " + r.status + ").", status:r.status};
  if (r.status === 429){
    const b = await r.json().catch(() => null), d = (b && b.detail) || {}, at = b && (b.reset_at || b.reset || d.reset_at || d.reset), code = (b && (b.code || d.code)) || "";
    const limit = code === "daily_sandbox_limit_reached" || /sandbox/i.test(String(b && b.message || "")) ? "Sandbox-Kontingent erschöpft" : "Tageslimit erreicht";
    throw {code:code || "rate_limited", message:"OpenHands: " + limit + (at ? ", frei ab " + at : "") + ". Nichts geht verloren – bestehende Sitzungen bleiben nutzbar.", status:429};
  }
  if (!r.ok) throw {message:"OpenHands antwortet mit HTTP " + r.status + ".", status:r.status};
  return r.json().catch(() => null);
}
/* Verbindungstest: zeigt Konto und Guthaben-Hinweis, nie den Schlüssel. */
async function ohTest(){
  try {
    const me = await ohFetch("/api/v1/users/me");
    const who = (me && (me.email || me.name || me.username)) || "Konto";
    return "Verbindung in Ordnung: " + who + ". Eine neue Sandbox verbraucht einen Tagesplatz und Guthaben; bestehende Sitzungen und Sandboxes bleiben bei erschöpftem Kontingent nutzbar.";
  } catch (e) { return e && e.message ? e.message : "Keine Verbindung zu OpenHands."; }
}
/* Verbindungscheck (#1173, Abschnitt 9): Anker lesen, Zustand holen. Das Fortsetzen macht schon das Verbinden
   (#1746, auch ohne geöffnetes Buch); dieser Check liest nur.
   Ohne Anker wird nichts angelegt; „Sandbox anlegen“ fragt vorher. Läuft beim Öffnen eines Buchs und auf Knopfdruck. */
function ohCheckAll(){ try { const o = JSON.parse(store.get(OH_CHECK_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
function ohCheckGet(){ return ohCheckAll()[ohSandboxKey()] || null; }
function ohCheckWrite(o){ const all = ohCheckAll(), k = ohSandboxKey(); if (o) all[k] = o; else delete all[k]; store.set(OH_CHECK_KEY, Object.keys(all).length ? JSON.stringify(all) : ""); }
function ohCheckClear(){ store.set(OH_CHECK_KEY, ""); }
function ohCheckShow(){ const el = $("setohcheck"), chk = ohCheckGet() || OH_CHECK; if (el && "textContent" in el) el.textContent = chk.text || ""; }
function ohSandboxText(st){ return st === "running" ? "läuft" : st === "paused" ? "pausiert" : st === "starting" ? "startet" : st === "error" ? "Fehler" : st === "missing" ? "nicht mehr vorhanden" : st === "none" ? "keine" : "unbekannt"; }
/* Zustandswort für Zeilen mit vorangestelltem Subjekt („Sandbox der Bibliothek: …“, Kopfzeile). Getrennt von
   ohSandboxText, weil dort Sätze wie „Die Sandbox ist pausiert“ entstehen; „ist schläft“ wäre falsch (#1487). */
function ohSandboxWort(st){ return st === "running" ? "läuft" : st === "paused" ? "schläft" : st === "starting" ? "startet" : st === "error" ? "Fehler" : st === "missing" ? "nicht mehr vorhanden" : st === "none" ? "keine" : "unbekannt"; }
function ohSandboxCounts(items){
  const n = s => items.filter(x => x && x.status === s).length;
  return items.length ? items.length + " Sandboxes (" + n("RUNNING") + " laufen, " + n("PAUSED") + " pausiert" + (n("ERROR") ? ", " + n("ERROR") + " Fehler" : "") + ")" : "keine Sandbox im Konto";
}
function ohStateName(st){ return st === "RUNNING" ? "running" : st === "PAUSED" ? "paused" : st === "STARTING" ? "starting" : st === "ERROR" ? "error" : st === "MISSING" ? "missing" : "unknown"; }
/* Der Zustand kommt von der Sandbox, nicht von der Anker-Sitzung: sonst gilt eine Sandbox
   als verschwunden, sobald nur die Sitzung aufgeräumt wurde (#1183). */
async function ohSandboxGet(id){
  const r = await ohFetch("/api/v1/sandboxes?id=" + encodeURIComponent(id));
  const exact = x => x && (String(x.id) === String(id) || String(x.sandbox_id) === String(id));
  const list = Array.isArray(r) ? r : ((r && (r.items || r.sandboxes)) || []);
  return list.find(exact) || (!Array.isArray(r) && exact(r) ? r : null);
}
/* Resume ist ein eigener Schreibvorgang; der reine Zustandsabruf setzt nichts fort. */
async function ohSandboxResume(id){
  if (!id) throw {message:"Ohne Sandbox-Kennung lässt sich nichts fortsetzen."};
  const r = await ohFetch("/api/v1/sandboxes/" + encodeURIComponent(id) + "/resume", {method:"POST"});
  let info = null;
  try { info = await ohSandboxGet(id); }
  catch (e){
    if (e && (e.status === 404 || e.status === 410)) throw {message:"Die Sandbox ist nach dem Fortsetzen nicht mehr vorhanden.", status:e.status};
    throw e;
  }
  const st = String((info && info.status) || (r && (r.status || r.sandbox_status)) || "");
  if (st && !["RUNNING", "STARTING"].includes(st.toUpperCase()))
    throw {message:"Die Sandbox ließ sich nicht fortsetzen (" + ohSandboxText(st.toLowerCase()) + ")."};
  return {resume:r, state:ohStateName(st), status:st};
}
async function ohSandboxState(anchor){
  if (!anchor) return {state:"none"};
  const sb = anchor.sandbox_id || "";
  if (sb){
    let info;
    try { info = await ohSandboxGet(sb); }
    catch (e){
      if (e && (e.status === 404 || e.status === 410)) return {state:"missing", sandbox_id:sb, conversation_id:anchor.conversation_id || "", since:anchor.at || 0};
      throw e;
    }
    if (!info) return {state:"missing", sandbox_id:sb, conversation_id:anchor.conversation_id || "", since:anchor.at || 0};
    const st = (info && info.status) || "unknown";
    return {state:ohStateName(st), sandbox_id:sb, conversation_id:anchor.conversation_id || "", since:(info && info.created_at) || anchor.at || 0};
  }
  if (!anchor.conversation_id) return {state:"none"};
  const read = async () => { const l = await ohFetch("/api/v1/app-conversations?ids=" + encodeURIComponent(anchor.conversation_id)); return (Array.isArray(l) ? l : (l && (l.items || [])) || [])[0] || null; };
  const c = await read();
  if (!c) return {state:"none"};
  const st = c.sandbox_status || "unknown";
  return {state:ohStateName(st), sandbox_id:c.sandbox_id || "", conversation_id:anchor.conversation_id, since:c.created_at || anchor.at || 0};
}
async function ohBookCheck(opts){
  opts = opts || {};
  if (!opts.force){
    const prev = ohCheckGet();
    if (prev && prev.at && Date.now() - prev.at < 60000){ OH_CHECK = prev; ohCheckShow(); return prev; }
  }
  if (!ohKey()){ OH_CHECK = {state:"none", text:"kein Schlüssel", at:Date.now(), book:"", sandbox:"none"}; ohCheckWrite(OH_CHECK); ohCheckShow(); return OH_CHECK; }
  const key = ohSandboxKey();
  OH_CHECK = {state:"busy", text:"Verbindung wird geprüft …", at:Date.now(), book:key, sandbox:"unknown"}; ohCheckWrite(OH_CHECK); ohCheckShow();
  try {
    const me = await ohFetch("/api/v1/users/me");
    const who = (me && (me.email || me.name || me.username)) || "Konto";
    const page = await ohFetch("/api/v1/sandboxes/search?limit=50").catch(() => null);
    const items = (page && (page.items || page)) || [], counts = ohSandboxCounts(Array.isArray(items) ? items : []);
    let sandbox = "none", since = 0, sbText = "";
    if (!ohConsentOk()) sbText = "Zustimmung der Bibliothek fehlt";   // #1746: der Check gilt der Bibliothek, nicht dem offenen Buch
    else {
      const anchor = await ohAnchorResolve();
      if (!anchor) sbText = "keine Sandbox für diese Bibliothek";
      else {
        try {
          const st = await ohSandboxState(anchor);
          if (st.sandbox_id && !anchor.sandbox_id){ anchor.sandbox_id = st.sandbox_id; ohAnchorSet(key, anchor); }
          if (st.state === "none" || st.state === "missing"){
            sandbox = "missing";
            sbText = "Sandbox nicht mehr vorhanden; der Anker bleibt für den Abgleich erhalten";
          } else {
            sandbox = st.state; since = st.since || 0;
            sbText = ohSandboxLabel() + ": " + ohSandboxWort(st.state) + (st.state === "paused" ? " (wird beim Verbinden fortgesetzt)" : "") + (since ? " (seit " + fmtTime(since) + ")" : "");
          }
        } catch (e) {
          if (e && (e.status === 404 || e.status === 410)){ sandbox = "missing"; sbText = "Sandbox nicht mehr vorhanden; der Anker bleibt für den Abgleich erhalten"; }
          else throw e;
        }
      }
    }
    OH_CHECK = {state:"ok", text:"Verbindung ok: " + who + ". " + counts + ". " + sbText + ".", at:Date.now(), book:key, sandbox, since, who};
  } catch (e) {
    OH_CHECK = {state:"err", text:(e && e.message) || "Verbindung fehlgeschlagen", at:Date.now(), book:key, sandbox:"unknown"};
  }
  ohCheckWrite(OH_CHECK); ohCheckShow();
  return OH_CHECK;
}
function ohStartTaskError(t){
  const fail = ohStartTaskFailure(t);
  return fail ? fail.message : "";
}
/* #1458: Ein bestätigter Fehlstart bleibt auswertbar – Status, Task, Originaldetail und eine bereits
   vorhandene Konversations-ID. `clone` kennzeichnet den eindeutigen Klonfehler; Pending und Netzfehler
   tragen kein `terminal` und lösen keinen zweiten Start aus. */
function ohStartTaskFailure(t, task, conversation_id){
  if (!(t && (t.status === "ERROR" || t.status === "FAILED"))) return null;
  const detail = String(t.detail || "").trim(), plain = typeof aiLaufPlain === "function" ? aiLaufPlain(detail) : "";
  return {terminal:true, status:t.status, task:String(task || ""), detail,
    conversation_id:String(conversation_id || t.app_conversation_id || ""),
    clone:OH_CLONE_FAILURE.test(detail),
    message:"OpenHands konnte die Sitzung nicht starten (" + t.status + ")." + (plain ? " " + plain : "") + (detail ? " Originaltext: " + detail : "")};
}
async function ohWaitStart(started, ctx){
  ctx = ctx || {};
  let id = started && started.app_conversation_id, task = started && (started.app_conversation_id ? null : started.id), sandbox = (started && started.sandbox_id) || ctx.sandbox_id || "";
  let reuseFallback = !!(started && started.sandbox_reuse_fallback), warmPool = !!(started && started.sandbox_from_warm_pool);
  const key = ctx.key || ohSandboxKey(), kind = ctx.kind || "start";
  /* #1734: Die Tags hängen am Auftrag, nicht am gerade offenen Buch; sie überdauern einen wartenden Start. */
  const tags = ctx.tags || null;
  if (task) ohPendingSet(key, {task, conversation_id:ctx.conversation_id || "", sandbox_id:sandbox, book:ctx.book || "", kind, status:"pending", tags});
  for (let i = 0; i < 40 && !id && task; i++){   // Sandbox und Repository brauchen oft mehrere Sekunden
    const r = await ohFetch("/api/v1/app-conversations/start-tasks?ids=" + encodeURIComponent(task));
    const t = Array.isArray(r) ? r[0] : (r && (r.items || r.start_tasks) ? (r.items || r.start_tasks)[0] : r);
    if (t){
      if (t.app_conversation_id) id = t.app_conversation_id;
      if (t.sandbox_id) sandbox = t.sandbox_id;
      reuseFallback = reuseFallback || !!t.sandbox_reuse_fallback;
      warmPool = warmPool || !!t.sandbox_from_warm_pool;
      ohPendingSet(key, {task, conversation_id:id || ctx.conversation_id || "", sandbox_id:sandbox, book:ctx.book || "", kind, status:t.status || "pending", tags});
      const fail = ohStartTaskFailure(t, task, id || ctx.conversation_id);
      if (fail){ ohPendingDrop(key, ctx.book); throw fail; }
    }
    if (!id) await new Promise(done => setTimeout(done, 1500));
  }
  if (!id) return {task, id:null, sandbox, reuseFallback, warmPool};
  ohPendingDrop(key, ctx.book);
  await ohTagsNachStart(id, tags);
  return {id, sandbox, task, reuseFallback, warmPool};
}
/* #1734: Tags erst am bestätigten Gespräch setzen (der Cloud-Start kennt kein tags-Feld). Die Warnung
   steht danach in OH_LAST und in GW_PORTS.openhandsTags; ein Fehler löst nie einen zweiten Start aus. */
async function ohTagsNachStart(id, tags){
  if (!id || !tags || typeof ohTagsApply !== "function") return null;
  try { return await ohTagsApply(id, tags); } catch (e) { return null; }
}
async function ohPendingResolve(key, book){
  const p = ohPendingGet(key, book);
  if (!p) return null;
  if (!p.task){
    if (ohPendingExpired(p)){ ohPendingDrop(key, book); throw {message:"Der wartende Start ist abgelaufen und wurde freigegeben. Bitte erneut starten.", expired:true}; }
    return null;
  }
  const r = await ohFetch("/api/v1/app-conversations/start-tasks?ids=" + encodeURIComponent(p.task));
  const t = Array.isArray(r) ? r[0] : (r && (r.items || r.start_tasks) ? (r.items || r.start_tasks)[0] : r);
  const fail = ohStartTaskFailure(t, p.task, p.conversation_id);
  if (fail){ ohPendingDrop(key, book); throw fail; }
  if (t && t.app_conversation_id){
    ohPendingDrop(key, book);
    await ohTagsNachStart(t.app_conversation_id, p.tags);
    return {id:t.app_conversation_id, sandbox:t.sandbox_id || p.sandbox_id || "", task:p.task, conversation_id:p.conversation_id || "",
      reuseFallback:!!t.sandbox_reuse_fallback, warmPool:!!t.sandbox_from_warm_pool};
  }
  if (ohPendingExpired(p)){ ohPendingDrop(key, book); throw {message:"Der wartende Start ist abgelaufen und wurde freigegeben. Bitte erneut starten.", expired:true}; }
  return null;
}
async function ohAdoptStart(run, ctx){
  const at = Date.now(), key = ctx.key, book = ctx.book, profile = ctx.profile || ohProfileGet(book) || "";
  let sid = run.sandbox || ctx.sandbox_id || "";
  if (!ctx.anchor && sid){
    ohAnchorSet(key, {conversation_id:run.id, sandbox_id:sid, at, source:"local", repo_id:(ctx.repo && ctx.repo.id) || null, title:"Anker: " + key});
    ohMetric("sandbox_start");
  } else if (ctx.anchor && sid && ctx.anchor.sandbox_id && sid !== ctx.anchor.sandbox_id){
    OH_LAST.warn = "OpenHands hat eine andere Sandbox gestartet als der Anker (" + ctx.anchor.sandbox_id + " statt " + sid + "). Der Anker bleibt unverändert; bitte die Sandbox im Abschnitt prüfen.";
    ohMetric("sandbox_mismatch");
  } else if (ctx.anchor){
    if (!sid) sid = ctx.anchor.sandbox_id || "";
    ohMetric("sandbox_reuse");
  }
  if (run.reuseFallback){ OH_LAST.warn = "OpenHands hat auf eine andere Sandbox ausgewichen. Der Anker bleibt unverändert; bitte prüfen."; ohMetric("sandbox_reuse_fallback"); }
  if (run.warmPool) ohMetric("sandbox_warm_pool");
  if (!sid) OH_LAST.warn = "OpenHands hat keine Sandbox-Kennung zurückgegeben. Bitte den Zustand prüfen.";
  ohBookSet(book, {conversation_id:run.id, sandbox_id:sid, at, profile});
  ohConvWrite({id:run.id, book, at, sandbox_id:sid, profile});
  ohProfileSet(book, profile);
  await ohQuotaLoad(); await ohCreditsLoad();
  return run.id;
}
async function ohSandboxSessionList(sandbox_id){
  if (!sandbox_id) return [];
  return ohSearchPages("/api/v1/app-conversations/search?sandbox_id__eq=" + encodeURIComponent(sandbox_id));
}
/* Sandbox anlegen (#1173, 9.3): leer anlegen, dann die Anker-Sitzung mit sandbox_id starten. */
async function ohSandboxCreate(opts){
  if (opts && opts.locked) return ohSandboxCreateLocked();
  return ohWithLock(() => ohSandboxCreateLocked());
}
async function ohSandboxAnchorStart(sandbox_id, key, book){
  const ai = await ohAiConfig(), repo = await ohRepoMeta();
  ohPendingSet(key, {sandbox_id, book, kind:"anchor", status:"sandbox_created"});
  const started = await ohFetch("/api/v1/app-conversations", {method:"POST", body:JSON.stringify({
    sandbox_id, selected_repository:S.owner + "/" + S.repo, llm_model:ai.llm_model,
    title:"Anker: " + S.owner + "/" + S.repo,
    initial_message:{content:[{type:"text", text:"Anker für diese Bibliothek."}], run:false}
  })});
  const tags = typeof ohTagsContext === "function" ? ohTagsContext({auftrag:"sandboxanker", rolle:"sandbox", model:ai.llm_model}) : null;
  const run = await ohWaitStart(started, {key, sandbox_id, book, kind:"anchor", tags});
  if (!run.id) throw {message:"Die Sandbox wurde angelegt, aber die Anker-Sitzung ist noch nicht bestätigt. Bitte erneut prüfen; es wird keine zweite Sandbox angelegt.", pending:true, task:run.task, sandbox_id};
  if (run.sandbox && run.sandbox !== sandbox_id){ OH_LAST.warn = "OpenHands hat eine andere Sandbox zurückgegeben als angelegt. Der Anker bleibt bei " + sandbox_id + "."; ohMetric("sandbox_mismatch"); }
  ohAnchorSet(key, {conversation_id:run.id, sandbox_id, at:Date.now(), source:"local", repo_id:(repo && repo.id) || null, title:"Anker: " + S.owner + "/" + S.repo});
  ohConvWrite({id:run.id, book, at:Date.now()});
  OH_CHECK = Object.assign({}, OH_CHECK, {sandbox:"running", since:Date.now(), text:"Sandbox angelegt."}); ohCheckWrite(OH_CHECK);
  return {id:run.id, sandbox_id};
}
async function ohSandboxCreateLocked(){
  if (!S.book) throw {message:"Bitte zuerst ein Buch öffnen."};
  await ohConsentLoad();
  if (!ohConsentOk()) throw {message:"Ohne Zustimmung der Bibliothek (oder mit Widerspruch des Buchs) wird keine Sandbox angelegt."};
  const key = ohSandboxKey(), book = ohConsentBook();
  let pending = ohPendingGet(key, book), halfSandbox = "";
  if (pending && ohPendingExpired(pending)){
    // Ohne Task gibt es nichts mehr abzuwarten; die schon angelegte Sandbox bleibt verwendbar.
    if (!pending.task && pending.sandbox_id) halfSandbox = pending.sandbox_id;
    ohPendingDrop(key, book); pending = null;
  }
  if (pending){
    if (pending.kind === "start" || (pending.book && pending.book !== book))
      throw {message:"Für diese Bibliothek läuft noch ein Start für ein anderes Buch. Bitte warten; es wird keine zweite Sandbox angelegt.", pending:true, task:pending.task, sandbox_id:pending.sandbox_id};
    const run = await ohPendingResolve(key, book);
    if (run){
      ohAnchorSet(key, {conversation_id:run.id, sandbox_id:run.sandbox || pending.sandbox_id, at:Date.now(), source:"local"});
      OH_CHECK = Object.assign({}, OH_CHECK, {sandbox:"running", since:Date.now(), text:"Sandbox angelegt."}); ohCheckWrite(OH_CHECK);
      return {id:run.id, sandbox_id:run.sandbox || pending.sandbox_id};
    }
    // Ohne Task war der Start der Anker-Sitzung gescheitert: dieselbe Sandbox weiterverwenden, keine zweite anlegen.
    if (!pending.task && pending.sandbox_id) return ohSandboxAnchorStart(pending.sandbox_id, key, book);
    throw {message:"Die Sandbox wurde angelegt, aber die Anker-Sitzung ist noch nicht bestätigt. Bitte erneut prüfen; es wird keine zweite Sandbox angelegt.", pending:true, task:pending.task, sandbox_id:pending.sandbox_id};
  }
  if (halfSandbox) return ohSandboxAnchorStart(halfSandbox, key, book);
  const found = await ohAnchorFind();
  if (found.conflict) throw {message:"Mehrere verschiedene Sandbox-Anker gefunden. Bitte im Abschnitt OpenHands prüfen; es wird nichts neu angelegt.", conflict:true};
  if (found.anchor){ ohAnchorSet(key, found.anchor); return {id:found.anchor.conversation_id, sandbox_id:found.anchor.sandbox_id}; }
  if (ohQuotaBlocksNewSandbox()) throw {message:"Sandbox-Kontingent erschöpft: eine neue Sandbox ist heute gesperrt. Bestehende Sitzungen bleiben nutzbar."};
  await ohAiConfig();   // ohne Modell keine Sandbox anlegen, sonst bleibt sie ohne Anker zurück
  const info = await ohFetch("/api/v1/sandboxes", {method:"POST"});
  const sandbox_id = info && info.id;
  if (!sandbox_id) throw {message:"OpenHands hat keine Sandbox-Kennung zurückgegeben."};
  return ohSandboxAnchorStart(sandbox_id, key, book);
}
async function ohSandboxPause(opts){
  if (opts && opts.locked) return ohSandboxPauseLocked();
  return ohWithLock(() => ohSandboxPauseLocked());
}
async function ohSandboxPauseLocked(){
  const a = ohAnchorGet(ohSandboxKey()); if (!a || !a.sandbox_id) return false;
  const sessions = await ohSandboxSessionList(a.sandbox_id);
  const running = sessions.filter(s => ohRunning(s.execution_status || s.status));
  if (running.length && typeof confirm === "function" && !confirm("Es laufen noch " + running.length + " Sitzung(en) auf dieser Sandbox. Trotzdem pausieren?")) return false;
  await ohFetch("/api/v1/sandboxes/" + encodeURIComponent(a.sandbox_id) + "/pause", {method:"POST"});
  OH_CHECK = Object.assign({}, OH_CHECK, {sandbox:"paused", text:"Sandbox pausiert."}); ohCheckWrite(OH_CHECK); return true;
}
async function ohSandboxDelete(opts){
  if (opts && opts.locked) return ohSandboxDeleteLocked();
  return ohWithLock(() => ohSandboxDeleteLocked());
}
async function ohSandboxDeleteLocked(){
  const key = ohSandboxKey(), a = ohAnchorGet(key);
  if (!a || !a.sandbox_id) return false;
  const sessions = await ohSandboxSessionList(a.sandbox_id);
  const running = sessions.filter(s => ohRunning(s.execution_status || s.status));
  if (running.length && typeof confirm === "function" && !confirm("Es laufen noch " + running.length + " Sitzung(en) auf dieser Sandbox. Trotzdem verwerfen?")) return false;
  try { await ohFetch("/api/v1/sandboxes/" + encodeURIComponent(a.sandbox_id) + "?sandbox_id=" + encodeURIComponent(a.sandbox_id), {method:"DELETE"}); }
  catch (e){
    if (e && (e.status === 404 || e.status === 410))
      throw {message:"Die Sandbox war nicht auffindbar. Der Anker bleibt erhalten; bitte den Zustand prüfen und erst nach Bestätigung neu aufbauen.", status:e.status, keepAnchor:true};
    throw e;
  }
  ohAnchorDel(key); OH_CHECK = Object.assign({}, OH_CHECK, {sandbox:"none", since:0, text:"Sandbox verworfen."}); ohCheckWrite(OH_CHECK); return true;
}
/* „Neu initialisieren“ (#1413): harter Neustart aus jedem Zustand – ohne Anker, mit pausierter, fehlender oder
   hängender Sandbox. Die alte Sitzung bleibt lesbar, wird aber nicht mehr angesprochen; nichts aus der alten
   Sandbox wandert mit. Das Tageskontingent gilt weiter: es steht vor dem Klick, gesperrt wird nicht. */
async function ohSandboxRebuild(){
  return ohWithLock(async () => {
    if (!S.book) throw {message:"Bitte zuerst ein Buch öffnen."};
    await ohConsentLoad();
    if (!ohConsentOk()) throw {message:"Ohne Zustimmung der Bibliothek (oder mit Widerspruch des Buchs) wird nichts neu angelegt. Die Zustimmung wird im geöffneten Buch erteilt: Bucheinstellungen › Cloud-Übertragung (Buch)."};
    const key = ohSandboxKey(), book = ohConsentBook(), old = ohAnchorGet(key);
    const oldBooks = store.get(OH_BOOK_KEY), oldConv = store.get(OH_CONV_KEY);
    ohPendingClear(key, book);   // ein hängender Start (etwa „starting“) fällt weg
    const info = await ohFetch("/api/v1/sandboxes", {method:"POST"});
    const sandbox_id = info && info.id;
    if (!sandbox_id) throw {message:"OpenHands hat keine Sandbox-Kennung zurückgegeben. Der bisherige Anker bleibt erhalten."};
    ohAnchorDel(key); ohSessionForget();
    try {
      const run = await ohSandboxAnchorStart(sandbox_id, key, book);
      return {id:run.id, sandbox_id, previous:(old && old.sandbox_id) || ""};
    } catch (e) {
      if (old) ohAnchorSet(key, old);
      store.set(OH_BOOK_KEY, oldBooks || ""); store.set(OH_CONV_KEY, oldConv || "");
      throw e;
    }
  });
}
/* Nach der Anmeldung selbst verbinden (#1415): Anker serverseitig suchen, pausierte Sandbox fortsetzen.
   Angelegt wird nie von selbst (#1677): fehlt die Sandbox, nennen Kopfzeile und KI-Bereich das, und erst
   „Sandbox anlegen“ legt an – nach Rückfrage mit Bibliothek, Buch, Repository, Branch und Kosten. */
let OH_AUTO = {state:"", text:"", at:0}, OH_AUTO_RUN = null;
function ohAutoShow(){ const el = typeof $ === "function" ? $("setohauto") : null; if (el) el.textContent = OH_AUTO.text || ""; }
/* Kopfzeile mitziehen (#1487): der automatische Aufbau schreibt den Sandbox-Zustand fort und zeichnet die Kopfzeile neu.
   Sonst zeigt sie den Stand aus dem Gerätespeicher, etwa „schläft“, während die Sandbox längst läuft. */
function ohAutoSandbox(state){
  if (!state) return;
  OH_CHECK = Object.assign({}, OH_CHECK, {sandbox:state, since:state === "running" ? Date.now() : (OH_CHECK.since || 0)});
  ohCheckWrite(OH_CHECK);
  if (typeof kiHeaderRender === "function") kiHeaderRender();
}
function ohAutoConnect(opts){
  opts = opts || {};
  if (!S.owner || !S.repo) return Promise.resolve(OH_AUTO);   // #1746: die Bibliothek genügt, ein offenes Buch ist nicht nötig
  /* #1748: Auch ein Fehler sperrt den nächsten Versuch 60 s. Sonst startet jedes Rendern eine neue Anfragenserie. */
  if (!opts.force && OH_AUTO.at && Date.now() - OH_AUTO.at < 60000) return Promise.resolve(OH_AUTO);
  if (OH_AUTO_RUN) return OH_AUTO_RUN;   // ein Lauf zur Zeit, auch bei mehreren Ansichten
  const vorher = (OH_CHECK && OH_CHECK.sandbox) || "";   // #1749: Stand vor dem Lauf, falls er die Lampe auf „startet“ stellt
  OH_AUTO_RUN = ohAutoConnectRun()
    .catch(e => {
      OH_AUTO = {state:"error", text:errText(e) + " Die Bibliothek bleibt nutzbar.", at:Date.now()};
      if ((OH_CHECK && OH_CHECK.sandbox) === "starting") ohAutoSandbox(vorher && vorher !== "starting" ? vorher : "paused");
      else if (typeof kiHeaderRender === "function") kiHeaderRender();
      return OH_AUTO;
    })
    .then(r => { OH_AUTO_RUN = null; ohAutoShow(); return r; });
  return OH_AUTO_RUN;
}
/* #1746, #1820: Sobald der Anker verbunden ist, gleicht er den Arbeitsordner mit GitHub ab – und zwar
   vollständig, nicht nur mit `git fetch`. Der Befehl geht an die Laufzeit des Anker-Gesprächs
   (`docs/openhands-api-notes.md`, Handprobe 20.12.2026): er weckt sie, zählt als Aktivität, kostet keinen
   Modellaufruf. `gwAbgleichBefehl` holt, wählt den Branch und spult nur vor (`merge --ff-only`); bei
   ungespeicherten Änderungen oder auseinandergelaufenem Branch hält er an. Das Ergebnis steht in der
   Meldung, ein Fehlschlag bleibt nicht mehr still, und `force` liest nach einer Pause erneut. */
let OH_REPO_NEU = {id:"", at:0, text:""};
async function ohAnkerRepoNeu(anchor, opts){
  const o = opts || {}, id = String((anchor && anchor.conversation_id) || "");
  const branch = String(o.branch !== undefined ? o.branch : ((S && S.book && S.book.branch) || ""));
  if (!id || typeof gwAbgleichBefehl !== "function") return "";
  if (!gwAbgleichFaellig(OH_REPO_NEU, id, Date.now(), o.force)) return OH_REPO_NEU.text;
  let rec = null;
  try { rec = await ohSessionRecord(id); } catch (e) { return ""; }
  const url = String((rec && rec.conversation_url) || "").replace(/\/+$/, ""), sk = String((rec && rec.session_api_key) || "");
  if (!url || !sk) return "";   // Laufzeit steht noch nicht; der nächste Lauf der Verbindung versucht es erneut
  /* Grenze aus #1820: im Ordner wird nicht abgeglichen, solange dort ein Auftrag läuft. */
  if (!o.trotzLauf && typeof ohRunning === "function" && ohRunning(rec.execution_status)){
    const text = " Kein Abgleich: in dieser Sitzung läuft noch ein Auftrag.";
    OH_REPO_NEU = {id, at: Date.now(), text};
    return text;
  }
  let ausgabe = "";
  try {
    const r = await fetch(url + "/bash/execute_bash_command", {method:"POST", cache:"no-store",
      headers:{"X-Session-API-Key":sk, "Content-Type":"application/json"},
      body:JSON.stringify({command:gwAbgleichBefehl(branch), timeout:90})});
    const out = r && r.ok ? await r.json().catch(() => null) : null;
    ausgabe = String((out && (out.stdout || out.output)) || "");
    if (out && !ausgabe && out.stderr) ausgabe = String(out.stderr);
  } catch (e) { ausgabe = ""; }
  const ergebnis = gwAbgleichAuswertung(ausgabe);
  const text = " " + gwAbgleichText(ergebnis, {zeit:gwAbgleichZeit()});
  OH_REPO_NEU = {id, at: Date.now(), text};
  return text;
}
/* Für „Erneut versuchen“ in der Oberfläche: derselbe Anker, ohne Ruhezeit. */
function ohAnkerRepoNeuErneut(anchor){
  return ohAnkerRepoNeu(anchor, {force:true}).catch(() => "");
}
async function ohAutoRepoNeu(anchor){
  const zusatz = await ohAnkerRepoNeu(anchor);
  if (zusatz){ OH_AUTO = Object.assign({}, OH_AUTO, {text:OH_AUTO.text + zusatz}); ohAutoShow(); }
  return OH_AUTO;
}
async function ohAutoConnectRun(){
  if (!ohKey()){ OH_AUTO = {state:"off", text:"", at:Date.now()}; return OH_AUTO; }
  await ohConsentLoad();
  if (!ohConsentOk()){ OH_AUTO = {state:"off", text:"KI nicht verbunden: die Zustimmung der Bibliothek fehlt (Bibliothek-Einstellungen oder Bucheinstellungen › Cloud-Übertragung).", at:Date.now()}; return OH_AUTO; }
  const key = ohSandboxKey();
  const found = await ohAnchorFind();
  if (found.conflict){ OH_AUTO = {state:"conflict", text:"Zwei Sandbox-Anker für diese Bibliothek: es wird nichts angelegt. Bitte im Abschnitt OpenHands prüfen.", at:Date.now()}; return OH_AUTO; }
  const anchor = found.anchor || ohAnchorGet(key) || null;
  if (found.anchor) ohAnchorSet(key, found.anchor);   // der Server-Anker ist der richtige, auch auf dem zweiten Gerät
  if (anchor){
    const st = await ohSandboxState(anchor);
    if (st.sandbox_id && !anchor.sandbox_id){ anchor.sandbox_id = st.sandbox_id; ohAnchorSet(key, anchor); }
    if (st.state === "paused"){
      OH_AUTO = {state:"connecting", text:"Sandbox pausiert; wird fortgesetzt …", at:Date.now()}; ohAutoShow(); ohAutoSandbox("starting");
      let rr;
      try { rr = await ohSandboxResume(anchor.sandbox_id); }
      catch (e) { ohAutoSandbox("paused"); throw e; }   // #1749: die Lampe bleibt nicht auf „startet“ stehen
      OH_AUTO = {state:"connected", text:"Verbunden: pausierte Sandbox fortgesetzt.", at:Date.now()};
      ohAutoSandbox(rr && rr.state === "running" ? "running" : "starting");   // STARTING ist ehrlich blau, bis sie läuft
      return ohAutoRepoNeu(anchor);
    }
    if (st.state === "running"){ OH_AUTO = {state:"connected", text:"Verbunden: Sandbox läuft.", at:Date.now()}; ohAutoSandbox("running"); return ohAutoRepoNeu(anchor); }
    if (st.state !== "missing"){ OH_AUTO = {state:"unknown", text:"Sandbox-Zustand unbekannt; nichts geändert.", at:Date.now()}; return OH_AUTO; }
  }
  /* #1677: Hier entsteht keine Sandbox mehr. Ein verwaister Anker fällt weg, damit „Sandbox anlegen“ wirklich
     anlegt; Kopfzeile und KI-Bereich nennen die fehlende Sandbox, angelegt wird nur auf Klick. */
  const verwaist = !!anchor || !!(found.candidates || []).length;   // Anker da, Sandbox aber nicht mehr
  if (anchor) ohAnchorDel(key);
  if (ohQuotaBlocksNewSandbox()){ OH_AUTO = {state:"quota", text:"Sandbox-Kontingent erschöpft: es wird nichts Neues angelegt. Bestehende Sitzungen bleiben nutzbar.", at:Date.now()}; ohAutoSandbox("none"); return OH_AUTO; }
  OH_AUTO = {state:"none", text:(verwaist ? "Die Sandbox dieser Bibliothek ist nicht mehr vorhanden. " : "Keine Sandbox für diese Bibliothek. ")
    + "Angelegt wird nur auf Klick: „Sandbox anlegen“ nennt Bibliothek, Buch, Repository, Branch und Kosten.", at:Date.now()};
  ohAutoSandbox("none");
  return OH_AUTO;
}
/* #1509, Wahl F2 C als Netz: Eine lange unbenutzte Sandbox wird beim nächsten Start nach Rückfrage neu aufgebaut
   (Anker neu, ein Start kostet) – so räumt sich der alte Arbeitsordner mit der Sandbox ab. Ein Nein ändert nichts. */
const OH_STALE_DAYS = 14;
let OH_STALE_DECIDED = {id:"", at:0};   // eine Antwort je Sandbox und Stunde, damit ein Wiederholversuch nicht erneut fragt
function ohSandboxStaleDays(anchor){
  const zeit = v => (Number.isFinite(v) && v > Date.UTC(2020, 0, 1)) ? v : 0;   // 0/nonsense zählt als unbekannt
  const at = Math.max(zeit(anchor && anchor.at), zeit((ohSessionConv() || {}).at), zeit((ohCheckGet() || {}).since));
  return at ? Math.floor((Date.now() - at) / 86400000) : 0;
}
async function ohSandboxRebuildStale(){
  if (!S.book || !ohKey()) return false;   // ohne Buch und Schlüssel kein Netzaufruf
  await ohConsentLoad();
  if (!ohConsentOk()) return false;
  let anchor = ohAnchorGet(ohSandboxKey());
  if (!anchor) anchor = await ohAnchorResolve().catch(() => null);
  if (!anchor || !anchor.sandbox_id) return false;
  const tage = ohSandboxStaleDays(anchor);
  if (tage < OH_STALE_DAYS || typeof confirm !== "function") return false;
  const id = String(anchor.sandbox_id);
  if (OH_STALE_DECIDED.id === id && Date.now() - OH_STALE_DECIDED.at < 3600000) return false;
  const ja = !!confirm("Die Sandbox dieser Bibliothek wurde seit " + tage + " Tagen nicht benutzt. Neu aufbauen?\n\n" +
    "Der Anker wird neu gesetzt, der alte Arbeitsordner fällt mit der Sandbox weg. Ein Neustart verbraucht einen Tagesplatz und Guthaben; " +
    "die Buchinhalte bleiben im Repository.");
  OH_STALE_DECIDED = {id, at:Date.now()};
  if (!ja) return false;
  await ohSandboxRebuild();
  return true;
}
/* Auftrag: in die vorhandene Sitzung des Buchs senden, sonst eine neue starten (#1186).
   Eine Sitzung je Buch (`gw.ki.openhands.book`); der Anker bleibt Halter der Bibliotheks-Sandbox.
   Der Wiederholversuch bei der vorübergehenden Meldung (#1387) steht in der Anschlussschicht (#1390). */
async function ohStart(text, opts){
  /* #1509 F2 C: Der Neuaufbau nach langer Pause nimmt die Sperre selbst, deshalb steht er vor ihr. */
  return aiLaufMitWiederholung(async () => {
    await ohSandboxRebuildStale();
    return ohWithLock(() => ohStartLocked(text, opts));
  }, () => aiLaufOhLanded(), {prompt:String(text || "")});
}
async function ohStartLocked(text, opts){
  opts = opts || {};
  const msg = String(text || "").trim();
  if (!msg) throw {message:"Bitte den Auftrag eintragen."};
  if (!S.book) throw {message:"Ein OpenHands-Auftrag braucht ein geöffnetes Buch (Repository und Branch)."};
  await ohConsentLoad();
  if (!ohConsentOk()) throw {message:"Ohne Zustimmung startet nichts: Buchinhalte und der Auftrag gehen an OpenHands Cloud. Die Zustimmung wird im geöffneten Buch unter Bucheinstellungen › Cloud-Übertragung (Buch) erteilt und gilt für die Bibliothek; dieses Buch kann widersprechen."};
  const key = ohSandboxKey(), book = ohConsentBook();
  let pending = ohPendingGet(key, book);
  if (pending && ohPendingExpired(pending)){ ohPendingDrop(key, book); pending = null; }
  if (pending){
    if (pending.kind === "anchor")
      throw {message:"Die Sandbox-Anker-Sitzung wird noch angelegt. Bitte kurz warten; es wird kein zweiter Start gesendet.", pending:true, task:pending.task};
    if (pending.book && pending.book !== book)
      throw {message:"Für diese Bibliothek läuft noch ein Start für ein anderes Buch. Bitte warten; es wird kein zweiter Start gesendet.", pending:true, task:pending.task};
    const run = await ohPendingResolve(key, book);
    if (!run) throw {message:"Ein Start läuft noch. Bitte kurz warten; es wird kein zweiter Start gesendet.", pending:true, task:pending.task};
    return ohAdoptStart(run, {key, book, anchor:ohAnchorGet(key), sandbox_id:run.sandbox, profile:ohProfileGet(book)});
  }
  let profile = "", own = ohBookGet(book);
  const last = ohConv();
  if (!own && last && last.id && last.book === book) own = {conversation_id:last.id, sandbox_id:last.sandbox_id || "", at:last.at || 0, profile:last.profile || ""};
  if (!own || opts.newSession){
    const running = (await ohSessions().catch(() => [])).filter(s => ohRunning(s.status)).length;
    if (running >= 5) throw {message:"Es laufen bereits fünf Sitzungen. Bitte eine beenden oder warten."};
  }
  if (own && own.conversation_id && !opts.newSession){
    let rec = null;
    try { rec = await ohSessionRecord(own.conversation_id); } catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    if (rec){
      if (ohRunning(rec.execution_status) && !opts.forceNew)
        throw {message:"Für dieses Buch läuft noch eine Sitzung (" + rec.execution_status + "). Bitte warten oder eine neue Sitzung wählen.", running:true};
      if (!ohRunning(rec.execution_status)){
        await ohSend(own.conversation_id, msg, rec);
        const at = Date.now(), sid = rec.sandbox_id || own.sandbox_id || "", prof = own.profile || profile;
        ohBookSet(book, {conversation_id:own.conversation_id, sandbox_id:sid, at, profile:prof});
        ohConvWrite({id:own.conversation_id, book, at, sandbox_id:sid, profile:prof});
        ohProfileSet(book, prof); ohQuotaLoad(); ohCreditsLoad();
        return own.conversation_id;
      }
    } else ohBookDel(book);
  }
  const ownAnchor = own && own.conversation_id ? {conversation_id:own.conversation_id, sandbox_id:own.sandbox_id || "", at:own.at || 0} : null;
  const anchor = await ohAnchorResolve() || ownAnchor;
  if (!anchor && ohQuotaBlocksNewSandbox()) throw {message:"Sandbox-Kontingent erschöpft: eine neue Sandbox ist heute gesperrt. Bestehende Sitzungen bleiben nutzbar."};
  const ai = await ohAiConfig();
  profile = ai.llm_model;
  const body = {title:S.owner + "/" + S.repo, initial_message:{content:[{type:"text", text:msg}]}, selected_repository:S.owner + "/" + S.repo, llm_model:ai.llm_model};
  if (S.book.branch) body.selected_branch = S.book.branch;
  if (anchor && anchor.conversation_id){
    const st = await ohSandboxState(anchor).catch(() => null);
    if (st && st.sandbox_id && !anchor.sandbox_id){ anchor.sandbox_id = st.sandbox_id; ohAnchorSet(key, anchor); }
    if (!st || st.state === "none" || st.state === "missing") throw {message:"Die Sandbox dieses Buchs ist nicht mehr vorhanden. Bitte im Abschnitt OpenHands prüfen; es wird nichts neu angelegt."};
    if (st.state === "paused"){
      await ohSandboxResume(anchor.sandbox_id);
      const after = await ohSandboxState(anchor).catch(() => null);
      if (!after || (after.state !== "running" && after.state !== "starting"))
        throw {message:"Die Sandbox ist nach dem Fortsetzen nicht bereit (" + ohSandboxText(after && after.state) + "). Bitte erneut versuchen."};
    }
    body.source_conversation_id = anchor.conversation_id;
    /* #1509, Wahl F2 A: Buchsitzungen teilen den Ordner der Bibliothek (`same`, wie die Figurengespräche seit #1505).
       Mit `new` blieb je Sitzung ein eigener Ordner liegen, den `DELETE` der Sitzung nicht abräumt (V3). */
    body.sandbox_workspace = "same";
  }
  const repo = await ohRepoMeta();
  const started = await ohFetch("/api/v1/app-conversations", {method:"POST", body:JSON.stringify(body)});
  const tags = typeof ohTagsContext === "function" ? ohTagsContext({auftrag:"buchsitzung", rolle:"buch", model:ai.llm_model}) : null;
  const run = await ohWaitStart(started, {key, book, kind:"start", sandbox_id:anchor && anchor.sandbox_id, tags});
  if (!run.id) throw {message:"Die Sitzung startet noch. Bitte erneut prüfen; es wird kein zweiter Start gesendet.", pending:true, task:run.task, sandbox_id:run.sandbox};
  return ohAdoptStart(run, {key, book, anchor, sandbox_id:anchor && anchor.sandbox_id, profile, repo});
}

/* Beobachten: Sitzung des offenen Buchs, Ausführungsstatus, Verlauf, Kosten und Sitzungsfehler. */
async function ohStatus(){
  const c = ohSessionConv();
  if (!c) return {state:"none", text:"keine Sitzung", messages:[], own:false, book:"", error:"", cost:"", tokens:null, profile:""};
  try {
    const item = (await ohSessionRecord(c.id)) || {};
    const ev = await ohFetch("/api/v1/conversation/" + encodeURIComponent(c.id) + "/events/search?limit=50&sort_order=TIMESTAMP_DESC").catch(() => null);
    const events = ohEventList(ev), messages = ohHistory(events);
    const err = events.find(e => e && (e.kind === "ConversationErrorEvent" || e.type === "error"));
    const metrics = item.metrics || {};
    return {state:item.execution_status === "error" ? "err" : "ok", text:item.execution_status || "unbekannt", ui_url:item.conversation_ui_url || "",
      messages, own:c.own, book:c.book, error:err ? String(err.code || err.detail || "Fehler in der Sitzung") : "",
      cost:item.metrics ? ohCostText(metrics) : "", tokens:ohTokens(metrics), profile:c.profile || ""};
  } catch (e) { return {state:"err", text:(e && e.message) || "nicht erreichbar", messages:[], own:c.own, book:c.book, error:"", cost:"", tokens:null, profile:c.profile || ""}; }
}
/* Sitzungen der Bibliothek (gemeinsame Sandbox) mit Status und Buchzuordnung; Verwerfen betrifft nur diesen Browser. */
async function ohSessions(){
  const anchor = await ohAnchorResolve();
  if (!anchor || !anchor.sandbox_id) return [];
  const items = await ohSandboxSessionList(anchor.sandbox_id);
  return items.filter(c => c && (c.sandbox_id || (c.sandbox && c.sandbox.id)) === anchor.sandbox_id)
    .map(c => { const id = c.id || c.app_conversation_id; return {id, title:c.title || "", status:c.execution_status || c.status || "", at:c.created_at || 0, book:ohBookFor(id)}; });
}
function ohForget(id){
  const m = ohBooks(); Object.keys(m).forEach(k => { if (m[k] && m[k].conversation_id === id) delete m[k]; });
  store.set(OH_BOOK_KEY, JSON.stringify(m));
  const last = ohConv(); if (last && last.id === id) ohConvWrite(null);
  OH_SESSIONS = OH_SESSIONS.filter(s => s.id !== id);
}
/* Gesundheitsblock der Sandbox (#1251, Q417): frische Antworten von Sandbox, Anker-Sitzung und Repositories.
   Kein Cache, keine Reparatur: nur lesen und anzeigen. Secrets stehen nicht in den übernommenen Feldern. */
async function ohGesundheitLaden(){
  /* #1751: Der Block gehört zum geöffneten Buch. Ohne Buch gäbe es keinen Anker und der Block stünde rot auf
     „Gestört“ – ein Fehlbild ohne Fehler. Also gar nicht erst laden. */
  if (!S.book){ SW.daten = null; SW.msg = ""; SW.at = 0; SW.laeuft = false; return null; }
  SW.laeuft = true; SW.msg = "";
  try {
    const anchor = await ohAnchorResolve();
    if (!anchor){ SW.daten = swDaten(null, null, null, "none"); SW.at = Date.now(); return SW.daten; }
    const id = anchor.sandbox_id || "";
    let sb = null, hinweis = "";
    if (id){
      try { sb = await ohSandboxGet(id); }
      catch (e){ if (e && (e.status === 404 || e.status === 410)) hinweis = "missing"; else throw e; }
      if (!sb && !hinweis) hinweis = "missing";
    }
    let conv = null;
    if (anchor.conversation_id){
      const l = await ohFetch("/api/v1/app-conversations?ids=" + encodeURIComponent(anchor.conversation_id));
      conv = (Array.isArray(l) ? l : (l && (l.items || [])) || [])[0] || null;
    }
    SW.daten = swDaten(sb, conv, anchor, hinweis);
    SW.at = Date.now();
  } catch (e){ SW.msg = errText(e); SW.daten = null; }
  finally { SW.laeuft = false; SW.at = SW.at || Date.now(); }
  return SW.daten;
}
function ohBody(){
  const key = ohKey(), sess = ohSessionConv(), yes = ohConsentOk();
  const head = `<section class="card"><b>OpenHands (Cloud)</b><p class="dim" style="margin:6px 0">Ein Agenten-Lauf in einem eigenen Sandkasten, keine Modell-Verbindung: Schlüssel im Browser, nie sichtbar. Buchinhalte und Aufträge gehen an OpenHands Cloud; jede Sitzung verbraucht Guthaben. Die Zustimmung gilt für die Bibliothek, ein Buch kann widersprechen.</p>
    <table class="kv"><tr><td>Schlüssel<div class="dim">${key ? "gespeichert" : "kein Schlüssel"}</div></td><td><input type="password" id="oh-key" autocomplete="new-password" placeholder="neuer Schlüssel" style="width:100%">
    <div class="row" style="gap:6px;margin-top:4px"><button class="btn" data-act="set-oh-key-save">Speichern</button><button class="btn" data-act="set-oh-key-del">Löschen</button><button class="btn" data-act="set-oh-test">Verbindung testen</button></div></td></tr></table>
    <div id="setoh" class="dim" role="status" style="margin-top:6px"></div></section>`;
  const libConsent = ohConsentLib(), optOut = ohBookOptOut(), canWrite = ohConsentCanWrite();
  const libText = !libConsent ? "noch nicht erteilt" : libConsent.granted === true ? `erteilt${libConsent.granted_at ? " am " + esc(libConsent.granted_at) : ""}${libConsent.granted_by ? " von " + esc(libConsent.granted_by) : ""}` : `widerrufen${libConsent.revoked_at ? " am " + esc(libConsent.revoked_at) : ""}${libConsent.revoked_by ? " von " + esc(libConsent.revoked_by) : ""}`;
  const consent = `<p class="dim" style="margin:6px 0">Zustimmung der Bibliothek: <b>${libText}</b>. Sie gilt für alle Bücher; ein Buch kann nur widersprechen. Ohne Zustimmung der Bibliothek startet nichts.${S.book ? (optOut ? " Dieses Buch widerspricht der Cloud-Übertragung, für das offene Buch startet nichts." : " Das offene Buch widerspricht nicht.") : ""} ${S.book ? 'Den Widerspruch änderst du in <code>ghostwriter.yml</code>: <button class="link" data-act="ps-open-consent">Cloud-Übertragung (Buch)</button>' : 'Der Haken steht unter <button class="link" data-act="libset-zugang">Bibliothek-Einstellungen › Verbindungen</button>.'}</p>
      ${!yes ? `<p class="dim" style="margin:6px 0">${esc(ohConsentWhy())}${!libConsent && canWrite ? (S.book ? ' <button class="link" data-act="ps-open-consent">Zustimmung erteilen</button>' : ' <button class="link" data-act="libset-zugang">Zustimmung erteilen</button>') : ""}</p>` : ""}`;
  const sendLabel = sess && sess.own ? "Auftrag senden" : "Sitzung starten";
  const blocked = ohQuotaBlocksStart(), quota = ohQuotaBlocked(), reset = ohQuotaReset(OH_QUOTA);
  const quotaKnown = OH_SERVER_ANCHOR_KNOWN && OH_SERVER_ANCHOR_KEY === ohSandboxKey();
  const pending = ohPendingGet(ohSandboxKey(), ohConsentBook());
  const ai = SET.aiLib || {}, aiModel = ai.default_model ? (String(ai.default_provider || "") ? String(ai.default_provider) + "/" : "") + String(ai.default_model) : "";
  const quotaHint = quota ? `<p class="dim" role="status" style="margin:6px 0;color:var(--text-danger-strong)">Sandbox-Kontingent erschöpft${reset ? ", zurückgesetzt um " + esc(reset) : ""}. ${blocked ? "Eine neue Sandbox ist gesperrt; bitte später oder die Warteschlange nutzen." : quotaKnown ? "Bestehende Sitzungen bleiben nutzbar." : "Bestehende Sitzungen bleiben nutzbar; eine neue Sandbox wird beim Start geprüft."}</p>` : "";
  const pendingHint = pending ? `<p class="dim" role="status" style="margin:6px 0">Ein Start wartet noch (${esc(pending.status || "offen")}). <button class="link" data-act="set-oh-pending-clear">Wartenden Start aufheben</button></p>` : "";
  const start = `<section class="card"><b>Auftrag</b>${consent}${S.book ? `
    <p class="dim" style="margin:6px 0">Ein Auftrag geht in die vorhandene Sitzung dieses Buchs. Läuft dort noch einer, fragt die App nach. Eine neue Sitzung entsteht nur ohne Eintrag oder mit „Neue Sitzung“.</p>
    <p class="dim" style="margin:6px 0">Modell aus <code>ai.yml</code>: ${aiModel ? `<b>${esc(aiModel)}</b>` : '<b>keine Angabe</b> – der Start ist gesperrt, bis Verbindung und Modell in Einstellungen › KI gesetzt sind.'} Kein Schlüssel im Browser und keine <code>secrets</code> beim Start; die Sandbox-Laufzeit kostet Guthaben.</p>
    <label style="display:block;margin:6px 0;font-size:var(--font-13)">Auftrag <textarea id="oh-task" rows="3" placeholder="Was soll OpenHands tun?" style="width:100%"></textarea></label>
    <label style="display:block;margin:6px 0;font-size:var(--font-13)"><input type="checkbox" id="oh-new"> Neue Sitzung statt Senden</label>
    ${quotaHint}${pendingHint}<button class="btn" data-act="set-oh-start"${blocked ? " disabled" : ""}>${sendLabel}</button><div id="setohstart" class="dim" role="status" style="margin-top:6px"></div>` : '<p class="dim" style="margin:6px 0">Ein Auftrag braucht ein geöffnetes Buch (Repository und Branch). Die Sandbox der Bibliothek weckt die App schon vorher.</p>'}</section>`;
  const anchor = ohAnchorGet(ohSandboxKey()), chk = ohCheckGet() || OH_CHECK, sbState = chk.sandbox || (anchor ? "unknown" : "none");
  const sbLine = !yes ? "Zustimmung fehlt" : !anchor ? "keine Sandbox" : ohSandboxLabel() + ": " + (sbState === "none" || sbState === "unknown" ? "Zustand unbekannt" : ohSandboxWort(sbState)) + (chk.since ? ", seit " + esc(fmtTime(chk.since)) : "");
  /* #1413: „Neu initialisieren“ steht immer da – auch ohne Anker und ohne Zustimmung, nie gesperrt. */
  const reinit = S.book ? `<button class="btn" data-act="set-oh-sandbox-reinit">Neu initialisieren</button>${yes ? '<button class="link" data-act="set-oh-secure-first" title="Setzt „stop, gesichert übergeben“ in den Auftrag">Vorher sichern</button>' : ""}` : "";
  const sbButtons = (!yes ? "" : !anchor
    ? (S.book ? `<button class="btn" data-act="set-oh-sandbox-new"${quota ? " disabled" : ""}>Sandbox anlegen</button>` : "")
    : `<button class="btn" data-act="set-oh-sandbox-pause">Pausieren</button><button class="btn" data-act="set-oh-sandbox-del">Verwerfen</button>`) + reinit;
  const keineSandbox = yes && !anchor ? `<p role="status" style="margin:6px 0"><b>Keine Sandbox – anlegen?</b> ${S.book ? 'Der Knopf „Sandbox anlegen“ fragt vorher und nennt Bibliothek, Buch, Repository, Branch und Kosten (#1677).' : 'Angelegt wird im geöffneten Buch: <button class="link" data-act="set-open-library">Buch öffnen</button>; der Knopf fragt vorher und nennt Bibliothek, Buch, Repository, Branch und Kosten (#1677).'}</p>` : "";
  const check = `<section class="card"><b>Sandbox und Verbindungscheck</b><p class="dim" style="margin:6px 0">Sobald das Repository verbunden ist, prüft die App die Sandbox der Bibliothek: Anker lesen, Zustand holen, eine pausierte Sandbox fortsetzen – auch ohne geöffnetes Buch. Fehlt sie, wird nichts angelegt: „Sandbox anlegen“ fragt vorher und nennt Bibliothek, Buch, Repository, Branch und Kosten. Eine Sandbox gilt für alle Bücher der Bibliothek; alle Sitzungen teilen ihren Ordner, und im selben Ordner schreibt immer nur ein Gespräch. Eine seit 14 Tagen unbenutzte Sandbox wird beim nächsten Start nach Rückfrage neu aufgebaut. Ohne Zustimmung der Bibliothek oder mit Widerspruch des Buchs passiert nichts. „Neu initialisieren“ ist der Ausweg aus jedem Zustand: neue Sandbox, frischer Klon, der alte Anker fällt weg, die alte Sitzung bleibt lesbar; das Tageskontingent steht vorher im Hinweis, gesperrt wird nicht.</p>
    <table class="kv"><tr><td>Sandbox</td><td>${sbLine}</td></tr><tr><td>Zuletzt geprüft</td><td>${chk.at ? esc(fmtTime(chk.at)) : "–"}</td></tr><tr><td>Ergebnis</td><td>${esc(chk.text || "–")}</td></tr></table>
    ${keineSandbox}<div class="row" style="gap:6px">${sbButtons}<button class="btn" data-act="set-oh-check">Jetzt prüfen</button></div>
    ${S.book && typeof swBlockHtml === "function" ? swBlockHtml(SW.daten, {quota:ohQuotaText(OH_QUOTA), msg:SW.msg})
      : '<p class="dim" role="status" style="margin:6px 0">Der Gesundheitsblock gehört zum geöffneten Buch. <button class="link" data-act="set-open-library">Buch öffnen</button></p>'}
    ${OH_REINIT ? `<p class="dim" role="status" style="margin:6px 0">${esc(OH_REINIT)}</p>` : ""}
    ${OH_AUTO.text ? `<p class="dim" id="setohauto" role="status" style="margin:6px 0">${esc(OH_AUTO.text)}</p>` : ""}
    <div id="setohcheck" class="dim" role="status" style="margin-top:6px"></div><div id="setohsandbox" class="dim" role="status" style="margin-top:6px"></div></section>`;
  const rows = OH_SESSIONS.map(s => `<tr><td>${esc(s.book || s.title || s.id)}</td><td>${esc(s.status || "–")}</td><td>${s.at ? esc(fmtTime(s.at)) : "–"}</td><td><button class="btn" data-act="set-oh-forget" data-id="${esc(s.id)}">Verwerfen</button></td></tr>`).join("");
  const clean = `<section class="card"><b>Sitzungen und Ordner dieser Bibliothek</b><p class="dim" style="margin:6px 0">Alle Sitzungen der Bibliothek teilen einen Ordner. Verwerfen entfernt nur den Eintrag in diesem Browser; die Sitzung im Konto bleibt bestehen. Wird die Sandbox verworfen, verlieren alle Sitzungen ihre Sandbox.</p>
    <div class="row" style="gap:8px"><button class="btn" data-act="set-oh-sessions">Sitzungen laden</button></div>
    <p id="setohsessions" class="dim" role="status" style="margin:6px 0">${esc(OH_SESSIONS_MSG || "")}</p>
    ${typeof gwCleanText === "function" ? `<p class="dim" style="margin:6px 0">Gespräche sind flüchtig, die Buchinhalte bleiben im Repository. ${esc(gwCleanText())} Der Anker (Buchchat und Griff zur Sandbox) bleibt; Sandboxes und Sitzungssicherungen werden nie gelöscht.</p>
    <div class="row" style="gap:6px">${[30, 90, 180, 0].map(d => `<button class="btn" data-act="set-oh-clean-days" data-days="${d}"${gwCleanDays() === d ? ' aria-pressed="true"' : ""}>${d ? d + " Tage" : "nie"}</button>`).join("")}<button class="btn" data-act="set-oh-clean-run">Jetzt aufräumen</button></div>
    <p id="setohclean" class="dim" role="status" style="margin:6px 0">${esc(gwCleanMessage() || "")}</p>` : ""}
    ${rows ? `<table class="kv"><tr><td class="dim">Buch</td><td class="dim">Status</td><td class="dim">Gestartet</td><td></td></tr>${rows}</table>` : ""}</section>`;
  return head + check + start + clean;
}
function ohWatchCard(){
  const sess = ohSessionConv();
  const msgs = (sess ? (OH_LAST.messages || []) : []).map(m => m.kind === "message"
    ? `<tr><td class="dim">${esc(m.from)}</td><td>${esc(m.text.slice(0, 400))}</td></tr>`
    : `<tr><td class="dim">·</td><td class="dim">${esc(m.text)}</td></tr>`).join("");
  const sessLine = !sess ? "Noch keine Sitzung gestartet."
    : (sess.own ? "Sitzung zum offenen Buch" : "Letzte Sitzung (nicht zum offenen Buch)") + ", gestartet am " + esc(fmtTime(sess.at)) + (sess.book ? " für " + esc(sess.book) : "") + (sess.profile ? " · Modell " + esc(sess.profile) : "");
  const errRow = OH_LAST.error ? `<tr><td class="dim">Sitzungsfehler</td><td>${esc(OH_LAST.error)}</td></tr>` : "";
  const warnRow = OH_LAST.warn ? `<tr><td class="dim">Hinweis</td><td>${esc(OH_LAST.warn)}</td></tr>` : "";
  const costRows = `<tr><td>Kosten dieser Sitzung</td><td>${esc(OH_LAST.cost || "–")}</td></tr><tr><td>Guthaben</td><td id="ohcredits">${esc(ohCreditText(OH_CREDITS))}</td></tr>`;
  return `<section class="card"><b>Sitzung beobachten</b><p class="dim" style="margin:6px 0">${sessLine}</p>
    <table class="kv"><tr><td>Status</td><td id="oh-status">${esc(OH_LAST.text || "–")}</td></tr>${errRow}${warnRow}${costRows}${msgs}</table>
    <div class="row" style="gap:8px"><button class="btn" data-act="set-oh-refresh">Neu laden</button><button class="btn" data-act="set-oh-credits">Kosten und Guthaben neu laden</button>${sess && OH_LAST.ui_url ? `<a class="btn" href="${esc(OH_LAST.ui_url)}" target="_blank" rel="noopener">Sitzung öffnen</a>` : ""}</div>
    <p class="dim" style="margin:6px 0">Geteilt wird nur der Verweis auf die Oberfläche (<code>conversation_ui_url</code>), nie der Sitzungsschlüssel. Das Modell kommt aus <code>ai.yml</code>; die Sandbox-Laufzeit wird als Guthaben abgerechnet.</p></section>`;
}
const OH_LAST = {text:"", messages:[], ui_url:"", error:"", warn:"", cost:"", tokens:null, profile:"", sandbox_id:""};
let OH_CHECK = ohCheckGet() || {state:"none", text:"noch nicht geprüft", at:0, book:""};
let OH_SESSIONS = [], OH_SESSIONS_MSG = "", OH_REINIT = "";
let OH_CREDITS = null, OH_QUOTA = null, OH_SENDING = false;

/* Wer ausführt (Executor), ist keine Anbietername (#1305): OpenHands führt Agentenläufe in einer Sandbox aus,
   der lokale Server und das Browser-Modell antworten selbst. Diese Werte gehören nicht in die Verbindungsliste. */
const KI_EXECUTOR_NAMES = ["chat", "native"];
const KI_EXECUTORS = {
  openhands: {name:"OpenHands Cloud", text:"Agentenlauf in einer Sandbox; Modellkennung wie openhands/deepseek-v4.1-flash. Schlüssel und Sandbox im Abschnitt OpenHands."},
  server: {name:"OpenAI-kompatibler Server", text:"Adresse und Modellname im Abschnitt Lokaler Server oder als ai.local_server der Bibliothek."},
  browser: {name:"Modell im Browser", text:"Läuft auf diesem Gerät, ohne Netz; Buchtext verlässt das Gerät nicht."}
};
function kiModelProviderIds(){
  const extra = (S.cfg && S.cfg.ai_providers && S.cfg.ai_providers.available) || [];
  return [...new Set([...Object.keys(KI_PROVIDERS), ...Object.keys(KI_AGENT_PROVIDERS), ...extra].filter(id => id && !KI_EXECUTOR_NAMES.includes(id)))];
}
function kiProviderIds(){ return kiModelProviderIds(); }
/* #1428: Modellfeld. Sind für den Anbieter Modelle geholt (SET.accessModels), erscheint eine Auswahl mit dem aktuellen Wert
   vorausgewählt; daneben bleibt ein Feld für eine eigene Kennung (Eingabe geht vor). Ohne Liste bleibt es beim Freitextfeld. */
function kiModelField(prov, cur, cls){
  const c = cls ? ` class="${cls}"` : "", list = (SET.accessModels || {})[prov] || [], val = String(cur || "");
  if (!list.length) return `<input id="ki-model"${c} type="text" value="${esc(val)}" placeholder="Modellname" style="width:100%">`;
  const opts = [...new Set([val, ...list].filter(Boolean))];
  return `<select id="ki-model-sel"${c} style="width:100%"><option value="">– Modell wählen –</option>${opts.map(m => `<option value="${esc(m)}"${m === val ? " selected" : ""}>${esc(m)}</option>`).join("")}</select>`
    + `<input id="ki-model"${c} type="text" value="" placeholder="oder eigene Kennung eintragen" style="width:100%;margin-top:4px">`;
}
function kiModelBox(prov, cur, cls){ return `<span id="ki-model-box" style="display:block">${kiModelField(prov, cur, cls)}</span>`; }
function kiModelValue(){
  const t = (($("ki-model") || {}).value || "").trim(); if (t) return t;
  return (($("ki-model-sel") || {}).value || "").trim();
}
function kiProviderOptions(want){
  const p = kiProvider(), ids = kiModelProviderIds(), pick = want === undefined ? p.provider : want, cur = ids.includes(pick) ? pick : "";
  const head = cur ? "" : `<option value="" selected>– KI-Verbindung wählen –</option>`;
  return head + ids.map(id => `<option value="${esc(id)}"${id === cur ? " selected" : ""}>${esc(kiProviderName(id))}</option>`).join("");
}
function kiAccessRaw(){ const a = (SET.aiLib || {}).accesses; return a && typeof a === "object" && !Array.isArray(a) ? a : {}; }
/* Angelegte, noch nicht gespeicherte Verbindungen und zum Löschen vorgemerkte Kennungen (#1709).
   Beides lebt nur in dieser Sitzung; gespeichert wird erst mit „Verbindungen speichern“. */
function kiAccessExtra(){ return Array.isArray(SET.accessExtra) ? SET.accessExtra : []; }
function kiAccessGone(){ return Array.isArray(SET.accessGone) ? SET.accessGone : []; }
/* Verbindungen der Bibliothek als Liste (#1709): die vier festen Arten und der eingebaute eigene Server
   stehen immer da, weitere OpenAI-kompatible kommen aus ai.yml (Schlüssel = freie Kennung) oder aus dem
   Anlegen. Die Übernahme der alten fünf Zugänge ist wiederholbar: fehlt `type`, `name` oder `position`,
   leitet die App sie hier ab; der bisherige Hauptzugang (`boss`) bekommt Position 1. Nichts wird dabei
   geschrieben. */
function kiAccessRows(){
  const raw = kiAccessRaw(), gone = kiAccessGone(), extra = kiAccessExtra(), rows = [];
  const pos = id => { const p = Number((raw[id] || {}).position); return p > 0 ? p : 0; };
  for (const def of KI_ACCESS_TYPES){
    if (gone.includes(def.id)) continue;
    const c = raw[def.id] || {};
    /* Altform: die Adresse des eigenen Servers stand auch in ai.local_server (#1303). */
    const alt = def.id === "local" ? String(((SET.aiLib || {}).local_server || {}).url || "") : "";
    rows.push({id:def.id, type:def.type, once:def.once, name:String(c.name || def.name), model:String(c.model || def.model || ""),
      key_name:String(c.key_name || def.key_name || ""), base_url:String(c.base_url || alt || def.base_url || ""),
      limit_runs:c.limit_runs, limit_eur:c.limit_eur,
      boss:c.boss === true, position:pos(def.id), def});
  }
  for (const [id, c] of Object.entries(raw)){
    if (KI_ACCESS_TYPES.some(d => d.id === id) || gone.includes(id) || !c || typeof c !== "object") continue;
    rows.push({id, type:String(c.type || "openai_compatible"), once:false, deletable:true, name:String(c.name || id), model:String(c.model || ""),
      key_name:String(c.key_name || "LOCAL_API_KEY"), base_url:String(c.base_url || ""),
      limit_runs:c.limit_runs, limit_eur:c.limit_eur, boss:c.boss === true, position:pos(id)});
  }
  for (const x of extra){
    if (gone.includes(x.id) || rows.some(r => r.id === x.id)) continue;
    rows.push({id:x.id, type:"openai_compatible", once:false, deletable:true, name:String(x.name || x.id), model:"", key_name:"LOCAL_API_KEY",
      base_url:"", boss:false, position:0});
  }
  /* Ohne Position entscheidet die Reihenfolge: der bisherige Hauptzugang zuerst, dann Katalog und Datei. */
  return rows.map((r, i) => Object.assign(r, {sort:r.position || (r.boss ? 0 : 1000 + i)}))
    .sort((a, b) => a.sort - b.sort).map((r, i) => Object.assign(r, {platz:i + 1}));
}
/* Eine OpenAI-kompatible Verbindung anlegen: freie Kennung, Name vorschlagen, nichts schreiben (#1709). */
function kiAccessAdd(){
  const used = new Set([...KI_ACCESS_TYPES.map(d => d.id), ...Object.keys(kiAccessRaw()), ...kiAccessExtra().map(x => x.id)]);
  let n = 2; while (used.has("compat-" + n)) n++;
  SET.accessExtra = [...kiAccessExtra(), {id:"compat-" + n, name:"OpenAI-kompatibel " + n}];
  return librarySettingsView("zugang");
}
/* Löschen betrifft nur angelegte Verbindungen; die vier festen Arten schaltet man aus (#1709). */
function kiAccessDel(id){
  if (KI_ACCESS_TYPES.some(d => d.id === id)) throw {message:"Die vier festen Verbindungen lassen sich nur ausschalten, nicht löschen."};
  if (!confirm("Verbindung „" + id + "“ löschen? Gespeichert wird erst mit „Verbindungen speichern“.")) return librarySettingsView("zugang");
  SET.accessExtra = kiAccessExtra().filter(x => x.id !== id);
  SET.accessGone = [...new Set([...kiAccessGone(), id])];
  return librarySettingsView("zugang");
}
/* Bekannte Felder in ai.yml (#1379): das Schema ist die Quelle; die Liste hier ist nur der Rückfall,
   wenn es nicht lesbar ist (ein Test hält beide gleich). Altfelder werden beim Speichern übergangen und benannt. */
const KI_AI_KNOWN_FALLBACK = ["default_provider", "default_model", "accesses", "cloud_consent", "providers", "local_server", "roles", "limits"];
function kiAiKnownFields(schema){
  const props = schema && schema.properties && schema.properties.ai && schema.properties.ai.properties;
  const keys = props && typeof props === "object" ? Object.keys(props) : [];
  return keys.length ? keys : KI_AI_KNOWN_FALLBACK.slice();
}
function kiAiRebuild(old, known){
  const src = old && typeof old === "object" && !Array.isArray(old) ? old : {}, ai = {}, skipped = [];
  for (const k of Object.keys(src)){ if (known.includes(k)) ai[k] = src[k]; else skipped.push(k); }
  return {ai, skipped};
}
/* Wirksame Verbindungen der Bibliothek als Liste (#1709): Position 1 ist der Chef. */
function kiAccessList(){
  const raw = kiAccessRaw(), ai = SET.aiLib || {}, legacy = String(ai.default_provider || "").trim();
  return kiAccessRows().map((r, i) => {
    const c = raw[r.id] || {}, hit = legacy === r.id;
    return Object.assign({}, r, {
      enabled: c.enabled === true || (c.enabled !== false && hit),
      model: String(c.model || (hit ? ai.default_model || "" : "") || r.model || ""),
      boss: i === 0, position: r.platz});
  });
}
/* Art einer Verbindung: neu steht sie in ai.yml (`type`), alt ergibt sie sich aus der Kennung (#1709). */
function kiAccessType(c){ return String((c && c.type) || (c && c.id === "local" ? "openai_compatible" : (c && c.id) || "openai_compatible")); }
function kiAccessStatus(c){
  if (!c.enabled) return {tone:"aus", text:"aus"};
  if (kiAccessType(c) === "openai_compatible" && c.base_url) return {tone:"ok", text:"Server eingetragen"};
  if (kiKeySet(c.key_name)) return {tone:"ok", text:"Schlüssel gesetzt"};
  return {tone:"warn", text:"Schlüssel fehlt"};
}
function kiAccessCard(){
  return `<section class="card"><b>KI-Verbindungen der Bibliothek</b><p class="dim" style="margin:6px 0">Die vier festen Verbindungen – OpenHands, Anthropic, Google, OpenAI – und beliebig viele OpenAI-kompatible (eigener Server, Open WebUI, Ollama). Je Verbindung Modell und <code>KEY_NAME</code>, bei OpenAI-kompatiblen zusätzlich die Adresse. Die <b>Position</b> bestimmt die Reihenfolge: 1 wird zuerst versucht. Der Schlüsselwert liegt nur im Browser, nie im Repository. Serie und Buch sehen dieselben Zeilen; die Serie überschreibt einzelne Felder, das Buch nur Verbindung und Modell.</p>
    ${kizTabelle({level:"library", defs:kiAccessRows(), eigen:kiAccessRaw(), prefix:"ki-access", models:SET.accessModels, status:kiAccessStatus})}
    <div class="row" style="gap:6px;margin-top:8px"><button class="btn" data-act="ki-access-add">OpenAI-kompatible Verbindung hinzufügen</button><button class="btn pri" data-act="ki-access-save">Verbindungen speichern</button></div><div id="setkiaccess" class="dim" role="status" style="margin-top:6px"></div></section>`;
}
/* ---------- Serie und Buch: dieselben Zeilen (#1440, Q346) ----------
   Die Serie überschreibt einzelne Felder in series/<id>/series.yml (ai.accesses, ai.default_provider); fehlt ein
   Schlüssel, gilt die Bibliothek, ausdrücklich leer heißt „nichts“. Das Buch zeigt die wirksamen Werte mit Herkunft
   und überschreibt wie bisher nur Verbindung und Modell (ghostwriter.yml, ai_providers.default). */
function kiSeriesAi(){ const a = SET.aiSeries || {}; return a.ai && typeof a.ai === "object" && !Array.isArray(a.ai) ? a.ai : {}; }
function kiSeriesCard(){
  const sid = kiSeriesId();
  if (!sid) return `<section class="card"><b>KI-Verbindungen der Serie</b><p class="dim" style="margin:6px 0">Keine Serie geöffnet. Öffne eine Serie, um ihre Verbindungen zu sehen; ohne Serie gilt der Bibliotheksstandard.</p></section>`;
  const geerbt = kizReihen(kiAccessRows(), kiAccessRaw(), {});
  return `<section class="card"><b>KI-Verbindungen der Serie „${esc(sid)}“</b><p class="dim" style="margin:6px 0">Dieselben Zeilen wie in der Bibliothek. „erben“ übernimmt den Wert der Bibliothek; „aus“ heißt: die Serie nutzt diese Verbindung nicht. Gespeichert wird in <code>series/${esc(sid)}/series.yml</code> unter <code>ai</code>.</p>
    ${kizTabelle({level:"series", defs:kiAccessRows(), eigen:kiSeriesAi().accesses || {}, geerbt, prefix:"ki-ser", models:SET.accessModels, status:kiAccessStatus})}
    <button class="btn pri" data-act="ki-series-save">Verbindungen der Serie speichern</button><div id="setkiseries" class="dim" role="status" style="margin-top:6px"></div></section>`;
}
function kiSeriesLesen(){
  return id => { const el = $(id); return el ? (el.type === "checkbox" ? !!el.checked : String(el.value || "")) : ""; };
}
async function kiSaveSeriesAccesses(){
  const sid = kiSeriesId(); if (!sid) throw {message:"Keine Serie geöffnet; nichts gespeichert."};
  needWrite(); const denied = typeof roleWhy === "function" ? roleWhy("series.update") : ""; if (denied) throw {message:denied};
  if (!GW_PORTS.series || typeof GW_PORTS.series.aiSave !== "function") throw {message:"Serien lassen sich hier nicht speichern."};
  const rows = kiAccessRows(), geerbt = kizReihen(rows, kiAccessRaw(), {});
  const werte = kizWerte({level:"series", defs:rows, geerbt, prefix:"ki-ser", leser:kiSeriesLesen()});
  const block = kizBlock(rows, werte, geerbt);
  const w = kizWirksam(kizReihen(rows, werte, geerbt), rows);
  if (!confirm("KI-Verbindungen der Serie „" + sid + "“ speichern?\n\n" + rows.map(d => {
      const row = werte[d.id] || {};
      const state = row.enabled === undefined ? "erbt" : row.enabled ? "an" : "aus";
      return d.name + ": " + state + (row.model ? ", " + row.model : "");
    }).join("\n") + "\n\nDie Änderung wird als Commit in series/" + sid + "/series.yml geschrieben; Schlüsselwerte bleiben auf diesem Gerät.")) return;
  await GW_PORTS.series.aiSave(sid, block);
  const leer = !Object.keys(block.accesses).length && !block.default_provider;
  if (leer){ const rest = Object.assign({}, SET.aiSeries || {}); delete rest.ai; SET.aiSeries = rest; }
  else SET.aiSeries = Object.assign({}, SET.aiSeries || {}, {ai:block});
  S.msg = {kind:"ok", html:`<b>KI-Verbindungen der Serie „${esc(sid)}“ gespeichert.</b> Wirksam: ${w ? esc(w.name) + (w.model ? " · " + esc(w.model) : "") + (w.id === "local" && w.base_url ? " · " + esc(w.base_url) : "") : "keine Verbindung"}.`};
  return librarySettingsView("ki");
}
function kiKeyNamesCard(){
  const names = [...new Set([...kiAccessRows().map(d => d.key_name), ...Object.keys(kiKeys())])].filter(Boolean).sort();
  const rows = names.map(n => `<tr><td><code>${esc(n)}</code></td><td>${kiKeySet(n) ? "gesetzt" : "nicht gesetzt"}</td><td><button class="btn" data-act="set-ki-key-del" data-id="${esc(n)}">Löschen</button></td></tr>`).join("");
  return `<section class="card"><b>Weitere Schlüssel</b><p class="dim" style="margin:6px 0">Zentrale Ablage auf diesem Gerät. Die KI-Verbindungen verweisen nur auf den <code>KEY_NAME</code>; Werte werden nie angezeigt und nie ins Repository geschrieben. Die vier festen Dienste haben ihr eigenes Feld oben; hier steht ein weiterer <code>KEY_NAME</code> für eigene Verbindungen.</p>
    <table class="kv">${rows}</table>
    <div class="row" style="gap:6px;margin-top:8px"><input id="ki-key-name" placeholder="KEY_NAME" style="min-width:180px"><input id="ki-key-value" type="password" autocomplete="new-password" placeholder="neuer Wert" style="min-width:180px"><button class="btn" data-act="lib-key-save">Speichern</button></div>
    <div id="setkeyname" class="dim" role="status" style="margin-top:6px"></div></section>`;
}
function kiAccessModelUrl(c){
  const type = kiAccessType(c);
  if (type === "openai_compatible") return kiOpenAiBase(c.base_url) + "/v1/models";
  if (type === "openhands") return "https://app.all-hands.dev/api/v1/settings";   // #1362: /api/v1/models gibt es bei OpenHands nicht
  if (type === "anthropic") return "https://api.anthropic.com/v1/models";
  if (type === "google") return "https://generativelanguage.googleapis.com/v1beta/models";
  return "https://api.openai.com/v1/models";
}
/* OpenHands kennt keine Modellliste; die Modelle stehen in den LLM-Profilen der Einstellungen (llm_profiles.profiles[*].model). */
function kiOhProfileModels(b){
  const pr = b && b.llm_profiles && b.llm_profiles.profiles;
  const items = Array.isArray(pr) ? pr : pr && typeof pr === "object" ? Object.values(pr) : [];
  return items.map(x => x && x.model).filter(Boolean);
}
/* Meldung zu „Modelle holen“ gehört zur Verbindung (#1362): eigener Platz in der Zeile, sonst das Feld des Abschnitts. */
const kiAccessMsgEl = id => $("ki-access-msg-" + id) || $("ki-ser-msg-" + id) || $("setkiaccess") || $("setkiseries");
async function kiFetchAccessModels(id){
  const c = kiAccessList().find(x => x.id === id); if (!c) throw {message:"Unbekannte Verbindung."};
  const type = kiAccessType(c), key = kiKeyValue(c.key_name);
  if (!key && type !== "openai_compatible") throw {message:"Für " + c.name + " fehlt der Schlüssel " + c.key_name + "."};
  let url = kiAccessModelUrl(c), headers = {"Accept":"application/json"};
  if (type === "anthropic") headers["x-api-key"] = key, headers["anthropic-version"] = "2023-06-01";
  else if (type === "google") url += (url.includes("?") ? "&" : "?") + "key=" + encodeURIComponent(key);
  else if (key) headers.Authorization = "Bearer " + key;
  const r = await fetch(url, {headers, cache:"no-store"});
  if (!r.ok) throw {message:"Modellliste nicht erreichbar (HTTP " + r.status + ")."};
  /* #1362: Antwort kann HTML sein (falscher Pfad, Anmeldeseite); dann klare Meldung statt „Unexpected token '<'“. */
  const b = await r.json().catch(() => { throw {message:"Die Modellliste von " + c.name + " ist keine gültige Antwort (kein JSON). Adresse und Schlüssel prüfen."}; });
  const raw = type === "openhands" ? kiOhProfileModels(b) : ((b && (b.data || b.models || b.items)) || []);
  const list = [...new Set((Array.isArray(raw) ? raw : []).map(x => String(typeof x === "string" ? x : (x && (x.id || x.name || x.model)) || "").replace(/^models\//, "")).filter(Boolean))];
  if (!list.length) throw {message:"Die Verbindung hat keine Modelle geliefert."};
  SET.accessModels = Object.assign({}, SET.accessModels || {}, {[id]:list});
  S.msg = {kind:"ok", html:`<b>${esc(c.name)}:</b> ${list.length} Modelle geladen.`};
  return S.view === "library-settings" ? librarySettingsView("zugang") : undefined;
}
async function kiSaveAccesses(){
  needWrite(); const denied = typeof roleWhy === "function" ? roleWhy("project.providers.update") : ""; if (denied) throw {message:denied};
  const rows = kiAccessRows(), gelesen = [];
  for (const r of rows){
    const on = !!(($("ki-access-on-" + r.id) || {}).checked), model = (($("ki-access-model-" + r.id) || {}).value || "").trim();
    const key = (($("ki-access-key-" + r.id) || {}).value || "").trim().toUpperCase();
    if (key && !/^[A-Z][A-Z0-9_]*$/.test(key)) throw {message:`KEY_NAME für ${r.name} ist ungültig: ${key}`};
    const name = (($("ki-access-name-" + r.id) || {}).value || "").trim() || r.name;
    const e = {enabled:on, model, key_name:key || r.key_name, type:r.type, position:r.platz};
    /* Tageslimit je Verbindung (#1711): leer heißt kein Limit; eigene Server brauchen keins. */
    const lr = Number((($("ki-access-run-" + r.id) || {}).value || "").trim());
    const le = Number(String((($("ki-access-eur-" + r.id) || {}).value || "").trim()).replace(",", "."));
    e.limit_runs = lr > 0 ? Math.round(lr) : null;
    e.limit_eur = Number.isFinite(le) && le > 0 ? Math.round(le * 100) / 100 : null;
    if (r.type === "openai_compatible"){
      const u = (($("ki-access-url-" + r.id) || {}).value || "").trim();
      if (u) e.base_url = u; else if (r.base_url) e.base_url = r.base_url;
      e.name = name;
    }
    if (!e.key_name) throw {message:`Für ${name} fehlt der KEY_NAME.`};
    if (r.type === "openai_compatible" && !e.base_url) throw {message:`Für ${name} fehlt die Adresse des Servers.`};
    const pos = Number((($("ki-access-pos-" + r.id) || {}).value || "").trim());
    gelesen.push({id:r.id, e, platz:pos > 0 ? Math.round(pos) : r.platz});
  }
  /* Position bestimmt die Reihenfolge: sortieren und lückenlos 1..n vergeben (#1709). */
  gelesen.sort((a, b) => a.platz - b.platz);
  gelesen.forEach((g, i) => { g.e.position = i + 1; });
  const raw = {};
  for (const g of gelesen) raw[g.id] = g.e;
  const boss = gelesen.find(g => g.e.enabled) || null;
  /* `boss` bleibt als Altform in der Datei: die erste eingeschaltete Verbindung, also Position 1 (#1322a, #1709). */
  if (boss) raw[boss.id].boss = true;
  if (!confirm("KI-Verbindungen der Bibliothek speichern?\n\n" + gelesen.map(g => `${g.e.position}. ${g.e.name || g.id}: ${g.e.enabled ? "an" : "aus"}${g.e.model ? ", " + g.e.model : ""}${g.e.base_url ? ", " + g.e.base_url : ""}${g.e.limit_runs ? ", " + g.e.limit_runs + " Läufe/Tag" : ""}${g.e.limit_eur ? ", ≈ " + String(g.e.limit_eur).replace(".", ",") + " €/Tag" : ""}${g.e.boss ? " (Chef)" : ""}`).join("\n") + "\n\nDie Änderung wird als Commit in ai.yml auf dem Standard-Branch geschrieben. Schlüsselwerte bleiben auf diesem Gerät.")) return;
  const branch = await defaultBranch(), cur = await getFile("ai.yml", branch, true).catch(() => null);
  const data = (cur && window.jsyaml.load(cur.text || "")) || {};
  const schema = JSON.parse((await getFile("schemas/ai.schema.json", branch, true)).text);
  const old = data.ai && typeof data.ai === "object" && !Array.isArray(data.ai) ? data.ai : (SET.aiLib || {});
  const built = kiAiRebuild(old, kiAiKnownFields(schema)), ai = built.ai;
  ai.accesses = raw;
  if (boss){ ai.default_provider = boss.id; if (boss.e.model) ai.default_model = boss.e.model; }
  else { ai.default_provider = ""; }
  if (raw.local && raw.local.base_url) ai.local_server = {url:raw.local.base_url, model:raw.local.model};
  data.ai = ai;
  const text = window.jsyaml.dump(data, {lineWidth:-1, noRefs:true, sortKeys:false});
  const errors = []; psCheck(schema, data, "ai", errors);
  if (errors.length) throw {message:"KI-Verbindungen nicht gespeichert: " + errors.join("; ")};
  const diff = changed({"ai.yml":text}, {"ai.yml":(cur && cur.text) || ""});
  if (!diff.length){ S.msg = {kind:"info", html:"Keine Änderung – nichts gespeichert."}; return librarySettingsView("zugang"); }
  await commitDefault(diff, "KI-Verbindungen der Bibliothek geändert", "project.providers.update");
  aiLibSet(ai);
  SET.accessExtra = []; SET.accessGone = [];
  const skipped = built.skipped.length ? ` Übergangen (unbekannte Felder in <code>ai.yml</code>): ${built.skipped.map(k => `<code>${esc(k)}</code>`).join(", ")}.` : "";
  S.msg = {kind:"ok", html:"<b>KI-Verbindungen gespeichert.</b> <code>ai.yml</code> ist auf dem Standard-Branch; Schlüsselwerte bleiben auf diesem Gerät." + skipped};
  return librarySettingsView("zugang");
}
function kiExecutors(){
  const server = kiProxy(), web = typeof MDL !== "undefined" && MDL.pipe && MDL.loaded, key = ohKey();
  return [
    {id:"openhands", ready:!!key, note:key ? "Schlüssel gespeichert" : "kein Schlüssel"},
    {id:"server", ready:!!server, note:server ? server.url : "nicht eingerichtet"},
    {id:"browser", ready:!!web, note:web ? "Modell geladen" : "kein Modell geladen"}
  ].map(e => Object.assign({}, KI_EXECUTORS[e.id], e));
}
function kiExecutorCard(){
  const rows = kiExecutors().map(e => `<tr><td>${esc(e.name)}<div class="dim">${esc(e.text)}</div></td><td>${e.ready ? "bereit" : "nicht eingerichtet"}<div class="dim">${esc(e.note)}</div></td></tr>`).join("");
  return `<section class="card"><b>Ausführender Dienst</b><p class="dim" style="margin:6px 0">Der ausführende Dienst sagt, wer einen Lauf ausführt. OpenHands ist zugleich eine KI-Verbindung; die Verbindungen stehen unten im Register.</p><table class="kv">${rows}</table></section>`;
}
/* Alte Werte bleiben stehen und werden benannt, nicht still umgeschrieben (#1305). */
function kiLegacyHint(){
  const ai = kiLibAi(), p = kiProvider(), bad = [];
  const libProv = String(ai.default_provider || "").trim(), libModel = String(ai.default_model || "").trim();
  if (KI_EXECUTOR_NAMES.includes(libProv)) bad.push(`ai.yml: Verbindung „${libProv}“`);
  if (KI_EXECUTOR_NAMES.includes(libModel)) bad.push(`ai.yml: Modell „${libModel}“`);
  if (!bad.length && KI_EXECUTOR_NAMES.includes(p.provider)) bad.push(`Buch: Verbindung „${p.provider}“`);
  if (!bad.length) return "";
  return `<p class="dim" role="status" style="margin:6px 0;color:var(--text-accent-strong)">Keine KI-Verbindung: ${esc(bad.join(", "))}. Der Eintrag bleibt unverändert; bitte eine KI-Verbindung wählen, gespeichert wird erst mit Klick.</p>`;
}
function kiLibraryProviderCard(){
  const p = kiProvider(), srvLib = kiLibServer(), lib = kiLibAi();
  /* #1427: Das Feld zeigt den Wert der Bibliothek (ai.yml), den diese Karte auch schreibt; der geltende Wert steht daneben. */
  const libProv = String(lib.default_provider || ""), libModel = String(lib.default_model || "");
  const gilt = (p.origin === "library" || p.origin === "none") ? "" : `<p class="dim" style="margin:6px 0" data-ki-gilt="1">Gilt derzeit: ${esc(kiProviderName(p.provider))}${p.model ? " · " + esc(p.model) : ""}, ${esc(kiOriginText(p.origin))}. Der Standard der Bibliothek greift dort, wo das Buch nichts eigenes einträgt.</p>`;
  return (kiAdvanced() ? kiExecutorCard() : "") + `<section class="card"><b>KI-Verbindung (Bibliothek)</b><p class="dim" style="margin:6px 0">Standard-Verbindung und Modell für alle Bücher aus <code>ai.yml</code> auf dem Standard-Branch; ein Buch kann sie in <code>ghostwriter.yml</code> überschreiben. Gespeichert wird erst nach der Freigabefrage als Commit.</p>${kiLegacyHint()}
    <label style="display:block;margin:6px 0;font-size:var(--font-13)">Verbindung <select id="ki-prov" style="width:100%">${kiProviderOptions(libProv)}</select></label>
    <label style="display:block;margin:6px 0;font-size:var(--font-13)">Modell ${kiModelBox(libProv, libModel)}</label>
    <label style="display:block;margin:6px 0;font-size:var(--font-13)">Eigener Server (OpenAI-kompatibel) für die Bibliothek <input id="ki-lib-srv-url" type="url" value="${esc(srvLib.url)}" placeholder="${KI_SRV_DEFAULT}" style="width:100%"></label>
    <label style="display:block;margin:6px 0;font-size:var(--font-13)">Modell am eigenen Server <input id="ki-lib-srv-model" type="text" value="${esc(srvLib.model)}" placeholder="Modellname" style="width:100%"></label>
    <button class="btn" data-act="set-ki-prov-save">Standard der Bibliothek speichern</button>
    <div id="setkiprov" class="dim" role="status" style="margin-top:6px"></div>
    ${kiKeysBlock()}
    ${gilt}</section>` + kiAccessCard() + kiKeyNamesCard();
}
function kiModelsCard(){
  const model = store.get("gw.model") || "";
  return `<section class="card"><b>Modell auf diesem Gerät</b><p class="dim" style="margin:6px 0">Läuft im Browser, ohne Netz; Buchtext verlässt das Gerät nicht.</p>
    <table class="kv"><tr><td>Gewähltes Modell</td><td>${model ? esc(model) : '<span class="dim">keines gewählt</span>'}</td></tr></table>
    <button class="btn" data-act="set-ki-models">Modelle öffnen</button></section>`;
}
function kiKeysBlock(){
  const local = `<tr><td>OpenAI-kompatible Schnittstelle<div class="dim">${kiKeySet("LOCAL_API_KEY") ? "Token gespeichert" : "kein Token"}</div></td>
      <td><input type="password" id="ki-key-LOCAL_API_KEY" autocomplete="new-password" placeholder="neuer Token" style="width:100%">
      <div class="row" style="gap:6px;margin-top:4px"><button class="btn" data-act="set-ki-key-save" data-id="LOCAL_API_KEY">Speichern</button><button class="btn" data-act="set-ki-key-del" data-id="LOCAL_API_KEY">Löschen</button></div></td></tr>`;
  /* Ein Eingabefeld je Dienst (#1868): Claude hat sein eigenes Feld „Claude (Anthropic)“ auf dieser Seite. */
  const claude = `<tr data-ki-key-field="claude"><td>${esc(KI_PROVIDERS.anthropic.name)}<div class="dim">Feld „Claude (Anthropic)“ oben auf dieser Seite</div></td><td>${kiKeySet("anthropic") ? "Schlüssel gespeichert" : "kein Schlüssel"}</td></tr>`;
  const rows = Object.entries(KI_PROVIDERS).filter(([id]) => id !== "anthropic").map(([id, v]) => `<tr><td>${esc(v.name)}<div class="dim">${kiKeySet(id) ? "Schlüssel gespeichert" : "kein Schlüssel"}<br><code>${esc(kiKeyNameFor(id))}</code></div></td>
      <td><input type="password" id="ki-key-${id}" autocomplete="new-password" placeholder="neuer Schlüssel" style="width:100%">
      <div class="row" style="gap:6px;margin-top:4px"><button class="btn" data-act="set-ki-key-save" data-id="${id}">Speichern</button><button class="btn" data-act="set-ki-key-del" data-id="${id}">Löschen</button><button class="btn" data-act="set-ki-key-test" data-id="${id}">Verbindung testen</button></div></td></tr>`).join("");
  return `<div style="margin-top:12px"><b>Schlüssel im Browser</b><p class="dim" style="margin:6px 0">Nur auf diesem Gerät, wie der GitHub-Token: nie sichtbar, nie im Protokoll, jederzeit löschbar. Ein Schlüssel gehört zum <code>KEY_NAME</code> der Verbindung; ein gespeicherter Wert wird nie angezeigt.</p>
    <table class="kv">${claude}${rows}${local}</table><div id="setkikey" class="dim" role="status" style="margin-top:6px"></div></div>`;
}
/* Altbestand `gw.ki.server` (#1815): Adresse und Modell lagen früher auf dem Gerät; seit #1709/#1714 sind eigene
   Server Verbindungen der Bibliothek. Statt sie still zu verwerfen, bietet diese Karte die Übernahme einmal an. */
function kiServerAlt(){
  const raw = store.get(KI_SRV_KEY);
  if (!raw) return null;
  try { const o = JSON.parse(raw) || {}; return {url:String(o.url || ""), model:String(o.model || "")}; } catch (e) { return {url:"", model:""}; }
}
function kiServerAltCard(){
  const alt = kiServerAlt();
  if (!alt) return "";
  return `<section class="card" id="set-ki-srv-alt"><b>Alte Adresse auf diesem Gerät</b>
    <p style="margin:6px 0">Früher stand der eigene Server auf diesem Gerät: <code>${esc(alt.url || "ohne Adresse")}</code>${alt.model ? ` mit Modell <code>${esc(alt.model)}</code>` : ""}. Seit #1815 gehören eigene Server zu den KI-Verbindungen der Bibliothek. Übernimm die Angabe in die Verbindung „Eigener Server (OpenAI-kompatibel)“ oder verwirf sie.</p>
    <p class="dim" style="margin:6px 0">Die Adresse steht nach der Übernahme in <code>ai.yml</code> und damit im Repository. Ist das Repository öffentlich, ist sie dort lesbar. Der Token bleibt unter <code>LOCAL_API_KEY</code> auf diesem Gerät.</p>
    <div class="row" style="gap:8px"><button class="btn pri" data-act="ki-srv-move">In „Eigener Server“ übernehmen</button><button class="btn" data-act="set-ki-srv-test">Adresse prüfen</button><button class="btn" data-act="ki-srv-drop">Verwerfen</button></div>
    <div id="setkisrv" class="dim" role="status" style="margin-top:6px"></div></section>`;
}
/* Übernehmen schreibt ai.yml (Commit erst nach Freigabefrage) und löscht danach den Gerätewert.
   Die Umformung selbst ist rein und geprüft (kiSrvIn); sie lässt vorhandene Angaben stehen. */
function kiSrvIn(ai, alt){
  const a = ai && typeof ai === "object" ? ai : {}, quell = alt || {};
  const accesses = a.accesses && typeof a.accesses === "object" && !Array.isArray(a.accesses) ? a.accesses : {};
  const vorhanden = accesses.local && typeof accesses.local === "object" ? accesses.local : {};
  const e = Object.assign({}, vorhanden, {enabled:true, base_url:kiOpenAiBase(quell.url)});
  if (quell.model) e.model = quell.model;
  if (!(Number(e.position) > 0)) e.position = 1;
  accesses.local = e; a.accesses = accesses;
  if (!String(a.default_provider || "").trim()){ a.default_provider = "local"; if (e.model) a.default_model = e.model; }
  return a;
}
async function kiSrvMove(){
  const alt = kiServerAlt();
  if (!alt) throw {message:"Keine alte Adresse auf diesem Gerät."};
  const url = kiOpenAiBase(alt.url);
  if (!/^https?:\/\//i.test(url)) throw {message:"Die alte Adresse ist unvollständig. Trage sie in der Verbindung „Eigener Server“ ein und verwirf den Gerätewert."};
  needWrite(); const denied = typeof roleWhy === "function" ? roleWhy("project.providers.update") : ""; if (denied) throw {message:denied};
  if (!confirm("Adresse und Modell vom Gerät in die Verbindung „Eigener Server (OpenAI-kompatibel)“ übernehmen?\n\nAdresse: " + url + (alt.model ? "\nModell: " + alt.model : "") + "\n\nDie Angabe wird als Commit in ai.yml geschrieben und danach auf diesem Gerät gelöscht. Bei einem öffentlichen Repository ist die Adresse dort lesbar.")) return librarySettingsView("zugang");
  await kiAiWrite(ai => kiSrvIn(ai, alt), "Eigenen Server vom Gerät in die Bibliothek übernommen");
  store.set(KI_SRV_KEY, "");
  S.msg = {kind:"ok", html:"<b>Übernommen.</b> Der eigene Server steht jetzt bei den KI-Verbindungen der Bibliothek; die Angabe auf diesem Gerät ist gelöscht."};
  return librarySettingsView("zugang");
}
function kiSrvDrop(){
  if (!kiServerAlt()) return librarySettingsView("zugang");
  if (!confirm("Alte Adresse auf diesem Gerät verwerfen?\n\nDie Verbindung „Eigener Server“ in der Bibliothek bleibt unverändert.")) return librarySettingsView("zugang");
  store.set(KI_SRV_KEY, "");
  S.msg = {kind:"ok", html:"Alte Adresse auf diesem Gerät verworfen."};
  return librarySettingsView("zugang");
}
/* Reiter „KI“: „Wer arbeitet für mich?“ (#1582, Q416). Ein Begriff, ein Standard: der Chef im Verbindungsregister
   (accesses.*.boss in ai.yml) ist der Standard der Bibliothek. Fachwörter wie Executor, Sandbox und Verbindung
   erscheinen nur in der Darstellung „erweitert“; einfache Wörter gelten sonst. */
const KI_WHO = [
  {id:"anthropic", name:"Claude (Anthropic)", built:true},
  {id:"openhands", name:"OpenHands", built:true},
  {id:"google", name:"Google", built:true},
  {id:"openai", name:"OpenAI", built:true}
];
const KI_EXCEPTION_ROLES = ["research", "writing", "revision", "fact_check", "queue_processing"];
/* Darstellung aus dem Assistenten-Profil der Bibliothek (assistant.yml); ohne Angabe gilt „übersichtlich“. */
function kiDetail(){
  const d = String((typeof libAssistant === "function" ? libAssistant() : {}).display || "");
  return d === "erweitert" ? "erweitert" : d === "einfach" || d === "text" ? "einfach" : "uebersichtlich";
}
function kiAdvanced(){ return kiDetail() === "erweitert"; }
function kiWhoCurrent(){
  const boss = kiAccessList().find(c => c.boss && c.enabled);
  const id = boss ? boss.id : String(kiLibAi().default_provider || "");
  return KI_WHO.some(w => w.id === id) ? id : "";
}
function kiWhoState(id){
  if (id === "openhands") return ohKey()
    ? {ok:true, text:"Schlüssel in diesem Browser gespeichert"} : {ok:false, text:"noch kein Schlüssel in diesem Browser"};
  return kiKeySet(id)
    ? {ok:true, text:"Schlüssel in diesem Browser gespeichert"} : {ok:false, text:"noch kein Schlüssel in diesem Browser"};
}
function kiWhoCard(){
  const cur = kiWhoCurrent(), state = cur ? kiWhoState(cur) : null;
  const rows = KI_WHO.map(w => {
    const s = w.built ? kiWhoState(w.id) : {ok:false, text:"kommt noch"};
    /* Links zu Startseite, Schlüssel, Bedingungen und Datenschutz aus der zentralen Tabelle (#1747). */
    const dienst = w.built && typeof kidlZeile === "function" ? kidlZeile(w.id, {}) : "";
    return `<label style="display:flex;gap:8px;align-items:flex-start;margin:6px 0;font-size:var(--font-14)${w.built ? "" : ";opacity:.6"}">
      <input type="radio" name="ki-who" value="${w.id}" data-act="set-ki-who"${w.id === cur ? " checked" : ""}${w.built ? "" : " disabled"}>
      <span><b>${esc(w.name)}</b><div class="dim">${esc(s.text)}</div>${dienst}</span></label>`;
  }).join("");
  const missing = cur && state && !state.ok
    ? `<p class="dim" role="status" style="margin:6px 0">Für ${esc(kiProviderName(cur))} fehlt auf diesem Gerät der Schlüssel. Dieses Gerät weicht auf einen hier eingerichteten Dienst aus; <button class="link" data-act="set-tab" data-tab="zugang">Schlüssel eintragen</button>.</p>` : "";
  const book = S.book ? `<p class="dim" style="margin:6px 0">Die KI-Erlaubnis für dieses Buch steht in den Bucheinstellungen: <button class="link" data-act="ps-open-consent">KI-Erlaubnis (Buch)</button>.</p>` : "";
  return `<section class="card"><b>Wer arbeitet für mich?</b>
    <p class="dim" style="margin:6px 0">Deine Wahl gilt für die Bibliothek und für jeden Auftrag, der nichts Eigenes nennt. Gespeichert wird erst nach der Freigabefrage als Commit in <code>ai.yml</code>; Schlüsselwerte bleiben auf diesem Gerät.</p>
    ${rows}${missing}
    <p class="dim" style="margin:6px 0">Gilt für die Bibliothek: <b>${cur ? esc(kiProviderName(cur)) : "noch nicht gewählt"}</b>.</p>${book}
    <div id="setkiwho" class="dim" role="status" style="margin-top:6px"></div></section>`;
}
function kiExceptionOwn(role){ const r = (kiLibAi().roles || {})[role]; return String((r && r.provider) || ""); }
function kiExceptionRows(){
  return KI_EXCEPTION_ROLES.map(role => {
    const eff = kiResolveRole(role), own = kiExceptionOwn(role);
    const other = eff.providerOrigin === "book" ? "im Buch anders: " + kiProviderName(eff.provider)
      : eff.providerOrigin === "series" ? "in der Serie anders: " + kiProviderName(eff.provider) : "";
    const sel = `<select id="ki-ex-${role}" style="width:100%"><option value=""${own ? "" : " selected"}>wie Standard</option>` +
      KI_WHO.map(w => `<option value="${w.id}"${own === w.id ? " selected" : ""}${w.built ? "" : " disabled"}>${esc(w.name)}${w.built ? "" : " (kommt noch)"}</option>`).join("") + `</select>`;
    return `<tr><td>${esc(KI_ROLE_LABEL[role] || role)}${other ? `<div class="dim">${esc(other)}</div>` : ""}</td><td>${sel}</td></tr>`;
  }).join("");
}
function kiExceptionCard(){
  const n = KI_EXCEPTION_ROLES.filter(r => kiExceptionOwn(r)).length;
  const bookDiff = KI_EXCEPTION_ROLES.some(r => kiResolveRole(r).providerOrigin === "book");
  const bookLink = bookDiff ? ` Im Buch steht etwas anderes – ändere es dort: <button class="link" data-act="ps-open-provider">im Buch ändern</button>.` : " Serie und Buch können sie überschreiben.";
  return `<section class="card"><b>Ausnahmen je Aufgabe</b>
    <details${n ? " open" : ""}><summary>Ausnahmen (${n})</summary>
      <p class="dim" style="margin:6px 0">Ohne Ausnahme gilt für jede Aufgabe deine Wahl oben. Eine Ausnahme gilt für die Bibliothek.${bookLink}</p>
      <table class="kv">${kiExceptionRows()}</table>
      <button class="btn" data-act="set-ki-ex-save">Ausnahmen speichern</button>
      <div id="setkiex" class="dim" role="status" style="margin-top:6px"></div></details></section>`;
}
function kiCostCard(){
  return `<section class="card"><b>Kosten</b><p class="dim" style="margin:6px 0">Heute etwa <b>noch keine Messung</b> · diesen Monat etwa <b>noch keine Messung</b>. Die App führt noch kein eigenes Kostenbuch; die Kosten eines Laufs stehen bei seiner Sitzung (Reiter „Erweitert“) und in der Antwort des Dienstes.</p></section>`;
}
/* Eine Änderung in ai.yml: bauen, prüfen, als ein Commit schreiben. Schlüsselwerte kommen hier nie vor. */
async function kiAiWrite(change, message){
  const branch = await defaultBranch(), cur = await getFile("ai.yml", branch, true).catch(() => null);
  const data = (cur && window.jsyaml.load(cur.text || "")) || {};
  const schema = JSON.parse((await getFile("schemas/ai.schema.json", branch, true)).text);
  const old = data.ai && typeof data.ai === "object" && !Array.isArray(data.ai) ? data.ai : (SET.aiLib || {});
  const built = kiAiRebuild(old, kiAiKnownFields(schema)), ai = built.ai;
  change(ai);
  data.ai = ai;
  const text = window.jsyaml.dump(data, {lineWidth:-1, noRefs:true, sortKeys:false});
  const errors = []; psCheck(schema, data, "ai", errors);
  if (errors.length) throw {message:"Nicht gespeichert: " + errors.join("; ")};
  const diff = changed({"ai.yml":text}, {"ai.yml":(cur && cur.text) || ""});
  if (!diff.length){ S.msg = {kind:"info", html:"Keine Änderung – nichts gespeichert."}; return false; }
  await commitDefault(diff, message, "project.providers.update");
  aiLibSet(ai);
  return true;
}
async function kiWhoSave(id){
  const def = KI_ACCESS_DEFS.find(d => d.id === id), who = KI_WHO.find(w => w.id === id);
  if (!def || !who) throw {message:"Unbekannter Dienst."};
  if (!who.built) throw {message:who.name + " ist in dieser Fassung noch nicht verfügbar."};
  needWrite(); const denied = typeof roleWhy === "function" ? roleWhy("project.providers.update") : ""; if (denied) throw {message:denied};
  if (!confirm("Wer arbeitet für dich?\n\nAb jetzt: " + who.name + ".\n\nDie Änderung wird als Commit in ai.yml auf dem Standard-Branch geschrieben und gilt für die Bibliothek. Schlüsselwerte bleiben auf diesem Gerät.")) return settingsView("ki");
  await kiAiWrite(ai => {
    const accesses = ai.accesses && typeof ai.accesses === "object" && !Array.isArray(ai.accesses) ? ai.accesses : {};
    const order = [id, ...Object.keys(accesses).filter(k => k !== id)];
    for (const d of KI_ACCESS_DEFS){
      const e = Object.assign({}, accesses[d.id] || {});
      if (d.id === id){ e.enabled = true; e.boss = true; } else delete e.boss;
      if (Object.keys(e).length) accesses[d.id] = e; else delete accesses[d.id];
    }
    /* Position 1 ist der Chef (#1709): die gewählte Verbindung rückt nach vorn. */
    order.forEach((k, i) => { if (accesses[k]) accesses[k].position = i + 1; });
    ai.accesses = accesses; ai.default_provider = id;
    const model = String((accesses[id] || {}).model || def.model || ""); if (model) ai.default_model = model;
  }, "Standard für KI-Aufträge geändert: " + who.name);
  S.msg = {kind:"ok", html:`<b>Gespeichert.</b> Ab jetzt arbeitet <b>${esc(who.name)}</b> für die Bibliothek; Ausnahmen je Aufgabe gelten weiter.`};
  return settingsView("ki");
}
async function kiExceptionSave(){
  needWrite(); const denied = typeof roleWhy === "function" ? roleWhy("project.providers.update") : ""; if (denied) throw {message:denied};
  const roles = Object.assign({}, kiLibAi().roles || {}), picked = [];
  for (const role of KI_EXCEPTION_ROLES){
    const v = (($("ki-ex-" + role) || {}).value || "").trim();
    if (v){ roles[role] = {provider:v}; picked.push(`${KI_ROLE_LABEL[role] || role}: ${kiProviderName(v)}`); }
    else delete roles[role];
  }
  if (!confirm("Ausnahmen je Aufgabe speichern?\n\n" + (picked.length ? picked.join("\n") : "Keine Ausnahme: jede Aufgabe folgt dem Standard.") + "\n\nDie Änderung wird als Commit in ai.yml auf dem Standard-Branch geschrieben.")) return settingsView("ki");
  await kiAiWrite(ai => { if (Object.keys(roles).length) ai.roles = roles; else delete ai.roles; },
    "Ausnahmen je Aufgabe geändert");
  S.msg = {kind:"ok", html:"<b>Ausnahmen gespeichert.</b> <code>ai.yml</code> ist auf dem Standard-Branch."};
  return settingsView("ki");
}
function kiBody(o){
  /* Der Ort folgt der Datei (#1382): Anbieter, Plugins und Widerspruch des Buchs stehen in ghostwriter.yml und
     damit in den Bucheinstellungen. Seit #1773 steht dieser Reiter selbst in den Bibliothek-Einstellungen; der
     Verweis auf sie entfällt dort, sonst führt er dorthin. */
  const inLibrary = !!(o && o.library) || S.view === "library-settings";
  const provider = inLibrary ? "" : S.book
    ? `<p class="dim" style="margin:6px 0">KI-Verbindung und Modell des offenen Buchs stehen in <code>ghostwriter.yml</code>: <button class="link" data-act="ps-open-provider">KI-Verbindung (Buch)</button></p>`
    : `<section class="card"><b>KI-Verbindungen (Bibliothek)</b><p class="dim" style="margin:6px 0">Der Bibliotheksstandard steht nicht mehr in den allgemeinen Einstellungen. Öffne die eigenen Bibliothek-Einstellungen.</p><button class="btn" data-act="library-settings-open">Bibliothek-Einstellungen öffnen</button></section>`;
  /* Fachwörter (Executor, Herkunftstabelle) erst in der Darstellung „erweitert“ (#1582, Q416). */
  const technical = kiAdvanced() ? kiExecutorCard() + kiConfigCard() : "";
  return kiWhoCard() + kiExceptionCard() + kiCostCard() + provider + kiSeriesCard() + technical + ohBody();
}
/* Schlüssel von Claude (Anthropic) und Verbindungstest (#1584, Q415). Der Wert liegt nur in diesem Browser:
   nicht geräteübergreifend, nicht im Repository, nie in einer Meldung. Die Anfrage selbst stellt
   ai/anthropic-web.js; hier stehen nur Feld, Knöpfe und der Klartext des Ergebnisses. */
function anthropicKeyStored(){ return typeof gwAnthropicKey === "function" && !!gwAnthropicKey(); }
function anthropicKeyCard(){
  const has = anthropicKeyStored();
  return `<section class="card"><b>Claude (Anthropic)</b><p class="dim" style="margin:6px 0">Der Schlüssel wird <b>nur in diesem Browser</b> gespeichert: nicht auf anderen Geräten, nicht im Repository. Gespeicherte Schlüssel werden nie angezeigt. Ohne Schlüssel bleibt OpenHands der Weg.</p>
    <table class="kv"><tr><td>Schlüssel<div class="dim">${has ? "gespeichert" : "kein Schlüssel"}</div></td><td>
      <input type="password" id="set-anth-key" autocomplete="new-password" placeholder="neuer Schlüssel" style="width:100%">
      <div class="row" style="gap:6px;margin-top:4px"><button class="btn" data-act="set-anth-key-save">Speichern</button><button class="btn" data-act="set-anth-key-del">Löschen</button><button class="btn" data-act="set-anth-test">Verbindung testen</button></div></td></tr></table>
    <p class="dim" style="margin:6px 0">Der Test schickt eine winzige Anfrage ohne Buchinhalt und nennt Modell und Antwort.</p>
    <div id="setanth" class="dim" role="status" style="margin-top:6px"></div></section>`;
}
/* Der Verbindungstest heißt in der Schnittstelle A1 (#1643) gwAnthropicConnect; bis sie gemergt ist, gilt der
   bereits ausgelieferte gwAnthropicTest aus #1640. Beide liefern dieselbe Form {ok, model, text, message}. */
function anthropicConnectFn(){
  if (typeof gwAnthropicConnect === "function") return gwAnthropicConnect;
  if (typeof gwAnthropicTest === "function") return gwAnthropicTest;
  return null;
}
async function anthropicTestText(){
  const connect = anthropicConnectFn();
  if (!connect) return "Der Anthropic-Anschluss ist in dieser Fassung nicht geladen.";
  const r = await connect();
  if (!r || !r.ok) return (r && r.message) || "Der Verbindungstest ist gescheitert.";
  const said = String(r.text || "").trim();
  return "Verbindung in Ordnung" + (r.model ? " · Modell " + r.model : "") + (said ? " · Antwort: „" + (said.length > 80 ? said.slice(0, 80) + "…" : said) + "“" : "") + ".";
}
/* Reiter „Modelle und Verbindungen“ (#1582): Schlüssel der Dienste und der Weg zu den Verbindungen der Bibliothek. */
/* Übersicht der Verbindungen (#1710, A3): dieselben Zeilen wie in der Bibliothek, oben im Reiter „KI“.
   Quelle ist kiAccessList() (#1815): nur dort stehen Status und Tageslimits; kiAccessRows() kennt weder das eine
   noch das andere. */
function kiuZeilen(){
  let list = [];
  try { list = typeof kiAccessList === "function" ? kiAccessList() : []; } catch (e) { list = []; }
  return list.map(r => ({id:r.id, name:r.name, type:r.type, model:String(r.model || ""),
    key_name:String(r.key_name || ""), base_url:String(r.base_url || ""), enabled:!!r.enabled,
    limit_runs:r.limit_runs, limit_eur:r.limit_eur, platz:Number(r.position || r.platz || 0)}));
}
function kiuAktiveId(){
  const defs = kiAccessRows(), w = kizWirksam(kizReihen(defs, kiAccessRaw(), {}), defs);
  return w ? w.id : "";
}
/* Sprung aus der Übersicht in die Zeile derselben Verbindung (#1815): Reiter wechseln ohne Neuladen,
   damit nicht gespeicherte Eingaben bleiben, dann die Zeile kurz hervorheben. */
function kiuZuEinstellungen(id){
  const k = String(id || ""), doc = typeof document !== "undefined" ? document : null;
  if (!k || !doc || typeof doc.getElementById !== "function") return null;
  if (typeof libsetShow === "function") libsetShow("zugang");
  const el = doc.getElementById("ki-access-row-" + k);
  if (!el) return null;
  if (el.scrollIntoView) el.scrollIntoView({behavior:"smooth", block:"center"});
  if (el.style){
    el.style.transition = "background-color .4s";
    el.style.backgroundColor = "rgba(255, 214, 102, .28)";
    if (typeof setTimeout === "function") setTimeout(() => { el.style.backgroundColor = ""; }, 2000);
  }
  return el;
}
function kiuCardKi(){
  const rows = kiuZeilen(), stand = rows.map(r => kiuStand(r.id)).filter(Boolean).pop();
  return kiuCard({rows, aktiv:kiuAktiveId(), keySet:kiKeySet, sperre:!!SET.kiuBusy,
    hinweis:stand ? stand.text : "Noch nichts geprüft."});
}
function kiZugangBody(o){
  const inLibrary = !!(o && o.library) || S.view === "library-settings";
  const n = Object.keys(kiKeys()).length;
  /* Der Weg in die Bibliothek entfällt im Reiter „Verbindungen“ selbst (#1773). */
  const weg = inLibrary ? "" : `<section class="card"><b>KI-Verbindungen</b><p class="dim" style="margin:6px 0">Schlüssel liegen nur in diesem Browser. ${n ? `Gespeichert: ${n}.` : "Noch keiner gespeichert."} Gespeicherte Schlüssel werden nie angezeigt.</p>
    <button class="btn" data-act="library-settings-open">Verbindungen der Bibliothek öffnen</button></section>`;
  return kiuCardKi() + kiServerAltCard() + anthropicKeyCard() + weg;
}
/* Einstellungen als Reiter mit Ampelpunkt (#1582, Q396). Seit #1773 (Q485) bleiben hier nur die Geräte-Reiter;
   KI, Verbindungen und Connectoren gelten je Repository und stehen in den Bibliothek-Einstellungen
   (bibliothek-reiter-web.js). Reihenfolge nach Zweck; der zuletzt offene Reiter bleibt gemerkt (gw.set.tab). */
const SET_TABS = [
  {key:"konto", icon:"ti-user", title:"Konto"},
  {key:"darstellung", icon:"ti-message-circle", title:"Darstellung"},
  {key:"geraet", icon:"ti-device-mobile", title:"App und Gerät"},
  {key:"erweitert", icon:"ti-adjustments", title:"Erweitert"},
  {key:"fehler", icon:"ti-alert-triangle", title:"Fehlermeldungen"}
];
const SET_TAB_KEY = "gw.set.tab";
/* Alte Sprungziele der Geräte-Einstellungen öffnen den passenden Reiter. */
const SET_TAB_ALIAS = {aktualisieren:"geraet", antworten:"darstellung", fachleute:"erweitert"};
function setTabFrom(v){
  const k = String(v == null ? "" : v).trim();
  return SET_TABS.some(t => t.key === k) ? k : SET_TAB_ALIAS[k] || "";
}
const fmtBytes = n => n == null ? "unbekannt" : n >= 1073741824 ? (n / 1073741824).toFixed(1).replace(".", ",") + " GB" : n >= 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
const fmtTime = ms => new Date(ms).toLocaleString("de-AT", {day:"2-digit", month:"2-digit", year:"numeric", hour:"2-digit", minute:"2-digit"});
async function setConn(){
  const out = {login:"", repo:S.owner ? S.owner + "/" + S.repo : "", perms:null, rate:null, expires:"", error:""};
  if (!token()){ out.error = "Nicht angemeldet."; return out; }
  try { out.login = await GW_PORTS.git.me(); out.expires = LAST_HDR.expires || ""; } catch (e) { out.error = errText(e); return out; }
  if (S.owner){ try { const r = await GW_PORTS.git.repoInfo(S.owner, S.repo); out.perms = r && r.permissions || null; out.priv = r && r.private; } catch (e) {} }
  try { const r = await rest("GET", "/rate_limit"); out.rate = r && r.resources && r.resources.core; } catch (e) {}
  return out;
}
/* Seiten-Repo (#925, Q435): dieselbe Prüfung wie scripts/library.py, nur aus der Angabe in ghostwriter.yml.
   Seit #1788 teilt die Karte die Prüfung mit dem Reiter „Website“ (websiteSiteRepoState); der eigene Zweig bleibt
   nur für Umgebungen, in denen das Website-Modul nicht geladen ist, und urteilt gleich. */
const SITE_REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9._-]{1,100}$/;
function siteRepoState(cfg){
  const pub = cfg && cfg.public, block = pub && typeof pub === "object" ? pub : {};
  if (typeof websiteSiteRepoState === "function") return websiteSiteRepoState(block);
  const value = block.site_repo;
  if (value == null || value === "") return {kind:"fehlt", repo:""};
  if (typeof value !== "string") return {kind:"fehler", repo:"", message:"public.site_repo muss ein Text der Form owner/name sein."};
  const repo = value.trim(), name = repo.split("/")[1] || "";
  if (repo !== value)
    return {kind:"fehler", repo:value, message:`„${value}“ hat Leerzeichen am Rand; die Form ist owner/name ohne Leerzeichen.`};
  if (!SITE_REPO_RE.test(repo) || repo.endsWith(".git") || name === "." || name === "..")
    return {kind:"fehler", repo, message:`„${repo}“ ist kein Repo-Name der Form owner/name (Buchstaben, Ziffern, - im Besitzer; Buchstaben, Ziffern, . _ - im Namen).`};
  if (pub.site !== true) return {kind:"ohne-site", repo, message:`${repo} gilt nur mit public.site: true.`};
  return {kind:"gueltig", repo};
}
function siteRepoCardHtml(st){
  st = st || {kind:"fehlt"};
  const head = {gueltig:"✓ eingerichtet", fehlt:"○ nicht eingerichtet", fehler:"✗ Angabe fehlerhaft", "ohne-site":"⚠ gilt noch nicht"}[st.kind] || "○ unbekannt";
  const status = st.kind === "gueltig"
    ? `<p style="margin:6px 0">✓ Seiten-Repo <code>${esc(st.repo)}</code>: Die Bibliothek bleibt privat, veröffentlicht wird nur die Seite.</p>`
    : st.kind === "fehler" ? `<p style="margin:6px 0"><b>✗ ${esc(st.message)}</b></p>`
    : st.kind === "ohne-site" ? `<p style="margin:6px 0">⚠ ${esc(st.message)}</p>`
    : `<p class="dim" style="margin:6px 0">Ohne Angabe liegt die Seite im eigenen Repository; ein privates Repository veröffentlicht dann nichts.</p>`;
  return `<section class="card" id="set-site-repo"><b>Seiten-Repo einrichten</b><span class="dim"> · ${head}</span>${status}
    <p class="dim" style="margin:6px 0">Private Bibliothek, öffentliche Seite: In <code>ghostwriter.yml</code> unter <code>public</code> <code>site: true</code> und <code>site_repo: owner/name</code> eintragen. <code>site.yml</code> baut dann hier und legt nur das fertige <code>_site</code> auf <code>gh-pages</code> des Seiten-Repos ab (#925).</p>
    <p class="dim" style="margin:6px 0">1. Im Seiten-Repo unter Settings → Pages die Quelle „GitHub Actions“ wählen. 2. Schreibrecht nur für dieses Repo: Deploy-Key mit „Allow write access“ als Secret <code>SITE_DEPLOY_KEY</code> oder fein abgestufter Token als <code>SITE_TOKEN</code> (nur Contents: read and write). 3. Im Bibliotheks-Repository den Lauf „Website bauen und veröffentlichen“ starten.</p>
    <p class="dim" style="margin:6px 0">Prüfen: <code>python3 scripts/library.py check</code> im Bibliotheks-Ordner und Trockenlauf <code>python3 scripts/site_publish.py _site --repo ${esc(st.repo || "owner/name")} --dry-run</code>. Schlüssel zeigt die App nie an; sie stehen auch nie im Log.</p></section>`;
}
/* Öffentliches Repository mit verborgenem Buchtext (#925, Q407): dieselbe Regel wie scripts/site_exposure.py,
   hier nur aus den Angaben, die die App ohne Manuskripttext bekommt (Sichtbarkeit, Buch-Branches, public.show/content).
   Geprüft wird ausschließlich bei öffentlichem Repository; privat oder unbekannt heißt: keine Warnung. */
function exposureReason(pub){
  const show = !!(pub && pub.show === true), mode = pub && pub.content ? String(pub.content) : "approved";
  if (!show) return "nicht veröffentlicht (public.show fehlt)";
  if (mode === "listing") return "nur als Eintrag ohne Text (public.content: listing)";
  if (mode === "excerpt") return "nur als Leseprobe (public.content: excerpt)";
  if (mode === "draft") return "";   // draft: die Website zeigt ohnehin alles
  return `in nicht freigegebenen Abschnitten (public.content: ${mode})`;
}
function exposureFindings(books){ return (books || []).filter(b => b && b.reason); }
/* Karte für den Reiter Konto. Leer, solange die Sichtbarkeit nicht „öffentlich“ ist. */
function exposureCardHtml(state){
  state = state || {};
  if (state.priv !== false) return "";
  const books = state.books || [], open = exposureFindings(books);
  if (!books.length) return `<section class="card" id="set-exposure-card"><b>Öffentliches Repository</b><p class="dim" style="margin:6px 0">Das Repository ist öffentlich. Ein Buch-Branch wurde nicht gefunden; nichts zu beanstanden.</p></section>`;
  if (!open.length) return `<section class="card" id="set-exposure-card"><b>Öffentliches Repository</b><p style="margin:6px 0">✓ Kein verborgener Buchtext: ${books.length === 1 ? "das Buch zeigt" : `alle ${books.length} Bücher zeigen`} den ganzen Text auf der Website.</p></section>`;
  const list = open.slice(0, 8).map(b => `<li><b>${esc(b.branch)}</b>${b.title ? ` (${esc(b.title)})` : ""}: ${esc(b.reason)}</li>`).join("");
  return `<section class="card" id="set-exposure-card"><b>Öffentliches Repository</b>
    <p style="margin:6px 0"><b>⚠ Nicht veröffentlichter Buchtext ist auf GitHub lesbar.</b> Die Website zeigt nur Freigegebenes; das Repository zeigt alles: Entwürfe, frühere Fassungen und Bücher ohne Freigabe (#925).</p>
    <ul style="margin:6px 0 6px 18px">${list}</ul>${open.length > 8 ? `<p class="dim" style="margin:0 0 6px">… und ${open.length - 8} weitere</p>` : ""}
    <p class="dim" style="margin:6px 0">Ein privates Buch gehört in eine private Bibliothek. Wie du „private Bücher, öffentliche Seite“ einrichtest, steht in der Karte **Seiten-Repo einrichten** darunter (#925). Die vollständige Prüfung mit Wortzahlen: <code>python3 scripts/site_exposure.py --repo ${esc(state.repo || "owner/name")}</code></p></section>`;
}
/* Einmal je Aufruf der Einstellungen: Branch-Liste und je Buch-Branch der public-Block, höchstens 20 Bücher. */
async function setExposure(priv){
  const el = $("set-exposure");
  if (!el) return null;
  const state = {priv, repo:S.owner && S.repo ? S.owner + "/" + S.repo : "", books:[], site:{kind:"fehlt", repo:""}};
  /* Die Angabe steht in der Bibliothek (Standard-Branch), nicht im Buch-Branch. */
  try {
    const lib = await GW_PORTS.git.getFile("ghostwriter.yml", "", {optional:true});
    state.site = siteRepoState(lib ? (window.jsyaml.load(lib.text || "") || {}) : {});
  } catch (e) { state.site = {kind:"fehlt", repo:""}; }
  if (priv !== false){ el.innerHTML = siteRepoCardHtml(state.site); return state; }
  el.innerHTML = `<section class="card"><b>Öffentliches Repository</b><p class="dim" style="margin:6px 0">Wird geprüft …</p></section>`;
  try {
    let prefix = "buch/";
    const man = await GW_PORTS.git.getFile("ghostwriter-manifest.yml", "", {optional:true}).catch(() => null);
    try { const m = window.jsyaml.load((man && man.text) || "") || {}; prefix = String((m.library && m.library.book_prefix) || prefix); } catch (e) {}
    const branches = ((await GW_PORTS.git.listBranches(S.owner, S.repo)) || []).map(b => b && b.name).filter(n => n && String(n).startsWith(prefix)).slice(0, 20);
    for (const branch of branches){
      let cfg = {};
      try { const f = await GW_PORTS.git.getFile("ghostwriter.yml", branch, {optional:true}); cfg = f ? (window.jsyaml.load(f.text || "") || {}) : {}; } catch (e) {}
      const p = cfg.project || {};
      state.books.push({branch, title:p.title || p.working_title || "", reason:exposureReason(cfg.public)});
    }
    if (!branches.length && S.cfg){ const p = S.cfg.project || {}; state.books.push({branch:(S.book && S.book.branch) || "Standard-Branch", title:p.title || p.working_title || "", reason:exposureReason(S.cfg.public)}); }
  } catch (e) {
    el.innerHTML = `<section class="card"><b>Öffentliches Repository</b><p class="dim" style="margin:6px 0">Prüfung nicht möglich: ${esc(typeof errText === "function" ? errText(e) : ((e && e.message) || String(e)))}</p></section>` + siteRepoCardHtml(state.site);
    return state;
  }
  el.innerHTML = exposureCardHtml(state) + siteRepoCardHtml(state.site);
  return state;
}
async function setDevice(){
  const d = {};
  d.secure = typeof isSecureContext !== "undefined" && isSecureContext; d.online = NET.online !== false; d.github = NET.github;
  d.indexedDB = typeof indexedDB !== "undefined"; d.serviceWorker = "serviceWorker" in navigator; d.persistApi = !!(navigator.storage && navigator.storage.persist);
  d.memoryGB = navigator.deviceMemory || null; d.cores = navigator.hardwareConcurrency || null;
  try { const e = await navigator.storage.estimate(); d.storageQuota = e.quota; d.storageUsed = e.usage; d.storageFreeGB = e.quota != null ? (e.quota - (e.usage || 0)) / 1073741824 : null; } catch (e) {}
  try { d.persisted = await navigator.storage.persisted(); } catch (e) { d.persisted = null; }
  d.pwa = !!(window.matchMedia && matchMedia("(display-mode: standalone)").matches);
  d.platform = (navigator.userAgentData && navigator.userAgentData.platform) || errBrowser().split(" · ")[1]; d.mobile = navigator.userAgentData ? navigator.userAgentData.mobile : /Mobi|Android|iPhone/.test(navigator.userAgent);
  d.builtInTranslator = typeof Translator !== "undefined"; d.builtInPrompt = typeof LanguageModel !== "undefined";
  d.microphone = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); d.mediaRecorder = typeof MediaRecorder !== "undefined";
  d.speech = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  d.webgpu = false; d.shaderF16 = false;
  if (navigator.gpu){ try { const a = await navigator.gpu.requestAdapter(); if (a){ d.webgpu = true; d.shaderF16 = !!(a.features && a.features.has && a.features.has("shader-f16")); d.maxBuffer = a.limits && a.limits.maxBufferSize; d.maxStorageBuffer = a.limits && a.limits.maxStorageBufferBindingSize; } } catch (e) {} }
  DEVICE_COARSE = `WebGPU ${d.webgpu ? "ja" : "nein"}, ${d.memoryGB ? d.memoryGB + " GB" : "Speicher unbekannt"}`;
  return d;
}
/* Eine Funktion der Matrix gegen die Messwerte: ok | eingeschraenkt (Wert unbekannt) | nein, mit Grund */
function setEval(fn, d){
  const miss = [], unk = [];
  const test = req => { Object.entries(req).forEach(([k, v]) => {
    const have = k === "secureContext" ? d.secure : d[k];
    if (typeof v === "number"){ if (have == null) unk.push(k); else if (have < v) miss.push(k); }
    else if (v === true && !have){ if (have === null) unk.push(k); else miss.push(k); }
  }); };
  test(fn.requires || {});
  if (miss.length && fn.alternative){ const alt = Object.entries(fn.alternative).every(([k, v]) => !!d[k] === v); if (alt) miss.length = 0; }
  const reason = String((fn.reason && fn.reason.de) || "").replace(/\{(\w+)\}/g, (m, k) => (fn.requires || {})[k] != null ? (fn.requires || {})[k] : m);
  if (miss.length) return {r:"nein", why:reason};
  if (unk.length) return {r:"eingeschraenkt", why:"Messwert nicht verfügbar: " + unk.join(", ")};
  return {r:"ok", why:""};
}
async function setStore(){
  const o = {unsaved:0, bytes:0, hull:0}; try { const all = await OB.all(); o.unsaved = all.length; o.bytes = JSON.stringify(all).length; } catch (e) {}
  try { for (const k of await caches.keys()){ if (k.startsWith("gw-web-")) o.hull += (await (await caches.open(k)).keys()).length; } } catch (e) {}
  return o;
}
/* Plugins (#816, Q30): je Buch in ghostwriter.yml unter plugins.<name>; nicht eingetragen = aus.
   Angezeigt werden der Katalog aus plugins.defaults.meta, eingeschaltete, eingespielte, vorgeschlagene
   und Plugins mit eigenen Daten (#1919). */
const PLUGIN_NAME = /^[a-z][a-z0-9-]*$/;
const PLUGIN_LIBRARY = new Set(["sammelband"]);   // bibliotheksweit (#1579), gehört in die Bibliothek-Einstellungen
function pluginLang(){
  let v = "";
  try { if (typeof store !== "undefined" && store && store.get) v = store.get("gw.lang") || ""; } catch (e) {}
  if (!v && typeof navigator !== "undefined") v = navigator.language || "";
  return /^en/i.test(String(v)) ? "en" : "de";
}
function pluginText(value, lang){
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const order = lang === "en" ? ["en", "de"] : ["de", "en"];
  for (const key of order) if (typeof value[key] === "string" && value[key].trim()) return value[key].trim();
  return "";
}
function pluginMeta(manifest, name, installed){
  const defaults = ((manifest || {}).plugins || {}).defaults || {};
  const meta = defaults.meta && typeof defaults.meta === "object" && !Array.isArray(defaults.meta) ? defaults.meta[name] || {} : {};
  const a = installed && typeof installed === "object" ? installed : {}, b = meta && typeof meta === "object" ? meta : {}, lang = pluginLang();
  return {title: pluginText(a.title, lang) || pluginText(b.title, lang) || name,
    description: pluginText(a.description, lang) || pluginText(b.description, lang)};
}
function pluginSchemaProps(schema){ const p = schema && schema.properties; return p && typeof p === "object" && !Array.isArray(p) ? p : {}; }
function pluginMissing(schema, settings){
  const req = Array.isArray(schema && schema.required) ? schema.required : [], cur = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
  return req.filter(k => !(k in cur) || cur[k] === "" || cur[k] === null);
}
function pluginFieldHtml(name, key, sc, value, required, disabled){
  const id = `plugin-${name}-${key}`, title = esc(pluginText(sc.title, pluginLang()) || key) + (required ? " *" : ""), help = pluginText(sc.description, pluginLang());
  const hint = (required ? '<div class="dim">Pflichtfeld</div>' : "") + (help ? `<div class="dim">${esc(help)}</div>` : "");
  const kind = Array.isArray(sc.enum) ? "enum" : sc.type === "boolean" ? "bool" : sc.type === "integer" || sc.type === "number" ? "number" : sc.type === "object" || sc.type === "array" ? "json" : "text";
  const empty = value === undefined || value === null ? "" : value, common = `id="${esc(id)}" data-plugin-field="${esc(key)}" data-plugin-kind="${kind}"${disabled ? " disabled" : ""}`;
  if (kind === "json"){
    const list = pluginListItem(sc);
    if (list) return pluginListHtml(key, id, title, hint, list, empty, disabled);
  }
  if (kind === "enum") return `<label style="display:block;margin:6px 0;font-size:var(--font-13)">${title}<select ${common} style="width:100%"><option value="">nicht gesetzt</option>${sc.enum.map(v => `<option value="${esc(String(v))}"${String(empty) === String(v) ? " selected" : ""}>${esc(String(v))}</option>`).join("")}</select>${hint}</label>`;
  if (kind === "bool") return `<label style="display:block;margin:6px 0;font-size:var(--font-13)">${title}<select ${common} style="width:100%"><option value="">nicht gesetzt</option><option value="true"${empty === true ? " selected" : ""}>an</option><option value="false"${empty === false ? " selected" : ""}>aus</option></select>${hint}</label>`;
  if (kind === "number") return `<label style="display:block;margin:6px 0;font-size:var(--font-13)">${title}<input type="number" ${common} value="${esc(empty)}"${sc.minimum != null ? ` min="${esc(sc.minimum)}"` : ""}${sc.maximum != null ? ` max="${esc(sc.maximum)}"` : ""} step="${sc.type === "integer" ? "1" : "any"}" style="width:100%">${hint}</label>`;
  if (kind === "json") return `<label style="display:block;margin:6px 0;font-size:var(--font-13)">${title}<textarea ${common} rows="4" style="width:100%" placeholder="JSON oder leer">${esc(empty === "" ? "" : JSON.stringify(empty, null, 2))}</textarea>${hint}</label>`;
  return `<label style="display:block;margin:6px 0;font-size:var(--font-13)">${title}<input type="text" ${common} value="${esc(empty)}"${sc.pattern ? ` pattern="${esc(sc.pattern)}"` : ""} style="width:100%">${hint}</label>`;
}
/* Liste in Plugin-Einstellungen (#1825): ein Feld für Listen von Werten oder von einfachen Objekten (z. B. Spalten eines Verzeichnisses).
   Verschachtelte Listen und freie Objekte bleiben das JSON-Feld; alles andere wäre im Chat nicht bedienbar. */
function pluginScalarKind(sc){
  if (!sc || typeof sc !== "object" || Array.isArray(sc)) return null;
  if (Array.isArray(sc.enum)) return "enum";
  if (sc.type === "boolean") return "bool";
  if (sc.type === "integer" || sc.type === "number") return "number";
  return sc.type === "string" ? "text" : null;
}
function pluginListItem(sc){
  const items = sc && !Array.isArray(sc) ? sc.items : null;
  if (!items || typeof items !== "object" || Array.isArray(items)) return null;
  const own = pluginScalarKind(items);
  if (own) return {scalar:true, kind:own, schema:items, props:[]};
  if (items.type !== "object" || !items.properties || typeof items.properties !== "object" || Array.isArray(items.properties)) return null;
  const props = [];
  for (const [k, v] of Object.entries(items.properties)){
    const kind = pluginScalarKind(v);
    if (!kind) return null;
    props.push([k, v, kind]);
  }
  return props.length ? {scalar:false, kind:"object", schema:items, props} : null;
}
function pluginCellHtml(col, kind, sc, value, disabled){
  const common = `data-plugin-cell="${esc(col)}" data-cell-kind="${kind}"${disabled ? " disabled" : ""}`, v = value === undefined || value === null ? "" : value;
  if (kind === "enum") return `<select ${common} style="width:100%"><option value=""></option>${(sc.enum || []).map(x => `<option value="${esc(String(x))}"${String(v) === String(x) ? " selected" : ""}>${esc(String(x))}</option>`).join("")}</select>`;
  if (kind === "bool") return `<select ${common} style="width:100%"><option value=""></option><option value="true"${v === true ? " selected" : ""}>an</option><option value="false"${v === false ? " selected" : ""}>aus</option></select>`;
  if (kind === "number") return `<input type="number" ${common} value="${esc(v)}"${sc.minimum != null ? ` min="${esc(sc.minimum)}"` : ""}${sc.maximum != null ? ` max="${esc(sc.maximum)}"` : ""} step="${sc.type === "integer" ? "1" : "any"}" style="width:100%">`;
  return `<input type="text" ${common} value="${esc(v)}" style="width:100%">`;
}
function pluginRowHtml(item, value, disabled){
  const cells = item.scalar ? `<td>${pluginCellHtml("wert", item.kind, item.schema, value, disabled)}</td>`
    : item.props.map(([k, sc, kind]) => `<td>${pluginCellHtml(k, kind, sc, (value || {})[k], disabled)}</td>`).join("");
  return `<tr data-plugin-row>${cells}<td class="dim" style="white-space:nowrap"><button class="link" data-act="plugin-row-up" title="nach oben"${disabled ? " disabled" : ""}>↑</button> <button class="link" data-act="plugin-row-down" title="nach unten"${disabled ? " disabled" : ""}>↓</button> <button class="link" data-act="plugin-row-del" title="entfernen"${disabled ? " disabled" : ""}>✕</button></td></tr>`;
}
function pluginListHtml(key, id, title, hint, item, value, disabled){
  const rows = (Array.isArray(value) ? value : []).map(v => pluginRowHtml(item, v, disabled)).join("");
  const head = (item.scalar ? [["wert", item.schema]] : item.props).map(([k, sc]) => `<th>${esc(pluginText(sc.title, pluginLang()) || k)}</th>`).join("");
  return `<fieldset data-plugin-list="${esc(key)}" style="margin:6px 0;font-size:var(--font-13);min-width:0"><legend>${title}</legend>
    <div style="overflow-x:auto"><table style="width:100%"><thead><tr>${head}<th></th></tr></thead><tbody data-plugin-rows>${rows}</tbody></table></div>
    <template data-plugin-template>${pluginRowHtml(item, undefined, disabled)}</template>
    <button class="link" data-act="plugin-row-add"${disabled ? " disabled" : ""}>+ Zeile</button>
    <input type="hidden" id="${esc(id)}" data-plugin-field="${esc(key)}" data-plugin-kind="list"${item.scalar ? ' data-plugin-scalar="1"' : ""}${disabled ? " disabled" : ""}>
    ${hint}</fieldset>`;
}
/* Zeile hinzufügen, entfernen oder verschieben; die Werte liest savePluginSettings aus den Zeilen (pluginFieldValue). */
function pluginRowAction(act, btn){
  const list = btn.closest && btn.closest("[data-plugin-list]"), rows = list && list.querySelector("[data-plugin-rows]"), row = btn.closest("[data-plugin-row]"), tpl = list && list.querySelector("template[data-plugin-template]");
  if (act === "plugin-row-add"){ const first = tpl && tpl.content && tpl.content.firstElementChild; if (rows && first) rows.appendChild(first.cloneNode(true)); }
  else if (act === "plugin-row-del"){ if (row && row.remove) row.remove(); }
  else if (act === "plugin-row-up"){ if (row && rows && row.previousElementSibling) rows.insertBefore(row, row.previousElementSibling); }
  else if (act === "plugin-row-down"){ if (row && rows && row.nextElementSibling) rows.insertBefore(row.nextElementSibling, row); }
}
function pluginCellValue(el){
  const kind = el.dataset.cellKind, raw = String(el.value == null ? "" : el.value).trim();
  if (!raw) return undefined;
  if (kind === "bool") return raw === "true";
  if (kind === "number"){ const n = Number(raw); if (!Number.isFinite(n)) throw {message:`„${el.dataset.pluginCell}“ ist keine Zahl.`}; return n; }
  return raw;
}
function pluginListValue(el){
  const list = el.closest && el.closest("[data-plugin-list]"), scalar = el.dataset.pluginScalar === "1", out = [];
  for (const row of (list && list.querySelectorAll("[data-plugin-row]")) || []){
    const cells = [...(row.querySelectorAll("[data-plugin-cell]") || [])], value = {};
    for (const cell of cells){ const v = pluginCellValue(cell); if (v !== undefined) value[cell.dataset.pluginCell] = v; }
    if (scalar){ const v = cells.length ? pluginCellValue(cells[0]) : undefined; if (v !== undefined) out.push(v); }
    else if (Object.keys(value).length) out.push(value);
  }
  return out.length ? out : undefined;
}
function pluginSettingsForm(r){
  const props = pluginSchemaProps(r.schema), keys = Object.keys(props);
  if (!keys.length) return '<p class="dim" style="margin:6px 0">keine Einstellungen</p>';
  const denied = typeof roleWhy === "function" ? roleWhy("project.plugins.update") : "";
  const missing = pluginMissing(r.schema, r.settings), req = Array.isArray(r.schema.required) ? r.schema.required : [];
  const fields = keys.map(k => pluginFieldHtml(r.name, k, props[k] || {}, (r.settings || {})[k], req.includes(k), !!denied)).join("");
  return `<details id="plugin-cfg-${esc(r.name)}" style="margin:6px 0"><summary><b>Einstellungen</b>${missing.length ? ` <span class="dim">· fehlt: ${esc(missing.join(", "))}</span>` : ""}</summary>
    <form data-plugin-settings="${esc(r.name)}" style="margin:6px 0 0">${fields}
      <button class="btn pri" data-act="lib-plugin-save" data-plugin="${esc(r.name)}"${denied ? " disabled" : ""}>Einstellungen speichern</button>
      ${denied ? `<p class="note warn" role="status" style="margin:6px 0">${esc(denied)}</p>` : ""}
      <div id="plugin-msg-${esc(r.name)}" class="dim" role="status" style="margin-top:6px"></div></form></details>`;
}
function pluginSettingSet(gy, name, key, value){
  const L = gy.split("\n"), pr = typeof psTopRange === "function" ? psTopRange(L, "plugins") : null;
  if (!pr){ if (value === undefined) return gy; return pluginSettingSet(psSet(gy, "plugins", name, {}), name, key, value); }
  let ci = 2; for (let i = pr[0] + 1; i < pr[1]; i++){ if (L[i].trim() && !/^\s*#/.test(L[i]) && /^\s/.test(L[i])){ ci = psIndent(L[i]); break; } }
  const keyRe = new RegExp("^ {" + ci + "}" + name + ":(\\s|$)");
  let start = -1; for (let i = pr[0] + 1; i < pr[1]; i++) if (keyRe.test(L[i])){ start = i; break; }
  if (start < 0){ if (value === undefined) return gy; return pluginSettingSet(psSet(gy, "plugins", name, {}), name, key, value); }
  let end = start + 1; while (end < pr[1] && (L[end].trim() === "" || /^\s*#/.test(L[end]) || psIndent(L[end]) > ci)) end++;
  while (end - 1 > start && L[end - 1].trim() === "") end--;
  const block = ["plugin:", ...L.slice(start + 1, end).map(l => l.startsWith(" ".repeat(ci)) ? l.slice(ci) : l)];
  let out = psSet(block.join("\n"), "plugin", key, value);
  if (!out.trim() || /^plugin:\s*(#.*)?$/.test(out)) out = "plugin: {}";
  const lines = out.split("\n"); lines[0] = " ".repeat(ci) + name + ":";
  for (let i = 1; i < lines.length; i++) lines[i] = " ".repeat(ci) + lines[i];
  L.splice(start, end - start, ...lines);
  return L.join("\n");
}
function pluginCfg(){ const p = S.cfg && S.cfg.plugins; return p && typeof p === "object" && !Array.isArray(p) ? p : {}; }
function pluginNames(){ return new Set(Object.keys(pluginCfg()).filter(n => PLUGIN_NAME.test(n))); }
function pluginStatus(){
  if (!S.book) return {state:"none", text:"nur im Buch"};
  const n = pluginNames().size;
  return n ? {state:"ok", text:n + " eingeschaltet"} : {state:"none", text:"keine eingeschaltet"};
}
function pluginKindKey(value){
  return String(value == null ? "" : value).toLocaleLowerCase("de").replace(/[^a-z0-9äöüß]+/g, "");
}
function pluginCatalog(manifest){
  const d = ((manifest || {}).plugins || {}).defaults || {};
  const meta = d.meta && typeof d.meta === "object" && !Array.isArray(d.meta) ? d.meta : {}, out = new Set();
  for (const [name, entry] of Object.entries(meta)){
    if (!PLUGIN_NAME.test(name) || PLUGIN_LIBRARY.has(name)) continue;
    const level = entry && typeof entry === "object" && !Array.isArray(entry) ? String(entry.level || "book") : "book";
    if (level !== "book") continue;
    out.add(name);
  }
  return out;
}
function pluginSuggestions(cfg, manifest){
  const d = ((manifest || {}).plugins || {}).defaults || {}, base = Array.isArray(d.base) ? d.base : [];
  const types = d.book_types && typeof d.book_types === "object" ? d.book_types : {};
  const kind = pluginKindKey(((cfg || {}).project || {}).book_type);
  const out = new Map(base.filter(n => PLUGIN_NAME.test(n)).map(n => [n, "base"]));
  for (const [name, keys] of Object.entries(types)) if (PLUGIN_NAME.test(name) && kind && Array.isArray(keys) && keys.some(k => { const key = pluginKindKey(k); return key && kind.includes(key); }) && !out.has(name)) out.set(name, "book_type");
  return out;
}
async function pluginDirNames(dir){
  try { const rows = await GW_PORTS.git.listDir(dir, S.readRef); return new Set((rows || []).filter(f => f && f.type === "dir" && PLUGIN_NAME.test(f.name)).map(f => f.name)); }
  catch (e) { return new Set(); }
}
async function pluginData(){
  if (!S.book) return {book:false, rows:[]};
  const cfg = S.cfg || {}, on = pluginCfg();
  const gy = await getFile("ghostwriter.yml", S.readRef, false).catch(() => null);
  if (gy) S.pluginsSeen = {text:gy.text, sha:gy.sha || ""};
  let manifest = {};
  try { manifest = window.jsyaml.load((await getFile("ghostwriter-manifest.yml", S.readRef, false)).text) || {}; } catch (e) {}
  const [installed, data] = await Promise.all([pluginDirNames(".ghostwriter/plugins"), pluginDirNames("plugins")]);
  const cat = pluginCatalog(manifest), sug = pluginSuggestions(cfg, manifest),
    names = [...new Set([...Object.keys(on), ...cat.keys(), ...sug.keys(), ...installed, ...data])].filter(n => PLUGIN_NAME.test(n)).sort(), metas = {};
  await Promise.all([...installed].map(async n => { try { metas[n] = window.jsyaml.load((await getFile(`.ghostwriter/plugins/${n}/plugin.yml`, S.readRef, false)).text) || {}; } catch (e) { metas[n] = null; } }));
  const rows = names.map(n => {
    const m = metas[n], meta = pluginMeta(manifest, n, m);
    const own = on[n] && typeof on[n] === "object" && !Array.isArray(on[n]) ? on[n] : {}, schema = m && m.settings && typeof m.settings === "object" && !Array.isArray(m.settings) ? m.settings : null;
    return {name:n, enabled:Object.hasOwn(on, n), origin:Object.hasOwn(on, n) ? "book" : sug.has(n) ? "default" : cat.has(n) ? "catalog" : "unset", reason:sug.get(n) || "",
      installed:installed.has(n), data:data.has(n), title:meta.title, version:m ? String(m.version || "") : "",
      description:meta.description, schema, settings:own, missing:pluginMissing(schema, own),
      own:Object.keys(own)};
  });
  SET.plugins = rows;
  return {book:true, rows};
}
function pluginBody(pd){
  if (!pd || !pd.book) return `<section class="card"><b>Plugins</b><p class="dim" style="margin:6px 0">Plugins gehören zu einem Buch. Öffne zuerst ein Buch, dann kannst du sie hier ein- und ausschalten.</p></section>`;
  const rows = pd.rows || []; SET.plugins = rows;
  if (!rows.length) return `<section class="card"><b>Plugins</b><p class="dim" style="margin:6px 0">Keine Plugins gefunden. Ein Plugin wird beim Anlegen eines Buchs vorgeschlagen oder in <code>ghostwriter.yml</code> unter <code>plugins</code> eingetragen.</p></section>`;
  const tr = rows.map(r => {
    const bits = [];
    if (r.version) bits.push("Version " + r.version);
    if (r.origin === "default") bits.push(r.reason === "base" ? "Vorschlag Grundpaket" : "Vorschlag Buchtyp");
    else if (r.enabled) bits.push("eingeschaltet");
    else if (r.installed) bits.push("eingespielt, aus");
    else if (r.origin === "catalog") bits.push("verfügbar");
    if (r.enabled && !r.installed) bits.push("noch nicht eingespielt");
    if (r.data) bits.push("Daten vorhanden");
    if (r.own.length) bits.push("eigene Einstellungen: " + r.own.join(", "));
    if (r.enabled && r.schema && r.missing.length) bits.push("eingeschaltet, aber nicht konfiguriert: " + r.missing.join(", "));
    const description = r.description || (pluginLang() === "en" ? "no description available" : "keine Beschreibung hinterlegt");
    const config = r.enabled ? (Object.keys(pluginSchemaProps(r.schema)).length ? `<button class="btn" data-act="lib-plugin-config" data-plugin="${esc(r.name)}">Konfigurieren</button>${pluginSettingsForm(r)}` : '<span class="dim">keine Einstellungen</span>') : "";
    return `<tr><td><label><input type="checkbox" data-plugin="${esc(r.name)}"${r.enabled ? " checked" : ""}> <b>${esc(r.title)}</b></label><div class="dim"><code>${esc(r.name)}</code> · ${esc(description)}</div>${config}</td><td class="dim">${esc(bits.join(" · "))}</td></tr>`;
  }).join("");
  return `<section class="card"><b>Plugins im Buch</b><p class="dim" style="margin:6px 0">Plugins erweitern das Buch um Abläufe für einen Buchtyp oder eine Aufgabe. Alle verfügbaren Buch-Plugins stehen zur Auswahl; Vorschläge für das Grundpaket und den Buchtyp sind markiert. Nicht eingetragen heißt ausgeschaltet; beim Ausschalten wird der Eintrag samt Einstellungen aus <code>ghostwriter.yml</code> entfernt, die Daten unter <code>plugins/&lt;name&gt;/</code> bleiben erhalten. Die Einstellungen je Plugin stehen direkt darunter.</p>
    <table class="kv"><tr><th>Plugin</th><th>Stand</th></tr>${tr}</table>
    <button class="btn" data-act="set-plugins-save">Auswahl speichern</button><div id="setplugins" class="dim" role="status" style="margin-top:6px"></div>
    <p class="dim">Ein eingeschaltetes Plugin wird beim nächsten Update-Lauf nach <code>.ghostwriter/plugins/&lt;name&gt;/</code> geholt.</p></section>`;
}
async function savePlugins(){
  if (!S.book) throw {message:"Plugins gehören zu einem Buch. Öffne zuerst ein Buch."};
  const boxes = [...document.querySelectorAll("[data-plugin]")];
  const want = new Set(boxes.filter(b => b.checked).map(b => b.dataset.plugin).filter(n => PLUGIN_NAME.test(n)));
  const cur = pluginNames(), add = [...want].filter(n => !cur.has(n)).sort(), del = [...cur].filter(n => !want.has(n)).sort();
  if (!add.length && !del.length){ S.msg = {kind:"info", html:"Keine Änderung – nichts gespeichert."}; return pluginBack(); }
  const denied = roleWhy("project.plugins.update"); if (denied) throw {message:denied};
  const lines = []; if (add.length) lines.push("Einschalten: " + add.join(", ")); if (del.length) lines.push("Ausschalten: " + del.join(", "));
  if (!confirm("Plugins ändern?\n\n" + lines.join("\n") + "\n\nEingeschaltete Plugins werden beim nächsten Update-Lauf eingespielt. Beim Ausschalten wird der Eintrag samt Einstellungen aus ghostwriter.yml entfernt; die Daten unter plugins/<name>/ bleiben erhalten.")) return;
  busy("Plugins werden gespeichert …");
  const work = await prepareWork(), curFile = await getFile("ghostwriter.yml", work, true), seen = S.pluginsSeen;
  if (seen && seen.sha && curFile.sha && seen.sha !== curFile.sha && seen.text !== curFile.text) throw {message:"Plugins: ghostwriter.yml wurde inzwischen an anderer Stelle geändert. Öffne die Einstellungen neu."};
  const cfg0 = window.jsyaml.load(curFile.text) || {}, old = cfg0.plugins && typeof cfg0.plugins === "object" && !Array.isArray(cfg0.plugins) ? cfg0.plugins : {};
  let gy = curFile.text;
  for (const n of add) gy = psSet(gy, "plugins", n, Object.hasOwn(old, n) ? old[n] : {});
  for (const n of del) gy = psSet(gy, "plugins", n, undefined);
  const cfg1 = window.jsyaml.load(gy) || {}, got = new Set(Object.keys(cfg1.plugins && typeof cfg1.plugins === "object" && !Array.isArray(cfg1.plugins) ? cfg1.plugins : {}));
  for (const n of want) if (!got.has(n)) throw {message:`Plugin „${n}“ ließ sich nicht sicher einschalten. Es wurde nichts gespeichert.`};
  for (const n of cur) if (!want.has(n) && got.has(n)) throw {message:`Plugin „${n}“ ließ sich nicht sicher ausschalten. Es wurde nichts gespeichert.`};
  S.msg = savedMsg("Plugins gespeichert.", await commit(changed({"ghostwriter.yml":gy}, {"ghostwriter.yml":curFile.text}), "Plugins geändert", {action:"project.plugins.update"}));
  S.pluginsSeen = null;
  return pluginBack();
}
function pluginBack(){ return bookSettingsBack() || settingsView("plugins"); }
function pluginFieldValue(el){
  const kind = el.dataset.pluginKind, raw = String(el.value == null ? "" : el.value).trim();
  if (kind === "list") return pluginListValue(el);
  if (!raw) return undefined;
  if (kind === "bool") return raw === "true";
  if (kind === "number"){ const n = Number(raw); if (!Number.isFinite(n)) throw {message:`„${el.dataset.pluginField}“ ist keine Zahl.`}; return n; }
  if (kind === "json"){ try { return JSON.parse(raw); } catch (e) { throw {message:`„${el.dataset.pluginField}“ ist kein gültiges JSON.`}; } }
  return raw;
}
async function savePluginSettings(name){
  if (!S.book) throw {message:"Plugins gehören zu einem Buch. Öffne zuerst ein Buch."};
  const row = (SET.plugins || []).find(r => r.name === name);
  if (!row || !row.schema) throw {message:`Plugin „${name}“ hat kein Einstellungs-Schema.`};
  const schema = row.schema, cur = row.settings && typeof row.settings === "object" ? row.settings : {}, next = Object.assign({}, cur), changes = [];
  const els = [...document.querySelectorAll(`[data-plugin-settings="${name}"] [data-plugin-field]`)];
  for (const el of els){
    const key = el.dataset.pluginField, value = pluginFieldValue(el);
    if (value === undefined) delete next[key]; else next[key] = value;
    if (!psEq(value, cur[key])) changes.push({key, value});
  }
  if (!changes.length){ S.msg = {kind:"info", html:"Keine Änderung – nichts gespeichert."}; return pluginBack(); }
  const errors = []; psCheck(schema, next, `plugins.${name}`, errors);
  if (errors.length) throw {message:`Plugin „${name}“ nicht gespeichert: ` + errors.join("; ")};
  const denied = roleWhy("project.plugins.update"); if (denied) throw {message:denied};
  const lines = changes.map(c => `${c.key}: ${c.value === undefined ? "nicht gesetzt" : JSON.stringify(c.value)}`);
  if (!confirm(`Einstellungen für „${name}“ speichern?\n\n` + lines.join("\n") + "\n\nGespeichert wird ghostwriter.yml als Änderungspaket; nur geänderte Felder werden geschrieben, Kommentare bleiben erhalten.")) return;
  busy("Plugin-Einstellungen werden gespeichert …");
  const work = await prepareWork(), curFile = await getFile("ghostwriter.yml", work, true), seen = S.pluginsSeen;
  if (seen && seen.sha && curFile.sha && seen.sha !== curFile.sha && seen.text !== curFile.text) throw {message:"Plugins: ghostwriter.yml wurde inzwischen an anderer Stelle geändert. Öffne die Einstellungen neu."};
  let gy = curFile.text; for (const c of changes) gy = pluginSettingSet(gy, name, c.key, c.value);
  const cfg1 = window.jsyaml.load(gy) || {}, got = (cfg1.plugins || {})[name] || {};
  for (const c of changes){ if (c.value === undefined ? c.key in got : !psEq(got[c.key], c.value)) throw {message:`Plugin „${name}“: das Feld ${c.key} ließ sich nicht sicher schreiben. Es wurde nichts gespeichert.`}; }
  S.msg = savedMsg(`Einstellungen für „${name}“ gespeichert.`, await commit(changed({"ghostwriter.yml":gy}, {"ghostwriter.yml":curFile.text}), `Plugin ${name}: Einstellungen geändert`, {action:"project.plugins.update"}));
  S.pluginsSeen = null;
  return pluginBack();
}
/* „Seitenspalten ausblenden“ (#1308): Schalter je Gerät statt eines Knopfs über dem Manuskript.
   Der Name meint die breite Abschnittsseite, nicht den Darstellungsmodus „Nur Text“ im Chat. */
const WIDE_TEXT_KEY = "gw.wide.text";
function setColumnsOn(){ return store.get(WIDE_TEXT_KEY) === "1"; }
function setColumnsCard(){
  return `<section class="card"><b>Seitenspalten ausblenden</b><p class="dim" style="margin:6px 0">Gilt für die breite Abschnitts-, Kapitel- und Figurenseite: an = nur der Inhalt in der Mitte, aus = Seitenspalten bleiben. Der Zustand bleibt auf diesem Gerät und gilt sofort.</p>
    <label style="display:flex;gap:8px;align-items:flex-start;font-size:var(--font-14)"><input type="checkbox" data-act="set-columns-off" ${setColumnsOn() ? "checked" : ""}><span>Seitenspalten ausblenden<div class="dim">Blendet Sitemap und Reiter aus; der Inhalt bekommt die volle Breite.</div></span></label><div id="setcols" class="dim" style="margin-top:6px" role="status"></div></section>`;
}
function setColumnsToggle(on){
  store.set(WIDE_TEXT_KEY, on ? "1" : "");
  const pages = typeof document !== "undefined" && document.querySelectorAll ? document.querySelectorAll("#gw-abschnitt.gw-wide, #gw-kapitel.gw-side-grid, #gw-figur.gw-side-grid") : [];
  Array.prototype.forEach.call(pages, el => el.classList.toggle("gw-texton", !!on));
  return !!on;
}
/* „Chat-Funktionen anzeigen“ (#951): Aktionen mit Zustand „chat“ stehen in der Web-App nicht in der Leiste;
   der Schalter holt sie ausgegraut mit Grund zurück. Die Liste führt apps/shared/s06-darstellung.js. */
const SET_CHAT_KEY = "gw.set.chat";
function chatFunktionenZeigen(){ return store.get(SET_CHAT_KEY) === "1"; }
function setChatToggle(on){ store.set(SET_CHAT_KEY, on ? "1" : ""); return !!on; }
function setChatCard(){
  const on = chatFunktionenZeigen();
  return `<section class="card"><b>Chat-Funktionen anzeigen</b><p class="dim" style="margin:6px 0">Aktionen, die es nur im Chat gibt (Varianten, Assistenten-Fragen, Sammelband freigeben), stehen hier nicht in der Leiste. Der Schalter zeigt sie ausgegraut mit Grund. Gilt ab der nächsten Ansicht und bleibt auf diesem Gerät.</p>
    <label style="display:flex;gap:8px;align-items:flex-start;font-size:var(--font-14)"><input type="checkbox" data-act="set-chat" ${on ? "checked" : ""}><span>Chat-Funktionen anzeigen<div class="dim">Ausgegraut und nicht anklickbar; der Tooltip nennt „Das geht im Chat.“</div></span></label><div id="setchat" class="dim" style="margin-top:6px" role="status"></div></section>`;
}
/* Äußerer Abstand des Buchinhalts (#1383): ein Regler für Buch, Abschnitt und Einstellungen, beide Seiten gleich,
   mindestens 15 px, je Gerät. Gesetzt wird nur --gw-margin an der Wurzel; die Ansichten lesen die Variable. */
const SET_MARGIN_KEY = "gw.margin", SET_MARGIN_OLD = "gw.wide.margin", SET_MARGIN_MIN = 15, SET_MARGIN_MAX = 240, SET_MARGIN_DEF = 24;
function setMarginClamp(v){ const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(SET_MARGIN_MAX, Math.max(SET_MARGIN_MIN, n)) : SET_MARGIN_DEF; }
function setMarginOn(){
  const raw = store.get(SET_MARGIN_KEY), old = raw == null || raw === "" ? store.get(SET_MARGIN_OLD) : raw;
  return old == null || old === "" ? SET_MARGIN_DEF : setMarginClamp(old);
}
function setMarginApply(v){
  const use = setMarginClamp(v);
  if (typeof document !== "undefined" && document.documentElement && document.documentElement.style) document.documentElement.style.setProperty("--gw-margin", use + "px");
  return use;
}
function setMarginCard(){
  const cur = setMarginOn();
  return `<section class="card"><b>Abstand zum Fensterrand</b><p class="dim" style="margin:6px 0">Gilt für Buch, Abschnitt und Einstellungen: links und rechts gleich, mindestens 15 px. Der Zustand bleibt auf diesem Gerät.</p>
    <label style="display:block;margin:6px 0;font-size:var(--font-13)">Abstand <input type="range" id="setmargin" data-act="set-margin" min="${SET_MARGIN_MIN}" max="${SET_MARGIN_MAX}" step="1" value="${cur}" style="width:min(320px,60%);vertical-align:middle"> <output id="setmarginval" for="setmargin">${cur} px</output></label><div id="setmarginmsg" class="dim" style="margin-top:6px" role="status"></div></section>`;
}
function setMarginToggle(v){
  const use = setMarginClamp(v);
  store.set(SET_MARGIN_KEY, String(use));
  return setMarginApply(use);
}
setMarginApply(setMarginOn());
function setStatus(o){
  const out = {};
  const perm = o.conn.perms ? [o.conn.perms.pull ? "Lesen" : "", o.conn.perms.push ? "Schreiben" : "", o.conn.perms.admin ? "Verwalten" : ""].filter(Boolean).join(", ") || "keine" : "";
  if (!token()) out.konto = {state:"err", text:"nicht angemeldet"};
  else if (o.conn.error) out.konto = {state:"err", text:o.conn.error};
  else {
    const exp = o.conn.expires ? String(o.conn.expires).slice(0, 10) : "";
    const days = exp ? Math.ceil((new Date(exp) - Date.now()) / 86400000) : null;
    const who = "angemeldet als " + (o.conn.login || "?");
    out.konto = days != null && days <= 14 ? {state:"warn", text:`${who} · Token läuft am ${exp} ab`} : {state:"ok", text: who + (perm && perm !== "keine" ? " · " + perm : "")};
  }
  const ver = o.ver || {warn:false, text:""};
  const upd = typeof UPD !== "undefined" && UPD.ready;
  const verText = upd ? "neue Fassung bereit" : ver.warn ? "Repository weicht ab" : ver.text || ("App " + APP_VERSION);
  out.geraet = {state: upd || ver.warn || !!o.st.unsaved ? "warn" : "ok", text: verText + (o.st.unsaved ? ` · ${o.st.unsaved} nicht hochgeladen` : ` · ${fmtBytes(o.st.storageUsed)} belegt`)};
  if (!o.ans) out.darstellung = {state:"none", text:"nicht verfügbar"};
  else if (o.ans.state === "ok") out.darstellung = {state: o.ans.style && o.ans.style !== "standard" ? "ok" : "none", text:"Antwortstil: " + ({"kurz-und-klar":"Kurz und klar", vorlesbar:"Vorlesbar"}[o.ans.style] || "Standard")};
  else if (o.ans.state === "single") out.darstellung = {state:"none", text:"Einzelbuch – kein Profil"};
  else out.darstellung = {state:"none", text:"kein Profil"};
  out.erweitert = {state:"none", text:"Adresse für lokale Server"};
  out.fehler = o.errs.length ? {state:"err", text:`${o.errs.length} gemerkt`} : {state:"ok", text:"keine"};
  return out;
}
function setTabButton(t, state, active){
  const text = (state && state.text) || "";
  return `<button type="button" class="set-tab${active ? " on" : ""}" role="tab" id="settab-${t.key}" data-act="set-tab" data-tab="${t.key}" aria-selected="${active ? "true" : "false"}" aria-controls="set-${t.key}" title="${esc(t.title + (text ? ": " + text : ""))}"><i class="ti ${t.icon}" aria-hidden="true"></i><span>${esc(t.title)}</span><span class="set-st ${(state && state.state) || "none"}" aria-hidden="true"><span class="set-dot"></span></span></button>`;
}
function setPanel(t, state, active, body){
  const text = (state && state.text) || "";
  return `<section class="set-panel" id="set-${t.key}" data-set="${t.key}" role="tabpanel" aria-labelledby="settab-${t.key}"${active ? "" : " hidden"}>${text ? `<p class="set-tabstate"><span class="set-st ${state.state}"><span class="set-dot"></span>${esc(text)}</span></p>` : ""}${body || ""}</section>`;
}
/* Verbindungstest je Anbieter: meldet nur Status und Anzahl der Modelle, nie den Schlüssel oder Antwortinhalte. */
async function kiTest(id){
  const p = KI_PROVIDERS[id]; if (!p) return "Unbekannte Verbindung.";
  const key = kiKeyValue(id); if (!key) return "Kein Schlüssel gespeichert.";
  try {
    const r = await fetch(p.url, {headers:p.headers(key), cache:"no-store"});
    if (r.status === 401 || r.status === 403) return "Die Verbindung hat den Schlüssel abgelehnt (HTTP " + r.status + ").";
    if (!r.ok) return "Die Verbindung antwortet mit HTTP " + r.status + ".";
    const j = await r.json().catch(() => null), n = j && (Array.isArray(j.data) ? j.data.length : Array.isArray(j.models) ? j.models.length : null);
    return "Verbindung in Ordnung" + (n != null ? " (" + n + " Modelle sichtbar)." : ".");
  } catch (e) { return "Keine Verbindung: Netzwerk oder Freigabe (CORS) verhindert den Aufruf."; }
}
/* Eine HTML-Antwort ist keine Modellliste: Open WebUI liefert unter /v1/... die Weboberfläche (#1378). */
async function kiModelsAt(base, h){
  const r = await fetch(base + "/v1/models", {headers:h, cache:"no-store"});
  const ct = String((r.headers && typeof r.headers.get === "function" && r.headers.get("content-type")) || "").toLowerCase();
  let j = null, html = ct.includes("text/html");
  if (!html){
    try { j = typeof r.json === "function" ? await r.json() : JSON.parse(await r.text()); }
    catch (e) { html = true; }
  }
  const list = (j && Array.isArray(j.data) ? j.data : j && Array.isArray(j.models) ? j.models : []).map(x => x && (x.id || x.name)).filter(Boolean);
  return {status:r.status, ok:!!r.ok, html, list, base};
}
/* Bleibt die Antwort HTML, einmal /api ergänzen und das Ergebnis zeigen (#1378). */
async function kiServerModels(base, h){
  const first = await kiModelsAt(base, h);
  if (!first.html || /\/api$/i.test(base)) return first;
  const second = await kiModelsAt(base + "/api", h);
  return second.html ? first : second;
}
async function kiTestServer(){
  const srv = kiServer(), url = kiOpenAiBase(srv.url);
  if (!/^https?:\/\//i.test(url)) return "Bitte eine Adresse mit http:// oder https:// eintragen.";
  const h = {}; if (srv.key) h.Authorization = "Bearer " + srv.key;
  try {
    const m = await kiServerModels(url, h);
    if (m.html) return KI_WEB_HINT;
    if (!m.ok) return "Der Server antwortet mit HTTP " + m.status + ".";
    if (!m.list.length) return "Verbindung in Ordnung, aber keine Modelle sichtbar.";
    const model = srv.model || m.list[0], started = Date.now();
    const tr = await fetch(m.base + "/v1/chat/completions", {method:"POST", cache:"no-store", headers:Object.assign({"Content-Type":"application/json"}, h),
      body:JSON.stringify({model, messages:[{role:"user", content:"Antworte mit OK."}], max_tokens:8, temperature:0})});
    if (!tr.ok) return "Modelle sichtbar (" + m.list.length + "), aber der Testlauf antwortet mit HTTP " + tr.status + ".";
    const tj = await tr.json().catch(() => null), id = (tj && tj.model) || model;
    return "Verbindung in Ordnung (" + m.list.length + " Modelle" + (m.base === url ? "" : " über /api") + "). Testlauf: " + id + " in " + (Date.now() - started) + " ms.";
  } catch (e) { return "Keine Verbindung: Server nicht erreichbar oder Freigabe (CORS) fehlt."; }
}
/* Verbindung und Modell ändern: Commit in ghostwriter.yml erst nach Freigabefrage, Rechteprüfung wie bei den Projekteinstellungen. */
async function kiSaveProvider(keep){
  if (!S.book || S.view === "library-settings") return kiSaveLibrary();   /* Bibliothek-Einstellungen schreiben ai.yml, auch bei offenem Buch (#1382) */
  const prov = (($("ki-prov") || {}).value || ""), model = kiModelValue();
  if (!prov) throw {message:"Bitte eine KI-Verbindung wählen. Der bisherige Eintrag bleibt unverändert stehen."};
  needWrite(); const denied = roleWhy("project.providers.update"); if (denied) throw {message:denied};
  const old = kiProvider();
  if (old.provider === prov && old.model === model){ S.msg = {kind:"info", html:"Keine Änderung – nichts gespeichert."}; return kiSaveBack(keep); }
  if (!confirm("KI-Verbindung ändern?\n\nVerbindung: " + kiProviderName(prov) + (model ? "\nModell: " + model : "") + "\n\nDie Änderung wird als Commit in ghostwriter.yml geschrieben.")) return;
  const a = await GW_PORTS.git.account({fresh:true});
  return GW_PORTS.git.withAccount(a, async guard => {
    const work = await prepareWork(), cur = await getFile("ghostwriter.yml", work, true); guard();
    const text = psSet(cur.text, "ai_providers", "default", {provider:prov, model: model || KI_DEFAULT_MODELS[prov] || ""});
    const out = window.jsyaml.load(text) || {}, errors = [], schema = JSON.parse((await getFile("schemas/ghostwriter.schema.json", work, true)).text);
    psCheck(schema.properties.ai_providers.properties.default, out.ai_providers.default, "ai_providers.default", errors);
    if (errors.length) throw {message:"KI-Verbindung nicht gespeichert: " + errors.join("; ")};
    guard();
    const diff = changed({"ghostwriter.yml":text}, {"ghostwriter.yml":cur.text});
    if (!diff.length){ S.msg = {kind:"info", html:"Keine Änderung – nichts gespeichert."}; return kiSaveBack(); }
    S.msg = savedMsg("KI-Verbindung gespeichert.", await commit(diff, "KI-Verbindung geändert", {action:"project.providers.update"}));
    return kiSaveBack(keep);
  });
}
/* Ohne offenes Buch: Standard der Bibliothek in ai.yml auf dem Standard-Branch (#1125). Keine Schlüssel in der Datei. */
async function kiSaveLibrary(){
  const prov = (($("ki-prov") || {}).value || ""), model = kiModelValue();
  const url = kiOpenAiBase((($("ki-lib-srv-url") || {}).value || "").trim()), srvModel = (($("ki-lib-srv-model") || {}).value || "").trim();
  if (!prov) throw {message:"Bitte eine KI-Verbindung wählen. Der bisherige Eintrag bleibt unverändert stehen."};
  if (url && !/^https?:\/\//i.test(url)) throw {message:"Bitte eine Adresse mit http:// oder https:// eintragen."};
  needWrite(); const denied = roleWhy("project.providers.update"); if (denied) throw {message:denied};
  const old = kiLibAi(), oldSrv = kiLibServer();
  if (String(old.default_provider || "") === prov && String(old.default_model || "") === model && oldSrv.url === url && oldSrv.model === srvModel){
    S.msg = {kind:"info", html:"Keine Änderung – nichts gespeichert."}; return kiSaveBack();
  }
  const name = kiProviderName(prov);
  if (!confirm("KI-Standard der Bibliothek ändern?\n\nVerbindung: " + name + (model ? "\nModell: " + model : "") + (url ? "\nOpenAI-kompatible Schnittstelle: " + url : "") +
    "\n\nDie Änderung wird als Commit in ai.yml auf dem Standard-Branch geschrieben. Alle Bücher ohne eigene Angabe erben sie.")) return;
  const branch = await defaultBranch(), cur = await getFile("ai.yml", branch, true).catch(() => null);
  const data = (cur && window.jsyaml.load(cur.text || "")) || {}, ai = data.ai || {};
  ai.default_provider = prov;
  const modelUse = model || KI_DEFAULT_MODELS[prov] || "";
  if (modelUse) ai.default_model = modelUse; else delete ai.default_model;
  if (url) ai.local_server = {url, model:srvModel}; else delete ai.local_server;
  data.ai = ai;
  const text = window.jsyaml.dump(data, {lineWidth:-1, noRefs:true, sortKeys:false});
  const errors = [], schema = JSON.parse((await getFile("schemas/ai.schema.json", branch, true)).text);
  psCheck(schema, data, "ai", errors);
  if (errors.length) throw {message:"KI-Standard nicht gespeichert: " + errors.join("; ")};
  const diff = changed({"ai.yml":text}, {"ai.yml":(cur && cur.text) || ""});
  if (!diff.length){ S.msg = {kind:"info", html:"Keine Änderung – nichts gespeichert."}; return kiSaveBack(); }
  await commitDefault(diff, "KI-Standard der Bibliothek geändert", "project.providers.update");
  aiLibSet(ai);
  S.msg = {kind:"ok", html:"<b>KI-Standard der Bibliothek gespeichert.</b> <code>ai.yml</code> ist auf dem Standard-Branch."};
  return kiSaveBack();
}
async function ohBookConsentSet(optOut, keep){
  if (!S.book) throw {message:"Die Buch-Zustimmung braucht ein geöffnetes Buch."};
  needWrite(); const denied = roleWhy("project.settings.update"); if (denied) throw {message:denied};
  if (optOut === ohBookOptOut()) return keep ? psExtraOpen("consent", true) : bookSettingsBack() || settingsView("ki");
  if (!confirm(optOut ? "Dieses Buch von der Cloud-Übertragung ausnehmen?\n\nOpenHands-Aufträge für dieses Buch starten nicht mehr. Die Bibliothekszustimmung bleibt unverändert." : "Widerspruch dieses Buchs aufheben?\n\nEs gilt wieder die Zustimmung der Bibliothek.")) return;
  const work = await prepareWork(), cur = await getFile("ghostwriter.yml", work, true), text = libYamlScalar(cur.text, "cloud_consent", optOut ? false : undefined);
  const data = window.jsyaml.load(text) || {};
  if (optOut && data.cloud_consent !== false) throw {message:"Der Widerspruch ließ sich nicht sicher schreiben. Es wurde nichts gespeichert."};
  if (!optOut && "cloud_consent" in data) throw {message:"Der Widerspruch ließ sich nicht sicher entfernen. Es wurde nichts gespeichert."};
  const diff = changed({"ghostwriter.yml":text}, {"ghostwriter.yml":cur.text});
  if (!diff.length){ S.msg = {kind:"info", html:"Keine Änderung – nichts gespeichert."}; return keep ? psExtraOpen("consent", true) : bookSettingsBack() || settingsView("ki"); }
  await commit(diff, optOut ? "Buch widerspricht der Cloud-Übertragung" : "Widerspruch des Buchs aufgehoben", {action:"project.settings.update"});
  if (optOut) S.cfg.cloud_consent = false; else delete S.cfg.cloud_consent;
  S.msg = {kind:"ok", html:optOut ? "<b>Dieses Buch widerspricht der Cloud-Übertragung.</b> Neue Aufträge starten nicht." : "<b>Widerspruch aufgehoben.</b> Es gilt wieder die Zustimmung der Bibliothek."};
  return keep ? psExtraOpen("consent", true) : bookSettingsBack() || librarySettingsView("zugang");
}
/* Rücksprünge landen seit #1773 im Reiter „Verbindungen“ der Bibliothek-Einstellungen; ein Buchformular kehrt
   weiter in die Projektübersicht zurück (#1382). */
function kiSaveBack(keep){ if (keep && typeof psExtraOpen === "function") return psExtraOpen("ki", true); return S.view === "library-settings" ? librarySettingsView("zugang") : bookSettingsBack() || librarySettingsView("zugang"); }
/* Ein Buchformular in den Bucheinstellungen (#1382) kehrt in die Projektübersicht zurück, nicht in die App-Einstellungen. */
function bookSettingsBack(){ if (S.view !== "project-settings-extra") return null; S.psExtra = null; return show("project"); }
function kiKeysBack(){ return librarySettingsView("zugang"); }
function libAssistant(){ return SET.assistant && typeof SET.assistant === "object" && !Array.isArray(SET.assistant) ? SET.assistant : {}; }
function libSkillSlug(){
  const a = libAssistant(), who = String(a.author || (a.git || {}).name || "autor");
  const repo = String(S.repo || "bibliothek");
  return (who.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "autor") + "-auf-" + repo.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
}
function libTopRange(L, top){
  const re = new RegExp("^" + top + ":(\\s|$)"), s = L.findIndex(l => re.test(l)); if (s < 0) return null;
  let e = s + 1; while (e < L.length && (L[e].trim() === "" || /^\s/.test(L[e]) || /^#/.test(L[e]))) e++;
  while (e - 1 > s && (L[e - 1].trim() === "" || /^#/.test(L[e - 1]))) e--;
  return [s, e];
}
function libYamlScalar(text, key, value){
  const t = String(text || ""), re = new RegExp("^" + key + ":.*(?:\\n|$)", "m");
  if (value === undefined) return t.replace(re, "");
  const line = window.jsyaml.dump({[key]:value}, {lineWidth:-1, noRefs:true}).replace(/\n$/, "");
  return re.test(t) ? t.replace(re, line + "\n") : t.replace(/\n*$/, "") + "\n" + line + "\n";
}
function libYamlBlock(text, key, value){
  const L = String(text || "").split("\n"), r = libTopRange(L, key);
  if (value === undefined){ if (r) L.splice(r[0], r[1] - r[0]); return L.join("\n"); }
  const lines = window.jsyaml.dump({[key]:value}, {lineWidth:-1, noRefs:true, sortKeys:false}).replace(/\n$/, "").split("\n");
  if (r) L.splice(r[0], r[1] - r[0], ...lines);
  else { while (L.length && L[L.length - 1].trim() === "") L.pop(); L.push(...lines, ""); }
  return L.join("\n");
}
function libField(label, id, value, type, hint){
  return `<label style="display:block;margin:6px 0;font-size:var(--font-13)">${label}<input id="${id}" type="${type || "text"}" value="${esc(value == null ? "" : value)}" style="width:100%"${hint ? ` placeholder="${esc(hint)}"` : ""}></label>`;
}
function libArea(label, id, value, rows, hint){
  return `<label style="display:block;margin:6px 0;font-size:var(--font-13)">${label}<textarea id="${id}" rows="${rows || 3}" style="width:100%"${hint ? ` placeholder="${esc(hint)}"` : ""}>${esc(value == null ? "" : value)}</textarea></label>`;
}
function libSelect(label, id, value, options){
  return `<label style="display:block;margin:6px 0;font-size:var(--font-13)">${label}<select id="${id}" style="width:100%">${options.map(([v, t]) => `<option value="${esc(v)}"${String(value || "") === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
}
/* Freigabe-Haken (#1238, Q397): Die Zustimmung selbst bleibt in ai.yml und gilt für alle Bücher (#1384);
   ein Buch kann nur widersprechen (#1301). Seit #1752 steht der Haken auch hier, in den Bibliothek-Einstellungen,
   und braucht kein geöffnetes Buch: das Wecken der Sandbox hängt an der Zustimmung, nicht am Buch. */
function libCloudConsentCard(){
  const c = ohConsentLib(), granted = !!(c && c.granted === true), canWrite = ohConsentCanWrite();
  const state = !c ? "noch nicht entschieden" : granted ? `erteilt${c.granted_at ? " am " + esc(c.granted_at) : ""}${c.granted_by ? " von " + esc(c.granted_by) : ""}` : `widerrufen${c.revoked_at ? " am " + esc(c.revoked_at) : ""}${c.revoked_by ? " von " + esc(c.revoked_by) : ""}`;
  const open = !!(S.book && canWrite && typeof psExtraOpen === "function");
  return `<section class="card"><b>Zustimmung zur Cloud-Übertragung</b>
    <p class="dim" style="margin:6px 0">Gilt für alle Bücher dieser Bibliothek. Übertragen werden Buchinhalte, der Auftrag und der Sitzungsverlauf an OpenHands Cloud; die Sandbox-Laufzeit kostet Guthaben. Ein Buch kann mit <code>cloud_consent: false</code> in <code>ghostwriter.yml</code> widersprechen, nie aber erlauben, was hier verboten ist.</p>
    <table class="kv"><tr><td>Zustimmung</td><td><b>${state}</b></td></tr>${c && c.granted_at ? `<tr><td>Erteilt</td><td>${esc(c.granted_at)}${c.granted_by ? " · " + esc(c.granted_by) : ""}</td></tr>` : ""}${c && c.revoked_at ? `<tr><td>Widerrufen</td><td>${esc(c.revoked_at)}${c.revoked_by ? " · " + esc(c.revoked_by) : ""}</td></tr>` : ""}</table>
    <label style="display:flex;gap:8px;align-items:flex-start;font-size:var(--font-13);margin:8px 0"><input type="checkbox" data-act="lib-cloud-consent"${granted ? " checked" : ""}${canWrite ? "" : " disabled"}><span>Buchinhalte und Aufträge dürfen an OpenHands Cloud gehen<div class="dim">Gilt für alle Bücher dieser Bibliothek. Widerruf sperrt sofort jeden neuen Lauf; laufende Sitzungen werden nicht abgebrochen.</div></span></label>
    <p class="dim" style="margin:6px 0">Der Haken steht hier auch ohne geöffnetes Buch; ohne Zustimmung der Bibliothek weckt die App keine Sandbox und startet nichts. Neue Bücher erben die Zustimmung und fragen nicht erneut; ein Widerspruch des Buchs hat Vorrang und steht im geöffneten Buch unter <b>Bucheinstellungen › Cloud-Übertragung (Buch)</b>.</p>
    ${open ? '<button class="btn" data-act="ps-open-consent">Cloud-Übertragung im Buch öffnen</button>' : ""}</section>`;
}
/* Nach dem Erteilen oder Widerrufen zurück in die Ansicht, aus der der Klick kam: Buch oder Bibliothek. */
function libConsentBack(){
  return S.psExtra && S.psExtra.kind === "consent" && typeof psExtraOpen === "function" ? psExtraOpen("consent") : librarySettingsView("zugang");
}
async function libCloudConsentSave(granted){
  needWrite(); const denied = typeof roleWhy === "function" ? roleWhy("project.providers.update") : ""; if (denied) throw {message:denied};
  const old = ohConsentLib(), was = !!(old && old.granted === true);
  if (granted === was) return libConsentBack();
  if (!confirm(granted ? "Zustimmung zur Cloud-Übertragung erteilen?\n\nBuchinhalte, Aufträge und Sitzungsverlauf dürfen an OpenHands Cloud gehen. Jede Sandbox-Sitzung kostet Guthaben." : "Zustimmung zur Cloud-Übertragung widerrufen?\n\nNeue Läufe starten nicht mehr. Laufende Sitzungen werden nicht abgebrochen. Der Widerruf bleibt mit Zeitpunkt und Kennung in ai.yml stehen.")) return;
  const branch = await defaultBranch(), cur = await getFile("ai.yml", branch, true).catch(() => null);
  const data = (cur && window.jsyaml.load(cur.text || "")) || {}, ai = data.ai || {}, now = new Date().toISOString(), who = S.login || "";
  if (granted) ai.cloud_consent = {granted:true, granted_at:now, granted_by:who};
  else {
    const c = {granted:false};
    if (old && old.granted_at) c.granted_at = old.granted_at;
    if (old && old.granted_by) c.granted_by = old.granted_by;
    c.revoked_at = now; c.revoked_by = who; ai.cloud_consent = c;
  }
  data.ai = ai;
  const text = window.jsyaml.dump(data, {lineWidth:-1, noRefs:true, sortKeys:false});
  const errors = [], schema = JSON.parse((await getFile("schemas/ai.schema.json", branch, true)).text);
  psCheck(schema, data, "ai", errors);
  if (errors.length) throw {message:"Cloud-Zustimmung nicht gespeichert: " + errors.join("; ")};
  const diff = changed({"ai.yml":text}, {"ai.yml":(cur && cur.text) || ""});
  if (!diff.length){ S.msg = {kind:"info", html:"Keine Änderung – nichts gespeichert."}; return libConsentBack(); }
  await commitDefault(diff, granted ? "Cloud-Zustimmung der Bibliothek erteilt" : "Cloud-Zustimmung der Bibliothek widerrufen", "project.providers.update");
  aiLibSet(ai);
  S.msg = {kind:"ok", html:`<b>Cloud-Zustimmung ${granted ? "erteilt" : "widerrufen"}.</b> <code>ai.yml</code> ist auf dem Standard-Branch.`};
  return libConsentBack();
}
function libAssistantCard(){
  const a = libAssistant(), git = a.git || {}, voice = a.voice || {}, confirm = a.confirm || {};
  const missing = !a.format;
  return `<section class="card"><b>Assistenten-Profil</b>
    <p class="dim" style="margin:6px 0">Gilt für alle Bücher dieser Bibliothek. Gespeichert wird <code>assistant.yml</code> auf dem Standard-Branch; den persönlichen Skill erzeugt der Chat mit „Profil“.</p>
    ${missing ? '<p class="note warn" role="status">Noch kein Profil vorhanden. Mit dem Formular wird ein Minimalprofil angelegt; den Skill danach im Chat mit „Profil“ erzeugen.</p>' : ""}
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <div style="flex:1;min-width:220px">${libField("Git-Benutzer (Name)", "lib-a-git-name", git.name)}${libField("Git-E-Mail", "lib-a-git-email", git.email, "email")}</div>
      <div style="flex:1;min-width:220px">${libField("Autor", "lib-a-author", a.author)}${a.skill ? `<p class="dim" style="margin:6px 0;font-size:var(--font-13)">Persönlicher Skill: <code>${esc(a.skill)}</code> (Name nur im Chat ändern)</p>` : libField("Skill-Name", "lib-a-skill", libSkillSlug(), "text", "wird im Chat erzeugt")}</div>
    </div>
    ${libArea("Standard-Erzählstimme", "lib-a-voice", voice.text, 5, "Beschreibung der Stimme; kein Manuskripttext")}
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <div style="flex:1;min-width:180px">${libField("Perspektive", "lib-a-perspective", voice.perspective)}${libField("Zeitform", "lib-a-tense", voice.tense)}</div>
      <div style="flex:1;min-width:180px">${libField("Anrede", "lib-a-address", voice.address)}${libField("Sprachebene", "lib-a-register", voice.register)}</div>
    </div>
    ${libField("Ton (Komma)", "lib-a-tone", Array.isArray(voice.tone) ? voice.tone.join(", ") : voice.tone)}
    ${libArea("Stilmittel und Eigenheiten (eine je Zeile)", "lib-a-features", Array.isArray(voice.features) ? voice.features.join("\n") : voice.features, 3)}
    <p class="dim" style="margin:6px 0">Antwortstil „Kurz und klar“ bleibt unter Einstellungen › Antworten; dort wird auch der persönliche Skill mitgeführt.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <div style="flex:1;min-width:180px">${libSelect("Darstellung", "lib-a-display", a.display || "uebersichtlich", [["einfach", "einfach"], ["uebersichtlich", "übersichtlich"], ["erweitert", "erweitert"], ["text", "Text"]])}</div>
      <div style="flex:1;min-width:180px">${libSelect("Antwortmodus", "lib-a-answers", a.answers || "einfach", [["einfach", "einfach"], ["erweitert", "erweitert"]])}</div>
    </div>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <div style="flex:1;min-width:180px">${libSelect("Arbeitsmodus", "lib-a-work-modes", a.work_modes || "ask", [["ask", "fragen"], ["auto", "automatisch"]])}</div>
      <div style="flex:1;min-width:180px">${libSelect("Antwortsicherung", "lib-a-answer-backup", a.answer_backup || "vor_antwort", [["vor_antwort", "vor der Antwort"], ["hintergrund", "im Hintergrund"]])}</div>
      <div style="flex:1;min-width:180px">${libSelect("Sprache der Bedienung", "lib-a-interface", a.interface_language || "de", [["de", "Deutsch"], ["en", "Englisch"]])}</div>
    </div>
    <label style="display:flex;gap:8px;align-items:flex-start;font-size:var(--font-13);margin:8px 0"><input type="checkbox" id="lib-a-series-confirm"${confirm.series_create === false ? " checked" : ""}><span>Serien ohne Rückfrage speichern<div class="dim">Gilt nur für das Speichern einer Serie; Freigaben bleiben eigene Schritte.</div></span></label>
    <button class="btn" data-act="lib-assistant-save">Assistenten-Profil speichern</button>
    <div id="lib-assistant-msg" class="dim" role="status" style="margin-top:6px"></div></section>`;
}
function libFileCard(kind, title, path, help, file){
  const text = file && file.text != null ? file.text : "";
  return `<section class="card"><b>${esc(title)}</b><p class="dim" style="margin:6px 0">${help}</p>
    ${file && file.error ? `<p class="note err" role="status">${esc(file.error)}</p>` : ""}
    ${file && !file.error ? `<details><summary>${esc(path)} ansehen und bearbeiten</summary>
      <p class="dim">Nur ändern, wenn du die Datei kennst. Gespeichert wird als ein Commit auf dem Standard-Branch.</p>
      <textarea id="lib-file-${kind}" rows="12" style="width:100%;font-family:var(--font-mono-plain);font-size:var(--font-12)">${esc(text)}</textarea>
      <button class="btn" data-act="lib-file-save" data-kind="${kind}" style="margin-top:6px">Datei speichern</button>
      <div id="lib-file-msg-${kind}" class="dim" role="status" style="margin-top:6px"></div></details>` : `<p class="dim">Datei fehlt; sie wird beim nächsten Update bzw. durch den Chat angelegt.</p>`}</section>`;
}
async function libReadFile(path){
  try { const f = await getFile(path, "", true, false, {optional:true}); return f ? {text:f.text || "", sha:f.sha || ""} : null; }
  catch (e) { if (e && (e.code === "http_404" || e.status === 404)) return null; return {error:typeof errText === "function" ? errText(e) : ((e && e.message) || String(e))}; }
}
async function libAssistantSave(){
  needWrite();
  const denied = typeof roleWhy === "function" ? roleWhy("assistant.profile.save") : "";
  if (denied) throw {message:denied};
  const gitName = (($("lib-a-git-name") || {}).value || "").trim(), gitEmail = (($("lib-a-git-email") || {}).value || "").trim();
  const existing = libAssistant();
  const author = (($("lib-a-author") || {}).value || "").trim(), skill = (($("lib-a-skill") || {}).value || "").trim() || existing.skill || libSkillSlug();
  const branch = await defaultBranch(), cur = await getFile("assistant.yml", branch, true).catch(() => null);
  const data = (cur && window.jsyaml.load(cur.text || "")) || {};
  data.format = 1; data.repo = String((S.owner || "") + "/" + (S.repo || ""));
  if (author) data.author = author; else delete data.author;
  data.skill = skill;
  if (gitName || gitEmail){ data.git = {}; if (gitName) data.git.name = gitName; if (gitEmail) data.git.email = gitEmail; } else delete data.git;
  const voice = {};
  const put = (k, v) => { if (v != null && String(v).trim() !== "") voice[k] = String(v).trim(); };
  put("text", (($("lib-a-voice") || {}).value || ""));
  put("perspective", (($("lib-a-perspective") || {}).value || ""));
  put("tense", (($("lib-a-tense") || {}).value || ""));
  put("address", (($("lib-a-address") || {}).value || ""));
  put("register", (($("lib-a-register") || {}).value || ""));
  const tone = (($("lib-a-tone") || {}).value || "").split(",").map(s => s.trim()).filter(Boolean);
  if (tone.length) voice.tone = tone;
  const features = (($("lib-a-features") || {}).value || "").split("\n").map(s => s.trim()).filter(Boolean);
  if (features.length) voice.features = features;
  if (Object.keys(voice).length) data.voice = voice; else delete data.voice;
  data.display = (($("lib-a-display") || {}).value || "uebersichtlich");
  data.answers = (($("lib-a-answers") || {}).value || "einfach");
  data.work_modes = (($("lib-a-work-modes") || {}).value || "ask");
  data.answer_backup = (($("lib-a-answer-backup") || {}).value || "vor_antwort");
  data.interface_language = (($("lib-a-interface") || {}).value || "de");
  data.confirm = data.confirm && typeof data.confirm === "object" ? data.confirm : {};
  if ((($("lib-a-series-confirm") || {}).checked)) data.confirm.series_create = false; else delete data.confirm.series_create;
  if (!Object.keys(data.confirm).length) delete data.confirm;
  const schema = JSON.parse((await getFile("schemas/assistant.schema.json", branch, true)).text);
  const errors = [];
  if (typeof psCheck === "function") psCheck(schema, data, "assistant", errors);
  if (errors.length) throw {message:"Assistenten-Profil nicht gespeichert: " + errors.join("; ")};
  if (!confirm("Assistenten-Profil der Bibliothek speichern?\n\nDie Änderung wird als Commit in assistant.yml auf dem Standard-Branch geschrieben. Den persönlichen Skill danach im Chat mit „Profil“ erzeugen.")) return;
  let text = (cur && cur.text) || "";
  text = libYamlScalar(text, "format", 1);
  text = libYamlScalar(text, "repo", data.repo);
  text = libYamlScalar(text, "skill", data.skill);
  text = libYamlScalar(text, "author", data.author);
  text = libYamlScalar(text, "display", data.display);
  text = libYamlScalar(text, "answers", data.answers);
  text = libYamlScalar(text, "work_modes", data.work_modes);
  text = libYamlScalar(text, "answer_backup", data.answer_backup);
  text = libYamlScalar(text, "interface_language", data.interface_language);
  text = libYamlBlock(text, "git", data.git);
  text = libYamlBlock(text, "voice", data.voice);
  text = libYamlBlock(text, "confirm", data.confirm);
  const diff = changed({"assistant.yml":text}, {"assistant.yml":(cur && cur.text) || ""});
  if (!diff.length){ S.msg = {kind:"info", html:"Keine Änderung – nichts gespeichert."}; return librarySettingsView("bibliothek"); }
  await commitDefault(diff, "Assistenten-Profil der Bibliothek geändert", "assistant.profile.save");
  SET.assistant = data;
  S.msg = {kind:"ok", html:"<b>Assistenten-Profil gespeichert.</b> <code>assistant.yml</code> ist auf dem Standard-Branch."};
  return librarySettingsView("bibliothek");
}
async function libFileSave(kind){
  const path = kind === "providers" ? "providers.yml" : kind === "plugins" ? "ghostwriter-plugins.yml" : "";
  if (!path) throw {message:"Unbekannte Datei."};
  const el = $("lib-file-" + kind), out = $("lib-file-msg-" + kind);
  const text = (el && el.value != null) ? el.value : "";
  let data;
  try { data = window.jsyaml.load(text || ""); } catch (e) { throw {message:path + " ist kein gültiges YAML: " + ((e && e.message) || e)}; }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw {message:path + " muss ein YAML-Objekt enthalten."};
  if (kind === "providers" && !data.version) throw {message:"providers.yml braucht eine version."};
  needWrite();
  const action = kind === "providers" ? "project.providers.update" : "project.plugins.update";
  const denied = typeof roleWhy === "function" ? roleWhy(action) : "";
  if (denied) throw {message:denied};
  if (!confirm(path + " speichern?\n\nDie Änderung wird als ein Commit auf dem Standard-Branch geschrieben.")) return;
  const cur = await getFile(path, await defaultBranch(), true).catch(() => null);
  const diff = changed({[path]:text}, {[path]:(cur && cur.text) || ""});
  if (!diff.length){ if (out) out.textContent = "Keine Änderung – nichts gespeichert."; return; }
  await commitDefault(diff, path + " geändert", action);
  if (out) out.textContent = "Gespeichert.";
  return librarySettingsView(kind === "providers" ? "zugang" : "bibliothek");
}
/* Bibliothek-Einstellungen als Reiter (#1773, Q485): Bibliothek, KI, Verbindungen, Connectoren, Website.
   Alles, was für das Repository gilt, steht hier; die Geräte-Einstellungen behalten Konto, Darstellung,
   App und Gerät, Erweitert und Fehlermeldungen. Der Reiter „Website“ hängt sich ein, sobald die
   Seiten-Einstellungen ihre Karte liefern (websiteTabHtml, Q479). Keine KI-Karte ändert ihre Logik, nur Ort,
   Reiter, Ampel und Sprungziele. */
async function librarySettingsView(openTab){
  S.view = "library-settings"; crumbs(); busy("Bibliothek-Einstellungen werden geladen …");
  try { const d = await kiReadYaml("ai.yml", "ai.yml"); aiLibSet(d.ai); } catch (e) { SET.aiLib = SET.aiLib || {}; }
  try { SET.assistant = await kiReadYaml("assistant.yml", "assistant.yml"); } catch (e) { SET.assistant = SET.assistant || {}; }
  SET.libFiles = {providers: await libReadFile("providers.yml"), plugins: await libReadFile("ghostwriter-plugins.yml")};
  const libPlugins = typeof libPluginsCard === "function" ? await libPluginsCard() : "";
  const books = Array.isArray(S.lib && S.lib.books) ? S.lib.books.length : 0;
  const repo = S.owner && S.repo ? S.owner + "/" + S.repo : "";
  const tabs = libsetTabs(), status = libsetStatus({repo, books});
  let active = libsetTabFrom(openTab) || libsetTabFrom(store.get(LIBSET_TAB_KEY));
  if (!active) active = (tabs.find(t => status[t.key] && (status[t.key].state === "warn" || status[t.key].state === "err")) || tabs[0]).key;
  if (store.get(LIBSET_TAB_KEY) !== active) store.set(LIBSET_TAB_KEY, active);
  /* Gesundheitsblock (#1251): beim Öffnen des Reiters einmal frisch lesen, danach nur auf „Prüfen“; ohne
     geöffnetes Buch gibt es keinen Block und keinen Fehlzustand (#1751). */
  if (active === "ki" && S.book && ohKey() && typeof SW !== "undefined" && !SW.at && !SW.laeuft && typeof ohGesundheitLaden === "function") ohGesundheitLaden().then(() => librarySettingsView("ki")).catch(() => {});
  const ueberblick = `<section class="card"><b>Überblick</b><table class="kv"><tr><td>Repository</td><td>${esc(repo || "keines verbunden")}</td></tr><tr><td>Bücher</td><td>${books}</td></tr></table></section>`;
  const body = {
    bibliothek: ueberblick + libAssistantCard() + libPlugins
      + libFileCard("plugins", "Plugin-Quelle und Stand", "ghostwriter-plugins.yml", "Wird vom Update-Lauf gepflegt. Nur ändern, wenn du Quelle, Tag oder Prüfsumme bewusst setzen willst.", SET.libFiles.plugins)
      + (typeof accRepoCard === "function" ? accRepoCard() : ""),
    /* Schlüssel im Reiter „Verbindungen“, markiert „nur auf diesem Gerät“ (F3, Peter, 22.12.). */
    ki: kiBody({library:true}),
    zugang: kiZugangBody({library:true}) + kiLibraryProviderCard()
      + libFileCard("providers", "Verbindungen und Preise", "providers.yml", "Katalog der Verbindungen, Vorgabemodelle und Preise. Die App liest die Datei; Änderungen gelten für die ganze Bibliothek.", SET.libFiles.providers)
      + libCloudConsentCard(),
    connectoren: typeof connectorenAnsichtHtml === "function"
      ? connectorenAnsichtHtml({verbindungen: typeof kiuZeilen === "function" ? kiuZeilen() : []})
      : `<section class="card"><b>Connectoren</b><p class="dim">Die Connectoren sind in dieser Fassung nicht geladen.</p></section>`,
    website: typeof websiteTabHtml === "function" ? websiteTabHtml() : ""
  };
  $("app").innerHTML = `<div class="one"><div class="set-head"><b>Bibliothek-Einstellungen</b><button class="btn" data-act="lib-set-back">Zurück</button></div>${msgBox()}
    <p class="dim">Diese Angaben gelten für die ganze Bibliothek. Ein Buch kann sie in <code>ghostwriter.yml</code> überschreiben.</p>
    <div class="set-tabs libset-tabs" role="tablist" aria-label="Bibliothek-Einstellungen">${libsetTabsHtml(status, active, tabs)}</div>${libsetPanelsHtml(status, active, body, tabs)}</div>`;
  window.scrollTo(0, 0);
}
/* „Bibliothek-Einstellungen“ gehört in den Kopf des Regal-Rahmens (#1385): dieselbe Bauform wie Daten, Neue Serie und
   Neues Buch, keine Bibliotheksaktion außerhalb des Rahmens. Der Rahmen bleibt der Anker, nicht die Spalte .one —
   die gibt es im Chat-Layout nicht. */
function librarySettingsButton(root){
  const frame = (root && root.querySelector && root.querySelector("#gw-regal")) || (typeof document !== "undefined" && document.getElementById ? document.getElementById("gw-regal") : null);
  const head = frame && frame.querySelector && frame.querySelector("[data-gw-head]");
  if (!head || head.querySelector('[data-act="library-settings-open"]')) return;
  const btn = document.createElement("button");
  btn.className = "gw-regal-btn gw-regal-settings";
  btn.setAttribute("type", "button");
  btn.setAttribute("data-act", "library-settings-open");
  btn.setAttribute("title", "Bibliothek-Einstellungen");
  btn.setAttribute("aria-label", "Bibliothek-Einstellungen");
  btn.innerHTML = '<i class="ti ti-settings" aria-hidden="true"></i> Bibliothek-Einstellungen';
  const first = head.querySelector("#gw-data");
  if (first && head.insertBefore) head.insertBefore(btn, first); else head.appendChild(btn);
}
async function settingsView(openGroup){
  /* KI, Verbindungen und Connectoren gelten je Repository und stehen seit #1773 in den Bibliothek-Einstellungen.
     Alte Sprungziele (settingsView("ki") usw., Kopfzeile, Rücksprünge aus Läufen) öffnen dort den passenden Reiter. */
  const libTab = typeof libsetTabFrom === "function" ? libsetTabFrom(openGroup) : "";
  if (libTab) return librarySettingsView(libTab);
  if (!SET.back || S.view !== "settings") SET.back = SET.back && S.view === "settings" ? SET.back : {view:S.view || "connect", arg:S.view === "section" ? S.sec && S.sec.id : S.chap};
  S.view = "settings"; crumbs(); busy("Einstellungen werden geladen …"); ohQuotaShow(); if (ohKey()) ohQuotaLoad();
  /* Darstellung des Assistenten-Profils (assistant.yml) entscheidet, ob Fachwörter erscheinen (#1582, Q416). */
  if (!SET.assistant){ try { SET.assistant = await kiReadYaml("assistant.yml", "assistant.yml"); } catch (e) { SET.assistant = {}; } }
  SET.aiWarn = [];
  const aiLib = kiReadYaml("ai.yml", "ai.yml").then(d => d.ai || {});
  const sid = kiSeriesId();
  const aiSeries = sid ? kiReadYaml(`series/${sid}/series.yml`, `series/${sid}/series.yml`) : Promise.resolve({});
  const providers = kiReadYaml("providers.yml", "providers.yml");
  const ohLive = ohKey() && ohSessionConv() ? ohStatus() : Promise.resolve(null);
  const [conn, dev, st, matrix, ans, aiFile, oh, seriesFile, providersFile] = await Promise.all([setConn(), setDevice(), setStore(), fetch("faehigkeiten.json").then(r => r.json()).catch(() => null), typeof ansData === "function" ? ansData().catch(() => null) : null, aiLib, ohLive, aiSeries, providers]);
  if (oh) Object.assign(OH_LAST, {text:oh.text, messages:oh.messages, ui_url:oh.ui_url, error:oh.error, cost:oh.cost, tokens:oh.tokens, profile:oh.profile, state:oh.state});
  aiLibSet(aiFile); SET.aiSeries = seriesFile || {}; SET.providers = providersFile || {};
  const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`, yn = v => v === true ? "ja" : v === false ? "nein" : "unbekannt", name = f => f.name.de + (f.status ? ` <span class="dim">(${esc(f.status)})</span>` : "");
  const perm = conn.perms ? [conn.perms.pull ? "Lesen" : "", conn.perms.push ? "Schreiben" : "", conn.perms.admin ? "Verwalten" : ""].filter(Boolean).join(", ") || "keine" : "–";
  const github = `<section class="card"><b>GitHub</b><table class="kv">${row("Angemeldet als", conn.login ? esc(conn.login) : `<span class="dim">${esc(conn.error || "nein")}</span>`)}${row("Token", token() ? "vorhanden (Wert wird nie angezeigt)" + (conn.expires ? ", läuft ab am " + esc(String(conn.expires).slice(0, 10)) : "") : "keiner")}${row("Repository", conn.repo ? esc(conn.repo) + (conn.priv === true ? " (privat)" : "") : "<span class=\"dim\">keines geöffnet</span>")}${row("Rechte am Repository", esc(perm))}${row("Anfragen von GitHub", conn.rate ? `${conn.rate.remaining} von ${conn.rate.limit} übrig, neu ab ${esc(fmtTime(conn.rate.reset * 1000))}` : "–")}</table>
    <div class="row" style="gap:8px"><button class="btn" data-act="set-test">Verbindung testen</button><button class="btn" data-act="wiz-start">Einrichtung erneut starten</button>${token() ? '<button class="btn" data-act="logout">Abmelden</button>' : ""}</div><div id="settest" class="dim" style="margin-top:6px"></div></section><div id="set-exposure"></div>`;
  const version = `<section class="card"><b>Version</b><table class="kv">${(typeof verRows === "function" ? verRows() : []).map(r => row(r[0], r[1])).join("")}</table><button class="btn" data-act="set-update-check">Auf Updates prüfen</button><div id="setupd" class="dim" role="status" style="margin-top:6px"></div>${typeof runRepoForms === "function" ? runRepoForms(k => RUN.focus === k ? "open" : "", "update") : ""}</section>`;
  const origin = `<section class="card"><b>Herkunft dieser App</b><p class="dim" style="margin:6px 0">Diese Adresse brauchen lokale Server für ihre Freigabe (CORS, ab v2.0).</p><code id="orig">${esc(location.origin)}</code> <button class="btn" data-act="set-copy" data-text="${esc(location.origin)}">Kopieren</button></section>`;
  const edMode = ["easymde", "milkdown", "text"].includes(store.get("gw.editor")) ? store.get("gw.editor") : "easymde";
  const editorCard = `<section class="card"><b>Editor</b><p class="dim" style="margin:6px 0">Gilt für das Manuskriptfeld und wird beim nächsten Abschnitt wirksam. Ein Link mit <code>?editor=…</code> hat Vorrang und wird nicht gespeichert. Milkdown ist eine Vorschau; GhostWriter-Syntax und Roundtrip-Guard folgen in #1156.</p>
    <label style="display:block;font-size:var(--font-13)">Editor <select data-act="set-editor" aria-label="Editor für Manuskripte">
      <option value="easymde"${edMode === "easymde" ? " selected" : ""}>EasyMDE (Standard)</option>
      <option value="milkdown"${edMode === "milkdown" ? " selected" : ""}>Milkdown (Vorschau)</option>
      <option value="text"${edMode === "text" ? " selected" : ""}>Einfaches Textfeld</option>
    </select></label><p id="seteditor" class="dim" role="status" style="margin-top:6px"></p></section>`;
  const speicher = `<section class="card"><b>Speicher auf diesem Gerät</b><table class="kv">${row("Belegt", `${fmtBytes(dev.storageUsed)} von ${fmtBytes(dev.storageQuota)}`)}${row("Dauerhaft angefordert", dev.persisted === true ? "ja" : dev.persisted === false ? "nein" : "unbekannt")}${row("Nicht hochgeladene Änderungen", st.unsaved ? `<b>${st.unsaved}</b> (${fmtBytes(st.bytes)})` : "keine")}${row("App-Hülle (Dateien)", String(st.hull))}</table>${dev.persisted === false && dev.persistApi ? '<button class="btn" data-act="set-persist">Dauerhaften Speicher anfordern</button>' : ""}<p class="dim">Token, nicht hochgeladene Änderungen, Offline-Bestand und heruntergeladene Modelle bleiben erhalten.</p><button class="btn" data-act="set-shell-reset">App-Hülle neu laden</button></section>`;
  const devRows = [["System", esc(dev.platform || "unbekannt") + (dev.mobile ? " (Mobilgerät)" : "")], ["Browser", esc(errBrowser().split(" · ")[0])], ["Als App installiert", yn(dev.pwa)], ["Online", NET.online === false ? "nein" : "ja"], ["GitHub erreichbar", yn(dev.github)],
    ["WebGPU", dev.webgpu ? "ja" + (dev.shaderF16 ? ", shader-f16" : "") : "nein"], ["Arbeitsspeicher (grob)", dev.memoryGB ? dev.memoryGB + " GB" : "unbekannt (nicht jeder Browser meldet ihn)"], ["Prozessorkerne", dev.cores || "unbekannt"],
    ["Eingebaute Übersetzung / Prompt-KI", `${yn(dev.builtInTranslator)} / ${yn(dev.builtInPrompt)}`], ["Mikrofon · Aufnahme · Spracherkennung", `${yn(dev.microphone)} · ${yn(dev.mediaRecorder)} · ${yn(dev.speech)}`]];
  const mat = matrix ? matrix.functions.map(f => { const e = setEval(f, dev); const lamp = {ok:"✓ geht", eingeschraenkt:"? unklar", nein:"✗ geht nicht"}[e.r]; return `<tr><td>${name(f)}</td><td>${lamp}${e.why ? `<div class="dim">${esc(e.why)}${f.fallback && e.r === "nein" ? " · Ersatz: " + esc(f.fallback.de) : ""}</div>` : ""}</td></tr>`; }).join("") : `<tr><td colspan="2" class="dim">Die Fähigkeiten-Matrix konnte nicht geladen werden.</td></tr>`;
  const geraet = `<section class="card"><b>Gerät und Fähigkeiten</b><p class="dim" style="margin:6px 0">Die Werte bleiben auf diesem Gerät. Die Matrix legt fest, welche Funktion was braucht; was das Gerät nicht kann, bleibt ausgegraut mit Grund. Ein Probelauf für Modelle folgt mit #525.</p>
    <table class="kv">${devRows.map(r => row(r[0], r[1])).join("")}</table><table class="kv mat" style="margin-top:10px"><tr><th>Funktion</th><th>Dieses Gerät</th></tr>${mat}</table></section>`;
  const rm = RUN.repoMsg; RUN.repoMsg = null;
  const repoCard = !S.owner ? "" : `<section class="card" id="set-repo"><b>Repository</b><p class="dim" style="margin:6px 0">Gilt für das ganze Repository, nicht für ein Buch. Der Token braucht das Recht „Actions“ (Lesen und Schreiben). Die Läufe stehen unter <button class="link" data-act="runs-lib">Alle Läufe der Bibliothek</button>.</p>
    ${rm ? `<div class="note ${rm.kind === "err" ? "err" : "ok"}" role="status" style="margin:6px 0">${rm.html}</div>` : ""}${typeof runRepoForms === "function" ? runRepoForms(k => RUN.focus === k ? "open" : "", "backup") : ""}</section>`;
  const errs = errList(), fehler = `<section class="card"><b>Fehlermeldungen</b><p class="dim" style="margin:6px 0">Fehler, die diese App zeigt, merkt sie sich hier (nur Technisches, ohne Repository-, Buch- und Textnamen). „Melden“ öffnet bei GitHub ein vorausgefülltes Issue; du schickst es selbst ab. Deine Arbeit geht dabei nie verloren.</p>
    ${errs.length ? `<table class="kv">${errs.map(r => `<tr><td>${esc(fmtTime(r.zuletzt))}<div class="dim">${esc(r.klasse)} · ${r.n}×</div></td><td>${esc(r.meldung || r.schritt)}<div class="dim"><code>${esc(r.fp)}</code></div></td><td><button class="btn" data-act="err-report" data-fp="${esc(r.fp)}">Melden</button></td></tr>`).join("")}</table>` : '<p class="dim">Keine Fehler gemerkt.</p>'}
    <p class="dim" style="margin:10px 0 4px">Auch ohne gemerkten Fehler: der Link ist mit Programmversion, Schritt und Browser vorausgefüllt und enthält keine Inhalte. Was passiert ist, schreibst du bei GitHub selbst; vor dem Absenden siehst du den ganzen Text.</p>
    <button class="btn" data-act="err-report-free">Fehler ohne Eintrag melden</button>
    <label style="display:block;margin-top:8px;font-size:var(--font-13)"><input type="checkbox" data-act="set-device" ${store.get("gw.reportDevice") === "1" ? "checked" : ""}> Grobe Gerätewerte anhängen („${esc(DEVICE_COARSE)}“)</label>${errs.length ? '<button class="btn" style="margin-top:8px" data-act="set-clear-errors">Protokoll leeren</button>' : ""}</section>`;
  const ver = typeof verText === "function" ? verText(APP_VERSION, VER.ver, VER.repo) : null;
  const status = setStatus({conn, st, errs, ans, ver});
  const stored = store.get(SET_TAB_KEY);
  let active = setTabFrom(openGroup) || setTabFrom(stored);
  if (!active) active = (SET_TABS.find(t => status[t.key] && (status[t.key].state === "warn" || status[t.key].state === "err")) || SET_TABS[0]).key;
  if (stored !== active) store.set(SET_TAB_KEY, active);
  /* #1751: ohne geöffnetes Buch gibt es keinen Block und keinen Fehlzustand. Die bekannten Repositories (#1583)
     stehen seit #1773 im Reiter „Bibliothek“ der Bibliothek-Einstellungen. */
  const body = {
    konto: github + repoCard,
    darstellung: (typeof ansCard === "function" ? ansCard(ans) : "") + editorCard + setColumnsCard() + setChatCard() + setMarginCard() + (typeof gwDichteEinstellungHtml === "function" ? gwDichteEinstellungHtml() : "") + (typeof gwDesignEinstellungHtml === "function" ? gwDesignEinstellungHtml() : ""),
    geraet: version + kiModelsCard() + geraet,
    erweitert: origin + speicher + ohWatchCard(),
    fehler
  };
  $("app").innerHTML = `<div class="one"><div class="set-head"><b>Einstellungen</b><button class="btn" data-act="set-back">Zurück</button></div>${msgBox()}<div class="set-tabs" role="tablist" aria-label="Einstellungen">${SET_TABS.map(t => setTabButton(t, status[t.key], t.key === active)).join("")}</div>${SET_TABS.map(t => setPanel(t, status[t.key], t.key === active, body[t.key])).join("")}
    <p class="dim">Weitere Verbindungen (Sprachnotizen, E-Mail-Feedback) erscheinen hier, sobald ihre Funktion umgesetzt ist.</p></div>`;
  window.scrollTo(0, 0);
  setExposure(conn.priv).catch(() => {});
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {settings:settingsView, "library-settings":librarySettingsView});
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); if (name === "buecherregal") librarySettingsButton(root); }; }
/* Connectoren (#1715, Q466): Die Regeln stehen in ai/connectoren-web.js; hier werden nur Klicks gelesen. */
function connectorEingabe(sel){
  try { return typeof document !== "undefined" && document.querySelector ? document.querySelector(sel) : null; } catch (e) { return null; }
}
function connectorEingabeWert(sel){
  const el = connectorEingabe(sel);
  return el ? String(el.value == null ? "" : el.value) : "";
}
function connectorMeldung(kind, text){ S.msg = {kind, html:esc(text)}; }
document.addEventListener("click", async ev => {
  const g = ev.target.closest && ev.target.closest("#gear"); if (g){ ev.preventDefault(); return settingsView(g.classList.contains("warn") ? "aktualisieren" : null); }
  const b = ev.target.closest && ev.target.closest("[data-act]"); if (!b) return;
  const a = b.dataset.act;
  if (a === "library-settings-open"){ ev.preventDefault(); return librarySettingsView(); }
  if (a === "set-open-library"){ ev.preventDefault(); return show("library"); }   // #1751: „Buch öffnen“ statt eines Blocks, der ohne Buch nichts kann
  if (a === "ps-open-provider"){ ev.preventDefault(); return psExtraOpen("provider"); }
  if (a === "ps-open-consent"){ ev.preventDefault(); return psExtraOpen("consent"); }
  if (a === "lib-set-back"){ ev.preventDefault(); return show("library"); }
  if (a === "lib-assistant-save"){ ev.preventDefault(); const el = $("lib-assistant-msg"); if (el) el.textContent = "Wird gespeichert …";
    try { await libAssistantSave(); } catch (e) { if (el) el.textContent = "Nicht gespeichert: " + ((e && e.message) || String(e)); } return; }
  if (a === "lib-file-save"){ ev.preventDefault(); const kind = b.dataset.kind, el = $("lib-file-msg-" + kind); if (el) el.textContent = "Wird gespeichert …";
    try { await libFileSave(kind); } catch (e) { if (el) el.textContent = "Nicht gespeichert: " + ((e && e.message) || String(e)); } return; }
  if (a === "set-back"){ ev.preventDefault(); const k = SET.back || {view:"connect"}; SET.back = null; return show(k.view, k.arg); }
  if (a === "set-tab"){ ev.preventDefault(); const k = b.dataset.tab; if (!SET_TABS.some(t => t.key === k)) return;
    store.set(SET_TAB_KEY, k);
    SET_TABS.forEach(t => { const p = document.getElementById("set-" + t.key); if (p) p.hidden = t.key !== k; });
    const tabs = document.querySelectorAll ? document.querySelectorAll(".set-tab") : [];
    Array.prototype.forEach.call(tabs, x => { const on = x.dataset.tab === k; if (x.classList && x.classList.toggle) x.classList.toggle("on", on); x.setAttribute("aria-selected", on ? "true" : "false"); });
    return; }
  if (a === "set-test"){ ev.preventDefault(); const el = $("settest"); el.textContent = "Wird geprüft …"; await netProbe(); const c = await setConn();
    el.textContent = c.error ? "Nicht in Ordnung: " + c.error : `In Ordnung: angemeldet als ${c.login}${c.perms ? ", Schreibrecht " + (c.perms.push ? "ja" : "nein") : ""}${NET.github === false ? " (GitHub gerade nicht erreichbar)" : ""}.`; }
  if (a === "set-copy"){ try { await navigator.clipboard.writeText(b.dataset.text); b.textContent = "Kopiert"; } catch (e) { b.textContent = "Nicht möglich"; } }
  if (a === "set-persist"){ try { await navigator.storage.persist(); } catch (e) {} settingsView(); }
  if (a === "set-update-check"){ ev.preventDefault(); const el = $("setupd"); if (el) el.textContent = "Wird geprüft …"; const r = await updCheck(true); if (el) el.innerHTML = updSettingsHtml(r); }
  if (a === "set-update-apply"){ ev.preventDefault(); const r = await updApply(); if (r.state === "ungespeichert"){ const el = $("setupd"); if (el) el.textContent = "Bitte speichere den geänderten Abschnitt, bevor du aktualisierst."; } }
  if (a === "set-shell-reset"){ ev.preventDefault(); if (!confirm("Nur die Dateien der GhostWriter-App-Hülle und ihr Service Worker werden neu geladen. Token, nicht hochgeladene Änderungen, Offline-Bestand und heruntergeladene Modelle bleiben erhalten. Fortfahren?")) return; await updResetShell(); }
  if (a === "set-clear-errors"){ errStore([]); settingsView(); }
  if (a === "set-ki-models"){ ev.preventDefault(); return show("model"); }
  if (a === "set-ki-srv-test"){ ev.preventDefault(); const el = $("setkisrv"); if (el){ el.textContent = "Wird geprüft …"; el.textContent = await kiTestServer(); } }
  /* Altbestand gw.ki.server (#1815): übernehmen oder verwerfen, nie stillschweigend löschen. */
  if (a === "ki-srv-move"){ ev.preventDefault(); try { await kiSrvMove(); } catch (e) { S.msg = failMsg(e); return librarySettingsView("zugang"); } return; }
  if (a === "ki-srv-drop"){ ev.preventDefault(); return kiSrvDrop(); }
  if (a === "kiu-open-access"){ ev.preventDefault(); return kiuZuEinstellungen(b.dataset.id); }
  if (a === "set-ki-key-save"){ ev.preventDefault(); const id = b.dataset.id, inp = $("ki-key-" + id), v = ((inp || {}).value || "").trim();
    if (!v){ const el = $("setkikey"); if (el) el.textContent = "Bitte einen Schlüssel eingeben."; return; }
    kiKeyWrite(id, v); if (inp) inp.value = ""; return kiKeysBack(); }
  if (a === "set-ki-key-del"){ ev.preventDefault(); kiKeyWrite(b.dataset.id, ""); return kiKeysBack(); }
  if (a === "set-ki-key-test"){ ev.preventDefault(); const el = $("setkikey"); if (el){ el.textContent = "Wird geprüft …"; el.textContent = await kiTest(b.dataset.id); } }
  if (a === "set-ki-who"){ ev.preventDefault(); const el = $("setkiwho"); if (el) el.textContent = "Wird geprüft …";
    try { await kiWhoSave(b.value); } catch (e) { const msg = (e && e.message) || String(e); if (el) el.textContent = msg; else S.msg = {kind:"err", text:msg}; return settingsView("ki"); } return; }
  if (a === "set-ki-ex-save"){ ev.preventDefault(); const el = $("setkiex"); if (el) el.textContent = "Wird gespeichert …";
    try { await kiExceptionSave(); } catch (e) { const msg = (e && e.message) || String(e); if (el) el.textContent = msg; else S.msg = {kind:"err", text:msg}; return settingsView("ki"); } return; }
  /* Connectoren (#1715, Q466): anlegen, Token, Erlaubnisliste, Limits, Zuweisung, Prüfen, entfernen. */
  if (a === "connector-neu"){
    ev.preventDefault();
    try { connectorAnlegen(b.dataset.katalog); connectorMeldung("ok", "Connector angelegt. Jetzt Token, Erlaubnisliste und Tageslimit eintragen."); }
    catch (e) { connectorMeldung("err", (e && e.message) || String(e)); }
    return settingsView("connectoren");
  }
  if (a === "connector-an"){
    const c = connectorFinden(b.dataset.id);
    if (c){ c.an = b.checked === true; connectorSichern(c); }
    return settingsView("connectoren");
  }
  if (a === "connector-token-save"){
    ev.preventDefault();
    const id = b.dataset.id, v = connectorEingabeWert(`[data-connector-token="${id}"]`).trim();
    if (!v){ connectorMeldung("err", "Bitte ein Token eingeben."); return settingsView("connectoren"); }
    const c = connectorFinden(id);
    if (!c) return;
    connectorTokenSetzen(c, v);
    const inp = connectorEingabe(`[data-connector-token="${id}"]`); if (inp) inp.value = "";
    connectorMeldung("ok", "Token gespeichert. Es bleibt in diesem Browser und wird nie angezeigt.");
    return settingsView("connectoren");
  }
  if (a === "connector-token-del"){
    ev.preventDefault();
    const c = connectorFinden(b.dataset.id);
    if (c){ connectorTokenLoeschen(c); connectorMeldung("ok", "Token gelöscht."); }
    return settingsView("connectoren");
  }
  if (a === "connector-erlaubnis-save"){
    ev.preventDefault();
    const id = b.dataset.id, c = connectorFinden(id);
    if (!c) return;
    connectorErlaubnisSetzen(c, connectorEingabeWert(`[data-connector-erlaubnis="${id}"]`));
    connectorMeldung("ok", "Erlaubnisliste gespeichert. Nur diese Werkzeuge laufen.");
    return settingsView("connectoren");
  }
  if (a === "connector-limit-save"){
    ev.preventDefault();
    const id = b.dataset.id, c = connectorFinden(id);
    if (!c) return;
    c.limit_aufrufe = connectorZahl(connectorEingabeWert(`[data-connector-limit-aufrufe="${id}"]`));
    c.limit_eur = connectorZahl(connectorEingabeWert(`[data-connector-limit-eur="${id}"]`));
    connectorSichern(c);
    connectorMeldung(c.limit_aufrufe || c.limit_eur ? "ok" : "err", c.limit_aufrufe || c.limit_eur ? "Tageslimit gespeichert." : "Ohne Limit startet kein Aufruf. Trage Aufrufe oder Euro ein.");
    return settingsView("connectoren");
  }
  if (a === "connector-lauf-save"){
    ev.preventDefault();
    const id = b.dataset.id, c = connectorFinden(id);
    if (!c) return;
    c.aufrufe_lauf = connectorZahl(connectorEingabeWert(`[data-connector-aufrufe-lauf="${id}"]`)) || 0;
    connectorSichern(c);
    connectorMeldung("ok", c.aufrufe_lauf ? "Aufrufe je Lauf gespeichert." : "Deckel aufgehoben; 0 heißt kein Deckel.");
    return settingsView("connectoren");
  }
  if (a === "connector-gesamt-save"){
    ev.preventDefault();
    connectorenGesamtSetzen({
      limit_aufrufe: connectorZahl(connectorEingabeWert("[data-connector-gesamt-aufrufe]")),
      limit_eur: connectorZahl(connectorEingabeWert("[data-connector-gesamt-eur]"))
    });
    connectorMeldung("ok", "Gesamtlimit gespeichert.");
    return settingsView("connectoren");
  }
  if (a === "connector-zuweisung"){
    try {
      const c = connectorFinden(b.dataset.id);
      if (c) b.checked === true ? connectorZuweisen(c, b.dataset.verbindung) : connectorZuweisungEntfernen(c, b.dataset.verbindung);
      connectorMeldung("ok", "Zuweisung gespeichert.");
    } catch (e) { connectorMeldung("err", (e && e.message) || String(e)); }
    return settingsView("connectoren");
  }
  if (a === "connector-pruefen"){
    ev.preventDefault();
    const id = b.dataset.id, c = connectorFinden(id);
    if (!c) return;
    const el = connectorEingabe(`[data-connector-pruef="${id}"]`);
    if (el) el.textContent = "Wird geprüft (nur Werkzeugliste, kein Modell) …";
    try { const r = await connectorPruefen(c); connectorMeldung(r.ok ? "ok" : "err", r.text); }
    catch (e) { connectorMeldung("err", (e && e.message) || String(e)); }
    return settingsView("connectoren");
  }
  if (a === "connector-entfernen"){
    ev.preventDefault();
    const id = b.dataset.id, c = connectorFinden(id);
    if (!c) return;
    if (!confirm(`Connector „${id}“ entfernen? Token und Einstellungen werden auf diesem Gerät gelöscht.`)) return;
    connectorEntfernen(id);
    connectorMeldung("ok", "Connector entfernt. Token und Einstellungen sind auf diesem Gerät gelöscht.");
    return settingsView("connectoren");
  }
  if (a === "set-anth-key-save"){ ev.preventDefault(); const v = (($("set-anth-key") || {}).value || "").trim();
    if (!v){ const el = $("setanth"); if (el) el.textContent = "Bitte einen Schlüssel eingeben."; return; }
    if (typeof gwAnthropicKeyWrite !== "function"){ const el = $("setanth"); if (el) el.textContent = "Der Anthropic-Anschluss ist in dieser Fassung nicht geladen."; return; }
    gwAnthropicKeyWrite(v); return settingsView("zugang"); }
  if (a === "set-anth-key-del"){ ev.preventDefault();
    if (typeof gwAnthropicKeyWrite !== "function") return;
    gwAnthropicKeyWrite(""); return settingsView("zugang"); }
  if (a === "set-anth-test"){ ev.preventDefault(); const el = $("setanth"); if (el) el.textContent = "Wird geprüft …";
    const t = await anthropicTestText(); if (el) el.textContent = t; else S.msg = {kind:"ok", text:t}; }
  /* Übersicht der Verbindungen (#1710, A3): Prüfen liest nur, ruft kein Modell auf und kostet nichts. */
  if (a === "kiu-check" || a === "kiu-check-all"){
    ev.preventDefault();
    const alle = a === "kiu-check-all", rows = kiuZeilen();
    const ziel = alle ? rows.filter(r => kiuPruefArt(r.type) === "models") : rows.filter(r => r.id === b.dataset.id);
    if (!ziel.length){ S.msg = {kind:"info", html:"Diese Verbindung lässt sich hier noch nicht prüfen."}; return settingsView("ki"); }
    const el = $("setkiu"); if (el) el.textContent = alle ? "Alle Verbindungen werden geprüft …" : "Wird geprüft …";
    SET.kiuBusy = true;
    const out = [];
    try { for (const row of ziel) out.push(await kiuPruefen(row, {keySet:kiKeySet})); }
    finally { SET.kiuBusy = false; }
    const bad = out.filter(s => s.state === "Fehler"), first = bad.length ? bad[0] : out[0];
    const text = out.length === 1 ? first.text : `${out.length} Verbindungen geprüft, ${bad.length ? bad.length + " mit Fehler" : "keine mit Fehler"}. ${first.text}`;
    S.msg = {kind: bad.length ? "err" : "ok", html: esc(text)};
    return settingsView("ki");
  }
  if (a === "set-oh-key-save"){ ev.preventDefault(); const v = (($("oh-key") || {}).value || "").trim();
    if (!v){ const el = $("setoh"); if (el) el.textContent = "Bitte einen Schlüssel eingeben."; return; }
    ohKeyWrite(v); if (S.book) ohBookCheck({quiet:true}).catch(() => {}); return settingsView("ki"); }
  if (a === "set-oh-key-del"){ ev.preventDefault(); ohKeyWrite(""); return settingsView("ki"); }
  if (a === "set-oh-test"){ ev.preventDefault(); const el = $("setoh"); if (el){ el.textContent = "Wird geprüft …"; el.textContent = await ohTest(); } }
  if (a === "set-oh-check"){ ev.preventDefault(); const el = $("setohcheck"); if (el) el.textContent = "Wird geprüft …"; await ohBookCheck({force:true}); return settingsView("ki"); }
  if (a === "set-oh-gesundheit-pruefen"){ ev.preventDefault();
    const el = $("setohcheck"); if (el) el.textContent = "Wird geprüft …";
    await ohGesundheitLaden(); return settingsView("ki"); }
  if (a === "set-oh-gesundheit-resume"){ ev.preventDefault();
    const anchor = ohAnchorGet(ohSandboxKey()), id = (anchor && anchor.sandbox_id) || (SW.daten && SW.daten.sandboxId) || "";
    const el = $("setohcheck"); if (el) el.textContent = "Sandbox wird fortgesetzt …";
    try { await ohSandboxResume(id); } catch (e){ SW.msg = errText(e); }
    await ohGesundheitLaden(); return settingsView("ki"); }
  if (a === "set-oh-clean-days"){ ev.preventDefault(); if (typeof gwCleanSetDays === "function") gwCleanSetDays(b.dataset.days); return settingsView("ki"); }
  if (a === "set-oh-clean-run"){ ev.preventDefault(); const el = $("setohclean"); if (el) el.textContent = "Wird aufgeräumt …";
    try { const n = await gwCleanRun(); return settingsView("ki"); } catch (e) { if (el) el.textContent = errText(e); } }
  if (a === "set-oh-sandbox-new"){ ev.preventDefault();
    const what = "die Bibliothek " + S.owner + "/" + S.repo;
    const ok = confirm("Sandbox für " + what + " anlegen?\n\nBuch: " + ((S.book && (S.book.title || S.book.branch)) || "–") + "\nRepository: " + S.owner + "/" + S.repo + "\nBranch: " + ((S.book && S.book.branch) || "–") + "\n\nInhalte gehen an OpenHands Cloud. Die Sandbox verbraucht Guthaben, solange sie läuft, und gilt für alle Bücher der Bibliothek.");
    if (!ok) return;
    const el = $("setohsandbox"); if (el) el.textContent = "Sandbox wird angelegt …";
    try { await ohSandboxCreate(); return settingsView("ki"); } catch (e) { if (el) el.textContent = errText(e); }
  }
  if (a === "set-oh-sandbox-pause"){ ev.preventDefault(); try { await ohSandboxPause(); } catch (e) { const el = $("setohsandbox"); if (el) el.textContent = errText(e); } return settingsView("ki"); }
  if (a === "set-oh-sandbox-del"){ ev.preventDefault();
    const what = "die ganze Bibliothek";
    const ok = confirm("Sandbox verwerfen? Sie gilt für " + what + ". Alle Sitzungen dieser Bibliothek verlieren ihre Sandbox.");
    if (!ok) return;
    try { await ohSandboxDelete(); } catch (e) { const el = $("setohsandbox"); if (el) el.textContent = errText(e); } return settingsView("ki");
  }
  if (a === "set-oh-sandbox-reinit"){ ev.preventDefault();
    const rem = ohQuotaRemaining(OH_QUOTA), lim = Number(OH_QUOTA && (OH_QUOTA.daily_limit != null ? OH_QUOTA.daily_limit : OH_QUOTA.limit));
    const used = rem != null && Number.isFinite(lim) ? (lim - rem) + " von " + lim + " Sandbox-Starts heute verbraucht" : "Sandbox-Kontingent unbekannt";
    const ok = confirm("Neu initialisieren?\n\nNeue Sandbox, frischer Klon: nichts aus der alten Sandbox wandert mit. Die alte Sitzung bleibt lesbar und wird nicht mehr geweckt.\n\nUngesichertes im Sandbox-Klon (nicht committete Dateien, ungepushter Branch) geht verloren; „Vorher sichern“ setzt den Kurzbefehl „stop, gesichert übergeben“ in den Auftrag.\n\n" + used + ".");
    if (!ok) return;
    OH_REINIT = "Wird neu initialisiert …"; const el = $("setohsandbox"); if (el) el.textContent = OH_REINIT;
    try {
      const r = await ohSandboxRebuild(), after = await ohQuotaLoad();
      OH_REINIT = "Neu initialisiert: Sandbox " + r.sandbox_id + ", Sitzung " + r.id + "." + (ohQuotaText(after) ? " Kontingent danach: " + ohQuotaText(after) + "." : "");
      return settingsView("ki");
    } catch (e) {
      OH_REINIT = errText(e) + (ohAnchorGet(ohSandboxKey()) ? " Der bisherige Anker bleibt erhalten." : " Es bleibt kein Anker; bitte erneut versuchen.");
      if (el) el.textContent = OH_REINIT;
      return settingsView("ki");
    }
  }
  if (a === "set-oh-secure-first"){ ev.preventDefault();
    const t = $("oh-task"); if (t){ t.value = "stop, gesichert übergeben"; if (t.focus) t.focus(); }
    const el = $("setohsandbox"); if (el) el.textContent = "Kurzbefehl „stop, gesichert übergeben“ steht im Auftrag. Erst senden, dann neu initialisieren.";
  }
  if (a === "set-ai-setup"){ ev.preventDefault(); return settingsView("ki"); }
  if (a === "set-oh-pending-clear"){ ev.preventDefault();
    if (!confirm("Wartenden Start aufheben? Ein neuer Start kann eine zweite Sandbox anlegen.")) return;
    ohPendingClear(ohSandboxKey(), ohConsentBook()); return settingsView("ki");
  }
  if (a === "set-oh-start"){ ev.preventDefault();
    if (OH_SENDING) return;
    const el = $("setohstart"), text = (($("oh-task") || {}).value || ""), neu = !!($("oh-new") || {}).checked;
    if (ohQuotaBlocksStart()){ if (el) el.textContent = "Sandbox-Kontingent erschöpft" + (ohQuotaReset(OH_QUOTA) ? ", zurückgesetzt um " + ohQuotaReset(OH_QUOTA) : "") + ". Eine neue Sandbox ist gesperrt; bestehende Sitzungen bleiben nutzbar."; return; }
    const refresh = async () => { try { const st = await ohStatus(); Object.assign(OH_LAST, {text:st.text, messages:st.messages, ui_url:st.ui_url, error:st.error, cost:st.cost, tokens:st.tokens, profile:st.profile, state:st.state}); } catch (e) {} };
    OH_SENDING = true; if (b) b.disabled = true;
    if (el) el.textContent = neu ? "Sitzung wird gestartet …" : "Auftrag wird gesendet …";
    try { const id = await ohStart(text, {newSession:neu}); await refresh(); ohQuotaLoad(); ohCreditsLoad(); if (el) el.textContent = "Sitzung: " + id; return settingsView("ki"); }
    catch (e) {
      if (e && e.running && confirm("Für dieses Buch läuft noch eine Sitzung. Trotzdem eine neue Sitzung starten? Die laufende bleibt bestehen.")){
        try { const id = await ohStart(text, {newSession:true, forceNew:true}); await refresh(); ohQuotaLoad(); ohCreditsLoad(); if (el) el.textContent = "Sitzung: " + id; return settingsView("ki"); }
        catch (e2) { if (el) el.textContent = errText(e2); return; }
      }
      if (el){
        if (e && e.code === "ai_setup") el.innerHTML = `${esc(errText(e))} <button class="link" data-act="set-ai-setup">Einstellungen › KI</button>`;
        else el.textContent = errText(e);
      }
    } finally { OH_SENDING = false; if (b) b.disabled = false; } }
  if (a === "set-oh-refresh"){ ev.preventDefault(); const st = await ohStatus(); Object.assign(OH_LAST, {text:st.text, messages:st.messages, ui_url:st.ui_url, error:st.error, cost:st.cost, tokens:st.tokens, profile:st.profile, state:st.state}); ohQuotaLoad(); return settingsView("ki"); }
  if (a === "set-oh-credits"){ ev.preventDefault(); const st = await ohStatus().catch(() => null);
    if (st) Object.assign(OH_LAST, {text:st.text, messages:st.messages, ui_url:st.ui_url, error:st.error, cost:st.cost, tokens:st.tokens, profile:st.profile, state:st.state});
    await ohCreditsLoad(); ohQuotaLoad(); return settingsView("ki"); }
  if (a === "set-oh-sessions"){ ev.preventDefault(); const el = $("setohsessions"); if (el) el.textContent = "Sitzungen werden geladen …";
    try { OH_SESSIONS = await ohSessions(); OH_SESSIONS_MSG = OH_SESSIONS.length ? "" : "Keine Sitzung in dieser Bibliothek gefunden."; }
    catch (e) { OH_SESSIONS = []; OH_SESSIONS_MSG = errText(e); }
    return settingsView("ki"); }
  if (a === "set-oh-forget"){ ev.preventDefault(); ohForget(b.dataset.id); OH_SESSIONS_MSG = "Eintrag verworfen."; return settingsView("ki"); }
  if (a === "ki-access-add"){ ev.preventDefault(); try { return kiAccessAdd(); } catch (e) { S.msg = failMsg(e); return librarySettingsView("zugang"); } }
  if (a === "ki-access-del"){ ev.preventDefault(); try { return kiAccessDel(b.dataset.id); } catch (e) { S.msg = failMsg(e); return librarySettingsView("zugang"); } }
  if (a === "ki-access-save"){ ev.preventDefault(); const el = $("setkiaccess"); if (el) el.textContent = "Wird gespeichert …";
    try { await kiSaveAccesses(); } catch (e) { if (el) el.textContent = errText(e); else S.msg = failMsg(e); } }
  if (a === "ki-access-models"){ ev.preventDefault(); const own = kiAccessMsgEl(b.dataset.id); if (own) own.textContent = "Modelle werden geholt …";
    try { await kiFetchAccessModels(b.dataset.id); } catch (e) { if (own) own.textContent = errText(e); else S.msg = failMsg(e); } }
  if (a === "ki-series-save"){ ev.preventDefault(); const el = $("setkiseries"); if (el) el.textContent = "Wird gespeichert …";
    try { await kiSaveSeriesAccesses(); } catch (e) { if (el) el.textContent = errText(e); else S.msg = failMsg(e); } }
  if (a === "lib-key-save"){ ev.preventDefault();
    try { const name = (($("ki-key-name") || {}).value || "").trim().toUpperCase(), value = (($("ki-key-value") || {}).value || "").trim();
      if (!/^[A-Z][A-Z0-9_]*$/.test(name)) throw {message:"KEY_NAME muss mit einem Buchstaben beginnen und darf nur A–Z, 0–9 und _ enthalten."};
      if (!value) throw {message:"Bitte einen Schlüsselwert eingeben."};
      const fest = KI_ACCESS_DEFS.find(d => String(d.key_name || "").toUpperCase() === name);
      if (fest) throw {message:`${name} gehört zum Dienst ${fest.name}. Trage den Wert in dessen Feld ein; je Dienst gibt es ein Feld (#1868).`};
      kiKeyWrite(name, value); S.msg = {kind:"ok", html:`<b>${esc(name)} gespeichert.</b> Der Wert bleibt auf diesem Gerät.`}; return librarySettingsView("zugang");
    } catch (e) { S.msg = failMsg(e); return librarySettingsView("zugang"); } }
  if (a === "set-ki-prov-save"){ ev.preventDefault(); const el = $("setkiprov");
    try { await kiSaveProvider(); } catch (e) { if (el) el.textContent = errText(e); else S.msg = failMsg(e); } }
  if (a === "set-plugins-save"){ ev.preventDefault(); const el = $("setplugins"); if (el) el.textContent = "Wird gespeichert …";
    try { await savePlugins(); } catch (e) { S.msg = failMsg(e); return pluginBack(); } }
  if (a === "lib-plugin-config"){ ev.preventDefault(); const d = $("plugin-cfg-" + b.dataset.plugin); if (d){ d.open = true; const f = d.querySelector && d.querySelector("input, select, textarea"); if (f && f.focus) f.focus(); } }
  if (a === "lib-plugin-save"){ ev.preventDefault(); const name = b.dataset.plugin, el = $("plugin-msg-" + name);
    try { await savePluginSettings(name); } catch (e) { if (el) el.textContent = errText(e); else { S.msg = failMsg(e); return pluginBack(); } } }
  if (a === "plugin-row-add" || a === "plugin-row-del" || a === "plugin-row-up" || a === "plugin-row-down"){ ev.preventDefault(); return pluginRowAction(a, b); }
});
/* Der Schieberegler wirkt beim Ziehen sofort (#1383); „change“ nennt den gespeicherten Wert. */
document.addEventListener("input", ev => {
  if (ev.target && ev.target.dataset && ev.target.dataset.act === "set-margin"){
    const use = setMarginToggle(ev.target.value), out = $("setmarginval");
    if (out) out.textContent = use + " px";
  }
});
document.addEventListener("change", ev => {
  if (ev.target && ev.target.id === "ki-prov"){   // #1428: Verbindungswechsel lädt das Modellfeld passend
    const box = $("ki-model-box"); if (box) box.innerHTML = kiModelField(ev.target.value, "", ($("ki-model") || $("ki-model-sel") || {}).className || "");
  }
  if (ev.target.dataset && ev.target.dataset.act === "set-device") store.set("gw.reportDevice", ev.target.checked ? "1" : "0");
  if (ev.target.dataset && ev.target.dataset.act === "set-margin"){
    const use = setMarginToggle(ev.target.value), out = $("setmarginval"), el = $("setmarginmsg");
    if (out) out.textContent = use + " px";
    if (el) el.textContent = "Gespeichert: " + use + " px Abstand.";
  }
  if (ev.target.dataset && ev.target.dataset.act === "set-columns-off"){
    const on = setColumnsToggle(ev.target.checked), el = $("setcols");
    if (el) el.textContent = on ? "Gespeichert: nur der Text." : "Gespeichert: Abschnittsliste und Reiter sind wieder da.";
  }
  if (ev.target.dataset && ev.target.dataset.act === "set-chat"){
    const on = setChatToggle(ev.target.checked), el = $("setchat");
    if (el) el.textContent = on ? "Gespeichert: Chat-Funktionen stehen ausgegraut in der Leiste." : "Gespeichert: Chat-Funktionen sind ausgeblendet.";
  }
  if (ev.target.dataset && ev.target.dataset.act === "lib-cloud-consent"){
    ev.preventDefault(); libCloudConsentSave(ev.target.checked).catch(e => { S.msg = failMsg(e); return libConsentBack(); });
  }
  if (ev.target.dataset && ev.target.dataset.act === "set-editor"){
    const v = ev.target.value; if (!["easymde", "milkdown", "text"].includes(v)) return;
    store.set("gw.editor", v);
    const el = $("seteditor"); if (el) el.textContent = "Gespeichert. Gilt beim nächsten Abschnitt." + (new URLSearchParams(location.search).get("editor") ? " Der Link ?editor=… hat Vorrang." : "");
  }
});
/* Kontingent beim Zurückkehren in den Tab neu lesen, nicht im Sekundentakt (#1143, 5a). */
document.addEventListener("visibilitychange", () => {
  if (typeof document.visibilityState === "string" && document.visibilityState !== "visible") return;
  if (ohKey()) ohQuotaLoad();
});
/* Reiterwechsel merkt sich das Gerät im Klick-Handler (data-act="set-tab"). */

/* ---------- KI-Konfiguration: Repository → Serie → Buch (#1162, Q248) ----------
   Kanonische Repository-Ebene ist ai.yml. series/<id>/series.yml und ghostwriter.yml werden weiter gelesen.
   Aufgelöst wird feldweise; ein Modell wird nur von derselben Verbindung geerbt. Herkunft je Feld: Buch, Serie, Repository, Programm. */
const KI_ROLES = ["default", "research", "writing", "revision", "fact_check", "queue_processing"];
const KI_ROLE_LABEL = {default:"Standard", research:"Recherche", writing:"Schreiben", revision:"Überarbeiten", fact_check:"Faktencheck", queue_processing:"Warteschlange"};
const KI_AI_KEYS = ["default_provider", "default_model", "accesses", "providers", "local_server", "roles", "limits", "cloud_consent", "ai_providers", "available", "services", "rules", "queue_processing"];
function kiSeriesId(){ return String((S.book && S.book.series) || (S.series && S.series.id) || ""); }
function kiRoleEntry(obj, role){
  if (!obj || typeof obj !== "object") return {provider:"", model:""};
  let v = obj[role];
  if ((!v || typeof v !== "object") && role === "default" && (obj.default_provider || obj.default_model)) v = {provider:obj.default_provider, model:obj.default_model};
  return {provider:String((v && v.provider) || ""), model:String((v && v.model) || "")};
}
/* Altwerte der Verbindung (#1322a): „chat“ wird laut Schema nicht mehr verwendet, „local_openwebui“ war der
   Geräteserver. Sie zählen wie „keine Angabe“; das Modell dazu fällt mit weg (#1815). „local“ bleibt eine
   gültige Kennung der Bibliothek (eingebauter eigener Server). */
const KI_LEGACY_PROVIDER = ["chat", "local_openwebui"];
function kiProviderWert(v){ const s = String(v == null ? "" : v).trim(); return KI_LEGACY_PROVIDER.includes(s) ? "" : s; }
function kiRoleWert(r){
  const raw = String((r && r.provider) || "").trim(), p = kiProviderWert(raw);
  return {provider:p, model:raw && !p ? "" : String((r && r.model) || "")};
}
/* Buchwerte gelten nur, wenn ein Buch offen ist (#1815): S.cfg bleibt nach dem Schließen stehen. */
function kiBookRole(role){ return S.book ? kiRoleWert(kiRoleEntry((S.cfg || {}).ai_providers || {}, role)) : {provider:"", model:""}; }
function kiSeriesRole(role){
  const a = SET.aiSeries || {}, ai = kiSeriesAi(), boss = kiProviderWert(ai.default_provider), acc = ai.accesses || {};
  if (role === "default" && boss && acc[boss]) return {provider:boss, model:String(acc[boss].model || "")};
  return kiRoleWert(kiRoleEntry(a.ai_providers || ai, role));
}
function kiRepoRole(role){
  const a = SET.aiLib || {};
  if (role === "default") return kiRoleWert({provider:a.default_provider, model:a.default_model});
  return kiRoleWert(kiRoleEntry(a.roles || (a.ai_providers || {}), role));
}
function kiProgramRole(role, provider){
  const d = ((SET.providers || {}).model_defaults || {})[provider] || {};
  const v = d[role] || (role === "default" ? d.research : {}) || {};
  return {provider:"", model:String(v.model || "")};
}
/* Feldweise: Anbieter aus der ersten Ebene mit Anbieter, Modell aus der ersten Ebene mit Modell.
   Ein Modell gilt nur, wenn die Ebene keine oder dieselbe Verbindung nennt. */
function kiResolveRole(role){
  const layers = [{key:"book", get:kiBookRole}, {key:"series", get:kiSeriesRole}, {key:"library", get:kiRepoRole}];
  let provider = "", providerOrigin = "none", model = "", modelOrigin = "none";
  for (const l of layers){
    const v = l.get(role);
    if (!provider && v.provider){ provider = v.provider; providerOrigin = l.key; }
    if (!model && v.model && (!v.provider || v.provider === provider)){ model = v.model; modelOrigin = l.key; }
  }
  if (!model && provider){ const p = kiProgramRole(role, provider); if (p.model){ model = p.model; modelOrigin = "program"; } }
  return {role, provider, model, providerOrigin, modelOrigin, origin:providerOrigin !== "none" ? providerOrigin : modelOrigin};
}
function kiResolveAll(){ return KI_ROLES.map(kiResolveRole); }
function kiLayerText(o){ return o === "book" ? "aus Buch" : o === "series" ? "aus Serie" : o === "library" ? "aus Repository" : o === "program" ? "aus Programm" : "keine Angabe"; }
function kiUnknownAiFields(obj, allowed){
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return [];
  return Object.keys(obj).filter(k => !allowed.includes(k));
}
/* Fehlende Datei ist kein Fehler; kaputtes YAML und unbekannte Felder werden gesammelt, nie als Abbruch. */
async function kiReadYaml(path, label){
  try {
    if (!window.jsyaml || !window.jsyaml.load) return {};
    const f = await getFile(path, "", true, false, {optional:true});
    if (!f) return {};
    const d = window.jsyaml.load(f.text || "");
    if (d != null && (typeof d !== "object" || Array.isArray(d))) throw {message:"kein Objekt"};
    return d || {};
  } catch (e) {
    if (e && e.code === "http_404") return {};
    const msg = typeof errText === "function" ? errText(e) : ((e && e.message) || String(e));
    (SET.aiWarn = SET.aiWarn || []).push(`${label}: ${msg}`);
    return {};
  }
}
function kiConfigWarnings(){
  const out = (SET.aiWarn || []).slice();
  const ai = SET.aiLib || {};
  if (!String(ai.default_provider || "").trim() || !String(ai.default_model || "").trim()) out.push("Bibliotheksstandard fehlt: Bitte in Einstellungen › KI Verbindung und Modell setzen.");
  const seriesAi = (SET.aiSeries && (SET.aiSeries.ai_providers || SET.aiSeries.ai)) || {};
  const unknown = kiUnknownAiFields(seriesAi, KI_ROLES.concat(["limits", "available", "services", "rules", "accesses", "default_provider"]));
  if (unknown.length) out.push(`series/<id>/series.yml: unbekannte KI-Felder: ${unknown.join(", ")}`);
  const libUnknown = kiUnknownAiFields(SET.aiLib || {}, KI_AI_KEYS);
  if (libUnknown.length) out.push(`ai.yml: unbekannte KI-Felder: ${libUnknown.join(", ")}`);
  return out;
}
/* Wirksame Verbindung (#1440): welche Verbindung antwortet, mit welchem Modell und welcher URL – und woher. */
function kiWirksamText(){
  const rows = kiAccessRows(), reihen = kizEbene({defs:rows, lib:kiAccessRaw(), serie:kiSeriesAi().accesses || {}, buch:{}});
  const w = kizWirksam(reihen, rows);
  if (!w) return "Keine Verbindung eingeschaltet – Läufe brauchen eine Verbindung in der Bibliothek oder in der Serie.";
  return `Wirksam: <b>${esc(w.name)}</b>` + (w.model ? " · Modell " + esc(w.model) + " (" + esc(kiOriginText(w.origin.model === "own" ? "series" : "library")) + ")" : "")
    + (w.type === "openai_compatible" && w.base_url ? " · " + esc(w.base_url) : "");
}
function kiConfigCard(){
  const rows = kiResolveAll().map(r => `<tr><td>${esc(KI_ROLE_LABEL[r.role] || r.role)}</td>
    <td>${r.provider ? esc(r.provider) : '<span class="dim">–</span>'}<div class="dim">${esc(kiLayerText(r.providerOrigin))}</div></td>
    <td>${r.model ? esc(r.model) : '<span class="dim">–</span>'}<div class="dim">${esc(kiLayerText(r.modelOrigin))}</div></td></tr>`).join("");
  const sid = kiSeriesId();
  const warns = kiConfigWarnings().map(w => `<div class="note warn" role="status" style="margin:6px 0">${esc(w)}</div>`).join("");
  return `<section class="card"><b>KI-Konfiguration: Repository → Serie → Buch</b>
    <p class="dim" style="margin:6px 0">Kanonisch ist <code>ai.yml</code> auf dem Standard-Branch. <code>ghostwriter.yml</code> (Buch) und ${sid ? `<code>series/${esc(sid)}/series.yml</code>` : "eine Serie"} überschreiben nur fehlende Felder; ein Modell wird nie von einer anderen Verbindung geerbt. Ältere Angaben in <code>ghostwriter.yml</code> werden weiter gelesen, sind aber Buch-Ebene – der Repository-Standard gehört in <code>ai.yml</code>.</p>
    <p class="dim" style="margin:6px 0" id="ki-wirksam">${kiWirksamText()}</p>
    <table class="kv"><tr><th>Aufgabe</th><th>Verbindung</th><th>Modell</th></tr>${rows}</table>
    <p class="dim" style="margin:6px 0">${sid ? "Serie: <b>" + esc(sid) + "</b>." : "Keine Serie geöffnet; die Serie-Ebene fehlt."} Ändern: Buch in den Bucheinstellungen unter „KI-Verbindung (Buch)“, Serie in <code>series/&lt;id&gt;/series.yml</code>, Repository in <code>ai.yml</code>.</p>${warns}</section>`;
}

/* ---------- „Session sichern“ vor dem Abmelden (#1460, Teil 2) ----------
   Kein zweiter Sicherungsweg: derselbe Kanal wie jede Formularaktion. Gesendet wird genau ein Prompt
   „Session sichern“ an die vorhandene Sitzung des offenen Buchs, sonst an den Anker der Bibliothek; eine
   neue Sitzung oder Sandbox entsteht dabei nie. Danach wird begrenzt auf die Bestätigung des Assistenten
   gewartet: Erfolg nur, wenn sie eine Speicherung mit Commit im Ziel dieses Buchs nennt. Ein bloßer
   Sendestatus (success: true) genügt nie. Ohne Sitzung, Zustimmung, bei Konflikt oder öffentlichem Ziel
   wird nichts gesendet; abgemeldet wird in jedem Fall (sitzungsschutz-web.js).
   Die Sperre im Browserspeicher verhindert eine zweite Sendung aus einem zweiten Tab. */
const SITZUNG_SICHERN_TEXT = "Session sichern", SITZUNG_SICHERN_SPERRE = "gw.sitzung.sichern";
const SITZUNG_SICHERN_FRIST = 120000, SITZUNG_SICHERN_WARTE = 15000, SITZUNG_SICHERN_TAKT = 1500;
const SITZUNG_SICHERN_JA = /session\s+gesichert/i;
const SITZUNG_SICHERN_NEIN = /nicht\s+gesichert|nicht\s+bestätigt|fehlgeschlagen|gescheitert/i;
const SITZUNG_SICHERN_COMMIT = /\b[0-9a-f]{7,40}\b/i;
const SITZUNG_SICHERN_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);
let SITZUNG_SICHERN_WARTE_MS = SITZUNG_SICHERN_WARTE, SITZUNG_SICHERN_TAKT_MS = SITZUNG_SICHERN_TAKT;
function sitzungSichernWarteSet(ms){ SITZUNG_SICHERN_WARTE_MS = Math.max(0, Number(ms) || 0); }
function sitzungSichernTaktSet(ms){ SITZUNG_SICHERN_TAKT_MS = Math.max(0, Number(ms) || 0); }
/* Ziel dieses Kontexts: Buchbranch, sonst das Repository der Bibliothek. */
function sitzungSichernZiel(){
  const repo = S.owner && S.repo ? S.owner + "/" + S.repo : "", branch = (S.book && S.book.branch) || "";
  return {repo, branch, book:repo && branch ? repo + "#" + branch : ""};
}
function sitzungSichernSperreLesen(){
  try { const o = JSON.parse(store.get(SITZUNG_SICHERN_SPERRE) || "null"); return o && o.at ? o : null; } catch (e) { return null; }
}
/* Genau eine Sendung: hält ein anderer Tab die Sperre, wird nicht gesendet. */
function sitzungSichernSperreHalten(){
  const alt = sitzungSichernSperreLesen();
  if (alt && alt.id !== SITZUNG_SICHERN_ID && Date.now() - Number(alt.at || 0) < SITZUNG_SICHERN_FRIST) return false;
  store.set(SITZUNG_SICHERN_SPERRE, JSON.stringify({id:SITZUNG_SICHERN_ID, at:Date.now()}));
  return true;
}
function sitzungSichernSperreFrei(){
  const alt = sitzungSichernSperreLesen();
  if (alt && alt.id === SITZUNG_SICHERN_ID) store.set(SITZUNG_SICHERN_SPERRE, "");
}
/* Die vorhandene Sitzung des Kontexts; ohne Buch nur der Bibliotheks-Anker. Legt nichts an. */
async function sitzungSichernSitzung(ziel){
  if (ziel.book){
    const own = ohBookGet(ziel.book);
    if (own && own.conversation_id) return {id:own.conversation_id};
    const last = ohConv();
    if (last && last.id && last.book === ziel.book) return {id:last.id};
  }
  const anchor = await ohAnchorResolve();
  return anchor && anchor.conversation_id ? {id:anchor.conversation_id} : {reason:"keine_sitzung"};
}
/* Schon vorhandene Beiträge vor dem Senden merken: eine ältere Bestätigung darf nicht als neue gelten. */
async function sitzungSichernVorher(id){
  const ev = await ohFetch("/api/v1/conversation/" + encodeURIComponent(id) + "/events/search?limit=50&sort_order=TIMESTAMP_DESC").catch(() => null);
  return new Set(ohEventList(ev).map(e => String((e && (e.id || e.event_id)) || "")).filter(Boolean));
}
/* Neue Beiträge des Assistenten seit dem Senden; der eigene Prompt zählt nicht als Bestätigung. */
function sitzungSichernNeue(events, seit, vorher){
  return (events || []).filter(e => {
    if (ohEventKind(e) !== "message") return false;
    const id = String((e && (e.id || e.event_id)) || ""), at = Date.parse((e && (e.created_at || e.timestamp)) || "") || 0;
    const m = (e && (e.llm_message || e.message)) || {};
    if ((e.source || m.role) === "user") return false;
    return id ? !(vorher && vorher.has(id)) : at >= seit;   // ohne Kennung bleibt der Zeitpunkt die Grenze
  }).map(e => ohMessageText(e)).filter(Boolean);
}
/* Bestätigung: „Session gesichert“ mit Commit und dem Ziel dieses Buchs – sonst gilt nichts als gesichert. */
function sitzungSichernBestaetigung(text, ziel){
  const t = String(text || "");
  if (!SITZUNG_SICHERN_JA.test(t)) return null;
  const commit = (t.match(SITZUNG_SICHERN_COMMIT) || [""])[0];
  if (!commit) return {ok:false, reason:"ohne_commit"};
  if ((ziel.branch && t.includes(ziel.branch)) || (ziel.repo && t.includes(ziel.repo))) return {ok:true, commit};
  return {ok:false, reason:"falsches_ziel"};
}
async function sitzungSichernWarten(id, seit, ziel, vorher){
  const ende = Date.now() + SITZUNG_SICHERN_WARTE_MS;
  let offen = "";
  for (;;){
    const ev = await ohFetch("/api/v1/conversation/" + encodeURIComponent(id) + "/events/search?limit=50&sort_order=TIMESTAMP_DESC").catch(() => null);
    for (const text of sitzungSichernNeue(ohEventList(ev), seit, vorher)){
      const b = sitzungSichernBestaetigung(text, ziel);
      if (b && b.ok) return b;
      if (SITZUNG_SICHERN_NEIN.test(text)) return {ok:false, reason:"fehlgeschlagen", text:"Die Sitzung meldet, dass nichts gesichert wurde."};
      if (b) offen = b.reason;
    }
    if (Date.now() >= ende) return {ok:false, reason:offen || "timeout"};
    await new Promise(done => setTimeout(done, SITZUNG_SICHERN_TAKT_MS));
  }
}
function sitzungSichernFehlerGrund(e){
  const st = Number(e && e.status);
  if (st === 401 || st === 403) return "oh_abgelehnt";
  if (st === 404 || st === 410) return "keine_sitzung";
  if (st === 409) return "laeuft";
  return "fehlgeschlagen";
}
async function sitzungSichernAnschluss(){
  const ziel = sitzungSichernZiel();
  if (!ziel.repo) return {ok:false, reason:"ohne_kontext", text:"Ohne geöffnetes Repository wird nichts gesendet."};
  if (typeof ohKey !== "function" || !ohKey()) return {ok:false, reason:"keine_sitzung", text:"Ohne OpenHands-Schlüssel gibt es keine Sitzung; es wird nichts gesendet."};
  await ohConsentLoad();
  if (!ohConsentOk()) return {ok:false, reason:"ohne_zustimmung", text:"Ohne Zustimmung zur Cloud-Übertragung wird nichts gesendet."};
  let info = null;
  try { info = await GW_PORTS.git.repoInfo(S.owner, S.repo); } catch (e) { info = null; }
  if (info && info.private === false) return {ok:false, reason:"oeffentlich", text:"Das Repository ist öffentlich; Gesprächsinhalte werden dort nicht abgelegt."};
  if (!sitzungSichernSperreHalten()) return {ok:false, reason:"laeuft", text:"Eine Sicherung läuft bereits; es wird nichts ein zweites Mal gesendet."};
  try {
    const sitzung = await sitzungSichernSitzung(ziel);
    if (!sitzung.id) return {ok:false, reason:sitzung.reason || "keine_sitzung", text:"Für diesen Kontext gibt es keine offene Sitzung; es wird nichts gesendet."};
    const seit = Date.now() - 2000, vorher = await sitzungSichernVorher(sitzung.id);
    try { await ohSend(sitzung.id, SITZUNG_SICHERN_TEXT); }
    catch (e){
      const grund = sitzungSichernFehlerGrund(e);
      if (grund === "oh_abgelehnt" && typeof sitzungOhMerken === "function") sitzungOhMerken(true);
      return {ok:false, reason:grund, text:"Die Sitzung hat den Auftrag nicht angenommen (" + ((e && e.message) || "Fehler") + ")."};
    }
    const b = await sitzungSichernWarten(sitzung.id, seit, ziel, vorher);
    if (!b.ok) return b.text ? {ok:false, reason:b.reason, text:b.text} : {ok:false, reason:b.reason};
    return {ok:true, commit:b.commit, ziel:ziel.branch || ziel.repo,
      text:"Die Sitzung wurde gesichert: Commit " + b.commit + " in " + (ziel.branch || ziel.repo) + "."};
  } catch (e) {
    const konflikt = !!(e && (e.conflict || /Anker/i.test(String(e.message || ""))));
    return {ok:false, reason:konflikt ? "unklar" : "fehler", text:(e && e.message) || "Die Sicherung war nicht möglich."};
  } finally { sitzungSichernSperreFrei(); }
}
if (typeof GW_PORTS !== "undefined" && GW_PORTS.sitzung) GW_PORTS.sitzung.sichern = sitzungSichernAnschluss;
