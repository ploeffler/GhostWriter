// #1507: Vorwärmen – bei Rückkehr in den Tab und nach einer Pause den Sandbox-Zustand prüfen,
// pausierte Sandbox im Hintergrund fortsetzen, fehlende nur melden. Angelegt wird nie etwas.
// Aufruf: node apps/web/tests/vorwaermen.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const KEY = "oh-test-geheim-987654", REPO = "ploeffler/GhostWriter";
const json = (body, status) => ({status: status || 200, ok: (status || 200) < 400, json: async () => body});

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), seen = [], listeners = {}, notes = [], renders = [];
  const sandbox = o.sandbox === undefined ? {id:"sb-1", status:"PAUSED"} : Object.assign({}, o.sandbox);
  const ctx = {
    S: o.S || {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a"}},
    SET: {}, store:{get:k => (mem.has(k) ? mem.get(k) : null), set:(k, v) => mem.set(k, String(v))},
    $:() => ({value:"", textContent:""}), esc:String, console, GW_PORTS:{},
    kiHeaderRender: () => { renders.push(1); },
    document: Object.assign({hidden:!!o.hidden, addEventListener:(t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
      getElementById:id => id === "setohcheck" ? {set textContent(v){ notes.push(v); }} : null}, {}),
    window:{addEventListener(){}}, fetch:async (url, opts) => {
      seen.push({url, method:(opts && opts.method) || "GET"});
      if (/\/api\/v1\/sandboxes\?id=/.test(url)){
        if (o.missing) return json({items:[]});
        return json({items:[sandbox]});
      }
      if (/\/api\/v1\/sandboxes\/[^/]+\/resume/.test(url)){
        if (o.resumeFails) return json({message:"nein"}, 500);
        sandbox.status = "RUNNING";
        return json({status:"RUNNING"});
      }
      throw new TypeError("unerwartet: " + url);
    }
  };
  vmImport(ctx);
  const api = {
    gwWarmRun: ctx.gwWarmRun, gwWarmReady: ctx.gwWarmReady, listeners, mem, seen, notes, renders, ctx
  };
  api.grant = () => vmRun(ctx, "SET.aiLib = {cloud_consent:{granted:true}};");
  return api;
}
const vmRun = (ctx, code) => require("node:vm").runInContext(code, ctx);
function vmImport(ctx){
  const vm = require("node:vm");
  const files = ["ki-zugangszeilen-web.js", "ai/provider-core-web.js", "ai/executor-web.js", "ai/lauf-anschluss-web.js", "einstellungen-web.js", "vorwaermen-web.js"];
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(harness.read(f), ctx, {filename:f});
  vm.runInContext("this.gwWarmRun = gwWarmRun; this.gwWarmReady = gwWarmReady;", ctx);
}
const store = () => ({
  "gw.ki.openhands":KEY,
  "gw.ki.openhands.anchor":JSON.stringify({[REPO]:{conversation_id:"conv-anchor", sandbox_id:"sb-1", at:Date.now()}})
});

(async () => {
  // 1) pausierte Sandbox: Zustand prüfen, im Hintergrund fortsetzen, Hinweis setzen
  {
    const t = make({store:store()}); t.grant();
    assert.equal(t.gwWarmReady(), true);
    const st = await t.gwWarmRun();
    assert.equal(st, "paused", "der Zustand kommt von der Sandbox selbst");
    assert.ok(t.seen.some(s => s.method === "GET" && /sandboxes\?id=sb-1/.test(s.url)), "Zustand gelesen");
    assert.ok(t.seen.some(s => s.method === "POST" && /sb-1\/resume/.test(s.url)), "pausierte Sandbox fortgesetzt");
    assert.match(t.notes.join("|"), /Sandbox ist bereit/, "der Autor sieht, dass vorbereitet wurde");
  }

  // 2) laufende Sandbox: nichts fortsetzen
  {
    const t = make({store:store(), sandbox:{id:"sb-1", status:"RUNNING"}}); t.grant();
    assert.equal(await t.gwWarmRun(), "running");
    assert.equal(t.seen.some(s => s.method === "POST"), false, "eine wache Sandbox bleibt unberührt");
  }

  // 3) fehlende Sandbox: nichts anlegen, nur melden
  {
    const t = make({store:store(), missing:true}); t.grant();
    assert.equal(await t.gwWarmRun(), "missing");
    assert.equal(t.seen.some(s => s.method === "POST"), false, "nichts angelegt, nichts fortgesetzt");
    assert.match(t.notes.join("|"), /Sandbox anlegen/, "Hinweis auf den Knopf statt Automatik (#1677)");
    assert.match(t.notes.join("|"), /Kosten/, "der Hinweis nennt die Kosten");
  }

  // 4) Fehler beim Fortsetzen: still, kein Wurf, Oberfläche blockiert nicht
  {
    const t = make({store:store(), resumeFails:true}); t.grant();
    assert.equal(await t.gwWarmRun(), "paused");
    assert.match(t.notes.join("|"), /fehlgeschlagen/, "der Grund steht ruhig da");
  }

  // 5) ohne Schlüssel, Zustimmung, Buch oder Anker: nichts
  {
    const noKey = make({store:{"gw.ki.openhands.anchor":JSON.stringify({[REPO]:{conversation_id:"c", sandbox_id:"s"}})}});
    assert.equal(noKey.gwWarmReady(), false);
    assert.equal(await noKey.gwWarmRun(), "");
    assert.equal(noKey.seen.length, 0);
    const noConsent = make({store:store()});
    assert.equal(noConsent.gwWarmReady(), false);
    assert.equal(await noConsent.gwWarmRun(), "");
    assert.equal(noConsent.seen.length, 0);
    const noBook = make({store:store(), S:{owner:"ploeffler", repo:"GhostWriter"}});
    assert.equal(noBook.gwWarmReady(), false);
    assert.equal(await noBook.gwWarmRun(), "");
    assert.equal(noBook.seen.length, 0);
    const noAnchor = make({store:{"gw.ki.openhands":KEY}}); noAnchor.grant();
    assert.equal(await noAnchor.gwWarmRun(), "", "ohne Anker kein Zugriff");
    assert.equal(noAnchor.seen.length, 0);
  }

  // 6) Drosselung: höchstens ein Lauf je Minute, auch bei mehreren Auslösern
  {
    const t = make({store:store()}); t.grant();
    await t.gwWarmRun();
    const before = t.seen.length;
    await t.gwWarmRun();
    assert.equal(t.seen.length, before, "der zweite Aufruf innerhalb einer Minute geht nicht ins Netz");
    await t.gwWarmRun(true);
    assert.ok(t.seen.length > before, "erzwungen geht es doch (Jetzt prüfen)");
  }

  // 7) Rückkehr in den Tab löst aus, versteckter Tab nicht
  {
    const t = make({store:store()}); t.grant();
    assert.ok(t.listeners.visibilitychange.length >= 1, "der Tabwechsel ist angeschlossen");
    const onVis = () => t.listeners.visibilitychange[t.listeners.visibilitychange.length - 1]();
    t.ctx.document.hidden = true;
    onVis();
    assert.equal(t.seen.length, 0, "im Hintergrund wird nicht vorgewärmt");
    t.ctx.document.hidden = false;
    onVis();
    await new Promise(r => setTimeout(r, 10));
    assert.ok(t.seen.length > 0, "bei Rückkehr wird der Zustand geprüft");
    assert.ok(t.listeners.pointerdown.length && t.listeners.keydown.length, "erste Eingabe nach einer Pause ist angeschlossen");
  }

  // 8) kein Heartbeat: dieses Modul sendet keinen Befehl und liest keinen Sitzungsschlüssel
  {
    const src = harness.read("vorwaermen-web.js");
    assert.equal(/execute_bash_command|session_api_key/.test(src), false, "kein erfundener Agent-Server-Aufruf");
    assert.match(src, /pausiert wird im Hintergrund fortgesetzt|fortgesetzt/, "Vorwärmen ist erklärt");
    assert.match(src, /nicht belegt/, "die Lücke beim Heartbeat steht im Kommentar");
  }

  // 9) #1487: Das Vorwärmen setzt die Sandbox fort – die Kopfzeile zieht mit, statt „schläft“ zu behaupten.
  {
    const t = make({store:store()}); t.grant();
    await t.gwWarmRun();
    assert.equal(vmRun(t.ctx, "OH_CHECK && OH_CHECK.sandbox"), "running", "nach dem Fortsetzen steht „läuft“ im Zustand der Kopfzeile");
    assert.ok(t.renders.length >= 1, "die Kopfzeile wird neu gezeichnet");
    const fehlt = make({store:store(), missing:true}); fehlt.grant();
    await fehlt.gwWarmRun();
    assert.equal(vmRun(fehlt.ctx, "OH_CHECK && OH_CHECK.sandbox"), "missing", "fehlende Sandbox steht als solche da");
    const wach = make({store:store(), sandbox:{id:"sb-1", status:"RUNNING"}}); wach.grant();
    await wach.gwWarmRun();
    assert.equal(vmRun(wach.ctx, "OH_CHECK && OH_CHECK.sandbox"), "running", "auch die laufende Sandbox wird gemeldet");
    const kaputt = make({store:store(), resumeFails:true}); kaputt.grant();
    await kaputt.gwWarmRun();
    assert.equal(vmRun(kaputt.ctx, "OH_CHECK && OH_CHECK.sandbox"), "starting", "nach einem Fehler bleibt „startet“ stehen, statt auf „schläft“ zurückzufallen");
  }

  console.log("vorwaermen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
