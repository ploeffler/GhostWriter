/* ---------- PDF-Stil wählen (Q148) ----------
   Der Stil liegt im Buch in plugins/pdf-gestaltung/style.yml; Chat (`python3 scripts/pdf_styles.py <buch> --style …`)
   und diese Ansicht schreiben dieselbe Datei, damit es nur eine Quelle gibt. Gezeigt werden die Stile des
   eingeschalteten Plugins (Katalog plugin.yml) mit Version und Quellcommit aus dem Plugin-Zustand, die aktuelle
   Wahl und ihre Herkunft. „Erben“ entfernt nur den Pin; eigene Werte in der Datei bleiben stehen.
   Geschrieben wird ausschließlich diese Buchdatei über den üblichen Änderungsweg (PR), nie ghostwriter.yml. */
const PDS_PLUGIN = "pdf-gestaltung", PDS_FILE = "plugins/pdf-gestaltung/style.yml", PDS_STATE = ".ghostwriter/plugins.yml";
const PDS_SOURCE_DE = {"typesetting.styles": "ausdrücklich in ghostwriter.yml", book: "im Buch gewählt", inherited: "geerbt (Bibliothek oder Serie)"};
/* Katalog und Pin aus Plugin-Beschreibung und Plugin-Zustand; fehlt etwas, ist das ein klarer Fehler, kein leerer Katalog. */
function pdsCatalog(pluginText, stateText){
  const plugin = window.jsyaml.load(pluginText || "") || {}, styles = Object.keys(plugin.pdf_styles || {}).sort();
  if (!styles.length) throw {message:"Das Plugin pdf-gestaltung ist nicht eingeschaltet oder bietet keine Stile an. Schalte es im Chat ein (Plugins aktualisieren) und öffne die Ansicht neu."};
  const state = window.jsyaml.load(stateText || "") || {}, inst = ((state.plugins || {})[PDS_PLUGIN]) || {}, commit = String(inst.commit || "");
  if (!/^[0-9a-f]{40}$/.test(commit)) throw {message:"Der Quellcommit des Plugins fehlt im Plugin-Zustand. Aktualisiere zuerst die Plugins im Chat."};
  return {styles, version:String(plugin.version || ""), commit};
}
/* Neue Stildatei: Pin setzen oder entfernen; values/formats des Buchs bleiben erhalten. */
function pdsStyleText(currentText, name, pin){
  const data = Object.assign({}, window.jsyaml.load(currentText || "") || {});
  if (name) data.style = {plugin:PDS_PLUGIN, style:name, version:pin.version, commit:pin.commit};
  else delete data.style;
  return Object.keys(data).length ? window.jsyaml.dump(data, {lineWidth:-1, noRefs:true}) : "{}\n";
}
function pdsOrigin(selection){
  if (selection.source === "typesetting.styles") return "ausdrücklich in ghostwriter.yml gesetzt";
  if (selection.source === "book") return "im Buch gewählt";
  return "geerbt von Bibliothek oder Serie";
}
async function pdsRead(path){
  try { const f = await getFile(path, S.readRef, true); return {text:f.text, sha:f.sha || ""}; } catch (e) { if (e && (e.status === 404 || e.code === 404)) return null; throw e; }
}
async function pdsData(){
  const cfgFile = await pdsRead("ghostwriter.yml");
  if (!cfgFile) throw {message:"ghostwriter.yml des Buchs ist nicht lesbar."};
  const cfg = window.jsyaml.load(cfgFile.text) || {}, pin = ((cfg.typesetting || {}).styles) || null;
  const book = await pdsRead(PDS_FILE), bookData = window.jsyaml.load((book && book.text) || "") || {};
  const plugin = await pdsRead(`.ghostwriter/plugins/${PDS_PLUGIN}/plugin.yml`), state = await pdsRead(PDS_STATE);
  const cat = pdsCatalog(plugin && plugin.text, state && state.text);
  const source = pin ? "typesetting.styles" : (bookData.style ? "book" : "inherited"), chosen = pin ? pin.style : (bookData.style ? bookData.style.style : "");
  return {cat, chosen, source, book, bookData, pin};
}
async function pdsWrite(name){
  const d = await pdsData(), text = pdsStyleText(d.book && d.book.text, name, d.cat);
  if (text === (d.book ? d.book.text : null) || (text === "{}\n" && !d.book && !name)) { S.msg = {kind:"info", html:esc("Keine Änderung – der Stil ist bereits so gewählt.")}; return show("pdfstil"); }
  busy("Wird gespeichert …");
  try {
    const r = await commit(changed({[PDS_FILE]:text}, {[PDS_FILE]:d.book ? d.book.text : null}), name ? `PDF-Stil ${name} gewählt` : "PDF-Stil-Wahl aufgehoben", {action:"project.style.update"});
    S.msg = savedMsg(name ? `Stil ${esc(name)} gewählt. Der nächste Probedruck nutzt ihn.` : "Wahl aufgehoben; das Buch erbt wieder von Bibliothek und Serie.", r);
  } catch (e) { S.msg = failMsg(e); }
  return show("pdfstil");
}
async function styleCard(){
  let d;
  try { d = await pdsData(); } catch (e) { return ""; }
  const label = d.chosen ? `${esc(d.chosen)} (${esc(pdsOrigin({source:d.source}))})` : "kein Stil (geerbt oder Standard)";
  return `<section class="card"><b>PDF-Stil</b><p class="dim">Aktuell: ${label} · Plugin ${esc(d.cat.version)}</p><button class="btn" data-pds="open">PDF-Stil wählen</button></section>`;
}
async function pdfstilView(){
  S.view = "pdfstil"; crumbs();
  let d, err = "";
  try { d = await pdsData(); } catch (e) { err = errText(e); }
  const body = err ? `<div class="note warn">${esc(err)}</div>` : `<p>Aktuell: <b>${d.chosen ? esc(d.chosen) : "kein Stil"}</b> – ${esc(pdsOrigin({source:d.source}))}. Plugin pdf-gestaltung ${esc(d.cat.version)}.</p>
    <section class="card"><b>Stil wählen</b><p class="dim">Der Stil gilt für dieses Buch. Bibliothek und Serie können eine Vorgabe führen; eigene Werte in <code>${PDS_FILE}</code> bleiben beim Wechsel erhalten.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap">${d.cat.styles.map(n => `<button class="btn ${n === d.chosen ? "pri" : ""}" data-pds="pick" data-name="${esc(n)}">${esc(n)}</button>`).join(" ")}<button class="btn" data-pds="inherit">Wieder erben</button></div></section>
    <p class="dim">Der Probedruck zeigt den Stil sofort: <code>python3 scripts/build_edition.py &lt;buch&gt; --formats pdf,pdf_print --proof</code>.</p>`;
  $("app").innerHTML = `<div class="one"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:var(--font-20)">PDF-Stil</b><button class="btn" data-pds="back">Zurück</button></div>${msgBox()}${body}</div>`;
  window.scrollTo(0, 0);
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {pdfstil:pdfstilView});
GW_PORTS.styleCard = styleCard;
document.addEventListener("click", async ev => {
  const b = ev.target.closest && ev.target.closest("[data-pds]"); if (!b) return; ev.preventDefault();
  const k = b.dataset.pds;
  if (k === "open") return show("pdfstil");
  if (k === "back") return back();
  if (k === "pick") return pdsWrite(b.dataset.name);
  if (k === "inherit") return pdsWrite("");
});
