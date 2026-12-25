"""Buch archivieren und wiederherstellen (#761): Regal-Erkennung, Vorprüfung, Umbenennen über die API."""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import archiv  # noqa: E402
import library  # noqa: E402

MANIFEST = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))
STARTER = ROOT / 'templates/ghostwriter-starter.yml'
REPO = 'ploeffler/test-book'


class ArchivTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name) / 'lib'
        self.base.mkdir()
        self.g('init', '-q', '-b', 'main')
        self.write('ghostwriter.yml', STARTER.read_text(encoding='utf-8'))
        self.write('series/ser-adhs/series.yml', yaml.safe_dump(
            {'id': 'ser-adhs', 'title': 'ADHS-Reihe', 'kind': 'standalone', 'volumes': ['buch/adhs', 'buch/garten']},
            allow_unicode=True))
        self.commit('Starter')
        self.g('checkout', '-q', '-b', 'buch/adhs')
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base, dirs_exist_ok=True)
        self.commit('Buch')
        self.g('checkout', '-q', '-b', 'ghostwriter/buch/adhs')
        self.commit('offene Änderung', allow_empty=True)
        self.g('checkout', '-q', '-b', 'buch/garten', 'main')
        self.g('checkout', '-q', 'main')

    # ---------- Hilfen ----------

    def g(self, *args, allow_empty=False):
        cmd = ['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *args]
        if allow_empty:
            cmd += ['--allow-empty']
        subprocess.run(cmd, cwd=self.base, check=True, capture_output=True)

    def write(self, rel, text):
        path = self.base / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')

    def commit(self, message, allow_empty=False):
        self.g('add', '-A')
        if allow_empty:
            self.g('commit', '-q', '--allow-empty', '-m', message)
        else:
            self.g('commit', '-q', '-m', message)

    def data(self):
        return library.build_library('refs/heads', self.base, MANIFEST)

    def archived(self):
        """Buch wie nach dem Archivieren umbenennen und den Regalstand dazu liefern."""
        self.g('branch', '-m', 'buch/adhs', 'archiv/buch/adhs')
        self.g('branch', '-m', 'ghostwriter/buch/adhs', 'archiv/ghostwriter/buch/adhs')
        data = self.data()
        return data, archiv.find(data, 'buch/adhs')

    def series_volumes(self):
        return yaml.safe_load((self.base / 'series/ser-adhs/series.yml').read_text(encoding='utf-8'))['volumes']

    # ---------- Regal ----------

    def test_archiv_ist_eigener_abschnitt(self):
        data = self.data()
        self.assertEqual([b['branch'] for b in data['books']], ['buch/adhs', 'buch/garten'])
        self.assertNotIn('archived', data)
        self.assertFalse(library.is_book('archiv/buch/adhs', {'structure': {'chapters': [{'id': 'ch-01'}]}}, MANIFEST))
        data, entry = self.archived()
        self.assertEqual([b['branch'] for b in data['books']], ['buch/garten'])
        self.assertEqual([b['branch'] for b in data['archived']], ['buch/adhs'])
        self.assertEqual(entry['archived_branch'], 'archiv/buch/adhs')
        self.assertEqual(entry['work_branch'], 'ghostwriter/buch/adhs')
        self.assertTrue(entry['archived'])
        self.assertEqual(library.unarchive_branch('archiv/ghostwriter/buch/adhs', MANIFEST), 'ghostwriter/buch/adhs')
        self.assertIsNone(library.unarchive_branch('buch/adhs', MANIFEST))

    def test_anzeigen_nennt_serie_und_was_dazugehoert(self):
        entry = archiv.find(self.data(), 'buch/adhs')
        c = archiv.checks(self.base, entry)
        self.assertEqual([s['id'] for s in c['series']], ['ser-adhs'])
        self.assertEqual(c['series'][0]['position'], 1)
        self.assertEqual(c['pending'], 1)
        self.assertEqual(c['archived_branch'], 'archiv/buch/adhs')
        text = archiv.check_text(c)
        self.assertIn('Band in Serie: ser-adhs (Band 1)', text)
        self.assertIn('Auflagen: 0', text)

    def test_archiviertes_buch_nennt_was_in_github_zu_loeschen_ist(self):
        _, entry = self.archived()
        text = archiv.check_text(archiv.checks(self.base, entry))
        self.assertIn('Endgültig löschen bleibt beim Eigentümer', text)
        self.assertIn('archiv/buch/adhs', text)
        self.assertIn('archiv/ghostwriter/buch/adhs', text)
        self.assertNotIn('Endgültig löschen', archiv.check_text(archiv.checks(self.base, archiv.find(
            library.build_library('refs/heads', self.base, MANIFEST), 'buch/garten'))))

    # ---------- Archivieren ----------

    def test_archivieren_verlangt_den_titel(self):
        entry = archiv.find(self.data(), 'buch/adhs')
        with self.assertRaises(SystemExit) as e:
            archiv.archive(self.base, entry, '', with_backup=False)
        self.assertIn('Bestätigung fehlt', str(e.exception))
        with self.assertRaises(SystemExit):
            archiv.archive(self.base, entry, 'Garten', with_backup=False)
        branches = subprocess.run(['git', 'branch', '--list', 'buch/adhs'], cwd=self.base,
                                  capture_output=True, text=True).stdout
        self.assertIn('buch/adhs', branches)

    def test_archivieren_trockenlauf_aendert_nichts(self):
        entry = archiv.find(self.data(), 'buch/adhs')
        with patch.object(archiv, 'rename_branch', side_effect=AssertionError('nicht umbenennen')):
            out = archiv.archive(self.base, entry, 'ADHS im Erwachsenenleben', repo=REPO, dry_run=True)
        self.assertIn('Trockenlauf', out)
        self.assertIn('buch/adhs → archiv/buch/adhs', out)
        self.assertEqual(len(self.data()['books']), 2)

    def test_archivieren_ohne_repo_nennt_die_schritte(self):
        entry = archiv.find(self.data(), 'buch/adhs')
        with self.assertRaises(SystemExit) as e:
            archiv.archive(self.base, entry, 'ADHS im Erwachsenenleben', with_backup=False)
        self.assertIn('archiv/buch/adhs', str(e.exception))
        self.assertIn('archiv/ghostwriter/buch/adhs', str(e.exception))

    def test_archivieren_benennt_um_und_traegt_aus_der_serie_aus(self):
        entry = archiv.find(self.data(), 'buch/adhs')
        calls = []
        with patch.object(archiv, 'rename_branch', side_effect=lambda repo, old, new: calls.append((repo, old, new))):
            out = archiv.archive(self.base, entry, 'ADHS im Erwachsenenleben', repo=REPO,
                                 with_backup=False, with_series=True)
        self.assertEqual(calls, [(REPO, 'buch/adhs', 'archiv/buch/adhs'),
                                 (REPO, 'ghostwriter/buch/adhs', 'archiv/ghostwriter/buch/adhs')])
        self.assertIn('✓ buch/adhs → archiv/buch/adhs', out)
        self.assertIn('ausgetragen', out)
        self.assertEqual(self.series_volumes(), ['buch/garten'])
        self.assertIn('git push origin HEAD', out)

    def test_archivieren_ohne_serie_nennt_den_befehl(self):
        entry = archiv.find(self.data(), 'buch/adhs')
        with patch.object(archiv, 'rename_branch'):
            out = archiv.archive(self.base, entry, 'ADHS im Erwachsenenleben', repo=REPO, with_backup=False)
        self.assertIn('series.py remove ser-adhs buch/adhs', out)
        self.assertEqual(self.series_volumes(), ['buch/adhs', 'buch/garten'])

    def test_standard_branch_laesst_sich_nicht_archivieren(self):
        entry = archiv.find(self.data(), 'buch/adhs')
        with patch.dict(os.environ, {'GHOSTWRITER_DEFAULT_BRANCH': 'buch/adhs'}):
            with self.assertRaises(SystemExit) as e:
                archiv.archive(self.base, entry, 'ADHS im Erwachsenenleben', repo=REPO, with_backup=False)
        self.assertIn('Standard-Branch', str(e.exception))

    # ---------- Wiederherstellen ----------

    def test_wiederherstellen_benennt_zurueck(self):
        _, entry = self.archived()
        self.g('branch', '-m', 'archiv/buch/adhs', 'buch/adhs')   # lokale Refs wie vor dem Umbenennen
        self.g('branch', '-m', 'archiv/ghostwriter/buch/adhs', 'ghostwriter/buch/adhs')
        series = self.base / 'series/ser-adhs/series.yml'
        data = yaml.safe_load(series.read_text(encoding='utf-8'))
        data['volumes'] = ['buch/garten']   # beim Archivieren ausgetragen
        series.write_text(yaml.safe_dump(data, allow_unicode=True), encoding='utf-8')
        calls = []
        with patch.object(archiv, 'branch_exists', side_effect=lambda repo, name: name != 'buch/adhs'), \
                patch.object(archiv, 'rename_branch', side_effect=lambda repo, old, new: calls.append((old, new))):
            out = archiv.restore(self.base, entry, repo=REPO, ser='ser-adhs')
        self.assertEqual(calls, [('archiv/buch/adhs', 'buch/adhs'),
                                 ('archiv/ghostwriter/buch/adhs', 'ghostwriter/buch/adhs')])
        self.assertIn('wieder als Band in Serie ser-adhs', out)
        self.assertIn('buch/adhs', self.series_volumes())

    def test_wiederherstellen_prueft_den_freien_namen(self):
        _, entry = self.archived()
        with patch.object(archiv, 'branch_exists', return_value=True):
            with self.assertRaises(SystemExit) as e:
                archiv.restore(self.base, entry, repo=REPO)
        self.assertIn('belegt', str(e.exception))

    def test_wiederherstellen_nur_bei_archiviertem_buch(self):
        entry = archiv.find(self.data(), 'buch/adhs')
        with self.assertRaises(SystemExit):
            archiv.restore(self.base, entry, repo=REPO)


if __name__ == '__main__':
    unittest.main()
