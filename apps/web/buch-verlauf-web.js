/* ---------- Buchverlauf (#1457): Prüfungen und abgeschlossene Änderungspakete ----------
   Der Verlauf-Reiter lädt erst beim Öffnen. Prüfungen kommen aus dem bereits geladenen Prüfprotokoll
   (S.checks), Pakete einmal je Sitzung/Konto/Repository/Buchbranch über GW_PORTS.git.listPRs.
   Ein später eintreffendes Ergebnis eines gewechselten Buchs wird verworfen. */
const VERLAUF_MAX = 15;
const VERLAUF_CACHE = new Map(), VERLAUF_INFLIGHT = new Map();

function verlaufEsc(s){
  if (typeof esc === "function") return esc(s);
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function verlaufDate(v){
  const d = String(v || "").slice(0, 10); if (!d) return "";
  if (typeof deDate === "function"){ try { const x = deDate(d); if (x) return x; } catch (e) {} }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d); return m ? `${m[3]}.${m[2]}.${m[1]}` : d;
}
function verlaufKey(){
  const b = (typeof S !== "undefined" && S && S.book && S.book.branch) || (typeof S !== "undefined" && S && S.readRef) || "";
  const o = (typeof S !== "undefined" && S && S.owner) || "", r = (typeof S !== "undefined" && S && S.repo) || "", a = (typeof S !== "undefined" && S && S.login) || "";
  return [a, o, r, b].join("|");
}
function verlaufScope(e){
  const sc = Array.isArray(e.scope) ? e.scope : e.scope ? [e.scope] : [];
  if (!sc.length || sc.includes("book")) return "Buch";
  const out = [];
  for (const id of sc){
    let name = "";
    for (const [ci, c] of ((typeof S !== "undefined" && S && Array.isArray(S.struct)) ? S.struct : []).entries()){
      if (c.id === id){ name = `Kapitel ${ci + 1}`; break; }
      const si = (c.sections || []).findIndex(s => s.id === id);
      if (si >= 0){ name = `${ci + 1}.${si + 1}${c.sections[si].title ? " " + c.sections[si].title : ""}`; break; }
    }
    if (name && !out.includes(name)) out.push(name);
  }
  return out.length ? out.slice(0, 2).join(" · ") + (out.length > 2 ? ` +${out.length - 2}` : "") : "Buch";
}
function verlaufCheckRows(){
  const list = (typeof S !== "undefined" && S && Array.isArray(S.checks)) ? S.checks : [];
  const rank = (e, i) => typeof rankOf === "function" ? rankOf(e, i) : `${e.date || ""}|${e.time || ""}|${String(i).padStart(6, "0")}`;
  return list.map((e, i) => ({e, i})).sort((a, b) => rank(b.e, b.i).localeCompare(rank(a.e, a.i))).slice(0, VERLAUF_MAX);
}
function verlaufCheckHTML(rows){
  if (!rows.length) return `<p class="dim">Noch keine Prüfungen.</p>`;
  return `<ul class="gw-vh-list">${rows.map(({e}) => {
    const art = typeof label === "function" ? label(e.kind)[0] : (e.kind || "");
    const res = (typeof RES !== "undefined" && RES[e.result]) || e.result || "";
    const cls = e.result === "passed" ? "ok" : e.result === "passed_with_notes" ? "warn" : e.result === "failed" ? "err" : "dim";
    const meta = [verlaufDate(e.date), e.time, verlaufScope(e)].filter(Boolean).map(verlaufEsc).join(" · ");
    const body = `<span class="gw-vh-main"><b>${verlaufEsc(art)}</b><span class="gw-vh-res ${cls}">${verlaufEsc(res)}</span></span><span class="gw-vh-meta">${meta}</span>`;
    return `<li>${e.report ? `<button type="button" class="gw-vh-row" data-report="${verlaufEsc(e.report)}" title="Bericht öffnen">${body}<i class="ti ti-file-text" aria-hidden="true"></i></button>` : `<div class="gw-vh-row is-static">${body}</div>`}</li>`;
  }).join("")}</ul>`;
}
function verlaufPRs(list){
  const base = (typeof S !== "undefined" && S && S.book && S.book.branch) || "";
  return (Array.isArray(list) ? list : []).filter(pr => {
    if (!pr || !pr.number) return false;
    if (pr.state === "open") return false;
    if (!(pr.merged_at || pr.closed_at || pr.state === "closed")) return false;
    if (base && pr.base && pr.base.ref && pr.base.ref !== base) return false;
    return true;
  }).sort((a, b) => String(b.merged_at || b.closed_at || b.updated_at || "").localeCompare(String(a.merged_at || a.closed_at || a.updated_at || ""))).slice(0, VERLAUF_MAX);
}
function verlaufErrText(code){
  if (code === "no_token" || code === "http_401") return "Für abgeschlossene Pakete bitte bei GitHub anmelden.";
  if (code === "offline" || code === "server_unavailable") return "Ohne Verbindung zu GitHub werden abgeschlossene Pakete nicht geladen.";
  if (code === "http_403") return "GitHub verweigert den Zugriff auf die abgeschlossenen Pakete.";
  if (code === "no_port") return "Abgeschlossene Pakete sind in dieser Ansicht nicht verfügbar.";
  return "Abgeschlossene Pakete konnten nicht geladen werden.";
}
function verlaufPRHTML(state){
  if (state.loading) return `<p class="dim">Pakete werden geladen …</p>`;
  if (state.error) return `<p class="dim">${verlaufEsc(verlaufErrText(state.error))}</p><button type="button" class="btn" data-vretry>Erneut versuchen</button>`;
  if (!state.prs.length) return `<p class="dim">Noch keine abgeschlossenen Pakete.</p>`;
  return `<ul class="gw-vh-list">${state.prs.map(pr => {
    const merged = !!pr.merged_at, when = pr.merged_at || pr.closed_at || pr.updated_at || "";
    const body = `<span class="gw-vh-main"><b>#${verlaufEsc(pr.number)}</b><span class="gw-vh-title">${verlaufEsc(pr.title || "")}</span></span><span class="gw-vh-meta">${verlaufEsc(verlaufDate(when))} · ${merged ? "zusammengeführt" : "geschlossen ohne Übernahme"}</span>`;
    const url = typeof pr.html_url === "string" && /^https:\/\/github\.com\//.test(pr.html_url) ? pr.html_url : "";
    return `<li>${url ? `<a class="gw-vh-row" href="${verlaufEsc(url)}" target="_blank" rel="noopener" title="Paket auf GitHub öffnen">${body}<i class="ti ti-external-link" aria-hidden="true"></i></a>` : `<div class="gw-vh-row is-static">${body}</div>`}</li>`;
  }).join("")}</ul>`;
}
function verlaufBox(pane){
  let box = pane.querySelector && pane.querySelector("[data-vh]");
  if (!box){ box = document.createElement("div"); box.className = "gw-vh"; box.dataset.vh = "1"; pane.appendChild(box); }
  return box;
}
function verlaufRender(pane, state){
  if (pane.dataset.vkey && pane.dataset.vkey !== verlaufKey()) return;
  if (typeof pane.isConnected !== "undefined" && !pane.isConnected) return;
  const rows = verlaufCheckRows();
  if (!rows.length && state && !state.loading && !state.error && !(state.prs || []).length){
    verlaufBox(pane).innerHTML = `<p class="dim">Noch keine Prüfungen und keine abgeschlossenen Pakete.</p>`;
    return;
  }
  verlaufBox(pane).innerHTML = `<section class="gw-vh-grp"><h3 class="gw-vh-h">Prüfungen</h3>${verlaufCheckHTML(rows)}</section><section class="gw-vh-grp"><h3 class="gw-vh-h">Änderungspakete</h3>${state ? verlaufPRHTML(state) : `<p class="dim">Pakete werden geladen …</p>`}</section>`;
}
function verlaufLoad(key){
  if (VERLAUF_CACHE.has(key)) return Promise.resolve(VERLAUF_CACHE.get(key));
  if (VERLAUF_INFLIGHT.has(key)) return VERLAUF_INFLIGHT.get(key);
  const p = (async () => {
    const git = typeof GW_PORTS !== "undefined" && GW_PORTS && GW_PORTS.git;
    if (!git || typeof git.listPRs !== "function") return {prs: [], error: "no_port", loading: false};
    try {
      const list = await git.listPRs({state: "closed", base: (S.book || {}).branch, owner: S.owner, repo: S.repo, perPage: 100});
      return {prs: verlaufPRs(list), error: null, loading: false};
    } catch (e) { return {prs: [], error: (e && e.code) || "error", loading: false}; }
  })();
  VERLAUF_INFLIGHT.set(key, p);
  p.then(v => { if (VERLAUF_INFLIGHT.get(key) === p) VERLAUF_INFLIGHT.delete(key); VERLAUF_CACHE.set(key, v); });
  return p;
}
function bookVerlaufInit(pane){
  if (!pane) return;
  pane.dataset.vkey = verlaufKey();
  const box = verlaufBox(pane);
  if (!box.innerHTML) box.innerHTML = `<p class="dim">Verlauf wird beim Öffnen geladen.</p>`;
  if (!pane.dataset.vinit){
    pane.dataset.vinit = "1";
    if (pane.addEventListener) pane.addEventListener("click", ev => {
      const b = ev.target.closest && ev.target.closest("[data-vretry]"); if (!b) return;
      const key = pane.dataset.vkey; VERLAUF_CACHE.delete(key); VERLAUF_INFLIGHT.delete(key); bookVerlaufOpen(pane);
    });
  }
}
function bookVerlaufOpen(pane){
  if (!pane) return;
  const key = verlaufKey();
  pane.dataset.vkey = key;
  const cached = VERLAUF_CACHE.get(key);
  if (cached){ verlaufRender(pane, cached); return; }
  const p = VERLAUF_INFLIGHT.get(key) || verlaufLoad(key);
  verlaufRender(pane, {prs: [], error: null, loading: true});
  p.then(v => { if (pane.dataset.vkey === key) verlaufRender(pane, v); });
}
