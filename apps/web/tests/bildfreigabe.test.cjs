// Bildfreigabe in der Web-App (#1894): approvalState/approve kennen `kind: "image"` wie der Chat (START.md, „Illustrationen“ 7):
// `status: approved` in der Bildbeschreibung, Eintrag `kind: image` in approvals.yml, Zurücknehmen ebenso. Aufruf: node apps/web/tests/bildfreigabe.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const H1 = "a".repeat(40);
const IMG1 = "id: img-0001-hund\nsection_id: sec-1\nfile: img-0001-hund.png\ncaption: Der Hund\nalt: Ein brauner Hund\nstatus: draft\nai_generated: true\nsource: chat\nwidth_px: 800\nheight_px: 600\n";
const IMG2 = "id: img-0002-katze\nsection_id: sec-1\nfile: img-0002-katze.jpg\ncaption: Die Katze\nstatus: approved\nai_generated: false\nsource: own\nwidth_px: 2000\nheight_px: 1500\n";
const IMG4 = "id: img-0004-fehlt\nsection_id: sec-1\nfile: img-0004-fehlt.png\ncaption: Ohne Datei\nstatus: draft\nai_generated: false\nsource: own\n";
const IMG3 = "id: img-0003-plan\nsection_id: mat-widmung\nfile: img-0003-plan.png\ncaption: Der Plan\nstatus: draft\nai_generated: false\nsource: own\nwidth_px: 1800\nheight_px: 1200\n";
const SEC = "---\nid: sec-1\nstatus: planned\napprovals:\n  writing: false\n  section: false\n---\n\n## Ziel des Abschnitts\n\nZ.\n\n## Kurzbeschreibung\n\nK.\n\n## Manuskript\n\nText.\n";
const APPROVALS = "entries:\n  - kind: section\n    id: sec-1\n    action: granted\n    at: \"2026-12-01T10:00:00+01:00\"\n    by: \"peter\"\n    commit: " + H1 + "\n";
const CFG = {structure:{chapters:[{id:"ch-1", path:"chapters/01", sections:[{id:"sec-1", title:"Anfang", path:"chapters/01/sections/01.md"}]}],
  front_matter:[{id:"mat-widmung", title:"Widmung", path:"matter/widmung.md"}]}, images:{credit_in_imprint:true}, workflow:{}};
function fixture(){
  return {"chapters/01/sections/01.md":SEC, "chapters/01/images/sec-1/img-0001-hund.yml":IMG1, "chapters/01/images/sec-1/img-0001-hund.png":"binär",
    "chapters/01/images/sec-1/img-0002-katze.yml":IMG2, "chapters/01/images/sec-1/img-0004-fehlt.yml":IMG4,
    "matter/images/mat-widmung/img-0003-plan.yml":IMG3, "matter/images/mat-widmung/img-0003-plan.png":"binär", "approvals.yml":APPROVALS};
}
function make(files, cfg){
  files = Object.assign({}, files);
  const calls = [], shown = [], forms = [], reads = [];
  const ctx = {S:{owner:"o", repo:"r", readRef:"buch/test", head:H1, login:"peter", cfg:cfg || CFG, book:{branch:"buch/test"}, files:new Map(),
      struct:(cfg || CFG).structure.chapters, role:null, view:"project", imgSec:null}, window:{}, console, Date, setTimeout,
    esc:String, errText:e => e.message, busy(){}, base:() => ({}), crumbs(){}, shortTitle:() => "Kurz",
    getFile:async (p, ref) => { reads.push(p); if (!(p in files)) throw {message:"nf: " + p, status:404}; return {text:files[p], sha:"sha-" + p}; },
    listDir:async d => Object.keys(files).filter(k => k.startsWith(d + "/")).map(k => ({name:k.slice(d.length + 1), path:k})),
    pool:async (items, n, fn) => Promise.all(items.map(x => fn(x).catch(() => null))),
    prepareWork:async () => "ghostwriter/buch/test", loadBookData:async ref => { ctx.S.readRef = ref; ctx.S.files.clear(); },
    commit:async (fs_, message, opts) => { calls.push({files:fs_.map(f => f.path), message, action:opts && opts.action});
      if (!fs_.length) return {nothing:true}; fs_.forEach(f => { files[f.path] = f.content; }); return {pr:{number:7, url:"u"}}; },
    savedMsg:(what, r) => r.nothing ? {kind:"info", html:"Keine Änderungen"} : {kind:"ok", html:what}, failMsg:e => ({kind:"err", html:e.message}),
    renumber:async () => {}, show:(v, a) => shown.push({show:v, a}),
    widget:(n, d) => forms.push({n, d}), $:() => ({}), msgBox:() => "", gwRender(){}, patchRun(){}, GW_PORTS:{git:{me:async () => "peter"}}};
  vm.createContext(ctx); vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = vm.runInContext("jsyaml", ctx); ctx.window.scrollTo = () => {};
  const s01 = read("shared/s01-kern.js"), s03 = read("shared/s03-abschnittsdateien.js"), s09 = read("shared/s09-schreiben.js");
  vm.runInContext([/const MARKER_RE = .*\n/.exec(s01)[0], /function front\(t\)\{.*\n/.exec(s03)[0], /function part\(.*\n/.exec(s03)[0], /const msOf = .*\n/.exec(s03)[0],
    /function words\(t\)\{.*\n/.exec(s03)[0], /const fmtNum = .*\n/.exec(s03)[0], /const chapters = .*\n/.exec(s03)[0],
    /const allSecs = .*\n/.exec(s03)[0], /function fmSet\(text, key, value\)\{[\s\S]*?\n\}\n/.exec(s09)[0], /const yq = .*\n/.exec(s09)[0], /function changed\(.*\n/.exec(s09)[0]].join(""), ctx);
  vm.runInContext(read("shared/s19-rollen.js") + "\n" + read("shared/s10-freigaben.js") + "\n" + read("shared/s08-aktionen.js")
    + "\nthis.api = {approvalState, approvalData, approve, imgStatusSet, imgBookFolders, imgApprovalFind, act, teamRole};", ctx);
  return {ctx, calls, files, shown, forms, reads};
}
const Y = (ctx, t) => ctx.window.jsyaml.load(t);
const J = x => JSON.parse(JSON.stringify(x));
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/;
(async () => {
  // ---------- Prüfpunkte wie render_view.py approval-image: Größe, Unterschrift, Alternativtext, KI-Hinweis ----------
  let t = make(fixture());
  let st = await t.ctx.api.approvalState({kind:"image", section_id:"img-0001-hund"});
  assert.equal(st.kind, "image"); assert.equal(st.revoke, false);
  assert.equal(st.v.target, "img-0001-hund"); assert.equal(st.v.label, "Bild „Der Hund“");
  assert.equal(st.v.title, "Bild freigeben"); assert.equal(st.v.button, "Freigeben", "„Freigeben“ nur beim Bild (#292)");
  assert.equal(st.v.path, "chapters/01/images/sec-1/img-0001-hund.yml");
  assert.equal(st.checks.filter(c => c.CHECK_STATE === "block").length, 0, "Entwurf lässt sich freigeben");
  assert.ok(st.checks.some(c => c.CHECK_STATE === "warn" && /800 px/.test(c.CHECK_TEXT)), "800 px ist ein Hinweis, kein Hindernis");
  assert.ok(st.checks.some(c => /Bildunterschrift vorhanden/.test(c.CHECK_TEXT)));
  assert.ok(st.checks.some(c => /Alternativtext vorhanden/.test(c.CHECK_TEXT)));
  assert.ok(st.checks.some(c => /Impressum nennt das/.test(c.CHECK_TEXT)));
  assert.match(st.v.effect, /nächste Auflage/);
  // Vorlage freigabe-bestaetigen: APPROVAL_KIND, Ziel, Knopf
  const data = await t.ctx.api.approvalData({kind:"image", section_id:"img-0001-hund"});
  assert.equal(data.APPROVAL_KIND, "image"); assert.equal(data.TARGET_ID, "img-0001-hund"); assert.equal(data.APPROVAL_BUTTON, "Freigeben");
  assert.equal(data.TARGET_LABEL, "Bild „Der Hund“"); assert.equal(data.APPROVAL_REVOKE, ""); assert.equal(data.HEAD_SHORT, "aaaaaaa");
  // Hindernisse: schon freigegeben, Bilddatei fehlt
  st = await t.ctx.api.approvalState({kind:"image", section_id:"img-0002-katze"});
  assert.ok(st.checks.some(c => c.CHECK_STATE === "block" && /bereits freigegeben/.test(c.CHECK_TEXT)));
  st = await t.ctx.api.approvalState({kind:"image", section_id:"img-0004-fehlt"});
  assert.ok(st.checks.some(c => c.CHECK_STATE === "block" && /Bilddatei fehlt/.test(c.CHECK_TEXT)), "ohne Bilddatei keine Freigabe");
  // Zurücknehmen: eigener Knopf, hindert ohne Freigabe
  st = await t.ctx.api.approvalState({kind:"image", section_id:"img-0001-hund", revoke:true});
  assert.equal(st.v.title, "Bildfreigabe zurücknehmen"); assert.equal(st.v.button, "Zurücknehmen");
  assert.ok(st.checks.some(c => c.CHECK_STATE === "block" && /nicht freigegeben/.test(c.CHECK_TEXT)));
  // Bild im Vor- und Nachspann: ohne offene Bilder-Ansicht im ganzen Buch gefunden (wie all_images in scripts/images.py)
  t.ctx.S.imgSec = null;
  st = await t.ctx.api.approvalState({kind:"image", section_id:"img-0003-plan"});
  assert.equal(st.v.path, "matter/images/mat-widmung/img-0003-plan.yml"); assert.equal(st.v.secId, "mat-widmung");
  // unbekannte und ungültige Kennung: klare Meldung statt Absturz
  await assert.rejects(t.ctx.api.approvalState({kind:"image", section_id:"img-9999-weg"}), e => /nicht gefunden/.test(e.message));
  await assert.rejects(t.ctx.api.approvalState({kind:"image", section_id:"bild-x"}), e => /ungültig/.test(e.message));
  assert.doesNotMatch(read("shared/s10-freigaben.js"), /gibt es in dieser App noch nicht/, "Übergangsmeldung entfällt");

  // ---------- Freigeben: status: approved und Protokoll wie im Chat ----------
  t = make(fixture()); t.ctx.S.imgSec = "sec-1";
  await t.ctx.api.approve({kind:"image", section_id:"img-0001-hund", expected_head_sha:H1});
  assert.equal(t.calls.length, 1); assert.equal(t.calls[0].action, "approval.confirm");
  assert.equal(t.calls[0].message, "Bild „Der Hund“ freigegeben", "Commit-Nachricht wie START.md, „Illustrationen“ 7");
  assert.deepEqual(J(t.calls[0].files), ["chapters/01/images/sec-1/img-0001-hund.yml", "approvals.yml"], "nur Bildbeschreibung und Protokoll");
  assert.equal(t.files["chapters/01/images/sec-1/img-0001-hund.yml"], IMG1.replace("status: draft", "status: approved"), "nur die Statuszeile ändert sich");
  assert.deepEqual(Object.assign({}, Y(t.ctx, t.files["chapters/01/images/sec-1/img-0001-hund.yml"])), {id:"img-0001-hund", section_id:"sec-1", file:"img-0001-hund.png",
    caption:"Der Hund", alt:"Ein brauner Hund", status:"approved", ai_generated:true, source:"chat", width_px:800, height_px:600});
  const prot = Y(t.ctx, t.files["approvals.yml"]).entries;
  assert.equal(prot.length, 2, "Eintrag wird angehängt, nie geändert");
  assert.deepEqual(Object.assign({}, prot[0]), J(Y(t.ctx, APPROVALS).entries[0]), "bestehender Eintrag bleibt");
  assert.equal(prot[1].kind, "image"); assert.equal(prot[1].id, "img-0001-hund"); assert.equal(prot[1].action, "granted");
  assert.equal(prot[1].by, "peter"); assert.equal(prot[1].commit, H1); assert.match(prot[1].at, ISO);
  assert.equal(prot[1].note, undefined, "kein content_sha256 beim Bild");
  assert.equal(t.ctx.S.msg.kind, "ok"); assert.match(t.ctx.S.msg.html, /Bild „Der Hund“ freigegeben/);
  assert.deepEqual(t.shown.at(-1), {show:"images", a:"sec-1"}, "zurück zu den Bildern des Abschnitts");

  // ---------- Zurücknehmen: status: draft und eigener Protokolleintrag ----------
  t = make(fixture()); t.ctx.S.imgSec = "sec-1";
  await t.ctx.api.approve({kind:"image", section_id:"img-0002-katze", revoke:true, expected_head_sha:H1});
  assert.equal(t.files["chapters/01/images/sec-1/img-0002-katze.yml"], IMG2.replace("status: approved", "status: draft"));
  const back = Y(t.ctx, t.files["approvals.yml"]).entries.at(-1);
  assert.deepEqual(J([back.kind, back.id, back.action]), ["image", "img-0002-katze", "revoked"]); assert.match(back.at, ISO);
  assert.equal(t.calls[0].message, "Bild „Die Katze“: Freigabe zurückgenommen");
  assert.match(t.ctx.S.msg.html, /Freigabe zurückgenommen/);

  // ---------- Hindernis hält den Commit zurück; geänderter Stand ebenso ----------
  t = make(fixture());
  await t.ctx.api.approve({kind:"image", section_id:"img-0002-katze", expected_head_sha:H1});
  assert.equal(t.calls.length, 0, "bereits freigegeben: nichts geschrieben");
  assert.equal(t.ctx.S.msg.kind, "err"); assert.match(t.ctx.S.msg.html, /bereits freigegeben/);
  await t.ctx.api.approve({kind:"image", section_id:"img-0001-hund", expected_head_sha:"b".repeat(40)});
  assert.equal(t.calls.length, 0, "fremder Kopf: nichts geschrieben");
  assert.match(t.ctx.S.msg.html, /Stand hat sich geändert/);

  // ---------- Nur die Statuszeile: Kommentar bleibt, fehlende Zeile wird ergänzt ----------
  assert.equal(t.ctx.api.imgStatusSet("id: x\nstatus: draft  # offen\n", "approved"), "id: x\nstatus: approved  # offen\n");
  assert.equal(t.ctx.api.imgStatusSet("id: x\ncaption: y\n", "approved"), "id: x\ncaption: y\nstatus: approved\n");

  // ---------- Regression: Abschnittsfreigabe unverändert ----------
  t = make(fixture());
  st = await t.ctx.api.approvalState({kind:"writing", section_id:"sec-1"});
  assert.equal(st.v.title, "Schreiben erlauben"); assert.equal(st.v.button, "Schreiben erlauben");
  await t.ctx.api.approve({kind:"writing", section_id:"sec-1", expected_head_sha:H1});
  assert.match(t.files["chapters/01/sections/01.md"], /approvals:\n {2}writing: true/);
  assert.match(t.files["chapters/01/sections/01.md"], /status: writing/);
  assert.equal(Y(t.ctx, t.files["approvals.yml"]).entries.at(-1).kind, "writing");
  assert.equal(t.shown.at(-1).show, "project", "zurück zur Ausgangsansicht");
  // ---------- Weg der Oberfläche: Knopf „Freigeben“ → Bestätigung → Freigabe → zurück zu den Bildern ----------
  t = make(fixture()); t.ctx.S.view = "images"; t.ctx.S.imgSec = "sec-1";
  await t.ctx.api.act({action:"approval.open", data:{kind:"image", section_id:"img-0001-hund"}});
  assert.equal(t.forms.length, 1, "der Knopf öffnet die Bestätigung"); assert.equal(t.forms[0].n, "freigabe-bestaetigen");
  assert.equal(t.forms[0].d.APPROVAL_KIND, "image"); assert.equal(t.forms[0].d.APPROVAL_BUTTON, "Freigeben");
  assert.equal(t.forms[0].d.TARGET_ID, "img-0001-hund"); assert.equal(t.forms[0].d.APPROVAL_REVOKE, "");
  assert.equal(t.calls.length, 0, "das Öffnen schreibt nichts");
  await t.ctx.api.act({action:"approval.confirm", data:{kind:"image", section_id:"img-0001-hund", expected_head_sha:H1}});
  assert.equal(t.calls.length, 1); assert.equal(t.calls[0].message, "Bild „Der Hund“ freigegeben");
  assert.deepEqual(J([...new Set(t.reads.filter(p => p.includes("/images/")))]), ["chapters/01/images/sec-1/img-0001-hund.yml"],
    "aus der Bilder-Ansicht genügt der Ordner des Abschnitts, kein Durchsuchen des Buchs");
  assert.deepEqual(J(t.shown.at(-1)), {show:"images", a:"sec-1"}, "nach der Freigabe wieder bei den Bildern");
  // Rolle (#762): Bearbeiter ohne Freigaberecht bekommt keine Bildfreigabe angeboten
  t = make(fixture()); t.ctx.S.imgSec = "sec-1";
  t.ctx.S.role = t.ctx.api.teamRole({team:[{github:"anna", role:"editor", name:"Anna"}]}, "anna", true);
  await t.ctx.api.act({action:"approval.open", data:{kind:"image", section_id:"img-0001-hund"}});
  assert.equal(t.forms.length, 0, "keine Bestätigung ohne Freigaberecht"); assert.equal(t.ctx.S.msg.kind, "warn");
  assert.match(t.ctx.S.msg.html, /nur Freigabeberechtigte/);
  await t.ctx.api.act({action:"approval.confirm", data:{kind:"image", section_id:"img-0001-hund", expected_head_sha:H1}});
  assert.equal(t.calls.length, 0, "auch die Bestätigung selbst wird abgewiesen");
  console.log("bildfreigabe.test.cjs: alle Prüfungen bestanden");
})().catch(e => { console.error(e); process.exit(1); });
