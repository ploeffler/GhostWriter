"""Q33 (#707, #748): Ortsverweise [](ort:…), Koordinaten im Buchtext, Hook für die Schreibweise, Orte auf Bildern."""
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import blocks  # noqa: E402
import images  # noqa: E402
import place_refs  # noqa: E402
import plugins  # noqa: E402
import validate_project  # noqa: E402
import test_citations_build as CB  # noqa: E402

PLACES = {'places': [
    {'id': 'pl-triest', 'name': 'Triest', 'position': {'lat': 45.6495, 'lon': 13.7768, 'source': 'confirmed'}},
    {'id': 'pl-grado', 'name': 'Grado', 'position': {'lat': 45.67, 'lon': 13.38, 'source': 'text'}},
    {'id': 'pl-insel', 'name': 'Nebelinsel'},
]}
HOOK = "import json,sys\nd=json.load(sys.stdin)\nprint(json.dumps({p['id']: '%.2f/%.2f' % (p['lat'], p['lon']) for p in d['places']}))\n"


def book(case, settings='', subsections=False):
    tmp = tempfile.TemporaryDirectory()
    case.addCleanup(tmp.cleanup)
    base = Path(tmp.name) / 'buch'
    shutil.copytree(ROOT / 'tests/fixtures/adhs', base)
    (base / 'story').mkdir(exist_ok=True)
    (base / 'story/places.yml').write_text(yaml.safe_dump(PLACES, allow_unicode=True), encoding='utf-8')
    cfg = base / 'ghostwriter.yml'
    config = yaml.safe_load(cfg.read_text(encoding='utf-8'))
    if settings:
        config['structure']['place_coordinates'] = settings
    if subsections:
        config['structure']['subsections'] = True
    cfg.write_text(yaml.safe_dump(config, allow_unicode=True, sort_keys=False), encoding='utf-8')
    return base


def ctx(base):
    return blocks.context(base, yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8')), 'de')


class ParseTest(unittest.TestCase):
    def test_find_ignores_code_and_other_links(self):
        text = 'A [](ort:pl-triest) b [x](ort:pl-grado) `[](ort:pl-grado)`\n\n```\n[](ort:pl-grado)\n```\n[](https://x)\n'
        self.assertEqual([(r[0], r[3]) for r in place_refs.find(text)], [('pl-triest', 1)])

    def test_default_format(self):
        self.assertEqual(place_refs.default_format({'lat': 45.6495, 'lon': 13.7768}), '45° 39′ N, 13° 47′ E')
        self.assertEqual(place_refs.default_format({'lat': -0.5, 'lon': -179.999}), '0° 30′ S, 180° 00′ W')


class ProblemsTest(unittest.TestCase):
    def test_unknown_place_is_error(self):
        base = book(self)
        errors = place_refs.problems(base, {}, [('Kapitel 1', 'Text\n[](ort:pl-nirgends)\n')])
        self.assertEqual(len(errors), 1)
        self.assertIn('pl-nirgends', errors[0])
        self.assertIn('Zeile 2', errors[0])

    def test_one_place_per_subsection(self):
        base = book(self, subsections=True)
        config = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        text = '### A\n\n[](ort:pl-triest) und [](ort:pl-grado)\n\n### B\n\n[](ort:pl-grado)\n'
        errors = place_refs.problems(base, config, [('K1', text)])
        self.assertEqual(len(errors), 1)
        self.assertIn('Unterabschnitt „A“', errors[0])
        self.assertEqual(place_refs.problems(base, {}, [('K1', text)]), [])   # ohne Feingliederung keine Grenze

    def test_validate_project_reports_unknown_place_in_manuscript(self):
        base = book(self)
        sec = base / CB.SECTION
        sec.write_text(sec.read_text(encoding='utf-8').rstrip('\n') + '\n\n[](ort:pl-nirgends)\n', encoding='utf-8')
        self.assertTrue(any('pl-nirgends' in e for e in validate_project.check_project(base)))


class ExpandTest(unittest.TestCase):
    def expand(self, base, text):
        findings = []
        out = place_refs.expand(text, ctx(base), findings)
        return out, findings

    def test_removed_without_setting(self):
        out, _ = self.expand(book(self), 'Vor [](ort:pl-triest)Nach')
        self.assertEqual(out, 'Vor Nach')

    def test_confirmed_only_printed(self):
        base = book(self, 'confirmed')
        out, _ = self.expand(base, 'A [](ort:pl-triest) B [](ort:pl-grado) C [](ort:pl-insel) D')
        self.assertEqual(out, 'A 45° 39′ N, 13° 47′ E B  C  D')

    def test_expand_through_blocks(self):
        base = book(self, 'confirmed')
        out, _ = blocks.expand('X [](ort:pl-triest)', 'epub', ctx(base))
        self.assertIn('45° 39′', out)
        self.assertNotIn('ort:', out)

    def test_plugin_hook_sets_spelling_and_failure_falls_back(self):
        base = book(self, 'confirmed')
        import test_plugin_pruefungen_auftraege as P
        folder = P.make_plugin(base, kinds=['blocks'], capabilities={'scripts': []}, checks={}, jobs={},
                               hooks={'coordinates': {'script': 'hooks/koord.py'}})
        (folder / 'hooks').mkdir(exist_ok=True)
        (folder / 'hooks/koord.py').write_text(HOOK, encoding='utf-8')
        out, findings = self.expand(base, '[](ort:pl-triest)')
        self.assertEqual((out, findings), ('45.65/13.78', []))
        (folder / 'hooks/koord.py').write_text('import sys\nsys.exit(1)\n', encoding='utf-8')
        out, findings = self.expand(base, '[](ort:pl-triest)')
        self.assertIn('45° 39′', out)
        self.assertIn('Standard-Schreibweise', findings[0])


class ImageTest(unittest.TestCase):
    def test_places_on_images(self):
        base = book(self)
        config = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        schema = json.loads((ROOT / 'schemas/image.schema.json').read_text())
        import jsonschema
        meta = {'id': 'img-a', 'section_id': 'sec-01-01', 'file': 'img-a.png', 'caption': '', 'status': 'draft',
                'ai_generated': False, 'source': 'own', 'places': ['pl-triest', 'pl-grado']}
        jsonschema.validate(meta, schema)
        with self.assertRaises(jsonschema.ValidationError):
            jsonschema.validate({**meta, 'places': ['triest']}, schema)
        self.assertEqual(images._place_ids(base, ['pl-triest', 'pl-triest']), ['pl-triest'])
        with self.assertRaises(SystemExit):
            images._place_ids(base, ['pl-nirgends'])


@unittest.skipUnless(shutil.which('pandoc'), 'pandoc fehlt')
class BuildTest(unittest.TestCase):
    def test_epub_has_coordinates_not_link(self):
        base = CB.make_book(self, enabled=False)
        (base / 'story').mkdir(exist_ok=True)
        (base / 'story/places.yml').write_text(yaml.safe_dump(PLACES, allow_unicode=True), encoding='utf-8')
        cfg = base / 'ghostwriter.yml'
        config = yaml.safe_load(cfg.read_text(encoding='utf-8'))
        config['structure']['place_coordinates'] = 'confirmed'
        cfg.write_text(yaml.safe_dump(config, allow_unicode=True, sort_keys=False), encoding='utf-8')
        sec = base / CB.SECTION
        sec.write_text(sec.read_text(encoding='utf-8').rstrip('\n') + '\n\nAm Hafen [](ort:pl-triest) legten wir an.\n', encoding='utf-8')
        CB.approve_chapter_1(base)
        r, out = CB.build(self, base, 'epub')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        html = CB.epub_text(out / f'{CB.edition_tag(out)}.epub')
        self.assertIn('Am Hafen 45° 39′ N, 13° 47′ E legten wir an.', html)
        self.assertNotIn('ort:', html)


if __name__ == '__main__':
    unittest.main()
