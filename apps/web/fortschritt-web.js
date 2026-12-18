/* Fortschrittsseite und Release-Karte (#1395, Q381a/b).
   Nur für Peter sichtbar: Der Knopf erscheint im Kopf nur für den GitHub-Login ploeffler (oder den
   Repository-Eigentümer, solange niemand angemeldet ist). Die Seite liest nur Nummern, Zustände und
   kurze Sätze; keine Buchinhalte, keine Secrets. Die Release-Karte erzeugt den Auftragstext und stellt
   ihn über die vorhandene OpenHands-Schnittstelle an eine genannte Sitzung zu. */
const FORT_T = {
  de: {title:"GhostWriter · Fortschritt", release:"Release-Auftrag", live:"live", running:"Läuft gerade", order:"Reihenfolge im Auftrag",
    decided:"Entschieden", blocked:"Offen und im Weg", footer:"Buchstand", issue:"Issue", decision:"Entscheidung", state:"Live-Zustand",
    open:"offen", run:"läuft", wait:"wartet", done:"zu", error:"Fehler", unknown:"–", noRunning:"Keine aktive Sitzung.",
    noBlocked:"Nichts Offenes und nichts im Weg.", prOpen:"PR offen", role:"Rolle", task:"Auftrag", noPlan:"Keine Reihenfolge hinterlegt.",
    back:"Zurück zur Buchübersicht", refresh:"Neu laden", lang:"Sprache", releaseOpen:"Release-Auftrag öffnen",
    target:"Ziel", checks:"Prüfungen vor dem Hochladen", extra:"Zusatz", versions:"Versionen", version:"Version", milestone:"Meilenstein",
    scope:"Umfang (Issue-Nummern)", auto:"Dauerfreigabe auto-merge bis zu dieser Version", publish:"Veröffentlichen", notes:"Notizen",
    addVersion:"+ Version", remove:"Entfernen", load:"laden", preview:"Vorschau", send:"An Ziel senden", targetConv:"Ziel-Sitzung (OpenHands-ID oder Link)",
    order2:"Versionen festlegen, Zusatz mitgeben, zustellen.", text:"Auftragstext", log:"Protokoll", noToken:"Ohne Ziel-Sitzung nur Vorschau.", asof:"Stand",
    sent:"Zugestellt", failed:"Nicht zugestellt", checksList:"validate, Tests, check_docs, Website, verify"},
  en: {title:"GhostWriter · Progress", release:"Release request", live:"live", running:"Running now", order:"Order of work",
    decided:"Decided", blocked:"Open and in the way", footer:"Book status", issue:"Issue", decision:"Decision", state:"Live state",
    open:"open", run:"running", wait:"waiting", done:"closed", error:"error", unknown:"–", noRunning:"No active session.",
    noBlocked:"Nothing open and nothing in the way.", prOpen:"PR open", role:"Role", task:"Task", noPlan:"No order set.",
    back:"Back to book overview", refresh:"Reload", lang:"Language", releaseOpen:"Open release request",
    target:"Target", checks:"Checks before upload", extra:"Additional text", versions:"Versions", version:"Version", milestone:"Milestone",
    scope:"Scope (issue numbers)", auto:"Auto-merge until this version", publish:"Publish", notes:"Notes",
    addVersion:"+ Version", remove:"Remove", load:"load", preview:"Preview", send:"Send to target", targetConv:"Target session (OpenHands ID or link)",
    order2:"Set versions, add text, deliver.", text:"Request text", log:"Log", noToken:"Without a target session, preview only.", asof:"As of",
    sent:"Delivered", failed:"Not delivered", checksList:"validate, tests, check_docs, website, verify"}
};
const FORT_PLAN = [
  {de:"Kopfzeile", en:"Header", n:[1486]},
  {de:"Kapitel und Figuren", en:"Chapter and figures", n:[1488, 1489, 1491]},
  {de:"Buchansicht", en:"Book view", n:[1496, 1497]},
  {de:"Abschnitt", en:"Section", n:[1501, 1498]},
  {de:"Fortschritt und Release", en:"Progress and release", n:[1395]},
  {de:"Dokumentation", en:"Documentation", n:[1373]}
];
const FORT_DECIDED = [
  {n:1486, de:"Kopfzeile zweizeilig, Kontingent als Verbrauch, Symbole auf einer Linie.", en:"Two-line header, quota as consumption, icons on one line."},
  {n:1488, de:"Kapitel- und Figurenseite bekommen Sitemap links und Reiter rechts.", en:"Chapter and character pages get a sitemap left and tabs right."},
  {n:1497, de:"Einklappen über ein Seitenleisten-Symbol ganz rechts, kein Pfeil.", en:"Collapse with a sidebar icon at the far right, no arrow."},
  {n:1395, de:"Fortschrittsseite und Release-Karte als eigene, nur für Peter sichtbare Ansicht.", en:"Progress page and release card as a separate view visible to Peter only."}
];
const FORT_CHECKS = [["validate", "validate"], ["tests", "Tests"], ["check_docs", "check_docs"], ["website", "Website"], ["verify", "verify"]];
const FORT_WIDE = {timer:0, busy:false};
let REL = null;

function fortschrittLang(){ const v = store.get("gw.fort.lang"); if (v === "de" || v === "en") return v; const l = S.cfg && S.cfg.project && S.cfg.project.language; return l === "en" ? "en" : "de"; }
function FT(k){ return (FORT_T[fortschrittLang()] || FORT_T.de)[k] || k; }
function fortschrittAllowed(){
  const login = String(S.login || "").toLowerCase(), owner = String(S.owner || "").toLowerCase();
  return login === "ploeffler" || (!login && owner === "ploeffler");
}
function fortschrittRepo(){ return S.owner && S.repo ? S.owner + "/" + S.repo : "ploeffler/GhostWriter"; }
function fortschrittIssueUrl(n, pr){ return "https://github.com/" + fortschrittRepo() + (pr ? "/pull/" : "/issues/") + n; }
function fortschrittNum(n, pr){ return `<a class="gwf-num" href="${esc(fortschrittIssueUrl(n, pr))}" target="_blank" rel="noopener">#${esc(n)}</a>`; }
function fortschrittTime(){ return new Date().toLocaleTimeString(fortschrittLang() === "en" ? "en-GB" : "de-AT", {hour:"2-digit", minute:"2-digit"}); }
function fortschrittSleep(ms){ return new Promise(r => setTimeout(r, ms)); }
function fortschrittLabels(x){ return ((x && x.labels) || []).map(l => typeof l === "string" ? l : l.name).filter(Boolean); }
function fortschrittState(x){
  if (!x) return {key:"unknown", text:FT("unknown")};
  if (String(x.state || "").toLowerCase() === "closed") return {key:"done", text:FT("done")};
  if (fortschrittLabels(x).some(l => l.startsWith("in-arbeit:"))) return {key:"run", text:FT("run")};
  return {key:"wait", text:FT("open")};
}
function fortschrittRole(x){
  const l = fortschrittLabels(x).find(v => v.startsWith("in-arbeit:"));
  if (!l) return "–";
  const raw = l.slice("in-arbeit:".length), known = {code:"GW-CODE", "code-2":"GW-CODE-2", agent:"GW-AGENT", plan:"GW-PLAN", boss:"GW-CODEBOSS", merge:"GW-MERGE"};
  return known[raw] || (raw.startsWith("gw-") ? "GW-" + raw.slice(3).toUpperCase() : raw.toUpperCase());
}
function fortschrittStop(){ if (FORT_WIDE.timer){ clearInterval(FORT_WIDE.timer); FORT_WIDE.timer = 0; } FORT_WIDE.busy = false; }
function fortschrittDenied(){ $("app").innerHTML = `<div class="one"><div class="gwf"><p class="gwf-empty">${esc(FT("noRunning"))}</p></div></div>`; }
function fortschrittButton(){
  if (typeof document === "undefined" || !document.querySelector) return;
  const head = document.querySelector("header"), old = document.getElementById("fortschrittbtn");
  if (!fortschrittAllowed()){ if (old) old.remove(); return; }
  if (old) return;
  const b = document.createElement("button"); b.type = "button"; b.id = "fortschrittbtn"; b.className = "gear"; b.title = FT("title"); b.setAttribute("aria-label", FT("title"));
  b.innerHTML = `<i class="ti ti-activity" aria-hidden="true"></i>`;
  b.addEventListener("click", () => show("fortschritt"));
  const gear = document.getElementById("gear");
  if (head && gear) head.insertBefore(b, gear); else if (head) head.appendChild(b);
}
function fortschrittStart(){
  const prev = GW_PORTS.afterRender;
  GW_PORTS.afterRender = (name, root) => {
    if (prev) prev(name, root);
    if (S.view !== "fortschritt" && S.view !== "release") fortschrittStop();
    fortschrittButton();
  };
  if (typeof document !== "undefined" && document.readyState !== "loading") fortschrittButton();
}

function fortschrittHead(){
  return `<header class="gwf-head"><div><h1>${esc(FT("title"))}</h1><p class="gwf-sub">${esc(FT("order2"))}</p></div>`
    + `<div class="gwf-head-r"><span class="gwf-live"><i aria-hidden="true"></i><span data-fort-live>${esc(FT("live"))} ${esc(fortschrittTime())}</span></span>`
    + `<button type="button" class="gwf-btn" data-fort-act="reload">${esc(FT("refresh"))}</button>`
    + `<button type="button" class="gwf-btn" data-fort-act="release">${esc(FT("releaseOpen"))}</button>`
    + `<button type="button" class="gwf-btn" data-fort-act="back">${esc(FT("back"))}</button>`
    + `<span class="gwf-lang"><button type="button" class="gwf-btn${fortschrittLang() === "de" ? " on" : ""}" data-fort-lang="de" aria-label="Deutsch">DE</button><button type="button" class="gwf-btn${fortschrittLang() === "en" ? " on" : ""}" data-fort-lang="en" aria-label="English">EN</button></span></div></header>`;
}
function fortschrittShell(inner){ return `<div class="gwf">${fortschrittHead()}${inner}</div>`; }
function fortschrittRender(root, issues, prs){
  const active = issues.filter(x => fortschrittLabels(x).some(l => l.startsWith("in-arbeit:")));
  const blocked = issues.filter(x => fortschrittLabels(x).some(l => /^(blockiert|geparkt|nach \.17|braucht-entscheidung)$/.test(l)));
  const liveNums = Array.from(new Set([...active, ...blocked].map(x => x.number).concat(FORT_DECIDED.map(x => x.n))));
  const run = active.length ? active.map(x => `<article class="gwf-card"><div class="gwf-card-h"><span class="gwf-label gwf-run">${esc(FT("run"))}</span><span class="gwf-role">${esc(fortschrittRole(x))}</span></div><p class="gwf-one">${esc(x.title || "")}</p><p class="gwf-meta">${esc(FT("task"))} ${fortschrittNum(x.number)}</p></article>`).join("") : `<p class="gwf-empty">${esc(FT("noRunning"))}</p>`;
  const plan = FORT_PLAN.length ? `<ol class="gwf-chain">${FORT_PLAN.map(s => `<li><div class="gwf-link">${esc(s[fortschrittLang()] || s.de)}</div><div class="gwf-meta">${s.n.map(n => fortschrittNum(n)).join(" ")}</div></li>`).join("")}</ol>` : `<p class="gwf-empty">${esc(FT("noPlan"))}</p>`;
  const decided = `<div class="gwf-tablewrap"><table class="gwf-table"><thead><tr><th>${esc(FT("issue"))}</th><th>${esc(FT("decision"))}</th><th>${esc(FT("state"))}</th></tr></thead><tbody>${FORT_DECIDED.map(d => `<tr><td>${fortschrittNum(d.n)}</td><td>${esc(d[fortschrittLang()] || d.de)}</td><td><span class="gwf-state" data-state="unknown" data-fort-issue="${d.n}">…</span></td></tr>`).join("")}</tbody></table></div>`;
  const cards = blocked.map(x => `<article class="gwf-card"><div class="gwf-card-h"><span class="gwf-label gwf-wait">${esc(fortschrittLabels(x).find(l => /^(blockiert|geparkt|nach \.17|braucht-entscheidung)$/.test(l)) || FT("open"))}</span></div><p class="gwf-one">${esc(x.title || "")}</p><p class="gwf-meta">${fortschrittNum(x.number)}</p></article>`)
    .concat(prs.map(p => `<article class="gwf-card"><div class="gwf-card-h"><span class="gwf-label gwf-run">${esc(FT("prOpen"))}</span></div><p class="gwf-one">${esc(p.title || "")}</p><p class="gwf-meta">${fortschrittNum(p.number, true)}</p></article>`));
  const blockedHtml = cards.length ? cards.join("") : `<p class="gwf-empty">${esc(FT("noBlocked"))}</p>`;
  const book = S.book ? (S.book.title_short || S.book.title || S.book.branch || "") : "GhostWriter";
  root.innerHTML = fortschrittHead() + `<div class="gwf-headline"><span class="gwf-label gwf-done">${esc(FT("asof"))}</span><span class="gwf-meta">${esc(new Date().toLocaleDateString(fortschrittLang() === "en" ? "en-GB" : "de-AT"))}</span></div>`
    + `<section class="gwf-sec"><h2>${esc(FT("running"))}</h2>${run}</section>`
    + `<section class="gwf-sec"><h2>${esc(FT("order"))}</h2>${plan}</section>`
    + `<section class="gwf-sec"><h2>${esc(FT("decided"))}</h2>${decided}</section>`
    + `<section class="gwf-sec"><h2>${esc(FT("blocked"))}</h2>${blockedHtml}</section>`
    + `<footer class="gwf-foot"><span>${esc(FT("footer"))}: ${esc(book)}</span><span>${esc(FT("live"))} ${esc(fortschrittTime())}</span></footer>`;
  fortschrittBind(root);
  fortschrittLive(root, liveNums);
}
function fortschrittBind(root){
  root.querySelectorAll("[data-fort-act]").forEach(b => b.addEventListener("click", () => {
    if (b.dataset.fortAct === "reload") return fortschrittView();
    if (b.dataset.fortAct === "release") return releaseView();
    if (b.dataset.fortAct === "back") return show(S.book ? "project" : "library");
  }));
  root.querySelectorAll("[data-fort-lang]").forEach(b => b.addEventListener("click", () => { store.set("gw.fort.lang", b.dataset.fortLang); if (S.view === "release") releaseView(); else fortschrittView(); }));
}
function fortschrittSetState(root, n, st){
  root.querySelectorAll(`[data-fort-issue="${n}"]`).forEach(el => { el.dataset.state = st.key; el.textContent = st.text; });
}
function fortschrittLive(root, nums){
  fortschrittStop();
  const tick = async () => {
    if (FORT_WIDE.busy || S.view !== "fortschritt") return;
    FORT_WIDE.busy = true;
    for (const n of nums){
      if (S.view !== "fortschritt") break;
      try { const r = await rest("GET", `/repos/${fortschrittRepo()}/issues/${n}`); fortschrittSetState(root, n, fortschrittState(r)); }
      catch (e) { fortschrittSetState(root, n, {key:"unknown", text:FT("unknown")}); }
      await fortschrittSleep(120);
    }
    const t = root.querySelector("[data-fort-live]"); if (t) t.textContent = FT("live") + " " + fortschrittTime();
    FORT_WIDE.busy = false;
  };
  tick();
  FORT_WIDE.timer = setInterval(tick, 60000);
}
async function fortschrittLoad(root){
  try {
    const [issues, prs] = await Promise.all([
      rest("GET", `/repos/${fortschrittRepo()}/issues?state=open&per_page=100`),
      rest("GET", `/repos/${fortschrittRepo()}/pulls?state=open&per_page=50`)
    ]);
    if (S.view !== "fortschritt") return;
    fortschrittRender(root, (Array.isArray(issues) ? issues : []).filter(x => x && !x.pull_request), Array.isArray(prs) ? prs : []);
  } catch (e) {
    if (S.view !== "fortschritt") return;
    fortschrittRender(root, [], []);
    const note = document.createElement("p"); note.className = "gwf-empty"; note.setAttribute("role", "status");
    note.textContent = (e && e.message ? e.message : "GitHub ist nicht erreichbar.") + " Die Seite bleibt lesbar; Zustände stehen als „–“.";
    const first = root.querySelector(".gwf-headline"); if (first) first.after(note); else root.appendChild(note);
  }
}
function fortschrittView(){
  if (!fortschrittAllowed()) return fortschrittDenied();
  fortschrittStop();
  $("app").innerHTML = fortschrittShell(`<p class="gwf-empty">Wird gelesen …</p>`);
  const root = $("app").querySelector(".gwf");
  fortschrittBind(root);
  fortschrittLoad(root);
}

/* ---------- Release-Karte (Teil b) ---------- */
function relVersion(){ return {version:"", milestone:"", scope:"", auto:true, publish:true, notes:""}; }
function relInit(){
  if (REL) return REL;
  REL = {target:"GW-CODEBOSS", checks:FORT_CHECKS.map(c => c[0]), extra:"", versions:[relVersion()], targetId:store.get("gw.release.target") || "", preview:"", log:[]};
  return REL;
}
function relCheckText(){ return FORT_CHECKS.filter(c => REL.checks.includes(c[0])).map(c => c[1]).join(", ") || "–"; }
function releaseText(v){
  const ver = String((v && v.version) || "").trim() || "vX.Y.Z";
  const target = REL.target || "GW-CODEBOSS";
  const auto = v && v.auto ? `Dauerfreigabe auto-merge bis ${ver}` : "Keine Dauerfreigabe auto-merge";
  const scope = String((v && v.scope) || "").trim() || "–";
  const publish = v && v.publish ? "ja" : "nein";
  return `## Auftrag an ${target}: ${ver}

Ziel: ${target} setzt ${ver} nach den unten genannten Prüfungen um.

Umfang: ${scope}

${auto}

Arbeitsweise: ein Branch und ein PR je Auftrag, Merges als Merge-Commit, rote Prüfungen melden, Stillstand sofort melden.

Prüfungen vor dem Hochladen: ${relCheckText()}

Grenzen: kein Selbst-Merge, kein Release-PR, keine Version, keine Pins.

Hinweise: ${String((v && v.notes) || "").trim() || "–"}

Zusatz: ${String(REL.extra || "").trim() || "–"}

Veröffentlichen: ${publish}

Abnahme: Branch und PR genannt, Prüfbericht vollständig, offene Punkte und Risiken benannt.`;
}
function relAllText(){ return REL.versions.map(releaseText).join("\n\n---\n\n"); }
function relPreview(root){
  const p = root.querySelector("[data-rel-preview]"); if (p) p.textContent = relAllText();
}
function relRender(){
  const root = $("app").querySelector(".gwf"); if (!root) return;
  const vers = REL.versions.map((v, i) => `<article class="gwf-card gwf-relver" data-rel-card="${i}">
    <div class="gwf-card-h"><b>${esc(FT("version"))} ${i + 1}</b><button type="button" class="gwf-btn" data-rel-act="remove" data-i="${i}">${esc(FT("remove"))}</button></div>
    <label class="gwf-field">${esc(FT("version"))}<input class="gwf-in" data-rel-field="version" data-i="${i}" value="${esc(v.version)}" placeholder="v1.9.20"></label>
    <label class="gwf-field">${esc(FT("milestone"))}<span class="gwf-inline"><input class="gwf-in" data-rel-field="milestone" data-i="${i}" value="${esc(v.milestone)}"><button type="button" class="gwf-btn" data-rel-act="load" data-i="${i}">${esc(FT("load"))}</button></span></label>
    <label class="gwf-field">${esc(FT("scope"))}<input class="gwf-in" data-rel-field="scope" data-i="${i}" value="${esc(v.scope)}" placeholder="#1486, #1488"></label>
    <label class="gwf-check"><input type="checkbox" data-rel-field="auto" data-i="${i}"${v.auto ? " checked" : ""}> ${esc(FT("auto"))}</label>
    <label class="gwf-check"><input type="checkbox" data-rel-field="publish" data-i="${i}"${v.publish ? " checked" : ""}> ${esc(FT("publish"))}</label>
    <label class="gwf-field">${esc(FT("notes"))}<textarea class="gwf-in" rows="2" data-rel-field="notes" data-i="${i}">${esc(v.notes)}</textarea></label>
  </article>`).join("");
  root.innerHTML = fortschrittHead() + `<div class="gwf-headline"><span class="gwf-label gwf-run">${esc(FT("release"))}</span><span class="gwf-meta">${esc(FT("order2"))}</span></div>
    <section class="gwf-sec"><div class="gwf-relgrid">
      <label class="gwf-field">${esc(FT("target"))}<select class="gwf-in" data-rel-field="target">${["GW-CODEBOSS", "GW-PLAN", "GW-MERGE", "GW-CODE", "GW-CODE-2"].map(t => `<option${t === REL.target ? " selected" : ""}>${t}</option>`).join("")}</select></label>
      <div class="gwf-field">${esc(FT("checks"))}<div class="gwf-checks">${FORT_CHECKS.map(([k, l]) => `<label class="gwf-check"><input type="checkbox" data-rel-check="${k}"${REL.checks.includes(k) ? " checked" : ""}> ${esc(l)}</label>`).join("")}</div></div>
      <label class="gwf-field">${esc(FT("extra"))}<textarea class="gwf-in" rows="3" data-rel-field="extra">${esc(REL.extra)}</textarea></label>
    </div></section>
    <section class="gwf-sec"><h2>${esc(FT("versions"))}</h2>${vers}<button type="button" class="gwf-btn" data-rel-act="add">${esc(FT("addVersion"))}</button></section>
    <section class="gwf-sec"><div class="gwf-row"><button type="button" class="gwf-btn gwf-btn-pri" data-rel-act="preview">${esc(FT("preview"))}</button><button type="button" class="gwf-btn" data-rel-act="send">${esc(FT("send"))}</button><button type="button" class="gwf-btn" data-fort-act="reload">${esc(FT("running"))}</button></div>
      <label class="gwf-field">${esc(FT("targetConv"))}<input class="gwf-in" data-rel-field="targetId" value="${esc(REL.targetId)}" placeholder="z. B. 1234abcd-…"></label>
      <p class="gwf-meta">${esc(FT("noToken"))}</p></section>
    <section class="gwf-sec"><h2>${esc(FT("text"))}</h2><pre class="gwf-pre" data-rel-preview>${esc(REL.preview || relAllText())}</pre></section>
    <section class="gwf-sec"><h2>${esc(FT("log"))}</h2><ol class="gwf-log">${REL.log.length ? REL.log.map(l => `<li><span class="${l.ok ? "gwf-done" : "gwf-err"}">${esc(l.ok ? FT("sent") : FT("failed"))}</span> ${esc(l.time)} · ${esc(l.target)} · ${esc(l.length)} Zeichen · ${esc(l.first)}</li>`).join("") : `<li class="gwf-meta">–</li>`}</ol></section>`;
  fortschrittBind(root);
  root.querySelectorAll("[data-rel-act]").forEach(b => b.addEventListener("click", async () => {
    if (b.dataset.relAct === "add"){ REL.versions.push(relVersion()); return relRender(); }
    if (b.dataset.relAct === "remove"){ if (REL.versions.length > 1) REL.versions.splice(Number(b.dataset.i), 1); return relRender(); }
    if (b.dataset.relAct === "load") return relLoadIssues(root, Number(b.dataset.i));
    if (b.dataset.relAct === "preview"){ REL.preview = relAllText(); return relPreview(root); }
    if (b.dataset.relAct === "send") return relSend(root);
  }));
  root.querySelectorAll("[data-rel-field]").forEach(el => {
    const upd = () => {
      const f = el.dataset.relField;
      if (f === "target") REL.target = el.value;
      else if (f === "extra") REL.extra = el.value;
      else if (f === "targetId"){ REL.targetId = el.value.trim(); store.set("gw.release.target", REL.targetId); }
      else { const v = REL.versions[Number(el.dataset.i)]; if (v) v[f] = el.type === "checkbox" ? el.checked : el.value; }
      relPreview(root);
    };
    el.addEventListener("input", upd); el.addEventListener("change", upd);
  });
  root.querySelectorAll("[data-rel-check]").forEach(el => el.addEventListener("change", () => {
    const k = el.dataset.relCheck;
    REL.checks = el.checked ? Array.from(new Set(REL.checks.concat(k))) : REL.checks.filter(x => x !== k);
    relPreview(root);
  }));
  root.querySelectorAll("[data-fort-act]").forEach(b => b.addEventListener("click", () => { if (b.dataset.fortAct === "reload") fortschrittView(); }));
}
async function relLoadIssues(root, i){
  const v = REL.versions[i]; if (!v) return;
  try {
    const list = await rest("GET", `/repos/${fortschrittRepo()}/issues?state=open&per_page=100`);
    const want = String(v.milestone || "").trim().toLowerCase();
    const nums = (Array.isArray(list) ? list : []).filter(x => x && !x.pull_request && (!want || String((x.milestone && x.milestone.title) || "").toLowerCase() === want)).map(x => x.number);
    v.scope = nums.map(n => "#" + n).join(", ");
    const input = root.querySelector(`[data-rel-field="scope"][data-i="${i}"]`); if (input) input.value = v.scope;
    relPreview(root);
  } catch (e) { REL.log.unshift({time:fortschrittTime(), target:REL.target, length:0, first:(e && e.message) || "Issues nicht lesbar", ok:false}); relRender(); }
}
function relTargetId(){
  const raw = String(REL.targetId || "").trim();
  const m = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(raw);
  return m ? m[0] : raw;
}
async function relSend(root){
  const id = relTargetId();
  if (!id){ REL.log.unshift({time:fortschrittTime(), target:REL.target, length:0, first:FT("noToken"), ok:false}); return relRender(); }
  for (const v of REL.versions){
    const text = releaseText(v), first = text.split("\n")[0].slice(0, 80);
    try {
      if (typeof ohFetch !== "function") throw {message:"OpenHands-Schnittstelle fehlt."};
      const r = await ohFetch("/api/v1/app-conversations/" + encodeURIComponent(id) + "/send-message", {method:"POST", body:JSON.stringify({role:"user", content:[{type:"text", text}], run:true})});
      if (!r || r.success !== true) throw {message:"Nicht angenommen."};
      REL.log.unshift({time:fortschrittTime(), target:REL.target + " · " + (v.version || "vX.Y.Z"), length:text.length, first, ok:true});
    } catch (e) { REL.log.unshift({time:fortschrittTime(), target:REL.target + " · " + (v.version || "vX.Y.Z"), length:text.length, first:(e && e.message) || "Fehler", ok:false}); relRender(); return; }
    await fortschrittSleep(1500);
  }
  REL.preview = relAllText(); relRender();
}
function releaseView(){
  if (!fortschrittAllowed()) return fortschrittDenied();
  fortschrittStop(); relInit();
  $("app").innerHTML = fortschrittShell(`<p class="gwf-empty">Wird geladen …</p>`);
  relRender();
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {fortschritt:fortschrittView, release:releaseView});

