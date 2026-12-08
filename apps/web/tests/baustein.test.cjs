// Bausteine im Editor (#792, Q162/Q163): Katalog, Formularfelder, Vorabprüfung, Schreibweise und Einsetzstelle. Aufruf: node apps/web/tests/baustein.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const PLUGIN = `name: guide
version: 0.1.0
kinds: [blocks]
blocks:
  steckbrief:
    kind: block
    title: {de: Hafen-Steckbrief, en: Harbour profile}
    attributes:
      type: object
      required: [ort]
      properties:
        ort: {type: string, pattern: "^pl-", description: Kennung des Orts}
        art: {type: string, enum: [hafen, bucht]}
      additionalProperties: false
    render: {text: blocks/steckbrief.txt.py}
  koordinate:
    kind: inline
    title: {de: Koordinate}
    render: {text: blocks/koordinate.txt.py}
  zaehler:
    kind: inline
    attributes: {type: object, properties: {n: {type: integer}}}
    render: {text: blocks/z.py}
  kaputt-name_x: {kind: block, render: {text: x}}
`;
function make(files, cfg){
  const reads = [], ctx = {S:{owner:"o", repo:"r", readRef:"buch/a", head:"h1", cfg:cfg || {}}, window:{}, esc:String, console,
    getFile: async (p, ref, fresh, stale) => { reads.push(p); if (!(p in files)) throw {message:"nf"}; return {text:files[p]}; }};
  vm.createContext(ctx); vm.runInContext(read("vendor/js-yaml.min.js"), ctx); ctx.window.jsyaml = ctx.jsyaml || vm.runInContext("jsyaml", ctx);
  vm.runInContext(read("baustein-web.js") + "\nthis.api = {bsFind, bsAt, bsFormat, bsPlace, bsFields, bsValidate, bsCatalog, bsEnabled, bsQuote, bsLinesOf};", ctx);
  return {ctx, api:ctx.api, reads};
}
const clone = x => JSON.parse(JSON.stringify(x));
(async () => {
  const {api, reads} = make({".ghostwriter/plugins/guide/plugin.yml":PLUGIN}, {plugins:{guide:{}, fehlt:null, "Bad/Name":{}}});

  // Erkennen wie blocks.find_uses
  const text = 'Vorher.\n\n::: {.baustein name="guide/steckbrief" ort="pl-triest"}\nInnen\n\n::: merkkasten\nverschachtelt\n:::\n\nnoch\n:::\n\nLiegeplatz an der [Mole]{.baustein name="guide/koordinate" n=\'3\'} heute.\n';
  const uses = clone(api.bsFind(text));
  assert.equal(uses.length, 2);
  assert.deepEqual(uses.map(u => [u.kind, u.name]), [["block", "guide/steckbrief"], ["inline", "guide/koordinate"]]);
  assert.deepEqual(uses[0].attrs, [["ort", "pl-triest"]]); assert.equal(uses[0].content, "Innen\n\n::: merkkasten\nverschachtelt\n:::\n\nnoch"); assert.equal(uses[0].line, 3); assert.equal(uses[0].closed, true);
  assert.equal(text.slice(uses[0].start, uses[0].end).startsWith("::: {.baustein"), true); assert.equal(text.slice(uses[0].start, uses[0].end).endsWith("\n:::"), true);
  assert.deepEqual(uses[1].attrs, [["n", "3"]]); assert.equal(uses[1].content, "Mole"); assert.equal(text.slice(uses[1].start, uses[1].end), '[Mole]{.baustein name="guide/koordinate" n=\'3\'}');
  assert.deepEqual(clone(api.bsFind("```\n::: {.baustein name=\"a/b\"}\n:::\n```\n\n`[x]{.baustein name=\"a/b\"}`\n\n::: {.other}\n:::\n<!-- [x]{.baustein name=\"a/b\"} -->")), [], "Code und Kommentare zählen nicht");
  const open = clone(api.bsFind('::: {.baustein name="a/b"}\nOffen\n')); assert.equal(open.length, 1); assert.equal(open[0].closed, false); assert.equal(open[0].content, "Offen");
  assert.deepEqual(clone(api.bsFind("kein Baustein [x]{.glossar}")), []);
  // Cursor in einem Baustein
  assert.equal(api.bsAt(text, text.indexOf("Innen")).name, "guide/steckbrief"); assert.equal(api.bsAt(text, text.indexOf("Mole")).name, "guide/koordinate"); assert.equal(api.bsAt(text, 2), null);

  // Katalog: nur eingeschaltete Plugins mit Art blocks, gültige Namen
  assert.deepEqual(clone(api.bsEnabled()), ["fehlt", "guide"], "ungültige Pluginnamen fallen weg");
  const cat = await api.bsCatalog();
  assert.deepEqual(clone(cat.entries.map(e => e.name + ":" + e.kind)), ["guide/steckbrief:block", "guide/koordinate:inline", "guide/zaehler:inline"], "ungültiger Bausteinname („kaputt-name_x“) fehlt");
  assert.equal(cat.entries[0].title, "Hafen-Steckbrief"); assert.equal(cat.entries[1].title, "Koordinate"); assert.equal(cat.entries[2].title, "zaehler");
  assert.deepEqual(clone(cat.notes), ["Plugin „fehlt“ ist eingeschaltet, aber nicht eingespielt."]);
  const n = reads.length; await api.bsCatalog(); assert.equal(reads.length, n, "Katalog wird gemerkt");
  const none = make({}, {}); await none.api.bsCatalog(); assert.equal(none.reads.length, 0);
  const off = make({".ghostwriter/plugins/guide/plugin.yml":PLUGIN.replace("kinds: [blocks]", "kinds: [data]")}, {plugins:{guide:{}}}); assert.equal((await off.api.bsCatalog()).entries.length, 0, "Plugin ohne Art blocks");
  const wrong = make({".ghostwriter/plugins/guide/plugin.yml":PLUGIN.replace("name: guide", "name: anders")}, {plugins:{guide:{}}}); assert.equal((await wrong.api.bsCatalog()).entries.length, 0, "Name ≠ Ordner");
  const yml = make({".ghostwriter/plugins/guide/plugin.yml":"a: [kaputt"}, {plugins:{guide:{}}}); assert.match((await yml.api.bsCatalog()).notes[0], /kein gültiges YAML/);

  // Formularfelder aus dem Schema
  const st = cat.entries[0], fields = clone(api.bsFields(st.schema, []));
  assert.deepEqual(fields.map(f => [f.key, f.required, f.enums, f.pattern, f.hint]), [["ort", true, null, "^pl-", "Kennung des Orts"], ["art", false, ["hafen", "bucht"], "", ""]]);
  assert.deepEqual(clone(api.bsFields(null, [["name", "x"], ["foo", "1"]])).map(f => [f.key, f.extra]), [["foo", true]], "Attribute außerhalb des Schemas bleiben bearbeitbar, „name“ nie");
  assert.deepEqual(clone(api.bsFields({properties:{k:{default:"v", minLength:2, maxLength:5}}}, [])).map(f => [f.value, f.min, f.max]), [["v", 2, 5]]);

  // Vorabprüfung wie jsonschema auf Textwerten
  const V = (schema, values) => clone(api.bsValidate(schema, Object.assign(Object.create(null), values)));
  assert.deepEqual(V(st.schema, {ort:"pl-triest"}), {fehler:[], teilweise:false});
  assert.match(V(st.schema, {})["fehler"][0], /„ort“ fehlt/); assert.match(V(st.schema, {ort:""})["fehler"][0], /„ort“ fehlt/);
  assert.match(V(st.schema, {ort:"triest"})["fehler"][0], /passt nicht zum Muster \^pl-/);
  assert.match(V(st.schema, {ort:"pl-x", art:"see"})["fehler"][0], /erlaubt sind „hafen“, „bucht“/);
  assert.match(V(st.schema, {ort:"pl-x", sonst:"1"})["fehler"][0], /„sonst“ ist kein Attribut/);
  assert.match(V(cat.entries[2].schema, {n:"3"})["fehler"][0], /Zeichenfolge/, "Zahl-Typ gilt wie im Kern als Fehler, weil Attribute Text sind");
  assert.deepEqual(V({properties:{k:{minLength:2, maxLength:3}}}, {k:"a"}).fehler.length, 1); assert.deepEqual(V({properties:{k:{minLength:2, maxLength:3}}}, {k:"abcd"}).fehler.length, 1); assert.deepEqual(V({properties:{k:{maxLength:1}}}, {k:"😀"}).fehler, [], "Zeichen, nicht UTF-16-Einheiten");
  assert.equal(V({oneOf:[{}]}, {}).teilweise, true); assert.equal(V({properties:{a:{anyOf:[]}}}, {a:"x"}).teilweise, true); assert.deepEqual(V(null, {a:"1"}), {fehler:[], teilweise:false});
  assert.equal(V({properties:{k:{pattern:"(["}}}, {k:"x"}).teilweise, true, "kaputtes Muster wird nicht geprüft");

  // Schreibweise
  assert.equal(api.bsFormat("block", "guide/steckbrief", [["ort", "pl-triest"], ["art", "hafen"]], ""), '::: {.baustein name="guide/steckbrief" ort="pl-triest" art="hafen"}\n:::');
  assert.equal(api.bsFormat("block", "a/b", [], "Zeile 1\n\nZeile 2\n"), '::: {.baustein name="a/b"}\nZeile 1\n\nZeile 2\n:::');
  assert.equal(api.bsFormat("inline", "guide/koordinate", [["n", "3"]], "Mole"), '[Mole]{.baustein name="guide/koordinate" n="3"}');
  assert.equal(api.bsFormat("inline", "a/b", [["t", 'sagt "hallo"']], "x"), "[x]{.baustein name=\"a/b\" t='sagt \"hallo\"'}");
  assert.equal(api.bsFormat("inline", "a/b", [["t", "a'b\"c"]], "x"), null); assert.equal(api.bsFormat("inline", "a/b", [["t", "a}b"]], "x"), null); assert.equal(api.bsFormat("inline", "a/b", [["t", "a\nb"]], "x"), null);
  assert.equal(api.bsFormat("inline", "a/b", [], "a]b"), null); assert.equal(api.bsFormat("inline", "a/b", [["1x", "v"]], "x"), null, "Schlüssel nur wie ATTR_RE");
  // Rundlauf: was geschrieben wird, erkennt die Erkennung wieder
  for (const [kind, attrs, content] of [["block", [["ort", "pl-a b"], ["art", "x'y"]], "Inhalt\n\n::: innen\nx\n:::"], ["inline", [["n", 'a"b']], "Text mit Umlaut ä"], ["block", [], ""]]){
    const out = clone(api.bsFind(api.bsFormat(kind, "p/q", attrs, content)));
    assert.equal(out.length, 1); assert.equal(out[0].kind, kind); assert.equal(out[0].name, "p/q"); assert.deepEqual(out[0].attrs, attrs); assert.equal(out[0].content, content);
  }

  // Einsetzstelle
  const apply = (t, from, to, kind, snip) => { const r = api.bsPlace(t, from, to, kind, snip); return t.slice(0, r.from) + r.text + t.slice(r.to); };
  const B = '::: {.baustein name="a/b"}\n:::';
  assert.equal(apply("Absatz eins.\n\nAbsatz zwei.", 5, 5, "block", B), "Absatz eins.\n\n" + B + "\n\nAbsatz zwei.", "hinter die Zeile mit Leerzeilen");
  assert.equal(apply("Eins.\n\n\n\nZwei.", 7, 7, "block", B), "Eins.\n\n" + B + "\n\nZwei.", "leere Zeile wird ersetzt");
  assert.equal(apply("", 0, 0, "block", B), B, "leerer Text");
  assert.equal(apply("Nur ein Absatz", 3, 3, "block", B), "Nur ein Absatz\n\n" + B, "am Textende");
  assert.equal(apply("\nStart", 0, 0, "block", B), B + "\nStart".replace(/^/, "\n"), "Text beginnt mit Zeilenumbruch");
  assert.equal(apply("Kopf\nzwei\nrest", 6, 6, "block", B), "Kopf\nzwei\n\n" + B + "\n\nrest");
  assert.equal(apply("A\nB\nC", 2, 3, "block", B), "A\n\n" + B + "\n\nC", "Auswahl ersetzt die Zeilen");
  assert.equal(api.bsLinesOf("A\nBB\nC", 2, 5), "BB", "Auswahl bis Zeilenanfang schließt die nächste Zeile nicht ein");
  assert.equal(apply("Die Mole dort.", 4, 8, "inline", "[Mole]{.baustein name=\"a/b\"}"), 'Die [Mole]{.baustein name="a/b"} dort.');
  assert.equal(apply("Ende", 4, 4, "inline", "[]{.baustein name=\"a/b\"}"), 'Ende[]{.baustein name="a/b"}');
  console.log("baustein.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });
