"""Q426 (#1606): build_vendor.py sucht keine zusammengesetzten Symbolnamen und endet mit 0, wenn alles geschrieben ist."""
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'apps' / 'claude'))
import build_vendor  # noqa: E402

SVG = ('<svg xmlns="http://www.w3.org/2000/svg" class="icon icon-tabler" viewBox="0 0 24 24">'
       '<path stroke="currentColor" d="M6 9l6 6 6-6"/></svg>')


def tabler(*namen):
    ordner = Path(tempfile.mkdtemp())
    for name in namen:
        (ordner / f'{name}.svg').write_text(SVG, encoding='utf-8')
    return ordner


class SymbolnamenTest(unittest.TestCase):
    def test_zusammengesetzter_name_zaehlt_nicht(self):
        text = 'const ti = document.createElement("i"); ti.className = "ti ti-chevron-" + (open ? "down" : "right");'
        self.assertEqual(build_vendor.icon_names([text]), [])

    def test_ganze_namen_bleiben(self):
        text = ('<i class="ti ti-x"></i><i class="ti ti-chevron-down"></i>'
                'ti.className = "ti ti-chevron-" + (open ? "down" : "right");')
        self.assertEqual(build_vendor.icon_names([text]), ['ti-chevron-down', 'ti-x'])

    def test_platzhalter_und_leeres_praefix(self):
        self.assertEqual(build_vendor.icon_names(['<i class="ti ti-{{A_ICON}}"></i>', 'class="ti"']), [])


class SchreibenTest(unittest.TestCase):
    def test_dynamischer_name_ist_kein_fehler_und_aendert_nichts(self):
        ordner = tabler('x', 'chevron-down')
        mit = ['<i class="ti ti-x"></i>', 'ti.className = "ti ti-chevron-" + (open ? "down" : "right");']
        ohne = ['<i class="ti ti-x"></i>']
        ziel = Path(tempfile.mkdtemp()) / 'icons.css'
        css_mit = build_vendor.schreibe_icons(mit, ordner, ziel)
        css_ohne = build_vendor.build_icons(ohne, ordner)[0]
        self.assertEqual(css_mit, css_ohne, 'icons.css muss byte-gleich bleiben')
        self.assertIn('.ti-x{', css_mit)
        self.assertNotIn('.ti-chevron{', css_mit)

    def test_echt_fehlendes_symbol_bricht_ab(self):
        ordner = tabler('x')
        ziel = Path(tempfile.mkdtemp()) / 'icons.css'
        with self.assertRaises(SystemExit) as fehler:
            build_vendor.schreibe_icons(['<i class="ti ti-gibtsnicht"></i>'], ordner, ziel)
        self.assertIn('ti-gibtsnicht', str(fehler.exception))
        self.assertTrue(ziel.is_file(), 'icons.css wird auch beim Fehler geschrieben')


if __name__ == '__main__':
    unittest.main()
