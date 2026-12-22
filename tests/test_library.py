"""Bibliothek (#36): Erkennungsregel, Namen, Eindeutigkeit der Kurztitel, Git-Auflistung."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import library  # noqa: E402
from tests.widget_helpers import widget_data  # noqa: E402

MANIFEST = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))
# Leere Starter-Konfiguration für Testrepositorys. Nicht ROOT/ghostwriter.yml: In einem
# Buch-Repository steht dort das Buch, nicht der Starter.
STARTER_FILE = ROOT / 'templates/ghostwriter-starter.yml'
_ROOT_CFG = yaml.safe_load((ROOT / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
# Buch-Repository (Fork oder Template mit eigenem Buch): Prüfungen, die nur für das
# Programm-Repository gelten, werden dort übersprungen.
IN_BOOK_REPO = bool((_ROOT_CFG.get('structure') or {}).get('chapters')
                    or (_ROOT_CFG.get('project') or {}).get('title'))
STARTER = {'project': {'title': '', 'title_short': ''}, 'structure': {'chapters': []}}


def book(short, chapters=True):
    return {'project': {'title': short + ' – das Buch', 'title_short': short},
            'structure': {'chapters': [{'id': 'ch-01'}] if chapters else []}}


class RuleTest(unittest.TestCase):
    def test_rule(self):
        cases = {
            ('buch/adhs', 'starter'): True,           # neu angelegt, Wizard läuft
            ('buch/adhs', 'book'): True,
            ('buch/ohne-datei', None): False,         # keine ghostwriter.yml
            ('test/test-book', 'book'): True,         # Altbestand mit Kapiteln
            ('feature/x', 'starter'): False,          # anderer Branch ohne Kapitel
            ('main', 'book'): False,                  # skip_branches (Hauptrepository)
            ('ghostwriter/buch/adhs', 'book'): False, # Arbeits-Branch
            ('v0.5', 'book'): False,
        }
        cfgs = {'starter': STARTER, 'book': book('ADHS'), None: None}
        for (name, kind), want in cases.items():
            with self.subTest(name=name, kind=kind):
                self.assertEqual(library.is_book(name, cfgs[kind], MANIFEST), want)

    def test_single_book_default_branch(self):
        # Im eigenen Buch-Repository (Fork) ist der Standard-Branch selbst ein Buch, wenn er nicht in skip steht
        m = dict(MANIFEST, update={'skip_branches': ['ghostwriter/*']})
        self.assertTrue(library.is_book('main', book('X'), m))
        self.assertFalse(library.is_book('main', STARTER, m))   # Bibliotheksmodus: main nur Programm

    def test_names(self):
        self.assertEqual(library.slug('Über Mut & Größe'), 'ueber-mut-groesse')
        self.assertEqual(library.book_branch('ADHS im Alltag', MANIFEST), 'buch/adhs-im-alltag')
        self.assertEqual(library.work_branch('buch/adhs', MANIFEST), 'ghostwriter/buch/adhs')

    def test_name_check_and_duplicates(self):
        found = library.books({'buch/adhs': book('ADHS'), 'test/test-book': book('Mut'), 'main': book('Z')}, MANIFEST)
        self.assertEqual([b['branch'] for b in found], ['buch/adhs', 'test/test-book'])
        self.assertEqual(library.name_check('Neu', found, MANIFEST)['taken'], [])
        self.assertTrue(library.name_check('ADHS', found, MANIFEST)['taken'])          # Branch vergeben
        self.assertTrue(library.name_check('mut', found, MANIFEST)['taken'])           # Tag-Slug vergeben
        self.assertTrue(library.name_check('!!!', found, MANIFEST)['taken'])
        self.assertEqual(library.duplicates(found), {})
        found.append(library.describe('buch/mut', book('MUT'), MANIFEST))
        self.assertEqual(library.duplicates(found), {'mut': ['test/test-book', 'buch/mut']})

    def test_status(self):
        self.assertEqual(library.describe('buch/a', STARTER, MANIFEST)['status'], 'setup')
        self.assertEqual(library.describe('buch/a', book('A'), MANIFEST)['status'], 'ready')


class GitTest(unittest.TestCase):
    def test_list_and_check_in_repo(self):
        with tempfile.TemporaryDirectory() as d:
            def g(*a):
                subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True, capture_output=True)

            def commit(branch, cfg):
                g('checkout', '-q', '-B', branch, 'main') if branch != 'main' else None
                Path(d, 'ghostwriter.yml').write_text(yaml.safe_dump(cfg), encoding='utf-8')
                g('add', '.')
                g('commit', '-q', '--allow-empty', '-m', branch)
            g('init', '-q', '-b', 'main')
            commit('main', STARTER)
            commit('buch/adhs', book('ADHS'))
            commit('buch/neu', STARTER)
            commit('buch/zweit', book('adhs'))
            run = lambda *a: subprocess.run([sys.executable, str(ROOT / 'scripts/library.py'), *a,
                                             '--namespace', 'refs/heads', '--repo', d], capture_output=True, text=True)
            r = run('list', '--json')
            self.assertEqual([b['branch'] for b in json.loads(r.stdout)], ['buch/adhs', 'buch/neu', 'buch/zweit'])
            c = run('check')
            self.assertEqual(c.returncode, 1)
            self.assertIn('adhs', c.stdout)
            self.assertEqual(run('name', 'Ganz neu').returncode, 0)
            self.assertEqual(run('name', 'ADHS').returncode, 1)


if __name__ == '__main__':
    unittest.main()


class ShelfTest(unittest.TestCase):
    """Bücherregal (#37): library.json aus den Branches, Ansicht und Link in der Projektübersicht."""

    @classmethod
    def setUpClass(cls):
        import shutil
        cls.tmp = tempfile.TemporaryDirectory()
        d = cls.d = cls.tmp.name

        def g(*a):
            subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True, capture_output=True)
        g('init', '-q', '-b', 'main')
        Path(d, 'ghostwriter.yml').write_text(STARTER_FILE.read_text(encoding='utf-8'), encoding='utf-8')
        g('add', '.')
        g('commit', '-qm', 'Starter')
        g('checkout', '-q', '-b', 'buch/adhs')
        shutil.copytree(ROOT / 'tests/fixtures/adhs', d, dirs_exist_ok=True)
        g('add', '.')
        g('commit', '-qm', 'Buch')
        # Auflagen (#235): Tags 1, 2 und 10 (numerisch sortieren), Auflage 3 nur als Branch
        for n in (2, 10, 1):
            g('tag', f'adhs-im-erwachsenenleben-auflage-{n}')
        g('branch', 'buch/adhs-auflage-3')
        g('branch', 'buch/adhs-auflage-2')
        g('checkout', '-q', '-b', 'ghostwriter/buch/adhs')
        g('commit', '-q', '--allow-empty', '-m', 'Index neu gebaut', '-m', 'GhostWriter-Aktion: index.build')
        g('commit', '-q', '--allow-empty', '-m', 'Programm aktualisiert', '-m', 'GhostWriter-Aktion: update')
        g('commit', '-q', '--allow-empty', '-m', 'offene Änderung')
        g('checkout', '-q', '-b', 'buch/garten', 'main')
        g('checkout', '-q', '-b', 'ghostwriter/buch/garten')
        g('commit', '-q', '--allow-empty', '-m', 'Index neu gebaut', '-m', 'GhostWriter-Aktion: index.build')
        g('checkout', '-q', 'main')
        cls.data = library.build_library('refs/heads', d, MANIFEST)
        cls.lib = Path(d, 'library.json')
        cls.lib.write_text(json.dumps(cls.data, ensure_ascii=False), encoding='utf-8')

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def view(self, *a):
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), *a], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    def test_build(self):
        books = {b['branch']: b for b in self.data['books']}
        self.assertEqual(sorted(books), ['buch/adhs', 'buch/garten'])
        a, g = books['buch/adhs'], books['buch/garten']
        self.assertEqual(a['status'], 'ready')
        self.assertGreater(a['sections_total'], 0)
        self.assertEqual(a['pending'], 1, 'automatische Index-/Update-Commits zählen nicht als offene Änderungen')
        self.assertEqual(g['pending'], 0, 'ein Arbeits-Branch mit nur automatischen Commits ist nicht offen')
        self.assertEqual(g['status'], 'setup')
        self.assertEqual(g['sections_total'], 0)
        self.assertIn('progress', a)
        self.assertGreaterEqual(a['progress']['words'], 0)
        self.assertNotIn('manuscript', json.dumps(self.data))
        out = subprocess.run(['git', 'worktree', 'list'], cwd=self.d, capture_output=True, text=True).stdout
        self.assertEqual(len(out.strip().splitlines()), 1, 'temporäre Worktrees bleiben übrig')

    def test_editions_grouped_under_book(self):
        books = {b['branch']: b for b in self.data['books']}
        self.assertNotIn('buch/adhs-auflage-3', books, 'Auflagen-Branch ist kein eigenes Buch')
        eds = books['buch/adhs']['editions']
        self.assertEqual([e['number'] for e in eds], [1, 2, 3, 10])
        self.assertEqual(eds[1]['tag'], 'adhs-im-erwachsenenleben-auflage-2')
        self.assertEqual(eds[1]['branch'], 'buch/adhs-auflage-2', 'Tag und Branch derselben Auflage sind ein Eintrag')
        self.assertEqual((eds[2]['tag'], eds[2]['branch']), ('', 'buch/adhs-auflage-3'))
        self.assertTrue(eds[2]['date'])
        self.assertEqual(books['buch/adhs']['last_edition']['number'], 10)
        self.assertEqual(books['buch/garten']['editions'], [], 'Bücher ohne Auflage bleiben direkt offen')
        self.assertEqual(library.duplicates(library.books(library.branch_configs('refs/heads', self.d), MANIFEST, 'main')), {},
                         'Auflagen-Branches tragen den Kurztitel ihres Buchs, ohne als doppelt zu gelten')

    def test_edition_branches_use_branch_identity(self):
        found = [{'branch': b, 'slug': 's'} for b in
                 ('buch/a', 'buch/a-auflage-2', 'buch/ab-auflage-1', 'buch/a-freigabe', 'buch/a-auflage-x', 'buch/b-auflage-1')]
        self.assertEqual(library.edition_branches(found), {'buch/a-auflage-2': ('buch/a', 2)})

    def test_shelf_editions_text_and_widget(self):
        text = self.view(self.d, 'library', '--library', str(self.lib), '--text')
        rows = [line for line in text.splitlines() if '↳' in line]
        self.assertEqual([r.split('|')[1].strip() for r in rows], ['1.1', '1.2', '1.3', '1.10'])
        self.assertIn('Branch `buch/adhs-auflage-3`', rows[2])
        self.assertIn('`adhs-im-erwachsenenleben-auflage-10`', rows[3])
        self.assertIn('`1.1–1.10` Auflage öffnen', text)
        self.assertNotIn('adhs-auflage-3**', text)
        widget = self.view(self.d, 'library', '--library', str(self.lib))
        data = widget_data(widget)
        self.assertIn('1.3', [e['E_KEY'] for e in data['EDITIONS']])
        self.assertEqual(data['BOOKS'][0]['BOOK_EDITION_COUNT'], 4)
        en = self.view(self.d, 'library', '--library', str(self.lib), '--text', '--language', 'en')
        self.assertIn('↳ Edition 3 · ', en)
        self.assertIn('Open edition', en)

    def test_shelf_views(self):
        text = self.view(self.d, 'library', '--library', str(self.lib), '--text')
        self.assertIn('2 Bücher', text)
        self.assertIn('🚧 im Aufbau', text)
        self.assertIn('`1–2` Buch öffnen', text)
        widget = self.view(self.d, 'library', '--library', str(self.lib))
        self.assertIn('GW.render("buecherregal"', widget)
        self.assertEqual(widget_data(widget)['BOOKS'][0]['BOOK_PENDING_TEXT'], '1 Änderung offen')

    def test_series_and_shelf_rows_are_unique_for_repeated_branches(self):
        data = dict(self.data)
        first, second = (dict(b) for b in self.data['books'][:2])
        solo = dict(first, branch='buch/solo', title='Einzelbuch')
        data['books'] = [first, second, solo, dict(first)]
        data['series'] = [
            {'id': 'serie-1', 'title': 'Serie 1', 'volumes': [first['branch'], second['branch']]},
            {'id': 'serie-2', 'title': 'Serie 2', 'volumes': [second['branch']]},
        ]
        path = Path(self.d, 'library-duplicates.json')
        path.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
        widget = self.view(self.d, 'library', '--library', str(path))
        result = widget_data(widget)
        rows = result['BOOKS']
        branches = [row['BOOK_BRANCH'] for row in rows]
        self.assertEqual(branches, [first['branch'], second['branch'], 'buch/solo'])
        self.assertEqual([row['BOOK_SERIES'] for row in rows], ['serie-1', 'serie-1', ''])
        self.assertEqual(result['BOOK_COUNT_TEXT'], '3 Bücher · 2 Serien')

    def test_project_link_from_two_books(self):
        fx = str(ROOT / 'tests/fixtures/adhs')
        self.assertIn('"LIBRARY_COUNT":2', self.view(fx, 'project', '--library', str(self.lib)))
        self.assertIn('`L` Bücherregal', self.view(fx, 'project', '--library', str(self.lib), '--text'))
        self.assertNotIn('LIBRARY_COUNT', self.view(fx, 'project'))


class SessionShelfTest(unittest.TestCase):
    """Offene Sitzungssicherungen im Bücherregal (#237): Metadaten, Status, Reihenfolge, Anzeige."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        d = self.d = self.tmp.name
        self.g('init', '-q', '-b', 'main')
        Path(d, 'ghostwriter.yml').write_text(STARTER_FILE.read_text(encoding='utf-8'), encoding='utf-8')
        self.g('add', '.')
        self.g('commit', '-qm', 'Starter')
        self.g('checkout', '-q', '-b', 'buch/garten')
        self.g('commit', '-q', '--allow-empty', '-m', 'Buch')
        for name, last in [('s-old', None),
                           ('s-a', {'at': '2026-11-10T16:51:47Z', 'origin': {'client': 'ChatGPT', 'os': 'iOS'}}),
                           ('s-b', {'at': '2026-11-10T18:00:00Z', 'origin': {'device': 'Laptop', 'client': 'Claude Desktop', 'client_version': '1.2'}}),
                           ('s-merged', {'at': '2026-11-10T20:00:00Z', 'origin': {}}),
                           ('s-closed', {'at': '2026-11-10T21:00:00Z', 'origin': {}})]:
            self.session(name, last)
        self.g('checkout', '-q', 'buch/garten')
        self.g('merge', '-q', '--no-ff', '-m', 'Session übernommen', 'ghostwriter/chat/s-merged')
        self.g('checkout', '-q', 'main')
        self.pulls = [{'head': {'ref': 'ghostwriter/chat/s-a'}, 'state': 'open', 'merged_at': None, 'html_url': 'https://github.com/o/r/pull/5'},
                      {'head': {'ref': 'ghostwriter/chat/s-closed'}, 'state': 'closed', 'merged_at': None, 'html_url': 'pr/6'},
                      {'head': {'ref': 'buch/garten'}, 'state': 'open', 'merged_at': None, 'html_url': 'pr/7'}]

    def g(self, *a):
        return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=self.d, check=True,
                              capture_output=True, text=True).stdout

    def session(self, name, last):
        self.g('checkout', '-q', '-b', f'ghostwriter/chat/{name}', 'buch/garten')
        info = {'format_version': 1, 'session': name, 'base': 'buch/garten', 'source_commit': 'x',
                'context': {'project': f'Gespräch {name}', 'book_branch': 'buch/garten'}}
        if last is not None:
            info['last_saved'] = last
        folder = Path(self.d, 'conversations', name)
        folder.mkdir(parents=True)
        (folder / 'session.json').write_text(json.dumps(info), encoding='utf-8')
        (folder / 'geheim.txt').write_text('Gesprächsinhalt', encoding='utf-8')
        self.g('add', '.')
        self.g('commit', '-qm', f'Chat sichern ({name})')

    def test_status_order_and_metadata(self):
        found = library.session_backups('refs/heads', self.d, self.pulls)
        self.assertEqual([(x['session'], x['status']) for x in found],
                         [('s-b', 'pr_pending'), ('s-a', 'open'), ('s-old', 'pr_pending')])
        self.assertEqual(found[1]['pr'], 'https://github.com/o/r/pull/5')
        self.assertEqual(found[0]['origin'], {'device': 'Laptop', 'client': 'Claude Desktop', 'client_version': '1.2'})
        self.assertEqual((found[2]['saved_at'], found[2]['origin']), ('', {}), 'alte Sicherung ohne Herkunft bleibt sichtbar')
        self.assertNotIn('Gesprächsinhalt', json.dumps(found), 'nur Metadaten')
        unknown = library.session_backups('refs/heads', self.d)
        self.assertEqual({x['status'] for x in unknown} | {x['session'] for x in unknown},
                         {'unknown', 's-a', 's-b', 's-old', 's-closed'}, 'ohne PR-Daten: Status unbekannt, Übernahme per Git erkannt')

    def test_accepting_one_session_removes_only_that_entry(self):
        self.g('checkout', '-q', 'buch/garten')
        self.g('merge', '-q', '--no-ff', '-m', 'Session übernommen', 'ghostwriter/chat/s-a')
        self.g('checkout', '-q', 'main')
        found = library.session_backups('refs/heads', self.d, self.pulls)
        self.assertEqual([x['session'] for x in found], ['s-b', 's-old'])

    def test_book_counts_all_open_packages_of_its_branch(self):   # #985
        pulls = self.pulls + [{'number': n, 'state': 'open', 'merged_at': None, 'head': {'ref': h}, 'base': {'ref': 'buch/garten'}}
                              for n, h in ((11, 'claude/project-thread-a'), (12, 'claude/project-thread-b'), (13, 'ghostwriter/buch/garten'))]
        data = library.build_library('refs/heads', self.d, MANIFEST, pulls)
        book = next(b for b in data['books'] if b['branch'] == 'buch/garten')
        self.assertEqual(book['open_pulls'], {'total': 3, 'changes': 1, 'chat': 0, 'claude': 2, 'other': 0})
        self.assertNotIn('open_pulls', next(b for b in library.build_library('refs/heads', self.d, MANIFEST, self.pulls)['books']
                                            if b['branch'] == 'buch/garten'))

    def test_shelf_shows_sessions_under_title(self):
        data = library.build_library('refs/heads', self.d, MANIFEST, self.pulls)
        lib = Path(self.d, 'library.json')
        lib.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
        run = lambda *a: subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), self.d, 'library',
                                         '--library', str(lib), *a], capture_output=True, text=True, check=True).stdout
        text = run('--text', '--timezone', 'Europe/Vienna')
        lines = text.splitlines()
        self.assertEqual(lines[3], '**Offene Sitzungssicherungen** (3)', 'direkt unter dem Titel')
        self.assertIn('- **Gespräch s-b** → buch/garten · 10.11.2026, 19:00 · Rechner: Laptop · unbekannt · Claude Desktop 1.2 · gesichert, Änderungspaket ausstehend', lines)
        self.assertIn('10.11.2026, 17:51 · Rechner: unbekannt · iOS · ChatGPT · [Änderungspaket](https://github.com/o/r/pull/5)', lines[5])
        self.assertIn('Gespräch s-old** → buch/garten · unbekannt · Rechner: unbekannt · unbekannt · unbekannt', lines[6])
        widget = run()
        self.assertEqual(widget_data(widget)['SESSION_COUNT_NUMBER'], 3)
        self.assertIn('open', [s['SS_STATUS'] for s in widget_data(widget)['SESSIONS']])
        en = run('--text', '--language', 'en')
        self.assertIn('**Open session backups** (3)', en)
        self.assertIn('Status nicht verfügbar', subprocess.run(
            [sys.executable, str(ROOT / 'scripts/render_view.py'), self.d, 'library', '--library', str(lib), '--text',
             '--sessions', self.fresh()], capture_output=True, text=True, check=True).stdout)
        self.assertNotIn('Offene Sitzungssicherungen', run('--text', '--sessions', self.fresh([])))

    def fresh(self, value=None):
        path = Path(self.d, 'sessions.json')
        path.write_text(json.dumps(library.session_backups('refs/heads', self.d) if value is None else value), encoding='utf-8')
        return str(path)

    def test_sessions_command(self):
        pulls = Path(self.d, 'pulls.json')
        pulls.write_text(json.dumps(self.pulls), encoding='utf-8')
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/library.py'), 'sessions', '--namespace', 'refs/heads',
                            '--repo', self.d, '--pulls', str(pulls)], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual([x['session'] for x in json.loads(r.stdout)], ['s-b', 's-a', 's-old'])


class NewBookTest(unittest.TestCase):
    """Neues Buch (#38): Felder setzen ohne Formatverlust, Branch und ein Commit, Namensprüfung, Formular."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = self.d = self.tmp.name
        self.g = lambda *a: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True,
                                           capture_output=True, text=True).stdout
        self.g('init', '-q', '-b', 'main')
        Path(d, 'ghostwriter.yml').write_text(STARTER_FILE.read_text(encoding='utf-8'), encoding='utf-8')
        self.g('add', '.')
        self.g('commit', '-qm', 'Starter')

    def tearDown(self):
        self.tmp.cleanup()

    def test_set_fields_keeps_comments(self):
        text = STARTER_FILE.read_text(encoding='utf-8')
        new = library.set_project_fields(text, {'working_title': 'Mein "Garten"jahr', 'title_short': 'Garten', 'author': 'A'})
        cfg = yaml.safe_load(new)
        self.assertEqual(cfg['project']['working_title'], 'Mein "Garten"jahr')
        self.assertEqual(cfg['project']['title_short'], 'Garten')
        self.assertEqual(sum(l.count('#') for l in text.splitlines()), sum(l.count('#') for l in new.splitlines()))
        self.assertEqual(len(text.splitlines()), len(new.splitlines()))
        self.assertEqual({k: v for k, v in cfg.items() if k != 'project'}, {k: v for k, v in yaml.safe_load(text).items() if k != 'project'})

    def test_create_laesst_profil_auf_dem_standard_branch(self):   # #706
        Path(self.d, 'assistant.yml').write_text('repo: a/b\nskill: mein-skill\n', encoding='utf-8')
        self.g('add', '.'); self.g('commit', '-qm', 'Profil')
        library.create_book('Mein Gartenjahr', 'Gartenjahr', 'Max', self.d, 'refs/heads', MANIFEST, base='main')
        self.assertFalse(Path(self.d, 'assistant.yml').exists())
        self.assertIn('assistant.yml', self.g('ls-tree', '--name-only', 'main'))

    def test_set_structure_fields_keeps_comments_and_inserts(self):
        text = STARTER_FILE.read_text(encoding='utf-8')
        new = library.set_structure_fields(text, {'subsections': True})
        cfg = yaml.safe_load(new)
        self.assertIs(cfg['structure']['subsections'], True)
        self.assertEqual(sum(l.count('#') for l in text.splitlines()), sum(l.count('#') for l in new.splitlines()))
        self.assertEqual(len(new.splitlines()), len(text.splitlines()) + 1)

    def test_create_with_subsections(self):
        r = library.create_book('Revierführer', 'Revier', 'Max', self.d, 'refs/heads', MANIFEST, base='main', subsections=True)
        self.assertEqual(r['taken'], [])
        cfg = yaml.safe_load(Path(self.d, 'ghostwriter.yml').read_text(encoding='utf-8'))
        self.assertIs(cfg['structure']['subsections'], True)

    def test_create(self):
        r = library.create_book('Mein Gartenjahr', 'Gartenjahr', 'Max', self.d, 'refs/heads', MANIFEST, base='main')
        self.assertEqual(r['taken'], [])
        self.assertEqual(self.g('rev-parse', '--abbrev-ref', 'HEAD').strip(), 'buch/gartenjahr')
        self.assertEqual(self.g('rev-list', '--count', 'main..buch/gartenjahr').strip(), '1')
        msg = self.g('log', '-1', '--format=%B')
        self.assertIn('Neues Buch angelegt: Mein Gartenjahr', msg)
        self.assertIn('GhostWriter-Aktion: library.book.create', msg)
        cfg = yaml.safe_load(Path(self.d, 'ghostwriter.yml').read_text(encoding='utf-8'))
        self.assertEqual((cfg['project']['working_title'], cfg['project']['author']), ('Mein Gartenjahr', 'Max'))
        state = yaml.safe_load(Path(self.d, '.ghostwriter/update.yml').read_text(encoding='utf-8'))
        self.assertEqual(state['version'], str(MANIFEST['version']))
        # Erkennung: neues Buch im Aufbau
        found = library.books(library.branch_configs('refs/heads', self.d), MANIFEST)
        self.assertEqual([(b['branch'], b['status']) for b in found], [('buch/gartenjahr', 'setup')])
        # zweites Mal: vergeben, nichts angelegt
        self.g('checkout', '-q', 'main')
        r2 = library.create_book('Gartenjahr', '', '', self.d, 'refs/heads', MANIFEST, base='main')
        self.assertTrue(r2['taken'])
        self.assertEqual(self.g('rev-parse', '--abbrev-ref', 'HEAD').strip(), 'main')

    def test_create_uses_git_user_from_profile_or_config(self):
        """#442: im Chat/lokal gilt der Git-Benutzer aus assistant.yml bzw. git config, nur in Actions „GhostWriter“."""
        from unittest import mock
        author = lambda: self.g('log', '-1', '--format=%an <%ae>|%cn').strip()
        home = tempfile.mkdtemp()   # keine globale git config der Testmaschine
        env = {'GITHUB_ACTIONS': '', 'HOME': home, 'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': str(Path(home, 'x'))}
        with mock.patch.dict(os.environ, env):
            Path(self.d, 'assistant.yml').write_text('git:\n  name: Anna Autorin\n  email: anna@example.org\n', encoding='utf-8')
            library.create_book('Erstes Buch', 'eins', 'Anna', self.d, 'refs/heads', MANIFEST, base='main')
            self.assertEqual(author(), 'Anna Autorin <anna@example.org>|Anna Autorin')
            self.g('checkout', '-q', 'main')
            Path(self.d, 'assistant.yml').unlink()
            library.create_book('Zweites Buch', 'zwei', 'Anna', self.d, 'refs/heads', MANIFEST, base='main')
            self.assertEqual(author(), 'GhostWriter <ghostwriter@users.noreply.github.com>|GhostWriter')   # nichts gesetzt
            self.g('checkout', '-q', 'main')
            subprocess.run(['git', 'config', 'user.name', 'Lokal'], cwd=self.d, check=True)
            subprocess.run(['git', 'config', 'user.email', 'lokal@example.org'], cwd=self.d, check=True)
            library.create_book('Drittes Buch', 'drei', 'Anna', self.d, 'refs/heads', MANIFEST, base='main')
            self.assertEqual(author(), 'Lokal <lokal@example.org>|Lokal')
        self.g('checkout', '-q', 'main')
        with mock.patch.dict(os.environ, {'GITHUB_ACTIONS': 'true'}):
            library.create_book('Viertes Buch', 'vier', 'Anna', self.d, 'refs/heads', MANIFEST, base='main')
            self.assertTrue(author().startswith('GhostWriter <'))

    def test_new_requires_title(self):
        self.assertIn('Arbeitstitel fehlt', library.new_book('', 'X', '', [], MANIFEST)['taken'])

    def test_form(self):
        lib = Path(self.d, 'library.json')
        lib.write_text(json.dumps({'books': [{'branch': 'buch/adhs', 'slug': 'adhs', 'author': 'Alt', 'updated_at': '2026-01-01'},
                                             {'branch': 'buch/b', 'slug': 'b', 'author': 'Neu', 'updated_at': '2026-11-01'}]}),
                       encoding='utf-8')
        run = lambda *a: subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), self.d, 'book-create',
                                         '--library', str(lib), *a], capture_output=True, text=True).stdout
        w = run()
        self.assertIn('GW.render("buch-anlegen"', w)
        self.assertIn('"AUTHOR":"Neu"', w)
        self.assertIn({'TAKEN_SLUG': 'adhs', 'TAKEN_BRANCH': 'buch/adhs'}, [dict(r) for r in widget_data(w)['TAKEN']])
        t = run('--text', '--draft', json.dumps({'working_title': 'X', 'error': 'Name vergeben'}))
        self.assertIn('✗ Name vergeben', t)
        self.assertIn('`adhs` (buch/adhs)', t)
        Path(self.d, 'assistant.yml').write_text('format: 1\nrepo: a/b\nskill: anna-auf-b\nauthor: Anna Profil\n', encoding='utf-8')
        self.assertIn('"AUTHOR":"Anna Profil"', run())   # Assistenten-Profil (#136) geht vor dem letzten Buch


class DefaultBranchAndUpdateTest(unittest.TestCase):
    """#39: Standard-Branch mit Kapiteln ist ein Buch (Einzelbuch); Update im Fork: Standard-Branch zuerst, dann Bücher."""

    def test_default_branch_rule(self):
        self.assertTrue(library.is_book('main', book('X'), MANIFEST, default='main'))      # Einzelbuch, trotz skip
        self.assertFalse(library.is_book('main', STARTER, MANIFEST, default='main'))       # Bibliothek
        self.assertFalse(library.is_book('main', book('X'), MANIFEST))                     # Hauptrepository ohne Angabe

    def test_is_command(self):
        with tempfile.TemporaryDirectory() as d:
            Path(d, 'ghostwriter.yml').write_text(yaml.safe_dump(book('X')), encoding='utf-8')
            run = lambda b, env: subprocess.run([sys.executable, str(ROOT / 'scripts/library.py'), 'is', b, '--dir', d],
                                                capture_output=True, env=env).returncode
            import os
            env = dict(os.environ, GHOSTWRITER_DEFAULT_BRANCH='main')
            self.assertEqual(run('main', env), 0)
            self.assertEqual(run('buch/x', env), 0)
            self.assertEqual(run('ghostwriter/buch/x', env), 1)
            Path(d, 'ghostwriter.yml').write_text(yaml.safe_dump(STARTER), encoding='utf-8')
            self.assertEqual(run('main', env), 1)

    def test_update_branch_selection_in_fork(self):
        import os
        import update_from_upstream as up
        with tempfile.TemporaryDirectory() as d:
            g = lambda *a: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True,
                                          capture_output=True, text=True).stdout
            g('init', '-q', '-b', 'main')
            for name, cfg in [('main', STARTER), ('buch/a', book('A')), ('buch/neu', STARTER), ('ghostwriter/buch/a', book('A')),
                              ('feature/x', STARTER), ('alt', book('Alt'))]:
                Path(d, 'ghostwriter.yml').write_text(yaml.safe_dump(cfg), encoding='utf-8')
                g('add', '.')
                g('commit', '-q', '--allow-empty', '-m', name)
                g('update-ref', f'refs/remotes/origin/{name}', 'HEAD')
            old, env = os.getcwd(), dict(os.environ)
            try:
                os.chdir(d)
                os.environ['GITHUB_EVENT_PATH'] = str(Path(d, 'event.json'))
                Path(d, 'event.json').write_text(json.dumps({'repository': {'default_branch': 'main'}}), encoding='utf-8')
                self.assertEqual(up.branches(MANIFEST, False, 'main', None), ['main', 'alt', 'buch/a', 'buch/neu'])
                self.assertEqual(up.branches(MANIFEST, True, 'main', None), ['alt', 'buch/a', 'buch/neu'])
            finally:
                os.chdir(old)
                os.environ.clear()
                os.environ.update(env)


class DataPageTest(unittest.TestCase):
    """Seite „Daten“ (#71, Teil 1): library.json mit Programm- und Buchstand, Secrets nur als Namen, Ansicht mit und ohne GitHub-Daten."""

    @classmethod
    def setUpClass(cls):
        import os
        import shutil
        cls.tmp = tempfile.TemporaryDirectory()
        d = cls.d = cls.tmp.name
        g = lambda *a: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True, capture_output=True)
        g('init', '-q', '-b', 'main')
        Path(d, 'ghostwriter.yml').write_text(STARTER_FILE.read_text(encoding='utf-8'), encoding='utf-8')
        shutil.copytree(ROOT / 'templates/ui', Path(d, 'templates/ui'))
        g('add', '.')
        g('commit', '-qm', 'Starter')
        g('checkout', '-q', '-b', 'buch/adhs')
        shutil.copytree(ROOT / 'tests/fixtures/adhs', d, dirs_exist_ok=True)
        g('add', '.')
        g('commit', '-qm', 'Kapitel 1 überarbeitet')
        g('tag', 'adhs-im-erwachsenenleben-auflage-1')
        g('tag', 'adhs-im-erwachsenenleben-auflage-2')
        g('checkout', '-q', 'main')
        env = dict(os.environ, SECRETS_PRESENT=json.dumps({'GHOSTWRITER_UPDATE_TOKEN': True, 'OTHER': False}))
        cls.lib = Path(d, 'library.json')
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/library.py'), 'build', '--namespace', 'refs/heads',
                            '--repo', d, '--out', str(cls.lib)], capture_output=True, text=True, env=env)
        assert r.returncode == 0, r.stderr
        cls.data = json.loads(cls.lib.read_text(encoding='utf-8'))
        cls.gh = Path(d, 'github.json')
        cls.gh.write_text(json.dumps({
            'repo': {'private': True, 'size': 2048}, 'branches': ['main', 'buch/adhs', 'ghostwriter/buch/adhs'],
            'pulls': [{'number': 7, 'head': {'ref': 'ghostwriter/buch/adhs'}}],
            'rate_limit': {'resources': {'core': {'limit': 5000, 'remaining': 300}}},
            'runs': [{'name': 'Probedruck', 'head_branch': 'buch/adhs', 'conclusion': 'success', 'created_at': '2026-11-01T10:00:00Z', 'html_url': 'u1'},
                     {'name': 'Projektdateien prüfen', 'head_branch': 'buch/adhs', 'conclusion': 'failure', 'created_at': '2026-11-02T10:00:00Z', 'html_url': 'u2'}]}),
            encoding='utf-8')

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def view(self, *a):
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), self.d, 'data', '--library', str(self.lib), *a],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    def test_library_json(self):
        b = self.data['books'][0]
        self.assertEqual(b['last_commit'], 'Kapitel 1 überarbeitet')
        self.assertIn('repo', self.data)                     # #1072: Name für den Abgleich nach einer Umbenennung
        self.assertEqual(b['last_edition']['number'], 2)
        self.assertEqual(b['data_version'], 0)
        self.assertTrue(b['migration_pending'])
        self.assertNotIn('secret_names', b)
        self.assertEqual(self.data['program']['ui_commit'], yaml.safe_load((ROOT / 'templates/ui/ghostwriter-ui.yml').read_text())['commit'])
        self.assertEqual(self.data['secrets'], {'GHOSTWRITER_UPDATE_TOKEN': True})
        self.assertNotIn('***', self.lib.read_text(encoding='utf-8'))

    def test_secrets_kept_without_secrets_json(self):
        import os
        env = {k: v for k, v in os.environ.items() if k != 'SECRETS_PRESENT'}
        subprocess.run([sys.executable, str(ROOT / 'scripts/library.py'), 'build', '--namespace', 'refs/heads',
                        '--repo', self.d, '--out', str(self.lib)], capture_output=True, env=env, check=True)
        self.assertEqual(json.loads(self.lib.read_text(encoding='utf-8'))['secrets'], {'GHOSTWRITER_UPDATE_TOKEN': True})

    def test_view_with_github(self):
        t = self.view('--github', str(self.gh), '--text')
        self.assertIn('privat · 2,0 MB · 3 Branches', t)
        self.assertIn('Probedruck vom 01.11.2026, Download bis 15.11.2026', t)
        self.assertIn('❌ Prüfung beim letzten Push: fehlgeschlagen', t)
        self.assertIn('Migration steht aus', t)
        self.assertIn('`GHOSTWRITER_UPDATE_TOKEN` ✅ hinterlegt', t)
        self.assertIn('| GitHub-API | 🔴 6 % übrig (4700 von 5000 verbraucht) |', t)   # Nutzungsgrenzen (#62)
        self.assertIn('> ⏸ Update-Automatik pausiert: GitHub-API 6 % übrig', t)
        w = self.view('--github', str(self.gh))
        self.assertIn('"LIMITS":[{"L_LABEL":"GitHub-API","L_STATE":"pause"', w)
        self.assertIn('GW.render("daten"', w)
        self.assertIn('"GITHUB_KNOWN":"1"', w)

    def test_view_without_github(self):
        w = self.view()
        self.assertEqual(widget_data(w)['GITHUB_KNOWN'], '')
        self.assertNotIn('"LIMITS"', w)
        self.assertIn('Prüfung: unbekannt', self.view('--text'))

    def test_view_with_incomplete_github_data(self):
        partial = Path(self.d, 'github-partial.json')
        partial.write_text(json.dumps({'repo': {}}), encoding='utf-8')
        t = self.view('--github', str(partial), '--text')
        self.assertIn('Sichtbarkeit unbekannt · Größe ? · Branch-Anzahl unbekannt', t)
        self.assertNotIn('öffentlich', t)
        self.assertIn('Prüfung: unbekannt', t)
        self.assertIn('Probedruck: unbekannt', t)


class RepoNameTest(unittest.TestCase):
    """#134: Bücherregal, Serie und Daten zeigen das eigene Repository, nie das Hauptrepository als Vorgabe."""

    def setUp(self):
        import os
        import render_view
        self.rv = render_view
        self.env = dict(os.environ)
        os.environ.pop('GITHUB_REPOSITORY', None)
        self.tmp = tempfile.TemporaryDirectory()
        self.d = self.tmp.name
        subprocess.run(['git', 'init', '-q', self.d], check=True)

    def tearDown(self):
        import os
        os.environ.clear()
        os.environ.update(self.env)
        self.tmp.cleanup()

    def remote(self, url):
        subprocess.run(['git', '-C', self.d, 'remote', 'add', 'origin', url], check=True)

    def test_detect_from_remote(self):
        for url in ('https://github.com/someone/YAWA.git', 'git@github.com:someone/YAWA.git',
                    'http://local_proxy@127.0.0.1:41733/git/someone/YAWA', 'https://github.com/someone/YAWA/'):
            subprocess.run(['git', '-C', self.d, 'remote', 'remove', 'origin'], capture_output=True)
            self.remote(url)
            self.assertEqual(self.rv.detect_repo(self.d), 'someone/YAWA', url)

    def test_env_wins_and_unknown(self):
        import os
        self.assertEqual(self.rv.detect_repo(self.d), '')
        os.environ['GITHUB_REPOSITORY'] = 'other/books'
        self.assertEqual(self.rv.detect_repo(self.d), 'other/books')

    def render(self, *a):
        import os
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), self.d, 'library', '--text', *a],
                           capture_output=True, text=True, env=dict(os.environ))
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    def test_library_view(self):
        import shutil
        shutil.copyfile(STARTER_FILE, Path(self.d, 'ghostwriter.yml'))
        out = self.render()
        self.assertNotIn('ploeffler/GhostWriter ·', out)
        self.assertIn('unbekanntes Repository ·', out)
        self.remote('https://github.com/someone/YAWA.git')
        self.assertIn('someone/YAWA ·', self.render())
        self.assertIn('given/name ·', self.render('--repo', 'given/name'))


class PushErrorTest(unittest.TestCase):
    def test_workflow_scope_hint(self):
        import update_from_upstream as u
        err = ' ! [remote rejected] HEAD -> main (refusing to allow a Personal Access Token to create or update workflow `.github/workflows/edition.yml` without `workflow` scope)'
        text = u.push_error('main', err)
        self.assertTrue(text.startswith('Push nach main abgelehnt: Token ohne Workflow-Recht.'))
        self.assertIn('Workflows: Read and write', text)
        self.assertIn('der nächste Lauf versucht es erneut', u.push_error('main', 'non-fast-forward'))

    def test_push_kinds_and_retry(self):
        """GitHub-Serverfehler beim Push werden wiederholt, ein inzwischen weitergewanderter Branch neu eingespielt."""
        import update_from_upstream as u
        err500 = 'remote: Internal Server Error\n ! [remote rejected] HEAD -> main (Internal Server Error)'
        self.assertEqual(u.push_kind(err500), 'transient')
        self.assertEqual(u.push_kind(' ! [rejected] HEAD -> main (fetch first)'), 'stale')
        self.assertEqual(u.push_kind(' ! [rejected] HEAD -> main (non-fast-forward)'), 'stale')
        self.assertEqual(u.push_kind('without `workflow` scope'), 'other')
        self.assertIn('GitHub-Serverfehler', u.push_error('main', err500))
        calls = []

        class R:
            def __init__(self, code, err):
                self.returncode, self.stderr = code, err

        answers = [R(1, err500), R(1, err500), R(0, '')]
        orig_run, orig_sleep = u.subprocess.run, __import__('time').sleep
        try:
            u.subprocess.run = lambda cmd, **kw: (calls.append(cmd), answers.pop(0))[1]
            __import__('time').sleep = lambda s: None
            self.assertEqual(u.push('HEAD:refs/heads/main'), (0, ''))
            self.assertEqual(len(calls), 3)
            answers[:] = [R(1, ' ! [rejected] (fetch first)')]
            calls.clear()
            code, err = u.push('HEAD:refs/heads/main')
            self.assertEqual((code, len(calls)), (1, 1), 'veralteter Stand: kein blindes Wiederholen')
        finally:
            u.subprocess.run, __import__('time').sleep = orig_run, orig_sleep


class ProgramRepoTest(unittest.TestCase):
    """#48: Das Programm-Repository enthält keine Buchinhalte."""

    def test_program_problems(self):
        import os
        import shutil
        with tempfile.TemporaryDirectory() as d:
            g = lambda *a: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True, capture_output=True)
            g('init', '-q', '-b', 'main')
            shutil.copyfile(STARTER_FILE, Path(d, 'ghostwriter.yml'))
            shutil.copyfile(ROOT / 'ghostwriter-skills.yml', Path(d, 'ghostwriter-skills.yml'))
            g('add', '.')
            g('commit', '-qm', 'Programm')
            env, os.environ['GHOSTWRITER_DEFAULT_BRANCH'] = dict(os.environ), 'main'
            try:
                self.assertEqual(library.program_problems(d, 'refs/heads', MANIFEST), ([], []))
                # #584: jeder Eintrag in ghostwriter-skills.yml gilt als allgemein, ein unbekannter als persönlich
                general = library.general_skills(d)
                self.assertIn('ghostwriter-lektorat', general)
                self.assertNotIn('ghostwriter', general)       # entfällt (#569)
                for name in sorted(general):
                    Path(d, '.claude', 'skills', name).mkdir(parents=True)
                self.assertEqual(library.program_problems(d, 'refs/heads', MANIFEST), ([], []))
                personal = Path(d, '.claude', 'skills', 'anna-auf-buch')
                personal.mkdir()
                errors, _ = library.program_problems(d, 'refs/heads', MANIFEST)
                self.assertTrue(any('anna-auf-buch' in error for error in errors))
                personal.rmdir()
                g('branch', 'buch/x')
                g('tag', 'x-auflage-1')
                errors, warnings = library.program_problems(d, 'refs/heads', MANIFEST)
                self.assertEqual(warnings, [])
                self.assertTrue(any('Buch-Branch buch/x' in e for e in errors))
                self.assertTrue(any('Auflagen-Tag x-auflage-1' in e for e in errors))
                r = subprocess.run([sys.executable, str(ROOT / 'scripts/library.py'), 'check-program',
                                    '--namespace', 'refs/heads', '--repo', d], capture_output=True, text=True)
                self.assertEqual(r.returncode, 1, r.stdout)
                g('branch', '-D', 'buch/x')
                g('tag', '-d', 'x-auflage-1')
                self.assertEqual(library.program_problems(d, 'refs/heads', MANIFEST), ([], []))
                shutil.copytree(ROOT / 'tests/fixtures/adhs', d, dirs_exist_ok=True)
                errors, _ = library.program_problems(d, 'refs/heads', MANIFEST)
                self.assertTrue(any('Kapitel' in e for e in errors))
                self.assertTrue(any(e.startswith('chapters/') for e in errors))
            finally:
                os.environ.clear()
                os.environ.update(env)

    @unittest.skipIf(IN_BOOK_REPO, 'nur im Programm-Repository: ein Buch-Repository hat Kapitel')
    def test_main_repo_is_clean(self):
        errors, _ = library.program_problems(ROOT, 'refs/heads', MANIFEST)
        self.assertEqual(errors, [])


class SecretCheckTest(unittest.TestCase):
    """Workflows prüfen Secrets nur einzeln nach Namen, nie mit toJSON(secrets)."""

    def test_workflows_list_all_known_names(self):
        import secret_check
        missing = [w for w in secret_check.WORKFLOWS if not (ROOT / w).exists()]
        if IN_BOOK_REPO and missing:
            # Ohne GHOSTWRITER_UPDATE_TOKEN spielt das Update keine Workflow-Dateien ein (docs/UPDATES.md)
            self.skipTest('Workflow-Dateien fehlen im Buch-Repository: ' + ', '.join(missing))
        self.assertEqual(secret_check.check(), [])
        self.assertIn('GHOSTWRITER_UPDATE_TOKEN', secret_check.known_names())

    def test_state(self):
        import os
        import secret_check
        old = os.environ.get('SECRETS_PRESENT')
        try:
            os.environ['SECRETS_PRESENT'] = '{"OPENAI_API_KEY": true, "GEMINI_API_KEY": false}'
            self.assertEqual(secret_check.state(['OPENAI_API_KEY', 'GEMINI_API_KEY', 'MEIN_KEY']),
                             {'OPENAI_API_KEY': True, 'GEMINI_API_KEY': False, 'MEIN_KEY': None})
            del os.environ['SECRETS_PRESENT']
            self.assertEqual(secret_check.state(['X'], {'X': True}), {'X': True})
        finally:
            if old is not None:
                os.environ['SECRETS_PRESENT'] = old


class TranslationTest(unittest.TestCase):
    """Q55 (#845): Sprache, Original und getrennte Fassungen in library.json."""

    def cfg(self, short='Adria', language='de', origin=None, title=None):
        p = {'title': title or short + ' – das Buch', 'title_short': short, 'language': language}
        if origin:
            p['translation_of'] = origin
        return {'project': p, 'structure': {'chapters': [{'id': 'ch-01'}]}}

    def test_describe_fuehrt_sprache_und_original(self):
        d = library.describe('buch/adria-en', self.cfg(language='en', origin='buch/adria'), MANIFEST)
        self.assertEqual((d['language'], d['translation_of'], d['slug']), ('en', 'buch/adria', 'adria-en'))
        o = library.describe('buch/adria', self.cfg(), MANIFEST)
        self.assertEqual((o['language'], o['slug']), ('de', 'adria'))
        self.assertNotIn('translation_of', o)

    def test_buch_ohne_feld_bleibt_unveraendert(self):   # Regression
        d = library.describe('buch/adhs', book('ADHS'), MANIFEST)
        self.assertEqual(d['slug'], 'adhs')
        self.assertEqual(d['language'], '')
        self.assertNotIn('translation_of', d)

    def test_zwei_zweige_gleicher_kurztitel_bleiben_getrennt(self):
        found = library.books({'buch/adria': self.cfg(), 'buch/adria-en': self.cfg(language='en', origin='buch/adria')}, MANIFEST)
        self.assertEqual([b['slug'] for b in found], ['adria', 'adria-en'])
        self.assertEqual(library.duplicates(found), {})
        self.assertEqual(library.name_check('Adria', found, MANIFEST)['taken'][0].split()[0], 'Branch')
        # Regionscode: nur das Sprachkürzel zählt
        self.assertEqual(library.tag_suffix({'language': 'en-GB', 'translation_of': 'x'}), '-en')
        self.assertEqual(library.tag_suffix({'language': 'en-GB'}), '')

    def test_hinweise(self):
        found = library.books({'buch/adria': self.cfg(),
                               'buch/adria-en': self.cfg(language='en', origin='buch/adria'),
                               'buch/adria-fr': self.cfg(language='fr', origin='buch/fehlt', title='Adria fr'),
                               'buch/adria-es': self.cfg(language='es', origin='buch/adria', title='Adria es')}, MANIFEST)
        hints = library.translation_hints(found)
        self.assertEqual(hints['buch/adria-en'], ['Titel der Fassung noch nicht übersetzt'])
        self.assertEqual(hints['buch/adria-fr'], ['Original-Zweig buch/fehlt nicht gefunden'])
        self.assertNotIn('buch/adria-es', hints)
        self.assertNotIn('buch/adria', hints)

    def test_auflagen_tag_traegt_sprachkuerzel(self):
        import subprocess as sp
        with tempfile.TemporaryDirectory() as d:
            for name, cfg in (('de', self.cfg(language='de')), ('en', self.cfg(language='en', origin='buch/adria'))):
                Path(d, name).mkdir()
                Path(d, name, 'ghostwriter.yml').write_text(yaml.safe_dump(dict(cfg, project=dict(cfg['project'], current_edition=1))), encoding='utf-8')
            tags = {}
            for name in ('de', 'en'):
                out = sp.run([sys.executable, str(ROOT / 'scripts/edition_info.py'), str(Path(d, name)), '--edition', '1'],
                             capture_output=True, text=True).stdout
                tags[name] = dict(line.split('=', 1) for line in out.splitlines() if '=' in line)['tag']
            self.assertNotEqual(tags['de'], tags['en'])
            self.assertTrue(tags['en'].startswith('adria-en-'), tags)
            self.assertTrue(tags['de'].startswith('adria-') and not tags['de'].startswith('adria-en'), tags)


class TranslatedCountTest(unittest.TestCase):
    """Q56 (#845): sections_translated aus dem Textvergleich mit dem Original und Badge-Text."""

    @classmethod
    def setUpClass(cls):
        import shutil
        cls.tmp = tempfile.TemporaryDirectory()
        d = cls.d = Path(cls.tmp.name)

        def g(*a):
            subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True, capture_output=True)
        cls.g = staticmethod(g)
        g('init', '-q', '-b', 'main')
        (d / 'ghostwriter.yml').write_text(STARTER_FILE.read_text(encoding='utf-8'), encoding='utf-8')
        g('add', '.')
        g('commit', '-qm', 'Starter')
        g('checkout', '-q', '-b', 'buch/adria')
        shutil.copytree(ROOT / 'tests/fixtures/adhs', d, dirs_exist_ok=True)
        cfg = yaml.safe_load((d / 'ghostwriter.yml').read_text(encoding='utf-8'))
        cfg['project'].update({'title_short': 'Adria', 'language': 'de'})
        (d / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        g('add', '.')
        g('commit', '-qm', 'Original')
        cls.sections = [s['path'] for ch in cfg['structure']['chapters'] for s in ch['sections']]
        g('checkout', '-q', '-b', 'buch/adria-en')
        cfg['project'].update({'language': 'en', 'translation_of': 'buch/adria', 'title': 'Adria – the book'})
        (d / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        first = d / cls.sections[0]
        first.write_text(first.read_text(encoding='utf-8').replace('## Manuskript\n', '## Manuskript\n\nOnce upon a time.\n', 1), encoding='utf-8')
        g('add', '.')
        g('commit', '-qm', 'Fassung')
        g('checkout', '-q', 'buch/adria')
        g('checkout', '-q', '-b', 'buch/adria-fr', 'buch/adria-en')   # Original fehlt
        cfg['project'].update({'language': 'fr', 'translation_of': 'buch/fehlt'})
        (d / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        g('add', '.')
        g('commit', '-qm', 'fr')
        g('checkout', '-q', 'main')
        cls.data = library.build_library('refs/heads', str(d), MANIFEST)
        cls.books = {b['branch']: b for b in cls.data['books']}

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_getrennte_eintraege_mit_eigenen_zahlen(self):
        self.assertEqual(sorted(self.books), ['buch/adria', 'buch/adria-en', 'buch/adria-fr'])
        en = self.books['buch/adria-en']
        self.assertEqual((en['language'], en['translation_of'], en['slug']), ('en', 'buch/adria', 'adria-en'))
        self.assertEqual(en['sections_total'], self.books['buch/adria']['sections_total'])

    def test_nur_geaenderter_abschnitt_zaehlt(self):
        self.assertEqual(self.books['buch/adria-en']['sections_translated'], 1)

    def test_original_und_fehlendes_original_ohne_zaehler(self):
        self.assertNotIn('sections_translated', self.books['buch/adria'])
        self.assertNotIn('sections_translated', self.books['buch/adria-fr'])   # kein Fehler, nur weggelassen
        self.assertEqual(self.books['buch/adria-fr']['hints'], ['Original-Zweig buch/fehlt nicht gefunden'])

    def test_titel_hinweis_nur_bei_gleichem_titel(self):
        self.assertNotIn('hints', self.books['buch/adria-en'])   # Titel wurde übersetzt

    def test_badge_text_de_en(self):
        import render_view
        n = self.books['buch/adria-en']['sections_total']
        row = render_view.book_row(self.books['buch/adria-en'])
        self.assertEqual(row['BOOK_TRANSLATED_TEXT'], f'1 von {n} übersetzt')
        self.assertEqual(render_view.book_row(self.books['buch/adria'])['BOOK_TRANSLATED_TEXT'], '')
        self.assertEqual(render_view.book_row(self.books['buch/adria-fr'])['BOOK_TRANSLATED_TEXT'], '')
        old = dict(render_view.UI)
        try:
            render_view.UI['language'] = 'en'
            self.assertEqual(render_view.book_row(self.books['buch/adria-en'])['BOOK_TRANSLATED_TEXT'], f'1 of {n} translated')
        finally:
            render_view.UI.clear()
            render_view.UI.update(old)

    def test_alle_uebersetzt_und_unveraendert(self):
        # Zähler direkt: gleicher Stand = 0, Original selbst nie
        cfg = yaml.safe_load(subprocess.run(['git', 'show', 'buch/adria-en:ghostwriter.yml'], cwd=self.d, capture_output=True, text=True).stdout)
        same = library.translated_sections(cfg, 'buch/adria', 'buch/adria', str(self.d))
        self.assertEqual(same[0], 0)
        self.assertIsNone(library.translated_sections(cfg, 'buch/adria-en', 'buch/nirgends', str(self.d)))


class TranslationBlockTest(unittest.TestCase):
    """#904 (Q58): Sprachfassung nur mit Block `translation` (ohne `project.translation_of`), `source_edition: 0`, keine Vererbung."""

    @classmethod
    def setUpClass(cls):
        import shutil
        cls.tmp = tempfile.TemporaryDirectory()
        d = cls.d = Path(cls.tmp.name)

        def g(*a):
            subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True, capture_output=True)
        g('init', '-q', '-b', 'main')
        (d / 'ghostwriter.yml').write_text(STARTER_FILE.read_text(encoding='utf-8'), encoding='utf-8')
        g('add', '.')
        g('commit', '-qm', 'Starter')
        g('checkout', '-q', '-b', 'buch/adria')
        shutil.copytree(ROOT / 'tests/fixtures/adhs', d, dirs_exist_ok=True)
        cfg = yaml.safe_load((d / 'ghostwriter.yml').read_text(encoding='utf-8'))
        cfg['project'].update({'title_short': 'Adria', 'language': 'de', 'current_edition': 1})
        (d / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        paths = [s['path'] for ch in cfg['structure']['chapters'] for s in ch['sections']]
        cls.paths = paths
        for path in paths[:2]:   # zwei freigegebene Abschnitte im Original
            f = d / path
            f.write_text(f.read_text(encoding='utf-8').replace('status: writing', 'status: approved', 1), encoding='utf-8')
        entry = lambda day, amount: {'activity_id': f'a-{day}', 'occurred_at': f'2026-11-{day}T10:00:00+00:00', 'source': 'backend_api',
                                     'provider': 'x', 'model': 'm', 'activity_type': 'writing', 'currency': 'EUR',
                                     'cost_amount': amount, 'cost_status': 'actual'}
        (d / 'costs').mkdir(exist_ok=True)
        (d / 'costs' / 'project.yml').write_text(yaml.safe_dump({'scope': 'project', 'entries': [entry('01', 4.0)]}), encoding='utf-8')
        g('add', '.')
        g('commit', '-qm', 'Original')
        g('tag', 'adria-auflage-1')
        g('checkout', '-q', '-b', 'buch/adria-en')
        cfg['translation'] = {'language': 'en', 'source_branch': 'buch/adria', 'source_edition': 0, 'style': 'close',
                              'created_at': '2026-11-15T00:00:00+00:00'}
        (d / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        first = d / paths[0]   # nur der erste Abschnitt wird übersetzt; der zweite bleibt als freigegebene Kopie liegen
        first.write_text(first.read_text(encoding='utf-8').replace('## Manuskript\n', '## Manuskript\n\nOnce upon a time.\n', 1), encoding='utf-8')
        (d / 'costs' / 'project.yml').write_text(yaml.safe_dump({'scope': 'project', 'entries': [entry('01', 4.0), entry('20', 1.5)]}),
                                                 encoding='utf-8')
        g('add', '.')
        g('commit', '-qm', 'Fassung')
        g('checkout', '-q', 'main')
        cls.data = library.build_library('refs/heads', str(d), MANIFEST)
        cls.books = {b['branch']: b for b in cls.data['books']}

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_ableitung_aus_dem_block(self):
        en = self.books['buch/adria-en']
        self.assertEqual((en['translation_of'], en['language'], en['slug']), ('buch/adria', 'en', 'adria-en'))
        self.assertEqual(en['based_on_edition'], 0)
        self.assertEqual(self.books['buch/adria']['slug'], 'adria')   # kein doppelter Kurztitel mehr
        self.assertNotIn('translation_of', self.books['buch/adria'])

    def test_project_hat_vorrang_bei_gesetztem_translation_of(self):
        cfg = {'project': {'title_short': 'X', 'language': 'fr', 'translation_of': 'buch/x'},
               'translation': {'language': 'en', 'source_branch': 'buch/anders', 'source_edition': 1}}
        p = library.effective_project(cfg)
        self.assertEqual((p['translation_of'], p['language']), ('buch/x', 'fr'))

    def test_keine_geerbten_freigaben(self):
        self.assertEqual(self.books['buch/adria']['sections_approved'], 2)
        en = self.books['buch/adria-en']
        self.assertEqual((en['sections_translated'], en['sections_approved']), (1, 1))   # nur der übersetzte, freigegebene Abschnitt

    def test_eigene_auflage_und_kosten(self):
        en = self.books['buch/adria-en']
        self.assertFalse(en['last_edition'])   # der Tag adria-auflage-1 gehört dem Original
        self.assertEqual(en['editions'], [])   # Tag adria-auflage-1 gehört dem Original
        self.assertEqual(self.books['buch/adria']['cost']['amount'], 4.0)
        self.assertEqual(en['cost']['amount'], 1.5)   # nur der Eintrag nach translation.created_at

    def test_library_check_ohne_doppelten_kurztitel(self):
        self.assertEqual(library.duplicates(self.data['books']), {})


class SiteRepoTest(unittest.TestCase):
    """#925 Schritt C: öffentliches Seiten-Repo als Angabe prüfen (Q433)."""

    def problems(self, cfg):
        return library.site_repo_problems(cfg)

    def test_gueltig(self):
        for value in ('owner/name', 'Someone/My.Books', 'a/b', 'ploeffler/ghostwriter-site', 'x1/y_2'):
            with self.subTest(value=value):
                self.assertEqual(self.problems({'public': {'site': True, 'site_repo': value}}), ([], []))

    def test_fehlt(self):
        for cfg in ({}, {'public': {'site': True}}, {'public': None}, {'project': {'title': 'X'}}):
            with self.subTest(cfg=cfg):
                self.assertEqual(self.problems(cfg), ([], []))

    def test_ungueltiger_name(self):
        for value in ('owner', 'owner/', '/name', 'own er/name', '-owner/name', 'owner-/name',
                      'owner/na me', 'owner/name.git', 'owner/..', 'owner/.', 'owner/name/x', 42, ['owner/name']):
            with self.subTest(value=value):
                errors, _ = self.problems({'public': {'site': True, 'site_repo': value}})
                self.assertTrue(errors, value)
                self.assertIn('owner/name', errors[0])

    def test_leerzeichen_am_rand_werden_genannt(self):   # #1782
        for value in (' owner/name', 'owner/name ', 'owner/name\n'):
            with self.subTest(value=value):
                errors, _ = self.problems({'public': {'site': True, 'site_repo': value}})
                self.assertTrue(errors, value)
                self.assertIn('Leerzeichen', errors[0])

    def test_ohne_site_nur_hinweis(self):
        errors, warnings = self.problems({'public': {'site_repo': 'owner/name'}})
        self.assertEqual(errors, [])
        self.assertEqual(len(warnings), 1)
        self.assertIn('public.site: true', warnings[0])
        errors, warnings = self.problems({'public': {'site': False, 'site_repo': 'owner/name'}})
        self.assertEqual(errors, [])
        self.assertTrue(warnings)

    def test_schema_und_pruefung_stimmen_ueberein(self):
        import jsonschema
        schema = json.loads((ROOT / 'schemas/ghostwriter.schema.json').read_text(encoding='utf-8'))
        public = schema['properties']['public']
        cfg_schema = {'type': 'object', 'properties': {'public': public}}
        valid = jsonschema.Draft202012Validator(cfg_schema)
        for value in ('owner/name', 'Someone/My.Books', 'a/b'):
            self.assertEqual(list(valid.iter_errors({'public': {'site': True, 'site_repo': value}})), [], value)
            self.assertEqual(self.problems({'public': {'site': True, 'site_repo': value}})[0], [], value)
        for value in ('owner', 'owner/', '-owner/name', 'owner/na me', 'owner/name/x'):
            self.assertTrue(list(valid.iter_errors({'public': {'site': True, 'site_repo': value}})), value)
            self.assertTrue(self.problems({'public': {'site': True, 'site_repo': value}})[0], value)

    def test_seiten_repo_auf_die_bibliothek_selbst_ist_ein_hinweis(self):
        errors, warnings = library.site_repo_problems({'public': {'site': True, 'site_repo': 'Owner/Lib'}},
                                                      own='owner/lib')
        self.assertEqual(errors, [])
        self.assertEqual(len(warnings), 1)
        self.assertIn('Bibliothek selbst', warnings[0])
        self.assertEqual(library.site_repo_problems({'public': {'site': True, 'site_repo': 'owner/seite'}},
                                                    own='owner/lib'), ([], []))

    def test_own_repo_liest_das_remote(self):
        with tempfile.TemporaryDirectory() as d:
            subprocess.run(['git', 'init', '-q', d], check=True, capture_output=True)
            self.assertEqual(library.own_repo(d), '')
            for url, want in (('https://github.com/owner/lib.git', 'owner/lib'),
                              ('git@github.com:owner/lib.git', 'owner/lib'),
                              ('git@github.com:owner/lib', 'owner/lib'),
                              ('https://example.com/owner/lib.git', '')):
                subprocess.run(['git', '-C', d, 'remote', 'remove', 'origin'], capture_output=True)
                subprocess.run(['git', '-C', d, 'remote', 'add', 'origin', url], check=True, capture_output=True)
                self.assertEqual(library.own_repo(d), want, url)

    def test_check_meldet_seiten_repo_auf_der_bibliothek_selbst(self):
        with tempfile.TemporaryDirectory() as d:
            def g(*a):
                subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True, capture_output=True)
            g('init', '-q', '-b', 'main')
            g('remote', 'add', 'origin', 'git@github.com:owner/lib.git')
            Path(d, 'ghostwriter.yml').write_text(
                yaml.safe_dump(dict(STARTER, public={'site': True, 'site_repo': 'owner/lib'})), encoding='utf-8')
            g('add', '.')
            g('commit', '-q', '-m', 'starter')
            r = subprocess.run([sys.executable, str(ROOT / 'scripts/library.py'), 'check',
                                '--namespace', 'refs/heads', '--repo', d], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertIn('Bibliothek selbst', r.stdout)

    def test_check_bibliothek_ohne_angabe_unveraendert(self):
        with tempfile.TemporaryDirectory() as d:
            def g(*a):
                subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True, capture_output=True)
            g('init', '-q', '-b', 'main')
            Path(d, 'ghostwriter.yml').write_text(yaml.safe_dump(STARTER), encoding='utf-8')
            g('add', '.')
            g('commit', '-q', '-m', 'starter')
            run = lambda: subprocess.run([sys.executable, str(ROOT / 'scripts/library.py'), 'check',
                                          '--namespace', 'refs/heads', '--repo', d], capture_output=True, text=True)
            r = run()
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertIn('✓ 0 Bücher, Kurztitel eindeutig', r.stdout)
            self.assertNotIn('site_repo', r.stdout)
            for value, code in (('owner/name', 0), ('owner', 1)):
                Path(d, 'ghostwriter.yml').write_text(
                    yaml.safe_dump(dict(STARTER, public={'site': True, 'site_repo': value})), encoding='utf-8')
                r = run()
                self.assertEqual(r.returncode, code, value)
                if code:
                    self.assertIn('public.site_repo', r.stdout)


class SiteSettingsTest(unittest.TestCase):
    """Website der Bibliothek (#1768/Q486): `library.py site show|set` ohne Datei von Hand, Schlüssel nie sichtbar."""

    TEXT = ('project:\n  title: Bibliothek\n  title_short: BIB\n\n'
            'public:\n  site: true\n  site_repo: eigen/seite  # bleibt\n  theme: modern\n')

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.d = Path(tmp.name)
        self.cfg = self.d / 'ghostwriter.yml'
        self.cfg.write_text(self.TEXT, encoding='utf-8')

    def site(self, *args, secrets='{}'):
        env = dict(os.environ, SECRETS_PRESENT=secrets)
        return subprocess.run([sys.executable, str(ROOT / 'scripts/library.py'), 'site', *args, '--repo', str(self.d)],
                              capture_output=True, text=True, env=env)

    def test_show_reports_values_and_key_without_reading_it(self):
        r = self.site('show', '--json', secrets='{"SITE_TOKEN": true}')
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        self.assertTrue(data['site'])
        self.assertEqual(data['site_repo'], 'eigen/seite')
        self.assertEqual(data['theme'], 'modern')
        self.assertEqual(data['key'], 'SITE_TOKEN')
        self.assertEqual(data['keys'], {'SITE_DEPLOY_KEY': False, 'SITE_TOKEN': True})

    def test_show_names_missing_secret(self):
        r = self.site('show', secrets='{}')
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('SITE_DEPLOY_KEY', r.stdout)
        self.assertIn('SITE_TOKEN', r.stdout)
        self.assertNotIn('ghp_', r.stdout)

    def test_set_keeps_format_and_comments(self):
        r = self.site('set', '--site-repo', 'neu/seite', '--theme', 'nacht', '--search', 'an', '--write')
        self.assertEqual(r.returncode, 0, r.stderr)
        text = self.cfg.read_text(encoding='utf-8')
        self.assertIn('# bleibt', text)
        self.assertIn('project:\n  title: Bibliothek', text)
        cfg = yaml.safe_load(text)
        self.assertEqual(cfg['public']['site_repo'], 'neu/seite')
        self.assertTrue(cfg['public']['site_repo'])   # Kommentar bleibt an der Zeile
        self.assertEqual(cfg['public']['theme'], 'nacht')
        self.assertIs(cfg['public']['search'], True)
        self.assertEqual(cfg['project']['title'], 'Bibliothek')
        self.assertIn('Website-Einstellungen der Bibliothek gespeichert', r.stdout)

    def test_set_rejects_wrong_values_without_writing(self):
        for args, needle in ((('--theme', 'grell'), 'theme'), (('--site-repo', 'ohne-schraegstrich'), 'owner/name'),
                             (('--site-repo', 'a/b.git'), 'owner/name')):
            with self.subTest(args=args):
                r = self.site('set', *args, '--write')
                self.assertEqual(r.returncode, 1, r.stdout)
                self.assertIn(needle, r.stdout)
                self.assertEqual(self.cfg.read_text(encoding='utf-8'), self.TEXT)

    def test_set_creates_public_block(self):
        self.cfg.write_text('project:\n  title: Bibliothek\n', encoding='utf-8')
        r = self.site('set', '--site', 'an', '--site-repo', 'eigen/seite', '--write')
        self.assertEqual(r.returncode, 0, r.stderr)
        cfg = yaml.safe_load(self.cfg.read_text(encoding='utf-8'))
        self.assertIs(cfg['public']['site'], True)
        self.assertEqual(cfg['public']['site_repo'], 'eigen/seite')
        self.assertEqual(cfg['project']['title'], 'Bibliothek')

    def test_set_needs_a_value(self):
        r = self.site('set')
        self.assertEqual(r.returncode, 2)
        self.assertEqual(self.cfg.read_text(encoding='utf-8'), self.TEXT)


class SiteTitelUndRegalTest(unittest.TestCase):
    """Seitentitel und Regal-Sortierung der Bibliothek (#1766, #1768): `library.py site set` deckt sie mit ab."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.d = Path(tmp.name)
        self.cfg = self.d / 'ghostwriter.yml'
        self.cfg.write_text('project:\n  title: Bibliothek\npublic:\n  site: true\n  site_repo: eigen/seite\n',
                            encoding='utf-8')

    def site(self, *args):
        return subprocess.run([sys.executable, str(ROOT / 'scripts/library.py'), 'site', *args, '--repo', str(self.d)],
                              capture_output=True, text=True, env=dict(os.environ, SECRETS_PRESENT='{}'))

    def test_vorgaben_werden_angezeigt(self):
        r = self.site('show', '--json')
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        self.assertEqual(data['site_title'], '')
        self.assertEqual(data['shelf_sort'], 'reihe')

    def test_set_schreibt_titel_und_sortierung(self):
        r = self.site('set', '--site-title', ' Aufgeschrieben ', '--shelf-sort', 'neu', '--write')
        self.assertEqual(r.returncode, 0, r.stderr)
        pub = yaml.safe_load(self.cfg.read_text(encoding='utf-8'))['public']
        self.assertEqual(pub['site_title'], 'Aufgeschrieben')
        self.assertEqual(pub['shelf_sort'], 'neu')
        self.assertEqual(pub['site_repo'], 'eigen/seite')
        self.assertEqual(json.loads(self.site('show', '--json').stdout)['shelf_sort'], 'neu')

    def test_unbekannte_sortierung_und_leerer_titel_werden_abgelehnt(self):
        vorher = self.cfg.read_text(encoding='utf-8')
        for args, needle in ((('--shelf-sort', 'zufall'), 'shelf_sort'), (('--site-title', '   '), 'site_title')):
            with self.subTest(args=args):
                r = self.site('set', *args, '--write')
                self.assertEqual(r.returncode, 1, r.stdout)
                self.assertIn(needle, r.stdout)
                self.assertEqual(self.cfg.read_text(encoding='utf-8'), vorher)
