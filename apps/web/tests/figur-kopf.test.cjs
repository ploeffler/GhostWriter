// Figurenkopf (#1494, Q362): „kommt vor in“ nach Kapiteln gruppiert, Abschnittsname als Chip,
// Nummer im Tooltip, Klick öffnet den Abschnitt; Profilbild bekommt die Klasse für 144 px.
// Aufruf: node apps/web/tests/figur-kopf.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "figur-kopf-web.js"), "utf8");

function make(o){
  o = o || {};
  const acts = [], replaced = [];
  const struct = o.struct || [
    {title:"Ankunft", sections:[{id:"sec-1-1", title:"Der Hof", path:"s11"}, {id:"sec-1-2", title:"Die Nacht", path:"s12"}]},
    {title:"Abschied", sections:[{id:"sec-2-1", title:"Der Zug", path:"s21"}]}
  ];
  const texts = o.texts || {s11:"anna", s12:"anna", s21:"anna"};
  const figs = [];
  const divs = [{children:[], textContent:"kommt vor in: 1.1", dataset:{},
    replaceWith(node){ replaced.push(node); divs.splice(divs.indexOf(this), 1); }}];
  const fig = {classList:{list:[], add(c){ this.list.push(c); }}};
  const box = {dataset:{id:o.id || "anna"},
    querySelector:sel => sel === "figure" ? fig : null,
    querySelectorAll:sel => sel === "div" ? divs : []};
  const ctx = {
    esc:s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    chapters:() => struct,
    cached:p => texts[p] ? ({text:p}) : null,
    front:t => ({characters:[texts[t]]}),
    act:a => acts.push(a),
    GW_PORTS:{afterRender:null},
    document:{createElement:() => { const el = {dataset:{}, innerHTML:"", children:[{}], listeners:{},
      addEventListener(n, fn){ el.listeners[n] = fn; }}; return el; }},
    console, Promise, Object, Array, String, RegExp
  };
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {figurKopfGroups, figurKopfHtml, figurKopf, GW_PORTS};", ctx);
  return {ctx, api:ctx.api, box, root:{querySelector:sel => sel === "#gw-figur" ? box : null}, acts, replaced, fig, divs};
}

let {api, box, root, replaced, fig, acts} = make();
const groups = api.figurKopfGroups("anna", [{title:"Ankunft", sections:[{id:"s11", title:"Der Hof", path:"s11"}, {id:"s12", title:"Die Nacht", path:"s12"}]},
  {title:"Abschied", sections:[{id:"s21", title:"Der Zug", path:"s21"}]}]);
assert.equal(groups.length, 2, "nach Kapiteln gruppiert");
assert.equal(groups[0].title, "Kapitel 1 · Ankunft");
assert.equal(groups[0].secs.map(s => s.no).join(","), "1.1,1.2");
assert.equal(groups[1].secs[0].title, "Der Zug");

const html = api.figurKopfHtml(groups);
assert.match(html, /Kapitel 1 · Ankunft/);
assert.match(html, /data-sec="s12" title="1.2"/);
assert.match(html, /aria-label="Die Nacht, Abschnitt 1.2, öffnen"/);
assert.match(html, />Die Nacht</, "Abschnittsname statt Nummer");
assert.match(api.figurKopfHtml([]), /noch nirgends/);

api.figurKopf(root);
assert.ok(fig.classList.list.includes("gw-figur-bild"), "Profilbild-Klasse für 144 px");
assert.equal(replaced.length, 1, "alte Zeile ersetzt");
assert.match(replaced[0].innerHTML, /Kapitel 2 · Abschied/);
assert.equal(replaced[0].dataset.kopf, "1");
replaced[0].listeners.click({target:{closest:() => ({dataset:{sec:"sec-1-2"}})}, preventDefault(){}});
assert.equal(api.GW_PORTS.afterRender, api.GW_PORTS.afterRender, "Anschluss gesetzt");

({api, box, root, replaced, fig} = make());
api.GW_PORTS.afterRender("figur-bearbeiten", root);
assert.equal(replaced.length, 1, "afterRender setzt den Kopf");
({api, box, root, replaced, acts} = make());
api.GW_PORTS.afterRender("figuren", root);
assert.equal(replaced.length, 0, "andere Ansichten unverändert");

console.log("figur-kopf.test.cjs: ok");
