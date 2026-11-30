#!/usr/bin/env python3
"""Plugin-Format im Kern (ghostwriter-plugins#2, docs/PLUGINS.md).

Ein Plugin ist ein Ordner mit `plugin.yml`, `ANLEITUNG.md`, `README.md` und
`README.en.md` (dazu nach Bedarf `scripts/`, `templates/`, `tests/`). Im Buch liegt
das Programm eines Plugins unter `.ghostwriter/plugins/<name>/`, seine Daten unter
`plugins/<name>/`; eingeschaltet wird es im Buchprofil unter `plugins.<name>`.

Aufrufe:
  python scripts/plugins.py check <plugin-ordner> [...] [--core-version X.Y.Z]
      Format prüfen: Schema, Ordneraufbau, Name = Ordner, Kernversion erfüllbar.
  python scripts/plugins.py skill <plugin-ordner>
      Erzeugte Hülle für Claude (SKILL.md) zur Vorschau ausgeben.
  python scripts/plugins.py wrappers [<buch>] [--check]
      Hüllen der eingeschalteten, eingespielten Plugins im Buch erzeugen:
      .claude/skills/plugin-<name>/SKILL.md und der Plugin-Block in AGENTS.md.
      --check: nur prüfen, ob die Hüllen dem Stand entsprechen (Handänderung, veraltet).
  python scripts/plugins.py list [<buch>] [--json]
      Eingeschaltete Plugins mit Stand.

Registry (B0, #812): `registry(buch)`, `for_kind(buch, art)`, `merge_findings(...)`, `export_dir(...)`: der eine lesende Weg
zu den eingeschalteten, gültigen Plugins für alle Andockstellen; sie startet keinen Plugin-Code.

Kein Netzwerkzugriff (Einspielen: scripts/plugin_sync.py). Plugins lockern keine Kernregeln; Einspielen per Update-Lauf
folgt in einer eigenen Stufe.
"""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator, FormatChecker
from jsonschema.exceptions import SchemaError

ROOT = Path(__file__).resolve().parent.parent
SCHEMA = ROOT / 'schemas' / 'plugin.schema.json'
REQUIRED_FILES = ('plugin.yml', 'ANLEITUNG.md', 'README.md', 'README.en.md')
INSTALL_DIR = Path('.ghostwriter') / 'plugins'
DATA_DIR = Path('plugins')
EXPORT_DIR = Path('exports')                      # Ausgaben der Plugins neben dem Buch: exports/<plugin>/ (Art exports, #815)
KINDS = ('instructions', 'templates', 'data', 'checks', 'jobs', 'exports', 'blocks', 'views')
SKILL_PREFIX = 'plugin-'
MARKER = 'python scripts/plugins.py wrappers'          # Kennung einer erzeugten Hülle
AGENTS_START = '<!-- ghostwriter-plugins: Anfang (erzeugt mit python scripts/plugins.py wrappers, nicht von Hand ändern) -->'
AGENTS_END = '<!-- ghostwriter-plugins: Ende -->'
AGENTS_RE = re.compile(r'\n*' + re.escape(AGENTS_START) + r'.*?' + re.escape(AGENTS_END) + r'\n?', re.S)
SUM_RE = re.compile(r'<!-- (?:' + re.escape(MARKER) + r'); sha256: ([0-9a-f]{64}) -->\n')
LIMITS = ('Plugins lockern keine Kernregeln: Freigaben nur mit ausdrücklicher Bestätigung, Prüfung und '
          'Qualitätssicherung wie im Kern, kein ganzes Buch im Chat, Budget und Kosten bleiben beim Kern. '
          'Im Zweifel gilt `START.md`.')


def _validator():
    return Draft202012Validator(json.loads(SCHEMA.read_text(encoding='utf-8')), format_checker=FormatChecker())


# ---------- Versionen ----------

def parse_version(text):
    """'1.7' → (1, 7, 0); Vorabversion (-rc.1) zählt wie die Version selbst."""
    m = re.match(r'^\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?', str(text or ''))
    if not m:
        raise ValueError(f'Ungültige Version: {text!r}')
    return tuple(int(g or 0) for g in m.groups())


def satisfies(version, spec):
    """Erfüllt die Kernversion die Bedingung aus plugin.yml → ghostwriter (z. B. '>=1.7, <2')?"""
    v = parse_version(version)
    for part in str(spec).split(','):
        m = re.match(r'^\s*(>=|>|<=|<|==)?\s*([0-9.]+)\s*$', part)
        if not m:
            raise ValueError(f'Ungültige Versionsbedingung: {spec!r}')
        op, want = m.group(1) or '>=', parse_version(m.group(2))
        ok = {'>=': v >= want, '>': v > want, '<=': v <= want, '<': v < want, '==': v == want}[op]
        if not ok:
            return False
    return True


def core_version(root=ROOT):
    manifest = yaml.safe_load(Path(root, 'ghostwriter-manifest.yml').read_text(encoding='utf-8')) or {}
    return str(manifest.get('version', '0'))


# ---------- Ein Plugin prüfen ----------

def load(folder):
    return yaml.safe_load(Path(folder, 'plugin.yml').read_text(encoding='utf-8'))


def check(folder, core=None):
    """Fehler eines Plugin-Ordners als Liste; leer = in Ordnung. Kernversion zu alt ist ein Fehler."""
    folder = Path(folder)
    errors = [f'{name} fehlt' for name in REQUIRED_FILES if not (folder / name).is_file()]
    if not (folder / 'plugin.yml').is_file():
        return errors
    try:
        data = load(folder)
    except yaml.YAMLError as error:
        return errors + [f'plugin.yml ist kein gültiges YAML ({error.__class__.__name__})']
    for e in sorted(_validator().iter_errors(data), key=lambda e: list(e.absolute_path)):
        where = '.'.join(str(p) for p in e.absolute_path) or '(oben)'
        errors.append(f'plugin.yml: {where}: {e.message}')
    if not isinstance(data, dict):
        return errors
    if data.get('name') and data['name'] != folder.resolve().name:
        errors.append(f'plugin.yml: name „{data["name"]}“ passt nicht zum Ordner „{folder.resolve().name}“')
    kinds = data.get('kinds') or []
    if (data.get('blocks') or data.get('hooks')) and 'blocks' not in kinds:
        errors.append('plugin.yml: blocks/hooks nur mit Art „blocks“ in kinds')
    if data.get('commands') and 'instructions' not in kinds:
        errors.append('plugin.yml: commands nur mit Art „instructions“ in kinds')
    if data.get('data_levels') and 'data' not in kinds:
        errors.append('plugin.yml: data_levels nur mit Art „data“ in kinds')
    for where, rel in _referenced_files(data):
        if '..' in Path(rel).parts or Path(rel).is_absolute() or '\\' in rel:
            errors.append(f'plugin.yml: {where}: Pfad „{rel}“ liegt nicht im Plugin-Ordner')
        elif not (folder / rel).is_file():
            errors.append(f'plugin.yml: {where}: Datei „{rel}“ fehlt')
    for name, block in (data.get('blocks') or {}).items() if isinstance(data.get('blocks'), dict) else []:
        if isinstance(block, dict) and isinstance(block.get('attributes'), dict):
            try:
                Draft202012Validator.check_schema(block['attributes'])
            except SchemaError as error:
                errors.append(f'plugin.yml: blocks.{name}.attributes ist kein gültiges JSON-Schema ({error.message})')
    if isinstance(data.get('settings'), dict):
        try:
            Draft202012Validator.check_schema(data['settings'])
        except SchemaError as error:
            errors.append(f'plugin.yml: settings ist kein gültiges JSON-Schema ({error.message})')
        if 'use_library' in (data['settings'].get('properties') or {}):
            errors.append('plugin.yml: settings.use_library gehört dem Kern')
    if not errors and data.get('ghostwriter'):
        core = core or core_version()
        if not satisfies(core, data['ghostwriter']):
            errors.append(f'Kernversion zu alt: Plugin verlangt GhostWriter {data["ghostwriter"]}, vorhanden {core}')
    return errors


def _referenced_files(data):
    """[(Fundstelle, relativer Pfad)] der Dateien, auf die plugin.yml verweist (Darstellung der Bausteine, Skripte der Hooks)."""
    out = []
    blocks, hooks = data.get('blocks'), data.get('hooks')
    for name, block in (blocks.items() if isinstance(blocks, dict) else []):
        render = block.get('render') if isinstance(block, dict) else None
        out += [(f'blocks.{name}.render.{kind}', rel) for kind, rel in (render.items() if isinstance(render, dict) else []) if isinstance(rel, str)]
    for name, hook in (hooks.items() if isinstance(hooks, dict) else []):
        if isinstance(hook, dict) and isinstance(hook.get('script'), str):
            out.append((f'hooks.{name}.script', hook['script']))
    return out


# ---------- Hüllen ----------

def _digest(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def _commands(data, lang):
    out = []
    for c in data.get('commands') or []:
        out.append(c[lang] + (f' ({c["short"]})' if c.get('short') else ''))
    return ', '.join(out)


def skill_text(folder, location=None):
    """SKILL.md für Claude aus plugin.yml und ANLEITUNG.md; Prüfsumme über alles außer der Prüfsummenzeile."""
    folder = Path(folder)
    data = load(folder)
    guide = (folder / 'ANLEITUNG.md').read_text(encoding='utf-8').strip()
    location = location or f'.ghostwriter/plugins/{data["name"]}/'
    desc = (data.get('description') or data['title'])['de']
    commands = _commands(data, 'de')
    head_desc = f'{desc} (GhostWriter-Plugin „{data["title"]["de"]}“ {data["version"]}).'
    if commands:
        head_desc += f' Startet bei Befehl {commands}.'
    body = (
        '---\n'
        f'name: {SKILL_PREFIX}{data["name"]}\n'
        f'description: {json.dumps(head_desc, ensure_ascii=False)}\n'
        '---\n'
        f'# Plugin „{data["title"]["de"]}“ {data["version"]}\n\n'
        f'Programm: `{location}` · Daten: `plugins/{data["name"]}/` · '
        f'Einstellungen: `ghostwriter.yml` → `plugins.{data["name"]}`\n\n'
        f'{LIMITS}\n\n'
        f'{guide}\n'
    )
    return body.replace('---\n# ', f'---\n<!-- {MARKER}; sha256: {_digest(body)} -->\n# ', 1)


def skill_is_current(text):
    """(erzeugt, unverändert): erzeugt = trägt die Kennung; unverändert = Prüfsumme stimmt."""
    m = SUM_RE.search(text or '')
    if not m:
        return False, False
    return True, _digest(SUM_RE.sub('', text, count=1)) == m.group(1)


def agents_block(entries):
    """Plugin-Block für AGENTS.md (ChatGPT, Codex): eingeschaltete Plugins, Befehle, Pfad zur Anleitung."""
    if not entries:
        return ''
    lines = [AGENTS_START, '## Eingeschaltete Plugins', '',
             'Vor einer Aufgabe, die zu einem dieser Plugins passt, dessen Hülle vollständig lesen. ' + LIMITS, '']
    for data in entries:
        commands = _commands(data, 'de')
        lines.append(f'- **{data["title"]["de"]}** {data["version"]}: '
                     f'`.claude/skills/{SKILL_PREFIX}{data["name"]}/SKILL.md`'
                     + (f'; Befehle: {commands}' if commands else ''))
    lines.append(AGENTS_END)
    return '\n'.join(lines) + '\n'


def enabled(book):
    cfg_path = Path(book, 'ghostwriter.yml')
    cfg = yaml.safe_load(cfg_path.read_text(encoding='utf-8')) if cfg_path.is_file() else {}
    plugins = (cfg or {}).get('plugins') or {}
    return plugins if isinstance(plugins, dict) else {}


def status(book, core=None):
    """[{name, state, version, errors}] für jedes eingeschaltete Plugin; state: ok | fehlt | fehlerhaft."""
    if not core:
        core = core_version(book) if Path(book, 'ghostwriter-manifest.yml').is_file() else core_version()
    out = []
    for name in sorted(enabled(book)):
        folder = Path(book) / INSTALL_DIR / name
        if not (folder / 'plugin.yml').is_file():
            out.append({'name': name, 'state': 'fehlt', 'version': '', 'errors': []})
            continue
        errors = check(folder, core)
        version = ''
        try:
            version = str((load(folder) or {}).get('version', ''))
        except yaml.YAMLError:
            pass
        out.append({'name': name, 'state': 'fehlerhaft' if errors else 'ok', 'version': version, 'errors': errors})
    return out


# ---------- Registry (B0, #812): ein Weg zu den eingeschalteten, gültigen Plugins ----------
#
# Alle Andockstellen (Befehle, Vorlagen, Daten, Prüfungen, Aufträge, Exporte, Bausteine, Ansichten) fragen die Registry
# und lesen nie selbst plugins.<name> oder .ghostwriter/plugins/. Die Registry liest nur: sie startet keinen Plugin-Code
# (Ausführung folgt erst mit dem Sicherheitskonzept) und ändert nichts im Buch.

def registry(book, core=None):
    """[{name, version, kinds, levels, capabilities, secrets, folder, data}] für jedes eingeschaltete, eingespielte und
    gültige Plugin, nach Name sortiert. Nicht eingeschaltete, noch nicht eingespielte und fehlerhafte Plugins fehlen
    (ihr Zustand steht in status()); ein Buch ohne Plugins hat eine leere Registry und der Kern verhält sich wie bisher."""
    book = Path(book)
    out = []
    for st in status(book, core):
        if st['state'] != 'ok':
            continue
        folder = book / INSTALL_DIR / st['name']
        data = load(folder) or {}
        caps = data.get('capabilities') or {}
        out.append({'name': st['name'], 'version': str(data.get('version', '')), 'kinds': list(data.get('kinds') or []),
                    'levels': list(data.get('data_levels') or []),
                    'capabilities': {key: list(caps.get(key) or []) for key in ('chat', 'scripts', 'network')},
                    'secrets': list(data.get('secrets') or []), 'folder': folder, 'data': data})
    return out


def for_kind(book, kind, core=None):
    """Die Einträge der Registry, die die Art `kind` (aus KINDS) angemeldet haben."""
    if kind not in KINDS:
        raise ValueError(f'Unbekannte Plugin-Art: {kind!r}')
    return [entry for entry in registry(book, core) if kind in entry['kinds']]


def merge_findings(findings, plugin, extra):
    """Befunde eines Plugins (Art checks) nur **anhängen**: mit Vorsatz „Plugin <name>: “, die bisherigen Befunde bleiben
    unverändert; ein Plugin kann so nie einen Kernfehler entfernen. Gibt eine neue Liste zurück."""
    if not isinstance(extra, (list, tuple)) or not all(isinstance(item, str) and item.strip() for item in extra):
        raise ValueError(f'Befunde des Plugins „{plugin}“ müssen eine Liste nichtleerer Texte sein')
    return list(findings) + [f'Plugin {plugin}: {item}' for item in extra]


def export_dir(book, plugin):
    """Ablage der Ausgaben eines Plugins neben dem Buch: <buch>/exports/<plugin>/ (nie im Manuskript); der Ordner wird nicht angelegt."""
    if not re.fullmatch(r'[a-z][a-z0-9-]*', str(plugin)):
        raise ValueError(f'Ungültiger Plugin-Name: {plugin!r}')
    return Path(book) / EXPORT_DIR / plugin


def _skill_path(book, name):
    path = Path(book, '.claude', 'skills', SKILL_PREFIX + name, 'SKILL.md')
    if any(p.is_symlink() for p in (path, *path.parents)):
        raise ValueError('Verlinkte Skill-Ablage wird nicht überschrieben')
    return path


def wrappers(book, write=True):
    """Hüllen erzeugen bzw. prüfen. Gibt (geänderte bzw. abweichende Pfade, Fehler) zurück.
    Von Hand geänderte Hüllen werden nie überschrieben, sondern als Fehler gemeldet."""
    book = Path(book)
    changed, errors, entries = [], [], []
    wanted = set()
    for st in status(book):
        if st['state'] != 'ok':
            continue
        folder = book / INSTALL_DIR / st['name']
        data = load(folder)
        entries.append(data)
        wanted.add(SKILL_PREFIX + st['name'])
        path = _skill_path(book, st['name'])
        text = skill_text(folder)
        old = path.read_text(encoding='utf-8') if path.is_file() else None
        if old == text:
            continue
        generated, intact = skill_is_current(old) if old is not None else (True, True)
        if old is not None and not (generated and intact):
            errors.append(f'{path.relative_to(book)} ist von Hand geändert und wird nicht überschrieben')
            continue
        changed.append(str(path.relative_to(book)))
        if write:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding='utf-8')
    skills = book / '.claude' / 'skills'
    for path in sorted(skills.glob(SKILL_PREFIX + '*/SKILL.md')) if skills.is_dir() else []:
        if path.parent.name in wanted:
            continue
        generated, intact = skill_is_current(path.read_text(encoding='utf-8'))
        if generated and intact:   # Hülle eines ausgeschalteten Plugins: nur eigene, unveränderte entfernen
            changed.append(str(path.relative_to(book)))
            if write:
                path.unlink()
                try:
                    path.parent.rmdir()
                except OSError:
                    pass
    agents = book / 'AGENTS.md'
    if agents.is_file():
        text = agents.read_text(encoding='utf-8')
        block = agents_block(entries)
        new = AGENTS_RE.sub('', text).rstrip('\n') + '\n'
        if block:
            new += '\n' + block
        if new != text:
            changed.append('AGENTS.md')
            if write:
                agents.write_text(new, encoding='utf-8')
    return changed, errors


# ---------- Buchprüfung (validate_project.py) ----------

def book_problems(book, config):
    """(fehler, hinweise) für plugins.<name> im Buchprofil und Daten unter plugins/."""
    book = Path(book)
    errors, warnings = [], []
    plugins = (config or {}).get('plugins') or {}
    for st in status(book):
        name = st['name']
        if st['state'] == 'fehlt':
            warnings.append(f'Plugin „{name}“ ist eingeschaltet, aber noch nicht eingespielt ({INSTALL_DIR / name}/ fehlt)')
            continue
        if st['state'] == 'fehlerhaft':
            errors += [f'{INSTALL_DIR / name}: {e}' for e in st['errors']]
            continue
        schema = (load(book / INSTALL_DIR / name) or {}).get('settings')
        if isinstance(schema, dict):
            own = {k: v for k, v in (plugins.get(name) or {}).items() if k != 'use_library'}
            for e in Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(own):
                where = '.'.join(str(p) for p in e.absolute_path)
                errors.append(f'ghostwriter.yml: plugins.{name}{"." + where if where else ""}: {e.message}')
    data = book / DATA_DIR
    library_default = (book / 'library.json').is_file()   # Standard-Branch einer Bibliothek: bibliotheksweite Daten
    for d in sorted(data.iterdir()) if data.is_dir() and not library_default else []:
        if d.is_dir() and d.name not in plugins and any(p.is_file() for p in d.rglob('*')):
            warnings.append(f'Daten eines ausgeschalteten Plugins: {DATA_DIR / d.name}/ (bleiben erhalten)')
    return errors, warnings


# ---------- Aufruf ----------

def main(argv=None):
    ap = argparse.ArgumentParser(description='GhostWriter-Plugins prüfen und Hüllen erzeugen')
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('check')
    p.add_argument('folders', nargs='+')
    p.add_argument('--core-version', help='Kernversion für die Prüfung (Vorgabe: ghostwriter-manifest.yml)')
    p = sub.add_parser('skill')
    p.add_argument('folder')
    p = sub.add_parser('wrappers')
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--check', action='store_true')
    p = sub.add_parser('list')
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--json', action='store_true')
    args = ap.parse_args(argv)

    if args.cmd == 'check':
        failed = False
        for folder in args.folders:
            errors = check(folder, args.core_version)
            if errors:
                failed = True
                print(f'✗ {folder}: {len(errors)} Fehler')
                for e in errors:
                    print(f'  - {e}')
            else:
                print(f'✓ {folder}')
        return 1 if failed else 0
    if args.cmd == 'skill':
        errors = check(args.folder)
        if errors:
            print('\n'.join(errors), file=sys.stderr)
            return 1
        sys.stdout.write(skill_text(args.folder))
        return 0
    if args.cmd == 'wrappers':
        changed, errors = wrappers(args.book, write=not args.check)
        for e in errors:
            print(f'✗ {e}')
        if args.check:
            for c in changed:
                print(f'✗ veraltet: {c}')
            if not changed and not errors:
                print('✓ Hüllen aktuell')
            return 1 if changed or errors else 0
        for c in changed:
            print(f'✓ {c}')
        if not changed and not errors:
            print('✓ Hüllen aktuell')
        return 1 if errors else 0
    if args.cmd == 'list':
        rows = status(args.book)
        if args.json:
            print(json.dumps(rows, ensure_ascii=False, indent=2))
        elif not rows:
            print('Keine Plugins eingeschaltet.')
        else:
            for r in rows:
                print(f'{r["name"]}: {r["state"]}' + (f' ({r["version"]})' if r['version'] else ''))
        return 0
    return 2


if __name__ == '__main__':
    sys.exit(main())
