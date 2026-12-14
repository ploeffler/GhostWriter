"""Q146: Stilauflösung ohne Renderer und sichere native PDF-Fußzeilen."""
import copy
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml
from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import pdf_styles
import plugins
import plugin_sync
import build_edition
from render_view import TYPESETTING_DEFAULT


class StyleTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.book = Path(self.tmp.name)
        self.folder = self.book / '.ghostwriter/plugins/pdf-gestaltung'
        self.folder.mkdir(parents=True)
        self.style = {'format': 1, 'values': {'font': 'termes', 'colors': {'text': '#123456'},
                                            'background': {'color': '#abcdef', 'page_types': ['text']}},
                      'formats': {'pdf_print': {'background': False}}}
        self.pin = {'plugin': 'pdf-gestaltung', 'style': 'beispiel', 'version': '1.0.0', 'commit': 'a' * 40}
        for name in plugins.REQUIRED_FILES:
            (self.folder / name).write_text('Beispiel\n')
        self.manifest = {'name': 'pdf-gestaltung', 'title': {'de': 'PDF', 'en': 'PDF'}, 'version': '1.0.0',
                         'ghostwriter': '>=1.8', 'kinds': ['data'], 'data_levels': ['book','series','library'],
                         'pdf_styles': {'beispiel': 'stil.yml'}}
        self.cfg = {'project': {'title': 'Beispiel'}, 'plugins': {'pdf-gestaltung': {'use_library': True}},
                    'typesetting': {'styles': self.pin}}
        self.save()

    def save(self):
        (self.folder / 'plugin.yml').write_text(yaml.safe_dump(self.manifest))
        (self.folder / 'stil.yml').write_text(yaml.safe_dump(self.style))
        (self.book / 'ghostwriter.yml').write_text(yaml.safe_dump(self.cfg))
        state = {'plugins': {'pdf-gestaltung': {**{k:self.pin[k] for k in ('version','commit')},
                                              'sha256': plugin_sync.tree_digest(self.folder)}}}
        (self.book / plugin_sync.STATE).write_text(yaml.safe_dump(state))

    def resolve(self, output='pdf'):
        return pdf_styles.resolve(self.book, self.cfg, output)

    def test_old_book_and_unfilled_defaults(self):
        cfg = {'typesetting': {'page_numbers': 'footer_outer'}}
        self.assertEqual(pdf_styles.resolve(self.book, cfg)['values'], {'page_numbers': 'footer_outer'})
        self.assertEqual(build_edition.layout_tex(dict(TYPESETTING_DEFAULT), {'title':'Buch'}), '')

    def test_real_load_does_not_promote_metadata_defaults(self):
        from render_view import load
        from assemble import metadata
        _, cfg = load(self.book)
        self.assertNotIn('font', cfg['typesetting'])
        meta = metadata(cfg, 1, '2026-12-11')
        self.assertEqual(meta['typesetting']['font'], 'serif')
        result = pdf_styles.resolve(self.book, cfg)
        self.assertEqual(result['values']['font'], 'termes')
        self.assertEqual(result['sources']['font'], 'plugin')

    def test_screen_background_is_not_printed_by_default(self):
        self.style.pop('formats')
        self.save()
        self.assertEqual(self.resolve()['values']['background']['color'], '#abcdef')
        self.assertIs(self.resolve('pdf_print')['values']['background'], False)
        self.assertEqual(self.resolve('pdf_print')['sources']['background'], 'print-default')

    def test_plugin_pin_and_deterministic_sources(self):
        one = self.resolve()
        self.assertEqual(one, self.resolve())
        self.assertEqual(one['values']['font'], 'termes')
        self.assertEqual(one['sources']['colors.text'], 'plugin')
        self.assertEqual(one['selected'], self.pin)
        self.assertIn('angewandt', one['notes'][0])

    def test_precedence_per_key_explicit_core_and_format(self):
        data = [
            ('book', {'values': {'colors': {'heading':'#333333'},'footer':{'rule':False}},
                      'formats':{'pdf_print':{'colors':{'text':'#555555'}}}}),
            ('series', {'values': {'colors': {'text':'#222222','heading':'#222222'},'footer':{'rule':True}}}),
            ('library', {'values': {'colors': {'text':'#111111'},'font':'sans'}})]
        layers = [{'level': level, 'read': lambda rel,d=d: yaml.safe_dump(d)} for level,d in data]
        self.cfg['typesetting'].update({'font':'schola','footer':{'page_format':'– {page} –'},
                                        'pdf_formats':{'pdf_print':{'footer':{'rule':True}}}})
        with patch.object(plugins, 'data_layers', return_value=layers):
            value = self.resolve('pdf_print')
        self.assertEqual(value['values']['font'], 'schola')
        self.assertEqual(value['values']['colors'], {'text':'#555555','heading':'#333333'})
        self.assertEqual(value['values']['footer'], {'rule':True,'page_format':'– {page} –'})
        self.assertEqual(value['sources']['footer.rule'], 'typesetting.pdf_print')
        self.assertEqual(value['sources']['colors.heading'], 'book')

    def test_real_library_and_book_layer(self):
        lib = self.book / 'bibliothek/plugins'
        (lib / 'pdf-gestaltung').mkdir(parents=True)
        (lib / 'pdf-gestaltung/style.yml').write_text('values:\n  font: sans\n  footer:\n    rule: true\n')
        local = self.book / 'plugins/pdf-gestaltung'
        local.mkdir(parents=True)
        (local / 'style.yml').write_text('values:\n  footer:\n    rule: false\n')
        with patch.dict('os.environ', {'GHOSTWRITER_PLUGINS_DIR':str(lib)}):
            result = self.resolve()
        self.assertEqual(result['values']['font'],'sans')
        self.assertFalse(result['values']['footer']['rule'])
        self.assertEqual(result['sources']['font'],'library')
        self.assertEqual(result['sources']['footer.rule'],'book')

    def test_footer_code_note_with_page_numbers_in_header(self):
        self.cfg['typesetting']['page_numbers'] = 'header'
        self.cfg['typesetting']['footer'] = {'code': 'text'}
        self.save()
        self.assertTrue(any('Leser-Code' in note for note in self.resolve()['notes']))
        self.cfg['typesetting']['footer'] = {'code': 'none'}
        self.save()
        self.assertTrue(any('keine Wirkung' in note for note in self.resolve()['notes']))

    def test_format_separation_and_off(self):
        self.assertIs(self.resolve('pdf_print')['values']['background'], False)
        self.assertEqual(self.resolve()['values']['background']['color'],'#abcdef')
        self.cfg['typesetting']['footer']={'rule':True,'code':'qr'}
        self.cfg['typesetting']['pdf_formats']={'pdf_print':{'footer':{'rule':False,'code':'none'}}}
        screen=pdf_styles.native_typesetting(self.cfg['typesetting'])
        paper=pdf_styles.native_typesetting(self.cfg['typesetting'],'pdf_print')
        self.assertTrue(screen['footer']['rule']);self.assertFalse(paper['footer']['rule'])
        self.assertEqual(paper['footer']['code'],'none')

    def test_unknown_values_fonts_and_placeholders_fail(self):
        for value in ({'font':'RemoteFont'}, {'surprise':1}, {'header':{'text':'{secret}'}},
                      {'footer':{'page_format':'{chapter}'}}, {'footer':{'code_format':'{page}'}},
                      {'footer':{'page_format':'{page'}}, {'header':{'text':r'\input{file}'}},
                      {'footer':{'rule_width':'10cm'}}):
            with self.subTest(value=value), self.assertRaises(ValueError):
                pdf_styles.validate(value,'values')
        pdf_styles.validate({'header':{'text':'{book} {chapter} {section} {page}'},
                             'footer':{'code_format':'{chapter_id}'}},'values')

    def test_missing_plugin_or_pin_or_modified_content_fails(self):
        self.cfg['typesetting']['styles']['version']='9.0.0'
        with self.assertRaisesRegex(ValueError,'Version'):
            self.resolve()
        self.cfg['typesetting']['styles']['version']='1.0.0'
        self.cfg['typesetting']['styles']['commit']='b'*40
        with self.assertRaisesRegex(ValueError,'Quellpin'):
            self.resolve()
        self.cfg['typesetting']['styles']['commit']='a'*40
        (self.folder/'README.md').write_text('verändert')
        with self.assertRaisesRegex(ValueError,'Quellpin'):
            self.resolve()

    def test_missing_style_or_bad_data_is_not_fallback(self):
        self.cfg['typesetting']['styles']['style']='unbekannt'
        with self.assertRaisesRegex(ValueError,'Katalog'):
            self.resolve()
        self.cfg['typesetting']['styles']['style']='beispiel'
        self.manifest['kinds']=[]
        self.save()
        self.assertTrue(plugins.check(self.folder))
        with self.assertRaises(ValueError):
            self.resolve()

    def test_resource_paths_symlinks_missing_and_invalid_yaml(self):
        outside=self.book/'outside';outside.write_text('nicht im Plugin')
        for name in ('../outside','/etc/passwd','https://example.com/image.png','missing.png'):
            with self.subTest(name=name), self.assertRaises(ValueError):
                pdf_styles.safe_file(self.folder,name)
        (self.folder/'verweis').symlink_to(outside)
        with self.assertRaisesRegex(ValueError,'Symlink'):
            pdf_styles.safe_file(self.folder,'verweis')
        (self.folder/'verweis').unlink()
        (self.folder/'stil.yml').write_text('format: [\n')
        with self.assertRaisesRegex(ValueError,'Stildatei'):
            pdf_styles.load_style(self.folder,'stil.yml')

    def test_missing_asset_and_unknown_schema_keys_rejected_by_registry(self):
        self.style['values']['background']={'image':'fehlt.png'}
        self.save()
        self.assertTrue(any('Ressource fehlt' in e for e in plugins.check(self.folder)))
        self.style['values']['background']=False
        self.style['values']['evil']='x'
        self.save()
        self.assertTrue(plugins.check(self.folder))

    def test_schema_optional_fields_and_separation(self):
        schema=json.loads((ROOT/'schemas/ghostwriter.schema.json').read_text())['properties']['typesetting']
        validator=Draft202012Validator(schema)
        self.assertFalse(list(validator.iter_errors({'footer':{'rule':True,'code':'text','code_format':'{chapter_id}'},
                                                    'styles':self.pin,'pdf_formats':{'pdf_print':{'footer':{'rule':False}}}})))
        self.assertTrue(list(validator.iter_errors({'footer':{'rule_width':r'\input'}})))
        self.assertTrue(list(validator.iter_errors({'pdf_formats':{'epub':{}}})))


class FooterTest(unittest.TestCase):
    def tex(self, footer, numbers='footer_center'):
        return build_edition.layout_tex(dict(TYPESETTING_DEFAULT,page_numbers=numbers,footer=footer),{'title':'T'})

    def test_rule_format_and_code_rendering(self):
        tex=self.tex({'rule':True,'rule_width':'0.6pt','page_format':'– {page} – & 50%',
                      'code':'qr','code_format':'{chapter_id}'})
        self.assertIn('footsepline=0.6pt',tex)
        self.assertIn(r'\thepage',tex)
        self.assertIn(r'\& 50\%',tex)
        self.assertIn('gwfeedback',tex)
        self.assertIn(r'\gwfeedbackset',tex)
        self.assertIn(r'\includegraphics[height=1.5cm]',tex)
        self.assertIn(r'\setlength{\footheight}{2.3cm}',tex)
        self.assertNotIn('qrcode',tex)
        self.assertNotIn('chapter_id',tex)
        proof=build_edition.proof_tex(TYPESETTING_DEFAULT,'Probedruck','2026-12-11')
        self.assertIn('gwproof',proof)
        self.assertNotIn('gwfeedback',proof)
        self.assertNotIn('footsepline',self.tex({'rule':False}))
        self.assertNotIn('gwfeedback',self.tex({'code':'none'}))
        self.assertIn('gwfeedback',self.tex({'code':'text'}))
        self.assertIn('gwfeedback',self.tex({'code':'qr'},'header'))
        self.assertNotIn('footsepline',self.tex({'rule':True},'header'))

    def test_feedback_markdown_sets_and_clears_codes(self):
        body = '# Vorwort\n\nText\n\n# Kapitel Eins\n\nA\n\n# Nachwort\n'
        out = build_edition.feedback_markdown(
            body, ['Kapitel Eins'], [('GWF1-K7F3Q9M', 'gwf-K7F3Q9.png')])
        self.assertEqual(out.count(r'\gwfeedbackset{}{}'), 2)
        self.assertIn(r'\gwfeedbackset{GWF1-K7F3Q9M}{gwf-K7F3Q9.png}', out)
        self.assertLess(out.index(r'\gwfeedbackset{}{}'), out.index('# Vorwort'))
        self.assertLess(out.index('# Kapitel Eins'), out.index(r'\gwfeedbackset{GWF1-K7F3Q9M}'))
        self.assertLess(out.index(r'\gwfeedbackset{GWF1-K7F3Q9M}'), out.index('# Nachwort'))

    def test_feedback_markdown_ignores_headings_in_code_fence(self):
        body = '```\n# Kein Kapitel\n```\n'
        self.assertEqual(build_edition.feedback_markdown(body, [], []), body)

    def test_feedback_markdown_requires_all_chapter_headings(self):
        with self.assertRaises(ValueError):
            build_edition.feedback_markdown('# Anders\n', ['Kapitel Eins'], [('GWF1-K7F3Q9M', '')])

    @unittest.skipUnless(shutil.which('xelatex') and shutil.which('pdftotext'),'XeLaTeX/Poppler fehlt')
    def test_real_pdf_prints_chapter_code(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            layout=self.tex({'rule':True,'page_format':'– {page} –','code':'text'})
            tex=('\\documentclass{scrbook}\n\\usepackage{fontspec}\n\\setmainfont{TeX Gyre Pagella}\n'
                 +layout+'\n\\begin{document}\\chapter{Beispiel}\\gwfeedbackset{GWF1-K7F3Q9M}{}'
                 'Erster Absatz.\\newpage Zweiter Absatz.\\end{document}\n')
            (root/'test.tex').write_text(tex)
            run=subprocess.run(['xelatex','-interaction=nonstopmode','-halt-on-error','test.tex'],cwd=root,capture_output=True,text=True)
            self.assertEqual(run.returncode,0,run.stdout[-3500:])
            text=subprocess.check_output(['pdftotext','-layout',str(root/'test.pdf'),'-'],text=True)
        self.assertGreaterEqual(text.count('GWF1-K7F3Q9M'),2)

    @unittest.skipUnless(shutil.which('xelatex') and shutil.which('pdftotext'),'XeLaTeX/Poppler fehlt')
    def test_real_pdf_keeps_text_page_mark_and_proof(self):
        """Echter Satz mit Code-Zeile und unabhängigem Probedruckvermerk."""
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            layout=self.tex({'rule':True,'page_format':'– {page} –','code':'qr'})
            tex=('\\documentclass{scrbook}\n\\usepackage{fontspec}\n\\setmainfont{TeX Gyre Pagella}\n'
                 +layout+build_edition.proof_tex(TYPESETTING_DEFAULT,'Probedruck','2026-12-11')
                 +'\n\\begin{document}\\chapter{Beispiel}Erster Absatz.\\newpage Zweiter Absatz.\\end{document}\n')
            (root/'test.tex').write_text(tex)
            run=subprocess.run(['xelatex','-interaction=nonstopmode','-halt-on-error','test.tex'],cwd=root,capture_output=True,text=True)
            self.assertEqual(run.returncode,0,run.stdout[-3500:])
            text=subprocess.check_output(['pdftotext','-layout',str(root/'test.pdf'),'-'],text=True)
            self.assertIn('Erster Absatz.',text)
            self.assertIn('Zweiter Absatz.',text)
            self.assertIn('Probedruck',text)
            self.assertRegex(text, r'–\s*1\s*–')
            self.assertRegex(text, r'–\s*2\s*–')


if __name__=='__main__':
    unittest.main()


class RenderTest(StyleTest):
    """Q147: Stilwerte werden auf Satz und LaTeX angewandt."""

    def test_apply_merges_values_into_typesetting(self):
        ts, result = pdf_styles.apply(self.book, self.cfg, 'pdf', {'page_size': 'a5'})
        self.assertEqual(ts['font'], 'termes')
        self.assertEqual(ts['page_size'], 'a5')
        self.assertNotIn('_style', result)
        tex = '\n'.join(ts['_style'])
        self.assertIn('\\definecolor{gwtext}{HTML}{123456}', tex)
        self.assertIn('\\definecolor{gwbackground}{HTML}{ABCDEF}', tex)
        self.assertIn('\\rule{\\paperwidth}{\\paperheight}', tex)

    def test_print_drops_screen_background(self):
        ts, _ = pdf_styles.apply(self.book, self.cfg, 'pdf_print', {})
        tex = '\n'.join(ts['_style'])
        self.assertNotIn('gwbackground', tex)
        self.assertEqual(ts['font'], 'termes')

    def test_apply_without_style_keeps_typesetting(self):
        self.cfg['typesetting'].pop('styles')
        self.cfg['plugins'] = {}
        self.save()
        before = {'font': 'serif', 'page_size': 'a5'}
        ts, result = pdf_styles.apply(self.book, self.cfg, 'pdf', dict(before))
        self.assertEqual({k: ts[k] for k in before}, before)
        self.assertEqual(ts['_style'], [])
        self.assertEqual(result['values'], {})

    def test_header_text_is_escaped_and_uses_marks(self):
        values = {'header': {'text': 'A & B – {book} · {chapter} · {page}', 'mode': 'chapter'}}
        tex = '\n'.join(pdf_styles.style_tex(values, 'Mein Buch'))
        self.assertIn('A \\& B', tex)
        self.assertIn('Mein Buch · \\leftmark · \\thepage', tex)
        self.assertIn('\\automark[chapter]{chapter}', tex)

    def test_header_off_clears_page_style(self):
        tex = pdf_styles.style_tex({'header': False})
        self.assertEqual(tex, ['\\clearpairofpagestyles'])

    def test_frame_defaults_to_black(self):
        tex = '\n'.join(pdf_styles.style_tex({'frame': {'width': '1pt'}}))
        self.assertIn('\\definecolor{gwframe}{HTML}{000000}', tex)
        self.assertIn('\\fboxrule}{1pt}', tex)

    def test_background_pages_and_image(self):
        (self.folder / 'bild.png').write_bytes(b'\x89PNG\r\n\x1a\n')
        values = {'background': {'image': 'bild.png', 'fit': 'contain', 'opacity': 0.25, 'pages': 'chapter_start'}}
        path = pdf_styles.safe_file(self.folder, 'bild.png').as_posix()
        tex = '\n'.join(pdf_styles.style_tex(values, None, path))
        self.assertIn('\\newif\\ifgwstylechapterstart', tex)
        self.assertIn('keepaspectratio', tex)
        self.assertIn('\\transparent{0.25}', tex)
        self.assertIn('\\ifgwstylechapterstart', tex)

    @unittest.skipUnless(shutil.which('xelatex'), 'XeLaTeX fehlt')
    def test_real_pdf_with_style(self):
        doc = ('\\documentclass{article}\n\\usepackage{xcolor}\n'
               + '\n'.join(pdf_styles.style_tex({'colors': {'text': '#112233'},
                                                 'background': {'color': '#eeeeee'}})) +
               '\n\\begin{document}\nText\n\\end{document}\n')
        root = Path(self.tmp.name) / 'tex'
        root.mkdir()
        (root / 'stil.tex').write_text(doc, encoding='utf-8')
        run = subprocess.run(['xelatex', '-interaction=nonstopmode', '-halt-on-error', 'stil.tex'],
                             cwd=root, capture_output=True, text=True)
        self.assertEqual(run.returncode, 0, run.stdout[-800:])
        self.assertTrue((root / 'stil.pdf').is_file())


class ChoiceTest(StyleTest):
    """Q148: Stilwahl im Buch (Chat und Web schreiben dieselbe Datei)."""

    def test_catalog_lists_installed_styles(self):
        self.assertEqual(pdf_styles.catalog(self.book),
                         {'beispiel': {'version': '1.0.0', 'commit': 'a' * 40}})

    def test_select_writes_pin_and_keeps_own_values(self):
        self.cfg['typesetting'].pop('styles')
        self.save()
        path = self.book / 'plugins/pdf-gestaltung/style.yml'
        path.parent.mkdir(parents=True)
        path.write_text('values:\n  font: sans\n', encoding='utf-8')
        pin = pdf_styles.select(self.book, 'beispiel')
        self.assertEqual(pin, {'plugin': 'pdf-gestaltung', 'style': 'beispiel',
                               'version': '1.0.0', 'commit': 'a' * 40})
        data = yaml.safe_load(path.read_text(encoding='utf-8'))
        self.assertEqual(data['values'], {'font': 'sans'})
        self.assertEqual(pdf_styles.selection(self.book)['source'], 'book')
        self.assertEqual(pdf_styles.resolve(self.book, self.cfg)['selected'], pin)

    def test_unselect_inherits_again(self):
        self.cfg['typesetting'].pop('styles')
        self.save()
        pdf_styles.select(self.book, 'beispiel')
        path = self.book / 'plugins/pdf-gestaltung/style.yml'
        self.assertTrue(path.exists())
        self.assertTrue(pdf_styles.unselect(self.book))
        self.assertFalse(path.exists())
        self.assertEqual(pdf_styles.selection(self.book)['source'], 'inherited')

    def test_unselect_keeps_values_only_file(self):
        self.cfg['typesetting'].pop('styles')
        self.save()
        path = self.book / 'plugins/pdf-gestaltung/style.yml'
        path.parent.mkdir(parents=True)
        path.write_text('values:\n  font: sans\n', encoding='utf-8')
        pdf_styles.select(self.book, 'beispiel')
        pdf_styles.unselect(self.book)
        self.assertEqual(yaml.safe_load(path.read_text(encoding='utf-8')), {'values': {'font': 'sans'}})

    def test_unknown_style_is_an_error(self):
        with self.assertRaises(ValueError):
            pdf_styles.select(self.book, 'gibtsnicht')

    def test_explicit_typesetting_pin_wins(self):
        self.assertEqual(pdf_styles.selection(self.book)['source'], 'typesetting.styles')

    def test_catalog_without_plugin(self):
        self.cfg['plugins'] = {}
        self.cfg['typesetting'].pop('styles')
        self.save()
        with self.assertRaises(ValueError):
            pdf_styles.catalog(self.book)

    def test_broken_state_commit_is_reported(self):
        state = {'plugins': {'pdf-gestaltung': {'version': '1.0.0', 'commit': 'kurz',
                                                'sha256': plugin_sync.tree_digest(self.folder)}}}
        (self.book / plugin_sync.STATE).write_text(yaml.safe_dump(state), encoding='utf-8')
        with self.assertRaises(ValueError):
            pdf_styles.catalog(self.book)
