"""Leser-Feedback aus dem gedruckten Buch: Kennung GWF1 (#1073) und Fußzeile (#1074)."""
import importlib.util
import random
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import build_edition  # noqa: E402
import feedback  # noqa: E402


class FeedbackTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        self.config = yaml.safe_load((self.base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        self.config['project']['current_edition'] = 1
        self.config['feedback'] = {'modus': 'kennung', 'code': 'text'}
        (self.base / 'ghostwriter.yml').write_text(
            yaml.safe_dump(self.config, allow_unicode=True, sort_keys=False), encoding='utf-8')

    def sync(self, auflage=None, seed=1):
        return feedback.sync(self.base, self.config, auflage=auflage, today='2026-12-14',
                             rng=random.Random(seed).choice)

    def test_checksum_and_example(self):
        self.assertEqual(feedback.checksum('K7F3Q9'), 'M')
        self.assertEqual(feedback.kennung('K7F3Q9'), 'GWF1-K7F3Q9M')
        self.assertEqual(feedback.checksum('234567'), 'N')

    def test_check_accepts_with_and_without_prefix(self):
        self.assertTrue(feedback.check('GWF1-K7F3Q9M')['ok'])
        self.assertTrue(feedback.check('K7F3Q9M')['ok'])
        self.assertTrue(feedback.check('gwf1-k7f3q9m')['ok'])

    def test_check_suggests_correction_for_misreading(self):
        for text, expected in (('GWF1-K7F3O9M', 'GWF1-K7F3Q9M'),
                               ('GWF1-K7F309M', 'GWF1-K7F3Q9M'),
                               ('GWF1-K7F3Q9X', 'GWF1-K7F3Q9M')):
            result = feedback.check(text)
            self.assertFalse(result['ok'])
            self.assertEqual(result['vorschlaege'][0], expected)

    def test_check_rejects_wrong_length(self):
        self.assertFalse(feedback.check('GWF1-K7F3')['ok'])

    def test_sync_creates_one_id_per_chapter(self):
        result = self.sync()
        self.assertEqual(result['auflage'], 1)
        self.assertEqual(len(result['created']), 11)
        data = feedback.load_ids(self.base)
        self.assertEqual(data['format'], 'gwf1')
        self.assertEqual(len(data['ids']), 11)
        for number, entry in enumerate(data['ids'].values(), start=1):
            self.assertEqual(entry['auflage'], 1)
            self.assertEqual(entry['kapitel'], number)
            self.assertEqual(entry['erzeugt'], '2026-12-14')
            self.assertTrue(entry['kapitel_id'])

    def test_sync_never_changes_existing_ids(self):
        first = self.sync()
        before = (self.base / feedback.FILE).read_text(encoding='utf-8')
        second = self.sync(seed=9)
        after = (self.base / feedback.FILE).read_text(encoding='utf-8')
        self.assertEqual(second['created'], [])
        self.assertEqual(before, after)
        self.assertEqual(first['ids'], second['ids'])

    def test_new_edition_gets_new_ids_and_keeps_old_ones(self):
        first = self.sync(auflage=1)
        second = self.sync(auflage=2, seed=2)
        self.assertEqual(len(second['created']), 11)
        data = feedback.load_ids(self.base)
        self.assertEqual(len(data['ids']), 22)
        old = {entry['kapitel_id']: id6 for id6, entry in first['ids'].items() if entry['auflage'] == 1}
        new = {entry['kapitel_id']: id6 for id6, entry in data['ids'].items() if entry['auflage'] == 2}
        self.assertEqual(set(old), set(new))
        self.assertTrue(all(old[key] != new[key] for key in old))

    def test_resolve_returns_chapter(self):
        result = self.sync()
        kennung = result['created'][2]['kennung']
        resolved = feedback.resolve(self.base, kennung)
        self.assertTrue(resolved['ok'])
        self.assertEqual(resolved['auflage'], 1)
        self.assertEqual(resolved['kapitel'], 3)
        self.assertEqual(resolved['kapitel_id'], 'ch-03-anfangen-dranbleiben-abschliessen')

    def test_resolve_reports_unknown_id(self):
        self.sync()
        result = feedback.resolve(self.base, 'GWF1-234567N')
        self.assertFalse(result['ok'])
        self.assertIn('nicht zugeordnet', result['error'])

    def test_print_rows_follow_chapter_order(self):
        self.sync()
        edition, table = feedback.rows(self.base, self.config)
        self.assertEqual(edition, 1)
        self.assertEqual([row['kapitel'] for row in table], list(range(1, 12)))
        self.assertTrue(all(row['kennung'].startswith('GWF1-') for row in table))
        self.assertTrue(all(len(row['id']) == 6 for row in table))

    def test_payload_for_kennung_and_link(self):
        self.assertEqual(feedback.payload_for('K7F3Q9'), 'GWF1-K7F3Q9M')
        self.assertEqual(feedback.payload_for('K7F3Q9', {'modus': 'link', 'link': 'https://example.org/f/{kennung}'}),
                         'https://example.org/f/GWF1-K7F3Q9M')
        self.assertEqual(feedback.payload_for('K7F3Q9', {'modus': 'link', 'link': 'https://example.org/f/{id}'}),
                         'https://example.org/f/K7F3Q9')
        with self.assertRaises(ValueError):
            feedback.payload_for('K7F3Q9', {'modus': 'link'})
        with self.assertRaises(ValueError):
            feedback.payload_for('K7F3Q9', {'modus': 'link', 'link': 'https://example.org/f/'})

    def test_pdf_src_injects_one_code_per_chapter(self):
        self.config['feedback'] = {'modus': 'kennung'}
        parts = build_edition.book_parts(self.base, self.config, proof=True)
        body = build_edition.book_body(parts, [])
        headers = build_edition.chapter_heads(parts)
        with tempfile.TemporaryDirectory() as tmp:
            out = build_edition.feedback_pdf_src(
                self.base, self.config, {'footer': {'code': 'text'}}, {'edition': 1},
                body, headers, Path(tmp))
        self.assertEqual(out.count(r'\gwfeedbackset{GWF1-'), len(parts))
        self.assertTrue((self.base / feedback.FILE).is_file())

    @unittest.skipUnless(importlib.util.find_spec('segno'), 'segno fehlt')
    def test_pdf_src_qr_writes_one_image_per_chapter(self):
        self.config['feedback'] = {'modus': 'link', 'link': 'https://example.org/f/{id}'}
        parts = build_edition.book_parts(self.base, self.config, proof=True)
        body = build_edition.book_body(parts, [])
        headers = build_edition.chapter_heads(parts)
        with tempfile.TemporaryDirectory() as tmp:
            out = build_edition.feedback_pdf_src(
                self.base, self.config, {'footer': {'code': 'qr'}}, {'edition': 1},
                body, headers, Path(tmp))
            images = sorted(Path(tmp).glob('gwf-*.png'))
        self.assertEqual(len(images), len(parts))
        self.assertEqual(out.count(r'\gwfeedbackset{GWF1-'), len(parts))
        self.assertIn(r'}{gwf-', out)

    def test_pdf_src_aborts_link_without_pattern(self):
        self.config['feedback'] = {'modus': 'link'}
        parts = build_edition.book_parts(self.base, self.config, proof=True)
        body = build_edition.book_body(parts, [])
        headers = build_edition.chapter_heads(parts)
        with tempfile.TemporaryDirectory() as tmp, self.assertRaises(SystemExit):
            build_edition.feedback_pdf_src(
                self.base, self.config, {'footer': {'code': 'qr'}}, {'edition': 1},
                body, headers, Path(tmp))

    def test_pdf_src_leaves_text_unchanged_without_code(self):
        parts = build_edition.book_parts(self.base, self.config, proof=True)
        body = build_edition.book_body(parts, [])
        headers = build_edition.chapter_heads(parts)
        with tempfile.TemporaryDirectory() as tmp:
            out = build_edition.feedback_pdf_src(
                self.base, self.config, {'footer': {'code': 'none'}}, {'edition': 1},
                body, headers, Path(tmp))
        self.assertEqual(out, body)
        self.assertFalse((self.base / feedback.FILE).exists())

    def test_link_mode_requires_pattern(self):
        self.config['feedback'] = {'modus': 'link'}
        errors, _ = feedback.problems(self.base, self.config)
        self.assertTrue(any('feedback.link fehlt' in error for error in errors))
        self.config['feedback'] = {'modus': 'link', 'link': 'https://example.org/f/{kennung}'}
        errors, _ = feedback.problems(self.base, self.config)
        self.assertFalse(any('feedback.link' in error for error in errors))

    def test_duplicate_chapter_in_same_edition_is_an_error(self):
        result = self.sync()
        id6 = next(iter(result['ids']))
        entry = result['ids'][id6]
        data = feedback.load_ids(self.base)
        data['ids']['AAAAAA'] = {'auflage': entry['auflage'], 'kapitel': entry['kapitel'],
                                 'kapitel_id': entry['kapitel_id'], 'erzeugt': '2026-12-14'}
        feedback.save_ids(self.base, data)
        errors, _ = feedback.problems(self.base, self.config)
        self.assertTrue(any('mehrere Kennungen' in error for error in errors))

    def test_invalid_ids_file_is_reported(self):
        (self.base / 'feedback').mkdir()
        (self.base / feedback.FILE).write_text('format: gwf2\nbuch: x\nids: {}\n', encoding='utf-8')
        errors, _ = feedback.problems(self.base, self.config)
        self.assertTrue(any('gwf1' in error for error in errors))


if __name__ == '__main__':
    unittest.main()
