// Einstellungen › Antworten: Auswahl „Standard“, „Kurz und klar“ (#698) und „Vorlesbar“ (#1826). Aufruf: node apps/web/tests/antworten.test.cjs
// Mit GW_ANS_CASES=<datei.json> (test_app_web.py) prüft er zusätzlich gegen Skills, die scripts/assistant.py erzeugt hat.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
(async () => {
  const listeners = {}, html = {setans:{textContent:""}}, pushed = [];
  const files = {"assistant.yml":"repo: o/r\nskill: peter-auf-r\nanswers: einfach\n", "library.json":"{}",
    ".claude/skills/peter-auf-r/SKILL.md":"---\nname: x\n---\n<!-- python scripts/assistant.py . skill -->\n- Darstellungsmodus in Claude: Widget.\n- Antwortmodus: einfach als Standard.\n\n<!-- Eigene Ergänzungen: bleiben -->\n- Antwortmodus: eigen\n<!-- Ende -->\n"};
  const jsyaml = {load: t => Object.fromEntries(t.split("\n").filter(Boolean).map(l => l.split(": ")))};
  const ctx = {S:{owner:"o", repo:"r"}, window:{jsyaml}, $: id => html[id], esc: String, errText: e => e.message, console,
    document:{addEventListener: (n, f) => { listeners[n] = f; }},
    GW_PORTS:{git:{getFile: async p => { if (!(p in files)) throw {status:404, message:"nf"}; return {text:files[p]}; }}},
    commitDefault: async (fl, msg, act) => { pushed.push({fl, msg, act}); fl.forEach(f => { files[f.path] = f.content; }); }};
  vm.createContext(ctx);
  vm.runInContext(read("web/antworten-web.js") + "\nthis.api = {ansYaml, ansSkill, ansData, ansCard, ansSave, ANS_LINES};", ctx);
  const A = ctx.api;
  // assistant.yml: setzen, ersetzen, unbekannter Wert fällt auf Standard zurück
  assert.equal(A.ansYaml("repo: o/r\n", "kurz-und-klar"), "repo: o/r\nanswer_style: kurz-und-klar\n");
  assert.equal(A.ansYaml("repo: o/r\nanswer_style: kurz-und-klar\nx: 1\n", "vorlesbar"), "repo: o/r\nanswer_style: vorlesbar\nx: 1\n");
  assert.equal(A.ansYaml("repo: o/r\nanswer_style: vorlesbar\n", "standard"), "repo: o/r\nanswer_style: standard\n");
  assert.equal(A.ansYaml("repo: o/r\n", "irgendwas"), "repo: o/r\nanswer_style: standard\n");
  // Skill: nach dem Antwortmodus einfügen, eigene Ergänzungen unberührt, Rückweg ergibt das Original
  const sk = files[".claude/skills/peter-auf-r/SKILL.md"];
  const kurz = A.ansSkill(sk, "kurz-und-klar"), vor = A.ansSkill(sk, "vorlesbar");
  assert.match(kurz, /Antwortmodus: einfach als Standard\.\n- Antwortstil „Kurz und klar“/);
  assert.match(vor, /Antwortmodus: einfach als Standard\.\n- Antwortstil „Vorlesbar“/);
  assert.match(vor, /docs\/QUALITAETSSICHERUNG\.md/);
  assert.doesNotMatch(vor, /ghostwriter-kurz-und-klar/);
  assert.equal(kurz.split(A.ANS_LINES["kurz-und-klar"]).length, 2, "Zeile genau einmal");
  assert.equal(A.ansSkill(kurz, "kurz-und-klar"), kurz, "zweimal ein = einmal ein");
  assert.equal(A.ansSkill(vor, "vorlesbar"), vor, "zweimal vorlesbar = einmal vorlesbar");
  assert.equal(A.ansSkill(kurz, "vorlesbar"), vor, "Wechsel ersetzt die Stilzeile");
  assert.equal(A.ansSkill(vor, "kurz-und-klar"), kurz, "Rückweg ersetzt die Stilzeile");
  assert.equal(A.ansSkill(kurz, "standard"), sk);
  assert.equal(A.ansSkill(vor, "standard"), sk);
  assert.equal(A.ansSkill("von Hand", "vorlesbar"), null, "von Hand geschriebener Skill wird nicht angefasst");
  // Ansicht und Speichern: ein Commit mit beiden Dateien
  let d = await A.ansData(); assert.equal(d.state, "ok"); assert.equal(d.style, "standard");
  assert.match(A.ansCard(d), /Vorlesbar/); assert.match(A.ansCard(d), /Kurz und klar/); assert.doesNotMatch(A.ansCard(d), /disabled/);
  assert.equal(await A.ansSave("vorlesbar"), true);
  assert.equal(pushed.length, 1); assert.equal(pushed[0].act, "assistant.profile.save"); assert.match(pushed[0].msg, /Vorlesbar/);
  assert.equal(JSON.stringify(pushed[0].fl.map(f => f.path)), JSON.stringify(["assistant.yml", ".claude/skills/peter-auf-r/SKILL.md"]));
  assert.match(files["assistant.yml"], /answer_style: vorlesbar/);
  assert.match(files[".claude/skills/peter-auf-r/SKILL.md"], /Antwortstil „Vorlesbar“/);
  assert.equal(await A.ansSave("vorlesbar"), false, "schon so eingestellt: kein Commit"); assert.equal(pushed.length, 1);
  assert.equal(await A.ansSave("kurz-und-klar"), true); assert.equal(pushed.length, 2);
  assert.match(files["assistant.yml"], /answer_style: kurz-und-klar/);
  assert.doesNotMatch(files[".claude/skills/peter-auf-r/SKILL.md"], /Antwortstil „Vorlesbar“/);
  // Auswahl im Browser: Änderung speichert, Fehler setzt zurück
  const sel = {dataset:{act:"set-answer-style", current:"kurz-und-klar"}, value:"vorlesbar", disabled:false};
  await listeners.change({target:sel}); assert.equal(pushed.length, 3); assert.match(html.setans.textContent, /Vorlesbar/);
  assert.equal(await A.ansSave("standard"), true); assert.equal(pushed.length, 4);
  assert.doesNotMatch(files["assistant.yml"], /answer_style: (kurz-und-klar|vorlesbar)/);
  assert.doesNotMatch(files[".claude/skills/peter-auf-r/SKILL.md"], /Antwortstil „(Kurz und klar|Vorlesbar)“/);
  // ohne Profil, Einzelbuch, von Hand: ausgegraut mit Grund
  const yml = files["assistant.yml"]; delete files["assistant.yml"];
  d = await A.ansData(); assert.equal(d.state, "none"); assert.match(A.ansCard(d), /disabled/); assert.match(A.ansCard(d), /Profil/);
  files["assistant.yml"] = yml; delete files["library.json"];
  d = await A.ansData(); assert.equal(d.state, "single"); assert.match(d.why, /Einzelbuch/);
  await assert.rejects(A.ansSave("vorlesbar"), e => /Einzelbuch/.test(e.message));
  files["library.json"] = "{}"; files[".claude/skills/peter-auf-r/SKILL.md"] = "von Hand";
  d = await A.ansData(); assert.equal(d.state, "handwritten");
  sel.value = "vorlesbar"; await listeners.change({target:sel}); assert.equal(sel.value, "kurz-und-klar", "Fehler: Auswahl zurück"); assert.match(html.setans.textContent, /Nicht gespeichert/);
  // Abgleich mit scripts/assistant.py (Fälle aus test_app_web.py): Ergebnis = vom Skript erzeugter Skill
  if (process.env.GW_ANS_CASES){
    const cases = JSON.parse(fs.readFileSync(process.env.GW_ANS_CASES, "utf8"));
    for (const c of cases){
      assert.equal(A.ansSkill(c.off, c.style), c.on, c.name + ": ein");
      assert.equal(A.ansSkill(c.on, "standard"), c.off, c.name + ": aus");
      assert.equal(A.ansSkill(A.ansSkill(c.off, "kurz-und-klar"), c.style), c.on, c.name + ": Wechsel");
    }
    console.log(`antworten.test.cjs: ${cases.length} Fälle gegen assistant.py`);
  }
  console.log("antworten.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
