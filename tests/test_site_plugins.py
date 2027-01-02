"""Q612 (#829): Einklinkstellen für Plugins auf der Website – Register, Kachel, Seitenleiste, Download, eigene Seite.

Geprüft wird das Format (schemas/plugin.schema.json, scripts/plugins.py) und die Wirkung im Seitenbau
(scripts/site_plugins.py, scripts/build_site.py) an einem Probe-Plugin im Testbuch.
"""
import json
import sys
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import plugins  # noqa: E402
import site_plugins  # noqa: E402
from test_build_site import FIXTURE, BuildSiteCase, make_book  # noqa: E402

FIVE = ('register', 'tiles', 'sidebar', 'downloads', 'pages')
GPX = '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="probe"></gpx>\n'

SIDEBAR = '''
import json, sys
payload = json.load(sys.stdin)
items = [{"sections": [payload["sections"][0]["id"]], "title": "Steckbrief",
          "rows": [["Position", "45\\u00b038,6\\u2032 N"], ["Funkkanal", "Kanal 17"]]}]
print(json.dumps({"items": items}))
'''

REGISTER = '''
import json, sys
payload = json.load(sys.stdin)
sid = payload["sections"][0]["id"]
print(json.dumps({"kinds": [{"id": "haefen", "title": "H\\u00e4fen", "entries": [
    {"name": "Testhafen", "kind": "Hafen", "short": "Ein Hafen im Test.", "sections": [sid]},
    {"name": "Ohne Fundstelle", "sections": ["gibt-es-nicht"]}]}]}))
'''

TILES = '''
import json
print(json.dumps({"tiles": [{"title": "Heute", "text": "Andacht zum Sonntag", "href": "buch/x/index.html"},
                            {"title": "Fremd", "text": "weg", "href": "https://example.org/x"},
                            {"title": "Raus", "text": "weg", "href": "../../geheim.html"}]}))
'''

DOWNLOADS = '''
import json
print(json.dumps({"files": [
    {"path": "kapitel-01.gpx", "label": "GPX Kapitel 1", "description": "Nur best\\u00e4tigte Positionen"},
    {"path": "kapitel-02.gpx", "label": "fehlt"},
    {"path": "../../ghostwriter.yml", "label": "raus"},
    {"path": "schreiben.py", "label": "falsche Dateiart"}]}))
'''

PAGES = '''
import json
print(json.dumps({"pages": [{"slug": "karte", "title": "Karte", "text": "## Karte\\n\\nAlle Punkte.\\n\\n<script>alert(1)</script>"}]}))
'''

BROKEN = '''
print("kein JSON")
'''


def plugin_files(site=None, kinds=('site',), scripts=('site',), extra=None, version='0.1.0'):
    """Dateien eines Probe-Plugins unter .ghostwriter/plugins/probe/; `site` ist der Block aus plugin.yml."""
    data = {'name': 'probe', 'title': {'de': 'Probe', 'en': 'Probe'}, 'description': {'de': 'Probe', 'en': 'Probe'},
            'version': version, 'ghostwriter': '>=1.9', 'kinds': list(kinds)}
    if scripts:
        data['capabilities'] = {'scripts': list(scripts)}
    if site:
        data['site'] = site
    files = {'.ghostwriter/plugins/probe/plugin.yml': yaml.safe_dump(data, allow_unicode=True, sort_keys=False),
             '.ghostwriter/plugins/probe/ANLEITUNG.md': '# Probe\n',
             '.ghostwriter/plugins/probe/README.md': '# Probe\n',
             '.ghostwriter/plugins/probe/README.en.md': '# Probe\n'}
    files.update(extra or {})
    return files


def book_files(short, site=None, files=None, **public):
    """Buchdateien mit eingeschaltetem Probe-Plugin; `files` ergänzt und ersetzt einzelne Dateien."""
    cfg = yaml.safe_load((FIXTURE / 'ghostwriter.yml').read_text(encoding='utf-8'))
    cfg['project']['title_short'] = short
    cfg['project']['title'] = f'Buch {short}'
    cfg['public'] = public
    cfg['plugins'] = {'probe': {}}
    out = {'ghostwriter.yml': yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False)}
    out.update(plugin_files(site))
    out.update(files or {})
    return out


ALL_SITE = {'register': {'script': 'site/register.py'},
            'tiles': {'script': 'site/tiles.py', 'title': {'de': 'Heute', 'en': 'Today'}},
            'sidebar': {'script': 'site/sidebar.py', 'title': {'de': 'Steckbrief', 'en': 'Fact sheet'}},
            'downloads': {'script': 'site/downloads.py', 'title': {'de': 'Routen', 'en': 'Routes'}},
            'pages': {'script': 'site/pages.py', 'title': {'de': 'Karte', 'en': 'Map'}}}

INSTALL = '.ghostwriter/plugins/probe/'
ALL_SCRIPTS = {INSTALL + rel: content for rel, content in
               {'site/register.py': REGISTER, 'site/tiles.py': TILES, 'site/sidebar.py': SIDEBAR,
                'site/downloads.py': DOWNLOADS, 'site/pages.py': PAGES}.items()}


# ---------------------------------------------------------------- Format

class TestPluginFormat(unittest.TestCase):
    """Die fünf Stellen stehen im Schema, und plugins.py prüft Art, Fähigkeit und Skript."""

    def folder(self, **kw):
        import tempfile
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name) / 'probe'
        for rel, content in plugin_files(**kw).items():
            path = folder / (Path(rel).relative_to(INSTALL) if rel.startswith(INSTALL) else Path(rel))
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding='utf-8')
        return folder

    def test_fuenf_stellen_im_schema(self):
        schema = json.loads((ROOT / 'schemas' / 'plugin.schema.json').read_text(encoding='utf-8'))
        self.assertEqual(set(schema['properties']['site']['properties']), set(FIVE))
        self.assertFalse(schema['properties']['site']['additionalProperties'])
        self.assertIn('site', schema['properties']['kinds']['items']['enum'])

    def test_gueltiges_plugin_mit_allen_stellen(self):
        folder = self.folder(site=ALL_SITE, extra=ALL_SCRIPTS)
        self.assertEqual(plugins.check(folder, core='2.4.0'), [])

    def test_unbekannte_stelle_ist_ein_fehler(self):
        folder = self.folder(site={'karte': {'script': 'site/karte.py'}})
        self.assertTrue(plugins.check(folder, core='2.4.0'))

    def test_stelle_ohne_art_site_ist_ein_fehler(self):
        folder = self.folder(site={'sidebar': {'script': 'site/sidebar.py'}}, kinds=('views',), scripts=('site',),
                             extra={'site/sidebar.py': SIDEBAR})
        self.assertIn('plugin.yml: site nur mit Art „site“ in kinds', plugins.check(folder, core='2.4.0'))

    def test_stelle_ohne_faehigkeit_site_ist_ein_fehler(self):
        folder = self.folder(site={'sidebar': {'script': 'site/sidebar.py'}}, scripts=('check',),
                             extra={'site/sidebar.py': SIDEBAR})
        self.assertIn('plugin.yml: site braucht capabilities.scripts mit „site“ '
                      '(Plugin-Skripte laufen nur ausdrücklich angemeldet)', plugins.check(folder, core='2.4.0'))

    def test_fehlendes_skript_wird_gemeldet(self):
        folder = self.folder(site={'sidebar': {'script': 'site/fehlt.py'}})
        self.assertIn('plugin.yml: site.sidebar.script: Datei „site/fehlt.py“ fehlt', plugins.check(folder, core='2.4.0'))

    def test_eingeschaltete_plugins_ohne_erklaerung_steuern_nichts_bei(self):
        import tempfile
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        book = Path(tmp.name)
        (book / 'ghostwriter.yml').write_text('plugins:\n  probe: {}\n', encoding='utf-8')
        for rel, content in plugin_files().items():
            path = book / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding='utf-8')
        self.assertEqual(site_plugins.declarations(book), [])


# ---------------------------------------------------------------- Wirkung im Seitenbau

class TestEinklinkstellen(BuildSiteCase):
    def library_with(self, files=None, site=None, **public):
        files = dict(ALL_SCRIPTS, **{'exports/probe/kapitel-01.gpx': GPX}, **(files or {}))
        return self.library({'site': True}, {'eins': {'show': True}},
                            extra={'eins': book_files('eins', site=site if site is not None else ALL_SITE,
                                                      files=files, **dict({'show': True}, **public))})

    def test_seitenleiste_neben_dem_lesetext(self):
        self.assertEqual(self.build(self.library_with()), 0)
        page = self.page('buch/eins/1-1.html')
        self.assertIn('<section class="plugin-facts"><p><strong>Steckbrief</strong></p>', page)
        self.assertIn('<dt>Position</dt><dd>45°38,6′ N</dd>', page)
        self.assertIn('<dt>Funkkanal</dt><dd>Kanal 17</dd>', page)

    def test_seitenleiste_ohne_abschnitt_bleibt_leer(self):
        """Ein Block erscheint nur an den Abschnitten, die das Plugin nennt."""
        self.assertEqual(self.build(self.library_with()), 0)
        self.assertEqual(self.page('buch/eins/1-1.html').count('plugin-facts'), 1)
        self.assertNotIn('plugin-facts', self.page('buch/eins/1-2.html'))

    def test_download_liegt_neben_pdf_und_epub(self):
        self.assertEqual(self.build(self.library_with()), 0)
        target = self.out / 'buch/eins/downloads/probe/kapitel-01.gpx'
        self.assertEqual(target.read_text(encoding='utf-8'), GPX)
        page = self.page('buch/eins/index.html')
        self.assertIn('href="downloads/probe/kapitel-01.gpx"', page)
        self.assertIn('GPX Kapitel 1', page)
        self.assertIn('title="Nur bestätigte Positionen"', page)

    def test_download_nur_aus_exports_und_nur_erlaubte_dateiarten(self):
        """Fehlende Datei, Pfad aus dem Buch heraus und fremde Dateiart kommen nicht in die Seite."""
        self.assertEqual(self.build(self.library_with()), 0)
        page = self.page('buch/eins/index.html')
        self.assertNotIn('kapitel-02.gpx', page)
        self.assertNotIn('schreiben.py', page)
        self.assertNotIn('ghostwriter.yml', page)
        self.assertEqual(sorted(p.name for p in (self.out / 'buch/eins/downloads/probe').iterdir()), ['kapitel-01.gpx'])

    def test_register_art_mit_seite_je_eintrag(self):
        self.assertEqual(self.build(self.library_with()), 0)
        self.assertIn('Häfen', self.page('register/index.html'))
        self.assertIn('Testhafen', self.page('register/index.html'))
        entry = self.page('register/eins/probe/haefen/testhafen.html')
        self.assertIn('Ein Hafen im Test.', entry)
        self.assertIn('href="../../../../buch/eins/1-1.html"', entry)   # vier Ebenen: register/<buch>/<plugin>/<art>/
        self.assertIn('Plugin probe', entry)
        self.assertNotIn('Ohne Fundstelle', self.page('register/index.html'))

    def test_register_erscheint_auch_ohne_kernregister(self):
        self.assertEqual(self.build(self.library_with()), 0)
        self.assertIn('href="register/index.html"', self.page('index.html'))

    def test_kachel_steht_auf_der_buchseite(self):
        """Ohne `where` gilt die Buchseite; fremde Adressen und Wege aus der Seite heraus entfallen."""
        self.assertEqual(self.build(self.library_with()), 0)
        book = self.page('buch/eins/index.html')
        self.assertIn('<h2>Heute</h2>', book)
        self.assertIn('Andacht zum Sonntag', book)
        self.assertIn('href="../../buch/x/index.html"', book)   # relative Adresse aus plugin.yml, mit Präfix der Seite
        self.assertNotIn('example.org', book)                   # fremdes Schema entfällt
        self.assertNotIn('geheim.html', book)                   # Weg aus der Seite heraus entfällt
        self.assertNotIn('<h2>Heute</h2>', self.page('index.html'))

    def test_kachel_mit_where_home_nur_auf_der_startseite(self):
        site = {'tiles': {'script': 'site/tiles.py', 'where': 'home', 'title': {'de': 'Heute', 'en': 'Today'}}}
        self.assertEqual(self.build(self.library_with(site=site)), 0)
        self.assertIn('Andacht zum Sonntag', self.page('index.html'))
        self.assertNotIn('Andacht zum Sonntag', self.page('buch/eins/index.html'))

    def test_eigene_seite_mit_menueeintrag(self):
        self.assertEqual(self.build(self.library_with()), 0)
        page = self.page('seiten/eins-probe-karte.html')
        self.assertIn('<h1>Karte</h1>', page)
        self.assertIn('<h2>Karte</h2>', page)          # Markdown der Seite, bereinigt
        self.assertNotIn('<script>', page)
        for rel, prefix in (('index.html', ''), ('buch/eins/index.html', '../../'),
                            ('buch/eins/1-1.html', '../../'), ('register/index.html', '../')):
            self.assertIn(f'href="{prefix}seiten/eins-probe-karte.html"', self.page(rel), rel)

    def test_ausgeschaltetes_plugin_aendert_nichts(self):
        files = book_files('eins', site=ALL_SITE, show=True)
        cfg = yaml.safe_load(files['ghostwriter.yml'])
        cfg.pop('plugins')
        files['ghostwriter.yml'] = yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False)
        repo = self.library({'site': True}, {'eins': {'show': True}},
                            extra={'eins': dict(files, **{'exports/probe/kapitel-01.gpx': GPX})})
        self.assertEqual(self.build(repo), 0)
        self.assertNotIn('plugin-facts', self.page('buch/eins/1-1.html'))
        self.assertNotIn('Plugin probe', self.page('buch/eins/index.html'))
        self.assertFalse((self.out / 'seiten').exists())
        self.assertFalse((self.out / 'register').exists())
        self.assertEqual(self.status()['plugins'], [])

    def test_fehlendes_plugin_programm_ist_ein_hinweis(self):
        """Eingeschaltet, aber nicht eingespielt: die Seite entsteht ohne die Stelle, der Grund steht im Stand."""
        files = book_files('eins', site=ALL_SITE, show=True)
        files = {k: v for k, v in files.items() if not k.startswith('.ghostwriter/')}
        repo = self.library({'site': True}, {'eins': {'show': True}}, extra={'eins': files})
        self.assertEqual(self.build(repo), 0)
        self.assertNotIn('plugin-facts', self.page('buch/eins/1-1.html'))
        self.assertEqual(self.status()['plugins'], [])

    def test_fehlendes_skript_ist_ein_hinweis(self):
        """Ein Skript, das kein JSON liefert, bricht den Bau nicht ab; die Stelle fehlt und wird benannt."""
        files = {INSTALL + 'site/sidebar.py': BROKEN}
        self.assertEqual(self.build(self.library_with(files=files)), 0)
        self.assertNotIn('plugin-facts', self.page('buch/eins/1-1.html'))
        self.assertIn('Plugin probe: Einklinkstelle „sidebar“ nicht genutzt (Ausgabe ist kein JSON).', self.status()['notes'])
        self.assertIn('downloads/probe/kapitel-01.gpx', self.page('buch/eins/index.html'))   # andere Stellen laufen weiter

    def test_plugin_steht_im_stand(self):
        self.assertEqual(self.build(self.library_with()), 0)
        self.assertEqual(self.status()['plugins'], ['probe'])

    def test_einzelbuch_liest_das_eingespielte_plugin(self):
        book = self.tmp / 'buch'
        make_book(book, 'solo', show=True, site=True)
        cfg = yaml.safe_load((book / 'ghostwriter.yml').read_text(encoding='utf-8'))
        cfg['plugins'] = {'probe': {}}
        (book / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        for rel, content in dict(plugin_files(ALL_SITE), **ALL_SCRIPTS).items():
            path = book / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding='utf-8')
        (book / 'exports/probe').mkdir(parents=True)
        (book / 'exports/probe/kapitel-01.gpx').write_text(GPX, encoding='utf-8')
        self.assertEqual(self.build(book), 0)
        self.assertIn('plugin-facts', self.page('buch/solo/1-1.html'))
        self.assertTrue((self.out / 'buch/solo/downloads/probe/kapitel-01.gpx').is_file())


class TestZweiBuecher(BuildSiteCase):
    """Zwei Bücher einer Bibliothek mit demselben Plugin und denselben Slugs überschreiben sich nicht."""

    def library_two(self, files=None):
        extra = {}
        for short in ('eins', 'zwei'):
            book = dict(ALL_SCRIPTS, **{'exports/probe/kapitel-01.gpx': GPX}, **(files or {}))
            extra[short] = book_files(short, site=ALL_SITE, files=book, show=True)
        return self.library({'site': True}, {'eins': {'show': True}, 'zwei': {'show': True}}, extra=extra)

    def test_eigene_seite_je_buch_mit_eigenem_inhalt(self):
        self.assertEqual(self.build(self.library_two()), 0)
        for short in ('eins', 'zwei'):
            self.assertIn(f'seiten/{short}-probe-karte.html', self.page(f'buch/{short}/index.html'), short)
        self.assertTrue((self.out / 'seiten/eins-probe-karte.html').is_file())
        self.assertTrue((self.out / 'seiten/zwei-probe-karte.html').is_file())

    def test_register_eintrag_je_buch(self):
        self.assertEqual(self.build(self.library_two()), 0)
        for short in ('eins', 'zwei'):
            entry = self.page(f'register/{short}/probe/haefen/testhafen.html')
            self.assertIn(f'href="../../../../buch/{short}/1-1.html"', entry, short)
        overview = self.page('register/index.html')
        self.assertEqual(overview.count('Plugin probe'), 2)   # beide Bücher stehen in der Übersicht
        self.assertEqual(overview.count('haefen/testhafen.html'), 2)
        self.assertIn('href="eins/probe/haefen/testhafen.html"', overview)
        self.assertIn('href="zwei/probe/haefen/testhafen.html"', overview)

    def test_menue_nennt_bei_gleichem_titel_das_buch(self):
        self.assertEqual(self.build(self.library_two()), 0)
        home = self.page('index.html')
        self.assertIn('Karte (Buch eins)', home)
        self.assertIn('Karte (Buch zwei)', home)

    def test_gleicher_dateiname_in_unterordnern_ueberschreibt_nicht(self):
        files = {INSTALL + 'site/downloads.py': '''
import json
print(json.dumps({"files": [{"path": "a/karte.gpx", "label": "A"}, {"path": "b/karte.gpx", "label": "B"}]}))
''',
                 'exports/probe/a/karte.gpx': 'A\n', 'exports/probe/b/karte.gpx': 'B\n'}
        repo = self.library({'site': True}, {'eins': {'show': True}},
                            extra={'eins': book_files('eins', site=ALL_SITE, files=dict(ALL_SCRIPTS, **files), show=True)})
        self.assertEqual(self.build(repo), 0)
        links = self.page('buch/eins/index.html')
        self.assertIn('href="downloads/probe/a/karte.gpx"', links)
        self.assertIn('href="downloads/probe/b/karte.gpx"', links)
        self.assertEqual((self.out / 'buch/eins/downloads/probe/a/karte.gpx').read_text(encoding='utf-8'), 'A\n')
        self.assertEqual((self.out / 'buch/eins/downloads/probe/b/karte.gpx').read_text(encoding='utf-8'), 'B\n')


class TestDateiarten(BuildSiteCase):
    """Die Downloadarten der Plugins und die erlaubten Ausgaben laufen nicht auseinander."""

    def test_jede_downloadart_ist_eine_erlaubte_ausgabe(self):
        import build_site
        self.assertTrue(set(site_plugins.DOWNLOAD_SUFFIXES) <= build_site.OUTPUT_SUFFIXES)

    def test_bau_mit_einer_datei_jeder_erlaubten_art_laeuft_durch(self):
        """Eine .csv fiel früher aus der Ausgabeprüfung, und die ganze Seite fehlte."""
        art = ['kapitel.gpx', 'kapitel.geojson', 'daten.json', 'tabelle.csv', 'notiz.txt']
        script = '''
import json
print(json.dumps({"files": [{"path": name, "label": name} for name in %r]}))
''' % ([name for name in art],)
        files = {INSTALL + 'site/downloads.py': script}
        for name in art:
            files[f'exports/probe/{name}'] = 'Inhalt\n'
        repo = self.library({'site': True}, {'eins': {'show': True}},
                            extra={'eins': book_files('eins', site=ALL_SITE, files=dict(ALL_SCRIPTS, **files), show=True)})
        self.assertEqual(self.build(repo), 0)
        self.assertTrue(self.status()['publish'])
        page = self.page('buch/eins/index.html')
        for name in art:
            self.assertIn(f'downloads/probe/{name}', page, name)
            self.assertTrue((self.out / f'buch/eins/downloads/probe/{name}').is_file(), name)


class TestGrenzen(unittest.TestCase):
    """Was ein Skript liefert, wird begrenzt und geprüft; nichts davon schreibt in die Seite hinein."""

    def model(self, base):
        return {'slug': 'b', 'title': 'Buch', 'mode': 'approved', 'base': Path(base),
                'chapters': [{'number': 1, 'title': 'Kap', 'sections': [{'id': 's1', 'number': '1.1', 'file': '1-1.html', 'title': 'A'}]}]}

    def test_kacheln_werden_begrenzt(self):
        import tempfile
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        decl = {'plugin': 'probe', 'title': {'de': 'Viele'}}
        notes = []
        tiles = site_plugins._tiles(decl, {'tiles': [{'title': f'K{i}'} for i in range(40)]}, notes)
        self.assertEqual(len(tiles), site_plugins.MAX_TILES)
        self.assertTrue(notes)

    def test_seitenleiste_begrenzt_bloecke_je_abschnitt(self):
        sections = {'s1': {'id': 's1'}}
        decl = {'plugin': 'probe'}
        notes = []
        items = {'items': [{'sections': ['s1'], 'title': f'B{i}', 'text': 'x'} for i in range(9)]}
        blocks = site_plugins._sidebar(decl, items, sections, notes)
        self.assertEqual(len(blocks['s1']), site_plugins.MAX_SIDEBAR)
        self.assertTrue(notes)

    def test_eigene_seiten_begrenzt_und_slug_geprueft(self):
        decl = {'plugin': 'probe'}
        notes = []
        pages = site_plugins._pages(decl, {'pages': [{'slug': f'p{i}', 'title': 'T'} for i in range(15)]
                                          + [{'slug': 'Böse', 'title': 'T'}, {'slug': 'p0', 'title': 'doppelt'}]},
                                    {'slug': 'b'}, notes)
        self.assertEqual(len(pages), site_plugins.MAX_PAGES)
        self.assertTrue(notes)


if __name__ == '__main__':
    unittest.main()
