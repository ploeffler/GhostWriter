// Einstellungen › Antworten: Schalter „Kurz und klar“ (#698). Aufruf: node apps/web/tests/antworten.test.cjs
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
  vm.runInContext(read("web/antworten-web.js") + "\nthis.api = {ansYaml, ansSkill, ansData, ansCard, ansSave, ANS_LINE};", ctx);
  const A = ctx.api;
  // assistant.yml: setzen, ersetzen
  assert.equal(A.ansYaml("repo: o/r\n", true), "repo: o/r\nanswer_style: kurz-und-klar\n");
  assert.equal(A.ansYaml("repo: o/r\nanswer_style: kurz-und-klar\nx: 1\n", false), "repo: o/r\nanswer_style: standard\nx: 1\n");
  // Skill: nach dem Antwortmodus einfügen, eigene Ergänzungen unberührt, Rückweg ergibt das Original
  const sk = files[".claude/skills/peter-auf-r/SKILL.md"], on = A.ansSkill(sk, true);
  assert.match(on, /Antwortmodus: einfach als Standard\.\n- Antwortstil „Kurz und klar“/);
  assert.equal(on.split(A.ANS_LINE).length, 2, "Zeile genau einmal");
  assert.equal(A.ansSkill(on, true), on, "zweimal ein = einmal ein");
  assert.equal(A.ansSkill(on, false), sk);
  assert.equal(A.ansSkill("von Hand", true), null, "von Hand geschriebener Skill wird nicht angefasst");
  // Ansicht und Speichern: ein Commit mit beiden Dateien
  let d = await A.ansData(); assert.equal(d.state, "ok"); assert.equal(d.on, false);
  assert.match(A.ansCard(d), /Kurz und klar/); assert.doesNotMatch(A.ansCard(d), /disabled/);
  assert.equal(await A.ansSave(true), true);
  assert.equal(pushed.length, 1); assert.equal(pushed[0].act, "assistant.profile.save");
  assert.equal(JSON.stringify(pushed[0].fl.map(f => f.path)), JSON.stringify(["assistant.yml", ".claude/skills/peter-auf-r/SKILL.md"]));
  assert.match(files["assistant.yml"], /answer_style: kurz-und-klar/);
  assert.equal(await A.ansSave(true), false, "schon so eingestellt: kein Commit"); assert.equal(pushed.length, 1);
  // Schalter im Browser: Änderung speichert, Fehler setzt zurück
  const box = {dataset:{act:"set-answer-style"}, checked:false, disabled:false};
  await listeners.change({target:box}); assert.equal(pushed.length, 2); assert.match(html.setans.textContent, /Standard-Antwortstil/);
  // ohne Profil, Einzelbuch, von Hand: ausgegraut mit Grund
  const yml = files["assistant.yml"]; delete files["assistant.yml"];
  d = await A.ansData(); assert.equal(d.state, "none"); assert.match(A.ansCard(d), /disabled/); assert.match(A.ansCard(d), /Profil/);
  files["assistant.yml"] = yml; delete files["library.json"];
  d = await A.ansData(); assert.equal(d.state, "single"); assert.match(d.why, /Einzelbuch/);
  await assert.rejects(A.ansSave(true), e => /Einzelbuch/.test(e.message));
  files["library.json"] = "{}"; files[".claude/skills/peter-auf-r/SKILL.md"] = "von Hand";
  d = await A.ansData(); assert.equal(d.state, "handwritten");
  box.checked = true; await listeners.change({target:box}); assert.equal(box.checked, false, "Fehler: Schalter zurück"); assert.match(html.setans.textContent, /Nicht gespeichert/);
  // Abgleich mit scripts/assistant.py (Fälle aus test_app_web.py): Ergebnis = vom Skript erzeugter Skill
  if (process.env.GW_ANS_CASES){
    const cases = JSON.parse(fs.readFileSync(process.env.GW_ANS_CASES, "utf8"));
    for (const c of cases){
      assert.equal(A.ansSkill(c.off, true), c.on, c.name + ": ein");
      assert.equal(A.ansSkill(c.on, false), c.off, c.name + ": aus");
    }
    console.log(`antworten.test.cjs: ${cases.length} Fälle gegen assistant.py`);
  }
  console.log("antworten.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
