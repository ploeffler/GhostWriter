// Prüft das Schreiben der Ortsauswahl aus dem Abschnittsformular (#1498) ohne Browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', '..', '..');
const places = 'places:\n  - id: pl1\n    name: Triest\n    sections: [s1]\n  - id: pl2\n    name: Wien\n';

async function save(characters, placesText = places){
  const ctx = { console, setTimeout, clearTimeout, Promise };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'apps/web/vendor/js-yaml.min.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'apps/shared/s09-schreiben.js'), 'utf8'), ctx);
  let written = null;
  Object.assign(ctx, {
    S: { secFile: { text: '---\ncharacters: [c1]\n---\n# 1.1 T\n\n## Manuskript\nText.\n', sha: '' }, book: { branch: 'b' }, secNo: '1.1', readRef: 'main', cfg: { characters: [{ id: 'c1', name: 'Anna' }] } },
    allSecs: () => [{ s: { id: 's1', path: 'chapters/01/sections/01.md', title: 'T' } }],
    busy: () => {}, show: () => {}, workOf: () => ({}), prepareWork: async () => ({}),
    getFile: async p => ({ text: p === 'story/places.yml' ? placesText : '---\ncharacters: [c1]\n---\n# 1.1 T\n\n## Manuskript\nText.\n', sha: 'x' }),
    front: () => ({ characters: ['c1'], approvals: {} }), setBlock: t => t, msOf: () => 'Text.', setFact: t => t,
    charItems: () => [{ id: 'c1', name: 'Anna' }], setSecChars: t => t,
    commit: async files => { written = files; return {}; }, localCommit: async () => ({}),
    savedMsg: () => ({}), failMsg: e => ({ message: e && e.message }), esc: s => String(s), errText: e => String(e && (e.message || e) || ''), GW_PORTS: {}
  });
  await ctx.saveSection({ section_id: 's1', characters, goal: 'G', summary: 'K', manuscript: 'Text.' });
  return written;
}

test('Ortsauswahl schreibt sections in story/places.yml', async () => {
  const files = await save(['c1', 'place:', 'place:pl2']);
  assert.equal(files.length, 1);
  assert.equal(files[0].path, 'story/places.yml');
  assert.match(files[0].content, /id: pl1\n    name: Triest\n/);
  assert.doesNotMatch(files[0].content, /id: pl1\n    name: Triest\n    sections/);
  assert.match(files[0].content, /id: pl2\n    name: Wien\n    sections:\n      - s1/);
});

test('Leere Ortsauswahl entfernt den Abschnitt aus allen Orten', async () => {
  const files = await save(['c1', 'place:']);
  assert.equal(files.length, 1);
  assert.doesNotMatch(files[0].content, /sections/);
});

test('Ohne Ortsblock bleibt story/places.yml unberührt', async () => {
  assert.equal((await save(['c1'])).length, 0);
});
