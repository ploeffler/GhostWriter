"""Q49 (#827): Website Stufe 1 – Regal, Buch, Lesen, Suche, Veröffentlichen nur öffentlich (scripts/build_site.py)."""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import build_site  # noqa: E402
from test_matter import approve_chapter_1  # noqa: E402

FIXTURE = ROOT / 'tests/fixtures/adhs'
OPEN_SECTION = 'chapters/02'


def git(cwd, *args):
    subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.org', *args], cwd=cwd, check=True,
                   capture_output=True)


def set_config(base, **public):
    path = Path(base) / 'ghostwriter.yml'
    cfg = yaml.safe_load(path.read_text(encoding='utf-8'))
    cfg['public'] = public
    path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')


def make_book(dest, short, **public):
    shutil.copytree(FIXTURE, dest)
    path = Path(dest) / 'ghostwriter.yml'
    cfg = yaml.safe_load(path.read_text(encoding='utf-8'))
    cfg['project']['title_short'] = short
    cfg['project']['title'] = f'Buch {short}'
    path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
    approve_chapter_1(Path(dest))
    set_config(dest, **public)


def first_section_text(base):
    cfg = yaml.safe_load((Path(base) / 'ghostwriter.yml').read_text(encoding='utf-8'))
    section = cfg['structure']['chapters'][0]['sections'][0]
    text = (Path(base) / section['path']).read_text(encoding='utf-8')
    return section, text.split('## Manuskript\n', 1)[1]


class Args:
    def __init__(self, root, out, **kw):
        self.root, self.output = str(root), str(out)
        self.repo, self.description, self.private, self.issues = 'owner/repo', 'Eine Bibliothek', False, False
        self.license_name, self.namespace, self.readme_out = '', 'refs/heads', None
        self.__dict__.update(kw)


class BuildSiteCase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        env = mock.patch.dict(os.environ, {'GHOSTWRITER_DEFAULT_BRANCH': 'main'})
        env.start()
        self.addCleanup(env.stop)
        self.out = self.tmp / 'site'

    def library(self, lib_public, books):
        """Bibliothek mit Standard-Branch ohne Kapitel und je einem Branch buch/<slug>; books = {short: public-Block}."""
        repo = self.tmp / 'lib'
        repo.mkdir()
        git(repo, 'init', '-q', '-b', 'main')
        (repo / 'ghostwriter.yml').write_text(yaml.safe_dump({'project': {'title': '', 'title_short': ''}, 'public': lib_public}), encoding='utf-8')
        git(repo, 'add', '-A')
        git(repo, 'commit', '-qm', 'start')
        for short, public in books.items():
            git(repo, 'checkout', '-q', '-b', f'buch/{short}', 'main')
            for item in repo.iterdir():
                if item.name != '.git':
                    shutil.rmtree(item) if item.is_dir() else item.unlink()
            work = self.tmp / f'w-{short}'
            make_book(work, short, **public)
            for item in work.iterdir():
                (shutil.copytree if item.is_dir() else shutil.copy2)(item, repo / item.name)
            git(repo, 'add', '-A')
            git(repo, 'commit', '-qm', short)
        git(repo, 'checkout', '-q', 'main')
        return repo

    def build(self, root, **kw):
        return build_site.build(Args(root, self.out, **kw))

    def page(self, rel):
        return (self.out / rel).read_text(encoding='utf-8')

    def status(self):
        return json.loads(self.page('site-status.json'))


class TestLibrary(BuildSiteCase):
    def test_nur_eingeschaltetes_buch_erscheint(self):
        repo = self.library({'site': True, 'search': True}, {'eins': {'show': True}, 'zwei': {}})
        self.assertEqual(self.build(repo), 0)
        home = self.page('index.html')
        self.assertIn('Buch eins', home)
        self.assertNotIn('Buch zwei', home)
        self.assertTrue((self.out / 'buch/eins/index.html').is_file())
        self.assertFalse((self.out / 'buch/zwei').exists())
        self.assertTrue(self.status()['publish'])

    def test_privates_repo_baut_aber_veroeffentlicht_nichts(self):
        repo = self.library({'site': True}, {'eins': {'show': True}})
        self.assertEqual(self.build(repo, private=True), 0)
        self.assertTrue((self.out / 'index.html').is_file())
        st = self.status()
        self.assertFalse(st['publish'])
        self.assertEqual(st['reason'], 'nicht veröffentlicht: Repo ist privat')

    def test_ohne_public_site_keine_veroeffentlichung(self):
        repo = self.library({}, {'eins': {'show': True}})
        self.assertEqual(self.build(repo), 0)
        self.assertFalse(self.status()['publish'])
        self.assertIn('public.site', self.status()['reason'])

    def test_kein_buch_veroeffentlicht_leeres_regal(self):
        repo = self.library({'site': True}, {'eins': {}})
        self.assertEqual(self.build(repo), 0)
        st = self.status()
        self.assertTrue(st['publish'])
        self.assertIn('leere Bibliothek', st['reason'])
        self.assertIn('Noch keine Bücher freigegeben', self.page('index.html'))

    def test_kein_buch_aber_privat_oder_ohne_site_nichts(self):
        repo = self.library({'site': True}, {'eins': {}})
        self.build(repo, private=True)
        self.assertFalse(self.status()['publish'])

    def test_suche_findet_abgeschlossenen_aber_nicht_offenen_text(self):
        repo = self.library({'site': True, 'search': True}, {'eins': {'show': True}})
        git(repo, 'checkout', '-q', 'buch/eins')
        base = repo
        cfg = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8'))
        closed = base / cfg['structure']['chapters'][0]['sections'][0]['path']
        # Text im abgeschlossenen Abschnitt ändern und den Abschluss nachziehen
        import hashlib
        text = closed.read_text(encoding='utf-8').replace('## Manuskript\n', '## Manuskript\n\nAbgeschlossenwort Quarzbirne.\n', 1)
        closed.write_text(text, encoding='utf-8')
        manuscript = text.split('## Manuskript\n', 1)[1].strip()
        ledger = yaml.safe_load((base / 'approvals.yml').read_text(encoding='utf-8'))
        for e in ledger['entries']:
            if e.get('id') == cfg['structure']['chapters'][0]['sections'][0]['id'] and e.get('kind') == 'section':
                e['note'] = 'content_sha256=' + hashlib.sha256(manuscript.encode('utf-8')).hexdigest()
        (base / 'approvals.yml').write_text(yaml.safe_dump(ledger, allow_unicode=True, sort_keys=False), encoding='utf-8')
        # Offener Abschnitt in Kapitel 2 mit eigenem Wort
        opened = base / cfg['structure']['chapters'][1]['sections'][0]['path']
        opened.write_text(opened.read_text(encoding='utf-8').replace('## Manuskript\n', '## Manuskript\n\nOffenwort Zitronenfalter.\n', 1), encoding='utf-8')
        git(repo, 'add', '-A')
        git(repo, 'commit', '-qm', 'Texte')
        git(repo, 'checkout', '-q', 'main')
        self.assertEqual(self.build(repo), 0)
        index = json.loads(self.page('search-index.json'))
        joined = ' '.join(e['x'] for e in index)
        self.assertIn('Quarzbirne', joined)
        self.assertNotIn('Zitronenfalter', joined)
        for p in self.out.rglob('*.html'):
            self.assertNotIn('Zitronenfalter', p.read_text(encoding='utf-8'))
        self.assertTrue((self.out / 'suche.html').is_file())

    def test_suche_standardmaessig_aus(self):
        repo = self.library({'site': True}, {'eins': {'show': True}})
        self.build(repo)
        self.assertFalse((self.out / 'suche.html').exists())
        self.assertFalse((self.out / 'search-index.json').exists())

    def test_lesen_seite_hat_inhaltsverzeichnis_und_blaettern(self):
        repo = self.library({'site': True, 'feedback': 'issue-form'}, {'eins': {'show': True}})
        self.build(repo, issues=True)
        files = sorted(p.name for p in (self.out / 'buch/eins').glob('1-*.html'))
        self.assertGreaterEqual(len(files), 2)
        first = self.page(f'buch/eins/{files[0]}')
        self.assertIn('rel="next"', first)
        self.assertNotIn('rel="prev"', first)
        self.assertIn('aria-current="page"', first)
        self.assertIn('Fehler melden', first)
        self.assertIn('issues/new', first)

    def test_fehler_melden_nur_mit_issues(self):
        repo = self.library({'site': True, 'feedback': 'issue-form'}, {'eins': {'show': True}})
        self.build(repo, issues=False)
        files = sorted(p.name for p in (self.out / 'buch/eins').glob('1-*.html'))
        self.assertNotIn('Fehler melden', self.page(f'buch/eins/{files[0]}'))

    def test_listing_zeigt_keinen_text(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'content': 'listing', 'notices': ['Nicht zur Navigation']}})
        self.build(repo)
        self.assertEqual(list((self.out / 'buch/eins').glob('1-*.html')), [])
        self.assertIn('Nicht zur Navigation', self.page('buch/eins/index.html'))

    def test_excerpt_nur_erstes_kapitel(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'content': 'excerpt'}})
        self.build(repo)
        self.assertTrue(list((self.out / 'buch/eins').glob('1-*.html')))
        self.assertEqual(list((self.out / 'buch/eins').glob('2-*.html')), [])

    def test_edition_zeigt_stand_der_auflage(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'content': 'edition'}})
        self.build(repo)   # ohne Auflage kein Text
        self.assertEqual(list((self.out / 'buch/eins').glob('1-*.html')), [])
        git(repo, 'tag', 'eins-auflage-1', 'buch/eins')
        info = {'books': [{'branch': 'buch/eins', 'last_edition': {'tag': 'eins-auflage-1', 'number': 1, 'date': '2026-11-05T00:00:00Z'},
                           'editions': [{'tag': 'eins-auflage-1', 'number': 1, 'date': '2026-11-05T00:00:00Z'}]}]}
        (repo / 'library.json').write_text(json.dumps(info), encoding='utf-8')
        self.build(repo)
        self.assertTrue(list((self.out / 'buch/eins').glob('1-*.html')))
        self.assertIn('releases/tag/eins-auflage-1', self.page('buch/eins/index.html'))

    def test_lizenz_fusszeile(self):
        repo = self.library({'site': True}, {'eins': {'show': True}})
        self.build(repo)
        self.assertIn('Alle Rechte vorbehalten', self.page('index.html'))
        (repo / 'LICENSE').write_text('MIT License\n\nCopyright', encoding='utf-8')
        self.build(repo)
        self.assertIn('Lizenz: MIT License', self.page('index.html'))

    def test_eigene_vorlage_hat_vorrang(self):
        repo = self.library({'site': True}, {'eins': {'show': True}})
        (repo / 'site/templates').mkdir(parents=True)
        base = (ROOT / 'templates/site/base.html').read_text(encoding='utf-8').replace('<main', '<!--eigen--><main')
        (repo / 'site/templates/base.html').write_text(base, encoding='utf-8')
        self.build(repo)
        self.assertIn('<!--eigen-->', self.page('index.html'))

    def test_readme_aus_dem_regal(self):
        repo = self.library({'site': True}, {'eins': {'show': True}})
        target = self.tmp / 'README.md'
        self.build(repo, readme_out=str(target))
        text = target.read_text(encoding='utf-8')
        self.assertIn('# repo', text)
        self.assertIn('Buch eins', text)


class TestSingleBook(BuildSiteCase):
    def test_einzelbuch_wie_bibliothek(self):
        book = self.tmp / 'buch'
        make_book(book, 'solo', show=True, site=True)
        self.assertEqual(self.build(book), 0)
        self.assertTrue((self.out / 'buch/solo/index.html').is_file())
        self.assertTrue(self.status()['publish'])

    def test_einzelbuch_ohne_show_bleibt_unsichtbar(self):
        book = self.tmp / 'buch'
        make_book(book, 'solo', site=True)
        self.build(book)
        self.assertFalse((self.out / 'buch').exists())
        self.assertTrue(self.status()['publish'])
        self.assertIn('leere Bibliothek', self.status()['reason'])


class TestSafety(BuildSiteCase):
    def test_sperrliste_wird_nie_eingelesen(self):
        book = self.tmp / 'buch'
        make_book(book, 'solo', show=True, site=True)
        for name in ('conversations', 'quellen', 'costs', 'research'):
            (book / name).mkdir()
            (book / name / 'geheim.md').write_text('GEHEIMER-TEXT', encoding='utf-8')
        (book / 'assistant.yml').write_text('GEHEIMER-TEXT', encoding='utf-8')
        self.build(book)
        for p in self.out.rglob('*'):
            if p.is_file() and p.suffix in ('.html', '.json', '.md'):
                self.assertNotIn('GEHEIMER-TEXT', p.read_text(encoding='utf-8'))

    def test_schluesselmuster_bricht_ab(self):
        book = self.tmp / 'buch'
        make_book(book, 'solo', show=True, site=True)
        section, _ = first_section_text(book)
        path = book / section['path']
        text = path.read_text(encoding='utf-8').rstrip() + '\n\nghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8\n'
        path.write_text(text, encoding='utf-8')
        # Abschluss mit neuem Prüfwert, damit der Text angezeigt wird
        import hashlib
        manuscript = text.split('## Manuskript\n', 1)[1].strip()
        ledger = yaml.safe_load((book / 'approvals.yml').read_text(encoding='utf-8'))
        for e in ledger['entries']:
            if e.get('id') == section['id'] and e.get('kind') == 'section':
                e['note'] = 'content_sha256=' + hashlib.sha256(manuscript.encode('utf-8')).hexdigest()
        (book / 'approvals.yml').write_text(yaml.safe_dump(ledger, allow_unicode=True, sort_keys=False), encoding='utf-8')
        self.assertEqual(self.build(book), 2)
        self.assertFalse((self.out / 'site-status.json').exists())

    def test_scan_nennt_nie_den_wert(self):
        out = self.tmp / 'o'
        out.mkdir()
        (out / 'a.html').write_text('x ghp_' + 'A' * 30, encoding='utf-8')
        found = build_site.scan_output(out)
        self.assertTrue(found)
        self.assertNotIn('AAAA', ' '.join(found))

    def test_scan_sperrt_pfade_und_dateiarten(self):
        out = self.tmp / 'o'
        (out / 'conversations').mkdir(parents=True)
        (out / 'conversations/x.html').write_text('x', encoding='utf-8')
        (out / 'daten.yml').write_text('x', encoding='utf-8')
        found = ' '.join(build_site.scan_output(out))
        self.assertIn('Sperrliste', found)
        self.assertIn('Dateiart', found)

    def test_html_wird_bereinigt(self):
        markup = build_site.render_markdown('Text <script>alert(1)</script> <a href="javascript:x" onclick="y">l</a> <iframe src="x"></iframe>')
        self.assertNotIn('script', markup)
        self.assertNotIn('javascript', markup)
        self.assertNotIn('onclick', markup)
        self.assertNotIn('iframe', markup)

    def test_pandoc_besonderheiten_entfallen(self):
        md = build_site.clean_markdown('::: signatur\nEin [Wort]{.glossar} hier.\n:::\n![](bild:img-1) [](ort:pl-x) Satz [@src-a, S. 3].')
        self.assertNotIn(':::', md)
        self.assertNotIn('{.glossar}', md)
        self.assertNotIn('bild:', md)
        self.assertNotIn('@src', md)
        self.assertIn('Ein Wort hier.', md)

    def test_doppelter_slug_bricht_ab(self):
        repo = self.library_dup()
        self.assertEqual(self.build(repo), 1)

    def library_dup(self):
        a, b = self.tmp / 'a', self.tmp / 'b'
        make_book(a, 'gleich', show=True)
        make_book(b, 'gleich', show=True)
        repo = self.tmp / 'dup'
        repo.mkdir()
        git(repo, 'init', '-q', '-b', 'main')
        (repo / 'ghostwriter.yml').write_text('project: {}\n', encoding='utf-8')
        git(repo, 'add', '-A')
        git(repo, 'commit', '-qm', 'x')
        for name, src in (('buch/gleich', a), ('buch/gleich-zwei', b)):
            git(repo, 'checkout', '-q', '-b', name, 'main')
            for item in src.iterdir():
                (shutil.copytree if item.is_dir() else shutil.copy2)(item, repo / item.name)
            git(repo, 'add', '-A')
            git(repo, 'commit', '-qm', name)
        git(repo, 'checkout', '-q', 'main')
        return repo


def lum(hexcol):
    h = hexcol.lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    ch = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    ch = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in ch]
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]


def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def theme_blocks(css):
    """Farbvariablen je :root-Block (hell, dunkel)."""
    blocks = []
    for body in re.findall(r':root \{([^}]*)\}', css):
        blocks.append(dict(re.findall(r'--([a-z-]+):\s*(#[0-9a-fA-F]{3,6})\b', body)))
    return [b for b in blocks if 'bg' in b]


class TestThemes(BuildSiteCase):
    def lib(self, **lib_public):
        return self.library({'site': True, **lib_public}, {'eins': {'show': True}})

    def test_vorgabe_ist_neutral(self):
        self.assertEqual(self.build(self.lib()), 0)
        self.assertEqual(self.status()['theme'], 'neutral')
        self.assertEqual(self.page('thema.css'), (ROOT / 'templates/site/themes/neutral.css').read_text(encoding='utf-8'))
        self.assertEqual(self.status()['notes'], [])

    def test_jedes_thema_baut_und_ist_in_jeder_seite(self):
        repo = self.lib()
        for name in build_site.THEMES:
            with self.subTest(name=name):
                set_config(repo, site=True, theme=name)
                self.assertEqual(self.build(repo), 0)
                self.assertEqual(self.status()['theme'], name)
                self.assertEqual(self.page('thema.css'), (ROOT / f'templates/site/themes/{name}.css').read_text(encoding='utf-8'))
                for rel in ('index.html', 'buch/eins/index.html'):
                    self.assertIn('thema.css', self.page(rel))

    def test_unbekanntes_thema_faellt_auf_neutral_zurueck(self):
        self.assertEqual(self.build(self.lib(theme='gibtsnicht')), 0)
        st = self.status()
        self.assertEqual(st['theme'], 'neutral')
        self.assertTrue(any('gibtsnicht' in n and 'neutral' in n for n in st['notes']))

    def test_theme_option_ueberschreibt_einstellung(self):
        self.assertEqual(self.build(self.lib(theme='klassisch'), theme='nacht'), 0)
        self.assertEqual(self.status()['theme'], 'nacht')

    def test_reihenfolge_grundgeruest_thema_eigene_anpassung(self):
        repo = self.lib(theme='revier')
        (repo / 'site').mkdir()
        (repo / 'site/theme.css').write_text(':root { --accent:#123456; }', encoding='utf-8')
        self.build(repo)
        html = self.page('index.html')
        order = [html.index(x) for x in ('style.css', 'thema.css', 'theme.css"')]
        self.assertEqual(order, sorted(order))
        self.assertEqual(self.page('theme.css'), ':root { --accent:#123456; }')

    def test_ohne_eigene_anpassung_keine_theme_css(self):
        self.build(self.lib())
        self.assertNotIn('theme.css"', self.page('index.html'))
        self.assertFalse((self.out / 'theme.css').exists())

    def test_eigene_stilvorlage_hat_vorrang_und_wird_gemeldet(self):
        repo = self.lib(theme='modern')
        (repo / 'site/templates').mkdir(parents=True)
        (repo / 'site/templates/style.css').write_text('/*eigen*/', encoding='utf-8')
        self.build(repo)
        self.assertEqual(self.page('style.css'), '/*eigen*/')
        self.assertEqual(self.status()['theme'], 'modern')
        self.assertTrue((self.out / 'thema.css').is_file())
        self.assertTrue(any('site/templates/style.css' in n for n in self.status()['notes']))

    def test_themen_dateien_und_schema_stimmen_ueberein(self):
        files = sorted(p.stem for p in (ROOT / 'templates/site/themes').glob('*.css'))
        self.assertEqual(files, sorted(build_site.THEMES))
        schema = json.loads((ROOT / 'schemas/ghostwriter.schema.json').read_text(encoding='utf-8'))
        self.assertEqual(sorted(schema['properties']['public']['properties']['theme']['enum']), sorted(build_site.THEMES))
        self.assertEqual(build_site.DEFAULT_THEME, 'neutral')

    def test_jedes_thema_hat_ein_vorschaubild(self):
        """#969: templates/site/themes/<name>.png in der vereinbarten Größe, kein Bild ohne Thema (Rendern nicht in der CI)."""
        import theme_previews
        folder = ROOT / 'templates/site/themes'
        for name in build_site.THEMES:
            image = folder / f'{name}.png'
            self.assertTrue(image.is_file(), f'Vorschaubild fehlt: {name}')
            self.assertEqual(theme_previews.png_size(image), theme_previews.SIZE, name)
            self.assertLessEqual(image.stat().st_size, theme_previews.MAX_BYTES, name)
        self.assertEqual(sorted(p.stem for p in folder.glob('*.png')), sorted(build_site.THEMES))
        self.assertEqual(theme_previews.main(['theme_previews.py', '--check']), 0)

    def test_keine_externen_adressen_in_den_themen(self):
        for p in [ROOT / 'templates/site/style.css', *(ROOT / 'templates/site/themes').glob('*.css')]:
            css = p.read_text(encoding='utf-8')
            self.assertNotRegex(css, r'https?:|//[a-z]|@import|url\(', p.name)

    def test_themen_ueberschreiben_nur_werte_grundgeruest_hat_kein_aussehen(self):
        base = (ROOT / 'templates/site/style.css').read_text(encoding='utf-8')
        self.assertNotIn('Georgia, "Times', base.split('\n', 7)[7])   # Schriftwerte stehen nur als Variablen im Kopf
        for var in ('--bg', '--fg', '--muted', '--line', '--accent', '--soft'):
            self.assertIn(var + ':', base)

    def test_kontraste_wcag_aa(self):
        for p in (ROOT / 'templates/site/themes').glob('*.css'):
            blocks = theme_blocks(p.read_text(encoding='utf-8'))
            self.assertTrue(blocks, p.name)
            for b in blocks:
                for fg in ('fg', 'muted', 'accent'):
                    for bg in ('bg', 'soft'):
                        self.assertGreaterEqual(contrast(b[fg], b[bg]), 4.5, f'{p.stem}: {fg} auf {bg}')
                self.assertGreaterEqual(contrast(b.get('on-accent', '#ffffff'), b['accent']), 4.5, f'{p.stem}: Schrift auf Akzent')

    def test_nacht_ist_immer_dunkel(self):
        css = (ROOT / 'templates/site/themes/nacht.css').read_text(encoding='utf-8')
        self.assertNotIn('prefers-color-scheme', css)
        self.assertIn('--scheme:dark', css)
        self.assertLess(lum(theme_blocks(css)[0]['bg']), 0.05)
        self.assertGreaterEqual(contrast(theme_blocks(css)[0]['fg'], theme_blocks(css)[0]['bg']), 7)


if __name__ == '__main__':
    unittest.main()
