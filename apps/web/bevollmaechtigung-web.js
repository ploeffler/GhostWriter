/* ---------- Bevollmächtigungen: weitere Konten zum Abschließen berechtigen, für mehrere Bücher in einem Lauf (#924) ----------
   Nur für den Eigentümer. Ersetzt `approval_authority.py delegate` plus einen Review von Hand je Buch (docs/SPEICHERN.md, „Zusätzliche Freigabeberechtigte“).
   Ablauf: Bücher wählen, Zielkonto prüfen (Login und Kennung zur Kontrolle), „Bevollmächtigen“, Sicherheitsabfrage mit der Liste der Bücher. Danach entsteht
   **ein gemeinsamer Träger-PR je Lauf** (leerer Commit auf einem eigenen Branch, nichts am Manuskript) und daran je Buch ein eingereichter COMMENT-Review mit
   genau dem JSON von `delegate`. Der Review wird nur auf den ausdrücklichen Klick des angemeldeten Eigentümers mit dessen Token abgegeben (kein Bot, kein Actions-Token).
   Die Prüfung läuft wie in scripts/approval_authority.py über REST (#918): Review lesen, Verfasser ist Eigentümer, Zustand COMMENTED, Text genau die Bevollmächtigung,
   `updated_at` nicht nach `submitted_at`. Bestehende Bevollmächtigungen stehen als Träger-PRs mit dem Titelanfang DLG_TITLE im Repository und werden daraus gelesen und geprüft.
   Der Träger-PR bleibt offen oder wird geschlossen, aber nie gemergt; die Reviews bleiben auch dann gültig. */
const DLG = {back:null, login:"", target:null, books:null, sel:new Set(), busy:false, result:null, existing:null, owner:null, msg:null};
const DLG_TITLE = "GhostWriter: Bevollmächtigung";
const DLG_USER = /^[A-Za-z0-9-]{1,39}$/;
const dlgPerson = u => !!u && typeof u === "object" && u.type === "User" && Number.isInteger(u.id) && u.id > 0 && typeof u.login === "string" && /^[A-Za-z0-9-]+$/.test(u.login);
/* Der JSON-Text einer Bevollmächtigung, Schlüsselfolge und Einrückung wie `approval_authority.py delegate` */
const dlgBody = (repoId, user, branch) => JSON.stringify({ghostwriter_delegation:1, repository_id:repoId, delegate_id:user.id, delegate_login:user.login, book_branch:branch, permission:"approve"}, null, 2);
const dlgSame = (a, b) => JSON.stringify(Object.keys(a).sort().map(k => [k, a[k]])) === JSON.stringify(Object.keys(b).sort().map(k => [k, b[k]]));
async function dlgIsOwner(info, user){   // Eigentümer: persönliches Konto, bei Organisationen nur aktiver Inhaber (admin) mit belegbarer Mitgliedschaft
  if (!info || !dlgPerson(user)) return false;
  const o = info.owner || {};
  if (o.type === "User") return user.id === o.id;
  if (o.type === "Organization"){
    try { const m = await rest("GET", `/orgs/${encodeURIComponent(o.login)}/memberships/${encodeURIComponent(user.login)}`); return !!m && m.state === "active" && m.role === "admin" && !!m.user && m.user.id === user.id; }
    catch (e) { return false; }
  }
  return false;
}
/* Zielkonto: erst /users, sonst nur REST über das Repository (Berechtigung des Mitarbeiters liefert die Kennung); nie aus Eingaben geraten */
async function dlgResolve(login, info){
  login = String(login || "").trim().replace(/^@/, "");
  if (!DLG_USER.test(login)) throw {message:"Das ist kein gültiger GitHub-Login."};
  let u = null;
  try { u = await rest("GET", "/users/" + encodeURIComponent(login)); } catch (e) { u = null; }
  if (!dlgPerson(u)){
    try { const p = await rest("GET", `${repoBase()}/collaborators/${encodeURIComponent(login)}/permission`); u = p && p.user; } catch (e) { u = null; }
  }
  if (!dlgPerson(u) || u.login.toLowerCase() !== login.toLowerCase()) throw {message:"Dieses Konto wurde weder über GitHub noch unter den Mitarbeitenden des Repositorys gefunden. Es muss ein persönliches Konto sein (kein Bot)."};
  if (info && info.owner && info.owner.type === "User" && info.owner.id === u.id) throw {message:"Das ist der Eigentümer; er braucht keine Bevollmächtigung."};
  return {id:u.id, login:u.login, type:u.type};
}
/* Prüfung eines Reviews wie ReviewAuthority.review/rest_original: {ok, grund, body} */
async function dlgCheck(info, pr, reviewId, expected){
  const bad = grund => ({ok:false, grund});
  let r;
  try { r = await rest("GET", `${repoBase()}/pulls/${pr}/reviews/${reviewId}`); }
  catch (e) { return bad(e && e.status === 404 ? "Review nicht mehr vorhanden (zurückgenommen oder gelöscht)" : "GitHub-Nachweis nicht abrufbar"); }
  if (!r || r.id !== reviewId) return bad("Review nicht abgegeben oder nicht zuordenbar");
  if (r.state === "DISMISSED") return bad("Review zurückgenommen");
  if (!["COMMENTED", "APPROVED"].includes(r.state) || !r.submitted_at) return bad("Review nicht abgegeben");
  if (!dlgPerson(r.user) || !/^[0-9a-f]{40}$/.test(String(r.commit_id || "")) || r.pull_request_url !== "https://api.github.com" + repoBase() + "/pulls/" + pr) return bad("Review nicht persönlich oder nicht diesem Träger-PR zuordenbar");
  const up = Date.parse(r.updated_at || ""), sub = Date.parse(r.submitted_at);
  if (!r.updated_at || !Number.isFinite(up) || !Number.isFinite(sub)) return bad("Änderungszeit des Reviews fehlt; nicht verifizierbar");
  if (up > sub) return bad("Review nach dem Absenden bearbeitet; neu bevollmächtigen");
  let body; try { body = JSON.parse(r.body || ""); } catch (e) { return bad("Review enthält keinen GhostWriter-Nachweis"); }
  if (!body || typeof body !== "object" || Array.isArray(body) || body.ghostwriter_delegation !== 1) return bad("Review enthält keinen GhostWriter-Nachweis");
  if (!dlgSame(body, expected || {ghostwriter_delegation:1, repository_id:info.id, delegate_id:body.delegate_id, delegate_login:body.delegate_login, book_branch:body.book_branch, permission:"approve"})
      || body.repository_id !== info.id || body.permission !== "approve" || !Number.isInteger(body.delegate_id) || typeof body.delegate_login !== "string" || typeof body.book_branch !== "string") return bad("Text entspricht keiner gültigen Bevollmächtigung für dieses Repository");
  if (!(await dlgIsOwner(info, r.user))) return bad("Verfasser des Reviews ist nicht der Eigentümer");
  return {ok:true, grund:"", body, review:r};
}
/* Lauf: ein Träger-PR, je Buch ein Review. fn-Fortschritt wird in DLG.result gesammelt */
async function dlgRun(info, user, branches){
  const base = repoBase(), def = info.default_branch;
  const ref = await rest("GET", `${base}/git/ref/heads/${encPath(def)}`), head = ref.object.sha;
  const parent = await rest("GET", `${base}/git/commits/${head}`);
  const commit = await rest("POST", `${base}/git/commits`, {message:`Träger für Bevollmächtigung von ${user.login}\n\nLeerer Commit, nichts am Buch geändert. Nicht mergen.\n\n${GW_PORTS.agent}`, tree:parent.tree.sha, parents:[head]});
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14), branch = `ghostwriter/bevollmaechtigung-${user.login.toLowerCase()}-${stamp}`;
  await rest("POST", `${base}/git/refs`, {ref:"refs/heads/" + branch, sha:commit.sha}); forgetCommits();
  const prBody = `Träger für Bevollmächtigungen (#924). Die Reviews an diesem Pull Request erteilen dem Konto **${user.login}** das Recht, in den folgenden Büchern abzuschließen. **Nicht mergen**; er enthält keine Änderung am Buch. Schließen ist unschädlich, die Reviews bleiben gültig.\n\n${branches.map(b => "- `" + b + "`").join("\n")}`;
  const mk = async draft => rest("POST", `${base}/pulls`, {title:`${DLG_TITLE} ${user.login} (${branches.length} ${branches.length === 1 ? "Buch" : "Bücher"})`, head:branch, base:def, body:prBody, draft});
  let pr; try { pr = await mk(true); } catch (e) { if (e && e.status === 422) pr = await mk(false); else throw e; }
  const rows = [];
  DLG.result = {user, pr:pr.number, url:pr.html_url, rows};
  for (const b of branches){
    const row = {branch:b, review:null, ok:false, grund:"wird abgegeben …"}; rows.push(row);
    try {
      const rv = await rest("POST", `${base}/pulls/${pr.number}/reviews`, {commit_id:commit.sha, body:dlgBody(info.id, user, b), event:"COMMENT"});
      row.review = rv && rv.id;
      const c = await dlgCheck(info, pr.number, rv.id, JSON.parse(dlgBody(info.id, user, b)));
      row.ok = c.ok; row.grund = c.grund;
    } catch (e) { row.ok = false; row.grund = "Review nicht abgegeben: " + errText(e); }
  }
  return DLG.result;
}
/* Bestehende Bevollmächtigungen: aus den Träger-PRs des Repositorys (auch aus anderen Läufen und Geräten) lesen und prüfen */
async function dlgExisting(info){
  const base = repoBase(), out = [];
  const prs = ((await rest("GET", `${base}/pulls?state=all&per_page=50`)) || []).filter(p => String(p.title || "").startsWith(DLG_TITLE)).slice(0, 12);
  for (const p of prs){
    const list = (await rest("GET", `${base}/pulls/${p.number}/reviews?per_page=100`).catch(() => [])) || [];
    for (const rv of list){
      let body; try { body = JSON.parse(rv.body || ""); } catch (e) { continue; }
      if (!body || body.ghostwriter_delegation !== 1) continue;
      const c = rv.state === "DISMISSED" ? {ok:false, grund:"Review zurückgenommen"} : await dlgCheck(info, p.number, rv.id, null);
      out.push({pr:p.number, review:rv.id, login:String(body.delegate_login || ""), branch:String(body.book_branch || ""), ok:c.ok, grund:c.grund, date:String(rv.submitted_at || "").slice(0, 10)});
      if (out.length >= 60) return out;
    }
  }
  return out;
}
const dlgAttach = r => `--delegation-pull-request ${r.pr} --delegation-review-id ${r.review}`;
const dlgBooks = () => ((S.lib && S.lib.books) || []).filter(b => b && b.branch).map(b => ({branch:b.branch, title:b.title_short || b.title || b.branch}));
async function dlgState(){   // Eigentümer? Wird je Repository einmal bestimmt und gemerkt
  const key = S.owner + "/" + S.repo;
  if (DLG.owner && DLG.owner.key === key) return DLG.owner;
  const st = {key, info:null, me:null, owner:false};
  if (S.owner && token()){
    try { st.info = await GW_PORTS.git.repoInfo(S.owner, S.repo); st.me = await rest("GET", "/user"); st.owner = await dlgIsOwner(st.info, st.me); } catch (e) {}
  }
  DLG.owner = st; return st;
}
async function dlgSync(){   // Knopf in der Kopfzeile nur für den Eigentümer
  const b = $("delegbtn"); if (!b) return;
  if (!S.owner || !token()){ b.hidden = true; return; }
  const st = await dlgState(); b.hidden = !st.owner;
}
async function dlgView(){
  if (!DLG.back || S.view !== "deleg") DLG.back = {view:S.view || "connect", arg:S.view === "section" ? S.sec && S.sec.id : S.chap};
  S.view = "deleg"; crumbs(); busy("Bevollmächtigungen werden gelesen …");
  const st = await dlgState(), head = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:20px">Bevollmächtigungen</b><button class="btn" data-act="dlg-back">Zurück</button></div>`;
  if (!S.owner || !token()){ $("app").innerHTML = `<div class="one">${head}<p class="dim">Zuerst anmelden und ein Repository öffnen.</p></div>`; return; }
  if (!st.owner){ $("app").innerHTML = `<div class="one">${head}<section class="card"><p style="margin:0">Diese Ansicht ist nur für den <b>Eigentümer</b> der Bibliothek (bei einer Organisation: einen aktiven Inhaber). Du bist als <b>${esc((st.me && st.me.login) || S.login || "unbekannt")}</b> angemeldet. Wer abschließen soll, bittet den Eigentümer um eine Bevollmächtigung. Weitergeben dürfen Bevollmächtigte sie nicht.</p></section></div>`; return; }
  DLG.books = dlgBooks();
  if (DLG.existing === null){ try { DLG.existing = await dlgExisting(st.info); } catch (e) { DLG.existing = []; DLG.existingErr = errText(e); } }
  const books = DLG.books.length ? `<div class="row" style="gap:8px;margin:6px 0"><button class="btn" data-act="dlg-all">Alle wählen</button><button class="btn" data-act="dlg-none">Keines</button></div>
      <div id="dlgBooks">${DLG.books.map(b => `<label style="display:block;margin:4px 0"><input type="checkbox" data-act="dlg-book" data-b="${esc(b.branch)}" ${DLG.sel.has(b.branch) ? "checked" : ""}> ${esc(b.title)} <span class="dim">${esc(b.branch)}</span></label>`).join("")}</div>`
    : '<p class="dim">Diese Bibliothek hat keine Bücher in <code>library.json</code>.</p>';
  const target = DLG.target ? `<div class="note ok" style="margin-top:8px">Zielkonto: <b>${esc(DLG.target.login)}</b>, GitHub-Kennung <code>${DLG.target.id}</code>. Bitte mit dem gewünschten Konto vergleichen.</div>` : "";
  const form = `<section class="card"><b>1. Bücher wählen</b>${books}<b style="display:block;margin-top:14px">2. Zielkonto</b>
    <form id="fDlgTarget" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><input class="in" id="dlgLogin" style="flex:1 1 220px" placeholder="GitHub-Login des Bevollmächtigten" value="${esc(DLG.login)}" autocomplete="off"><button class="btn">Konto prüfen</button></form>${target}
    <div style="margin-top:14px"><button class="btn pri" data-act="dlg-go" ${DLG.target && DLG.sel.size && !DLG.busy ? "" : "disabled"}>Bevollmächtigen</button> <span class="dim">${DLG.sel.size ? DLG.sel.size + (DLG.sel.size === 1 ? " Buch" : " Bücher") + " gewählt" : "Kein Buch gewählt"}</span></div>
    <p class="dim" style="margin:8px 0 0;font-size:12px">Beim Klick gibst du für jedes gewählte Buch einen Review mit deinem Token ab. Er erteilt dem Konto das Recht, in genau diesem Buch abzuschließen (weiterdelegieren geht nicht). Dazu entsteht ein Träger-PR ohne Änderung am Buch; bitte nicht mergen.</p></section>`;
  const res = DLG.result ? `<section class="card"><b>Ergebnis für ${esc(DLG.result.user.login)}</b> <span class="dim">· Träger-PR <a href="${esc(DLG.result.url || "#")}" target="_blank" rel="noopener">#${DLG.result.pr}</a></span>
    <table class="kv"><tr><th>Buch</th><th>Review</th><th>Prüfung</th></tr>${DLG.result.rows.map(r => `<tr><td>${esc(r.branch)}</td><td>${r.review ? "#" + r.review : "–"}</td><td>${r.ok ? "✓ gültig" : "✗ " + esc(r.grund)}${r.ok ? `<div class="dim">Beim Nachweis: <code>${esc(dlgAttach({pr:DLG.result.pr, review:r.review}))}</code> <button class="btn" data-act="dlg-copy" data-text="${esc(dlgAttach({pr:DLG.result.pr, review:r.review}))}">Kopieren</button></div>` : ""}</td></tr>`).join("")}</table>
    <p class="dim" style="font-size:12px;margin:6px 0 0">Beim Freigabenachweis (<code>attach</code>) gibt der Bevollmächtigte die Zeile oben an. Der Review lässt sich wieder entziehen, indem man seinen Text auf GitHub ändert; die Prüfung erkennt das als ungültig.</p></section>` : "";
  const ex = DLG.existing || [], exist = `<section class="card"><div style="display:flex;justify-content:space-between"><b>Bestehende Bevollmächtigungen</b><button class="btn" data-act="dlg-refresh" title="Neu lesen"><i class="ti ti-refresh"></i></button></div>${DLG.existingErr ? `<p class="dim">${esc(DLG.existingErr)}</p>` : ""}
    ${ex.length ? `<table class="kv"><tr><th>Konto</th><th>Buch</th><th>Stand</th></tr>${ex.map(x => `<tr><td>${esc(x.login)}</td><td>${esc(x.branch)}<div class="dim">PR #${x.pr} · Review #${x.review}${x.date ? " · " + esc(deDate(x.date)) : ""}</div></td><td>${x.ok ? "✓ gültig" : "✗ ungültig"}${x.ok ? "" : `<div class="dim">${esc(x.grund)}</div>`}</td></tr>`).join("")}</table>` : '<p class="dim">Keine Bevollmächtigungen gefunden (gesucht in Pull Requests mit dem Titelanfang „' + esc(DLG_TITLE) + '“).</p>'}</section>`;
  $("app").innerHTML = `<div class="one">${head}${msgBox()}${form}${res}${exist}</div>`;
  window.scrollTo(0, 0);
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {deleg:dlgView});
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); if (name === "buecherregal") dlgSync(); }; }
document.addEventListener("submit", async ev => {
  if (ev.target.id !== "fDlgTarget") return;
  ev.preventDefault();
  DLG.login = $("dlgLogin").value.trim(); DLG.target = null; S.msg = null;
  try { DLG.target = await dlgResolve(DLG.login, (await dlgState()).info); } catch (e) { S.msg = {kind:"err", html:esc((e && e.code ? errText(e) : e && e.message) || "Konto nicht gefunden.")}; }
  return dlgView();
});
document.addEventListener("click", async ev => {
  const g = ev.target.closest && ev.target.closest("#delegbtn"); if (g){ ev.preventDefault(); S.msg = null; DLG.existing = null; DLG.result = null; return dlgView(); }
  const b = ev.target.closest && ev.target.closest("[data-act]"); if (!b || !String(b.dataset.act).startsWith("dlg-")) return;
  const a = b.dataset.act;
  if (a === "dlg-back"){ ev.preventDefault(); const k = DLG.back || {view:"connect"}; DLG.back = null; S.msg = null; return show(k.view, k.arg); }
  if (a === "dlg-book"){ if (b.checked) DLG.sel.add(b.dataset.b); else DLG.sel.delete(b.dataset.b); DLG.login = ($("dlgLogin") || {}).value || DLG.login; return dlgView(); }
  if (a === "dlg-all" || a === "dlg-none"){ ev.preventDefault(); DLG.sel = new Set(a === "dlg-all" ? dlgBooks().map(x => x.branch) : []); DLG.login = ($("dlgLogin") || {}).value || DLG.login; return dlgView(); }
  if (a === "dlg-refresh"){ ev.preventDefault(); DLG.existing = null; return dlgView(); }
  if (a === "dlg-copy"){ try { await navigator.clipboard.writeText(b.dataset.text); b.textContent = "Kopiert"; } catch (e) { b.textContent = "Nicht möglich"; } return; }
  if (a === "dlg-go"){
    ev.preventDefault(); if (DLG.busy || !DLG.target || !DLG.sel.size) return;
    const st = await dlgState(), branches = dlgBooks().map(x => x.branch).filter(x => DLG.sel.has(x));
    if (!st.owner || !branches.length) return;
    if (!confirm(`Du bevollmächtigst ${DLG.target.login} (Kennung ${DLG.target.id}) zum Abschließen in ${branches.length === 1 ? "diesem Buch" : "diesen " + branches.length + " Büchern"}:\n\n${branches.join("\n")}\n\nFür jedes Buch gibst du jetzt einen Review mit deinem Token ab. Fortfahren?`)) return;
    DLG.busy = true; S.msg = null; busy("Bevollmächtigung wird erteilt …");
    try { await dlgRun(st.info, DLG.target, branches); DLG.sel = new Set(); S.msg = {kind:"ok", html:"Fertig. Prüfe die Tabelle unten."}; }
    catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; }
    DLG.busy = false; DLG.existing = null; return dlgView();
  }
});
