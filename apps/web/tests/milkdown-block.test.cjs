// Block-Schema und Roundtrip-Guard (#1156): unbekannte Blöcke und versteckte Metadaten bleiben exakt.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'milkdown-editor-web.js'), 'utf8');
const ctx = {window:{}, document:{}, console};
vm.runInNewContext(source + '\n;globalThis.__api = {GW_BLOCK_SCHEMA, gwBlockParse, gwBlockSerialize, milkdownRoundtrip};', ctx);
const {GW_BLOCK_SCHEMA, gwBlockParse, gwBlockSerialize, milkdownRoundtrip} = ctx.__api;

assert.deepStrictEqual(Object.keys(GW_BLOCK_SCHEMA), ['id', 'type', 'text', 'meta', 'source']);
assert.ok(!source.includes('ghostwriter.yml'), 'Adapter darf ghostwriter.yml nicht ändern');

const fixtures = [
  'Ein einfacher Absatz.',
  'Erster Absatz.\n\nZweiter Absatz mit **fett**.',
  '# Überschrift\n\nAbsatz.',
  '- eins\n- zwei\n\nAbsatz.',
  '> Zitat\n\nAbsatz.',
  '```\nroher Code\n\nmit Leerzeile\n```',
  '<!-- gw:q {"id":"q-1","state":"open"} -->\n\nAbsatz.',
  '<!-- gw:block {"id":"b-1","type":"baustein","meta":{"name":"szene"}} -->\n\n::: {.baustein}\nEin Baustein.\n:::',
  '![](bild:img-1)',
  '\n\nEin Absatz mit Leerzeilen davor.\n\n\n'
];
for (const text of fixtures){
  const blocks = gwBlockParse(text);
  assert.strictEqual(gwBlockSerialize(blocks), text, 'Block-Roundtrip verändert: ' + JSON.stringify(text));
}

const hidden = '<!-- gw:block {"id":"b-7","type":"custom","meta":{"name":"szene","x":1}} -->\n\n::: {.custom}\nUnbekannt.\n:::';
const blocks = gwBlockParse(hidden);
assert.strictEqual(blocks.length, 1);
assert.strictEqual(blocks[0].id, 'b-7');
assert.strictEqual(blocks[0].type, 'custom');
assert.deepStrictEqual(JSON.parse(JSON.stringify(blocks[0].meta)), {id:'b-7', type:'custom', meta:{name:'szene', x:1}});
assert.ok(blocks[0].source.includes('<!-- gw:block'));
assert.strictEqual(blocks[0].text, '::: {.custom}\nUnbekannt.\n:::');

const code = gwBlockParse('```\nA\n\nB\n```\n\nAbsatz.')[0];
assert.strictEqual(code.type, 'code');
assert.strictEqual(code.text, '```\nA\n\nB\n```');

assert.deepStrictEqual(JSON.parse(JSON.stringify(milkdownRoundtrip('Absatz.', 'Absatz.\n'))), {ok:true, text:'Absatz.'});
assert.deepStrictEqual(JSON.parse(JSON.stringify(milkdownRoundtrip('Absatz.\n', 'Absatz.\n'))), {ok:true, text:'Absatz.\n'});
assert.strictEqual(milkdownRoundtrip('Absatz.', 'Anderer Absatz.\n').ok, false);
assert.strictEqual(milkdownRoundtrip('[QUELLE PRÜFEN: Beispiel]', '\\[QUELLE PRÜFEN: Beispiel]\n').ok, false);

console.log('milkdown-block ok');
