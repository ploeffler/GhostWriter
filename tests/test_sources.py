"""#789 S0: Quellenverzeichnis und Belege (Schemas, scripts/sources.py, Import mit Verlustmeldung, reine Prüffunktionen); nur Buch-Ebene."""
import contextlib
import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import sources  # noqa: E402

HAS_PANDOC = shutil.which('pandoc') is not None
CONFIG = {'project': {'title': 'Probe', 'language': 'de'},
          'structure': {'chapters': [{'id': 'ch-01-anfang', 'title': 'Anfang', 'path': 'chapters/ch-01-anfang',
                                      'sections': [{'id': 'sec-01-01-start', 'title': 'Start',
                                                    'path': 'chapters/ch-01-anfang/sections/sec-01-01-start.md'}]}],
                        'back_matter': [{'id': 'mat-danksagung', 'kind': 'acknowledgments', 'title': 'Danksagung', 'path': 'matter/danksagung.md'}]}}
BOOK = {'id': 'src-book-muster-2020', 'type': 'book', 'title': 'Ein Buch', 'author': [{'family': 'Muster', 'given': 'Anna'}],
        'issued': {'date-parts': [[2020]]}, 'publisher': 'Verlag', 'publisher-place': 'Wien', 'gw': {'kind': 'book'}}
NORM = {'id': 'src-norm-stvo-1960', 'type': 'legislation', 'title': 'Straßenverkehrsordnung 1960', 'authority': 'Republik Österreich',
        'URL': 'https://www.ris.bka.gv.at/x', 'accessed': {'date-parts': [[2026, 11, 28]]},
        'gw': {'kind': 'norm', 'version_date': '2026-01-01', 'license': 'CC BY 4.0', 'attribution': 'Quelle: RIS, Bundeskanzleramt'}}
BIB = """@book{muster2020,
  author = {Muster, Anna},
  title = {Ein Buch},
  publisher = {Verlag},
  address = {Wien},
  year = {2020}
}
@online{netz,
  author = {Beispiel, Ben},
  title = {Eine Seite},
  url = {https://example.org/seite},
  urldate = {2026-11-28},
  year = {2026}
}
"""
RIS = """TY  - BOOK
AU  - Muster, Anna
TI  - Ein Buch
PY  - 2020
PB  - Verlag
CY  - Wien
ER  -

TY  - ELEC
TI  - Eine Seite
UR  - https://example.org/seite
ER  -
"""


def make_book(refs=None, belege=None, texts=None):
    tmp = tempfile.TemporaryDirectory()
    base = Path(tmp.name)
    (base / 'ghostwriter.yml').write_text(yaml.safe_dump(CONFIG, allow_unicode=True), encoding='utf-8')
    for rel, text in (texts or {}).items():
        p = base / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding='utf-8')
    if refs is not None:
        sources.save_sources(base, refs)
    if belege is not None:
        sources.save_belege(base, belege)
    return tmp, base


def run(*argv):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = sources.main([str(a) for a in argv])
    return code, out.getvalue()


def tree(base):
    return {str(p.relative_to(base)): p.read_bytes() for p in sorted(Path(base).rglob('*')) if p.is_file()}


class SchemaTest(unittest.TestCase):
    def errors(self, name, data):
        return sources._schema_errors(sources.validator(name), data, 'x')

    def test_valid_examples(self):
        self.assertEqual(self.errors('sources.schema.json', {'references': [BOOK, NORM]}), [])
        beleg = {'id': 'bel-0001', 'src': 'src-norm-stvo-1960', 'locator': '§ 20 Abs. 2', 'claim': 'Tempo 50 im Ortsgebiet',
                 'certainty': 'confirmed', 'sections': ['sec-01-01-start'], 'use': 'quote', 'quoted_chars': 40,
                 'rights': {'status': 'unchecked'}}
        self.assertEqual(self.errors('belege.schema.json', {'belege': [beleg]}), [])

    def test_invalid_sources(self):
        cases = {'id': {**BOOK, 'id': 'Src_Buch'}, 'title fehlt': {k: v for k, v in BOOK.items() if k != 'title'},
                 'type': {**BOOK, 'type': 'buch'}, 'gw unbekannt': {**BOOK, 'gw': {'kind': 'book', 'frei': 1}},
                 'gw.kind': {**BOOK, 'gw': {'kind': 'film'}}, 'snapshot': {**BOOK, 'gw': {'snapshot': 'abc'}},
                 'datum': {**BOOK, 'gw': {'version_date': '1.1.2026'}}, 'origin ohne Buch': {**BOOK, 'gw': {'origin': {'ref': 'x'}}}}
        for name, ref in cases.items():
            with self.subTest(name):
                self.assertTrue(self.errors('sources.schema.json', {'references': [ref]}))
        self.assertTrue(self.errors('sources.schema.json', {'quellen': []}))

    def test_other_csl_fields_are_allowed(self):
        self.assertEqual(self.errors('sources.schema.json', {'references': [{**BOOK, 'container-title': 'Reihe', 'volume': '2', 'DOI': 'x'}]}), [])

    def test_invalid_belege(self):
        ok = {'id': 'bel-0001', 'src': 'src-a', 'claim': 'x'}
        for name, beleg in {'certainty': {**ok, 'certainty': 'sicher'}, 'unbekannt': {**ok, 'frei': 1}, 'src': {**ok, 'src': 'a'},
                            'claim fehlt': {'id': 'bel-0001', 'src': 'src-a'}, 'rights': {**ok, 'rights': {'status': 'ok', 'x': 1}},
                            'use': {**ok, 'use': 'zitat'}, 'quoted_chars': {**ok, 'quoted_chars': -1}}.items():
            with self.subTest(name):
                self.assertTrue(self.errors('belege.schema.json', {'belege': [beleg]}))


class IdTest(unittest.TestCase):
    def test_slug_transliterates(self):
        self.assertEqual(sources.slug('Straßenverkehrsordnung 1960'), 'strassenverkehrsordnung-1960'[:24].strip('-'))
        self.assertEqual(sources.slug('Müller, Äpfel & Öl'), 'mueller-aepfel-oel')
        self.assertEqual(sources.slug('  '), '')

    def test_ids_are_unique_and_valid(self):
        taken = set()
        ids = [sources.make_id('book', 'Müller', '2020', taken)]
        taken.add(ids[0])
        ids.append(sources.make_id('book', 'Müller', '2020', taken))
        taken.add(ids[1])
        ids.append(sources.make_id('book', 'Müller', '2020', taken))
        self.assertEqual(ids, ['src-book-mueller-2020', 'src-book-mueller-2020-2', 'src-book-mueller-2020-3'])
        for i in ids + [sources.make_id('web', '', '', set())]:
            self.assertRegex(i, sources.ID_RE.pattern)

    def test_next_beleg_id(self):
        self.assertEqual(sources.next_beleg_id([]), 'bel-0001')
        self.assertEqual(sources.next_beleg_id([{'id': 'bel-0007'}, {'id': 'bel-eigen'}]), 'bel-0008')


class AddAndShowTest(unittest.TestCase):
    def test_add_list_show(self):
        tmp, base = make_book()
        with tmp:
            code, out = run(base, 'add', '--type', 'book', '--title', 'Ein Buch', '--author', 'Müller, Anna', '--year', '2020')
            self.assertEqual((code, out.strip()), (0, '✓ src-book-mueller-2020 (book) Ein Buch – 2020'))
            code, out = run(base, 'add', '--type', 'book', '--title', 'Noch eins', '--author', 'Müller, Anna', '--year', '2020')
            self.assertIn('src-book-mueller-2020-2', out)
            data = yaml.safe_load((base / 'sources/sources.yml').read_text(encoding='utf-8'))
            self.assertEqual(data['references'][0]['author'], [{'family': 'Müller', 'given': 'Anna'}])
            self.assertEqual(data['references'][0]['gw'], {'kind': 'book'})
            self.assertEqual(data['references'][0]['issued'], {'date-parts': [[2020]]})
            self.assertEqual(run(base, 'list')[1].count('src-book-mueller'), 2)
            self.assertIn('title: Ein Buch', run(base, 'show', 'src-book-mueller-2020')[1])
            self.assertEqual(run(base, 'show', 'src-gibt-es-nicht')[0], 1)
            self.assertEqual(json.loads(run(base, 'list', '--json')[1])[0]['id'], 'src-book-mueller-2020')
            self.assertEqual(run(base, 'check')[0], 0)

    def test_norm_needs_license_and_gets_a_warning(self):
        tmp, base = make_book()
        with tmp:
            code, out = run(base, 'add', '--type', 'legislation', '--title', 'Straßenverkehrsordnung 1960', '--accessed', '2026-11-28')
            self.assertEqual(code, 0)
            self.assertIn('src-norm-strassenverkehrsordnung', out)
            self.assertIn('gw.license und gw.attribution nachtragen', out)
            code, out = run(base, 'check')
            self.assertEqual(code, 1)
            self.assertIn('braucht gw.license und gw.attribution', out)

    def test_bad_input_is_refused_and_nothing_written(self):
        tmp, base = make_book([BOOK])
        with tmp:
            before = tree(base)
            self.assertEqual(run(base, 'add', '--type', 'buch', '--title', 'x')[0], 1)               # unbekannter CSL-Typ
            self.assertEqual(run(base, 'add', '--type', 'book', '--title', 'x', '--year', '2020', '--accessed', '31.12.2026')[0], 1)
            self.assertEqual(run(base, 'add', '--type', 'book', '--title', 'x', '--id', 'src-book-muster-2020')[0], 1)
            self.assertEqual(tree(base), before)

    def test_only_the_sources_folder_is_written(self):
        tmp, base = make_book(texts={'chapters/ch-01-anfang/sections/sec-01-01-start.md': 'Text'})
        with tmp:
            before = tree(base)
            run(base, 'add', '--type', 'webpage', '--title', 'Seite', '--url', 'https://example.org')
            after = tree(base)
            self.assertEqual({k for k in after if k not in before}, {'sources/sources.yml'})
            self.assertTrue(all(after[k] == v for k, v in before.items()))


class BelegeTest(unittest.TestCase):
    def test_beleg_add_and_list(self):
        tmp, base = make_book([BOOK, NORM])
        with tmp:
            code, out = run(base, 'beleg-add', '--src', 'src-norm-stvo-1960', '--claim', 'Tempo 50', '--locator', '§ 20 Abs. 2',
                            '--certainty', 'confirmed', '--section', 'sec-01-01-start')
            self.assertEqual((code, out.strip()), (0, '✓ bel-0001: Tempo 50 → src-norm-stvo-1960'))
            run(base, 'beleg-add', '--src', 'src-book-muster-2020', '--claim', 'Zweite Aussage')
            belege = sources.load_belege(base)
            self.assertEqual([b['id'] for b in belege], ['bel-0001', 'bel-0002'])
            self.assertEqual(belege[1]['certainty'], 'uncertain')                  # ohne Angabe nie „bestätigt“
            self.assertEqual(run(base, 'belege', '--src', 'src-book-muster-2020')[1].count('bel-'), 1)
            self.assertEqual(run(base, 'check')[0], 0)

    def test_unknown_source_or_duplicate_is_refused(self):
        tmp, base = make_book([BOOK])
        with tmp:
            self.assertEqual(run(base, 'beleg-add', '--src', 'src-gibt-es-nicht', '--claim', 'x')[0], 1)
            run(base, 'beleg-add', '--src', 'src-book-muster-2020', '--claim', 'x', '--id', 'bel-0001')
            self.assertEqual(run(base, 'beleg-add', '--src', 'src-book-muster-2020', '--claim', 'y', '--id', 'bel-0001')[0], 1)


class ProblemsTest(unittest.TestCase):
    def test_clean_book_has_no_findings(self):
        tmp, base = make_book([BOOK, NORM], [{'id': 'bel-0001', 'src': 'src-book-muster-2020', 'claim': 'x', 'sections': ['sec-01-01-start', 'mat-danksagung']}])
        with tmp:
            self.assertEqual(sources.problems(base), ([], []))

    def test_no_files_no_findings(self):
        tmp, base = make_book()
        with tmp:
            self.assertEqual(sources.problems(base), ([], []))
            self.assertEqual(sources.manuscript_problems(base), ([], []))

    def test_findings(self):
        refs = [BOOK, dict(BOOK), {**NORM, 'gw': {'kind': 'norm'}},
                {'id': 'src-web-frei', 'type': 'webpage', 'title': 'Frei', 'gw': {'kind': 'web', 'license': 'CC BY 4.0'}}]
        belege = [{'id': 'bel-0001', 'src': 'src-nicht-da', 'claim': 'x', 'sections': ['sec-99']},
                  {'id': 'bel-0001', 'src': 'src-book-muster-2020', 'claim': 'y'}]
        tmp, base = make_book(refs, belege)
        with tmp:
            errors, hints = sources.problems(base)
            text = '\n'.join(errors)
            for expected in ('Kennung src-book-muster-2020 kommt mehrfach vor', 'src-norm-stvo-1960 (norm) braucht gw.license',
                             'src-web-frei hat die Lizenz „CC BY 4.0“ und braucht gw.attribution', 'Beleg bel-0001 kommt mehrfach vor',
                             'unbekannte Quelle src-nicht-da', 'unbekannten Abschnitt sec-99'):
                self.assertIn(expected, text)
            self.assertTrue(any('Fassung vom' in h and 'src-norm-stvo-1960' in h for h in hints))

    def test_broken_yaml_and_schema_errors_are_findings_not_crashes(self):
        tmp, base = make_book()
        with tmp:
            (base / 'sources').mkdir()
            (base / 'sources/sources.yml').write_text('references: [', encoding='utf-8')
            (base / 'sources/belege.yml').write_text('belege: {}', encoding='utf-8')
            errors, _ = sources.problems(base)
            self.assertTrue(any('nicht lesbar' in e for e in errors))
            self.assertTrue(any('belege.yml' in e for e in errors))


class ManuscriptTest(unittest.TestCase):
    TEXT = """---
id: sec-01-01-start
---

## Manuskript

Im Ortsgebiet gilt Tempo 50 [@src-norm-stvo-1960, § 20 Abs. 2]. Eine Quelle [@src-book-muster-2020; @src-fehlt, S. 3] fehlt.
Mail an anna@example.org und @peter schrieb. Auch -@src-weg sei erwähnt.

```
@src-im-code
```
Inline `@src-inline` und <!-- @src-kommentar --> bleiben frei.
"""

    def test_missing_sources_are_errors_and_words_are_hints(self):
        tmp, base = make_book([BOOK, NORM], texts={'chapters/ch-01-anfang/sections/sec-01-01-start.md': self.TEXT,
                                                   'matter/danksagung.md': 'Dank an [@src-matter-fehlt].\n'})
        with tmp:
            errors, hints = sources.manuscript_problems(base)
            self.assertEqual(sorted(errors), ['mat-danksagung, Zeile 1: Zitat @src-matter-fehlt hat keine Quelle in sources/sources.yml',
                                              'sec-01-01-start, Zeile 7: Zitat @src-fehlt hat keine Quelle in sources/sources.yml',
                                              'sec-01-01-start, Zeile 8: Zitat @src-weg hat keine Quelle in sources/sources.yml'])
            self.assertEqual(len(hints), 1)
            self.assertIn('@peter ist keine Quelle', hints[0])
            self.assertIn('Zeile 8', hints[0])
            for text in errors + hints:
                self.assertNotIn('example.org', text)           # E-Mail-Adressen sind keine Zitate
                self.assertNotIn('im-code', text)
                self.assertNotIn('inline', text)
                self.assertNotIn('kommentar', text)

    def test_check_command_reports_both(self):
        tmp, base = make_book([BOOK], texts={'chapters/ch-01-anfang/sections/sec-01-01-start.md': 'Text [@src-fehlt] und @peter.\n'})
        with tmp:
            code, out = run(base, 'check')
            self.assertEqual(code, 1)
            self.assertIn('✗ sec-01-01-start, Zeile 1: Zitat @src-fehlt', out)
            self.assertIn('⚠ sec-01-01-start, Zeile 1: @peter', out)

    def test_missing_section_files_are_skipped(self):
        tmp, base = make_book([BOOK])
        with tmp:
            self.assertEqual(sources.manuscript_problems(base), ([], []))


class ImportTest(unittest.TestCase):
    def write(self, base, name, text):
        p = Path(base) / name
        p.write_text(text, encoding='utf-8')
        return p

    def test_csljson_dry_run_apply_and_idempotence(self):
        tmp, base = make_book([BOOK])
        with tmp:
            entries = [{'id': 'neu2021', 'type': 'webpage', 'title': 'Neue Seite', 'URL': 'https://example.org'},
                       {'id': 'src-book-eigen', 'type': 'book', 'title': 'Eigene Kennung'},
                       {'id': 'dublette', 'type': 'book', 'title': 'Ein Buch', 'author': [{'family': 'Muster', 'given': 'Anna'}],
                        'issued': {'date-parts': [[2020]]}, 'publisher': 'Verlag', 'publisher-place': 'Wien'},
                       {'id': 'ohnetitel', 'type': 'book'}]
            f = self.write(base, 'import.json', json.dumps(entries))
            before = tree(base)
            code, out = run(base, 'import', f)
            self.assertEqual(code, 0)
            self.assertIn('4 Einträge gelesen (csljson): 2 neu, 2 übersprungen', out)
            self.assertIn('ohnetitel: ohne Titel', out)
            self.assertIn('dublette: schon vorhanden', out)
            self.assertIn('Nichts geschrieben', out)
            self.assertEqual({k: v for k, v in tree(base).items() if k != 'import.json'}, {k: v for k, v in before.items() if k != 'import.json'})
            code, out = run(base, 'import', f, '--apply')
            self.assertEqual(code, 0)
            ids = [r['id'] for r in sources.load_sources(base)]
            self.assertEqual(ids, ['src-book-muster-2020', 'src-web-neu2021', 'src-book-eigen'])
            neu = sources.load_sources(base)[1]
            self.assertEqual((neu['citation-key'], neu['gw']['kind']), ('neu2021', 'web'))    # ursprünglicher Schlüssel bleibt erhalten
            self.assertEqual(sources.problems(base), ([], []))
            code, out = run(base, 'import', f, '--apply')
            self.assertIn('0 neu', out)                                                       # zweiter Lauf ändert nichts
            self.assertEqual([r['id'] for r in sources.load_sources(base)], ids)

    def test_yaml_with_references_key(self):
        tmp, base = make_book()
        with tmp:
            f = self.write(base, 'quellen.yml', yaml.safe_dump({'references': [{'id': 'a', 'type': 'book', 'title': 'A'}]}))
            self.assertEqual(run(base, 'import', f, '--apply')[0], 0)
            self.assertEqual([r['id'] for r in sources.load_sources(base)], ['src-book-a'])

    def test_unknown_format_and_bad_content(self):
        tmp, base = make_book()
        with tmp:
            f = self.write(base, 'daten.txt', 'x')
            code, out = run(base, 'import', f)
            self.assertEqual(code, 1)
            self.assertIn('Format von daten.txt unbekannt', out)
            g = self.write(base, 'kaputt.json', '{"a": 1}')
            self.assertEqual(run(base, 'import', g)[0], 1)

    def test_invalid_entries_block_the_apply(self):
        tmp, base = make_book()
        with tmp:
            f = self.write(base, 'x.json', json.dumps([{'id': 'a', 'type': 'kein-typ', 'title': 'A'}]))
            code, out = run(base, 'import', f, '--apply')
            self.assertEqual(code, 1)
            self.assertFalse((base / 'sources/sources.yml').exists())

    @unittest.skipUnless(HAS_PANDOC, 'pandoc fehlt')
    def test_bibtex_through_pandoc(self):
        tmp, base = make_book()
        with tmp:
            f = self.write(base, 'quellen.bib', BIB)
            code, out = run(base, 'import', f, '--apply')
            self.assertEqual(code, 0, out)
            refs = {r['citation-key']: r for r in sources.load_sources(base)}
            self.assertEqual(set(refs), {'muster2020', 'netz'})
            self.assertEqual((refs['muster2020']['id'], refs['muster2020']['type'], refs['muster2020']['publisher-place']),
                             ('src-book-muster2020', 'book', 'Wien'))
            self.assertEqual(refs['netz']['gw']['kind'], 'web')
            self.assertEqual(sources.problems(base), ([], []))

    @unittest.skipUnless(HAS_PANDOC, 'pandoc fehlt')
    def test_ris_reports_what_got_lost(self):
        tmp, base = make_book()
        with tmp:
            f = self.write(base, 'quellen.ris', RIS)
            fmt, entries, losses = sources.read_import(f)
            self.assertEqual(fmt, 'ris')
            has_place = bool(entries[0].get('publisher-place'))
            # P4 (#789): pandoc 3.1.3 verliert den RIS-Ort; die Meldung erscheint genau dann, wenn er fehlt
            self.assertEqual(any('Ort (CY: Wien)' in n for n in losses), not has_place)
            self.assertTrue(all(e['type'] in sources.csl_types() for e in entries))          # misc aus pandoc wird zu einem CSL-Typ
            self.assertEqual(entries[1]['type'], 'webpage')                                  # ELEC, aus dem RIS-Typ abgeleitet
            # Der normalisierte Typ wurde bereits oben geprüft; die Verlustmeldung
            # hängt von der installierten Pandoc-Version ab.
            code, out = run(base, 'import', f)
            self.assertEqual(code, 0)
            self.assertIn('Nichts geschrieben', out)
            if not has_place:
                self.assertIn('⚠ Verlust: „Ein Buch“: Ort (CY: Wien)', out)

    def test_fix_types_without_pandoc(self):
        entries = [{'type': 'misc', 'title': 'Seite'}, {'type': 'misc', 'title': 'Unbekannt'}, {'type': 'book', 'title': 'Buch'}]
        ris = "TY  - ELEC\nTI  - Seite\nER  - \nTY  - XYZ\nTI  - Unbekannt\nER  - \nTY  - BOOK\nTI  - Buch\nER  - \n"
        notes = sources.fix_types('ris', ris, entries)
        self.assertEqual([e['type'] for e in entries], ['webpage', 'document', 'book'])
        self.assertEqual(len(notes), 2)
        self.assertIn('Typ misc ist kein CSL-Typ, gesetzt wurde webpage', notes[0])
        entries = [{'type': 'misc', 'title': 'Norm'}, {'type': 'misc', 'title': 'Anderes'}]
        sources.fix_types('bibtex', '@legislation{stvo,\n  title = {Norm}\n}\n@frei{x,\n  title = {Anderes}\n}\n', entries)
        self.assertEqual([e['type'] for e in entries], ['legislation', 'document'])

    def test_loss_report_for_types_and_fields_without_pandoc(self):
        ris = "TY  - LEGAL\nTI  - Entscheid\nCY  - Graz\nER  - \n"
        notes = sources.import_losses('ris', ris, [{'type': 'document'}])
        self.assertEqual(len(notes), 2)
        self.assertIn('Ort (CY: Graz)', notes[0])
        self.assertIn('Typ LEGAL wurde zu document', notes[1])
        bib = "@legislation{stvo,\n  title = {StVO},\n  address = {Wien},\n  eli = {x}\n}\n"
        notes = sources.import_losses('bibtex', bib, [{'type': 'document'}])
        self.assertTrue(any('Feld address ging bei der Umwandlung verloren' in n for n in notes))
        self.assertTrue(any('@legislation wurde zu document' in n for n in notes))
        self.assertEqual(sources.import_losses('ris', "TY  - BOOK\nTI  - A\nCY  - Wien\nER  - \n", [{'type': 'book', 'publisher-place': 'Wien'}]), [])


if __name__ == '__main__':
    unittest.main()
