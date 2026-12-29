/* ---------- Neues Buch anlegen (#951, library.book.create.open und library.book.create) ----------
   „Neues Buch“ im Bücherregal (und „Neues Buch in dieser Serie“) zeigt das Formular mit dem Widget „buch-anlegen“; „Anlegen“ macht, was scripts/library.py create_book() macht
   (START.md, „Neues Buch“): Branch <buch-prefix><kurztitel> vom Standard-Branch, darauf genau ein Commit „Neues Buch angelegt: <Arbeitstitel>“ mit project.working_title,
   title_short und author in ghostwriter.yml (Kommentare und Format bleiben), ohne series/, sources/, plugins/ und assistant.yml (die gehören auf den Standard-Branch), und
   .ghostwriter/update.yml mit dem Programmstand, falls es sie dort nicht gibt. Mit series_id ein zweiter Commit auf dem Standard-Branch: das Buch als nächster Band der Serie.
   Schreibend: braucht Schreibrecht und prüft den Namen erneut (Kurztitel, Branch, Branches im Repository). Der Eintrag in library.json entsteht durch die Action „Bücherregal
   aktualisieren“; bis dahin merkt sich das Regal das Buch als „im Aufbau“. Der Einstiegsdialog läuft im Chat (die App öffnet das Buch nicht). */
function bookSlug(t){   // wie scripts/library.py slug(): Umlaute ausschreiben, Akzente weg, klein, Bindestriche
  t = String(t || "").replace(/[äÄ]/g, "ae").replace(/[öÖ]/g, "oe").replace(/[üÜ]/g, "ue").replace(/ß/g, "ss").normalize("NFKD").replace(/[̀-ͯ]/g, "");
  return t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
/* Programmeinstellungen des Standard-Branchs: book_prefix, Programmstand für .ghostwriter/update.yml */
async function bookManifest(def){
  let m = {};
  try { m = window.jsyaml.load((await getFile("ghostwriter-manifest.yml", def, true)).text) || {}; } catch (e) {}
  const lib = m.library || {}, up = m.upstream || {};
  return {prefix:lib.book_prefix || "buch/", upstream:`${up.repo || ""}:${up.ref || "main"}`, version:String(m.version || "")};
}
/* Prüfung wie library.py name_check(): Gründe, warum der Name vergeben ist; branches = Namen aller Branches des Repositorys (null = unbekannt) */
function bookNameCheck(prefix, short, books, branches){
  const s = bookSlug(short), branch = prefix + s, taken = [];
  if (!s) taken.push("Kurztitel ergibt keinen Namen (nur Sonderzeichen)");
  for (const b of books){
    if (b.branch === branch) taken.push(`Branch ${branch} gibt es schon`);
    else if (s && b.slug === s) taken.push(`Kurztitel wie bei ${b.branch} (Auflagen-Tags wären nicht eindeutig)`);
  }
  if (s && branches && branches.has(branch) && !taken.length) taken.push(`Branch ${branch} gibt es schon`);
  return {branch, slug:s, taken};
}
/* Felder im Block project: von ghostwriter.yml setzen, ohne Kommentare und Format zu ändern (library.py set_project_fields) */
function setProjectFields(text, fields){
  const lines = text.split(/(?<=\n)/); let inside = false;
  for (let i = 0; i < lines.length; i++){
    const line = lines[i];
    if (/^project:\s*(#.*)?\n?$/.test(line)){ inside = true; continue; }
    if (inside && /^\S/.test(line)) break;
    const m = inside ? /^(  )([a-z_]+):(\s*)("[^"]*"|\S*)(\s*#.*)?(\n?)$/.exec(line) : null;
    if (m && Object.prototype.hasOwnProperty.call(fields, m[2])) lines[i] = `${m[1]}${m[2]}:${m[3] || " "}${JSON.stringify(fields[m[2]])}${m[5] || ""}${m[6]}`;
  }
  return lines.join("");
}
/* Felder eines Blocks setzen; fehlende Felder hinter den vorhandenen einfügen, fehlende Blöcke am Ende anlegen (library.py set_structure_fields, #707) */
function setBlockFields(text, block, fields){
  const lines = text.split(/(?<=\n)/), start = lines.findIndex(l => new RegExp("^" + block + ":\\s*(#.*)?\\n?$").test(l));
  if (start < 0){
    if (!Object.keys(fields).length) return text;
    return text.replace(/\s*$/, "\n") + block + ":\n" + Object.entries(fields).map(([k, v]) => `  ${k}: ${JSON.stringify(v)}\n`).join("");
  }
  let end = start + 1;
  while (end < lines.length && (!lines[end].trim() || /^\s/.test(lines[end]) || /^-\s/.test(lines[end]))) end++;
  for (const [key, value] of Object.entries(fields)){
    const re = new RegExp("^  " + key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ":(\\s|$)");
    const found = lines.findIndex((l, i) => i > start && i < end && re.test(l));
    if (found >= 0){
      const m = /(\s*#.*)?(\n?)$/.exec(lines[found]);
      lines[found] = `  ${key}: ${JSON.stringify(value)}${m[1] || ""}\n`;
    } else {
      let pos = end; while (pos > start + 1 && !lines[pos - 1].trim()) pos--;
      lines.splice(pos, 0, `  ${key}: ${JSON.stringify(value)}\n`); end++;
    }
  }
  return lines.join("");
}
function setStructureFields(text, fields){ return setBlockFields(text, "structure", fields); }
/* Felder aus mehreren Blöcken in einem Zug: ["project.book_type", "sachbuch"], ["changes.auto_merge", true] … */
function bookSetFields(text, pairs){
  let out = text;
  for (const [path, value] of pairs || []){
    const i = String(path).indexOf(".");
    out = setBlockFields(out, i > 0 ? path.slice(0, i) : "project", {[i > 0 ? path.slice(i + 1) : path]: value});
  }
  return out;
}

/* ---------- Assistenten-Fragen im Buch-Einstieg (#81; wizard.answer, wizard.skip; #1873 Q560) ----------
   Die Schritte mit festen Antwortmöglichkeiten aus templates/wizard-choices.yml stehen als Karten unter dem Formular;
   das sind dieselben Karten, die der Chat zeigt. Antworten werden gesammelt (S.bookAnswers) und beim Anlegen in
   ghostwriter.yml geschrieben: project.*, changes.auto_merge, ai_disclosure.mode. „Überspringen“ (wizard.skip) lässt
   die Angabe offen und schreibt nichts. Vor der Freigabe der Struktur wird wie im Chat nichts geschrieben – hier
   entsteht alles in dem einen Commit, der das Buch anlegt. structure.subsections gehört weiter dem Schalter im Formular. */
const BOOK_WIZ_STEPS = ["wizard.4", "wizard.5", "wizard.6", "wizard.12", "wizard.13", "wizard.14"];
async function bookWizardSteps(def){
  if (Array.isArray(S.bookWizardCache)) return S.bookWizardCache;
  let doc = {};
  try { doc = window.jsyaml.load((await getFile("templates/wizard-choices.yml", def || await defaultBranch(), true)).text) || {}; } catch (e) { doc = {}; }
  const steps = doc.steps || {}, out = [];
  for (const id of BOOK_WIZ_STEPS){
    const st = steps[id]; if (!st || !Array.isArray(st.questions)) continue;
    out.push({id, title:st.title || "", subtitle:st.subtitle || "", note:st.note || "",
      questions:st.questions.filter(q => q && q.key).map(q => ({key:String(q.key), field:String(q.field || ""), header:String(q.header || ""), text:String(q.text || ""), multi:!!q.multi,
        options:(q.options || []).filter(o => o && o.value != null).map(o => ({value:String(o.value), label:String(o.label || o.value), desc:String(o.desc || ""), recommended:!!o.recommended}))}))});
  }
  S.bookWizardCache = out;
  return out;
}
/* Antworten und Übersprungenes merken; die Feingliederung (Schritt 5) setzt denselben Schalter wie das Formular */
function bookWizardApply(stepId, answers, skip){
  const id = String(stepId || ""); if (!id) return {};
  S.bookAnswers = S.bookAnswers || {}; S.bookSkip = S.bookSkip || {};
  if (skip){ S.bookSkip[id] = true; delete S.bookAnswers[id]; }
  else {
    S.bookSkip[id] = false;
    S.bookAnswers[id] = Object.assign({}, S.bookAnswers[id] || {}, answers || {});
    const sub = S.bookAnswers[id].subsections;
    if (sub !== undefined && sub !== null) S.bookSubsections = String(sub) === "true";
  }
  return S.bookAnswers;
}
/* Eine Antwort in den Wert des Felds übersetzen; undefined = nicht schreiben. Eigene Antworten gelten nur, wo Text steht. */
function bookWizardValue(q, raw){
  const other = raw && typeof raw === "object" && !Array.isArray(raw) ? String(raw.other || "").trim() : "";
  const field = q.field;
  if (field === "structure.subsections" || field === "changes.auto_merge"){
    if (raw === undefined || raw === null || raw === "") return undefined;
    return String(raw) === "true";
  }
  if (field === "project.language"){ const v = other || String(raw == null ? "" : raw); return /^[a-z]{2,3}(-[A-Za-z]{2,8})?$/.test(v) ? v : undefined; }
  if (field === "project.translations_planned"){
    const list = (Array.isArray(raw) ? raw : [raw]).map(x => x && typeof x === "object" ? String(x.other || "").trim() : String(x == null ? "" : x));
    const codes = list.filter(x => x && x !== "keine" && /^[a-z]{2,3}(-[A-Z]{2})?$/.test(x));
    return codes.length ? codes : (list.includes("keine") ? [] : undefined);
  }
  if (field === "ai_disclosure.mode"){ const v = String(raw == null ? "" : raw); return ["functions", "short", "detailed", "custom"].includes(v) ? v : undefined; }
  const v = other || String(raw == null ? "" : raw).trim();
  if (!v) return undefined;
  if (field === "project.target_audience"){ const opt = q.options.find(o => o.value === raw); return opt ? opt.label : v; }
  return v;
}
/* Antworten zu Feldern in der Reihenfolge der Karten; zwei Antworten auf dasselbe Textfeld stehen mit „·“ nebeneinander */
function bookWizardFields(steps, answers, skipped){
  const map = new Map();
  for (const st of steps || []){
    if ((skipped || {})[st.id]) continue;
    const a = (answers || {})[st.id] || {};
    for (const q of st.questions){
      if (!q.field || q.field === "structure.subsections") continue;
      const v = bookWizardValue(q, a[q.key]);
      if (v === undefined) continue;
      const before = map.get(q.field);
      if (before !== undefined && Array.isArray(before) && Array.isArray(v)) map.set(q.field, before.concat(v));
      else if (before !== undefined && q.field === "project.target_audience") map.set(q.field, `${before} · ${v}`);
      else map.set(q.field, v);
    }
  }
  return [...map.entries()];
}
/* Die Antworten aus dem Formular lesen (nur im Browser); null, wenn keine Karte steht */
function bookWizardRead(){
  if (typeof document === "undefined" || !document.querySelectorAll) return null;
  const inputs = document.querySelectorAll("[data-wz-step]");
  if (!inputs.length) return null;
  const answers = {}, skipped = {}, others = {};
  for (const el of inputs){
    const step = el.dataset.wzStep, key = el.dataset.wzQ;
    if (el.hasAttribute("data-wz-skip")){ if (el.checked) skipped[step] = true; continue; }
    if (el.hasAttribute("data-wz-other")){ const t = String(el.value || "").trim(); if (t) others[`${step}|${key}`] = t; continue; }
    if (!el.checked) continue;
    const a = answers[step] = answers[step] || {}, val = el.dataset.wzVal;
    if (el.dataset.wzMulti === "1") a[key] = (a[key] || []).concat([val]); else a[key] = val;
  }
  for (const [k, text] of Object.entries(others)){
    const [step, key] = k.split("|"), a = answers[step] = answers[step] || {};
    a[key] = Array.isArray(a[key]) ? a[key].filter(x => x !== "keine").concat([{other:text}]) : {other:text};
  }
  return {answers, skipped};
}
function bookWizardCard(steps, answers, skipped){
  if (!steps || !steps.length) return "";
  answers = answers || {}; skipped = skipped || {};
  const blocks = steps.map((st, i) => {
    const a = answers[st.id] || {}, sk = !!skipped[st.id];
    const qs = st.questions.map(q => {
      const cur = a[q.key], other = cur && typeof cur === "object" && !Array.isArray(cur) ? String(cur.other || "") : "";
      const opts = q.options.map(o => {
        const on = Array.isArray(cur) ? cur.includes(o.value) : cur === o.value;
        return `<label style="display:flex;gap:8px;align-items:flex-start;margin:3px 0;font-size:var(--font-13);cursor:pointer"><input type="${q.multi ? "checkbox" : "radio"}" name="wz-${esc(st.id)}-${esc(q.key)}" data-wz-step="${esc(st.id)}" data-wz-q="${esc(q.key)}" data-wz-val="${esc(o.value)}"${q.multi ? ' data-wz-multi="1"' : ""}${on ? " checked" : ""} style="margin-top:3px">
          <span><b>${esc(o.label)}</b>${o.desc ? `<br><span class="dim" style="font-size:var(--font-12)">${esc(o.desc)}</span>` : ""}${o.recommended ? ' <span class="dim" style="font-size:var(--font-12)">· empfohlen</span>' : ""}</span></label>`;
      }).join("");
      return `<div style="margin:8px 0"><div class="dim" style="font-size:var(--font-12)">${esc(q.header)}</div><div style="font-size:var(--font-13)">${esc(q.text)}</div>${opts}
        <input class="in" data-wz-step="${esc(st.id)}" data-wz-q="${esc(q.key)}" data-wz-other value="${esc(other)}" placeholder="Andere Antwort (optional)" style="max-width:360px;margin-top:2px"></div>`;
    }).join("");
    return `<details style="margin:8px 0"${i === 0 ? " open" : ""}><summary><b>${esc(st.subtitle || st.id)}</b>${sk ? ' <span class="dim">· übersprungen</span>' : ""}</summary>
      <div style="padding:6px 0 2px">${qs}
      <label class="dim" style="display:block;margin-top:6px;font-size:var(--font-12);cursor:pointer"><input type="checkbox" data-wz-step="${esc(st.id)}" data-wz-skip${sk ? " checked" : ""}> Diesen Schritt überspringen (Angabe bleibt offen)</label>
      ${st.note ? `<p class="dim" style="font-size:var(--font-12);margin:6px 0 0">${esc(st.note)}</p>` : ""}</div></details>`;
  }).join("");
  return `<div style="margin-top:12px;padding:12px 14px;border:0.5px solid var(--border);border-radius:var(--radius);background:var(--surface-2)">
    <b>Assistenten-Fragen</b><p class="dim" style="font-size:var(--font-12);margin:4px 0 0">Dieselben Auswahlkarten wie im Chat (<code>templates/wizard-choices.yml</code>). Die Antworten gehen beim Anlegen in <code>ghostwriter.yml</code>; übersprungene Angaben bleiben offen.</p>${blocks}</div>`;
}
/* wizard.answer und wizard.skip: Antwort übernehmen und das Formular neu zeigen */
async function bookWizardAction(d, skip){
  const step = String((d && d.step) || "");
  if (!step){ S.msg = {kind:"warn", html:esc("Die Auswahlkarte nennt den Schritt als „step“.")}; return show("library"); }
  bookWizardApply(step, (d && d.answers) || {}, skip);
  if (S.view === "form" && S.bookForm){
    S.bookForm = Object.assign({}, S.bookForm, {SUBSECTIONS:!!S.bookSubsections});
    return bookShowForm(S.bookForm);
  }
  S.msg = {kind:"ok", html:skip ? `<b>${esc(step)} übersprungen.</b> Die Angabe bleibt offen; sie gilt, wenn du „Neues Buch“ anlegst.`
    : `<b>Antwort zu ${esc(step)} gemerkt.</b> Sie gilt, wenn du „Neues Buch“ anlegst.`};
  return show("library");
}
if (typeof document !== "undefined" && document.addEventListener){
  document.addEventListener("change", ev => {
    const el = ev.target;
    if (!el || !el.hasAttribute || !el.hasAttribute("data-wz-step")) return;
    const read = bookWizardRead(); if (!read) return;
    S.bookAnswers = read.answers; S.bookSkip = read.skipped;
    const sub = (read.answers["wizard.5"] || {}).subsections;
    if (sub !== undefined) S.bookSubsections = String(sub) === "true";
  });
}
/* Feingliederung (#707): Zusatzfeld unter dem Buchformular; der Wert wird beim Anlegen in structure.subsections geschrieben. */
function bookSubsectionsExtra(checked){
  return `<div style="margin-top:12px;padding:12px 14px;border:0.5px solid var(--border);border-radius:var(--radius);background:var(--surface-2)">`
    + `<label style="display:flex;align-items:flex-start;gap:8px;font-size:var(--font-14);cursor:pointer"><input type="checkbox" id="gw-sub"${checked ? " checked" : ""} style="margin-top:3px">`
    + `<span><b>Feingliederung</b><br><span style="font-size:var(--font-12);color:var(--text-muted);line-height:1.5">Abschnitte mit Unterabschnitten; je Unterabschnitt ist ein Medium erlaubt (z. B. Reiseführer). Ohne Häkchen bleibt es bei einem Medium je Abschnitt.</span></span></label></div>`;
}
/* ---------- Idee als Einstieg (#1680, Q609) ----------
   Das kleinste, was ein Buch braucht, ist ein Ideentext. Er steht als Feld im Formular (und als Karte oben im Bücherregal, ideen-start-web.js);
   daraus entsteht ein vorläufiger Arbeitstitel (die ersten Wörter, im Formular änderbar) und die Notiz ideen/start.md im neuen Buch (kein Manuskript).
   Erzählstimme, KI-Dienst und Freigabestufe werden hier nicht gefragt: Es gelten die Vorgaben, bis sie gebraucht werden. */
const IDEE_T = {
  de:{h:"Deine Idee", ph:"Worum soll das Buch gehen? Ein paar Sätze genügen, auch lose Gedanken.", note:"Wird als Notiz ideen/start.md im Buch abgelegt. Der Arbeitstitel oben ist nur ein Vorschlag aus den ersten Wörtern.",
    later:" Erzählstimme, KI-Dienst und Freigabestufe fragt GhostWriter erst, wenn du sie brauchst; bis dahin gelten die Vorgaben.", file:"Idee zum Buch", fileNote:"Notiz aus dem Einstieg, kein Manuskript.", saved:" Deine Idee liegt als ideen/start.md im Buch.",
    sugBtn:"Titel und Profil vorschlagen (KI)", sugNotice:"Die Idee geht erst nach Klick an {name}. Kosten: ein kurzer Aufruf; den Betrag zeigt die App danach, soweit der Dienst ihn meldet. Nichts wird gespeichert, bevor du „Anlegen“ klickst.",
    sugNone:"Ohne KI-Verbindung trägst du den Titel selbst ein. Mit einer Verbindung schlägt GhostWriter Titel und Buchprofil aus deiner Idee vor:", sugEmpty:"Schreib zuerst ein paar Worte zu deiner Idee.",
    sugDone:"Vorschlag von {model} übernommen{cost}. Alle Felder und Antworten lassen sich ändern; gespeichert wird erst mit „Anlegen“.", sugFail:"Kein Vorschlag möglich: {why} Du kannst Titel und Profil auch selbst eintragen.", sugBusy:"Vorschlag wird geholt …", sugCost:" (Kosten ≈ {usd} USD)"},
  en:{h:"Your idea", ph:"What is the book about? A few sentences are enough, loose thoughts too.", note:"Saved as the note ideen/start.md in the book. The working title above is only a suggestion from the first words.",
    later:" GhostWriter asks for the narrative voice, AI service and approval level only when you need them; the defaults apply until then.", file:"Idea for the book", fileNote:"Note from the start, not manuscript text.", saved:" Your idea is saved as ideen/start.md in the book.",
    sugBtn:"Suggest title and profile (AI)", sugNotice:"Your idea goes to {name} only after you click. Cost: one short call; the app shows the amount afterwards if the service reports it. Nothing is saved until you click “Create”.",
    sugNone:"Without an AI connection you enter the title yourself. With one, GhostWriter suggests a title and book profile from your idea:", sugEmpty:"Write a few words about your idea first.",
    sugDone:"Suggestion from {model} applied{cost}. Every field and answer can be changed; nothing is saved until “Create”.", sugFail:"No suggestion possible: {why} You can also enter title and profile yourself.", sugBusy:"Getting the suggestion …", sugCost:" (cost ≈ {usd} USD)"}
};
const ideeLang = () => (typeof wizLang === "function" && wizLang() === "en") ? "en" : "de";
const ideeT = () => IDEE_T[ideeLang()];
/* Vorläufiger Arbeitstitel aus dem Ideentext: erster Satz der ersten Zeile, höchstens 6 Wörter und 60 Zeichen, ohne Satzzeichen am Ende; leer, wenn kein Text */
function bookIdeaTitle(text){
  const line = String(text || "").split(/\n/).map(x => x.trim()).find(Boolean) || "";
  const words = line.split(/(?<=[.!?…])\s/)[0].replace(/[„“"«»]/g, "").split(/\s+/).filter(Boolean).slice(0, 6);
  let t = words.join(" ").replace(/[\s.,;:!?…–—-]+$/u, "");
  if (t.length > 60) t = t.slice(0, 60).replace(/\s+\S*$/, "");
  return t;
}
function bookIdeaFile(text){
  const t = ideeT(), body = String(text || "").trim();
  return body ? `# ${t.file}\n\n_${t.fileNote}_\n\n${body}\n` : "";
}
function bookIdeaExtra(idea){
  const t = ideeT(), ready = typeof S.sample === "function";
  let first = null; try { first = typeof gwSofortErste === "function" ? gwSofortErste() : null; } catch (e) {}
  const ai = ready
    ? `<div class="row" style="gap:8px;margin-top:8px;align-items:center"><button class="btn" type="button" id="gw-idea-suggest">${esc(t.sugBtn)}</button></div>`
      + `<p class="dim" style="font-size:var(--font-12);margin:6px 0 0">${esc(t.sugNotice.replace("{name}", (first && first.name) || "KI"))}</p>`
    : `<p class="dim" style="font-size:var(--font-12);margin:8px 0 0">${esc(t.sugNone)} ${typeof gwSofortSetupHtml === "function" ? gwSofortSetupHtml() : "Einstellungen › KI"}</p>`;
  const msg = S.bookIdeaMsg ? `<p role="status" style="font-size:var(--font-12);margin:6px 0 0">${esc(S.bookIdeaMsg)}</p>` : "";
  return `<div style="margin-top:12px;padding:12px 14px;border:0.5px solid var(--border);border-radius:var(--radius);background:var(--surface-2)">`
    + `<label for="gw-idea" style="font-size:var(--font-14)"><b>${esc(t.h)}</b></label>`
    + `<textarea class="in" id="gw-idea" rows="5" style="width:100%;margin-top:6px" placeholder="${esc(t.ph)}">${esc(idea || "")}</textarea>`
    + `<p class="dim" style="font-size:var(--font-12);margin:6px 0 0">${esc(t.note)}</p>${ai}${msg}</div>`;
}
/* KI-Vorschlag aus der Idee (#1680): nur auf Klick, über den gemeinsamen Weg S.sample (ai/sofort-web.js). Der Prompt nennt die erlaubten Werte der
   Auswahlkarten (Zielgruppe, Buchtyp, Sprache); übernommen wird nur, was dazu passt. Es wird nichts gespeichert – das Formular zeigt den Vorschlag,
   gespeichert wird erst mit „Anlegen“. */
const IDEE_SUG_KEYS = [["wizard.4", "audience"], ["wizard.5", "book_type"], ["wizard.6", "language"]];
function bookIdeaPrompt(idea, steps){
  const lines = [];
  for (const [sid, key] of IDEE_SUG_KEYS){
    const q = ((steps || []).find(x => x.id === sid) || {questions:[]}).questions.find(x => x.key === key);
    if (q) lines.push(`- ${key}: ${q.options.map(o => o.value).join(" | ")}${key === "language" ? " (oder anderer Sprachcode wie it)" : ""}`);
  }
  return `Aus der Buchidee unten: schlage einen Arbeitstitel (working_title, höchstens 60 Zeichen), einen Kurztitel (title_short, ein bis zwei Wörter) und das Buchprofil vor. `
    + `Erlaubte Werte, wähle genau einen je Feld, lass ein Feld weg, wenn die Idee nichts hergibt:\n${lines.join("\n")}\n`
    + `Antworte nur mit einem JSON-Objekt mit den Schlüsseln working_title, title_short${IDEE_SUG_KEYS.map(k => ", " + k[1]).join("")}. Erfinde nichts über die Idee hinaus.\n\nIdee:\n${idea}`;
}
function bookIdeaParse(text, steps){
  let o = null; const m = /\{[\s\S]*\}/.exec(String(text || ""));
  try { o = m ? JSON.parse(m[0]) : null; } catch (e) { o = null; }
  if (!o || typeof o !== "object") return null;
  const out = {working_title:String(o.working_title || "").trim().slice(0, 60), title_short:String(o.title_short || "").trim().slice(0, 40), answers:{}};
  for (const [sid, key] of IDEE_SUG_KEYS){
    const q = ((steps || []).find(x => x.id === sid) || {questions:[]}).questions.find(x => x.key === key), v = String(o[key] == null ? "" : o[key]).trim();
    if (!q || !v) continue;
    if (key === "language" ? /^[a-z]{2,3}$/.test(v) : q.options.some(x => x.value === v)) out.answers[sid] = {[key]:v};
  }
  return out.working_title || out.title_short || Object.keys(out.answers).length ? out : null;
}
async function bookIdeaSuggest(){
  const t = ideeT(), el = id => typeof document !== "undefined" && document.getElementById ? document.getElementById(id) : null;
  const idea = String((el("gw-idea") || {}).value || S.bookIdea || "").trim(), cur = {wt:(el("gw-wt") || {}).value || "", sh:(el("gw-short") || {}).value || "", au:(el("gw-author") || {}).value || ""};
  S.bookIdea = idea;
  const sid = String((S.bookForm && S.bookForm.SERIES_ID) || "");   // gewählte Serie bleibt beim Neuaufbau erhalten
  const again = async msg => { S.bookIdeaMsg = msg; S.bookForm = await bookFormData({working_title:cur.wt, title_short:cur.sh, author:cur.au, subsections:S.bookSubsections, series_id:sid}, true); return bookShowForm(S.bookForm); };
  if (!idea) return again(t.sugEmpty);
  if (typeof S.sample !== "function") return again(t.sugFail.replace("{why}", ""));
  busy(t.sugBusy);
  try {
    const steps = await bookWizardSteps();
    const res = await S.sample([{role:"user", content:bookIdeaPrompt(idea, steps)}], {system:"Du hilfst beim Anlegen eines Buchs. Antworte nur mit dem verlangten JSON-Objekt, ohne Text darum.", maxTokens:400});
    const sug = bookIdeaParse(res && res.text, steps);
    if (!sug) return again(t.sugFail.replace("{why}", ideeLang() === "en" ? "the answer could not be read." : "die Antwort ließ sich nicht lesen."));
    for (const [step, a] of Object.entries(sug.answers)){   // schon beantwortete oder übersprungene Karten bleiben unberührt
      if ((S.bookSkip || {})[step]) continue;
      const have = (S.bookAnswers || {})[step] || {}, fresh = {};
      for (const [k, v] of Object.entries(a)){ const h = have[k]; if (h === undefined || h === null || h === "" || (Array.isArray(h) && !h.length)) fresh[k] = v; }
      if (Object.keys(fresh).length) bookWizardApply(step, fresh, false);
    }
    const auto = bookIdeaTitle(idea);   // vorbelegter Titel darf ersetzt werden, ein von Hand geänderter nicht
    const wt = !cur.wt.trim() || cur.wt.trim() === auto ? (sug.working_title || cur.wt) : cur.wt, sh = cur.sh.trim() ? cur.sh : (sug.title_short || cur.sh);
    const usd = res && Number(res.cost) > 0 ? Math.round(Number(res.cost) * 10000) / 10000 : 0;
    S.bookIdeaMsg = t.sugDone.replace("{model}", String((res && res.model) || "KI")).replace("{cost}", usd ? t.sugCost.replace("{usd}", String(usd)) : "");
    S.bookForm = await bookFormData({working_title:wt, title_short:sh, author:cur.au, subsections:S.bookSubsections, series_id:sid}, true);
    return bookShowForm(S.bookForm);
  } catch (e) {
    return again(t.sugFail.replace("{why}", errText(e)));
  }
}
async function bookShowForm(data){
  S.bookSubsections = !!(data && data.SUBSECTIONS);
  const steps = await bookWizardSteps();
  form("buch-anlegen", data, bookIdeaExtra(S.bookIdea) + bookSubsectionsExtra(S.bookSubsections) + bookWizardCard(steps, S.bookAnswers, S.bookSkip));
  if (typeof document === "undefined") return;
  const idea = document.getElementById("gw-idea");
  if (idea) idea.addEventListener("input", () => { S.bookIdea = idea.value; });
  const sug = document.getElementById("gw-idea-suggest");
  if (sug) sug.addEventListener("click", () => bookIdeaSuggest());
  const box = document.getElementById("gw-sub");
  if (box){ S.bookSubsections = box.checked; box.addEventListener("change", () => { S.bookSubsections = box.checked; }); }
}
async function bookFormData(draft, soft){
  draft = draft || {}; const books = (S.lib && S.lib.books) || [], def = await defaultBranch(), man = await bookManifest(def);
  let ser = null, seriesText = "";
  if (draft.series_id){   // Neues Buch in einer Serie (#116): nächste Bandnummer, Autor vom letzten Band
    const sy = await serYaml(`series/${draft.series_id}/series.yml`);
    if (!sy && !soft) throw {message:"Die Serie „" + draft.series_id + "“ ist nicht lesbar (series/" + draft.series_id + "/series.yml)."};
    if (sy){ ser = {id:sy.id || draft.series_id, title:sy.title || draft.series_id, volumes:sy.volumes || []}; seriesText = `Band ${ser.volumes.length + 1} der Serie „${ser.title}“`; }
  }
  let latest = books.filter(b => b.author).sort((a, b) => String(a.updated_at || "").localeCompare(String(b.updated_at || "")));
  if (ser) latest = latest.filter(b => ser.volumes.includes(b.branch)).length ? latest.filter(b => ser.volumes.includes(b.branch)) : latest;
  let profAuthor = ""; try { profAuthor = String((window.jsyaml.load((await getFile("assistant.yml", def, true)).text) || {}).author || ""); } catch (e) {}
  const author = draft.author !== undefined ? draft.author : (latest.length || profAuthor) ? (latest.length && (ser || !profAuthor) ? latest[latest.length - 1].author : profAuthor) : "";
  return Object.assign(base(), {BRANCH_PREFIX:man.prefix, WORKING_TITLE:draft.working_title || "", TITLE_SHORT:draft.title_short || "", AUTHOR:author || "", ERROR_TEXT:draft.error || "",
    SUBSECTIONS:!!draft.subsections,
    SERIES_ID:ser ? ser.id : "", SERIES_TITLE:ser ? ser.title : "", SERIES_VOLUME_NUMBER:ser ? ser.volumes.length + 1 : 0, SERIES_TEXT:seriesText,
    TAKEN:books.map(b => ({TAKEN_SLUG:b.slug || "", TAKEN_BRANCH:b.branch}))});
}
async function bookCreateOpen(data){
  S.from = S.view === "library" || !S.book ? {view:"library"} : here(); S.msg = null; S.bookSubsections = false; S.bookIdea = String((data && data.idea) || ""); S.bookIdeaMsg = "";
  try { S.bookForm = await bookFormData(data); await bookShowForm(S.bookForm); }
  catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; show("library"); }
}
async function bookCreate(d){
  const idea = String(d.idea !== undefined ? d.idea : (typeof document !== "undefined" && document.getElementById && document.getElementById("gw-idea") ? document.getElementById("gw-idea").value : (S.bookIdea || ""))).trim();
  const title = String(d.working_title || "").trim() || bookIdeaTitle(idea), short = String(d.title_short || "").trim() || title, author = String(d.author || "").trim(), sid = String(d.series_id || "").trim();
  const subsections = d.subsections !== undefined ? !!d.subsections : !!S.bookSubsections;
  const again = msg => { S.msg = null; S.bookIdea = idea; return bookFormData({working_title:title, title_short:String(d.title_short || "").trim(), author, series_id:sid, subsections, error:msg}, true).then(bookShowForm); };
  busy("Buch wird angelegt …");
  try {
    needWrite();
    const info = await GW_PORTS.git.repoInfo(S.owner, S.repo);
    if (info && info.permissions && info.permissions.push === false) return again("Dein GitHub-Zugang hat kein Schreibrecht an diesem Repository. Ein Buch lässt sich hier nicht anlegen.");
    if (!title) return again("Arbeitstitel fehlt");
    const def = await defaultBranch(), man = await bookManifest(def);
    const cfgFile = await getFile("ghostwriter.yml", def, true), cfg = window.jsyaml.load(cfgFile.text) || {};
    if ((((cfg.structure || {}).chapters) || []).length) return again("Dieses Repository ist ein einzelnes Buch. Neue Bücher legt man in einer Bibliothek an (Standard-Branch ohne Kapitel).");
    const check = bookNameCheck(man.prefix, short, (S.lib && S.lib.books) || [], await existingBranches());
    let sy = null;
    if (sid){
      sy = await serYaml(`series/${sid}/series.yml`);
      if (!sy) check.taken.push("Die Serie „" + sid + "“ ist nicht lesbar");
      else if ((sy.volumes || []).includes(check.branch)) check.taken.push(`„${check.branch}“ ist schon Band dieser Serie`);
    }
    if (check.taken.length) return again(check.taken.join("; "));
    let cfgText = setProjectFields(cfgFile.text, {working_title:title, title_short:short, author});
    if (subsections) cfgText = setStructureFields(cfgText, {subsections:true});
    const read = bookWizardRead(), wizAnswers = (d && d.answers) || (read && read.answers) || S.bookAnswers || {}, wizSkip = (d && d.skipped) || (read && read.skipped) || S.bookSkip || {};
    const wiz = bookWizardFields(await bookWizardSteps(def), wizAnswers, wizSkip);   // Assistenten-Fragen (#1873): wizard.answer / wizard.skip
    if (wiz.length) cfgText = bookSetFields(cfgText, wiz);
    const files = [{path:"ghostwriter.yml", content:cfgText}];
    if (idea) files.push({path:"ideen/start.md", content:bookIdeaFile(idea)});
    let hasState = true; try { await getFile(".ghostwriter/update.yml", def, true); } catch (e) { hasState = false; }
    if (!hasState) files.push({path:".ghostwriter/update.yml", content:window.jsyaml.dump({upstream:man.upstream, version:man.version, commit:cfgFile.commit || "", updated_at:new Date().toISOString().replace(/\.\d+Z$/, "Z"), skipped_workflows:[]}, {lineWidth:-1})});
    await GW_PORTS.git.createBranch(check.branch, def);
    await GW_PORTS.git.pushFiles(check.branch, files, `Neues Buch angelegt: ${title}`, "library.book.create", {prefixes:["series/", "sources/", "plugins/"], paths:["assistant.yml"]});
    let volume = 0;
    if (sy){   // zweiter Commit auf dem Standard-Branch: nächster Band der Serie
      const vols = (sy.volumes || []).concat([check.branch]); volume = vols.length;
      try { await GW_PORTS.git.pushFiles(def, [{path:`series/${sid}/series.yml`, content:window.jsyaml.dump(Object.assign({}, sy, {volumes:vols}), {lineWidth:-1})}], `Band ${volume} zur Serie „${sy.title || sid}“ hinzugefügt`, "library.book.create"); S.seriesFor = null; }
      catch (e) { volume = -1; S.seriesErr = errText(e); }
    }
    if (S.lib) S.lib.books = ((S.lib.books) || []).concat([{branch:check.branch, title, title_short:short, author, slug:check.slug, status:"setup", work_branch:"ghostwriter/" + check.branch, updated_at:new Date().toISOString()}]);
    S.msg = {kind:volume === -1 ? "warn" : "ok", html:`<b>Neues Buch „${esc(title)}“ angelegt</b> (${esc(check.branch)}).` + (volume > 0 ? ` Es ist Band ${volume} der Serie „${esc(sy.title || sid)}“.` : "")
      + (volume === -1 ? ` Der Eintrag in der Serie ist nicht gelungen: ${esc(S.seriesErr)} Trage das Buch in der Serie nach.` : "")
      + (idea ? ideeT().saved : "") + ideeT().later
      + " Der Einstiegsdialog (Gliederung, Stil) läuft im Chat auf diesem Buch. Im Bücherregal steht es als „im Aufbau“; „Neu laden“ holt es von GitHub, sobald die Action „Bücherregal aktualisieren“ gelaufen ist."};
    S.bookSubsections = false; S.bookAnswers = {}; S.bookSkip = {}; S.bookIdea = ""; S.bookIdeaMsg = ""; S.from = null; return show("library");
  } catch (e) {
    if (e && e.status === 422 && /Reference already exists/i.test(e.message || "")) return again("Branch gibt es schon (inzwischen angelegt).");
    S.msg = {kind:"err", html:"<b>Nicht angelegt.</b> " + esc(errText(e))}; S.from = {view:"library"}; return show("library");
  }
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"library.book.create.open": data => bookCreateOpen(data), "library.book.create": data => bookCreate(data || {}),
  "wizard.answer": data => bookWizardAction(data || {}, false), "wizard.skip": data => bookWizardAction(data || {}, true)});
