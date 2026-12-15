"""#650: Rechte-Prüfung (Belege, Register, Bilder, Anekdoten); Hinweise standardmäßig, Sperre nur auf Wunsch."""
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import rechte  # noqa: E402
import sources  # noqa: E402

CONFIG = {
    'project': {'title': 'Probe', 'title_short': 'Probe', 'language': 'de'},
    'structure': {'chapters': [{'id': 'ch-01-anfang', 'title': 'Anfang', 'path': 'chapters/ch-01-anfang',
                                'sections': [{'id': 'sec-01-01-start', 'title': 'Start',
                                              'path': 'chapters/ch-01-anfang/sections/sec-01-01-start.md'}]}]},
}
SECTION = 'chapters/ch-01-anfang/sections/sec-01-01-start.md'


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.write_config(CONFIG)
        p = self.base / SECTION
        p.parent.mkdir(parents=True)
        p.write_text('---\nid: sec-01-01-start\n---\n\n## Manuskript\n\nText.\n', encoding='utf-8')

    def tearDown(self):
        self.tmp.cleanup()

    def write_config(self, config):
        (self.base / 'ghostwriter.yml').write_text(yaml.safe_dump(config, allow_unicode=True), encoding='utf-8')

    def findings(self):
        return rechte.findings(self.base)


class BelegTest(Base):
    def test_lyrics_without_permission_is_high(self):
        sources.save_belege(self.base, [{'id': 'bel-0001', 'src': 'src-a', 'claim': 'x', 'use': 'lyrics',
                                         'quoted_chars': 20, 'rights': {'status': 'permission_needed'}}])
        rows = self.findings()
        self.assertTrue(any(f['severity'] == 'hoch' and f['code'] == 'permission_needed' for f in rows))

    def test_long_quote_is_medium(self):
        sources.save_belege(self.base, [{'id': 'bel-0001', 'src': 'src-a', 'claim': 'x', 'use': 'quote',
                                         'quoted_chars': 350, 'rights': {'status': 'unchecked'}}])
        rows = self.findings()
        self.assertTrue(any(f['severity'] == 'mittel' and f['code'] == 'long_quote' for f in rows))

    def test_ok_without_reference_is_hint(self):
        sources.save_belege(self.base, [{'id': 'bel-0001', 'src': 'src-a', 'claim': 'x', 'use': 'quote',
                                         'quoted_chars': 20, 'rights': {'status': 'ok'}}])
        rows = self.findings()
        self.assertTrue(any(f['severity'] == 'hinweis' and f['code'] == 'missing_ref' for f in rows))

    def test_block_config_turns_high_into_blocking(self):
        sources.save_belege(self.base, [{'id': 'bel-0001', 'src': 'src-a', 'claim': 'x', 'use': 'lyrics',
                                         'quoted_chars': 20, 'rights': {'status': 'permission_needed'}}])
        blocking, warnings = rechte.problems(self.base)
        self.assertEqual(blocking, [])
        self.assertTrue(warnings)
        cfg = dict(CONFIG, rights={'block': True})
        self.write_config(cfg)
        blocking, warnings = rechte.problems(self.base, cfg)
        self.assertTrue(blocking)
        self.assertFalse(warnings)


class RegisterTest(Base):
    def test_brand_and_person_entries(self):
        (self.base / 'rechte.yml').write_text(yaml.safe_dump({'rechte': [
            {'id': 'recht-marke', 'kind': 'brand', 'subject': 'Marke X', 'status': 'unchecked'},
            {'id': 'recht-person', 'kind': 'person', 'subject': 'Person Y', 'status': 'permission_needed'},
        ]}, allow_unicode=True), encoding='utf-8')
        rows = self.findings()
        self.assertTrue(any(f['code'] == 'unchecked' and f['severity'] == 'mittel' for f in rows))
        self.assertTrue(any(f['code'] == 'permission_needed' and f['severity'] == 'hoch' for f in rows))

    def test_invalid_register_is_high(self):
        (self.base / 'rechte.yml').write_text('rechte:\n  - id: kaputt\n', encoding='utf-8')
        rows = self.findings()
        self.assertTrue(any(f['code'] == 'register_schema' and f['severity'] == 'hoch' for f in rows))


class ImageTest(Base):
    def test_reference_image_with_person_without_consent(self):
        folder = self.base / 'reference-images'
        folder.mkdir()
        (folder / 'ref-img-person.yml').write_text(yaml.safe_dump({
            'id': 'ref-img-person', 'file': 'ref-img-person.png', 'caption': 'Person', 'description': '',
            'roles': ['visual_reference'], 'status': 'approved', 'origin': 'licensed', 'license': 'CC0',
            'links': [{'kind': 'person', 'id': 'char-anna'}], 'created_at': '2026-12-14T00:00:00+00:00',
        }, allow_unicode=True), encoding='utf-8')
        rows = self.findings()
        self.assertTrue(any(f['code'] == 'person_consent' and f['severity'] == 'hoch' for f in rows))

    def test_external_illustration_without_credit(self):
        folder = self.base / 'chapters/ch-01-anfang/images/sec-01-01-start'
        folder.mkdir(parents=True)
        (folder / 'img-extern.yml').write_text(yaml.safe_dump({
            'id': 'img-extern', 'section_id': 'sec-01-01-start', 'file': 'img-extern.png', 'caption': 'Bild',
            'status': 'approved', 'ai_generated': False, 'source': 'copy',
        }, allow_unicode=True), encoding='utf-8')
        rows = self.findings()
        self.assertTrue(any(f['code'] == 'image_credit' and f['severity'] == 'hoch' for f in rows))


class IntegrationTest(Base):
    def test_build_edition_warning_helper_reads_belege(self):
        import build_edition
        sources.save_belege(self.base, [{'id': 'bel-0001', 'src': 'src-a', 'claim': 'x', 'use': 'quote',
                                         'quoted_chars': 20, 'rights': {'status': 'unchecked'}}])
        self.assertTrue(any('Beleg bel-0001' in line for line in build_edition.rights_warnings(self.base)))


class AnecdoteTest(Base):
    def test_original_without_consent_is_high(self):
        folder = self.base / 'anekdoten'
        folder.mkdir()
        (folder / 'anek-001-probe.yml').write_text(yaml.safe_dump({
            'id': 'anek-001-probe', 'titel': 'Probe', 'text': 'Text', 'erfasst_am': '2026-12-14',
            'personen': [{'name': 'Anna'}],
            'verwendungen': [{'abschnitt': 'sec-01-01-start', 'buch': 'Probe', 'fassung': 'original',
                              'wahrheit': 'woertlich', 'einverstaendnis': {'stand': 'anonymisiert'},
                              'am': '2026-12-14'}],
        }, allow_unicode=True), encoding='utf-8')
        rows = self.findings()
        self.assertTrue(any(f['code'] == 'anecdote_consent' and f['severity'] == 'hoch' for f in rows))


if __name__ == '__main__':
    unittest.main()
