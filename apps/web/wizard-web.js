/* ---------- Wizard für den ersten Start (#745) ----------
   Erscheint, wenn im Browser weder ein Token noch frühere Daten liegen (Repository, nicht hochgeladene Änderungen, früher beendeter Wizard).
   Sechs Schritte: Willkommen (Sprache), GitHub-Konto, Token, Bibliothek, Prüfen, Fertig. Jeder Schritt lässt sich überspringen; gespeichert wird nur auf Klick
   (Sprache, Token nach erfolgreicher Prüfung, Repository). Der Token wird nie angezeigt und geht nur an api.github.com. Erneut aufrufbar über
   Einstellungen › Verbindungen. Die Texte gibt es auf Deutsch und Englisch; die übrigen Ansichten der App sind noch deutsch. */
const WIZ = {step:0, lang:"", expect:"", login:"", avatar:"", wrong:false, err:"", repos:null, scanned:0, pick:"", check:null, back:null};
const WIZ_STEPS = ["welcome", "account", "token", "library", "check", "done"];
let WIZ_INSTALL = null;   // beforeinstallprompt, falls der Browser die Installation anbietet
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("beforeinstallprompt", ev => { ev.preventDefault(); WIZ_INSTALL = ev; });
const WIZ_T = {
  de:{title:"GhostWriter einrichten", step:"Schritt {n} von 6", skip:"Überspringen", back:"Zurück", next:"Weiter", quit:"Einrichtung beenden",
    welcome:"Willkommen", welcomeText:"Mit dieser App liest und bearbeitest du deine GhostWriter-Bibliothek auf GitHub direkt im Browser.",
    can:["Bücher, Kapitel, Abschnitte, Figuren und Daten ansehen", "Abschnitte schreiben, auch ohne Netz (wird später hochgeladen)", "Abschnitte abschließen und Läufe wie den Probedruck starten"],
    cannot:["Kein Chat und keine Fragen an eine KI (dafür den Chat mit GhostWriter benutzen)", "Speichern legt ein Änderungspaket an; ins Buch kommt es erst, wenn du „Änderungen übernehmen“ bestätigst"],
    canH:"Was die App kann", cannotH:"Was sie nicht kann", langH:"Sprache", langNote:"",
    account:"GitHub-Konto", accountText:"Der Token, den du gleich anlegst, gehört immer dem Konto, das auf github.com gerade angemeldet ist. Prüfe deshalb zuerst, ob dort das richtige Konto angemeldet ist.",
    accountLink:"Auf github.com nachsehen, wer angemeldet ist", expectL:"Konto, mit dem du arbeiten willst (optional, zum Vergleich)", expectPh:"z. B. mein-konto",
    token:"Token anlegen", tokenText:"Lege auf GitHub einen Fine-grained Token an und füge ihn hier ein.", tokenLink:"Formular für einen neuen Token öffnen",
    tokenList:["Repository access: „Only select repositories“ und nur das eine Repository mit deinen Büchern", "Contents: Read and write", "Pull requests: Read and write", "Actions: Read and write (optional, nur zum Starten von Läufen wie Probedruck oder Vorabfassung)"],
    tokenCollab:"Gehört das Repository einem anderen Konto und du bist dort nur Collaborator, geht kein Fine-grained Token. Dann einen klassischen Token anlegen (Recht „repo“, für Läufe zusätzlich „workflow“), mit kurzer Ablaufzeit.",
    tokenPh:"Token einfügen", tokenBtn:"Prüfen und speichern", tokenSaved:"Der Token bleibt nur in diesem Browser gespeichert und wird nie angezeigt. „Abmelden“ löscht ihn wieder.",
    signedIn:"Angemeldet als {login}", rightAcc:"Das ist das richtige Konto", wrongAcc:"Falsches Konto",
    wrongText:"Der Token gehört dem Konto „{login}“, du wolltest aber „{expect}“. Er wurde nicht gespeichert. Melde dich auf github.com mit dem richtigen Konto an und lege den Token dort neu an.",
    wrongSelf:"Der Token wurde wieder gelöscht. Melde dich auf github.com mit dem richtigen Konto an und lege den Token dort neu an.",
    library:"Bibliothek wählen", libText:"Diese Repositories erreicht dein Token und sie enthalten GhostWriter-Inhalt:", libScan:"Repositories werden durchsucht …",
    libNone:"Der Token erreicht kein Repository mit GhostWriter-Inhalt (library.json oder ghostwriter-index.json).",
    libNoneHow:["Hast du noch keine Bibliothek: lege eine nach der Anleitung an (Abschnitt „Bibliothek anlegen“) und komm dann hierher zurück.", "Hast du schon eine: erweitere den Zugriff des Tokens auf GitHub um dieses Repository (Token bearbeiten › Repository access) oder trage es unten von Hand ein."],
    libGuide:"Anleitung öffnen", libManual:"Oder von Hand: owner/repo", libTake:"Diese Bibliothek nehmen", libChosen:"Gewählt: {repo}", libKind:{library:"Bibliothek", book:"einzelnes Buch"}, priv:"privat", retoken:"Anderen Token eintragen", hasToken:"Ein Token ist schon gespeichert.",
    libNoToken:"Ohne Token kann die App keine Repositories finden. Geh zurück zu „Token anlegen“ oder überspringe diesen Schritt.", libMore:"Es wurden nur die ersten {n} Repositories durchsucht.",
    check:"Prüfen, was geht", checkRights:"Rechte des Tokens an {repo}", checkDevice:"Dieses Gerät", checkNoRepo:"Kein Repository gewählt: Rechte lassen sich erst mit einer Bibliothek prüfen.",
    rContents:"Inhalte lesen und schreiben (Contents)", rPulls:"Änderungspakete (Pull requests)", rActions:"Läufe starten (Actions)",
    ok:"✓ geht", no:"✗ fehlt", noDev:"✗ geht nicht", unk:"? unklar", pullsNote:"Lesen geprüft; Schreiben zeigt sich beim ersten Speichern.", actionsNo:"ohne Actions-Recht starten keine Läufe (Probedruck, Vorabfassung)",
    install:"App installieren", installBtn:"Jetzt installieren", installDone:"Die App ist bereits installiert.", installHint:"Der Browser bietet die Installation gerade nicht an. Im Browser-Menü „App installieren“ bzw. auf dem iPhone „Teilen › Zum Home-Bildschirm“ wählen.",
    installNo:"Installieren geht hier nicht (braucht https und einen Service Worker).",
    done:"Fertig", doneText:"Die Einrichtung ist abgeschlossen.", doneOpen:"Bücherregal öffnen", doneNoRepo:"Zur Startseite", doneMissing:"Noch offen: {list}. Du kannst die Einrichtung jederzeit über Einstellungen › Verbindungen erneut starten.",
    missToken:"Token", missRepo:"Bibliothek"},
  en:{title:"Set up GhostWriter", step:"Step {n} of 6", skip:"Skip", back:"Back", next:"Next", quit:"End setup",
    welcome:"Welcome", welcomeText:"With this app you read and edit your GhostWriter library on GitHub directly in the browser.",
    can:["View books, chapters, sections, characters and data", "Write sections, even offline (uploaded later)", "Complete sections and start runs such as the proof print"],
    cannot:["No chat and no questions to an AI (use the GhostWriter chat for that)", "Saving creates a change set; it reaches the book only after you confirm “apply changes”"],
    canH:"What the app can do", cannotH:"What it cannot do", langH:"Language", langNote:"The other app views are still in German.",
    account:"GitHub account", accountText:"The token you are about to create always belongs to the account currently signed in on github.com. So first check that the right account is signed in there.",
    accountLink:"Check who is signed in on github.com", expectL:"Account you want to work with (optional, for comparison)", expectPh:"e.g. my-account",
    token:"Create a token", tokenText:"Create a fine-grained token on GitHub and paste it here.", tokenLink:"Open the form for a new token",
    tokenList:["Repository access: “Only select repositories” and only the one repository with your books", "Contents: Read and write", "Pull requests: Read and write", "Actions: Read and write (optional, only for starting runs such as proof print or preview edition)"],
    tokenCollab:"If the repository belongs to another account and you are only a collaborator there, a fine-grained token does not work. Create a classic token instead (scope “repo”, plus “workflow” for runs) with a short expiry.",
    tokenPh:"Paste token", tokenBtn:"Check and save", tokenSaved:"The token is stored only in this browser and is never shown. “Sign out” deletes it again.",
    signedIn:"Signed in as {login}", rightAcc:"This is the right account", wrongAcc:"Wrong account",
    wrongText:"The token belongs to the account “{login}”, but you wanted “{expect}”. It has not been saved. Sign in on github.com with the right account and create the token there.",
    wrongSelf:"The token has been deleted. Sign in on github.com with the right account and create the token there.",
    library:"Choose a library", libText:"Your token reaches these repositories and they contain GhostWriter content:", libScan:"Searching repositories …",
    libNone:"Your token reaches no repository with GhostWriter content (library.json or ghostwriter-index.json).",
    libNoneHow:["No library yet: create one following the guide (section “Create a library”) and come back here.", "You already have one: extend the token's access on GitHub to that repository (edit token › Repository access) or enter it below."],
    libGuide:"Open the guide", libManual:"Or enter it: owner/repo", libTake:"Use this library", libChosen:"Chosen: {repo}", libKind:{library:"library", book:"single book"}, priv:"private", retoken:"Enter another token", hasToken:"A token is already saved.",
    libNoToken:"Without a token the app cannot find repositories. Go back to “Create a token” or skip this step.", libMore:"Only the first {n} repositories were searched.",
    check:"Check what works", checkRights:"Token permissions on {repo}", checkDevice:"This device", checkNoRepo:"No repository chosen: permissions can only be checked with a library.",
    rContents:"Read and write content (Contents)", rPulls:"Change sets (Pull requests)", rActions:"Start runs (Actions)",
    ok:"✓ works", no:"✗ missing", noDev:"✗ not available", unk:"? unclear", pullsNote:"Read access checked; write access shows on the first save.", actionsNo:"without Actions permission no runs start (proof print, preview edition)",
    install:"Install the app", installBtn:"Install now", installDone:"The app is already installed.", installHint:"The browser does not offer installation right now. Choose “Install app” in the browser menu, or on iPhone “Share › Add to Home Screen”.",
    installNo:"Installing is not possible here (needs https and a service worker).",
    done:"Done", doneText:"Setup is complete.", doneOpen:"Open the bookshelf", doneNoRepo:"Go to the start page", doneMissing:"Still open: {list}. You can restart setup at any time under Settings › Connections.",
    missToken:"token", missRepo:"library"}
};
const wizLang = () => WIZ.lang || store.get("gw.lang") || ((typeof navigator !== "undefined" && /^de/i.test(navigator.language || "")) ? "de" : (typeof navigator !== "undefined" && navigator.language ? "en" : "de"));
const wt = (k, vars) => { const L = WIZ_T[wizLang()] || WIZ_T.de; let v = L[k] != null ? L[k] : WIZ_T.de[k]; if (typeof v === "string" && vars) v = v.replace(/\{(\w+)\}/g, (m, n) => vars[n] != null ? vars[n] : m); return v; };
/* Erster Start: kein Token, kein früher geöffnetes Repository, nichts in der Outbox, Wizard nie beendet */
function wizNeeded(outboxCount){ return !token() && !store.get("gw.repo") && !store.get("gw.wizard") && !outboxCount; }
/* Falsches Konto: nur, wenn ein erwartetes Konto angegeben ist (GitHub-Namen ohne Groß-/Kleinschreibung) */
const wizWrongAccount = (expect, login) => !!(expect && login && String(expect).trim().replace(/^@/, "").toLowerCase() !== String(login).toLowerCase());
/* GhostWriter-Inhalt am Wurzelverzeichnis erkennen: library.json = Bibliothek, ghostwriter-index.json = einzelnes Buch; sonst (auch Programm-Repository) nicht */
function wizKind(names){ const s = new Set((names || []).map(n => typeof n === "string" ? n : n && n.name)); return s.has("library.json") ? "library" : s.has("ghostwriter-index.json") ? "book" : ""; }
/* Token prüfen, bevor er gespeichert wird: GET /user mit dem neuen Token (nur an api.github.com) */
async function wizCheckToken(t){
  let res; try { res = await fetch(API + "/user", {cache:"no-store", headers:{Authorization:"Bearer " + t, Accept:"application/vnd.github+json", "X-GitHub-Api-Version":"2022-11-28"}}); }
  catch (e) { throw {code:"offline", message:"Keine Verbindung zu GitHub."}; }
  if (!res.ok) throw {code:"http_" + res.status, status:res.status, message:res.statusText || "HTTP " + res.status};
  const u = await res.json(); return {login:u.login || "", avatar:u.avatar_url || ""};
}
/* Repositories des Tokens, gefiltert auf GhostWriter-Inhalt; höchstens 60 werden durchsucht (je eine Anfrage auf das Wurzelverzeichnis) */
async function wizScanRepos(max){
  max = max || 60; const all = [];
  for (let page = 1; page <= 3 && all.length < max; page++){
    const r = await rest("GET", `/user/repos?affiliation=owner,collaborator&sort=updated&per_page=100&page=${page}`);
    if (!Array.isArray(r) || !r.length) break; all.push(...r); if (r.length < 100) break;
  }
  const list = all.slice(0, max), out = [];
  let i = 0; const work = async () => { while (i < list.length){ const r = list[i++];
    try { const root = await rest("GET", `/repos/${r.full_name}/contents/`); const kind = wizKind(Array.isArray(root) ? root : []); if (kind) out.push({name:r.full_name, kind, priv:!!r.private}); } catch (e) {} } };
  await Promise.all([work(), work(), work(), work()]);
  out.sort((a, b) => a.name.localeCompare(b.name)); WIZ.scanned = list.length;
  return {repos:out, more:all.length > max};
}
/* Rechte am gewählten Repository: Contents aus permissions.push, Pull requests lesend, Actions über die Workflow-Liste (403 = fehlt) */
async function wizRights(full){
  const [o, r] = full.split("/"), out = {contents:null, pulls:null, actions:null};
  try { const info = await rest("GET", `/repos/${o}/${r}`); out.contents = info && info.permissions ? !!info.permissions.push : null; } catch (e) { out.contents = false; }
  try { await rest("GET", `/repos/${o}/${r}/pulls?state=open&per_page=1`); out.pulls = true; } catch (e) { out.pulls = e && (e.status === 403 || e.status === 404) ? false : null; }
  try { await rest("GET", `/repos/${o}/${r}/actions/workflows?per_page=1`); out.actions = true; } catch (e) { out.actions = e && (e.status === 403 || e.status === 404) ? false : null; }
  return out;
}
function wizStart(back){ Object.assign(WIZ, {step:0, retoken:false, lang:store.get("gw.lang") || "", login:"", avatar:"", wrong:false, err:"", repos:null, pick:store.get("gw.repo") || "", check:null, back:back || null}); return show("wizard"); }
function wizGo(n){ WIZ.step = Math.max(0, Math.min(WIZ_STEPS.length - 1, n)); WIZ.err = ""; return wizardView(); }
const wizList = a => `<ul style="margin:6px 0 0;padding-left:20px">${a.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
const wizLamp = v => v === true ? wt("ok") : v === false ? wt("no") : wt("unk");
async function wizardView(){
  S.view = "wizard"; crumbs();
  const n = WIZ.step, key = WIZ_STEPS[n], last = n === WIZ_STEPS.length - 1;
  let body = "";
  if (key === "welcome"){
    const L = wizLang();
    body = `<p>${esc(wt("welcomeText"))}</p><b>${esc(wt("canH"))}</b>${wizList(wt("can"))}<b style="display:block;margin-top:10px">${esc(wt("cannotH"))}</b>${wizList(wt("cannot"))}
      <div style="margin-top:14px"><b>${esc(wt("langH"))}</b><div class="row" style="gap:8px;margin-top:6px"><button class="btn${L === "de" ? " pri" : ""}" data-act="wiz-lang" data-lang="de">Deutsch</button><button class="btn${L === "en" ? " pri" : ""}" data-act="wiz-lang" data-lang="en">English</button></div>${wt("langNote") ? `<p class="dim" style="margin:6px 0 0">${esc(wt("langNote"))}</p>` : ""}</div>`;
  }
  if (key === "account") body = `<p>${esc(wt("accountText"))}</p><p><a href="https://github.com/settings/profile" target="_blank" rel="noopener">${esc(wt("accountLink"))}</a></p>
      <label style="display:block;font-size:var(--font-13)">${esc(wt("expectL"))}<br><input class="in" id="wizExpect" style="width:100%;max-width:320px;margin-top:4px" placeholder="${esc(wt("expectPh"))}" value="${esc(WIZ.expect)}" autocomplete="off"></label>`;
  if (key === "token"){
    if (token() && !WIZ.login && !WIZ.retoken) WIZ.login = S.login && S.login !== "chat" ? S.login : await GW_PORTS.git.me().catch(() => "");
    const who = WIZ.login ? `<div class="row" style="gap:10px;align-items:center;margin-top:12px">${WIZ.avatar ? `<img src="${esc(WIZ.avatar)}&s=64" alt="" width="40" height="40" style="border-radius:50%">` : ""}<b>${esc(wt("signedIn", {login:WIZ.login}))}</b></div>
      <div class="row" style="gap:8px;margin-top:8px"><button class="btn pri" data-act="wiz-next">${esc(wt("rightAcc"))}</button><button class="btn" data-act="wiz-wrong">${esc(wt("wrongAcc"))}</button><button class="link" data-act="wiz-retoken">${esc(wt("retoken"))}</button></div>` : token() ? `<p class="dim" style="margin:8px 0 0">${esc(wt("hasToken"))}</p>` : "";
    body = `<p>${esc(wt("tokenText"))}</p><p><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">${esc(wt("tokenLink"))}</a></p>${wizList(wt("tokenList"))}
      <p class="dim" style="margin:8px 0">${esc(wt("tokenCollab"))}</p>
      ${WIZ.login ? "" : `<form id="wizToken" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><input class="in" id="wizTokenIn" type="password" style="flex:1 1 240px" placeholder="${esc(wt("tokenPh"))}" autocomplete="off"><button class="btn pri">${esc(wt("tokenBtn"))}</button></form>`}
      <p class="dim" style="margin:6px 0 0">${esc(wt("tokenSaved"))}</p>${who}`;
  }
  if (key === "library"){
    if (!token()) body = `<p>${esc(wt("libNoToken"))}</p>`;
    else if (!WIZ.repos){ $("app").innerHTML = wizFrame(n, `<p class="dim"><span class="spin"></span>${esc(wt("libScan"))}</p>`, last); try { const r = await wizScanRepos(); WIZ.repos = r.repos; WIZ.more = r.more; } catch (e) { WIZ.repos = []; WIZ.err = errText(e); } if (S.view !== "wizard" || WIZ_STEPS[WIZ.step] !== "library") return; }
    if (token()){
      const kinds = wt("libKind"), list = WIZ.repos.length ? `<p>${esc(wt("libText"))}</p><div>${WIZ.repos.map(r => `<label style="display:block;padding:6px 0"><input type="radio" name="wizRepo" value="${esc(r.name)}"${WIZ.pick === r.name ? " checked" : ""}> <b>${esc(r.name)}</b> <span class="dim">(${esc(kinds[r.kind] || r.kind)}${r.priv ? ", " + esc(wt("priv")) : ""})</span></label>`).join("")}</div>${WIZ.more ? `<p class="dim">${esc(wt("libMore", {n:WIZ.scanned}))}</p>` : ""}`
        : `<p>${esc(wt("libNone"))}</p>${wizList(wt("libNoneHow"))}<p><a href="https://github.com/ploeffler/GhostWriter/blob/main/docs/${wizLang() === "en" ? "USER-GUIDE.en.md" : "ANLEITUNG.md"}" target="_blank" rel="noopener">${esc(wt("libGuide"))}</a></p>`;
      body = list + `<label style="display:block;font-size:var(--font-13);margin-top:10px">${esc(wt("libManual"))}<br><input class="in" id="wizRepoIn" style="width:100%;max-width:320px;margin-top:4px" placeholder="owner/repo" autocomplete="off" value="${esc(WIZ.repos.some(r => r.name === WIZ.pick) ? "" : WIZ.pick)}"></label>
        <div class="row" style="gap:8px;margin-top:10px"><button class="btn pri" data-act="wiz-take">${esc(wt("libTake"))}</button></div>${store.get("gw.repo") ? `<p class="dim" style="margin:6px 0 0">${esc(wt("libChosen", {repo:store.get("gw.repo")}))}</p>` : ""}`;
    }
  }
  if (key === "check"){
    $("app").innerHTML = wizFrame(n, `<p class="dim"><span class="spin"></span>…</p>`, last);
    const repo = token() && store.get("gw.repo"), [rights, dev, matrix] = await Promise.all([repo ? wizRights(repo) : null, setDevice(), fetch("faehigkeiten.json").then(r => r.json()).catch(() => null)]);
    if (S.view !== "wizard" || WIZ_STEPS[WIZ.step] !== "check") return;
    const L = wizLang(), row = (k, v, d) => `<tr><td>${esc(k)}</td><td>${v}${d ? `<div class="dim">${esc(d)}</div>` : ""}</td></tr>`;
    const r = rights ? `<b>${esc(wt("checkRights", {repo}))}</b><table class="kv">${row(wt("rContents"), wizLamp(rights.contents))}${row(wt("rPulls"), wizLamp(rights.pulls), rights.pulls ? wt("pullsNote") : "")}${row(wt("rActions"), wizLamp(rights.actions), rights.actions === false ? wt("actionsNo") : "")}</table>` : `<p class="dim">${esc(wt("checkNoRepo"))}</p>`;
    const m = matrix ? matrix.functions.map(f => { const e = setEval(f, dev); const lamp = e.r === "ok" ? wt("ok") : e.r === "nein" ? wt("noDev") : wt("unk");
      const why = e.r === "nein" ? (String((f.reason && f.reason[L]) || e.why).replace(/\{(\w+)\}/g, (m, k) => (f.requires || {})[k] != null ? f.requires[k] : m)) + (f.fallback && f.fallback[L] ? " · " + f.fallback[L] : "") : e.r === "eingeschraenkt" ? e.why : "";
      return row((f.name && f.name[L]) || f.name.de, lamp, why); }).join("") : "";
    const inst = dev.pwa ? wt("installDone") : !(dev.serviceWorker && dev.secure) ? wt("installNo") : "";
    body = r + `<b style="display:block;margin-top:12px">${esc(wt("checkDevice"))}</b><table class="kv">${m}</table>
      <b style="display:block;margin-top:12px">${esc(wt("install"))}</b>${inst ? `<p class="dim">${esc(inst)}</p>` : WIZ_INSTALL ? `<button class="btn" data-act="wiz-install">${esc(wt("installBtn"))}</button>` : `<p class="dim">${esc(wt("installHint"))}</p>`}`;
  }
  if (key === "done"){
    const miss = [!token() ? wt("missToken") : "", !store.get("gw.repo") ? wt("missRepo") : ""].filter(Boolean);
    body = `<p>${esc(wt("doneText"))}</p>${miss.length ? `<p class="dim">${esc(wt("doneMissing", {list:miss.join(", ")}))}</p>` : ""}
      <button class="btn pri" data-act="wiz-finish">${esc(token() && store.get("gw.repo") ? wt("doneOpen") : wt("doneNoRepo"))}</button>`;
  }
  $("app").innerHTML = wizFrame(n, body, last);
  window.scrollTo(0, 0);
}
/* Schritt mit offener Aufgabe (Token noch nicht geprüft, keine Bibliothek gewählt): „Überspringen“ statt „Weiter“ */
function wizOpen(n){ const k = WIZ_STEPS[n]; return (k === "token" && !WIZ.login) || (k === "library" && !store.get("gw.repo")); }
function wizFrame(n, body, last){
  const err = WIZ.err ? `<div class="note err" role="alert" style="margin:8px 0">${esc(WIZ.err)}</div>` : "";
  const nav = last ? "" : `<div class="row" style="gap:8px;margin-top:16px;flex-wrap:wrap">${n ? `<button class="btn" data-act="wiz-prev">${esc(wt("back"))}</button>` : ""}${wizOpen(n) ? `<button class="btn" data-act="wiz-next">${esc(wt("skip"))}</button>` : `<button class="btn pri" data-act="wiz-next">${esc(wt("next"))}</button>`}<button class="link" style="margin-left:auto" data-act="wiz-quit">${esc(wt("quit"))}</button></div>`;
  const dots = WIZ_STEPS.map((s, i) => `<span style="display:inline-block;width:22px;height:4px;margin-right:4px;background:${i <= n ? "var(--brand)" : "var(--border)"}"></span>`).join("");
  return `<div class="one"><div class="card"><div class="dim" style="font-size:var(--font-12)">${esc(wt("title"))} · ${esc(wt("step", {n:n + 1}))}</div><div style="margin:6px 0 10px">${dots}</div>
    <b style="font-size:var(--font-20);display:block;margin-bottom:8px">${esc(wt(WIZ_STEPS[n]))}</b>${err}${body}${nav}</div></div>
    <style>.kv{width:100%;border-collapse:collapse;margin:6px 0}.kv td{padding:5px 8px;border-top:.5px solid var(--border);vertical-align:top;font-size:var(--font-13)}.kv td:first-child{width:45%}</style>`;
}
function wizLeave(){ store.set("gw.wizard", "1"); const k = WIZ.back; WIZ.back = null; if (k && k.view !== "wizard" && k.view !== "connect") return show(k.view, k.arg); return show("connect"); }
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {wizard:wizardView});
document.addEventListener("submit", async ev => {
  if (!ev.target || ev.target.id !== "wizToken") return;
  ev.preventDefault();
  const t = $("wizTokenIn").value.trim(); if (!t) return;
  try {
    const u = await wizCheckToken(t);
    if (wizWrongAccount(WIZ.expect, u.login)){ WIZ.err = wt("wrongText", {login:u.login, expect:WIZ.expect.trim().replace(/^@/, "")}); WIZ.step = 1; return wizardView(); }   // falsches Konto: nichts speichern, zurück zu Schritt 2
    store.set(TOKEN_KEY, t); S.login = u.login; try { await GW_PORTS.git.account({fresh:true}); } catch (e) {} WIZ.retoken = false;   // Konto in die Liste dieses Geräts (konten-web.js, #964)
    WIZ.login = u.login; WIZ.avatar = u.avatar; WIZ.repos = null; return wizardView();
  } catch (e) { WIZ.err = errText(e); return wizardView(); }
});
document.addEventListener("click", async ev => {
  const b = ev.target.closest && ev.target.closest("[data-act^='wiz-']"); if (!b) return;
  ev.preventDefault(); const a = b.dataset.act;
  if (a === "wiz-start") return wizStart(S.view === "settings" && typeof SET !== "undefined" ? SET.back : null);
  if (a === "wiz-lang"){ WIZ.lang = b.dataset.lang; store.set("gw.lang", WIZ.lang); return wizardView(); }
  if (a === "wiz-prev") return wizGo(WIZ.step - 1);
  if (a === "wiz-next"){ const ex = $("wizExpect"); if (ex) WIZ.expect = ex.value.trim(); return wizGo(WIZ.step + 1); }
  if (a === "wiz-retoken"){ WIZ.retoken = true; WIZ.login = ""; WIZ.avatar = ""; return wizardView(); }
  if (a === "wiz-wrong"){ store.set(TOKEN_KEY, ""); S.login = ""; WIZ.login = ""; WIZ.avatar = ""; WIZ.repos = null; WIZ.step = 1; WIZ.err = wt("wrongSelf"); return wizardView(); }
  if (a === "wiz-take"){
    const sel = document.querySelector && document.querySelector('input[name="wizRepo"]:checked'), man = $("wizRepoIn"), v = ((man && man.value.trim()) || (sel && sel.value) || "").replace(/^https?:\/\/github\.com\//, "").replace(/\.git$|\/$/g, "");
    if (!/^[\w.-]+\/[\w.-]+$/.test(v)){ WIZ.err = wizLang() === "en" ? "Please choose a repository or enter it as owner/repo." : "Bitte ein Repository wählen oder als owner/repo eintragen."; return wizardView(); }
    store.set("gw.repo", v); WIZ.pick = v; return wizGo(WIZ.step + 1);
  }
  if (a === "wiz-install"){ if (WIZ_INSTALL){ try { await WIZ_INSTALL.prompt(); await WIZ_INSTALL.userChoice; } catch (e) {} WIZ_INSTALL = null; } return wizardView(); }
  if (a === "wiz-quit") return wizLeave();
  if (a === "wiz-finish"){ store.set("gw.wizard", "1"); WIZ.back = null; const repo = store.get("gw.repo"); if (token() && repo) return loadRepo(repo); return show("connect"); }
});
