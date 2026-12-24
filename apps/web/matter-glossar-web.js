/* ---------- Glossar im Browser (#951 1c, matter.glossary.update, matter.glossary.from_series, matter.glossary.to_series) ----------
   Das Glossar ist ein Teil von Vor- und Nachspann (matter/glossar.md, Einträge als `- Begriff: Erklärung` unter „## Manuskript“, alphabetisch nach DIN 5007-1, davor eine Einleitung). Wie scripts/matter.py
   (START.md, „Vor- und Nachspann“):
   - matter.glossary.update: Titel, Ziel, Einleitung, neue und geänderte Begriffe (set), entfernte (remove) in einem Commit auf dem Arbeits-Branch (Änderungspaket); umbenannte Begriffe stehen in
     remove und set (glossary-remove, glossary-set). Ein Begriff darf keinen Doppelpunkt enthalten und braucht eine Erklärung; ein abgeschlossenes Glossar behält seinen Text.
   - matter.glossary.from_series: Begriff der Serie (series/<ser-id>/glossary.yml, Standard-Branch) ins Glossar des Buchs übernehmen bzw. die Kopie angleichen (ein Commit im Buch).
   - matter.glossary.to_series: Begriff des Buchs mit seiner Erklärung in die Serie übernehmen: ein Commit direkt auf dem Standard-Branch (kein Änderungspaket), wie bei den Figuren der Serie.
   `matter.glossary.suggest` schlägt Begriffe aus dem abgeschlossenen Text vor (#58, #1873): über den eingeschalteten KI-Dienst, als Auswahl, ohne Schreiben bis zum Anhaken. Der Vergleich der Begriffe mit der Serie (Block SERIES_TERMS) steht in matterSeriesTerms() (compare_terms in scripts/series.py). */
const MATTER_TERM_STATE = {missing:"nur in der Serie (gilt per Verweis)", same:"im Buch, gleich wie Serie", differs:"im Buch, weicht von der Serie ab", own:"nur in diesem Buch"};
const matterTermKey = t => String(t || "").trim().toLowerCase().replace(/ß/g, "ss");
/* Begriffe der Serie gegen das Glossar des Bandes: [{term, text, state, book_text}] mit state missing | same | differs, dazu own (nur im Buch); entries: [[Begriff, Erklärung]] */
function matterCompareTerms(entries, terms){
  const book = new Map(entries.map(([t, x]) => [matterTermKey(t), [t, x]])), out = [];
  for (const st of terms){
    const k = matterTermKey(st.term), hit = book.get(k); book.delete(k);
    out.push(hit ? {term:st.term, text:st.text, book_text:hit[1], state:String(hit[1]).trim() === String(st.text).trim() ? "same" : "differs"} : {term:st.term, text:st.text, state:"missing", book_text:""});
  }
  book.forEach(([t, x]) => out.push({term:t, text:"", book_text:x, state:"own"}));
  return out;
}
/* Serie dieses Bandes (nur Bibliothek, Standard-Branch) mit ihren Begriffen: {id, title, terms} oder null */
async function matterSeries(){
  try {
    const hit = (await serKnown()).find(k => ((k.data && k.data.volumes) || []).includes(S.book.branch)); if (!hit) return null;
    const gl = await serYaml(`series/${hit.dir}/glossary.yml`);
    return {id:hit.id, dir:hit.dir, title:hit.title, terms:((gl && gl.terms) || []).filter(x => x && x.term)};
  } catch (e) { return null; }
}
/* Block SERIES_TERMS und Serienkopf für das Formular (leer, wenn der Band keiner Serie mit Begriffen angehört) */
async function matterSeriesTerms(entries){
  const ser = await matterSeries(); if (!ser || !ser.terms.length) return {};
  return {SERIES_ID:ser.id, SERIES_TITLE:ser.title, SERIES_TERMS:matterCompareTerms(entries, ser.terms).map(x => ({T_TERM:x.term, T_TEXT:x.text || x.book_text, T_BOOK_TEXT:x.book_text, T_STATE:x.state, T_STATE_TEXT:MATTER_TERM_STATE[x.state]}))};
}
const matterSplit = md => { const ms = msOf(md); return glossaryEntries(EMPTY_MS.includes(ms) ? "" : ms); };   // [Einleitung, [[Begriff, Erklärung]]]
/* Text des Glossars neu schreiben: Einleitung, dann die Einträge sortiert (wie glossary_write in scripts/matter.py) */
function matterGlossaryText(md, intro, entries){
  const sorted = entries.slice().sort((a, b) => germanKey(a[0]) < germanKey(b[0]) ? -1 : germanKey(a[0]) > germanKey(b[0]) ? 1 : 0);
  return matterSetManuscript(md, [intro, sorted.map(([t, e]) => `- ${t}: ${e}`).join("\n")].filter(Boolean).join("\n\n"));
}
/* Eintrag aufnehmen bzw. die Erklärung ändern (glossary_set): Begriff ohne Doppelpunkt, Erklärung einzeilig */
function matterTermSet(entries, term, explanation){
  term = String(term || "").trim(); explanation = String(explanation || "").split(/\s+/).filter(Boolean).join(" ");
  if (!term || !explanation || term.includes(":")) throw {message:"Begriff (ohne Doppelpunkt) und Erklärung angeben."};
  const i = entries.findIndex(([t]) => matterTermKey(t) === matterTermKey(term)); if (i >= 0) entries[i] = [term, explanation]; else entries.push([term, explanation]);
  return entries;
}
function matterTermRemove(entries, term){
  const left = entries.filter(([t]) => matterTermKey(t) !== matterTermKey(term)); if (left.length === entries.length) throw {message:`„${String(term).trim()}“ steht nicht im Glossar.`};
  return left;
}
const matterClosed = {message:"Das Glossar ist abgeschlossen. Den Text kannst du erst ändern, wenn du es wieder öffnest."};
/* matter.glossary.update */
function matterGlossaryUpdate(d){
  const set = Array.isArray(d && d.set) ? d.set : [], remove = Array.isArray(d && d.remove) ? d.remove.map(String) : [];
  const keys = new Set(set.map(x => matterTermKey(x && x.term)).concat(remove.map(matterTermKey))), n = keys.size;
  const what = (kind, title) => !set.length && !remove.length ? `${matterLabel(kind, title)} gespeichert`
    : n === 1 ? `Glossar: „${(set[0] ? String(set[0].term) : remove[0]).trim()}“ ${set.length ? "eingetragen" : "entfernt"}` : `Glossar: ${n} Begriffe geändert`;
  const glossary = (md, ap) => {
    let [intro, entries] = matterSplit(md); entries = entries.map(e => e.slice());
    const before = JSON.stringify([intro, entries]);
    remove.forEach(t => { entries = matterTermRemove(entries, t); });
    set.forEach(x => { entries = matterTermSet(entries, x && x.term, x && x.explanation); });
    if (d.intro != null) intro = String(d.intro).trim();
    if (JSON.stringify([intro, entries]) === before) return md;
    if (ap.section) throw matterClosed;
    return matterGlossaryText(md, intro, entries);
  };
  return matterSave(d, "matter.glossary.update", {glossary, what});
}
/* Glossar-Datei des Buchs für from_series und to_series: frisch vom Arbeits-Branch */
async function matterGlossaryItem(work){
  await loadBookData(work);
  const item = matterItems().find(i => i.kind === "glossary"); if (!item) throw {message:"Es gibt noch kein Glossar; zuerst anlegen."};
  return {item, cur:await getFile(item.path, work, true)};
}
async function matterFromSeries(d){
  busy("Begriff wird übernommen …");
  try {
    const term = String((d && d.term) || ""), ser = await matterSeries(); if (!ser) throw {message:"Dieses Buch gehört zu keiner Serie"};
    const hit = ser.terms.find(x => matterTermKey(x.term) === matterTermKey(term)); if (!hit) throw {message:`„${term}“ gibt es in der Serie „${ser.title}“ nicht`};
    const work = await prepareWork(), {item, cur} = await matterGlossaryItem(work);
    if (front(cur.text).approvals && front(cur.text).approvals.section) throw matterClosed;
    const [intro, entries] = matterSplit(cur.text), md = matterGlossaryText(cur.text, intro, matterTermSet(entries.map(e => e.slice()), hit.term, hit.text));
    const what = `Glossar: „${String(hit.term).trim()}“ aus der Serie übernommen`;
    S.msg = savedMsg(`${what}.`, await commit(changed({[item.path]:md}, {[item.path]:cur.text}), what, {action:"matter.glossary.from_series"}));
  } catch (e) { S.msg = failMsg(e); }
  S.from = null; show("matter", "glossary");
}
async function matterToSeries(d){
  busy("Begriff wird in die Serie übernommen …");
  try {
    const term = String((d && d.term) || ""), ser = await matterSeries(); if (!ser) throw {message:"Dieses Buch gehört zu keiner Serie"};
    const work = await prepareWork(), {cur} = await matterGlossaryItem(work), hit = matterSplit(cur.text)[1].find(([t]) => matterTermKey(t) === matterTermKey(term));
    if (!hit) throw {message:`„${term}“ steht nicht im Glossar dieses Buchs`};
    const path = `series/${ser.dir}/glossary.yml`, old = await serYaml(path), doc = Object.assign({}, old || {}), terms = ((old && old.terms) || []).filter(x => x && x.term);
    const i = terms.findIndex(x => matterTermKey(x.term) === matterTermKey(hit[0])), row = {term:hit[0].trim(), text:hit[1].trim()}; if (i >= 0) terms[i] = row; else terms.push(row);
    terms.sort((a, b) => germanKey(a.term) < germanKey(b.term) ? -1 : germanKey(a.term) > germanKey(b.term) ? 1 : 0); doc.terms = terms;
    await commitDefault([{path, content:window.jsyaml.dump(doc, {lineWidth:-1, noArrayIndent:true})}], `Serie „${ser.title}“: Begriff „${row.term}“ eingetragen`, "matter.glossary.to_series");
    S.msg = {kind:"ok", html:`<b>„${esc(row.term)}“ steht jetzt in der Serie „${esc(ser.title)}“.</b> Er gilt in allen Bänden ohne eigene Fassung. Gespeichert wurde direkt auf dem Standard-Branch (kein Änderungspaket).`};
  } catch (e) { S.msg = failMsg(e); }
  S.from = null; show("matter", "glossary");
}
/* ---------- Begriffe vorschlagen (#58, matter.glossary.suggest; Web-App #1873, Q560) ----------
   Vorschläge kommen aus dem abgeschlossenen Text des Buchs (Abschnitte mit `approvals.section`) über den direkten
   KI-Dienst aus 1.9.30 (`S.sample`, gwSofortSample). Gezeigt werden Begriff, Erklärungsentwurf und Fundstelle;
   geschrieben wird nichts, bis der Benutzer Vorschläge anhakt – dann läuft `matter.glossary.update` (ein Commit).
   Ohne Dienst nennt die Ansicht den Grund im Klartext und den Weg zu Einstellungen › KI statt eines grauen Knopfs. */
const MATTER_SUGGEST_MAX = 12000;   // Zeichen des abgeschlossenen Textes, die in den Auftrag gehen
function matterSuggestPrompt(corpus, terms){
  const have = (terms || []).map(([t]) => String(t || "")).filter(Boolean);
  return "Aus dem folgenden abgeschlossenen Buchtext schlage Begriffe für ein Glossar vor.\n\n"
    + "Regeln: nur Begriffe, die im Text vorkommen und eine Erklärung brauchen; keine Namen von Figuren; keine Begriffe, "
    + `die schon im Glossar stehen (${have.length ? have.join(", ") : "noch keine"}); je Zeile genau ein Vorschlag im `
    + "Format „Begriff | Erklärung in einem Satz | Fundstelle“ (Kapitel oder Abschnitt); höchstens 8 Vorschläge, "
    + `keine Einleitung, keine Nummerierung.\n\nText:\n\n${corpus}`;
}
/* Antwort lesen: „Begriff | Erklärung | Fundstelle“ je Zeile, Aufzählungszeichen und Nummern erlaubt */
function matterSuggestParse(text){
  const out = [];
  for (const line of String(text || "").split(/\r?\n/)){
    const m = /^\s*(?:[-*•]|\d+[.)])?\s*(.+?)\s*\|\s*(.+?)\s*(?:\|\s*(.*?)\s*)?$/.exec(line);
    if (!m) continue;
    const term = m[1].replace(/^[„"']+|[“"']+$/g, "").trim(), explanation = m[2].trim(), source = String(m[3] || "").trim();
    if (!term || !explanation || term.includes(":") || term.length > 60) continue;
    out.push({term, explanation, source});
  }
  return out;
}
/* Nur Neues: was schon im Glossar steht oder im selben Vorschlag doppelt vorkommt, fällt weg */
function matterSuggestNew(list, entries){
  const have = new Set((entries || []).map(([t]) => matterTermKey(t))), out = [];
  for (const s of list || []){
    const k = matterTermKey(s && s.term); if (!s || !s.term || !k || have.has(k)) continue;
    have.add(k); out.push(s);
  }
  return out;
}
/* Abgeschlossener Text des Buchs mit Kapitel- und Abschnittstitel als Fundstelle; leer, wenn nichts abgeschlossen ist */
async function matterApprovedCorpus(){
  const parts = [];
  for (const ch of (typeof chapters === "function" ? chapters() : []) || []){
    for (const s of ch.sections || []){
      let t = ""; try { t = (await getFile(s.path, S.readRef, true)).text; } catch (e) { continue; }
      if (!((front(t).approvals || {}).section)) continue;
      const body = msOf(t).trim(); if (!body) continue;
      parts.push(`## ${ch.title || ch.id} · ${s.title || s.id}\n\n${body}`);
    }
  }
  return parts.join("\n\n");
}
/* matter.glossary.suggest: Vorschläge holen und als Auswahl zeigen; nichts schreiben */
async function matterGlossarySuggest(d){
  const item = matterFind((d && d.matter_id) || "glossary");
  S.glossSuggest = null;
  if (!item){ S.msg = {kind:"err", html:esc("Es gibt noch kein Glossar. Lege es zuerst an.")}; return show("matter"); }
  if (typeof S.sample !== "function"){
    S.msg = {kind:"warn", html:"<b>Kein KI-Dienst eingeschaltet, der sofort antwortet.</b> "
      + (typeof gwSofortMeldung === "function" ? gwSofortMeldung() : esc("Einstellungen › KI"))};
    return show("matter", "glossary");
  }
  busy("Vorschläge werden geholt …");
  try {
    const cur = await getFile(item.path, S.readRef, true), [, entries] = matterSplit(cur.text);
    const corpus = (await matterApprovedCorpus()).slice(0, MATTER_SUGGEST_MAX);
    if (!corpus) throw {message:"Es gibt noch keinen abgeschlossenen Abschnitt. Begriffe schlägt die App erst aus abgeschlossenem Text vor; „Abschließen“ steht im Abschnitt."};
    const res = await S.sample([{role:"user", content:matterSuggestPrompt(corpus, entries)}],
      {system:"Du hilfst beim Glossar eines Buchs. Antworte nur mit den Zeilen im verlangten Format, ohne Vorrede."});
    const neu = matterSuggestNew(matterSuggestParse(res && res.text), entries);
    S.glossSuggest = {matter:item.id, items:neu, model:String((res && res.model) || "")};
    S.msg = neu.length ? {kind:"ok", html:`<b>${neu.length} Vorschläge</b> aus dem abgeschlossenen Text. Anhaken, was ins Glossar soll; geschrieben wird erst dann.`}
      : {kind:"info", html:esc("Der Dienst hat keine neuen Begriffe vorgeschlagen: alles Genannte steht schon im Glossar.")};
  } catch (e) {
    S.msg = e && e.setup ? {kind:"warn", html:esc(e.message) + (typeof gwSofortSetupHtml === "function" ? " " + gwSofortSetupHtml() : "")} : failMsg(e);
  }
  return show("matter", "glossary");
}
/* Auswahl der Vorschläge aufnehmen: ein Commit über matter.glossary.update, nur die angehakten Begriffe */
async function matterSuggestTake(picks){
  const sug = S.glossSuggest;
  if (!sug || !sug.items.length) { S.msg = {kind:"warn", html:esc("Es stehen keine Vorschläge bereit. „Begriffe vorschlagen“ holt neue.")}; return show("matter", "glossary"); }
  const set = (picks || []).map(i => sug.items[i]).filter(Boolean).map(s => ({term:s.term, explanation:s.explanation}));
  if (!set.length) { S.msg = {kind:"warn", html:esc("Nichts angehakt. Wähle die Begriffe, die ins Glossar sollen.")}; return show("matter", "glossary"); }
  S.glossSuggest = null;
  return matterGlossaryUpdate({matter_id:sug.matter, set});
}
/* Karte unter dem Glossar: Knopf, Vorschläge, Auswahl; ohne Dienst steht der Grund da, kein grauer Knopf */
function matterSuggestCard(item){
  const sug = S.glossSuggest && S.glossSuggest.matter === item.id ? S.glossSuggest : null;
  const bereit = typeof S.sample === "function";
  const rows = sug && sug.items.length ? sug.items.map((s, i) => `<label style="display:block;margin:8px 0;font-size:var(--font-13)"><input type="checkbox" data-gloss-pick="${i}" checked>
      <b>${esc(s.term)}</b>${s.source ? ` <span class="dim">· ${esc(s.source)}</span>` : ""}<br><span class="dim" style="margin-left:20px;display:inline-block">${esc(s.explanation)}</span></label>`).join("") : "";
  const actions = sug && sug.items.length
    ? `<div class="row" style="gap:8px;margin-top:6px"><button class="btn pri" data-gloss-take>Ausgewählte aufnehmen</button><button class="btn" data-gloss-drop>Verwerfen</button></div>`
    : `<div class="row" style="gap:8px;margin-top:6px"><button class="btn" data-gloss-suggest>Begriffe vorschlagen</button></div>`;
  return `<section class="card" style="margin-top:12px"><b>Glossarbegriffe vorschlagen</b>
    <p class="dim" style="margin:6px 0">Vorschläge aus dem abgeschlossenen Text mit Erklärungsentwurf und Fundstelle. Aufgenommen wird nur, was angehakt ist, und zwar in einem Commit.
    ${bereit ? "" : "<b>Kein KI-Dienst eingeschaltet, der sofort antwortet.</b> Ohne Dienst bleibt der Knopf weg; der Weg steht in Einstellungen › KI."}</p>
    ${actions}${rows}</section>`;
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"matter.glossary.update": data => matterGlossaryUpdate(data || {}), "matter.glossary.from_series": data => matterFromSeries(data),
  "matter.glossary.to_series": data => matterToSeries(data), "matter.glossary.suggest": data => matterGlossarySuggest(data || {})});
if (typeof document !== "undefined" && document.addEventListener){
  document.addEventListener("click", async ev => {
    const b = ev.target.closest && ev.target.closest("[data-gloss-suggest], [data-gloss-take], [data-gloss-drop]");
    if (!b) return;
    ev.preventDefault();
    try {
      if (b.hasAttribute("data-gloss-suggest")) return await matterGlossarySuggest({matter_id:"glossary"});
      if (b.hasAttribute("data-gloss-drop")){ S.glossSuggest = null; S.msg = {kind:"info", html:esc("Vorschläge verworfen. Ins Glossar wurde nichts geschrieben.")}; return show("matter", "glossary"); }
      const picks = [...document.querySelectorAll("[data-gloss-pick]")].filter(x => x.checked).map(x => Number(x.dataset.glossPick));
      return await matterSuggestTake(picks);
    } catch (e) { S.msg = failMsg(e); return show("matter", "glossary"); }
  });
}
