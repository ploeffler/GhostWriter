"""Feingliederung (#707): ein Medium je Unterabschnitt, Schalter `sections.py subsections`, Satz und Verzeichnis."""
from tests.authority_helpers import fake_github

import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import assemble  # noqa: E402
import characters  # noqa: E402
import images  # noqa: E402
import sections  # noqa: E402
import validate_project  # noqa: E402
from render_view import load  # noqa: E402
from test_cover import png  # noqa: E402
from test_matter import approve_chapter_1  # noqa: E402


class PlacementUnitTest(unittest.TestCase):
    TEXT = ('# 2.2 Triest\n\n## Manuskript\n\nEinleitung.\n\n### Ansteuerung\n\nText. ![](bild:img-a)\n\n'
            '### Häfen und Marinas\n\n![](bild:img-b)\n\n### Versorgung\n\n![](bild:img-c)\n')

    def test_units(self):
        titles = [t for t, _ in images.subsection_units(self.TEXT)]
        self.assertEqual(titles, [None, None, None, 'Ansteuerung', 'Häfen und Marinas', 'Versorgung'])

    def test_one_medium_per_subsection(self):
        self.assertEqual(images.placement_problems([('Abschnitt 2.2', self.TEXT, True)], True), [])
        self.assertEqual(images.placement_problems([('Abschnitt 2.2', self.TEXT, True)]),
                         ['Abschnitt 2.2: 3 Medien im Abschnitt, erlaubt ist eines (img-a, img-b, img-c)'])

    def test_two_media_in_one_subsection(self):
        text = self.TEXT.replace('![](bild:img-c)', '![](bild:img-c)\n\n![](bild:img-d)')
        self.assertEqual(images.placement_problems([('Abschnitt 2.2', text, True)], True),
                         ['Abschnitt 2.2, Unterabschnitt „Versorgung“: 2 Medien im Unterabschnitt, erlaubt ist eines '
                          '(img-c, img-d)'])

    def test_medium_before_first_subsection_is_own_unit(self):
        text = self.TEXT.replace('Einleitung.', 'Einleitung. ![](bild:img-x)')
        self.assertEqual(images.placement_problems([('A', text, True)], True), [])
        text = text.replace('Einleitung.', 'Einleitung. ![](bild:img-y)')
        self.assertEqual(images.placement_problems([('A', text, True)], True),
                         ['A, vor dem ersten Unterabschnitt: 2 Medien im Unterabschnitt, erlaubt ist eines (img-y, img-x)'])

    def test_same_image_twice_still_reported(self):
        text = self.TEXT.replace('img-c', 'img-a')
        self.assertTrue(any('mehrfach' in m for m in images.placement_problems([('A', text, True)], True)))


class SubsectionBookTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.base = self.tmp / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        fake_github(self, self.base, seal=False)
        cfg = self.base / 'ghostwriter.yml'
        cfg.write_text(cfg.read_text(encoding='utf-8') + 'images:\n  style: Aquarell, weiche Farben\n', encoding='utf-8')
        characters.add(self.base, 'Opi', 'supporting')
        characters.assign(self.base, '1.1', ['Opi'])
        png(self.tmp / 'bild.png', 120, 80)
        self.ids = [images.add(self.base, '1.1', self.tmp / 'bild.png', caption=f'BILD {n}', source='copy',
                               provider='openai', prompt='Stil: …', variants=1)[0]['id'] for n in 'ABC']
        _, config = load(self.base)
        self.section = self.base / config['structure']['chapters'][0]['sections'][0]['path']

    def write_units(self, ids):
        text = self.section.read_text(encoding='utf-8')
        pre, post = text.split('## Manuskript\n', 1)
        rest = post[post.index('\n## '):] if '\n## ' in post else ''
        body = ''.join(f'### TEIL {n}\n\nText zu Teil {n}.\n\n![](bild:{iid})\n\nNachsatz {n}.\n\n'
                       for n, iid in zip('ABC', ids))
        self.section.write_text(pre + '## Manuskript\n\n' + body + rest, encoding='utf-8')

    def switch(self, state):
        return sections.cmd_subsections(self.base, state)

    def config(self):
        return yaml.safe_load((self.base / 'ghostwriter.yml').read_text(encoding='utf-8'))

    def test_switch_on_and_off(self):
        before = (self.base / 'ghostwriter.yml').read_text(encoding='utf-8')
        self.write_units(self.ids)
        self.assertTrue(any('3 Medien im Abschnitt' in e for e in validate_project.check_project(self.base)))
        self.assertIn('eingeschaltet', self.switch('on'))
        self.assertIs(self.config()['structure']['subsections'], True)
        self.assertEqual(validate_project.check_project(self.base), [])
        self.assertIn('schon eingeschaltet', self.switch('on'))
        with self.assertRaises(SystemExit) as cm:          # Ausschalten bei Mehrfachbelegung: Meldung, nichts geändert
            self.switch('off')
        self.assertIn('Abschnitt 1.1', str(cm.exception))
        self.assertIs(self.config()['structure']['subsections'], True)
        self.write_units(self.ids[:1])
        self.assertIn('ausgeschaltet', self.switch('off'))
        self.assertEqual((self.base / 'ghostwriter.yml').read_text(encoding='utf-8'), before)

    def test_two_media_in_one_subsection_reported_with_location(self):
        self.switch('on')
        self.write_units(self.ids)
        text = self.section.read_text(encoding='utf-8').replace('Nachsatz C.', 'Nachsatz C.\n\n' + f'![](bild:{self.ids[0]})')
        self.section.write_text(text.replace(f'### TEIL A\n\nText zu Teil A.\n\n![](bild:{self.ids[0]})', '### TEIL A\n\nText.'),
                                encoding='utf-8')
        errors = validate_project.check_project(self.base)
        self.assertTrue(any('Unterabschnitt „TEIL C“: 2 Medien im Unterabschnitt' in e for e in errors), errors)

    def test_media_placed_per_subsection_and_toc_depth_3(self):
        self.switch('on')
        self.write_units(self.ids)
        for iid in self.ids:
            subprocess.run([sys.executable, str(ROOT / 'scripts/images.py'), str(self.base), 'layout', iid,
                            '--position', 'top-center'], check=True, capture_output=True)
        approve_chapter_1(self.base)
        _, config = load(self.base)
        md, _, _ = assemble.chapter_markdown(self.base, config['structure']['chapters'][0], 1)
        for n, iid in zip('ABC', self.ids):   # oben mittig = vor dem ersten Absatz des Unterabschnitts
            head = md.index(f'### TEIL {n}')
            self.assertLess(head, md.index(f'bild:{iid}'))
            self.assertLess(md.index(f'bild:{iid}'), md.index(f'Text zu Teil {n}.'))
        if not shutil.which('pandoc'):
            self.skipTest('pandoc fehlt')
        cfg = self.base / 'ghostwriter.yml'
        text = cfg.read_text(encoding='utf-8')
        cfg.write_text(text.replace('typesetting:\n', 'typesetting:\n  toc_depth: 3\n', 1) if 'typesetting:\n' in text
                       else text + 'typesetting:\n  toc: true\n  toc_depth: 3\n', encoding='utf-8')
        self.assertEqual(validate_project.check_project(self.base), [])
        for path in images.all_images(self.base, load(self.base)[1]).values():
            path[3].write_text(path[3].read_text(encoding='utf-8').replace('status: draft', 'status: approved'),
                               encoding='utf-8')
        out = self.tmp / 'out'
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/build_edition.py'), str(self.base), '--proof', '--out',
                            str(out), '--formats', 'epub,docx'], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        with zipfile.ZipFile(next(out.glob('*.epub'))) as z:
            nav = next(z.read(n).decode() for n in z.namelist() if n.endswith('nav.xhtml'))
        self.assertIn('TEIL B', nav)
        from docx import Document
        doc = Document(str(next(out.glob('*.docx'))))
        self.assertEqual(len(doc.inline_shapes) >= 3, True)
        self.assertIn('TEIL C', [p.text for p in doc.paragraphs])


if __name__ == '__main__':
    unittest.main()
