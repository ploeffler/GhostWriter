"""Integrationsprüfungen je Release (Q543/Q554): jede Datei `tests/release-*-integration.test.cjs` läuft in `validate` mit.

Wie #833 für die Node-Tests der Web-App: keine feste Liste, sondern der Ordner. Sonst entsteht eine Prüfdatei,
die nur von Hand läuft und im Lauf der Zeit nicht mehr stimmt.
"""
import shutil
import subprocess
import unittest
from pathlib import Path

TESTS = Path(__file__).resolve().parent


class ReleaseIntegration(unittest.TestCase):
    @unittest.skipUnless(shutil.which('node'), 'Node nicht vorhanden')
    def test_integrationspruefungen(self):
        dateien = sorted(TESTS.glob('release-*-integration.test.cjs'))
        self.assertTrue(dateien, 'keine Integrationsprüfung gefunden')
        for datei in dateien:
            with self.subTest(datei=datei.name):
                r = subprocess.run(['node', str(datei)], capture_output=True, text=True, timeout=600)
                self.assertEqual(r.returncode, 0, datei.name + '\n' + r.stdout + r.stderr)


if __name__ == '__main__':
    unittest.main()
