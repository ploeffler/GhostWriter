"""Feedback aus E-Mail-Stapeln: Erkennen, Entdoppeln und Befunde (#657)."""
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import feedback_mail  # noqa: E402

QUOTE = 'Räum doch einfach auf.'
TEXT = 'Diese Stelle wirkt auf mich zu hart.'


class FeedbackMailTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        self.config = yaml.safe_load((self.base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        self.config['feedback'] = {
            'modus': 'kennung',
            'mail': {
                'label': 'GhostWriter/ADHS',
                'subject_terms': ['Rückmeldung'],
                'recipients': ['autor+adhs@example.org'],
                'readers': {
                    'anna@example.org': 'AB',
                    'Bert': 'CD',
                    feedback_mail.fingerprint('eva@example.org'): 'EF',
                },
            },
        }
        (self.base / 'ghostwriter.yml').write_text(
            yaml.safe_dump(self.config, allow_unicode=True, sort_keys=False), encoding='utf-8')

    def message(self, mid, **fields):
        out = {'id': mid, 'date': '2026-12-14', 'from': 'unbekannt@example.org', 'to': ['x@example.org']}
        out.update(fields)
        return out

    def batch(self):
        return [
            self.message('mail-1', label=['GhostWriter/ADHS'], subject='Kapitel 1',
                         **{'from': 'anna@example.org'}, items=[{'text': TEXT, 'quote': QUOTE, 'kind': 'ton'}]),
            self.message('mail-2', subject='Rückmeldung zum Buch', **{'from': 'Bert'},
                         items=[{'text': TEXT, 'quote': QUOTE}]),
            self.message('mail-3', subject='Hallo', to=['autor+adhs@example.org'],
                         **{'from': 'eva@example.org'}, text='Im ganzen Buch bitte weniger Fachbegriffe.'),
            self.message('mail-4', subject='Newsletter', text='Nichts mit dem Buch zu tun.'),
        ]

    def test_ingest_recognizes_three_routes_and_groups_topic(self):
        result = feedback_mail.ingest(self.base, self.config, self.batch(), date='2026-12-14')
        self.assertEqual((result['mails'], result['neu'], result['doppelt'], result['nicht_zugeordnet']), (4, 3, 0, 1))
        self.assertEqual((result['rueckmeldungen'], result['zugeordnet'], result['buchweit'], result['unklar']),
                         (3, 2, 1, 0))
        self.assertEqual((result['befunde'], result['themen']), (2, 1))
        data = yaml.safe_load((self.base / 'editorial/feedback-2026-12-14.yml').read_text(encoding='utf-8'))
        self.assertEqual(len(data['befunde']), 2)
        topic = data['befunde'][0]
        self.assertEqual(topic['abschnitt'], 'sec-01-02-die-etiketten-die-wir-kennen')
        self.assertEqual(topic['alt'], QUOTE)
        self.assertEqual(topic['nenner'], 2)
        self.assertEqual(topic['gegenleser'], 'AB, CD')
        self.assertIn('leser:AB, mail 2026-12-14', topic['quelle'])
        self.assertIn('leser:CD, mail 2026-12-14', topic['quelle'])
        self.assertEqual(data['befunde'][1]['abschnitt'], 'book')
        self.assertTrue((self.base / data['bericht']).is_file())

    def test_second_ingest_creates_no_duplicates(self):
        feedback_mail.ingest(self.base, self.config, self.batch(), date='2026-12-14')
        before = (self.base / 'editorial/feedback-2026-12-14.yml').read_text(encoding='utf-8')
        result = feedback_mail.ingest(self.base, self.config, self.batch(), date='2026-12-14')
        after = (self.base / 'editorial/feedback-2026-12-14.yml').read_text(encoding='utf-8')
        self.assertEqual((result['neu'], result['doppelt'], result['nicht_zugeordnet']), (0, 3, 1))
        self.assertEqual(before, after)

    def test_inbox_keeps_no_addresses_or_mail_text(self):
        feedback_mail.ingest(self.base, self.config, self.batch(), date='2026-12-14')
        inbox = (self.base / feedback_mail.INBOX).read_text(encoding='utf-8')
        self.assertNotIn('anna@example.org', inbox)
        self.assertNotIn('Bert', inbox)
        self.assertNotIn('eva@example.org', inbox)
        self.assertNotIn(TEXT, inbox)
        data = yaml.safe_load(inbox)
        self.assertEqual(data['format'], 'gwfm1')
        self.assertEqual(data['messages']['mail-1']['leser'], 'AB')
        self.assertEqual(len(data['messages']), 3)

    def test_later_reader_merges_into_existing_topic(self):
        first = self.message('mail-1', label=['GhostWriter/ADHS'], **{'from': 'anna@example.org'},
                             items=[{'text': TEXT, 'quote': QUOTE, 'kind': 'ton'}])
        feedback_mail.ingest(self.base, self.config, [first], date='2026-12-14')
        later = self.message('mail-7', label=['GhostWriter/ADHS'], **{'from': 'Bert'},
                             items=[{'text': TEXT, 'quote': QUOTE}])
        result = feedback_mail.ingest(self.base, self.config, [later], date='2026-12-14')
        self.assertEqual((result['neu'], result['befunde'], result['themen']), (1, 1, 1))
        data = yaml.safe_load((self.base / 'editorial/feedback-2026-12-14.yml').read_text(encoding='utf-8'))
        self.assertEqual(data['befunde'][0]['nenner'], 2)
        self.assertEqual(data['befunde'][0]['gegenleser'], 'AB, CD')
        inbox = yaml.safe_load((self.base / feedback_mail.INBOX).read_text(encoding='utf-8'))
        self.assertEqual(inbox['messages']['mail-7']['befunde'], ['feedback-2026-12-14.yml#b-001'])

    def test_empty_items_fall_back_to_text(self):
        message = self.message('mail-8', label=['GhostWriter/ADHS'], **{'from': 'anna@example.org'},
                               items=[], text='Im ganzen Buch bitte weniger Fachbegriffe.')
        result = feedback_mail.ingest(self.base, self.config, [message], date='2026-12-14')
        self.assertEqual((result['rueckmeldungen'], result['buchweit']), (1, 1))

    def test_checkout_code_recognizes_message(self):
        (self.base / 'checkouts.yml').write_text(
            yaml.safe_dump({'checkouts': [{'id': 'GW-ABCD'}]}, allow_unicode=True), encoding='utf-8')
        message = self.message('mail-9', **{'from': 'unbekannt@example.org'},
                               text='Rückmeldung zu GW-ABCD: Bitte im ganzen Buch kürzere Sätze.')
        result = feedback_mail.ingest(self.base, self.config, [message], date='2026-12-14')
        self.assertEqual((result['neu'], result['nicht_zugeordnet'], result['buchweit']), (1, 0, 1))

    def test_dry_run_writes_nothing(self):
        result = feedback_mail.ingest(self.base, self.config, self.batch(), date='2026-12-14', dry_run=True)
        self.assertTrue(result['dry_run'])
        self.assertFalse((self.base / 'editorial/feedback-2026-12-14.yml').exists())
        self.assertFalse((self.base / feedback_mail.INBOX).exists())

    def test_explicit_section_wins_and_unknown_quote_is_bookwide(self):
        batch = [self.message('mail-5', label=['GhostWriter/ADHS'], **{'from': 'anna@example.org'},
                              items=[{'text': 'Bitte prüfen.', 'section': '1.2', 'quote': 'nicht im Text'}]),
                 self.message('mail-6', label=['GhostWriter/ADHS'], **{'from': 'anna@example.org'},
                              items=[{'text': 'Allgemein.', 'quote': 'nicht im Text'}])]
        result = feedback_mail.ingest(self.base, self.config, batch, date='2026-12-15')
        self.assertEqual((result['zugeordnet'], result['buchweit'], result['unklar']), (1, 1, 2))
        data = yaml.safe_load((self.base / 'editorial/feedback-2026-12-15.yml').read_text(encoding='utf-8'))
        self.assertEqual(data['befunde'][0]['abschnitt'], 'sec-01-02-die-etiketten-die-wir-kennen')
        self.assertNotIn('alt', data['befunde'][0])
        self.assertEqual(data['befunde'][1]['abschnitt'], 'book')

    def test_fingerprint_and_problems(self):
        self.assertTrue(feedback_mail.fingerprint('EVA@example.org').startswith('sha256:'))
        errors, _ = feedback_mail.problems(self.base, self.config)
        self.assertEqual(errors, [])
        self.config['feedback']['mail']['readers']['x@example.org'] = 'zu lang und mit Leerzeichen'
        errors, _ = feedback_mail.problems(self.base, self.config)
        self.assertTrue(any('Kürzel' in error for error in errors))

    def test_inbox_schema_is_checked(self):
        inbox = self.base / feedback_mail.INBOX
        inbox.parent.mkdir(parents=True, exist_ok=True)
        inbox.write_text('format: falsch\nmessages: {}\n', encoding='utf-8')
        errors, _ = feedback_mail.problems(self.base, self.config)
        self.assertTrue(any('feedback-eingang.yml' in error for error in errors))

    def test_load_messages_accepts_list_and_object(self):
        path = Path(self.base) / 'stapel.json'
        path.write_text(json.dumps({'messages': self.batch()}), encoding='utf-8')
        self.assertEqual(len(feedback_mail.load_messages(path)), 4)
        path.write_text(json.dumps(self.batch()), encoding='utf-8')
        self.assertEqual(len(feedback_mail.load_messages(path)), 4)


if __name__ == '__main__':
    unittest.main()
