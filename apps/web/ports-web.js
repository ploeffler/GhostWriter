/* ---------- Anschluss der eigenen Web-App (#662): GitHub-REST mit Fine-grained Token ----------
   Liefert dieselben Formen wie apps/claude/ports-claude.js (siehe dort der Kopfkommentar zu GW_PORTS). Der Token liegt nur in diesem Browser (localStorage),
   gilt für ein Repository und wird nie an etwas anderes als api.github.com gesendet. Fehler kommen als {code, status, message}. */
const API = "https://api.github.com", TOKEN_KEY = "gw.token";
const token = () => store.get(TOKEN_KEY) || "";
// Konto-Metadaten dürfen offline genutzt werden, aber nur zum unveränderten Token (#964).
// Gespeichert wird dessen SHA-256-Fingerabdruck, niemals ein zweites Exemplar des Tokens.
let WEB_ACCOUNT = null, WEB_WRITE_GUARD = null, WEB_WRITE_LOGIN = "", WEB_AUTH_EPOCH = 0;
let WEB_WRITE_TAIL = Promise.resolve(), WEB_WRITE_QUEUED = 0;
function clearWebAccount(){ WEB_AUTH_EPOCH++; WEB_ACCOUNT = null; store.set("gw.account", ""); }
const accountChanged = () => ({code:"account_changed", message:"Das angemeldete Konto hat sich geändert. Bitte erneut anmelden und hochladen."});
async function webTokenKey(){
  const t = token(); if (!t || typeof crypto === "undefined" || !crypto.subtle) return "";
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  if (token() !== t) throw accountChanged();
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function webAccount(opts){
  opts = opts || {}; const t = token(), epoch = WEB_AUTH_EPOCH; if (!t) throw {code:"no_token", message:"Nicht angemeldet."};
  const key = await webTokenKey(); if (epoch !== WEB_AUTH_EPOCH || token() !== t) throw accountChanged();
  if (!opts.fresh){
    if (WEB_ACCOUNT && WEB_ACCOUNT.token === t) return {...WEB_ACCOUNT.account};
    try { const a = JSON.parse(store.get("gw.account") || "null");
      if (key && a && a.key === key && a.login && Number.isSafeInteger(a.user_id) && a.user_id > 0){ WEB_ACCOUNT = {token:t, account:a}; if (typeof accRemember === "function") accRemember(t, a); return {...a}; }
    } catch (e) {}
    if (opts.cached) return null;
  }
  const r = await rest("GET", "/user"); if (epoch !== WEB_AUTH_EPOCH || token() !== t) throw accountChanged();
  if (!r || !/^[a-z0-9][a-z0-9-]{0,38}$/i.test(r.login || "") || !Number.isSafeInteger(r.id) || r.id <= 0)
    throw {code:"account_unknown", message:"Das GitHub-Konto konnte nicht sicher ermittelt werden. Bitte erneut anmelden."};
  const account = {login:r.login, user_id:r.id, key}; WEB_ACCOUNT = {token:t, account};
  if (key) store.set("gw.account", JSON.stringify(account));
  if (typeof accRemember === "function") accRemember(t, account);   // Konto in die Liste dieses Geräts (konten-web.js, #964)
  return {...account};
}
// Uploads laufen nacheinander; parallele Aufrufe warten, statt account_busy zu werfen (#1261).
async function withWebAccount(account, run){
  const t = token(), epoch = WEB_AUTH_EPOCH;
  const check = () => { if (!t || !WEB_ACCOUNT || WEB_ACCOUNT.token !== t || WEB_ACCOUNT.account.user_id !== account.user_id) throw accountChanged(); };
  check();
  let release;
  const slot = new Promise(resolve => { release = resolve; });
  const previous = WEB_WRITE_TAIL;
  WEB_WRITE_TAIL = previous.then(() => slot, () => slot);
  WEB_WRITE_QUEUED++;
  try {
    await previous;
    check();
    const guard = () => { if (token() !== t || WEB_AUTH_EPOCH !== epoch) throw accountChanged(); };
    WEB_WRITE_GUARD = guard; WEB_WRITE_LOGIN = account.login;
    try { guard(); return await run(guard); } finally { WEB_WRITE_GUARD = null; WEB_WRITE_LOGIN = ""; }
  } finally { WEB_WRITE_QUEUED--; release(); }
}
const encPath = p => String(p).split("/").map(encodeURIComponent).join("/");
const b64text = b64 => new TextDecoder().decode(Uint8Array.from(atob(String(b64).replace(/\s/g, "")), c => c.charCodeAt(0)));
const MIME = {jpg:"image/jpeg", jpeg:"image/jpeg", png:"image/png", gif:"image/gif", webp:"image/webp", svg:"image/svg+xml"};
const mimeOf = path => MIME[String(path).split(".").pop().toLowerCase()] || "image/jpeg";
function errText(e){
  if (typeof errLog === "function" && !(e && (e.setup || e.code === "ai_setup" || e.code === "account_busy" || e.code === "busy" || (e.optional && e.code === "http_404")))) errLog(e);   // fehler-web.js: bereinigt im Protokoll merken (für „Fehler melden“)
  const c = e && e.code, m = (e && e.message) || String(e);
  if (c === "no_token") return "Du bist nicht angemeldet. Trage einen GitHub-Token ein.";
  if (c === "offline") return "Keine Verbindung zu GitHub. Prüfe das Netz und versuche es noch einmal.";
  if (c === "server_unavailable") return "GitHub antwortet gerade nicht. Bitte gleich noch einmal versuchen.";
  if (c === "http_401") return "Der Token ist ungültig oder abgelaufen. Melde dich mit einem neuen Token an.";
  if (c === "http_403" && /rate limit/i.test(m)) return "GitHub hat die Anfragen für den Moment begrenzt. Bitte in einigen Minuten noch einmal versuchen.";
  if (c === "http_403") return "GitHub verweigert den Zugriff. Der Token braucht für dieses Repository „Contents“ und „Pull requests“ mit Lesen und Schreiben (zum Starten von Läufen zusätzlich „Actions“ mit Lesen und Schreiben).";
  if (c === "http_404") return "Nicht gefunden. Prüfe owner/repo und ob der Token genau dieses Repository enthält.";
  if (c === "http_409" || c === "http_422") return "GitHub hat die Änderung nicht angenommen: " + m.slice(0, 200);
  if (c === "account_busy" || c === "busy") return "Es wird bereits hochgeladen. Bitte kurz warten.";
  if (c === "ai_lauf") return m.slice(0, 500);   // Anschlussschicht für Läufe (#1390): Klartext vorn, Originaltext als Zusatz
  if (e && (e.setup || c === "ai_setup")) return m.slice(0, 300);
  return "Fehler: " + m.slice(0, 300);
}
async function rest(method, path, body, accept){
  const guard = WEB_WRITE_GUARD; if (guard) guard();
  const t = token();
  if (!t) throw {code:"no_token", message:"Nicht angemeldet."};
  let res;
  try {
    res = await fetch(API + path, {method, cache:"no-store", body:body ? JSON.stringify(body) : undefined,
      headers:Object.assign({Authorization:"Bearer " + t, Accept:accept || "application/vnd.github+json", "X-GitHub-Api-Version":"2022-11-28"}, body ? {"Content-Type":"application/json"} : {})});
  } catch (e) { if (typeof netFailed === "function") netFailed(); throw {code:"offline", message:"Keine Verbindung zu GitHub."}; }
  const text = await res.text(); if (guard) guard();
  if (!res.ok){
    if (res.status >= 500 && typeof netFailed === "function") netFailed();   // GitHub antwortet mit Fehler: nachprüfen lassen, nicht sofort melden (#1454)
    let msg = ""; try { msg = (JSON.parse(text) || {}).message || ""; } catch (e) {}
    let retryAfter = 0; try { retryAfter = Number(res.headers && res.headers.get && res.headers.get("retry-after")) || 0; } catch (e) {}   // Sekunden, nur bei Begrenzung (#1025)
    throw Object.assign({code:res.status >= 500 ? "server_unavailable" : "http_" + res.status, status:res.status, message:msg || res.statusText || ("HTTP " + res.status), endpoint:typeof errEndpoint === "function" ? errEndpoint(method, path) : ""}, retryAfter ? {retryAfter} : {});
  }
  if (typeof netOk === "function") netOk();   // jede erfolgreiche Antwort belegt Erreichbarkeit, auch beim Schreiben (#1454); 401/403 zählt weder als Erfolg noch als Ausfall
  try { const x = res.headers && res.headers.get && res.headers.get("github-authentication-token-expiration"); if (x && typeof LAST_HDR !== "undefined") LAST_HDR.expires = x; } catch (e) {}
  if (accept && !/json/.test(accept)) return text;       // roher Text (Datei, Commit-Kennung)
  try { return text ? JSON.parse(text) : null; } catch (e) { return text; }
}
const commitMemo = new Map();   // Commit-Kennung je Referenz, wenige Sekunden (spart Anfragen beim Lesen vieler Dateien)
const forgetCommits = () => commitMemo.clear();
function commitOf(owner, repo, ref){
  const key = owner + "/" + repo + "@" + (ref || "HEAD"), hit = commitMemo.get(key);
  if (hit && Date.now() - hit.t < 4000) return hit.p;
  const p = rest("GET", `/repos/${owner}/${repo}/commits/${encPath(ref || "HEAD")}`, null, "application/vnd.github.sha").then(t => String(t).trim() || null).catch(() => null);
  commitMemo.set(key, {t:Date.now(), p});
  return p;
}
const repoBase = (o, r) => `/repos/${o || S.owner}/${r || S.repo}`;
const GW_PORTS = {
  agent: "GhostWriter Web-App",
  noChat: true,   // Stufe 1 (#662): ohne Chat-Seitenleiste
  report: {button: () => typeof errButton === "function" ? errButton() : ""},   // „Fehler melden“ unter Fehlermeldungen
  ai: aiLaufAnschluss(),   // Läufe (#1390): start, status, result, cancel, capabilities – Umsetzung im Anschluss, nicht in der Ansicht
  git: {
    async getFile(path, ref, o){
      o = o || {}; const base = repoBase(o.owner, o.repo), q = ref ? "?ref=" + encodeURIComponent(ref) : "";
      let missing = false;
      const [meta, commit] = await Promise.all([rest("GET", `${base}/contents/${encPath(path)}${q}`).catch(e => { if (o.optional && e.code === "http_404"){ missing = true; return null; } throw e; }), commitOf(o.owner || S.owner, o.repo || S.repo, ref)]);
      if (missing) return null;
      if (!meta || Array.isArray(meta) || meta.type !== "file") throw {message:"Datei nicht lesbar: " + path};
      if (o.current && !o.current()) throw accountChanged();
      const text = meta.encoding === "base64" && typeof meta.content === "string" ? b64text(meta.content) : await rest("GET", `${base}/contents/${encPath(path)}${q}`, null, "application/vnd.github.raw+json");
      return {text, sha:meta.sha || null, commit};
    },
    async getBlob(path, ref){
      const base = repoBase(), meta = await rest("GET", `${base}/contents/${encPath(path)}${ref ? "?ref=" + encodeURIComponent(ref) : ""}`);
      if (!meta || Array.isArray(meta) || meta.type !== "file") return null;
      let b64 = meta.encoding === "base64" ? meta.content : "";
      if (!b64 && meta.sha){ const b = await rest("GET", `${base}/git/blobs/${meta.sha}`); b64 = b && b.encoding === "base64" ? b.content : ""; }
      return b64 ? {b64:String(b64).replace(/\s/g, ""), mime:mimeOf(path)} : null;
    },
    async listDir(path, ref){ const r = await rest("GET", `${repoBase()}/contents/${encPath(path)}${ref ? "?ref=" + encodeURIComponent(ref) : ""}`); return Array.isArray(r) ? r : []; },
    async listPRs(q){
      q = q || {}; const o = q.owner || S.owner, state = q.state === "closed" ? "closed" : "open";   // #1457: Standard bleibt open
      const r = await rest("GET", `${repoBase(o, q.repo)}/pulls?state=${state}&per_page=${q.perPage || 5}${q.page > 1 ? "&page=" + q.page : ""}${q.head ? "&head=" + encodeURIComponent(o + ":" + q.head) : ""}${q.base ? "&base=" + encodeURIComponent(q.base) : ""}`);
      return Array.isArray(r) ? r : [];
    },
    async prState(nr){   // Zustand eines Pakets (#985): zusammenführbar nur bei mergeable === true und mergeable_state "clean" (keine Konflikte, Prüfungen grün)
      const r = await rest("GET", `${repoBase()}/pulls/${nr}`);
      return r ? {mergeable:r.mergeable, state:r.mergeable_state || "", head:(r.head || {}).sha || ""} : null;
    },
    async prFiles(nr){   // geänderte Dateien eines Pakets (#1575): nur Name und Zeilen, kein Inhalt; alle Seiten
      const out = [], seen = new Set();
      for (let page = 1; page <= 10; page++){
        const r = await rest("GET", `${repoBase()}/pulls/${nr}/files?per_page=100&page=${page}`), arr = Array.isArray(r) ? r : [];
        for (const f of arr) if (f && f.filename && !seen.has(f.filename)){ seen.add(f.filename); out.push({filename:f.filename, additions:Number(f.additions) || 0, deletions:Number(f.deletions) || 0, status:f.status || ""}); }
        if (arr.length < 100) break;
      }
      return out;
    },
    async closePR(nr){ await rest("PATCH", `${repoBase()}/pulls/${nr}`, {state:"closed"}); forgetCommits(); },   // #1575: Paket ohne Übernahme schließen
    async deleteBranch(name){ await rest("DELETE", `${repoBase()}/git/refs/heads/${encPath(name)}`); forgetCommits(); },   // #1575: nur, wenn kein anderes Paket den Branch nutzt
    async prCommits(nr){
      const r = await rest("GET", `${repoBase()}/pulls/${nr}/commits?per_page=100`);
      return (Array.isArray(r) ? r : []).map(c => ({sha:c.sha, message:(c.commit || {}).message || "", author:{date:((c.commit || {}).author || {}).date || "", name:((c.commit || {}).author || {}).name || ""}}));
    },
    async createBranch(name, from){
      const ref = await rest("GET", `${repoBase()}/git/ref/heads/${encPath(from)}`);
      await rest("POST", `${repoBase()}/git/refs`, {ref:"refs/heads/" + name, sha:ref.object.sha}); forgetCommits();
    },
    async createPR(p){ await rest("POST", `${repoBase()}/pulls`, {title:p.title, head:p.head, base:p.base, body:p.body}); },
    async mergePR(nr, o){
      o = o || {}; const body = {merge_method:"merge"};
      if (o.title) body.commit_title = o.title; if (o.expectedHeadSha) body.sha = o.expectedHeadSha;
      await rest("PUT", `${repoBase()}/pulls/${nr}/merge`, body); forgetCommits();
    },
    async markReady(nodeId){   // Entwurf → „fertig“ (#1038): nur über GraphQL; ohne passende Rechte wirft GitHub einen Fehler, den die Ansicht erklärt
      const r = await rest("POST", "/graphql", {query:"mutation($id:ID!){markPullRequestReadyForReview(input:{pullRequestId:$id}){pullRequest{isDraft}}}", variables:{id:nodeId}});
      if (!r || typeof r !== "object" || (Array.isArray(r.errors) && r.errors.length) || !r.data || !r.data.markPullRequestReadyForReview) throw {code:"graphql", message:(r && r.errors && r.errors[0] && r.errors[0].message) || "GraphQL nicht verfügbar"};
      forgetCommits();
    },
    async saveMergeNote(nr, body, marker){   // Bemerkung zur Übernahme (#1030): ein eigener Kommentar am Paket mit festem Kennzeichen; Wiederholen ersetzt ihn statt einen zweiten anzulegen
      const me = await webAccount(); let found = null;
      for (let page = 1; page <= 10 && !found; page++){
        const l = await rest("GET", `${repoBase()}/issues/${nr}/comments?per_page=100&page=${page}`);
        if (!Array.isArray(l)) throw {message:"Die Kommentare des Pakets konnten nicht gelesen werden."};
        found = l.find(c => c && c.user && c.user.id === me.user_id && String(c.body || "").startsWith(marker)) || null;
        if (l.length < 100) break;
      }
      if (found){ if (found.body !== body) await rest("PATCH", `${repoBase()}/issues/comments/${found.id}`, {body}); return {id:found.id, created:false}; }
      const r = await rest("POST", `${repoBase()}/issues/${nr}/comments`, {body}); return {id:r && r.id, created:true};
    },
    async updatePRBranch(nr){ await rest("PUT", `${repoBase()}/pulls/${nr}/update-branch`, {}); forgetCommits(); },
    async pushFiles(branch, files, message, action, removes, expectedHead){   // removes: {prefixes:["series/"], paths:["assistant.yml"]} → diese Dateien im selben Commit entfernen (#951, Buch anlegen)
      const base = repoBase(), msg = message + "\n\n" + GW_PORTS.agent + (action ? `\nGhostWriter-Aktion: ${action}` : "");
      const ref = await rest("GET", `${base}/git/ref/heads/${encPath(branch)}`), head = ref.object.sha;
      if (expectedHead && head !== expectedHead) throw {code:"http_409", status:409, message:"Der Branch wurde inzwischen geändert. Formular neu öffnen."};
      const parent = await rest("GET", `${base}/git/commits/${head}`);
      const blobs = await Promise.all(files.map(f => rest("POST", `${base}/git/blobs`, typeof f.content === "string" ? {content:f.content, encoding:"utf-8"} : {content:String(f.b64 || ""), encoding:"base64"})));   // b64: Bilder (#1873)
      const entries = files.map((f, i) => ({path:f.path, mode:"100644", type:"blob", sha:blobs[i].sha}));
      if (removes){
        const t = await rest("GET", `${base}/git/trees/${parent.tree.sha}?recursive=1`), pre = removes.prefixes || [], one = removes.paths || [];
        for (const e of (t && t.tree) || []) if (e.type === "blob" && (one.includes(e.path) || pre.some(p => e.path.startsWith(p))) && !files.some(f => f.path === e.path)) entries.push({path:e.path, mode:e.mode, type:"blob", sha:null});
      }
      const tree = await rest("POST", `${base}/git/trees`, {base_tree:parent.tree.sha, tree:entries});
      const gu = S.role && (!WEB_WRITE_LOGIN || String(S.role.login || "").toLowerCase() === WEB_WRITE_LOGIN.toLowerCase()) && S.role.git, who = gu ? {name:gu.name, email:gu.email, date:new Date().toISOString()} : null;   // Git-Benutzer aus dem Team-Eintrag (#762); sonst der des Tokens
      const commit = await rest("POST", `${base}/git/commits`, Object.assign({message:msg, tree:tree.sha, parents:[head]}, who ? {author:who, committer:who} : {}));
      try { await rest("PATCH", `${base}/git/refs/heads/${encPath(branch)}`, {sha:commit.sha, force:false}); }
      catch (e) { if (e && e.status === 422) throw {code:"http_422", status:422, message:"Der Branch wurde inzwischen geändert. Lade neu und speichere noch einmal."}; throw e; }
      forgetCommits();
    },
    account: webAccount,
    accountKey: webTokenKey,
    clearAccount: clearWebAccount,
    withAccount: withWebAccount,
    writing: () => WEB_WRITE_QUEUED > 0,
    async me(){ return (await webAccount({fresh:true})).login; },
    async repoInfo(owner, repo){ return rest("GET", `/repos/${owner}/${repo}`).catch(() => null); },
    async dispatch(file, ref, inputs){ await rest("POST", `${repoBase()}/actions/workflows/${encodeURIComponent(file)}/dispatches`, {ref, inputs:inputs || {}}); },
    async listRuns(file, q){
      q = q || {};
      const r = await rest("GET", `${repoBase()}${file ? "/actions/workflows/" + encodeURIComponent(file) + "/runs" : "/actions/runs"}?per_page=${q.perPage || 15}${q.branch ? "&branch=" + encodeURIComponent(q.branch) : ""}${q.event ? "&event=" + q.event : ""}`);
      return ((r && r.workflow_runs) || []).map(x => ({id:x.id, name:x.name || x.display_title || "", status:x.status, conclusion:x.conclusion, url:x.html_url, created:x.created_at, branch:x.head_branch, event:x.event}));
    },
    async cancelRun(id){ await rest("POST", `${repoBase()}/actions/runs/${encodeURIComponent(id)}/cancel`); },
    async runJobs(id){
      const r = await rest("GET", `${repoBase()}/actions/runs/${encodeURIComponent(id)}/jobs?per_page=100`);
      return ((r && r.jobs) || []).map(j => ({name:j.name || "", status:j.status, conclusion:j.conclusion || "",
        steps:(j.steps || []).map(s => ({name:s.name || "", status:s.status, conclusion:s.conclusion || ""}))}));
    },
    async listReleases(n){
      const r = await rest("GET", `${repoBase()}/releases?per_page=${n || 6}`);
      return (Array.isArray(r) ? r : []).map(x => ({name:x.name || x.tag_name, tag:x.tag_name, url:x.html_url, pre:!!x.prerelease, date:x.published_at, assets:(x.assets || []).map(a => ({name:a.name, url:a.browser_download_url, size:a.size}))}));
    },
    async workflowState(file){   // ok | missing (Action fehlt im Buch) | forbidden (Token ohne Recht „Actions“)
      try { await rest("GET", `${repoBase()}/actions/workflows/${encodeURIComponent(file)}`); return "ok"; }
      catch (e) { return e && e.status === 404 ? "missing" : e && e.status === 403 ? "forbidden" : "unknown"; }
    },
    async listBranches(owner, repo, page){ const r = await rest("GET", `/repos/${owner}/${repo}/branches?per_page=100&page=${page || 1}`); return Array.isArray(r) ? r : []; }
  }
};
let WEB_REPO_REQUEST = 0;
GW_PORTS.beginRepoOpen = () => {
  const request = ++WEB_REPO_REQUEST, epoch = WEB_AUTH_EPOCH, t = token();
  const current = () => request === WEB_REPO_REQUEST && epoch === WEB_AUTH_EPOCH && t === token();
  // Bei älteren Installationen kann das Konto erst während des Öffnens bestätigt werden.
  const account = accActiveId() ? Promise.resolve() : webAccount().catch(() => null);
  return {
    current,
    account,
    remember: accRememberRepo,
    async openBook(branch){
      GW_PORTS.repoOpeningBook = true;
      try { return await openBook(branch); }
      finally { GW_PORTS.repoOpeningBook = false; }
    }
  };
};
function wireRepoSelection(){
  const pick = $("repoPick");
  if (!pick) return;
  const input = $("repoIn"), manual = $("repoManual"), remove = $("repoForget");
  pick.addEventListener("change", () => {
    input.value = pick.value;
    manual.hidden = !!pick.value;
    remove.hidden = !pick.value;
    if (!pick.value) input.focus();
  });
  remove.addEventListener("click", () => {
    accForgetRepo(pick.value);
    S.msg = null;
    connectView();
    ($("repoPick") || $("repoIn")).focus();
  });
}
/* Startseite: Anmeldung mit Token, danach Repository wählen */
function connectView(retry){
  const t = token();
  const login = `<form id="fToken" style="display:flex;gap:8px;flex-wrap:wrap"><input class="in" id="tokenIn" type="password" style="flex:1 1 240px" placeholder="GitHub-Token (Fine-grained oder klassisch)" autocomplete="off"><button class="btn pri">Anmelden</button></form>
    <details class="dim" style="margin-top:14px" open><summary>Token anlegen</summary><ol><li>Auf GitHub unter <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Settings → Developer settings → Fine-grained tokens</a> einen Token anlegen.</li><li><b>Repository access:</b> nur das eine Repository mit deinen Büchern.</li><li><b>Repository permissions:</b> „Contents“ und „Pull requests“ jeweils <i>Read and write</i>; zusätzlich „Actions“ <i>Read and write</i>, wenn du Läufe starten willst (Probedruck, Vorabfassung, Auschecken).</li><li>Token kopieren und hier einfügen. Er bleibt nur in diesem Browser gespeichert, unter „Abmelden“ löschst du ihn wieder.</li></ol><p class="dim" style="margin:8px 0 0"><b>Nicht dein eigenes Repository?</b> Bist du dort nur Collaborator (z. B. im privaten Repository eines anderen Kontos), geht kein Fine-grained Token. Lege stattdessen einen <a href="https://github.com/settings/tokens/new?scopes=repo,workflow&description=GhostWriter" target="_blank" rel="noopener">klassischen Token</a> an (Settings → Developer settings → Personal access tokens (classic)): Recht <code>repo</code>, dazu <code>workflow</code>, wenn du Läufe starten willst. Achtung: Er gilt für alle deine Repositories; wähle eine kurze Ablaufzeit.</p></details>`;
  const who = S.login && S.login !== "chat" ? S.login : "";
  if (t && !who) GW_PORTS.git.me().then(w => { if (!w || token() !== t) return; S.login = w; const el = $("gwWho"); if (el) el.textContent = w; }).catch(() => {});
  const history = t ? accRepos() : [];
  const selected = retry === undefined ? history[0]?.repo || "" : history.find(x => x.repo.toLowerCase() === retry.trim().toLowerCase())?.repo || "";
  const value = selected || (retry === undefined ? accLegacyRepo() : retry);
  const options = history.map(({repo}) => `<option value="${esc(repo)}"${repo === selected ? " selected" : ""}>${esc(repo)}</option>`).join("");
  const repo = `<p class="dim" style="margin:0 0 10px">Angemeldet als <b id="gwWho">${esc(who || "…")}</b>. <button class="link" data-act="logout">Abmelden</button></p>
    <form id="fConnect" style="display:grid;gap:8px;justify-items:start">
      ${history.length ? `<label for="repoPick">Bekannte Repositories</label><select class="in" id="repoPick" style="max-width:100%;min-height:40px;font-size:var(--font-16)">${options}<option value=""${selected ? "" : " selected"}>Anderes Repository …</option></select>` : ""}
      <div id="repoManual" style="width:100%"${selected ? " hidden" : ""}><label for="repoIn">Repository (owner/repo)</label><input class="in" id="repoIn" style="width:100%;margin-top:4px" placeholder="owner/repo" value="${esc(value)}" autocomplete="off"></div>
      <div class="row" style="gap:8px"><button class="btn pri" type="submit">Öffnen</button>${history.length ? `<button class="btn" id="repoForget" type="button"${selected ? "" : " hidden"}>Aus Liste entfernen</button>` : ""}</div>
    </form>`;
  $("app").innerHTML = `<div class="one"><div class="card"><div style="display:flex;gap:10px;align-items:center;margin-bottom:6px"><i class="ti ti-books" style="font-size:var(--font-22);color:var(--brand)"></i><b style="font-size:var(--font-20)">GhostWriter öffnen</b></div>
    <p class="dim" style="margin:0 0 14px">Deine GhostWriter-Bibliothek auf GitHub – mit denselben Ansichten wie im Chat, aber ohne Chat. Gelesen und gespeichert wird direkt über GitHub mit deinem Token.</p>
    ${msgBox()}${t ? repo : login}
    ${t ? "" : '<p style="margin:12px 0 0"><button class="btn" data-act="wiz-start">Geführte Einrichtung starten</button></p>'}
    <p class="dim" style="margin:12px 0 0">Speichern legt Änderungen auf dem Arbeits-Branch ab und öffnet ein Änderungspaket. Ins Buch übernommen wird erst nach deiner Bestätigung. Fragen an eine KI gehen in dieser App noch nicht; dafür den Chat mit GhostWriter benutzen.</p></div></div>`;
  wireRepoSelection();
  if (retry !== undefined) ($("repoPick") && selected ? $("repoPick") : $("repoIn"))?.focus();
}
