/* ---------- Lektorat-Fundstellen und Faktencheck (#1161, Q243) ----------
   Liest den neuesten Sprachlauf analysis/language/run-NNN.json als strukturierte Liste. Jede Fundstelle lässt sich
   einzeln übernehmen (als Hinweis in story/hints.yml) oder verwerfen; der Manuskripttext bleibt unverändert.
   Widersprüche stehen getrennt. Der Faktencheck ist eine eigene Zeile und startet nur mit einem Anbieter mit Websuche;
   ohne einen solchen bleibt der Weg über die Warteschlange. */
const LEK = {run:"", items:[], decisions:{}, msg:"", loadedFor:"", continuity:[]};
const LEK_KIND = {ai_pattern:"KI-typisches Muster", long_sentence:"Langer Satz", repetition:"Wortwiederholung", same_start:"Gleiche Satzanfänge",
  filler:"Füllwörter", spelling:"Rechtschreibung", grammar:"Grammatik", punctuation:"Zeichensetzung", typography:"Typografie"};

function lektoratParseRun(data){
  data = data || {};
  return {run:String(data.run || ""), items:Array.isArray(data.items) ? data.items.filter(x => x && x.where && x.text) : [],
    continuity:Array.isArray(data.continuity) ? data.continuity : []};
}
function lektoratDiff(item){
  return {alt:String((item && item.quote) || ""), neu:String((item && item.text) || "")};
}
function lektoratHintsAdd(have, item, section){
  const hints = ((have && have.hints) || []).filter(h => !(h.source === "language" && h.section === section));
  const next = Math.max(0, ...hints.map(h => Number(String(h.id || "").slice(3)) || 0)) + 1;
  hints.push({id:`hi-${String(next).padStart(3, "0")}`, section, source:"language", kind:item.kind || "ai_pattern", text:item.text, quote:item.quote || ""});
  return {hints};
}
function lektoratMarkApplied(have, run){
  return {runs:Array.from(new Set(((have && have.runs) || []).concat(run ? [run] : []))).sort()};
}
function lektoratSectionId(where){
  const chs = chapters();
  for (let ci = 0; ci < chs.length; ci++) for (let si = 0; si < ((chs[ci].sections) || []).length; si++)
    if (`${ci + 1}.${si + 1}` === String(where)) return chs[ci].sections[si].id;
  const hit = allSecs().find(v => v.s.title === where || v.s.id === where);
  return hit ? hit.s.id : "";
}
async function lektoratLoad(force){
  const key = [S.owner, S.repo, S.readRef, S.book && S.book.branch].join("|");
  if (!force && LEK.loadedFor === key) return;
  LEK.loadedFor = key; LEK.run = ""; LEK.items = []; LEK.continuity = []; LEK.decisions = {};
  const files = (await listDir("analysis/language", S.readRef)).filter(e => /^run-\d+\.json$/.test(e.name)).sort((a, b) => b.name.localeCompare(a.name));
  if (!files.length) return;
  try {
    const text = (await getFile(`analysis/language/${files[0].name}`, S.readRef, true)).text;
    const parsed = lektoratParseRun(JSON.parse(text));
    LEK.run = parsed.run || files[0].name.replace(/\.json$/, ""); LEK.items = parsed.items;
  } catch (e) { LEK.msg = "Der Sprachlauf ist nicht lesbar: " + (typeof errText === "function" ? errText(e) : String(e)); }
  try {
    const cf = (await listDir("analysis/continuity", S.readRef)).filter(e => /^run-\d+\.json$/.test(e.name)).sort((a, b) => b.name.localeCompare(a.name));
    if (cf.length) LEK.continuity = lektoratParseRun(JSON.parse((await getFile(`analysis/continuity/${cf[0].name}`, S.readRef, true)).text)).items;
  } catch (e) {}
}
function lektoratRow(item, i){
  const d = lektoratDiff(item), decision = LEK.decisions[i] || "";
  return `<tr data-lek-row="${i}"><td data-label="Stelle"><b>${esc(item.where || "")}</b><div class="dim">${esc(LEK_KIND[item.kind] || item.kind || "")}</div></td>
    <td data-label="Befund">${esc(item.text || "")}<div class="dim">${esc(d.alt ? "ALT: „" + d.alt + "“" : "")}</div><div class="dim">${esc(d.neu ? "NEU: " + d.neu : "")}</div></td>
    <td data-label="Entscheidung">${decision === "applied" ? '<span class="res passed">übernommen</span>' : decision === "discarded" ? '<span class="dim">verworfen</span>' : `<button class="btn" data-lek="apply" data-i="${i}">Übernehmen</button> <button class="btn" data-lek="discard" data-i="${i}">Verwerfen</button>`}</td></tr>`;
}
async function lektoratFactRow(){
  const w = await (typeof webProvider === "function" ? webProvider().catch(() => null) : Promise.resolve(null));
  const opts = (typeof kiSectionOptions === "function" ? kiSectionOptions() : []).map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`).join("");
  return `<section class="card"><b>Faktencheck</b>
    <p class="dim" style="margin:6px 0">Eigene Zeile, getrennt von den sprachlichen Hinweisen. Quellen und Widersprüche werden im Ergebnis ausgewiesen.</p>
    <table class="kv"><tr><td><b>Faktencheck</b><div class="dim">${w ? "Anbieter mit Websuche: " + esc(w.name) : "kein Anbieter mit Websuche"}</div></td><td>${w ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><select id="lek-fact-section" class="in" style="max-width:360px">${opts}</select><button class="btn pri" data-lek="fact">Faktencheck starten (${esc(w.name)})</button></div>`
      : `<p class="dim">Der Faktencheck bleibt in der Warteschlange; dort kann ein Anbieter mit Websuche eingetragen werden.</p><button class="btn" disabled title="Ohne Anbieter mit Websuche startet die App keinen Faktencheck." aria-disabled="true">In der Warteschlange</button>`}</td></tr></table></section>`;
}
async function lektoratPanel(){
  if (!S.book) return '<section class="card"><p class="dim">Zuerst ein Buch öffnen.</p></section>';
  await lektoratLoad();
  const rows = LEK.items.length ? LEK.items.map(lektoratRow).join("") : '<tr><td colspan="3" class="dim">Kein Sprachlauf gefunden. Starte unter „Analyse“ die Art „Sprache“.</td></tr>';
  const cont = LEK.continuity.length ? LEK.continuity.map(it => `<div style="margin:6px 0"><b>${esc(it.where || "")}</b> ${esc(it.text || "")}${(it.facts || []).length ? `<div class="dim">${it.facts.map(f => esc([f.about, f.fact, f.where, f.quote].filter(Boolean).join(" · "))).join("<br>")}</div>` : ""}</div>`).join("") : '<p class="dim">Keine Widersprüche im neuesten Lauf.</p>';
  return `<section class="card"><b>Lektorat-Fundstellen</b><p class="dim" style="margin:6px 0">Strukturierte Liste aus <code>analysis/language/${esc(LEK.run || "run-NNN")}.json</code>. Übernehmen legt nur einen Hinweis in <code>story/hints.yml</code> ab; der Text bleibt unverändert.</p>
    ${LEK.msg ? `<div class="note info" role="status">${esc(LEK.msg)}</div>` : ""}
    <div class="chk-wrap"><table class="kv"><thead><tr><th>Stelle</th><th>Befund</th><th>Entscheidung</th></tr></thead><tbody>${rows}</tbody></table></div></section>
    <section class="card"><b>Widersprüche (getrennt)</b>${cont}</section>${await lektoratFactRow()}`;
}
async function lektoratApply(i){
  const it = LEK.items[i]; if (!it) throw {message:"Fundstelle nicht gefunden."};
  const section = lektoratSectionId(it.where); if (!section) throw {message:"Abschnitt zur Fundstelle nicht gefunden."};
  const work = await prepareWork(), path = "story/hints.yml";
  const cur = await getFile(path, work, true).catch(() => null), have = (cur && window.jsyaml.load(cur.text || "")) || {};
  const next = lektoratHintsAdd(have, it, section), text = window.jsyaml.dump(next, {lineWidth:-1, noRefs:true});
  const apPath = "analysis/language/applied.yml", apCur = await getFile(apPath, work, true).catch(() => null), apHave = (apCur && window.jsyaml.load(apCur.text || "")) || {};
  const apText = window.jsyaml.dump(lektoratMarkApplied(apHave, LEK.run), {lineWidth:-1, noRefs:true});
  const r = await commit([{path, content:text}, {path:apPath, content:apText}], `Lektorat-Hinweis ${it.where} übernommen`, {action:"analysis.apply"});
  LEK.decisions[i] = "applied"; LEK.msg = "Hinweis übernommen; der Manuskripttext ist unverändert.";
  S.msg = savedMsg("Lektorat-Hinweis übernommen.", r);
  return r;
}
async function lektoratFactStart(){
  const section = (($("lek-fact-section") || {}).value || "").trim(); if (!section) throw {message:"Bitte einen Abschnitt wählen."};
  await GW_PORTS.git.dispatch(KI_RESEARCH_WORKFLOW, S.book.branch, {section, question:"Faktencheck: Prüfe die belegbaren Aussagen dieses Abschnitts, nenne Quellen und trenne belegte Fakten von Widersprüchen und Unsicherheiten. Erfinde keine Quellen."});
  LEK.msg = "Faktencheck gestartet. Das Ergebnis mit Quellen kommt ins Änderungspaket.";
  return kiView();
}
document.addEventListener("click", async ev => {
  const b = ev.target.closest && ev.target.closest("[data-lek]"); if (!b) return;
  ev.preventDefault();
  if (b.dataset.lek === "discard"){ LEK.decisions[b.dataset.i] = "discarded"; return kiView(); }
  if (b.dataset.lek === "apply"){
    b.disabled = true; b.textContent = "Wird übernommen …";
    try { await lektoratApply(Number(b.dataset.i)); } catch (e) { LEK.msg = typeof errText === "function" ? errText(e) : String(e); }
    return kiView();
  }
  if (b.dataset.lek === "fact"){
    b.disabled = true; b.textContent = "Wird gestartet …";
    try { await lektoratFactStart(); } catch (e) { LEK.msg = typeof errText === "function" ? errText(e) : String(e); return kiView(); }
  }
});
