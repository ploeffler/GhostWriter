/* ---------- Material einbringen (#1873 A, material.add) ----------
   Wie `python3 scripts/material.py . add` (START.md, „Material einbringen“): der Upload wird unverändert unter
   quellen/<datum>-<kurzname>/original.<endung> abgelegt, dazu material.yml mit Art, Name, Datum, Original, Minderjährigen,
   Beschreibung, offenen Fragen, Aufbereitung und Personen (schemas/material.schema.json). Ein vorhandener Ordner wird nie
   überschrieben. Aufbereiten (OpenCV), Nummerieren und Colorieren brauchen den Rechner bzw. einen Dienst und bleiben im Chat;
   Fotos mit Minderjährigen und Dokumente gehen nie an externe Dienste (Programmgrenze `material.external_allowed`). */
const MAT_ARTS = {foto:"Foto", "foto-vom-foto":"Foto von einem Foto", dokument:"Dokument", rueckgabe:"Rückgabe"};
const MAT_MAX_BYTES = 50000000;   // GitHub nimmt Blobs bis 100 MB; größere Uploads im Browser nicht anbieten
const MAT_EXT = /\.(png|jpe?g|tiff?|heic|webp|pdf|docx|odt|txt|md)$/i;

/* Kurzname wie slug() in scripts/material.py: Umlaute ausschreiben, dann nur a–z, 0–9 und „-“ */
function matSlug(text){
  const t = String(text == null ? "" : text).replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss");
  return t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
/* Datum als JJJJ-MM-TT (leer = heute); ein unmögliches Datum wird abgelehnt, nicht umgedeutet */
function matDatum(text){
  const t = String(text == null ? "" : text).trim() || new Date().toISOString().slice(0, 10);
  const d = new Date(t + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t) throw {message:"Datum als JJJJ-MM-TT angeben."};
  return t;
}
function matFolder(datum, name){ return `quellen/${datum}-${matSlug(name)}`; }
/* material.yml wie add() in scripts/material.py; die Reihenfolge der Felder bleibt dort dieselbe */
function matMeta(o){
  return {art:o.art, name:o.name, datum:o.datum, original:o.original, minderjaehrige:!!o.minors,
    beschreibung:"", offen:[], bearbeitung:[], personen:[]};
}
function matFileProblem(file){
  if (!file) return "Bitte eine Datei wählen (Foto oder Dokument).";
  if (!MAT_EXT.test(String(file.name || ""))) return "Nur PNG, JPEG, TIFF, HEIC, WebP, PDF, DOCX, ODT, TXT oder MD.";
  if (Number(file.size) > MAT_MAX_BYTES) return "Die Datei ist größer als 50 MB.";
  if (typeof file.arrayBuffer !== "function") return "Die Datei ließ sich nicht lesen.";
  return "";
}
const matArtProblem = art => MAT_ARTS[art] ? "" : "Art: " + Object.entries(MAT_ARTS).map(([k, v]) => `${k} (${v})`).join(", ");
const matOriginal = name => "original" + (String(name || "").match(/\.[A-Za-z0-9]+$/) || [""])[0].toLowerCase();

async function materialList(){
  const dirs = await listDir("quellen", S.readRef).catch(() => []), out = [];
  for (const e of (dirs || []).filter(x => x.type === "dir" || (x.type == null && !String(x.name).includes(".")))){
    try { out.push(Object.assign({folder:e.name}, window.jsyaml.load((await getFile(`quellen/${e.name}/material.yml`, S.readRef, true)).text) || {})); } catch (err) {}
  }
  return out.sort((a, b) => String(a.folder).localeCompare(String(b.folder)));
}

/* Material ablegen: Original unverändert und material.yml in einem Commit auf den Arbeits-Branch */
async function matAdd(d){
  busy("Material wird abgelegt …");
  try {
    const file = d && d.file, problem = matFileProblem(file); if (problem) throw {message:problem};
    const artProblem = matArtProblem(d && d.art); if (artProblem) throw {message:artProblem};
    const name = String((d && d.name) || "").trim(); if (!name) throw {message:"Bitte einen Kurznamen angeben."};
    const datum = matDatum(d.datum), folder = matFolder(datum, name);
    if (!matSlug(name)) throw {message:"Der Kurzname braucht Buchstaben oder Zahlen."};
    const work = await prepareWork();
    if (await getFile(`${folder}/material.yml`, work, true).then(() => true, () => false)) throw {message:`${folder} gibt es schon; anderen Kurznamen wählen.`};
    const original = matOriginal(file.name), bytes = new Uint8Array(await file.arrayBuffer());
    const files = [{path:`${folder}/${original}`, b64:imgB64(bytes)},
      {path:`${folder}/material.yml`, content:window.jsyaml.dump(matMeta({art:d.art, name, datum, original, minors:d.minors}), {lineWidth:-1, noRefs:true})}];
    const r = await commit(files, `Material „${name}“ abgelegt`, {action:"material.add"});
    S.msg = savedMsg(`Material „${name}“ in ${folder} abgelegt (Original unverändert). Beschreiben, Aufbereiten und Nummerieren gehen im Chat weiter.`, r);
  } catch (e) { S.msg = failMsg(e); }
  return materialView();
}

async function materialView(){
  if (!S.book){ S.msg = {kind:"info", html:esc("Material gehört zu einem Buch. Öffne zuerst ein Buch.")}; return show("library"); }
  crumbs(); busy("Material wird geladen …");
  let items = [], note = "";
  try { items = await materialList(); } catch (e) { note = `<p class="dim">Die Liste ließ sich nicht lesen: ${esc(errText(e))}</p>`; }
  const rows = items.length ? items.map(m => `<tr><td><code>${esc(m.folder)}</code></td><td>${esc(MAT_ARTS[m.art] || m.art || "")}</td><td>${esc(m.name || "")}</td>
      <td>${m.minderjaehrige ? "ja" : "nein"}</td><td>${m.bearbeitet ? "ja" : "nein"}</td><td>${(m.offen || []).length}</td></tr>`).join("")
    : `<tr><td colspan="6" class="dim">Noch kein Material abgelegt.</td></tr>`;
  const arts = Object.entries(MAT_ARTS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
  S.view = "material";
  $("app").innerHTML = `<div class="one">${msgBox()}
    <section class="card"><b>Material</b>
      <p class="dim">Fotos, Dokumente und Rückgaben liegen im Buch unter <code>quellen/</code>. Das Original bleibt immer unverändert.</p>
      ${note}<table class="kv"><thead><tr><th>Ordner</th><th>Art</th><th>Name</th><th>Minderjährige</th><th>Aufbereitet</th><th>Offene Fragen</th></tr></thead><tbody>${rows}</tbody></table></section>
    <section class="card" style="margin-top:12px"><b>Material einbringen</b>
      <p class="dim">Der Upload wird als Original abgelegt. Aufbereiten, Nummerieren und Abschreiben macht der Chat; Fotos mit Kindern oder Jugendlichen
      und Dokumente gehen nie an einen externen Dienst. Im Zweifel „Minderjährige zu sehen“ ankreuzen.</p>
      <form data-mat-add style="display:flex;flex-direction:column;gap:6px;max-width:760px">
        <input type="file" name="datei" accept=".png,.jpg,.jpeg,.tif,.tiff,.heic,.webp,.pdf,.docx,.odt,.txt,.md" required>
        <div class="row" style="gap:8px;flex-wrap:wrap"><select class="in" name="art" style="max-width:220px">${arts}</select>
          <input class="in" name="name" placeholder="Kurzname (Pflicht)" style="max-width:240px" required>
          <input class="in" name="datum" placeholder="Datum JJJJ-MM-TT (leer = heute)" style="max-width:240px"></div>
        <label class="dim"><input type="checkbox" name="minors"> Kinder oder Jugendliche zu sehen</label>
        <div><button type="button" class="btn pri" data-mat-save>Material ablegen</button></div>
      </form></section></div>`;
  window.scrollTo(0, 0);
}

GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {material:materialView});
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "material.add": () => { S.msg = null; return materialView(); }
});
if (typeof document !== "undefined" && document.addEventListener){
  document.addEventListener("click", async ev => {
    const save = ev.target.closest && ev.target.closest("[data-mat-save]");
    if (!save) return;
    ev.preventDefault();
    const form = save.closest("form") || document, val = n => ((form.querySelector(`[name="${n}"]`) || {}).value || "").trim();
    const pick = form.querySelector('[name="datei"]'), file = pick && pick.files && pick.files[0];
    await matAdd({file, art:val("art"), name:val("name"), datum:val("datum"), minors:!!(form.querySelector('[name="minors"]') || {}).checked});
  });
}
