"""Hinweisliste je Abschnitt: Format, Fundstelle, Lesen, Zusammenführen (#1031)."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import section_notes as sn  # noqa: E402
import validate_project  # noqa: E402
from render_view import load, section_file  # noqa: E402

SECTION = 'sec-01-01-der-brief-der-sechs-monate'
QUOTE = 'Der Brief lag dort sechs Monate.'


class SectionNotesTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        _, self.config = load(self.base)
        self.section = self.config['structure']['chapters'][0]['sections'][0]
        self.file = self.base / self.section['path']

    def add(self, **kw):
        kw.setdefault('kind', 'note')
        kw.setdefault('text', 'Zahl prüfen')
        kw.setdefault('when', '2026-12-08T08:00:00Z')
        return sn.add(self.base, self.config, '1.1', **kw)

    def edit(self, old, new):
        text = self.file.read_text(encoding='utf-8')
        self.assertIn(old, text)
        self.file.write_text(text.replace(old, new, 1), encoding='utf-8')

    def resolution(self, note):
        return sn.resolve(note.get('anchor'), sn.manuscript(self.base, self.config, SECTION))

    def test_add_records_anchor_without_touching_the_manuscript(self):
        before = self.file.read_text(encoding='utf-8')
        sid, note, created = self.add(quote=QUOTE, author='anna')
        self.assertEqual((sid, created), (SECTION, True))
        self.assertEqual(self.file.read_text(encoding='utf-8'), before)       # Manuskript unverändert
        anchor = note['anchor']
        self.assertEqual(anchor['quote'], QUOTE)
        self.assertEqual(anchor['before'], '')                                  # Absatzanfang
        self.assertTrue(anchor['after'].startswith(' Er wanderte'))
        self.assertEqual(anchor['paragraph'], 3)
        self.assertRegex(anchor['base'], r'^sha256:[0-9a-f]{16}$')
        self.assertEqual((note['kind'], note['state'], note['author']), ('note', 'open', 'anna'))
        self.assertTrue((self.base / 'hinweisliste' / f'{SECTION}.yml').is_file())
        self.assertFalse(validate_project.check_project(self.base))

    def test_section_note_has_no_anchor_and_ids_are_stable_on_retry(self):
        _, first, created = self.add(note_id='hw-0a1b2c3d')
        _, again, created_again = self.add(note_id='hw-0a1b2c3d', text='anderer Text, gleicher Hinweis')
        self.assertTrue(created)
        self.assertFalse(created_again)              # Wiederholen ohne Doppelung
        self.assertEqual(again['text'], 'Zahl prüfen')
        self.assertNotIn('anchor', first)
        self.assertEqual(len(sn.load(self.base, SECTION)['notes']), 1)
        self.assertEqual(sn.resolve(None, '')['status'], 'section')
        with self.assertRaises(sn.NoteError):
            self.add(note_id='hw-zz')

    def test_several_notes_on_the_same_place(self):
        self.add(quote=QUOTE, kind='question', text='Stimmt das?')
        self.add(quote=QUOTE, kind='change_request', text='Kürzer')
        notes = sn.load(self.base, SECTION)['notes']
        self.assertEqual([n['kind'] for n in notes], ['question', 'change_request'])
        self.assertEqual(len({n['id'] for n in notes}), 2)

    def test_add_refuses_unknown_or_ambiguous_quotes_and_bad_input(self):
        with self.assertRaisesRegex(sn.NoteError, 'nicht im Manuskript'):
            self.add(quote='Das steht nirgends')
        with self.assertRaisesRegex(sn.NoteError, 'mehrfach|mal'):
            self.add(quote='Der')
        with self.assertRaises(sn.NoteError):
            self.add(text='  ')
        with self.assertRaises(sn.NoteError):
            self.add(kind='idee')
        self.assertFalse((self.base / 'hinweisliste').exists())

    def test_resolution_found_unchanged_and_after_unrelated_edit(self):
        _, note, _ = self.add(quote=QUOTE)
        resolution = self.resolution(note)
        self.assertEqual((resolution['status'], resolution['paragraph'], resolution['unchanged']), ('found', 3, True))
        self.edit('Auf meinem Küchentisch lag ein Brief.', 'Auf meinem Küchentisch lag ein dicker Brief.')
        resolution = self.resolution(note)
        self.assertEqual((resolution['status'], resolution['unchanged'], resolution['needs_review']), ('found', False, False))

    def test_resolution_check_when_surroundings_changed(self):
        _, note, _ = self.add(quote=QUOTE)
        self.edit(QUOTE + ' Er wanderte', QUOTE + ' Danach wanderte er')
        resolution = self.resolution(note)
        self.assertEqual(resolution['status'], 'check')
        self.assertTrue(resolution['needs_review'])
        self.assertIn('prüfen', sn.describe(resolution))

    def test_resolution_ambiguous_is_never_picked_silently(self):
        _, note, _ = self.add(quote=QUOTE)
        self.edit('Das Formular habe ich schließlich ausgefüllt.', QUOTE + ' Das Formular habe ich schließlich ausgefüllt.')
        self.edit(QUOTE + ' Er wanderte', QUOTE + ' Sie wanderte')           # Umgebung des Originals stimmt nicht mehr
        resolution = self.resolution(note)
        self.assertEqual(resolution['status'], 'ambiguous')
        self.assertEqual(len(resolution['candidates']), 2)
        self.assertIsNone(resolution['paragraph'])

    def test_resolution_context_picks_one_of_several_occurrences(self):
        _, note, _ = self.add(quote=QUOTE)
        self.edit('Das Formular habe ich schließlich ausgefüllt.', QUOTE + ' Das Formular habe ich schließlich ausgefüllt.')
        resolution = self.resolution(note)
        self.assertEqual((resolution['status'], resolution['paragraph']), ('found', 3))

    def test_resolution_changed_wording_offers_a_candidate(self):
        _, note, _ = self.add(quote=QUOTE)
        self.edit('Der Brief lag dort sechs Monate.', 'Der Brief blieb dort ein halbes Jahr liegen.')
        resolution = self.resolution(note)
        self.assertEqual(resolution['status'], 'changed')
        self.assertEqual(resolution['paragraph'], 3)
        self.assertEqual(resolution['current'], 'Der Brief blieb dort ein halbes Jahr liegen.')
        self.assertTrue(resolution['needs_review'])
        # das Skript hat nichts umgehängt
        self.assertEqual(sn.load(self.base, SECTION)['notes'][0]['anchor']['quote'], QUOTE)

    def test_resolution_lost_keeps_the_note(self):
        _, note, _ = self.add(quote=QUOTE)
        text = self.file.read_text(encoding='utf-8')
        start = text.index('Der Brief lag dort')
        end = text.index('Das Formular habe ich')
        self.file.write_text(text[:start] + text[end:], encoding='utf-8')
        resolution = self.resolution(note)
        self.assertEqual(resolution['status'], 'lost')
        notes = sn.load(self.base, SECTION)['notes']
        self.assertEqual([n['id'] for n in notes], [note['id']])           # bleibt erhalten
        item = sn.view(self.base, self.config)[0]
        self.assertIn('bleibt erhalten', sn.format_line(item))

    def test_reanchor_is_explicit_and_recorded(self):
        _, note, _ = self.add(quote=QUOTE)
        self.edit('Der Brief lag dort sechs Monate.', 'Der Brief blieb dort ein halbes Jahr liegen.')
        sn.reanchor(self.base, self.config, note['id'], 'Der Brief blieb dort ein halbes Jahr liegen.',
                    when='2026-12-09T09:00:00Z')
        entry = sn.load(self.base, SECTION)['notes'][0]
        self.assertEqual(entry['anchor']['reviewed'], '2026-12-09T09:00:00Z')
        self.assertEqual(entry['updated'], '2026-12-09T09:00:00Z')
        self.assertEqual(self.resolution(entry)['status'], 'found')
        self.assertFalse(validate_project.check_project(self.base))

    def test_done_and_reopen(self):
        _, note, _ = self.add(kind='change_request', text='Anfang kürzen')
        self.assertEqual(sn.open_counts(self.base, self.config), {SECTION: 1})
        sn.set_state(self.base, self.config, note['id'], 'done', 'Satz gestrichen', '2026-12-09T10:00:00Z')
        entry = sn.load(self.base, SECTION)['notes'][0]
        self.assertEqual((entry['state'], entry['done_at'], entry['done_note']), ('done', '2026-12-09T10:00:00Z', 'Satz gestrichen'))
        self.assertEqual(sn.open_counts(self.base, self.config), {})
        self.assertFalse(validate_project.check_project(self.base))
        sn.set_state(self.base, self.config, note['id'], 'open', when='2026-12-09T11:00:00Z')
        entry = sn.load(self.base, SECTION)['notes'][0]
        self.assertEqual(entry['state'], 'open')
        self.assertNotIn('done_at', entry)
        with self.assertRaises(sn.NoteError):
            sn.set_state(self.base, self.config, 'hw-ffffffff', 'done')

    def test_viewing_never_changes_a_state(self):
        self.add(quote=QUOTE)
        before = (self.base / 'hinweisliste' / f'{SECTION}.yml').read_text(encoding='utf-8')
        sn.view(self.base, self.config)
        sn.format_list(sn.view(self.base, self.config, '1.1', 'open'))
        self.assertEqual((self.base / 'hinweisliste' / f'{SECTION}.yml').read_text(encoding='utf-8'), before)

    def test_merge_keeps_everything_and_newer_state_wins(self):
        a = [{'id': 'hw-00000001', 'kind': 'note', 'text': 'a', 'state': 'open', 'created': '2026-12-01'},
             {'id': 'hw-00000002', 'kind': 'note', 'text': 'b', 'state': 'open', 'created': '2026-12-01'}]
        b = [{'id': 'hw-00000002', 'kind': 'note', 'text': 'b', 'state': 'done', 'created': '2026-12-01',
              'updated': '2026-12-05T10:00:00Z', 'done_at': '2026-12-05T10:00:00Z'},
             {'id': 'hw-00000003', 'kind': 'question', 'text': 'c', 'state': 'open', 'created': '2026-12-02'}]
        merged = sn.merge_notes(a, b)
        self.assertEqual([n['id'] for n in merged], ['hw-00000001', 'hw-00000002', 'hw-00000003'])
        self.assertEqual(merged[1]['state'], 'done')
        self.assertEqual(sn.merge_notes(merged, a), merged)                   # gleiche Kennung ergibt nie eine Doppelung
        self.assertEqual(sn.merge_notes(a, a), a)

    def test_matter_part_has_its_own_list(self):
        config = {'structure': {'chapters': [], 'front_matter': [
            {'id': 'mat-vorwort', 'kind': 'foreword', 'title': 'Vorwort', 'path': 'matter/vorwort.md'}]}}
        self.assertEqual(sn.locate(config, 'mat-vorwort'), 'mat-vorwort')
        self.assertEqual(sn.locate(config, 'Vorwort'), 'mat-vorwort')
        self.assertEqual(sn.path(self.base, 'mat-vorwort').name, 'mat-vorwort.yml')

    def test_validation_reports_problems(self):
        _, note, _ = self.add(quote=QUOTE)
        file = self.base / 'hinweisliste' / f'{SECTION}.yml'
        data = yaml.safe_load(file.read_text(encoding='utf-8'))

        def broken(change, expected):
            copy = json.loads(json.dumps(data))
            change(copy)
            file.write_text(yaml.safe_dump(copy, allow_unicode=True, sort_keys=False), encoding='utf-8')
            errors = sn.problems(self.base, self.config)
            self.assertTrue(any(expected in e for e in errors), (expected, errors))

        broken(lambda d: d['notes'][0].update(kind='idee'), 'kind')
        broken(lambda d: d['notes'][0].update(state='fertig'), 'state')
        broken(lambda d: d['notes'][0].update(text=''), 'text')
        broken(lambda d: d['notes'][0].update(extra=1), 'extra')
        broken(lambda d: d['notes'][0]['anchor'].pop('quote'), 'quote')
        broken(lambda d: d.update(section='sec-gibt-es-nicht'), 'passt nicht zum Dateinamen')
        broken(lambda d: d['notes'].append(dict(d['notes'][0])), 'ID doppelt')
        broken(lambda d: d['notes'][0].update(done_at='2026-12-09'), 'offen, aber')
        file.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
        self.assertEqual(sn.problems(self.base, self.config), [])
        other = self.base / 'hinweisliste' / 'sec-gibt-es-nicht.yml'
        other.write_text(yaml.safe_dump({'format': 1, 'section': 'sec-gibt-es-nicht', 'notes': []}), encoding='utf-8')
        self.assertTrue(any('unbekannt' in e for e in sn.problems(self.base, self.config)))

    def test_unquoted_dates_from_hand_edits_are_read_as_text(self):
        folder = self.base / 'hinweisliste'
        folder.mkdir()
        (folder / f'{SECTION}.yml').write_text(
            'format: 1\nsection: ' + SECTION + '\nnotes:\n  - id: hw-0a0a0a0a\n    kind: note\n    text: von Hand\n'
            '    state: open\n    created: 2026-12-08\n', encoding='utf-8')
        self.assertEqual(sn.problems(self.base, self.config), [])
        self.assertEqual(sn.load(self.base, SECTION)['notes'][0]['created'], '2026-12-08')

    def test_validate_project_reports_note_problems(self):
        folder = self.base / 'hinweisliste'
        folder.mkdir()
        (folder / f'{SECTION}.yml').write_text('format: 1\nsection: ' + SECTION + '\nnotes: [{id: x}]\n', encoding='utf-8')
        errors = validate_project.check_project(self.base)
        self.assertTrue(any('hinweisliste' in e for e in errors), errors)

    def test_documented_example_matches_the_schema(self):
        doc = (ROOT / 'docs/DATA-MODEL.md').read_text(encoding='utf-8')
        block = doc.split('## Hinweisliste je Abschnitt (#1031)', 1)[1].split('```yaml\n', 1)[1].split('```', 1)[0]
        data = sn._plain(yaml.safe_load(block))
        self.assertEqual(list(sn._validator().iter_errors(data)), [])
        self.assertEqual(data['notes'][0]['anchor']['after'][:4], ' Er ')

    def test_command_line(self):
        def run(*args):
            r = subprocess.run([sys.executable, str(ROOT / 'scripts/section_notes.py'), *args], capture_output=True, text=True)
            return r

        r = run(str(self.base), 'add', '1.1', '--kind', 'question', '--text', 'Stimmt das?', '--quote', QUOTE)
        self.assertEqual(r.returncode, 0, r.stderr)
        note_id = r.stdout.split()[0]
        r = run(str(self.base), 'list', '1.1', '--open')
        self.assertIn(f'☐ {note_id} Frage: Stimmt das?', r.stdout)
        self.assertIn(f'Stelle: „{QUOTE}“', r.stdout)
        data = json.loads(run(str(self.base), 'list', '--json').stdout)
        self.assertEqual((data[0]['note']['id'], data[0]['resolution']['status']), (note_id, 'found'))
        self.assertIn('1 offene Hinweise in 1 Abschnitten', run(str(self.base), 'list', '--count').stdout)
        self.assertEqual(run(str(self.base), 'done', note_id, '--note', 'geklärt').returncode, 0)
        self.assertIn('Keine offenen Hinweise', run(str(self.base), 'list', '--count').stdout)
        self.assertEqual(run(str(self.base), 'done', 'hw-ffffffff').returncode, 1)
        # merge
        folder = self.base / 'hinweisliste'
        a, b = folder / f'{SECTION}.yml', Path(self.base) / 'andere.yml'
        other = yaml.safe_load(a.read_text(encoding='utf-8'))
        other['notes'] = [{'id': 'hw-12345678', 'kind': 'note', 'text': 'neu', 'state': 'open', 'created': '2026-12-10'}]
        b.write_text(yaml.safe_dump(other, allow_unicode=True), encoding='utf-8')
        merged = yaml.safe_load(run('merge', str(a), str(b)).stdout)
        self.assertEqual([n['id'] for n in merged['notes']], [note_id, 'hw-12345678'])
        head, *_ = section_file(self.base, self.section)
        self.assertEqual(head['status'], 'writing')


if __name__ == '__main__':
    unittest.main()
