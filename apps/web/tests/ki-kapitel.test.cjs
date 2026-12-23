// Kapitelüberarbeitung mit KI (#1870, Teil C): Vorschlag zuerst, Änderungspaket erst nach Bestätigung.
// Die Dienste sind nachgebildet: kein Modellaufruf, kein Schlüssel, kein Netz.
// Aufruf: node apps/web/tests/ki-kapitel.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const lies = f => fs.readFileSync(path.join(WEB, "..", f), "utf8");
// s03 liefert msOf/part; commit, savedMsg und roleWhy sind hier nachgebildet, damit kein Netz und kein Git nötig ist.
const s03 = lies("shared/s03-abschnittsdateien.js"), modul = lies("web/ki-kapitel-web.js");

const KAP1 = "Der Regen fiel seit dem Morgen. Sie ging zum Fenster und schwieg.";
const KAP2 = "Am nächsten Tag war der Himmel klar. Er sagte kein Wort.";
const datei = (id, text) => `---\nid: ${id}\nstatus: writing\n---\n\n# ${id}\n\n## Manuskript\n\n${text}\n`;

function make(o){
  o = o || {};
  const commits = [], starts = [], renders = [];
  let statusFolge = (o.status || []).slice();
  const files = new Map([
    ["buch/x|kapitel/01/a.md", {text:datei("sec-a", o.a === undefined ? KAP1 : o.a)}],
    ["buch/x|kapitel/01/b.md", {text:datei("sec-b", o.b === undefined ? KAP2 : o.b)}],
    ["buch/x|kapitel/01/c.md", {text:datei("sec-c", o.c === undefined ? "" : o.c)}]
  ]);
  const strukt = [{id:"ch-01", title:"Erstes Kapitel", sections:[
    {id:"sec-a", title:"Der Brief", path:"kapitel/01/a.md"},
    {id:"sec-b", title:"Die Antwort", path:"kapitel/01/b.md"},
    {id:"sec-c", title:"Der Nachklang", path:"kapitel/01/c.md"}
  ]}];
  const box = {innerHTML:""};
  const ctx = {
    console, Promise, Object, String, Number, Date, Array, RegExp, Error, JSON, Math, Set, setTimeout,
    esc:s => String(s == null ? "" : s),
    document:{addEventListener(){}, getElementById:id => (id === "ki-kap-status" ? box : null)},
    S:{book:{branch:"buch/x", title:"Ein Buch"}, struct:strukt, files,
      cfg:{project:{title:"Ein Buch"}}, readRef:"buch/x", msg:null},
    chapters:() => strukt,
    cached:p => files.get("buch/x|" + p),
    KI:{chapter:""},
    kiOptions:(items, sel) => items.map(([v, l]) => `<option value="${v}">${l}</option>`).join(""),
    kiChapterOptions:() => [["1", "1. Erstes Kapitel"]],
    kiView:async () => { renders.push(1); },
    roleWhy:() => o.rolleGrund || "",
    kiAccessList:() => (o.verbindungen === undefined ? [{id:"anthropic", enabled:true, type:"anthropic"}] : o.verbindungen),
    budgetEigener:row => String((row && row.type) || "") === "openai_compatible",
    ohConsentOk:() => (o.consent === undefined ? true : o.consent),
    errText:e => String((e && e.message) || e),
    savedMsg:what => ({kind:"ok", html:what}),
    commit:async (files2, message, opts) => { commits.push({files:files2, message, opts}); return {pr:{number:9, url:"https://example/pr/9"}}; },
    GW_PORTS:{ai:{
      start:async (prompt, opts) => {
        starts.push({prompt, opts});
        if (o.onStart) o.onStart(starts.length);
        if (o.startFehler) throw o.startFehler;
        return "lauf-" + starts.length;
      },
      status:async () => (statusFolge.length ? statusFolge.shift() : {state:"done", text:"Antwort ist da."}),
      result:async id => (o.result ? o.result(id) : {text:o.antwort ? o.antwort(id) : id.replace("lauf-", "Überarbeitet: ") + " sauber.", model:"claude-haiku-5-5"})
    }}
  };
  vm.createContext(ctx);
  vm.runInContext(s03, ctx);
  Object.assign(ctx, ctx);   // Stubs oben gelten schon; die gemeinsamen Teile brauchen sie nicht
  vm.runInContext(modul, ctx);
  vm.runInContext("this.api = {kiKapitelGrund, kiKapitelDienste, kiKapitelPlan, kiKapitelAuftrag, kiKapitelStart, kiKapitelStartForm, kiKapitelPaket, kiKapitelVerwerfen, kiKapitelPanel, kiKapitelStatusHtml, kiKapitelOffen, KI_KAP, setWarte:ms => { KI_KAP_WARTE_MS = ms; }};", ctx);
  ctx.api.setWarte(1);
  return {api:ctx.api, ctx, commits, starts, box, renders};
}

(async () => {
  // 1. Voraussetzungen im Klartext: Buch, Schreibrecht, direkte Verbindung, Zustimmung.
  assert.equal(make({}).api.kiKapitelGrund(), "", "mit Verbindung und Rechten startet es");
  assert.match(make({rolleGrund:"Du hast in diesem Buch nur Leserechte (Rolle Leser)."}).api.kiKapitelGrund(), /Leserechte/);
  assert.match(make({verbindungen:[]}).api.kiKapitelGrund(), /Keine KI-Verbindung/);
  assert.match(make({verbindungen:[{id:"openhands", enabled:true, type:"openhands"}]}).api.kiKapitelGrund(), /direkte KI-Verbindung/);
  assert.match(make({consent:false}).api.kiKapitelGrund(), /Zustimmung/);
  assert.equal(make({consent:false, verbindungen:[{id:"compat-2", enabled:true, type:"openai_compatible"}]}).api.kiKapitelGrund(), "", "eigener Server ohne Cloud-Zustimmung");

  // 2. Der Plan nimmt nur Abschnitte mit Text und nennt den Grund für die anderen.
  const p = make().api.kiKapitelPlan(1);
  assert.deepEqual(Array.from(p.teile, t => t.pfad), ["kapitel/01/a.md", "kapitel/01/b.md"]);
  assert.deepEqual(Array.from(p.weggelassen, t => [t.pfad, t.grund]), [["kapitel/01/c.md", "Manuskript fehlt"]]);
  assert.equal(make().api.kiKapitelPlan(9).teile.length, 0, "unbekanntes Kapitel hat keine Teile");

  // 3. Der Auftragssatz nennt die Regeln, den Umfang und trägt den Abschnittstext.
  const a = make().api.kiKapitelAuftrag(p, p.teile[0]);
  for (const teil of ["Der Brief", "Erstes Kapitel", "Ein Buch", "ausschließlich den überarbeiteten Text", "Erfinde nichts hinzu", "Speichere nichts"]) assert.ok(a.includes(teil), "Auftrag ohne: " + teil);
  assert.ok(a.includes(KAP1), "der Abschnitt geht mit");

  // 4. Ein Lauf: Abschnitt für Abschnitt über GW_PORTS.ai, nichts wird geschrieben.
  const m = make({status:[{state:"running", text:"Anthropic arbeitet."}, {state:"done", text:"Antwort ist da."},
    {state:"done", text:"Antwort ist da."}]});
  const r = await m.api.kiKapitelStart(1);
  assert.equal(r.ok, true);
  assert.equal(m.starts.length, 2, "ein Lauf je Abschnitt mit Text");
  assert.equal(m.starts[0].opts.art, "kapitel");
  assert.equal(m.starts[0].opts.inputs.kind, "kapitel");
  assert.equal(m.starts[0].opts.inputs.section, "kapitel/01/a.md");
  assert.equal(m.commits.length, 0, "der Lauf allein schreibt nichts");
  assert.equal(m.api.kiKapitelOffen(), 2);
  assert.match(m.api.kiKapitelStatusHtml(), /Übernehmen/);
  assert.match(m.api.kiKapitelStatusHtml(), /Der Brief/);
  assert.match(m.api.kiKapitelStatusHtml(), /Geschrieben wird erst mit „Übernehmen“/);
  assert.match(m.api.kiKapitelStatusHtml(), /Nicht mitgeschickt: Der Nachklang \(Manuskript fehlt\)/, "übersprungene Abschnitte stehen mit Grund da");

  // 5. Übernehmen schreibt nur die geänderten Abschnitte, als Änderungspaket mit KI-Kennzeichnung.
  const u = await m.api.kiKapitelPaket();
  assert.equal(u.ok, true);
  assert.equal(m.commits.length, 1);
  assert.deepEqual(Array.from(m.commits[0].files, f => f.path), ["kapitel/01/a.md", "kapitel/01/b.md"]);
  assert.match(m.commits[0].files[0].content, /Überarbeitet: /);
  assert.equal(m.commits[0].opts.action, "ai.kapitel.uebernahme");
  assert.equal(m.commits[0].opts.ki.art, "kapitel");
  assert.equal(m.commits[0].opts.ki.model, "claude-haiku-5-5");
  assert.equal(m.api.KI_KAP.teile.length, 0, "nach dem Übernehmen ist der Vorschlag verbraucht");

  // 6. Verwerfen schreibt nichts.
  const w = make();
  await w.api.kiKapitelStart(1);
  assert.equal(w.api.kiKapitelVerwerfen().ok, true);
  assert.equal(w.api.KI_KAP.teile.length, 0);
  assert.equal(w.commits.length, 0);
  assert.match(w.api.KI_KAP.hinweis, /nichts wurde gespeichert/);

  // 7. Ein abgeschnittener Abschnitt wird nie geschrieben, ein unveränderter auch nicht.
  const ab = make({result:id => id === "lauf-1"
    ? {text:"Halber Satz", stop_reason:"max_tokens", model:"m"}
    : {text:KAP2, model:"m"}});
  await ab.api.kiKapitelStart(1);
  const ar = await ab.api.kiKapitelPaket();
  assert.equal(ar.ok, false);
  assert.match(ar.grund, /abgeschnitten/);
  assert.equal(ab.commits.length, 0, "ein halber Text geht nicht ins Paket");
  let glN = 0;
  const gl = make({result:() => ({text:glN++ === 0 ? KAP1 : KAP2, model:"m"})});
  await gl.api.kiKapitelStart(1);
  const gr = await gl.api.kiKapitelPaket();
  assert.equal(gr.ok, false, "unveränderte Vorschläge ergeben kein Paket");
  assert.match(gr.grund, /Kein Abschnitt ist geändert/);

  // 8. Gescheiterter Lauf und Anschluss ohne Kennung: Meldung je Abschnitt, kein Schreiben.
  const f = make({startFehler:{message:"Kein Schlüssel für diese Verbindung."}});
  const fr = await f.api.kiKapitelStart(1);
  assert.equal(fr.ok, true, "der Lauf endet geordnet");
  assert.match(f.api.kiKapitelStatusHtml(), /nicht bearbeitet worden/);
  assert.equal(f.commits.length, 0);
  const kaputt = make({status:[{state:"err", text:"Anthropic hat den Schlüssel abgelehnt."}]});
  await kaputt.api.kiKapitelStart(1);
  assert.match(kaputt.api.kiKapitelStatusHtml(), /nicht durchgelaufen/);

  // 9. Ein Kapitel ohne Text startet nichts.
  const leer = make({a:"", b:"", c:""});
  const lr = await leer.api.kiKapitelStartForm({querySelector:() => ({value:"1"})});
  assert.equal(leer.starts.length, 0);
  assert.match(lr, /nichts zu überarbeiten/);
  const ohne = make();
  assert.match(await ohne.api.kiKapitelStartForm({querySelector:() => ({value:""})}), /Kapitel wählen/);

  // 10. Das Panel nennt den Grund statt eines toten Knopfs, wenn keine Verbindung da ist.
  const tot = make({verbindungen:[]});
  const panel = tot.api.kiKapitelPanel();
  assert.match(panel, /Keine KI-Verbindung/);
  assert.match(panel, /Einstellungen › KI/);
  assert.ok(!panel.includes('data-ki-start="kapitel"'), "ohne Voraussetzung kein Startknopf");
  const gut = make().api.kiKapitelPanel();
  assert.match(gut, /data-ki-start="kapitel"/);
  assert.match(gut, /name="chapter"/);

  // 11. Abbrechen stoppt vor dem nächsten Abschnitt; der fertige Vorschlag bleibt.
  const br = make({onStart:n => { if (n === 1) br.api.KI_KAP.abgebrochen = true; }});
  const brr = await br.api.kiKapitelStart(1);
  assert.equal(brr.ok, true);
  assert.equal(br.starts.length, 1, "nach dem Abbruch wird kein weiterer Abschnitt geschickt");
  assert.equal(br.api.KI_KAP.teile.length, 1, "der fertige Vorschlag bleibt");
  assert.match(br.api.KI_KAP.hinweis, /Abgebrochen/);

  console.log("ki-kapitel: alle Prüfungen bestanden");
})().catch(e => { console.error(e); process.exit(1); });
