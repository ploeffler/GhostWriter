// Seiten-Repo einrichten (#925, Q435): Karte im Reiter Konto, Prüfung der Angabe, Verweis aus der Warnkarte.
// Aufruf: node apps/web/tests/seiten-repo.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");

const MANIFEST = "library:\n  book_prefix: buch/\n";
const LIB = (site, repo) => `project:\n  title: Bibliothek\npublic:\n  site: ${site}\n` + (repo === undefined ? "" : `  site_repo: ${repo}\n`);

function make(o){
  o = o || {};
  const lib = o.lib, calls = [], el = {innerHTML:""};
  const ctx = {
    S:o.S || {owner:"ploeffler", repo:"Portolan", book:{branch:"buch/roman"}, cfg:null},
    GW_PORTS:{actions:{}, views:{}, git:{
      getFile:async (path, ref, opts) => {
        calls.push({gelesen:path, ref:ref || ""});
        if (path === "ghostwriter-manifest.yml") return {text:MANIFEST};
        if (path === "ghostwriter.yml" && !(ref || "")) return lib === undefined ? null : {text:lib};
        if (opts && opts.optional) return null;
        throw {message:"nf " + path};
      },
      listBranches:async () => o.branches || []
    }},
    window:{scrollTo(){}, jsyaml:null}, document:{addEventListener(){}, querySelectorAll:() => [], getElementById:() => null},
    console, Date, JSON, Object, Set, Number, String, Array, Math,
    esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    $:id => (id === "set-exposure" ? el : null), store:{get:() => null, set(){}}, busy(){},
    defaultBranch:async () => "main", errText:e => (e && e.message) || String(e)
  };
  harness.run(ctx, ["vendor/js-yaml.min.js"]);
  ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  ctx.api = harness.settings(ctx, "siteRepoState, siteRepoCardHtml, exposureCardHtml, setExposure");
  return {ctx, calls, el, api:ctx.api};
}

(async () => {
  // Prüfung der Angabe: fehlt, gültig, ungültig, ohne public.site
  let m = make();
  assert.equal(m.api.siteRepoState({}).kind, "fehlt");
  assert.equal(m.api.siteRepoState({public:{site:true}}).kind, "fehlt");
  assert.equal(m.api.siteRepoState({public:{site:true, site_repo:"owner/seite"}}).kind, "gueltig");
  assert.equal(m.api.siteRepoState({public:{site:true, site_repo:"owner/seite"}}).repo, "owner/seite");
  assert.equal(m.api.siteRepoState({public:{site:true, site_repo:"owner"}}).kind, "fehler");
  assert.equal(m.api.siteRepoState({public:{site:true, site_repo:"owner/seite.git"}}).kind, "fehler");
  assert.equal(m.api.siteRepoState({public:{site:true, site_repo:"owner/.."}}).kind, "fehler");
  assert.equal(m.api.siteRepoState({public:{site:true, site_repo:5}}).kind, "fehler");
  /* Leerzeichen am Rand: eigener Hinweis wie in scripts/library.py (#1788) */
  for (const rand of [" owner/seite", "owner/seite ", "owner/seite\n"]){
    const st = m.api.siteRepoState({public:{site:true, site_repo:rand}});
    assert.equal(st.kind, "fehler", JSON.stringify(rand));
    assert.match(st.message, /Leerzeichen/, JSON.stringify(rand));
  }
  const ohne = m.api.siteRepoState({public:{site_repo:"owner/seite"}});
  assert.equal(ohne.kind, "ohne-site");
  assert.match(ohne.message, /public\.site: true/);

  // Karte: drei Zustände, immer Anleitung und Prüfbefehle, nie ein Schlüsselwert
  const fehlt = m.api.siteRepoCardHtml({kind:"fehlt", repo:""});
  assert.match(fehlt, /Seiten-Repo einrichten/);
  assert.match(fehlt, /nicht eingerichtet/);
  assert.match(fehlt, /site_repo: owner\/name/);
  assert.match(fehlt, /SITE_DEPLOY_KEY/);
  assert.match(fehlt, /SITE_TOKEN/);
  assert.match(fehlt, /library\.py check/);
  assert.match(fehlt, /site_publish\.py _site --repo owner\/name --dry-run/);
  assert.doesNotMatch(fehlt, /ghp_|github_pat_|BEGIN [A-Z ]*PRIVATE KEY/);
  const gut = m.api.siteRepoCardHtml({kind:"gueltig", repo:"owner/seite"});
  assert.match(gut, /✓ eingerichtet/);
  assert.match(gut, /<code>owner\/seite<\/code>/);
  assert.match(gut, /--repo owner\/seite --dry-run/);
  const kaputt = m.api.siteRepoCardHtml({kind:"fehler", repo:"owner", message:"„owner“ ist kein Repo-Name der Form owner/name."});
  assert.match(kaputt, /✗ Angabe fehlerhaft/);
  assert.match(kaputt, /kein Repo-Name der Form owner\/name/);
  const spaet = m.api.siteRepoCardHtml({kind:"ohne-site", repo:"owner/seite", message:"owner/seite gilt nur mit public.site: true."});
  assert.match(spaet, /⚠ gilt noch nicht/);
  assert.match(spaet, /public\.site: true/);
  assert.equal(m.api.siteRepoCardHtml(), m.api.siteRepoCardHtml({kind:"fehlt"}));

  // Warnkarte (Q407) verweist auf die Karte statt auf „geplant“
  const warn = m.api.exposureCardHtml({priv:false, repo:"p/r", books:[{branch:"buch/a", reason:"nicht veröffentlicht"}]});
  assert.match(warn, /Seiten-Repo einrichten/);
  assert.doesNotMatch(warn, /geplant/);

  // Laden: privates Repository zeigt die Einrichtungskarte, prüft keine Buch-Branches
  m = make({lib:LIB("true", "owner/seite")});
  const st = await m.api.setExposure(true);
  assert.equal(st.site.kind, "gueltig");
  assert.match(m.el.innerHTML, /✓ eingerichtet/);
  assert.equal(m.calls.filter(c => c.branches).length, 0);
  assert.equal(m.calls.filter(c => c.gelesen === "ghostwriter.yml" && c.ref === "").length, 1);

  // Laden: fehlt die Angabe, sagt die Karte das
  m = make({lib:LIB("true")});
  await m.api.setExposure(true);
  assert.match(m.el.innerHTML, /nicht eingerichtet/);

  // Laden: öffentliches Repository zeigt Warnkarte und Einrichtungskarte
  m = make({lib:LIB("true", "owner/seite"), branches:[{name:"buch/a"}], configs:{}});
  await m.api.setExposure(false);
  assert.match(m.el.innerHTML, /Öffentliches Repository/);
  assert.match(m.el.innerHTML, /Seiten-Repo einrichten/);
  assert.ok(m.el.innerHTML.indexOf("Öffentliches Repository") < m.el.innerHTML.indexOf("Seiten-Repo einrichten"));

  // Laden: Fehler beim Prüfen verschweigt die Einrichtungskarte nicht
  m = make({lib:LIB("true", "owner/seite")});
  m.ctx.GW_PORTS.git.listBranches = async () => { throw {message:"kein Netz"}; };
  await m.api.setExposure(false);
  assert.match(m.el.innerHTML, /Prüfung nicht möglich: kein Netz/);
  assert.match(m.el.innerHTML, /Seiten-Repo einrichten/);

  console.log("seiten-repo: ok");
})().catch(e => { console.error(e); process.exit(1); });
