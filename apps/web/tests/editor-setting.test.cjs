// Editor-Einstellung (#1155): lokaler Schlüssel gw.editor, URL-Override, sichtbare Auswahl.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const source = read('editor-web.js');

function load(search, stored){
  const ctx = {
    location:{search}, URLSearchParams,
    store:{get:k => Object.hasOwn(stored, k) ? stored[k] : null, set:(k, v) => { stored[k] = v; }},
    document:{}, console, GW_PORTS:{}
  };
  vm.runInNewContext(source + '\n;globalThis.__mode = () => ({mode:GW_EDITOR.mode, enabled:GW_EDITOR.enabled}); globalThis.__sync = v => { store.set("gw.editor", v); editorSyncMode(); return GW_EDITOR; };', ctx);
  return ctx;
}
function mode(search, stored){ const ctx = load(search, stored); const out = ctx.__mode(); return {mode:out.mode, enabled:out.enabled}; }

assert.deepStrictEqual(mode('', {}), {mode:'easymde', enabled:true}, 'Standard muss EasyMDE sein');
assert.deepStrictEqual(mode('', {'gw.editor':'milkdown'}), {mode:'milkdown', enabled:true}, 'Milkdown-Einstellung fehlt');
assert.deepStrictEqual(mode('', {'gw.editor':'text'}), {mode:'text', enabled:false}, 'Textfeld-Einstellung fehlt');
assert.deepStrictEqual(mode('?editor=text', {'gw.editor':'milkdown'}), {mode:'text', enabled:false}, 'URL-Override text fehlt');
assert.deepStrictEqual(mode('?editor=milkdown', {'gw.editor':'easymde'}), {mode:'milkdown', enabled:true}, 'URL-Override Milkdown fehlt');
assert.deepStrictEqual(mode('', {'gw.editor':'unbekannt'}), {mode:'easymde', enabled:true}, 'Unbekannter Wert muss EasyMDE ergeben');
const dynamic = load('', {});
assert.strictEqual(dynamic.__sync('text').enabled, false, 'Wechsel auf Textfeld wirkt nicht');
assert.strictEqual(dynamic.__sync('milkdown').mode, 'milkdown', 'Wechsel auf Milkdown wirkt nicht');
assert.strictEqual(dynamic.__sync('easymde').mode, 'easymde', 'Wechsel auf EasyMDE wirkt nicht');

const settings = read('einstellungen-web.js');
assert.ok(settings.includes('gw.editor'), 'Einstellung nutzt nicht gw.editor');
assert.ok(settings.includes('data-act="set-editor"'), 'Editor-Auswahl fehlt');
for (const value of ['easymde', 'milkdown', 'text']) assert.ok(settings.includes(`value="${value}"`), 'Editor-Option fehlt: ' + value);
assert.ok(settings.includes('beim nächsten Abschnitt'), 'Hinweis auf den nächsten Abschnitt fehlt');
assert.ok(settings.includes('?editor=…'), 'Hinweis auf den URL-Vorrang fehlt');
assert.ok(!settings.includes('ghostwriter.yml') || !/set-editor[\s\S]{0,200}ghostwriter\.yml/.test(settings), 'Editor-Einstellung darf nicht in ghostwriter.yml schreiben');

console.log('editor-einstellung ok');
