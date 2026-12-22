// Bekannte Repositories von Hand ergänzen (#1583, Q398): Form prüfen, Lesbarkeit prüfen,
// vorhandenen Eintrag nach oben schieben, höchstens zehn je Konto. Aufruf: node apps/web/tests/repo-liste.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const rd = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
function make(over){
  over = over || {};
  const mem = new Map(Object.entries(over.store || {}));
  const ctx = {
    store:{get:k => (mem.has(k) ? mem.get(k) : null), set:(k, v) => { mem.set(k, String(v)); }}, TOKEN_KEY:"gw.token", LAST_HDR:{},
    S:{view:over.view || "settings", files:new Map()}, esc:String, $:() => null, errText:e => e.message || String(e),
    GW_PORTS:{git:over.git || {}}, document:{addEventListener(){}}, window:{scrollTo(){}}, accountsView:() => "konten",
    settingsView:() => "einstellungen", JSON, Number, String, Promise, Map, Object, Array, Date, RegExp, Set, console
  };
  ctx.token = () => ctx.store.get("gw.token") || "";
  vm.createContext(ctx);
  vm.runInContext(rd("snap-web.js") + "\n" + rd("konten-web.js") +
    "\nthis.api = {accRead, accRemember, accRepos, accForgetRepo, accRepoName, accRepoAdd, accRepoCheck, accRepoCard, ACC_REPO_MAX};", ctx);
  return {ctx, api:ctx.api, mem};
}
const A = {login:"ploeffler", user_id:11};
(async () => {
  // Form: owner/repo, Leerzeichen weg, vollständige GitHub-Adresse und .git gekürzt; Unsinn bleibt leer
  let {api} = make();
  assert.equal(api.accRepoName("ploeffler/GhostWriter"), "ploeffler/GhostWriter");
  assert.equal(api.accRepoName("  https://github.com/ploeffler/GhostWriter  "), "ploeffler/GhostWriter");
  assert.equal(api.accRepoName("https://github.com/ploeffler/GhostWriter.git"), "ploeffler/GhostWriter");
  assert.equal(api.accRepoName("ploeffler / GhostWriter"), "ploeffler/GhostWriter");
  assert.equal(api.accRepoName("github.com/ploeffler/GhostWriter/tree/main"), "ploeffler/GhostWriter");
  assert.equal(api.accRepoName("https://github.com/ploeffler/GhostWriter?tab=readme"), "ploeffler/GhostWriter");
  assert.equal(api.accRepoName("owner/re po"), "owner/repo", "Leerzeichen fallen weg");
  for (const bad of ["", "   ", "ploeffler", "ploeffler/GhostWriter/extra", "../x", "/", "owner/"]) assert.equal(api.accRepoName(bad), "", `„${bad}“ ist keine Adresse`);

  // Eintragen: oben einsortiert, ohne Doppelten, ohne Öffnen; die Liste bleibt bei zehn
  let r = make({store:{"gw.token":"tokA"}});
  r.api.accRemember("tokA", A);
  assert.equal(r.api.accRepoAdd("ploeffler/GhostWriter"), "ploeffler/GhostWriter");
  assert.deepEqual(JSON.parse(JSON.stringify(r.api.accRepos().map(x => x.repo))), ["ploeffler/GhostWriter"]);
  r.api.accRepoAdd("other/lib"); r.api.accRepoAdd("ploeffler/GhostWriter");
  assert.deepEqual(JSON.parse(JSON.stringify(r.api.accRepos().map(x => x.repo))), ["ploeffler/GhostWriter", "other/lib"], "schon vorhanden wird nach oben geschoben, nicht doppelt");
  r.api.accRepoAdd("PLOEFFLER/ghostwriter");
  assert.equal(r.api.accRepos().length, 2, "Groß- und Kleinschreibung ist derselbe Eintrag");
  for (let i = 0; i < 12; i++) r.api.accRepoAdd("o/r" + i);
  const list = r.api.accRepos().map(x => x.repo);
  assert.equal(list.length, 10, "höchstens zehn je Konto");
  assert.equal(list[0], "o/r11");
  assert.equal(list.includes("ploeffler/GhostWriter"), false, "der älteste fällt heraus");
  assert.equal(r.api.ACC_REPO_MAX, 10);
  assert.equal(r.mem.get("gw.repo") || "", "", "Eintragen öffnet nichts und setzt keine Vorauswahl");

  // Ohne angemeldetes Konto wird nichts eingetragen
  const ohne = make({store:{}});
  assert.equal(ohne.api.accRepoAdd("a/b"), "");
  await assert.rejects(() => ohne.api.accRepoCheck("a/b"), e => /angemeldetes Konto/.test(e.message));

  // Lesbarkeit vor dem Eintragen: nicht lesbar → Meldung, Liste unverändert; lesbar → Name aus GitHub
  const nein = make({store:{"gw.token":"tokA"}, git:{repoInfo:async () => null}});
  nein.api.accRemember("tokA", A);
  await assert.rejects(() => nein.api.accRepoCheck("fremd/repo"), e => /nicht lesbar/.test(e.message) && /nichts/.test(e.message));
  assert.equal(nein.api.accRepos().length, 0, "nichts eingetragen");
  const ja = make({store:{"gw.token":"tokA"}, git:{repoInfo:async (owner, repo) => ({full_name:owner + "/" + repo})}});
  ja.api.accRemember("tokA", A);
  assert.equal(await ja.api.accRepoCheck("https://github.com/ploeffler/GhostWriter"), "ploeffler/GhostWriter");
  await assert.rejects(() => ja.api.accRepoCheck("ploeffler"), e => /owner\/repo/.test(e.message));

  // Karte: Feld, Knopf, Einträge mit Entfernen
  let html = ja.api.accRepoCard();
  assert.match(html, /id="accRepoIn"/);
  assert.match(html, /data-act="acc-repo-add">Zur Liste hinzufügen/);
  assert.match(html, /id="setrepos"/);
  assert.match(html, /Noch kein Repository gemerkt/);
  ja.api.accRepoAdd("ploeffler/GhostWriter"); ja.api.accRepoAdd("other/lib");
  html = ja.api.accRepoCard();
  assert.match(html, /<code>ploeffler\/GhostWriter<\/code>/);
  assert.match(html, /data-act="acc-repo-del" data-repo="other\/lib"/);
  assert.equal(/<script/.test(html), false);
  ja.api.accForgetRepo("other/lib");
  assert.doesNotMatch(ja.api.accRepoCard(), /other\/lib/, "Entfernen nimmt den Eintrag aus der Liste");

  // Einbau (#1773): Die Karte steht im Reiter „Bibliothek“ der Bibliothek-Einstellungen, nicht mehr in „Konto“;
  // der Klickzweig schreibt in die Liste und lädt die Ansicht neu, in der Bibliothek mit Rücksprung dorthin.
  const einstellungen = rd("einstellungen-web.js"), konten = rd("konten-web.js"), reiter = rd("bibliothek-reiter-web.js");
  assert.match(einstellungen, /\+ \(typeof accRepoCard === "function" \? accRepoCard\(\) : ""\)/, "die Karte steht in der Bibliothek");
  assert.doesNotMatch(einstellungen, /konto: github \+ [^\n]*accRepoCard/, "und nicht mehr im Reiter Konto");
  assert.match(reiter, /acc-repo-add/);
  assert.match(reiter, /librarySettingsView\("bibliothek"\)/, "nach dem Eintragen zurück in den Reiter Bibliothek");
  assert.match(konten, /if \(a === "acc-repo-add"\)/);
  assert.match(konten, /accRepoBack\(\)/);
  assert.match(konten, /S\.view === "settings"[\s\S]{0,60}settingsView\("konto"\)/, "nach dem Eintragen zurück in den Reiter Konto");
  console.log("repo-liste.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
