/* ---------- Laden ---------- */
function repoFullName(info){
  const n = info && (info.full_name || info.fullName || info.name_with_owner || info.nameWithOwner);
  return typeof n === "string" && /^[\w.-]+\/[\w.-]+$/.test(n) ? n : "";
}
async function repoRenameCheck(current){   // #1072: GitHub leitet den alten Namen weiter; der gespeicherte Name wird nachgezogen
  if (!GW_PORTS || !GW_PORTS.git || typeof GW_PORTS.git.repoInfo !== "function" || !S.owner || !S.repo) return null;
  let info; try { info = await GW_PORTS.git.repoInfo(S.owner, S.repo); } catch (e) { return null; }
  if (current && !current()) return null;
  const full = repoFullName(info), old = S.owner + "/" + S.repo;
  if (!full || full === old) return null;
  [S.owner, S.repo] = full.split("/");
  if (!current) store.set("gw.repo", full);
  return {from: old, to: full, caseOnly: full.toLowerCase() === old.toLowerCase()};
}
function repoRenameText(r){
  return !r ? "" : r.caseOnly
    ? `Die Schreibweise des Repositorys wurde korrigiert: „${r.from}“ → „${r.to}“. Der gespeicherte Name ist aktualisiert.`
    : `Das Repository wurde umbenannt: „${r.from}“ → „${r.to}“. Der gespeicherte Name ist aktualisiert; GitHub leitet den alten Namen weiter. Prüfe die GitHub-Pages-Adresse und den persönlichen Skill.`;
}
async function loadRepo(spec){
  if (GW_PORTS.repoOpeningBook){
    S.msg = {kind:"err", html:"Das Buch wird gerade geöffnet. Bitte kurz warten."};
    return show("connect", spec);
  }
  const m = /(?:github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(spec.trim());
  if (!m){ S.msg = {kind:"err", html:"Bitte als owner/repo eingeben."}; return show("connect", spec); }
  const attempt = GW_PORTS.beginRepoOpen && GW_PORTS.beginRepoOpen();
  const current = attempt && attempt.current;
  [S.owner, S.repo] = [m[1], m[2]];
  const requested = S.owner + "/" + S.repo;
  if (!attempt) store.set("gw.repo", requested);
  S.files.clear(); S.lib = null; S.libCfg = undefined; S.webJobs = {}; S.stale = 0;
  if (attempt){
    busy("Bücherregal wird geladen …");
    await attempt.account;
    if (!current()) return;
  }
  const rename = await repoRenameCheck(current);
  if (current && !current()) return;
  S.repoRename = rename;
  if (!attempt) busy("Bücherregal wird geladen …");
  let lib;
  const read = attempt ? {current, standalone:false} : null;
  try { lib = await readLibrary(false, read); }
  catch (e) {
    if (current && !current()) return;
    const message = gwNetErr(e.first) || gwNetErr(e.second) ? "Dieses Repository wurde auf diesem Gerät noch nie geöffnet und es gibt gerade kein Netz. Öffne es einmal mit Netz, danach geht es auch offline." : await repoMissingText(e.first);
    if (current && !current()) return;
    S.msg = {kind:"err", html:esc(message)}; S.owner = ""; return show("connect", spec);
  }
  if (current && !current()) return;
  if (attempt && !read.standalone) attempt.remember(S.owner + "/" + S.repo, requested);
  S.lib = lib;
  S.libAt = Date.now();
  S.msg = S.repoRename ? {kind:"warn", html: esc(repoRenameText(S.repoRename))} : null;
  if ((S.lib.books || []).length === 1){
    const branch = S.lib.books[0].branch;
    if (!attempt) return openBook(branch);
    const opened = await attempt.openBook(branch);
    if (!read.standalone || !current()) return;
    if (opened && S.book) attempt.remember(S.owner + "/" + S.repo, requested);
    else { S.owner = ""; return show("connect", spec); }
    return;
  }
  show("library");
}
async function repoMissingText(e){   // #729: ein 404 auf library.json heißt nicht „Fehler der App“; erst klären, ob das Repository erreichbar ist
  if (!e || e.code !== "http_404") return errText(e);
  const name = S.owner + "/" + S.repo;
  try { await GW_PORTS.git.listDir("", ""); }
  catch (e3) {
    if (e3 && e3.code === "http_404") return "„" + name + "“ wurde nicht gefunden – oder der Token hat dafür keinen Zugriff (bei privaten Repositories antwortet GitHub ebenfalls mit „nicht gefunden“). Prüfe owner/repo und ob der Token genau dieses Repository enthält" + (S.login && S.login !== "chat" ? " (angemeldet als „" + S.login + "“; ist das das richtige Konto?)" : "") + "." + (S.login && S.login !== "chat" && S.owner && S.owner.toLowerCase() !== S.login.toLowerCase() ? " Gehört das Repository einem anderen Konto und du bist dort Collaborator, braucht es einen klassischen Token (Recht „repo“); ein Fine-grained Token gilt nur für Repositories des eigenen Kontos." : "");
    return errText(e3);
  }
  return "„" + name + "“ ist erreichbar, enthält aber weder ein Bücherregal (library.json) noch ein Buch (ghostwriter-index.json). Ein Programm-Repository ist kein Buch: Wähle das Repository, in dem dein Buch oder deine Bibliothek liegt.";
}
async function loadBookData(ref, overlay){
  S.readRef = ref; S.files.clear(); S.stale = 0;
  S.idx = {project:{}, chapters:[]};
  S.idxMissing = false;
  try { const ix = await getFile("ghostwriter-index.json", ref, true, true); S.idx = JSON.parse(ix.text); S.head = ix.commit || S.head; } catch (e) { S.idxMissing = true; }   // nicht still übergehen: Summen dann aus den Kostendateien (#754)
  const gy = await getFile("ghostwriter.yml", ref, true, true); if (gy.commit) S.head = gy.commit;
  S.cfg = {}; try { S.cfg = window.jsyaml.load(gy.text) || {}; } catch (e) {}
  buildStruct();
  if (S.idxMissing) await costsFromFiles(ref);
  S.checks = []; try { const d = window.jsyaml.load((await getFile("editorial/checks.yml", ref)).text); S.checks = ((d && d.checks) || []).filter(e => e && e.kind && e.result).map(e => {
    // js-yaml liest unquotierte Kalenderdaten als Date; wie scripts/checks.py nur das ISO-Datum behalten (#984).
    return Object.prototype.toString.call(e.date) === "[object Date]" && Number.isFinite(e.date.getTime()) ? {...e, date:e.date.toISOString().slice(0, 10)} : e;
  }); } catch (e) {}
  S.rules = await getFile("SCHREIBREGELN.md", ref).then(f => f.text.slice(0, 8000)).catch(() => "");
  // nur lokal gespeicherte Änderungen (Anschluss mit Outbox, #662) liegen über dem Stand von GitHub, bis sie hochgeladen sind
  const pend = GW_PORTS.outbox && S.book ? await GW_PORTS.outbox.overlay(S.book.branch).catch(() => []) : [];
  if (pend.length || overlay) applyOverlay(ref, pend.concat(overlay || []));
}
function applyOverlay(ref, overlay){ // eben Geschriebenes sofort zeigen, auch wenn GitHub noch den alten Stand liefert
  overlay.forEach(f => { const k = ref + "|" + f.path, o = S.files.get(k); if (!o || o.text !== f.content) S.files.set(k, {text:f.content, commit:(o && o.commit) || S.head, sha:""}); });
  const g = overlay.slice().reverse().find(f => f.path === "ghostwriter.yml"); if (g){ try { S.cfg = window.jsyaml.load(g.content) || S.cfg; } catch (e) {} buildStruct(); }
}
/* Kosten ohne Index (#754): wie scripts/render_view.py aus costs/project.yml und chapters/<Kapitel>/costs/<Abschnitt>.yml summieren (nur Backend- und Action-Kosten). */
function costSum(text){
  let d = null; try { d = window.jsyaml.load(text); } catch (e) {}
  const es = ((d && d.entries) || []).filter(e => e && ["backend_api", "action_api"].includes(e.source || "backend_api"));
  const am = es.filter(e => e.cost_amount != null && e.cost_amount !== "").map(e => Number(e.cost_amount));
  return {amount:am.length ? am.reduce((a, b) => a + b, 0) : null, estimated:es.some(e => e.cost_status === "estimated")};
}
const costText = c => c.amount == null ? "–" : (c.estimated ? "≈ " : "") + c.amount.toFixed(2).replace(".", ",") + " €";
async function costsFromFiles(ref){
  const read = async path => { try { return costSum((await getFile(path, ref, true)).text); } catch (e) { return {amount:null, estimated:false}; } };
  const proj = await read("costs/project.yml"), secs = (S.struct || []).flatMap(c => (c.sections || []).map(s => ({c, s})));
  const got = await pool(secs, 6, async x => read(x.c.path + "/costs/" + x.s.id + ".yml"));
  secs.forEach((x, i) => { const c = got[i] || {amount:null, estimated:false}; x.s.cost = {amount:c.amount, estimated:c.estimated, text:costText(c)}; });
  const all = [proj].concat(got.filter(Boolean)), am = all.filter(c => c.amount != null);
  S.struct.forEach(c => { const l = c.sections.map(s => s.cost).filter(k => k && k.amount != null), a = l.length ? l.reduce((x, k) => x + k.amount, 0) : null, est = l.some(k => k.estimated); c.cost = {amount:a, estimated:est, text:costText({amount:a, estimated:est})}; });
  const sum = am.length ? am.reduce((a, c) => a + c.amount, 0) : null, est = all.some(c => c.estimated);
  S.idx.project = Object.assign(S.idx.project || {}, {cost:{amount:sum, estimated:est, text:costText({amount:sum, estimated:est})}});
}
function buildStruct(){
  const ixC = new Map((S.idx.chapters || []).map(c => [c.id, c])), ixS = new Map((S.idx.chapters || []).flatMap(c => (c.sections || []).map(s => [s.id, s])));
  const src = (S.cfg.structure && S.cfg.structure.chapters) || S.idx.chapters || [];
  S.struct = src.map(c => ({id:c.id, title:c.title, path:c.path, status:c.status || (ixC.get(c.id) || {}).status || "planned", cost:(ixC.get(c.id) || {}).cost,
    sections:(c.sections || []).map(s => ({id:s.id, title:s.title, path:s.path, status:(ixS.get(s.id) || {}).status || "planned", cost:(ixS.get(s.id) || {}).cost}))}));
  if (GW_PORTS.onBookStruct) { try { GW_PORTS.onBookStruct(); } catch (e) {} }   // #1381: Ansichten ziehen nach, wenn die Struktur erst später kommt
}
/* #1381: Die Buchansicht wartet auf ihre Daten, statt sich auf einen früheren Ladevorgang zu verlassen (Erstaufbau, Reload, Deep-Link). */
async function ensureBookStruct(){
  if ((S.struct || []).length || !S.book) return;
  await loadBookData(S.readRef || (S.pr ? workOf(S.book) : S.book.branch));
}
async function openBook(branch){
  S.book = (S.lib.books || []).find(b => b.branch === branch); if (!S.book) return;
  if (S.book.missing){ S.msg = {kind:"err", html:esc("Dieses Buch wurde nicht gefunden: Der Branch „" + S.book.branch + "“ fehlt im Repository. Prüfe library.json oder lege den Branch wieder an.")}; S.book = null; return show("library"); }
  const rn = S.repoRename; S.repoRename = null; S.chap = null; S.sec = null; S.chat = []; S.msg = rn ? {kind:"warn", html: esc(repoRenameText(rn))} : null; S.mergeNote = null; S.showAll = false; crumbs(); busy("Buch wird geöffnet …");
  try {
    let prErr = null; S.pr = await openPR(S.book).catch(e => { prErr = e; return null; });
    if (S.pr) await prCommits(S.pr);
    // ohne Netz den Branch lesen, von dem zuletzt gelesen wurde (meist der Arbeits-Branch), nicht den Buch-Branch (#744)
    let ref = S.pr ? workOf(S.book) : S.book.branch;
    if (!S.pr && GW_PORTS.snap && (gwNetErr(prErr) || (GW_PORTS.outbox && GW_PORTS.outbox.offline()))){ const meta = await GW_PORTS.snap.meta(S.owner + "/" + S.repo); if (meta && meta.branch === S.book.branch && meta.readRef) ref = meta.readRef; }
    await loadBookData(ref);
    if (!S.stale && GW_PORTS.snap) GW_PORTS.snap.setMeta(S.owner + "/" + S.repo, {branch:S.book.branch, readRef:ref});
    await loadRole();
    S.skills = null; S.skillsFor = ""; loadSkills().then(() => { if (S.view === "project" || S.view === "chapter" || S.view === "section") { const h = document.querySelector(".claude .ch-head p"); if (h) h.innerHTML = skillLine(h.dataset.base || h.textContent); } }).catch(() => {});
    const view = show("project");
    if (typeof ohBookCheck === "function") ohBookCheck({quiet:true}).catch(() => {});
    await view;
    return S.view === "project" && (!S.msg || S.msg.kind !== "err");
  } catch (e) { S.msg = {kind:"err", html:esc(gwNetErr(e) ? "Dieses Buch ist noch nicht auf diesem Gerät. Öffne es einmal mit Netz, danach geht es auch offline." : errText(e))}; S.book = null; show("library"); }
}


/* library.json lesen (Rückfall: ein einzelnes Buch mit ghostwriter-index.json). Wirft {first, second} mit den beiden Fehlern. `fresh`: nie ein veralteter Stand als frisch (#954). */
async function readLibrary(fresh, read){
  const current = read && read.current;
  const options = current ? {current} : undefined;
  try {
    const lib = JSON.parse((await getFile("library.json", "", !!fresh, !fresh, options)).text);
    if (current && (!lib || !Array.isArray(lib.books))) throw new SyntaxError("library.json enthält keine Bücherliste.");
    return lib;
  }
  catch (e) {
    if (e instanceof SyntaxError || (current && !current())) throw {first:e, second:e, invalid:true};
    try {
      await getFile("ghostwriter-index.json", "", !!fresh, !fresh, options);
      if (read) read.standalone = true;
      return {books:[{branch:"main", title:S.repo, status:"ready", work_branch:"ghostwriter/main"}]};
    }
    catch (e2) { throw {first:e, second:e2}; }
  }
}
const hhmm = t => new Date(t).toLocaleTimeString("de-DE", {hour:"2-digit", minute:"2-digit"});
const stamp = t => new Date(t).toLocaleString("de-DE", {day:"numeric", month:"numeric", hour:"2-digit", minute:"2-digit"}) + " Uhr";
async function existingBranches(){   // Namen aller Branches des Repositorys; null, wenn die Liste nicht lesbar ist (dann nichts markieren)
  try { const names = new Set(); for (let p = 1; p <= 5; p++){ const l = await GW_PORTS.git.listBranches(S.owner, S.repo, p); l.forEach(b => names.add(b.name)); if (l.length < 100) return names; } return null; }
  catch (e) { return null; }
}
/* Neu laden (#954): Stand frisch von GitHub holen, nur lesend, ohne KI. Lokale Änderungen in der Outbox bleiben unberührt. */
async function reloadShelf(){
  if (S.reloading || !S.owner || !S.lib) return;
  S.reloading = true; crumbs();
  try {
    const old = S.lib, oldBranches = new Set((old.books || []).map(b => b.branch));
    let lib;
    try { lib = await readLibrary(true); }
    catch (e) {
      const err = e.first || e;
      if (e.invalid) S.msg = {kind:"err", html:"Die Datei library.json ist kein gültiges JSON. Das Bücherregal bleibt, wie es war. Das ist kein Fehler der App: Die Datei im Repository muss repariert werden."};
      else if (gwNetErr(err) || gwNetErr(e.second)){
        let t = S.stale || S.libAt || 0; if (!t){ try { await getFile("library.json", "", true, true); t = S.stale; } catch (x) {} }
        S.msg = {kind:"err", html:"Kein Netz – du siehst den Stand vom " + (t ? stamp(t) : "letzten Öffnen") + "."};
      } else if (err && err.code === "http_401") S.msg = {kind:"err", html:esc("Der Token ist abgelaufen oder ungültig. Melde dich mit einem neuen Token an.")};
      else if (err && err.code === "http_403") S.msg = {kind:"err", html:esc("GitHub verweigert den Zugriff: Der Token hat für dieses Repository keine Berechtigung" + (S.login && S.login !== "chat" ? " (angemeldet als „" + S.login + "“; ist das das richtige Konto?)" : "") + ".")};
      else S.msg = {kind:"err", html:esc(await repoMissingText(err))};
      return show("library");
    }
    S.files.clear(); S.stale = 0; S.libCfg = undefined; S.webJobs = {}; S.lib = lib; S.libAt = Date.now(); if (typeof REL_ALL !== "undefined") REL_ALL.p = null;
    const names = await existingBranches(), notes = [];
    (lib.books || []).forEach(b => { b.missing = !!(names && names.size && !names.has(b.branch)); });
    const gone = (lib.books || []).filter(b => b.missing), added = (lib.books || []).filter(b => !oldBranches.has(b.branch)).length, removed = [...oldBranches].filter(br => !(lib.books || []).some(b => b.branch === br)).length;
    if (added) notes.push(added === 1 ? "1 Buch neu" : added + " Bücher neu");
    if (removed) notes.push(removed === 1 ? "1 Buch nicht mehr im Regal" : removed + " Bücher nicht mehr im Regal");
    if (gone.length) notes.push(gone.length === 1 ? "1 Buch nicht gefunden (Branch fehlt)" : gone.length + " Bücher nicht gefunden (Branch fehlt)");
    let n = 0; try { n = GW_PORTS.outbox && GW_PORTS.outbox.count ? await GW_PORTS.outbox.count() : 0; } catch (x) {}
    if (n) notes.push(n === 1 ? "1 Änderung noch nicht hochgeladen (bleibt auf diesem Gerät erhalten)" : n + " Änderungen noch nicht hochgeladen (bleiben auf diesem Gerät erhalten)");
    S.msg = {kind:gone.length || n ? "warn" : "ok", html:"Stand von GitHub, eben geladen (" + hhmm(S.libAt) + ")." + (notes.length ? " " + esc(notes.join(" · ")) + "." : "")};
    show("library");
  } finally { S.reloading = false; crumbs(); }
}
