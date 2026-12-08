/* ---------- Erinnerungs-Queue „Für später merken“ (#1032, Q167) ----------
   Ein Autor ohne verfügbare KI hält in der Web-App fest, was beim nächsten Einstieg im Chat nicht verloren gehen soll. Genau ein dauerhaftes Issue „Merkliste / Wiedereinstieg“ je
   Bibliotheks-Repository, nicht eines je Erinnerung; es liegt nur im Bibliotheks-Repository (nie im Programm-Repository). Format, Kennzeichnung und Regeln stehen in
   scripts/erinnerungen.py (#1032) und werden hier gleich umgesetzt; die Zeilen sind byte-gleich lesbar für das Skript.

   Finden: offenes Issue (kein Pull Request) mit der ersten Zeile `<!-- ghostwriter:merkliste v1 -->`; das Label `ghostwriter-merkliste` dient nur dem Auffinden, nie der Titel.
   Mehrere → die niedrigste Nummer gilt, die übrigen bleiben unangetastet und werden gemeldet. Die Nummer wird nur im Browser zwischengespeichert und vor jedem Schreiben
   gegen die Markierung geprüft. Einträge sind Aufgabenpunkte `- [ ] **Buch · Abschnitt:** Text <!-- gw:q {…} -->`; das Kästchen gewinnt, alles andere im Text bleibt zeichengenau erhalten.

   Schreiben: Issue frisch lesen, nur diese Änderung berechnen, speichern, danach neu lesen und prüfen, ob der Eintrag dasteht. Erst dann gilt er als übertragen. Ohne Netz bleibt er
   mit derselben Kennung auf diesem Gerät vorgemerkt („noch nicht übertragen“) und wird beim nächsten Mal ohne Doppelung nachgeholt. Ein Eintrag verweist mit `ref.note` auf einen Hinweis
   der Hinweisliste (#1031), er kopiert ihn nicht. Anzeigen erledigt nie einen Eintrag: erledigt/zurückgestellt nur durch ausdrückliches Klicken. */
const MEM_TITLE = "Merkliste / Wiedereinstieg", MEM_LABEL = "ghostwriter-merkliste", MEM_LABEL_DESC = "GhostWriter: gemeinsame Erinnerungs-Queue dieser Bibliothek", MEM_LABEL_COLOR = "0e8a16";
const MEM_MARKER = "<!-- ghostwriter:merkliste v1 -->", MEM_HEADING = "## Einträge", MEM_TEXT_MAX = 1000, MEM_BODY_MAX = 60000, MEM_LATER = "⏸ ";
const MEM_STATES = ["open", "done", "later"], MEM_STATE_DE = {open:"offen", done:"erledigt", later:"zurückgestellt"};
const MEM_ENTRY = /^( {0,3})[-*] \[([ xX])\](?: (.*))?$/, MEM_META = /\s*<!--\s*gw:q\s+(\{.*\})\s*-->\s*$/, MEM_ID = /^q-[0-9a-f]{8}$/;
const MEM_REF = {book:/^[A-Za-z0-9][A-Za-z0-9._/-]*$/, chapter:/^ch-[a-z0-9][a-z0-9-]*$/, section:/^(?:sec|mat)-[a-z0-9][a-z0-9-]*$/, note:/^hw-[0-9a-f]{8}$/};
const MEM_INTRO = "Gemeinsame Erinnerungs-Queue dieser Bibliothek: Web-App und Chat tragen hier ein, was beim nächsten Einstieg nicht verloren gehen soll. Ein Eintrag ist eine Zeile `- [ ] …`; abhaken im Browser genügt. Das Issue bleibt dauerhaft offen. Ausführliche Hinweise zu Textstellen stehen in `hinweisliste/`, nicht hier. Eigene Zeilen und Texte dürfen ergänzt werden; sie bleiben erhalten. Bitte nur diese Queue verwenden, nicht je Erinnerung ein neues Issue.";

/* ----- Text (rein) ----- */
function memSha8(text){   // SHA-256 des UTF-8-Texts, erste 8 Hex-Zeichen (für von Hand ergänzte Zeilen ohne Kennung, wie in erinnerungen.py)
  const bytes = []; for (const ch of unescape(encodeURIComponent(String(text)))) bytes.push(ch.charCodeAt(0));
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19], len = bytes.length;
  bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor(len * 8 / 0x100000000), lo = (len * 8) >>> 0; for (const v of [hi, lo]) for (let s = 24; s >= 0; s -= 8) bytes.push((v >>> s) & 255);
  const rr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < bytes.length; o += 64){
    const w = new Array(64); for (let i = 0; i < 16; i++) w[i] = (bytes[o + 4 * i] << 24) | (bytes[o + 4 * i + 1] << 16) | (bytes[o + 4 * i + 2] << 8) | bytes[o + 4 * i + 3];
    for (let i = 16; i < 64; i++){ const a = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3), b = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + a + w[i - 7] + b) | 0; }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++){
      const t1 = (h + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
  }
  return H.map(v => (v >>> 0).toString(16).padStart(8, "0")).join("").slice(0, 8);
}
const memStamp = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");
const memClean = t => String(t == null ? "" : t).split(/\s+/).filter(Boolean).join(" ").replace(/<!--/g, "&lt;!--").replace(/-->/g, "--&gt;");
function memMetaJson(meta){   // wie json.dumps(ensure_ascii=True, separators=(',', ':')), danach < und > als \u003c / \u003e
  return JSON.stringify(meta).replace(/[\u0080-\uffff]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
}
function memLabelOf(meta){
  if (meta.label) return meta.label;
  const ref = meta.ref || {}, parts = []; if (ref.book) parts.push(ref.book);
  if (ref.section) parts.push(ref.section); else if (ref.chapter) parts.push(ref.chapter);
  return parts.join(" · ");
}
function memLine(e){
  const meta = {id:e.id, state:e.state, created:e.created}; for (const k of ["updated", "by", "label"]) if (e[k]) meta[k] = e[k];
  if (e.ref && Object.keys(e.ref).length) meta.ref = e.ref;
  const label = memLabelOf(meta), head = (e.state === "later" ? MEM_LATER : "") + (label ? `**${label}:** ` : "");
  return `- [${e.state === "done" ? "x" : " "}] ${head}${e.text} <!-- gw:q ${memMetaJson(meta)} -->`;
}
function memParseLine(line, number){
  const m = MEM_ENTRY.exec(line); if (!m) return null;
  const rest = m[3] || ""; let meta = {}, text = rest; const mm = MEM_META.exec(rest);
  if (mm){ try { const p = JSON.parse(mm[1]); meta = p && typeof p === "object" && !Array.isArray(p) ? p : {}; } catch (e) { meta = {}; } text = rest.slice(0, mm.index); }
  const done = m[2] !== " ", state = done ? "done" : meta.state === "later" ? "later" : "open";
  if (state === "later" && text.startsWith(MEM_LATER)) text = text.slice(MEM_LATER.length);
  const label = memLabelOf(meta); if (label && text.startsWith(`**${label}:** `)) text = text.slice(label.length + 6);
  text = text.trim();
  const manual = !(typeof meta.id === "string" && MEM_ID.test(meta.id));
  return {id:manual ? "q-" + memSha8(text) : meta.id, text, state, created:meta.created || "", updated:meta.updated || "", by:meta.by || "", label:meta.label || "", ref:meta.ref && typeof meta.ref === "object" && !Array.isArray(meta.ref) ? meta.ref : {}, manual, line:number};
}
const memParse = body => String(body || "").split("\n").map(memParseLine).filter(Boolean);
const memHas = (body, id, state) => memParse(body).some(e => e.id === id && (!state || e.state === state));
const memNewBody = () => `${MEM_MARKER}\n# ${MEM_TITLE}\n\n${MEM_INTRO}\n\n${MEM_HEADING}\n`;
const memIsQueue = i => !!i && !i.pull_request && (i.state || "open") === "open" && String(i.body || "").split("\n").slice(0, 3).includes(MEM_MARKER);
/* Welches Issue ist die Queue? found/none; bei mehreren gilt die niedrigste Nummer, die übrigen stehen unter duplicates */
function memPick(issues){
  const nr = issues.filter(memIsQueue).map(i => i.number).sort((a, b) => a - b);
  return nr.length ? {status:"found", issue:nr[0], duplicates:nr.slice(1)} : {status:"none", issue:null, duplicates:[]};
}
function memCheckRef(ref){
  const out = {};
  for (const k of ["book", "chapter", "section", "note"]){ const v = (ref || {})[k]; if (v == null || v === "") continue; if (typeof v !== "string" || !MEM_REF[k].test(v)) throw {message:`Der Bezug „${k}“ hat ein ungültiges Format.`}; out[k] = v; }
  const pr = (ref || {}).pr; if (pr != null && pr !== ""){ if (!Number.isInteger(pr) || pr < 1) throw {message:"Der Bezug „pr“ muss eine Nummer sein."}; out.pr = pr; }
  return out;
}
/* Neuer Text mit einem Eintrag mehr; vorhandene Kennung ändert nichts. {body, entry, created} */
function memAdd(body, p){
  const text = memClean(p.text); if (!text) throw {message:"Der Text der Erinnerung fehlt."};
  if (text.length > MEM_TEXT_MAX) throw {message:`Die Erinnerung ist zu lang (höchstens ${MEM_TEXT_MAX} Zeichen); ausführliche Hinweise gehören in die Hinweisliste.`};
  body = String(body || ""); if (!body.split("\n").slice(0, 3).includes(MEM_MARKER)) throw {message:"Das ist nicht der Text einer Merkliste (Markierung fehlt)."};
  const entries = memParse(body); if (p.id && !MEM_ID.test(p.id)) throw {message:"Kennung muss die Form q-1a2b3c4d haben."};
  const same = p.id && entries.find(e => e.id === p.id); if (same) return {body, entry:same, created:false};
  const taken = new Set(entries.map(e => e.id)); let id = p.id; while (!id){ const b = new Uint8Array(4); (typeof crypto !== "undefined" ? crypto : window.crypto).getRandomValues(b); const c = "q-" + [...b].map(x => x.toString(16).padStart(2, "0")).join(""); if (!taken.has(c)) id = c; }
  const entry = {id, text, state:"open", created:p.created || memStamp(), ref:memCheckRef(p.ref)}; if (p.by) entry.by = p.by; if (p.label) entry.label = memClean(p.label);
  const lines = body.split("\n"); let at;
  if (entries.length) at = entries[entries.length - 1].line + 1;
  else { const pos = lines.findIndex(l => l.trim() === MEM_HEADING); if (pos >= 0) at = pos + 1; else { if (lines.length && lines[lines.length - 1] !== "") lines.push(""); lines.push(MEM_HEADING); at = lines.length; } }
  lines.splice(at, 0, memLine(entry)); let out = lines.join("\n"); if (!out.endsWith("\n")) out += "\n";
  if (out.length > MEM_BODY_MAX) throw {message:"Die Merkliste ist voll; erledigte Einträge zuerst aus dem Text entfernen (auf Wunsch des Autors)."};
  return {body:out, entry:memParse(out).find(e => e.id === id), created:true};
}
/* Neuer Text mit geändertem Zustand eines Eintrags; nur dessen Zeile ändert sich */
function memSetState(body, id, state, when){
  if (!MEM_STATES.includes(state)) throw {message:"Zustand muss open, done oder later sein."};
  const lines = String(body || "").split("\n"), e = memParse(body).find(x => x.id === id); if (!e) throw {message:"Den Eintrag gibt es in der Merkliste nicht mehr."};
  const at = when || memStamp(); lines[e.line] = memLine(Object.assign({}, e, {state, updated:at, created:e.created || at})); return {body:lines.join("\n"), entry:Object.assign({}, e, {state})};
}

/* ----- Zwischenspeicher: noch nicht übertragene Einträge auf diesem Gerät ----- */
const MEM_PEND_KEY = "gw.mem.pending";
const memPend = () => { try { const a = JSON.parse(store.get(MEM_PEND_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
const memPendSet = a => { store.set(MEM_PEND_KEY, JSON.stringify(a)); memBadge(); };
const memKey = o => [o.repo, o.op, o.id, o.at || o.created].join("|");
const memRepo = () => S.owner && S.repo ? S.owner + "/" + S.repo : "";
function memPendPush(op){   // gleiche Kennung = derselbe Eintrag: ein Eintrag nie doppelt, bei Zustandswechseln gilt der letzte
  const all = memPend().filter(o => !(o.repo === op.repo && o.id === op.id && (op.op === "state" ? o.op === "state" : o.op === "add"))); all.push(op); memPendSet(all);
}

/* ----- Zugriff auf das Issue ----- */
const MEM = {open:false, el:null, issue:null, dups:[], entries:[], status:"idle", err:"", busy:false, showAll:false, msg:null, draft:{text:"", scope:"", note:"", pr:false}, loaded:0};
const memNetDown = () => typeof NET !== "undefined" && (NET.online === false || NET.github === false);
const memNet = e => !!(e && (e.code === "offline" || e.code === "server_unavailable"));
const memErr = e => e && (e.status === 403 || e.status === 404) ? "Auf die Issues dieses Repositorys kann der Token nicht zugreifen. Er braucht dafür „Issues“ mit Lesen und Schreiben." : (e && e.message && !e.code ? e.message : errText(e));
const memCache = repo => { const v = Number(store.get("gw.mem.issue." + repo)); return Number.isInteger(v) && v > 0 ? v : 0; };
async function memList(repo){   // alle offenen Issues mit dem Label (alle Seiten), Pull Requests ausgenommen
  const [o, r] = repo.split("/"), out = [];
  for (let page = 1; page <= 10; page++){
    const l = await rest("GET", `${repoBase(o, r)}/issues?labels=${MEM_LABEL}&state=open&per_page=100&page=${page}`);
    if (!Array.isArray(l)) throw {message:"Die Issues konnten nicht gelesen werden."};
    out.push(...l.filter(i => i && !i.pull_request)); if (l.length < 100) break;
  }
  return out;
}
/* {issue:{number, body}|null, duplicates:[nr]}; ohne Treffer über das Label wird das zwischengespeicherte Issue gegen die Markierung geprüft */
async function memFind(repo){
  const [o, r] = repo.split("/"), issues = await memList(repo); let p = memPick(issues);
  if (p.status === "found"){ const i = issues.find(x => x.number === p.issue); store.set("gw.mem.issue." + repo, String(i.number)); return {issue:{number:i.number, body:i.body || ""}, duplicates:p.duplicates}; }
  const c = memCache(repo);
  if (c){ try { const i = await rest("GET", `${repoBase(o, r)}/issues/${c}`); if (memIsQueue(i)) return {issue:{number:i.number, body:i.body || ""}, duplicates:[]}; } catch (e) { if (e && e.status !== 404 && e.status !== 410) throw e; } }
  return {issue:null, duplicates:[]};
}
async function memCreate(repo){
  const [o, r] = repo.split("/");
  try { await rest("POST", `${repoBase(o, r)}/labels`, {name:MEM_LABEL, color:MEM_LABEL_COLOR, description:MEM_LABEL_DESC}); } catch (e) { if (!e || e.status !== 422) throw e; }   // gibt es schon
  const i = await rest("POST", `${repoBase(o, r)}/issues`, {title:MEM_TITLE, body:memNewBody(), labels:[MEM_LABEL]});
  if (!i || !i.number) throw {message:"Die Merkliste konnte nicht angelegt werden."};
  store.set("gw.mem.issue." + repo, String(i.number)); return i.number;
}
/* Änderung durchführen: finden (oder genau ein Issue anlegen), frisch lesen, nur diese Änderung anwenden, speichern, neu lesen und prüfen. Erst danach gilt sie als übertragen. */
async function memWrite(repo, mutate, verify){
  const [o, r] = repo.split("/"); let created = false, lastBody = null;
  for (let attempt = 0; attempt < 4; attempt++){
    let f = await memFind(repo);
    if (!f.issue){
      if (created) throw {message:"Die neu angelegte Merkliste wurde nicht gefunden. Bitte noch einmal versuchen."};
      await memCreate(repo); created = true; continue;   // danach erneut suchen: bei gleichzeitigem Anlegen gilt die niedrigste Nummer
    }
    const fresh = await rest("GET", `${repoBase(o, r)}/issues/${f.issue.number}`);
    if (!memIsQueue(fresh)) continue;                                      // inzwischen geschlossen oder ohne Markierung: neu suchen
    const body = fresh.body || "", res = mutate(body); lastBody = body;
    if (res.body !== body) await rest("PATCH", `${repoBase(o, r)}/issues/${f.issue.number}`, {body:res.body});
    const back = await rest("GET", `${repoBase(o, r)}/issues/${f.issue.number}`);
    if (back && verify(back.body || "")) return {number:f.issue.number, body:back.body || "", duplicates:f.duplicates, created:res.created !== false};
    // nicht übernommen (gleichzeitige Änderung überschrieben?): neu lesen und noch einmal
  }
  throw {message:"Die Änderung konnte nicht bestätigt werden (die Merkliste wurde gleichzeitig geändert). Bitte noch einmal versuchen."};
}
const memDo = {
  add: (repo, op) => memWrite(repo, body => memAdd(body, op), body => memHas(body, op.id)),
  state: (repo, op) => memWrite(repo, body => memSetState(body, op.id, op.state, op.at), body => memHas(body, op.id, op.state))
};
async function memLoad(){
  const repo = memRepo(), my = ++MEM.loaded; if (!repo || !token()){ MEM.status = "unchecked"; MEM.entries = []; MEM.err = !repo ? "Öffne zuerst eine Bibliothek." : "Du bist nicht angemeldet."; return memDraw(); }
  MEM.status = "loading"; MEM.err = ""; memDraw();
  try {
    const f = await memFind(repo); if (my !== MEM.loaded) return;
    MEM.dups = f.duplicates; MEM.issue = f.issue ? f.issue.number : null; MEM.entries = f.issue ? memParse(f.issue.body) : []; MEM.status = f.issue ? "ok" : "none";
  } catch (e) { if (my !== MEM.loaded) return; MEM.status = "unchecked"; MEM.err = memNet(e) ? "Keine Verbindung zu GitHub. Angezeigt wird nur, was auf diesem Gerät vorgemerkt ist." : memErr(e); }
  memDraw();
}
/* Wartendes nachholen (gleiche Kennung: nichts wird doppelt) */
let MEM_FLUSH = false;
async function memFlush(){
  const repo = memRepo(); if (MEM_FLUSH || !repo || !token() || memNetDown() || !memPend().some(o => o.repo === repo)) return;
  MEM_FLUSH = true; let moved = 0;
  try {
    for (const op of memPend().filter(o => o.repo === repo)){
      try { await memDo[op.op](repo, op); memPendSet(memPend().filter(o => memKey(o) !== memKey(op))); moved++; }
      catch (e) { if (memNet(e) || (e && e.code === "no_token")) break; const msg = memErr(e); memPendSet(memPend().map(o => memKey(o) === memKey(op) ? Object.assign(o, {error:msg}) : o)); }
    }
  } finally { MEM_FLUSH = false; }
  if (moved){ MEM.msg = {kind:"ok", text:moved === 1 ? "1 vorgemerkter Eintrag wurde übertragen." : moved + " vorgemerkte Einträge wurden übertragen."}; if (MEM.open) memLoad(); }
}
/* Eine Änderung ausführen: online sofort und bestätigt, sonst auf diesem Gerät vorgemerkt */
async function memRun(op){
  const repo = memRepo(); op.repo = repo; if (!repo) throw {message:"Öffne zuerst eine Bibliothek."};
  if (!token() || memNetDown()){ memPendPush(op); return {pending:true}; }
  try { const r = await memDo[op.op](repo, op); memPendSet(memPend().filter(o => !(o.repo === repo && o.id === op.id && o.op === op.op))); return r; }
  catch (e) { if (memNet(e)){ memPendPush(op); return {pending:true}; } throw e; }
}

/* ----- Bezug: wo bin ich? ----- */
function memContext(){
  const book = S.book || null, label = book ? (book.title_short || book.title || book.branch) : "", opts = [{key:"library", label:"Bibliothek (alle Bücher)", ref:{}, tag:""}];
  if (book) opts.push({key:"book", label:"Dieses Buch", ref:{book:book.branch}, tag:label});
  let chap = null; try { chap = S.chap != null && S.chap >= 0 ? chapters()[S.chap] : null; } catch (e) {}
  if (book && chap && chap.id) opts.push({key:"chapter", label:`Kapitel ${S.chap + 1}`, ref:{book:book.branch, chapter:chap.id}, tag:`${label} · Kapitel ${S.chap + 1}`});
  if (book && S.sec && S.sec.id && S.view === "section") opts.push({key:"section", label:`Abschnitt ${S.secNo || ""}`.trim(), ref:{book:book.branch, section:S.sec.id}, tag:`${label} · Abschnitt ${S.secNo || ""}`.trim()});
  return opts;
}
const memShort = (t, n) => { t = String(t).replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + " …" : t; };

/* ----- Oberfläche ----- */
function memBadge(){
  const b = $("memBtn"); if (!b) return; const n = memPend().filter(o => o.repo === memRepo()).length;
  b.title = n ? `Für später merken (${n} noch nicht übertragen)` : "Für später merken"; b.classList.toggle("has", n > 0);
}
function memItem(e, pend){
  const where = e.label || memLabelOf({ref:e.ref}), mine = pend && pend.has(e.id), err = pend && pend.get(e.id);
  return `<li class="gw-mem-i${e.state === "done" ? " done" : ""}" data-id="${esc(e.id)}"><label class="gw-mem-c"><input type="checkbox" data-mem="tick"${e.state === "done" ? " checked" : ""}${MEM.busy ? " disabled" : ""}> <span class="gw-mem-t">${esc(e.text)}</span></label>`
    + `<div class="gw-mem-m dim">${[where ? esc(where) : "", e.ref.note ? "→ Hinweis " + esc(e.ref.note) : "", e.ref.pr ? "Änderungspaket #" + e.ref.pr : "", e.state === "later" ? "zurückgestellt" : "", e.manual ? "von Hand ergänzt" : ""].filter(Boolean).join(" · ")}</div>`
    + (mine ? `<div class="gw-hw-w" role="status">⬆ Noch nicht übertragen – nur auf diesem Gerät${err && err !== true ? " (" + esc(err) + ")" : ""}.</div>` : "")
    + `<div class="gw-hw-a">${e.state === "open" ? `<button type="button" class="link" data-mem="later"${MEM.busy ? " disabled" : ""}>Später</button>` : e.state === "later" ? `<button type="button" class="link" data-mem="reopen"${MEM.busy ? " disabled" : ""}>Wieder offen</button>` : ""}</div></li>`;
}
function memVisible(){   // Anzeige = Stand im Issue + noch nicht übertragene Einträge und Zustandswechsel dieses Geräts
  const repo = memRepo(), pend = new Map(), list = MEM.entries.map(e => Object.assign({}, e));
  for (const op of memPend().filter(o => o.repo === repo)){
    if (op.op === "add"){ if (!list.some(e => e.id === op.id)) list.push({id:op.id, text:memClean(op.text), state:"open", created:op.created, updated:"", by:op.by || "", label:op.label || "", ref:op.ref || {}, manual:false, line:-1}); pend.set(op.id, op.error || true); }
    else { const e = list.find(x => x.id === op.id); if (e){ e.state = op.state; pend.set(op.id, op.error || true); } }
  }
  return {list, pend};
}
function memDraw(){
  const el = MEM.el; if (!el || !document.contains(el)) return;
  const {list, pend} = memVisible(), repo = memRepo(), ctx = memContext(), d = MEM.draft, book = S.book ? S.book.branch : "", sec = S.sec && S.view === "section" ? S.sec.id : "";
  const open = list.filter(e => e.state === "open"), rest = list.filter(e => e.state !== "open");
  const groups = [["Diese Stelle", open.filter(e => sec && e.ref.section === sec)], ["Dieses Buch", open.filter(e => book && e.ref.book === book && !(sec && e.ref.section === sec))], ["Bibliothek", open.filter(e => !e.ref.book)]];
  const others = open.filter(e => e.ref.book && e.ref.book !== book);
  const status = MEM.status === "loading" ? "wird gelesen …" : MEM.status === "none" ? "Noch keine Merkliste – sie wird beim ersten Eintrag angelegt." : MEM.status === "ok" ? `Issue #${MEM.issue}` : "ungeprüft";
  const scope = d.scope && ctx.some(o => o.key === d.scope) ? d.scope : ctx[ctx.length - 1].key;
  el.innerHTML = `<div class="gw-bs-head"><b>Für später merken</b> <button type="button" class="link" data-mem="close">Schließen</button></div>`
    + `<p class="dim gw-mem-s">${esc(status)}${MEM.dups.length ? ` · weitere Merklisten ${MEM.dups.map(n => "#" + n).join(", ")} gefunden; es gilt die niedrigste Nummer, die anderen bleiben unberührt` : ""}</p>`
    + (MEM.status === "unchecked" ? `<p class="gw-hw-w" role="alert">${esc(MEM.err || "ungeprüft")} Das ist keine leere Merkliste.</p>` : "")
    + `<label class="gw-bs-row" for="gw-mem-text"><span>Was soll nicht verloren gehen?</span><textarea class="in" id="gw-mem-text" rows="3" maxlength="${MEM_TEXT_MAX}" placeholder="z. B. Quelle für die Zahl suchen">${esc(d.text)}</textarea></label>`
    + (d.note ? `<p class="dim">Verweist auf den Hinweis ${esc(d.note)} dieses Abschnitts; der Hinweis selbst bleibt in der Hinweisliste.</p>` : "")
    + `<label class="gw-bs-row" for="gw-mem-scope"><span>Gilt für</span><select class="in" id="gw-mem-scope">${ctx.map(o => `<option value="${o.key}"${o.key === scope ? " selected" : ""}>${esc(o.label + (o.tag && o.key !== "section" && o.key !== "chapter" ? " (" + o.tag + ")" : ""))}</option>`).join("")}</select></label>`
    + (S.pr && S.pr.number ? `<label class="gw-mem-pr"><input type="checkbox" id="gw-mem-pr"${d.pr ? " checked" : ""}> Änderungspaket #${S.pr.number} verknüpfen</label>` : "")
    + `<div class="gw-bs-actions"><button type="button" class="btn pri" data-mem="add"${MEM.busy || !repo ? " disabled" : ""}>Merken</button></div>`
    + (MEM.msg ? `<p class="gw-hw-m ${esc(MEM.msg.kind)}" role="status">${MEM.msg.html || esc(MEM.msg.text)}</p>` : "")
    + groups.filter(g => g[1].length).map(g => `<div class="gw-mem-g"><b>${g[0]}</b><ul class="gw-hw-l">${g[1].map(e => memItem(e, pend)).join("")}</ul></div>`).join("")
    + (others.length ? `<details class="gw-mem-g"><summary>${others.length} offen in anderen Büchern</summary><ul class="gw-hw-l">${others.map(e => memItem(e, pend)).join("")}</ul></details>` : "")
    + (!open.length && MEM.status !== "unchecked" && MEM.status !== "loading" ? `<p class="dim">Nichts Offenes.</p>` : "")
    + (rest.length ? `<label class="gw-hw-dn"><input type="checkbox" data-mem="showall"${MEM.showAll ? " checked" : ""}> Erledigte und zurückgestellte zeigen (${rest.length})</label>` : "")
    + (MEM.showAll && rest.length ? `<ul class="gw-hw-l">${rest.map(e => memItem(e, pend)).join("")}</ul>` : "");
  const t = el.querySelector("#gw-mem-text"); if (t && MEM.focusText){ MEM.focusText = false; t.focus(); }
}
function memDraft(){ const el = MEM.el; if (!el) return; const t = el.querySelector("#gw-mem-text"), s = el.querySelector("#gw-mem-scope"), p = el.querySelector("#gw-mem-pr"); if (t) MEM.draft.text = t.value; if (s) MEM.draft.scope = s.value; if (p) MEM.draft.pr = p.checked; }
async function memSubmit(){
  memDraft(); const d = MEM.draft, text = memClean(d.text); if (!text){ MEM.msg = {kind:"warn", text:"Schreibe zuerst, was du festhalten möchtest."}; return memDraw(); }
  const ctx = memContext(), o = ctx.find(x => x.key === d.scope) || ctx[ctx.length - 1], ref = Object.assign({}, o.ref); if (d.note) ref.note = d.note; if (d.pr && S.pr && S.pr.number) ref.pr = S.pr.number;
  const by = S.login && S.login !== "chat" && /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(S.login) ? S.login : "", id = "q-" + [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, "0")).join("");
  const op = {op:"add", id, text, ref, label:o.tag || "", by, created:memStamp()}; try { memCheckRef(ref); if (text.length > MEM_TEXT_MAX) throw {message:"Die Erinnerung ist zu lang."}; } catch (e) { MEM.msg = {kind:"err", text:memErr(e)}; return memDraw(); }
  MEM.busy = true; MEM.msg = {kind:"info", text:"Wird übertragen …"}; memDraw();
  try {
    const r = await memRun(op);
    MEM.draft = {text:"", scope:d.scope, note:"", pr:false};
    if (r.pending) MEM.msg = {kind:"warn", text:"Vorgemerkt – nur auf diesem Gerät, noch nicht übertragen. Es wird nachgeholt, sobald GitHub erreichbar ist."};
    else { MEM.msg = {kind:"ok", text:`Gemerkt in Issue #${r.number}.`}; MEM.issue = r.number; MEM.entries = memParse(r.body); MEM.dups = r.duplicates; MEM.status = "ok"; }
  } catch (e) { MEM.msg = {kind:"err", text:"Nicht gemerkt. " + memErr(e)}; }
  MEM.busy = false; memBadge(); memDraw();
}
async function memChange(id, state){
  if (MEM.busy) return; MEM.busy = true; MEM.msg = {kind:"info", text:"Wird übertragen …"}; memDraw();
  try {
    const r = await memRun({op:"state", id, state, at:memStamp()});
    if (r.pending) MEM.msg = {kind:"warn", text:"Vorgemerkt – nur auf diesem Gerät, noch nicht übertragen."};
    else { MEM.msg = {kind:"ok", text:`${MEM_STATE_DE[state][0].toUpperCase() + MEM_STATE_DE[state].slice(1)} gespeichert (Issue #${r.number}).`}; MEM.entries = memParse(r.body); MEM.dups = r.duplicates; MEM.issue = r.number; MEM.status = "ok"; }
  } catch (e) { MEM.msg = {kind:"err", text:"Nicht gespeichert. " + memErr(e)}; }
  MEM.busy = false; memBadge(); memDraw();
}
function memClose(){ if (MEM.el){ MEM.el.remove(); MEM.el = null; } MEM.open = false; }
/* Panel öffnen (über der Seite, ohne die Ansicht zu wechseln: ein offener Abschnitt mit ungespeichertem Text bleibt unberührt). Optional mit Vorgabe {text, note} */
function memOpen(pre){
  if (MEM.el) memClose();
  if (pre) MEM.draft = Object.assign({text:"", scope:"", note:"", pr:false}, pre);
  const el = document.createElement("section"); el.className = "gw-mem"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Für später merken"); document.body.appendChild(el); MEM.el = el; MEM.open = true; MEM.focusText = true; MEM.msg = null;
  el.addEventListener("click", ev => {
    const b = ev.target.closest && ev.target.closest("[data-mem]"); if (!b) return; const k = b.dataset.mem, li = b.closest("[data-id]"), id = li && li.dataset.id;
    if (k === "close") return memClose(); if (k === "add") return memSubmit();
    if (k === "showall"){ MEM.showAll = b.checked; return memDraw(); }
    if (k === "later") return memChange(id, "later"); if (k === "reopen") return memChange(id, "open");
    if (k === "tick") return memChange(id, b.checked ? "done" : "open");
  });
  el.addEventListener("change", ev => { if (ev.target.id === "gw-mem-scope" || ev.target.id === "gw-mem-pr") memDraft(); });
  el.addEventListener("input", ev => { if (ev.target.id === "gw-mem-text") MEM.draft.text = ev.target.value; });
  el.addEventListener("keydown", ev => { if (ev.key === "Escape"){ ev.stopPropagation(); memClose(); } });
  memDraw(); memLoad(); memFlush();
}
document.addEventListener("click", ev => { const b = ev.target.closest && ev.target.closest("#memBtn"); if (b){ ev.preventDefault(); if (MEM.open) memClose(); else memOpen(); } });
window.addEventListener("online", () => { memFlush(); });
setTimeout(memBadge, 0);
