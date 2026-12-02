/* ---------- Messseite für kleine Modelle (#878, Q52) ----------
   Für das geladene Modell: Ladezeit, Startbedarf, Zeit bis zum ersten Token, Token pro Sekunde und ein fester Satz kurzer Bedienbefehle (probelauf-aufgaben.json).
   Ausgewertet wird, ob das Modell einen gültigen Werkzeugaufruf erzeugt, das richtige Werkzeug wählt und die richtigen Parameter nennt. Das Ergebnis steht als Text zum Kopieren
   da (für den Kommentar in #525/#878); nichts wird hochgeladen, die Aufgaben enthalten keinen Buchtext. Die Ansicht liegt in der App (Knopf „Messseite“ im Bereich Diagnose
   unter „Modell im Browser“), weil sie das geladene Modell der Seite braucht. */
const PLB = {set:null, running:false, stop:false, res:null, text:""};
async function plbLoad(){ if (!PLB.set){ PLB.set = await fetch("probelauf-aufgaben.json").then(r => r.json()).catch(() => ({tasks:[], tools:[], system:{}})); } return PLB.set; }
/* Werkzeugliste im Format der Chat-Vorlagen (JSON-Schema); die Vorlage des Modells macht daraus ihren eigenen Text. */
function plbTools(set){
  return (set.tools || []).map(t => ({type:"function", function:{name:t.name, description:t.description.de, parameters:{type:"object", properties:t.parameters, required:Object.keys(t.parameters)}}}));
}
function plbMessages(set, task){ return [{role:"system", content:(set.system || {}).de || ""}, {role:"user", content:task.prompt}]; }
const plbNorm = v => String(v == null ? "" : v).trim().replace(/^["„“«»'‚‘]+|["“”«»'‘’]+$/g, "").trim().replace(/(\d),(\d)/g, "$1.$2").toLowerCase();
/* Eine Antwort gegen die Erwartung: gültig = mindestens ein lesbarer Werkzeugaufruf, Werkzeug = der erste Aufruf nennt das erwartete, Parameter = alle erwarteten Werte stimmen („*“: beliebiger nicht leerer Text). */
function plbEvaluate(task, output, fmt){
  const calls = mdlParseTools(output, fmt), valid = calls.length > 0, c = valid ? calls[0] : null;
  const toolOk = !!c && c.name === task.expect.tool;
  const args = (c && c.args) || {};
  const paramsOk = toolOk && Object.entries(task.expect.args || {}).every(([k, v]) => v === "*" ? plbNorm(args[k]) !== "" : plbNorm(args[k]) === plbNorm(v));
  return {id:task.id, lang:task.lang, valid, toolOk, paramsOk, called:c ? c.name : ""};
}
const plbMedian = a => { const s = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const plbNum = (v, d) => v == null ? "–" : v.toFixed(d == null ? 1 : d).replace(".", ",");
/* Ergebnistext zum Kopieren: Gerätewerte, Modellzustand, Zählung und je Aufgabe eine Zeile. Kein Buchinhalt. */
function plbSummary(r){
  const n = r.results.length, cnt = k => r.results.filter(x => x.ev[k]).length, by = lang => r.results.filter(x => x.ev.lang === lang);
  const ok = rs => rs.filter(x => x.ev.paramsOk).length + " von " + rs.length;
  const d = r.device || {}, st = r.start || {};
  const lines = ["GhostWriter Messseite (Probelauf)", "App-Version: " + r.app, "Modell: " + r.model.id + " (" + r.model.repo + ", " + r.model.dtype + ", Stufe " + r.model.tier + ")",
    "Gerät: " + (d.mobile ? "Handy" : "Rechner") + ", deviceMemory " + (d.memoryGB == null ? "unbekannt" : d.memoryGB) + " GB, Kerne " + (d.cores == null ? "unbekannt" : d.cores) + ", WebGPU " + (d.webgpu ? "ja" : "nein") + ", shader-f16 " + (d.shaderF16 ? "ja" : "nein"),
    "Browser: " + (r.browser || "–"),
    "Ladezeit: " + plbNum(r.loadSec) + " s", "Startbedarf laut Prüfung: " + (st.required != null ? mdlGB(st.required) : "–") + ", verfügbar höchstens " + (st.available != null ? mdlGB(st.available) : "unbekannt"),
    "Zeit bis zum ersten Token (Median): " + plbNum(plbMedian(r.results.map(x => x.gen && x.gen.ttftSec)), 2) + " s", "Token pro Sekunde (Median): " + plbNum(plbMedian(r.results.map(x => x.gen && x.gen.tps))),
    "", "Aufgaben: " + n, "Gültiger Werkzeugaufruf: " + cnt("valid") + " von " + n, "Richtiges Werkzeug: " + cnt("toolOk") + " von " + n, "Richtige Parameter: " + cnt("paramsOk") + " von " + n,
    "Deutsch: " + ok(by("de")) + " ganz richtig; Englisch: " + ok(by("en")) + " ganz richtig", ""];
  const first = r.results.find(x => x.error);   // volle erste Fehlermeldung samt Aufrufliste (#937), nicht gekürzt
  for (const x of r.results) lines.push(x.ev.id + ": " + (x.ev.paramsOk ? "richtig" : x.ev.toolOk ? "Werkzeug richtig, Parameter falsch" : x.ev.valid ? "falsches Werkzeug (" + x.ev.called + ")" : "kein gültiger Aufruf") + (x.error ? " – Fehler: " + (x === first || x.error !== first.error ? x.error : "wie bei " + first.ev.id) : ""));
  if (first) lines.push("", "Erste Fehlermeldung (" + first.ev.id + ", vollständig):", first.errorFull || first.error);
  return lines.join("\n");
}
async function plbRun(m, onStep){
  const set = await plbLoad(), tools = plbTools(set), dev = await setDevice(), results = [];
  PLB.stop = false; PLB.running = true;
  try {
    for (let i = 0; i < set.tasks.length; i++){
      if (PLB.stop) break;
      const task = set.tasks[i], row = {ev:null, gen:null, error:""};
      try { const out = await mdlGenerate(plbMessages(set, task), null, 160, {tools, keepSpecial:true}); row.gen = MDL.lastGen; row.ev = plbEvaluate(task, out, m.toolFormat); row.out = out.slice(0, 200); }
      catch (e) { row.error = String(e && e.message || e); row.errorFull = mdlErrText(e); row.ev = {id:task.id, lang:task.lang, valid:false, toolOk:false, paramsOk:false, called:""}; }
      results.push(row); if (onStep) onStep(i + 1, set.tasks.length);
    }
  } finally { PLB.running = false; }
  return {app:(typeof APP_VERSION !== "undefined" ? APP_VERSION : "?") + (typeof APP_BUILD !== "undefined" ? " (Bau " + APP_BUILD + ")" : ""), model:m, device:dev, browser:typeof errBrowser === "function" ? errBrowser() : "–",
    loadSec:(MDL.timing[m.id] || {}).loadSec, start:mdlStartCheck(m, dev), results, stopped:PLB.stop};
}
function plbOpenButton(){ return `<div style="margin-top:8px"><button class="btn" data-mdl="probelauf">Messseite öffnen</button> <span class="dim">Misst das geladene Modell mit festen Bedienbefehlen; Ergebnis nur zum Kopieren.</span></div>`; }
async function probelaufView(){
  S.view = "probelauf"; crumbs();
  const set = await plbLoad(), m = MDL.loaded && MDL.pipe ? MDL.pipe.m : null;
  const body = !m ? `<div class="note warn">Kein Modell geladen. Lade zuerst unter „Modell im Browser“ ein Modell (für Probemodelle den Schalter „Probemodelle zeigen“ einschalten).</div>`
    : `<p>Geladenes Modell: <b>${esc(m.name.de)}</b> (${esc(m.dtype)}). Die Messung arbeitet ${set.tasks.length} kurze Befehle nacheinander ab (${set.tasks.filter(t => t.lang === "de").length} deutsch, ${set.tasks.filter(t => t.lang === "en").length} englisch) und misst dabei Zeit bis zum ersten Token und Token pro Sekunde. Sie dauert je nach Gerät einige Minuten; App offen und Bildschirm an lassen.</p>
    <div class="row" style="gap:8px"><button class="btn pri" data-plb="run" ${PLB.running ? "disabled" : ""}>Messung starten</button> ${PLB.running ? '<button class="btn" data-plb="stop">Anhalten</button>' : ""}</div><div class="dim" id="plbstep"></div>
    ${PLB.text ? `<section class="card"><b>Ergebnis</b><pre id="plbtext" style="white-space:pre-wrap">${esc(PLB.text)}</pre><button class="btn" data-plb="copy">Ergebnis kopieren</button> <span class="dim">Nichts wird hochgeladen. Füge den Text als Kommentar in #525 oder #878 ein.</span></section>` : ""}`;
  $("app").innerHTML = `<div class="one"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:20px">Messseite</b><button class="btn" data-plb="back">Zurück</button></div>${msgBox()}${body}<p class="dim">Das Modell läuft auf diesem Gerät; die Befehle sind fest vorgegeben und enthalten keinen Buchtext.</p></div>`;
  window.scrollTo(0, 0);
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {probelauf:probelaufView});
document.addEventListener("click", async ev => {
  const b = ev.target.closest && ev.target.closest("[data-plb]"); if (!b) return; ev.preventDefault();
  const k = b.dataset.plb;
  if (k === "back") return modelView();
  if (k === "stop"){ PLB.stop = true; try { MDL.abort && MDL.abort.interrupt(); } catch (e) {} return; }
  if (k === "copy"){ try { await navigator.clipboard.writeText(PLB.text); b.textContent = "Kopiert"; } catch (e) { b.textContent = "Nicht möglich"; } return; }
  if (k === "run" && !PLB.running && MDL.pipe){
    const m = MDL.pipe.m; PLB.text = ""; PLB.running = true; MDL.busy = true; await probelaufView();
    try { const r = await plbRun(m, (i, n) => { const el = $("plbstep"); if (el) el.textContent = "Aufgabe " + i + " von " + n + " …"; }); PLB.text = plbSummary(r) + (r.stopped ? "\n(Messung vorzeitig angehalten)" : ""); }
    catch (e) { MDL.msg = {kind:"err", html:esc("Die Messung ist fehlgeschlagen: " + (e && e.message || e))}; S.msg = {kind:"err", html:MDL.msg.html}; }
    MDL.busy = false; return probelaufView();
  }
});
