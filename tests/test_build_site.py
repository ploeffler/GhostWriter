"""Q49 (#827): Website Stufe 1 – Regal, Buch, Lesen, Suche, Veröffentlichen nur öffentlich (scripts/build_site.py)."""
import io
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
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
import build_site  # noqa: E402
from test_matter import approve_chapter_1  # noqa: E402

FIXTURE = ROOT / 'tests/fixtures/adhs'
OPEN_SECTION = 'chapters/02'
BASE = 'https://owner.github.io/repo'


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

    def library(self, lib_public, books, extra=None):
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
            for rel, content in ((extra or {}).get(short) or {}).items():
                (work / rel).parent.mkdir(parents=True, exist_ok=True)
                (work / rel).write_text(content, encoding='utf-8')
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
    def test_buchlizenz_steht_in_der_fusszeile_des_buchs_und_der_leseseiten(self):
        """public.license gilt im Buch und seinen Leseseiten, Regal und Suche behalten die Bibliothekslizenz (#1001)."""
        repo = self.library({'site': True, 'search': True},
                            {'eins': {'show': True, 'license': 'Buchlizenz-Test'}, 'zwei': {'show': True}})
        self.assertEqual(self.build(repo, license_name='Bibliothekslizenz'), 0)
        files = sorted(p.name for p in (self.out / 'buch/eins').glob('1-*.html'))
        for rel in ['buch/eins/index.html'] + [f'buch/eins/{f}' for f in files]:
            self.assertIn('Buchlizenz-Test', self.page(rel), rel)
            self.assertNotIn('Bibliothekslizenz', self.page(rel), rel)
        self.assertIn('Bibliothekslizenz', self.page('buch/zwei/index.html'))
        self.assertIn('Bibliothekslizenz', self.page('index.html'))
        self.assertNotIn('Buchlizenz-Test', self.page('index.html'))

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

    def test_seiten_repo_veroeffentlicht_auch_privat(self):
        """#925, Q434: Mit public.site_repo baut die private Bibliothek und veröffentlicht ins Seiten-Repo."""
        repo = self.library({'site': True, 'site_repo': 'owner/seite'}, {'eins': {'show': True}})
        self.assertEqual(self.build(repo, private=True), 0)
        st = self.status()
        self.assertTrue(st['publish'])
        self.assertEqual(st['reason'], 'veröffentlichbar (Seiten-Repo owner/seite)')
        self.assertEqual(st['site_repo'], 'owner/seite')

    def test_seiten_repo_ohne_public_site_nichts(self):
        repo = self.library({'site_repo': 'owner/seite'}, {'eins': {'show': True}})
        self.assertEqual(self.build(repo, private=True), 0)
        st = self.status()
        self.assertFalse(st['publish'])
        self.assertIn('public.site', st['reason'])

    def test_seiten_repo_privat_ohne_links_ins_bibliotheks_repo(self):
        """#925: Ist die Bibliothek privat und die Seite im Seiten-Repo, entfallen Links, die kein Gast öffnen kann."""
        repo = self.library({'site': True, 'site_repo': 'owner/seite', 'feedback': 'issue-form'}, {'eins': {'show': True}})
        git(repo, 'tag', 'eins-auflage-1', 'buch/eins')
        info = {'books': [{'branch': 'buch/eins', 'last_edition': {'tag': 'eins-auflage-1', 'number': 1, 'date': '2026-11-05T00:00:00Z'},
                           'editions': [{'tag': 'eins-auflage-1', 'number': 1, 'date': '2026-11-05T00:00:00Z'}]}]}
        (repo / 'library.json').write_text(json.dumps(info), encoding='utf-8')
        self.assertEqual(self.build(repo, private=True, issues=True), 0)
        self.assertTrue(self.status()['publish'])
        buch = self.page('buch/eins/index.html')
        self.assertNotIn('github.com/owner/repo', buch)
        self.assertNotIn('releases/tag/eins-auflage-1', buch)
        files = sorted(p.name for p in (self.out / 'buch/eins').glob('1-*.html'))
        self.assertNotIn('Fehler melden', self.page(f'buch/eins/{files[0]}'))

    def test_seiten_repo_oeffentlich_behaelt_die_links(self):
        """Ist die Bibliothek öffentlich, bleiben Links zu Auflagen und Fehlermeldungen wie bisher."""
        repo = self.library({'site': True, 'site_repo': 'owner/seite', 'feedback': 'issue-form'}, {'eins': {'show': True}})
        self.assertEqual(self.build(repo, private=False, issues=True), 0)
        files = sorted(p.name for p in (self.out / 'buch/eins').glob('1-*.html'))
        self.assertIn('issues/new', self.page(f'buch/eins/{files[0]}'))

    def test_ohne_seiten_repo_bleibt_es_bei_der_vorschau(self):
        repo = self.library({'site': True}, {'eins': {'show': True}})
        self.assertEqual(self.build(repo, private=True), 0)
        st = self.status()
        self.assertFalse(st['publish'])
        self.assertEqual(st['reason'], 'nicht veröffentlicht: Repo ist privat')
        self.assertEqual(st['site_repo'], '')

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

    def test_draft_zeigt_offene_abschnitte_als_entwurf_ohne_freigabe(self):
        """public.content: draft (#1005): Text offener Abschnitte erscheint mit Kennzeichnung, Standard bleibt streng."""
        repo = self.library({'site': True, 'search': True}, {'eins': {'show': True, 'content': 'draft'}, 'zwei': {'show': True}})
        git(repo, 'checkout', '-q', 'buch/eins')
        cfg = yaml.safe_load((repo / 'ghostwriter.yml').read_text(encoding='utf-8'))
        opened = repo / cfg['structure']['chapters'][1]['sections'][0]['path']
        opened.write_text(opened.read_text(encoding='utf-8').replace('## Manuskript\n', '## Manuskript\n\nOffenwort Zitronenfalter.\n', 1), encoding='utf-8')
        ledger_before = (repo / 'approvals.yml').read_text(encoding='utf-8')
        git(repo, 'add', '-A')
        git(repo, 'commit', '-qm', 'Offen')
        git(repo, 'checkout', '-q', 'buch/zwei')
        opened2 = repo / cfg['structure']['chapters'][1]['sections'][0]['path']
        opened2.write_text(opened2.read_text(encoding='utf-8').replace('## Manuskript\n', '## Manuskript\n\nOffenwort Zitronenfalter.\n', 1), encoding='utf-8')
        git(repo, 'add', '-A')
        git(repo, 'commit', '-qm', 'Offen')
        git(repo, 'checkout', '-q', 'main')
        self.assertEqual(self.build(repo), 0)
        pages = {p.name: p.read_text(encoding='utf-8') for p in (self.out / 'buch/eins').glob('*.html')}
        draft_pages = [n for n, t in pages.items() if 'Zitronenfalter' in t]
        self.assertTrue(draft_pages)
        for n in draft_pages:
            self.assertIn('class="notice draft"', pages[n])
        self.assertIn('Entwurf', pages['index.html'])
        self.assertTrue(any(e['b'] == 'Buch eins' and 'Zitronenfalter' in e['x'] for e in json.loads(self.page('search-index.json'))))
        for p in (self.out / 'buch/zwei').glob('*.html'):   # Standard: offener Text bleibt unsichtbar
            self.assertNotIn('Zitronenfalter', p.read_text(encoding='utf-8'))
        for p in (self.out / 'buch/eins').glob('1-*.html'):   # abgeschlossene Abschnitte ohne Kennzeichnung
            self.assertNotIn('class="notice draft"', p.read_text(encoding='utf-8'))
        git(repo, 'checkout', '-q', 'buch/eins')
        self.assertEqual((repo / 'approvals.yml').read_text(encoding='utf-8'), ledger_before)

    def test_sichtbarkeit_je_kapitel_und_abschnitt_1005(self):
        """#1005: public am Kapitel/Abschnitt: true zeigt einen offenen Abschnitt als Entwurf (ohne Freigabe), false verbirgt einen
        abgeschlossenen; ohne Angabe bleibt alles wie bisher; der Abschnittswert geht dem des Kapitels vor."""
        repo = self.library({'site': True, 'search': True}, {'eins': {'show': True}, 'zwei': {'show': True}})
        for short in ('eins', 'zwei'):
            git(repo, 'checkout', '-q', f'buch/{short}')
            cfg_path = repo / 'ghostwriter.yml'
            cfg = yaml.safe_load(cfg_path.read_text(encoding='utf-8'))
            opened = repo / cfg['structure']['chapters'][1]['sections'][0]['path']
            opened.write_text(opened.read_text(encoding='utf-8').replace('## Manuskript\n', '## Manuskript\n\nOffenwort Zitronenfalter.\n', 1), encoding='utf-8')
            if short == 'eins':
                cfg['structure']['chapters'][1]['public'] = True            # Kapitel erbt auf Abschnitte
                cfg['structure']['chapters'][0]['sections'][0]['public'] = False   # abgeschlossen, aber verborgen
                cfg_path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
            git(repo, 'add', '-A')
            git(repo, 'commit', '-qm', 'Sichtbarkeit')
        git(repo, 'checkout', '-q', 'main')
        self.assertEqual(self.build(repo), 0)
        eins = {p.name: p.read_text(encoding='utf-8') for p in (self.out / 'buch/eins').glob('*.html')}
        shown = [n for n, t in eins.items() if 'Zitronenfalter' in t]
        self.assertTrue(shown)
        for n in shown:
            self.assertIn('class="notice draft"', eins[n])
        self.assertNotIn('1-1.html', eins)   # verborgener, abgeschlossener Abschnitt
        self.assertTrue(any(e['b'] == 'Buch eins' and 'Zitronenfalter' in e['x'] for e in json.loads(self.page('search-index.json'))))
        for p in (self.out / 'buch/zwei').glob('*.html'):
            self.assertNotIn('Zitronenfalter', p.read_text(encoding='utf-8'))
        self.assertIn('1-1.html', {p.name for p in (self.out / 'buch/zwei').glob('*.html')})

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


class TestSeriesShelf(BuildSiteCase):
    """#971: Reihen als eine Kachel im Regal, Reihenkarte als Akkordeon."""

    def lib(self, series_meta=True, books=None):
        books = books or {'a': {'show': True}, 'b': {'show': True}, 'c': {'show': True}}
        repo = self.library({'site': True}, books)
        data = {'books': [{'branch': 'buch/a', 'series': 'ser-kuestenchronik', 'volume': 1, 'updated_at': '2026-01-02'},
                          {'branch': 'buch/b', 'series': 'ser-kuestenchronik', 'volume': 2, 'updated_at': '2026-03-04'}],
                'series': [{'id': 'ser-kuestenchronik', 'title': 'Küstenchronik', 'description': 'Zwei Bände an der Küste.'}] if series_meta else []}
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        return repo

    def home(self, repo):
        self.assertEqual(self.build(repo), 0)
        return self.page('index.html')

    def test_baende_nicht_einzeln_im_regal(self):
        page = self.home(self.lib())
        shelf = page.split('<ul class="shelf">', 1)[1].split('</ul>', 1)[0]
        self.assertIn('Buch c', shelf)
        self.assertNotIn('Buch a', shelf)
        self.assertNotIn('Buch b', shelf)

    def test_reihenkachel_mit_bandzahl_karte_und_anker(self):
        page = self.home(self.lib())
        self.assertEqual(page.count('class="series-tile"'), 1)
        self.assertIn('<details id="reihe-ser-kuestenchronik">', page)
        self.assertIn('Reihe · 2 Bände', page)
        self.assertIn('Küstenchronik', page)
        self.assertIn('Zwei Bände an der Küste.', page)
        self.assertIn('Mit Band 1 beginnen', page)
        self.assertIn('href="buch/a/index.html">Mit Band 1', page)
        self.assertIn('Band 2', page)
        self.assertNotIn('+', page.split('class="strip"', 1)[1].split('</summary>', 1)[0])

    def test_reihe_mit_einem_band_wie_jede_reihe(self):
        repo = self.lib()
        data = json.loads((repo / 'library.json').read_text(encoding='utf-8'))
        data['books'] = data['books'][:1]
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        page = self.home(repo)
        self.assertIn('Reihe · 1 Band<', page)
        self.assertIn('Buch b', page)  # b ist jetzt ein Einzelbuch

    def test_mehr_als_vier_baende_zeigen_rest_als_plus_n(self):
        shorts = list('abcdefg')
        repo = self.library({'site': True}, {x: {'show': True} for x in shorts})
        data = {'books': [{'branch': f'buch/{x}', 'series': 's1', 'volume': i} for i, x in enumerate(shorts, 1)], 'series': []}
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        page = self.home(repo)
        self.assertIn('<span class="more">+3</span>', page)
        self.assertEqual(page.count('class="vol"'), 4)
        self.assertIn('Reihe · 7 Bände', page)

    def test_serienuntertitel_1015(self):
        """#1015: subtitle der Serie als eigener Wert; Vorgabe-Vorlage zeigt ihn statt der Autorenliste, escaped; ohne bleibt wie bisher."""
        repo = self.lib()
        data = json.loads((repo / 'library.json').read_text(encoding='utf-8'))
        data['series'][0]['subtitle'] = 'Von Wünschen & <Folgen>'
        for b in data['books']:
            b['author'] = 'Wilhelm Hauff'
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        page = self.home(repo)
        self.assertEqual(page.count('Von Wünschen &amp; &lt;Folgen&gt;'), 2)   # Kachel und Kartenkopf
        self.assertIn('<span class="muted subtitle">Von Wünschen &amp; &lt;Folgen&gt;</span>', page)
        self.assertNotIn('<Folgen>', page)
        # eigene Vorlage: freie Platzierung, kein „von“ erzwungen
        (repo / 'site/templates').mkdir(parents=True)
        (repo / 'site/templates/series-tile.html').write_text(
            '<li class="series-tile" data-x="$subtitle|$authors"><h2>$title</h2></li>', encoding='utf-8')
        page = self.home(repo)
        self.assertIn('data-x="Von Wünschen &amp; &lt;Folgen&gt;|', page)
        # ohne Untertitel keine leere Zusatzzeile
        data['series'][0].pop('subtitle')
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        (repo / 'site/templates/series-tile.html').unlink()
        page = self.home(repo)
        self.assertNotIn('class="muted subtitle"', page)

    def test_ersatztitel_statt_roher_id(self):
        page = self.home(self.lib(series_meta=False))
        self.assertIn('<strong>Kuestenchronik</strong>', page)
        self.assertNotIn('<strong>ser-kuestenchronik</strong>', page)

    def test_ohne_umschlag_kurztitel_und_kompakte_bandliste(self):
        page = self.home(self.lib())
        soup = BeautifulSoup(page, 'html.parser')
        tile = soup.select_one('.series-tile')
        self.assertEqual([x.get_text() for x in tile.select('summary .initial')], ['a', 'b'])
        volumes = tile.select_one('.volumes-text')
        self.assertIsNotNone(volumes)
        self.assertEqual([a['href'] for a in volumes.select('a')],
                         ['buch/a/index.html', 'buch/b/index.html'])
        self.assertEqual([x.get_text() for x in volumes.select('strong')], ['Buch a', 'Buch b'])
        self.assertEqual(len(volumes.select('.initial, img')), 0)

    def test_gemischte_umschlaege_behalten_bildleiste_und_titelersatz(self):
        repo = self.lib()
        git(repo, 'checkout', '-q', 'buch/a')
        (repo / 'cover').mkdir()
        from PIL import Image
        Image.new('RGB', (20, 30), 'blue').save(repo / 'cover/front.png')
        git(repo, 'add', 'cover/front.png')
        git(repo, 'commit', '-qm', 'Umschlag')
        git(repo, 'checkout', '-q', 'main')
        soup = BeautifulSoup(self.home(repo), 'html.parser')
        tile = soup.select_one('.series-tile')
        self.assertIsNone(tile.select_one('.volumes-text'))
        self.assertEqual(tile.select_one('.volumes img')['src'], 'buch/a/cover.png')
        self.assertEqual(tile.select_one('.volumes .initial').get_text(), 'b')

    def test_titelersatz_ohne_kurztitel_ist_escaped(self):
        # Auch manuell übergebene Modelle ohne Kurzform bleiben lesbar und sicher.
        mark = build_site.Site.cover_mark(None, {'cover': None, 'title': 'Meer & <Land>'})
        self.assertIn('Meer &amp; &lt;Land&gt;', mark)


    def test_filterarten_aller_baende(self):
        repo = self.lib(books={'a': {'show': True}, 'b': {'show': True}, 'c': {'show': True}})
        for short, kind in (('a', 'Roman'), ('b', 'Sachbuch'), ('c', 'Lyrik')):
            git(repo, 'checkout', '-q', f'buch/{short}')
            cfg = yaml.safe_load((repo / 'ghostwriter.yml').read_text(encoding='utf-8'))
            cfg.setdefault('project', {})['book_type'] = kind
            (repo / 'ghostwriter.yml').write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
            git(repo, 'commit', '-qam', kind)
        git(repo, 'checkout', '-q', 'main')
        data = {'books': [{'branch': 'buch/a', 'series': 's1', 'volume': 1}, {'branch': 'buch/b', 'series': 's1', 'volume': 2}], 'series': []}
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        page = self.home(repo)
        self.assertIn('data-types="Roman|Sachbuch"', page)
        self.assertIn('data-type="Lyrik"', page)

    def test_neu_nennt_baende_mit_reihenhinweis(self):
        page = self.home(self.lib())
        neu = page.split('<h2>Neu</h2>', 1)[1]
        self.assertIn('Neu in der Reihe</span> <a href="#reihe-ser-kuestenchronik">Küstenchronik</a>: <a href="buch/b/index.html">Band 2 – Buch b</a>', neu)

    def test_buchseite_verlinkt_die_reihe(self):
        self.home(self.lib())
        self.assertIn('href="../../index.html#reihe-ser-kuestenchronik">Küstenchronik</a>', self.page('buch/a/index.html'))

    def test_pfadleiste_nennt_die_reihe(self):
        """#1064: Buchseite zeigt Bibliothek / Reihe, die Abschnittsseite Bibliothek / Reihe / Buch."""
        self.home(self.lib())
        book = self.page('buch/a/index.html').split('<nav class="crumbs">', 1)[1].split('</nav>', 1)[0]
        self.assertIn('#reihe-ser-kuestenchronik">Küstenchronik</a>', book)
        self.assertNotIn('Buch a</a>', book)   # die Buchseite wiederholt ihren eigenen Titel nicht
        files = sorted(p.name for p in (self.out / 'buch/a').glob('1-*.html'))
        section = self.page(f'buch/a/{files[0]}').split('<nav class="crumbs">', 1)[1].split('</nav>', 1)[0]
        self.assertIn('#reihe-ser-kuestenchronik">Küstenchronik</a> / <a href="index.html">Buch a</a>', section)

    def test_pfadleiste_ohne_reihe_unveraendert(self):
        """#1064: Bücher ohne Reihe behalten Bibliothek bzw. Bibliothek / Buch."""
        repo = self.library({'site': True}, {'solo': {'show': True}})
        self.assertEqual(self.build(repo), 0)
        book = self.page('buch/solo/index.html').split('<nav class="crumbs">', 1)[1].split('</nav>', 1)[0]
        self.assertEqual(book.count('<a '), 1)
        self.assertNotIn('#reihe-', book)
        files = sorted(p.name for p in (self.out / 'buch/solo').glob('1-*.html'))
        section = self.page(f'buch/solo/{files[0]}').split('<nav class="crumbs">', 1)[1].split('</nav>', 1)[0]
        self.assertIn(' / <a href="index.html">Buch solo</a>', section)

    def test_kacheln_alphabetisch(self):
        repo = self.lib()
        data = json.loads((repo / 'library.json').read_text(encoding='utf-8'))
        data['books'].append({'branch': 'buch/c', 'series': 'ser-aaa', 'volume': 1})
        data['series'].append({'id': 'ser-aaa', 'title': 'Anfang'})
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        page = self.home(repo)
        self.assertLess(page.index('<strong>Anfang</strong>'), page.index('<strong>Küstenchronik</strong>'))

    def test_ohne_reihe_unveraendert_und_keine_externen_adressen(self):
        repo = self.library({'site': True}, {'a': {'show': True}, 'b': {'show': True}})
        page = self.home(repo)
        self.assertNotIn('series-tile', page)
        self.assertNotIn('shelf-series', page)
        self.assertEqual(page.count('<li data-type='), 2)

    def test_reihenseite_ohne_externe_adressen(self):
        page = self.home(self.lib())
        self.assertNotRegex(page, r'(?:src|href)="https?://')

    def test_alle_themen_bauen_mit_reihe(self):
        repo = self.lib()
        for name in build_site.THEMES:
            with self.subTest(name=name):
                set_config(repo, site=True, theme=name)
                self.assertEqual(self.build(repo), 0)
                self.assertIn('series-tile', self.page('index.html'))


class TestStandaloneBook(BuildSiteCase):
    """#1792 (Q487): public.standalone zeigt einen Band als Einzelbuch; die Reihe bleibt für die übrigen Bände."""

    def lib(self, standalone=True, shorts=('a', 'b', 'c')):
        books = {x: {'show': True} for x in shorts}
        books[shorts[-1]]['standalone'] = standalone
        repo = self.library({'site': True, 'search': True}, books)
        data = {'books': [{'branch': f'buch/{x}', 'series': 'ser-s', 'volume': i, 'updated_at': f'2026-01-0{i}'}
                          for i, x in enumerate(shorts, 1)],
                'series': [{'id': 'ser-s', 'title': 'Reihe S'}]}
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        return repo

    def home(self, repo, **kw):
        self.assertEqual(self.build(repo, **kw), 0)
        return self.page('index.html')

    def test_herausgenommener_band_steht_als_eigenes_buch_im_regal(self):
        page = self.home(self.lib())
        singles = page.split('<ul class="shelf">', 1)[1].split('</ul>', 1)[0]
        self.assertIn('Buch c', singles)
        self.assertNotIn('Buch a', singles)
        self.assertNotIn('Buch b', singles)
        tile = page.split('<ul class="shelf-series">', 1)[1].split('</ul>', 1)[0]
        self.assertNotIn('Buch c', tile)
        self.assertIn('Reihe · 2 Bände', tile)

    def test_reihe_bleibt_fuer_die_uebrigen_baende(self):
        page = self.home(self.lib())
        self.assertEqual(page.count('class="series-tile"'), 1)
        tile = page.split('<ul class="shelf-series">', 1)[1].split('</ul>', 1)[0]
        self.assertIn('Band 1', tile)
        self.assertIn('Band 2', tile)
        self.assertNotIn('Band 3', page)
        self.assertIn('href="../../index.html#reihe-ser-s">Reihe S</a>', self.page('buch/a/index.html'))

    def test_einzelbuch_ohne_reihe_in_der_pfadleiste_und_ohne_band(self):
        self.home(self.lib())
        book = self.page('buch/c/index.html')
        crumbs = book.split('<nav class="crumbs">', 1)[1].split('</nav>', 1)[0]
        self.assertEqual(crumbs.count('<a '), 1)
        self.assertNotIn('#reihe-', crumbs)
        self.assertNotIn('Reihe:', book)
        self.assertNotIn('Band 3', book)
        files = sorted(p.name for p in (self.out / 'buch/c').glob('1-*.html'))
        section = self.page(f'buch/c/{files[0]}').split('<nav class="crumbs">', 1)[1].split('</nav>', 1)[0]
        self.assertIn(' / <a href="index.html">Buch c</a>', section)
        self.assertNotIn('#reihe-', section)

    def test_reihen_feed_ohne_herausgenommenen_band(self):
        page = self.home(self.lib(), base_url=BASE)
        self.assertIn('reihe/reihe-ser-s/rss.xml', page)
        xml = self.page('reihe/reihe-ser-s/rss.xml')
        self.assertEqual(xml.count('<item>'), 2)
        self.assertNotIn('Buch c', xml)
        self.assertNotIn('Band 3: ', xml)

    def test_suche_findet_das_einzelbuch(self):
        self.home(self.lib())
        index = json.loads(self.page('search-index.json'))
        self.assertTrue(any(e['u'].startswith('buch/c/') for e in index))

    def test_ohne_option_bleibt_alles_bei_der_reihe(self):
        page = self.home(self.lib(standalone=False))
        self.assertIn('Reihe · 3 Bände', page)
        self.assertIn('Band 3', page)
        self.assertNotIn('<ul class="shelf">', page)

    def test_letzter_band_der_reihe_behaelt_das_bisherige_verhalten(self):
        page = self.home(self.lib(shorts=('a', 'b')))
        self.assertIn('Reihe · 1 Band<', page)
        self.assertIn('Buch b', page.split('<ul class="shelf">', 1)[1])

    def test_schema_kennt_das_feld(self):
        schema = json.loads((ROOT / 'schemas/ghostwriter.schema.json').read_text(encoding='utf-8'))
        self.assertEqual(schema['properties']['public']['properties']['standalone']['type'], 'boolean')


class TestFeedLinkInHead(BuildSiteCase):
    """#1791 (Q487): Der RSS-Link im Seitenkopf nennt die Adresse der jeweiligen Seite; kein Platzhalter bleibt stehen."""

    def lib(self):
        repo = self.library({'site': True, 'search': True}, {'a': {'show': True}, 'b': {'show': True}})
        data = {'books': [{'branch': 'buch/a', 'series': 'ser-s', 'volume': 1},
                          {'branch': 'buch/b', 'series': 'ser-s', 'volume': 2}],
                'series': [{'id': 'ser-s', 'title': 'Reihe S'}]}
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        return repo

    def head(self, rel):
        return self.page(rel).split('</head>', 1)[0]

    def test_kein_platzhalter_in_allen_seitentypen(self):
        self.assertEqual(self.build(self.lib(), base_url=BASE), 0)
        pages = sorted(p.relative_to(self.out).as_posix() for p in self.out.rglob('*.html'))
        for rel in ('index.html', 'suche.html', 'aenderungen.html', 'buch/a/index.html'):
            self.assertIn(rel, pages)
        self.assertTrue(any(rel.startswith('buch/a/1-') for rel in pages))
        for rel in pages:
            self.assertNotIn('${', self.page(rel), rel)

    def test_rss_link_mit_der_adresse_der_seite(self):
        self.assertEqual(self.build(self.lib(), base_url=BASE), 0)
        for rel in ('index.html', 'suche.html', 'aenderungen.html'):
            self.assertIn('type="application/rss+xml"', self.head(rel), rel)
            self.assertIn('href="rss.xml"', self.head(rel), rel)
        self.assertIn('href="../../rss.xml"', self.head('buch/a/index.html'))
        section = next(p.name for p in sorted((self.out / 'buch/a').glob('1-*.html')))
        self.assertIn('href="../../rss.xml"', self.head(f'buch/a/{section}'))

    def test_ohne_feed_kein_link_im_kopf(self):
        self.assertEqual(self.build(self.lib()), 0)
        self.assertNotIn('rel="alternate"', self.page('index.html'))
        self.assertNotIn('rel="alternate"', self.page('buch/a/index.html'))

    def test_uebrig_gebliebener_platzhalter_bricht_ab(self):
        repo = self.lib()
        (repo / 'site/templates').mkdir(parents=True)
        (repo / 'site/templates/series-tile.html').write_text(
            '<li class="series-tile"><h2>$title</h2><p>${gibtsnicht}</p></li>', encoding='utf-8')
        self.assertEqual(self.build(repo), 2)


class TestShelfAndTitle(BuildSiteCase):
    """#1766 (Q480): Seitentitel aus public.site_title und die Reihenfolge des Regals aus public.shelf_sort."""

    def lib(self, **lib_public):
        return self.library({'site': True, **lib_public}, {'eins': {'show': True}})

    def retitle(self, repo, branch, title):
        """Titel eines Buchs in seinem Branch ändern (Regal-Sortierung nach Titel prüfen)."""
        git(repo, 'checkout', '-q', branch)
        path = repo / 'ghostwriter.yml'
        cfg = yaml.safe_load(path.read_text(encoding='utf-8'))
        cfg['project']['title'] = title
        path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
        git(repo, 'add', '-A')
        git(repo, 'commit', '-qm', f'{branch}: {title}')
        git(repo, 'checkout', '-q', 'main')

    def shelf(self, repo):
        """Nur der Regalblock der Startseite (ohne „Neu“, das ebenfalls nach Datum sortiert)."""
        self.assertEqual(self.build(repo), 0)
        page = self.page('index.html')
        start = page.index('<h2>Regal</h2>')
        return page[start:page.index('</section>', start)]

    def test_seitentitel_aus_public_site_title(self):
        repo = self.lib(site_title='Meine Bibliothek')
        self.assertEqual(self.build(repo), 0)
        home = self.page('index.html')
        self.assertIn('<h1>Meine Bibliothek</h1>', home)
        self.assertIn('<title>Meine Bibliothek</title>', home)
        self.assertNotIn('<h1>repo</h1>', home)
        self.assertIn('<title>Buch eins – Meine Bibliothek</title>', self.page('buch/eins/index.html'))

    def test_ohne_seitentitel_bleibt_der_name_des_repositorys(self):
        repo = self.lib()
        self.assertEqual(self.build(repo), 0)
        self.assertIn('<h1>repo</h1>', self.page('index.html'))

    def test_leerer_seitentitel_gilt_nicht(self):
        """Ein leerer Text ist keine Angabe; das Schema verlangt mindestens ein Zeichen (minLength 1)."""
        repo = self.lib(site_title='   ')
        self.assertEqual(self.build(repo), 0)
        self.assertIn('<h1>repo</h1>', self.page('index.html'))

    def test_status_nennt_den_wirksamen_seitentitel(self):
        """#1790, Punkt 3: site-status.json nennt den Titel, der auf der Seite steht."""
        repo = self.lib(site_title='Meine Bibliothek')
        self.assertEqual(self.build(repo), 0)
        self.assertEqual(self.status()['site_title'], 'Meine Bibliothek')
        self.assertEqual(self.status()['site_title'], BeautifulSoup(self.page('index.html'), 'html.parser').h1.get_text())

    def test_status_ohne_seitentitel_nennt_den_namen_des_repositorys(self):
        repo = self.lib()
        self.assertEqual(self.build(repo), 0)
        self.assertEqual(self.status()['site_title'], 'repo')

    def test_regal_vorgabe_ist_reihe_und_band(self):
        repo = self.lib(shelf_sort='reihe')
        self.retitle(repo, 'buch/eins', 'Zebra')
        page = self.shelf(repo)
        self.assertEqual(self.status()['sort'], 'reihe')
        self.assertIn('Zebra', page)

    def test_regal_nach_titel_sortiert(self):
        """sort: titel ordnet die Bücher alphabetisch, nicht nach Bandnummer."""
        repo = self.library({'site': True, 'shelf_sort': 'titel'}, {'a': {'show': True}, 'b': {'show': True}})
        data = {'books': [{'branch': 'buch/a', 'series': 'ser-s', 'volume': 1}, {'branch': 'buch/b', 'series': 'ser-s', 'volume': 2}],
                'series': [{'id': 'ser-s', 'title': 'Reihe S'}]}
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        self.retitle(repo, 'buch/b', 'Aal')
        page = self.shelf(repo)
        self.assertEqual(self.status()['sort'], 'titel')
        self.assertLess(page.index('>Aal<'), page.index('>Buch a<'))   # Band 2 steht vor Band 1, weil sein Titel zuerst kommt

    def test_regal_neueste_zuerst(self):
        repo = self.library({'site': True, 'shelf_sort': 'neu'}, {x: {'show': True} for x in ('alt', 'mittel', 'neu')})
        data = {'books': [{'branch': 'buch/alt', 'updated_at': '2026-01-02'}, {'branch': 'buch/mittel', 'updated_at': '2026-03-04'},
                          {'branch': 'buch/neu', 'updated_at': '2026-06-07'}], 'series': []}
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        page = self.shelf(repo)
        self.assertEqual(self.status()['sort'], 'neu')
        self.assertLess(page.index('Buch neu'), page.index('Buch mittel'))
        self.assertLess(page.index('Buch mittel'), page.index('Buch alt'))

    def test_unbekannte_sortierung_faellt_auf_reihe_zurueck(self):
        repo = self.lib(shelf_sort='gibtsnicht')
        self.assertEqual(self.build(repo), 0)
        st = self.status()
        self.assertEqual(st['sort'], 'reihe')
        self.assertTrue(any('gibtsnicht' in n and 'reihe' in n for n in st['notes']))

    def test_sortierungen_und_schema_stimmen_ueberein(self):
        schema = json.loads((ROOT / 'schemas/ghostwriter.schema.json').read_text(encoding='utf-8'))
        self.assertEqual(sorted(schema['properties']['public']['properties']['shelf_sort']['enum']), sorted(build_site.SORTS))
        self.assertEqual(build_site.DEFAULT_SORT, 'reihe')
        self.assertIn('site_title', schema['properties']['public']['properties'])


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

    def test_arbeits_branch_zaehlt_nicht_als_buch(self):
        # #1000: ghostwriter/buch/<slug> (update.skip_branches) darf neben buch/<slug> keine Slug-Kollision auslösen
        repo = self.library({'site': True}, {'eins': {'show': True}})
        git(repo, 'branch', 'ghostwriter/buch/eins', 'buch/eins')
        self.assertEqual(self.build(repo), 0)
        self.assertTrue((self.out / 'buch/eins/index.html').is_file())

    def test_doppelter_slug_nennt_die_branches(self):
        repo = self.library_dup()
        with mock.patch('sys.stderr', new_callable=io.StringIO) as err:
            self.assertEqual(self.build(repo), 1)
        self.assertIn('buch/gleich', err.getvalue())
        self.assertIn('buch/gleich-zwei', err.getvalue())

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

    def test_vorschau_bibliothek_hat_reihe_und_einzelbuch(self):
        """#971 R2: Beispiel-Bibliothek der Vorschaubilder enthält eine Reihe mit zwei Bänden und ein Einzelbuch."""
        import theme_previews
        repo = theme_previews.make_library(self.tmp)
        theme_previews.build_theme(repo, self.out, 'neutral')
        page = self.page('index.html')
        self.assertEqual(page.count('class="series-tile"'), 1)
        self.assertIn('Reihe · 2 Bände', page)
        self.assertIn('Kleine Gartenkunde', page.split('<ul class="shelf">', 1)[1])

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


class TestBookMetadata(BuildSiteCase):
    """Getrennte Buchmetadaten auf der Website (#1016): Namen ohne „Nach“, Textgrundlage als eigene Zeile."""

    def branch_meta(self, repo, slug, author, meta=None):
        git(repo, 'checkout', '-q', f'buch/{slug}')
        cfg = repo / 'ghostwriter.yml'
        data = yaml.safe_load(cfg.read_text(encoding='utf-8'))
        data['project']['author'] = author
        cfg.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')
        if meta is not None:
            import book_metadata
            book_metadata.write(repo, meta)
        git(repo, 'add', '-A')
        git(repo, 'commit', '-qm', 'metadaten')
        git(repo, 'checkout', '-q', 'main')

    def test_structured_names_and_text_basis_on_book_page(self):
        repo = self.library({'site': True}, {'eins': {'show': True}})
        self.branch_meta(repo, 'eins', 'Nach W. Hauff', {
            'contributors': [{'name': 'Wilhelm Hauff', 'display': 'W. Hauff', 'role': 'original_author'},
                             {'name': 'Alexander von Chamisso', 'display': 'A. von Chamisso', 'role': 'original_author'}],
            'text_basis': {'version': 'adaptation', 'language_editing': ['simplified'], 'extent': 'complete',
                           'rights': {'status': 'public_domain', 'scope': ['Österreich', 'Deutschland']},
                           'evidence': [{'basis': 'Hauffs Werke, Band 1 (1828)'}]}})
        self.assertEqual(self.build(repo), 0)
        page = self.page('buch/eins/index.html')
        self.assertIn('von W. Hauff, A. von Chamisso', page)
        self.assertNotIn('Nach W. Hauff', page)
        self.assertIn('Bearbeitung · sprachlich vereinfacht · vollständig · Rechte der Textgrundlage: gemeinfrei '
                      '(Österreich, Deutschland) · Nachweis: Hauffs Werke, Band 1 (1828)', page)
        self.assertIn('von W. Hauff, A. von Chamisso', self.page('index.html'))   # Regalkachel

    def test_legacy_note_without_people_is_shown_without_von(self):
        repo = self.library({'site': True}, {'zwei': {'show': True}})
        self.branch_meta(repo, 'zwei', 'Nach W. Hauff')
        self.assertEqual(self.build(repo), 0)
        page = self.page('buch/zwei/index.html')
        self.assertIn('<p class="muted">Nach W. Hauff</p>', page)
        self.assertNotIn('von Nach', page)

    def test_series_tile_names_the_works_once(self):
        repo = self.library({'site': True}, {'a': {'show': True}, 'b': {'show': True}})
        self.branch_meta(repo, 'a', 'Nach W. Hauff')
        self.branch_meta(repo, 'b', 'Nach A. von Chamisso')
        data = {'books': [{'branch': 'buch/a', 'series': 's1', 'volume': 1},
                          {'branch': 'buch/b', 'series': 's1', 'volume': 2}], 'series': []}
        (repo / 'library.json').write_text(json.dumps(data), encoding='utf-8')
        self.assertEqual(self.build(repo), 0)
        page = self.page('index.html')
        self.assertIn('Nach Werken von W. Hauff und A. von Chamisso', page)
        self.assertNotIn('von Nach', page)


if __name__ == '__main__':
    unittest.main()


REGISTER_PLACES = ('places:\n- id: pl-kueche\n  name: Küchentisch\n  kind: Möbel\n  short: Hier liegt der Brief.\n'
                   '- id: pl-geheim\n  name: Schlüsseln\n  public: false\n- id: pl-leer\n  name: Nirgendwo\n')
REGISTER_CHAR = '---\nid: char-zeitschrift\nname: "Zeitschriften"\nrole: minor\naliases: [Hefte]\n---\n# Z\n'
REGISTER_PRIVAT = '---\nid: char-geheim\nname: "Formular"\nrole: minor\npublic: false\n---\n# G\n'


class TestRegister(BuildSiteCase):
    """#828: Register über alle Bücher (scripts/site_register.py)."""

    def files(self, places=True, chars=True):
        data = {'story/places.yml': REGISTER_PLACES, 'story/chronology.yml': 'entries: []\n',
                'characters/char-zeitschrift.md': REGISTER_CHAR, 'characters/char-geheim.md': REGISTER_PRIVAT}
        return data

    def test_ohne_schalter_kein_register(self):
        repo = self.library({'site': True}, {'eins': {'show': True}}, extra={'eins': self.files()})
        self.assertEqual(self.build(repo), 0)
        self.assertFalse((self.out / 'register').exists())
        self.assertNotIn('Register', self.page('index.html'))

    def test_ort_in_zwei_buechern_eine_seite_mit_beiden_fundstellen(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'places': True}, 'zwei': {'show': True, 'places': True}},
                            extra={'eins': self.files(), 'zwei': self.files()})
        self.assertEqual(self.build(repo), 0)
        page = self.page('register/places/kuechentisch.html')
        self.assertIn('Buch eins', page)
        self.assertIn('Buch zwei', page)
        self.assertEqual(len(list((self.out / 'register/places').glob('*.html'))), 1 + 0 * 1)
        self.assertIn('href="register/index.html"', self.page('index.html'))
        self.assertIn('Hier liegt der Brief.', page)

    def test_verborgener_eintrag_und_eintrag_ohne_fundstelle_fehlen(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'places': True, 'characters': True}},
                            extra={'eins': self.files()})
        self.assertEqual(self.build(repo), 0)
        index = self.page('register/index.html')
        self.assertIn('Küchentisch', index)
        self.assertNotIn('Schlüsseln', index)      # public: false
        self.assertNotIn('Nirgendwo', index)       # keine Fundstelle
        self.assertNotIn('Formular', index)        # public: false bei der Figur
        self.assertIn('Zeitschriften', index)
        self.assertFalse(list((self.out / 'register').rglob('*.html')) == [])
        self.assertFalse((self.out / 'story').exists())

    def test_nur_das_buch_mit_schalter_steuert_fundstellen_bei(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'places': True}, 'zwei': {'show': True}},
                            extra={'eins': self.files(), 'zwei': self.files()})
        self.assertEqual(self.build(repo), 0)
        page = self.page('register/places/kuechentisch.html')
        self.assertIn('Buch eins', page)
        self.assertNotIn('Buch zwei', page)

    def test_verweis_im_lesetext_und_seitenleiste(self):
        repo = self.library({'site': True}, {'eins': {'show': True, 'places': True}}, extra={'eins': self.files()})
        self.assertEqual(self.build(repo), 0)
        chapter = self.page('buch/eins/1-1.html')
        self.assertIn('class="reg" href="../../register/places/kuechentisch.html"', chapter)
        self.assertIn('In diesem Abschnitt', chapter)
        self.assertEqual(chapter.count('class="reg"'), 1)   # erstes Vorkommen je Abschnitt
        self.assertNotIn('Schlüsseln</a>', chapter)

    def test_suchindex_bleibt_reiner_text(self):
        repo = self.library({'site': True, 'search': True}, {'eins': {'show': True, 'places': True}}, extra={'eins': self.files()})
        self.assertEqual(self.build(repo), 0)
        self.assertNotIn('class=', self.page('search-index.json'))

    def test_schema_kennt_die_schalter(self):
        schema = json.loads((ROOT / 'schemas/ghostwriter.schema.json').read_text(encoding='utf-8'))
        props = schema['properties']['public']['properties']
        for key in ('characters', 'places', 'terms'):
            self.assertEqual(props[key]['type'], 'boolean')


def _places(position):
    return ('places:\n- id: pl-kueche\n  name: Küchentisch\n  short: Hier liegt der Brief.\n' + position
            + '- id: pl-geheim\n  name: Schlüsseln\n  public: false\n  position: {lat: 1.0, lon: 2.0, source: confirmed}\n')


CONFIRMED = '  position: {lat: 45.6495, lon: 13.7768, source: confirmed}\n'


class TestMap(BuildSiteCase):
    """#828, Q601: Karte mit bestätigten Koordinaten (scripts/site_map.py)."""

    def build_with(self, pos, books=None):
        books = books or {'eins': {'show': True, 'places': True, 'notices': ['Nicht zur Navigation']}}
        repo = self.library({'site': True}, books, extra={k: {'story/places.yml': _places(pos)} for k in books})
        self.assertEqual(self.build(repo), 0)

    def test_bestaetigter_ort_erscheint_mit_menuepunkt_und_nachweis(self):
        self.build_with(CONFIRMED)
        karte = self.page('karte.html')
        self.assertIn('href="karte.html"', self.page('index.html'))
        self.assertIn('href="buch/eins/1-1.html"', karte)           # Klick zur Fundstelle
        self.assertIn('© OpenStreetMap contributors · ODbL 1.0', karte)
        self.assertIn('Nicht zur Navigation', karte)                 # public.notices
        self.assertNotIn('Schlüsseln', karte)                        # public: false
        self.assertNotIn('<image', karte)                            # nichts vor dem Klick
        self.assertNotIn('src="http', karte)
        self.assertNotIn('src="http', karte)
        self.assertNotIn('<script src="http', karte)

    def test_nicht_bestaetigte_koordinaten_ergeben_keine_karte(self):
        for pos in ('  position: {lat: 45.6, lon: 13.7, source: estimate}\n', '  position: {lat: 45.6, lon: 13.7}\n', ''):
            for old in self.tmp.iterdir():
                if old != self.out:
                    shutil.rmtree(old)
            self.build_with(pos)
            self.assertFalse((self.out / 'karte.html').exists(), pos)
            self.assertNotIn('karte.html', self.page('index.html'))

    def test_ohne_places_schalter_keine_karte(self):
        self.build_with(CONFIRMED, {'eins': {'show': True}})
        self.assertFalse((self.out / 'karte.html').exists())

    def test_farbe_je_buch(self):
        self.build_with(CONFIRMED, {'eins': {'show': True, 'places': True}, 'zwei': {'show': True, 'places': True}})
        karte = self.page('karte.html')
        self.assertIn('#c0392b', karte)
        self.assertIn('#1f77b4', karte)
        self.assertIn('buch/eins/1-1.html', karte)
        self.assertIn('buch/zwei/1-1.html', karte)

    def test_kacheln_nur_als_daten(self):
        import site_map
        box = site_map.layout([{'lat': 45.6495, 'lon': 13.7768}])
        tiles = site_map.tiles(box)
        self.assertTrue(1 <= len(tiles) <= site_map.MAX_TILES)
        self.assertEqual(site_map.confirmed({'lat': 'x', 'lon': 1, 'source': 'confirmed'}), None)
