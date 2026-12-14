// Milkdown-Grundlage (#1154): Bundle, Lizenz, Service Worker und Einbindung ohne CDN.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

const bundle = path.join(root, 'vendor', 'milkdown.min.js');
assert.ok(fs.existsSync(bundle), 'vendor/milkdown.min.js fehlt');
assert.ok(fs.statSync(bundle).size > 100000, 'Milkdown-Bundle ist zu klein');
assert.ok(read('vendor/milkdown.LICENSE').includes('MIT License'), 'Milkdown-Lizenz fehlt');
assert.ok(read('vendor/milkdown.NOTICE').includes('7.25.0'), 'Milkdown-Version fehlt');
assert.ok(read('vendor/milkdown.css').includes('.gw-milkdown'), 'Milkdown-Stil fehlt');

const sw = read('sw.src.js');
assert.ok(sw.includes('vendor/milkdown.min.js'), 'Service Worker lädt das Milkdown-Bundle nicht');
assert.ok(sw.includes('vendor/milkdown.css'), 'Service Worker lädt den Milkdown-Stil nicht');

const src = read('index.src.html');
assert.ok(src.indexOf('@@include milkdown-editor-web.js@@') < src.indexOf('@@include editor-web.js@@'), 'Milkdown-Adapter muss vor editor-web.js stehen');
assert.ok(!/https?:\/\/[^\s"']*milkdown/i.test(src), 'Milkdown darf nicht von einem CDN kommen');

const adapter = read('milkdown-editor-web.js');
for (const needle of ['preserveSourceCtx', 'markdownUpdated', 'editorViewCtx', 'vendor/milkdown.min.js', 'codemirror', 'replaceRange', 'milkdownSelection']) {
  assert.ok(adapter.includes(needle), 'Milkdown-Adapter ohne ' + needle);
}
assert.ok(!/https?:\/\//.test(adapter), 'Milkdown-Adapter darf keine fremde Adresse laden');

const editor = read('editor-web.js');
assert.ok(editor.includes('GW_EDITOR.mode === "milkdown"'), 'Editor kennt den Milkdown-Modus nicht');
assert.ok(editor.includes('milkdownCreate(area'), 'Editor bindet Milkdown nicht an das Textfeld an');
assert.ok(editor.includes('markAttach(md)'), 'Markerleiste fehlt im Milkdown-Modus');
assert.ok(editor.includes('bsAttach(md)'), 'Baustein-Haken fehlt im Milkdown-Modus');

console.log('milkdown-grundlage ok');
