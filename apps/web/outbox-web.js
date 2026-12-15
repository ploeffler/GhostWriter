/* ---------- Outbox: Änderungen, die nur auf diesem Gerät liegen (#662, #61) ----------
   Ohne Netz wird ein Abschnitt zuerst lokal gesichert (IndexedDB) und später hochgeladen. Nichts wird still überschrieben: Hat sich eine Datei auf GitHub
   inzwischen geändert, bleibt die lokale Fassung liegen und die Leiste meldet einen Konflikt (die Lösung folgt). Die Leiste oben ist nicht wegklickbar,
   solange etwas wartet; beim Verlassen der Seite fragt der Browser nach. Ein Eintrag: {id, repo, book:{branch, work_branch}, files:[{path, content}],
   message, action, seen:{path: Blob-Kennung|null}, login, user_id, account_version:1, account_key, created, state:"wartet"|"konflikt"|"fehler", error}. */
const OUTBOX_DAY = 24 * 3600 * 1000;
/* Gemeinsame Datenbank „gw-web“ (Version 3, #744/#1294a): Speicher „outbox“ (wartende Änderungen), „files“ (Offline-Bestand gelesener Dateien,
   snap-web.js) und „sync“ (letzter erfolgreicher Abgleich je Konto und Repository). */
function gwDb(){
  if (gwDb.p) return gwDb.p;
  gwDb.p = new Promise((ok, no) => {
    const r = indexedDB.open("gw-web", 3);
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains("outbox")) d.createObjectStore("outbox", {keyPath:"id", autoIncrement:true}); if (!d.objectStoreNames.contains("files")) d.createObjectStore("files", {keyPath:"key"}); if (!d.objectStoreNames.contains("sync")) d.createObjectStore("sync", {keyPath:"key"}); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  return gwDb.p;
}
function outboxStore(){
  if (typeof indexedDB === "undefined"){            // Rückfall (Tests, sehr alte Browser): nur im Arbeitsspeicher, geht beim Neuladen verloren
    const m = new Map(); let n = 0;
    return {mem:true, all:async () => [...m.values()].sort((a, b) => a.id - b.id), put:async e => { if (!e.id) e.id = ++n; m.set(e.id, JSON.parse(JSON.stringify(e))); return e.id; }, del:async id => { m.delete(id); }};
  }
  const db = gwDb();
  const run = (mode, fn) => db.then(d => new Promise((ok, no) => { const t = d.transaction("outbox", mode), q = fn(t.objectStore("outbox")); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }));
  return {mem:false, all:() => run("readonly", s => s.getAll()).then(a => (a || []).sort((x, y) => x.id - y.id)), put:e => run("readwrite", s => s.put(e)), del:id => run("readwrite", s => s.delete(id))};
}
function syncStore(){
  if (typeof indexedDB === "undefined"){
    const m = new Map();
    return {mem:true, get:async k => m.get(k) || null, put:async e => { m.set(e.key, JSON.parse(JSON.stringify(e))); }};
  }
  const db = gwDb();
  const run = (mode, fn) => db.then(d => new Promise((ok, no) => { const t = d.transaction("sync", mode), q = fn(t.objectStore("sync")); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }));
  return {mem:false, get:k => run("readonly", s => s.get(k)).then(r => r || null), put:e => run("readwrite", s => s.put(e))};
}
const OB = outboxStore(), OB_SYNC = syncStore();
const obNetDown = () => NET.online === false || NET.github === false;
const obRepo = () => S.owner ? S.owner + "/" + S.repo : "";
const obAcctTag = a => a && a.user_id ? "u" + a.user_id : a && a.key ? "k" + a.key : "local";
const obSyncKey = (repo, a) => obAcctTag(a) + ":" + (repo || "");
async function obSyncGet(repo, a){ try { return await OB_SYNC.get(obSyncKey(repo, a)); } catch (e) { return null; } }
async function obSyncPut(repo, a, at, login){ try { await OB_SYNC.put({key:obSyncKey(repo, a), repo:repo || "", at, login:login || ""}); } catch (e) {} }
function obClock(at){ try { return new Date(at).toLocaleTimeString("de-DE", {hour:"2-digit", minute:"2-digit"}); } catch (e) { return ""; } }
const OB_BLOCK = {proof:"Probedruck braucht eine Verbindung zu GitHub.", edition:"Auflage braucht eine Verbindung zu GitHub.", update:"Update-Prüfung braucht eine Verbindung zu GitHub.", library:"Bibliotheks-Abgleich braucht eine Verbindung zu GitHub."};
const obSameAccount = (e, a) => !!(a && e.user_id === a.user_id && a.user_id > 0);
const obLocalAccount = (e, a) => obSameAccount(e, a) || !!(a && !e.user_id && e.account_key && e.account_key === a.key);
const obAccount = () => GW_PORTS.git.account({cached:true}).catch(() => null);
async function obMine(){ const r = obRepo(), a = await obAccount(); return (await OB.all()).filter(e => (!r || e.repo === r) && obLocalAccount(e, a)); }
async function obEntryAccount(e){
  const a = await GW_PORTS.git.account({fresh:true});
  if (!obSameAccount(e, a)) throw {code:"account_changed", message:e.login ? `Wechsle zum Konto ${e.login}, um hochzuladen.` : "Das Konto dieser Änderung ist noch nicht ermittelt. Bitte erneut anmelden und hochladen."};
  return a;
}
function obPlace(path){   // verständlicher Ort einer Datei: „Abschnitt 2.1 …“, sonst der Pfad
  let hit = ""; try { chapters().forEach((c, ci) => (c.sections || []).forEach((s, si) => { if (s.path === path) hit = `Abschnitt ${ci + 1}.${si + 1} „${s.title}“`; })); } catch (e) {}
  return hit || path;
}
GW_PORTS.outbox = {
  offline: obNetDown,
  blocked(action){ return obNetDown() ? {blocked:true, reason:OB_BLOCK[action] || "braucht eine Verbindung"} : {blocked:false, reason:""}; },
  async status(repo){
    const r = repo || obRepo(), a = await obAccount(), mine = await obMine(), sync = await obSyncGet(r, a);
    return {repo:r, account:a ? {login:a.login, user_id:a.user_id} : null, at:(sync && sync.at) || 0, login:(sync && sync.login) || "",
      pending:mine.length, offline:obNetDown()};
  },
  async pending(branch){ return (await obMine()).some(e => !branch || e.book.branch === branch); },
  async count(){ return (await obMine()).length; },
  async add(e){
    const sourceToken = token(), a = await GW_PORTS.git.account().catch(() => null);
    const key = a ? a.key : await GW_PORTS.git.accountKey().catch(() => "");
    // Auch ohne ermitteltes Konto lokal sichern; solche neuen Einträge sind keine Alt-Einträge.
    e.login = a ? a.login : ""; e.user_id = a ? a.user_id : null; e.account_key = a || token() === sourceToken ? key : ""; e.account_version = 1;
    e.created = Date.now(); e.state = "wartet";
    await OB.put(e);
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (x) {}   // Browser soll den Speicher nicht von selbst räumen
    await obRender();
    return (await OB.all()).length;
  },
  async overlay(branch){   // lokale Dateien dieses Buchs, ältere zuerst, damit spätere gewinnen
    const out = []; (await obMine()).filter(e => e.book.branch === branch).forEach(e => out.push(...e.files)); return out;
  },
  list: () => OB.all(),
  flush: obFlush
};
let OB_BUSY = false, OB_ACCOUNT_ERROR = "";
async function obFlush(){
  if (OB_BUSY || obNetDown() || !token()) return;
  const run = async () => {
    OB_BUSY = true; OB_ACCOUNT_ERROR = "";
    const home = {owner:S.owner, repo:S.repo, book:S.book}, runToken = token(), blocked = new Set(), upPaths = new Set(); let done = 0, bookDone = new Set();
    try {
      const a = await GW_PORTS.git.account({fresh:true});
      await GW_PORTS.git.withAccount(a, async guard => {
      for (const e of await OB.all()){
        guard();
        const legacy = !("login" in e) && !("user_id" in e) && !e.account_version;
        if (legacy || (!e.user_id && e.account_key && e.account_key === a.key)){
          e.login = a.login; e.user_id = a.user_id; e.account_version = 1; e.account_key = a.key; await OB.put(e); guard();
        }
        if (!obSameAccount(e, a)) continue;
        if (e.state === "spaeter") continue;                                                // zur Klärung auf eigenem Branch abgelegt: hält nichts auf
        const [o, r] = e.repo.split("/");
        if (home.owner && home.owner + "/" + home.repo !== e.repo) continue;               // anderes Repository ist geöffnet: später
        if (blocked.has(e.repo + "|" + e.book.branch)) continue;                           // ein Konflikt hält spätere Änderungen am selben Buch an
        if (!home.owner){ S.owner = o; S.repo = r; }
        try {
          const b = {branch:e.book.branch, work_branch:e.book.work_branch || undefined}, work = await prepareWork(b); guard();
          const todo = []; let conflict = "";
          for (const f of e.files){
            let remote = null; try { remote = await getFile(f.path, work, true); } catch (x) {}
            guard();
            const was = e.seen[f.path];
            if (remote && remote.text === f.content) continue;                             // liegt schon so auf GitHub (etwa nach einem unklaren Fehler)
            if (remote && typeof hwIs === "function" && hwIs(f.path)){                       // Hinweisliste (#1031): nach Kennung zusammenführen, nichts geht verloren, nichts wird doppelt
              const m = hwMergeTexts(f.content, remote.text);
              if (m === null){ conflict = f.path; e.conflict = {path:f.path, remote:{text:remote.text, sha:remote.sha}}; break; }
              if (m === remote.text) continue;                                             // alle Hinweise stehen dort schon
              f.content = m; e.seen[f.path] = remote.sha; e.merged = true; await OB.put(e); todo.push(f); continue;
            }
            if (was && remote && remote.sha !== was){
              // GitHub hat sich geändert: ohne Überschneidung (andere Absätze) von selbst zusammenführen, sonst Konflikt zur Entscheidung
              const base = e.base && e.base[f.path];
              if (typeof base === "string"){
                const chunks = merge3(base, f.content, remote.text);
                if (!m3Conflicts(chunks)){ f.content = m3Join(chunks, []); e.seen[f.path] = remote.sha; e.base[f.path] = remote.text; e.merged = true; await OB.put(e); todo.push(f); continue; }
              }
              conflict = f.path; e.conflict = {path:f.path, remote:{text:remote.text, sha:remote.sha}}; break;
            }
            todo.push(f);
          }
          if (conflict){ e.state = "konflikt"; e.error = obPlace(conflict); await OB.put(e); blocked.add(e.repo + "|" + e.book.branch); continue; }
          guard();
          if (todo.length) await GW_PORTS.git.pushFiles(work, todo, e.message + (e.merged ? " (mit dem Stand auf GitHub zusammengeführt)" : ""), e.action);
          guard();
          if (todo.length && !(await openPR(b))) { try { await GW_PORTS.git.createPR({head:work, base:b.branch, title:`GhostWriter: Änderungen für ${b.branch}`, body:"Angelegt mit " + GW_PORTS.agent + ". Übernahme ins Buch nur nach ausdrücklicher Bestätigung."}); } catch (x) {} }
          guard();
          await OB.del(e.id); await obSyncPut(e.repo, a, Date.now(), a.login); done++; bookDone.add(e.repo + "|" + e.book.branch); e.files.forEach(f => upPaths.add(f.path));
        } catch (err) {
          if (err && (err.code === "offline" || err.code === "server_unavailable" || err.code === "no_token" || err.code === "account_changed")){ if (err.code === "account_changed") OB_ACCOUNT_ERROR = errText(err); break; }   // später noch einmal
          e.state = "fehler"; e.error = errText(err); await OB.put(e); blocked.add(e.repo + "|" + e.book.branch);
        } finally { if (!home.owner){ S.owner = ""; S.repo = ""; } }
      }
      });
    } catch (err) {
      OB_ACCOUNT_ERROR = errText(err);
      // Nicht ermitteltes oder gewechseltes Konto: nichts zuordnen oder hochladen, lokal erhalten.
    } finally { OB_BUSY = false; }
    if (done && token() === runToken && home.book && bookDone.has(home.owner + "/" + home.repo + "|" + home.book.branch)){
      try { S.pr = await openPR(home.book).catch(() => S.pr); await loadBookData(S.pr ? workOf(home.book) : home.book.branch);
        // der offene Abschnitt beruht jetzt auf dem hochgeladenen Stand: Ausgangsstand auffrischen (sonst sähe die nächste Prüfung die eigene Änderung als fremd), Eingaben im Formular bleiben
        if (S.secFile && S.sec && upPaths.has(S.sec.path)) S.secFile = await getFile(S.sec.path, S.readRef, true).catch(() => S.secFile);
        if (["project", "chapter", "library"].includes(S.view)) show(S.view, S.view === "chapter" ? S.chap : undefined); } catch (x) {}
    }
    await obRender(done);
  };
  if (navigator.locks && navigator.locks.request) return navigator.locks.request("gw-outbox", {ifAvailable:true}, l => l ? run() : null);   // nur ein Tab lädt hoch
  return run();
}
async function obRender(){
  const el = $("unsaved"); if (!el) return;
  const all = await OB.all(), account = await obAccount(), n = all.length, v = typeof voiceCount === "function" ? await voiceCount() : 0;   // Sprachnotizen (voice-web.js): nur lokal, bis sie im Chat abgeschrieben sind
  try { document.title = (n ? `(${n}) ` : "") + "GhostWriter"; } catch (e) {}
  const plain = () => { el.className = "unsavedbar"; if (el.style){ el.style.background = ""; el.style.color = ""; el.style.borderBottomColor = ""; } };
  if (!n && !v){
    const sync = await obSyncGet(obRepo(), account);
    if (sync && sync.at){
      el.hidden = false; el.className = "unsavedbar ok";
      if (el.style){ el.style.background = "var(--surface-2,#f1efe7)"; el.style.color = "var(--text-primary,#222)"; el.style.borderBottomColor = "var(--border,#d6d3c8)"; }
      el.textContent = "Abgeglichen um " + obClock(sync.at) + (sync.login ? " · " + sync.login : "") + ".";
    } else { el.hidden = true; el.textContent = ""; plain(); }
    return;
  }
  const mine = all.filter(e => obLocalAccount(e, account)), foreign = all.filter(e => e.login && !obSameAccount(e, account));
  const bad = mine.filter(e => e.state === "konflikt").length, later = mine.filter(e => e.state === "spaeter"), err = mine.filter(e => e.state === "fehler").length, old = all.some(e => Date.now() - e.created > OUTBOX_DAY);
  const places = [...new Set(mine.flatMap(e => e.files.map(f => obPlace(f.path))))];
  const voiceLine = v ? `🎙 ${v === 1 ? "1 Sprachnotiz wartet" : v + " Sprachnotizen warten"} auf Abschrift – nur auf diesem Gerät. <button class="link" data-act="voice-open">Öffnen</button>` : "";
  const head = n ? (obNetDown() ? `offline · ${n} ${n === 1 ? "Änderung wartet" : "Änderungen warten"} auf Abgleich` : `⬆ ${n === 1 ? "1 Änderung" : n + " Änderungen"} nur auf diesem Gerät – noch nicht hochgeladen`) : voiceLine;
  const act = !n ? "" : obNetDown() ? " · Hochladen, sobald wieder Netz da ist." : ' · <button class="link" data-act="outbox-flush">Jetzt hochladen</button>';
  const fix = e => !obLocalAccount(e, account) ? "" : ` <button class="link" data-act="outbox-resolve" data-id="${e.id}">Konflikt lösen</button>`;
  const accounts = [...new Set(foreign.map(e => e.login))];
  const unknown = all.some(e => !e.user_id);
  const notes = [n ? voiceLine : "", OB_ACCOUNT_ERROR ? esc(OB_ACCOUNT_ERROR) : "", ...accounts.map(name => `Wechsle zum Konto ${esc(name)}, um hochzuladen.`),
    unknown ? "Das Konto einzelner Änderungen ist noch nicht ermittelt. Bitte anmelden und erneut hochladen; die Änderungen bleiben hier erhalten." : "", bad ? `⚠ ${bad} ungelöster Konflikt: auf GitHub wurde dieselbe Stelle inzwischen anders geändert; nichts wurde überschrieben.` + mine.filter(e => e.state === "konflikt").map(fix).join("") : "",
    later.length ? `⏸ ${later.length} Konflikt später zu lösen (lokaler Stand liegt auf dem Branch ${esc(later[0].branch || "")}).` + later.map(fix).join("") : "",
    err ? `⚠ ${err} nicht hochgeladen: ${esc(mine.find(e => e.state === "fehler").error)}` : "",
    old ? "Diese Änderungen liegen seit mehr als 24 Stunden nur lokal. Bitte bald hochladen." : "",
    OB.mem ? "Dieser Browser hat keinen dauerhaften Speicher: Die Änderungen gehen beim Neuladen verloren." : ""].filter(Boolean);
  el.hidden = false; plain();
  el.innerHTML = `<b>${head}</b>${act}${notes.length ? `<div class="sub">${notes.join("<br>")}</div>` : ""}${n ? `<details><summary>Betroffen</summary><ul>${places.map(p => `<li>${esc(p)}</li>`).join("")}</ul></details>` : ""}`;
}
window.addEventListener("beforeunload", ev => { if (document.title.startsWith("(")){ ev.preventDefault(); ev.returnValue = ""; } });
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("load", () => { obRender().catch(() => {}); });
