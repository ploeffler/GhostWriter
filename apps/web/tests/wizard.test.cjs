// Wizard für den ersten Start (#745): Erkennung, Kontoprüfung, Repository-Filter, Schritte, Überspringen, erneuter Start. Aufruf: node apps/web/tests/wizard.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "wizard-web.js"), "utf8");

function make(opts){
  opts = opts || {};
  const mem = Object.assign({}, opts.store || {}), app = {innerHTML:""}, inputs = {}, listeners = {}, shown = [], loaded = [], requests = [];
  const repos = opts.repos || [], roots = opts.roots || {};
  const store = {get: k => mem[k] == null ? null : mem[k], set: (k, v) => { mem[k] = v; }};
  const rest = async (method, p) => {
    requests.push(p);
    if (p.startsWith("/user/repos")) return /page=1/.test(p) ? repos : [];
    let m = /^\/repos\/([^/]+\/[^/]+)\/contents\/$/.exec(p); if (m){ if (!roots[m[1]]) throw {code:"http_404", status:404}; return roots[m[1]].map(name => ({name})); }
    m = /^\/repos\/([^/]+\/[^/]+)$/.exec(p); if (m) return {permissions:{pull:true, push:opts.push !== false}};
    if (/\/pulls\?/.test(p)) return [];
    if (/\/actions\/workflows/.test(p)){ if (opts.actions === false) throw {code:"http_403", status:403}; return {workflows:[]}; }
    throw {code:"http_404", status:404};
  };
  const fetchUser = opts.user || {login:"richtig", avatar_url:"https://avatars.githubusercontent.com/u/1?v=4"};
  const ctx = {
    S:{view:"", login:"", owner:""}, store, TOKEN_KEY:"gw.token", token: () => mem["gw.token"] || "", API:"https://api.github.com", rest, esc: s => String(s),
    GW_PORTS:{git:{me: async () => fetchUser.login}}, crumbs(){}, errText: e => "ERR:" + (e && e.code), window:{scrollTo(){}, addEventListener(){}}, navigator:{language:opts.lang || "de-AT"},
    $: id => id === "app" ? app : inputs[id] || null, document:{addEventListener: (t, f) => { listeners[t] = listeners[t] || []; listeners[t].push(f); }, querySelector: () => opts.checked ? {value:opts.checked} : null},
    show: async (v, a) => { shown.push(v); if (v === "wizard") return ctx.wizardView(); }, loadRepo: async r => { loaded.push(r); },
    setDevice: async () => ({secure:true, serviceWorker:true, pwa:false, indexedDB:true}), setEval: () => ({r:"ok", why:""}), SET:{back:null},
    fetch: async (url, o) => {
      if (url === "faehigkeiten.json") return {json: async () => ({functions:[{name:{de:"Offline schreiben", en:"Write offline"}, reason:{de:"x", en:"x"}, fallback:{de:"y", en:"y"}}]})};
      assert.equal(url, "https://api.github.com/user"); assert.match(o.headers.Authorization, /^Bearer /);   // Token geht nur an api.github.com
      if (o.headers.Authorization === "Bearer kaputt") return {ok:false, status:401, statusText:"Unauthorized"};
      return {ok:true, json: async () => fetchUser};
    },
    Object, Array, Set, Math, Promise, String, JSON, RegExp
  };
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.wizardView = wizardView; this.api = {WIZ, wizNeeded, wizWrongAccount, wizKind, wizScanRepos, wizStart, wt};", ctx);
  const fire = async (type, ev) => { for (const f of listeners[type] || []) await f(ev); };
  const click = (act, data) => fire("click", {target:{closest: () => ({dataset:Object.assign({act}, data || {})})}, preventDefault(){}});
  const submit = id => fire("submit", {target:{id}, preventDefault(){}});
  return {ctx, api:ctx.api, mem, app, inputs, shown, loaded, requests, click, submit};
}

(async () => {
  // 1 Erster Start: nur ohne Token, ohne früheres Repository, ohne Outbox und ohne beendeten Wizard
  let t = make();
  assert.equal(t.api.wizNeeded(0), true);
  assert.equal(make({store:{"gw.token":"x"}}).api.wizNeeded(0), false);
  assert.equal(make({store:{"gw.repo":"o/r"}}).api.wizNeeded(0), false);
  assert.equal(make({store:{"gw.wizard":"1"}}).api.wizNeeded(0), false);
  assert.equal(t.api.wizNeeded(2), false);

  // 2 Konto und GhostWriter-Inhalt erkennen
  assert.equal(t.api.wizWrongAccount("", "a"), false); assert.equal(t.api.wizWrongAccount("Peter", "peter"), false); assert.equal(t.api.wizWrongAccount("@peter", "peter"), false);
  assert.equal(t.api.wizWrongAccount("peter", "anderes"), true);
  assert.equal(t.api.wizKind(["README.md", "library.json"]), "library"); assert.equal(t.api.wizKind([{name:"ghostwriter-index.json"}]), "book");
  assert.equal(t.api.wizKind(["ghostwriter-manifest.yml", "scripts", "START.md"]), "");   // Programm-Repository ist keine Bibliothek

  // 3 Schritte durchlaufen: Willkommen mit Sprache, nichts gespeichert ohne Klick
  t = make({repos:[{full_name:"me/bib", private:true}, {full_name:"me/programm"}, {full_name:"me/buch"}, {full_name:"me/leer"}],
    roots:{"me/bib":["library.json"], "me/programm":["ghostwriter-manifest.yml", "START.md"], "me/buch":["ghostwriter-index.json"]}});
  await t.api.wizStart();
  assert.match(t.app.innerHTML, /Schritt 1 von 6/); assert.match(t.app.innerHTML, /Was die App kann/); assert.match(t.app.innerHTML, /Änderungspaket/);
  assert.deepEqual(Object.keys(t.mem), []);
  await t.click("wiz-lang", {lang:"en"}); assert.equal(t.mem["gw.lang"], "en"); assert.match(t.app.innerHTML, /Step 1 of 6/); assert.match(t.app.innerHTML, /still in German/);
  await t.click("wiz-lang", {lang:"de"});
  await t.click("wiz-next"); assert.match(t.app.innerHTML, /GitHub-Konto/); assert.match(t.app.innerHTML, /github\.com\/settings\/profile/);

  // 4 Falsches Konto: erwartetes Konto angegeben, Token gehört einem anderen → nicht gespeichert, zurück zu Schritt 2 mit Erklärung
  t.inputs.wizExpect = {value:"peter"}; await t.click("wiz-next");
  assert.match(t.app.innerHTML, /Token anlegen/); assert.match(t.app.innerHTML, /personal-access-tokens\/new/); assert.match(t.app.innerHTML, /Pull requests: Read and write/);
  assert.match(t.app.innerHTML, /Überspringen/);
  t.inputs.wizTokenIn = {value:"github_pat_test"}; await t.submit("wizToken");
  assert.equal(t.mem["gw.token"], undefined); assert.equal(t.api.WIZ.step, 1);
  assert.match(t.app.innerHTML, /gehört dem Konto „richtig“, du wolltest aber „peter“/);
  assert.doesNotMatch(t.app.innerHTML, /github_pat_test/);   // Token nie anzeigen

  // 5 Ungültiger Token: Fehler, nichts gespeichert
  t.inputs.wizExpect = {value:""}; await t.click("wiz-next");
  t.inputs.wizTokenIn = {value:"kaputt"}; await t.submit("wizToken");
  assert.equal(t.mem["gw.token"], undefined); assert.match(t.app.innerHTML, /ERR:http_401/);

  // 6 Richtiger Token: gespeichert, „Angemeldet als“ mit Bild, „Falsches Konto“ löscht ihn wieder
  t.inputs.wizTokenIn = {value:"github_pat_gut"}; await t.submit("wizToken");
  assert.equal(t.mem["gw.token"], "github_pat_gut"); assert.match(t.app.innerHTML, /Angemeldet als richtig/); assert.match(t.app.innerHTML, /<img src="https:\/\/avatars/);
  assert.doesNotMatch(t.app.innerHTML, /github_pat_gut/);
  await t.click("wiz-wrong"); assert.equal(t.mem["gw.token"], ""); assert.equal(t.api.WIZ.step, 1); assert.match(t.app.innerHTML, /richtigen Konto/);
  await t.click("wiz-next"); t.inputs.wizTokenIn = {value:"github_pat_gut"}; await t.submit("wizToken");

  // 7 Bibliothek: nur Repositories mit GhostWriter-Inhalt zur Auswahl
  await t.click("wiz-next");
  assert.match(t.app.innerHTML, /Bibliothek wählen/);
  assert.match(t.app.innerHTML, /value="me\/bib"/); assert.match(t.app.innerHTML, /value="me\/buch"/); assert.match(t.app.innerHTML, /privat/);
  assert.doesNotMatch(t.app.innerHTML, /value="me\/programm"/); assert.doesNotMatch(t.app.innerHTML, /value="me\/leer"/);
  assert.ok(t.requests.some(p => p.startsWith("/user/repos?affiliation=owner,collaborator")));
  await t.click("wiz-take"); assert.equal(t.mem["gw.repo"], undefined); assert.match(t.app.innerHTML, /Bitte ein Repository wählen/);   // ohne Wahl nichts gespeichert
  t.ctx.document.querySelector = () => ({value:"me/bib"}); t.inputs.wizRepoIn = {value:""};
  await t.click("wiz-take"); assert.equal(t.mem["gw.repo"], "me/bib");

  // 8 Prüfen: Rechte und Gerät in Klartext, Installation
  assert.match(t.app.innerHTML, /Prüfen, was geht/); assert.match(t.app.innerHTML, /Rechte des Tokens an me\/bib/); assert.match(t.app.innerHTML, /Offline schreiben/); assert.match(t.app.innerHTML, /App installieren/);
  assert.match(t.app.innerHTML, /✓ geht/);

  // 9 Fertig: Bücherregal öffnen, Wizard gilt als beendet
  await t.click("wiz-next"); assert.match(t.app.innerHTML, /Bücherregal öffnen/);
  await t.click("wiz-finish"); assert.deepEqual(t.loaded, ["me/bib"]); assert.equal(t.mem["gw.wizard"], "1"); assert.equal(t.api.wizNeeded(0), false);

  // 10 Kein Treffer: Erklärung mit Anleitung und Eingabe von Hand; fehlendes Actions-Recht wird genannt
  t = make({store:{"gw.token":"x"}, repos:[{full_name:"me/leer"}], actions:false});
  await t.api.wizStart(); t.api.WIZ.step = 3; await t.ctx.wizardView();
  assert.match(t.app.innerHTML, /kein Repository mit GhostWriter-Inhalt/); assert.match(t.app.innerHTML, /docs\/ANLEITUNG\.md/); assert.match(t.app.innerHTML, /id="wizRepoIn"/);
  t.inputs.wizRepoIn = {value:"https://github.com/me/andere"}; await t.click("wiz-take"); assert.equal(t.mem["gw.repo"], "me/andere");
  assert.match(t.app.innerHTML, /✗ fehlt/); assert.match(t.app.innerHTML, /ohne Actions-Recht/);

  // 11 Überspringen und beenden: nichts gespeichert außer der Marke, Rückkehr zur Startseite; erneuter Start aus den Einstellungen
  t = make();
  await t.api.wizStart(); await t.click("wiz-next"); await t.click("wiz-next"); await t.click("wiz-next");
  assert.match(t.app.innerHTML, /Ohne Token kann die App keine Repositories finden/);
  await t.click("wiz-quit"); assert.equal(t.mem["gw.wizard"], "1"); assert.equal(t.mem["gw.token"], undefined); assert.equal(t.shown.at(-1), "connect");
  t.ctx.S.view = "settings"; t.ctx.SET.back = {view:"project"}; await t.click("wiz-start"); assert.equal(t.shown.at(-1), "wizard"); assert.equal(t.api.WIZ.step, 0);
  await t.click("wiz-quit"); assert.equal(t.shown.at(-1), "project");

  // 12 Vorhandener Token beim erneuten Start: Konto wird gezeigt, „Anderen Token eintragen“ öffnet das Feld
  t = make({store:{"gw.token":"alt"}});
  await t.api.wizStart(); t.api.WIZ.step = 2; await t.ctx.wizardView();
  assert.match(t.app.innerHTML, /Angemeldet als richtig/); assert.doesNotMatch(t.app.innerHTML, /id="wizTokenIn"/);
  await t.click("wiz-retoken"); assert.match(t.app.innerHTML, /id="wizTokenIn"/); assert.equal(t.mem["gw.token"], "alt");

  // 13 Englisch vollständig: jeder deutsche Schlüssel hat eine englische Fassung
  const T = vm.runInContext("WIZ_T", t.ctx);
  assert.deepEqual(Object.keys(T.en).sort(), Object.keys(T.de).sort());
  console.log("wizard.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
