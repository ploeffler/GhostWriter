"""#1030 (Q160): Notizen am übernommenen Änderungspaket lesen. Nur Attrappen, kein Netz."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import merge_notes as mn  # noqa: E402

NOTE = f'{mn.MARKER}\n**Schlagwörter:** Text geändert, Bitte prüfen\n\nÜbergänge geändert.\nBitte im Chat prüfen.'
# Genau dieser Text kommt aus mergeNoteBody (apps/shared/s15-ki-laeufe.js); der Web-Test
# apps/web/tests/merge-entwurf.test.cjs prüft dieselbe Zeichenfolge, damit Schreiber und Leser zusammenpassen.
WEB_NOTE = ('<!-- gw-merge-note -->\n**Bemerkung zur Übernahme**\n\n**Schlagwörter:** Text geändert · Bitte prüfen\n\n'
            '**Bemerkung:**\n\n> Übergänge geändert.\n> Bitte im Chat prüfen.\n')


class MergeNotesTest(unittest.TestCase):
    def test_parse_multiline_and_tags(self):
        n = mn.parse_note(NOTE)
        self.assertEqual(n['tags'], ['Text geändert', 'Bitte prüfen'])
        self.assertEqual(n['note'], 'Übergänge geändert.\nBitte im Chat prüfen.')

    def test_parse_web_format(self):
        n = mn.parse_note(WEB_NOTE)
        self.assertEqual(n['tags'], ['Text geändert', 'Bitte prüfen'], 'Schlagwörter sind durch „ · “ getrennt')
        self.assertEqual(n['note'], 'Übergänge geändert.\nBitte im Chat prüfen.', 'Überschriften und Zitatzeichen fallen weg')

    def test_parse_web_format_only_note_or_only_tags(self):
        only_note = '<!-- gw-merge-note -->\n**Bemerkung zur Übernahme**\n\n**Bemerkung:**\n\n> Ein Satz.\n'
        self.assertEqual(mn.parse_note(only_note), {'tags': [], 'note': 'Ein Satz.'})
        only_tags = '<!-- gw-merge-note -->\n**Bemerkung zur Übernahme**\n\n**Schlagwörter:** Bitte prüfen\n'
        self.assertEqual(mn.parse_note(only_tags), {'tags': ['Bitte prüfen'], 'note': ''})

    def test_web_format_keeps_blank_lines(self):
        body = '<!-- gw-merge-note -->\n**Bemerkung zur Übernahme**\n\n**Bemerkung:**\n\n> Absatz eins.\n\n> Absatz zwei.\n'
        self.assertEqual(mn.parse_note(body)['note'], 'Absatz eins.\n\nAbsatz zwei.')

    def test_only_tags_or_only_note(self):
        self.assertEqual(mn.parse_note(f'{mn.MARKER}\n**Schlagwörter:** Bitte prüfen')['note'], '')
        self.assertEqual(mn.parse_note(f'{mn.MARKER}\nNur Text')['tags'], [])

    def test_other_comments_ignored(self):
        self.assertIsNone(mn.parse_note('Gefällt mir'))
        self.assertIsNone(mn.parse_note(None))

    def test_last_note_wins(self):
        c = [{'body': f'{mn.MARKER}\nalt'}, {'body': 'x'}, {'body': f'{mn.MARKER}\nneu'}]
        self.assertEqual(mn.latest_note(c)['note'], 'neu')

    def test_collect_newest_first_and_skips_unmerged(self):
        pulls = [{'number': 1, 'title': 'A', 'merged_at': '2026-12-01T00:00:00Z'},
                 {'number': 2, 'title': 'B', 'merged_at': '2026-12-05T00:00:00Z'},
                 {'number': 3, 'title': 'C', 'merged_at': None},
                 {'number': 4, 'title': 'D', 'merged_at': '2026-12-06T00:00:00Z'}]
        comments = {1: [{'body': NOTE}], 2: [{'body': f'{mn.MARKER}\nZwei'}], 3: [{'body': NOTE}], 4: []}
        out = mn.collect(pulls, lambda n: comments[n])
        self.assertEqual([o['number'] for o in out], [2, 1])

    def test_render(self):
        self.assertIn('keine', mn.render([]).lower())
        text = mn.render([{'number': 7, 'title': 'T', 'tags': ['Bitte prüfen'], 'note': 'a\nb'}])
        self.assertIn('#7 T (Bitte prüfen)', text)
        self.assertIn('  > b', text)


if __name__ == '__main__':
    unittest.main()
