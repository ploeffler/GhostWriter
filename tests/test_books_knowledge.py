"""#709 K5 (Q46): verknüpfte Bücher als Wissen – Verknüpfung mit Herkunft, nur abgeschlossene Abschnitte, Hinweis „mögliche Textübernahme“ ab
12 gleichlautenden Wörtern, Zitat mit Quelle ausgenommen, `validate_project` meldet nur Hinweise (lokale Testrepositories mit Branches)."""
import contextlib
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import books_knowledge as bk  # noqa: E402
import sources  # noqa: E402
import validate_project  # noqa: E402

SHARED = 'Der Kapitän stand lange an der Reling und sah zu, wie der Hafen im Morgennebel verschwand, während die Möwen schrien.'


def config(title, sections):
    return {'project': {'title': title, 'language': 'de'},
            'structure': {'chapters': [{'id': 'ch-01-anfang', 'title': 'Anfang', 'path': 'chapters/ch-01-anfang',
                                        'sections': [{'id': sid, 'title': sid, 'path': f'chapters/ch-01-anfang/sections/{sid}.md'} for sid, _, _ in sections]}]}}


def section_file(status, text):
    return f'---\nid: x\nstatus: {status}\n---\n\n# Titel\n\n## Manuskript\n\n{text}\n'


def write_book(root, title, sections, extra=None):
    """sections: [(id, status, text)]"""
    (root / 'chapters/ch-01-anfang/sections').mkdir(parents=True, exist_ok=True)
    (root / 'ghostwriter.yml').write_text(yaml.safe_dump({**config(title, sections), **(extra or {})}, allow_unicode=True), encoding='utf-8')
    for sid, status, text in sections:
        (root / f'chapters/ch-01-anfang/sections/{sid}.md').write_text(section_file(status, text), encoding='utf-8')


class Repo(unittest.TestCase):
    def g(self, *args):
        subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *args], cwd=self.repo, check=True, capture_output=True)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.repo = Path(tmp.name)
        self.g('init', '-q', '-b', 'main')
        (self.repo / 'README.md').write_text('x', encoding='utf-8')
        self.g('add', '-A')
        self.g('commit', '-q', '-m', 'start')
        # Buch A (fremd): ein abgeschlossener und ein offener Abschnitt
        self.g('checkout', '-q', '-b', 'buch/a')
        write_book(self.repo, 'Buch A', [('sec-01-01-hafen', 'approved', SHARED), ('sec-01-02-offen', 'draft', 'Noch nicht fertig geschrieben.')])
        self.g('add', '-A')
        self.g('commit', '-q', '-m', 'a')
        # Buch B (eigenes)
        self.g('checkout', '-q', 'main')
        self.g('checkout', '-q', '-b', 'buch/b')
        self.own('Ganz eigener Text über etwas anderes, der nichts mit dem Hafen im Nebel zu tun hat.')

    def own(self, text, links=None):
        write_book(self.repo, 'Buch B', [('sec-01-01-start', 'draft', text)])
        if links is not None:
            sources.save_sources(self.repo, links)

    def origin(self, sid='sec-01-01-hafen', book='buch/a', src='src-file-hafen'):
        return {'id': src, 'type': 'document', 'title': 'Hafen', 'gw': {'kind': 'file', 'origin': {'book': book, 'ref': sid}}}

    def run_cli(self, *argv):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = bk.main([str(self.repo), *argv])
        return code, out.getvalue()


class ReadTest(Repo):
    def test_only_approved_sections_with_text(self):
        secs = bk.book_sections(self.repo, 'buch/a')
        self.assertEqual([s['id'] for s in secs], ['sec-01-01-hafen'])
        self.assertEqual(secs[0]['text'], SHARED)
        self.assertEqual([s['status'] for s in bk.book_sections(self.repo, 'buch/a', approved_only=False)], ['approved', 'draft'])

    def test_unreadable_books_and_bad_names(self):
        self.assertIsNone(bk.book_sections(self.repo, 'buch/gibt-es-nicht'))
        for bad in ('main', '../x', 'buch/../x', '-x', 'buch/a:ghostwriter.yml', ''):
            self.assertIsNone(bk.read_branch_file(self.repo, bad, 'ghostwriter.yml'), bad)
        for rel in ('/etc/passwd', '../x', 'chapters/../../x', ''):
            self.assertIsNone(bk.read_branch_file(self.repo, 'buch/a', rel), rel)

    def test_symlinks_in_the_other_book_are_never_followed(self):
        self.g('add', '-A')
        self.g('commit', '-q', '-m', 'b')
        self.g('checkout', '-q', 'buch/a')
        sec = self.repo / 'chapters/ch-01-anfang/sections/sec-01-01-hafen.md'
        sec.unlink()
        sec.symlink_to('/etc/hostname')
        self.g('add', '-A')
        self.g('commit', '-q', '-m', 'link')
        self.g('checkout', '-q', 'buch/b')
        self.assertEqual(bk.book_sections(self.repo, 'buch/a'), [])


class OverlapTest(unittest.TestCase):
    def test_threshold_is_twelve_words(self):
        other = 'eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn'
        self.assertEqual(len(bk.find_overlaps('Davor eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf danach', other)), 1)
        self.assertEqual(bk.find_overlaps('eins zwei drei vier fünf sechs sieben acht neun zehn elf', other), [])      # nur 11
        self.assertEqual(bk.find_overlaps('Eins, ZWEI! drei vier fünf sechs sieben acht neun zehn elf zwölf', other)[0][0], 1)   # Groß/klein, Satzzeichen egal

    def test_one_entry_per_run_and_line_numbers(self):
        other = 'a1 a2 a3 a4 a5 a6 a7 a8 a9 a10 a11 a12 a13 a14'
        own = 'Vorspann\n\nText a1 a2 a3 a4 a5 a6 a7 a8 a9 a10 a11 a12 a13 a14 Ende'
        self.assertEqual([line for line, _ in bk.find_overlaps(own, other)], [3])


class ProblemsTest(Repo):
    def test_no_links_nothing_to_do(self):
        self.own('Etwas Eigenes.', links=[])
        self.assertEqual(bk.problems(self.repo), ([], []))

    def test_overlap_is_a_hint_not_an_error(self):
        self.own(f'Einleitung.\n\n{SHARED} Und dann ging er hinunter.', links=[self.origin()])
        errors, hints = bk.problems(self.repo)
        self.assertEqual(errors, [])
        self.assertEqual(len(hints), 1)
        self.assertIn('mögliche Textübernahme aus buch/a, Abschnitt sec-01-01-hafen', hints[0])
        self.assertIn('sec-01-01-start', hints[0])
        self.assertIn('Zeile 3', hints[0])

    def test_short_similarity_is_not_reported(self):
        self.own('Der Kapitän stand lange an der Reling und sah zu, ganz anders weiter.', links=[self.origin()])
        self.assertEqual(bk.problems(self.repo), ([], []))

    def test_quote_with_the_linked_source_is_not_reported(self):
        self.own(f'Er schrieb später: „{SHARED}“ [@src-file-hafen]', links=[self.origin()])
        self.assertEqual(bk.problems(self.repo), ([], []))
        self.own(f'Er schrieb später: „{SHARED}“ [@src-file-anderes]', links=[self.origin()])
        self.assertEqual(len(bk.problems(self.repo)[1]), 1)       # Zitat einer anderen Quelle kennzeichnet nichts

    def test_unfinished_missing_and_unreadable_are_hints_without_text(self):
        links = [self.origin('sec-01-02-offen', src='src-file-offen'), self.origin('sec-09-09-fehlt', src='src-file-fehlt'),
                 self.origin(book='buch/weg', src='src-file-weg')]
        self.own(f'{SHARED}', links=links)
        errors, hints = bk.problems(self.repo)
        self.assertEqual(errors, [])
        text = '\n'.join(hints)
        self.assertIn('src-file-offen: Abschnitt sec-01-02-offen in buch/a ist nicht abgeschlossen', text)
        self.assertIn('src-file-fehlt: Abschnitt sec-09-09-fehlt gibt es in buch/a nicht', text)
        self.assertIn('src-file-weg: Buch buch/weg ist nicht lesbar', text)
        self.assertNotIn('mögliche Textübernahme', text)         # offener Abschnitt liefert keinen Text zum Vergleich

    def test_validate_project_reports_only_a_hint(self):
        self.own(f'{SHARED}', links=[self.origin()])
        self.assertTrue(any('mögliche Textübernahme' in h for h in validate_project.sources_warnings(self.repo)))
        self.assertFalse(any('mögliche Textübernahme' in e for e in validate_project.check_project(self.repo)))   # nie ein Fehler


class CliTest(Repo):
    def test_link_list_show_check(self):
        self.own('Etwas Eigenes.')
        code, out = self.run_cli('link', '--book', 'buch/a', '--section', 'sec-01-01-hafen', '--short', 'hafen')
        self.assertEqual(code, 0, out)
        ref = yaml.safe_load((self.repo / 'sources/sources.yml').read_text(encoding='utf-8'))['references'][0]
        self.assertEqual((ref['id'], ref['type'], ref['gw']), ('src-file-hafen', 'document',
                                                              {'kind': 'file', 'origin': {'book': 'buch/a', 'ref': 'sec-01-01-hafen'}}))
        self.assertEqual(sources.problems(self.repo)[0], [])
        code, out = self.run_cli('list')
        self.assertIn('src-file-hafen ← buch/a, sec-01-01-hafen [approved]', out)
        self.assertEqual(json.loads(self.run_cli('list', '--json')[1])[0]['status'], 'approved')
        code, out = self.run_cli('show', 'src-file-hafen')
        self.assertEqual(code, 0)
        self.assertIn(SHARED, out)
        self.assertIn('wörtliche Übernahme nur als gekennzeichnetes Zitat', out)
        self.assertEqual(self.run_cli('check')[0], 0)
        self.assertEqual(self.run_cli('link', '--book', 'buch/a', '--section', 'sec-01-01-hafen')[0], 1)   # nicht doppelt

    def test_link_refuses_unfinished_missing_and_bad_input(self):
        for args in (('--book', 'buch/a', '--section', 'sec-01-02-offen'), ('--book', 'buch/a', '--section', 'sec-09-09-fehlt'),
                     ('--book', 'buch/weg', '--section', 'sec-01-01-hafen'), ('--book', 'main', '--section', 'sec-01-01-hafen'),
                     ('--book', 'buch/a', '--section', '../x')):
            code, out = self.run_cli('link', *args)
            self.assertEqual(code, 1, args)
        self.assertFalse((self.repo / 'sources/sources.yml').exists())

    def test_show_refuses_non_links_and_unfinished(self):
        self.own('x', links=[self.origin('sec-01-02-offen', src='src-file-offen'),
                             {'id': 'src-web-x', 'type': 'webpage', 'title': 'X', 'gw': {'kind': 'web'}}])
        self.assertEqual(self.run_cli('show', 'src-file-offen')[0], 1)
        self.assertEqual(self.run_cli('show', 'src-web-x')[0], 1)


if __name__ == '__main__':
    unittest.main()
