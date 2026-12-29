"""#856: Eine Liste der Testabhängigkeiten (requirements-dev.txt) für validate und die Umgebung einer Code-Sitzung."""
import ast
import re
import sys
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent

# Importname -> Paketname auf PyPI (nur wo er abweicht)
PIP_NAME = {'yaml': 'pyyaml', 'PIL': 'pillow', 'docx': 'python-docx', 'bs4': 'beautifulsoup4', 'cv2': 'opencv-python-headless'}
# Mit einem anderen Paket mitgeliefert oder bewusst nicht in der Liste (mit Grund)
OTHER = {
    'lxml': 'kommt mit python-docx',
    'playwright': 'nur theme_previews.py von Hand (Vorschaubilder der Website-Themen, #969), kein Test; fehlt es, meldet das Skript es',
    'huggingface_hub': 'nur hoerbuch_modelle.py laden (#1007); hoerbuch.yml installiert es selbst, der Test lädt keine Modelle; fehlt es, meldet das Skript es',
    'fontTools': 'nur die Grafikwerkzeuge von Hand (make_logo, build_readme_callouts), kein Test',
}


def norm(name):
    return re.sub(r'[-_.]+', '-', name).lower()


def listed(path=ROOT / 'requirements-dev.txt'):
    """Paketnamen der Liste, einschließlich der mit -r eingebundenen Dateien."""
    names = set()
    for line in path.read_text(encoding='utf-8').splitlines():
        line = line.split('#', 1)[0].strip()
        if not line:
            continue
        if line.startswith('-r '):
            names |= listed((path.parent / line[3:].strip()).resolve())
        else:
            names.add(norm(re.split(r'[<>=!~\[; ]', line, 1)[0]))
    return names


def third_party_imports():
    std = set(sys.stdlib_module_names)
    local = {p.stem for base in ('scripts', 'tests') for p in (ROOT / base).glob('*.py')}
    local |= {p.stem for p in (ROOT / 'apps').rglob('*.py')}   # eigene Module der Apps (z. B. apps/claude/build_vendor.py)
    local |= {p.name for p in (ROOT / 'scripts').iterdir() if p.is_dir()} | {'scripts', 'tests'}
    found = {}
    for base in ('tests', 'scripts'):
        for path in (ROOT / base).rglob('*.py'):
            try:
                tree = ast.parse(path.read_text(encoding='utf-8'))
            except (SyntaxError, ValueError):
                continue
            for node in ast.walk(tree):
                mods = []
                if isinstance(node, ast.Import):
                    mods = [a.name.split('.')[0] for a in node.names]
                elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                    mods = [node.module.split('.')[0]]
                for mod in mods:
                    if mod not in std and mod not in local:
                        found.setdefault(mod, set()).add(str(path.relative_to(ROOT)))
    return found


class RequirementsDevTest(unittest.TestCase):
    def test_every_imported_package_is_listed_or_explained(self):
        names = listed()
        missing = {m: sorted(fs)[:2] for m, fs in third_party_imports().items()
                   if m not in OTHER and norm(PIP_NAME.get(m, m)) not in names}
        self.assertEqual(missing, {}, 'Pakete, die Tests oder Skripte importieren, fehlen in requirements-dev.txt '
                                      '(oder gehören mit Grund in OTHER)')

    def test_extra_packages_for_return_tests_are_listed(self):
        names = listed()
        for pkg in ('segno', 'opencv-python-headless', 'pypdf'):   # ohne sie laufen Rückgabe-Tests nicht
            self.assertIn(pkg, names)

    def test_validate_installs_the_list_in_the_program_repository(self):
        text = (ROOT / '.github/workflows/validate.yml').read_text(encoding='utf-8')
        self.assertIn('pip install -r requirements-dev.txt', text)
        base = re.search(r'^\s*pip install ((?:[a-z0-9-]+ ?)+)$', text, re.M).group(1).split()   # Grundzeile, gilt auch für Bücher
        self.assertTrue({norm(b) for b in base} <= listed(), 'Grundzeile von validate.yml nicht in der Liste')

    def test_pdf_test_skips_without_pypdf_or_libreoffice(self):   # in validate fehlt soffice: sonst bräche der Test dort ab
        text = (ROOT / 'tests/test_checkin.py').read_text(encoding='utf-8')
        found = re.search(r"skipIf\(pypdf is None[^\n]*not shutil\.which\('soffice'\)[^\n]*\)[^\n]*\n\s+def test_pdf_comment", text)
        self.assertTrue(found, 'test_pdf_comment… muss ohne pypdf oder soffice überspringen statt abbrechen')

    def test_dependency_list_triggers_the_full_suite(self):
        sys.path.insert(0, str(ROOT / 'scripts'))
        import select_tests
        self.assertEqual(select_tests.select(['requirements-dev.txt'])[0], 'full')


if __name__ == '__main__':
    unittest.main()
