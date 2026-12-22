/* Website der Bibliothek in den Bibliothek-Einstellungen (#1766, #1768, #972, Q479, Q489).
   Der Reiter zeigt und ändert den Block `public` der Bibliothek (`ghostwriter.yml` auf dem Standard-Branch) und
   verweist für die Bücher auf deren Bucheinstellungen (Q480, Q489). Seitentitel `public.site_title` (#1790) und die
   Regal-Übersicht mit „Einzelbuch“ (#1792) gehören dazu. Vertrag mit dem Rahmen (Q485):
   `websiteTabHtml()` liefert den Reiterinhalt mit dem Behälter `#gw-website`; dieses Modul lädt beim ersten Aufruf
   selbst und tauscht danach nur `#gw-website` aus. Klicks und Auswahlfelder liest es mit einem eigenen Hörer.
   Gespeichert wird wie bei `projekt-einstellungen-web.js`: nur die geänderten Felder, nur an ihrer Stelle im Text
   (Kommentare und Reihenfolge bleiben), Stand der Datei gemerkt, Prüfung wie `scripts/library.py` und gegen das Schema.
   Schlüssel: nur der Status der Namen SITE_DEPLOY_KEY und SITE_TOKEN, nie ein Wert; die App schreibt nie einen Schlüssel. */
const WEBSITE_THEMES_DEFAULT = ["neutral", "klassisch", "revier", "modern", "nacht"];
const WEBSITE_THEME_LABEL = {neutral:"Neutral (Vorgabe)", klassisch:"Klassisch", revier:"Revier", modern:"Modern", nacht:"Nacht (hoher Kontrast)"};
const WEBSITE_CONTENT_LABEL = {approved:"nur Freigegebenes (Vorgabe)", draft:"alles mit Entwurfskennzeichnung", edition:"Stand der letzten Auflage", excerpt:"Leseprobe", listing:"nur Eintrag ohne Text"};
const WEBSITE_KEY_ART_KEY = "gw.website.keyart";
const WEBSITE_SITE_REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9._-]{1,100}$/;
const WEBSITE_STATE = {loaded:false, loading:false, error:"", branch:"", text:"", sha:"", cfg:{}, schema:null, themes:[],
  themeImg:{}, books:[], run:null, secrets:null, siteExists:null, files:{logo:"", theme:false}, pick:"", msg:null};

const websiteEsc = v => typeof esc === "function" ? esc(v) : String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const websiteErr = e => typeof errText === "function" ? errText(e) : ((e && (e.message || e.code)) || String(e));
const websiteSame = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
const websitePorts = () => (typeof GW_PORTS !== "undefined" && GW_PORTS) ? GW_PORTS : {};
const websiteGit = () => websitePorts().git || {};
function websiteYaml(){
  const y = typeof window !== "undefined" && window.jsyaml ? window.jsyaml : null;
  if (!y || typeof y.load !== "function" || typeof y.dump !== "function") throw {message:"Das YAML-Werkzeug der App ist nicht geladen."};
  return y;
}
function websiteTime(v){
  const t = Date.parse(v || "");
  if (!t) return "Zeitpunkt unbekannt";
  return typeof fmtTime === "function" ? fmtTime(t) : new Date(t).toISOString().slice(0, 16).replace("T", " ");
}
function websiteInput(id){
  try {
    if (typeof document === "undefined") return null;
    if (document.getElementById){ const el = document.getElementById(id); if (el) return el; }
    if (document.querySelector) return document.querySelector("#" + id);
  } catch (e) {}
  return null;
}
function websiteEl(){
  try { return typeof document !== "undefined" && document.getElementById ? document.getElementById("gw-website") : null; } catch (e) { return null; }
}
function websiteSay(text, kind){
  WEBSITE_STATE.msg = {text:String(text == null ? "" : text), kind:kind === "err" ? "err" : "ok"};
  const el = websiteInput("gw-website-msg");
  if (!el) return;
  el.className = kind === "err" ? "note err" : "dim";
  el.textContent = WEBSITE_STATE.msg.text;
}

/* Themen aus dem Schema (`public.theme.enum`), damit ein neues Thema ohne Code-Änderung im Auswahlfeld erscheint (#972). */
function websiteThemes(){
  const pub = WEBSITE_STATE.schema && WEBSITE_STATE.schema.properties && WEBSITE_STATE.schema.properties.public;
  const sc = pub && pub.properties && pub.properties.theme;
  const names = sc && Array.isArray(sc.enum) && sc.enum.length ? sc.enum : WEBSITE_THEMES_DEFAULT;
  return names.map(n => ({name:String(n), label:WEBSITE_THEME_LABEL[n] || String(n)}));
}
function websiteThemeName(v){
  const name = typeof v === "string" ? v : "";
  return websiteThemes().some(t => t.name === name) ? name : "neutral";
}
function websiteKeyArt(){
  try { const v = typeof store !== "undefined" && store ? store.get(WEBSITE_KEY_ART_KEY) : ""; return v === "token" ? "token" : "deploy-key"; } catch (e) { return "deploy-key"; }
}
function websiteSetKeyArt(v){
  try { if (typeof store !== "undefined" && store) store.set(WEBSITE_KEY_ART_KEY, v === "token" ? "token" : "deploy-key"); } catch (e) {}
}

/* Dieselbe Prüfung wie scripts/library.py site_repo_problems() und die Karte „Seiten-Repo einrichten“. */
function websiteSiteRepoState(pub){
  const value = pub && typeof pub === "object" ? pub.site_repo : undefined;
  if (value == null || value === "") return {kind:"fehlt", repo:""};
  if (typeof value !== "string") return {kind:"fehler", repo:"", message:"public.site_repo muss ein Text der Form owner/name sein."};
  const repo = value.trim(), name = repo.split("/")[1] || "";
  if (repo !== value)
    return {kind:"fehler", repo:value, message:`„${value}“ hat Leerzeichen am Rand; die Form ist owner/name ohne Leerzeichen.`};
  if (!WEBSITE_SITE_REPO_RE.test(repo) || repo.endsWith(".git") || name === "." || name === "..")
    return {kind:"fehler", repo, message:`„${repo}“ ist kein Repo-Name der Form owner/name (Buchstaben, Ziffern, - im Besitzer; Buchstaben, Ziffern, . _ - im Namen).`};
  if (pub.site !== true) return {kind:"ohne-site", repo, message:`${repo} gilt nur mit public.site: true.`};
  return {kind:"gueltig", repo};
}

/* Prüfung eines Werts gegen den Schema-Teil, den ghostwriter.schema.json für den Block angibt. */
function websiteCheck(sc, v, path, out){
  if (!sc) return;
  const t = v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "number" ? (Number.isInteger(v) ? "integer" : "number") : typeof v;
  const types = [].concat(sc.type || []);
  if (types.length && !types.some(x => x === t || (x === "number" && t === "integer"))){ out.push(`${path}: falscher Typ`); return; }
  if (Array.isArray(sc.enum) && !sc.enum.some(x => x === v)){ out.push(`${path}: „${v}“ ist nicht erlaubt (möglich: ${sc.enum.join(", ")})`); return; }
  if (typeof v === "string" && sc.pattern && !new RegExp(sc.pattern).test(v)){ out.push(`${path}: „${v}“ hat nicht das erwartete Format`); return; }
  if (typeof v === "string" && sc.minLength && v.length < sc.minLength) out.push(`${path}: Text zu kurz`);
  if (Array.isArray(v)){
    if (sc.items) v.forEach((x, i) => websiteCheck(sc.items, x, `${path}[${i}]`, out));
    if (sc.uniqueItems && new Set(v.map(x => JSON.stringify(x))).size !== v.length) out.push(`${path}: Einträge doppelt`);
  }
}
/* Geprüft werden nur die geänderten Felder; ein alter, fremder Eintrag im Block blockiert das Speichern nicht. */
function websiteCheckPublic(pub, schema, keys){
  const out = [];
  const block = schema && schema.properties && schema.properties.public;
  const props = block && block.properties;
  if (props) for (const k of keys) if (props[k] && (pub || {})[k] !== undefined) websiteCheck(props[k], (pub || {})[k], "public." + k, out);
  const sr = websiteSiteRepoState(pub || {});
  if (sr.kind === "fehler") out.push(sr.message);
  return out;
}

/* Ein Feld im Block `public` setzen oder entfernen (value === undefined); alles andere bleibt Zeichen für Zeichen,
   Kommentare und Reihenfolge der Datei also erhalten. Steht der Block in einer Zeile ({…}), wird er neu geschrieben. */
function websiteTopRange(L, top){
  const re = new RegExp("^" + top + ":(\\s|$)"), s = L.findIndex(l => re.test(l));
  if (s < 0) return null;
  let e = s + 1;
  while (e < L.length && (L[e].trim() === "" || /^\s/.test(L[e]) || /^-(\s|$)/.test(L[e]) || /^#/.test(L[e]))) e++;
  while (e - 1 > s && (L[e - 1].trim() === "" || /^#/.test(L[e - 1]))) e--;
  return [s, e];
}
/* Kommentar am Zeilenende („  # …“), auch wenn der Wert in Anführungszeichen steht. */
function websiteLineComment(line){
  const s = String(line == null ? "" : line);
  let q = "";
  for (let i = 0; i < s.length; i++){
    const ch = s[i];
    if (q){ if (ch === q) q = ""; continue; }
    if (ch === '"' || ch === "'"){ q = ch; continue; }
    if (ch === "#" && i > 0 && /\s/.test(s[i - 1])){ let k = i - 1; while (k > 0 && /\s/.test(s[k - 1])) k--; return s.slice(k); }
  }
  return "";
}
function websiteSetTop(text, top, key, value){
  const yaml = websiteYaml(), L = String(text == null ? "" : text).split("\n");
  const dump = ind => yaml.dump({[key]:value}, {lineWidth:-1, indent:2}).replace(/\n$/, "").split("\n").map(l => " ".repeat(ind) + l);
  const r = websiteTopRange(L, top);
  if (!r){
    if (value === undefined) return text;
    const add = [top + ":", ...dump(2)], at = L.findIndex(l => /^structure:/.test(l));
    if (at >= 0) L.splice(at, 0, ...add, ""); else { while (L.length && L[L.length - 1].trim() === "") L.pop(); L.push(...add, ""); }
    return L.join("\n");
  }
  if (!/^[^:]+:\s*(#.*)?$/.test(L[r[0]])){
    const obj = Object.assign({}, (yaml.load(L.slice(r[0], r[1]).join("\n")) || {})[top] || {});
    if (value === undefined) delete obj[key]; else obj[key] = value;
    L.splice(r[0], r[1] - r[0], ...(Object.keys(obj).length ? yaml.dump({[top]:obj}, {lineWidth:-1, indent:2}).replace(/\n$/, "").split("\n") : []));
    return L.join("\n");
  }
  let ci = 2;
  for (let i = r[0] + 1; i < r[1]; i++) if (L[i].trim() && !/^\s*#/.test(L[i]) && /^\s/.test(L[i])){ ci = L[i].length - L[i].trimStart().length; break; }
  const keyRe = new RegExp("^ {" + ci + "}" + key + ":(\\s|$)");
  let i = -1;
  for (let k = r[0] + 1; k < r[1]; k++) if (keyRe.test(L[k])){ i = k; break; }
  if (i >= 0){
    const comment = websiteLineComment(L[i]);
    let j = i + 1;
    while (j < r[1] && (L[j].trim() === "" || (L[j].length - L[j].trimStart().length) > ci)) j++;
    while (j - 1 > i && L[j - 1].trim() === "") j--;
    const fresh = value === undefined ? [] : dump(ci);
    if (comment && j === i + 1 && fresh.length === 1) fresh[0] += comment;   // Kommentar der geänderten Zeile bleibt
    L.splice(i, j - i, ...fresh);
  } else if (value !== undefined){
    let last = r[1];
    while (last > r[0] + 1 && L[last - 1].trim() === "") last--;
    L.splice(last, 0, ...dump(ci));
  }
  const rr = websiteTopRange(L, top);
  if (rr && value === undefined && L.slice(rr[0] + 1, rr[1]).every(l => l.trim() === "" || /^\s*#/.test(l))) L.splice(rr[0], rr[1] - rr[0]);
  return L.join("\n");
}

/* Lesen: eine Datei, ohne Fehler bei fehlender Datei. `fresh` gilt für den Schreibweg (kein veralteter Stand);
   beim Anzeigen kommt der Offline-Bestand der App dazu, wenn das Netz fehlt. */
async function websiteReadFile(path, ref, fresh){
  if (typeof getFile === "function"){
    try { return await getFile(path, ref, !!fresh, !fresh); }
    catch (e) { if (e && (e.code === "http_404" || e.status === 404)) return null; throw e; }
  }
  const git = websiteGit();
  if (typeof git.getFile === "function"){
    try { return await git.getFile(path, ref, {optional:true}); }
    catch (e) { if (e && (e.code === "http_404" || e.status === 404)) return null; throw e; }
  }
  return null;
}
async function websiteReadSchema(ref){
  try { const f = await websiteReadFile("schemas/ghostwriter.schema.json", ref); return f && f.text ? JSON.parse(f.text) : null; } catch (e) { return null; }
}
async function websiteThemeImages(themes, ref){
  const out = {}, git = websiteGit();
  if (typeof git.getBlob !== "function") return out;
  for (const t of themes){
    try {
      const b = await git.getBlob(`templates/site/themes/${t.name}.png`, ref);
      if (b && b.b64) out[t.name] = `data:${b.mime || "image/png"};base64,${b.b64}`;
    } catch (e) {}   // ohne Bild bleibt die Kachel mit Namen
  }
  return out;
}
async function websiteBookPrefix(ref){
  let prefix = "buch/";
  try {
    const man = await websiteReadFile("ghostwriter-manifest.yml", ref);
    const m = man && man.text ? (websiteYaml().load(man.text) || {}) : {};
    prefix = String((m.library && m.library.book_prefix) || prefix);
  } catch (e) {}
  return prefix;
}
/* Je Buch-Branch der Block `public` und die Reihe aus `library.json`; geändert wird das in den Bucheinstellungen
   (Q480, Q489), hier nur die Übersicht. */
async function websiteBooks(ref){
  const out = [], git = websiteGit(), lib = (S && S.lib) || {};
  const known = new Map(((lib.books) || []).filter(b => b && b.branch).map(b => [b.branch, b.title_short || b.title || ""]));
  const seriesOf = branch => {
    const id = (((lib.books) || []).find(b => b && b.branch === branch) || {}).series || "";
    const s = id ? (((lib.series) || []).find(x => x && x.id === id) || {}) : {};
    return {series:id, seriesTitle:s.title || id};
  };
  let branches = [];
  try {
    const prefix = await websiteBookPrefix(ref);
    branches = ((await git.listBranches(S.owner, S.repo)) || []).map(b => b && b.name).filter(n => n && String(n).startsWith(prefix)).slice(0, 20);
  } catch (e) { branches = []; }
  for (const branch of branches){
    let cfg = {};
    try { const f = await websiteReadFile("ghostwriter.yml", branch); cfg = f && f.text ? (websiteYaml().load(f.text) || {}) : {}; } catch (e) { cfg = {}; }
    const p = cfg.project || {};
    out.push(Object.assign({branch, title:p.title_short || p.title || known.get(branch) || branch,
      pub:(cfg.public && typeof cfg.public === "object" ? cfg.public : {})}, seriesOf(branch)));
  }
  if (!out.length && S && S.cfg && typeof S.cfg === "object"){
    const cfg = S.cfg, p = cfg.project || {}, branch = (S.book && S.book.branch) || "";
    out.push(Object.assign({branch, title:p.title_short || p.title || (S.book && S.book.title) || "Standard-Branch",
      pub:(cfg.public && typeof cfg.public === "object" ? cfg.public : {})}, seriesOf(branch)));
  }
  return out;
}
/* Wie das Regal der Seite das Buch zeigt (#1792): eigene Kachel („Einzelbuch“) oder in der Reihenkachel. */
function websiteShelfText(b){
  const pub = (b && b.pub) || {};
  if (pub.standalone === true) return "Einzelbuch";
  return b && b.series ? `Reihe: ${b.seriesTitle || b.series}` : "Einzelbuch";
}
async function websiteSiteRepoExists(pub){
  const st = websiteSiteRepoState(pub || {});
  if (st.kind !== "gueltig" || typeof rest !== "function") return null;
  const [owner, name] = st.repo.split("/");
  try { await rest("GET", `/repos/${owner}/${name}`); return true; }
  catch (e) { return e && (e.status === 404 || e.code === "http_404") ? false : null; }
}
async function websiteLastRun(){
  const git = websiteGit();
  if (typeof git.listRuns !== "function") return null;
  try { const list = await git.listRuns("site.yml", {perPage:1}); return (Array.isArray(list) && list[0]) || null; }
  catch (e) { return {error:websiteErr(e)}; }
}
/* Nur die Namen der beiden Schlüssel, nie ein Wert. Ohne Verwalterrecht am Repository ist der Status nicht lesbar. */
async function websiteSecrets(){
  const names = ["SITE_DEPLOY_KEY", "SITE_TOKEN"], out = {names:{}, unknown:""};
  if (typeof rest !== "function"){ out.unknown = "Der Status der Secrets ist in dieser Fassung nicht lesbar."; return out; }
  try {
    const r = await rest("GET", `/repos/${S.owner}/${S.repo}/actions/secrets?per_page=100`);
    const have = new Set((((r && r.secrets) || [])).map(s => String((s && s.name) || "")));
    names.forEach(n => { out.names[n] = have.has(n); });
  } catch (e) {
    out.unknown = e && (e.status === 403 || e.code === "http_403")
      ? "Der Status der Secrets ist nur mit Verwalterrecht am Repository lesbar."
      : websiteErr(e);
  }
  return out;
}
/* Eigene Dateien der Seite: Logo (site/logo.*) und Farben (site/theme.css), wie scripts/build_site.py sie liest. */
async function websiteSiteFiles(ref){
  const out = {logo:"", theme:false}, git = websiteGit();
  if (typeof git.listDir !== "function") return out;
  let list = [];
  try { list = await git.listDir("site", ref); } catch (e) { list = []; }
  const names = (Array.isArray(list) ? list : []).map(x => String((x && x.name) || ""));
  out.logo = names.find(n => /^logo\.(svg|png|jpe?g|webp)$/i.test(n)) || "";
  out.theme = names.includes("theme.css");
  return out;
}

async function websiteLoad(force){
  const st = WEBSITE_STATE;
  if (st.loading) return st;
  if (st.loaded && !force) return st;
  st.loading = true; st.error = ""; st.msg = null;
  try {
    const branch = typeof defaultBranch === "function" ? await defaultBranch() : "";
    st.branch = branch || "";
    const file = await websiteReadFile("ghostwriter.yml", st.branch);
    st.text = (file && file.text) || "";
    st.sha = (file && file.sha) || "";
    st.cfg = st.text ? (websiteYaml().load(st.text) || {}) : {};
    st.schema = await websiteReadSchema(st.branch);
    st.themes = websiteThemes();
    st.themeImg = await websiteThemeImages(st.themes, st.branch);
    st.books = await websiteBooks(st.branch);
    st.siteExists = await websiteSiteRepoExists(st.cfg.public);
    st.run = await websiteLastRun();
    st.secrets = await websiteSecrets();
    st.files = await websiteSiteFiles(st.branch);
    st.pick = "";
    st.loaded = true;
  } catch (e) {
    st.error = websiteErr(e); st.loaded = true;
  } finally { st.loading = false; }
  websiteRefresh();
  return st;
}

/* ---------- Anzeige ---------- */
function websiteStandCard(){
  const st = WEBSITE_STATE, pub = st.cfg.public && typeof st.cfg.public === "object" ? st.cfg.public : {};
  const theme = websiteThemeName(st.pick || pub.theme);
  const options = websiteThemes().map(t => `<option value="${websiteEsc(t.name)}"${t.name === theme ? " selected" : ""}>${websiteEsc(t.label)}</option>`).join("");
  const feedback = ["off", "issue-form"].map(v => `<option value="${v}"${(pub.feedback || "off") === v ? " selected" : ""}>${v === "issue-form" ? "als GitHub-Issue" : "aus"}</option>`).join("");
  const tiles = websiteThemes().map(t => {
    const img = st.themeImg[t.name], on = t.name === theme;
    return `<button class="btn" type="button" data-act="website-theme" data-theme="${websiteEsc(t.name)}" aria-pressed="${on ? "true" : "false"}" style="width:190px;padding:6px;text-align:left;border:2px solid ${on ? "var(--border-accent)" : "var(--border)"}">
      ${img ? `<img src="${img}" alt="Vorschau ${websiteEsc(t.label)}" style="width:100%;height:auto;display:block;border-radius:6px">` : ""}
      <span style="display:block;margin-top:4px;font-size:var(--font-13)"><span data-gw-theme-mark>${on ? "✓ " : ""}</span>${websiteEsc(t.label)}</span></button>`;
  }).join("");
  const unbekannt = typeof pub.theme === "string" && pub.theme && pub.theme !== theme
    ? `<p class="dim" style="margin:6px 0">In der Datei steht „${websiteEsc(pub.theme)}“; diesen Namen kennt das Schema nicht. Es gilt „neutral“, bis du hier speicherst.</p>` : "";
  const title = pub.site_title === undefined || pub.site_title === null ? "" : String(pub.site_title);
  return `<section class="card" id="gw-website-stand"><b>Website</b>
    <p class="dim" style="margin:6px 0">Die Seite entsteht in der Bibliothek (<code>site.yml</code>). Gespeichert wird als ein Commit an <code>ghostwriter.yml</code> auf dem Standard-Branch; sichtbar wird die Änderung beim nächsten Bau.</p>
    <label style="display:block;margin:6px 0"><input type="checkbox" id="gw-website-site"${pub.site === true ? " checked" : ""}> Website veröffentlichen (<code>public.site</code>)</label>
    <label style="display:block;margin:6px 0">Seitentitel (<code>public.site_title</code>) <input id="gw-website-site-title" value="${websiteEsc(title)}" placeholder="leer = Name des Repositorys" style="min-width:240px"></label>
    <p class="dim" style="margin:6px 0">Leer = Name des Repositorys; der Titel steht im Kopf jeder Seite und im Browsertitel.</p>
    <label style="display:block;margin:6px 0"><input type="checkbox" id="gw-website-search"${pub.search === true ? " checked" : ""}> Volltextsuche über alle Bücher (<code>public.search</code>)</label>
    <label style="display:block;margin:6px 0">„Fehler melden“ je Abschnitt (<code>public.feedback</code>) <select id="gw-website-feedback">${feedback}</select></label>
    <label style="display:block;margin:6px 0">Aussehen (<code>public.theme</code>) <select id="gw-website-theme" aria-label="Website-Thema">${options}</select></label>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:6px">${tiles}</div>${unbekannt}
    <p class="dim" style="margin:6px 0">Die Kacheln kommen aus <code>templates/site/themes/</code>; ein Thema ohne Vorschaubild erscheint mit seinem Namen. Das Thema gilt für die ganze Bibliothek, nicht je Buch.</p></section>`;
}
function websiteSecretLine(){
  const st = WEBSITE_STATE, art = websiteKeyArt(), name = art === "token" ? "SITE_TOKEN" : "SITE_DEPLOY_KEY";
  const other = art === "token" ? "SITE_DEPLOY_KEY" : "SITE_TOKEN", names = (st.secrets && st.secrets.names) || {};
  if (st.secrets && st.secrets.unknown) return `Status der Schlüssel: ${websiteEsc(st.secrets.unknown)}`;
  if (names[name] === true) return `✓ Secret <code>${name}</code> ist hinterlegt (Wert wird nie angezeigt).`;
  if (names[name] === false){
    const alt = names[other] === true ? ` Das Secret <code>${other}</code> ist hinterlegt und wird als Ersatz genutzt.` : "";
    return `<b>✗ Secret <code>${name}</code> fehlt.</b> Im Bibliotheks-Repository unter Settings → Secrets anlegen; Schreibrecht nur im Seiten-Repo.${alt}`;
  }
  return `Status von <code>${name}</code>: unbekannt.`;
}
function websiteRunHtml(){
  const run = WEBSITE_STATE.run;
  if (!run) return `<p class="dim" style="margin:6px 0">Für dieses Repository ist noch kein Lauf von <code>site.yml</code> bekannt.</p>`;
  if (run.error) return `<p class="dim" style="margin:6px 0">Der letzte Lauf ließ sich nicht lesen: ${websiteEsc(run.error)}</p>`;
  const state = run.status !== "completed" ? "läuft noch" : run.conclusion === "success" ? "✓ grün" : run.conclusion === "failure" ? "✗ rot" : String(run.conclusion || "unbekannt");
  const shown = websiteShownBooks().length;
  return `<p style="margin:6px 0">Letzter Lauf von <code>site.yml</code>: <b>${state}</b> · ${websiteEsc(websiteTime(run.created))} · ${shown === 1 ? "1 Buch" : shown + " Bücher"} mit <code>public.show</code>${run.url ? ` · <a href="${websiteEsc(run.url)}" target="_blank" rel="noopener">Lauf öffnen</a>` : ""}</p>`;
}
/* Fehlerbilder, die die App ohne Log lesen kann: Schlüssel fehlt, Repo fehlt, letzter Lauf rot, nichts zu zeigen. */
function websiteProblemsHtml(){
  const st = WEBSITE_STATE, pub = st.cfg.public && typeof st.cfg.public === "object" ? st.cfg.public : {}, sr = websiteSiteRepoState(pub), out = [];
  if (pub.site !== true) out.push("Die Website ist aus (<code>public.site</code> fehlt): <code>site.yml</code> baut nur eine Vorschau.");
  if (!websiteShownBooks().length) out.push("Kein Buch steht auf <code>public.show: true</code>; die Seite zeigt dann kein Buch.");
  if (sr.kind === "gueltig"){
    const name = websiteKeyArt() === "token" ? "SITE_TOKEN" : "SITE_DEPLOY_KEY", names = (st.secrets && st.secrets.names) || {};
    if (names[name] === false && names[name === "SITE_TOKEN" ? "SITE_DEPLOY_KEY" : "SITE_TOKEN"] !== true) out.push(`Schlüssel fehlt: Secret <code>${name}</code> anlegen, sonst bricht das Schieben ins Seiten-Repo ab.`);
    if (st.siteExists === false) out.push(`Repo fehlt: <code>${websiteEsc(sr.repo)}</code> ist mit diesem Zugang nicht erreichbar (öffentlich und vorhanden?).`);
  }
  if (st.run && st.run.conclusion === "failure") out.push("Der letzte Lauf ist rot; den Grund nennt die Zusammenfassung des Laufs.");
  if (!out.length) return `<p style="margin:6px 0">✓ Kein Fehlerbild: Website an, Bücher gezeigt${sr.kind === "gueltig" ? ", Seiten-Repo und Schlüssel in Ordnung" : ""}.</p>`;
  return `<ul style="margin:6px 0 6px 18px">${out.map(t => `<li>${t}</li>`).join("")}</ul>`;
}
function websiteRepoCard(){
  const st = WEBSITE_STATE, pub = st.cfg.public && typeof st.cfg.public === "object" ? st.cfg.public : {}, sr = websiteSiteRepoState(pub);
  const head = {gueltig:"✓ eingerichtet", fehlt:"○ nicht eingerichtet", fehler:"✗ Angabe fehlerhaft", "ohne-site":"⚠ gilt noch nicht"}[sr.kind] || "○ unbekannt";
  const status = sr.kind === "gueltig"
    ? `<p style="margin:6px 0">✓ Seiten-Repo <code>${websiteEsc(sr.repo)}</code>: Die Bibliothek bleibt privat, veröffentlicht wird nur die Seite.</p>`
    : sr.kind === "fehler" ? `<p style="margin:6px 0"><b>✗ ${websiteEsc(sr.message)}</b></p>`
    : sr.kind === "ohne-site" ? `<p style="margin:6px 0">⚠ ${websiteEsc(sr.message)}</p>`
    : `<p class="dim" style="margin:6px 0">Ohne Angabe liegt die Seite im eigenen Repository; ein privates Repository veröffentlicht dann nichts.</p>`;
  const art = websiteKeyArt();
  return `<section class="card" id="gw-website-repo"><b>Seiten-Repo</b><span class="dim"> · ${head}</span>${status}
    <label style="display:block;margin:6px 0">Seiten-Repo (<code>public.site_repo</code>, Form owner/name) <input id="gw-website-site-repo" value="${websiteEsc(pub.site_repo == null ? "" : pub.site_repo)}" placeholder="owner/name" style="min-width:240px"></label>
    <label style="display:block;margin:6px 0">Schlüsselart <select id="gw-website-keyart" aria-label="Schlüsselart für das Seiten-Repo">
      <option value="deploy-key"${art === "deploy-key" ? " selected" : ""}>Deploy-Key (SITE_DEPLOY_KEY)</option>
      <option value="token"${art === "token" ? " selected" : ""}>Token (SITE_TOKEN)</option></select>
      <span class="dim">Die Wahl merkt sich dieses Gerät; sie ändert keine Datei.</span></label>
    <p style="margin:6px 0">${websiteSecretLine()}</p>
    ${websiteRunHtml()}${websiteProblemsHtml()}
    <p class="dim" style="margin:6px 0">Schreibrecht nur für das Seiten-Repo: Deploy-Key mit „Allow write access“ oder fein abgestufter Token (Contents: read and write). Schlüssel stehen nie in der App und nie im Log. Prüfen: <code>python3 scripts/library.py check</code> und <code>python3 scripts/site_publish.py _site --repo ${websiteEsc(sr.repo || "owner/name")} --dry-run</code>.</p></section>`;
}
function websiteShownBooks(){ return (WEBSITE_STATE.books || []).filter(b => b && b.pub && b.pub.show === true); }
function websiteBooksCard(){
  const rows = (WEBSITE_STATE.books || []).map(b => {
    const pub = b.pub || {}, downloads = Array.isArray(pub.downloads) && pub.downloads.length ? pub.downloads.map(x => websiteEsc(String(x))).join(", ") : "–";
    return `<tr><td>${websiteEsc(b.title || b.branch)}<div class="dim"><code>${websiteEsc(b.branch || "Standard-Branch")}</code></div></td>
      <td>${websiteEsc(websiteShelfText(b))}</td>
      <td>${pub.show === true ? "✓" : "–"}</td><td>${websiteEsc(WEBSITE_CONTENT_LABEL[pub.content] || pub.content || WEBSITE_CONTENT_LABEL.approved)}</td><td>${downloads}</td>
      <td><button class="btn" data-act="website-book-settings" data-branch="${websiteEsc(b.branch || "")}">Bucheinstellungen</button></td></tr>`;
  }).join("");
  const body = rows
    ? `<table class="kv"><tr><th>Buch</th><th>Im Regal</th><th>Angezeigt</th><th>Inhalt</th><th>Downloads</th><th></th></tr>${rows}</table>`
    : `<p class="dim" style="margin:6px 0">Kein Buch gefunden. Lege im Regal ein Buch an; danach steht es hier.</p>`;
  return `<section class="card" id="gw-website-buecher"><b>Bücher auf der Website</b>
    <p class="dim" style="margin:6px 0">Übersicht aus den Buch-Branches (<code>public.show</code>, <code>public.content</code>, <code>public.downloads</code>, <code>public.standalone</code>). „Einzelbuch“ heißt: eigene Kachel im Regal; sonst steht das Buch in der Reihenkachel seiner Reihe. Geändert wird das je Buch in den Bucheinstellungen; dieser Reiter ändert keine Buchdatei.</p>${body}</section>`;
}
function websiteFilesCard(){
  const st = WEBSITE_STATE, files = st.files || {}, pub = st.cfg.public && typeof st.cfg.public === "object" ? st.cfg.public : {};
  const logo = files.logo ? `eigenes Logo <code>site/${websiteEsc(files.logo)}</code>` : "Vorlage <code>templates/site/logo.svg</code> (kein eigenes Logo)";
  const colors = files.theme ? "eigene Farben in <code>site/theme.css</code> (gelten zusätzlich zum Thema)" : "keine eigenen Farben (<code>site/theme.css</code> fehlt)";
  const repo = S && S.owner && S.repo ? `${S.owner}/${S.repo}` : "";
  const title = typeof pub.site_title === "string" && pub.site_title.trim()
    ? `„${websiteEsc(pub.site_title)}“ (<code>public.site_title</code>)`
    : `der Name des Repositorys${repo ? ` <code>${websiteEsc(repo)}</code>` : ""}`;
  return `<section class="card" id="gw-website-dateien"><b>Aussehen und Titel</b>
    <table class="kv"><tr><td>Logo</td><td>${logo}</td></tr><tr><td>Eigene Farben</td><td>${colors}</td></tr>
      <tr><td>Seitentitel</td><td>${title}</td></tr>
      <tr><td>Regal-Sortierung</td><td>fest: Reihe, Band, Titel (wie <code>scripts/build_site.py</code> sortiert)</td></tr></table>
    <p class="dim" style="margin:6px 0">Den Seitentitel änderst du oben im Reiter. Logo und Farbdatei legst du als Datei im Repository ab; dieser Abschnitt zeigt nur, was gilt.</p></section>`;
}
function websiteSaveCard(){
  return `<section class="card"><div class="row" style="gap:8px"><button class="btn pri" data-act="website-save">Website-Angaben speichern</button><button class="btn" data-act="website-reload">Neu laden</button></div>
    <p class="dim" style="margin:6px 0">Gespeichert werden nur die Felder, die sich ändern; Kommentare und Reihenfolge von <code>ghostwriter.yml</code> bleiben. Schlüssel trägst du nie hier ein, nur als GitHub-Secret.</p></section>`;
}
function websiteMsgHtml(){
  const msg = WEBSITE_STATE.msg;
  return `<div id="gw-website-msg" class="${msg && msg.kind === "err" ? "note err" : "dim"}" role="status" style="margin-top:6px">${msg ? websiteEsc(msg.text) : ""}</div>`;
}
function websiteInner(){
  const st = WEBSITE_STATE;
  if (st.error) return `<section class="card"><b>Website</b><p role="status" style="margin:6px 0"><b>Die Website-Angaben ließen sich nicht lesen.</b> ${websiteEsc(st.error)}</p><button class="btn" data-act="website-reload">Neu laden</button></section>`;
  if (!st.loaded) return `<section class="card"><b>Website</b><p class="dim" role="status" style="margin:6px 0">Website-Angaben werden geladen …</p></section>`;
  return websiteStandCard() + websiteRepoCard() + websiteBooksCard() + websiteFilesCard() + websiteSaveCard() + websiteMsgHtml();
}
function websiteTabHtml(){
  const st = WEBSITE_STATE;
  if (!st.loaded && !st.loading) websiteLoad().catch(e => { st.error = websiteErr(e); st.loaded = true; websiteRefresh(); });
  return `<div id="gw-website" data-gw-website="1">${websiteInner()}</div>`;
}
function websiteRefresh(){
  const el = websiteEl();
  if (!el) return false;
  el.innerHTML = websiteInner();
  return true;
}

/* ---------- Ändern ---------- */
function websiteFormValues(){
  const out = {};
  const site = websiteInput("gw-website-site"); if (site) out.site = !!site.checked;
  const repo = websiteInput("gw-website-site-repo"); if (repo) out.site_repo = String(repo.value == null ? "" : repo.value).trim();
  const theme = websiteInput("gw-website-theme"); if (theme) out.theme = String(theme.value || "").trim();
  const search = websiteInput("gw-website-search"); if (search) out.search = !!search.checked;
  const feedback = websiteInput("gw-website-feedback"); if (feedback) out.feedback = String(feedback.value || "").trim();
  const title = websiteInput("gw-website-site-title"); if (title) out.site_title = String(title.value == null ? "" : title.value).trim();
  return out;
}
/* Nur was sich gegenüber der Datei ändert; Vorgabewerte werden nicht ausgeschrieben, ein geleertes Feld
   entfernt den Schlüssel. Vorgaben wie in scripts/build_site.py: alles aus, Thema neutral, Feedback off. */
const WEBSITE_PUBLIC_DEFAULT = {site:false, search:false, theme:"neutral", feedback:"off"};
function websiteChanges(pub, fields){
  pub = pub && typeof pub === "object" ? pub : {};
  const out = [], eff = key => { const v = pub[key]; return v === undefined || v === null ? WEBSITE_PUBLIC_DEFAULT[key] : v; };
  if (fields.site !== undefined && !!fields.site !== !!eff("site")) out.push({key:"site", value: fields.site ? true : undefined});
  if (fields.search !== undefined && !!fields.search !== !!eff("search")) out.push({key:"search", value: fields.search ? true : undefined});
  if (fields.theme !== undefined){
    const want = fields.theme === "" ? "neutral" : fields.theme;
    if (want !== eff("theme")) out.push({key:"theme", value: want === "neutral" ? undefined : want});
  }
  if (fields.feedback !== undefined){
    const want = fields.feedback === "" ? "off" : fields.feedback;
    if (want !== eff("feedback")) out.push({key:"feedback", value: want === "off" ? undefined : want});
  }
  if (fields.site_repo !== undefined){
    const want = fields.site_repo, now = pub.site_repo === undefined || pub.site_repo === null ? "" : pub.site_repo;
    if (want !== now) out.push({key:"site_repo", value: want === "" ? undefined : want});
  }
  /* Seitentitel (#1790): leer heißt „Name des Repositorys“ und bleibt leer, der Schlüssel entfällt dann. */
  if (fields.site_title !== undefined){
    const want = String(fields.site_title == null ? "" : fields.site_title).trim(),
      now = pub.site_title === undefined || pub.site_title === null ? "" : String(pub.site_title);
    if (want !== now) out.push({key:"site_title", value: want === "" ? undefined : want});
  }
  return out;
}
async function websiteSave(){
  const st = WEBSITE_STATE;
  if (!st.loaded) throw {message:"Die Website-Angaben sind noch nicht geladen."};
  const pub = st.cfg.public && typeof st.cfg.public === "object" ? st.cfg.public : {};
  const fields = websiteFormValues(), ch = websiteChanges(pub, fields);
  if (!ch.length){ websiteSay("Keine Änderung – nichts gespeichert."); return {changed:false}; }
  const branch = st.branch || (typeof defaultBranch === "function" ? await defaultBranch() : "");
  const cur = await websiteReadFile("ghostwriter.yml", branch, true);
  if (st.sha && cur && cur.sha && cur.sha !== st.sha && cur.text !== st.text)
    throw {message:"ghostwriter.yml wurde inzwischen an anderer Stelle geändert. Lade den Reiter neu; notiere deine Eingaben vorher."};
  const base = (cur && cur.text) || st.text || "";
  let text = base;
  for (const c of ch) text = websiteSetTop(text, "public", c.key, c.value);
  const cfg1 = websiteYaml().load(text) || {};
  for (const c of ch){
    const got = (cfg1.public || {})[c.key];
    if (!websiteSame(got, c.value)) throw {message:`public.${c.key} ließ sich nicht sicher schreiben. Es wurde nichts gespeichert.`};
  }
  const problems = websiteCheckPublic(cfg1.public || {}, st.schema, ch.map(c => c.key));
  if (problems.length) throw {message:"Nicht gespeichert: " + problems.join("; ")};
  if (text === base){ websiteSay("Keine Änderung – nichts gespeichert."); return {changed:false}; }
  const files = [{path:"ghostwriter.yml", content:text}];
  try { await commitDefault(files, "Website der Bibliothek geändert", "library.site.update"); }
  catch (e) {
    if (e && (e.code === "offline" || e.code === "server_unavailable") && websitePorts().outbox && websitePorts().outbox.add){
      const pending = await websitePorts().outbox.add({repo:S.owner + "/" + S.repo, book:{branch, work_branch:branch}, files,
        message:"Website der Bibliothek geändert", action:"library.site.update",
        seen:{"ghostwriter.yml":(cur && cur.sha) || st.sha || null}, base:{"ghostwriter.yml":base}});
      websiteSay("Ohne Netz vorgemerkt: die Änderung geht hoch, sobald die Verbindung da ist.");
      return {changed:true, queued:true, pending};
    }
    throw e;
  }
  st.cfg = cfg1; st.text = text; st.sha = "";
  await websiteLoad(true);
  websiteSay("Gespeichert. Die Website zeigt die Änderung beim nächsten Bau.");
  return {changed:true};
}
/* Sprung in die Bucheinstellungen von Q480: erst das Buch öffnen, dann dessen Formular. */
async function websiteBookSettings(branch){
  if (!branch) throw {message:"Dieses Buch hat keinen eigenen Branch; öffne es im Regal."};
  const act = websitePorts().actions && websitePorts().actions["project.settings.open"];
  if (typeof act !== "function") throw {message:"Die Bucheinstellungen sind in dieser Fassung nicht geladen (Q480)."};
  if (typeof openBook !== "function") throw {message:"Ein Buch lässt sich in dieser Fassung nicht öffnen."};
  await openBook(branch);
  return act();
}
/* Kachelwahl ohne Neubau der Karte: nur Auswahlfeld und Marken ändern sich, Eingaben bleiben stehen. */
function websitePickTheme(name){
  if (!websiteThemes().some(t => t.name === name)) return false;
  WEBSITE_STATE.pick = name;
  const sel = websiteInput("gw-website-theme"); if (sel) sel.value = name;
  const el = websiteEl();
  if (el && el.querySelectorAll){
    Array.prototype.forEach.call(el.querySelectorAll('[data-act="website-theme"]'), b => {
      const on = b.getAttribute("data-theme") === name;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      const mark = b.querySelector("[data-gw-theme-mark]"); if (mark) mark.textContent = on ? "✓ " : "";
    });
  }
  return true;
}
function websiteBind(){
  if (typeof document === "undefined" || !document.addEventListener) return;
  document.addEventListener("click", ev => {
    const b = ev.target && ev.target.closest ? ev.target.closest('[data-act^="website-"]') : null;
    if (!b) return;
    const act = b.getAttribute("data-act");
    if (act === "website-theme"){ ev.preventDefault(); websitePickTheme(b.getAttribute("data-theme")); return; }
    if (act === "website-save"){ ev.preventDefault(); websiteSave().catch(e => websiteSay(websiteErr(e), "err")); return; }
    if (act === "website-reload"){ ev.preventDefault(); websiteSay("Wird geladen …"); websiteLoad(true).then(() => websiteSay("Neu geladen.")).catch(e => websiteSay(websiteErr(e), "err")); return; }
    if (act === "website-book-settings"){ ev.preventDefault(); websiteBookSettings(b.getAttribute("data-branch")).catch(e => websiteSay(websiteErr(e), "err")); }
  });
  document.addEventListener("change", ev => {
    const el = ev.target && ev.target.closest ? ev.target.closest("#gw-website-keyart, #gw-website-theme") : null;
    if (!el) return;
    if (el.id === "gw-website-keyart"){ websiteSetKeyArt(el.value); websiteRefresh(); }
    else websitePickTheme(String(el.value || ""));
  });
}
websiteBind();
