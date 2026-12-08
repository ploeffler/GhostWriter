/* ---------- Glossar im Browser (#951 1c, matter.glossary.update, matter.glossary.from_series, matter.glossary.to_series) ----------
   Das Glossar ist ein Teil von Vor- und Nachspann (matter/glossar.md, Einträge als `- Begriff: Erklärung` unter „## Manuskript“, alphabetisch nach DIN 5007-1, davor eine Einleitung). Wie scripts/matter.py
   (START.md, „Vor- und Nachspann“):
   - matter.glossary.update: Titel, Ziel, Einleitung, neue und geänderte Begriffe (set), entfernte (remove) in einem Commit auf dem Arbeits-Branch (Änderungspaket); umbenannte Begriffe stehen in
     remove und set (glossary-remove, glossary-set). Ein Begriff darf keinen Doppelpunkt enthalten und braucht eine Erklärung; ein abgeschlossenes Glossar behält seinen Text.
   - matter.glossary.from_series: Begriff der Serie (series/<ser-id>/glossary.yml, Standard-Branch) ins Glossar des Buchs übernehmen bzw. die Kopie angleichen (ein Commit im Buch).
   - matter.glossary.to_series: Begriff des Buchs mit seiner Erklärung in die Serie übernehmen: ein Commit direkt auf dem Standard-Branch (kein Änderungspaket), wie bei den Figuren der Serie.
   `matter.glossary.suggest` braucht eine KI und bleibt bei den KI-Aktionen. Der Vergleich der Begriffe mit der Serie (Block SERIES_TERMS) steht in matterSeriesTerms() (compare_terms in scripts/series.py). */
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
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"matter.glossary.update": data => matterGlossaryUpdate(data || {}), "matter.glossary.from_series": data => matterFromSeries(data),
  "matter.glossary.to_series": data => matterToSeries(data)});
