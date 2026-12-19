"""Browsermessungen (#1623): Auswahl, Befehl und das Überspringen ohne Browser."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from scripts import browser_messen as bm


class Auswahl(unittest.TestCase):
    def test_sechs_messungen_ohne_editor(self):
        namen = [p.name for p in bm.dateien()]
        self.assertEqual(len(namen), 6, namen)
        self.assertNotIn('editor-browser.cjs', namen, 'der Editorlauf gehört zu tests.test_editor_prototype')
        for name in ('abstand-fensterrand-browser.cjs', 'breit-browser.cjs', 'buchtitel-browser.cjs',
                     'kapitelspalte-browser.cjs', 'kopfzeile-browser.cjs', 'pfadleiste-browser.cjs'):
            self.assertIn(name, namen)

    def test_breit_bekommt_die_seite_als_argument(self):
        breit = bm.TESTS / 'breit-browser.cjs'
        cmd = bm.befehl(breit)
        self.assertEqual(cmd[:2], ['node', str(breit)])
        self.assertTrue(cmd[2].startswith('file://'), cmd[2])
        self.assertTrue(cmd[2].endswith('abschnitt-breit-flow.html'), cmd[2])
        self.assertEqual(bm.befehl(bm.TESTS / 'kopfzeile-browser.cjs'), ['node', str(bm.TESTS / 'kopfzeile-browser.cjs')])


class Finden(unittest.TestCase):
    def test_playwright_aus_der_umgebung(self):
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.dict(os.environ, {'GW_TEST_PLAYWRIGHT': tmp}, clear=False):
                self.assertEqual(bm.playwright(), tmp)

    def test_playwright_fehlt(self):
        with mock.patch.dict(os.environ, {'GW_TEST_PLAYWRIGHT': '/gibt/es/nicht'}, clear=False):
            self.assertIsNone(bm.playwright())

    def test_browser_aus_der_umgebung(self):
        with mock.patch.dict(os.environ, {'GW_TEST_BROWSER': '/bin/sh'}, clear=False):
            self.assertEqual(bm.browser(), '/bin/sh')

    def test_browser_fehlt_trotz_umgebung(self):
        with mock.patch.dict(os.environ, {'GW_TEST_BROWSER': '/gibt/es/nicht'}, clear=False):
            self.assertIsNone(bm.browser())

    def test_browser_wird_gesucht(self):
        with mock.patch.dict(os.environ, {'GW_TEST_BROWSER': ''}, clear=False), \
             mock.patch.object(bm.shutil, 'which', side_effect=lambda n: '/usr/bin/chromium' if n == 'chromium' else None):
            self.assertEqual(bm.browser(), '/usr/bin/chromium')


class Ueberspringen(unittest.TestCase):
    def test_ohne_schalter_null(self):
        with mock.patch.dict(os.environ, {'GW_TEST_REQUIRE_BROWSER': ''}, clear=False):
            self.assertEqual(bm.fehlt('kein Browser'), 0)

    def test_mit_schalter_eins(self):
        with mock.patch.dict(os.environ, {'GW_TEST_REQUIRE_BROWSER': '1'}, clear=False):
            self.assertEqual(bm.fehlt('kein Browser'), 1)


@unittest.skipUnless(bm.playwright() and bm.browser(), 'Browsermessung braucht playwright-core und einen Browser')
class Durchlauf(unittest.TestCase):
    def test_alle_sechs_messungen_bestanden(self):
        with mock.patch.dict(os.environ, {'GW_TEST_PLAYWRIGHT': bm.playwright(), 'GW_TEST_BROWSER': bm.browser()}, clear=False):
            self.assertEqual(bm.main(), 0)


if __name__ == '__main__':
    unittest.main()
