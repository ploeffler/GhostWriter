"""#1820: Standabgleich im Arbeitsordner beim Sitzungsstart (scripts/ordner_abgleich.py).

Geprüft wird gegen echte Git-Repositories in einem Wegwerfordner: aktuell, hinterher (Fast-Forward),
ungespeicherte Änderungen, auseinandergelaufene Branches, unbekannter Branch, kein Repository.
"""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import ordner_abgleich  # noqa: E402


def git(ordner, *args):
    r = subprocess.run(['git', '-C', str(ordner), *args], capture_output=True, text=True)
    if r.returncode != 0:
        raise AssertionError('git %s: %s' % (' '.join(args), r.stderr))
    return r.stdout.strip()


class OrdnerAbgleich(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.origin = self.base / 'origin.git'
        subprocess.run(['git', 'init', '-q', '--bare', str(self.origin)], check=True)
        self.arbeit = self.base / 'arbeit'
        subprocess.run(['git', 'clone', '-q', str(self.origin), str(self.arbeit)], check=True,
                       capture_output=True)
        for key, wert in (('user.email', 'test@example.org'), ('user.name', 'Test')):
            git(self.arbeit, 'config', key, wert)
        (self.arbeit / 'a.txt').write_text('a\n', encoding='utf-8')
        git(self.arbeit, 'add', '.')
        git(self.arbeit, 'commit', '-qm', 'erster')
        git(self.arbeit, 'branch', '-M', 'main')
        git(self.arbeit, 'push', '-q', '-u', 'origin', 'main')
        self.zweit = self.base / 'zweit'
        subprocess.run(['git', 'clone', '-q', '-b', 'main', str(self.origin), str(self.zweit)], check=True,
                       capture_output=True)
        for key, wert in (('user.email', 'test@example.org'), ('user.name', 'Test')):
            git(self.zweit, 'config', key, wert)

    def tearDown(self):
        self.tmp.cleanup()

    def weiter(self, name='b.txt'):
        (self.arbeit / name).write_text('neu\n', encoding='utf-8')
        git(self.arbeit, 'add', '.')
        git(self.arbeit, 'commit', '-qm', 'weiter')
        git(self.arbeit, 'push', '-q', 'origin', 'main')

    def test_aktuell(self):
        e = ordner_abgleich.stand(self.zweit)
        self.assertEqual(e['zustand'], 'aktuell')
        self.assertEqual(len(e['sha']), 7)
        self.assertEqual(ordner_abgleich.text(e), 'Stand aktuell (%s).' % e['sha'])

    def test_nur_vorspulen(self):
        self.weiter()
        e = ordner_abgleich.stand(self.zweit)
        self.assertEqual(e['zustand'], 'aktualisiert')
        self.assertEqual((self.zweit / 'b.txt').read_text(encoding='utf-8'), 'neu\n', 'der Ordner ist nachgezogen')
        self.assertEqual(ordner_abgleich.stand(self.zweit)['zustand'], 'aktuell', 'beim zweiten Lauf nichts zu tun')

    def test_nur_pruefen_aendert_nichts(self):
        self.weiter()
        e = ordner_abgleich.stand(self.zweit, merge=False)
        self.assertEqual(e['zustand'], 'veraltet')
        self.assertFalse((self.zweit / 'b.txt').exists(), 'ohne Vorspulen bleibt der Ordner stehen')
        self.assertIn('älter als der entfernte Branch', ordner_abgleich.text(e))

    def test_nicht_gespeichert(self):
        self.weiter()
        (self.zweit / 'a.txt').write_text('dreck\n', encoding='utf-8')
        e = ordner_abgleich.stand(self.zweit)
        self.assertEqual(e['zustand'], 'schmutzig')
        self.assertEqual((self.zweit / 'a.txt').read_text(encoding='utf-8'), 'dreck\n', 'nichts überschrieben')
        self.assertIn('nicht gespeicherte Änderungen', ordner_abgleich.text(e))
        self.assertIn('Nichts wurde überschrieben', ordner_abgleich.text(e))

    def test_auseinandergelaufen(self):
        self.weiter('fern.txt')
        (self.zweit / 'lokal.txt').write_text('lokal\n', encoding='utf-8')
        git(self.zweit, 'add', '.')
        git(self.zweit, 'commit', '-qm', 'lokal')
        vorher = git(self.zweit, 'rev-parse', 'HEAD')
        e = ordner_abgleich.stand(self.zweit)
        self.assertEqual(e['zustand'], 'divergiert')
        self.assertEqual(git(self.zweit, 'rev-parse', 'HEAD'), vorher, 'nichts zusammengeführt')
        self.assertIn('auseinandergelaufen', ordner_abgleich.text(e))

    def test_voraus(self):
        (self.zweit / 'lokal.txt').write_text('lokal\n', encoding='utf-8')
        git(self.zweit, 'add', '.')
        git(self.zweit, 'commit', '-qm', 'lokal')
        e = ordner_abgleich.stand(self.zweit)
        self.assertEqual(e['zustand'], 'voraus')
        self.assertEqual(e['anzahl'], 1)
        self.assertIn('1 eigene Commits', ordner_abgleich.text(e))

    def test_branch_waehlen(self):
        git(self.arbeit, 'checkout', '-q', '-b', 'buch/x')
        self.weiter('buch.txt')
        git(self.arbeit, 'push', '-q', '-u', 'origin', 'buch/x')
        e = ordner_abgleich.stand(self.zweit, branch='buch/x')
        self.assertEqual(e['zustand'], 'aktuell', 'der neue Branch wird auf seinen Stand gebracht')
        self.assertEqual((self.zweit / 'buch.txt').read_text(encoding='utf-8'), 'neu\n')
        self.assertEqual(git(self.zweit, 'rev-parse', '--abbrev-ref', 'HEAD'), 'buch/x')

    def test_ohne_upstream_aber_mit_origin(self):
        git(self.zweit, 'branch', '--unset-upstream')
        self.weiter()
        e = ordner_abgleich.stand(self.zweit)
        self.assertEqual(e['zustand'], 'aktualisiert', 'origin/main gilt als Fernspur, wenn der Upstream fehlt')
        self.assertEqual((self.zweit / 'b.txt').read_text(encoding='utf-8'), 'neu\n')

    def test_ohne_jede_fernspur(self):
        git(self.zweit, 'checkout', '-q', '-b', 'nur-lokal')
        e = ordner_abgleich.stand(self.zweit)
        self.assertEqual(e['zustand'], 'fehler')
        self.assertIn('Keine Fernspur', e['meldung'])
        self.assertEqual(git(self.zweit, 'rev-parse', '--short', 'HEAD'), e['sha'], 'der Ordner bleibt, wie er ist')

    def test_unbekannter_branch(self):
        e = ordner_abgleich.stand(self.zweit, branch='buch/gibtsnicht')
        self.assertEqual(e['zustand'], 'keine_spur')
        self.assertIn('nicht vor', ordner_abgleich.text(e))

    def test_boeser_branch_name(self):
        e = ordner_abgleich.stand(self.zweit, branch='main; rm -rf /')
        self.assertEqual(e['zustand'], 'fehler')
        self.assertIn('unerwartete Zeichen', e['meldung'])

    def test_kein_repository(self):
        e = ordner_abgleich.stand(self.base)
        self.assertEqual(e['zustand'], 'kein_repo')
        self.assertIn('kein Git-Repository', ordner_abgleich.text(e))

    def test_kommandozeile_json(self):
        self.weiter()
        r = subprocess.run([sys.executable, str(Path(ordner_abgleich.__file__)), str(self.zweit), '--json'],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, 'ein Hook sperrt die Sitzung nicht')
        self.assertIn('"zustand": "aktualisiert"', r.stdout)
        r = subprocess.run([sys.executable, str(Path(ordner_abgleich.__file__)), str(self.zweit)],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0)
        self.assertTrue(r.stdout.startswith('Stand im Arbeitsordner: '), r.stdout)


if __name__ == '__main__':
    unittest.main()
