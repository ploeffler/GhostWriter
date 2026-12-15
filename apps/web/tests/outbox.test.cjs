// Outbox der eigenen Web-App (#662, #61): lokal sichern, später hochladen, bei Konflikt nichts überschreiben. Aufruf: node apps/web/tests/outbox.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "merge3.js"), "utf8") + "\n" + fs.readFileSync(path.join(__dirname, "..", "outbox-web.js"), "utf8");

function load(opts){
  opts = opts || {};
  const els = {unsaved:{hidden:true, className:"", textContent:"", innerHTML:""}, net:{hidden:true, className:"", textContent:""}};
  const pushes = [], prs = [], remote = opts.remote || {}, listeners = {};
  const ctx = {
    TOKEN:"tok-A", ACCOUNT:{login:"alice", user_id:11, key:"key-A"}, unknown:false, NET: {online:true, github:true}, S: {owner:"o", repo:"r", book:{branch:"b"}, view:"project"}, token: () => ctx.TOKEN, esc: s => String(s), $: id => els[id],
    chapters: () => [{sections:[{path:"chapters/01/a.md", title:"Eins"}]}], errText: e => "Fehler: " + e.message,
    document: {title:"GhostWriter"}, window: {addEventListener: (t, f) => { listeners[t] = f; }}, navigator: {}, setTimeout, Date, Promise, JSON, Array, Set, Map, Object, String, Int32Array, Error, Math,
    GW_PORTS: {agent:"Web", git: {
      account:async () => { if (ctx.unknown) throw {code:"account_unknown", message:"Konto unbekannt"}; return {...ctx.ACCOUNT}; },
      accountKey:async () => ctx.TOKEN === "tok-A" ? "key-A" : ctx.TOKEN === "tok-B" ? "key-B" : "",
      withAccount:async (a, run) => { const t = ctx.TOKEN; const guard = () => { if (!t || ctx.TOKEN !== t) throw {code:"account_changed", message:"Konto geändert"}; }; guard(); return run(guard); },
      pushFiles: async (b, f, m, a) => { if (opts.pushError) throw opts.pushError; pushes.push({b, f, m, a}); if (opts.onPush) await opts.onPush(ctx); }, createPR: async p => { prs.push(p); }}},
    prepareWork: async b => { if (opts.onPrepare) await opts.onPrepare(ctx); return "ghostwriter/" + b.branch; }, getFile: async (p, ref) => { if (remote[p] === undefined) throw {message:"404"}; return remote[p]; },
    openPR: async () => opts.pr === undefined ? null : opts.pr, loadBookData: async () => {}, show: () => {}
  };
  vm.runInNewContext(src + "\n;this.__x = {OB, obFlush, obRender, obPlace};", ctx);
  return {ctx, x: ctx.__x, els, pushes, prs, listeners};
}
const entry = (o) => Object.assign({repo:"o/r", book:{branch:"b", work_branch:""}, files:[{path:"chapters/01/a.md", content:"lokal"}], message:"M", action:"section.update", seen:{"chapters/01/a.md":"s1"}}, o || {});

(async () => {
  // Hinzufügen: Zähler, Leiste (nicht wegklickbar), Tab-Titel, Ort verständlich
  let t = load({remote:{"chapters/01/a.md":{sha:"s1", text:"alt"}}});
  const P = t.ctx.GW_PORTS.outbox;
  assert.equal(await P.add(entry()), 1);
  assert.equal(t.els.unsaved.hidden, false);
  assert.match(t.els.unsaved.innerHTML, /1 Änderung nur auf diesem Gerät – noch nicht hochgeladen/);
  assert.match(t.els.unsaved.innerHTML, /Jetzt hochladen/);
  assert.match(t.els.unsaved.innerHTML, /Abschnitt 1\.1 „Eins“/);
  assert.equal(t.ctx.document.title, "(1) GhostWriter");
  assert.equal(await P.pending("b"), true); assert.equal(await P.pending("anderes"), false);
  assert.equal(JSON.stringify(await P.overlay("b")), JSON.stringify([{path:"chapters/01/a.md", content:"lokal"}]));
  // Offline: kein Knopf, klarer Text; Verlassen fragt (beforeunload)
  t.ctx.NET.online = false; await t.x.obRender();
  assert.match(t.els.unsaved.innerHTML, /offline · 1 Änderung wartet auf Abgleich/); assert.match(t.els.unsaved.innerHTML, /Hochladen, sobald wieder Netz da ist/); assert.doesNotMatch(t.els.unsaved.innerHTML, /Jetzt hochladen/);
  assert.equal(P.blocked("proof").blocked, true); assert.match(P.blocked("proof").reason, /Probedruck braucht eine Verbindung/);
  let ev = {prevented:false, preventDefault() { this.prevented = true; }}; t.listeners.beforeunload(ev); assert.equal(ev.prevented, true);
  await P.flush(); assert.equal(t.pushes.length, 0, "offline wird nichts hochgeladen");
  // Wieder online: unverändert auf GitHub → hochladen, Eintrag weg, PR angelegt, ruhiger Abgleichstand bleibt sichtbar
  t.ctx.NET.online = true; await P.flush();
  assert.equal(t.pushes.length, 1); assert.equal(t.pushes[0].b, "ghostwriter/b"); assert.equal(t.pushes[0].m, "M"); assert.equal(t.pushes[0].a, "section.update");
  assert.equal(t.prs.length, 1); assert.equal((await P.list()).length, 0); assert.equal(t.els.unsaved.hidden, false);
  assert.match(t.els.unsaved.textContent, /Abgeglichen um \d\d:\d\d · alice\./);
  const sync = await P.status(); assert.ok(sync.at > 0); assert.equal(sync.account.login, "alice"); assert.equal(sync.pending, 0); assert.equal(sync.offline, false);
  assert.equal(P.blocked("proof").blocked, false); assert.equal(P.blocked("proof").reason, "");
  // Der Abgleichstand ist kontogetrennt und übersteht ein erneutes Rendern (Neuladen).
  await t.x.obRender(); assert.match(t.els.unsaved.textContent, /Abgeglichen um/);
  t.ctx.ACCOUNT = {login:"bob", user_id:22, key:"key-B"}; await t.x.obRender(); assert.equal(t.els.unsaved.hidden, true, "fremdes Konto sieht den Abgleichstand nicht");
  t.ctx.ACCOUNT = {login:"alice", user_id:11, key:"key-A"}; await t.x.obRender(); assert.match(t.els.unsaved.textContent, /Abgeglichen um/);
  assert.equal(t.ctx.document.title, "GhostWriter");
  ev = {prevented:false, preventDefault() { this.prevented = true; }}; t.listeners.beforeunload(ev); assert.equal(ev.prevented, false);

  // Konflikt: Datei auf GitHub inzwischen geändert → nichts überschrieben, Eintrag bleibt, spätere Einträge am selben Buch warten
  t = load({remote:{"chapters/01/a.md":{sha:"s2", text:"andere Fassung"}}});
  await t.ctx.GW_PORTS.outbox.add(entry()); await t.ctx.GW_PORTS.outbox.add(entry({files:[{path:"chapters/01/neu.md", content:"x"}], seen:{}}));
  await t.ctx.GW_PORTS.outbox.flush();
  assert.equal(t.pushes.length, 0, "bei Konflikt wird nichts hochgeladen");
  const left = await t.ctx.GW_PORTS.outbox.list(); assert.equal(left.length, 2); assert.equal(left[0].state, "konflikt"); assert.equal(left[1].state, "wartet");
  assert.match(t.els.unsaved.innerHTML, /1 ungelöster Konflikt/); assert.match(t.els.unsaved.innerHTML, /data-act="outbox-resolve"/); assert.match(t.els.unsaved.innerHTML, /nichts wurde überschrieben/);

  // Mit Ausgangstext: verschiedene Absätze → von selbst zusammengeführt und hochgeladen
  const P3 = (...a) => a.join("\n\n");
  t = load({remote:{"chapters/01/a.md":{sha:"s2", text:P3("Kopf", "A", "B", "C remote")}}});
  await t.ctx.GW_PORTS.outbox.add(entry({files:[{path:"chapters/01/a.md", content:P3("Kopf", "A lokal", "B", "C")}], base:{"chapters/01/a.md":P3("Kopf", "A", "B", "C")}}));
  await t.ctx.GW_PORTS.outbox.flush();
  assert.equal(t.pushes.length, 1); assert.equal(t.pushes[0].f[0].content, P3("Kopf", "A lokal", "B", "C remote"));
  assert.match(t.pushes[0].m, /zusammengeführt/); assert.equal((await t.ctx.GW_PORTS.outbox.list()).length, 0);
  // Mit Ausgangstext, aber gleicher Absatz verschieden: Konflikt, GitHub-Fassung zur Anzeige im Eintrag, nichts hochgeladen
  t = load({remote:{"chapters/01/a.md":{sha:"s2", text:P3("Kopf", "A remote", "B", "C")}}});
  await t.ctx.GW_PORTS.outbox.add(entry({files:[{path:"chapters/01/a.md", content:P3("Kopf", "A lokal", "B", "C")}], base:{"chapters/01/a.md":P3("Kopf", "A", "B", "C")}}));
  await t.ctx.GW_PORTS.outbox.flush();
  const kf = (await t.ctx.GW_PORTS.outbox.list())[0]; assert.equal(t.pushes.length, 0); assert.equal(kf.state, "konflikt");
  assert.equal(kf.conflict.path, "chapters/01/a.md"); assert.equal(kf.conflict.remote.sha, "s2"); assert.match(kf.conflict.remote.text, /A remote/);
  // „Später“-Einträge halten nichts auf und werden nicht hochgeladen
  kf.state = "spaeter"; kf.branch = "ghostwriter/konflikt-b-x"; await t.x.OB.put(kf);
  await t.ctx.GW_PORTS.outbox.add(entry({files:[{path:"chapters/01/neu.md", content:"n"}], seen:{}}));
  await t.ctx.GW_PORTS.outbox.flush();
  assert.equal(t.pushes.length, 1); assert.equal(t.pushes[0].f[0].path, "chapters/01/neu.md");
  await t.x.obRender(); assert.match(t.els.unsaved.innerHTML, /1 Konflikt später zu lösen/);

  // Schon identisch auf GitHub (etwa nach unklarem Fehler): kein doppelter Commit, Eintrag verschwindet
  t = load({remote:{"chapters/01/a.md":{sha:"s9", text:"lokal"}}});
  await t.ctx.GW_PORTS.outbox.add(entry()); await t.ctx.GW_PORTS.outbox.flush();
  assert.equal(t.pushes.length, 0); assert.equal((await t.ctx.GW_PORTS.outbox.list()).length, 0);

  // Netzfehler beim Hochladen: Eintrag bleibt unverändert liegen (später erneut); anderer Fehler: als Fehler markiert, nichts geht verloren
  t = load({remote:{"chapters/01/a.md":{sha:"s1", text:"alt"}}, pushError:{code:"offline", message:"x"}});
  await t.ctx.GW_PORTS.outbox.add(entry()); await t.ctx.GW_PORTS.outbox.flush();
  assert.equal((await t.ctx.GW_PORTS.outbox.list())[0].state, "wartet");
  t = load({remote:{"chapters/01/a.md":{sha:"s1", text:"alt"}}, pushError:{code:"http_403", message:"verboten"}});
  await t.ctx.GW_PORTS.outbox.add(entry()); await t.ctx.GW_PORTS.outbox.flush();
  const f = (await t.ctx.GW_PORTS.outbox.list())[0]; assert.equal(f.state, "fehler"); assert.match(f.error, /verboten/); assert.match(t.els.unsaved.innerHTML, /nicht hochgeladen/);

  // Anderes Repository ist geöffnet: Einträge fremder Repositorys werden nicht angefasst
  t = load({remote:{"chapters/01/a.md":{sha:"s1", text:"alt"}}});
  await t.ctx.GW_PORTS.outbox.add(entry({repo:"x/y"})); await t.ctx.GW_PORTS.outbox.flush();
  assert.equal(t.pushes.length, 0); assert.equal(await t.ctx.GW_PORTS.outbox.pending(), false);   // gehört nicht zu o/r
  // Älter als 24 Stunden: Erinnerung
  t = load(); await t.ctx.GW_PORTS.outbox.add(entry()); const old = (await t.x.OB.all())[0]; old.created = Date.now() - 25 * 3600 * 1000; await t.x.OB.put(old); await t.x.obRender();
  assert.match(t.els.unsaved.innerHTML, /mehr als 24 Stunden/);
  // Ohne dauerhaften Speicher (Rückfall im Arbeitsspeicher) wird gewarnt
  assert.match(t.els.unsaved.innerHTML, /keinen dauerhaften Speicher/);
  // Konto wird beim Anlegen festgehalten. Ein anderes Konto darf weder hochladen noch lokale Texte überlagern.
  t = load({remote:{"chapters/01/a.md":{sha:"s1", text:"alt"}}});
  await t.ctx.GW_PORTS.outbox.add(entry());
  let own = (await t.x.OB.all())[0]; assert.equal(own.login, "alice"); assert.equal(own.user_id, 11);
  t.ctx.TOKEN = "tok-B"; t.ctx.ACCOUNT = {login:"bob", user_id:22, key:"key-B"};
  await t.ctx.GW_PORTS.outbox.flush();
  assert.equal(t.pushes.length, 0); assert.equal((await t.x.OB.all()).length, 1);
  assert.match(t.els.unsaved.innerHTML, /Wechsle zum Konto alice, um hochzuladen/);
  assert.equal(await t.ctx.GW_PORTS.outbox.pending("b"), false); assert.equal(await t.ctx.GW_PORTS.outbox.count(), 0);
  assert.equal((await t.ctx.GW_PORTS.outbox.overlay("b")).length, 0);
  t.ctx.TOKEN = "tok-A"; t.ctx.ACCOUNT = {login:"alice-renamed", user_id:11, key:"key-A"};
  await t.ctx.GW_PORTS.outbox.flush(); assert.equal(t.pushes.length, 1); assert.equal((await t.x.OB.all()).length, 0);
  // Echte Alt-Einträge ohne Kontofelder gehören nach dem Update zum frisch bestätigten Konto.
  t = load({remote:{"chapters/01/a.md":{sha:"s1", text:"alt"}}});
  await t.x.OB.put(entry({created:Date.now(), state:"wartet"})); await t.ctx.GW_PORTS.outbox.flush();
  assert.equal(t.pushes.length, 1); assert.equal((await t.x.OB.all()).length, 0);
  // Neue unbekannte Einträge bleiben lokal erhalten; sie sind keine Alt-Einträge und werden nicht Bob zugeordnet.
  t = load({remote:{"chapters/01/a.md":{sha:"s1", text:"alt"}}}); t.ctx.unknown = true;
  await t.ctx.GW_PORTS.outbox.add(entry()); own = (await t.x.OB.all())[0];
  assert.equal(own.account_version, 1); assert.equal(own.user_id, null); assert.equal(own.account_key, "key-A");
  await t.ctx.GW_PORTS.outbox.flush(); assert.equal(t.pushes.length, 0); assert.match(t.els.unsaved.innerHTML, /Konto unbekannt/);
  t.ctx.unknown = false; t.ctx.TOKEN = "tok-B"; t.ctx.ACCOUNT = {login:"bob", user_id:22, key:"key-B"};
  await t.ctx.GW_PORTS.outbox.flush(); assert.equal(t.pushes.length, 0); assert.equal((await t.x.OB.all())[0].user_id, null);
  t.ctx.TOKEN = "tok-A"; t.ctx.ACCOUNT = {login:"alice", user_id:11, key:"key-A"};
  await t.ctx.GW_PORTS.outbox.flush(); assert.equal(t.pushes.length, 1);
  // Ohne gesicherte Bindung (kein Token/Fingerabdruck) bleibt ein neuer unbekannter Eintrag auch später unzugeordnet.
  t = load(); t.ctx.unknown = true; t.ctx.TOKEN = ""; await t.ctx.GW_PORTS.outbox.add(entry());
  t.ctx.unknown = false; t.ctx.TOKEN = "tok-A"; await t.ctx.GW_PORTS.outbox.flush();
  assert.equal(t.pushes.length, 0); assert.equal((await t.x.OB.all())[0].user_id, null);
  // Abmelden/Kontowechsel während prepareWork: nicht schreiben, nicht löschen, kein Fehlerzustand am fremden Eintrag.
  t = load({onPrepare:ctx => { ctx.TOKEN = "tok-B"; ctx.ACCOUNT = {login:"bob", user_id:22, key:"key-B"}; }});
  await t.ctx.GW_PORTS.outbox.add(entry()); await t.ctx.GW_PORTS.outbox.flush();
  assert.equal(t.pushes.length, 0); own = (await t.x.OB.all())[0]; assert.equal(own.user_id, 11); assert.equal(own.state, "wartet");
  assert.match(t.els.unsaved.innerHTML, /Konto geändert/);
  // Bei Logout während des Uploads bleibt der Eintrag für den sicheren Wiederanlauf erhalten.
  t = load({onPush:ctx => { ctx.TOKEN = ""; }, remote:{"chapters/01/a.md":{sha:"s1", text:"alt"}}});
  await t.ctx.GW_PORTS.outbox.add(entry()); await t.ctx.GW_PORTS.outbox.flush();
  assert.equal(t.pushes.length, 1); assert.equal(t.prs.length, 0); assert.equal((await t.x.OB.all()).length, 1);
  // Ein unbekanntes Konto ordnet auch echte Alt-Einträge nicht zu.
  t = load(); await t.x.OB.put(entry()); t.ctx.unknown = true; await t.ctx.GW_PORTS.outbox.flush();
  assert.equal(t.pushes.length, 0); assert.equal((await t.x.OB.all())[0].user_id, undefined);
  console.log("outbox ok");
})().catch(e => { console.error(e); process.exit(1); });
