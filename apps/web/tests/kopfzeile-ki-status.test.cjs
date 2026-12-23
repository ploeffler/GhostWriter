// Kopfzeile (#1324, #1386): vier Zustände auf einen Blick – nicht eingerichtet (gelb), bereit/nicht gestartet (grau),
// läuft (grün), Fehler (rot); dazwischen „startet oder wird geprüft“ (orange, wie im Figurengespräch, #1493). Text, Tooltip und aria-label nennen dasselbe.
// Aufruf: node apps/web/tests/kopfzeile-ki-status.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "kopf-status-web.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "lampen.css"), "utf8");
const appCss = fs.readFileSync(path.join(__dirname, "..", "..", "shared", "app.css"), "utf8");
const tokenValue = name => { const m = new RegExp("--" + name + ":([^;]+);").exec(appCss); assert.ok(m, "Token fehlt: " + name); return m[1]; };

function make(extra){
  const text = {textContent:""}, events = [], opened = [];
  const btn = {dataset:{}, title:"", textContent:"", setAttribute(k, v){ this[k] = v; }, querySelector:sel => sel === ".kistatus-text" ? text : null,
    addEventListener(type, fn){ events.push({type, fn}); }};
  const world = {
    provider:{provider:"openhands", model:"deepseek-v4.1-flash"},
    status:{state:"ok", text:"OpenHands · deepseek-v4.1-flash"},
    conv:{id:"conv-1", book:"buch", sandbox_id:"sb-1"},
    check:{state:"ok", sandbox:"running"},
    caps:{progress:true, cancel:true, cost:false, summary:false}
  };
  const ctx = {document:{getElementById:id => id === "kistatus" ? btn : null, addEventListener(){}, hidden:false},
    window:{addEventListener(){}}, console, GW_PORTS:{views:{settings:arg => opened.push(arg)}, ai:{provider:() => world.provider.provider, capabilities:() => world.caps}}, OH_CHECK:null,
    OH_LAST:{state:"", text:""},
    kiProvider:() => world.provider, kiStatus:() => world.status, ohConv:() => world.conv, ohCheckGet:() => world.check,
    show(){ throw new Error("show sollte nicht nötig sein"); }};
  Object.assign(ctx, extra || {});
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {kiHeaderState, kiHeaderRender, kiHeaderLabel, kiHeaderInit, kiHeaderOpen, kiHeaderRefresh, GW_PORTS};", ctx);
  return {ctx, api:ctx.api, btn, text, events, opened, world};
}

(async () => {
  let {ctx, api, btn, text, events, opened, world} = make();

  // 1) aktive Sitzung: grün, Text „läuft“
  let h = api.kiHeaderRender();
  assert.equal(h.state, "ok", "laufende Konversation ist grün");
  assert.equal(btn.dataset.state, "ok");
  assert.equal(text.textContent, "OpenHands: verbunden, Sandbox läuft", "kurz und ohne Modell (#1487)");
  assert.equal(text.textContent.includes("deepseek"), false, "der Modellname wird nicht abgeschnitten, sondern steht im Tooltip");
  assert.match(btn.title, /deepseek-v4\.1-flash/, "Modell im Tooltip");
  assert.match(btn.title, /läuft/);
  assert.match(btn["aria-label"], /läuft/);
  assert.match(btn["aria-label"], /Klicken für die KI-Einstellungen/);
  assert.equal(btn.title.includes("secret"), false);

  // 2) Verbindung steht, keine Sitzung: grau, Text „bereit, nicht gestartet“
  world.conv = null; world.check = {state:"ok", sandbox:"none"};
  h = api.kiHeaderRender();
  assert.equal(h.state, "idle", "bereit ohne Sitzung ist grau");
  assert.equal(btn.dataset.state, "idle");
  assert.match(text.textContent, /verbunden, nicht gestartet/);
  assert.match(btn.title, /verbunden, nicht gestartet/);
  assert.match(btn["aria-label"], /verbunden, nicht gestartet/);
  assert.equal(api.kiHeaderLabel("idle"), "verbunden, nicht gestartet");

  // 2b) #1677: keine Sandbox – die Kopfzeile fragt, legt aber nichts an
  ctx.OH_AUTO = {state:"none", text:"Keine Sandbox für diese Bibliothek."};
  world.check = {state:"ok", sandbox:"none"};   // ohne Sitzung, nach dem Verbindungsaufbau
  h = api.kiHeaderRender();
  assert.equal(text.textContent, "OpenHands: keine Sandbox – anlegen?", "die Kopfzeile nennt die fehlende Sandbox");
  assert.equal(h.state, "idle", "fehlende Sandbox ist grau, kein Fehler");
  assert.match(btn.title, /Sandbox anlegen/, "der Tooltip nennt den Knopf");
  assert.match(btn.title, /Kosten/, "der Tooltip nennt die Kosten");
  ctx.OH_AUTO = null; world.conv = {id:"conv-1", book:"buch", sandbox_id:"sb-1"};
  assert.match(api.kiHeaderRender().text, /keine Sandbox – anlegen\?/, "auch mit Sitzung ohne Sandbox");
  world.check = {state:"ok", sandbox:"missing"};
  h = api.kiHeaderState();
  assert.equal(h.state, "warn");
  assert.match(h.text, /Sandbox fehlt – anlegen\?/);
  world.conv = null; world.check = {state:"ok", sandbox:"none"};   // Stand für die nächsten Fälle

  // 3) nicht eingerichtet: Warnfarbe gelb, Text nennt den Zustand, nicht nur den Schlüssel
  world.status = {state:"warn", text:"OpenHands · kein Schlüssel"};
  h = api.kiHeaderRender();
  assert.equal(h.state, "warn", "fehlender Schlüssel ist gelb, nicht grau und nicht rot");
  assert.equal(btn.dataset.state, "warn");
  assert.equal(text.textContent, "OpenHands · nicht eingerichtet");
  assert.match(btn.title, /nicht eingerichtet/);
  assert.match(btn["aria-label"], /nicht eingerichtet/);
  assert.equal(api.kiHeaderLabel("warn"), "nicht eingerichtet");

  // ohne Anschluss (keine Fähigkeiten der Verbindung) gilt dasselbe, auch wenn ein Schlüssel da wäre
  world.status = {state:"ok", text:"OpenHands · deepseek-v4.1-flash"}; world.caps = null;
  h = api.kiHeaderRender();
  assert.equal(h.state, "warn", "ohne Verbindung nicht eingerichtet, auch mit Schlüssel");
  assert.equal(text.textContent, "OpenHands · deepseek-v4.1-flash · nicht eingerichtet");
  world.caps = {progress:true, cancel:true, cost:false, summary:false};

  // 4) Fehler: rot, auch bei gescheitertem Prüflauf
  world.status = {state:"err", text:"OpenHands hat den Schlüssel abgelehnt (HTTP 401)."};
  h = api.kiHeaderRender();
  assert.equal(h.state, "err");
  assert.equal(btn.dataset.state, "err");
  assert.match(text.textContent, /OpenHands: Fehler/);
  assert.match(btn.title, /HTTP 401/, "der Grund bleibt im Tooltip");
  assert.equal(api.kiHeaderLabel("err"), "Fehler");
  world.status = {state:"warn", text:"OpenHands-Prüfung: Fehler"};
  assert.equal(api.kiHeaderState().state, "err", "Prüffehler ist rot");

  // 5) dazwischen: Prüfung und Start sind orange (busy), nicht gelb
  world.status = {state:"ok", text:"OpenHands"}; world.conv = {id:"conv-1", book:"buch", sandbox_id:"sb-1"};
  world.check = {state:"busy", sandbox:"running"};
  assert.equal(api.kiHeaderState().state, "busy", "während der Prüfung orange");
  world.check = {state:"ok", sandbox:"starting"};
  assert.equal(api.kiHeaderState().state, "busy", "startende Konversation ist orange");
  assert.match(api.kiHeaderState().text, /startet/);

  // 6) Sandbox- und Konversationszustände
  world.check = {state:"ok", sandbox:"paused"};
  h = api.kiHeaderState();
  assert.equal(h.state, "idle", "schlafende Konversation ist grau");
  assert.match(h.text, /schläft/);
  assert.match(h.text, /verbunden/);
  world.check = {state:"ok", sandbox:"error"};
  assert.equal(api.kiHeaderState().state, "err", "Fehler der Konversation ist rot");
  world.check = {state:"ok", sandbox:"missing"};
  assert.equal(api.kiHeaderState().state, "warn", "fehlende Sandbox ist gelb");
  world.conv = null; world.check = {state:"ok", sandbox:"none"};
  assert.equal(api.kiHeaderState().state, "idle", "ohne Konversation grau, auch mit Schlüssel");

  // 6b) #1487: Sandbox wird geweckt – blau, auch ohne Konversation; Grund eines gescheiterten Aufbaus in der Kopfzeile
  world.check = {state:"ok", sandbox:"starting"};
  h = api.kiHeaderRender();
  assert.equal(h.state, "busy", "startende Sandbox ist blau");
  assert.equal(text.textContent, "OpenHands: verbunden, Sandbox startet");
  world.check = {state:"ok", sandbox:"none"};
  ctx.OH_AUTO = {state:"quota", text:"Sandbox-Kontingent erschöpft: es wird nichts Neues angelegt."};
  h = api.kiHeaderRender();
  assert.equal(h.state, "warn", "erschöpftes Kontingent ist gelb");
  assert.equal(text.textContent, "OpenHands: Kontingent erschöpft");
  assert.match(btn.title, /Sandbox-Kontingent erschöpft: es wird nichts Neues angelegt/, "Grund steht im Tooltip");
  ctx.OH_AUTO = {state:"conflict", text:"Zwei Sandbox-Anker für diese Bibliothek: es wird nichts angelegt."};
  h = api.kiHeaderRender();
  assert.equal(h.state, "warn");
  assert.equal(text.textContent, "OpenHands: Anker doppelt");
  ctx.OH_AUTO = {state:"error", text:"Netz nicht erreichbar. Die Bibliothek bleibt nutzbar."};
  h = api.kiHeaderRender();
  assert.equal(h.state, "err", "gescheiterter Aufbau ist rot");
  assert.match(btn.title, /Netz nicht erreichbar/);
  world.conv = {id:"conv-1", book:"buch", sandbox_id:"sb-1"}; world.check = {state:"ok", sandbox:"running"};
  ctx.OH_AUTO = {state:"error", text:"alter Fehler"};
  assert.equal(api.kiHeaderState().state, "ok", "eine laufende Sitzung bleibt grün, auch wenn ein früherer Aufbau scheiterte");
  ctx.OH_AUTO = null; world.conv = null; world.check = {state:"ok", sandbox:"none"};

  // 7) anderer Anbieter: Verbindung bereit, aber kein Lauf → grau mit „bereit, nicht gestartet“
  world.conv = {id:"conv-1", book:"buch", sandbox_id:"sb-1"}; world.check = {state:"ok", sandbox:"running"};
  world.provider = {provider:"anthropic", model:"claude"};
  world.status = {state:"ok", text:"Anthropic · claude"};
  h = api.kiHeaderState();
  assert.equal(h.state, "idle", "Schlüssel allein ist nicht grün");
  assert.match(h.text, /verbunden, nicht gestartet/);

  // 8) gar keine KI eingerichtet
  world.provider = {provider:"openhands", model:"deepseek-v4.1-flash"};
  world.status = {state:"none", text:""};
  h = api.kiHeaderRender();
  assert.equal(h.state, "warn");
  assert.equal(h.text, "KI nicht eingerichtet", "Textzeile trägt den Zustand");
  assert.equal(btn.dataset.state, "warn");

  // 9) CSS trennt die vier Zustände sichtbar
  const lamp = state => new RegExp('\\.kistatus\\[data-state="' + state + '"\\] \\.kistatus-lamp\\{[^}]*background:var\\(--([a-z0-9-]+)\\)').exec(css);
  const farbe = state => { const m = lamp(state); assert.ok(m, "Lampe für " + state + " fehlt in web.css"); return tokenValue(m[1]); };
  assert.equal(farbe("ok"), "#1e8e3e", "grün für läuft, kräftiger (#1493)");
  assert.match(farbe("err"), /#c62828/, "rot für Fehler, im Dunkeln heller (#1493)");
  assert.match(farbe("warn"), /#a06a00/, "gelb für nicht eingerichtet, im Hellen dunkler (#1493)");
  assert.match(farbe("busy"), /#a85a00/, "orange für startet oder wird geprüft, wie im Figurengespräch (#1493), Kontrast > 3:1");
  assert.equal(new Set(["ok", "err", "warn", "busy"].map(farbe)).size, 4, "vier unterscheidbare Farben");
  assert.match(css, /\.kistatus-lamp\{[^}]*background:var\(--text-muted\)/, "grau bleibt die Vorgabe für bereit, nicht gestartet");
  assert.match(css, /\.kistatus\{[^}]*max-width:none/, "die Textzeile wird nicht abgeschnitten (#1487)");

  // 9b) jede Textzeile bleibt kurz genug für die Kopfzeile und beginnt mit dem Anbieter
  world.provider = {provider:"openhands", model:"deepseek-v4.1-flash"}; world.conv = {id:"conv-1", book:"buch", sandbox_id:"sb-1"};
  for (const sb of ["running", "paused", "starting", "none", "missing", "error", "unknown"]){
    world.check = {state:"ok", sandbox:sb}; world.status = {state:"ok", text:"OpenHands · deepseek-v4.1-flash"};
    const t = api.kiHeaderState().text;
    assert.ok(t.length <= 40, "kurz genug (" + sb + "): " + t);
    assert.match(t, /^OpenHands: /, "Anbieter zuerst (" + sb + ")");
    assert.equal(t.includes("deepseek"), false, "kein Modell in der Textzeile (" + sb + ")");
  }

  // 9c) #1487: Bei grauer Lampe nennt der Tooltip den nächsten Schritt – sonst liest sich
  // „Sandbox schläft“ wie „keine Verbindung“. Der Text der Zeile bleibt unverändert.
  world.status = {state:"ok", text:"OpenHands · deepseek-v4.1-flash"};
  world.conv = {id:"conv-1", book:"buch", sandbox_id:"sb-1"}; world.check = {state:"ok", sandbox:"paused"};
  h = api.kiHeaderRender();
  assert.equal(h.state, "idle", "schlafende Sandbox bleibt grau");
  assert.match(text.textContent, /Sandbox schläft/, "die Zeile nennt den Zustand");
  assert.match(btn.title, /Beim ersten Senden wird die Sandbox geweckt/, "Tooltip sagt, was passiert");
  assert.match(btn["aria-label"], /Beim ersten Senden wird die Sandbox geweckt/, "auch für die Vorlesehilfe");
  world.conv = null; world.check = {state:"ok", sandbox:"none"};
  h = api.kiHeaderRender();
  assert.match(btn.title, /Beim ersten Senden wird die Sitzung angelegt/, "ohne Sitzung: Hinweis auf das Anlegen");
  world.conv = {id:"conv-1", book:"buch", sandbox_id:"sb-1"}; world.check = {state:"ok", sandbox:"running"};
  h = api.kiHeaderRender();
  assert.equal(h.hinweis, "", "bei laufender Sandbox kein Hinweis");
  assert.equal(btn.title.includes("Beim ersten Senden"), false, "kein Hinweis im Normalbetrieb");

  // 11) #1487: Beim Start und beim Zurückkehren fragt die Lampe den Zustand nach – ohne Sandbox-Start.
  // Geprüft wird, dass nur gelesen wird (`ohBookCheck`), dass ein Netzfehler die Lampe nicht rot macht
  // und dass ohne geöffnetes Buch nichts passiert.
  {
    const calls = [], geschrieben = [], vorher = {state:"ok", text:"alt", at:1, sandbox:"running"};
    let stand = vorher;
    const m = make({
      ohKey: () => "konto",
      S: {book:"buch"},
      ohCheckGet: () => stand,
      ohCheckWrite: o => geschrieben.push(o),
      ohBookCheck: async o => { calls.push(o); stand = {state:"ok", sandbox:"paused"}; return stand; }
    });
    const r = await m.api.kiHeaderRefresh();
    assert.equal(calls.length, 1, "ein Leseaufruf beim Start");
    assert.equal(calls[0].force, false, "ohne force: der 60-Sekunden-Vorrat genügt");
    assert.equal(r.state, "idle", "schlafende Sandbox ist grau");
    assert.match(m.text.textContent, /Sandbox schläft/, "die Lampe zeigt den frischen Zustand");
    assert.equal(await m.api.kiHeaderRefresh(), null, "kein zweiter Aufruf kurz danach");
    assert.equal(calls.length, 1, "der Takt hält den zweiten Aufruf zurück");

    let stand2 = vorher;
    const m2 = make({
      ohKey: () => "konto", S: {book:"buch"}, ohCheckGet: () => stand2, ohCheckWrite: o => { geschrieben.push(o); stand2 = o; },
      ohBookCheck: async () => { stand2 = {state:"err", text:"Netz weg", sandbox:"unknown"}; return stand2; }
    });
    await m2.api.kiHeaderRefresh();
    assert.deepEqual(geschrieben.at(-1), vorher, "ein Netzfehler stellt den vorherigen Stand wieder her");
    assert.notEqual(m2.btn.dataset.state, "err", "die Lampe wird davon nicht rot");

    const ohne = make({ ohKey: () => "konto", S: {book:""}, ohCheckGet: () => vorher, ohCheckWrite(){}, ohBookCheck: async () => { throw new Error("darf nicht laufen"); } });
    assert.equal(await ohne.api.kiHeaderRefresh(), null, "ohne Buch kein Abruf");
    const ohneKey = make({ ohKey: () => "", S: {book:"buch"}, ohCheckGet: () => vorher, ohCheckWrite(){}, ohBookCheck: async () => { throw new Error("darf nicht laufen"); } });
    assert.equal(await ohneKey.api.kiHeaderRefresh(), null, "ohne Schlüssel kein Abruf");
  }

  // 10c) #1815: eine Quelle – bleibt die Auflösung leer, gilt die Wahl der Bibliothek (kiAktivProvider)
  {
    const m = make({kiAktivProvider: () => ({provider:"openhands", model:""}), kiProvider: () => ({provider:"", model:""})});
    const hh = m.api.kiHeaderRender();
    assert.equal(hh.state, "ok", "OpenHands auf Position 1 ist grün");
    assert.match(m.text.textContent, /^OpenHands: /, "die Kopfzeile nennt OpenHands");
  }

  // 10) Klick öffnet die KI-Einstellungen
  assert.equal(events.filter(e => e.type === "click").length, 1);
  events.find(e => e.type === "click").fn();
  assert.deepEqual(opened, ["ki"]);

  // #1487: Kopfzeile und Reiter KI nennen denselben Zustand mit demselben Wort. Die Ersatzworte im Kopfmodul
// dürfen nicht von ohSandboxWort abweichen, sonst stehen zwei Wahrheiten in der Oberfläche.
const einst = fs.readFileSync(path.join(__dirname, "..", "einstellungen-web.js"), "utf8");
const wort = (einst.match(/function ohSandboxWort\(st\)\{[^\n]*\}/) || [""])[0];
assert.ok(wort, "ohSandboxWort fehlt in einstellungen-web.js");
const wctx = {st:""}; vm.createContext(wctx); vm.runInContext(wort + "\nthis.w = ohSandboxWort;", wctx);
const kopf = (src.match(/function kiSbWort\(st\)\{[\s\S]*?\n\}/) || [""])[0];
assert.ok(kopf, "kiSbWort fehlt in kopf-status-web.js");
const kctx = {}; vm.createContext(kctx); vm.runInContext(kopf + "\nthis.w = kiSbWort;", kctx);
for (const st of ["running", "paused", "starting", "error", "missing", "none", "unbekannt"])
  assert.equal(kctx.w(st), wctx.w(st), "Zustandswort für " + st + " weicht ab");
assert.equal(wctx.w("paused"), "schläft", "„schläft“ ist das Wort der Kopfzeile, nicht „pausiert“");

console.log("kopfzeile-ki-status.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
