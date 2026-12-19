"""EasyMDE: reale Browserprüfung des Editor-/Textfeld-Vertrags."""
import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EDITOR = ROOT / 'apps' / 'web' / 'editor-web.js'
DEMO = ROOT / 'apps' / 'web' / 'editor-prototype.html'
BROWSER = os.environ.get('GW_TEST_BROWSER') or shutil.which('google-chrome')


@unittest.skipUnless(BROWSER, 'Chrome nicht vorhanden; GW_TEST_BROWSER setzen')
class EditorPrototype(unittest.TestCase):
    def browser(self, query, page=DEMO, extra=()):
        with tempfile.TemporaryDirectory() as profile:
            r = subprocess.run([BROWSER, '--headless', '--no-sandbox', '--disable-gpu',
                '--user-data-dir=' + profile, '--virtual-time-budget=6000', *extra, '--dump-dom',
                page.as_uri() + query], capture_output=True, text=True, timeout=45)
        self.assertEqual(r.returncode, 0, r.stderr[-1000:])
        return r.stdout

    def test_speichern_sperre_vorschau_und_abschnittswechsel(self):
        html = self.browser('?test=1')
        result = re.search(r'<p id="test-result"[^>]*>(.*?)</p>', html)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_milkdown_grundlage_laedt_offline(self):   # #1154
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'milkdown-flow.html')
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_abschnittstitel_und_editor_ohne_leerflaeche_breit(self):   # #1501
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'abschnitt-layout-flow.html', extra=('--window-size=1600,1000',))
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_abschnittstitel_und_editor_ohne_leerflaeche_schmal(self):   # #1501
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'abschnitt-layout-flow.html', extra=('--window-size=1000,900',))
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_formatierungsleiste_im_editor_breit(self):   # #1585
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'milkdown-leiste.html', extra=('--window-size=1920,1080',))
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_formatierungsleiste_im_editor_schmal(self):   # #1585
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'milkdown-leiste.html', extra=('--window-size=1000,900',))
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_milkdown_modus_ist_optional(self):   # #1154
        html = self.browser('?editor=milkdown', page=ROOT / 'apps' / 'web' / 'tests' / 'milkdown-mode.html')
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_editor_einstellung_startet_milkdown(self):   # #1155
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'milkdown-setting.html')
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_editor_url_override_hat_vorrang(self):   # #1155
        html = self.browser('?editor=text', page=ROOT / 'apps' / 'web' / 'tests' / 'milkdown-setting.html')
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_milkdown_roundtrip_und_rueckfall(self):   # #1156
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'milkdown-roundtrip.html')
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_milkdown_paritaet_und_langer_text(self):   # #1157
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'milkdown-parity.html')
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_milkdown_mobil(self):   # #1157
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'milkdown-mobile.html', extra=('--window-size=390,844',))
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_buchansicht_breit_abschnitte_und_reiter(self):   # #1300
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'buch-breite.html', extra=('--window-size=1600,1000',))
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_buchansicht_chronologie_leer(self):   # #1496
        html = self.browser('?leer=1', page=ROOT / 'apps' / 'web' / 'tests' / 'buch-breite.html', extra=('--window-size=1600,1000',))
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_buchansicht_schmal_bleibt_gestapelt(self):   # #1300
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'buch-breite.html', extra=('--window-size=1000,900',))
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_einfache_textansicht_laesst_textfeld_unveraendert(self):
        html = self.browser('?editor=text')
        self.assertNotIn('class="EasyMDEContainer"', html)
        self.assertNotIn('src="vendor/easymde.min.js"', html)
        self.assertIn('id="gw-ms"', html)

    @unittest.skipUnless(os.environ.get('GW_TEST_PLAYWRIGHT'), 'Echter IndexedDB-Test: GW_TEST_PLAYWRIGHT auf playwright-core setzen')
    def test_abschnittsformular_online_offline_und_rechte(self):
        runner = ROOT / 'apps' / 'web' / 'tests' / 'editor-browser.cjs'
        page = ROOT / 'apps' / 'web' / 'tests' / 'editor-flow.html'
        r = subprocess.run([shutil.which('node'), str(runner), page.as_uri()], capture_output=True, text=True, timeout=45)
        self.assertEqual(r.returncode, 0, r.stderr)
        html = r.stdout
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    @unittest.skipUnless(os.environ.get('GW_TEST_PLAYWRIGHT'), 'Echter Browsertest: GW_TEST_PLAYWRIGHT auf playwright-core setzen')
    def test_bausteine_einfuegen_und_bearbeiten(self):   # #792, Q162/Q163
        runner = ROOT / 'apps' / 'web' / 'tests' / 'editor-browser.cjs'
        page = ROOT / 'apps' / 'web' / 'tests' / 'baustein-flow.html'
        r = subprocess.run([shutil.which('node'), str(runner), page.as_uri()], capture_output=True, text=True, timeout=45)
        self.assertEqual(r.returncode, 0, r.stderr)
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', r.stdout, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    @unittest.skipUnless(os.environ.get('GW_TEST_PLAYWRIGHT'), 'Echter Browsertest: GW_TEST_PLAYWRIGHT auf playwright-core setzen')
    def test_markieren_und_marker_setzen(self):   # #756 B3, Q92
        runner = ROOT / 'apps' / 'web' / 'tests' / 'editor-browser.cjs'
        page = ROOT / 'apps' / 'web' / 'tests' / 'markieren-flow.html'
        r = subprocess.run([shutil.which('node'), str(runner), page.as_uri()], capture_output=True, text=True, timeout=45)
        self.assertEqual(r.returncode, 0, r.stderr)
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', r.stdout, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    @unittest.skipUnless(os.environ.get('GW_TEST_PLAYWRIGHT'), 'Echter Browsertest: GW_TEST_PLAYWRIGHT auf playwright-core setzen')
    def test_hinweisliste_bemerkungen(self):   # #1031, Q166
        runner = ROOT / 'apps' / 'web' / 'tests' / 'editor-browser.cjs'
        page = ROOT / 'apps' / 'web' / 'tests' / 'hinweise-flow.html'
        r = subprocess.run([shutil.which('node'), str(runner), page.as_uri()], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', r.stdout, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    @unittest.skipUnless(os.environ.get('GW_TEST_PLAYWRIGHT'), 'Echter Browsertest: GW_TEST_PLAYWRIGHT auf playwright-core setzen')
    def test_merkliste_fuer_spaeter_merken(self):   # #1032, Q167
        runner = ROOT / 'apps' / 'web' / 'tests' / 'editor-browser.cjs'
        page = ROOT / 'apps' / 'web' / 'tests' / 'merkliste-flow.html'
        r = subprocess.run([shutil.which('node'), str(runner), page.as_uri()], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', r.stdout, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_figuren_und_orte_chips_mit_suchfeld(self):   # #1498
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'figuren-chips-flow.html')
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    def test_abschnittsseite_1100px(self):   # #1515: der gemeldete Bruch bei 1100 px, ohne playwright
        html = self.browser('', page=ROOT / 'apps' / 'web' / 'tests' / 'abschnitt-breit-flow.html', extra=('--window-size=1100,950',))
        result = re.search(r'<p id="result"[^>]*>(.*?)</p>', html, re.S)
        self.assertIsNotNone(result)
        self.assertTrue(result.group(1).startswith('PASS:'), result.group(1))

    @unittest.skipUnless(os.environ.get('GW_TEST_PLAYWRIGHT'), 'Echter Browsertest: GW_TEST_PLAYWRIGHT auf playwright-core setzen')
    def test_breite_abschnittsseite(self):   # #756 B1, Q90: 390, 1100, 1399, 1400 und 1600 px
        runner = ROOT / 'apps' / 'web' / 'tests' / 'breit-browser.cjs'
        page = ROOT / 'apps' / 'web' / 'tests' / 'abschnitt-breit-flow.html'
        r = subprocess.run([shutil.which('node'), str(runner), page.as_uri()], capture_output=True, text=True, timeout=90)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(r.stdout.startswith('PASS:'), r.stdout)

    @unittest.skipUnless(os.environ.get('GW_TEST_PLAYWRIGHT'), 'Echter Browsertest: GW_TEST_PLAYWRIGHT auf playwright-core setzen')
    def test_kopfzeile_rechts_bei_1920_1400_und_handy(self):   # #1572, Q386: Konto, Bevollmächtigungen und Merken rechts
        runner = ROOT / 'apps' / 'web' / 'tests' / 'kopfzeile-browser.cjs'
        r = subprocess.run([shutil.which('node'), str(runner)], capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('PASS:', r.stdout)

    @unittest.skipUnless(os.environ.get('GW_TEST_PLAYWRIGHT'), 'Echter Browsertest: GW_TEST_PLAYWRIGHT auf playwright-core setzen')
    def test_pfad_unter_dem_kopf(self):   # #1492, Q359: eigener Zeile unter dem Kopf, einzeilig, auf schmalen Fenstern rollbar
        runner = ROOT / 'apps' / 'web' / 'tests' / 'pfadleiste-browser.cjs'
        r = subprocess.run([shutil.which('node'), str(runner)], capture_output=True, text=True, timeout=180)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('PASS:', r.stdout)

    @unittest.skipUnless(os.environ.get('GW_TEST_PLAYWRIGHT'), 'Echter Browsertest: GW_TEST_PLAYWRIGHT auf playwright-core setzen')
    def test_buchtitel_30px_und_umbruch(self):   # #1573, Q390: Buchtitel über die Schriftskala, langer Titel bricht um
        runner = ROOT / 'apps' / 'web' / 'tests' / 'buchtitel-browser.cjs'
        r = subprocess.run([shutil.which('node'), str(runner)], capture_output=True, text=True, timeout=180)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('PASS:', r.stdout)

    @unittest.skipUnless(os.environ.get('GW_TEST_PLAYWRIGHT'), 'Echter Browsertest: GW_TEST_PLAYWRIGHT auf playwright-core setzen')
    def test_abstand_zum_fensterrand(self):   # #1426, #1383: der Regler ist der Abstand zum Fensterrand, kein Gerüst rechnet davor
        runner = ROOT / 'apps' / 'web' / 'tests' / 'abstand-fensterrand-browser.cjs'
        r = subprocess.run([shutil.which('node'), str(runner)], capture_output=True, text=True, timeout=180)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('PASS:', r.stdout)
