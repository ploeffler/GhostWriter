#!/usr/bin/env python3
"""Tests für einen Pull Request nach den geänderten Dateien auswählen (#439).

Spart Actions-Minuten: Ein Pull Request, der nur Doku oder einzelne Skripte ändert,
lässt nur die Tests laufen, die diese Dateien betreffen, und installiert die
Satzpakete (TeX, pandoc) nur, wenn ein ausgewählter Test sie braucht.

START.md, CLAUDE.md, AGENTS.md, Vorlagen unter templates/ und einzelne Workflows
unter .github/workflows/ bekommen die Tests, die die Datei (oder ihren Ordner als
Ganzes) nennen, und die Tests der Skripte, die das tun (#485). Nennt sie niemand,
läuft alles.

Dateien unter apps/ bekommen die Tests, die apps/ lesen oder bauen (test_app_build, test_app_web, test_team ...).

Doku und reine Daten (docs/, assets/, *.md in der Wurzel, providers.yml) bekommen nur die
Doku-Prüfung test_check_docs, nie die volle Suite: Die Doku prüft check_docs, das in validate.yml
immer läuft (#439). Vorlagen unter templates/ und Workflows behalten ihre Zuordnung (#485).

Im Zweifel die volle Suite (konservativer Rückfall, `mode=full`): bei Programmdateien
ohne zugeordneten Test, bei Schemas, Manifest, Testdaten, Starter, Website-Aufbau,
übrigen Dateien unter .github/ und gelöschten Dateien.

Wann `validate` die Auswahl nutzt (#833): Pull Requests und Pushes auf den Standard-Branch
laufen mit dieser Auswahl; die volle Suite läuft immer im Pull Request von einem
release/*-Branch und bei einem Handstart (workflow_dispatch). Beim Rückfall `full` im PR
läuft sie ebenfalls; auf dem Standard-Branch dann nur, wenn derselbe Baum nicht schon im
Pull Request vollständig geprüft wurde (validate.yml, #485).

  python scripts/select_tests.py --files <datei-mit-pfaden> [--removed <datei>] [--github-output <datei>]
  python scripts/select_tests.py --git-diff <von> <nach> [--github-output <datei>]   # Push auf den Standard-Branch

Ausgabe: mode=full|subset, tests=<module, durch Leerzeichen>, satz=0|1.
"""
import argparse
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TESTS = ROOT / 'tests'

# Diese Dateien betreffen Ablauf, Daten oder Verteilung so breit, dass die volle Suite läuft.
FULL_FILES = {'workflow.yml', 'ghostwriter-manifest.yml', 'requirements.txt', 'requirements-dev.txt'}
FULL_PREFIXES = ('.github/', 'schemas/', 'tests/data/', 'tests/fixtures/', 'testdata/',
                 'scripts/docsite/', '.claude/', 'starter/')
# Allgemeine Skills und ihre Quellenangabe (#567): nur Text mit Prüfsumme, keine Programmlogik. Sie bekommen die Tests,
# die Skills selbst lesen oder prüfen, und die Doku-Prüfung (Prüfsummen offline); sonst lief bei jedem Abgleich alles.
SKILL_FILES = {'ghostwriter-skills.yml'}
SKILL_PREFIX = '.claude/skills/'
# Web-App und gemeinsamer App-Code (apps/**): die Tests, die den Ordner lesen oder bauen (test_app_build, test_app_web, test_team, ...);
# die Node-Tests unter apps/web/tests/*.cjs laufen über test_app_web. Auf dem Standard-Branch läuft weiter alles.
APPS_PREFIX = 'apps/'
APPS_REF = re.compile(r"""apps/|['"]apps['"]""")
SKILL_REF = re.compile(r"""\.claude/skills|['"]\.claude['"]|SKILL\.md|ghostwriter-skills\.yml""")
# Diese Dateien bekommen die Tests, die sie nennen (#485); nennt sie niemand, läuft alles.
MAPPED_FILES = {'START.md', 'CLAUDE.md', 'AGENTS.md'}
MAPPED_PREFIXES = ('templates/', '.github/workflows/')
# Doku und reine Daten bekommen nur die Doku-Prüfung, nie die volle Suite: Für Doku ist check_docs
# zuständig, das in validate.yml immer läuft (#439). apps/web/version.json bleibt bei den App-Tests.
DOC_FILES = {'providers.yml'}
DOC_PREFIXES = ('docs/', 'assets/')
SEP = r"""(?:/|['"]\s*[/,]\s*['"])"""   # templates/ui oder 'templates' / 'ui' oder 'templates', 'ui'
SATZ = re.compile(r'pandoc|xelatex|pdftotext|qpdf')
DOC_REF = re.compile(r"""docs/|['"]docs['"]""")
FULL_SHARE = 0.6   # mehr als 60 % der Tests ausgewählt: gleich alles


def test_files():
    return sorted(TESTS.glob('test_*.py'))


def doc_tests(files):
    """Tests, die Dateien unter docs/ lesen oder prüfen."""
    return {f.stem for f in files if DOC_REF.search(f.read_text(encoding='utf-8'))}


def users_of(module, files):
    """Tests, die ein Skript importieren, aufrufen oder nennen."""
    pattern = re.compile(rf'\b{re.escape(module)}\b')
    return {f.stem for f in files if pattern.search(f.read_text(encoding='utf-8'))}


def importers(module, scripts=None):
    """Das Skript selbst und alle Skripte, die es direkt oder über andere importieren."""
    scripts = sorted((ROOT / 'scripts').glob('*.py')) if scripts is None else scripts
    text = {f.stem: f.read_text(encoding='utf-8') for f in scripts}
    found, todo = {module}, [module]
    while todo:
        name = todo.pop()
        pattern = re.compile(rf'^\s*(?:from\s+{re.escape(name)}\s+import|import\s+(?:[\w, ]*,\s*)?{re.escape(name)}\b)', re.M)
        for stem, body in text.items():
            if stem not in found and pattern.search(body):
                found.add(stem)
                todo.append(stem)
    return found


def mention_patterns(path):
    """Muster für Code, der die Datei nennt oder ihren Ordner als Ganzes durchläuft."""
    parts = path.split('/')
    joined = lambda seg: SEP.join(re.escape(x) for x in seg)
    # nur als Zeichenkette im Code ('START.md', ROOT / 'templates' / 'ui'), nicht in Hilfetexten
    pats = [re.compile(rf"""['"]{joined(parts)}['"]""")]
    for k in range(len(parts) - 1, 0, -1):   # Ordner: nur wenn er als Ganzes durchlaufen wird
        pats.append(re.compile(rf"""['"]{joined(parts[:k])}['"]\s*\)?\s*(?:\.\s*r?glob|\.iterdir)"""))
    return pats


def mentioned_by(path, files, scripts=None):
    """Tests, die die Datei nennen, und Tests der Skripte (samt Importeuren), die sie nennen."""
    scripts = sorted((ROOT / 'scripts').glob('*.py')) if scripts is None else scripts
    pats = mention_patterns(path)
    hit = lambda f: any(p.search(f.read_text(encoding='utf-8')) for p in pats)
    found = {f.stem for f in files if hit(f)}
    for script in scripts:
        if hit(script):
            for module in importers(script.stem, scripts):
                found |= users_of(module, files)
    return found


def skill_tests(files):
    """Tests, die Skills oder die Quellenangabe lesen, dazu die Doku-Prüfung (#567)."""
    return {f.stem for f in files if SKILL_REF.search(f.read_text(encoding='utf-8'))} | {'test_check_docs'}


def apps_tests(files):
    """Tests, die Dateien unter apps/ lesen, bauen oder ausführen."""
    return {f.stem for f in files if APPS_REF.search(f.read_text(encoding='utf-8'))}


def is_doc(path):
    return path.endswith(('.md', '.svg', '.png', '.jpg')) and '/' not in path.strip('/') \
        or path.startswith(('docs/', 'assets/'))


def is_doc_like(path):
    """Doku und reine Daten: geprüft von check_docs, nicht von der Python-Suite."""
    return path in DOC_FILES or path.startswith(DOC_PREFIXES) or is_doc(path)


def doc_tests_only(files):
    """Doku und reine Daten: nur die Doku-Prüfung (#439).

    Nicht die Tests, die irgendwo docs/ oder README nennen – das sind fast alle. Die Doku
    prüft check_docs, das in validate.yml immer läuft, dazu der Website-Aufbau."""
    return {'test_check_docs'} & {f.stem for f in files}


def select(changed, removed=(), files=None):
    """Liefert (mode, tests, satz) für die geänderten Pfade."""
    files = test_files() if files is None else files
    known = {f.stem for f in files}
    if not changed or removed:
        return 'full', [], True
    chosen = set()
    docs_only = True
    for path in changed:
        name = Path(path).name
        if not is_doc_like(path) and path not in MAPPED_FILES and not path.startswith(MAPPED_PREFIXES):
            docs_only = False
        if is_doc_like(path):
            chosen |= doc_tests_only(files)
        elif path in SKILL_FILES or (path.startswith(SKILL_PREFIX) and path.endswith('/SKILL.md')):
            chosen |= skill_tests(files)
        elif path.startswith(APPS_PREFIX):
            chosen |= apps_tests(files)
        elif path in MAPPED_FILES or (path.startswith(MAPPED_PREFIXES) and path.count('/') >= 1
                                    and not (path.startswith('.github/') and path.count('/') != 2)):
            users = mentioned_by(path, files)
            if not users and not is_doc_like(path):
                return 'full', [], True
            chosen |= users or doc_tests_only(files)
        elif path in FULL_FILES or path.startswith(FULL_PREFIXES):
            return 'full', [], True
        elif path.startswith('tests/') and name.startswith('test_') and name.endswith('.py'):
            chosen.add(Path(path).stem)
        elif path.startswith('scripts/') and path.endswith('.py') and path.count('/') == 1:
            stem = Path(path).stem
            users = set()
            for module in importers(stem):
                users |= users_of(module, files)
            if not users_of(stem, files):
                return 'full', [], True
            chosen |= users
        else:
            return 'full', [], True
    chosen &= known
    if not chosen:
        return ('subset', [], False) if docs_only else ('full', [], True)
    if not docs_only and len(chosen) > FULL_SHARE * len(known):
        return 'full', [], True
    by_stem = {f.stem: f for f in files}
    satz = any(SATZ.search(by_stem[t].read_text(encoding='utf-8')) for t in chosen)
    return 'subset', sorted(chosen), satz


def git_changes(base, head, root=ROOT):
    """(geänderte, gelöschte) Pfade zwischen zwei Commits. Umbenennungen zählen als gelöscht und neu (wie bei der PR-Dateiliste),
    das ergibt im Zweifel die volle Suite. Schlägt git fehl, ist das ein Fehler und kein leeres Ergebnis."""
    out = subprocess.run(['git', 'diff', '--name-status', '--no-renames', '-z', base, head], cwd=root,
                         capture_output=True, text=True, check=True).stdout
    parts = out.split('\0')
    changed, removed = [], []
    for status, path in zip(parts[0::2], parts[1::2]):
        (removed if status.startswith('D') else changed).append(path)
    return changed, removed


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--files', help='Datei mit den geänderten Pfaden, einer je Zeile')
    ap.add_argument('--git-diff', nargs=2, metavar=('VON', 'NACH'), help='stattdessen die Dateien zwischen zwei Commits (Push)')
    ap.add_argument('--removed', help='Datei mit gelöschten Pfaden, einer je Zeile')
    ap.add_argument('--github-output', help='Ergebnis zusätzlich an diese Datei anhängen ($GITHUB_OUTPUT)')
    a = ap.parse_args(argv)
    read = lambda p: [l.strip() for l in Path(p).read_text(encoding='utf-8').splitlines() if l.strip()] if p else []
    if bool(a.files) == bool(a.git_diff):
        ap.error('genau eines von --files und --git-diff angeben')
    if a.git_diff:
        try:
            changed, removed = git_changes(*a.git_diff)
        except (subprocess.CalledProcessError, OSError) as exc:   # kein Vergleich möglich: im Zweifel alles
            print(f'Dateivergleich nicht möglich ({exc}); volle Suite', file=sys.stderr)
            changed, removed = [], []
    else:
        changed, removed = read(a.files), read(a.removed)
    mode, tests, satz = select(changed, removed)
    lines = [f'mode={mode}', f'tests={" ".join(tests)}', f'satz={int(satz)}']
    print('\n'.join(lines))
    if mode == 'subset':
        print(f'{len(tests)} von {len(test_files())} Testdateien', file=sys.stderr)
    if a.github_output:
        with open(a.github_output, 'a', encoding='utf-8') as fh:
            fh.write('\n'.join(lines) + '\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
