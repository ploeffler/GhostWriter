"""Tests für Illustrationen (#54): Bild-Auftrag, Ablegen, Prüfung, Satz („Strolchi und Opi“)."""
from tests.authority_helpers import fake_github

import hashlib
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import assemble  # noqa: E402
import build_edition  # noqa: E402
import characters  # noqa: E402
import images  # noqa: E402
import reference_images  # noqa: E402
import validate_project  # noqa: E402
from render_view import load  # noqa: E402
from test_cover import png  # noqa: E402
from test_matter import approve_chapter_1  # noqa: E402


class ImageTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.base = self.tmp / 'buch'
        shutil.copytree(ROOT / 'tests/fixtures/adhs', self.base)
        fake_github(self, self.base, seal=False)
        cfg = self.base / 'ghostwriter.yml'
        cfg.write_text(cfg.read_text(encoding='utf-8') + 'images:\n  style: Aquarell, weiche Farben\n', encoding='utf-8')
        characters.add(self.base, 'Strolchi', 'main')
        characters.add(self.base, 'Opi', 'supporting')
        characters.update(self.base, 'strolchi', {'visual': 'rotbrauner Mischling, weißer Fleck am rechten Ohr'})
        characters.update(self.base, 'opi', {'appearance': 'weißer Bart, grüner Hut'})
        characters.assign(self.base, '1.1', ['Strolchi', 'Opi'])
        png(self.tmp / 'bild.png', 120, 80)

    def add(self, **kw):
        args = dict(caption='Opi und Strolchi auf der Bank', source='copy', provider='openai', prompt='Stil: …', variants=3)
        args.update(kw)
        return images.add(self.base, '1.1', self.tmp / 'bild.png', **args)

    def place(self, iid):
        _, config = load(self.base)
        p = self.base / config['structure']['chapters'][0]['sections'][0]['path']
        t = p.read_text(encoding='utf-8')
        p.write_text(t.replace('Der Brief lag dort sechs Monate.', f'![](bild:{iid})\n\nDer Brief lag dort sechs Monate.', 1),
                     encoding='utf-8')

    def approve(self, meta):
        _, config = load(self.base)
        hit = images.all_images(self.base, config)[meta['id']]
        hit[3].write_text(hit[3].read_text(encoding='utf-8').replace('status: draft', 'status: approved'), encoding='utf-8')

    def test_orphan_image_folder_is_warned_and_listed_book_wide(self):   # #684
        meta, _ = self.add()
        _, config = load(self.base)
        sec = config['structure']['chapters'][0]['sections'][0]
        old = self.base / config['structure']['chapters'][0]['path'] / 'images' / sec['id']
        orphan = old.parent / (sec['id'].rsplit('-', 1)[0] + '-alter-slug')   # Abschnitt wurde umbenannt, Ordner blieb stehen
        old.rename(orphan)
        self.assertEqual(validate_project.check_project(self.base), [])        # kein Fehler, nur Warnung
        rel = orphan.relative_to(self.base).as_posix()
        found = images.orphan_folders(self.base, config)
        self.assertEqual([f for f, _ in found], [rel])
        self.assertTrue(found[0][1].startswith(sec['id'].rsplit('-', 1)[0]))      # Vorschlag: Abschnitt mit gleicher Nummer
        warn = validate_project.image_warnings(self.base)
        self.assertEqual(len(warn), 1)
        self.assertIn('Bildordner ohne passenden Abschnitt', warn[0])
        self.assertIn(rel, warn[0])
        import render_view
        out = render_view.images_book_view(self.base, config)                  # buchweite Liste statt Abbruch
        self.assertIn('Bilder des Buchs', out)
        self.assertIn(meta['id'], out)
        self.assertIn('Bildordner ohne Abschnitt', out)

    def test_book_wide_images_without_section_argument(self):   # #684
        meta, _ = self.add()
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'images', '--text', '--repo', 'o/r'],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('Bilder des Buchs', r.stdout)
        self.assertIn(meta['id'], r.stdout)
        self.assertNotIn('None', r.stdout)

    def test_linked_places_in_image_and_place_view(self):   # #748
        import render_view
        import places_map
        (self.base / 'story').mkdir(exist_ok=True)
        (self.base / 'story/places.yml').write_text(yaml.safe_dump({'places': [
            {'id': 'pl-bank', 'name': 'Bank am Hof', 'position': {'lat': 47.5, 'lon': 11.1, 'source': 'confirmed'}},
            {'id': 'pl-wald', 'name': 'Wald'}]}, allow_unicode=True), encoding='utf-8')
        meta, _ = self.add(places=['pl-bank', 'pl-wald'])
        _, config = load(self.base)
        self.assertEqual(images.images_by_place(self.base, config)['pl-wald'], [(meta['id'], 'Opi und Strolchi auf der Bank')])
        self.assertIn('Bank am Hof, Wald', render_view.images_book_view(self.base, config))
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), 'images', '1.1', '--text', '--repo', 'o/r'],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('| Orte |', r.stdout)
        self.assertIn('Bank am Hof, Wald', r.stdout)
        text = places_map.text_view(self.base, config)
        self.assertIn('Bank am Hof (`pl-bank`): 47°30,0′ N, 11°06,0′ E · bestätigt · Bilder: '
                      f'Opi und Strolchi auf der Bank (`{meta["id"]}`)', text)
        self.assertIn('Wald (`pl-wald`) · Bilder: Opi und Strolchi auf der Bank', text)
        self.assertIn('images: Opi und Strolchi auf der Bank', places_map.text_view(self.base, config, language='en'))

    def test_prompt_uses_style_and_character_looks(self):
        _, config = load(self.base)
        prompt, ids = images.build_prompt(self.base, config, '1.1', 'Beide sitzen auf der Bank, Abendlicht')
        self.assertEqual(ids, ['char-strolchi', 'char-opi'])
        self.assertTrue(prompt.startswith('Stil: Aquarell, weiche Farben\n\nSzene: Beide sitzen auf der Bank'))
        self.assertIn('- Strolchi: rotbrauner Mischling, weißer Fleck am rechten Ohr', prompt)
        self.assertIn('- Opi: weißer Bart, grüner Hut', prompt)   # ohne visual: appearance
        # zwei Aufträge: dieselbe Figur, dieselben Merkmale
        other, _ = images.build_prompt(self.base, config, '1.1', 'Strolchi jagt einen Schmetterling', ['Strolchi'])
        self.assertIn('- Strolchi: rotbrauner Mischling, weißer Fleck am rechten Ohr', other)
        self.assertNotIn('Opi', other)

    def test_graphic_prompt_allows_requested_labels(self):
        """Bildtest 08.11.: Grafikaufträge verlangen nicht „Ohne Schrift“."""
        _, config = load(self.base)
        prompt, _ = images.build_prompt(self.base, config, '1.1', 'Weg vom Hof zum Wald als Skizze', kind='graphic',
                                        labels=['Hof', 'Wald', '2 km'])
        self.assertIn('Grafik: Weg vom Hof zum Wald als Skizze', prompt)
        self.assertIn('- „Hof“\n- „Wald“\n- „2 km“', prompt)
        self.assertNotIn('Ohne Schrift', prompt)
        plain, _ = images.build_prompt(self.base, config, '1.1', 'Ablauf als Schaubild', kind='graphic')
        self.assertIn('Beschriftungen nur, wo sie zum Verständnis nötig sind', plain)
        self.assertNotIn('Ohne Schrift', plain)
        scene, _ = images.build_prompt(self.base, config, '1.1', 'Opi am Hafen')
        self.assertIn('Ohne Schrift, Buchstaben oder Logos im Bild.', scene)
        with self.assertRaisesRegex(SystemExit, 'nur bei Grafiken'):
            images.build_prompt(self.base, config, '1.1', 'Opi am Hafen', labels=['Hafen'])
        out = subprocess.run([sys.executable, str(ROOT / 'scripts/images.py'), str(self.base), 'prompt', '1.1',
                              '--scene', 'Karte', '--kind', 'graphic', '--labels', 'Hof', 'Wald'],
                             capture_output=True, text=True, check=True).stdout
        self.assertIn('- „Wald“', out)
        self.assertNotIn('Ohne Schrift', out)

    def test_prompt_requires_explicitly_approved_visual_references(self):
        ref = reference_images.add(
            self.base, self.tmp / 'bild.png', 'Opi Porträt',
            description='Weißer Bart, grüner Hut',
            roles=['visual_reference'], origin='provided',
            links=[{'kind': 'person', 'id': 'char-opi'}])
        with self.assertRaisesRegex(SystemExit, 'nicht als visuelle Referenz freigegeben'):
            images.build_prompt(self.base, load(self.base)[1], '1.1', 'Opi am Hafen',
                                reference_ids=[ref['id']])
        reference_images.set_status(self.base, ref['id'], 'approved')
        prompt, _ = images.build_prompt(self.base, load(self.base)[1], '1.1', 'Opi am Hafen',
                                        reference_ids=[ref['id']])
        self.assertIn('Ausdrücklich ausgewählte visuelle Referenzen', prompt)
        self.assertIn('Weißer Bart, grüner Hut', prompt)
        self.assertIn('Bilddateien zusätzlich an den Bilddienst übergeben', prompt)

    def test_add_records_selected_reference_ids_and_exact_file_hash(self):
        ref = reference_images.add(
            self.base, self.tmp / 'bild.png', 'Opi Referenz',
            description='Weißer Bart, grüner Hut',
            roles=['visual_reference'], origin='provided',
            links=[{'kind': 'person', 'id': 'char-opi'}])
        reference_images.set_status(self.base, ref['id'], 'approved')
        meta, folder = self.add(reference_ids=[ref['id']])
        run = (self.base / folder / 'run-001.md').read_text(encoding='utf-8')
        frontmatter = run.split('---\n', 2)[1]
        record = yaml.safe_load(frontmatter)['visual_references'][0]
        self.assertEqual(record['id'], ref['id'])
        self.assertEqual(record['file'], ref['file'])
        expected = hashlib.sha256((self.base / 'reference-images' / ref['file']).read_bytes()).hexdigest()
        self.assertEqual(record['sha256'], expected)
        self.assertIn('Verwendete visuelle Referenzen', run)
        self.assertIn(expected, run)

    def test_add_rejects_unapproved_reference(self):
        ref = reference_images.add(self.base, self.tmp / 'bild.png', 'Nicht freigegeben')
        with self.assertRaisesRegex(SystemExit, 'nicht als visuelle Referenz freigegeben'):
            self.add(reference_ids=[ref['id']])

    def test_add_rejects_truncated_png_before_writing_files(self):
        image = self.tmp / 'bild.png'
        data = image.read_bytes()
        image.write_bytes(data[:len(data) // 3])
        with self.assertRaisesRegex(ValueError, 'beschädigt oder unvollständig'):
            self.add()
        _, config = load(self.base)
        section = config['structure']['chapters'][0]['sections'][0]
        folder = self.base / config['structure']['chapters'][0]['path'] / 'images' / section['id']
        self.assertFalse(folder.exists())

    def test_add_writes_meta_and_run(self):
        meta, folder = self.add(names=['Opi'])
        self.assertEqual(meta['id'], 'img-opi-und-strolchi-auf-der-bank')
        self.assertEqual((meta['status'], meta['ai_generated'], meta['width_px']), ('draft', True, 120))
        run = (self.base / folder / 'run-001.md').read_text(encoding='utf-8')
        self.assertIn('type: illustration', run)
        self.assertIn('variants: 3', run)
        second, _ = self.add(source='own', provider='')
        self.assertEqual(second['id'], 'img-opi-und-strolchi-auf-der-bank-2')
        self.assertFalse(second['ai_generated'])
        self.assertNotIn('run', second)
        self.assertEqual(validate_project.check_project(self.base), [])

    def test_validation(self):
        meta, folder = self.add()
        self.place('img-gibt-es-nicht')
        errors = validate_project.check_project(self.base)
        self.assertTrue(any('Bild img-gibt-es-nicht gibt es nicht' in e for e in errors), errors)
        y = self.base / folder / f'{meta["id"]}.yml'
        y.write_text(y.read_text(encoding='utf-8').replace('section_id: sec-01-01', 'section_id: sec-01-02'), encoding='utf-8')
        self.assertTrue(any('(Ordner)' in e for e in validate_project.check_project(self.base)))

    def test_draft_blocks_approved_passes(self):
        meta, _ = self.add()
        self.place(meta['id'])
        approve_chapter_1(self.base)
        _, config = load(self.base)
        parts, mparts = assemble.book_parts(self.base, config), assemble.matter_parts(self.base, config)
        self.assertEqual(assemble.problems(parts, config, mparts, self.base),
                         ['Bild „Opi und Strolchi auf der Bank“ in Kapitel 1 ist nicht freigegeben'])
        md, used = assemble.resolve_images(self.base, config, assemble.book_body(parts, mparts), proof=True)
        self.assertIn('[Bild: Entwurf, nicht freigegeben]{.gwstatus}', md)
        self.approve(meta)
        self.assertEqual(assemble.problems(parts, config, mparts, self.base), [])
        md, used = assemble.resolve_images(self.base, config, assemble.book_body(parts, mparts))
        self.assertRegex(md, r'!\[Opi und Strolchi auf der Bank\]\(/[^)]+/img-opi-und-strolchi-auf-der-bank\.png\)'
                             r'\{#img-opi-und-strolchi-auf-der-bank width=100%\}')
        self.assertEqual([m['id'] for m in used], [meta['id']])
        self.assertEqual(build_edition.image_credit(used, config), 'Die Abbildung ist mit KI erzeugt (OpenAI ChatGPT).')
        self.assertIn('120 px Breite', build_edition.image_notes(used, {'page_size': 'a5'})[0])
        config['images']['credit_in_imprint'] = False
        self.assertEqual(build_edition.image_credit(used, config), '')

    def test_layout_position_and_width(self):
        """Medienplatzierung (#54): Position oben/unten, links/rechts mit Textumfluss, Breite in Prozent."""
        import shutil as _sh
        import subprocess as _sp
        meta, _ = self.add()
        self.place(meta['id'])
        out = _sp.run([sys.executable, str(ROOT / 'scripts/images.py'), str(self.base), 'layout', meta['id'],
                       '--position', 'bottom-right', '--width', '40'], capture_output=True, text=True, check=True).stdout
        self.assertIn('unten rechts, 40 %', out)
        self.assertEqual(validate_project.check_project(self.base), [])
        approve_chapter_1(self.base)
        self.approve(meta)
        _, config = load(self.base)
        ch = config['structure']['chapters'][0]
        md, _, _ = assemble.chapter_markdown(self.base, ch, 1)
        paras = [p for p in md.split('\n\n') if p.strip()]
        ref = next(i for i, p in enumerate(paras) if 'bild:' in p)
        sec_end = next((i for i in range(ref + 1, len(paras)) if paras[i].startswith('## ')), len(paras))
        self.assertEqual(sec_end - ref, 2)   # vor dem letzten Absatz des Abschnitts
        body, used = assemble.resolve_images(self.base, config, md)
        self.assertRegex(body, r'gwpos=right gwratio=[0-9.]+ width=40%\}')
        self.assertIn('\\babelprovide[main,import]{ngerman}', build_edition.babel_tex('de'))   # ohne bidi=default (wrapfig)
        self.assertIn('{naustrian}', build_edition.babel_tex('de-AT'))
        if _sh.which('pandoc'):
            lua = str(ROOT / 'templates/book/merkkasten.lua')
            tex = _sp.run(['pandoc', '-f', 'markdown', '-t', 'latex', '--lua-filter', lua], input=body,
                          capture_output=True, text=True, check=True).stdout
            self.assertIn('\\begin{wrapfigure}{r}{0.40\\textwidth}', tex)
            self.assertIn('\\needspace{', tex)
            html = _sp.run(['pandoc', '-f', 'markdown', '-t', 'html', '--lua-filter', lua], input=body,
                           capture_output=True, text=True, check=True).stdout
            self.assertRegex(html, r'<figure [^>]*class="gw-right"[^>]*style="width:40%"')
            import tempfile as _tf, zipfile as _zf
            with _tf.TemporaryDirectory() as tmp:
                docx = Path(tmp) / 'b.docx'
                _sp.run(['pandoc', '-f', 'markdown', '-o', str(docx), '--lua-filter', lua], input=body, text=True, check=True)
                self.assertTrue(build_edition.docx_float_images(docx))
                xml = _zf.ZipFile(docx).read('word/document.xml').decode()
                self.assertIn('w:tblpXSpec="right"', xml)   # schwebende Tabelle am rechten Rand, Text fließt herum
                self.assertNotIn('gwpos:', xml)
        _sp.run([sys.executable, str(ROOT / 'scripts/images.py'), str(self.base), 'layout', meta['id'], '--position', 'text'],
                check=True, capture_output=True)
        body, _ = assemble.resolve_images(self.base, config, assemble.chapter_markdown(self.base, ch, 1)[0])
        self.assertNotIn('gwpos', body)

    def test_one_medium_per_section(self):
        """Zwei Medien im selben Abschnitt und doppelt eingefügte Bilder werden abgelehnt."""
        first, _ = self.add()
        second, _ = self.add(caption='Strolchi schläft')
        self.place(first['id'])
        self.assertEqual(validate_project.check_project(self.base), [])
        self.place(second['id'])
        errors = validate_project.check_project(self.base)
        self.assertTrue(any('2 Medien im Abschnitt, erlaubt ist eines' in e for e in errors), errors)
        approve_chapter_1(self.base)
        self.approve(first)
        self.approve(second)
        _, config = load(self.base)
        parts, mparts = assemble.book_parts(self.base, config), assemble.matter_parts(self.base, config)
        self.assertIn('Abschnitt 1.1: 2 Medien im Abschnitt, erlaubt ist eines '
                      f'({first["id"]}, {second["id"]})', assemble.problems(parts, config, mparts, self.base))

    def test_same_image_twice(self):
        meta, _ = self.add()
        self.place(meta['id'])
        _, config = load(self.base)
        p = self.base / config['structure']['chapters'][0]['sections'][1]['path']
        p.write_text(p.read_text(encoding='utf-8') + f'\n![](bild:{meta["id"]})\n', encoding='utf-8')
        errors = validate_project.check_project(self.base)
        self.assertTrue(any(f'Bild {meta["id"]} ist mehrfach eingefügt' in e for e in errors), errors)

    def test_variants_do_not_count(self):
        """Nicht eingefügte Varianten im selben Abschnitt sind keine Platzierung."""
        meta, _ = self.add()
        self.add(caption='Variante 2')
        self.place(meta['id'])
        self.assertEqual(validate_project.check_project(self.base), [])
    def test_alt_text_separate_from_caption(self):
        """Gespeicherter Alternativtext gelangt getrennt von der Bildunterschrift in die Ausgabe."""
        meta, _ = self.add(alt='Ein alter Mann sitzt mit einem "kleinen" Hund auf einer Holzbank \\ im Park.')
        self.place(meta['id'])
        approve_chapter_1(self.base)
        self.approve(meta)
        _, config = load(self.base)
        parts, mparts = assemble.book_parts(self.base, config), assemble.matter_parts(self.base, config)
        md, _ = assemble.resolve_images(self.base, config, assemble.book_body(parts, mparts))
        self.assertIn('![Opi und Strolchi auf der Bank](', md)
        self.assertIn('alt="Ein alter Mann sitzt mit einem \\"kleinen\\" Hund auf einer Holzbank \\\\ im Park."', md)
        if not shutil.which('pandoc'):
            self.skipTest('pandoc fehlt')
        html = subprocess.run(['pandoc', '-f', 'markdown', '-t', 'html'], input=md, capture_output=True,
                              text=True, check=True).stdout
        self.assertIn('alt="Ein alter Mann sitzt mit einem &quot;kleinen&quot; Hund auf einer Holzbank \\ im Park."', html)
        self.assertIn('<figcaption>Opi und Strolchi auf der Bank</figcaption>', html)

    def test_views(self):
        meta, _ = self.add()
        run = lambda *a: subprocess.run([sys.executable, str(ROOT / 'scripts/render_view.py'), str(self.base), *a, '--text'],
                                        capture_output=True, text=True, check=True).stdout
        out = run('images', '1.1')
        self.assertIn('Bildstil des Buchs: Aquarell, weiche Farben · Figuren im Abschnitt: Strolchi, Opi', out)
        self.assertIn('✏️ Entwurf | Auftrag kopiert | nein |', out)
        conf = run('approval-image', meta['id'])
        self.assertIn('Bild freigeben', conf)
        self.assertIn('⚠️ 120 px breit.', conf)
        self.assertIn('`BI` Bilder', run('section', '1.1'))

    @unittest.skipUnless(shutil.which('pandoc') and shutil.which('xelatex') and shutil.which('pdfimages'),
                         'pandoc, xelatex oder poppler-utils fehlen')
    def test_edition_with_image(self):
        png(self.tmp / 'bild.png', 2000, 1400)
        meta, _ = self.add()
        self.place(meta['id'])
        approve_chapter_1(self.base)
        self.approve(meta)
        out = self.tmp / 'out'
        fake_github(self, self.base, edition=1)
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/build_edition.py'), str(self.base), '--edition', '1',
                            '--out', str(out)], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        tag = yaml.safe_load((out / 'edition.yml').read_text(encoding='utf-8'))['tag']
        listing = subprocess.run(['pdfimages', '-list', str(out / f'{tag}.pdf')], capture_output=True, text=True).stdout
        self.assertIn(' 2000  1400 ', listing)
        text = subprocess.run(['pdftotext', str(out / f'{tag}.pdf'), '-'], capture_output=True, text=True).stdout
        self.assertIn('Opi und Strolchi auf der Bank', text)
        self.assertIn('Die Abbildung ist mit KI erzeugt', text)
        import zipfile
        with zipfile.ZipFile(out / f'{tag}.epub') as z:
            self.assertTrue(any(n.endswith('.png') for n in z.namelist()))
        from docx import Document
        # Bild und Kennzeichen zur KI-Angabe im Impressum (#400)
        self.assertEqual(len(Document(str(out / f'{tag}.docx')).inline_shapes), 2)


    def pdf_pages(self, args):
        out = self.tmp / 'out'
        if '--edition' in args:
            fake_github(self, self.base, edition=int(args[args.index('--edition') + 1]))
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/build_edition.py'), str(self.base), '--out', str(out),
                            '--formats', 'pdf'] + args, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        pdf = str(next(out.glob('*.pdf')))
        info = subprocess.run(['pdfinfo', pdf], capture_output=True, text=True).stdout
        n = int(next(l.split()[-1] for l in info.splitlines() if l.startswith('Pages:')))
        pages = [subprocess.run(['pdftotext', '-f', str(i), '-l', str(i), pdf, '-'], capture_output=True,
                                text=True).stdout.replace('\n', ' ') for i in range(1, n + 1)]
        shutil.rmtree(out)
        return lambda text: [i for i, p in enumerate(pages) if text in p]

    @unittest.skipUnless(shutil.which('pandoc') and shutil.which('xelatex') and shutil.which('pdfinfo'),
                         'pandoc, xelatex oder poppler-utils fehlen')
    def test_pdf_keeps_media_with_heading_and_text_order(self):
        """Bildtest 08.11.: Bild gleitet nicht weg; Überschrift, Bild und Entwurfsvermerk bleiben zusammen."""
        png(self.tmp / 'bild.png', 1400, 2000)
        meta, _ = self.add(caption='BILDUNTERSCHRIFT')
        _, config = load(self.base)
        sec1, sec2 = config['structure']['chapters'][0]['sections'][:2]
        fill = '\n\n'.join(['Füllsatz mit etwas Text, damit die Seite voll wird und der Umbruch prüfbar ist. ' * 3] * 2)
        p = self.base / sec1['path']
        p.write_text(p.read_text(encoding='utf-8').replace('Der Brief lag dort sechs Monate.', fill + '\n\nVORTEXT.', 1),
                     encoding='utf-8')
        q = self.base / sec2['path']                       # reiner Medienabschnitt
        pre, post = q.read_text(encoding='utf-8').split('## Manuskript\n', 1)
        rest = post[post.index('\n## '):] if '\n## ' in post else ''
        q.write_text(pre + f'## Manuskript\n\n![](bild:{meta["id"]})\n' + rest, encoding='utf-8')
        approve_chapter_1(self.base)
        find = self.pdf_pages(['--proof'])
        page = find('BILDUNTERSCHRIFT')
        self.assertEqual(len(page), 1)
        self.assertIn(page[0], find(sec2['title']))       # Überschrift auf derselben Seite
        self.assertIn(page[0], find('Bild: Entwurf, nicht freigegeben'))
        # Text nach dem Bild steht nicht davor (keine Gleitplatzierung)
        q.write_text(pre + f'## Manuskript\n\nVOR DEM BILD.\n\n![](bild:{meta["id"]})\n\nNACH DEM BILD.\n' + rest,
                     encoding='utf-8')
        approve_chapter_1(self.base)
        self.approve(meta)
        find = self.pdf_pages(['--edition', '1'])
        self.assertLessEqual(find('VOR DEM BILD')[0], find('BILDUNTERSCHRIFT')[0])
        self.assertLessEqual(find('BILDUNTERSCHRIFT')[0], find('NACH DEM BILD')[0])
        self.assertEqual(find('Bild: Entwurf'), [])

if __name__ == '__main__':
    unittest.main()
