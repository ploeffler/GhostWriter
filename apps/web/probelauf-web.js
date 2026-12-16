/* ---------- Messseite für kleine Modelle (#878, #1368, Q52/Q321) ----------
    Für das geladene Modell: Ladezeit, Startbedarf, Zeit bis zum ersten sichtbaren Textstück, Ende-zu-Ende-Zeit, Tokenzahl mit Zählweise und Token pro Sekunde
    sowie ein fester Satz kurzer Bedienbefehle (probelauf-aufgaben.json). Ausgewertet wird, ob das Modell einen gültigen Werkzeugaufruf erzeugt, das richtige
    Werkzeug wählt und die richtigen Parameter nennt. Je Aufgabe stehen die Roh-Antwort und der Messzustand da; ungültige Messungen heißen „nicht messbar“.
    Das Ergebnis steht als Text zum Kopieren da (für den Kommentar in #525/#878); nichts wird hochgeladen, die Aufgaben enthalten keinen Buchtext. Die Ansicht
    liegt in der App (Knopf „Messseite“ im Bereich Diagnose unter „Modell im Browser“), weil sie das geladene Modell der Seite braucht. */
const PLB = {set:null, running:false, stop:false, res:null, text:"", raw:null, gen:0, max:160};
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
const plbSec = v => v == null ? "–" : plbNum(v, 2) + " s";
/* Messwerte einer Aufgabe (#1368): Zählweise steht bei der Tokenzahl, die Rate nur bei gültiger Basis. Kaltlauf, Warmlauf und Schema-Gegenprobe bleiben getrennt. */
function plbGenLine(g){
  if (!g) return "Messwerte: nicht erfasst";
  return "erstes sichtbares Textstück " + plbSec(g.ttftSec) + ", Ende-zu-Ende " + plbSec(g.totalSec) + ", Token " + (g.tokens == null ? "unbekannt" : g.tokens + " (" + g.tokensFrom + ")") +
    ", Rate " + (g.tps == null ? "nicht messbar (" + (g.tpsWhy || "keine gültige Zeit- und Zählbasis") + ")" : plbNum(g.tps) + " Token/s aus " + g.events + " Token-Ereignissen");
}
/* Roh-Antwort als Text mit Kennzeichnung (#1368): leer, abgebrochen, abgeschnitten, Ausnahme. Nur die festen Prüfaufgaben, kein Buchinhalt. */
function plbRawText(row, max){
  const s = row.out == null ? "" : String(row.out);
  if (row.error) return "(Ausnahme) " + row.error;
  const mark = [];
  if (!s.trim()) mark.push("leer");
  if (row.aborted) mark.push("abgebrochen");
  else if (row.gen && row.gen.tokens != null && max && row.gen.tokens >= max) mark.push("möglicherweise abgeschnitten (Grenze " + max + " Token)");
  return s + (mark.length ? (s.trim() ? "\n" : "") + "(" + mark.join("; ") + ")" : "");
}
const plbErgebnis = x => x.ev.paramsOk ? "richtig" : x.ev.toolOk ? "Werkzeug richtig, Parameter falsch" : x.ev.valid ? "falsches Werkzeug (" + x.ev.called + ")" : "kein gültiger Aufruf";
/* Ergebnistext zum Kopieren: Gerätewerte, Modellzustand, Zählweise, je Aufgabe eine Zeile mit Messwerten und Roh-Antwort der ersten drei sowie Kaltlauf,
   Warmlauf und Schema-Gegenprobe getrennt. Kein Buchinhalt. */
function plbSummary(r){
  const res = r.results || [], auf = res.filter(x => x.gruppe === "kalt" || x.gruppe === "aufgaben"), n = auf.length;
  const cnt = k => auf.filter(x => x.ev[k]).length, by = lang => auf.filter(x => x.ev.lang === lang), ok = rs => rs.filter(x => x.ev.paramsOk).length + " von " + rs.length;
  const grp = g => res.filter(x => x.gruppe === g), med = (g, f) => plbMedian(grp(g).map(x => x.gen && x.gen[f]));
  const d = r.device || {}, st = r.start || {}, s = r.settings || {}, from = k => res.filter(x => x.gen && x.gen.tokensFrom === k).length;
  const first = res.find(x => x.error);
  const lines = ["GhostWriter Messseite (Probelauf)", "App-Version: " + r.app, "Modell: " + r.model.id + " (" + r.model.repo + ", " + r.model.dtype + ", Stufe " + r.model.tier + ")",
    "Gerät: " + (d.mobile ? "Handy" : "Rechner") + ", deviceMemory " + (d.memoryGB == null ? "unbekannt" : d.memoryGB) + " GB, Kerne " + (d.cores == null ? "unbekannt" : d.cores) + ", WebGPU " + (d.webgpu ? "ja" : "nein") + ", shader-f16 " + (d.shaderF16 ? "ja" : "nein"),
    "Browser: " + (r.browser || "–"),
    "Ladezeit (Modellstart): " + plbNum(r.loadSec) + " s", "Startbedarf laut Prüfung: " + (st.required != null ? mdlGB(st.required) : "–") + ", verfügbar höchstens " + (st.available != null ? mdlGB(st.available) : "unbekannt"),
    "Gewichte im Cache: " + (r.cache === "complete" ? "vollständig" : r.cache === "partial" ? "unvollständig" : "nicht gefunden"),
    "Einstellungen: " + (s.temperature || "greedy (do_sample:false)") + ", Denkmodus " + (s.thinking ? "an" : "aus") + ", Werkzeugschema " + (r.schema ? "mit" : "ohne") + ", höchstens " + r.max + " neue Token",
    "Zeit bis zum ersten sichtbaren Textstück (Median, Kaltlauf): " + plbSec(med("kalt", "ttftSec")),
    "Zeit bis zum ersten sichtbaren Textstück (Median, Warmlauf): " + plbSec(med("warm", "ttftSec")),
    "Ende-zu-Ende-Zeit (Median, Warmlauf): " + plbSec(med("warm", "totalSec")),
    "Token pro Sekunde (Median, Warmlauf): " + (med("warm", "tps") == null ? "nicht messbar" : plbNum(med("warm", "tps")) + " Token/s"),
    "Zählweise der Tokenzahl: " + from("native") + " native, " + from("schätzung") + " Schätzung, " + from("unbekannt") + " unbekannt",
    "", "Aufgaben: " + n, "Gültiger Werkzeugaufruf: " + cnt("valid") + " von " + n, "Richtiges Werkzeug: " + cnt("toolOk") + " von " + n, "Richtige Parameter: " + cnt("paramsOk") + " von " + n,
    "Deutsch: " + ok(by("de")) + " ganz richtig; Englisch: " + ok(by("en")) + " ganz richtig", ""];
  for (const x of res) if (x.gruppe !== "schema-gegenprobe") lines.push(x.ev.id + (x.gruppe === "warm" ? " (Warmlauf)" : "") + ": " + plbErgebnis(x) + " | " + plbGenLine(x.gen) + (x.error ? " | Fehler: " + (x === first || x.error !== first.error ? x.error : "wie bei " + first.ev.id) : ""));
  if (first) lines.push("", "Erste Fehlermeldung (" + first.ev.id + ", vollständig):", first.errorFull || first.error);
  lines.push("", "Roh-Antworten (erste drei, neutrale Prüfaufgaben):");
  for (const x of auf.slice(0, 3)) lines.push("", x.ev.id + ":", plbRawText(x, r.max));
  lines.push("", "Kaltlauf, Warmlauf und Schema-Gegenprobe (gleicher Prompt, gleiche Sitzung):");
  for (const x of res) if (x.gruppe === "kalt" || x.gruppe === "warm" || x.gruppe === "schema-gegenprobe") lines.push(x.gruppe + " (" + x.ev.id + ", Werkzeugschema " + (x.schema ? "mit" : "ohne") + "): " + plbGenLine(x.gen) + (x.error ? " | Fehler: " + x.error : ""));
  lines.push("Kaltlauf mit definiertem Neustart: Seite neu laden, Modell neu laden (Gewichte bleiben im Cache), Messung starten; den ersten Lauf der Sitzung erkennt die Seite selbst.");
  return lines.join("\n");
}
/* Ein Lauf: Kaltlauf (erster Lauf dieser Sitzung), Warmlauf (gleiche Aufgabe, gleiche Sitzung), Schema-Gegenprobe (gleicher Prompt, anderes Schema), dann alle Aufgaben.
   Die Seite kann sich nicht selbst neu starten; Kalt- und Warmlauf werden deshalb über den ersten Generierungslauf der Sitzung und den Cachezustand eingeordnet (#1368). */
async function plbRun(m, onStep, opts){
  const o = opts || {}, set = await plbLoad(), tools = plbTools(set), dev = await setDevice(), results = [];
  const max = o.maxTokens || PLB.max, main = o.schema === undefined ? PLB.schema !== false : !!o.schema;
  PLB.stop = false; PLB.running = true; PLB.gen = 0;
  const one = async (task, gruppe, withTools) => {
    const row = {ev:null, gen:null, out:"", error:"", gruppe, schema:!!withTools, kalt:PLB.gen === 0, aborted:false};
    try {
      row.out = await mdlGenerate(plbMessages(set, task), null, max, {tools:withTools ? tools : null, keepSpecial:true});
      row.gen = MDL.lastGen; row.ev = plbEvaluate(task, row.out, m.toolFormat); PLB.gen++;
    } catch (e) { row.error = String(e && e.message || e); row.errorFull = mdlErrText(e); row.gen = MDL.lastGen; row.ev = {id:task.id, lang:task.lang, valid:false, toolOk:false, paramsOk:false, called:""}; }
    row.aborted = !!PLB.stop;
    return row;
  };
  try {
    const first = set.tasks[0];
    if (first){
      results.push(await one(first, "kalt", main));
      results.push(await one(first, "warm", main));
      results.push(await one(first, "schema-gegenprobe", !main));
    }
    for (let i = 1; i < set.tasks.length; i++){
      if (PLB.stop) break;
      results.push(await one(set.tasks[i], "aufgaben", main));
      if (onStep) onStep(i + 1, set.tasks.length);
    }
  } finally { PLB.running = false; }
  return {app:(typeof APP_VERSION !== "undefined" ? APP_VERSION : "?") + (typeof APP_BUILD !== "undefined" ? " (Bau " + APP_BUILD + ")" : ""), model:m, device:dev, browser:typeof errBrowser === "function" ? errBrowser() : "–",
    loadSec:(MDL.timing[m.id] || {}).loadSec, start:mdlStartCheck(m, dev), results, stopped:PLB.stop, max, schema:main, cache:await mdlState(m),
    settings:{dtype:m.dtype, thinking:!(m && m.thinking === false), temperature:"greedy (do_sample:false)"}};
}
function plbOpenButton(){ return `<div style="margin-top:8px"><button class="btn" data-mdl="probelauf">Messseite öffnen</button> <span class="dim">Misst das geladene Modell mit festen Bedienbefehlen; Ergebnis nur zum Kopieren.</span></div>`; }
async function probelaufView(){
  S.view = "probelauf"; crumbs();
  const set = await plbLoad(), m = MDL.loaded && MDL.pipe ? MDL.pipe.m : null, schema = PLB.schema !== false;
  const body = !m ? `<div class="note warn">Kein Modell geladen. Lade zuerst unter „Modell im Browser“ ein Modell (für Probemodelle den Schalter „Probemodelle zeigen“ einschalten).</div>`
    : `<p>Geladenes Modell: <b>${esc(m.name.de)}</b> (${esc(m.dtype)}). Die Messung arbeitet ${set.tasks.length} kurze Befehle nacheinander ab (${set.tasks.filter(t => t.lang === "de").length} deutsch, ${set.tasks.filter(t => t.lang === "en").length} englisch) und misst dabei Zeit bis zum ersten sichtbaren Textstück, Ende-zu-Ende-Zeit, Tokenzahl und Token pro Sekunde. Dazu kommen Kaltlauf, Warmlauf und eine Gegenprobe mit demselben Prompt ${schema ? "ohne" : "mit"} Werkzeugschema. Sie dauert je nach Gerät einige Minuten; App offen und Bildschirm an lassen.</p>
      <div class="row" style="gap:8px"><button class="btn pri" data-plb="run" ${PLB.running ? "disabled" : ""}>Messung starten</button> ${PLB.running ? '<button class="btn" data-plb="stop">Anhalten</button>' : ""} <button class="btn" data-plb="schema" aria-pressed="${schema}">Werkzeugschema: ${schema ? "an" : "aus"}</button></div><div class="dim" id="plbstep"></div>
      <p class="dim">Kaltlauf heißt: erster Generierungslauf nach frisch geladener Seite und Modell (Gewichte schon im Cache). Für einen neuen Kaltlauf die Seite neu laden und das Modell neu laden.</p>
      ${PLB.text ? `<section class="card"><b>Ergebnis</b><pre id="plbtext" style="white-space:pre-wrap">${esc(PLB.text)}</pre><button class="btn" data-plb="copy">Ergebnis kopieren</button> <span class="dim">Nichts wird hochgeladen. Füge den Text als Kommentar in #525 oder #878 ein.</span></section>` : ""}
      ${PLB.raw && PLB.raw.length ? `<section class="card"><b>Roh-Antworten (erste drei)</b>${PLB.raw.map(x => `<div style="margin:8px 0"><div class="dim">${esc(x.id)}${x.gruppe === "warm" ? " (Warmlauf)" : ""}</div><pre style="white-space:pre-wrap">${esc(x.text)}</pre></div>`).join("")}</section>` : ""}`;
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
  if (k === "schema"){ PLB.schema = !(PLB.schema !== false); return probelaufView(); }
  if (k === "run" && !PLB.running && MDL.pipe){
    const m = MDL.pipe.m; PLB.text = ""; PLB.raw = null; PLB.running = true; MDL.busy = true; await probelaufView();
    try {
      const r = await plbRun(m, (i, n) => { const el = $("plbstep"); if (el) el.textContent = "Aufgabe " + i + " von " + n + " …"; });
      PLB.text = plbSummary(r) + (r.stopped ? "\n(Messung vorzeitig angehalten)" : "");
      PLB.raw = r.results.filter(x => x.gruppe === "kalt" || x.gruppe === "aufgaben").slice(0, 3).map(x => ({id:x.ev.id, gruppe:x.gruppe, text:plbRawText(x, r.max)}));
    }
    catch (e) { MDL.msg = {kind:"err", html:esc("Die Messung ist fehlgeschlagen: " + (e && e.message || e))}; S.msg = {kind:"err", html:MDL.msg.html}; }
    MDL.busy = false; return probelaufView();
  }
});
