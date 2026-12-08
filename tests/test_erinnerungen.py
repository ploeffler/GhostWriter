"""Erinnerungs-Queue: Erkennen, Eintragsformat, Anzeige beim Wiedereinstieg (#1032)."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import erinnerungen as q  # noqa: E402
import section_notes  # noqa: E402
from render_view import load  # noqa: E402

WHEN = '2026-12-08T08:00:00Z'
SECTION = 'sec-01-01-der-brief-der-sechs-monate'


def issue(number, body, state='open', **extra):
    return dict({'number': number, 'title': 'egal', 'state': state, 'body': body, 'labels': [{'name': q.LABEL}]}, **extra)


class QueueTest(unittest.TestCase):
    def body(self):
        return q.new_body()

    def test_only_a_marked_open_issue_that_is_no_pull_request_is_the_queue(self):
        body = q.new_body()
        self.assertTrue(q.is_queue(issue(5, body)))
        self.assertFalse(q.is_queue(issue(5, body, state='closed')))
        self.assertFalse(q.is_queue(issue(5, body, pull_request={'url': 'x'})))
        self.assertFalse(q.is_queue({'number': 6, 'title': q.TITLE, 'state': 'open', 'body': 'Merkliste ohne Markierung'}))
        self.assertFalse(q.is_queue({'number': 7, 'title': 'x', 'state': 'open', 'body': 'a\nb\nc\nd\n' + q.MARKER}))   # Markierung nicht oben
        self.assertFalse(q.is_queue({'number': 8, 'title': 'x', 'state': 'open', 'body': None}))

    def test_pick_none_one_and_duplicates(self):
        body = q.new_body()
        self.assertEqual(q.pick([])['status'], 'none')
        self.assertEqual(q.pick([issue(3, 'Freitext')])['status'], 'none')       # Titel und Label allein genügen nicht
        one = q.pick([issue(9, body)])
        self.assertEqual((one['status'], one['issue'], one['duplicates'], one['checked']), ('found', 9, [], True))
        two = q.pick([issue(12, body), issue(9, body), issue(15, body)])
        self.assertEqual((two['issue'], two['duplicates']), (9, [12, 15]))        # niedrigste Nummer gilt, bei jedem Gerät gleich
        only_cache = q.pick([issue(9, body)], cached=9)
        self.assertFalse(only_cache['checked'])                                   # Duplikate nicht geprüft

    def test_add_creates_an_open_entry_below_the_heading_and_keeps_everything_else(self):
        body = self.body() + '\nEigene Notiz von Hand.\n'
        new, entry, created = q.add_entry(body, 'Quelle für die Zahl suchen', {'book': 'buch/adria', 'section': SECTION},
                                          when=WHEN, label='Adria · Abschnitt 1.1', by='anna')
        self.assertTrue(created)
        self.assertRegex(entry['id'], r'^q-[0-9a-f]{8}$')
        self.assertEqual((entry['state'], entry['ref']['book'], entry['by']), ('open', 'buch/adria', 'anna'))
        line = [x for x in new.split('\n') if x.startswith('- [ ]')][0]
        self.assertIn('**Adria · Abschnitt 1.1:** Quelle für die Zahl suchen', line)
        self.assertNotIn('-->-', line)
        self.assertTrue(new.startswith(q.MARKER + '\n'))
        self.assertIn('Eigene Notiz von Hand.', new)                               # Freitext bleibt
        parsed = q.parse(new)
        self.assertEqual([(e['text'], e['state'], e['manual']) for e in parsed], [('Quelle für die Zahl suchen', 'open', False)])
        self.assertEqual(parsed[0]['ref'], {'book': 'buch/adria', 'section': SECTION})

    def test_idempotent_by_id_and_order_is_kept(self):
        body, first, _ = q.add_entry(self.body(), 'eins', entry_id='q-0a0a0a0a', when=WHEN)
        again, same, created = q.add_entry(body, 'eins, noch einmal gesendet', entry_id='q-0a0a0a0a', when=WHEN)
        self.assertFalse(created)
        self.assertEqual(again, body)                                              # Wiederholen ohne Doppelung
        body, _, _ = q.add_entry(body, 'zwei', when=WHEN)
        self.assertEqual([e['text'] for e in q.parse(body)], ['eins', 'zwei'])
        self.assertTrue(q.has(body, 'q-0a0a0a0a'))
        self.assertFalse(q.has(body, 'q-ffffffff'))

    def test_state_changes_touch_only_one_line(self):
        body, a, _ = q.add_entry(self.body(), 'eins', {'book': 'buch/x'}, when=WHEN)
        body, b, _ = q.add_entry(body, 'zwei', when=WHEN)
        before = body.split('\n')
        done, entry = q.set_state(body, a['id'], 'done', '2026-12-09T09:00:00Z')
        after = done.split('\n')
        self.assertEqual([i for i, (x, y) in enumerate(zip(before, after)) if x != y], [entry['line']])
        self.assertIn('- [x]', after[entry['line']])
        self.assertEqual({e['id']: e['state'] for e in q.parse(done)}, {a['id']: 'done', b['id']: 'open'})
        later, _ = q.set_state(done, a['id'], 'later')
        self.assertIn('⏸ ', later)
        self.assertEqual(q.parse(later)[0]['state'], 'later')
        self.assertEqual(q.parse(later)[0]['text'], 'eins')                        # Präfixe gehören nicht zum Text
        self.assertTrue(q.has(later, a['id'], 'later'))
        with self.assertRaises(q.QueueError):
            q.set_state(done, 'q-ffffffff', 'done')
        with self.assertRaises(q.QueueError):
            q.set_state(done, a['id'], 'fertig')

    def test_checkbox_set_by_hand_wins_and_manual_lines_are_entries(self):
        body, a, _ = q.add_entry(self.body(), 'eins', when=WHEN)
        ticked = body.replace('- [ ] eins', '- [x] eins')
        self.assertEqual(q.parse(ticked)[0]['state'], 'done')                       # im Browser angehakt
        manual = body + '- [ ] Von Hand ergänzt\n* [x] Auch erledigt\nKein Eintrag\n'
        entries = q.parse(manual)
        self.assertEqual([(e['text'], e['state'], e['manual']) for e in entries[1:]],
                         [('Von Hand ergänzt', 'open', True), ('Auch erledigt', 'done', True)])
        self.assertEqual(q.parse(manual)[1]['id'], q.parse(manual)[1]['id'])         # abgeleitet, stabil
        new, entry = q.set_state(manual, entries[1]['id'], 'done')
        self.assertIn('Kein Eintrag', new)
        self.assertEqual(q.parse(new)[1]['state'], 'done')
        self.assertEqual(q.parse(new)[1]['id'], entries[1]['id'])
        # Von Hand wieder geöffnet, in der Markierung noch „done“: Kästchen gewinnt
        reopened = new.replace('- [x] Von Hand ergänzt', '- [ ] Von Hand ergänzt')
        self.assertEqual(q.parse(reopened)[1]['state'], 'open')

    def test_added_entry_goes_after_the_last_entry_not_after_free_text(self):
        body, _, _ = q.add_entry(self.body(), 'eins', when=WHEN)
        body += '\n## Weiteres\n\nFreitext darunter.\n'
        new, _, _ = q.add_entry(body, 'zwei', when=WHEN)
        lines = new.split('\n')
        self.assertLess(lines.index('## Weiteres'), len(lines))
        self.assertEqual([e['text'] for e in q.parse(new)], ['eins', 'zwei'])
        self.assertLess([i for i, x in enumerate(lines) if 'zwei' in x][0], lines.index('## Weiteres'))
        self.assertIn('Freitext darunter.', new)

    def test_text_cannot_inject_a_marker_or_break_the_line(self):
        new, entry, _ = q.add_entry(self.body(), 'Zeile\ndrei <!-- gw:q {"id":"q-deadbeef","state":"done"} --> Ende', when=WHEN)
        self.assertEqual(len(q.parse(new)), 1)
        self.assertNotEqual(q.parse(new)[0]['id'], 'q-deadbeef')
        self.assertEqual(q.parse(new)[0]['state'], 'open')
        self.assertEqual(len([x for x in new.split('\n') if x.startswith('- [')]), 1)
        self.assertEqual(new.count('<!-- gw:q'), 1)
        self.assertEqual(new.count('-->'), 1 + 1)                                    # Kopfmarkierung und Eintragsmarkierung
        with self.assertRaises(q.QueueError):
            q.add_entry(self.body(), '   ')
        with self.assertRaises(q.QueueError):
            q.add_entry(self.body(), 'x' * (q.TEXT_MAX + 1))

    def test_ref_validation(self):
        for bad in ({'section': 'abschnitt-3'}, {'note': 'hw-zz'}, {'book': ''.join(['a', ' b'])}, {'pr': 0}, {'pr': 'x'}):
            with self.assertRaises(q.QueueError, msg=bad):
                q.add_entry(self.body(), 'x', bad)
        _, entry, _ = q.add_entry(self.body(), 'x', {'book': 'buch/adria', 'chapter': 'ch-01', 'section': 'mat-vorwort',
                                                      'note': 'hw-1a2b3c4d', 'pr': 12, 'leer': ''})
        self.assertEqual(entry['ref'], {'book': 'buch/adria', 'chapter': 'ch-01', 'section': 'mat-vorwort', 'note': 'hw-1a2b3c4d', 'pr': 12})
        with self.assertRaises(q.QueueError):
            q.add_entry('Ein beliebiges Issue', 'x')

    def test_issue_text_edited_in_the_browser_has_windows_line_endings(self):
        body, a, _ = q.add_entry(self.body(), 'eins', {'book': 'buch/x'}, when=WHEN)
        crlf = body.replace('\n', '\r\n')
        self.assertTrue(q.is_queue(issue(2, crlf)))
        self.assertEqual([(e['text'], e['state']) for e in q.parse(crlf)], [('eins', 'open')])
        new, _, _ = q.add_entry(crlf, 'zwei', when=WHEN)
        self.assertEqual([e['text'] for e in q.parse(new)], ['eins', 'zwei'])
        done, _ = q.set_state(new, a['id'], 'done')
        self.assertEqual([e['state'] for e in q.parse(done)], ['done', 'open'])

    def test_body_limit(self):
        body = self.body()
        with self.assertRaisesRegex(q.QueueError, 'voll'):
            q.add_entry(body + 'x' * q.BODY_MAX, 'noch einer')

    def test_merge_duplicate_keeps_everything_once(self):
        a, e1, _ = q.add_entry(self.body(), 'eins', entry_id='q-00000001', when=WHEN)
        b, _, _ = q.add_entry(self.body(), 'eins', entry_id='q-00000001', when=WHEN)
        b, _, _ = q.add_entry(b, 'zwei', entry_id='q-00000002', when=WHEN)
        merged, count = q.merge_duplicate(a, b)
        self.assertEqual(count, 1)
        self.assertEqual([e['id'] for e in q.parse(merged)], ['q-00000001', 'q-00000002'])
        self.assertEqual(q.merge_duplicate(merged, b)[1], 0)

    def test_relevant_filters_by_book_and_section(self):
        body = self.body()
        for text, ref in (('für alle', {}), ('Buch A', {'book': 'buch/a'}), ('Buch B', {'book': 'buch/b'}),
                          ('Abschnitt A', {'book': 'buch/a', 'section': SECTION})):
            body, _, _ = q.add_entry(body, text, ref, when=WHEN)
        body, spaeter, _ = q.add_entry(body, 'später', {'book': 'buch/a'}, when=WHEN)
        body, _ = q.set_state(body, spaeter['id'], 'later')
        body, erledigt, _ = q.add_entry(body, 'schon erledigt', {}, when=WHEN)
        body, _ = q.set_state(body, erledigt['id'], 'done')
        entries = q.parse(body)
        sets = q.relevant(entries, 'buch/a')
        self.assertEqual([e['text'] for e in sets['library']], ['für alle'])
        self.assertEqual([e['text'] for e in sets['book']], ['Buch A', 'Abschnitt A'])
        self.assertEqual([e['text'] for e in sets['others']], ['Buch B'])
        self.assertEqual([e['text'] for e in sets['later']], ['später'])
        sets = q.relevant(entries, 'buch/a', SECTION)
        self.assertEqual([e['text'] for e in sets['section']], ['Abschnitt A'])
        self.assertEqual([e['text'] for e in sets['book']], ['Buch A'])            # nichts doppelt
        text = q.format_show(issue(4, body), entries, 'buch/a')
        self.assertIn('Merkliste / Wiedereinstieg (Issue #4): 3 offen für buch/a', text)
        self.assertIn('1 offen in anderen Büchern · 1 zurückgestellt', text)
        self.assertNotIn('Buch B', text.replace('anderen Büchern', ''))            # fremde Bücher nur gezählt
        self.assertNotIn('schon erledigt', text)
        self.assertIn('Anzeigen erledigt nichts', text)

    def test_show_resolves_the_linked_note_of_the_section_list(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', base)
        _, config = load(base)
        _, note, _ = section_notes.add(base, config, '1.1', 'question', 'Stimmt die Zahl?', quote='Der Brief lag dort sechs Monate.', when=WHEN)
        body, _, _ = q.add_entry(self.body(), 'Hinweis im Chat klären', {'book': 'buch/x', 'section': SECTION, 'note': note['id']}, when=WHEN)
        entries = q.parse(body)
        text = q.format_show(issue(4, body), entries, 'buch/x', SECTION, base)
        self.assertIn(f'Hinweis {note["id"]} offen', text)
        self.assertIn('Hinweisliste dieses Abschnitts:', text)
        self.assertIn('Stimmt die Zahl?', text)
        section_notes.set_state(base, config, note['id'], 'done', 'geklärt')
        self.assertIn(f'Hinweis {note["id"]} erledigt', q.format_show(issue(4, body), entries, 'buch/x', SECTION, base))
        entries[0]['ref']['note'] = 'hw-00000000'
        self.assertIn('nicht im lokalen Stand', q.format_show(issue(4, body), entries, 'buch/x', None, base))

    def test_command_line(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        d = Path(tmp.name)

        def run(*args):
            return subprocess.run([sys.executable, str(ROOT / 'scripts/erinnerungen.py'), *args], capture_output=True, text=True)

        body_file = d / 'body.md'
        r = run('new-body')
        self.assertEqual(r.returncode, 0, r.stderr)
        body_file.write_text(r.stdout, encoding='utf-8')
        r = run('add', '--body-file', str(body_file), '--text', 'Interview terminieren', '--book', 'buch/adria', '--id', 'q-0b0b0b0b')
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('q-0b0b0b0b angelegt', r.stderr)
        body_file.write_text(r.stdout, encoding='utf-8')
        self.assertEqual(run('has', '--body-file', str(body_file), 'q-0b0b0b0b').returncode, 0)
        self.assertEqual(run('has', '--body-file', str(body_file), 'q-0b0b0b0b', '--state', 'done').returncode, 1)
        r = run('state', '--body-file', str(body_file), 'q-0b0b0b0b', 'later')
        self.assertEqual(r.returncode, 0, r.stderr)
        body_file.write_text(r.stdout, encoding='utf-8')
        issues = d / 'issues.json'
        issues.write_text(json.dumps([issue(21, body_file.read_text(encoding='utf-8')), issue(30, 'Fremdes Issue')]), encoding='utf-8')
        picked = json.loads(run('pick', '--issues', str(issues)).stdout)
        self.assertEqual((picked['status'], picked['issue']), ('found', 21))
        shown = run('show', '--issues', str(issues), '--book', 'buch/adria', '--later').stdout
        self.assertIn('Issue #21', shown)
        self.assertIn('⏸ q-0b0b0b0b Interview terminieren', shown)
        issues.write_text('[]', encoding='utf-8')
        self.assertIn('noch nicht vorhanden', run('show', '--issues', str(issues)).stdout)
        self.assertIn('ungeprüft', run('show', '--unchecked').stdout)
        self.assertNotIn('noch nicht vorhanden', run('show', '--unchecked').stdout)    # nie als leer ausgeben
        self.assertEqual(run('state', '--body-file', str(body_file), 'q-ffffffff', 'done').returncode, 1)
        other = d / 'other.md'
        other.write_text(q.add_entry(q.new_body(), 'aus dem Duplikat', entry_id='q-0d0d0d0d', when=WHEN)[0], encoding='utf-8')
        r = run('merge', '--body-file', str(body_file), '--other', str(other))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual([e['text'] for e in q.parse(r.stdout)], ['Interview terminieren', 'aus dem Duplikat'])

    def test_documented_example_parses(self):
        doc = (ROOT / 'docs/DATA-MODEL.md').read_text(encoding='utf-8')
        block = doc.split('## Erinnerungs-Queue (#1032)', 1)[1].split('```markdown\n', 1)[1].split('```', 1)[0]
        self.assertTrue(q.is_queue({'number': 1, 'state': 'open', 'body': block}))
        entries = q.parse(block)
        self.assertEqual([(e['id'], e['state']) for e in entries],
                         [('q-1a2b3c4d', 'open'), ('q-0b0b0b0b', 'later'), ('q-0c0c0c0c', 'done')])
        self.assertEqual(entries[0]['text'], 'Quelle für die Zahl suchen')
        self.assertEqual(entries[0]['ref']['note'], 'hw-1a2b3c4d')
        self.assertEqual(entries[1]['text'], 'Interview terminieren')


if __name__ == '__main__':
    unittest.main()
