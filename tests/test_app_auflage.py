"""#1873 B: Gegenlesen, Karte und Auflage in der Web-App brauchen keinen KI-Dienst.

Geprüft wird die Naht zwischen App und Programm:
- Der Vorschlag für Name und Tag einer neuen Auflage muss dem entsprechen, was scripts/edition_info.py ausgibt;
  sonst legt die App ein Änderungspaket mit einem anderen Tag an, als die Action „Auflage veröffentlichen“ baut.
- Die Web-App startet die Action „Rückgabe einchecken“; ihre Eingaben müssen die des Workflows sein.
- Die drei Module dürfen keinen KI-Dienst aufrufen.
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / 'apps' / 'web'
MODULE = {'gegenlesen': WEB / 'gegenlesen-web.js', 'karte': WEB / 'karte-web.js', 'auflage': WEB / 'auflage-web.js'}


def node_defaults(cfg):
    """auDefaults() aus apps/web/auflage-web.js in Node ausführen und Name und Tag zurückgeben."""
    script = """
const fs = require("node:fs"), vm = require("node:vm");
const ctx = {S:{cfg:%s, book:{branch:"buch/a"}}, window:{}, document:{addEventListener(){}}, esc:String, GW_PORTS:{},
  slug:t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "ohne-titel",
  tagSlug:t => String(t).replace(/[äÄ]/g, "ae").replace(/[öÖ]/g, "oe").replace(/[üÜ]/g, "ue").replace(/ß/g, "ss")
    .normalize("NFKD").replace(/[^\\x00-\\x7f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(%r, "utf8") + "\\nthis.out = auDefaults();", ctx);
process.stdout.write(JSON.stringify({name:ctx.out.name, tag:ctx.out.tag}));
""" % (json.dumps(cfg, ensure_ascii=False), str(MODULE['auflage']))
    r = subprocess.run(['node', '-e', script], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


class AuflageTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def buch(self, project, edition):
        (self.base / 'ghostwriter.yml').write_text(yaml.safe_dump({'project': project, 'structure': {'chapters': []}},
                                                                  allow_unicode=True, sort_keys=False), encoding='utf-8')
        out = subprocess.run([sys.executable, str(ROOT / 'scripts' / 'edition_info.py'), str(self.base), '--edition', str(edition)],
                             capture_output=True, text=True, timeout=60)
        self.assertEqual(out.returncode, 0, out.stderr)
        return dict(line.split('=', 1) for line in out.stdout.strip().splitlines())

    @unittest.skipUnless(shutil.which('node'), 'Node nicht vorhanden')
    def test_vorschlag_stimmt_mit_edition_info_ueberein(self):
        for project in ({'title_short': 'Testbuch', 'current_edition': 2},
                        {'title': 'Ein langer Titel', 'current_edition': 0},
                        {'title_short': 'Übersetzungsband', 'current_edition': 4, 'translation_of': 'buch/de', 'language': 'en'}):
            info = self.buch(project, int(project['current_edition']) + 1)
            want = node_defaults({'project': project, 'structure': {'chapters': []}})
            self.assertEqual(want['tag'], info['tag'], project)
            self.assertEqual(want['name'], info['name'], project)
            self.assertEqual(f"editions/auflage-{info['edition']}.md", info['notes'], 'Release Notes der neuen Auflage')

    def test_eingaben_der_action_rueckgabe_einchecken(self):
        wf = yaml.safe_load((ROOT / '.github' / 'workflows' / 'checkin.yml').read_text(encoding='utf-8'))
        inputs = wf[True]['workflow_dispatch']['inputs']
        js = MODULE['gegenlesen'].read_text(encoding='utf-8')
        for name in inputs:
            self.assertRegex(js, rf'\b{name}:', name)
        self.assertIn('checkin.yml', js)
        self.assertIn("aufgabe:\"aufbau\"", js.replace(' ', ''))
        self.assertIn("aufgabe:\"einchecken\"", js.replace(' ', ''))
        self.assertIn('dry_run:"false"', js.replace(' ', ''))

    def test_module_rufen_keinen_ki_dienst(self):
        for name, path in MODULE.items():
            js = path.read_text(encoding='utf-8')
            for forbidden in ('GW_PORTS.ki', 'kiDienst', 'provider', 'api.openai', 'api.anthropic'):
                self.assertNotIn(forbidden, js, f'{name}: {forbidden}')

    def test_beenden_bleibt_eigene_bestaetigung(self):
        js = MODULE['gegenlesen'].read_text(encoding='utf-8')
        self.assertIn('data-gl-end-open', js)
        self.assertIn('data-gl-end-go', js)
        self.assertIn('data-gl-end-cancel', js)
        self.assertIn('Checkout beenden', js)
        # checkin.yml beendet keinen Checkout, auch nicht in einem Schritt
        wf = yaml.safe_load((ROOT / '.github' / 'workflows' / 'checkin.yml').read_text(encoding='utf-8'))
        runs = '\n'.join(step.get('run', '') for step in wf['jobs']['checkin']['steps'])
        self.assertNotIn('checkout.py end', runs)


if __name__ == '__main__':
    unittest.main()
