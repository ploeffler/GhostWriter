/* ---------- Einstellungen › Antworten: Antwortstil „Kurz und klar“ (#698) ----------
   Schalter für `answer_style` im Assistenten-Profil (assistant.yml auf dem Standard-Branch). Die App selbst antwortet nicht; die Einstellung gilt für jeden
   neuen Chat mit GhostWriter. Wie im Chat („Kurz und klar dauerhaft“, START.md „Assistenten-Profil“) ändert ein Commit beide Dateien: assistant.yml und den
   daraus erzeugten persönlichen Skill. Die Zeile im Skill ist dieselbe wie in scripts/assistant.py (display_line); test_app_web prüft das gegen das Skript.
   Nur in einer Bibliothek (Commit direkt auf den Standard-Branch); im Einzelbuch und bei einem von Hand geschriebenen Skill bleibt der Schalter aus, mit Grund. */
const ANS_MARKER = "python scripts/assistant.py . skill", ANS_OWN = "<!-- Eigene Ergänzungen:";
const ANS_LINE = "- Antwortstil „Kurz und klar“ (#698, #921) ist der Standard dieses Repositorys: den Skill `ghostwriter-kurz-und-klar` vor der ersten Antwort laden und jede Chat-Antwort vor dem Senden daran messen (Ergebnis zuerst, höchstens fünf Punkte, eine Frage); „Kurz und klar an/aus“ im Chat geht vor. Er regelt die Form, der Antwortmodus die Detailtiefe; Fehler, Risiken, Kosten und Freigaben fallen nie weg.";
const ANS_HELP = "Chat-Antworten mit dem Ergebnis zuerst, wenigen Punkten und einer Frage als Auswahl; Fehler, Risiken, Kosten und Freigaben fallen nie weg. Gilt für jeden neuen Chat mit GhostWriter, „Kurz und klar an/aus“ im Chat geht vor.";

/* assistant.yml: Feld answer_style setzen (Text bleibt sonst unverändert) */
function ansYaml(text, on){
  const v = "answer_style: " + (on ? "kurz-und-klar" : "standard"), t = String(text || "");
  if (/^answer_style:.*$/m.test(t)) return t.replace(/^answer_style:.*$/m, v);
  return t.replace(/\n*$/, "") + "\n" + v + "\n";
}
/* Persönlicher Skill: die Zeile einfügen bzw. entfernen, an derselben Stelle wie assistant.py (nach Darstellungs- bzw. Antwortmodus); null = nicht möglich */
function ansSkill(text, on){
  let t = String(text || "");
  if (!t.includes(ANS_MARKER)) return null;
  const own = t.indexOf(ANS_OWN), head = own < 0 ? t : t.slice(0, own), tail = own < 0 ? "" : t.slice(own);
  let lines = head.split("\n").filter(l => l !== ANS_LINE);
  if (on){
    let at = lines.findIndex(l => l.startsWith("- Antwortmodus: "));
    if (at < 0) at = lines.findIndex(l => l.startsWith("- Darstellungsmodus"));
    if (at < 0) return null;
    lines.splice(at + 1, 0, ANS_LINE);
  }
  return lines.join("\n") + tail;
}
/* Stand laden: {state: ok | none | single | handwritten | error, on, prof, why} */
async function ansData(){
  if (!S.owner) return null;
  let y;
  try { y = await GW_PORTS.git.getFile("assistant.yml"); }
  catch (e) { return e && e.status === 404 ? {state:"none", why:"Dieses Repository hat noch kein Assistenten-Profil. Im Chat mit „Profil“ anlegen; danach lässt sich der Antwortstil hier umschalten."} : {state:"error", why:errText(e)}; }
  let prof = {};
  try { prof = window.jsyaml.load(y.text) || {}; } catch (e) { return {state:"error", why:"assistant.yml ist nicht lesbar."}; }
  const on = prof.answer_style === "kurz-und-klar";
  let lib = !!S.lib;
  if (!lib){ try { await GW_PORTS.git.getFile("library.json"); lib = true; } catch (e) {} }
  if (!lib) return {state:"single", on, why:"In einem Einzelbuch geht die Änderung über den Arbeits-Branch; dafür im Chat „Kurz und klar dauerhaft“ bzw. „Profil“ verwenden."};
  if (!prof.skill) return {state:"error", on, why:"Im Profil fehlt der Name des persönlichen Skills."};
  const path = `.claude/skills/${prof.skill}/SKILL.md`;
  let sk;
  try { sk = await GW_PORTS.git.getFile(path); } catch (e) { return {state:"error", on, why:`Der persönliche Skill (${path}) fehlt. Im Chat mit „Profil“ neu erzeugen.`}; }
  if (ansSkill(sk.text, !on) == null) return {state:"handwritten", on, why:"Der persönliche Skill ist von Hand geschrieben; damit nichts verloren geht, im Chat mit „Profil“ ändern."};
  return {state:"ok", on, prof, path, yml:y.text, skill:sk.text};
}
function ansCard(d){
  if (!d) return "";
  const box = `<label style="display:flex;gap:8px;align-items:flex-start;font-size:var(--font-14)"><input type="checkbox" data-act="set-answer-style" ${d.on ? "checked" : ""} ${d.state === "ok" ? "" : "disabled"}><span><b>Kurz und klar</b><div class="dim">${esc(ANS_HELP)}</div></span></label>`;
  return `<section class="card"><b>Antworten</b><div style="margin-top:8px">${box}</div>${d.why ? `<p class="dim" style="margin:6px 0 0">${esc(d.why)}</p>` : ""}<div id="setans" class="dim" style="margin-top:6px"></div></section>`;
}
/* Umschalten: ein Commit mit beiden Dateien auf den Standard-Branch, wie „Kurz und klar dauerhaft“ im Chat */
async function ansSave(on){
  const d = await ansData();
  if (!d || d.state !== "ok") throw {message:(d && d.why) || "Nicht möglich."};
  if (d.on === on) return false;
  const skill = ansSkill(d.skill, on);
  await commitDefault([{path:"assistant.yml", content:ansYaml(d.yml, on)}, {path:d.path, content:skill}],
    `Assistenten-Profil gespeichert: Antwortstil ${on ? "„Kurz und klar“" : "Standard"}`, "assistant.profile.save");
  return true;
}
document.addEventListener("change", async ev => {
  const el = ev.target; if (!el.dataset || el.dataset.act !== "set-answer-style") return;
  const out = $("setans"), on = el.checked; el.disabled = true; if (out) out.textContent = "Wird gespeichert …";
  try { const ch = await ansSave(on); if (out) out.textContent = ch ? (on ? "Gespeichert: „Kurz und klar“ gilt ab dem nächsten Chat." : "Gespeichert: wieder der Standard-Antwortstil.") : "Schon so eingestellt."; }
  catch (e) { el.checked = !on; if (out) out.textContent = "Nicht gespeichert: " + (e && e.code ? errText(e) : (e && e.message) || String(e)); }
  el.disabled = false;
});
