/* ---------- Bevollmächtigungen: weitere Konten zum Abschließen berechtigen, für mehrere Bücher in einem Lauf (#924) ----------
   Der Eigentümer erteilt Bevollmächtigungen; persönliche Bearbeiter können sie per Issue anfragen. Ersetzt `approval_authority.py delegate` plus einen Review von Hand je Buch (docs/SPEICHERN.md, „Zusätzliche Freigabeberechtigte“).
   Ablauf: Bücher wählen, Zielkonto prüfen (Login und Kennung zur Kontrolle), „Bevollmächtigen“, Sicherheitsabfrage mit der Liste der Bücher. Danach entsteht
   **ein gemeinsamer Träger-PR je Lauf** (leerer Commit auf einem eigenen Branch, nichts am Manuskript) und daran je Buch ein eingereichter COMMENT-Review mit
   genau dem JSON von `delegate`. Der Review wird nur auf den ausdrücklichen Klick des angemeldeten Eigentümers mit dessen Token abgegeben (kein Bot, kein Actions-Token).
   Die Prüfung läuft wie in scripts/approval_authority.py über REST (#918): Review lesen, Verfasser ist Eigentümer, Zustand COMMENTED, Text genau die Bevollmächtigung,
   `updated_at` nicht nach `submitted_at`. Bestehende Bevollmächtigungen stehen als Träger-PRs mit dem Titelanfang DLG_TITLE im Repository und werden daraus gelesen und geprüft.
   Der Träger-PR bleibt offen oder wird geschlossen, aber nie gemergt; die Reviews bleiben auch dann gültig. */
const DLG = {back:null, login:"", target:null, books:null, sel:new Set(), busy:false, result:null, existing:null, scan:null, owner:null, requests:null, request:null, msg:null, groups:new Map(), filter:"", openMem:{}};
const DLG_REQUEST_MAX = 100;   // Bücher je persönlicher Anfrage (ein Issue, fester Vertrag); größere Auswahlen teilt dlgSplit in Gruppen (#1025)
const DLG_WRITE_PAUSE = 1000;  // mindestens 1 s zwischen schreibenden GitHub-Aufrufen (Sekundärlimit)
const DLG_RETRY_MAX = 120;     // längste Wartezeit (Sekunden) bei „Retry-After“, danach Abbruch mit klarer Meldung
const dlgWait = ms => typeof setTimeout === "function" ? new Promise(r => setTimeout(r, ms)) : Promise.resolve();
let DLG_CONTEXT = null;
async function dlgRest(method, path, body){
  const context = DLG_CONTEXT;
  const check = () => { if (context && (context.key !== S.owner + "/" + S.repo || context.token !== token())) throw {message:"Konto oder Repository während des Auftrags geändert. Bitte neu laden."}; };
  check(); const r = await rest(method, path, body); check(); return r;
}
/* Schreibender Aufruf (#1025): Pause vor jedem Schreiben nach dem ersten, bei Rate-Limit mit Retry-After einmal warten und wiederholen
   (eine begrenzte Anfrage wurde von GitHub nicht ausgeführt, die Wiederholung schreibt nichts doppelt). */
let DLG_WROTE = false;
async function dlgWrite(method, path, body){
  if (DLG_WROTE) await dlgWait(DLG_WRITE_PAUSE);
  for (let attempt = 0; ; attempt++){
    try { const r = await dlgRest(method, path, body); DLG_WROTE = true; return r; }
    catch (e){
      const limited = e && (e.status === 429 || e.status === 403 && (e.retryAfter || /rate limit|abuse|secondary/i.test(String(e.message || ""))));
      if (!limited) throw e;
      const sec = Number(e.retryAfter) || 60;
      if (attempt >= 1 || sec > DLG_RETRY_MAX) throw {code:"rate_limit", status:e.status, message:`GitHub hat die Anfragen begrenzt (Wartezeit ${sec} s). Bitte später fortsetzen; schon Geschriebenes bleibt erhalten.`};
      await dlgWait(sec * 1000);
    }
  }
}
const DLG_TITLE = "GhostWriter: Bevollmächtigung";
const DLG_USER = /^[A-Za-z0-9-]{1,39}$/;
const dlgPerson = u => !!u && typeof u === "object" && u.type === "User" && Number.isInteger(u.id) && u.id > 0 && typeof u.login === "string" && /^[A-Za-z0-9-]+$/.test(u.login);
/* Der JSON-Text einer Bevollmächtigung, Schlüsselfolge und Einrückung wie `approval_authority.py delegate` */
const dlgBody = (repoId, user, branch) => JSON.stringify({ghostwriter_delegation:1, repository_id:repoId, delegate_id:user.id, delegate_login:user.login, book_branch:branch, permission:"approve"}, null, 2);
const dlgSame = (a, b) => JSON.stringify(Object.keys(a).sort().map(k => [k, a[k]])) === JSON.stringify(Object.keys(b).sort().map(k => [k, b[k]]));
/* Zwischenspeicher je Lauf (#1055): die Mitgliedschaft eines Verfassers wird einmal je Lauf gelesen, nicht je Buch. Nur Treffer werden gemerkt, ein Lesefehler nie
   (er würde sonst auf alle Bücher durchschlagen). `dlgScope` startet einen frischen Speicher. */
let DLG_OWN = null;
const dlgScope = () => { DLG_OWN = new Map(); };
/* Begrenzte Parallelität (#1055): höchstens `limit` Aufgaben gleichzeitig, Ergebnisse in Eingabereihenfolge; `guard` läuft vor jeder Aufgabe, der erste Abbruch beendet den Lauf. */
const DLG_PARALLEL = 6;
async function dlgPool(items, limit, task, guard){
  const out = new Array(items.length); let next = 0, fail = null;
  const worker = async () => {
    while (!fail && next < items.length){
      const i = next++;
      try { if (guard) guard(); out[i] = await task(items[i], i); } catch (e) { fail = fail || {e}; }
    }
  };
  await Promise.all(Array.from({length:Math.max(1, Math.min(limit, items.length))}, worker));
  if (fail) throw fail.e;
  return out;
}
async function dlgIsOwner(info, user){   // Eigentümer: persönliches Konto, bei Organisationen nur aktiver Inhaber (admin) mit belegbarer Mitgliedschaft
  if (!info || !dlgPerson(user)) return false;
  const o = info.owner || {};
  if (o.type === "User") return user.id === o.id;
  if (o.type === "Organization"){
    const key = o.login + "/" + user.id, own = DLG_OWN;
    if (own && own.has(key)) return own.get(key);
    const p = (async () => {
      try { const m = await dlgRest("GET", `/orgs/${encodeURIComponent(o.login)}/memberships/${encodeURIComponent(user.login)}`); return !!m && m.state === "active" && m.role === "admin" && !!m.user && m.user.id === user.id; }
      catch (e) { if (own) own.delete(key); return false; }
    })();
    if (own) own.set(key, p);
    return p;
  }
  return false;
}
/* Zielkonto: erst /users, sonst nur REST über das Repository (Berechtigung des Mitarbeiters liefert die Kennung); nie aus Eingaben geraten */
async function dlgResolve(login, info){
  login = String(login || "").trim().replace(/^@/, "");
  if (!DLG_USER.test(login)) throw {message:"Das ist kein gültiger GitHub-Login."};
  let u = null;
  try { u = await dlgRest("GET", "/users/" + encodeURIComponent(login)); } catch (e) { u = null; }
  if (!dlgPerson(u)){
    try { const p = await dlgRest("GET", `${repoBase()}/collaborators/${encodeURIComponent(login)}/permission`); u = p && p.user; } catch (e) { u = null; }
  }
  if (!dlgPerson(u) || u.login.toLowerCase() !== login.toLowerCase()) throw {message:"Dieses Konto wurde weder über GitHub noch unter den Mitarbeitenden des Repositorys gefunden. Es muss ein persönliches Konto sein (kein Bot)."};
  if (info && info.owner && info.owner.type === "User" && info.owner.id === u.id) throw {message:"Das ist der Eigentümer; er braucht keine Bevollmächtigung."};
  return {id:u.id, login:u.login, type:u.type};
}
/* Prüfung eines Reviews wie ReviewAuthority.review (#1037): {state, ok, grund, body, review}
   state: "valid" (nachgewiesen gültig), "invalid" (nachweislich ungültig: zurückgenommen, nach dem Absenden bearbeitet, falscher Text/Verfasser/Repository),
   "unverifiable" (nicht prüfbar: fehlende Metadaten, kein Zugang, Netz-/GraphQL-Fehler). `ok` ist nur bei "valid" wahr; fehlende Daten sind nie „gültig“ und nie pauschal „ungültig“. */
const DLG_STATE = {valid:"✓ gültig", invalid:"✗ ungültig", unverifiable:"? nicht prüfbar"};
const dlgGraphqlQuery = `query($id:ID!){node(id:$id){... on PullRequestReview{
  id state body lastEditedAt editor{login ... on User{databaseId}} author{login ... on User{databaseId}}
  commit{oid} pullRequest{number repository{databaseId nameWithOwner}}}}}`;
/* Originalreview über GraphQL wie ReviewAuthority.graphql_original; liefert null (unverändert und stimmig) oder {state, grund} */
function dlgGraphqlOriginal(info, r, pr, nodeId, response){
  const loose = grund => ({state:"unverifiable", grund});
  if (!response || typeof response !== "object" || !response.data || typeof response.data !== "object") return loose("Originalreview-Metadaten fehlen oder sind nicht lesbar");
  if (Array.isArray(response.errors) && response.errors.length || response.errors && !Array.isArray(response.errors)) return loose("GitHub meldet beim Lesen des Originalreviews einen Fehler (Zugriff oder Teilantwort); nicht verifizierbar");
  const node = response.data.node;
  if (!node || typeof node !== "object") return loose("Originalreview nicht lesbar; nicht verifizierbar");
  if (!("lastEditedAt" in node) || !("editor" in node)) return loose("Änderungsangaben des Originalreviews fehlen; nicht verifizierbar");
  const obj = x => x && typeof x === "object" ? x : {}, pull = obj(node.pullRequest), repo = obj(pull.repository), author = obj(node.author);
  let unchanged = node.lastEditedAt === null && node.editor === null;
  if (node.lastEditedAt !== null && node.lastEditedAt !== undefined){
    const ed = Date.parse(node.lastEditedAt), sub = Date.parse(r.submitted_at), editor = obj(node.editor);
    // Eigene Entwurfskorrekturen vor dem ersten Absenden sind zulässig, nachträgliche oder fremde Bearbeitungen nicht.
    unchanged = Number.isFinite(ed) && Number.isFinite(sub) && ed <= sub && editor.databaseId === r.user.id && editor.login === r.user.login;
  }
  if (!unchanged) return {state:"invalid", grund:"Review nach dem Absenden bearbeitet; neu bevollmächtigen"};
  if (node.id !== nodeId || node.body !== r.body || node.state !== r.state || author.databaseId !== r.user.id || author.login !== r.user.login
      || (obj(node.commit)).oid !== r.commit_id || pull.number !== pr || repo.databaseId !== info.id
      || String(repo.nameWithOwner || "").toLowerCase() !== (S.owner + "/" + S.repo).toLowerCase()) return {state:"invalid", grund:"Originalreview weicht vom abgerufenen Review ab (Herkunft nicht eindeutig); neu bevollmächtigen"};
  return null;
}
/* `pre` (#1055, nur Lesen): {review} = schon gelesenes Review aus der Liste (kein GET je Review), {node} = Originalreview aus einer gebündelten GraphQL-Abfrage
   (fehlt es, fragt dlgCheck einzeln). Die Prüfregeln bleiben dieselben. */
async function dlgCheck(info, pr, reviewId, expected, pre){
  const bad = grund => ({state:"invalid", ok:false, grund}), loose = grund => ({state:"unverifiable", ok:false, grund});
  let r = pre && pre.review;
  if (!r){
    try { r = await dlgRest("GET", `${repoBase()}/pulls/${pr}/reviews/${reviewId}`); }
    catch (e) {
      if (e && e.status === 404) return bad("Review nicht mehr vorhanden (zurückgenommen oder gelöscht)");
      if (!e || !e.status && !e.code) throw e;   // Konto-/Repository-Wechsel bricht ab, ist kein Prüfergebnis
      return loose("GitHub-Nachweis nicht abrufbar");
    }
  }
  if (!r || r.id !== reviewId) return bad("Review nicht abgegeben oder nicht zuordenbar");
  if (r.state === "DISMISSED") return bad("Review zurückgenommen");
  if (!["COMMENTED", "APPROVED"].includes(r.state) || !r.submitted_at) return bad("Review nicht abgegeben");
  if (!dlgPerson(r.user) || !/^[0-9a-f]{40}$/.test(String(r.commit_id || "")) || String(r.pull_request_url || "").toLowerCase() !== ("https://api.github.com" + repoBase() + "/pulls/" + pr).toLowerCase()) return bad("Review nicht persönlich oder nicht diesem Träger-PR zuordenbar");
  const sub = Date.parse(r.submitted_at);
  if (!Number.isFinite(sub)) return loose("Absendezeit des Reviews fehlt oder ist unlesbar; nicht verifizierbar");
  // Originalprüfung: GraphQL über die node_id (wie ReviewAuthority); nur ohne erreichbares GraphQL ersatzweise REST mit `updated_at`
  let response = null;
  if (pre && pre.node && typeof r.node_id === "string" && pre.node.id === r.node_id) response = {data:{node:pre.node}};
  else if (typeof r.node_id === "string" && r.node_id){
    try { response = await dlgRest("POST", "/graphql", {query:dlgGraphqlQuery, variables:{id:r.node_id}}); }
    catch (e) { if (!e || !e.status && !e.code) throw e; response = null; }
  }
  if (response){ const o = dlgGraphqlOriginal(info, r, pr, r.node_id, response); if (o) return {state:o.state, ok:false, grund:o.grund}; }
  else {
    if (!r.updated_at) return loose("Änderungszeit des Reviews fehlt und GraphQL ist nicht erreichbar; Originalreview nicht verifizierbar");
    const up = Date.parse(r.updated_at);
    if (!Number.isFinite(up)) return loose("Änderungszeit des Reviews unlesbar; nicht verifizierbar");
    if (up > sub) return bad("Review nach dem Absenden bearbeitet; neu bevollmächtigen");
  }
  let body; try { body = JSON.parse(r.body || ""); } catch (e) { return bad("Review enthält keinen GhostWriter-Nachweis"); }
  if (!body || typeof body !== "object" || Array.isArray(body) || body.ghostwriter_delegation !== 1) return bad("Review enthält keinen GhostWriter-Nachweis");
  if (!dlgSame(body, expected || {ghostwriter_delegation:1, repository_id:info.id, delegate_id:body.delegate_id, delegate_login:body.delegate_login, book_branch:body.book_branch, permission:"approve"})
      || body.repository_id !== info.id || body.permission !== "approve" || !Number.isInteger(body.delegate_id) || typeof body.delegate_login !== "string" || typeof body.book_branch !== "string") return bad("Text entspricht keiner gültigen Bevollmächtigung für dieses Repository");
  if (!(await dlgIsOwner(info, r.user))) return bad("Verfasser des Reviews ist nicht der Eigentümer");
  return {state:"valid", ok:true, grund:"", body, review:r};
}
/* Lauf (#1025, #1055): ein Träger-PR, zuerst alle Reviews schreiben (strikt seriell, Pause zwischen den Schreibaufrufen), danach alle abgegebenen Reviews gesammelt prüfen
   (nur Lesen, höchstens DLG_PARALLEL gleichzeitig, Mitgliedschaft einmal je Lauf). Fortschritt und Teilfehler stehen in DLG.result (`rows`, `written`, `checked`, `phase`);
   `guard` (Konto-/Repository-Prüfung) läuft vor jedem Schreib- und jedem Prüfschritt: bricht sie ab, bleiben die schon abgegebenen Reviews in DLG.result sichtbar,
   nichts wird doppelt geschrieben und die Meldung nennt, wie viele abgegeben und wie viele geprüft sind. */
async function dlgRun(info, user, branches, guard){
  const base = repoBase(), def = info.default_branch; DLG_WROTE = false; dlgScope();
  const ref = await dlgRest("GET", `${base}/git/ref/heads/${encPath(def)}`), head = ref.object.sha;
  const parent = await dlgRest("GET", `${base}/git/commits/${head}`);
  const commit = await dlgWrite("POST", `${base}/git/commits`, {message:`Träger für Bevollmächtigung von ${user.login}\n\nLeerer Commit, nichts am Buch geändert. Nicht mergen.\n\n${GW_PORTS.agent}`, tree:parent.tree.sha, parents:[head]});
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14), branch = `ghostwriter/bevollmaechtigung-${user.login.toLowerCase()}-${stamp}`;
  await dlgWrite("POST", `${base}/git/refs`, {ref:"refs/heads/" + branch, sha:commit.sha}); forgetCommits();
  const prBody = `Träger für Bevollmächtigungen (#924). Die Reviews an diesem Pull Request erteilen dem Konto **${user.login}** das Recht, in den folgenden Büchern abzuschließen. **Nicht mergen**; er enthält keine Änderung am Buch. Schließen ist unschädlich, die Reviews bleiben gültig.\n\n${branches.map(b => "- `" + b + "`").join("\n")}`;
  const mk = async draft => dlgWrite("POST", `${base}/pulls`, {title:`${DLG_TITLE} ${user.login} (${branches.length} ${branches.length === 1 ? "Buch" : "Bücher"})`, head:branch, base:def, body:prBody, draft});
  let pr; try { pr = await mk(true); } catch (e) { if (e && e.status === 422) pr = await mk(false); else throw e; }
  dlgKnownCarrier(pr.number);
  const rows = [], total = branches.length;
  DLG.result = {user, pr:pr.number, url:pr.html_url, rows, total, written:0, checked:0, phase:"write"};
  const where = () => `Es wurden ${DLG.result.written} von ${total} Bevollmächtigungen abgegeben, geprüft sind ${DLG.result.checked}`;
  const stop = e => ({message:`${(e && e.message) || "Abgebrochen"} ${where()}${DLG.result.written < total ? `; die übrigen ${total - DLG.result.written} wurden nicht begonnen` : ""}.`});
  let limited = null;
  for (const b of branches){   // Phase 1: schreiben
    if (guard){ try { guard(); } catch (e) { throw stop(e); } }
    if (typeof busy === "function") busy(`Bevollmächtigung ${rows.length + 1} von ${total} abgegeben …`);
    const row = {branch:b, review:null, ok:false, state:"unverifiable", grund:"Prüfung steht noch aus"}; rows.push(row);
    try {
      const rv = await dlgWrite("POST", `${base}/pulls/${pr.number}/reviews`, {commit_id:commit.sha, body:dlgBody(info.id, user, b), event:"COMMENT"});
      row.review = rv && rv.id; if (!row.review) throw {message:"GitHub hat keine Review-Kennung geliefert"};
      DLG.result.written++;
    } catch (e) {
      row.ok = false; row.state = "invalid"; row.grund = "Review nicht abgegeben: " + errText(e);
      if (e && e.code === "rate_limit"){ limited = e; break; }   // weitere Versuche würden nur erneut warten; schon Geschriebenes bleibt erhalten und wird geprüft
    }
  }
  DLG.result.phase = "check"; dlgScope();
  const written = rows.filter(r => r.review);   // Phase 2: gesammelt prüfen
  try {
    await dlgPool(written, DLG_PARALLEL, async row => {
      if (typeof busy === "function") busy(`Prüfung ${DLG.result.checked + 1} von ${written.length} …`);
      try {
        const c = await dlgCheck(info, pr.number, row.review, JSON.parse(dlgBody(info.id, user, row.branch)));
        row.ok = c.ok; row.state = c.state; row.grund = c.grund;
      } catch (e) {
        if (e && !e.status && !e.code) throw e;   // Konto-/Repository-Wechsel
        row.ok = false; row.state = "unverifiable"; row.grund = "Review abgegeben, Prüfung gescheitert: " + errText(e);
      }
      DLG.result.checked++;
    }, guard);
  } catch (e) { throw stop(e); }
  DLG.result.phase = "done";
  if (limited) throw {code:"rate_limit", status:limited.status, message:`${limited.message} ${where()}; die übrigen ${total - DLG.result.written} wurden nicht abgegeben.`};
  return DLG.result;
}
/* Träger-PRs dieses Geräts (#1055): ein frisch angelegter PR steht in der GitHub-Suche oft erst nach einigen Sekunden; er wird deshalb beim Lesen mit aufgenommen. */
const DLG_KNOWN = new Map();
function dlgKnownCarrier(n){ if (Number.isInteger(n)) DLG_KNOWN.set(S.owner + "/" + S.repo, new Set([...(DLG_KNOWN.get(S.owner + "/" + S.repo) || []), n])); }
/* Bestehende Bevollmächtigungen (#1026, #1055): aus den Träger-PRs des Repositorys (auch aus anderen Läufen und Geräten) lesen und prüfen.
   Träger-PRs findet die Suche über den Titelanfang DLG_TITLE (ein bis wenige Aufrufe, Ergebnis gegen den Titel nachgeprüft). Ist die Suche nicht verfügbar, unvollständig,
   größer als 1000 Treffer oder findet sie nichts, fällt das Lesen auf das Blättern durch alle Pull Requests zurück: seitenweise bis zum Ende, ein Arbeitsschritt liest höchstens
   DLG_PR_PAGES Seiten, danach „Weiterladen“ (kein stilles Limit). Die Prüfung nutzt die Reviews aus der Liste (kein GET je Review), die Originalreviews gebündelt über
   GraphQL `nodes(ids:)` (bis 100 je Abfrage) und höchstens DLG_PARALLEL gleichzeitige Prüfungen. Abruffehler stoppen den Schritt (Ergebnis bleibt sichtbar, `complete` falsch,
   `error` gesetzt); „keine vorhanden“ gilt nur bei vollständigem Lauf ohne Fehler. */
const DLG_PR_PAGES = 5;
const DLG_SEARCH_PAGES = 10;   // die Suche liefert höchstens 1000 Treffer
const dlgScanNew = () => ({prPage:1, queue:[], items:[], complete:false, error:"", prsRead:0, carriers:0, mode:""});
const dlgAbort = e => !!e && !e.status && !e.code && /geändert/.test(String(e.message || ""));   // Konto-/Repository-Wechsel
const dlgGraphqlNodesQuery = dlgGraphqlQuery.replace("query($id:ID!){node(id:$id){", "query($ids:[ID!]!){nodes(ids:$ids){");
/* Träger-PRs per Suche; liefert false, wenn der Rückfall aufs Blättern nötig ist (sc bleibt dann unverändert) */
async function dlgSearchCarriers(sc){
  const found = new Map(); let total = Infinity;
  try {
    for (let page = 1; page <= DLG_SEARCH_PAGES && found.size < total; page++){
      const q = `repo:${S.owner}/${S.repo} is:pr in:title "${DLG_TITLE}"`;
      const r = await dlgRest("GET", `/search/issues?q=${encodeURIComponent(q)}&sort=created&order=desc&per_page=100&page=${page}`);
      if (!r || !Array.isArray(r.items) || r.incomplete_results === true || !Number.isInteger(r.total_count) || r.total_count > 1000) return false;
      total = r.total_count;
      for (const it of r.items) if (it && it.pull_request && Number.isInteger(it.number) && String(it.title || "").startsWith(DLG_TITLE)) found.set(it.number, it);
      if (r.items.length < 100) break;
    }
  } catch (e) { if (dlgAbort(e)) throw e; return false; }
  for (const n of DLG_KNOWN.get(S.owner + "/" + S.repo) || []) if (!found.has(n)) found.set(n, {number:n});
  if (!found.size) return false;   // nichts gefunden: der Suchindex kann hinterherhinken, deshalb einmal gründlich blättern
  sc.mode = "search"; sc.queue.push(...[...found.keys()].sort((x, y) => y - x).map(number => ({number}))); sc.carriers = found.size; sc.prsEnd = true;
  return true;
}
/* Originalreviews gebündelt lesen; liefert Map node_id → Knoten nur für vollständig und fehlerfrei gelesene Knoten (alles andere prüft dlgCheck einzeln wie bisher) */
async function dlgNodes(ids){
  const out = new Map(), uniq = [...new Set(ids)];
  for (let i = 0; i < uniq.length; i += 100){
    const part = uniq.slice(i, i + 100);
    let r; try { r = await dlgRest("POST", "/graphql", {query:dlgGraphqlNodesQuery, variables:{ids:part}}); } catch (e) { if (!e || !e.status && !e.code) throw e; continue; }
    if (!r || typeof r !== "object" || !r.data || !Array.isArray(r.data.nodes) || r.errors) continue;   // Teilantwort oder Fehler: einzeln nachprüfen
    r.data.nodes.forEach((n, k) => { if (n && typeof n === "object" && n.id === part[k]) out.set(n.id, n); });
  }
  return out;
}
async function dlgScanStep(info, sc, maxPages){
  const base = repoBase(); let pages = 0; sc.error = ""; dlgScope();
  try {
    if (!sc.mode && !(await dlgSearchCarriers(sc))) sc.mode = "paging";
    for (;;){
      while (sc.queue.length){   // Träger-PR vollständig lesen: alle Review-Seiten
        const p = sc.queue[0]; sc.reviewPage = sc.reviewPage || 1;
        for (;;){
          const list = await dlgRest("GET", `${base}/pulls/${p.number}/reviews?per_page=100&page=${sc.reviewPage}`);
          if (!Array.isArray(list)) throw {message:`Die Reviews von Pull Request #${p.number} konnten nicht gelesen werden.`};
          const cand = [];
          for (const rv of list){
            let body; try { body = JSON.parse(rv.body || ""); } catch (e) { continue; }
            if (!body || body.ghostwriter_delegation !== 1) continue;
            cand.push({rv, body});
          }
          const nodes = await dlgNodes(cand.filter(c => c.rv.state !== "DISMISSED" && typeof c.rv.node_id === "string").map(c => c.rv.node_id));
          const checked = await dlgPool(cand, DLG_PARALLEL, async ({rv, body}) => {
            const c = rv.state === "DISMISSED" ? {state:"invalid", ok:false, grund:"Review zurückgenommen"} : await dlgCheck(info, p.number, rv.id, null, {review:rv, node:nodes.get(rv.node_id)});
            return {pr:p.number, review:rv.id, login:String(body.delegate_login || ""), branch:String(body.book_branch || ""), ok:c.ok, state:c.state, grund:c.grund, date:String(rv.submitted_at || "").slice(0, 10)};
          });
          sc.items.push(...checked);
          if (list.length < 100) break;
          sc.reviewPage++;
        }
        sc.queue.shift(); sc.reviewPage = 0;
      }
      if (sc.prsEnd){ sc.complete = true; return sc; }
      if (pages >= (maxPages || DLG_PR_PAGES)) return sc;   // Schritt zu Ende, es gibt mehr zu lesen
      const prs = await dlgRest("GET", `${base}/pulls?state=all&per_page=100&page=${sc.prPage}`);
      if (!Array.isArray(prs)) throw {message:"Die Pull Requests konnten nicht gelesen werden."};
      pages++; sc.prPage++; sc.prsRead += prs.length;
      const carriers = prs.filter(p => String(p.title || "").startsWith(DLG_TITLE)); sc.carriers += carriers.length; sc.queue.push(...carriers);
      if (prs.length < 100) sc.prsEnd = true;
    }
  } catch (e) {
    if (dlgAbort(e)) throw e;   // Konto-/Repository-Wechsel: abbrechen, nichts anzeigen
    sc.error = errText(e); sc.complete = false; return sc;
  }
}
async function dlgExisting(info, sc){
  sc = sc || dlgScanNew(); await dlgScanStep(info, sc);
  const out = sc.items.slice(); out.complete = sc.complete; out.error = sc.error; out.scan = sc; return out;
}
function dlgLogins(items){   // Konten in der Reihenfolge ihres ersten Auftretens
  const map = new Map(); items.forEach(x => { const k = String(x.login || "?").toLowerCase(); if (!map.has(k)) map.set(k, {login:x.login || "?", items:[]}); map.get(k).items.push(x); });
  return [...map.values()];
}
const dlgAttach = r => `--delegation-pull-request ${r.pr} --delegation-review-id ${r.review}`;
const dlgBooks = () => ((S.lib && S.lib.books) || []).filter(b => b && b.branch).map(b => ({branch:b.branch, title:b.title_short || b.title || b.branch}));
/* ---------- Baum nach Serien (#1058): Auswahl, Ergebnis des Laufs und bestehende Bevollmächtigungen ----------
   Ordner je Serie (Titel und Reihenfolge der Bände aus library.json), Bücher ohne Serie in „Einzelne Bücher“, Branches außerhalb des Regals in „Nicht mehr im Regal“.
   Auf-/Zu-Zustand wie im Bücherregal gemerkt (`gw.dlg.<Bereich>.<Ordner>`); die Auswahl wird an Ort und Stelle aktualisiert, die Ansicht dabei nicht neu gebaut. */
function dlgSeriesIndex(){
  const lib = S.lib || {}, list = lib.series || [], map = new Map();
  list.forEach(s => (s.volumes || []).forEach((b, i) => { if (!map.has(b)) map.set(b, {id:s.id, title:s.title || s.id, pos:i}); }));
  (lib.books || []).forEach(b => { if (b && b.branch && b.series && !map.has(b.branch)){ const s = list.find(x => x.id === b.series); map.set(b.branch, {id:b.series, title:(s && s.title) || b.series, pos:9999}); } });
  return map;
}
const DLG_SINGLE = "_einzeln", DLG_GONE = "_alt";
function dlgGroups(items){   // items mit `branch`; liefert [{id, title, items}] in der Reihenfolge der Serien, dann Einzelne, dann Nicht mehr im Regal
  const idx = dlgSeriesIndex(), shelf = new Set(((S.lib && S.lib.books) || []).filter(b => b && b.branch).map(b => b.branch)), order = ((S.lib && S.lib.series) || []).map(s => s.id), map = new Map();
  items.forEach((it, n) => {
    const s = idx.get(it.branch), id = s ? s.id : (!shelf.size || shelf.has(it.branch) ? DLG_SINGLE : DLG_GONE);
    if (!map.has(id)) map.set(id, {id, title:s ? s.title : id === DLG_SINGLE ? "Einzelne Bücher" : "Nicht mehr im Regal", items:[]});
    map.get(id).items.push({it, pos:s ? s.pos : 0, n});
  });
  const rank = id => id === DLG_SINGLE ? 1e6 : id === DLG_GONE ? 1e6 + 1 : (order.indexOf(id) < 0 ? 1e5 : order.indexOf(id));
  return [...map.values()].sort((a, b) => rank(a.id) - rank(b.id)).map(g => ({id:g.id, title:g.title, items:g.items.sort((a, b) => a.pos - b.pos || a.n - b.n).map(x => x.it)}));
}
function dlgOpenState(key, dflt){
  const v = typeof store !== "undefined" && store && typeof store.get === "function" ? store.get("gw.dlg." + key) : DLG.openMem[key];
  return v == null ? dflt : v === "1";
}
function dlgOpenSet(key, open){ DLG.openMem[key] = open ? "1" : "0"; if (typeof store !== "undefined" && store && typeof store.set === "function") store.set("gw.dlg." + key, open ? "1" : "0"); }
const dlgFolder = (key, dflt, summary, inner, extra, pad) => `<details data-dlg-f="${esc(key)}" ${extra || ""} ${dlgOpenState(key, dflt) ? "open" : ""} style="margin:6px 0 6px ${pad || 0}px"><summary style="cursor:pointer">${summary}</summary><div style="margin:4px 0 4px 18px">${inner}</div></details>`;
const dlgBookCount = n => n + (n === 1 ? " Buch" : " Bücher");
/* Bücher, für die das gewählte Zielkonto schon gültig bevollmächtigt ist (aus dem bisher gelesenen Bestand) */
function dlgDoneSet(){
  const t = DLG.target && String(DLG.target.login || "").toLowerCase();
  return new Set(t ? (DLG.existing || []).filter(x => x.ok && String(x.login).toLowerCase() === t).map(x => x.branch) : []);
}
function dlgSelTree(){
  const done = dlgDoneSet(), groups = dlgGroups(DLG.books); DLG.groups = new Map(groups.map(g => [g.id, g.items.map(b => b.branch)]));
  const row = (b, g) => `<label data-dlg-row="1" data-t="${esc((b.title + " " + b.branch + " " + g.title).toLowerCase())}" style="display:block;margin:4px 0"><input type="checkbox" data-act="dlg-book" data-b="${esc(b.branch)}" ${DLG.sel.has(b.branch) ? "checked" : ""}> ${esc(b.title)} <span class="dim">${esc(b.branch)}</span>${done.has(b.branch) ? ' <span class="dim">· ✓ schon bevollmächtigt</span>' : ""}</label>`;
  return `<div class="row" style="gap:8px;margin:6px 0;flex-wrap:wrap"><button class="btn" data-act="dlg-all">Alle wählen</button><button class="btn" data-act="dlg-none">Keines</button><input class="in" id="dlgFilter" style="flex:1 1 200px" placeholder="Bücher nach Titel filtern" value="${esc(DLG.filter)}" autocomplete="off" aria-label="Bücher filtern"></div>
    <div id="dlgBooks">${groups.map(g => { const n = g.items.filter(b => DLG.sel.has(b.branch)).length;
      return dlgFolder("sel." + g.id, false, `<input type="checkbox" data-act="dlg-folder" data-f="${esc(g.id)}" ${n && n === g.items.length ? "checked" : ""} aria-label="Alle Bände von ${esc(g.title)} wählen"> <b>${esc(g.title)}</b> <span class="dim" data-dlg-n="${esc(g.id)}">${n} / ${g.items.length} gewählt</span>`, g.items.map(b => row(b, g)).join(""), 'data-dlg-sel="1"'); }).join("")}</div>`;
}
const dlgReqNote = () => DLG.sel.size > DLG_REQUEST_MAX ? `<p class="note info">${DLG.sel.size} Bücher gewählt: Das sind ${dlgSplit([...DLG.sel]).length} getrennte Anfragen (${dlgSizes(DLG.sel.size)} Bücher), die nacheinander angelegt werden.</p>` : "";
/* Auswahl an Ort und Stelle nachführen (Haken, Ordner-Haken keins/einige/alle, Zähler, Knöpfe): kein Neuaufbau, Scrollposition und Auf-/Zu-Zustand bleiben. Liefert false ohne DOM. */
function dlgSelRefresh(){
  const app = $("app"); if (!app || typeof app.querySelectorAll !== "function") return false;
  app.querySelectorAll('input[data-act="dlg-book"]').forEach(i => { i.checked = DLG.sel.has(i.dataset.b); });
  app.querySelectorAll('input[data-act="dlg-folder"]').forEach(i => { const bs = DLG.groups.get(i.dataset.f) || [], n = bs.filter(b => DLG.sel.has(b)).length; i.checked = n > 0 && n === bs.length; i.indeterminate = n > 0 && n < bs.length; });
  app.querySelectorAll("[data-dlg-n]").forEach(e => { const bs = DLG.groups.get(e.dataset.dlgN) || []; e.textContent = `${bs.filter(b => DLG.sel.has(b)).length} / ${bs.length} gewählt`; });
  app.querySelectorAll("[data-dlg-count]").forEach(e => { e.textContent = DLG.sel.size ? dlgBookCount(DLG.sel.size) + " gewählt" : "Kein Buch gewählt"; });
  app.querySelectorAll('[data-act="dlg-go"]').forEach(e => { e.disabled = !(DLG.target && DLG.sel.size && !DLG.busy); });
  app.querySelectorAll('[data-act="dlg-request"]').forEach(e => { e.disabled = !(DLG.sel.size && !DLG.busy); });
  app.querySelectorAll("[data-dlg-reqnote]").forEach(e => { e.innerHTML = dlgReqNote(); });
  return true;
}
function dlgFilterApply(){
  const app = $("app"); if (!app || typeof app.querySelectorAll !== "function") return;
  const q = String(DLG.filter || "").trim().toLowerCase();
  app.querySelectorAll("[data-dlg-row]").forEach(r => { r.hidden = !!q && !String(r.dataset.t || "").includes(q); });
  app.querySelectorAll("details[data-dlg-sel]").forEach(d => {
    const any = [...d.querySelectorAll("[data-dlg-row]")].some(r => !r.hidden);
    d.hidden = !!q && !any;
    if (q && any){ if (!d.open){ d.dataset.dlgForced = "1"; d.open = true; } }
    else if (d.dataset.dlgForced){ delete d.dataset.dlgForced; d.open = dlgOpenState(d.dataset.dlgF, false); }
  });
}
const dlgVisible = branches => {   // bei aktivem Filter nur die sichtbaren Bücher
  const app = $("app"), q = String(DLG.filter || "").trim();
  if (!q || !app || typeof app.querySelectorAll !== "function") return branches;
  const hidden = new Set([...app.querySelectorAll("[data-dlg-row][hidden] input[data-b]")].map(i => i.dataset.b));
  return branches.filter(b => !hidden.has(b));
};
function dlgSelect(branches, on){ branches.forEach(b => on ? DLG.sel.add(b) : DLG.sel.delete(b)); DLG.login = ($("dlgLogin") || {}).value || DLG.login; if (!dlgSelRefresh()) return dlgView(); }
/* Offene Anfragen (#924, Stufe 2): ausschließlich persönliche Konten und Buch-Kennungen, kein Buchtext. */
const DLG_REQUEST_LABEL = "ghostwriter:bevollmaechtigung";
const DLG_REQUEST_TITLE = "GhostWriter: Bevollmächtigung anfragen";
const dlgRequestBody = (info, me, branches) => "Bitte um das Recht zum Abschließen in den genannten Büchern. Diese Anfrage erteilt keine Bevollmächtigung.\n\n```json\n" + JSON.stringify({ghostwriter_delegation_request:1, repository_id:info.id, requester_id:me.id, requester_login:me.login, book_branches:branches, permission:"approve"}, null, 2) + "\n```\n";
const dlgIssuesError = e => e && [401, 403, 404].includes(e.status) ? "Anfragen nicht verfügbar: Der GitHub-Zugang braucht Issues mit Lesen und Schreiben; Issues müssen im Repository eingeschaltet sein. " + (e.status === 403 ? "GitHub hat den Zugriff verweigert." : "Bitte Zugang und Repository prüfen.") : errText(e);
function dlgRequestParse(info, issue){
  if (!issue || issue.pull_request || issue.state !== "open" || !Number.isInteger(issue.number) || !dlgPerson(issue.user)
      || !(issue.labels || []).some(l => (typeof l === "string" ? l : l.name) === DLG_REQUEST_LABEL)) throw {message:"Keine offene persönliche Bevollmächtigungsanfrage mit dem vorgesehenen Label."};
  const match = /\n```json\n([\s\S]+)\n```\n$/.exec(issue.body || ""); let d;
  try { d = match && JSON.parse(match[1]); } catch (e) {}
  if (!d || d.ghostwriter_delegation_request !== 1 || d.repository_id !== info.id || d.requester_id !== issue.user.id
      || d.requester_login !== issue.user.login || d.permission !== "approve" || !Array.isArray(d.book_branches) || !d.book_branches.length
      || d.book_branches.length > 100 || d.book_branches.some(b => typeof b !== "string") || new Set(d.book_branches).size !== d.book_branches.length
      || issue.body !== dlgRequestBody(info, issue.user, d.book_branches)) throw {message:"Anfrage entspricht nicht der festen Vorlage oder das Zielkonto stimmt nicht mit dem GitHub-Verfasser überein."};
  return {number:issue.number, body:issue.body, user:issue.user, branches:d.book_branches, url:issue.html_url};
}
/* Auswahl prüfen (#1025): nicht leer, eindeutig, jedes Buch in der frischen Bibliothek bzw. als vorhandener buch/-Branch. Eine Mengenobergrenze gibt es hier nicht;
   die Größe einer einzelnen Anfrage (DLG_REQUEST_MAX) regelt dlgSplit, der direkte Eigentümerlauf verarbeitet die ganze Auswahl seriell. */
async function dlgValidateBooks(info, branches){
  if (!Array.isArray(branches) || !branches.length) throw {message:"Es ist kein Buch gewählt."};
  const dup = branches.filter((b, i) => branches.indexOf(b) !== i);
  if (dup.length) throw {message:`Die Auswahl enthält ein Buch mehrfach: ${[...new Set(dup)].slice(0, 5).join(", ")}.`};
  const f = await GW_PORTS.git.getFile("library.json", info.default_branch), lib = JSON.parse(f.text), known = new Set((lib.books || []).map(b => b.branch));
  // #1019: Ein neu angelegtes Buch steht erst nach „Bücherregal aktualisieren“ in library.json; ein vorhandener buch/-Branch genügt (Ref-Prüfung unten).
  const missing = branches.filter(b => !known.has(b) && !/^buch\/[^\s]+$/.test(String(b)));
  if (missing.length) throw {message:`Kein vorhandenes Buch: ${missing.join(", ")}. Die Bibliothek hat sich geändert; bitte neu laden.`};
  const alive = await dlgPool(branches, DLG_PARALLEL, async b => {   // nur Lesen: begrenzt parallel (#1055), Reihenfolge der Meldung bleibt die der Auswahl
    let r = null;
    try { r = await dlgRest("GET", `${repoBase()}/git/ref/heads/${encPath(b)}`); } catch (e) { if (!e || e.status !== 404) throw e; }
    return !!r && !!r.object && /^[0-9a-f]{40}$/.test(r.object.sha || "");
  });
  const gone = branches.filter((_, i) => !alive[i]);
  if (gone.length) throw {message:`Buch-Branch nicht mehr vorhanden: ${gone.join(", ")}. Bitte neu laden.`};
}
/* Auswahl in disjunkte Gruppen für einzelne persönliche Anfragen teilen (100 + 40 bei 140 Büchern) */
function dlgSplit(branches){ const out = []; for (let i = 0; i < branches.length; i += DLG_REQUEST_MAX) out.push(branches.slice(i, i + DLG_REQUEST_MAX)); return out; }
const dlgSizes = n => dlgSplit(Array.from({length:n}, (_, i) => i)).map(g => g.length).join(" + ");
async function dlgWithActor(st, run){
  const a = await GW_PORTS.git.account({fresh:true});
  if (!dlgPerson(st.me) || a.user_id !== st.me.id || st.token !== token() || st.key !== S.owner + "/" + S.repo) throw {message:"Das angemeldete Konto oder Repository hat sich geändert. Bitte neu laden."};
  return GW_PORTS.git.withAccount(a, async guard => {
    if (DLG_CONTEXT) throw {message:"Es wird bereits eine Bevollmächtigung bearbeitet. Bitte kurz warten."};
    const check = () => { guard(); if (st.key !== S.owner + "/" + S.repo) throw {message:"Repository geändert. Bitte neu laden."}; };
    DLG_CONTEXT = {key:st.key, token:st.token};
    try { check(); return await run(check); } finally { DLG_CONTEXT = null; }
  });
}
async function dlgCreateRequest(){
  const st = await dlgState(true), branches = [...DLG.sel];
  if (!dlgPerson(st.me) || st.owner || !st.info || !(st.info.permissions || {}).push) throw {message:"Nur ein angemeldetes persönliches Bearbeiter-Konto mit GitHub-Schreibrecht kann eine eigene Anfrage stellen."};
  return dlgWithActor(st, async guard => {
    await dlgValidateBooks(st.info, branches); guard();
    const groups = dlgSplit(branches);
    if (groups.length > 1 && !confirm(`${branches.length} Bücher passen nicht in eine Anfrage (höchstens ${DLG_REQUEST_MAX}). Es werden ${groups.length} getrennte Anfragen angelegt (${groups.map(g => g.length).join(" + ")} Bücher), nacheinander und je mit Pause. Fortfahren?`)) return [];
    guard(); DLG_WROTE = false;
    try { await dlgRest("GET", `${repoBase()}/labels/${encodeURIComponent(DLG_REQUEST_LABEL)}`); }
    catch (e){
      if (!e || e.status !== 404) throw e;
      try { await dlgWrite("POST", `${repoBase()}/labels`, {name:DLG_REQUEST_LABEL, color:"5319e7", description:"GhostWriter: persönliche Anfrage zum Abschließen in Büchern"}); }
      catch (x){ if (!x || x.status !== 422) throw x; await dlgRest("GET", `${repoBase()}/labels/${encodeURIComponent(DLG_REQUEST_LABEL)}`); }
    }
    const created = [];
    for (const [i, group] of groups.entries()){
      try {
        const issue = await dlgWrite("POST", `${repoBase()}/issues`, {title:`${DLG_REQUEST_TITLE}: ${st.me.login}`, body:dlgRequestBody(st.info, st.me, group), labels:[DLG_REQUEST_LABEL]});
        guard(); created.push(issue);
      } catch (e){
        if (!created.length) throw e;
        const rest = groups.slice(i).flat(); DLG.sel = new Set(rest);   // Auswahl auf die noch fehlenden Bücher beschränken: bereits angelegte Gruppen nicht wiederholen
        throw {message:`Anfrage ${i + 1} von ${groups.length} gescheitert (${dlgIssuesError(e)}). Angelegt: ${created.map(x => "#" + x.number).join(", ")}. Noch offen: ${rest.length} Bücher; sie bleiben gewählt.`};
      }
    }
    return created;
  });
}
async function dlgRequests(info){
  const out = [];
  for (let page = 1; ; page++){
    const list = await dlgRest("GET", `${repoBase()}/issues?state=open&labels=${encodeURIComponent(DLG_REQUEST_LABEL)}&per_page=100&page=${page}`);
    if (!Array.isArray(list)) throw {message:"Die offenen Anfragen konnten nicht gelesen werden."};
    for (const issue of list){ if (issue.pull_request) continue;
      try { out.push({...dlgRequestParse(info, issue), ok:true}); } catch (e) { out.push({number:issue.number, ok:false, why:e.message}); }
    }
    if (list.length < 100) return out;
  }
}
async function dlgUseRequest(number){
  const st = await dlgState(true); if (!st.owner) throw {message:"Nur der Eigentümer darf Anfragen in eine Bevollmächtigung übernehmen."};
  return dlgWithActor(st, async guard => {
    const req = dlgRequestParse(st.info, await dlgRest("GET", `${repoBase()}/issues/${number}`));
    const person = await dlgResolve(req.user.login, st.info); if (person.id !== req.user.id) throw {message:"Die Kennung des anfragenden Kontos stimmt nicht mehr überein."};
    await dlgValidateBooks(st.info, req.branches); guard();
    DLG.request = req; DLG.target = person; DLG.login = person.login; DLG.sel = new Set(req.branches); DLG.result = null;
    return req;
  });
}
async function dlgFinishRequest(info, req, result, owner){
  // Teilweise oder fehlerhafte Läufe bleiben offen; gültige Nachweise werden vor dem Abschluss erneut gelesen.
  if (!result || result.user.id !== req.user.id || !result.rows.length || result.rows.some(r => !r.ok)
      || req.branches.some(b => !result.rows.some(r => r.branch === b && r.ok))) return false;
  const unchanged = async () => {
    const now = dlgRequestParse(info, await dlgRest("GET", `${repoBase()}/issues/${req.number}`));
    if (now.body !== req.body || now.user.id !== req.user.id) throw {message:"Die Anfrage wurde inzwischen geändert. Sie bleibt offen; bitte erneut prüfen."};
  };
  await unchanged(); await dlgValidateBooks(info, req.branches);
  const validReviews = async () => {
    dlgScope();
    for (const b of req.branches){ const r = result.rows.find(r => r.branch === b); const c = await dlgCheck(info, result.pr, r.review, JSON.parse(dlgBody(info.id, result.user, b))); if (!c.ok) throw {message:"Anfrage bleibt offen" + (c.state === "unverifiable" ? " (nicht prüfbar, kein Nachweis für ungültig)" : "") + ": " + c.grund}; }
  };
  await validReviews();
  const body = `Bevollmächtigung für ${result.user.login} (GitHub-Kennung ${result.user.id}) geprüft.\n\n` + req.branches.map(b => { const r = result.rows.find(r => r.branch === b), ticks = "`".repeat(1 + Math.max(0, ...(b.match(/`+/g) || []).map(x => x.length))); return `- ${ticks} ${b} ${ticks}: [Review ${r.review}](https://github.com/${S.owner}/${S.repo}/pull/${result.pr}#pullrequestreview-${r.review})`; }).join("\n") + `\n\n<!-- ghostwriter-delegation-result:${result.pr} -->`;
  let found = false;
  for (let page = 1; ; page++){
    const list = await dlgRest("GET", `${repoBase()}/issues/${req.number}/comments?per_page=100&page=${page}`);
    if (!Array.isArray(list)) throw {message:"Ergebniskommentare nicht lesbar; die Anfrage bleibt offen."};
    found = list.some(c => c.user && c.user.id === owner.id && c.body === body); if (found || list.length < 100) break;
  }
  if (!found) await dlgRest("POST", `${repoBase()}/issues/${req.number}/comments`, {body});
  // Zwischen Ergebnis und Abschluss können Reviews zurückgezogen werden; dann bleibt die Anfrage offen.
  await unchanged(); await validReviews(); await unchanged();
  await dlgRest("PATCH", `${repoBase()}/issues/${req.number}`, {state:"closed", state_reason:"completed"});
  return true;
}
async function dlgGrant(){
  const st = await dlgState(true), target = DLG.target, req = DLG.request, branches = [...DLG.sel];
  if (!st.owner || !target || !branches.length) throw {message:"Nur der angemeldete Eigentümer darf ein geprüftes Zielkonto bevollmächtigen."};
  const person = await dlgResolve(target.login, st.info); if (person.id !== target.id) throw {message:"Die Kennung des Zielkontos hat sich geändert. Bitte neu prüfen."};
  await dlgValidateBooks(st.info, branches);
  if (req){ const current = dlgRequestParse(st.info, await dlgRest("GET", `${repoBase()}/issues/${req.number}`)); if (current.body !== req.body || req.user.id !== target.id) throw {message:"Anfrage oder Zielkonto geändert. Bitte die Anfrage erneut übernehmen."}; }
  if (!confirm(`Du bevollmächtigst ${person.login} (Kennung ${person.id}) zum Abschließen in ${branches.length === 1 ? "diesem Buch" : "diesen " + branches.length + " Büchern"}:\n\n${(branches.length > 15 ? branches.slice(0, 10).concat(`… und ${branches.length - 10} weitere`) : branches).join("\n")}\n\nFür jedes Buch gibst du jetzt einen Review mit deinem Token ab${branches.length > 20 ? " (nacheinander, mit Pause; das dauert einige Minuten)" : ""}.${req ? " Die unveränderte Anfrage wird nach vollständig gültigen Nachweisen kommentiert und geschlossen; bei Fehlern oder einer Teilmenge bleibt sie offen." : ""} Fortfahren?`)) return;
  DLG.busy = true; S.msg = null; busy("Bevollmächtigung wird erteilt …");
  await dlgWithActor(st, async guard => {
    if (req){ const current = dlgRequestParse(st.info, await dlgRest("GET", `${repoBase()}/issues/${req.number}`)); if (current.body !== req.body) throw {message:"Die Anfrage wurde inzwischen geändert. Bitte erneut prüfen."}; }
    const result = await dlgRun(st.info, person, branches, guard); guard();
    const closed = req ? await dlgFinishRequest(st.info, req, result, st.me) : false;
    DLG.sel = new Set(); DLG.requests = null;
    const allOk = result.rows.every(r => r.ok), loose = result.rows.some(r => r.state === "unverifiable");
    S.msg = {kind:allOk && (!req || closed) ? "ok" : "warn", html:closed ? "Bevollmächtigungen geprüft; Anfrage kommentiert und geschlossen." : req ? "Anfrage bleibt offen: nicht alle angefragten Bücher sind in diesem Lauf gültig bevollmächtigt" + (loose ? " (mindestens eines ist nicht prüfbar; „Neu lesen“ prüft erneut, ohne neue Reviews abzugeben)" : "") + ". Prüfe die Tabelle unten." : allOk ? "Fertig. Prüfe die Tabelle unten." : "Nicht alle Bevollmächtigungen sind gültig" + (loose ? "; nicht prüfbare Einträge lassen sich über „Neu lesen“ erneut prüfen, ohne neue Reviews abzugeben" : "") + ". Prüfe die Tabelle unten."};
    if (closed) DLG.request = null;
  });
}
async function dlgState(fresh){   // Eigentümer-Nachweis gilt nur für dieses Konto und dieses Repository.
  const key = S.owner + "/" + S.repo, t = token();
  if (DLG.owner && (DLG.owner.key !== key || DLG.owner.token !== t)){
    DLG.target = null; DLG.login = ""; DLG.sel = new Set(); DLG.request = null; DLG.requests = null; DLG.result = null; DLG.existing = null;
  }
  if (!fresh && DLG.owner && DLG.owner.key === key && DLG.owner.token === t) return DLG.owner;
  const st = {key, token:t, info:null, me:null, owner:false};
  if (S.owner && t){
    try { st.info = await GW_PORTS.git.repoInfo(S.owner, S.repo); st.me = await dlgRest("GET", "/user"); st.owner = await dlgIsOwner(st.info, st.me); } catch (e) { st.error = errText(e); }
  }
  if (token() !== t || key !== S.owner + "/" + S.repo) return {key, token:t, info:null, me:null, owner:false, error:"Konto oder Repository geändert; bitte neu laden."};
  DLG.owner = st; return st;
}
async function dlgSync(){
  const b = $("delegbtn"); if (!b) return;
  if (!S.owner || !token()){ b.hidden = true; return; }
  const st = await dlgState(); b.hidden = !dlgPerson(st.me) || !st.info || (!st.owner && !(st.info.permissions || {}).push);
  b.title = st.owner ? "Bevollmächtigungen" : "Bevollmächtigung anfragen"; b.setAttribute("aria-label", b.title);
}
/* Q118 (#964): Ist das Konto des Eigentümers auf diesem Gerät gespeichert (konten-web.js) und nicht aktiv, bietet die Ansicht den Wechsel an. Nur Login und Kennung, nie der Token. */
function dlgOwnerAccount(info){
  const o = info && info.owner; if (!o || o.type !== "User" || !Number.isSafeInteger(o.id) || typeof accPublic !== "function") return null;
  return accPublic().find(a => a.user_id === o.id && !a.active) || null;
}
async function dlgView(){
  if (!DLG.back || S.view !== "deleg") DLG.back = {view:S.view || "connect", arg:S.view === "section" ? S.sec && S.sec.id : S.chap};
  S.view = "deleg"; crumbs(); busy("Bevollmächtigungen werden gelesen …");
  const st = await dlgState(), head = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:var(--font-20)">Bevollmächtigungen</b><button class="btn" data-act="dlg-back">Zurück</button></div>`;
  if (!S.owner || !token()){ $("app").innerHTML = `<div class="one">${head}<p class="dim">Zuerst anmelden und ein Repository öffnen.</p></div>`; return; }
  DLG.books = dlgBooks();
  const books = DLG.books.length ? dlgSelTree()
    : '<p class="dim">Diese Bibliothek hat keine Bücher in <code>library.json</code>.</p>';
  if (!st.owner){
    const may = dlgPerson(st.me) && st.info && (st.info.permissions || {}).push;
    const ow = dlgOwnerAccount(st.info), sw = ow ? `<p><button class="btn pri" data-act="dlg-switch-owner" data-id="${ow.user_id}">Zum Eigentümer-Konto wechseln (${esc(ow.login)})</button> <span class="dim">Ohne Abmelden; die Ansicht lädt danach neu.</span></p>` : "";
    $("app").innerHTML = `<div class="one">${head}${msgBox()}<section class="card"><p>Du bist als <b>${esc((st.me && st.me.login) || "unbekannt")}</b>${dlgPerson(st.me) ? ` (GitHub-Kennung ${st.me.id})` : ""} angemeldet. Nur der Eigentümer darf bevollmächtigen; Weiterdelegation ist nicht möglich.</p>${sw}${may ? `<b>Bücher für deine eigene Anfrage wählen</b>${books}<button class="btn pri" data-act="dlg-request" ${DLG.sel.size && !DLG.busy ? "" : "disabled"}>Anfrage an den Eigentümer senden</button><div data-dlg-reqnote="1">${dlgReqNote()}</div><p class="dim">Legt ein Issue mit deiner bestätigten GitHub-Kennung und den gewählten Buchbranches an. Kein Buchtext, keine Bevollmächtigung. Der Zugang braucht zusätzlich Issues mit Lesen und Schreiben.</p>` : `<p class="dim">${esc(st.error || "Ein persönliches GitHub-Konto mit Schreibrecht am Repository ist erforderlich. Bitte Anmeldung und Zugriff prüfen.")}</p>`}</section></div>`; return;
  }
  if (DLG.requests === null){ try { DLG.requests = await dlgRequests(st.info); DLG.requestsError = ""; } catch (e) { DLG.requests = []; DLG.requestsError = dlgIssuesError(e); } }
  if (DLG.existing === null){ DLG.existingErr = ""; DLG.scan = dlgScanNew(); try { DLG.existing = await dlgExisting(st.info, DLG.scan); } catch (e) { DLG.existing = []; DLG.existingErr = errText(e); } }
  const requests = `<section class="card"><b>Offene Anfragen</b>${DLG.requestsError ? `<p class="dim">${esc(DLG.requestsError)}</p>` : ""}${(DLG.requests || []).length ? (DLG.requests || []).map(r => `<div style="margin-top:8px">Anfrage #${r.number}: ${r.ok ? `<b>${esc(r.user.login)}</b> (Kennung ${r.user.id}), ${r.branches.length} ${r.branches.length === 1 ? "Buch" : "Bücher"} <button class="btn" data-act="dlg-use-request" data-n="${r.number}">Konto und Bücher übernehmen</button>` : `<span class="dim">Nicht verwendbar: ${esc(r.why)}</span>`}</div>`).join("") : '<p class="dim">Keine offenen Anfragen gefunden.</p>'}${DLG.request ? `<p class="note info">Anfrage #${DLG.request.number} zur Prüfung übernommen. Erst „Bevollmächtigen“ und die Sicherheitsabfrage geben Reviews ab. Nach vollständig gültigen Nachweisen wird die unveränderte Anfrage kommentiert und geschlossen.</p>` : ""}</section>`;
  const target = DLG.target ? `<div class="note ok" style="margin-top:8px">Zielkonto: <b>${esc(DLG.target.login)}</b>, GitHub-Kennung <code>${DLG.target.id}</code>. Bitte mit dem gewünschten Konto vergleichen.</div>` : "";
  const form = `<section class="card"><b>1. Bücher wählen</b>${books}<b style="display:block;margin-top:14px">2. Zielkonto</b>
    <form id="fDlgTarget" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><input class="in" id="dlgLogin" style="flex:1 1 220px" placeholder="GitHub-Login des Bevollmächtigten" value="${esc(DLG.login)}" autocomplete="off"><button class="btn">Konto prüfen</button></form>${target}
    <div style="margin-top:14px"><button class="btn pri" data-act="dlg-go" ${DLG.target && DLG.sel.size && !DLG.busy ? "" : "disabled"}>Bevollmächtigen</button> <span class="dim" data-dlg-count="1">${DLG.sel.size ? dlgBookCount(DLG.sel.size) + " gewählt" : "Kein Buch gewählt"}</span></div>
    <p class="dim" style="margin:8px 0 0;font-size:var(--font-12)">Beim Klick gibst du für jedes gewählte Buch einen Review mit deinem Token ab. Er erteilt dem Konto das Recht, in genau diesem Buch abzuschließen (weiterdelegieren geht nicht). Dazu entsteht ein Träger-PR ohne Änderung am Buch; bitte nicht mergen.</p></section>`;
  const res = DLG.result ? `<section class="card"><b>Ergebnis für ${esc(DLG.result.user.login)}</b> <span class="dim">· Träger-PR <a href="${esc(DLG.result.url || "#")}" target="_blank" rel="noopener">#${DLG.result.pr}</a></span>
    <p class="dim" style="margin:6px 0">${DLG.result.written === undefined ? "" : `${DLG.result.written} von ${DLG.result.total} abgegeben · ${DLG.result.checked} von ${DLG.result.written} geprüft${DLG.result.phase === "done" ? "" : " (läuft oder abgebrochen)"}`}</p>
    ${dlgGroups(DLG.result.rows).map(g => { const bad = g.items.filter(r => !r.ok).length;
      return dlgFolder("res." + g.id, bad > 0, `<b>${esc(g.title)}</b> <span class="dim">${dlgBookCount(g.items.length)}${bad ? ` · ${bad} mit Problem` : " · alle gültig"}</span>${bad ? ' <span title="Probleme">⚠</span>' : ""}`, `<table class="kv"><tr><th>Buch</th><th>Review</th><th>Prüfung</th></tr>${g.items.map(r => `<tr><td>${esc(r.branch)}</td><td>${r.review ? "#" + r.review : "–"}</td><td>${r.ok ? DLG_STATE.valid : (DLG_STATE[r.state] || DLG_STATE.invalid) + " " + esc(r.grund)}${r.ok ? `<div class="dim">Beim Nachweis: <code>${esc(dlgAttach({pr:DLG.result.pr, review:r.review}))}</code> <button class="btn" data-act="dlg-copy" data-text="${esc(dlgAttach({pr:DLG.result.pr, review:r.review}))}">Kopieren</button></div>` : ""}</td></tr>`).join("")}</table>`); }).join("")}
    <p class="dim" style="font-size:var(--font-12);margin:6px 0 0">Beim Freigabenachweis (<code>attach</code>) gibt der Bevollmächtigte die Zeile oben an. Der Review lässt sich wieder entziehen, indem man seinen Text auf GitHub ändert; die Prüfung erkennt das als ungültig.</p></section>` : "";
  const ex = DLG.existing || [], sc = DLG.scan, shelf = new Set(dlgBooks().map(b => b.branch));
  const done = !!sc && sc.complete && !sc.error && !DLG.existingErr, partial = !done;
  const note = DLG.existingErr ? `<p class="note warn">${esc(DLG.existingErr)}</p>` : sc && sc.error ? `<p class="note warn">Unvollständig: ${esc(sc.error)} Die bisher gefundenen Einträge stehen unten; „Weiterladen“ versucht es erneut.</p>` : sc && !sc.complete ? `<p class="note info">Unvollständig: ${sc.prsRead} Pull Requests gelesen, ${sc.carriers} Träger gefunden. Es gibt weitere Seiten.</p>` : "";
  const more = sc && !done ? `<p><button class="btn" data-act="dlg-more">Weiterladen</button></p>` : "";
  const hist = x => x.branch && shelf.size && !shelf.has(x.branch) ? `<div class="dim">Historischer Buchbranch, nicht im aktuellen Regal: gilt nicht für heutige Bücher.</div>` : "";
  const exist = `<section class="card"><div style="display:flex;justify-content:space-between"><b>Bestehende Bevollmächtigungen</b><button class="btn" data-act="dlg-refresh" title="Neu lesen"><i class="ti ti-refresh"></i></button></div>${note}
    ${ex.length ? dlgLogins(ex).map(l => { const bad = l.items.filter(x => !x.ok).length;
      return dlgFolder("ex." + l.login, bad > 0, `<b>${esc(l.login)}</b> <span class="dim">${dlgBookCount(l.items.length)}${bad ? ` · ${bad} mit Problem` : " · alle gültig"}</span>${bad ? ' <span title="Probleme">⚠</span>' : ""}`,
        dlgGroups(l.items).map(g => { const gb = g.items.filter(x => !x.ok).length;
          return dlgFolder("ex." + l.login + "." + g.id, gb > 0, `<b>${esc(g.title)}</b> <span class="dim">${dlgBookCount(g.items.length)}${gb ? ` · ${gb} mit Problem` : ""}</span>`, `<table class="kv"><tr><th>Buch</th><th>Stand</th></tr>${g.items.map(x => `<tr><td>${esc(x.branch)}${hist(x)}<div class="dim">PR #${x.pr} · Review #${x.review}${x.date ? " · " + esc(deDate(x.date)) : ""}</div></td><td>${DLG_STATE[x.state] || (x.ok ? DLG_STATE.valid : DLG_STATE.invalid)}${x.ok ? "" : `<div class="dim">${esc(x.grund)}</div>`}</td></tr>`).join("")}</table>`, "", 0); }).join(""), "", 0); }).join("") : done ? '<p class="dim">Keine Bevollmächtigungen gefunden (' + (sc.mode === "search" ? sc.carriers + ' Träger-PRs durchsucht' : 'alle ' + sc.prsRead + ' Pull Requests gelesen') + ', gesucht mit dem Titelanfang „' + esc(DLG_TITLE) + '“).</p>' : '<p class="dim">Noch keine Bevollmächtigung gefunden; der Bestand ist nicht vollständig gelesen. „Keine vorhanden“ lässt sich daraus nicht schließen.</p>'}${more}${ex.length ? '<p class="dim" style="font-size:var(--font-12);margin:6px 0 0">Ein Nachweis gilt nur für das genannte Buch. Alte Nachweise für Branches, die es nicht mehr gibt, übertragen sich nicht auf neue Bücher.</p>' : ""}</section>`;
  $("app").innerHTML = `<div class="one">${head}${msgBox()}${requests}${form}${res}${exist}</div>`;
  window.scrollTo(0, 0);
  dlgSelRefresh(); dlgFilterApply();
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {deleg:dlgView});
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); if (name === "buecherregal") dlgSync(); }; }
document.addEventListener("toggle", ev => { const d = ev.target; if (d && d.dataset && d.dataset.dlgF && !d.dataset.dlgForced) dlgOpenSet(d.dataset.dlgF, d.open); }, true);
document.addEventListener("input", ev => { if (ev.target && ev.target.id === "dlgFilter"){ DLG.filter = ev.target.value; dlgFilterApply(); } });
document.addEventListener("submit", async ev => {
  if (ev.target.id !== "fDlgTarget") return;
  ev.preventDefault();
  DLG.login = $("dlgLogin").value.trim(); DLG.target = null; DLG.request = null; DLG.result = null; S.msg = null;
  try { DLG.target = await dlgResolve(DLG.login, (await dlgState()).info); } catch (e) { S.msg = {kind:"err", html:esc((e && e.code ? errText(e) : e && e.message) || "Konto nicht gefunden.")}; }
  return dlgView();
});
document.addEventListener("click", async ev => {
  const g = ev.target.closest && ev.target.closest("#delegbtn"); if (g){ ev.preventDefault(); S.msg = null; DLG.existing = null; DLG.requests = null; DLG.request = null; DLG.result = null; return dlgView(); }
  const b = ev.target.closest && ev.target.closest("[data-act]"); if (!b || !String(b.dataset.act).startsWith("dlg-")) return;
  const a = b.dataset.act;
  if (a === "dlg-back"){ ev.preventDefault(); const k = DLG.back || {view:"connect"}; DLG.back = null; S.msg = null; return show(k.view, k.arg); }
  if (a === "dlg-book"){ return dlgSelect([b.dataset.b], b.checked); }
  if (a === "dlg-folder"){ return dlgSelect(dlgVisible(DLG.groups.get(b.dataset.f) || []), b.checked); }
  if (a === "dlg-all" || a === "dlg-none"){ ev.preventDefault(); if (a === "dlg-none" && !String(DLG.filter || "").trim()) DLG.sel = new Set(); return dlgSelect(dlgVisible(dlgBooks().map(x => x.branch)), a === "dlg-all"); }
  if (a === "dlg-switch-owner"){
    ev.preventDefault(); const id = Number(b.dataset.id), st = DLG.owner && DLG.owner.info; const ow = dlgOwnerAccount(st);
    if (!ow || ow.user_id !== id) return;
    DLG.owner = null; DLG.existing = null; DLG.requests = null; DLG.target = null; DLG.request = null; DLG.result = null; DLG.sel = new Set(); DLG.back = null;
    try { await accSwitch(id); } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; return dlgView(); }
    S.msg = {kind:"ok", html:`Konto gewechselt: <b>${esc(ow.login)}</b>.`}; return dlgView();
  }
  if (a === "dlg-refresh"){ ev.preventDefault(); DLG.existing = null; DLG.scan = null; DLG.requests = null; return dlgView(); }
  if (a === "dlg-more"){
    ev.preventDefault(); if (DLG.busy || !DLG.scan) return; DLG.busy = true; busy("Weitere Bevollmächtigungen werden gelesen …");
    try { const st = await dlgState(); await dlgScanStep(st.info, DLG.scan); DLG.existing = DLG.scan.items.slice(); } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; }
    DLG.busy = false; return dlgView();
  }
  if (a === "dlg-copy"){ try { await navigator.clipboard.writeText(b.dataset.text); b.textContent = "Kopiert"; } catch (e) { b.textContent = "Nicht möglich"; } return; }
  if (a === "dlg-request" || a === "dlg-use-request"){
    ev.preventDefault(); if (DLG.busy) return; DLG.busy = true; S.msg = null;
    try {
      if (a === "dlg-request"){
        const made = await dlgCreateRequest();
        if (made.length){ DLG.sel = new Set(); S.msg = {kind:"ok", html:`<b>${made.length === 1 ? "Anfrage gesendet." : made.length + " Anfragen gesendet."}</b> ${made.map(r => `<a href="${esc(r.html_url)}" target="_blank" rel="noopener">Issue #${r.number}</a>`).join(", ")} ${made.length === 1 ? "liegt" : "liegen"} beim Eigentümer. Noch keine Bevollmächtigung.`}; }
      }
      else { await dlgUseRequest(Number(b.dataset.n)); S.msg = {kind:"info", html:"Konto und Bücher aus der geprüften Anfrage übernommen. Bitte prüfen und ausdrücklich bevollmächtigen."}; }
    } catch (e) { S.msg = {kind:"err", html:esc(dlgIssuesError(e))}; }
    DLG.busy = false; return dlgView();
  }
  if (a === "dlg-go"){ ev.preventDefault(); if (DLG.busy) return; try { await dlgGrant(); } catch (e) { S.msg = {kind:"err", html:esc(dlgIssuesError(e))}; } DLG.busy = false; DLG.existing = null; return dlgView(); }

});
