/* ---------- Ausgabe und Läufe: Actions starten und Ergebnisse holen (#662) ----------
   Probedruck, Vorabfassung, Manuskript ausgeben und Auschecken zum Gegenlesen starten die Actions des Buch-Repositorys per workflow_dispatch (Vertrag: templates/ui/BEFUELLUNG.md,
   Aktionstabelle). Die App zeigt die letzten Läufe mit Stand und Link (Ergebnisse stehen auf der Laufseite unter „Artifacts“, 14 Tage) und die letzten Releases mit Dateien.
   Der Token braucht dafür zusätzlich „Actions“: Lesen und Schreiben. Was Geld oder sichtbare Spuren kostet (Vorabfassung: Tag und Pre-Release; Auschecken sperrt einen Bereich),
   fragt vorher mit einem zweiten Klick nach; nie wird ohne Klick gestartet. Es gibt keinen Abruf im Takt: nur solange ein gestarteter Lauf läuft und die Ansicht offen ist. */
const RUN = {repoMsg:null, back:null, timer:0, until:0, focus:"", pending:{}, msg:"", scope:""};
/* Umfang (v1.6): im Buch nur dessen Läufe und Auflagen, ohne Buch (Bücherregal) oder auf Wunsch („Alle Läufe der Bibliothek“) alle Läufe des Repositorys */
const runsScope = () => S.book && RUN.scope !== "lib" ? "book" : "lib";
const runBookOf = r => (S.lib && S.lib.books || []).find(b => b.branch === r.branch || workOf(b) === r.branch);
async function runsFetch(){
  if (runsScope() !== "book") return GW_PORTS.git.listRuns(null, {perPage:30});
  const b = S.book, [a, c] = await Promise.all([GW_PORTS.git.listRuns(null, {perPage:15, branch:b.branch}), GW_PORTS.git.listRuns(null, {perPage:15, branch:workOf(b)}).catch(() => [])]);
  return a.concat(c).sort((x, y) => Date.parse(y.created) - Date.parse(x.created)).slice(0, 15);
}
function runRelOfBook(r, book){   // Auflagen und Vorabfassungen tragen Kurztitel oder Buchname im Tag bzw. Namen; im Einzelbuch (Standard-Branch) gehören alle dazu
  const b = book || S.book; if (!b || !/^buch\//.test(b.branch)) return true;
  const kind = b.slug && /^(.+?)-(auflage|vorab|manuskript|probedruck)-/.exec(String(r.tag || "").toLowerCase());
  if (kind) return kind[1] === String(b.slug).toLowerCase();   // #845: der Slug aus library.json trennt Original und Übersetzung (adria / adria-en)
  const slug = b.branch.replace(/^buch\//, "").toLowerCase(), hay = ((r.tag || "") + " " + (r.name || "")).toLowerCase();
  return hay.includes(slug) || [b.title_short, b.title].some(t => t && hay.includes(String(t).toLowerCase()));
}
const RUN_FORMATS = [["pdf", "PDF"], ["pdf_print", "Druck-PDF"], ["booklet", "Booklet"], ["cover", "Umschlag"], ["docx", "DOCX"], ["epub", "EPUB"]];
const RUN_FILES = {proof:"proof.yml", preview:"preview.yml", manuscript:"manuscript.yml", checkout:"checkout.yml", backup:"sicherung.yml", update:"update.yml"};   // backup und update (#951): gelten für das ganze Repository, ref = Standard-Branch
const RUN_STATE = r => r.status !== "completed" ? ["läuft", "⏳"] : r.conclusion === "success" ? ["fertig", "✓"] : r.conclusion === "cancelled" ? ["abgebrochen", "⏹"] : r.conclusion === "skipped" ? ["übersprungen", "–"] : ["fehlgeschlagen", "✗"];
const runsActive = rs => rs.some(r => r.status !== "completed");
function runErr(e, kind){
  const c = e && e.code;
  if (c === "http_404") return kind === "update" ? "In diesem Repository fehlt die Action „GhostWriter aktualisieren“ oder der Standard-Branch. Das erste Update spielst du auf GitHub ein (Actions → GhostWriter aktualisieren)."
    : "In diesem Buch fehlt die Action oder der Zweig. Zuerst GhostWriter aktualisieren (Einstellungen › Aktualisieren › Bibliothek aktualisieren oder Actions → GhostWriter aktualisieren).";
  if (c === "http_403") return "Der Token darf keine Läufe starten. Lege ihn mit dem Recht „Actions“ (Lesen und Schreiben) neu an.";
  if (c === "http_422") return "GitHub hat den Start nicht angenommen: " + String((e && e.message) || "").slice(0, 200);
  return errText(e);
}
function runFormats(prefix, def){ return RUN_FORMATS.map(f => `<label style="margin-right:10px;font-size:var(--font-13)"><input type="checkbox" name="${prefix}-fmt" value="${f[0]}" ${def.includes(f[0]) ? "checked" : ""}> ${f[1]}</label>`).join(""); }
/* Gesamtsicherung und „Bibliothek aktualisieren“ gelten für das ganze Repository, nicht für ein Buch: die Formulare stehen in Einstellungen › Konto und Repository bzw. Aktualisieren (#1056, #1298);
   Start, Rückfrage und Fehlerbehandlung bleiben hier (derselbe Klick-Handler unten), die Läufe stehen weiter unter „Alle Läufe der Bibliothek“. */
function runRepoForms(open, only){
  open = open || (() => "");
  const backup = `
    <details ${open("backup")}><summary><b>Gesamtsicherung</b> <span class="dim">· Sicherung der ganzen Bibliothek als privates Artefakt</span></summary><form data-run="backup" style="margin:8px 0">
      <div class="dim" style="font-size:var(--font-12);margin-bottom:6px">Die Datei enthält private Bucharbeit und liegt nur als privates Artefakt am Lauf (nie als Release). Sie kostet Actions-Minuten.</div>
      <button class="btn pri" data-run-start="backup" data-run-confirm="Die Gesamtsicherung enthält private Bucharbeit und liegt als privates Artefakt am Lauf; sie verbraucht Actions-Minuten.">Gesamtsicherung erstellen</button></form></details>`;
  const update = `
    <details ${open("update")}><summary><b>Bibliothek aktualisieren</b> <span class="dim">· spielt die neue Programmfassung ein</span></summary><form data-run="update" style="margin:8px 0">
      <label style="font-size:var(--font-13)"><input type="checkbox" name="dry_run"> Probelauf (nur anzeigen, nichts einspielen)</label>
      <div class="dim" style="font-size:var(--font-12);margin:6px 0">Das Update kommt als Änderungspaket; gemergt wird nichts von selbst. Das ist nicht die Aktualisierung dieser App (dafür Einstellungen › „Auf Updates prüfen“).</div>
      <button class="btn pri" data-run-start="update" data-run-confirm="Die Action ändert Programmdateien im Buch-Repository und legt dafür ein Änderungspaket an.">Bibliothek aktualisieren</button></form></details>`;
  return (only === "update" ? "" : backup) + (only === "backup" ? "" : update);
}
async function runsView(){
  if (!RUN.back || S.view !== "runs") RUN.back = {view:S.view || "connect", arg:S.view === "section" ? S.sec && S.sec.id : S.chap};
  S.view = "runs"; crumbs(); busy("Läufe werden gelesen …");
  let runs = [], rels = [], err = "";
  if (S.owner){ try { runs = await runsFetch(); } catch (e) { err = runErr(e); } try { rels = await GW_PORTS.git.listReleases(); if (runsScope() === "book") rels = rels.filter(runRelOfBook); } catch (e) {} }
  const book = S.book, lib = runsScope() === "lib", open = k => RUN.focus === k ? "open" : "";
  const none = !S.owner ? '<p class="dim">Zuerst ein Repository öffnen.</p>' : !book ? '<p class="dim">Zum Starten zuerst ein Buch öffnen (der Lauf gilt für den Stand dieses Buchs).</p>' : "";
  const toSet = !S.owner ? "" : '<p class="dim" style="margin-top:8px">Gesamtsicherung und „Bibliothek aktualisieren“ gelten für das ganze Repository: Gesamtsicherung unter <button class="link" data-act="runs-to-settings">Einstellungen › Konto und Repository</button>, Bibliothek aktualisieren unter Einstellungen › Aktualisieren.</p>';
  const forms = !S.owner || !book ? none + toSet : lib ? '<p class="dim">Gestartet wird im jeweiligen Buch: Buch öffnen, dann den Drucker oben rechts.</p>' + toSet : `
    <details ${open("proof")}><summary><b>Probedruck</b> <span class="dim">· PDF zum Prüfen des Satzes, nichts wird veröffentlicht</span></summary><form data-run="proof" style="margin:8px 0">${runFormats("proof", ["pdf"])}
      <div style="margin:6px 0"><input class="in" name="chapters" placeholder="Kapitel, z. B. 1-4 oder 1,3 (leer = alle)" style="max-width:340px"></div><button class="btn pri" data-run-start="proof">Probedruck starten</button></form></details>
    <details ${open("preview")}><summary><b>Vorabfassung</b> <span class="dim">· legt einen Tag und ein Pre-Release an</span></summary><form data-run="preview" style="margin:8px 0">${runFormats("preview", [])}
      <div style="margin:6px 0"><input class="in" name="chapters" placeholder="Kapitel, z. B. 1-4 oder 1,3 (leer = alle)" style="max-width:340px"></div><div class="dim" style="font-size:var(--font-12);margin-bottom:6px">Ohne Auswahl gelten die Formate aus den Einstellungen des Buchs.</div>
      <button class="btn pri" data-run-start="preview" data-run-confirm="Es entsteht ein Tag <kurztitel>-vorab-N und ein im Repository sichtbares Pre-Release.">Vorabfassung anlegen</button></form></details>
    <details ${open("manuscript")}><summary><b>Manuskript ausgeben</b> <span class="dim">· PDF oder Lesefassung</span></summary><form data-run="manuscript" style="margin:8px 0">
      <select class="in" name="format" style="max-width:260px"><option value="pdf">PDF (ganzes Buch oder ein Kapitel)</option><option value="md">Lesefassung (Kapitel oder Abschnitt, Pflicht)</option></select>
      <div style="margin:6px 0"><input class="in" name="chapter" placeholder="Kapitel (5) oder Abschnitt (5.1); leer = ganzes Buch" style="max-width:340px"></div><button class="btn pri" data-run-start="manuscript">Manuskript ausgeben</button></form></details>
    <details ${open("checkout")}><summary><b>Auschecken zum Gegenlesen</b> <span class="dim">· sperrt den Bereich und baut DOCX und PDF</span></summary><form data-run="checkout" style="margin:8px 0">
      <div style="margin:6px 0"><input class="in" name="chapters" placeholder="Kapitel, z. B. 3-5 oder 1,3" style="max-width:340px"> <label style="font-size:var(--font-13)"><input type="checkbox" name="book"> ganzes Buch</label></div>
      <div style="margin:6px 0"><input class="in" name="reader" placeholder="Gegenleser (GitHub-Login oder Name) – Pflicht" style="max-width:340px"> <input class="in" name="until" placeholder="Frist JJJJ-MM-TT (optional)" style="max-width:200px"></div>
      <label style="font-size:var(--font-13)"><input type="checkbox" name="dry_run"> Probelauf (nichts sperren, nichts committen)</label>
      <div style="margin-top:6px"><button class="btn pri" data-run-start="checkout" data-run-confirm="Der Bereich wird gesperrt und es werden Dateien im Buch abgelegt.">Auschecken</button></div></form></details>${toSet}`;
  const rows = runs.length ? `<table class="kv">${runs.map(r => { const s = RUN_STATE(r); return `<tr><td>${s[1]} ${s[0]}</td><td>${esc(r.name)}<div class="dim">${esc(lib && runBookOf(r) ? (runBookOf(r).title_short || runBookOf(r).title) : (r.branch || ""))}${lib && runBookOf(r) ? " · " + esc(r.branch || "") : ""} · ${esc(fmtTime(Date.parse(r.created)))}</div></td><td><a href="${esc(r.url)}" target="_blank" rel="noopener">Öffnen</a></td></tr>`; }).join("")}</table><p class="dim" style="font-size:var(--font-12)">Ergebnisse (PDF, DOCX …) stehen auf der Laufseite unter „Artifacts“ und bleiben 14 Tage.</p>` : `<p class="dim">${err ? esc(err) : "Noch keine Läufe."}</p>`;
  const rel = rels.length ? `<table class="kv">${rels.map(r => `<tr><td>${esc(r.name)}${r.pre ? ' <span class="dim">(Vorabfassung)</span>' : ""}<div class="dim">${esc(fmtTime(Date.parse(r.date)))}</div></td><td>${r.assets.length ? r.assets.map(a => `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a> <span class="dim">${fmtBytes(a.size)}</span>`).join("<br>") : `<a href="${esc(r.url)}" target="_blank" rel="noopener">Öffnen</a>`}</td></tr>`).join("")}</table>` : '<p class="dim">Noch keine Auflagen oder Vorabfassungen.</p>';
  $("app").innerHTML = `<div class="one"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:var(--font-20)">Ausgabe und Läufe${lib ? "" : '<span class="dim" style="font-size:var(--font-14);font-weight:400"> · ' + esc(book.title_short || book.title || "") + "</span>"}</b><span>${book ? `<button class="btn" data-act="runs-scope">${lib ? "Nur dieses Buch" : "Alle Läufe der Bibliothek"}</button> ` : ""}<button class="btn" data-act="runs-back">Zurück</button></span></div>${msgBox()}
    <section class="card"><b>Starten</b><p class="dim" style="margin:6px 0">Startet eine Action im Buch-Repository. Der Token braucht dafür zusätzlich das Recht „Actions“ (Lesen und Schreiben). Ohne dieses Recht kannst du die Läufe nur ansehen.${RUN.msg ? `<br><b>${esc(RUN.msg)}</b>` : ""}</p>${forms}</section>
    <section class="card"><div style="display:flex;justify-content:space-between"><b>${lib ? "Letzte Läufe der Bibliothek" : "Letzte Läufe dieses Buchs"}</b><button class="btn" data-act="runs-refresh" title="Neu laden"><i class="ti ti-refresh"></i></button></div>${rows}</section>
    <section class="card"><b>${lib ? "Auflagen und Vorabfassungen der Bibliothek" : "Auflagen und Vorabfassungen dieses Buchs"}</b>${rel}<p class="dim" style="font-size:var(--font-12)">Eine neue <b>Auflage</b> (Auflagen-Änderungspaket mit Freigaben) legst du in dieser Fassung noch im Chat mit GhostWriter an; danach baut die Action „Auflage veröffentlichen“ und das Ergebnis erscheint hier.</p></section></div>`;
  window.scrollTo(0, 0);
  runsWatch(runs);
}
function runsWatch(runs){
  clearTimeout(RUN.timer);
  if (S.view !== "runs" || Date.now() > RUN.until || !(runsActive(runs) || Object.keys(RUN.pending).length)) return;
  RUN.timer = setTimeout(async () => {
    if (S.view !== "runs" || !S.owner) return;
    try {
      const rs = await runsFetch();
      Object.keys(RUN.pending).forEach(k => { if (rs.some(r => (r.name || "").length && Date.parse(r.created) >= RUN.pending[k] - 15000 && (r.event === "workflow_dispatch"))) delete RUN.pending[k]; });
      RUN.msg = Object.keys(RUN.pending).length ? "Gestartet. Warte auf den Lauf …" : (runsActive(rs) ? "Der Lauf läuft." : "Der Lauf ist beendet.");
      await runsView();
    } catch (e) {}
  }, 6000);
}
async function runDispatch(kind, form, confirmed){
  const f = {}; new FormData(form).forEach((v, k) => { f[k] = f[k] === undefined ? v : f[k] + "," + v; });
  const fmts = [...form.querySelectorAll('input[name$="-fmt"]:checked')].map(x => x.value);
  let inputs = {};
  if (kind === "proof") inputs = {formats:fmts.join(",") || "pdf", chapters:(f.chapters || "").trim()};
  if (kind === "preview") inputs = {formats:fmts.join(","), chapters:(f.chapters || "").trim()};
  if (kind === "manuscript"){ inputs = {format:f.format || "pdf", chapter:(f.chapter || "").trim()}; if (inputs.format === "md" && !inputs.chapter) return "Für die Lesefassung bitte ein Kapitel oder einen Abschnitt angeben."; }
  if (kind === "update") inputs = {dry_run:f.dry_run ? "true" : "false"};
  if (kind === "checkout"){
    inputs = {chapters:(f.chapters || "").trim(), book:f.book ? "true" : "false", reader:(f.reader || "").trim(), until:(f.until || "").trim(), dry_run:f.dry_run ? "true" : "false"};
    if (!inputs.reader) return "Bitte den Gegenleser angeben.";
    if (!f.book && !inputs.chapters) return "Bitte Kapitel angeben oder „ganzes Buch“ wählen.";
    if (inputs.until && !/^\d{4}-\d{2}-\d{2}$/.test(inputs.until)) return "Die Frist bitte als JJJJ-MM-TT angeben.";
  }
  if (/[^0-9,.\- ]/.test(inputs.chapters || "") || /[^0-9.]/.test(inputs.chapter || "")) return "Kapitel bitte nur als Zahlen angeben, z. B. 1-4 oder 1,3.";
  let ref = S.book && S.book.branch;
  if (kind === "backup" || kind === "update"){ ref = ""; try { ref = ((await GW_PORTS.git.repoInfo(S.owner, S.repo)) || {}).default_branch || ""; } catch (e) {} if (!ref) return "Der Standard-Branch des Repositorys war nicht lesbar. Bitte noch einmal versuchen."; }
  await GW_PORTS.git.dispatch(RUN_FILES[kind], ref, inputs);
  RUN.pending[kind] = Date.now(); RUN.until = Date.now() + 10 * 60 * 1000;
  return "";
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {runs:runsView});
GW_PORTS.actions = {
  "edition.create.open": () => { RUN.focus = ""; return runsView(); }, "edition.proof": () => { RUN.focus = "proof"; return runsView(); }, "edition.preview": () => { RUN.focus = "preview"; return runsView(); },
  "manuscript.export": () => { RUN.focus = "manuscript"; return runsView(); }, "checkout.start": () => { RUN.focus = "checkout"; return runsView(); },
  "backup.create": () => { RUN.focus = "backup"; return settingsView(); }, "update.apply": () => { RUN.focus = "update"; return settingsView(); },
  "library.edition.open": d => editionOpen(d || {})
};
/* Auflage aus dem Bücherregal öffnen (#235, #951): nur lesend. Mit Tag: Name, Datum und Link zur Release-Seite; nur ein Auflagen-Branch: Link zum Branch auf GitHub zum Nachlesen. */
function editionOpen(d){
  const b = ((S.lib && S.lib.books) || []).find(x => x.branch === d.branch), n = Number(d.edition);
  const e = b && (b.editions || []).find(x => Number(x && typeof x === "object" ? (x.number || x.edition) : x) === n);
  const link = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
  if (!b || !e){ S.msg = {kind:"err", html:esc("Diese Auflage steht nicht (mehr) im Bücherregal. Lade das Regal mit „Neu laden“ neu.")}; return show("library"); }
  const date = deDate((typeof e === "object" && (e.date || e.published)) || ""), tag = typeof e === "object" ? e.tag || "" : "", eb = typeof e === "object" ? e.branch || "" : "";
  const name = `<b>Auflage ${esc(n)}</b> von „${esc(b.title_short || b.title || b.branch)}“${date ? " · " + esc(date) : ""}`;
  S.msg = {kind:"ok", html: tag ? `${name} · ${link(regalRelUrl(tag), "Release-Seite öffnen")}. Hier wird nichts geändert.`
    : eb ? `${name} · nur als Branch vorhanden: ${link(`https://github.com/${S.owner}/${S.repo}/tree/${eb.split("/").map(encodeURIComponent).join("/")}`, "auf GitHub zum Nachlesen öffnen")}. Hier wird nichts geändert.` : `${name}.`};
  return show("library");
}
document.addEventListener("click", async ev => {
  const g = ev.target.closest && ev.target.closest("#runsbtn"); if (g){ ev.preventDefault(); RUN.focus = ""; RUN.msg = ""; RUN.scope = ""; return runsView(); }
  const a = ev.target.closest && ev.target.closest("[data-act]");
  if (a && a.dataset.act === "runs-back"){ ev.preventDefault(); clearTimeout(RUN.timer); const k = RUN.back || {view:"connect"}; RUN.back = null; return show(k.view, k.arg); }
  if (a && a.dataset.act === "runs-to-settings"){ ev.preventDefault(); clearTimeout(RUN.timer); RUN.back = null; return settingsView(); }
  if (a && a.dataset.act === "runs-lib"){ ev.preventDefault(); RUN.scope = "lib"; RUN.focus = ""; RUN.msg = ""; RUN.until = Date.now() + 2 * 60 * 1000; return runsView(); }
  if (a && a.dataset.act === "runs-scope"){ ev.preventDefault(); RUN.scope = runsScope() === "lib" ? "book" : "lib"; return runsView(); }
  if (a && a.dataset.act === "runs-refresh"){ ev.preventDefault(); RUN.until = Date.now() + 2 * 60 * 1000; return runsView(); }
  const b = ev.target.closest && ev.target.closest("[data-run-start]"); if (!b) return;
  ev.preventDefault();
  const kind = b.dataset.runStart, form = b.closest("form"), hint = b.dataset.runConfirm;
  if (hint && b.dataset.armed !== "1"){   // zweiter Klick ist die ausdrückliche Bestätigung
    b.dataset.armed = "1"; b.dataset.label = b.textContent; b.textContent = "Ja, jetzt starten";
    const n = document.createElement("div"); n.className = "dim"; n.style.cssText = "font-size:var(--font-12);margin-top:4px"; n.textContent = hint; n.setAttribute("data-run-hint", ""); b.parentNode.insertBefore(n, b.nextSibling); return;
  }
  b.disabled = true; b.textContent = "Wird gestartet …";
  try { const problem = await runDispatch(kind, form); if (problem){ b.disabled = false; b.textContent = b.dataset.label || "Starten"; b.dataset.armed = ""; const h = form.querySelector("[data-run-hint]"); if (h) h.remove(); RUN.msg = ""; alert(problem); return; }
    RUN.focus = ""; RUN.msg = "Gestartet. Warte auf den Lauf …";
    if (S.view === "settings"){ RUN.repoMsg = {kind:"ok", html:"Gestartet. Den Stand siehst du unter <button class=\"link\" data-act=\"runs-lib\">Alle Läufe der Bibliothek</button>."}; return settingsView(); }
    await runsView();
  } catch (e) {
    b.disabled = false; b.textContent = b.dataset.label || "Starten"; b.dataset.armed = "";
    if (S.view === "settings"){ RUN.repoMsg = {kind:"err", html:esc(runErr(e, kind))}; return settingsView(); }
    S.msg = {kind:"err", html:esc(runErr(e))}; await runsView();
  }
});

/* ---------- Seite „Daten“: „Branches aufräumen“ als Knopf (Action cleanup.yml) ----------
   Statt des Links zur Action zeigt die Seite „Daten“ hier Knöpfe, wenn der Token es darf (Schreibrecht am Repository, Recht „Actions“, Action im Buch vorhanden).
   „Nur anzeigen“ löscht nichts; „Branches aufräumen“ fragt vorher mit einem zweiten Klick. Gelöscht werden nur erledigte Arbeits-Branches (Änderungspaket übernommen oder
   vollständig im Buch enthalten); Branches mit offenem Änderungspaket oder eigenen Commits bleiben (Prüfung in der Action, nichts geht verloren). */
function cleanWhy(push, state, hasToken){
  if (!hasToken) return "Nicht angemeldet.";
  if (!push) return "Dein Token hat kein Schreibrecht an diesem Repository.";
  if (state === "forbidden") return "Dem Token fehlt das Recht „Actions“ (Lesen und Schreiben).";
  if (state === "missing") return "In diesem Repository fehlt die Action „Branches aufräumen“. Zuerst GhostWriter aktualisieren.";
  return "";
}
async function cleanPatch(root){
  const a = root.querySelector && root.querySelector('a[href$="/actions/workflows/cleanup.yml"]'); if (!a) return;
  const href = a.getAttribute("href"), box = document.createElement("span"); box.className = "cleanbox"; box.innerHTML = '<span class="dim">Rechte werden geprüft …</span>'; a.replaceWith(box);
  let info = null, state = "unknown";
  try { info = await GW_PORTS.git.repoInfo(S.owner, S.repo); state = await GW_PORTS.git.workflowState("cleanup.yml"); } catch (e) {}
  const why = cleanWhy(!!(info && info.permissions && info.permissions.push), state, !!token());
  box.dataset.ref = (info && info.default_branch) || "main"; box.dataset.href = href;
  box.innerHTML = why ? `<a href="${esc(href)}" target="_blank" rel="noopener">Branches aufräumen</a> <span class="dim" title="${esc(why)}">(${esc(why)})</span>`
    : `Branches aufräumen: <button class="btn" data-clean="dry">Nur anzeigen</button> <button class="btn" data-clean="run">Aufräumen</button>`;
}
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); if (name === "daten") cleanPatch(root); }; }
async function cleanStart(box, dry){
  box.innerHTML = '<span class="dim">Wird gestartet …</span>';
  try { await GW_PORTS.git.dispatch("cleanup.yml", box.dataset.ref || "main", {dry_run:dry ? "true" : "false"}); }
  catch (e) { box.innerHTML = `<span class="note err">${esc(runErr(e))}</span> <a href="${esc(box.dataset.href || "#")}" target="_blank" rel="noopener">Auf GitHub öffnen</a>`; return; }
  box.innerHTML = `<b>${dry ? "Anzeige" : "Aufräumen"} gestartet.</b> <span id="cleanrun" class="dim">Lauf wird gesucht …</span>`;
  setTimeout(async () => {
    try { const r = (await GW_PORTS.git.listRuns("cleanup.yml", {perPage:1}))[0]; const el = $("cleanrun"); if (r && el) el.innerHTML = `<a href="${esc(r.url)}" target="_blank" rel="noopener">Lauf öffnen</a>`; } catch (e) {}
  }, 4000);
  [10000, 30000, 60000].forEach(ms => setTimeout(() => { if (S.view === "data") show("data"); }, ms));   // Zahl der Branches und letzte Läufe nachladen (nur solange die Seite offen ist)
}
document.addEventListener("click", ev => {
  const b = ev.target.closest && ev.target.closest("[data-clean]"); if (!b) return;
  ev.preventDefault(); const box = b.closest(".cleanbox");
  if (b.dataset.clean === "dry") return cleanStart(box, true);
  if (b.dataset.armed !== "1"){
    b.dataset.armed = "1"; b.textContent = "Ja, jetzt aufräumen";
    const n = document.createElement("div"); n.className = "dim"; n.style.cssText = "font-size:var(--font-12);margin-top:4px"; n.textContent = "Gelöscht werden nur erledigte Arbeits-Branches (Änderungspaket übernommen oder vollständig im Buch enthalten). Branches mit offenem Änderungspaket oder eigenen Commits bleiben.";
    box.appendChild(n); return;
  }
  cleanStart(box, false);
});
