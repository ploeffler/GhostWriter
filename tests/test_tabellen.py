"""Tabellensatz (#1864): Zellen beginnen im PDF mit einem Nullabstand, damit lange Wörter trennen."""
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILTER = ROOT / 'templates/book/tabellen.lua'
MARKDOWN = (
    '| Kopf | Zahl |\n'
    '|------|------|\n'
    '| Didecyldimethylammoniumchlorid | 1 |\n'
    '| [Kupferhydroxid]{#idx-psm-kupfer} | 2 |\n'
)


@unittest.skipUnless(shutil.which('pandoc'), 'pandoc fehlt')
class FilterTest(unittest.TestCase):
    def convert(self, to):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / 'tab.md'
            src.write_text(MARKDOWN, encoding='utf-8')
            r = subprocess.run(['pandoc', '--from', 'markdown+smart', '--to', to,
                                '--lua-filter', str(FILTER), str(src)],
                               capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    def test_latex_cells_start_with_null_space(self):
        latex = self.convert('latex')
        self.assertIn('\\hspace{0pt}Didecyldimethylammoniumchlorid', latex)
        self.assertIn('\\label{idx-psm-kupfer}{\\hspace{0pt}Kupferhydroxid}', latex)
        self.assertIn('\\hspace{0pt}Kopf', latex)

    def test_other_formats_keep_their_text(self):
        html = self.convert('html')
        self.assertIn('<td>Didecyldimethylammoniumchlorid</td>', html.replace('\u200b', ''))
        self.assertNotIn('\u200b', html)


if __name__ == '__main__':
    unittest.main()
