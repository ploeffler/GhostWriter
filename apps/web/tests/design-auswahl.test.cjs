// Design-Auswahl (#1448): vier Varianten, Helligkeit getrennt, lokale Wahl vor Profil-Vorgabe,
// Profil nur mit design und updated, Konflikt beim Nachtrag, Neustart und zwei Instanzen.
// Aufruf: node apps/web/tests/design-auswahl.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "design-auswahl-web.js"), "utf8");
const settingsSrc = fs.readFileSync(path.join(__dirname, "..", "einstellungen-web.js"), "utf8");

function makeStore(init){
  const m = new Map(Object.entries(init || {}));
  return {get:k => m.has(k) ? m.get(k) : null, set:(k, v) => m.set(k, String(v)), map:m};
}
function makeDoc(){
  const root = {
    attrs:{},
    setAttribute(k, v){ this.attrs[k] = String(v); },
    getAttribute(k){ return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k){ delete this.attrs[k]; }
  };
  return {documentElement:root, addEventListener(){}, getElementById(){ return null; }, querySelector(){ return null; }};
}
function load(opts){
  opts = opts || {};
  const store = opts.store || makeStore(), doc = makeDoc(), files = Object.assign({}, opts.files), calls = {get:[], push:[]};
  const ctx = {
    store, document:doc, console,
    S:{owner:opts.owner === undefined ? "lib" : opts.owner, repo:opts.repo === undefined ? "book" : opts.repo, login:opts.login || "peter"},
    GW_PORTS:{git:{
      async getFile(p, branch, o){
        calls.get.push({path:p, branch, optional:!!(o && o.optional)});
        if (opts.offline) throw {code:"offline", message:"Keine Verbindung zu GitHub."};
        if (Object.prototype.hasOwnProperty.call(files, p)) return {text:files[p], sha:"blob-" + p, commit:opts.head || "head-1"};
        if (o && o.optional) return null;
        throw {code:"http_404", message:"Nicht gefunden"};
      },
      async pushFiles(branch, list, message, action, removes, expected){
        calls.push.push({branch, files:list, message, action, expected});
        if (opts.pushError) throw opts.pushError;
        files[list[0].path] = list[0].content;
      }
    }, outbox:opts.outbox || null},
    accActiveId:() => opts.acc || 0,
    accActive:() => ({login:opts.login || "peter", user_id:opts.acc || 0}),
    defaultBranch:async () => "main",
    needWrite(){},
    errText:e => (e && (e.message || e.code)) || String(e)
  };
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {gwDesignStart, gwDesignApply, gwDesignOn, gwDesignSetLocal, gwDesignResetLocal, gwDesignSetTheme, gwDesignTheme, gwDesignRefresh, gwDesignProfileSave, gwDesignProfileParse, gwDesignProfilePath, gwDesignEinstellungHtml, gwDesignStatusHtml, GW_DESIGN, GW_DESIGN_IDS};", ctx);
  return {ctx, calls, store, doc, files};
}

(async () => {
  const parsed = load({});
  const okProfile = parsed.ctx.api.gwDesignProfileParse('design: papier\nupdated: "2026-12-17T12:00:00Z"\n');
  assert.equal(okProfile.design, "papier");
  assert.equal(okProfile.updated, "2026-12-17T12:00:00Z");
  for (const bad of ['design: papier\nupdated: "x"\nextra: 1\n', 'design: alt\nupdated: "x"\n', 'design: papier\n', 'design: papier\ndesign: ozean\nupdated: "x"\n', 'design: papier\nupdated: "kein Zeitpunkt"\n']){
    assert.match(parsed.ctx.api.gwDesignProfileParse(bad).error, /unbekannt|fehlt|doppelt|Zeitpunkt/);
  }
  assert.equal(parsed.ctx.api.gwDesignProfilePath("Peter"), "profil/peter.yml");
  assert.equal(parsed.ctx.api.gwDesignProfilePath("peter/../x"), "");

  const first = load({acc:1});
  assert.equal(first.ctx.api.gwDesignStart().design, "standard");
  assert.equal(first.doc.documentElement.getAttribute("data-design"), null);
  assert.equal(first.doc.documentElement.getAttribute("data-theme"), null);
  for (const id of ["standard", "papier", "kontrast", "ozean"]){
    first.ctx.api.gwDesignSetLocal(id);
    assert.equal(first.ctx.api.gwDesignOn().design, id);
    assert.equal(first.doc.documentElement.getAttribute("data-design"), id === "standard" ? null : id);
  }
  first.ctx.api.gwDesignSetTheme("dark");
  assert.equal(first.doc.documentElement.getAttribute("data-theme"), "dark");
  assert.equal(first.doc.documentElement.getAttribute("data-design"), "ozean");
  first.ctx.api.gwDesignSetTheme("light");
  assert.equal(first.doc.documentElement.getAttribute("data-theme"), "light");
  assert.equal(first.doc.documentElement.getAttribute("data-design"), "ozean");
  first.ctx.api.gwDesignSetTheme("auto");
  assert.equal(first.doc.documentElement.getAttribute("data-theme"), null);

  first.store.set("gw.design.local.u1:lib/book", JSON.stringify({design:"alt"}));
  assert.equal(first.ctx.api.gwDesignStart().design, "standard", "unbekannte alte ID fällt auf Standard");

  const second = load({store:first.store, acc:2});
  assert.equal(second.ctx.api.gwDesignStart().design, "standard", "andere Instanz hat keine lokale Wahl");
  second.ctx.api.gwDesignSetLocal("kontrast");
  assert.equal(second.ctx.api.gwDesignOn().design, "kontrast");
  const again = load({store:first.store, acc:1});
  assert.equal(again.ctx.api.gwDesignStart().design, "standard");

  const profileText = 'design: ozean\nupdated: "2026-12-17T12:00:00Z"\n';
  const profile = load({acc:1, files:{"profil/peter.yml":profileText}});
  await profile.ctx.api.gwDesignRefresh();
  assert.equal(profile.ctx.api.gwDesignOn().design, "ozean");
  assert.equal(profile.ctx.api.gwDesignOn().source, "profile");
  assert.equal(profile.doc.documentElement.getAttribute("data-design"), "ozean");

  profile.ctx.api.gwDesignSetLocal("kontrast");
  assert.equal(profile.ctx.api.gwDesignOn().source, "local");
  assert.equal(profile.doc.documentElement.getAttribute("data-design"), "kontrast");
  profile.ctx.api.gwDesignResetLocal();
  await profile.ctx.api.gwDesignRefresh();
  assert.equal(profile.ctx.api.gwDesignOn().design, "ozean");

  const changed = load({store:profile.store, acc:1, files:{"profil/peter.yml":'design: papier\nupdated: "2026-12-17T13:00:00Z"\n'}});
  assert.equal(changed.ctx.api.gwDesignStart().design, "ozean", "letzte bestätigte Vorgabe überbrückt den Start");
  await changed.ctx.api.gwDesignRefresh();
  assert.equal(changed.ctx.api.gwDesignOn().design, "papier", "Profilwechsel wird übernommen");
  changed.ctx.api.gwDesignSetLocal("kontrast");
  await changed.ctx.api.gwDesignRefresh();
  assert.equal(changed.ctx.api.gwDesignOn().design, "kontrast", "Profilwechsel überschreibt keine lokale Abweichung");
  changed.ctx.api.gwDesignResetLocal();
  changed.files["profil/peter.yml"] = 'design: ozean\nupdated: "2026-12-17T14:00:00Z"\n';
  await changed.ctx.api.gwDesignRefresh(true);
  assert.equal(changed.ctx.api.gwDesignOn().design, "ozean", "erzwungenes Neuladen holt die neue Profil-Vorgabe");

  changed.ctx.api.gwDesignSetLocal("kontrast");
  const offline = load({store:changed.store, acc:1, offline:true});
  assert.equal(offline.ctx.api.gwDesignStart().design, "kontrast");
  await offline.ctx.api.gwDesignRefresh();
  assert.equal(offline.ctx.api.gwDesignOn().design, "kontrast");
  assert.match(offline.ctx.api.gwDesignStatusHtml(), /nicht gelesen/);

  const queued = [];
  const offlineSave = load({acc:1, files:{"profil/peter.yml":profileText, "ghostwriter.yml":"structure: {}\n"}, pushError:{code:"offline", message:"Keine Verbindung"},
    outbox:{add:async e => { queued.push(e); return 1; }}});
  offlineSave.ctx.api.gwDesignSetLocal("ozean");
  const queuedResult = await offlineSave.ctx.api.gwDesignProfileSave("ozean");
  assert.equal(queuedResult.queued, true);
  assert.equal(queued.length, 1);
  assert.equal(queued[0].book.branch, "main");
  assert.equal(queued[0].book.work_branch, "main");
  assert.equal(queued[0].files[0].path, "profil/peter.yml");
  assert.equal(queued[0].seen["profil/peter.yml"], "blob-profil/peter.yml");
  assert.equal(queued[0].base["profil/peter.yml"], profileText);
  assert.equal(offlineSave.ctx.api.gwDesignOn().source, "local", "vorgemerkte Profil-Vorgabe lässt die lokale Wahl stehen");
  assert.equal(offlineSave.ctx.api.gwDesignOn().design, "ozean");

  const conflict = load({acc:1, pushError:{code:"http_409", message:"changed"}});
  conflict.ctx.api.gwDesignSetLocal("ozean");
  await assert.rejects(conflict.ctx.api.gwDesignProfileSave("ozean"), e => e.code === "conflict");
  assert.equal(conflict.ctx.api.gwDesignOn().source, "local");
  assert.equal(conflict.ctx.api.gwDesignOn().design, "ozean", "Konflikt lässt die lokale Wahl stehen");

  const saved = load({acc:1, head:"head-9", files:{"ghostwriter.yml":"structure: {}\n"}});
  saved.ctx.api.gwDesignSetLocal("ozean");
  await saved.ctx.api.gwDesignProfileSave("ozean");
  assert.equal(saved.calls.push.length, 1);
  assert.equal(saved.calls.push[0].branch, "main");
  assert.equal(saved.calls.push[0].expected, "head-9");
  assert.match(saved.calls.push[0].files[0].content, /^design: ozean\nupdated: "[^"]+"\n$/);
  assert.equal(saved.ctx.api.gwDesignOn().source, "profile");
  assert.equal(saved.ctx.api.gwDesignOn().design, "ozean");
  assert.equal(saved.ctx.api.gwDesignOn().local, "");

  const html = saved.ctx.api.gwDesignEinstellungHtml();
  assert.match(html, /data-gw-design-einstellung="1"/);
  assert.match(html, /<b>Design<\/b>/);
  assert.match(html, /data-act="gw-design"/);
  assert.match(html, /data-act="gw-design-theme"/);
  assert.match(html, /value="ozean" selected/);
  assert.match(settingsSrc, /darstellung:[^\n]*gwDesignEinstellungHtml\(\)/, "Designzeile hängt im Reiter Darstellung");

  // #1033: Beim Start und offline steht die Instanz (Konto und Repository) noch nicht fest. Dann malt die App
  // die zuletzt gewählte Gestaltung des Geräts, statt auf Standard zurückzufallen.
  const mitBuch = load({acc:1});
  assert.equal(mitBuch.ctx.api.gwDesignStart().source, "standard", "frisches Gerät startet mit Standard");
  mitBuch.ctx.api.gwDesignSetLocal("ozean");
  assert.equal(JSON.parse(mitBuch.store.get("gw.design.last")).design, "ozean", "Wahl wird als Gerätewahl gemerkt");

  const nachNeustart = load({store:mitBuch.store, acc:0, owner:0, repo:0});
  assert.equal(nachNeustart.ctx.api.gwDesignStart().design, "ozean", "Neustart ohne bekannte Instanz behält die Wahl");
  assert.equal(nachNeustart.doc.documentElement.getAttribute("data-design"), "ozean");
  assert.equal(nachNeustart.ctx.api.gwDesignOn().source, "last");
  assert.match(nachNeustart.ctx.api.gwDesignStatusHtml(), /Zuletzt gewählt:<\/b> Ozean/);

  mitBuch.ctx.api.gwDesignSetLocal("standard");
  assert.equal(JSON.parse(mitBuch.store.get("gw.design.last")).design, "standard", "ausdrückliches Standard wird gemerkt");
  assert.equal(load({store:mitBuch.store, acc:0, owner:0, repo:0}).ctx.api.gwDesignStart().design, "standard");

  mitBuch.ctx.api.gwDesignSetLocal("ozean");
  const offlineOhneWahl = load({store:mitBuch.store, acc:7, offline:true});
  await offlineOhneWahl.ctx.api.gwDesignRefresh();
  assert.equal(offlineOhneWahl.ctx.api.gwDesignOn().design, "ozean", "offline bleibt die zuletzt gewählte Gestaltung");
  assert.match(offlineOhneWahl.ctx.api.gwDesignStatusHtml(), /Zuletzt gewählt:<\/b> Ozean/);

  const ohneVorgabe = load({store:mitBuch.store, acc:8, files:{}});
  await ohneVorgabe.ctx.api.gwDesignRefresh();
  assert.equal(ohneVorgabe.ctx.api.gwDesignOn().design, "standard", "gelesene Instanz ohne Wahl gilt als Standard");
  assert.equal(JSON.parse(ohneVorgabe.store.get("gw.design.last")).design, "ozean", "gelesene Instanz ohne Wahl überschreibt die Gerätewahl nicht");

  // #1033: Die Vorlage setzt Design und Helligkeit schon vor dem ersten Bild vorab; sie nennt dieselben
  // Schlüssel und dieselben Designs wie das Modul, damit beides nicht auseinanderläuft.
  const vorlage = fs.readFileSync(path.join(__dirname, "..", "index.src.html"), "utf8");
  assert.ok(vorlage.indexOf("gw.design.last") < vorlage.indexOf("<body>"), "Vorabsetzung steht im Kopf vor dem Inhalt");
  assert.match(vorlage, /localStorage\.getItem\("gw\.design\.last"\)/);
  assert.match(vorlage, /localStorage\.getItem\("gw\.design\.theme"\)/);
  const frühListe = (vorlage.match(/if\(gwL&&\[([^\]]+)\]/) || [])[1] || "";
  assert.equal(frühListe.replace(/"/g, ""), parsed.ctx.api.GW_DESIGN_IDS.filter(x => x !== "standard").join(","), "Vorabsetzung nennt dieselben Designs wie das Modul");

  console.log("design-auswahl.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
