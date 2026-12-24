"""Q562 / #1579: Dynamische Sammelbände im Kern (Einschalten, Auflösung latest/edition, Prüfung, Regal)."""
import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import build_collection  # noqa: E402

CHAPTERS_A = [
    {'id': 'ch-01-ueberblick', 'title': 'Revier im Überblick', 'sections': [
        {'id': 'sec-01-01-gebrauch', 'title': 'Gebrauch des Buchs', 'path': 'chapters/ch-01/sections/01.md'},
        {'id': 'sec-01-02-bora', 'title': 'Bora', 'path': 'chapters/ch-01/sections/02.md'},
    ]},
]
CHAPTERS_B = [
    {'id': 'ch-05-venedig', 'title': 'Golf von Venedig', 'sections': [
        {'id': 'sec-05-01-lagune', 'title': 'Lagune', 'path': 'chapters/ch-05/sections/01.md'},
    ]},
]
BAND = {
    'title': 'Nordadria', 'subtitle': 'Golf von Venedig bis Kvarner', 'source': 'latest',
    'parts': [
        {'book': 'buch/b', 'chapter': 'ch-05-venedig'},
        {'book': 'buch/a', 'chapter': 'ch-01-ueberblick', 'sections': ['sec-01-02-bora'],
         'title': 'Von Ancona bis Ravenna'},
    ],
}


def git(cwd, *args):
    return subprocess.run(['git', '-C', str(cwd), *args], capture_output=True, text=True, check=True)


class Library:
    """Testbibliothek: Standard-Branch als Bibliothek, Bücher als Branches buch/*."""

    def __init__(self, base, plugin=True):
        self.root = Path(base) / 'bibliothek'
        self.root.mkdir()
        git(self.root, 'init', '-q')
        git(self.root, 'symbolic-ref', 'HEAD', 'refs/heads/main')
        (self.root / 'ghostwriter-manifest.yml').write_text(
            yaml.safe_dump({'name': 'Test', 'version': '1.9.31'}), encoding='utf-8')
        if plugin:
            (self.root / 'assistant.yml').write_text(
                yaml.safe_dump({'format': 1, 'plugins': {'sammelband': {'enabled': True}}}), encoding='utf-8')
            self.install_plugin()
        (self.root / 'plugins' / 'sammelband').mkdir(parents=True)
        self.commit('Bibliothek angelegt')

    def install_plugin(self):
        folder = self.root / '.ghostwriter' / 'plugins' / 'sammelband'
        folder.mkdir(parents=True)
        (folder / 'plugin.yml').write_text(yaml.safe_dump({
            'name': 'sammelband', 'title': {'de': 'Sammelband', 'en': 'Collection'},
            'version': '0.1.1', 'ghostwriter': '>=1.9.29', 'level': 'library',
            'kinds': ['instructions', 'data', 'checks'], 'data_levels': ['library'],
        }, allow_unicode=True), encoding='utf-8')
        for name in ('ANLEITUNG.md', 'README.md', 'README.en.md'):
            (folder / name).write_text('# x\n', encoding='utf-8')

    def commit(self, message='stand', cwd=None):
        git(cwd or self.root, 'add', '-A')
        git(cwd or self.root, '-c', 'user.name=Test', '-c', 'user.email=test@example.org',
            'commit', '-qm', message)

    def write_band(self, slug, data):
        path = self.root / 'plugins' / 'sammelband' / f'{slug}.yml'
        path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
        return path

    def add_book(self, branch, title, short, chapters):
        work = self.root.parent / ('work-' + branch.replace('/', '-'))
        git(self.root, 'worktree', 'add', '-q', '-b', branch, str(work), 'main')
        (work / 'ghostwriter.yml').write_text(yaml.safe_dump(
            {'project': {'title': title, 'title_short': short}, 'structure': {'chapters': chapters}},
            allow_unicode=True, sort_keys=False), encoding='utf-8')
        ledger = {'entries': []}
        for chapter in chapters:
            for section in chapter.get('sections') or []:
                path = work / section['path']
                path.parent.mkdir(parents=True, exist_ok=True)
                text = f"{section['title']} im Quellbuch."
                path.write_text(f"---\nstatus: approved\napprovals:\n  section: true\n---\n\n## Manuskript\n\n{text}\n",
                                encoding='utf-8')
                ledger['entries'].append({'kind': 'section', 'id': section['id'], 'action': 'granted',
                                          'at': '2026-01-01T00:00:00Z', 'by': 'test', 'commit': '1234567',
                                          'note': 'content_sha256=' + hashlib.sha256(text.encode('utf-8')).hexdigest()})
        (work / 'approvals.yml').write_text(yaml.safe_dump(ledger, allow_unicode=True, sort_keys=False),
                                            encoding='utf-8')
        self.commit(f'{branch} angelegt', cwd=work)
        git(self.root, 'worktree', 'remove', '--force', str(work))

    def edit_book(self, branch, rel, text):
        work = self.root.parent / ('work-' + branch.replace('/', '-'))
        git(self.root, 'worktree', 'add', '-q', str(work), branch)
        (work / rel).write_text(text, encoding='utf-8')
        self.commit('Korrektur im Quellbuch', cwd=work)
        git(self.root, 'worktree', 'remove', '--force', str(work))

    def edit_config(self, branch, change):
        work = self.root.parent / ('work-' + branch.replace('/', '-'))
        git(self.root, 'worktree', 'add', '-q', str(work), branch)
        cfg = yaml.safe_load((work / 'ghostwriter.yml').read_text(encoding='utf-8'))
        change(cfg)
        (work / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        self.commit('Quellbuch geändert', cwd=work)
        git(self.root, 'worktree', 'remove', '--force', str(work))

    def tag(self, name, branch):
        git(self.root, 'tag', name, branch)


class CollectionsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.lib = Library(self.tmp.name)
        self.lib.add_book('buch/a', 'Ostadria', 'Ostadria', CHAPTERS_A)
        self.lib.add_book('buch/b', 'Italiens Ostküste', 'Italiens Ostkueste', CHAPTERS_B)
        self.lib.write_band('nordadria', BAND)
        self.lib.commit('Sammelband')

    def band(self, slug='nordadria'):
        return build_collection.load_band(self.lib.root, slug)

    def test_eingeschaltet_nur_mit_profil_und_plugin(self):
        self.assertTrue(build_collection.enabled(self.lib.root))
        (Path(self.tmp.name) / 'zweit').mkdir()
        other = Library(Path(self.tmp.name) / 'zweit', plugin=False)
        self.assertFalse(build_collection.enabled(other.root))

    def test_reihenfolge_titel_und_abschnitte(self):
        parts, errors = build_collection.plan(self.lib.root, self.band())
        self.assertEqual(errors, [])
        self.assertEqual([p['book'] for p in parts], ['buch/b', 'buch/a'])
        self.assertEqual(parts[1]['title'], 'Von Ancona bis Ravenna')
        self.assertEqual([s['title'] for s in parts[1]['sections']], ['Bora'])
        self.assertEqual(parts[0]['sections'][0]['path'], 'chapters/ch-05/sections/01.md')

    def test_latest_sieht_korrektur_im_quellbuch(self):
        parts, _ = build_collection.plan(self.lib.root, self.band())
        self.assertEqual(parts[1]['chapter']['title'], 'Revier im Überblick')

        def rename(cfg):
            cfg['structure']['chapters'][0]['title'] = 'Revier, überarbeitet'
        self.lib.edit_config('buch/a', rename)
        parts, errors = build_collection.plan(self.lib.root, self.band())
        self.assertEqual(errors, [])
        self.assertEqual(parts[1]['chapter']['title'], 'Revier, überarbeitet',
                         'source: latest liest den aktuellen Quellstand')

    def test_edition_liest_die_letzte_auflage_des_quellbuchs(self):
        self.lib.tag('ostadria-auflage-1', 'buch/a')
        self.lib.tag('italiens-ostkueste-auflage-1', 'buch/b')

        def rename(cfg):
            cfg['structure']['chapters'][0]['title'] = 'Neuer Stand'
        self.lib.edit_config('buch/a', rename)
        band = dict(self.band(), source='edition')
        parts, errors = build_collection.plan(self.lib.root, band)
        self.assertEqual(errors, [])
        self.assertEqual(parts[1]['stand'], 'ostadria-auflage-1')
        self.assertEqual(parts[1]['chapter']['title'], 'Revier im Überblick',
                         'source: edition liest die Auflage, nicht den neuen Branch-Stand')

    def test_edition_ohne_auflage_meldet(self):
        band = dict(self.band(), source='edition')
        parts, errors = build_collection.plan(self.lib.root, band)
        self.assertEqual(parts, [])
        self.assertTrue(any('noch keine Auflage' in e for e in errors), errors)

    def test_check_meldet_kaputte_verweise(self):
        self.lib.write_band('kaputt', {
            'title': 'Kaputt', 'source': 'irgendwann',
            'parts': [
                {'book': 'buch/gibt-es-nicht', 'chapter': 'ch-01'},
                {'book': 'buch/a', 'chapter': 'ch-99-fehlend'},
                {'book': 'buch/a', 'chapter': 'ch-01-ueberblick', 'sections': ['sec-03-gibt-es-nicht']},
                {'book': 'buch/a', 'chapter': 'ch-01-ueberblick', 'sections': ['sec-01-02-bora', 'sec-01-02-bora']},
            ],
        })
        errors, _ = build_collection.problems(self.lib.root)
        joined = '\n'.join(errors)
        self.assertIn('Buch „buch/gibt-es-nicht“ nicht gefunden', joined)
        self.assertIn('Kapitel „ch-99-fehlend“ fehlt', joined)
        self.assertIn('Abschnitt „sec-03-gibt-es-nicht“ fehlt', joined)
        self.assertIn('doppelt eingetragen', joined)
        self.assertIn('source „irgendwann“ ist unbekannt', joined)

    def test_check_ohne_eingeschaltetes_plugin_meldet_nichts(self):
        (self.lib.root / 'assistant.yml').unlink()
        self.lib.commit('Plugin aus')
        self.assertEqual(build_collection.problems(self.lib.root), ([], []))

    def test_regal_nennt_sammelband_und_auflagen(self):
        self.lib.tag('nordadria-auflage-1', 'main')
        rows = build_collection.shelf_entries(self.lib.root)
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row['slug'], 'nordadria')
        self.assertEqual(row['parts'], 2)
        self.assertEqual(row['books'], ['buch/a', 'buch/b'])
        self.assertEqual([e['number'] for e in row['editions']], [1])

    def test_build_schreibt_auflage_und_edition_yml(self):
        """Bau ohne Satzwerkzeuge: render wird ersetzt, alles davor und danach ist echt."""
        import build_edition
        seen = {}

        def fake_render(base, config, ts, meta, common_meta, imprint, body, body_pdf, dedication, out, tag, formats,
                        proof=False, *a, **kw):
            seen.update({'body': body, 'imprint': imprint, 'tag': tag, 'out': Path(out), 'formats': formats,
                         'chapter_headers': kw.get('chapter_headers')})
            files = []
            for name in ('buch.pdf', 'buch.epub'):
                (Path(out) / name).write_text('x', encoding='utf-8')
                files.append(Path(out) / name)
            return files

        original = build_edition.render
        build_edition.render = fake_render
        try:
            code = build_collection.main(['build', 'nordadria', '--edition', '1', '--library', str(self.lib.root),
                                          '--out', str(Path(self.tmp.name) / 'out'), '--date', '2026-12-24',
                                          '--formats', 'pdf,epub', '--commit', 'abc'])
        finally:
            build_edition.render = original
        self.assertEqual(code, 0)
        self.assertIn('# Golf von Venedig', seen['body'], 'Reihenfolge des Sammelbands gilt')
        self.assertLess(seen['body'].index('Lagune'), seen['body'].index('Bora'))
        self.assertIn('Quellen: ', seen['imprint'])
        self.assertIn('Italiens Ostküste (buch/b)', seen['imprint'])
        self.assertIn('Nordadria – Golf von Venedig bis Kvarner', seen['imprint'])
        self.assertEqual(seen['tag'], 'nordadria-auflage-1')
        self.assertEqual(seen['formats'], 'pdf,epub')
        record = yaml.safe_load((Path(self.tmp.name) / 'out' / 'edition.yml').read_text(encoding='utf-8'))
        self.assertEqual(record['edition'], 1)
        self.assertEqual(record['source'], 'latest')
        self.assertEqual([p['book'] for p in record['parts']], ['buch/b', 'buch/a'])
        self.assertEqual(record['files'], ['buch.pdf', 'buch.epub'])

    def test_build_check_loest_auf_ohne_zu_bauen(self):
        code = build_collection.main(['build', 'nordadria', '--edition', '1', '--library', str(self.lib.root), '--check'])
        self.assertEqual(code, 0)

    def test_build_ohne_plugin_ist_gesperrt(self):
        (self.lib.root / 'assistant.yml').write_text('format: 1\n', encoding='utf-8')
        self.lib.commit('Plugin aus')
        code = build_collection.main(['build', 'nordadria', '--edition', '1', '--library', str(self.lib.root), '--check'])
        self.assertEqual(code, 1)

    def test_build_edition_ohne_angabe_ist_fehler(self):
        result = subprocess.run([sys.executable, str(ROOT / 'scripts' / 'build_edition.py'), str(self.lib.root),
                                 '--collection', 'nordadria'], capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('--collection braucht --edition', result.stderr)

    def test_list_json(self):
        result = subprocess.run([sys.executable, str(ROOT / 'scripts' / 'build_collection.py'), 'list',
                                 '--library', str(self.lib.root), '--json'], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        payload = json.loads(result.stdout)
        self.assertTrue(payload['enabled'])
        self.assertEqual([c['slug'] for c in payload['collections']], ['nordadria'])


if __name__ == '__main__':
    unittest.main()
