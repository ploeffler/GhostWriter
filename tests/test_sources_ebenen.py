"""A15 (#789): Quellen auf drei Ebenen – Buch, Serie, Bibliothek: gemeinsamer Lader, Rangfolge, ausdrückliche Bibliotheksfreigabe, Herkunft,
Schreibrecht (#455), Regression für Bücher ohne Serie. Lokale Attrappen und ein echtes Git-Repository, kein Netz."""
import contextlib
import io
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import series  # noqa: E402
import sources  # noqa: E402
import test_sources as base_tests  # noqa: E402  (Hilfen: CONFIG, BOOK, NORM; Modul, keine Testklassen übernehmen)

BOOK, NORM = base_tests.BOOK, base_tests.NORM
SER = {'id': 'src-book-serie-2018', 'type': 'book', 'title': 'Gemeinsames Werk', 'issued': {'date-parts': [[2018]]}, 'gw': {'kind': 'book'}}
LIB = {'id': 'src-web-bibliothek', 'type': 'webpage', 'title': 'Seite der Bibliothek', 'URL': 'https://example.org', 'gw': {'kind': 'web'}}


def git(cwd, *args):
    return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *args], cwd=cwd, check=True,
                          capture_output=True, text=True).stdout.strip()


def put(root, rel, data):
    path = Path(root) / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')


def run(*argv):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = sources.main([str(a) for a in argv])
    return code, out.getvalue()


def tree(base):
    return {str(p.relative_to(base)): p.read_bytes() for p in sorted(Path(base).rglob('*')) if p.is_file() and '.git' not in p.parts}


class LibraryCase(unittest.TestCase):
    """Bibliothek im Dateisystem (series/ und sources/ auf dem Standard-Branch) und ein Buch, das per GHOSTWRITER_SERIES_DIR darauf zeigt."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.lib = self.tmp / 'lib'
        put(self.lib, 'ghostwriter.yml', {'project': {'title': 'Bibliothek'}})                # ohne Kapitel: Standard-Branch einer Bibliothek
        put(self.lib, 'series/ser-x/series.yml', {'id': 'ser-x', 'title': 'Reihe', 'volumes': ['buch/a']})
        put(self.lib, 'series/ser-x/sources/sources.yml', {'references': [SER]})
        put(self.lib, 'sources/sources.yml', {'references': [LIB]})
        self.book = self.tmp / 'buch'
        self.write_book({})
        env = mock.patch.dict(os.environ, {'GHOSTWRITER_SERIES_DIR': str(self.lib / 'series')})
        env.start()
        self.addCleanup(env.stop)
        self.branch = mock.patch.object(series, 'branch_of', return_value='buch/a')
        self.branch.start()
        self.addCleanup(self.branch.stop)

    def write_book(self, extra, refs=(BOOK,), belege=None):
        cfg = dict(base_tests.CONFIG, **extra)
        put(self.book, 'ghostwriter.yml', cfg)
        put(self.book, 'sources/sources.yml', {'references': list(refs)})
        if belege is not None:
            put(self.book, 'sources/belege.yml', {'belege': belege})

    def names(self, **kw):
        return [x['name'] for x in sources.levels(self.book, **kw)]


class LevelsTest(LibraryCase):
    def test_book_in_a_series_gets_the_series_automatically_but_not_the_library(self):
        self.assertEqual(self.names(), ['book', 'series'])
        res = sources.resolve(self.book)
        self.assertEqual(res['ids'], {BOOK['id'], SER['id']})
        self.assertEqual(sources.origin_of(res, SER['id']), {'level': 'series', 'series': 'ser-x', 'file': 'series/ser-x/sources/sources.yml'})
        self.assertEqual(sources.origin_of(res, BOOK['id'])['level'], 'book')
        self.assertNotIn(LIB['id'], res['ids'])                                              # Bibliothek nur ausdrücklich

    def test_library_needs_the_explicit_switch(self):
        for value in (False, None, 'ja', 1):
            self.write_book({'sources': {'use_library': value}})
            self.assertEqual(self.names(), ['book', 'series'], value)
        self.write_book({'sources': {'use_library': True}})
        self.assertEqual(self.names(), ['book', 'series', 'library'])
        res = sources.resolve(self.book)
        self.assertEqual(sources.origin_of(res, LIB['id'])['file'], 'Bibliothek: sources/sources.yml')

    def test_book_outside_every_series_has_no_series_level(self):
        with mock.patch.object(series, 'branch_of', return_value='buch/andere'):
            self.assertEqual(self.names(), ['book'])
            self.write_book({'sources': {'use_library': True}})
            self.assertEqual(self.names(), ['book', 'library'])                              # Bibliothek geht auch ohne Serie

    def test_priority_book_before_series_before_library(self):
        self.write_book({'sources': {'use_library': True}}, refs=[BOOK, {**SER, 'title': 'Anders im Buch'}])
        put(self.lib, 'sources/sources.yml', {'references': [LIB, {**SER, 'title': 'Anders in der Bibliothek'}]})
        res = sources.resolve(self.book)
        by_id = {r['id']: r for r in res['refs']}
        self.assertEqual(by_id[SER['id']]['title'], 'Anders im Buch')                         # Buch gewinnt
        self.assertEqual(sources.origin_of(res, SER['id'])['level'], 'book')
        self.assertEqual(sorted((c['winner'], c['other']) for c in res['conflicts']), [('book', 'library'), ('book', 'series')])

    def test_same_id_with_other_content_is_an_error_with_the_same_content_a_hint(self):
        self.write_book({}, refs=[BOOK, {**SER, 'title': 'Anders'}])
        errors, hints = sources.problems(self.book)
        self.assertEqual(hints, [])
        self.assertEqual(errors, [f'Kennung {SER["id"]} steht auf Buch und Serie mit verschiedenem Inhalt; es gilt Buch, eine der beiden umbenennen'])
        self.write_book({}, refs=[BOOK, dict(SER)])
        errors, hints = sources.problems(self.book)
        self.assertEqual(errors, [])
        self.assertEqual(hints, [f'Kennung {SER["id"]} steht auf Buch und Serie (gleicher Inhalt); die höhere Ebene gilt'])

    def test_belege_may_cite_sources_of_higher_levels(self):
        self.write_book({'sources': {'use_library': True}}, belege=[{'id': 'bel-0001', 'src': SER['id'], 'claim': 'x', 'sections': ['sec-01-01-start']},
                                                                   {'id': 'bel-0002', 'src': LIB['id'], 'claim': 'y'}])
        self.assertEqual(sources.problems(self.book), ([], []))
        self.write_book({}, belege=[{'id': 'bel-0002', 'src': LIB['id'], 'claim': 'y'}])      # Bibliothek ausgeschaltet
        errors, _ = sources.problems(self.book)
        self.assertEqual(errors, [f'sources/belege.yml: Beleg bel-0002 verweist auf unbekannte Quelle {LIB["id"]}'])

    def test_manuscript_citations_resolve_against_all_enabled_levels(self):
        text = '---\nid: sec-01-01-start\n---\n\nEins [@src-book-serie-2018] zwei [@src-web-bibliothek] drei [@src-gibt-es-nicht].\n'
        for rel in ('chapters/ch-01-anfang/sections/sec-01-01-start.md',):
            (self.book / rel).parent.mkdir(parents=True, exist_ok=True)
            (self.book / rel).write_text(text, encoding='utf-8')
        errors, _ = sources.manuscript_problems(self.book)
        self.assertEqual(len(errors), 2)
        self.assertIn('@src-web-bibliothek hat keine Quelle in den Quellen der eingeschalteten Ebenen (Buch, Serie)', errors[0])
        self.write_book({'sources': {'use_library': True}})
        errors, _ = sources.manuscript_problems(self.book)
        self.assertEqual(len(errors), 1)
        self.assertIn('@src-gibt-es-nicht', errors[0])

    def test_findings_name_the_file_of_the_level(self):
        put(self.lib, 'series/ser-x/sources/sources.yml', {'references': [{'id': 'src-norm-x', 'type': 'legislation', 'title': 'N', 'gw': {'kind': 'norm'}}]})
        errors, hints = sources.problems(self.book)
        self.assertEqual(errors, ['series/ser-x/sources/sources.yml: src-norm-x (norm) braucht gw.license und gw.attribution'])
        (self.lib / 'sources/sources.yml').write_text('references: [', encoding='utf-8')
        self.write_book({'sources': {'use_library': True}})
        errors, _ = sources.problems(self.book)
        self.assertTrue(any(e.startswith('Bibliothek: sources/sources.yml: nicht lesbar') for e in errors), errors)

    def test_book_without_series_and_library_behaves_as_before(self):
        with mock.patch.object(series, 'branch_of', return_value=''):
            self.assertEqual(self.names(), ['book'])
            self.assertEqual(sources.problems(self.book), ([], []))
            code, out = run(self.book, 'check')
            self.assertEqual((code, out.strip()), (0, '✓ 1 Quellen, 0 Belege, keine Auffälligkeiten'))

    def test_loading_changes_nothing(self):
        before = tree(self.tmp)
        sources.resolve(self.book)
        sources.problems(self.book)
        sources.manuscript_problems(self.book)
        run(self.book, 'list')
        self.assertEqual(tree(self.tmp), before)


class LinksTest(LibraryCase):
    """Verweise (Symlinks) aus Serie und Bibliothek hinaus werden nie gelesen (Befund A10, #812)."""

    def test_a_symlinked_library_file_is_ignored(self):
        outside = self.tmp / 'draussen.yml'
        outside.write_text(yaml.safe_dump({'references': [{'id': 'src-web-draussen', 'type': 'webpage', 'title': 'Draußen'}]}), encoding='utf-8')
        (self.lib / 'sources/sources.yml').unlink()
        (self.lib / 'sources/sources.yml').symlink_to(outside)
        self.write_book({'sources': {'use_library': True}})
        res = sources.resolve(self.book)
        self.assertNotIn('src-web-draussen', res['ids'])
        self.assertEqual([x['name'] for x in res['levels']], ['book', 'series', 'library'])
        self.assertEqual(res['levels'][2]['refs'], [])

    def test_a_symlinked_library_folder_is_ignored(self):
        other = self.tmp / 'anderer-ordner'
        put(other, 'sources.yml', {'references': [{'id': 'src-web-draussen', 'type': 'webpage', 'title': 'Draußen'}]})
        import shutil
        shutil.rmtree(self.lib / 'sources')
        (self.lib / 'sources').symlink_to(other)
        self.write_book({'sources': {'use_library': True}})
        self.assertNotIn('src-web-draussen', sources.resolve(self.book)['ids'])


class PathSafetyTest(unittest.TestCase):
    """Nachbesserung A15 (GW-PLAN, #847): `--series` strikt nach dem Serien-Schema, Pfade nur im Quellenordner, Verweise (Symlinks) in Ziel und
    Pfadkomponenten bei Lesen und Schreiben ausgeschlossen; nie wird eine Datei außerhalb verändert."""

    BAD_IDS = ('../x', '../../etc', 'ser-x/../..', 'ser-x/..', '/etc', '/tmp/ser-abs', 'ser-x\n', 'SER-x', 'ser-X', 'x', '', 'ser-', 'ser-x/', 'ser-.',
               'ser-..', 'ser-x\\y', 'ser-é', ' ser-x', 'ser-x ')

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.lib = self.tmp / 'lib'
        self.out = self.tmp / 'draussen'                                                         # alles hier darf nie verändert werden
        put(self.lib, 'ghostwriter.yml', {'project': {'title': 'Bibliothek'}})
        put(self.lib, 'series/ser-x/series.yml', {'id': 'ser-x', 'title': 'Reihe', 'volumes': ['buch/a']})
        put(self.out, 'sources.yml', {'references': [{'id': 'src-web-fremd', 'type': 'webpage', 'title': 'Fremd'}]})
        put(self.out, 'belege.yml', {'belege': []})
        (self.out / 'fremd.txt').write_text('unverändert\n', encoding='utf-8')

    def add(self, *extra):
        return run(self.lib, 'add', '--type', 'book', '--title', 'Werk', '--year', '2020', *extra)

    def assert_nothing_changed(self, before_lib, before_out):
        self.assertEqual(tree(self.lib), before_lib)
        self.assertEqual(tree(self.out), before_out)

    def test_series_id_follows_the_series_schema(self):
        for good in ('ser-x', 'ser-reihe-1', 'ser-0'):
            self.assertTrue(sources.series_id_ok(good), good)
        for bad in self.BAD_IDS + (None, 5, ['ser-x']):
            self.assertFalse(sources.series_id_ok(bad), repr(bad))

    def test_paths_refuse_bad_series_ids_and_unknown_levels(self):
        for bad in self.BAD_IDS[1:]:
            with self.assertRaises(sources.LevelError, msg=repr(bad)):
                sources.paths(self.lib, 'series', bad)
        with self.assertRaises(sources.LevelError):
            sources.paths(self.lib, 'series', None)
        with self.assertRaises(sources.LevelError):
            sources.paths(self.lib, 'welt', None)
        self.assertEqual(sources.paths(self.lib, 'series', 'ser-x')[0], self.lib / 'series/ser-x/sources/sources.yml')

    def test_traversal_and_absolute_series_ids_are_refused_without_writing(self):
        before_lib, before_out = tree(self.lib), tree(self.out)
        for bad in self.BAD_IDS:
            for cmd in (('add', '--type', 'book', '--title', 'Werk'), ('beleg-add', '--src', 'src-x', '--claim', 'x'), ('import', str(self.out / 'sources.yml'), '--apply')):
                code, out = run(self.lib, cmd[0], '--level', 'series', '--series', bad, *cmd[1:])
                self.assertEqual(code, 1, (bad, cmd[0], out))
            self.assert_nothing_changed(before_lib, before_out)
        self.assertEqual(run(self.lib, 'list', '--level', 'series', '--series', '../x')[0], 1)   # auch Lesen im Standard-Branch

    def test_bad_ids_in_series_yml_never_become_a_path(self):
        book = self.tmp / 'buch'
        put(book, 'ghostwriter.yml', base_tests.CONFIG)
        put(self.lib, 'series/ser-x/series.yml', {'id': '../draussen', 'title': 'Reihe', 'volumes': ['buch/a']})
        with mock.patch.dict(os.environ, {'GHOSTWRITER_SERIES_DIR': str(self.lib / 'series')}), mock.patch.object(series, 'branch_of', return_value='buch/a'):
            self.assertEqual([x['name'] for x in sources.levels(book)], ['book'])

    def link(self, target, source):
        """Verweis `target` → `source` (Datei oder Ordner außerhalb)."""
        target.parent.mkdir(parents=True, exist_ok=True)
        target.symlink_to(source)

    def test_symlinked_targets_are_refused_for_every_write_and_nothing_outside_changes(self):
        add, beleg = ('add', '--type', 'book', '--title', 'Werk'), ('beleg-add', '--src', 'src-web-fremd', '--claim', 'x')
        lib_level, ser_level = ('--level', 'library'), ('--level', 'series', '--series', 'ser-x')
        cases = {                                     # Name: (Verweis anlegen, Ebene, Befehle, die abgelehnt werden müssen)
            'Quelldatei der Bibliothek': (lambda: self.link(self.lib / 'sources/sources.yml', self.out / 'sources.yml'), lib_level, (add, beleg)),
            'Belegdatei der Bibliothek': (lambda: (put(self.lib, 'sources/sources.yml', {'references': [{'id': 'src-web-fremd', 'type': 'webpage', 'title': 'F'}]}),
                                                   self.link(self.lib / 'sources/belege.yml', self.out / 'belege.yml')), lib_level, (beleg,)),
            'Ordner sources der Bibliothek': (lambda: self.link(self.lib / 'sources', self.out), lib_level, (add, beleg)),
            'Ordner sources der Serie': (lambda: self.link(self.lib / 'series/ser-x/sources', self.out), ser_level, (add, beleg)),
            'hängende Verweisdatei': (lambda: self.link(self.lib / 'sources/sources.yml', self.out / 'gibt-es-nicht.yml'), lib_level, (add,)),
        }
        import shutil
        original = self.lib
        for name, (make, level, refused) in cases.items():
            with self.subTest(name):
                tmp = tempfile.TemporaryDirectory()
                self.addCleanup(tmp.cleanup)
                self.lib = Path(tmp.name) / 'lib'                                               # jede Prüfung auf einer frischen Kopie
                shutil.copytree(original, self.lib, symlinks=True)
                make()
                before_lib, before_out = tree(self.lib), tree(self.out)
                for cmd in refused:
                    code, out = run(self.lib, cmd[0], *level, *cmd[1:])
                    self.assertEqual(code, 1, (name, cmd[0], out))
                self.assert_nothing_changed(before_lib, before_out)
        self.lib = original

    def test_symlinked_series_directory_and_series_file_are_refused(self):
        import shutil
        shutil.move(str(self.lib / 'series/ser-x'), str(self.out / 'ser-x'))                  # die ganze Serie liegt draußen, drinnen nur ein Verweis
        (self.lib / 'series/ser-x').symlink_to(self.out / 'ser-x')
        before_lib, before_out = tree(self.lib), tree(self.out)
        code, out = self.add('--level', 'series', '--series', 'ser-x')
        self.assertEqual(code, 1, out)
        self.assertIn('gibt es nicht', out)
        self.assert_nothing_changed(before_lib, before_out)

    def test_symlinked_series_root_is_refused(self):
        import shutil
        shutil.move(str(self.lib / 'series'), str(self.out / 'series'))
        (self.lib / 'series').symlink_to(self.out / 'series')
        before_lib, before_out = tree(self.lib), tree(self.out)
        code, out = self.add('--level', 'series', '--series', 'ser-x')
        self.assertEqual(code, 1, out)
        self.assert_nothing_changed(before_lib, before_out)

    def test_import_into_a_symlinked_file_is_refused(self):
        self.link(self.lib / 'sources/sources.yml', self.out / 'sources.yml')
        data = self.tmp / 'neu.json'
        data.write_text('[{"id": "neu", "type": "webpage", "title": "Neu"}]', encoding='utf-8')
        before_lib, before_out = tree(self.lib), tree(self.out)
        code, out = run(self.lib, 'import', data, '--level', 'library', '--apply')
        self.assertEqual(code, 1, out)
        self.assertIn('Verweis', out)
        self.assert_nothing_changed(before_lib, before_out)

    def test_a_book_never_writes_through_a_symlinked_sources_folder(self):
        book = self.tmp / 'buch'
        put(book, 'ghostwriter.yml', base_tests.CONFIG)
        (book / 'sources').symlink_to(self.out)
        before_out = tree(self.out)
        code, out = run(book, 'add', '--type', 'book', '--title', 'Werk')
        self.assertEqual(code, 1, out)
        self.assertEqual(tree(self.out), before_out)
        self.assertEqual(sources.load_sources(book), [])                                      # und liest auch nichts durch den Verweis

    def test_reading_ignores_symlinked_files_and_folders_on_every_level(self):
        put(self.lib, 'series/ser-x/sources/sources.yml', {'references': [SER]})
        put(self.lib, 'sources/sources.yml', {'references': [LIB]})
        self.assertEqual({r['id'] for x in sources.levels(self.lib, series_id='ser-x') for r in x['refs']}, {SER['id'], LIB['id']})
        (self.lib / 'sources/sources.yml').unlink()
        (self.lib / 'sources/sources.yml').symlink_to(self.out / 'sources.yml')
        self.assertNotIn('src-web-fremd', {r['id'] for x in sources.levels(self.lib, series_id='ser-x') for r in x['refs']})
        import shutil
        shutil.rmtree(self.lib / 'series/ser-x/sources')
        (self.lib / 'series/ser-x/sources').symlink_to(self.out)
        self.assertNotIn('src-web-fremd', {r['id'] for x in sources.levels(self.lib, series_id='ser-x') for r in x['refs']})
        self.assertEqual(sources.load_sources(self.lib, 'series', 'ser-x'), [])

    def test_series_level_of_a_book_ignores_links_in_the_default_branch_folder(self):
        book = self.tmp / 'buch'
        put(book, 'ghostwriter.yml', base_tests.CONFIG)
        (self.lib / 'series/ser-x/sources').symlink_to(self.out)
        with mock.patch.dict(os.environ, {'GHOSTWRITER_SERIES_DIR': str(self.lib / 'series')}), mock.patch.object(series, 'branch_of', return_value='buch/a'):
            res = sources.resolve(book)
        self.assertEqual([x['name'] for x in res['levels']], ['book', 'series'])
        self.assertNotIn('src-web-fremd', res['ids'])

    def test_normal_use_still_works_next_to_the_checks(self):
        code, out = self.add('--level', 'series', '--series', 'ser-x')
        self.assertEqual(code, 0, out)
        self.assertTrue((self.lib / 'series/ser-x/sources/sources.yml').is_file())
        self.assertEqual(tree(self.out), {k: v for k, v in tree(self.out).items()})


class CommandsTest(LibraryCase):
    def test_list_show_and_belege_mark_the_level(self):
        self.write_book({'sources': {'use_library': True}}, belege=[{'id': 'bel-0001', 'src': SER['id'], 'claim': 'x'}])
        code, out = run(self.book, 'list')
        lines = out.strip().splitlines()
        self.assertEqual(code, 0)
        self.assertEqual(len(lines), 3)
        self.assertTrue(lines[0].startswith(BOOK['id']) and '[' not in lines[0])                 # Buch ohne Zusatz wie bisher
        self.assertTrue(any(l.endswith('[Serie: ser-x]') for l in lines))
        self.assertTrue(any(l.endswith('[Bibliothek]') for l in lines))
        self.assertEqual(len(run(self.book, 'list', '--level', 'series')[1].strip().splitlines()), 1)
        self.assertEqual(len(run(self.book, 'list', '--level', 'book')[1].strip().splitlines()), 1)
        self.assertIn('# Ebene: Serie (series/ser-x/sources/sources.yml)', run(self.book, 'show', SER['id'])[1])
        self.assertNotIn('# Ebene', run(self.book, 'show', BOOK['id'])[1])
        self.assertEqual(run(self.book, 'belege')[1].count('bel-0001'), 1)

    def test_a_book_cannot_reuse_an_id_of_a_visible_level_and_cannot_write_upwards(self):
        code, out = run(self.book, 'add', '--type', 'book', '--title', 'Doppelt', '--id', SER['id'])
        self.assertEqual(code, 1)
        self.assertIn(f'Kennung {SER["id"]} gibt es schon (Ebene Serie)', out)
        for level in ('series', 'library'):
            before = tree(self.tmp)
            code, out = run(self.book, 'add', '--type', 'book', '--title', 'Neu', '--level', level, '--series', 'ser-x')
            self.assertEqual(code, 1, level)
            self.assertIn('werden im Standard-Branch der Bibliothek geschrieben, nicht in einem Buch', out)
            self.assertEqual(tree(self.tmp), before)
        generated = run(self.book, 'add', '--type', 'book', '--title', 'Gemeinsames Werk', '--year', '2018', '--short', 'serie')[1]
        self.assertIn('src-book-serie-2018-2', generated)                                         # freie Kennung statt der Serienkennung

    def test_beleg_may_cite_a_series_source_from_the_book(self):
        code, out = run(self.book, 'beleg-add', '--src', SER['id'], '--claim', 'Aussage')
        self.assertEqual((code, out.strip()), (0, f'✓ bel-0001: Aussage → {SER["id"]}'))
        self.assertEqual(sources.load_belege(self.book)[0]['src'], SER['id'])
        self.assertEqual(sources.problems(self.book), ([], []))


class LibraryRootWriteTest(unittest.TestCase):
    """Schreiben auf Serie und Bibliothek im Standard-Branch (#455)."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.lib = Path(tmp.name) / 'lib'
        self.team = [{'github': 'peter', 'role': 'owner'}, {'github': 'eva', 'role': 'editor'}, {'github': 'max', 'role': 'editor', 'approve': True},
                     {'github': 'lea', 'role': 'reader'}]
        put(self.lib, 'ghostwriter.yml', {'project': {'title': 'Bibliothek'}})
        put(self.lib, 'series/ser-x/series.yml', {'id': 'ser-x', 'title': 'Reihe', 'volumes': ['buch/a']})

    def with_team(self):
        put(self.lib, 'ghostwriter.yml', {'project': {'title': 'Bibliothek'}, 'team': self.team})

    def add(self, *extra, title='Werk'):
        return run(self.lib, 'add', '--type', 'book', '--title', title, '--author', 'Muster, Anna', '--year', '2020', *extra)

    def test_library_and_series_levels_are_written_to_their_folders(self):
        code, out = self.add('--level', 'library')
        self.assertEqual((code, out.strip()), (0, '✓ src-book-muster-2020 (book) Werk – 2020 [Bibliothek]'))
        code, out = self.add('--level', 'series', '--series', 'ser-x', title='Zweites')
        self.assertEqual(code, 0, out)
        self.assertIn('src-book-muster-2020-2', out)                                          # Kennung bleibt über die sichtbaren Ebenen eindeutig
        self.assertTrue((self.lib / 'sources/sources.yml').is_file())
        self.assertTrue((self.lib / 'series/ser-x/sources/sources.yml').is_file())
        self.assertEqual([r['id'] for r in sources.load_sources(self.lib, 'library')], ['src-book-muster-2020'])
        self.assertEqual([r['id'] for r in sources.load_sources(self.lib, 'series', 'ser-x')], ['src-book-muster-2020-2'])

    def test_wrong_level_or_missing_series_is_refused_without_writing(self):
        before = tree(self.lib)
        for extra, text in ((('--level', 'book'), 'kein Buch'), (('--level', 'series'), 'Kennung der Serie'),
                            (('--level', 'series', '--series', 'ser-gibt-es-nicht'), 'gibt es nicht')):
            code, out = self.add(*extra)
            self.assertEqual(code, 1, extra)
            self.assertIn(text, out)
        self.assertEqual(tree(self.lib), before)

    def test_without_a_team_list_the_owner_rule_stays(self):
        self.assertEqual(self.add('--level', 'library')[0], 0)                                # wie bisher: wer Schreibrecht hat, ist Eigentümer

    def test_with_a_team_only_owners_and_approvers_may_write_shared_levels(self):
        self.with_team()
        before = tree(self.lib)
        for who, why in ((None, '--by'), ('eva', 'darf Quellen der Ebene Bibliothek nicht ändern'), ('lea', 'darf Quellen der Ebene Bibliothek nicht ändern'),
                         ('fremd', 'darf Quellen der Ebene Bibliothek nicht ändern')):
            code, out = self.add('--level', 'library', *(['--by', who] if who else []))
            self.assertEqual(code, 1, who)
            self.assertIn(why, out)
            self.assertEqual(tree(self.lib), before)
        for who in ('peter', 'max'):                                                          # Eigentümer, Freigabeberechtigter
            code, out = self.add('--level', 'library', '--by', who, title=f'Von {who}')
            self.assertEqual(code, 0, out)
        self.assertEqual(len(sources.load_sources(self.lib, 'library')), 2)

    def test_import_and_beleg_on_a_shared_level(self):
        self.add('--level', 'library')
        data = self.lib.parent / 'daten.json'
        data.write_text('[{"id": "neu", "type": "webpage", "title": "Neue Seite"}]', encoding='utf-8')
        code, out = run(self.lib, 'import', data, '--level', 'series', '--series', 'ser-x', '--apply')
        self.assertEqual(code, 0, out)
        self.assertIn('series/ser-x/sources/sources.yml übernommen', out)
        code, out = run(self.lib, 'beleg-add', '--level', 'series', '--series', 'ser-x', '--src', 'src-book-muster-2020', '--claim', 'x')   # Quelle der Bibliothek
        self.assertEqual(code, 0, out)
        self.assertEqual(sources.load_belege(self.lib, 'series', 'ser-x')[0]['src'], 'src-book-muster-2020')
        self.assertEqual(sources.problems(self.lib, series_id='ser-x'), ([], []))

    def test_check_in_the_library_root_covers_library_and_the_named_series(self):
        self.add('--level', 'library')
        errors, _ = sources.problems(self.lib)
        self.assertEqual(errors, [])
        put(self.lib, 'sources/sources.yml', {'references': [{'id': 'src-norm-x', 'type': 'legislation', 'title': 'N', 'gw': {'kind': 'norm'}}]})
        errors, _ = sources.problems(self.lib)
        self.assertEqual(errors, ['sources/sources.yml: src-norm-x (norm) braucht gw.license und gw.attribution'])   # Standard-Branch: Datei ohne Vorsatz


class GitLevelsTest(unittest.TestCase):
    """Echtes Repository: Serie und Bibliothek werden vom Standard-Branch gelesen, auch wenn das Buch auf einem eigenen Branch steht."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.repo = Path(tmp.name) / 'repo'
        self.repo.mkdir()
        git(self.repo, 'init', '-q', '-b', 'main')
        put(self.repo, 'ghostwriter.yml', {'project': {'title': 'Bibliothek'}})
        put(self.repo, 'series/ser-x/series.yml', {'id': 'ser-x', 'title': 'Reihe', 'volumes': ['buch/a']})
        put(self.repo, 'series/ser-x/sources/sources.yml', {'references': [SER]})
        put(self.repo, 'sources/sources.yml', {'references': [LIB]})
        git(self.repo, 'add', '-A')
        git(self.repo, 'commit', '-qm', 'Bibliothek')
        git(self.repo, 'switch', '-q', '-c', 'buch/a')
        for rel in ('series', 'sources'):                                                       # ein Buch trägt series/ und die Bibliotheksquellen nicht
            git(self.repo, 'rm', '-rq', rel)
        put(self.repo, 'ghostwriter.yml', dict(base_tests.CONFIG, sources={'use_library': True}))
        put(self.repo, 'sources/sources.yml', {'references': [BOOK]})
        git(self.repo, 'add', '-A')
        git(self.repo, 'commit', '-qm', 'Buch')
        env = mock.patch.dict(os.environ, {k: v for k, v in os.environ.items() if k != 'GHOSTWRITER_SERIES_DIR'}, clear=True)
        env.start()
        self.addCleanup(env.stop)

    def test_levels_come_from_the_default_branch_through_git(self):
        res = sources.resolve(self.repo)
        self.assertEqual([x['name'] for x in res['levels']], ['book', 'series', 'library'])
        self.assertEqual(res['ids'], {BOOK['id'], SER['id'], LIB['id']})
        self.assertEqual(sources.origin_of(res, SER['id'])['series'], 'ser-x')
        self.assertEqual(sources.problems(self.repo), ([], []))

    def test_work_branch_belongs_to_the_same_book(self):
        git(self.repo, 'switch', '-q', '-c', 'ghostwriter/buch/a')
        self.assertEqual([x['name'] for x in sources.levels(self.repo)], ['book', 'series', 'library'])

    def test_reading_does_not_touch_the_repository(self):
        before = (tree(self.repo), git(self.repo, 'status', '--porcelain'), git(self.repo, 'rev-parse', 'HEAD'))
        sources.resolve(self.repo)
        sources.problems(self.repo)
        self.assertEqual((tree(self.repo), git(self.repo, 'status', '--porcelain'), git(self.repo, 'rev-parse', 'HEAD')), before)

    def test_a_symlink_in_the_default_branch_is_never_read(self):
        git(self.repo, 'switch', '-q', 'main')
        outside = self.repo.parent / 'draussen.yml'
        outside.write_text(yaml.safe_dump({'references': [{'id': 'src-web-draussen', 'type': 'webpage', 'title': 'Draußen'}]}), encoding='utf-8')
        (self.repo / 'sources/sources.yml').unlink()
        (self.repo / 'sources/sources.yml').symlink_to(outside)
        git(self.repo, 'add', '-A')
        git(self.repo, 'commit', '-qm', 'Verweis statt Datei')
        git(self.repo, 'switch', '-q', 'buch/a')
        res = sources.resolve(self.repo)
        self.assertNotIn('src-web-draussen', res['ids'])
        self.assertIn(SER['id'], res['ids'])

    def test_library_stays_out_without_the_switch(self):
        put(self.repo, 'ghostwriter.yml', dict(base_tests.CONFIG))
        self.assertEqual([x['name'] for x in sources.levels(self.repo)], ['book', 'series'])


if __name__ == '__main__':
    unittest.main()
