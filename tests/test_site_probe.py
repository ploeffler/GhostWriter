"""#925: Nach dem Deploy prüfen, ob die veröffentlichte Seite wirklich diesen Stand zeigt."""
import functools
import json
import sys
import tempfile
import threading
import unittest
import unittest.mock
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import site_probe  # noqa: E402


class ServerTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.site = Path(tmp.name)
        (self.site / 'index.html').write_text('<!doctype html><html><body>Bücher</body></html>', encoding='utf-8')
        handler = functools.partial(SimpleHTTPRequestHandler, directory=str(self.site))
        handler.log_message = lambda *a, **k: None
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
        thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.url = f'http://127.0.0.1:{self.server.server_address[1]}/'

    def status(self, **werte):
        (self.site / 'site-status.json').write_text(
            json.dumps({'publish': True, 'reason': 'ok', 'site_repo': 'owner/seite', 'books': ['a', 'b'], **werte}),
            encoding='utf-8')


class CheckTest(ServerTest):
    def test_seite_antwortet_mit_diesem_stand(self):
        self.status()
        ok, message = site_probe.check(self.url, repo='owner/seite')
        self.assertTrue(ok, message)
        self.assertIn('2 Buch/Bücher', message)

    def test_ohne_site_status_ist_es_ein_anderer_stand(self):
        ok, message = site_probe.check(self.url, repo='owner/seite')
        self.assertFalse(ok)
        self.assertIn('site-status.json', message)
        self.assertIn('anderer Stand', message)

    def test_nicht_veroeffentlichter_stand(self):
        self.status(publish=False)
        ok, message = site_probe.check(self.url)
        self.assertFalse(ok)
        self.assertIn('publish=False', message)

    def test_anderes_seiten_repo(self):
        self.status(site_repo='owner/anders')
        ok, message = site_probe.check(self.url, repo='owner/seite')
        self.assertFalse(ok)
        self.assertIn('owner/anders', message)

    def test_dry_run_vergleicht_nicht(self):
        ok, message = site_probe.check(self.url, repo='owner/seite', dry_run=True)
        self.assertTrue(ok, message)
        self.assertIn('--dry-run', message)

    def test_adresse_ohne_seite(self):
        (self.site / 'index.html').unlink()
        ok, message = site_probe.check(self.url)
        self.assertFalse(ok)
        self.assertIn('HTTP 404', message)

    def test_unerreichbare_adresse(self):
        ok, message = site_probe.check('http://127.0.0.1:9/')
        self.assertFalse(ok)
        self.assertIn('antwortet nicht', message)


class WaitTest(unittest.TestCase):
    def test_erster_versuch_reicht(self):
        calls = []
        ok, _ = site_probe.wait('u', sleep=lambda s: calls.append(s),
                                probe=lambda *a: (True, 'da'))
        self.assertTrue(ok)
        self.assertEqual(calls, [])

    def test_wartet_bis_zum_erfolg(self):
        antworten = [(False, 'noch nicht'), (False, 'noch nicht'), (True, 'da')]
        calls = []

        def probe(*a):
            return antworten.pop(0)

        ok, message = site_probe.wait('u', timeout=5, pause=7, sleep=lambda s: calls.append(s), probe=probe)
        self.assertTrue(ok)
        self.assertEqual(calls, [7, 7])

    def test_nach_ablauf_klare_meldung(self):
        ok, message = site_probe.wait('u', timeout=0.001, pause=0, sleep=lambda s: None,
                                      probe=lambda *a: (False, 'noch nicht'))
        self.assertFalse(ok)
        self.assertIn('noch nicht bereit', message)
        self.assertIn('Pages baut vermutlich noch', message)

    def test_ohne_timeout_nur_ein_versuch(self):
        versuche = []
        ok, message = site_probe.wait('u', sleep=lambda s: self.fail('ohne Timeout nicht warten'),
                                      probe=lambda *a: (versuche.append(1), (False, 'noch nicht'))[1])
        self.assertFalse(ok)
        self.assertEqual(len(versuche), 1)
        self.assertNotIn('noch nicht bereit', message)


class MainTest(unittest.TestCase):
    def test_url_ohne_schema_ist_ein_aufruffehler(self):
        self.assertEqual(site_probe.main(['site_probe.py', '--url', 'owner/seite']), 2)

    def test_erfolg_gibt_null(self):
        with unittest.mock.patch.object(site_probe, 'check', lambda url, repo='', dry_run=False: (True, 'da')):
            self.assertEqual(site_probe.main(['site_probe.py', '--url', 'https://x.test/']), 0)

    def test_fehlschlag_gibt_eins(self):
        with unittest.mock.patch.object(site_probe, 'check', lambda url, repo='', dry_run=False: (False, 'nicht da')):
            self.assertEqual(site_probe.main(['site_probe.py', '--url', 'https://x.test/']), 1)


if __name__ == '__main__':
    unittest.main()
