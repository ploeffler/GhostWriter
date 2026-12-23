// #1870: gemeinsamer Antwortweg für Abschnitts-Chat und Figurengespräch. OpenHands zuerst, wenn es für die
// Bibliothek eingerichtet ist; sonst der direkte Dienst über GW_PORTS.ai. Prüft Wahl, Grund, einen Zug und
// den Verlauf, ohne Netz und ohne Schlüssel. Aufruf: node apps/web/tests/antwortweg.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "antworten-web.js"), "utf8");

function make(o){
  o = o || {};
  const calls = [], states = (o.states || [{state:"done", text:"fertig"}]).slice();
  const ctx = {
    document:{addEventListener(){}}, S:{}, store:{get(){ return ""; }, set(){}}, esc:String, console, Promise, setTimeout,
    GW_PORTS:{ai:{
      start:async (prompt, opts) => { calls.push({what:"start", prompt, opts}); return o.id === undefined ? "lauf-1" : o.id; },
      status:async id => { calls.push({what:"status", id}); return states.length > 1 ? states.shift() : states[0]; },
      result:async id => { calls.push({what:"result", id}); return o.result === undefined ? {text:"Antwort der Figur", usage:{}} : o.result; }
    }}
  };
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {gwAntwortWeg, gwAntwortGrund, gwAntwortOhBereit, gwAntwortDirektBereit, gwAntwortZug, gwAntwortWarten, gwAntwortVerlauf, gwAntwortSystem};", ctx);
  return {ctx, api:ctx.api, calls};
}
const claude = () => [{enabled:true, type:"anthropic", position:1, name:"Claude"}];

(async () => {
  // Ohne OpenHands und ohne Verbindung: der Knopf nennt den Grund und den Weg zu den Einstellungen.
  let m = make();
  assert.equal(m.api.gwAntwortWeg(), "keiner");
  assert.match(m.api.gwAntwortGrund(), /Einstellungen › KI/);

  // OpenHands zuerst, auch wenn eine Verbindung eingeschaltet ist.
  m = make();
  m.ctx.ohKey = () => "oh-schluessel"; m.ctx.ohConsentOk = () => true;
  m.ctx.aiLaufVerbindungen = claude; m.ctx.aiLaufZustimmungOk = () => true;
  assert.equal(m.api.gwAntwortWeg(), "openhands");
  assert.equal(m.api.gwAntwortOhBereit(), true);

  // Nur Claude: OpenHands fehlt, die Verbindung ist eingeschaltet und die Bibliothek hat zugestimmt.
  m = make();
  m.ctx.ohKey = () => ""; m.ctx.ohConsentOk = () => false;
  m.ctx.aiLaufVerbindungen = claude; m.ctx.aiLaufZustimmungOk = () => true;
  assert.equal(m.api.gwAntwortWeg(), "direkt");
  assert.equal(m.api.gwAntwortDirektBereit(), true);

  // Zustimmung fehlt: kein Start, und der Grund nennt die Cloud-Übertragung.
  m.ctx.aiLaufZustimmungOk = () => false; m.ctx.aiLaufEigener = () => false;
  m.ctx.aiLaufZustimmungWarum = () => "Die Bibliothek hat die Cloud-Übertragung nicht erlaubt.";
  assert.equal(m.api.gwAntwortWeg(), "keiner");
  assert.match(m.api.gwAntwortGrund(), /Cloud-Übertragung/);

  // Ein eigener OpenAI-kompatibler Server im eigenen Netz braucht die Cloud-Zustimmung nicht (#1743).
  m.ctx.aiLaufEigener = row => row.type === "openai_compatible";
  m.ctx.aiLaufVerbindungen = () => [{enabled:true, type:"openai_compatible", position:2, name:"Ollama"}];
  assert.equal(m.api.gwAntwortWeg(), "direkt");

  // Ein Zug: Text, Auftragsart und Systemtext gehen mit, die Antwort kommt zurück.
  m = make();
  m.ctx.ohKey = () => ""; m.ctx.ohConsentOk = () => false;
  m.ctx.aiLaufVerbindungen = claude; m.ctx.aiLaufZustimmungOk = () => true;
  const r = await m.api.gwAntwortZug("Frage an Anna:\nWie geht es dir?",
    {art:"figur", system:"Du bist Anna.", messages:[{role:"user", content:"Wie geht es dir?"}], pause:0});
  assert.equal(r.text, "Antwort der Figur");
  assert.equal(r.offen, false);
  const start = m.calls.find(c => c.what === "start");
  assert.equal(start.prompt, "Frage an Anna:\nWie geht es dir?");
  assert.equal(start.opts.art, "figur");
  assert.equal(start.opts.system, "Du bist Anna.");
  assert.equal(start.opts.messages.length, 1);
  assert.deepEqual(m.calls.map(c => c.what), ["start", "status", "result"], "einmal starten, einmal fragen, einmal holen");

  // Zwischenstände werden gemeldet, bis der Lauf fertig ist.
  m = make({states:[{state:"running", text:"läuft"},{state:"running", text:"läuft noch"},{state:"done", text:"fertig"}]});
  m.ctx.aiLaufVerbindungen = claude; m.ctx.aiLaufZustimmungOk = () => true;
  const gesehen = [];
  const r2 = await m.api.gwAntwortZug("Frage", {art:"chat", pause:0, melde:st => gesehen.push(st.text)});
  assert.equal(r2.text, "Antwort der Figur");
  assert.deepEqual(gesehen, ["läuft", "läuft noch", "fertig"]);

  // Fehler und Abbruch kommen als Klartext an und liefern keinen Text.
  m = make({states:[{state:"err", text:"Der Schlüssel wurde abgelehnt."}]});
  m.ctx.aiLaufVerbindungen = claude; m.ctx.aiLaufZustimmungOk = () => true;
  await assert.rejects(() => m.api.gwAntwortZug("Frage", {art:"chat", pause:0}), e => /abgelehnt/.test(e.message));

  // Ohne Kennung wurde nichts angenommen.
  m = make({id:""});
  m.ctx.aiLaufVerbindungen = claude; m.ctx.aiLaufZustimmungOk = () => true;
  await assert.rejects(() => m.api.gwAntwortZug("Frage", {art:"chat", pause:0}), e => /nicht angenommen/.test(e.message));

  // Verlässt der Autor die Ansicht, wird nicht weitergefragt.
  m = make();
  m.ctx.aiLaufVerbindungen = claude; m.ctx.aiLaufZustimmungOk = () => true;
  const offen = await m.api.gwAntwortZug("Frage", {art:"chat", pause:0, lebt:() => false});
  assert.equal(offen.offen, true);
  assert.equal(offen.text, "");
  assert.equal(m.calls.some(c => c.what === "result"), false);

  // Kein Dienst: der Zug startet nichts und nennt die Einstellungen als Ziel.
  m = make();
  await assert.rejects(() => m.api.gwAntwortZug("Frage", {art:"chat", pause:0}), e => e.einstellungen === "ki" && /Kein Dienst/.test(e.message));
  assert.equal(m.calls.length, 0, "ohne Dienst geht keine Anfrage hinaus");

  // Verlauf: Frage anhängen, abwechselnde Rollen, keine zweite Frage hintereinander.
  assert.deepEqual(JSON.parse(JSON.stringify(m.api.gwAntwortVerlauf([], "Erste Frage"))), [{role:"user", content:"Erste Frage"}]);
  assert.deepEqual(JSON.parse(JSON.stringify(m.api.gwAntwortVerlauf([{role:"user", content:"A"},{role:"assistant", content:"B"}], "C"))),
    [{role:"user", content:"A"},{role:"assistant", content:"B"},{role:"user", content:"C"}]);
  assert.deepEqual(JSON.parse(JSON.stringify(m.api.gwAntwortVerlauf([{role:"user", content:"A"}], "B"))),
    [{role:"user", content:"A\n\nB"}], "zwei Fragen werden zu einer");

  // Systemtext: Figurenrolle und der allgemeine Chat-Text als Rückfall.
  assert.match(m.api.gwAntwortSystem("figur"), /Figur aus einem Buch/);
  assert.match(m.api.gwAntwortSystem("unbekannt"), /Schreiben eines Buchs/);

  console.log("antwortweg.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
