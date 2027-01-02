/* KI-Lauf „Sofort“ (Recherche, KI-Entwurf) über Claude in der App */
async function runStart(d){
  if (d.task === "research" && (d.mode === "web" || (d.mode === "immediate" && !d.offline))){
    const w = await webProvider();
    if (w){ S.msg = {kind:"info", html:`<b>Recherche mit Internet über ${esc(w.name)}?</b> Eine GitHub-Action sucht im Netz und legt die Recherche mit Quellen ins Änderungspaket. Das dauert meist ein bis zwei Minuten; die Kosten bei ${esc(w.name)} werden erfasst. Übernommen wird erst mit deiner Bestätigung.<div style="margin-top:8px"><button class="btn pri" data-act="webres" data-s="${esc(d.section_id)}"><i class="ti ti-file-search"></i> Recherche starten</button> <button class="btn" data-act="webcancel" data-s="${esc(d.section_id)}">Abbrechen</button></div>`};
      return show("section", d.section_id); }
  }
  if (d.mode !== "immediate"){ S.msg = {kind:"info", html:"„Zeitgesteuert“ ist noch nicht verfügbar. Nimm „Sofort“."}; return show("section", d.section_id); }
  /* #1870: „Sofort“ antwortet über jeden eingeschalteten Dienst; welcher, entscheidet die Reihenfolge der
     Verbindungen, nicht diese Ansicht. Ohne Dienst nennt die Meldung den Grund und führt zu den Einstellungen. */
  if (typeof gwSofortAuffrischen === "function") gwSofortAuffrischen();
  if (!S.sample){ S.msg = {kind:"warn", html:typeof gwSofortMeldung === "function" ? gwSofortMeldung() : "Claude ist in dieser Ansicht nicht verfügbar."}; return show("section", d.section_id); }
  const x = allSecs().find(v => v.s.id === d.section_id), f = await getFile(x.s.path, S.readRef, true), h = front(f.text), ap = h.approvals || {};
  const waived = ((S.cfg.workflow || {}).require_section_writing_approval === false);
  if (d.task === "writing" && !(ap.writing || waived)){ S.msg = {kind:"warn", html:"<b>KI-Entwurf ist für diesen Abschnitt nicht erlaubt.</b> Erlaube zuerst das Schreiben (unten bei „Schreiben und Abschluss“)."}; return show("section", d.section_id); }
  if (d.task === "writing" && ap.section){ S.msg = {kind:"warn", html:"Der Abschnitt ist abgeschlossen. Zum Schreiben zuerst wieder öffnen."}; return show("section", d.section_id); }
  if (S.view !== "section" || !S.sec || S.sec.id !== d.section_id) await show("section", d.section_id);
  else { S.msg = null; await show("section", d.section_id); }
  const runs = await runFiles(x, "research");
  const prompt = d.task === "research"
    ? `Erstelle einen Recherchelauf für diesen Abschnitt. WICHTIG: Du hast in dieser App keinen Internetzugang. Recherchiere aus deinem Wissen, kennzeichne Unsicherheiten ausdrücklich, erfinde keine Quellen, URLs, Zitate oder Zahlen. Nenne nur Quellen, die du sicher kennst, jeweils mit dem Vermerk „bitte prüfen“, und schreibe ausdrücklich, dass keine Internetrecherche stattgefunden hat.
Antworte NUR mit dem Inhalt zwischen den Zeilen <<<RECHERCHE und RECHERCHE>>>, gegliedert in genau diese Überschriften: ## Fragestellung und Suchumfang, ## Rechercheergebnisse, ## Quellen, ## Widersprüche und Unsicherheiten, ## Offene Fragen, ## Relevanz für den Abschnitt. Davor höchstens zwei Sätze Zusammenfassung.`
    : `Schreibe das Manuskript dieses einen Abschnitts (KI-Entwurf). Grundlage: Ziel, Kurzbeschreibung, Buchprofil, Schreibregeln und die Rechercheläufe unten. Erfinde keine Fakten; offene Stellen als Marker wie [QUELLE PRÜFEN: …] oder [PLATZHALTER-ANEKDOTE: …]. Vermeide KI-typische Muster (ankündigende Schlusssätze, Floskeln, Dreierreihen von Adjektiven, erklärende Moral). Nur dieser Abschnitt.
Setze den vollständigen Manuskripttext zwischen die Zeilen <<<MANUSKRIPT und MANUSKRIPT>>>. Danach in zwei, drei Sätzen: wichtigste Annahmen und Stellen, die der Autor prüfen sollte.${runs.length ? "\n\nRECHERCHELÄUFE DES ABSCHNITTS\n" + runs.map(r => r.text.slice(0, 6000)).join("\n\n---\n\n") : "\n\n(Keine Rechercheläufe vorhanden.)"}`;
  S.pendingRun = {task:d.task, section_id:d.section_id};
  chat(prompt, d.task === "research" ? "Recherche · Sofort" : "KI-Entwurf · Sofort");
}
async function runFiles(x, folder){
  const dir = `${x.c.path}/${folder}/${x.s.id}`;
  try { const r = await GW_PORTS.git.listDir(dir, S.readRef);
    const list = r.filter(e => /^run-\d+\.md$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));
    const out = []; for (const e of list.slice(-3)) out.push({name:e.name, text:(await getFile(e.path || dir + "/" + e.name, S.readRef)).text});
    out.count = list.length; out.max = Math.max(0, ...list.map(e => +e.name.slice(4, -3)));
    return out;
  } catch (e) { const o = []; o.count = 0; o.max = 0; return o; }
}
/* Recherche mit Internet über den eingestellten Anbieter: Auftrag für die Action „Recherche“ (#462) */
const WEB_PROVIDERS = {anthropic:"Anthropic", openai:"OpenAI", google:"Google Gemini"};
function pickWeb(ap){
  if (!ap) return null;
  const r = ((ap.research || {}).provider || "").trim(), sv = ap.services || {};
  if (r) return WEB_PROVIDERS[r] ? r : null;
  return (ap.available || []).find(p => WEB_PROVIDERS[p] && (sv[p] || {}).access === "api") || null;
}
async function webProvider(){
  const ap = S.cfg.ai_providers || {};
  let id = pickWeb(ap);
  const bookSet = ((ap.research || {}).provider || "").trim() || (ap.available || []).length;
  if (!id && !bookSet){
    if (S.libCfg === undefined){ S.libCfg = null; try { S.libCfg = window.jsyaml.load((await getFile("ghostwriter.yml", "", true)).text) || null; } catch (e) {} }
    id = pickWeb(S.libCfg && S.libCfg.ai_providers);
  }
  return id ? {id, name:WEB_PROVIDERS[id]} : null;
}
async function listDir(dir, ref){
  try { return await GW_PORTS.git.listDir(dir, ref); }
  catch (e) { return []; }
}
async function webResearch(id, confirmLow){
  const x0 = allSecs().find(v => v.s.id === id); if (!x0) return;
  const w = await webProvider(); if (!w) return runStart({section_id:id, task:"research", mode:"immediate", offline:true});
  busy("Rechercheauftrag wird gespeichert …");
  try {
    const work = await prepareWork();
    // Der Auftrag startet die Action in der Fassung des Arbeits-Branchs: weicht sie vom Buch ab (Änderungspaket älter
    // als das letzte Update), das Änderungspaket erst auf den Buchstand bringen.
    const wf = async ref => ((await listDir(".github/workflows", ref)).find(e => e.name === "research.yml") || {}).sha || "";
    const want = await wf(S.book.branch);
    if (!want) throw {message:"In diesem Buch fehlt die Action „Recherche“. Zuerst GhostWriter aktualisieren (Actions → GhostWriter aktualisieren)."};
    if ((await wf(work)) !== want){
      const pr = await openPR(S.book);
      if (pr){ busy("Änderungspaket wird auf den Buchstand gebracht …");
        await GW_PORTS.git.updatePRBranch(pr.number);
        for (let i = 0; i < 12 && (await wf(work)) !== want; i++) await new Promise(r => setTimeout(r, 1500)); }
      if ((await wf(work)) !== want)
        throw {message:"Das Änderungspaket ist älter als das letzte GhostWriter-Update und ließ sich nicht automatisch auf den Buchstand bringen. Auf GitHub im Änderungspaket „Update branch“ klicken oder es zuerst übernehmen, dann die Recherche noch einmal starten."};
    }
    await loadBookData(work);
    const x = allSecs().find(v => v.s.id === id); if (!x) throw {message:"Abschnitt nicht gefunden."};
    const dir = `${x.c.path}/research/${x.s.id}`, jobs = await sectionJobs(x, work);
    // „Trotzdem starten“ (#483): den wartenden Auftrag bestätigen statt einen zweiten anzulegen
    const waiting = confirmLow && jobs.find(j => j.state === "waiting_budget");
    let r, name;
    if (waiting){
      const d = Object.assign({}, waiting.data, {confirm_low_budget:true}); delete d.waiting;
      name = waiting.name;
      r = await commit([{path:`${dir}/${name}.yml`, content:window.jsyaml.dump(d, {lineWidth:-1})}], `Rechercheauftrag für Abschnitt ${x.s.id} trotz knappem KI-Budget bestätigt`, {action:"research.web"});
    } else {
      const list = await listDir(dir, work);
      name = "request-" + String(Math.max(0, ...list.map(e => (/^request-(\d+)\.yml$/.exec(e.name) || [])[1] || 0).map(Number)) + 1).padStart(3, "0");
      const file = `type: research\nsection_id: ${x.s.id}\nrequested_at: "${nowIso()}"\nrequested_by: web-app\nprovider: ${w.id}\n` + (confirmLow ? "confirm_low_budget: true\n" : "");
      r = await commit([{path:`${dir}/${name}.yml`, content:file}], `Rechercheauftrag für Abschnitt ${x.s.id} (mit Internet, ${w.name})`, {action:"research.web"});
    }
    const mine = S.webJobs[id] = S.webJobs[id] || [];
    if (!mine.includes(name)) mine.push(name);
    const ahead = jobs.filter(j => j.name !== name && j.state === "open").length;
    S.msg = {kind:"info", html:`<b>${waiting ? "Bestätigt – die Recherche läuft" : "Recherche ist in der Warteschlange"} (GitHub, ${esc(w.name)}).</b> ${ahead ? `Vor ihr ${ahead === 1 ? "wartet ein Auftrag" : `warten ${ahead} Aufträge`} zu diesem Abschnitt. ` : ""}Das dauert meist ein bis zwei Minuten; du kannst die App solange schließen. Das Ergebnis kommt ins Änderungspaket${r.pr ? ` <a href="${esc(r.pr.url)}" target="_blank" rel="noopener">#${r.pr.number}</a>` : ""}. <button class="btn" data-act="webcheck" data-s="${esc(id)}"><i class="ti ti-refresh"></i> Nachsehen</button>`};
  } catch (e) { S.msg = failMsg(e); }
  show("section", id);
}
/* Aufträge der Hintergrund-Warteschlange an einem Abschnitt (#476/#483), Zustände wie scripts/jobs.py */
function jobState(d){
  if (d.error) return "failed";
  if (d.waiting === "budget" && !d.confirm_low_budget) return "waiting_budget";
  return "open";
}
async function sectionJobs(x, work){
  const dir = `${x.c.path}/research/${x.s.id}`, out = [];
  for (const e of (await listDir(dir, work)).filter(e => /^request-\d+\.yml$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name))){
    let data = {}; try { data = window.jsyaml.load((await getFile(`${dir}/${e.name}`, work, true)).text) || {}; } catch (err) {}
    if ((data.type || "research") === "research") out.push({name:e.name.replace(/\.yml$/, ""), data, state:jobState(data)});
  }
  return out;
}
async function webCheck(id){
  const x = allSecs().find(v => v.s.id === id); if (!x) return;
  busy("Wird nachgesehen …");
  const work = workOf(S.book), dir = `${x.c.path}/research/${x.s.id}`;
  const jobs = await sectionJobs(x, work), names = jobs.map(j => j.name);
  const mine = S.webJobs[id] || [], gone = mine.filter(n => !names.includes(n));
  const again = `<button class="btn" data-act="webcheck" data-s="${esc(id)}"><i class="ti ti-refresh"></i> Nochmals nachsehen</button>`;
  // Fertig: Aufträge, die verschwunden sind, haben eine Laufdatei mit `request: <name>`
  const done = [];
  if (gone.length || !jobs.length){
    const runs = (await listDir(dir, work)).filter(e => /^run-\d+\.md$/.test(e.name)).sort((a, b) => b.name.localeCompare(a.name));
    for (const e of runs){
      if (gone.length && done.length >= gone.length) break;
      try { const t = (await getFile(`${dir}/${e.name}`, work, true)).text, h = front(t);
        if (gone.includes(h.request) || (!mine.length && h.web_research && !done.length)) done.push({name:e.name, head:h}); } catch (err) {}
      if (!mine.length && done.length) break;
    }
  }
  const lines = [], btns = new Set();
  for (const r of done){
    const h = r.head, cost = h.cost == null ? "Kosten ohne Preisangabe erfasst" : `Kosten etwa ${String(h.cost).replace(".", ",")}`;
    lines.push(`<b>Fertig:</b> ${esc(r.name)} mit ${h.sources || 0} Quellen aus ${h.searches || 0} Suchanfragen (${esc(cost)}). <button class="link" data-report="${esc(dir + "/" + r.name)}">Ansehen</button>`);
  }
  for (const j of jobs){
    if (j.state === "open") lines.push(`<b>Wartet bzw. läuft:</b> ${esc(j.name)}${j.data.confirm_low_budget ? " (trotz knappem Budget bestätigt)" : ""}.`);
    else if (j.state === "waiting_budget"){ lines.push(`<b>Wartet auf deine Bestätigung:</b> ${esc(j.name)} – das KI-Budget ist fast aufgebraucht.`); btns.add(`<button class="btn" data-act="webreslow" data-s="${esc(id)}">Trotzdem starten</button>`); }
    else {
      lines.push(`<b>Fehlgeschlagen:</b> ${esc(j.name)} – ${esc(j.data.error)}`);
      if (/KI-Budget/.test(j.data.error)) btns.add(`<button class="btn" data-act="webreslow" data-s="${esc(id)}">Trotzdem starten</button>`);
      btns.add(`<button class="btn" data-act="offres" data-s="${esc(id)}">Ohne Internet über Claude</button>`);
    }
  }
  const pending = jobs.some(j => j.state === "open"), missing = gone.length > done.length;
  if (done.length){ S.webJobs[id] = mine.filter(n => names.includes(n)); await loadBookData(work); }
  if (!lines.length) lines.push(missing ? "<b>Noch kein Ergebnis.</b>" : "<b>Keine Rechercheaufträge zu diesem Abschnitt.</b>");
  if (done.length) lines.push("Übernehmen kannst du Ergebnisse mit dem Änderungspaket in der Buchübersicht.");
  if (pending || missing) btns.add(again);
  const kind = jobs.some(j => j.state === "failed") ? "err" : done.length && !pending ? "ok" : "info";
  S.msg = {kind, html:lines.map(l => `<div>${l}</div>`).join("") + (btns.size ? `<div style="margin-top:8px">${[...btns].join(" ")}</div>` : "")};
  show("section", id);
}
/* KI-Aufträge an markierten Textstellen (#1051, Q239; Beschreiben und Ausbauen #1969): Recherche, Umformulieren,
   Beschreiben, Ausbauen, Prüfen. Der Auftrag geht als Recherche-Auftrag in die Hintergrund-Warteschlange; die Frage
   trägt die feste Fundstelle und ein ALT/NEU/BEFUND-Format. Die App liest das Ergebnis aus run-NNN.md und zeigt es als
   Vorschlag; übernommen wird nur nach Bestätigung im Editor (markieren-web.js). */
const KI_TEXT_KINDS = {research:{label:"Recherche"}, rewrite:{label:"Umformulieren"}, describe:{label:"Beschreiben"},
  expand:{label:"Ausbauen"}, check:{label:"Prüfen"}};
/* Richtungen für „Ausbauen“ (#1969): Was soll mehr werden? Die Richtung ist eine eigene Wahl im Formular. */
const KI_TEXT_RICHTUNG = {
  handlung:{label:"mehr Handlung", hinweis:"Baue den Moment mit konkreter Handlung aus: was geschieht, wer tut was, was folgt daraus. Keine neuen Figuren, keine neuen Ereignisse."},
  innensicht:{label:"mehr Innensicht", hinweis:"Baue den Moment mit Innensicht aus: Wahrnehmung, Gedanken und Gefühl der beteiligten Figur, in ihrer Stimme. Keine neuen Fakten über ihre Vergangenheit."},
  umgebung:{label:"mehr Umgebung", hinweis:"Baue den Moment mit Umgebung aus: Ort, Licht, Geräusche, Gerüche, Dinge in Reichweite. Keine neuen Orte und keine neuen Namen."}
};
/* Drei Varianten zur Auswahl; übernommen wird immer nur eine, je Klick (#1969). */
const KI_TEXT_VARIANTEN = 3;
const KI_TEXT_MIT_VARIANTEN = ["rewrite", "describe", "expand"];
const KI_TEXT_SINNE = "Sehen, Hören, Riechen, Tasten und Schmecken";
const KI_TEXT_VERMEIDEN = "Vermeide KI-typische Muster: ankündigende Schlusssätze, zusammenfassende Formeln, Dreierreihen von Adjektiven, erklärende Moral am Absatzende, Floskeln.";
const kiSpace = t => String(t == null ? "" : t).replace(/\s+/g, " ").trim();
/* Art des Auftrags und Richtung beim Ausbauen; beide bestimmen den Text der Frage, nicht die Ansicht. */
function kiTextRichtung(opts){
  const id = String((opts && opts.richtung) || "").trim();
  return KI_TEXT_RICHTUNG[id] ? Object.assign({id}, KI_TEXT_RICHTUNG[id]) : null;
}
function kiTextTask(kind){
  if (kind === "research") return "Recherchiere ausschließlich die markierte Stelle. Nenne belegte Fakten, Unsicherheiten und Widersprüche; erfinde keine Quellen, Zahlen oder Namen.";
  if (kind === "rewrite") return "Formuliere ausschließlich die markierte Stelle nach der Anweisung neu. Behalte Bedeutung, Zeitform und Stimme bei; erfinde keine Fakten.";
  if (kind === "describe") return "Beschreibe ausschließlich die markierte Stelle mit Sinneseindrücken (" + KI_TEXT_SINNE + "), die zu Figur, Ort und Stil passen. Nimm nur, was der markierte Text und seine Umgebung hergeben: keine erfundenen Figurenfakten, Orte, Namen oder Quellen. Wähle wenige konkrete Eindrücke statt einer Aufzählung aller fünf Sinne. " + KI_TEXT_VERMEIDEN;
  if (kind === "expand") return "Baue ausschließlich die markierte Stelle aus und verlängere den Moment, ohne die Handlung zu verändern. Zeitform, Perspektive und Stimme bleiben; keine neuen Figuren, Orte oder Fakten. " + KI_TEXT_VERMEIDEN;
  return "Prüfe ausschließlich die markierte Stelle auf Fakten, Kontinuität und Sprache. Nenne nur Befunde zu dieser Stelle.";
}
function kiTextFormat(kind, quote){
  const mehrere = KI_TEXT_MIT_VARIANTEN.includes(kind);
  const neu = mehrere
    ? "<Variante 1>\nNEU>>>\n<<<NEU\n<Variante 2>\nNEU>>>\n<<<NEU\n<Variante 3>"
    : "<neue Fassung; leer, wenn keine Änderung nötig ist>";
  const zahl = mehrere ? `\nGib ein bis drei Varianten, jede in einem eigenen <<<NEU-Block (höchstens drei); die erste ist dein Vorschlag.` : "";
  return `Antworte auf Deutsch und NUR in diesem Format:${zahl}\n<<<ALT\n${quote}\nALT>>>\n<<<NEU\n${neu}\nNEU>>>\n<<<BEFUND\n<kurze Begründung, verwendete Sinneseindrücke bzw. Richtung, Quellen und Unsicherheiten>\nBEFUND>>>`;
}
function kiTextPrompt(kind, anchor, instruction, opts){
  const k = KI_TEXT_KINDS[kind] || KI_TEXT_KINDS.check;
  const quote = kiSpace(anchor && anchor.quote), before = String((anchor && anchor.before) || "").replace(/\s+/g, " "), after = String((anchor && anchor.after) || "").replace(/\s+/g, " ");
  const richtung = kind === "expand" ? kiTextRichtung(opts) : null;
  const richtungZeile = richtung ? `\n\nRICHTUNG: ${richtung.label} – ${richtung.hinweis}` : "";
  return `[KI-Textstelle: ${kind}] ${k.label}\n${kiTextTask(kind)}\n\nMARKIERTER TEXT (ALT):\n${quote}\n\nUMGEBUNG:\n...${before}[${quote}]${after}...\n\nANWEISUNG:\n${String(instruction || "").trim() || "keine"}${richtungZeile}\n\n${kiTextFormat(kind, quote)}`;
}
const KI_TEXT_RE = {alt:/<<<ALT\n?([\s\S]*?)ALT>>>/, befund:/<<<BEFUND\n?([\s\S]*?)BEFUND>>>/};
const KI_TEXT_NEU_RE = /<<<NEU\n?([\s\S]*?)NEU>>>/g;
function kiTextParse(text){
  const body = String(text || ""), pick = re => { const m = re.exec(body); return m ? m[1].trim() : ""; };
  const varianten = [...body.matchAll(KI_TEXT_NEU_RE)].map(m => m[1].trim()).filter(Boolean).slice(0, KI_TEXT_VARIANTEN);
  return {alt:pick(KI_TEXT_RE.alt), neu:varianten[0] || "", varianten, befund:pick(KI_TEXT_RE.befund)};
}
const kiTextPlain = t => String(t || "").replace(/^---\n[\s\S]*?\n---\n?/, "").replace(/^\s*# .*\n+/, "").trim();
/* ---------- Aufträge an der Markierung bleiben an ihrer Stelle (#1872) ----------
   Ein eingereihter Auftrag gehört zum Abschnitt, nicht zum Gespräch: er wird im Browser gemerkt (je Repository,
   Buch und Abschnitt) und beim Öffnen des Abschnitts wieder gezeigt. Gemerkt werden Name, Art, Zeitpunkt und die
   Fundstelle, damit ein fertiger Vorschlag nach dem Neuladen noch eingesetzt werden kann. */
const KI_TEXT_STORE = "gw.kiText";
function kiTextStore(){
  try { return typeof store === "object" && store ? store : null; } catch (e) { return null; }
}
function kiTextStoreKey(sectionId){
  return [KI_TEXT_STORE, S.owner || "", S.repo || "", (S.book && S.book.branch) || "", String(sectionId || "")].join("|");
}
function kiTextJobsOf(sectionId){
  const st = kiTextStore(), list = [];
  if (st){ try { const raw = JSON.parse(st.get(kiTextStoreKey(sectionId)) || "[]"); if (Array.isArray(raw)) list.push(...raw); } catch (e) {} }
  return list.filter(j => j && typeof j.name === "string" && j.name);
}
function kiTextRemember(job){
  job = job || {}; const name = String(job.name || ""); if (!name) return null;
  const rec = {name, kind:String(job.kind || "research"), at:String(job.at || nowIso()),
    anchor:job.anchor && typeof job.anchor === "object" ? job.anchor : null};
  const list = kiTextJobsOf(job.section).filter(j => j.name !== name); list.unshift(rec);
  const st = kiTextStore(); if (st) st.set(kiTextStoreKey(job.section), JSON.stringify(list.slice(0, 20)));
  const mine = S.kiTextJobs = S.kiTextJobs || {}; mine[job.section] = mine[job.section] || [];
  if (mine[job.section].indexOf(name) < 0) mine[job.section].push(name);
  return rec;
}
function kiTextForget(sectionId, name){
  const list = kiTextJobsOf(sectionId).filter(j => j.name !== name), st = kiTextStore();
  if (st) st.set(kiTextStoreKey(sectionId), JSON.stringify(list));
  const mine = (S.kiTextJobs || {})[sectionId];
  if (Array.isArray(mine)) S.kiTextJobs[sectionId] = mine.filter(n => n !== name);
  return list;
}
async function kiTextQueue(kind, anchor, instruction, opts){
  const k = KI_TEXT_KINDS[kind]; if (!k) throw {message:"Unbekannter KI-Auftrag."};
  if (!S.book) throw {message:"Ein KI-Auftrag braucht ein geöffnetes Buch."};
  if (!S.sec) throw {message:"Bitte zuerst einen Abschnitt öffnen."};
  // Die Action braucht einen Anbieter mit Websuche; ohne ihn laufen alle Arten direkt über den gewählten Dienst (#1872).
  if (!(await webProvider())) throw {message:"Für einen Auftrag über GitHub ist ein KI-Anbieter mit Websuche nötig. Ohne Websuche laufen „Umformulieren“, „Beschreiben“, „Ausbauen“ und „Prüfen“ direkt über den gewählten Dienst."};
  const work = await prepareWork();
  // Der Auftrag startet die Action in der Fassung des Arbeits-Branchs (#462); ist sie älter, erst auf den Buchstand bringen.
  const wf = async ref => ((await listDir(".github/workflows", ref)).find(e => e.name === "research.yml") || {}).sha || "";
  const want = await wf(S.book.branch);
  if (!want) throw {message:"In diesem Buch fehlt die Action „Recherche“. Zuerst GhostWriter aktualisieren (Actions → GhostWriter aktualisieren)."};
  if ((await wf(work)) !== want){
    const pr = await openPR(S.book);
    if (pr){ await GW_PORTS.git.updatePRBranch(pr.number);
      for (let i = 0; i < 12 && (await wf(work)) !== want; i++) await new Promise(r => setTimeout(r, 1500)); }
    if ((await wf(work)) !== want) throw {message:"Das Änderungspaket ist älter als das letzte GhostWriter-Update. Bitte zuerst auf GitHub „Update branch“ wählen oder das Paket übernehmen."};
  }
  await loadBookData(work);
  const x = allSecs().find(v => v.s.id === S.sec.id); if (!x) throw {message:"Abschnitt nicht gefunden."};
  const dir = `${x.c.path}/research/${x.s.id}`, list = await listDir(dir, work);
  const name = "request-" + String(Math.max(0, ...list.map(e => (/^request-(\d+)\.yml$/.exec(e.name) || [])[1] || 0).map(Number)) + 1).padStart(3, "0");
  const data = {type:"research", section_id:x.s.id, requested_at:nowIso(), requested_by:"web-app", question:kiTextPrompt(kind, anchor, instruction, opts)};
  const r = await commit([{path:`${dir}/${name}.yml`, content:window.jsyaml.dump(data, {lineWidth:-1})}], `KI-Auftrag „${k.label}“ für Abschnitt ${x.s.id}`, {action:"research.queue"});
  kiTextRemember({name, section:x.s.id, kind, anchor, at:data.requested_at});
  return {name, section_id:x.s.id, pr:r.pr, local:r.local};
}
async function kiTextCheck(sectionId, name){
  const x = allSecs().find(v => v.s.id === sectionId); if (!x) return {status:"gone"};
  const work = workOf(S.book), dir = `${x.c.path}/research/${x.s.id}`;
  const runs = (await listDir(dir, work)).filter(e => /^run-\d+\.md$/.test(e.name)).sort((a, b) => b.name.localeCompare(a.name));
  for (const e of runs){
    try { const t = (await getFile(`${dir}/${e.name}`, work, true)).text, h = front(t);
      if (h.request === name){
        const p = kiTextParse(t); if (!p.alt && !p.neu && !p.befund) p.befund = kiTextPlain(t);
        return Object.assign({status:"done", name, run:e.name, head:h, cost:h.cost}, p);
      }
    } catch (err) {}
  }
  const jobs = await sectionJobs(x, work), job = jobs.find(j => j.name === name);
  return {status: job ? job.state : "gone", name};
}
/* Stand der Analysen aus dem Repository (#1389, Teil A): je Art der neueste Lauf, Zähler aus dem Laufprotokoll
   (Front Matter, billig) und – wenn die Vorschlagsdatei klein genug ist – die betroffenen Abschnitte aus ihren
   `where`-Angaben. Nach einem Neuladen ist das die einzige Quelle; nichts kommt aus dem Gespräch. */
const KI_RUN_JSON_MAX = 3 * 1024 * 1024;
async function kiRunFiles(kind, ref){
  try { return (await GW_PORTS.git.listDir(`analysis/${kind}`, ref)).filter(e => /^run-\d+\.(json|md)$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name)); }
  catch (e) { return []; }
}
async function kiRunSummary(kind, ref){
  const files = await kiRunFiles(kind, ref);
  if (!files.length) return null;
  const md = files.filter(f => /\.md$/.test(f.name)).pop(), js = files.filter(f => /\.json$/.test(f.name)).pop();
  const out = {kind, name:(md || js).name.replace(/\.(md|json)$/, ""), path:(md || js).path, at:"", scope:"", findings:null, sections:null, blocks:null, cost:null};
  if (md){
    try {
      const h = front((await getFile(md.path, ref, true)).text) || {};
      out.at = String(h.created_at || ""); out.scope = String(h.scope || "");
      out.findings = Number.isFinite(+h.suggestions) ? +h.suggestions : null;
      out.blocks = Number.isFinite(+h.blocks_analysed) ? +h.blocks_analysed : null;
      out.cost = h.cost == null ? null : h.cost;
    } catch (e) {}
  }
  if (js && (!js.size || js.size <= KI_RUN_JSON_MAX)){
    try {
      const data = JSON.parse((await getFile(js.path, ref, true)).text) || {}, items = Array.isArray(data.items) ? data.items : [];
      if (out.findings == null) out.findings = items.length;
      const where = new Set(), add = w => { const v = String(w == null ? "" : w).trim(); if (v) where.add(v); };
      for (const it of items){
        add(it.where);
        if (Array.isArray(it.where)) it.where.forEach(add);
        for (const w of it.sections || []) add(w);
      }
      out.sections = where.size;
    } catch (e) {}
  }
  return out;
}
async function kiRunSummaries(ref, kinds){
  const list = Array.isArray(kinds) ? kinds : [], out = [];
  for (const [kind, label] of list){ const r = await kiRunSummary(kind, ref); if (r) out.push(Object.assign({label}, r)); }
  return out;
}
/* Zähler aus der JSON-Meldung am Ende eines Laufs (#1389): Der letzte lesbare Block zählt. Er ist Anzeige, nicht
   Speicher – fehlt er oder ist er unlesbar, zählt die App aus dem Repository nach. */
function kiRunJsonBlock(text){
  const blocks = [...String(text || "").matchAll(/```json\s*([\s\S]*?)```/g)].map(m => m[1]);
  for (let i = blocks.length - 1; i >= 0; i--){
    try {
      const d = JSON.parse(blocks[i]);
      if (d && typeof d === "object" && !Array.isArray(d) && (d.findings != null || d.sections != null)) return d;
    } catch (e) {}
  }
  return null;
}
/* Ganze-Buch-Läufe (Q238, #1160): ein Analyse-Lauf über das ganze Buch, mit Fortschritt, Abbruch und Dauer/Kosten.
   Die KI läuft in der Action, nicht im Browser. Die App beobachtet nur den gestarteten Lauf; sie schreibt nichts
   und übernimmt nichts. Ein Abbruch beendet den Lauf, bevor Vorschläge übernommen werden. Für große Bücher bleibt
   die Warteschlange der robuste Weg. */
const WB = {active:false, pending:0, runId:null, started:0, until:0, timer:0, status:"", conclusion:"", msg:"", canceled:false,
            cancelRequested:false, inputs:null, kinds:"", progress:{done:0, total:0}, steps:[], cost:"", error:""};
function wbDuration(ms){
  const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h} h ${m} min` : m ? `${m} min ${r} s` : `${r} s`;
}
async function wbProgress(kinds){
  const units = Math.max(1, allSecs().length), list = String(kinds || "").split(",").filter(Boolean);
  let done = 0, total = 0;
  for (const kind of list){
    let files = [];
    try { files = await GW_PORTS.git.listDir(`analysis/cache/${kind}`, S.readRef); } catch (e) {}
    done += files.filter(e => /\.json$/.test(e.name)).length;
    total += units;
  }
  WB.progress = {done, total};
}
async function wbCost(started){
  try {
    const text = (await getFile("costs/project.yml", S.readRef, true)).text, data = window.jsyaml.load(text) || {};
    const sums = {};
    for (const e of data.entries || []){
      if (!e || !e.occurred_at || Date.parse(e.occurred_at) < started - 60000) continue;
      if (e.cost_amount == null) continue;
      const cur = e.currency || "EUR";
      sums[cur] = (sums[cur] || 0) + Number(e.cost_amount);
    }
    const parts = Object.entries(sums).map(([cur, n]) => `${n.toFixed(2).replace(".", ",")} ${cur}`);
    WB.cost = parts.length ? parts.join(" · ") : "keine Kosten erfasst";
  } catch (e) { WB.cost = "Kosten noch nicht abrufbar"; }
}
function wholeBookStarted(inputs){
  const data = typeof inputs === "string" ? {kind:inputs, scope:"book"} : Object.assign({scope:"book"}, inputs || {});
  WB.active = true; WB.pending = Date.now(); WB.started = Date.now(); WB.until = Date.now() + 60 * 60 * 1000;
  WB.runId = null; WB.status = "queued"; WB.conclusion = ""; WB.msg = "Der Lauf ist eingereiht."; WB.canceled = false;
  WB.cancelRequested = false; WB.inputs = data; WB.kinds = String(data.kind || ""); WB.progress = {done:0, total:0}; WB.steps = []; WB.cost = "";
  WB.error = ""; clearTimeout(WB.timer); wbWatch();
}
const wbVisible = () => typeof KI !== "undefined" && KI.open && KI.tab === "analysis";
async function wbWatch(){
  clearTimeout(WB.timer); WB.timer = 0;
  if (!WB.active || !wbVisible()) return;
  if (Date.now() > WB.until){
    WB.active = false;
    WB.msg = "Die Abfrage endet nach 60 Minuten. Der Lauf ist noch nicht fertig; seinen Stand siehst du unter „Ausgabe und Läufe“.";
    await kiView();
    return;
  }
  WB.timer = setTimeout(async () => {
    if (!WB.active || !wbVisible()) return;
    try {
      const runs = await GW_PORTS.git.listRuns("analyse.yml", {perPage:10, branch:S.book.branch});
      const run = runs.find(r => Date.parse(r.created) >= WB.pending - 15000) || (WB.runId && runs.find(r => r.id === WB.runId));
      if (run){
        WB.runId = run.id; WB.status = run.status; WB.conclusion = run.conclusion || "";
        if (WB.cancelRequested && run.status !== "completed"){
          try { await GW_PORTS.git.cancelRun(run.id); WB.msg = "Abbruch angefordert. Der Lauf endet, bevor etwas übernommen wird."; }
          catch (e) { WB.msg = "Abbruch konnte nicht angefordert werden: " + errText(e); }
          WB.cancelRequested = false;
        }
        try { WB.steps = await GW_PORTS.git.runJobs(run.id); } catch (e) {}
        await wbProgress(WB.kinds);
        if (run.status === "completed"){
          WB.active = false;
          if (run.conclusion === "cancelled") WB.msg = "Abgebrochen – der Lauf wurde beendet. Es wird nichts übernommen.";
          else if (run.conclusion === "success") WB.msg = "Fertig. Die Vorschläge stehen unter den letzten Ergebnissen; übernommen wird im Chat.";
          else WB.msg = "Der Lauf ist beendet (" + (run.conclusion || "ohne Ergebnis") + ").";
          await wbCost(WB.started);
        } else {
          WB.msg = WB.canceled ? "Wird abgebrochen …" : "Der Lauf läuft.";
        }
      } else {
        WB.msg = "Warte auf den Lauf …";
      }
    } catch (e) { WB.error = errText(e); WB.msg = "Fortschritt nicht lesbar: " + WB.error; }
    if (wbVisible()) await kiView();
    wbWatch();
  }, 6000);
}
async function wholeBookCancel(){
  if (!WB.active) return;
  if (WB.status === "completed"){
    WB.msg = "Der Lauf ist beendet; Abbrechen ist nicht mehr nötig.";
    if (wbVisible()) await kiView();
    return;
  }
  WB.canceled = true;
  if (WB.runId){
    try { await GW_PORTS.git.cancelRun(WB.runId); WB.msg = "Abbruch angefordert. Der Lauf endet, bevor etwas übernommen wird."; }
    catch (e) { WB.msg = "Abbruch konnte nicht angefordert werden: " + errText(e); }
  } else { WB.cancelRequested = true; WB.msg = "Abbruch angefordert; er wirkt, sobald der Lauf sichtbar ist."; }
  if (typeof KI !== "undefined" && KI.open) await kiView();
}
async function wholeBookRestart(){
  if (!WB.inputs) return;
  await GW_PORTS.git.dispatch("analyse.yml", S.book.branch, WB.inputs);
  wholeBookStarted(WB.inputs);
  if (typeof KI !== "undefined" && KI.open) await kiView();
}
async function saveRun(i){
  const m = S.chat[i], run = m.run, x0 = allSecs().find(v => v.s.id === run.section_id); if (!x0) return;
  const kiModell = kiWert((run && run.model) || (m && m.model) || "unbekannt");
  const RES_RE = /<<<RECHERCHE\n?([\s\S]*?)RECHERCHE>>>/, body = run.task === "research" ? (RES_RE.exec(m.content) || [])[1] : (PROPOSAL.exec(m.content) || [])[1];
  if (!body){ S.msg = {kind:"err", html:"Im Ergebnis fehlt der Teil zum Speichern. Bitte den Lauf wiederholen."}; return show("section", run.section_id); }
  busy(run.task === "research" ? "Recherche wird gespeichert …" : "Entwurf wird gespeichert …");
  try {
    const work = await prepareWork(); await loadBookData(work);
    const x = allSecs().find(v => v.s.id === run.section_id); if (!x) throw {message:"Abschnitt nicht gefunden."};
    const folder = run.task === "research" ? "research" : "writing", runs = await runFiles(x, folder), n = String(runs.max + 1).padStart(3, "0"), today = nowIso().slice(0, 10);
    const ci = chapters().indexOf(x.c), si = x.c.sections.indexOf(x.s), num = `${ci + 1}.${si + 1}`;
    const cur = (await getFile(x.s.path, work, true)).text, h = front(cur), files = {}, orig = {[x.s.path]:cur};
    let t = cur;
    if (run.task === "research"){
      files[`${x.c.path}/research/${x.s.id}/run-${n}.md`] = `---\nid: run-${n}\ntype: research\nsection_id: ${x.s.id}\nstatus: completed\ndate: ${today}\nprovider: chat\nmodel: ${kiModell}\n---\n\n# Recherchelauf ${n}\n\n> Erstellt mit GhostWriter für Claude, ohne Internetrecherche. Angaben und Quellen vor der Verwendung prüfen.\n\n${body.trim()}\n`;
      if (h.status === "planned") t = fmSet(t, "status", "research");
    } else {
      if ((h.approvals || {}).section) throw {message:"Der Abschnitt ist inzwischen abgeschlossen."};
      const old = msOf(cur), had = !EMPTY_MS.includes(old.trim()), newSt = ["writing", "revision"].includes(h.status) && had ? "revision" : "writing";
      t = setBlock(t, "Manuskript", body.trim()); t = fmSet(t, "status", newSt);
      const marks = {}; for (const mm of body.matchAll(MARKER_RE)) marks[mm[1]] = (marks[mm[1]] || 0) + 1;
      files[`${x.c.path}/writing/${x.s.id}/run-${n}.md`] = `---\nid: run-${n}\ntype: writing\nsection_id: ${x.s.id}\nstatus: completed\ndate: ${today}\nprovider: chat\nmodel: ${kiModell}\nmode: immediate\n---\n\n# Ghostwriting-Lauf ${n}\n\nProtokoll des Laufs. Der geschriebene Text steht im Manuskript der\nAbschnittsdatei, nicht hier (kein zweites Exemplar des Buchtexts).\n\n## Grundlage\n\n- Recherche: ${(await runFiles(x, "research")).map(r => r.name).join(", ") || "keine"}\n- Ziel und Kurzbeschreibung des Abschnitts\n- Schreibregeln und Buchprofil\n\n## Ergebnis\n\n- Wörter: ${words(body)}\n- Neue Marker: ${Object.entries(marks).map(([k, v]) => `${v}× ${k}`).join(", ") || "keine"}\n- Statuswechsel: ${h.status} → ${newSt}\n\n## Hinweise\n\n${m.content.replace(PROPOSAL, "").trim() || "–"}\n`;
    }
    files[x.s.path] = t;
    await renumber([x.c.id], files, work, orig);
    const r = await commit(changed(files, orig), run.task === "research" ? `Recherche für Abschnitt ${num}` : `Entwurf für Abschnitt ${num}`,
      run.task === "writing" ? {action:"run.start", ki:{model:kiModell, art:"inhalt"}} : {action:"run.start"});
    m.saved = true; S.msg = savedMsg(run.task === "research" ? "Recherche gespeichert." : "Entwurf gespeichert.", r);
  } catch (e) { S.msg = failMsg(e); }
  show("section", run.section_id);
}

/* Übernehmen (#1038, #1029): Ein Entwurf (Draft) lässt sich nicht übernehmen (GitHub antwortet 405); „Als fertig markieren“ geht nur über GraphQL. Ändert sich der Kopf zwischen
   Laden und Klick (409), lädt die App den neuen Stand und lässt ihn erneut bestätigen. Der bestätigte Kopf wird nie stillschweigend durch einen neueren ersetzt. */
/* Bemerkung und Schlagwörter zur Übernahme (#1030): optional, als ein Kommentar am Paket (Kennzeichen MERGE_NOTE_MARK), geschrieben vor dem Übernehmen.
   Aufbau (feste Vorlage, vom Chat lesbar): Kennzeichen, „**Schlagwörter:** a · b“, „**Bemerkung:**“ und die Bemerkung als Zitat (jede Zeile mit „> “). */
const MERGE_NOTE_MARK = "<!-- gw-merge-note -->", MERGE_NOTE_MAX = 2000;
const MERGE_TAGS = [["text", "Text geändert"], ["hinweise", "Hinweise eingefügt"], ["pruefen", "Bitte prüfen"], ["chat", "Im Chat weiterbearbeiten"]];
function mergeNoteBody(note){
  const text = String((note && note.text) || "").replace(/\r\n?/g, "\n").trim().slice(0, MERGE_NOTE_MAX), tags = MERGE_TAGS.filter(t => ((note && note.tags) || []).includes(t[0])).map(t => t[1]);
  if (!text && !tags.length) return "";
  return `${MERGE_NOTE_MARK}\n**Bemerkung zur Übernahme**\n\n` + (tags.length ? `**Schlagwörter:** ${tags.join(" · ")}\n\n` : "") + (text ? `**Bemerkung:**\n\n${text.split("\n").map(l => l ? "> " + l : ">").join("\n")}\n` : "");
}
function readMergeNote(){   // aktuelle Eingaben der Übernahme-Ansicht (S.mergeNote bleibt über Neuladen der Ansicht erhalten)
  const ta = typeof $ === "function" ? $("gwMergeNote") : null; if (!ta) return S.mergeNote || {text:"", tags:[]};
  const tags = []; document.querySelectorAll("[data-gw-tag]").forEach(c => { if (c.checked) tags.push(c.dataset.gwTag); });
  return S.mergeNote = {text:ta.value || "", tags};
}
const isDraftError = e => !!e && e.status === 405 && /draft/i.test(String(e.message || ""));
const isHeadChanged = e => !!e && e.status === 409 && /head branch was modified|try the merge again/i.test(String(e.message || ""));
const draftMsg = () => ({kind:"warn", html:`<b>Noch ein Entwurf.</b> Das Änderungspaket #${esc(S.pr.number)} ist auf GitHub als Entwurf angelegt und lässt sich so nicht übernehmen. Markiere es zuerst als fertig, dann kannst du es übernehmen.`});
async function reloadPR(){   // Paket und Buchstand frisch lesen; liefert die neuen Änderungen seit dem alten Kopf
  const old = S.pr, before = old && old.head, fresh = await openPR(S.book);
  if (fresh) await prCommits(fresh);
  S.pr = fresh; if (fresh) await loadBookData(workOf(S.book)); else await loadBookData(S.book.branch);
  const list = fresh ? (fresh.list || []) : [], i = before ? list.findIndex(c => c.sha === before) : -1;
  return {fresh, added:i >= 0 ? list.slice(i + 1) : []};
}
async function merge(data){
  if (!S.pr || Number(data.pull_request) !== S.pr.number) return;
  const note = readMergeNote();   // zuerst lesen: die Eingaben bleiben bei Entwurf, Fehler und Neuladen der Ansicht erhalten
  if (S.pr.draft){ S.msg = draftMsg(); return show("merge"); }
  const noteBody = GW_PORTS.git.saveMergeNote ? mergeNoteBody(note) : ""; let noted = false;
  busy("Wird übernommen …");
  try {
    const head = confirmedHead(data.expected_head_sha, S.pr.head);
    if (noteBody){   // zuerst die Bemerkung: scheitert sie, wird nichts übernommen; eine schon vorhandene eigene Bemerkung wird ersetzt, nicht verdoppelt
      try { await GW_PORTS.git.saveMergeNote(S.pr.number, noteBody, MERGE_NOTE_MARK); noted = true; }
      catch (e) { S.msg = {kind:"err", html:"<b>Nicht übernommen.</b> Die Bemerkung ließ sich nicht am Paket speichern: " + esc(errText(e)) + " Das Paket ist unverändert; deine Eingaben bleiben stehen."}; return show("merge"); }
    }
    await GW_PORTS.git.mergePR(S.pr.number, {expectedHeadSha:head});
    S.msg = {kind:"ok", html:`<b>Übernommen.</b> Änderungspaket #${S.pr.number} ist jetzt im Buch.${noted ? " Die Bemerkung steht als Kommentar am Paket." : ""}`};
    S.pr = null; S.mergeNote = null; await loadBookData(S.book.branch);
  } catch (e) {
    const kept = noted ? " Die Bemerkung steht schon am Paket; beim erneuten Übernehmen wird sie ersetzt, nicht doppelt angelegt." : "";
    if (isDraftError(e)){ S.pr.draft = true; S.msg = draftMsg(); S.msg.html += kept; return show("merge"); }
    if (isHeadChanged(e)){
      try {
        const {fresh, added} = await reloadPR();
        if (fresh){
          const what = added.length ? `${added.length} neue ${added.length === 1 ? "Änderung" : "Änderungen"}: ${added.slice(0, 3).map(c => "„" + esc(String(c.message || "").split("\n")[0]) + "“").join(", ")}${added.length > 3 ? " …" : ""}.` : "Der Stand des Pakets hat sich geändert.";
          S.msg = {kind:"warn", html:`<b>Neuer Stand geladen.</b> Auf dem Arbeits-Branch kam etwas dazu (${what}) Bitte prüfe das Paket und übernimm es erneut; bestätigt wird immer der aktuelle Stand.${kept}`};
          return show("merge");
        }
        S.msg = {kind:"info", html:"Das Änderungspaket ist nicht mehr offen; der Stand wurde neu geladen."};
      } catch (x) { S.msg = {kind:"err", html:"<b>Nicht übernommen.</b> Der Stand hat sich geändert und ließ sich nicht neu laden: " + esc(errText(x))}; }
    } else S.msg = {kind:"err", html:"<b>Nicht übernommen.</b> " + esc(errText(e)) + kept};
  }
  S.from = null; show("project");
}
/* „Als fertig markieren“ (GraphQL markPullRequestReadyForReview); geht der Zugang nicht, führt die Meldung zum Paket auf GitHub */
async function prReady(){
  if (!S.pr || !S.pr.draft) return;
  readMergeNote(); busy("Wird als fertig markiert …");
  try {
    if (!GW_PORTS.git.markReady || !S.pr.node_id) throw {message:"nicht unterstützt"};
    await GW_PORTS.git.markReady(S.pr.node_id);
    const {fresh} = await reloadPR();
    S.msg = fresh && !fresh.draft ? {kind:"ok", html:`<b>Als fertig markiert.</b> Das Änderungspaket #${esc(fresh.number)} lässt sich jetzt übernehmen.`} : {kind:"warn", html:"Das Paket ist noch ein Entwurf. Bitte auf GitHub prüfen."};
  } catch (e) {
    S.msg = {kind:"warn", html:`<b>Das ging mit diesem Zugang nicht.</b> Öffne das Änderungspaket auf GitHub${S.pr && S.pr.url ? ` (<a href="${esc(S.pr.url)}" target="_blank" rel="noopener">#${esc(S.pr.number)}</a>)` : ""} und wähle dort „Ready for review“. Danach hier neu laden.`};
  }
  show("merge");
}
