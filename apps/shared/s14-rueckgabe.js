/* Rückgabe vom Gegenlesen (#573, #209): lesende Ansicht der Ablage `checkouts/<kennung>/rueckgabe-<datum>/rueckgabe.yml`. Einchecken
   (Upload, Zuordnung, Vergleich) und das Übernehmen von Aufbau-Änderungen laufen im Chat mit GhostWriter (scripts/checkin.py): die App
   kann keine Dateien binär hochladen und keine Programmskripte ausführen. */
async function checkoutsData(){
  const f = await getFile("checkouts.yml", S.readRef, true).catch(() => null); if (!f) return [];
  try { return (window.jsyaml.load(f.text) || {}).checkouts || []; } catch (e) { return []; }
}
async function checkinCard(){
  const cos = await checkoutsData(), rows = [];
  for (const c of cos) for (const r of c.rueckgaben || []) rows.push(`<li><div><b>${esc(c.id)}</b> <span class="w">· ${esc(r.art)} vom ${esc(deDate(r.datum))} · ${r.befunde || 0} Befunde</span></div><button class="btn" data-act="checkin" data-f="${esc(r.ordner)}">Rückgabe ansehen</button></li>`);
  return rows.length ? `<div class="card" style="margin-top:16px"><b>Rückgaben vom Gegenlesen</b><p class="dim" style="margin:2px 0 4px">Eingecheckte Rückgaben ansehen. Einchecken und Übernehmen von Aufbau-Änderungen steht unter <button class="link" data-act="view.checkouts">Checkouts</button>.</p><ul style="margin:0;padding-left:18px">${rows.slice(-4).reverse().join("")}</ul></div>` : "";
}
async function checkinData(folder){
  if (!/^checkouts\/GW-[A-Z0-9]{4}\/rueckgabe-[\d-]+$/.test(folder)) throw {message:"Ungültige Angabe."};
  const report = window.jsyaml.load((await getFile(folder + "/rueckgabe.yml", S.readRef, true)).text) || {}, cos = await checkoutsData(), entry = cos.find(c => c.id === report.kennung) || {};
  const ended = (entry.status || "ausgecheckt") !== "ausgecheckt", numbers = new Map(chapters().flatMap((c, ci) => (c.sections || []).map((s, si) => [s.id, `${ci + 1}.${si + 1}`])));
  const kinds = {docx:"Word-Datei (DOCX)", pdf:"PDF", scan:"Scan oder Foto der Ausdrucke"};
  const aufbauText = a => { const n = numbers.get(a.abschnitt) || ""; return a.art === "neu" ? `neuer Abschnitt „${a.titel}“ in Kapitel ${a.kapitel || "?"}${a.hinter ? " nach " + (numbers.get(a.hinter) || "?") : " am Anfang"} (${a.absaetze} Absätze)` : a.art === "geloescht" ? `Abschnitt ${n} „${a.titel}“ fehlt in der Rückgabe (gelöscht?)` : a.art === "verschoben" ? `Abschnitt ${n} „${a.titel}“ verschoben: in Kapitel ${a.kapitel} ${a.hinter ? "nach " + (numbers.get(a.hinter) || "?") : "an den Anfang"}` : `Abschnitt ${n} umbenannt: „${a.alt}“ → „${a.neu}“`; };
  const aufbau = report.aufbau || [], notes = (report.nicht_uebernommen || []).map(x => "Nicht übernommen: " + x);
  ["vergleich", "zuordnung_abschnitte", "hinweis"].forEach(k => { if (report[k]) notes.push(String(report[k])); });
  let stats = `${report.befunde || 0} Befunde · ${report.kommentare || 0} Kommentare` + (aufbau.length ? ` · ${aufbau.length} Aufbau-Änderungen` : "");
  return Object.assign(base(), {RET_ID:report.kennung || "", RET_KIND_TEXT:(kinds[report.art] || report.art) + (report.programm && report.programm !== "unbekannt" ? " · " + report.programm : ""), RET_DATE_TEXT:deDate(report.datum), RET_STATS_TEXT:stats,
    RET_LATE_TEXT:report.spaet ? `Späte Rückgabe: Der Checkout ist ${report.checkout_status}; Zwischenänderungen erscheinen als Frage.` : "", RET_FOLDER:folder, RET_FINDINGS_FILE:"",   // Befunde durchsehen (hinweise.py collect) läuft im Chat
    RET_END_ARGS:ended ? "" : JSON.stringify({id:report.kennung}), RET_CAN_APPLY:ended ? "1" : "", RET_APPLY_HINT:ended || !aufbau.length ? "" : "Der Checkout läuft noch: erst beenden, dann lassen sich Aufbau-Änderungen übernehmen.",
    NOTES:notes.map(N_TEXT => ({N_TEXT})), PAGES:(report.seiten || []).map(p => ({P_TEXT:`Seite ${p.seite}: ` + (p.zuordnung === "qr" ? `Kapitel ${p.kapitel || "?"} (QR)` : "unbekannt")})),
    QUESTIONS:(report.offene_fragen || []).map(Q_TEXT => ({Q_TEXT})), AUFBAU:aufbau.map(a => ({A_ID:a.id, A_TEXT:aufbauText(a), A_STATE:a.status || "offen"}))});
}
/* Offene Einträge über ihre Quellen zählen (#1576): `befund` und `weitere_befunde` wie in `hinweise.finding_keys`,
   damit derselbe Befund aus zwei Läufen einmal zählt. Ohne Quelle zählt die Kennung. */
const reviewIsOpen = e => (e.entscheidung || "offen") === "offen";
const reviewKeys = e => { const k = [e.befund, ...(e.weitere_befunde || [])].filter(Boolean); return k.length ? k : [e.id]; };
/* Unzusammengeführte Durchsichten, neueste zuerst; zusammengeführte nur als Anzahl (`zusammengefuehrt_in`, #1576). */
async function reviewRuns(){
  let files = []; try { files = await reviewFiles(); } catch (e) { return {runs:[], merged:0}; }
  const out = {runs:[], merged:0};
  for (const f of files.slice().reverse()){
    try {
      const {data} = await reviewLoad("editorial/" + f);
      if (data.zusammengefuehrt_in){ out.merged++; continue; }
      const all = reviewEntries(data), done = all.filter(([, e]) => !reviewIsOpen(e)).length;
      out.runs.push({name:f, all, done, open:all.length - done});
    } catch (e) {}
  }
  return out;
}
/* Wie `combine` zählt (#1576): offene Einträge mit gemeinsamer Quelle sind ein Hinweis; ältere Läufe zuerst, neuere ordnen sich zu. */
function reviewDistinct(runs){
  const group = new Map(); let n = 0, entries = 0;
  for (const r of runs.slice().reverse()) for (const [, e] of r.all) if (reviewIsOpen(e)){
    entries++;
    const keys = reviewKeys(e), hit = keys.find(k => group.has(k));
    if (hit === undefined){ keys.forEach(k => group.set(k, n)); n++; } else keys.forEach(k => group.set(k, group.get(hit)));
  }
  return {distinct:n, entries};
}
async function reviewCard(top){   // top: ohne Außenabstand, wird oben in die Projektübersicht gesetzt (#966)
  const {runs, merged} = await reviewRuns();
  const open = runs.filter(r => r.open), {distinct, entries} = reviewDistinct(open);
  const rows = runs.slice(0, 3).map(r => `<li><div><b>${esc(r.name.replace(/^durchsicht-|\.yml$/g, ""))}</b> <span class="w">· ${r.done} von ${r.all.length} entschieden${r.open ? `, ${r.open} offen` : ""}</span></div><button class="btn" data-act="review" data-f="${esc("editorial/" + r.name)}">${r.open ? "Weitermachen" : "Ansehen"}</button></li>`);
  if (!rows.length) return "";
  const count = !distinct ? "" : distinct < entries ? `etwa ${distinct} verschiedene Hinweise offen (${entries} Einträge in ${open.length} Läufen, teils doppelt)` : `${distinct} Hinweise offen`;
  const mergedText = !merged ? "" : merged === 1 ? "eine ältere Durchsicht ist zusammengeführt und zählt nicht mit" : `${merged} ältere Durchsichten sind zusammengeführt und zählen nicht mit`;
  const meta = [count, mergedText].filter(Boolean).join(" · "), many = open.length > 1;
  return `<div class="card"${top ? ' id="gw-review-card"' : ' style="margin-top:16px"'}><b>Hinweisdurchsicht</b><p class="dim" style="margin:2px 0 4px">Änderungsvorschläge aus der Prüfung, Eintrag für Eintrag entscheiden. Jede Antwort wird sofort als kleiner Nachtrag gespeichert; ins Manuskript kommt nichts von selbst.</p>${meta ? `<p class="dim" style="margin:0 0 4px">${esc(meta)}</p>` : ""}${many ? `<p style="margin:0 0 6px"><button class="btn" data-act="reviewcombine">Durchsichten zusammenführen</button> <span class="dim">Gleiche Befunde nur einmal, Entscheidungen bleiben erhalten.</span></p>` : ""}<ul class="chk">${rows.join("")}</ul></div>`;
}
/* „Durchsichten zusammenführen“ (#1576): Die App führt keine Programmskripte aus (siehe Kopf dieser Datei). Der Knopf legt den
   Auftrag samt Befehl bereit; `hinweise.py combine` läuft in der KI-Sitzung. Danach steht hier eine Zeile, die älteren Dateien
   tragen `zusammengefuehrt_in` und zählen nicht mehr mit. Übernommen wird nichts. */
async function reviewCombine(){
  try {
    const {runs} = await reviewRuns(), names = runs.slice().reverse().map(r => r.name);
    if (names.length < 2) throw {message:"Zum Zusammenführen braucht es mindestens zwei Durchsichten."};
    const label = n => { const s = n.replace(/^durchsicht-|\.yml$/g, ""); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? deDate(s) : s; }, dates = names.map(label);
    const text = [`Führe die Hinweisdurchsichten ${dates.slice(0, -1).join(", ")} und ${dates[dates.length - 1]} zusammen: gleiche Befunde nur einmal, vorhandene Entscheidungen übernehmen (bei Widerspruch die neuere), erledigte oder durch Textänderung hinfällige Befunde als erledigt markieren, Ergebnis in die neueste Datei, die älteren als zusammengeführt kennzeichnen. Nichts ins Manuskript übernehmen.`,
      `Befehl: python scripts/hinweise.py combine . --files ${names.map(n => "editorial/" + n).join(" ")}`].join("\n");
    let copied = false; try { await navigator.clipboard.writeText(text); copied = true; } catch (e) {}
    if (copied) flash("ok", `<b>Auftrag kopiert.</b> Im Chat mit GhostWriter einfügen und abschicken; dort läuft <code>hinweise.py combine</code>. Danach steht hier eine Zeile, die älteren Durchsichten sind als zusammengeführt gekennzeichnet.`);
    else flash("warn", `<b>Kopieren nicht möglich.</b> Der Auftrag zum Einfügen: <div style="margin-top:4px">${esc(text)}</div>`);
  } catch (e) { flash("err", "<b>Nicht vorbereitet.</b> " + esc(errText(e))); }
}
/* Offene Pakete des Buchs außer dem eigenen Arbeits-Branch (#985, #968): Gesprächssicherungen, Claude-Threads, Sonstige, je mit Verfasser, Kopf-Branch und Link.
   GitHub filtert `head` nicht nach Präfix: alle Pakete mit `base=<Buch-Branch>` lesen und hier einteilen. Eigentümer und Schreibberechtigte sehen alle, Leser nur die Anzahl.
   Zusammenführen: nur Claude-Thread- und sonstige Pakete, nur wenn fehlerfrei (ohne Konflikte, Prüfungen grün); sonst Hinweis „auf KI warten“ ohne Knopf.
   Gesprächssicherungen werden im Chat mit „Session übernehmen“ übernommen; jede Zeile lässt sich aufklappen (Zusammenfassung, Dateiliste),
   verwerfen (schließen, nach Rückfrage, #1575) und im Chat besprechen. Ein Lesefehler (offline, Rate-Limit) blendet den Hinweis aus. */
const PR_GROUPS = [["chat", "Gesprächssicherung", "Gesprächssicherungen"], ["claude", "Paket aus einem Claude-Thread", "Pakete aus Claude-Threads"], ["other", "sonstiges Paket", "sonstige Pakete"]];
const prKind = g => (PR_GROUPS.find(x => x[0] === g) || [])[1] || "Paket";
/* Zusammenfassung im Akkordeon (#1575): Datum der letzten Änderung, Umfang und Beschreibung stehen in den Angaben des Pakets, die Dateiliste
   kommt beim Aufklappen über `prFiles` (nur Namen und Zeilen, kein Manuskripttext). */
function prSummaryLine(p){
  return [p.updated ? "Letzte Änderung: " + deDate(p.updated) : "", p.files ? plural(p.files, "Datei", "Dateien") : "", p.add || p.del ? `+${p.add} −${p.del}` : ""].filter(Boolean).join(" · ");
}
async function otherPRs(){
  if (!S.book || !GW_PORTS.git || !GW_PORTS.git.listPRs) return [];
  try {
    const l = (await openPRs(S.book)).filter(p => prGroup(p, S.book) !== "own");
    const st = GW_PORTS.git.prState ? await pool(l, 4, p => prGroup(p, S.book) === "chat" ? null : GW_PORTS.git.prState(p.number)) : [];
    return l.map((p, i) => ({number:p.number, url:p.html_url || p.url || "", title:String(p.title || ""), author:(p.user && p.user.login) || "", ref:(p.head && (p.head.label || p.head.ref)) || "", branch:(p.head && p.head.ref) || "", group:prGroup(p, S.book), head:(p.head && p.head.sha) || "", draft:!!p.draft, state:st[i] || null,
      body:String(p.body || ""), updated:String(p.updated_at || ""), files:Number(p.changed_files) || 0, add:Number(p.additions) || 0, del:Number(p.deletions) || 0,
      fork:!!(p.head && p.head.repo && p.base && p.base.repo && p.head.repo.full_name !== p.base.repo.full_name)}));
  } catch (e) { return []; }
}
const prMergeable = s => !!(s && s.mergeable === true && s.state === "clean");
async function chatBackupHint(){
  const l = await otherPRs(); if (!l.length) return "";
  const r = S.role, seeAll = !r || r.write;
  const blocks = PR_GROUPS.map(([g, one, many]) => {
    const items = l.filter(p => p.group === g); if (!items.length) return "";
    const head = `<b>${plural(items.length, one, many)} noch nicht übernommen</b>`;
    if (!seeAll) return `<div>${head}</div>`;
    const rows = items.slice(0, 20).map(p => {
      const nr = p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">#${esc(p.number)}</a>` : "#" + esc(p.number);
      const meta = [p.author, p.ref].filter(Boolean).map(esc).join(" · ");
      const sum = prSummaryLine(p), desc = p.body.replace(/\s+/g, " ").trim();
      const merge = g === "chat" ? "" : prMergeable(p.state) && GW_PORTS.git.mergePR ? `<button class="btn" data-act="prmerge" data-n="${esc(p.number)}" data-h="${esc(p.head)}">Übernehmen</button> ` : `<span class="dim">${p.draft ? "Entwurf: auf GitHub erst als fertig markieren" : p.state ? "auf KI warten" : "Stand unbekannt"}</span> `;
      const discard = GW_PORTS.git.closePR ? `<button class="btn" data-act="prdiscard" data-n="${esc(p.number)}" data-h="${esc(p.head)}" data-branch="${esc(p.branch)}" data-g="${esc(g)}" data-fork="${p.fork ? "1" : "0"}">Verwerfen</button> ` : "";
      const talk = `<button class="btn" data-act="prchat" data-n="${esc(p.number)}">Im Chat besprechen</button>`;
      const files = GW_PORTS.git.prFiles ? `<div class="dim" data-files="${esc(p.number)}">Dateien werden geladen …</div>` : (p.files ? `<div class="dim">${esc(plural(p.files, "geänderte Datei", "geänderte Dateien"))}</div>` : "");
      return `<li><details data-pr="${esc(p.number)}" style="margin:2px 0"><summary style="cursor:pointer">${nr}${p.title ? " " + esc(p.title) : ""}${meta ? ` <span class="w">· ${meta}</span>` : ""}</summary>`
        + `<div style="margin:4px 0 0 16px">${sum ? `<div class="dim">${esc(sum)}</div>` : ""}${desc ? `<div>${esc(desc.slice(0, 300))}${desc.length > 300 ? " …" : ""}</div>` : ""}${files}`
        + `<div style="margin-top:4px">${merge}${discard}${talk}</div></div></details></li>`;
    }).join("") + (items.length > 20 ? "<li>…</li>" : "");
    return `<div>${head}<ul>${rows}</ul>${g === "chat" ? `<div class="w">Übernommen wird im Chat mit „Session übernehmen“, nach deiner Bestätigung.</div>` : ""}</div>`;
  }).join("");
  return `<div class="note warn" id="gw-chatbak" role="status">${blocks}</div>`;
}
/* Dateiliste einer Sicherung nachladen, sobald das Akkordeon aufgeklappt wird (#1575): Namen und Zeilen, kein Inhalt. */
async function chatBackupFiles(d){
  const box = d && d.querySelector ? d.querySelector("[data-files]") : null;
  if (!box || box.dataset.done === "1" || !GW_PORTS.git.prFiles) return;
  box.dataset.done = "1"; box.textContent = "Dateien werden geladen …";
  try {
    const fs = await GW_PORTS.git.prFiles(Number(d.dataset.pr));
    if (!fs.length){ box.textContent = "Keine geänderten Dateien gemeldet."; return; }
    const add = fs.reduce((n, f) => n + f.additions, 0), del = fs.reduce((n, f) => n + f.deletions, 0);
    box.innerHTML = `${esc(plural(fs.length, "geänderte Datei", "geänderte Dateien"))} · +${add} −${del}<ul style="margin:2px 0 0;padding-left:18px">${fs.slice(0, 20).map(f => `<li>${esc(f.filename)} <span class="w">+${f.additions} −${f.deletions}</span></li>`).join("")}${fs.length > 20 ? `<li>… und ${fs.length - 20} weitere</li>` : ""}</ul>`;
  } catch (e) { box.dataset.done = ""; box.textContent = "Die Dateiliste ist gerade nicht lesbar."; }
}
/* „Verwerfen“ (#1575): schließt das Paket ohne Übernahme, nach Rückfrage. Den Branch nur löschen, wenn ihn kein anderes offenes Paket nutzt,
   und nur bei Gesprächssicherungen im eigenen Repository; sonst bleibt er bestehen. */
async function discardOther(t){
  if (t.dataset.sure !== "1"){ t.dataset.sure = "1"; t.textContent = "Wirklich verwerfen?"; return; }
  const n = Number(t.dataset.n); busy("Wird verworfen …");
  try {
    needWrite();
    if (!GW_PORTS.git.closePR) throw {message:"Verwerfen geht in dieser App nicht."};
    if (GW_PORTS.git.prState){ const s = await GW_PORTS.git.prState(n); if (s && s.head && t.dataset.h && s.head !== t.dataset.h) throw {message:"Das Paket wurde inzwischen geändert. Bitte die Seite neu laden und noch einmal prüfen."}; }
    await GW_PORTS.git.closePR(n);
    let gone = "";
    if (t.dataset.g === "chat" && t.dataset.fork !== "1" && t.dataset.branch && GW_PORTS.git.deleteBranch){
      try {
        const others = (await GW_PORTS.git.listPRs({head:t.dataset.branch, base:S.book.branch, perPage:100})).filter(p => Number(p.number) !== n);
        if (others.length) gone = " Der Branch bleibt bestehen: ein anderes Paket nutzt ihn noch.";
        else { await GW_PORTS.git.deleteBranch(t.dataset.branch); gone = " Der Branch wurde gelöscht."; }
      } catch (e) { gone = " Der Branch bleibt bestehen."; }
    }
    S.msg = {kind:"ok", html:`<b>Verworfen.</b> Paket #${esc(n)} ist geschlossen; übernommen wird nichts.${esc(gone)}`};
    return openBook(S.book.branch);
  } catch (e) { S.msg = {kind:"err", html:"<b>Nicht verworfen.</b> " + esc(errText(e))}; show("project"); }
}
/* „Im Chat besprechen“ (#1575): bereitet die Frage samt Zusammenfassung vor und legt sie in die Zwischenablage; die App hat keine eigene
   Chat-Seitenleiste (GW_PORTS.noChat), die Buch-Konversation kommt mit #1580. Übernommen wird dabei nichts. */
async function chatAboutOther(t){
  const n = Number(t.dataset.n);
  try {
    const p = (await otherPRs()).find(x => x.number === n); if (!p) throw {message:"Das Paket ist nicht mehr offen."};
    let fs = []; try { if (GW_PORTS.git.prFiles) fs = await GW_PORTS.git.prFiles(n); } catch (e) {}
    const es = p.group === "chat" ? ["diese Sicherung", "sie"] : ["dieses Paket", "es"];
    const text = [`${prKind(p.group)} #${n}${p.title ? ` „${p.title}“` : ""}${p.author ? " von " + p.author : ""}${p.ref ? ", Branch " + p.ref : ""}.`,
      prSummaryLine(p) + ".",
      fs.length ? `Dateien (${fs.length}): ${fs.slice(0, 20).map(f => f.filename).join(", ")}${fs.length > 20 ? ", …" : ""}.` : "",
      p.body ? `Beschreibung: ${p.body.replace(/\s+/g, " ").trim().slice(0, 500)}` : "",
      `Was ändert ${es[0]}, und soll ich ${es[1]} übernehmen?`].filter(Boolean).join("\n");
    let copied = false;
    try { await navigator.clipboard.writeText(text); copied = true; } catch (e) {}
    if (copied) flash("ok", `<b>Frage kopiert.</b> Im Chat mit GhostWriter einfügen und abschicken. Es wird nichts übernommen.`);
    else flash("warn", `<b>Kopieren nicht möglich.</b> Die Frage zum Paket #${esc(n)}: <div style="margin-top:4px">${esc(text)}</div>`);
  } catch (e) { flash("err", "<b>Keine Frage vorbereitet.</b> " + esc(errText(e))); }
}
async function mergeOther(t){
  if (t.dataset.sure !== "1"){ t.dataset.sure = "1"; t.textContent = "Wirklich übernehmen?"; return; }
  const n = Number(t.dataset.n); busy("Wird übernommen …");
  try {
    needWrite();
    const s = await GW_PORTS.git.prState(n);   // frisch prüfen: nur fehlerfreie Pakete
    if (!prMergeable(s)) throw {message:"Das Paket #" + n + " ist nicht mehr fehlerfrei (Konflikt oder Prüfung offen). Auf KI warten."};
    await GW_PORTS.git.mergePR(n, {expectedHeadSha:s.head});
    S.msg = {kind:"ok", html:`<b>Übernommen.</b> Paket #${esc(n)} ist jetzt im Buch.`};
    return openBook(S.book.branch);
  } catch (e) { S.msg = {kind:"err", html:"<b>Nicht übernommen.</b> " + esc(errText(e))}; show("project"); }
}
/* Karte „Hinweisdurchsicht“ direkt unter den Hinweis auf offene Änderungen setzen, sonst unter den Projektkopf (#966); ohne Karte bleibt nichts zurück. */
function placeReviewCard(html){
  const gw = $("gw"); if (!html || !gw) return;
  const pend = gw.querySelector(".ti-git-pull-request"), head = gw.querySelector(".ti-coins");
  let anchor = pend && pend.parentElement;
  if (!anchor && head){ anchor = head.parentElement; for (let i = 0; i < 2 && anchor && anchor.parentElement && anchor.parentElement !== gw; i++) anchor = anchor.parentElement; }
  if (anchor && anchor.parentElement) anchor.insertAdjacentHTML("afterend", html);
  else gw.insertAdjacentHTML("afterbegin", html);
}
/* Schlüssel samt Folgezeilen aus dem Block eines Eintrags entfernen; der Rest der Datei bleibt Zeichen für Zeichen (#967). */
function entryDrop(text, id, keys){
  const L = text.split("\n"), i = L.findIndex(l => l === "- id: " + id); if (i < 0) throw {message:`Eintrag ${id} nicht gefunden.`};
  let j = i + 1; while (j < L.length && (L[j].startsWith("  ") || L[j] === "")) j++;
  const blk = [L[i]]; let skip = false;
  for (const l of L.slice(i + 1, j)){
    if (l === ""){ blk.push(l); continue; }
    const m = /^  ([\w-]+):/.exec(l); if (m) skip = keys.includes(m[1]);
    if (!skip) blk.push(l);
  }
  return [...L.slice(0, i), ...blk, ...L.slice(j)].join("\n");
}
/* Antwort zurücknehmen: `entscheidung` wieder `offen`, `variante` und die eigene Fassung aus der Antwort weg (bei ja/nein bleibt der Vorschlag), sonst nichts (#967). */
function reviewReopenText(text, id, e){
  let out = entryPatch(text, id, {entscheidung:"offen"}); const drop = ["variante", "ersatz_bestaetigt"];
  if (e.variante || e.entscheidung === "geändert"){ if (e.neu_befund){ out = entryPatch(out, id, {neu:e.neu_befund}); drop.push("neu_befund"); } else drop.push("neu"); }
  out = entryDrop(out, id, drop);
  const a = window.jsyaml.load(text), b = window.jsyaml.load(out), ea = reviewEntries(a), eb = reviewEntries(b), t = eb.find(([, x]) => x.id === id);
  const same = ea.length === eb.length && ea.every(([g, x], k) => eb[k][0] === g && (x.id === id ? true : JSON.stringify(x) === JSON.stringify(eb[k][1])));
  if (!same || !t || (t[1].entscheidung || "offen") !== "offen" || t[1].variante || JSON.stringify(Object.assign({}, a, {ohne_autor:0, autorenentscheidung:0})) !== JSON.stringify(Object.assign({}, b, {ohne_autor:0, autorenentscheidung:0}))) throw {message:"Die Durchsichtsdatei ließ sich nicht sicher ändern; bitte im Chat mit GhostWriter entscheiden."};
  return out;
}
async function reviewReopen(file, id){
  const {text, data} = await reviewLoad(file), e = (reviewEntries(data).find(([, x]) => x.id === id) || [])[1];
  if (data.gesperrt) throw {message:`Die Durchsicht ist gesperrt (${data.gesperrt}); Antworten lassen sich nicht ändern.`};
  if (!e) throw {message:`Eintrag ${id} nicht gefunden.`};
  if (e.umgesetzt) throw {message:`${id} ist schon ins Manuskript umgesetzt; Zurücknehmen ist nicht mehr möglich.`};
  if ((e.entscheidung || "offen") === "offen") throw {message:`${id} ist schon offen.`};
  const out = reviewReopenText(text, id, e);
  const r = await commit([{path:file, content:out}], `Hinweisdurchsicht: ${id} zurückgenommen`, {action:"notes_review.decide"});
  setReview(file, out);
  S.msg = {kind:r.pr || r.nothing ? "ok" : "warn", html:`<b>${esc(id)}: Antwort zurückgenommen</b> – gespeichert. Der Eintrag ist wieder offen und lässt sich neu beantworten.`};
  return show("review", file);
}
/* Übersicht der beantworteten Einträge unter der Durchsicht, aus der sich eine Antwort zurücknehmen lässt (#967). */
function answeredCard(file){
  const ri = S.reviewInfo || {}, list = ri.file === file ? (ri.answered || []) : []; if (!list.length) return "";
  const rows = list.map(a => `<li><div><b>${esc(a.id)}</b> <span class="w">· ${esc(a.where)} · ${esc(a.state)}</span></div>${a.umgesetzt ? `<span class="dim">schon ins Manuskript umgesetzt, Zurücknehmen nicht mehr möglich</span>` : ri.locked ? `<span class="dim">Durchsicht gesperrt</span>` : `<button class="btn" data-act="reopen" data-f="${esc(file)}" data-e="${esc(a.id)}">Antwort zurücknehmen</button>`}</li>`).join("");
  return `<details class="card" style="margin-top:16px"><summary><b>Beantwortete Einträge (${list.length})</b></summary><p class="dim" style="margin:6px 0 4px">Eine Antwort lässt sich zurücknehmen, solange der Eintrag nicht ins Manuskript umgesetzt ist. Danach ist er wieder offen.</p><ul class="chk">${rows}</ul></details>`;
}
function entryPatch(text, id, pairs){
  // nur die Zeilen dieses Eintrags (`- id: <id>`) ändern, der Rest der Datei bleibt Zeichen für Zeichen
  const L = text.split("\n"), i = L.findIndex(l => l === "- id: " + id); if (i < 0) throw {message:`Eintrag ${id} nicht gefunden.`};
  let j = i + 1; while (j < L.length && (L[j].startsWith("  ") || L[j] === "")) j++;
  const blk = L.slice(i, j), setKey = (key, val) => {
    const dumped = window.jsyaml.dump({[key]:val}, {lineWidth:100}).replace(/\n$/, "").split("\n").map(l => "  " + l);
    const k = blk.findIndex(l => l.startsWith("  " + key + ":"));
    if (k >= 0){ let e = k + 1; while (e < blk.length && /^    /.test(blk[e])) e++; blk.splice(k, e - k, ...dumped); } else { let end = blk.length; while (end > 1 && blk[end - 1] === "") end--; blk.splice(end, 0, ...dumped); }
  };
  Object.entries(pairs).forEach(([k, v]) => setKey(k, v));
  return [...L.slice(0, i), ...blk, ...L.slice(j)].join("\n");
}
function reviewSet(text, id, decision, neu, variant){
  const pairs = {entscheidung:decision}; if (neu != null) pairs.neu = neu; if (variant) pairs.variante = variant;
  const out = entryPatch(text, id, pairs);
  const a = window.jsyaml.load(text), b = window.jsyaml.load(out), ea = reviewEntries(a), eb = reviewEntries(b);
  const same = ea.length === eb.length && ea.every(([g, e], k) => eb[k][0] === g && (e.id === id ? true : JSON.stringify(e) === JSON.stringify(eb[k][1])));
  const t = eb.find(([, e]) => e.id === id);
  if (!same || !t || t[1].entscheidung !== decision || (neu != null && t[1].neu !== neu)) throw {message:"Die Durchsichtsdatei ließ sich nicht sicher ändern; bitte im Chat mit GhostWriter entscheiden."};
  return out;
}
function flash(kind, html){
  S.msg = {kind, html}; const old = document.querySelector("#app .note"), box = msgBox();
  if (old) old.outerHTML = box; else if ($("gw")) $("gw").insertAdjacentHTML("beforebegin", box);
}
async function reviewAsk(d){
  // „Frage stellen“ (#609, #630): entscheidet nichts; der Dienst antwortet mit dem Eintrag als Zusammenhang, die Karte bleibt offen
  try {
    const file = String(d.file || ""); if (!/^editorial\/durchsicht-[^/]+\.yml$/.test(file)) throw {message:"Ungültige Angabe."};
    const question = String(d.question || "").trim(); if (!question) throw {message:"Bitte eine Frage eingeben."};
    if (typeof gwSofortAuffrischen === "function") gwSofortAuffrischen();   // #1870: Rückfrage über jeden eingeschalteten Dienst, nicht nur über Claude
    if (!S.sample) throw (typeof gwSofortFehler === "function" ? gwSofortFehler() : {message:"Claude ist in dieser App nicht verfügbar. Stelle die Frage im Chat mit GhostWriter."});
    const {data} = await reviewLoad(file), e = (reviewEntries(data).find(([, x]) => x.id === d.entry) || [])[1];
    if (!e) throw {message:`Eintrag ${d.entry} nicht gefunden.`};
    flash("info", `<span class="spin"></span> Der Dienst antwortet …`);
    const ctx = [`Hinweis ${e.id} (${e.abschnitt || ""}, ${e.art || ""}): ${e.grund || ""}`, e.alt ? `Alter Wortlaut: ${e.alt}` : "", e.neu ? `Vorschlag: ${e.neu}` : "", (e.varianten || []).length ? "Varianten: " + e.varianten.map((v, i) => `${i + 1}) ${v}`).join(" · ") : "", e.kontext ? `Umfeld: ${e.kontext}` : "", e.frage ? `Frage an den Autor: ${e.frage}` : ""].filter(Boolean).join("\n");
    const r = await S.sample([{role:"user", content:`Du hilfst einem Autor bei einem Prüfhinweis zu seinem Buch. Antworte auf Deutsch, knapp, in Alltagssprache, ohne Datei- oder Werkzeugnamen. Entscheide nichts und behaupte nicht, etwas gespeichert zu haben.\n\n${ctx}\n\nFRAGE DES AUTORS:\n${question}`}], {cache:false});
    flash("ok", `<b>Antwort zu ${esc(d.entry)}:</b><div style="margin-top:6px">${md(r.text || "")}</div><div class="dim" style="margin-top:6px">Es wurde nichts entschieden und nichts gespeichert.</div>`);
  } catch (e) { flash("err", "<b>Keine Antwort.</b> " + esc(errText(e)) + (e && e.einstellungen === "ki" && typeof gwSofortSetupHtml === "function" ? " " + gwSofortSetupHtml() : "")); }
}
async function reviewDecide(d){
  // nacheinander abarbeiten, damit schnelle Klicks sich nicht überschreiben
  S.reviewChain = (S.reviewChain || Promise.resolve()).then(async () => {
    try {
      const file = String(d.file || ""), decision = d.decision;
      if (!/^editorial\/durchsicht-[^/]+\.yml$/.test(file) || !(decision === "offen" || REVIEW_DECISIONS.includes(decision))) throw {message:"Ungültige Angabe."};
      if (decision === "offen"){ const work0 = await prepareWork(); S.readRef = work0; return await reviewReopen(file, String(d.entry || "")); }   // #967: Antwort zurücknehmen
      if (decision === "geändert" && d.variant == null && !String(d.new || "").trim()) throw {message:"Bei „geändert“ gehört die eigene Fassung dazu."};
      const work = await prepareWork(); S.readRef = work;
      const {text, data} = await reviewLoad(file), e = (reviewEntries(data).find(([, x]) => x.id === d.entry) || [])[1];
      if (String(d.entry).startsWith(R_PREFIX)) return reviewGroup(file, text, data, String(d.entry).slice(R_PREFIX.length), decision);
      if (!e) throw {message:`Eintrag ${d.entry} nicht gefunden.`};
      if (e.umgesetzt) throw {message:`${d.entry} ist schon umgesetzt.`};
      let variant = 0, wording = decision === "geändert" ? String(d.new || "").trim() : (typeof d.new === "string" ? d.new : null);
      if (d.variant != null){   // #473: Variante N wählen = „geändert“ mit dem Wortlaut der Variante (wie hinweise.decide --variant)
        variant = Number(d.variant); const opts = e.varianten || [];
        if (!(variant >= 1 && variant <= opts.length)) throw {message:`${d.entry} hat ${opts.length} Varianten; Variante ${d.variant} gibt es nicht.`};
        wording = String(opts[variant - 1]);
      }
      if (decision === "geändert" && !variant){ const why = notReplacement(Object.assign({}, e, {neu:wording, ersatz_bestaetigt:false, streichen:false}));
        if (why) throw {message:`${why}. Die Antwort auf die Frage ist kein neuer Wortlaut; bitte den neuen Satz selbst eintragen oder im Chat mit GhostWriter entscheiden (#675).`}; }
      const out = reviewSet(text, d.entry, decision, wording, variant);
      const r = await commit([{path:file, content:out}], `Hinweisdurchsicht: ${d.entry} ${decision}`, {action:"notes_review.decide"});
      setReview(file, out);
      const all = reviewEntries(window.jsyaml.load(out)), open = all.filter(([, x]) => (x.entscheidung || "offen") === "offen").length;
      const msg = `<b>${esc(d.entry)}: ${esc(decision)}</b> – gespeichert. ${open ? `Noch ${open} offen.` : "Alle Einträge entschieden. Umsetzen prüfen zeigt, was ins Manuskript kommen kann."}`;
      if (open + 1 >= R_STAGE_MIN && !S.reviewAll){ S.msg = {kind:r.pr || r.nothing ? "ok" : "warn", html:msg}; return show("review", file); }   // Stufen: nächste Karte/Stufe zeigen
      flash(r.pr || r.nothing ? "ok" : "warn", msg);
    } catch (e) { flash("err", "<b>Nicht gespeichert.</b> " + esc(errText(e))); }
  });
  return S.reviewChain;
}
// #675 (wie hinweise.not_replacement): Antwort, Anweisung, Liste oder Frage in `neu` ist kein Ersatztext für `alt`
const R_INSTR = /(→|->|=>)|\b(?:entsprechend|bitte|überall|jeweils)\b[\s\S]*\b(?:ändern|anpassen|angleichen|ergänzen|umschreiben|streichen|einfügen|ersetzen|korrigieren)\b/i,
  R_LIST = /^\s*(?:[-*•]\s|\d+[.)]\s|\d{3,4}\s*[:–-])/, R_Q = /\?[\s"„“»«'’)\]]*$/;
function notReplacement(e){
  const neu = String(e.neu || ""), alt = String(e.alt || ""), words = t => t.split(/\s+/).filter(Boolean).length;
  if (!neu || e.streichen || e.ersatz_bestaetigt) return "";
  if (e.antwort && neu.trim() === String(e.antwort).trim()) return "„neu“ ist die Antwort auf die Frage";
  if (R_Q.test(neu) && !R_Q.test(alt)) return "„neu“ ist eine Frage";
  if (R_INSTR.test(neu) && !R_INSTR.test(alt)) return "„neu“ sieht nach einer Anweisung aus";
  const lines = neu.split("\n").filter(l => l.trim()), altLines = alt.split("\n").filter(l => l.trim()).length;
  if (lines.length > Math.max(1, altLines) && lines.some(l => R_LIST.test(l))) return "„neu“ ist eine Liste bzw. Zeitleiste";
  if (words(alt) >= 6 && words(neu) <= 2 && neu.length * 4 < alt.length) return "„neu“ ist viel kürzer als „alt“ (eher eine Antwort als ein Ersatz)";
  return "";
}
const rProposal = e => !!(e.alt && e.neu && e.neu !== e.alt && e.section_id !== "book" && rSev(e) !== "blockierend" && !(e.varianten || []).length && !notReplacement(e));
async function reviewGroup(file, text, data, key, decision, gering){
  // Gruppenentscheidung wie hinweise.decide_group / decide_gering: ja = Einträge mit Vorschlag annehmen, nein = alle lassen; ein Commit
  if (!["ja", "nein"].includes(decision)) throw {message:"Für eine Gruppe gilt nur ja (wie vorgeschlagen) oder nein (alle lassen)."};
  const all = reviewEntries(data).map(x => x[1]), keys = await rGroupKeys(all);
  const hits = all.filter(e => rOpen(e) && (gering ? rSev(e) === "gering" : keys.get(e) === key && !["blockierend", "gering"].includes(rSev(e))));
  const todo = hits.filter(e => gering || decision === "nein" || rProposal(e)), skipped = hits.length - todo.length;
  if (!hits.length) throw {message:`${gering ? "Geringes" : "Gruppe " + key} nicht gefunden oder schon entschieden.`};
  if (!todo.length) throw {message:"Kein Eintrag der Gruppe hat einen eindeutigen Vorschlag; bitte einzeln ansehen."};
  let out = text; for (const e of todo) out = entryPatch(out, e.id, {entscheidung:gering ? "nein" : decision});
  const back = reviewEntries(window.jsyaml.load(out)), ids = new Set(todo.map(e => e.id));
  if (back.length !== all.length || back.some(([, e]) => ids.has(e.id) ? e.entscheidung !== (gering ? "nein" : decision) : false)) throw {message:"Die Durchsichtsdatei ließ sich nicht sicher ändern; bitte im Chat mit GhostWriter entscheiden."};
  const r = await commit([{path:file, content:out}], `Hinweisdurchsicht: ${gering ? "Geringes gelassen" : "Gruppe " + key + " " + decision} (${todo.length})`, {action:"notes_review.decide"});
  setReview(file, out);
  S.msg = {kind:r.pr || r.nothing ? "ok" : "warn", html:`<b>${gering ? "Geringes" : "Gruppe"}: ${todo.length} Einträge ${decision === "ja" && !gering ? "angenommen" : "gelassen"}</b>${skipped ? `, ${skipped} ohne eindeutigen Vorschlag übersprungen` : ""}.`};
  return show("review", file);
}
const W_LEAD = /^(?:\s|…|\.\.\.)+/, W_TRAIL = /(?:\s|…|\.\.\.)+$/;
function wording(text, alt, neu){
  // (alt, neu), wie sie im Text zu ersetzen sind, oder null (wie hinweise.wording, #522): erst unverändert, sonst ohne
  // einfassende Auslassungspunkte und Leerzeichen aus dem Befund; bei neu fallen nur dieselben Ränder weg
  if (text.split(alt).length - 1 === 1) return [alt, neu];
  const lead = W_LEAD.exec(alt), trail = W_TRAIL.exec(alt), a = alt.slice(lead ? lead[0].length : 0, trail ? trail.index : alt.length);
  if (!a || text.split(a).length - 1 !== 1) return null;
  let n = neu; if (lead) n = n.replace(W_LEAD, ""); if (trail) n = n.replace(W_TRAIL, "");
  return [a, n];
}
function wordingNotFound(e, ms, secs){
  // Grund, warum der Wortlaut im genannten Abschnitt nicht eindeutig steht: mehrfach, woanders oder gar nicht (#522)
  const hits = ms.split(e.alt).length - 1;
  if (hits > 1) return ["⛔", `alter Wortlaut kommt ${hits}-mal in ${e.abschnitt} vor: die Stelle von Hand wählen`];
  const places = secs.filter(v => v.s.id !== e.section_id).filter(v => { const f = cached(v.s.path); return f && typeof f.text === "string" && wording(msOf(f.text), e.alt, e.neu) !== null; }).map(v => `${chapters().indexOf(v.c) + 1}.${v.c.sections.indexOf(v.s) + 1}`);
  if (places.length === 1) return ["⚠️", `Wortlaut steht in ${places[0]} statt ${e.abschnitt}: Abschnitt im Befund prüfen, von Hand umsetzen`];
  if (places.length) return ["⚠️", `Wortlaut steht in mehreren anderen Abschnitten (${places.join(", ")}): von Hand umsetzen`];
  return ["⛔", "Wortlaut nicht gefunden: Text oder Befund prüfen"];
}
function reviewPlanItems(data, secs){
  // wie hinweise.plan: [{mark, why, e, x}] für alle entschiedenen, noch nicht umgesetzten Einträge
  const out = [];
  for (const [, e] of reviewEntries(data)){
    if (e.umgesetzt || !["ja", "geändert"].includes(e.entscheidung)) continue;
    const x = secs.find(v => v.s.id === e.section_id), f = x && cached(x.s.path), readable = f && typeof f.text === "string", ms = readable ? msOf(f.text) : "";
    let mark, why;
    if (e.section_id === "book"){ mark = "⚠️"; why = "buchweit: von Hand in den betroffenen Abschnitten umsetzen"; }
    else if (!x){ mark = "⛔"; why = "Abschnitt gibt es nicht mehr"; }
    else if (!readable){ mark = "⛔"; why = "Abschnitt nicht lesbar: später erneut prüfen"; }
    else if (!e.alt || !e.neu){ mark = "⚠️"; why = e.antwort ? "Antwort des Autors ohne neuen Wortlaut: von Hand umsetzen" : "ohne alten Wortlaut oder Vorschlag: von Hand umsetzen"; }
    else if (x.c.status === "approved"){ mark = "⛔"; why = `Kapitel ${String(e.abschnitt).split(".")[0]} ist abgeschlossen: erst wieder öffnen`; }
    else if (front(f.text).status === "approved"){ mark = "⛔"; why = `Abschnitt ${e.abschnitt} ist abgeschlossen: erst wieder öffnen`; }
    else if (wording(ms, e.alt, e.neu) === null){ [mark, why] = wordingNotFound(e, ms, secs); }
    else if (notReplacement(e)){ mark = "⚠️"; why = `${notReplacement(e)}: von Hand umsetzen oder den neuen Wortlaut eintragen`; }   // #675
    else { mark = "✅"; why = "umsetzbar"; }
    out.push({mark, why, e, x});
  }
  return out;
}
const planLines = items => items.map(({mark, why, e}) => `<div>${mark} <code>${esc(e.id)}</code> · ${esc(e.abschnitt)} · ${esc(why)}</div>`).join("");
async function reviewPlan(d){
  try {
    busy("Wird geprüft …");
    const file = String(d.file || ""), {data} = await reviewLoad(file), secs = allSecs();
    await loadSecFiles(secs, "Wird geprüft");
    const items = reviewPlanItems(data, secs), ok = data.gesperrt ? 0 : items.filter(i => i.mark === "✅").length;
    S.msg = {kind:"info", html:`<b>Umsetzen prüfen</b> (ändert noch nichts)${data.gesperrt ? `<div>⛔ Durchsicht gesperrt: ${esc(data.gesperrt)} – es wird nichts umgesetzt.</div>` : ""}${items.length ? planLines(items) : "<div>Keine entschiedenen Einträge zum Umsetzen.</div>"}${ok ? `<div style="margin-top:8px"><button class="btn pri" data-act="reviewapply" data-f="${esc(file)}">${ok === 1 ? "Den umsetzbaren Eintrag" : `Die ${ok} umsetzbaren Einträge`} ins Manuskript umsetzen</button></div><div class="dim" style="margin-top:6px">Nur ✅-Einträge werden umgesetzt, in einem Commit auf dem Arbeits-Branch (Manuskripte, Durchsicht, Befundstatus). Ins Buch kommt es erst über „Änderungen übernehmen“.</div>` : ""}`};
  } catch (e) { S.msg = failMsg(e); }
  show("review", d.file);
}
const SENTENCE = /[^.!?…\n]+(?:[.!?…]+[»«“”"')\]]*|\n|$)/g;
function contextOf(text, neu){
  // betroffener Satz mit bis zu zwei Sätzen davor und danach (wie hinweise.context)
  const start = text.indexOf(neu); if (start < 0 || text.indexOf(neu, start + 1) >= 0) return neu;
  const end = start + neu.length, spans = [...text.matchAll(SENTENCE)].filter(m => m[0].trim()).map(m => [m.index, m.index + m[0].length]);
  let first = spans.findIndex(([, b]) => b > start); if (first < 0) first = 0;
  let last = spans.findIndex(([, b]) => b >= end); if (last < 0) last = spans.length - 1;
  return text.slice(spans[Math.max(0, first - 2)][0], spans[Math.min(spans.length - 1, last + 2)][1]).replace(/\s+/g, " ").trim();
}
async function reviewApply(d){
  busy("Wird umgesetzt …");
  try {
    const file = String(d.file || ""); if (!/^editorial\/durchsicht-[^/]+\.yml$/.test(file)) throw {message:"Ungültige Angabe."};
    const work = await prepareWork(); await loadBookData(work); S.readRef = work;
    const {text:dtext, data} = await reviewLoad(file), secs = allSecs();
    if (data.gesperrt) throw {message:`Durchsicht gesperrt: ${data.gesperrt}. Nichts umgesetzt.`};   // #675
    await loadSecFiles(secs, "Wird geprüft");
    const items = reviewPlanItems(data, secs), files = {}, orig = {[file]:dtext}, applied = [], skipped = [], ctx = [], notes = [];
    const MARK = "\n## Manuskript\n";
    for (const it of items){
      if (it.mark !== "✅" || notReplacement(it.e)){ skipped.push(it.mark === "✅" ? Object.assign({}, it, {mark:"⚠️", why:notReplacement(it.e)}) : it); continue; }   // #675: zweite Sicherung
      const e = it.e, path = e.datei || it.x.s.path;
      if (!(path in files)){ const t = (await getFile(path, work, true)).text; files[path] = t; orig[path] = t; }
      const t = files[path], k = t.indexOf(MARK);
      if (k < 0){ skipped.push({mark:"⛔", why:"Manuskript nicht gefunden", e}); continue; }
      const head = t.slice(0, k + MARK.length), body = t.slice(head.length), w = wording(body, e.alt, e.neu);
      if (w === null){ skipped.push({mark:"⛔", why:"Wortlaut nicht mehr eindeutig (nach einer früheren Umsetzung)", e}); continue; }
      const nb = body.replace(w[0], () => w[1]); files[path] = head + nb; applied.push(e); ctx.push([e, contextOf(nb, w[1])]);
    }
    if (!applied.length){ S.msg = {kind:"info", html:`<b>Nichts umgesetzt.</b>${planLines(skipped) || "<div>Keine umsetzbaren Einträge.</div>"}`}; return show("review", file); }
    // Durchsicht: umgesetzt: true
    let nd = dtext; applied.forEach(e => { nd = entryPatch(nd, e.id, {umgesetzt:true}); });
    const a0 = reviewEntries(window.jsyaml.load(dtext)), a1 = reviewEntries(window.jsyaml.load(nd)), done = new Set(applied.map(e => e.id));
    if (a0.length !== a1.length || !a1.every(([, e], i) => done.has(e.id) ? e.umgesetzt === true : JSON.stringify(e) === JSON.stringify(a0[i][1]))) throw {message:"Die Durchsichtsdatei ließ sich nicht sicher ändern; bitte im Chat mit GhostWriter umsetzen."};
    files[file] = nd;
    // Befundstatus zurückschreiben: umgesetzt → erledigt, nein → entschieden (nur Befunde mit Status „offen“)
    const targets = {};
    for (const [, e] of a1){ const st = e.umgesetzt ? "erledigt" : e.entscheidung === "nein" ? "entschieden" : null; if (st && e.befund){ const [bf, fid] = String(e.befund).split("#"); (targets[bf] = targets[bf] || {})[fid] = st; } }
    for (const [bf, ids] of Object.entries(targets)){
      try {
        const t = (await getFile(bf, work, true)).text, bd = window.jsyaml.load(t) || {}, hit = (bd.befunde || []).filter(b => b.id in ids && b.status === "offen");
        if (!hit.length) continue;
        let out = t; hit.forEach(b => { out = entryPatch(out, b.id, {status:ids[b.id]}); });
        const nb = (window.jsyaml.load(out) || {}).befunde || [], hs = new Set(hit.map(b => b.id));
        if (nb.length !== (bd.befunde || []).length || !nb.every((b, i) => hs.has(b.id) ? b.status === ids[b.id] : JSON.stringify(b) === JSON.stringify(bd.befunde[i]))){ notes.push(bf); continue; }
        files[bf] = out; orig[bf] = t;
      } catch (e) { /* Befunddatei fehlt oder ist anders aufgebaut: nichts zurückschreiben */ }
    }
    const r = await commit(changed(files, orig), `Hinweisdurchsicht: ${applied.length} ${applied.length === 1 ? "Eintrag" : "Einträge"} ins Manuskript umgesetzt`, {action:"notes_review.apply"});
    setReview(file, nd);
    S.msg = savedMsg(`${applied.length} ${applied.length === 1 ? "Eintrag" : "Einträge"} umgesetzt, ${skipped.length} nicht umgesetzt.`, r);
    S.msg.html += `<div style="margin-top:6px"><b>Im Zusammenhang neu lesen:</b></div>${ctx.map(([e, c]) => `<div><code>${esc(e.id)}</code> · ${esc(e.abschnitt)}: ${esc(c)}</div>`).join("")}`
      + (skipped.length ? `<div style="margin-top:6px"><b>Nicht umgesetzt:</b></div>${planLines(skipped)}` : "")
      + (notes.length ? `<div class="dim" style="margin-top:6px">Befundstatus nicht zurückgeschrieben (Datei anders aufgebaut): ${esc(notes.join(", "))}</div>` : "")
      + `<div class="dim" style="margin-top:6px">Nachprüfung (Schlusskorrektur, Qualitätsprüfung) und erneutes Abschließen der Kapitel sind eigene Schritte und gehen weiter im Chat.</div>`;
  } catch (e) { S.msg = failMsg(e); }
  show("review", d.file);
}

