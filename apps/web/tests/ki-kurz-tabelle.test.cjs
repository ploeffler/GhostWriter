// Q247 (#1159): „Gleich jetzt“ in der Prüfungen-Tabelle für Lektorat und Zusammenfassungen.
// Aufruf: node apps/web/tests/ki-kurz-tabelle.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const chapters = () => [{id:"ch1", title:"Kapitel 1", path:"chapters/01", sections:[{id:"s1", title:"Abschnitt 1", path:"chapters/01/sections/01.md"}]}];
const allSecs = () => [{c:chapters()[0], s:chapters()[0].sections[0]}];
function make(short){
  const ctx = {window:{}, console, GW_PORTS:{kiShort:short}, KI:{}, chapters, allSecs, cached:() => null,
    getFile:async p => ({text:p === "editorial/checks.yml" ? "checks: []\n" : p === "ghostwriter.yml" ? "structure: {chapters: []}" : p === "ghostwriter-index.json" ? '{"project":{},"chapters":[]}' : ""})};
  vm.createContext(ctx);
  vm.runInContext(read("web/vendor/js-yaml.min.js"), ctx);
  ctx.window.jsyaml = ctx.jsyaml;
  vm.runInContext(["s01-kern.js", "s04-pruefprotokoll.js", "s06-darstellung.js"].map(f => read("shared/" + f)).join("\n") + "\nthis.X = {S, checksCard};", ctx);
  return ctx.X;
}
(async () => {
  let X = make({ready:(art, scope) => scope === "s1", why:() => "Keine KI-Quelle."});
  X.S.checks = []; X.S.checkScope = "s1";
  let html = await X.checksCard();
  assert.match(html, /&quot;action&quot;:&quot;analysis\.short&quot;/);
  assert.match(html, /&quot;art&quot;:&quot;sprache&quot;/, "Sprachlektorat prüft und trägt ein (#1871 Teil B)");
  assert.match(html, /&quot;art&quot;:&quot;widersprueche&quot;/, "Widersprüche je Teil stehen in der Tabelle");
  assert.match(html, /&quot;art&quot;:&quot;zusammenfassung&quot;/);
  assert.match(html, /Gleich jetzt/);
  assert.match(html, /id="gw-ki-acc"/);
  assert.match(html, /KI-Aktionen/);

  X = make({ready:() => false, why:() => "Keine KI-Quelle."});
  X.S.checks = []; X.S.checkScope = "s1";
  html = await X.checksCard();
  assert.equal(html.includes('&quot;action&quot;:&quot;analysis.short&quot;'), false);
  assert.match(html, /title="Keine KI-Quelle\."/);
  console.log("ki-kurz-tabelle.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
