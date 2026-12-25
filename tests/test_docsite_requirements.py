"""#1912: Die Werkzeugliste des Website-Aufbaus (scripts/docsite/requirements.txt) deckt alle Importe ab."""
import ast
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS = ROOT / 'scripts'
REQUIREMENTS = SCRIPTS / 'docsite/requirements.txt'
# Einstiegspunkte des Website-Aufbaus in site.yml (build_site) und der Auflagenprüfung (assemble)
ENTRIES = ('build_site', 'assemble')

# Importname -> Paketname auf PyPI (nur wo er abweicht)
PIP_NAME = {'yaml': 'pyyaml', 'bs4': 'beautifulsoup4'}


def norm(name):
    return re.sub(r'[-_.]+', '-', name).lower()


def listed(path=REQUIREMENTS):
    """Paketnamen der Liste, einschließlich der mit -r eingebundenen Dateien."""
    names = set()
    for line in path.read_text(encoding='utf-8').splitlines():
        line = line.split('#', 1)[0].strip()
        if not line:
            continue
        if line.startswith('-r '):
            names |= listed((path.parent / line[3:].strip()).resolve())
        else:
            names.add(norm(re.split(r'[<>=!~\[; ]', line, maxsplit=1)[0]))
    return names


def _module_level(body):
    """Importe am Dateianfang; in bedingten Blöcken und try zählen sie mit."""
    for node in body:
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            yield node
        elif isinstance(node, (ast.Try, ast.If)):
            yield from _module_level(node.body)


def _imports(tree, deep):
    nodes = ast.walk(tree) if deep else _module_level(tree.body)
    for node in nodes:
        if isinstance(node, ast.Import):
            yield from (alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            yield node.module


def third_party_imports():
    """Fremdimporte des Aufbaus: in build_site und assemble auch in Funktionen,
    aus den eingebundenen eigenen Modulen die Importe beim Laden."""
    std = set(sys.stdlib_module_names)
    local = {p.stem for p in SCRIPTS.glob('*.py')}
    found, seen = {}, {}

    def walk(name, deep):
        if name in seen and (seen[name] or not deep):
            return
        seen[name] = seen.get(name, False) or deep
        path = SCRIPTS / f'{name}.py'
        if not path.exists():
            return
        tree = ast.parse(path.read_text(encoding='utf-8'))
        for module in _imports(tree, deep):
            top = module.split('.')[0]
            if top in local:
                walk(top, False)
            elif top not in std:
                found.setdefault(top, set()).add(name)

    for entry in ENTRIES:
        walk(entry, True)
    return found


class DocsiteRequirementsTest(unittest.TestCase):
    def test_every_import_of_the_site_build_is_listed(self):
        names = listed()
        missing = {m: sorted(fs) for m, fs in third_party_imports().items()
                   if norm(PIP_NAME.get(m, m)) not in names}
        self.assertEqual(missing, {}, 'Pakete, die der Website-Aufbau importiert, fehlen in '
                                      'scripts/docsite/requirements.txt')

    def test_jsonschema_is_listed(self):   # der Import in scripts/blocks.py bricht site.yml seit 1.9.29
        self.assertIn('jsonschema', listed())

    def test_every_entry_is_pinned(self):
        for line in REQUIREMENTS.read_text(encoding='utf-8').splitlines():
            line = line.split('#', 1)[0].strip()
            if line and not line.startswith('-r '):
                self.assertRegex(line, r'^[A-Za-z0-9][A-Za-z0-9._-]*==[0-9]', f'feste Version fehlt: {line}')

    def test_site_workflow_installs_the_list(self):
        text = (ROOT / '.github/workflows/site.yml').read_text(encoding='utf-8')
        self.assertIn('pip install -r scripts/docsite/requirements.txt', text)


if __name__ == '__main__':
    unittest.main()
