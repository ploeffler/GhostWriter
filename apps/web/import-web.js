/* ---------- Manuskriptimport in der eigenen Web-App (#951 Gruppe 3, 1.9.4) ----------
   Die App legt das Original im Arbeits-Branch ab und startet die Action „Manuskript importieren“ (`import.yml`).
   Umwandeln, Gliederung vorschlagen, Änderungen anwenden und Kapitel anlegen laufen im Repository; die Vorschau
   bleibt lesbar, bis der Benutzer sie übernimmt. */
const KI_IMPORT_WORKFLOW = "import.yml";
async function kiImportData(){
  const read = async path => { try { return (await getFile(path, S.readRef, true)).text; } catch (e) { return ""; } };
  const yaml = text => { try { return window.jsyaml.load(text || "") || {}; } catch (e) { return {}; } };
  const json = text => { try { return JSON.parse(text || "null"); } catch (e) { return null; } };
  let originals = [];
  try { originals = (await listDir("import/original", S.readRef)).filter(e => !e.dir).map(e => e.name).sort(); } catch (e) {}
  return {source:yaml(await read("import/import.yml")), proposal:json(await read("import/proposal.json")),
    outline:json(await read("import/outline.json")), originals};
}
function kiImportName(value){
  const name = String(value || "").trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return name ? (/\.[A-Za-z0-9]+$/.test(name) ? name : name + ".md") : "";
}
function kiImportStepInputs(step, form){
  const val = name => ((form.querySelector(`[name="${name}"]`) || {}).value || "").trim();
  const checked = name => !!(form.querySelector(`[name="${name}"]`) || {}).checked;
  const inputs = {step, file:"", ops:"[]", writing_approval:"false", by:"", prompt_profile:checked("prompt_profile") ? "true" : "false", confirm_low_budget:checked("confirm_low_budget") ? "true" : "false"};
  if (step === "convert"){
    inputs.file = val("file");
    if (!/^import\/original\/[^/]+$/.test(inputs.file)) return {problem:"Bitte ein Original unter import/original/ wählen."};
  }
  if (step === "edit"){
    inputs.ops = val("ops") || "[]";
    try { const ops = JSON.parse(inputs.ops); if (!Array.isArray(ops)) throw new Error(); } catch (e) { return {problem:"Die Änderungen müssen eine JSON-Liste sein."}; }
  }
  if (step === "apply"){
    inputs.writing_approval = checked("writing_approval") ? "true" : "false";
    inputs.by = inputs.writing_approval ? (S.login || "") : "";
    if (inputs.writing_approval && !inputs.by) return {problem:"Für die Schreibfreigabe fehlt die GitHub-Anmeldung."};
  }
  return {inputs};
}
async function kiImportStep(step, form){
  const {inputs, problem} = kiImportStepInputs(step, form); if (problem) return problem;
  await GW_PORTS.git.dispatch(KI_IMPORT_WORKFLOW, workOf(S.book), inputs);
  KI.msg = step === "convert" ? "Umwandlung gestartet. Danach den Vorschlag prüfen." : step === "outline" ? "Gliederungsvorschlag wird erstellt." : step === "apply" ? "Kapitel werden angelegt." : "Änderungen werden angewendet.";
  return "";
}
async function kiImportSave(form){
  const name = kiImportName((form.querySelector('[name="name"]') || {}).value);
  const text = (form.querySelector('[name="text"]') || {}).value || "";
  if (!name) return "Bitte einen Dateinamen angeben (z. B. roman.md).";
  if (!text.trim()) return "Bitte den Manuskripttext einfügen.";
  await commit([{path:`import/original/${name}`, content:text}], `Manuskriptoriginal ${name} abgelegt`, {action:"import.edit"});
  KI.msg = `Original ${name} abgelegt. Jetzt „Umwandeln“ starten.`;
  return "";
}
async function kiImportPanel(){
  const d = await kiImportData(), prop = d.proposal || {}, chapters = prop.chapters || [];
  const source = d.source || {}, originals = d.originals || [];
  const count = chapters.reduce((n, c) => n + 1 + ((c.sections || []).length), 0);
  const fileOpts = originals.map(n => `<option value="import/original/${esc(n)}"></option>`).join("");
  const status = `<p class="dim" style="margin:6px 0">${source.datei ? `Original: <code>${esc(source.datei)}</code>` : "Noch kein Original abgelegt."}${chapters.length ? ` · Vorschlag: ${chapters.length} Kapitel, ${count} Teile` : ""}${d.outline ? " · Gliederungsvorschlag vorhanden" : ""}</p>`;
  const original = `<section class="card"><b>1. Original ablegen</b><p class="dim" style="margin:6px 0">Der Text bleibt unverändert unter <code>import/original/</code>. DOCX, ODT, EPUB, HTML, Markdown und Text wandelt die Action um; für PDF braucht sie <code>pdftotext</code>.</p>
    <form data-ki-import="save"><div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0"><input class="in" name="name" placeholder="roman.md" style="max-width:220px"><button class="btn" data-ki-import-save>Text als Original ablegen</button></div>
    <textarea class="in" name="text" rows="6" placeholder="Manuskripttext hier einfügen (Markdown oder reiner Text)" style="width:100%;max-width:760px"></textarea></form>
    ${originals.length ? `<p class="dim" style="font-size:var(--font-12);margin-top:8px">Vorhanden: ${originals.map(n => `<code>${esc(n)}</code>`).join(", ")}</p>` : ""}</section>`;
  const convert = `<section class="card"><b>2. Umwandeln und Gliederung prüfen</b><p class="dim" style="margin:6px 0">„Umwandeln“ liest das Original und legt einen Vorschlag unter <code>import/proposal.json</code> ab. Hat der Text keine Gliederung, schlägt die Action mit KI eine vor.</p>
    <form data-ki-import="convert"><div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0"><input class="in" name="file" list="ki-import-files" placeholder="import/original/roman.md" style="max-width:360px"><datalist id="ki-import-files">${fileOpts}</datalist><button class="btn pri" data-ki-import-step="convert">Umwandeln</button><button class="btn" data-ki-import-step="outline">Gliederung vorschlagen</button></div></form>
    ${chapters.length ? `<details style="margin-top:8px"><summary><b>Vorschlag ansehen</b> <span class="dim">· ${chapters.length} Kapitel</span></summary><pre style="white-space:pre-wrap;font-size:var(--font-12);max-height:360px;overflow:auto">${esc(JSON.stringify(prop, null, 2).slice(0, 12000))}</pre></details>` : ""}
    ${d.outline ? `<details style="margin-top:8px"><summary><b>Gliederungsvorschlag ansehen</b></summary><pre style="white-space:pre-wrap;font-size:var(--font-12);max-height:360px;overflow:auto">${esc(JSON.stringify(d.outline, null, 2).slice(0, 12000))}</pre></details><button class="btn" data-ki-import-outline-apply style="margin-top:6px">Gliederungsvorschlag übernehmen</button>` : ""}</section>`;
  const edit = `<section class="card"><b>3. Vorschlag ändern</b><p class="dim" style="margin:6px 0">Änderungen als JSON-Liste, z. B. <code>[{"op":"rename_chapter","chapter":1,"title":"Ankunft"}]</code>. Erlaubt sind <code>rename_chapter</code>, <code>rename_section</code>, <code>split_scenes</code>, <code>merge_sections</code>, <code>merge_chapters</code>, <code>split_chapter</code>, <code>to_matter</code>, <code>to_chapter</code>, <code>outline</code>, <code>discard_outline</code>.</p>
    <form data-ki-import="edit"><textarea class="in" name="ops" rows="3" style="width:100%;max-width:760px" placeholder='[{"op":"rename_chapter","chapter":1,"title":"Ankunft"}]'>[]</textarea><button class="btn" data-ki-import-step="edit" style="margin-top:6px">Änderungen anwenden</button></form></section>`;
  const apply = `<section class="card"><b>4. Kapitel anlegen</b><p class="dim" style="margin:6px 0">Legt Kapitel und Abschnitte im Status „Überarbeitung“ an. Die Schreibfreigabe ist ein eigener, ausdrücklicher Schritt.</p>
    <form data-ki-import="apply"><label style="display:block;font-size:var(--font-13)"><input type="checkbox" name="writing_approval"> Schreibfreigabe für alle importierten Abschnitte erteilen (als <b>${esc(S.login || "angemeldetes Konto")}</b>)</label><button class="btn pri" data-ki-import-step="apply" style="margin-top:8px">Kapitel anlegen</button></form></section>`;
  return `<section class="card"><b>Manuskript importieren</b>${status}</section>${original}${convert}${edit}${apply}`;
}
async function kiImportOutlineApply(){
  const d = await kiImportData(), outline = d.outline;
  if (!outline || !Array.isArray(outline.chapters)) return "Kein Gliederungsvorschlag vorhanden.";
  await GW_PORTS.git.dispatch(KI_IMPORT_WORKFLOW, workOf(S.book), {step:"edit", ops:JSON.stringify([{op:"outline", chapters:outline.chapters}]), writing_approval:"false", by:"", prompt_profile:"false", confirm_low_budget:"false"});
  KI.msg = "Gliederungsvorschlag übernommen. Jetzt prüfen und Kapitel anlegen.";
  return "";
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {
  "import.outline.open": () => { KI.tab = "import"; KI.msg = ""; return kiView(); },
  "import.outline.start": d => { KI.tab = "import"; KI.msg = ""; return kiView(); },
  "import.edit": () => { KI.tab = "import"; KI.msg = ""; return kiView(); },
  "import.apply": () => { KI.tab = "import"; KI.msg = ""; return kiView(); },
  "import.outline.apply": () => { KI.tab = "import"; KI.msg = ""; return kiView(); }
});
document.addEventListener("click", async ev => {
  const save = ev.target.closest && ev.target.closest("[data-ki-import-save]");
  const step = ev.target.closest && ev.target.closest("[data-ki-import-step]");
  const outline = ev.target.closest && ev.target.closest("[data-ki-import-outline-apply]");
  if (!save && !step && !outline) return;
  ev.preventDefault();
  const form = (save || step || outline).closest("form") || document;
  try {
    let problem = "";
    if (save) problem = await kiImportSave(form);
    else if (step) problem = await kiImportStep(step.dataset.kiImportStep, form);
    else problem = await kiImportOutlineApply();
    if (problem){ S.msg = {kind:"warn", html:esc(problem)}; }
    await kiView();
  } catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; await kiView(); }
});
