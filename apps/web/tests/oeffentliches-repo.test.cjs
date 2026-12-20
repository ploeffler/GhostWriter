// Öffentliches Repository mit verborgenem Buchtext (#925, Q407): Warnung im Reiter Konto.
// Aufruf: node apps/web/tests/oeffentliches-repo.test.cjs
"use strict";
const assert = require("node:assert/strict"), vm = require("node:vm");
const harness = require("./harness-web.cjs");

const MANIFEST = "library:\n  book_prefix: buch/\n";

function book(title, show, content){
  const pub = show === undefined ? "" : `public:\n  show: ${show}\n` + (content ? `  content: ${content}\n` : "");
  return `project:\n  title: ${title}\n${pub}structure:\n  chapters: []\n`;
}

function make(o){
  o = o || {};
  const configs = Object.assign({}, o.configs || {}), calls = [], el = {innerHTML:""};
  const ctx = {
    S:o.S || {owner:"ploeffler", repo:"Portolan", book:{branch:"buch/roman"}, cfg:null},
    GW_PORTS:{actions:{}, views:{}, git:{
      getFile:async (path, ref, opts) => {
        calls.push({gelesen:path, ref:ref || ""});
        if (path === "ghostwriter-manifest.yml") return {text:MANIFEST};
        const text = configs[ref || ""];
        if (text === undefined){ if (opts && opts.optional) return null; throw {message:"nf " + path}; }
        return {text};
      },
      listBranches:async () => { calls.push({branches:true}); if (o.listError) throw {message:"kein Netz"}; return o.branches || []; }
    }},
    window:{scrollTo(){}, jsyaml:null}, document:{addEventListener(){}, querySelectorAll:() => [], getElementById:() => null},
    console, Date, JSON, Object, Set, Number, String, Array, Math,
    esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    $:id => (id === "set-exposure" ? el : null), store:{get:() => null, set(){}}, busy(){},
    defaultBranch:async () => "main", errText:e => (e && e.message) || String(e)
  };
  harness.run(ctx, ["vendor/js-yaml.min.js"]);
  ctx.window.jsyaml = vm.runInContext("jsyaml", ctx);
  ctx.api = harness.settings(ctx, "exposureReason, exposureFindings, exposureCardHtml, setExposure");
  return {ctx, calls, el, api:ctx.api};
}

(async () => {
  // Regel: verborgen ist, was die Website nicht zeigt; ohne content gilt approved
  let m = make();
  assert.match(m.api.exposureReason(undefined), /nicht veröffentlicht/);
  assert.match(m.api.exposureReason({show:false}), /nicht veröffentlicht/);
  assert.match(m.api.exposureReason({show:true, content:"listing"}), /nur als Eintrag/);
  assert.match(m.api.exposureReason({show:true, content:"excerpt"}), /nur als Leseprobe/);
  assert.match(m.api.exposureReason({show:true}), /nicht freigegebenen Abschnitten/);
  assert.match(m.api.exposureReason({show:true, content:"approved"}), /nicht freigegebenen Abschnitten/);
  assert.equal(m.api.exposureReason({show:true, content:"draft"}), "");

  // Karte: privat oder unbekannt heißt keine Warnung
  assert.equal(m.api.exposureCardHtml({priv:true, books:[{branch:"buch/a", reason:"x"}]}), "");
  assert.equal(m.api.exposureCardHtml({priv:null, books:[{branch:"buch/a", reason:"x"}]}), "");
  assert.equal(m.api.exposureCardHtml({}), "");

  // Karte: öffentlich, kein Buch-Branch
  assert.match(m.api.exposureCardHtml({priv:false, books:[]}), /Buch-Branch wurde nicht gefunden/);

  // Karte: öffentlich, alles offen
  const quiet = m.api.exposureCardHtml({priv:false, books:[{branch:"buch/a", title:"A", reason:""}, {branch:"buch/b", title:"B", reason:""}]});
  assert.match(quiet, /Kein verborgener Buchtext/);
  assert.match(quiet, /alle 2 Bücher/);
  assert.doesNotMatch(quiet, /⚠/);

  // Karte: öffentlich mit verborgenem Text nennt Branch, Titel und Grund
  const warn = m.api.exposureCardHtml({priv:false, repo:"ploeffler/Portolan", books:[{branch:"buch/roman", title:"Portolan", reason:"nicht veröffentlicht (public.show fehlt)"}]});
  assert.match(warn, /⚠ Nicht veröffentlichter Buchtext ist auf GitHub lesbar/);
  assert.match(warn, /buch\/roman/);
  assert.match(warn, /Portolan/);
  assert.match(warn, /public\.show fehlt/);
  assert.match(warn, /site_exposure\.py --repo ploeffler\/Portolan/);

  // Karte: höchstens acht Einträge, der Rest als Zahl
  const many = m.api.exposureCardHtml({priv:false, books:Array.from({length:11}, (_, i) => ({branch:`buch/b${i}`, reason:"nicht veröffentlicht"}))});
  assert.equal((many.match(/<li>/g) || []).length, 8);
  assert.match(many, /und 3 weitere/);

  // Laden: privates Repository prüft keine Buch-Branches, zeigt aber die Karte „Seiten-Repo einrichten“ (#925, Q435)
  m = make();
  await m.api.setExposure(true);
  assert.deepEqual(m.calls, [{gelesen:"ghostwriter.yml", ref:""}]);
  assert.match(m.el.innerHTML, /Seiten-Repo einrichten/);
  assert.doesNotMatch(m.el.innerHTML, /Öffentliches Repository/);

  // Laden: öffentlich, ein Buch verborgen, eins ganz offen (draft), main zählt nicht
  m = make({branches:[{name:"main"}, {name:"buch/roman"}, {name:"buch/offen"}],
    configs:{"buch/roman":book("Roman", false), "buch/offen":book("Offen", true, "draft")}});
  const state = await m.api.setExposure(false);
  assert.equal(state.books.map(b => b.branch).join(","), "buch/roman,buch/offen");
  assert.match(state.books[0].reason, /nicht veröffentlicht/);
  assert.equal(state.books[1].reason, "");
  assert.match(m.el.innerHTML, /buch\/roman/);
  assert.doesNotMatch(m.el.innerHTML, /buch\/offen/);
  assert.equal(m.calls.filter(c => c.branches).length, 1);
  assert.equal(m.calls.filter(c => c.gelesen === "ghostwriter.yml").length, 3);

  // Laden: Einzelbuch ohne Buch-Branch prüft das offene Buch
  m = make({branches:[{name:"main"}], S:{owner:"p", repo:"r", book:{branch:"main"}, cfg:{project:{title:"Solo"}, public:{show:false}}}});
  await m.api.setExposure(false);
  assert.match(m.el.innerHTML, /Solo/);
  assert.match(m.el.innerHTML, /nicht veröffentlicht/);

  // Laden: Fehler wird gemeldet, nicht verschwiegen
  m = make({listError:true});
  await m.api.setExposure(false);
  assert.match(m.el.innerHTML, /Prüfung nicht möglich: kein Netz/);

  console.log("oeffentliches-repo: ok");
})().catch(e => { console.error(e); process.exit(1); });
