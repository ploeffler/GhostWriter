/* ---------- Einstellungen › Antworten: Antwortstil „Kurz und klar“ (#698), „Vorlesbar“ (#1826) und der gemeinsame Antwortweg (#1870) ----------
   Auswahl für `answer_style` im Assistenten-Profil (assistant.yml auf dem Standard-Branch). Die App selbst antwortet nicht; die Einstellung gilt für jeden
   neuen Chat mit GhostWriter. Wie im Chat („Kurz und klar dauerhaft“, „Vorlesbar dauerhaft“, START.md „Assistenten-Profil“) ändert ein Commit beide Dateien:
   assistant.yml und den daraus erzeugten persönlichen Skill. Die Zeilen im Skill sind dieselben wie in scripts/assistant.py (ANSWER_STYLE); test_app_web
   prüft das gegen das Skript. Nur in einer Bibliothek (Commit direkt auf den Standard-Branch); im Einzelbuch und bei einem von Hand geschriebenen Skill
   bleibt die Auswahl aus, mit Grund. */
const ANS_MARKER = "python scripts/assistant.py . skill", ANS_OWN = "<!-- Eigene Ergänzungen:";
const ANS_LINES = {
  "kurz-und-klar": "- Antwortstil „Kurz und klar“ (#698, #921) ist der Standard dieses Repositorys: den Skill `ghostwriter-kurz-und-klar` vor der ersten Antwort laden und jede Chat-Antwort vor dem Senden daran messen (Ergebnis zuerst, höchstens fünf Punkte, eine Frage); „Kurz und klar an/aus“ im Chat geht vor. Er regelt die Form, der Antwortmodus die Detailtiefe; Fehler, Risiken, Kosten und Freigaben fallen nie weg.",
  "vorlesbar": "- Antwortstil „Vorlesbar“ (#1826) ist der Standard dieses Repositorys: die Regeln unter „Antwortstil Vorlesbar“ in `docs/QUALITAETSSICHERUNG.md` vor der ersten Antwort lesen und jede Chat-Antwort vor dem Senden daran messen (Ergebnis zuerst, nichts, was man sehen muss, Buchtext angesagt und abgegrenzt, Auswahl mit einem Wort oder einer Zahl); „Vorlesbar an/aus“ im Chat geht vor. Er regelt die Form, der Antwortmodus die Detailtiefe; Fehler, Risiken, Kosten und Freigaben fallen nie weg."
};
const ANS_NAMES = {standard:"Standard", "kurz-und-klar":"Kurz und klar", vorlesbar:"Vorlesbar"};
const ANS_HELP = "Antwortstil für jeden neuen Chat mit GhostWriter. „Kurz und klar“: Ergebnis zuerst, wenige Punkte, eine Frage. „Vorlesbar“: kurze, vorlesbare Ausgabe ohne Tabellen und Symbole, Buchtext angesagt und abgegrenzt. Fehler, Risiken, Kosten und Freigaben fallen nie weg; eine Wahl im Chat geht vor.";

/* assistant.yml: Feld answer_style setzen (Text bleibt sonst unverändert) */
function ansYaml(text, style){
  const v = "answer_style: " + (ANS_LINES[style] ? style : "standard"), t = String(text || "");
  if (/^answer_style:.*$/m.test(t)) return t.replace(/^answer_style:.*$/m, v);
  return t.replace(/\n*$/, "") + "\n" + v + "\n";
}
/* Persönlicher Skill: die Zeile des gewählten Stils einfügen bzw. alle Stilzeilen entfernen, an derselben Stelle wie assistant.py (nach Darstellungs- bzw. Antwortmodus); null = nicht möglich */
function ansSkill(text, style){
  let t = String(text || "");
  if (!t.includes(ANS_MARKER)) return null;
  const own = t.indexOf(ANS_OWN), head = own < 0 ? t : t.slice(0, own), tail = own < 0 ? "" : t.slice(own);
  let lines = head.split("\n").filter(l => !Object.values(ANS_LINES).includes(l));
  if (ANS_LINES[style]){
    let at = lines.findIndex(l => l.startsWith("- Antwortmodus: "));
    if (at < 0) at = lines.findIndex(l => l.startsWith("- Darstellungsmodus"));
    if (at < 0) return null;
    lines.splice(at + 1, 0, ANS_LINES[style]);
  }
  return lines.join("\n") + tail;
}
/* Stand laden: {state: ok | none | single | handwritten | error, style, prof, why} */
async function ansData(){
  if (!S.owner) return null;
  let y;
  try { y = await GW_PORTS.git.getFile("assistant.yml"); }
  catch (e) { return e && e.status === 404 ? {state:"none", why:"Dieses Repository hat noch kein Assistenten-Profil. Im Chat mit „Profil“ anlegen; danach lässt sich der Antwortstil hier wählen."} : {state:"error", why:errText(e)}; }
  let prof = {};
  try { prof = window.jsyaml.load(y.text) || {}; } catch (e) { return {state:"error", why:"assistant.yml ist nicht lesbar."}; }
  const style = ANS_NAMES[prof.answer_style] ? prof.answer_style : "standard";
  let lib = !!S.lib;
  if (!lib){ try { await GW_PORTS.git.getFile("library.json"); lib = true; } catch (e) {} }
  if (!lib) return {state:"single", style, why:"In einem Einzelbuch geht die Änderung über den Arbeits-Branch; dafür im Chat „Kurz und klar dauerhaft“ bzw. „Vorlesbar dauerhaft“ oder „Profil“ verwenden."};
  if (!prof.skill) return {state:"error", style, why:"Im Profil fehlt der Name des persönlichen Skills."};
  const path = `.claude/skills/${prof.skill}/SKILL.md`;
  let sk;
  try { sk = await GW_PORTS.git.getFile(path); } catch (e) { return {state:"error", style, why:`Der persönliche Skill (${path}) fehlt. Im Chat mit „Profil“ neu erzeugen.`}; }
  if (ansSkill(sk.text, style) == null) return {state:"handwritten", style, why:"Der persönliche Skill ist von Hand geschrieben; damit nichts verloren geht, im Chat mit „Profil“ ändern."};
  return {state:"ok", style, prof, path, yml:y.text, skill:sk.text};
}
function ansCard(d){
  if (!d) return "";
  const opts = Object.keys(ANS_NAMES).map(k => `<option value="${k}"${d.style === k ? " selected" : ""}>${ANS_NAMES[k]}</option>`).join("");
  const box = `<label style="display:block;font-size:var(--font-14)">Antwortstil <select data-act="set-answer-style" data-current="${d.style || "standard"}" ${d.state === "ok" ? "" : "disabled"}>${opts}</select><div class="dim">${esc(ANS_HELP)}</div></label>`;
  return `<section class="card"><b>Antworten</b><div style="margin-top:8px">${box}</div>${d.why ? `<p class="dim" style="margin:6px 0 0">${esc(d.why)}</p>` : ""}<div id="setans" class="dim" style="margin-top:6px"></div></section>`;
}
/* Umschalten: ein Commit mit beiden Dateien auf den Standard-Branch, wie „Kurz und klar dauerhaft“ bzw. „Vorlesbar dauerhaft“ im Chat */
async function ansSave(style){
  const d = await ansData();
  if (!d || d.state !== "ok") throw {message:(d && d.why) || "Nicht möglich."};
  const want = ANS_LINES[style] ? style : "standard";
  if (d.style === want) return false;
  const skill = ansSkill(d.skill, want);
  await commitDefault([{path:"assistant.yml", content:ansYaml(d.yml, want)}, {path:d.path, content:skill}],
    `Assistenten-Profil gespeichert: Antwortstil „${ANS_NAMES[want]}“`, "assistant.profile.save");
  return true;
}
document.addEventListener("change", async ev => {
  const el = ev.target; if (!el.dataset || el.dataset.act !== "set-answer-style") return;
  const out = $("setans"), style = el.value; el.disabled = true; if (out) out.textContent = "Wird gespeichert …";
  try { const ch = await ansSave(style); if (out) out.textContent = ch ? (style === "standard" ? "Gespeichert: wieder der Standard-Antwortstil." : `Gespeichert: „${ANS_NAMES[style]}“ gilt ab dem nächsten Chat.`) : "Schon so eingestellt."; }
  catch (e) { el.value = el.dataset.current || "standard"; if (out) out.textContent = "Nicht gespeichert: " + (e && e.code ? errText(e) : (e && e.message) || String(e)); }
  el.disabled = false;
});


/* ---------- Gemeinsamer Antwortweg für Abschnitts-Chat und Figurengespräch (#1870) ----------
   Ist OpenHands für die Bibliothek eingerichtet, bleibt es dabei: es liest das Repository selbst und kennt
   den Arbeitsordner. Sonst geht derselbe Auftrag über `GW_PORTS.ai` an die eingeschalteten Verbindungen;
   welche antwortet, entscheidet ihre Position, nicht die Ansicht. Der Text geht mit, weil ein direkter Dienst
   das Repository nicht liest. Geschrieben wird auf keinem Weg etwas: das Ergebnis ist ein Vorschlag und kommt
   erst nach Bestätigung ins Buch. Zustimmung der Bibliothek, Guthaben und Tageslimit prüft der gemeinsame
   Anschluss (ai/lauf-anschluss-web.js) für jede Position, bevor etwas hinausgeht. */
function gwAntwortOhBereit(){
  try { return typeof ohKey === "function" && !!ohKey() && typeof ohConsentOk === "function" && ohConsentOk() === true; }
  catch (e) { return false; }
}
function gwAntwortVerbindungen(){
  try { return typeof aiLaufVerbindungen === "function" ? aiLaufVerbindungen() : []; } catch (e) { return []; }
}
/* Eigene OpenAI-kompatible Server laufen im eigenen Netz und brauchen die Cloud-Zustimmung nicht (#1743). */
function gwAntwortDirektBereit(){
  const rows = gwAntwortVerbindungen(); if (!rows.length) return false;
  try { if (typeof aiLaufZustimmungOk === "function" && aiLaufZustimmungOk()) return true; } catch (e) {}
  return rows.some(row => { try { return typeof aiLaufEigener === "function" && aiLaufEigener(row); } catch (e) { return false; } });
}
function gwAntwortWeg(){
  if (gwAntwortOhBereit()) return "openhands";
  return gwAntwortDirektBereit() ? "direkt" : "keiner";
}
/* Warum kein Dienst antworten kann, in einem Satz für die Ansicht. */
function gwAntwortGrund(){
  if (gwAntwortVerbindungen().length){
    try { const w = typeof aiLaufZustimmungWarum === "function" ? String(aiLaufZustimmungWarum() || "") : ""; if (w) return w; } catch (e) {}
    return "Die Zustimmung der Bibliothek fehlt; der Haken steht im geöffneten Buch unter Bucheinstellungen › Cloud-Übertragung (Buch).";
  }
  return "Kein Dienst eingerichtet: Trage in Einstellungen › KI eine Verbindung ein (OpenHands oder einen Dienst mit Schlüssel).";
}
/* Wartezeit zwischen zwei Fragen nach dem Stand; Tests setzen sie auf 0. */
let GW_ANTWORT_WARTE = 3000;
async function gwAntwortWarten(id, opts){
  opts = opts || {};
  const pause = Number(opts.pause) >= 0 ? Number(opts.pause) : GW_ANTWORT_WARTE,
    tries = Number(opts.tries) > 0 ? Math.floor(Number(opts.tries)) : 60;
  for (let i = 0; i < tries; i++){
    if (pause) await new Promise(done => setTimeout(done, pause));
    if (typeof opts.lebt === "function" && !opts.lebt()) return null;
    const st = await GW_PORTS.ai.status(id);
    if (typeof opts.melde === "function") opts.melde(st);
    if (!st || ["done", "err", "canceled", "gone"].indexOf(String(st.state)) >= 0) return st;
  }
  return null;
}
/* Ein Zug über den direkten Weg: Frage hinein, Antwort heraus. `opts` geht an den Anschluss (art, system,
   messages, model); `lebt` sagt, ob die Ansicht noch offen ist, `melde` bekommt jeden Zwischenstand. */
async function gwAntwortZug(prompt, opts){
  opts = opts || {};
  if (!gwAntwortDirektBereit())
    throw {code:"ai_setup", setup:true, einstellungen:"ki", message:"Kein Lauf gestartet. " + gwAntwortGrund()};
  const text = String(prompt || "").trim();
  if (!text) throw {code:"ai_lauf", error_class:"invalid", message:"Bitte den Auftrag eintragen."};
  const id = await GW_PORTS.ai.start(text, opts);
  if (!id) throw {code:"ai_lauf", message:"Der Dienst hat den Auftrag nicht angenommen."};
  const st = await gwAntwortWarten(id, opts);
  if (!st) return {id, text:"", offen:true, stand:null};
  if (st.state === "err" || st.state === "canceled")
    throw {code:"ai_lauf", id, message:String(st.text || "Der Lauf ist mit einem Fehler zu Ende gegangen.")};
  const res = await GW_PORTS.ai.result(id).catch(() => null);
  return {id, text:String((res && res.text) || "").trim(), offen:false, stand:st, usage:(res && res.usage) || {}};
}
/* Verlauf als Nachrichtenliste: endet er mit einer Frage, wird der neue Zug angehängt statt eine zweite
   Frage zu öffnen (Anthropic verlangt abwechselnde Rollen). */
function gwAntwortVerlauf(verlauf, frage){
  const out = Array.isArray(verlauf) ? verlauf.map(z => ({role:String((z && z.role) || "user"), content:String((z && z.content) || "")})) : [];
  const text = String(frage || "").trim();
  if (!text) return out;
  const letzte = out[out.length - 1];
  if (letzte && letzte.role === "user"){
    out[out.length - 1] = {role:"user", content:(letzte.content ? letzte.content + "\n\n" : "") + text};
    return out;
  }
  out.push({role:"user", content:text});
  return out;
}
/* Systemtext je Art; ohne den Auftrags-Anschluss bleibt ein knapper Ersatz. */
function gwAntwortSystem(art){
  const a = String(art || "chat");
  try { if (typeof GW_ANTHROPIC_SYSTEM === "object" && GW_ANTHROPIC_SYSTEM && GW_ANTHROPIC_SYSTEM[a]) return GW_ANTHROPIC_SYSTEM[a]; } catch (e) {}
  return a === "figur"
    ? "Du bist eine Figur aus einem Buch und antwortest in ihrer Stimme, in der ersten Person und auf Deutsch. Du weißt nur, was diese Figur weiß; erfinde nichts, was nicht belegt ist."
    : "Du hilfst beim Schreiben eines Buchs. Antworte knapp und auf Deutsch. Erfinde keine Stellen aus dem Buch und keine Tatsachen; was du nicht weißt, sagst du.";
}
