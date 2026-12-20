// #1509: Alte Gespräche nach Frist löschen – Buchinhalte bleiben im Repository.
// Aufruf: node apps/web/tests/gespraeche-aufraeumen.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const KEY = "oh-test-geheim-987654", BOOK = "ploeffler/GhostWriter#buch/a", REPO = "ploeffler/GhostWriter";
const json = (body, status) => ({status: status || 200, ok: (status || 200) < 400, json: async () => body});
const DAY = 86400000;

function make(o){
  o = o || {};
  const mem = new Map(Object.entries(o.store || {})), seen = [], forgotten = [], figures = [], listeners = [];
  const routes = Object.assign({}, o.routes || {});
  const ctx = {
    S: o.S || {owner:"ploeffler", repo:"GhostWriter", book:{branch:"buch/a"}},
    SET: {}, store: {get: k => (mem.has(k) ? mem.get(k) : null), set: (k, v) => mem.set(k, String(v))},
    $: () => ({value:"", textContent:""}), esc: s => String(s), document: {addEventListener:(ev, fn) => listeners.push({ev, fn}), getElementById: () => null, hidden: !!o.hidden},
    window: {addEventListener(){}}, GW_PORTS: {}, console,
    setTimeout: (f, ms) => { f(); return 0; }, requestIdleCallback: f => { f(); return 0; },
    fmtTime: () => "18.12.2026", errText: e => (e && (e.message || String(e))) || "Fehler",
    ohFigureDel: id => figures.push(id),
    fetch: async (url, opts) => {
      seen.push({url, method:(opts && opts.method) || "GET"});
      const r = routes[url] || routes[url.split("?")[0]] || (Object.entries(routes).find(([k]) => url.startsWith(k)) || [])[1];
      if (typeof r === "function") return r(url, opts);
      if (r) return r;
      if (/\/app-conversations\/search\?sandbox_id__eq=/.test(url)) return json({items:o.items || []});
      if ((opts && opts.method) === "DELETE") return json({success:true});
      throw new TypeError("unerwartet: " + url);
    }
  };
  const api = harness.settings(ctx, "SET, ohKey, ohConsentLoad, ohConsentOk, ohAnchorGet, ohSandboxKey, gwCleanDays, gwCleanSetDays, gwCleanText, gwCleanPick, gwCleanRun, gwCleanMaybe, gwCleanDue, gwCleanMessage, gwCleanZuviele, gwCleanVollText, gwCleanFristen: typeof GW_CLEAN_FRISTEN !== 'undefined' ? GW_CLEAN_FRISTEN : null", null, ["gespraeche-aufraeumen-web.js"]);
  api.SET.aiLib = Object.assign({}, o.consent === false ? {} : {cloud_consent:{granted:true}});
  return {api, mem, seen, forgotten, figures, listeners};
}
const store = (extra) => Object.assign({
  "gw.ki.openhands":KEY,
  "gw.ki.openhands.anchor":JSON.stringify({[REPO]:{conversation_id:"conv-anchor", sandbox_id:"sb-1", at:Date.now()}})
}, extra || {});
const ago = d => new Date(Date.now() - d * DAY).toISOString();
const conv = (id, days, o) => Object.assign({id, app_conversation_id:id, sandbox_id:"sb-1", selected_repository:REPO,
  created_at:ago(days), updated_at:ago(days), execution_status:"idle"}, o || {});

(async () => {
  // 1) Frist: Vorgabe 30, wählbar 90/180/nie, Unbekanntes fällt auf 30 zurück
  {
    const {api, mem} = make({store:store()});
    assert.equal(api.gwCleanDays(), 30, "Vorgabe 30 Tage");
    assert.equal(api.gwCleanSetDays(90), 90);
    assert.equal(mem.get("gw.ki.cleanup.days"), "90", "Frist liegt im Browser");
    assert.equal(api.gwCleanSetDays(180), 180);
    assert.equal(api.gwCleanSetDays(0), 0, "nie ist wählbar");
    assert.match(api.gwCleanText(), /nie automatisch/);
    assert.equal(api.gwCleanSetDays(7), 30, "unbekannte Frist fällt auf die Vorgabe");
  }

  // 2) Auswahl: alt und unbenutzt ja; jung, laufend, fremd, Anker, „nie“ nein
  {
    const {api} = make({store:store()});
    const items = [conv("conv-old", 40), conv("conv-young", 3), conv("conv-run", 40, {execution_status:"running"}),
      conv("conv-fremd", 40, {selected_repository:"andere/Fremd"}), conv("conv-anchor", 40)];
    const got = api.gwCleanPick(items, Date.now(), "conv-anchor").map(c => c.id);
    assert.deepEqual(got, ["conv-old"], "nur das alte, unbenutzte Gespräch der Bibliothek");
    api.gwCleanSetDays(90);
    assert.deepEqual(api.gwCleanPick(items, Date.now(), "conv-anchor").map(c => c.id), [], "40 Tage sind bei 90 Tagen Frist jung");
    api.gwCleanSetDays(0);
    assert.equal(api.gwCleanPick(items, Date.now(), "conv-anchor").length, 0, "„nie“ löscht nichts");
  }

  // 3) Lauf: löscht nur das alte Gespräch, räumt den lokalen Eintrag, meldet einmal
  {
    const bookMap = JSON.stringify({[BOOK]:{conversation_id:"conv-old", book:BOOK}});
    const {api, seen, mem, figures} = make({store:store({"gw.ki.openhands.book":bookMap}), items:[conv("conv-old", 40), conv("conv-young", 2), conv("conv-anchor", 90)]});
    const n = await api.gwCleanRun();
    assert.equal(n, 1, "genau ein Gespräch gelöscht");
    const del = seen.filter(s => s.method === "DELETE");
    assert.deepEqual(del.map(s => s.url), ["https://app.all-hands.dev/api/v1/app-conversations/conv-old"]);
    assert.equal(del.some(s => /sandboxes/.test(s.url)), false, "keine Sandbox gelöscht");
    assert.equal(String(mem.get("gw.ki.openhands.book") || "").includes("conv-old"), false, "lokaler Eintrag entfernt");
    assert.equal(String(mem.get("gw.ki.openhands.book") || "").includes("conv-young"), false, "der junge Eintrag bleibt unberührt (nicht gelöscht, aber auch nicht angefasst)");
    assert.deepEqual(figures, ["conv-old"], "Figuren-Eintrag entfernt");
    assert.match(api.gwCleanMessage(), /1 altes Gespräch gelöscht; die Buchinhalte bleiben im Repository\./);
    assert.match(api.gwCleanMessage(), /Arbeitsordner in der Sandbox bleibt, bis sie neu aufgebaut wird/, "die Meldung nennt den Ordner, der liegen bleibt (#1509, V3)");
  }

  // 3b) Mehrzahl: zwei alte Gespräche, gleiche Aussage zum Ordner
  {
    const {api} = make({store:store(), items:[conv("conv-a", 40), conv("conv-b", 50), conv("conv-anchor", 90)]});
    assert.equal(await api.gwCleanRun(), 2, "beide alten Gespräche gelöscht");
    assert.match(api.gwCleanMessage(), /^2 alte Gespräche gelöscht; die Buchinhalte bleiben im Repository\. Der Arbeitsordner/);
  }

  // 4) Fehler beim Löschen: still, kein Wurf, Eintrag bleibt
  {
    const bookMap = JSON.stringify({[BOOK]:{conversation_id:"conv-old", book:BOOK}});
    const {api, mem} = make({store:store({"gw.ki.openhands.book":bookMap}), items:[conv("conv-old", 40)],
      routes:{"https://app.all-hands.dev/api/v1/app-conversations/conv-old": json({}, 500)}});
    const n = await api.gwCleanRun();
    assert.equal(n, 0, "Fehler blockieren nicht");
    assert.equal(String(mem.get("gw.ki.openhands.book")).includes("conv-old"), true, "nichts lokal entfernt, was noch existiert");
  }

  // 5) Ohne Schlüssel, ohne Zustimmung, ohne Buch: nichts, kein Netz
  {
    const a = make({store:{"gw.ki.openhands.anchor":JSON.stringify({[REPO]:{conversation_id:"c", sandbox_id:"s"}})}});
    assert.equal(await a.api.gwCleanRun(), 0);
    assert.equal(a.seen.length, 0, "ohne Schlüssel kein Aufruf");
    const b = make({store:store(), consent:false});
    assert.equal(await b.api.gwCleanRun(), 0);
    assert.equal(b.seen.length, 0, "ohne Zustimmung kein Aufruf");
    const c = make({store:store(), S:{owner:"ploeffler", repo:"GhostWriter"}});
    assert.equal(await c.api.gwCleanRun(), 0);
    assert.equal(c.seen.length, 0, "ohne Buch kein Aufruf");
  }

  // 6) Nach dem Anmelden: einmal pro Tag, im Hintergrund, nicht bei verborgenem Tab
  {
    const {api, seen, mem} = make({store:store(), items:[conv("conv-old", 40)]});
    const n = await api.gwCleanMaybe();
    assert.equal(n, 1, "der Hintergrundlauf räumt auf");
    assert.ok(mem.get("gw.ki.cleanup.at"), "Zeitpunkt der letzten Aufräumung steht im Browser");
    const before = seen.length;
    assert.equal(await api.gwCleanMaybe(), 0, "ein zweiter Login am selben Tag räumt nicht erneut");
    assert.equal(seen.length, before, "kein zweiter Netzaufruf");
    assert.equal(api.gwCleanDue(Date.now() + DAY + 1000), true, "am nächsten Tag wieder fällig");

    const hidden = make({store:store(), items:[conv("conv-old", 40)], hidden:true});
    assert.equal(await hidden.api.gwCleanMaybe(), 0, "im Hintergrund-Tab wird nicht aufgeräumt");
    assert.equal(hidden.seen.length, 0);

    const noConsent = make({store:store(), items:[conv("conv-old", 40)], consent:false});
    assert.equal(await noConsent.api.gwCleanMaybe(), 0);
    assert.equal(noConsent.seen.length, 0);

    const fresh = make({store:store({"gw.ki.cleanup.at":String(Date.now() - 1000)}), items:[conv("conv-old", 40)]});
    assert.equal(await fresh.api.gwCleanMaybe(), 0, "ein Lauf pro Tag genügt");
    assert.equal(fresh.seen.length, 0);
  }

  // 6b) Zurück im Tab stößt einen Lauf an (#1509), verborgen nicht
  {
    const sichtbar = make({store:store(), items:[conv("conv-old", 40)]});
    const h = sichtbar.listeners.filter(l => l.ev === "visibilitychange");
    assert.ok(h.length >= 2, "auch das Aufräumen meldet sich für den Tabwechsel an");
    for (const l of h) await l.fn();
    assert.equal(sichtbar.seen.filter(x => x.method === "DELETE").length, 1, "Rückkehr in den Tab räumt auf");
    const verborgen = make({store:store(), items:[conv("conv-old", 40)], hidden:true});
    for (const l of verborgen.listeners.filter(x => x.ev === "visibilitychange")) await l.fn();
    assert.equal(verborgen.seen.filter(x => x.method === "DELETE").length, 0, "im verborgenen Tab wird nichts gelöscht");
  }

  // 7) Frist „nie“ hält auch den Hintergrundlauf an
  {
    const {api, seen} = make({store:store({"gw.ki.cleanup.days":"0"}), items:[conv("conv-old", 400)]});
    assert.equal(await api.gwCleanRun(), 0);
    assert.equal(seen.filter(s => s.method === "DELETE").length, 0);
  }

  // 8) Oberfläche: Frist und „Jetzt aufräumen“ stehen in den Einstellungen
  {
    const einstellungen = harness.read("einstellungen-web.js");
    assert.match(einstellungen, /set-oh-clean-days/, "Frist ist wählbar");
    assert.match(einstellungen, /set-oh-clean-run/, "Jetzt aufräumen ist erreichbar");
    assert.match(einstellungen, /data-days="\$\{d\}"/, "30/90/180/nie als Knöpfe");
  }

  // 9) Der Lauf hängt an der Oberfläche, nicht an einem Sonderweg
  {
    const mod = harness.read("gespraeche-aufraeumen-web.js");
    assert.match(mod, /GW_PORTS\.afterRender/, "der Lauf startet nach dem Aufbau der Ansicht");
    assert.match(mod, /requestIdleCallback|setTimeout/, "der Lauf ist verzögert und blockiert nicht");
    assert.match(mod, /document\.hidden/, "im Hintergrund-Tab passiert nichts");
  }

  // 10) Sandbox voll: ab etwa 22 Gesprächen nennt die Meldung den Stand und den Weg „Neu aufbauen“ (V3, #1581)
  {
    const {api: a1} = make({store:store()});
    assert.equal(a1.gwCleanZuviele(21), false, "21 Gespräche sind noch in Ordnung");
    assert.equal(a1.gwCleanZuviele(22), true, "ab 22 wird gewarnt");
    assert.match(a1.gwCleanVollText(24), /24 Gespräche/);
    assert.match(a1.gwCleanVollText(24), /Neu initialisieren/, "die Meldung nennt den Knopf, der in den Einstellungen wirklich steht");

    const viele = make({store:store(), items:Array.from({length:24}, (_, i) => conv("conv-jung-" + i, 2))});
    assert.equal(await viele.api.gwCleanRun(), 0, "junge Gespräche werden nicht gelöscht");
    assert.match(viele.api.gwCleanMessage(), /24 Gespräche/, "Meldung nennt die Zahl");
    assert.match(viele.api.gwCleanMessage(), /Alte Gespräche schaffen keinen Platz/, "kein leeres Versprechen");

    const wenige = make({store:store(), items:[conv("conv-frisch", 2)]});
    await wenige.api.gwCleanRun();
    assert.equal(wenige.api.gwCleanMessage(), "", "unter der Grenze bleibt es still");
  }

  console.log("gespraeche-aufraeumen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
