// Gesundheitsblock der Sandbox (#1251, Q417): Bereit/Eingeschränkt/Gestört aus echten API-Antworten, Rohwerte
// ohne Secrets, Aktionen nur bei Bedarf. Aufruf: node apps/web/tests/sandbox-gesundheit.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");
const escHtml = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const ctx = {esc:escHtml, fmtTime:t => new Date(t).toISOString().slice(0, 16).replace("T", " "), console, Date};
vm.createContext(ctx);
// ohStateName aus einstellungen-web.js, alles andere aus dem Wächter.
const einst = harness.read("einstellungen-web.js");
const m = einst.match(/function ohStateName\([\s\S]*?\n}\n/); assert.ok(m, "ohStateName");
vm.runInContext(m[0], ctx);
harness.run(ctx, ["sandbox-wach-web.js"]);
vm.runInContext("this.api = {SW, SW_STUFEN, swStufe, swDaten, swUrteil, swRoh, swBlockHtml, swTermAuffaellig, swTermText};", ctx);
const api = ctx.api, J = v => JSON.parse(JSON.stringify(v));

// Fixtures: Ausschnitte aus echten Antworten, ohne Secrets. Zeitstempel als Millisekunden.
const T = Date.UTC(2026, 11, 18, 9, 0);
const sandboxOk = {id:"sb-1", status:"RUNNING", created_at:T, repositories:[{name:"bibliothek/buch", status:"cloned"}]};
const convOk = {id:"conv-1", sandbox_status:"RUNNING", execution_status:"idle"};
const anchorOk = {sandbox_id:"sb-1", conversation_id:"conv-1", at:T + 1000};

// 1) Bereit: Sandbox läuft, Repository geklont, Anker bereit
let d = api.swDaten(sandboxOk, convOk, anchorOk);
let u = api.swUrteil(d);
assert.equal(u.id, "bereit"); assert.equal(u.label, "Bereit"); assert.equal(u.cls, "ok");
assert.equal(u.gruende.length, 1);
assert.match(u.gruende[0].text, /Sandbox läuft, Repository geklont, Anker bereit/);
assert.deepEqual(J(api.swRoh(d).map(z => z.name)), ["Sandbox", "Angelegt", "Letzte Beendigung", "Anker-Sitzung", "bibliothek/buch"]);
assert.equal(api.swRoh(d)[0].wert, "running", "Rohwert ist der Zustand, nicht das Etikett");

// 2) Eingeschränkt: pausiert, startend, status_detail, Klon-Fehler, Anker sieht anderes
assert.equal(api.swUrteil(api.swDaten({id:"sb-1", status:"PAUSED", created_at:T}, convOk, anchorOk)).id, "eingeschraenkt");
assert.match(api.swUrteil(api.swDaten({status:"PAUSED"}, null, null)).gruende[0].text, /schläft/);
assert.equal(api.swUrteil(api.swDaten({status:"STARTING"}, null, null)).id, "eingeschraenkt");
let d2 = api.swDaten({status:"RUNNING", status_detail:"image pull failed", repositories:[{name:"bibliothek/buch", status:"cloned"}]}, convOk, anchorOk);
assert.equal(api.swUrteil(d2).id, "eingeschraenkt", "status_detail macht eingeschränkt");
assert.match(api.swUrteil(d2).gruende.map(g => g.text).join(" "), /image pull failed/, "status_detail steht im Grund");
assert.equal(api.swRoh(d2)[0].wert, "running – image pull failed", "status_detail steht im Rohwert");
d2 = api.swDaten({status:"RUNNING", repositories:[{name:"bibliothek/buch", status:"error", error:"clone failed: 403"}]}, convOk, anchorOk);
assert.equal(api.swUrteil(d2).id, "eingeschraenkt", "Klon-Fehler macht eingeschränkt");
assert.match(api.swUrteil(d2).gruende.map(g => g.text).join(" "), /Klon-Fehler – clone failed: 403/);
assert.match(api.swRoh(d2).pop().wert, /error – clone failed: 403/, "der Klon-Fehler wird gezeigt, nicht verschluckt");
d2 = api.swDaten(sandboxOk, {sandbox_status:"PAUSED", execution_status:"idle"}, anchorOk);
assert.equal(api.swUrteil(d2).id, "eingeschraenkt", "Anker sieht eine schlafende Sandbox");
assert.match(api.swUrteil(d2).gruende.map(g => g.text).join(" "), /Anker-Sitzung sieht die Sandbox als paused/);
d2 = api.swDaten({status:"RUNNING", created_at:T + 5000}, convOk, {sandbox_id:"sb-1", conversation_id:"conv-1", at:T});
assert.equal(api.swUrteil(d2).id, "eingeschraenkt", "veralteter Anker");
assert.match(api.swUrteil(d2).gruende.map(g => g.text).join(" "), /Anker ist älter als die Sandbox/);

// 3) Gestört: ERROR, fehlende Sandbox, gescheiterte Anker-Sitzung, auffällige Beendigung
assert.equal(api.swUrteil(api.swDaten({status:"ERROR"}, null, anchorOk)).id, "gestoert");
assert.match(api.swUrteil(api.swDaten({status:"ERROR"}, null, null)).gruende[0].text, /Fehler/);
const fehlt = api.swDaten(null, convOk, anchorOk, "missing");
assert.equal(fehlt.state, "missing");
assert.equal(api.swUrteil(fehlt).id, "gestoert");
assert.match(api.swUrteil(fehlt).gruende[0].text, /nicht mehr vorhanden/);
assert.equal(api.swUrteil(api.swDaten(null, null, null, "none")).id, "gestoert", "ohne Sandbox gestört");
d2 = api.swDaten(sandboxOk, {sandbox_status:"RUNNING", execution_status:"error"}, anchorOk);
assert.equal(api.swUrteil(d2).id, "gestoert", "gescheiterte Anker-Sitzung");
assert.match(api.swUrteil(d2).gruende.map(g => g.text).join(" "), /gescheitert \(error\)/);
assert.equal(api.swTermAuffaellig({reason:"oom", exit:null}), true);
assert.equal(api.swTermAuffaellig({reason:"exit", exit:137}), true, "Code ungleich 0 ist auffällig");
assert.equal(api.swTermAuffaellig({reason:"stop", exit:0}), false);
assert.equal(api.swTermAuffaellig(null), false);
d2 = api.swDaten({status:"RUNNING", last_termination:{reason:"oom", exit_code:137, at:T}}, convOk, anchorOk);
assert.equal(api.swUrteil(d2).id, "gestoert", "auffällige letzte Beendigung");
assert.match(api.swRoh(d2).find(z => z.name === "Letzte Beendigung").wert, /oom, Code 137/);

// 4) Unbekannt und noch nicht geprüft: eingeschränkt, nie grün
assert.equal(api.swUrteil(api.swDaten({status:"WAT"}, null, null)).id, "eingeschraenkt");
assert.equal(api.swUrteil(null).id, "eingeschraenkt");
assert.match(api.swUrteil(null).gruende[0].text, /Noch nicht geprüft/);

// 5) Keine Secrets: fremde Felder und Schlüssel werden nicht übernommen und nicht angezeigt
const fremd = {id:"sb-1", status:"RUNNING", created_at:T, api_key:"sk-live-123", token:"ghp_abc", env:{OPENHANDS_API_KEY:"sk-live-123"},
  repositories:[{name:"bibliothek/buch", status:"cloned", credentials:"ghp_abc"}], secrets:["sk-live-123"]};
const ds = api.swDaten(fremd, {sandbox_status:"RUNNING", execution_status:"idle", access_token:"ghp_abc"}, anchorOk);
const alsText = JSON.stringify(ds) + api.swBlockHtml(ds, {quota:"3 von 10 Sandbox-Starts heute"});
assert.equal(/sk-live-123|ghp_abc|OPENHANDS_API_KEY/.test(alsText), false, "keine Secrets in Daten oder Anzeige");
assert.deepEqual(J(Object.keys(ds).sort()), ["anchorAt", "anchorSandbox", "convExecution", "convSandbox", "created", "repos", "sandboxId", "state", "statusDetail", "termination"]);

// 6) Block: Stufe sichtbar, Knöpfe nur wenn sie passen, Kontingent getrennt
const html = api.swBlockHtml(api.swDaten(sandboxOk, convOk, anchorOk), {quota:"3 von 10 Sandbox-Starts heute"});
assert.match(html, /data-stufe="bereit"/);
assert.match(html, /class="gw-sw-stufe ok"/);
assert.match(html, /data-act="set-oh-gesundheit-pruefen"/);
assert.equal(/set-oh-gesundheit-resume/.test(html), false, "kein Fortsetzen bei laufender Sandbox");
assert.equal(/set-oh-sandbox-reinit/.test(html), false, "kein Neu aufbauen bei laufender Sandbox");
assert.match(html, /Kontingent: 3 von 10 Sandbox-Starts heute/, "Kontingent steht getrennt daneben");
const pauseHtml = api.swBlockHtml(api.swDaten({status:"PAUSED"}, convOk, anchorOk));
assert.match(pauseHtml, /data-act="set-oh-gesundheit-resume"/, "Fortsetzen bei PAUSED");
assert.match(pauseHtml, /data-stufe="eingeschraenkt"/);
const errorHtml = api.swBlockHtml(api.swDaten({status:"ERROR"}, null, anchorOk));
assert.match(errorHtml, /data-act="set-oh-sandbox-reinit"/, "Neu aufbauen bei ERROR");
assert.match(errorHtml, /data-stufe="gestoert"/);
assert.match(api.swBlockHtml(null), /noch nicht geprüft/);
assert.match(api.swBlockHtml(null, {msg:"Netz weg"}), /Netz weg/);
assert.match(api.swBlockHtml(api.swDaten({status:"ERROR"}, null, null), {}), /<li>/, "Gründe stehen als Liste");

console.log("sandbox-gesundheit.test.cjs: ok");
