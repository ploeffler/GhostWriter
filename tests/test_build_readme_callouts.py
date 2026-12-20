"""Q425 (#1660): README-Kacheln über die Kennung der Hinweisbox zuordnen, nicht über ihre Anzahl.

Geprüft wird: jede Hinweisbox mit `data-tile` hat eine Grafik und eine Einbindung im README, die vierte Box bleibt
außen vor, die Roadmap-Kachel nennt die Manifest-Version, und der Einbau lässt fremde Absätze im README stehen.
"""
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))

KACHELN = ('funktionen', 'schreibpraxis', 'ausblick')
SEITEN = ('website/index.html', 'website/index.en.html')


def read(rel):
    return (ROOT / rel).read_text(encoding='utf-8')


def boxen(html):
    return re.findall(r'<aside class="outlook"([^>]*)>', html)


def kennungen(html):
    return sorted(m.group(1) for m in
                  (re.search(r'data-tile="([^"]+)"', roh) for roh in boxen(html)) if m)


class ZuordnungTest(unittest.TestCase):
    def test_drei_kennungen_und_eine_box_ohne(self):
        for seite in SEITEN:
            html = read(seite)
            self.assertEqual(len(boxen(html)), 4, f'{seite}: Boxen')
            self.assertEqual(kennungen(html), sorted(KACHELN), f'{seite}: Kennungen')
            ohne = [roh for roh in boxen(html) if 'data-tile' not in roh]
            self.assertEqual(len(ohne), 1, f'{seite}: genau eine Box ohne Kennung (Einstieg mit OpenHands)')

    def test_jede_kachel_hat_grafik_und_einbindung(self):
        for suffix in ('', '.en'):
            readme = read(f'README{suffix}.md')
            for name in KACHELN:
                datei = f'assets/readme/{name}{suffix}.svg'
                self.assertTrue((ROOT / datei).is_file(), f'{datei} fehlt')
                self.assertIn(f'src="{datei}"', readme, f'{datei} fehlt in README{suffix}.md')

    def test_roadmap_kachel_nennt_manifest_version(self):
        version = re.search(r'(?m)^version:\s*(\S+)', read('ghostwriter-manifest.yml')).group(1)
        for rel, muster in (('assets/readme/ausblick.svg', r'Veröffentlicht ist Version (\d+(?:\.\d+)*)'),
                            ('assets/readme/ausblick.en.svg', r'Version (\d+(?:\.\d+)*) is released')):
            gefunden = re.search(muster, read(rel))
            self.assertIsNotNone(gefunden, f'{rel}: Versionsangabe fehlt')
            self.assertEqual(gefunden.group(1), version, f'{rel} nennt eine andere Version als das Manifest')


class SkriptTest(unittest.TestCase):
    """Nur mit beautifulsoup4; Pillow und fontTools braucht erst das Zeichnen."""

    def setUp(self):
        try:
            from bs4 import BeautifulSoup  # noqa: F401
        except ImportError:  # pragma: no cover
            self.skipTest('beautifulsoup4 fehlt (requirements-dev.txt)')
        import build_readme_callouts
        self.modul = build_readme_callouts

    def soup(self, html):
        from bs4 import BeautifulSoup
        return BeautifulSoup(html, 'html.parser')

    def test_kacheln_ordnet_nach_kennung(self):
        for seite in SEITEN:
            boxes = self.modul.kacheln(self.soup(read(seite)))
            self.assertEqual(sorted(boxes), sorted(KACHELN))
            self.assertIn('Roadmap', boxes['ausblick'].h2.get_text(' ', strip=True))
            self.assertNotIn('OpenHands', ' '.join(b.h2.get_text(' ', strip=True) for b in boxes.values()))

    def test_fehlende_kennung_bricht_ab(self):
        html = '<aside class="outlook"><h2><a href="roadmap.html">Roadmap</a></h2><p>x</p><small>y</small></aside>'
        with self.assertRaises(SystemExit):
            self.modul.kacheln(self.soup(html))

    def test_unbekannte_und_doppelte_kennung_brechen_ab(self):
        unbekannt = ('<aside class="outlook" data-tile="funktionen"><h2><a href="a.html">A</a></h2><p>x</p><small>y</small></aside>'
                     '<aside class="outlook" data-tile="neu"><h2><a href="b.html">B</a></h2><p>x</p><small>y</small></aside>')
        with self.assertRaises(SystemExit):
            self.modul.kacheln(self.soup(unbekannt))
        doppelt = ('<aside class="outlook" data-tile="funktionen"><h2><a href="a.html">A</a></h2><p>x</p><small>y</small></aside>'
                   '<aside class="outlook" data-tile="funktionen"><h2><a href="b.html">B</a></h2><p>x</p><small>y</small></aside>')
        with self.assertRaises(SystemExit):
            self.modul.kacheln(self.soup(doppelt))

    def test_einbau_laesst_weitere_absaetze_stehen(self):
        karte = ('<p align="center"><a href="https://ploeffler.github.io/GhostWriter/roadmap.html">'
                 '<img src="assets/readme/ausblick.svg" alt="alt" width="696"></a></p>')
        text = ('<table></table>\n\n' + karte + '\n\n'
                '<p align="center"><a href="README.en.md">English</a></p>\n\n'
                '**Einstieg mit OpenHands:** bleibt stehen.\n\n---\n')
        neu = self.modul.einbauen(text, ['<p align="center">NEU</p>'])
        self.assertIn('<p align="center">NEU</p>', neu)
        self.assertIn('Einstieg mit OpenHands', neu)
        self.assertIn('README.en.md', neu)
        self.assertNotIn('ausblick.svg', neu)

    def test_text_zwischen_den_kacheln_bricht_ab(self):
        karte = ('<p align="center"><a href="https://ploeffler.github.io/GhostWriter/a.html">'
                 '<img src="assets/readme/funktionen.svg" alt="alt" width="696"></a></p>')
        text = karte + '\n\nDazwischen steht Text.\n\n' + karte.replace('funktionen', 'ausblick')
        with self.assertRaises(SystemExit):
            self.modul.einbauen(text, ['<p align="center">NEU</p>'])


if __name__ == '__main__':
    unittest.main()
