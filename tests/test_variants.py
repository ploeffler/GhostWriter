"""Varianten eines Abschnitts oder Kapitels: Anlegen, Vergleich, Übernehmen, Verwerfen (#646)."""
import hashlib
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
import variants  # noqa: E402
import validate_project  # noqa: E402
import wissensstand  # noqa: E402
from render_view import load, section_file  # noqa: E402

SECTION = 'sec-01-01-der-brief-der-sechs-monate'


class VariantsTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        _, self.config = load(self.base)
        self.section = self.config['structure']['chapters'][0]['sections'][0]
        self.file = self.base / self.section['path']

    def create(self, text='Eine andere Fassung.', label='B', target='1.1'):
        return variants.create(self.base, self.config, target, label=label,
                               sections={SECTION: text} if target == '1.1' else self.chapter_texts())

    def chapter_texts(self):
        return {s['id']: f'Kapitelfassung {s["id"]}' for s in self.config['structure']['chapters'][0]['sections']}

    def approve(self):
        text = self.file.read_text(encoding='utf-8')
        text = text.replace('status: writing', 'status: approved').replace('  section: false', '  section: true')
        self.file.write_text(text, encoding='utf-8')
        head, _, _, manuscript = section_file(self.base, self.section)
        self.assertEqual(head['status'], 'approved')
        (self.base / 'approvals.yml').write_text(yaml.safe_dump({'entries': [{
            'kind': 'section', 'id': SECTION, 'action': 'granted', 'at': '2026-12-14T10:00:00Z',
            'by': 'anna', 'commit': 'abcdef0',
            'note': 'content_sha256=' + hashlib.sha256(manuscript.encode('utf-8')).hexdigest()}]},
            allow_unicode=True, sort_keys=False), encoding='utf-8')

    def test_create_does_not_touch_the_manuscript(self):
        before = self.file.read_text(encoding='utf-8')
        target, variant = self.create()
        self.assertEqual(variant['status'], 'open')
        self.assertEqual(target['id'], SECTION)
        self.assertEqual(self.file.read_text(encoding='utf-8'), before)
        self.assertTrue((self.base / 'varianten' / f'{SECTION}.yml').is_file())
        self.assertFalse(variants.problems(self.base, self.config))
        self.assertFalse(validate_project.check_project(self.base))

    def test_compare_shows_status_actions_and_diff(self):
        self.create('Alt und vertraut.', label='A')
        self.create('Neu und überraschend.', label='B')
        text = variants.compare_text(self.base, self.config, '1.1')
        self.assertIn('| A | offen |', text)
        self.assertIn('| B | offen |', text)
        self.assertIn('## Aktionen', text)
        self.assertIn('adopt', text)
        self.assertIn('Weiter ausarbeiten', text)
        self.assertIn('## Unterschiede', text)
        self.assertIn('-Alt und vertraut.', text)
        self.assertIn('+Neu und überraschend.', text)

    def test_adopt_writes_manuscript_and_revokes_section_approval(self):
        self.approve()
        _, variant = self.create('Die übernommene Fassung.')
        target, adopted, changed, reset = variants.adopt(self.base, self.config, variant['id'], by='anna', commit='abcdef1')
        self.assertEqual((target['id'], adopted['status'], changed), (SECTION, 'adopted', [SECTION]))
        self.assertFalse(reset)
        head, _, _, manuscript = section_file(self.base, self.section)
        self.assertEqual(manuscript, 'Die übernommene Fassung.')
        self.assertEqual(head['status'], 'revision')
        self.assertFalse(head['approvals']['section'])
        self.assertTrue(head['approvals']['writing'])
        entries = yaml.safe_load((self.base / 'approvals.yml').read_text(encoding='utf-8'))['entries']
        self.assertEqual((entries[-1]['kind'], entries[-1]['action']), ('section', 'revoked'))
        self.assertFalse(validate_project.check_project(self.base))

    def test_adopt_requires_writing_approval_and_confirmation(self):
        text = self.file.read_text(encoding='utf-8').replace('  writing: true', '  writing: false')
        self.file.write_text(text, encoding='utf-8')
        _, variant = self.create()
        with self.assertRaisesRegex(variants.VariantError, 'Schreibfreigabe'):
            variants.adopt(self.base, self.config, variant['id'], commit='abcdef0')
        # Die CLI verlangt zusätzlich --confirm.
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/variants.py'), str(self.base), 'adopt', variant['id']],
                           capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('--confirm', r.stderr)

    def test_adopt_refuses_a_changed_current_text(self):
        _, variant = self.create('Variante.')
        self.file.write_text(self.file.read_text(encoding='utf-8').replace(
            'Der Brief lag dort sechs Monate.', 'Der Brief lag dort inzwischen sieben Monate.'), encoding='utf-8')
        with self.assertRaisesRegex(variants.VariantError, 'geändert'):
            variants.adopt(self.base, self.config, variant['id'], commit='abcdef0')
        target, adopted, changed, reset = variants.adopt(self.base, self.config, variant['id'], commit='abcdef0', force=True)
        self.assertEqual(adopted['status'], 'adopted')

    def test_chapter_variant_contains_all_sections_and_updates_them(self):
        target, variant = self.create(target='1', label='B')
        self.assertEqual(target['kind'], 'chapter')
        self.assertEqual(set(variant['sections']), {s['id'] for s in self.config['structure']['chapters'][0]['sections']})
        variants.adopt(self.base, self.config, variant['id'], commit='abcdef0')
        for section in self.config['structure']['chapters'][0]['sections']:
            self.assertEqual(section_file(self.base, section)[3], f'Kapitelfassung {section["id"]}')
        readme = (self.base / self.config['structure']['chapters'][0]['path'] / 'README.md').read_text(encoding='utf-8')
        self.assertIn('| 1.1 | Der Brief, der sechs Monate auf dem Küchentisch lag | `revision` |', readme)

    def test_chapter_variant_requires_all_sections(self):
        sections = {SECTION: 'nur einer'}
        with self.assertRaisesRegex(variants.VariantError, 'fehlt'):
            variants.create(self.base, self.config, '1', label='B', sections=sections)

    def test_adopt_chapter_resets_chapter_status(self):
        config_path = self.base / 'ghostwriter.yml'
        text = config_path.read_text(encoding='utf-8')
        text = text.replace('    status: in_progress\n    sections:', '    status: ready_for_approval\n    sections:', 1)
        config_path.write_text(text, encoding='utf-8')
        _, config = load(self.base)
        _, variant = variants.create(self.base, config, '1', label='B', sections=self.chapter_texts())
        target, adopted, changed, reset = variants.adopt(self.base, config, variant['id'], commit='abcdef0')
        self.assertTrue(reset)
        self.assertIn('    status: in_progress\n    sections:', config_path.read_text(encoding='utf-8'))
        readme = (self.base / self.config['structure']['chapters'][0]['path'] / 'README.md').read_text(encoding='utf-8')
        self.assertIn('## Kapitelstatus\n\n`in_progress`', readme)

    def test_discard_keeps_variant_and_wissensstand_finds_it(self):
        _, variant = self.create('Verworfen.')
        variants.discard(self.base, self.config, variant['id'], 'zu kitschig', when='2026-12-14T12:00:00Z')
        text = variants.compare_text(self.base, self.config, '1.1')
        self.assertIn('| B | verworfen |', text)
        self.assertIn('zu kitschig', text)
        data = wissensstand.collect(self.base)
        self.assertEqual(data['variants'][0]['label'], 'B')
        self.assertIn('Variante B am 2026-12-14 – zu kitschig', wissensstand.text(data))
        self.assertFalse(validate_project.check_project(self.base))

    def test_continue_reopens_a_discarded_variant(self):
        _, variant = self.create('Verworfen.')
        variants.discard(self.base, self.config, variant['id'], 'zu kitschig')
        _, reopened = variants.continue_variant(self.base, self.config, variant['id'])
        self.assertEqual(reopened['status'], 'working')
        self.assertNotIn('discarded_at', reopened)
        self.assertNotIn('discarded_reason', reopened)

    def test_validation_reports_broken_files(self):
        folder = self.base / 'varianten'
        folder.mkdir()
        (folder / f'{SECTION}.yml').write_text(yaml.safe_dump({
            'format': 1, 'target': SECTION, 'kind': 'section', 'base': 'sha256:0000000000000000',
            'updated': '2026-12-14T12:00:00Z',
            'variants': [{'id': 'var-00000000', 'label': 'B', 'status': 'open',
                          'created_at': '2026-12-14T12:00:00Z', 'updated_at': '2026-12-14T12:00:00Z',
                          'sections': {SECTION: 'Text'}}]}, allow_unicode=True, sort_keys=False), encoding='utf-8')
        self.assertFalse(variants.problems(self.base, self.config))
        data = yaml.safe_load((folder / f'{SECTION}.yml').read_text(encoding='utf-8'))
        data['variants'][0]['status'] = 'discarded'
        data['variants'][0]['sections'] = {}
        (folder / f'{SECTION}.yml').write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
        errors = variants.problems(self.base, self.config)
        self.assertTrue(any('Abschnitte' in e for e in errors), errors)
        self.assertTrue(any('Grund' in e for e in errors), errors)
        self.assertTrue(any('varianten' in e for e in validate_project.check_project(self.base)))

    def test_documented_example_matches_the_schema(self):
        doc = (ROOT / 'docs/DATA-MODEL.md').read_text(encoding='utf-8')
        block = doc.split('## Varianten je Abschnitt oder Kapitel (#646)', 1)[1].split('```yaml\n', 1)[1].split('```', 1)[0]
        data = variants._plain(yaml.safe_load(block))
        self.assertEqual(list(variants._validator().iter_errors(data)), [])

    def test_cli_and_chat_view(self):
        def run(*args):
            return subprocess.run([sys.executable, str(ROOT / 'scripts/variants.py'), str(self.base), *args],
                                  capture_output=True, text=True)

        r = run('create', '1.1', '--text', 'CLI-Fassung.', '--label', 'B')
        self.assertEqual(r.returncode, 0, r.stderr)
        variant_id = r.stdout.split()[0]
        r = run('list', '1.1', '--json')
        self.assertEqual(json.loads(r.stdout)['variants'][0]['id'], variant_id)
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'variants', '1.1', '--text'],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('## Aktionen', r.stdout)
        self.assertIn('adopt', r.stdout)
        r = run('adopt', variant_id, '--confirm', '--commit', 'abcdef0')
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('übernommen', r.stdout)


if __name__ == '__main__':
    unittest.main()
