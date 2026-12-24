/* ---------- Darstellung ---------- */
/* Serie des offenen Buchs (#1064): Beim Öffnen aus dem Regal setzt nur openBook() S.book. Die Serie steht
   bereits in library.json (Buch: series = ID, oben series[] mit id und title), also ohne zusätzlichen Netzaufruf. */
function bookSeries(){
  if (!S.book || !S.book.series) return null;
  const s = ((S.lib && S.lib.series) || []).find(x => x.id === S.book.series);
  return {id:S.book.series, title:(s && s.title) || S.book.series};
}
/* #1492: Jede Ebene trägt ihren vollen Text im Tooltip. Lange Ebenen kürzt das CSS mit „…“;
   abgeschnitten wird nur die Anzeige, der Pfad bleibt vollständig erreichbar. */
function crumbs(){
  const c = [];
  const ebene = (text, attr) => `<button ${attr} title="${esc(text)}">${esc(text)}</button>`;
  if (S.owner && S.lib) c.push(ebene(S.owner + "/" + S.repo, 'data-go="library"'));
  const ser = (S.book && bookSeries()) || S.series;   // bei offenem Buch dessen Serie, sonst die geöffnete Serienansicht
  if (ser && (S.view === "series" || S.book)) c.push("›" + ebene(ser.title || ser.id, `data-go="series" data-series="${esc(ser.id)}"`));
  if (S.book) c.push("›" + ebene(S.book.title_short || S.book.title, 'data-go="project"'));
  if (S.book && S.chap != null && S.chap >= 0) c.push("›" + ebene(`Kapitel ${S.chap + 1}`, 'data-go="chapter"'));
  if (S.sec) c.push(`›<span style="padding:0 6px" title="${esc(S.secNo)}">${esc(S.secNo)}</span>`);
  if (S.owner && S.lib && S.view === "library") c.push(`<button class="reload" data-act="reload" aria-label="Neu laden" title="Neu laden"${S.reloading ? " disabled" : ""}><i class="ti ti-refresh${S.reloading ? " spinning" : ""}"></i></button>`);   // #954: Bücherregal frisch von GitHub lesen
  $("crumbs").innerHTML = c.join(" ");
}
const msgBox = () => S.msg ? `<div class="note ${S.msg.kind}" role="status">${S.msg.html}${S.msg.kind === "err" && GW_PORTS.report ? GW_PORTS.report.button() : ""}</div>` : "";
function busy(t){ $("app").innerHTML = `<div class="one"><p class="dim"><span class="spin"></span>${esc(t)}</p></div>`; }
/* Fehlende Platzhalter gelten als leer (#685, wie _PACK ab UI 0.72): Die eingebaute Laufzeit lässt unbekannte {{NAME}} stehen.
   Nach dem Rendern aus Text und Attributen entfernen; Ereignisbehandler bleiben, weil nur Knotenwerte geändert werden. */
const RAW = /\{\{[#\/]?[A-Z_]+\}\}/g;
function blankRaw(root){
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) if (RAW.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(RAW, "");
  root.querySelectorAll("*").forEach(el => [...el.attributes].forEach(a => { if (RAW.test(a.value)) a.value = a.value.replace(RAW, ""); }));
}
/* Knopf-Inventar (#662): Aktionen, die diese App nicht kann, sind vor dem Klick ausgegraut. Die Liste steht in aktionen.json (Test: tests/test_app_aktionen.py);
   sobald die eingebaute Laufzeit UI 0.80.0 hat, übernimmt GW.capabilities das. */
const NA = /*GW-NA*/{
  "analysis.apply": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "analysis.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "analysis.start": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "anecdote.capture": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "anecdote.plan": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "anecdote.show": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "anecdote.suggest": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "anecdote.use": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "backup.create": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "chapter.research.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "chapter.research.start": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "chapter.revision.start": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "chapter.sections.add": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "chapter.texts.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "character.talk.apply": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "character.talk.capture": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "character.talk.end": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "character.talk.evaluate": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "character.talk.save": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "character.talk.start": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "character.talk.switch": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "character.talk.until": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "checkout.aufbau": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "checkout.end": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "checkout.return": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "checkout.start": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "edition.create": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "edition.create.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "edition.preview": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "edition.proof": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "figurenbild.change": "Braucht einen Bilddienst, und die App ruft keinen auf: das geänderte Bild entsteht im Chat und wird dort als Variante mit Eingabebild abgelegt.",
  "figurenbild.pick": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "figurenbild.stil.save": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "image.add": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "image.layout": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "image.place": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "image.prompt": "Geht in der eigenen Web-App ohne KI-Dienst: der Bild-Auftrag wird im Browser zusammengesetzt und zum Kopieren ausgegeben, nichts wird geschrieben.",
  "import.apply": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "import.edit": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "import.outline.apply": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "import.outline.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "import.outline.start": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "library.book.create": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "library.book.create.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "library.edition.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "manuscript.export": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "material.add": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "matter.create": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "matter.glossary.from_series": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "matter.glossary.suggest": "Geht in der eigenen Web-App über den eingeschalteten KI-Dienst; übernommen wird nur, was angehakt ist. Ohne Dienst nennt die Ansicht den Grund.",
  "matter.glossary.to_series": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "matter.glossary.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "matter.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.ai_disclosure.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.ai_disclosure.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.analysis.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.analysis.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.output.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.output.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.providers.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.providers.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.rules.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.rules.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.settings.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "project.settings.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.create": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.create.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.edit.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.omnibus.approve": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.omnibus.edit.open": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.omnibus.publish": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.omnibus.revoke": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.omnibus.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.reorder": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.volume.add": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "series.volume.remove": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "update.apply": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "variant.adopt": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "variant.continue": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "variant.create": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "variant.discard": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "variant.update": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "view.images": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "view.map": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "view.matter": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "view.series": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "view.timeline": "Das geht in der eigenen Web-App, nicht in der Claude-Web-App.",
  "wizard.answer": "Geht in der eigenen Web-App: die Assistenten-Fragen stehen im Buch-Einstieg, die Antworten gehen beim Anlegen in ghostwriter.yml.",
  "wizard.skip": "Geht in der eigenen Web-App: ein Schritt lässt sich überspringen, die Angabe bleibt offen und wird nicht geschrieben."
}/*GW-NA-END*/;
/* #951: Aktionen mit Zustand „chat“ (Liste aus apps/claude/aktionen.json, Abgleich tests/test_app_aktionen.py).
   Sie gehen nur im Chat und stehen in der Web-App nicht in der Leiste; der Schalter „Chat-Funktionen anzeigen“
   (apps/web/einstellungen-web.js) holt sie ausgegraut mit Grund zurück. Ohne den Schalter bleibt alles wie bisher. */
const NA_CHAT = /*GW-NA-CHAT*/["figurenbild.change"]/*GW-NA-CHAT-END*/;
function naChatWeg(){ return typeof chatFunktionenZeigen === "function" && !chatFunktionenZeigen(); }
/* Leere Leisten verschwinden mit (#951): Der umschließende Block fällt nur, wenn nichts Sichtbares mehr darin steht;
   ein Hinweis als Text (etwa „Mehr im Chat“) hält ihn offen, Tabellenzellen und Bereiche bleiben stehen. */
function naLeer(el){
  if (el.hasAttribute("hidden") || (el.style && el.style.display === "none")) return true;
  if (/^(BUTTON|A|INPUT|SELECT|TEXTAREA|IMG|SVG|CANVAS|IFRAME|VIDEO|PICTURE|I|HR)$/.test(String(el.tagName).toUpperCase())) return false;
  return Array.prototype.every.call(el.childNodes || [], n => n.nodeType === 3 ? !String(n.nodeValue || "").trim() : n.nodeType !== 1 || naLeer(n));
}
function naChatHide(root, b){
  const box = b.parentElement;
  b.remove();
  for (let el = box; el && el !== root && /^(DIV|P|SPAN|LI)$/.test(el.tagName) && !el.hasAttribute("id"); el = el.parentElement){
    if (!naLeer(el)) break;
    if (el.style) el.style.display = "none"; else el.setAttribute("hidden", "");
  }
}
function applyNa(root){
  const chat = [];
  root.querySelectorAll("[data-a],[data-gw-send]").forEach(b => {
    const a = b.getAttribute("data-a") || b.getAttribute("data-gw-send") || "", rw = roleWhy(a), why = rw || (Object.prototype.hasOwnProperty.call(NA, a) ? NA[a] : "");   // Rolle (#762) vor Knopf-Inventar
    if (!why || b.hasAttribute("data-gw-na") || (!rw && GW_PORTS.actions && GW_PORTS.actions[a])) return;
    if (!rw && naChatWeg() && NA_CHAT.indexOf(a) >= 0){ chat.push(b); return; }   // #951: nur im Chat, ohne Schalter nicht anzeigen
    b.setAttribute("disabled", ""); b.setAttribute("aria-disabled", "true"); b.setAttribute("data-gw-na", why); b.setAttribute("title", why); b.classList.add("gw-na");
  });
  chat.forEach(b => naChatHide(root, b));
}
function gwRender(name, data){ try {
  // Scheiben-Platzhalter (#674): Ohne SLICE bliebe „{{SLICE}}“ im Vorlagenskript stehen und würde den Kopf entfernen (#775).
  const renderData = Object.assign({ SLICE: "" }, data || {});
  if (renderData.SLICE == null) renderData.SLICE = "";
  window.GW.render(name, renderData, $("gw"), "de"); blankRaw($("gw")); applyNa($("gw")); if (GW_PORTS.afterRender) GW_PORTS.afterRender(name, $("gw"));
 } catch (e) { $("gw").innerHTML = `<div class="note err">Ansicht konnte nicht dargestellt werden: ${esc(e.message || e)}</div>`; } }
function widget(name, data, extra){ $("app").innerHTML = `<div class="one">${msgBox()}<div id="gw"></div>${extra || ""}</div>`; gwRender(name, data); patchRun(); crumbs(); window.scrollTo(0, 0); }
/* Abschnittssteuerung an die App anpassen (#462): „Sofort“ läuft hier in der App, nicht im Chat. Ist ein Dienst mit
   Websuche eingestellt, kommt „Mit Internet“ über die Action „Recherche“ dazu; „Sofort“ bleibt, solange ein Dienst
   direkt antwortet (#1870), und nennt sonst den Grund. */
function patchRun(){
  const gw = $("gw"); if (!gw || !gw.querySelector(".gw-card[data-task]")) return;
  const da = typeof gwSofortDa === "function" ? gwSofortDa() : !!S.sample;
  gw.querySelectorAll('.gw-opt[data-mode="sofort"][data-available="false"]').forEach(b => { b.title = typeof gwSofortGrund === "function" ? gwSofortGrund() : "Kein Modell verfügbar: In dieser App gibt es dafür noch keinen Chat. Nutze den Chat mit GhostWriter."; });   // Grund statt des allgemeinen Texts (#759, #1870)
  gw.querySelectorAll('.gw-opt[data-mode="sofort"] span').forEach(sp => { const t = sp.lastChild; if (t && t.nodeType === 3) t.nodeValue = " · hier in der App"; });
  webProvider().then(w => {
    const card = gw.querySelector('.gw-card[data-task="Recherche"]'); if (!w || !card || !gw.isConnected) return;
    const swap = (b, html, on) => { const n = b.cloneNode(false); n.innerHTML = html; n.dataset.available = on ? "true" : "false"; n.disabled = !on; b.replaceWith(n); return n; };
    const sched = card.querySelector('.gw-opt[data-mode="zeitgesteuert"]'), now = card.querySelector('.gw-opt[data-mode="sofort"]');
    if (sched){ const n = swap(sched, `<i class="ti ti-file-search" style="font-size:var(--font-16);color:var(--text-secondary)" aria-hidden="true"></i><span style="font-size:var(--font-13)"><span style="font-weight:500">Mit Internet</span> · GitHub-Action (${esc(w.name)})</span>`, true);
      n.title = "Recherche mit Websuche über " + w.name + " in der Action „Recherche“";
      n.addEventListener("click", () => runStart({section_id:(S.sec && S.sec.id) || "", task:"research", mode:"web"})); }
    if (now){ const n = swap(now, `<i class="ti ti-bolt" style="font-size:var(--font-16);color:var(--text-secondary)" aria-hidden="true"></i><span style="font-size:var(--font-13)"><span style="font-weight:500">Sofort</span> · hier in der App</span><span class="gw-later">ohne Internet</span>`, da);
      n.title = da ? "Recherche aus dem Wissen des Dienstes, ohne Internet: Quellen und Unsicherheiten werden gekennzeichnet."
        : (typeof gwSofortGrund === "function" ? gwSofortGrund() : "Kein Modell verfügbar."); }
  });
}
function desk(name, data, extra, key){
  if (S.chatKey !== key){ S.chat = []; S.chatKey = key; }
  $("app").innerHTML = GW_PORTS.noChat ? `<div class="one">${msgBox()}<div id="gw"></div>${extra || ""}</div>` : `<div class="desk"><div>${msgBox()}<div id="gw"></div>${extra || ""}</div>${claudePanel()}</div>`;
  gwRender(name, data); patchRun(); crumbs(); renderChat(); wireCheckTags($("app")); wireCheckTable($("app")); window.scrollTo(0, 0);
}
/* #1818: Bericht aus dem Abschnitt öffnen und zurück: ungespeicherter Text bleibt stehen.
   Statt den Abschnitt neu zu laden, wird die alte Ansicht wieder eingesetzt; jede andere Ansicht verwirft sie. */
let SEC_KEEP = null;
function secKeepSet(){
  if (typeof document === "undefined" || !document.getElementById) return;
  const ms = document.getElementById("gw-ms"), box = $("app") && $("app").firstElementChild;
  if (ms && S.sec && S.sec.id && box) SEC_KEEP = {id:S.sec.id, node:box};
}
function secKeepTake(id){
  if (!SEC_KEEP || SEC_KEEP.id !== id) return null;
  const n = SEC_KEEP.node; SEC_KEEP = null; return n;
}
/* Text des Abschnitts über einen Lauf oder eine Einreihung hinweg behalten (#1818). */
let SEC_DRAFT = null;
function secDraftSet(){
  if (typeof document === "undefined" || !document.getElementById) return;
  const ms = document.getElementById("gw-ms");
  if (ms && S.sec && S.sec.id) SEC_DRAFT = {id:S.sec.id, text:ms.value};
}
function secDraftTake(id){
  const t = SEC_DRAFT && SEC_DRAFT.id === id ? SEC_DRAFT.text : null;
  SEC_DRAFT = null; return t;
}
/* Vor dem Klick merken: der Handler lädt erst und leert dabei die Ansicht (s18, s15). Jeder andere Knopf verwirft den Text. */
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("click", ev => {
  const b = ev.target && ev.target.closest && ev.target.closest("button"); if (!b) return;
  if (b.hasAttribute("data-report")){ secKeepSet(); SEC_DRAFT = null; return; }
  const act = (b.dataset && b.dataset.act) || "", a = (b.dataset && b.dataset.a) || "";
  if (/^(run|offres|webres|webcancel)$/.test(act) || /^(analysis|research)\./.test(a)){ secDraftSet(); return; }
  SEC_DRAFT = null;
}, true);
async function show(view, arg){
  S.view = view;
  if (SEC_KEEP && view !== "report" && !(view === "section" && SEC_KEEP.id === arg)) SEC_KEEP = null;
  try {
    if (GW_PORTS.views && GW_PORTS.views[view]) return GW_PORTS.views[view](arg);   // Ansichten, die nur ein Anschluss kennt (eigene Web-App: Einstellungen)
    if (view === "connect"){ crumbs(); return connectView(arg); }
    if (view === "library"){ S.series = null; S.book = null; S.chap = null; S.sec = null; crumbs(); return widget("buecherregal", libraryData()); }
    if (view === "project"){ S.chap = null; S.sec = null; crumbs(); busy("Die Daten zum Buch werden geladen …"); await ensureBookStruct(); const d = await projectData(), rv = (await chatBackupHint()) + (await reviewCard(true)); const r = desk("projektuebersicht", d, roleNote() + await checksCard() + queueCard() + await checkinCard() + (GW_PORTS.workCards ? await GW_PORTS.workCards() : "") + (GW_PORTS.styleCard ? await GW_PORTS.styleCard() : ""), "project"); placeReviewCard(rv); return r; }
    if (view === "checkin"){ crumbs(); busy("Rückgabe wird gelesen …"); return widget("rueckgabe", await checkinData(arg)); }
    if (view === "chapter"){ S.chap = arg; S.sec = null; crumbs(); busy("Kapitel wird geladen …"); const d = await chapterData(arg); return desk("kapitelansicht", d, "", "chapter:" + (chapters()[arg] || {}).id); }
    if (view === "queue"){ crumbs(); busy("Warteschlange wird gelesen …"); return widget("warteschlange", await queueData()); }
    if (view === "review"){ crumbs(); busy("Hinweisdurchsicht wird geladen …"); const rd = await reviewData(arg), ri = S.reviewInfo || {}, bar = [];
      if (ri.name === "gering-zu") bar.push(`<button class="btn" data-act="gering" data-f="${esc(arg)}">${ri.gering} geringe Hinweise lassen (nein)</button>`, `<button class="btn" data-act="gering-show" data-f="${esc(arg)}">Geringes einzeln ansehen</button>`);
      if (ri.staged || S.reviewAll) bar.push(`<button class="btn" data-act="all-show" data-f="${esc(arg)}">${S.reviewAll ? "Wieder in Stufen" : "Alle Einträge zeigen"}</button>`);
      return widget("hinweisdurchsicht", rd, (bar.length ? `<div class="row" style="margin-top:10px;gap:8px">${bar.join(" ")}</div>` : "") + answeredCard(arg)); }
    if (view === "characters"){ S.chap = null; S.sec = null; crumbs(); busy("Figuren werden geladen …"); return widget("figuren", await charListData()); }
    if (view === "data"){ S.book = null; S.chap = null; S.sec = null; crumbs(); busy("Daten werden gesammelt …"); const d = await dataData(); return widget("daten", d); }
    if (view === "section"){
      const behalten = secKeepTake(arg);   // #1818: Rückkehr aus einem Bericht, Text und Hinweis bleiben
      if (behalten){ SEC_DRAFT = null; $("app").innerHTML = ""; $("app").appendChild(behalten); crumbs(); window.scrollTo(0, 0); return; }
      busy("Abschnitt wird geladen …");
      const {d, x, f} = await sectionData(arg);
      S.sec = x.s; S.secNo = d.SECTION_NUMBER; S.chap = chapters().indexOf(x.c); S.secFile = f;
      const r = desk("abschnitt-bearbeiten", d, "", "section:" + x.s.id);
      const entwurf = secDraftTake(x.s.id), ms = document.getElementById("gw-ms");   // #1818: Text nach einem Lauf zurückholen
      if (entwurf != null && ms){ ms.value = entwurf; ms.dispatchEvent(new Event("input", {bubbles:true})); }
      return r;
    }
    if (view === "merge"){ crumbs(); return widget("aenderungen-uebernehmen", mergeData(), mergeNote()); }
    if (view === "report"){ $("app").innerHTML = `<div class="one"><div class="card report"><button class="btn" data-go="back" style="margin-bottom:16px">‹ Zurück</button><p class="dim">${esc(S.report.path)}</p>${mdDoc(S.report.text, {report:true})}</div></div>`; window.scrollTo(0, 0); return; }
  } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; $("app").innerHTML = `<div class="one">${msgBox()}</div>`; }
}
function chkScopes(){
  const out = [{id:"book", label:"Ganzes Buch"}];
  chapters().forEach((c, ci) => {
    out.push({id:c.id, label:`Kapitel ${ci + 1}`});
    (c.sections || []).forEach((s, si) => out.push({id:s.id, label:`Abschnitt ${ci + 1}.${si + 1}`}));
  });
  const ser = bookSeries();
  if (ser) out.push({id:"series", label:`Serie „${ser.title}“`, off:"Prüfungen für die ganze Serie gibt es noch nicht."});
  return out;
}
/* #1818: Bereiche für das Akkordeon in der Kapitelansicht – das Kapitel und seine Abschnitte. */
function chkScopesKapitel(chapterId){
  const alle = chkScopes(), c = chapters().find(x => x.id === chapterId), ids = [chapterId];
  if (c) (c.sections || []).forEach(s => ids.push(s.id));
  const out = alle.filter(s => ids.includes(s.id));
  return out.length ? out : alle.filter(s => s.id === "book");
}
function chkUnit(scope){
  if (scope === "book") return new Set(allSecs().map(v => v.s.id));
  if (scope === "series") return new Set();
  return new Set(resolve([scope]));
}
function chkLatest(kind, unit){
  const hits = S.checks.map((e, i) => {
    if (e.kind !== kind) return null;
    const hit = resolve(e.scope || []).filter(x => unit.has(x));
    return hit.length ? {e, hit, rank:rankOf(e, i)} : null;
  }).filter(Boolean).sort((a, b) => b.rank.localeCompare(a.rank));
  return hits[0] || null;
}
function chkKinds(unit){
  const out = EDITORIAL.slice();
  Object.keys(ANA).forEach(k => {
    const kind = "analysis:" + k;
    /* Widersprüche stehen immer in der Tabelle (#1871 Teil B): sie lassen sich je Abschnitt und Kapitel direkt
       prüfen, auch bevor der erste Eintrag da ist. */
    if (kind === "analysis:summaries" || kind === "analysis:continuity" || chkLatest(kind, unit)) out.push(kind);
  });
  return out;
}
async function chkQueued(){
  const out = new Set();
  try {
    const {jobs} = await queueJobs();
    jobs.forEach(j => {
      const a = j.data && j.data.analysis;
      if (j.type === "analysis" && a && a.kind === "summaries" && j.state !== "failed") out.add(String(a.scope || "book"));
    });
  } catch (e) {}
  return out;
}
function chkScopeNumber(scope){
  const i = chapters().findIndex(c => c.id === scope);
  return i >= 0 ? String(i + 1) : "";
}
function chkRow(kind, unit, scope, queued){
  const isAna = kind.startsWith("analysis:"), ana = isAna ? kind.slice(9) : "";
  const name = isAna ? (ANA[ana] || ana) : (KIND_LONG[kind] || kind), short = isAna ? (ANA_SHORT[ana] || "A") : (LABEL[kind] || [kind, kind[0]])[1];
  const hit = chkLatest(kind, unit), t = hit ? mkTag(hit.e, hit.hit, unit) : null;
  const result = t ? t.CK_RESULT : "unknown", resultText = t ? (RES[result] || result) : "noch nicht geprüft";
  const stateText = t ? (STATE[t.CK_STATE] || t.CK_STATE) : "–";
  const when = hit ? (deDate(String(hit.e.date || "")) + (hit.e.time ? ", " + hit.e.time : "")) : "";
  const report = hit && hit.e.report ? hit.e.report : "";
  const id = "chk-row-" + kind.replace(/[^a-z0-9]+/gi, "-"), isSum = kind === "analysis:summaries", num = chkScopeNumber(scope);
  const canQueue = isSum && (scope === "book" || num), key = scope === "book" ? "book" : num;
  let queue;
  if (canQueue && queued.has(key)) queue = `<span class="res passed">eingereiht</span><button class="btn" disabled title="Der Auftrag steht schon in der Warteschlange." aria-disabled="true">In der Warteschlange</button>`;
  else if (canQueue) queue = `<button class="btn" data-act="run" data-a='${esc(JSON.stringify({action:"analysis.queue", kind:"summaries", scope, label:"Kurzbeschreibungen in die Warteschlange"}))}' title="Kurzbeschreibungen für ${esc(scope === "book" ? "das ganze Buch" : "Kapitel " + num)} als Hintergrundauftrag einreihen.">In die Warteschlange</button>`;
  else if (isSum) queue = `<button class="btn" disabled title="Kurzbeschreibungen gibt es je Kapitel und fürs ganze Buch, nicht je Abschnitt." aria-disabled="true">In die Warteschlange</button>`;
  else queue = `<button class="btn" disabled title="Für diese Prüfung gibt es noch keinen Warteschlangen-Auftrag." aria-disabled="true">In die Warteschlange</button>`;
  /* #1871: Struktur, Schlusskorrektur, Sprache, Gedächtnis, Qualität und die Widersprüche je Teil prüfen direkt und
     legen einen Prüfbericht ab. Die überarbeitete Fassung bleibt der Weg über die KI-Aktion Lektorat. */
  const pruefArt = {structure:"struktur", proofreading:"schluss", story_memory:"gedaechtnis", quality_correction:"qualitaet",
    language:"sprache", "analysis:continuity":"widersprueche"}[kind] || "";
  const shortArt = isSum ? "zusammenfassung" : pruefArt;
  const shortHook = typeof GW_PORTS !== "undefined" && GW_PORTS.kiShort ? GW_PORTS.kiShort : null;
  const shortOk = !!(shortArt && shortHook && shortHook.ready(shortArt, scope));
  const shortWhy = shortArt && shortHook && shortHook.why ? shortHook.why(shortArt, scope) : "";
  const canNow = shortOk || (isAna && ana !== "summaries" && (scope === "book" || num) && GW_PORTS.actions && GW_PORTS.actions["analysis.start"]);
  const nowWhy = shortOk ? "" : shortArt && shortWhy ? shortWhy : isSum ? "Kurzbeschreibungen laufen über die Warteschlange." : "Diese Prüfung startet in der App noch nicht. Nutze den Chat mit GhostWriter.";
  /* Der Knopf nennt vor dem Start, wer arbeitet (#1871): die Prüfungen fragen den Weg ab (OpenHands oder direkter
     Dienst), alles andere die eingestellte Quelle. */
  const shortQuelle = shortOk && shortHook && typeof shortHook.quelle === "function" ? shortHook.quelle(shortArt)
    : shortOk && typeof kiQuelle === "function" ? kiQuelle() : null;
  const shortName = typeof shortQuelle === "string" ? shortQuelle : shortQuelle && shortQuelle.label;
  const nowTitel = shortArt === "lektorat" ? "Lektorat jetzt mit der App-KI ausführen."
    : shortArt === "zusammenfassung" ? "Zusammenfassung jetzt mit der App-KI erstellen."
    : `Prüfung jetzt über ${shortName || "die App-KI"} ausführen; der Bericht kommt ins Buch, der Text bleibt unverändert.`;
  const nowBtn = shortOk ? `<button class="btn chk-now" data-act="run" data-a='${esc(JSON.stringify({action:"analysis.short", art:shortArt, scope}))}' title="${esc(nowTitel)}">Gleich jetzt</button>`
    : canNow ? `<button class="btn chk-now" data-act="run" data-a='${esc(JSON.stringify({action:"analysis.start", kind:ana, scope}))}' title="Analyse jetzt über die Action starten.">Gleich jetzt</button>`
    : `<button class="btn chk-now" disabled title="${esc(nowWhy)}" aria-disabled="true">Gleich jetzt</button>`;
  return `<tr id="${id}" data-kind="${esc(kind)}"${isSum && queued.has(key) ? ' class="is-queued"' : ""}>
<td data-label="Prüfung"><b>${esc(name)}</b> <span class="w">${esc(short)}</span>${when ? `<div class="nt">${esc(when)}</div>` : ""}</td>
<td data-label="Ergebnis"><span class="res ${esc(result)}">${esc(resultText)}</span>${report ? ` <button class="link" data-report="${esc(report)}">Bericht</button>` : ""}</td>
<td data-label="Status">${esc(stateText)}</td>
<td data-label="Gleich jetzt">${nowBtn}</td>
<td data-label="In der Warteschlange">${queue}</td></tr>`;
}
/* opt: {scope, scopes, fixed, local, id} – Kapitel und Abschnitt (#1818) geben ihren Bereich mit und
   lassen S.checkScope unberührt; im Abschnitt entfällt die Auswahl, im Kapitel wechselt sie nur diese Karte. */
async function checksCard(opt){
  const o = opt || {}, scopes = o.scopes || chkScopes();
  if (!o.scope && !scopes.some(s => s.id === S.checkScope && !s.off)) S.checkScope = "book";
  const scope = scopes.find(s => s.id === (o.scope || S.checkScope)) || scopes[0];
  const unit = chkUnit(scope.id), kinds = chkKinds(unit), queued = await chkQueued();
  const opts = scopes.map(s => `<option value="${esc(s.id)}"${s.id === scope.id ? " selected" : ""}${s.off ? " disabled" : ""}>${esc(s.label)}${s.off ? " (noch nicht verfügbar)" : ""}</option>`).join("");
  const rows = scope.off ? `<tr><td colspan="5" class="dim">${esc(scope.off)}</td></tr>` : kinds.map(k => chkRow(k, unit, scope.id, queued)).join("");
  const kiAcc = typeof KI !== "undefined" ? `<details class="chk-ki" id="gw-ki-acc"><summary>KI-Aktionen</summary><div class="chk-ki-body" id="gw-ki-body"><p class="dim">Wird geladen …</p></div></details>` : "";
  const shortHook = typeof GW_PORTS !== "undefined" && GW_PORTS.kiShort;
  const hint = shortHook
    ? "Gemeinsame Aktionsfläche für Abschnitt, Kapitel und Buch. „Gleich jetzt“ nutzt lokalen Server, Schlüssel oder geladenes Modell; ohne Quelle ist es ausgegraut. Struktur, Schlusskorrektur, Sprache, Gedächtnis, Qualität und Widersprüche je Teil legen einen Prüfbericht im Buch ab; Lektorat und Zusammenfassungen liefern eine Fassung. Ganze Buch-Läufe folgen in #1160."
    : GW_PORTS.actions && GW_PORTS.actions["analysis.start"]
    ? "Gemeinsame Aktionsfläche für Abschnitt, Kapitel und Buch. „Gleich jetzt“ startet Analysen über die Action; Kurzbeschreibungen laufen über die Warteschlange."
    : "Gemeinsame Aktionsfläche für Abschnitt, Kapitel und Buch. „Gleich jetzt“ ist in dieser App noch nicht verfügbar; Kurzbeschreibungen laufen über die Warteschlange.";
  const kopf = o.fixed
    ? `<div class="chk-top"><b>Prüfungen</b><span class="dim chk-fixed" id="chk-scope-fixed">${esc(scope.label)}</span></div>`
    : `<div class="chk-top"><b>Prüfungen</b><label class="dim" for="chk-scope">Bereich</label><select id="chk-scope" class="chk-scope" aria-label="Bereich der Prüfungen"${o.local ? ' data-chk-local="1"' : ""}>${opts}</select></div>`;
  return `<div class="card chk-card" id="${esc(o.id || "gw-chk-card")}" style="margin-top:16px">
${kopf}
<p class="dim chk-hint">${esc(hint)}</p>
<div class="chk-wrap"><table class="kv chk-table"><caption class="sr-only">Prüfungen und Aufträge</caption><thead><tr><th>Prüfung</th><th>Ergebnis</th><th>Status</th><th>Gleich jetzt</th><th>In der Warteschlange</th></tr></thead><tbody>${rows}</tbody></table></div>
${kiAcc}
</div>`;
}
function chkKindFromTag(el){
  const txt = String(el.textContent || "").trim(), title = String(el.getAttribute("title") || "").trim(), pairs = [];
  EDITORIAL.forEach(k => { pairs.push([LABEL[k][0], k], [LABEL[k][1], k]); });
  Object.keys(ANA).forEach(k => { pairs.push([ANA[k], "analysis:" + k], [ANA_SHORT[k], "analysis:" + k]); });
  pairs.sort((a, b) => b[0].length - a[0].length);
  const hit = pairs.find(([s]) => txt.startsWith(s) || title.startsWith(s));
  return hit ? hit[1] : "";
}
function chkScroll(kind){
  const row = document.getElementById("chk-row-" + kind.replace(/[^a-z0-9]+/gi, "-"));
  if (!row || !row.scrollIntoView) return;
  row.scrollIntoView({block:"center", behavior:"smooth"});
  row.classList.add("chk-flash");
  setTimeout(() => row.classList.remove("chk-flash"), 1800);
}
function wireCheckTags(root){
  root.querySelectorAll(".gw-check").forEach(el => {
    if (el.dataset.chkWired) return;
    const kind = chkKindFromTag(el); if (!kind) return;
    el.dataset.chkWired = "1"; el.tabIndex = 0; el.setAttribute("role", "button");
    const open = ev => {
      if (ev){ ev.preventDefault(); ev.stopPropagation(); }
      const holder = el.closest("[data-id]"), scope = holder ? holder.getAttribute("data-id") : "book";
      if (typeof GW_PORTS !== "undefined" && GW_PORTS.checkTags && GW_PORTS.checkTags(scope, kind)) return;
      S.checkScope = scope;
      if (!document.getElementById("chk-row-" + kind.replace(/[^a-z0-9]+/gi, "-"))) show("project").then(() => chkScroll(kind));
      else chkScroll(kind);
    };
    el.addEventListener("click", open);
    el.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") open(ev); });
  });
}
function wireCheckTable(root){
  const sel = root.querySelector("#chk-scope");
  if (sel && !sel.dataset.chkWired && !sel.dataset.chkLocal){ sel.dataset.chkWired = "1"; sel.addEventListener("change", () => { S.checkScope = sel.value; show("project"); }); }
}
/* #1818: aus der Kapitel- oder Abschnittsansicht gestartet, bleibt man dort. */
function chkZurueck(){
  if (S.view === "chapter") return ["chapter", S.chap];
  if (S.view === "section" && S.sec) return ["section", S.sec.id];
  return null;
}
async function analysisQueue(kind, scope){
  const zurueck = chkZurueck();
  secKeepSet();   // #1818: ungespeicherter Text im Abschnitt überlebt das Einreihen
  busy("Auftrag wird in die Warteschlange gelegt …");
  try {
    if (kind !== "summaries") throw {message:"In dieser Version lässt sich nur „Kurzbeschreibungen“ einreihen."};
    const sc = String(scope || "book"), ci = chapters().findIndex(c => c.id === sc);
    if (sc !== "book" && ci < 0) throw {message:"Bereich nicht gefunden."};
    const work = await prepareWork(); await loadBookData(work);
    const list = await listDir("jobs", work);
    const n = Math.max(0, ...list.map(e => Number((/^request-(\d+)\.yml$/.exec(e.name) || [])[1] || 0))) + 1;
    const name = `request-${String(n).padStart(3, "0")}.yml`, num = sc === "book" ? "book" : String(ci + 1);
    const content = `type: analysis\nrequested_at: "${nowIso()}"\nrequested_by: web-app\nanalysis:\n  kind: summaries\n  scope: ${yq(num)}\n`;
    const r = await commit([{path:`jobs/${name}`, content}], `Kurzbeschreibungen für ${sc === "book" ? "das ganze Buch" : "Kapitel " + num} in die Warteschlange`, {action:"analysis.queue"});
    S.msg = savedMsg("Kurzbeschreibungen eingereiht.", r);
  } catch (e) { S.msg = failMsg(e); }
  /* #1818: im Abschnitt nur die Karte neu zeichnen; ungespeicherter Text bleibt stehen. */
  const behalten = zurueck && zurueck[0] === "section" ? secKeepTake(zurueck[1]) : null;
  if (behalten){
    SEC_DRAFT = null; $("app").innerHTML = ""; $("app").appendChild(behalten); crumbs(); window.scrollTo(0, 0);
    if (GW_PORTS.chkAuffrischen) GW_PORTS.chkAuffrischen(msgBox());
    S.msg = null; return;
  }
  return zurueck ? show(zurueck[0], zurueck[1]) : show("project");
}
/* Zellen einer Tabellenzeile; `\|` bleibt Text, HTML bleibt Text (esc lief schon, #1817) */
function mdTabZellen(l){
  let s = l.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const teile = []; let cur = "";
  for (let i = 0; i < s.length; i++){
    if (s[i] === "\\" && s[i + 1] === "|"){ cur += "|"; i++; continue; }
    if (s[i] === "|"){ teile.push(cur); cur = ""; continue; }
    cur += s[i];
  }
  teile.push(cur);
  return teile.map(x => x.trim());
}
const mdTabTrenn = l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const mdTabAusricht = z => /^:-+:$/.test(z) ? "center" : /^-+:$/.test(z) ? "right" : /^:-+$/.test(z) ? "left" : "";

function mdDoc(t, opt){
  const bericht = !!(opt && opt.report);
  const L = esc(t.replace(/^---\n[\s\S]*?\n---\n/, "")).split("\n"), out = [];
  const inl = x => x.replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>");
  /* Berichte verlinken nur https; der Buchtext (Leseansicht, Figurengespräch) bleibt unverändert. */
  const zelle = x => {
    const y = inl(x);
    return bericht ? y.replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g,
      '<a class="link" href="$2" target="_blank" rel="noopener">$1</a>') : y;
  };
  let list = null, stapel = [], absatz = [];
  const listeZu = n => {
    while (stapel.length > n){
      const s = stapel.pop(), html = `<${s.tag}>${s.punkte.map(p => `<li>${p}</li>`).join("")}</${s.tag}>`;
      const eltern = stapel[stapel.length - 1];
      if (eltern && eltern.punkte.length) eltern.punkte[eltern.punkte.length - 1] += html;
      else out.push(html);
    }
  };
  const spuelen = () => { if (absatz.length){ out.push(`<p>${absatz.join("<br>")}</p>`); absatz = []; } };
  const block = () => { if (bericht){ spuelen(); listeZu(0); } };
  for (let i = 0; i < L.length; i++){
    const l = L[i];
    const li = /^(\s*)(?:[-*]|\d+[.)])\s+(.*)/.exec(l);
    if (li){
      const tag = /^\s*\d/.test(l) ? "ol" : "ul";
      if (!bericht){
        if (!list){ list = tag; out.push(`<${list}>`); }
        out.push(`<li>${inl(li[2])}</li>`);
        continue;
      }
      spuelen();
      let ebene = Math.min(3, Math.floor(li[1].replace(/\t/g, "  ").length / 2));
      if (!stapel.length) ebene = 0;
      listeZu(ebene + 1);
      if (stapel.length === ebene + 1 && stapel[ebene].tag === tag) stapel[ebene].punkte.push(zelle(li[2]));
      else { listeZu(ebene); stapel.push({tag, ebene, punkte: [zelle(li[2])]}); }
      continue;
    }
    if (!bericht && list){ out.push(`</${list}>`); list = null; }
    if (!l.trim()){ spuelen(); continue; }
    if (/^\s*\|/.test(l) && i + 1 < L.length && mdTabTrenn(L[i + 1])){
      const kopf = mdTabZellen(l), aus = mdTabZellen(L[i + 1]).map(mdTabAusricht), zeilen = [];
      let j = i + 2;
      while (j < L.length && /^\s*\|/.test(L[j])) zeilen.push(mdTabZellen(L[j++]));
      block();
      const st = n => aus[n] ? ` style="text-align:${aus[n]}"` : "";
      out.push(`<div class="md-tab"><table><thead><tr>`
        + kopf.map((z, n) => `<th${st(n)}>${zelle(z)}</th>`).join("")
        + `</tr></thead><tbody>`
        + zeilen.map(r => `<tr>${kopf.map((_, n) => `<td${st(n)}>${zelle(r[n] === undefined ? "" : r[n])}</td>`).join("")}</tr>`).join("")
        + `</tbody></table></div>`);
      i = j - 1;
      continue;
    }
    const h = /^(#{1,4})\s+(.*)/.exec(l);
    if (h){ block(); out.push(`<h${h[1].length}>${zelle(h[2])}</h${h[1].length}>`); continue; }
    if (/^&gt;\s?/.test(l)){ block(); out.push(`<blockquote>${zelle(l.replace(/^&gt;\s?/, ""))}</blockquote>`); continue; }
    if (/^-{3,}$/.test(l.trim())){ block(); continue; }
    if (/^\s*\|/.test(l)){ block(); out.push(`<p><code>${l}</code></p>`); continue; }
    if (bericht) absatz.push(zelle(l));
    else out.push(`<p>${inl(l)}</p>`);
  }
  spuelen();
  if (bericht) listeZu(0); else if (list) out.push(`</${list}>`);
  return out.join("");
}

