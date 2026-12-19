"""Tests für die Prüfschleife vor dem Pull Request (#390)."""
import argparse
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import verify  # noqa: E402


def args(**kw):
    base = dict(base='origin/main', ui=None, skip=[], abnahme='nicht durchgeführt', abnahme_beleg='', next='')
    base.update(kw)
    return argparse.Namespace(**base)


class BrowsermessungTest(unittest.TestCase):
    """#1623: Die Browsermessung ist ein eigener Schritt; ohne Browser ist sie übersprungen, kein Fehler."""

    def test_schritt_ist_in_der_liste(self):
        self.assertIn('browser', [key for key, _, _ in verify.STEPS])

    def test_ohne_browser_uebersprungen(self):
        original = verify.run
        verify.run = lambda cmd, env=None: (0, 'übersprungen: kein Browser gefunden (GW_TEST_BROWSER setzen)')
        try:
            self.assertEqual(verify.step_browser(args()), ('skip', 'kein Browser gefunden (GW_TEST_BROWSER setzen)'))
        finally:
            verify.run = original

    def test_gemessen_bestanden(self):
        original = verify.run
        verify.run = lambda cmd, env=None: (0, 'PASS a\n6 von 6 Browsermessungen bestanden')
        try:
            self.assertEqual(verify.step_browser(args()), ('ok', '6 von 6 Browsermessungen bestanden'))
        finally:
            verify.run = original

    def test_fehlschlag(self):
        original = verify.run
        verify.run = lambda cmd, env=None: (1, 'FAIL kopfzeile-browser.cjs: Überlauf')
        try:
            status, hinweis = verify.step_browser(args())
            self.assertEqual(status, 'fail')
            self.assertIn('Überlauf', hinweis)
        finally:
            verify.run = original


class VerifyTest(unittest.TestCase):
    def test_secrets_report_pattern_and_place_only(self):
        token = 'ghp_' + 'A1b2C3d4' * 5
        hits = verify.scan_secrets([('a.py', 3, f'TOKEN = "{token}"'), ('b.md', 1, 'harmlos')])
        self.assertEqual(hits, [('a.py', 3, 'GitHub-Token')])
        self.assertNotIn(token, repr(hits))

    def test_stops_at_first_failure(self):
        calls = []
        def ok(a):
            calls.append('ok')
            return 'ok', ''
        def bad(a):
            calls.append('bad')
            return 'fail', 'kaputt'
        steps = [('a', 'A', ok), ('b', 'B', bad), ('c', 'C', ok)]
        res = verify.verify(args(), steps)
        self.assertEqual([s for _, s, _ in res], ['ok', 'fail', 'todo'])
        self.assertEqual(calls, ['ok', 'bad'])
        text, ready = verify.report(args(), res)
        self.assertFalse(ready)
        self.assertIn('Gesamturteil: nicht bereit', text)
        self.assertIn('Abnahme im Buch: nicht durchgeführt', text)

    def test_ready_with_skip_and_acceptance(self):
        steps = [('a', 'A', lambda a: ('ok', '')), ('tests', 'Tests', lambda a: ('fail', ''))]
        a = args(skip=['tests'], abnahme='geprüft', abnahme_beleg='chillyconcane/YAWA, 0.7.0')
        text, ready = verify.report(a, verify.verify(a, steps))
        self.assertTrue(ready)
        self.assertIn('bereit für PR', text)
        self.assertIn('Abnahme im Buch: geprüft (chillyconcane/YAWA, 0.7.0)', text)
        self.assertIn('Ausgelassen: Tests', text)

    def test_added_lines_parses_diff(self):
        lines = list(verify.added_lines('HEAD'))   # Arbeitsstand gegen HEAD; darf leer sein
        self.assertTrue(all(len(x) == 3 for x in lines))

class TestenHinweisTest(unittest.TestCase):
    def test_note_names_skipped_tests_and_reasons(self):   # #856
        out = "test_a (m.C.test_a) ... skipped 'pandoc fehlt'\ntest_b (m.C.test_b) ... skipped 'pandoc fehlt'\ntest_c (m.C.test_c) ... ok\n\nRan 3 tests in 0.1s\n\nOK (skipped=2)\n"
        self.assertEqual(verify.tests_note(out), '3 Tests, 2 übersprungen (2 × pandoc fehlt)')
        self.assertEqual(verify.tests_note('Ran 3 tests in 0.1s\n\nOK\n'), '3 Tests')


class TestStandardOhneTests(unittest.TestCase):
    """Die Tests laufen auf GitHub; verify.py lässt sie standardmäßig aus, --tests schaltet sie zu."""

    def _skip(self, *argv):
        captured = {}
        orig = verify.verify

        def fake(a, steps=verify.STEPS):
            captured['skip'] = list(a.skip)
            return [('X', 'ok', '')]
        verify.verify = fake
        try:
            verify.main(list(argv))
        finally:
            verify.verify = orig
        return captured['skip']

    def test_standard_laesst_tests_aus(self):
        self.assertIn('tests', self._skip())

    def test_schalter_tests_fuehrt_sie_aus(self):
        self.assertNotIn('tests', self._skip('--tests'))

if __name__ == '__main__':
    unittest.main()
