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
  python scripts/plugins.py library [<bibliothek>] [--core-version X.Y.Z] [--json]
      Bibliotheksweite Plugins (`level: library`) aus assistant.yml der Bibliothek (Standard-Branch, #1579):
      eingeschaltet, aus, nicht eingespielt oder fehlerhaft; Mindestversion aus plugin.yml wird geprüft.
  python scripts/plugins.py commands [<buch>] [--language de|en] [--json]
      Befehle und Kürzel der eingeschalteten Plugins (Wiedereinstieg, Befehlsübersicht; #812-a).
  python scripts/plugins.py templates [<buch>] [--for book|section] [--json]
      Vorlagen der eingeschalteten Plugins, die „Buch anlegen“ bzw. „Abschnitt anlegen“ anbieten.
  python scripts/plugins.py apply-template <plugin>/<name> [<buch>] [--dry-run]
      Buchvorlage nach plugins/<plugin>/ kopieren (nie überschreibend, kein Plugin-Code).
  python scripts/plugins.py data <plugin> [<buch>] [--json]
      Plugin-Daten auf Buch, Serie und Bibliothek (Rangfolge, wirksame Dateien; #812-b).
  python scripts/plugins.py export <plugin>/<name> [<buch>] [--fields JSON]
      Export eines Plugins ausführen (Art exports, Q29): Dateien nur nach exports/<plugin>/, nie ins Manuskript.

Registry (B0, #812): `registry(buch)`, `for_kind(buch, art)`, `merge_findings(...)`, `export_dir(...)`: der eine lesende Weg
zu den eingeschalteten, gültigen Plugins für alle Andockstellen; sie startet keinen Plugin-Code.

Kein Netzwerkzugriff (Einspielen: scripts/plugin_sync.py). Plugins lockern keine Kernregeln; Einspielen per Update-Lauf
folgt in einer eigenen Stufe.
"""
import argparse
import hashlib
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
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
TEMPLATE_DIR = 'templates'                        # Vorlagen im Plugin-Ordner (Art templates, #812-a)
SECTION_TOKENS = ('<STABILE-ID>', '<TITEL>')      # Platzhalter, die jede Abschnittsvorlage wie templates/section.md enthält
CORE_SHORTS = ('AC', 'AN', 'CB', 'EC', 'FB', 'FS', 'FV', 'ME', 'SN')   # Kürzel der Kernbefehle; neue Kernkürzel hier ergänzen (Test gegen START.md)
KINDS = ('instructions', 'templates', 'data', 'checks', 'jobs', 'exports', 'blocks', 'views', 'site')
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
    for key, kind, token in (('checks', 'checks', 'check'), ('jobs', 'jobs', 'job'), ('exports', 'exports', 'export'), ('views', 'views', 'view'),
                             ('site', 'site', 'site')):
        if data.get(key) and kind not in kinds:
            errors.append(f'plugin.yml: {key} nur mit Art „{kind}“ in kinds')
        if data.get(key) and token not in ((data.get('capabilities') or {}).get('scripts') or []):
            errors.append(f'plugin.yml: {key} braucht capabilities.scripts mit „{token}“ (Plugin-Skripte laufen nur ausdrücklich angemeldet)')
    for jname, job in (data.get('jobs') or {}).items() if isinstance(data.get('jobs'), dict) else []:
        if isinstance(job, dict) and isinstance(job.get('fields'), dict):
            try:
                Draft202012Validator.check_schema(job['fields'])
            except SchemaError as error:
                errors.append(f'plugin.yml: jobs.{jname}.fields ist kein gültiges JSON-Schema ({error.message})')
    if data.get('commands') and 'instructions' not in kinds:
        errors.append('plugin.yml: commands nur mit Art „instructions“ in kinds')
    for root in data.get('data_roots') or []:
        if isinstance(root, str) and Path(root).parts and Path(root).parts[0] in SHARED_FORBIDDEN:
            errors.append(f'plugin.yml: data_roots: „{root}“ gehört dem Kern')
    for function in data.get('replaces') or []:
        if isinstance(function, str) and not FUNCTION_RE.fullmatch(function):
            errors.append(f'plugin.yml: replaces: ungültiger Funktionsname „{function}“')
    if data.get('pdf_styles') and 'data' not in kinds:
        errors.append('plugin.yml: pdf_styles nur mit Art „data“ in kinds')
    if isinstance(data.get('pdf_styles'), dict):
        import pdf_styles
        for name, rel in data['pdf_styles'].items():
            try:
                pdf_styles.load_style(folder, rel)
            except (ValueError, OSError) as error:
                errors.append(f'plugin.yml: pdf_styles.{name}: {error}')
    if data.get('data_levels') and 'data' not in kinds:
        errors.append('plugin.yml: data_levels nur mit Art „data“ in kinds')
    if data.get('level') == 'library' and data.get('data_levels') and 'library' not in data['data_levels']:
        errors.append('plugin.yml: level „library“ verlangt „library“ in data_levels (#1579)')
    for where, rel in _referenced_files(data):
        if '..' in Path(rel).parts or Path(rel).is_absolute() or '\\' in rel:
            errors.append(f'plugin.yml: {where}: Pfad „{rel}“ liegt nicht im Plugin-Ordner')
        elif not (folder / rel).is_file():
            errors.append(f'plugin.yml: {where}: Datei „{rel}“ fehlt')
        elif not _inside(folder, folder / rel):
            errors.append(f'plugin.yml: {where}: Datei „{rel}“ verweist aus dem Plugin-Ordner heraus (Symlink)')
        elif where.startswith('templates.') and where.endswith('.file'):
            text = (folder / rel).read_text(encoding='utf-8', errors='replace')
            if any(token not in text for token in SECTION_TOKENS):
                errors.append(f'plugin.yml: {where}: Abschnittsvorlage „{rel}“ braucht {" und ".join(SECTION_TOKENS)} wie templates/section.md')
    if data.get('templates') and 'templates' not in kinds:
        errors.append('plugin.yml: templates nur mit Art „templates“ in kinds')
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


def _inside(folder, path):
    """Liegt `path` nach dem Auflösen von Symlinks noch im Plugin-Ordner?"""
    try:
        Path(path).resolve().relative_to(Path(folder).resolve())
    except ValueError:
        return False
    return True


def _referenced_files(data):
    """[(Fundstelle, relativer Pfad)] der Dateien, auf die plugin.yml verweist (Darstellung der Bausteine, Skripte der Hooks)."""
    out = []
    blocks, hooks, templates = data.get('blocks'), data.get('hooks'), data.get('templates')
    for key in ('checks', 'jobs', 'exports', 'views'):
        for name, item in (data.get(key).items() if isinstance(data.get(key), dict) else []):
            if isinstance(item, dict) and isinstance(item.get('script'), str):
                out.append((f'{key}.{name}.script', item['script']))
    for name, stelle in (data.get('site').items() if isinstance(data.get('site'), dict) else []):
        if isinstance(stelle, dict) and isinstance(stelle.get('script'), str):
            out.append((f'site.{name}.script', stelle['script']))
    for name, tpl in (templates.items() if isinstance(templates, dict) else []):
        if not isinstance(tpl, dict):
            continue
        for rel in (tpl.get('files') if isinstance(tpl.get('files'), list) else []) + ([tpl['file']] if isinstance(tpl.get('file'), str) else []):
            if isinstance(rel, str):
                out.append((f'templates.{name}.' + ('file' if rel == tpl.get('file') else 'files'), TEMPLATE_DIR + '/' + rel))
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
        if not NAME_RE.fullmatch(str(name)):      # nie einen Pfad aus dem Buchprofil bauen (#812-b)
            out.append({'name': name, 'state': 'fehlerhaft', 'version': '', 'errors': ['ungültiger Plugin-Name (erlaubt: Kleinbuchstaben, Ziffern, Bindestrich)']})
            continue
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


# ---------- Bibliotheksweite Plugins (#1579, Stufe 1): Einschaltstelle im Profil der Bibliothek ----------

LIBRARY_PROFILE = 'assistant.yml'


def library_entries(library):
    """{name: {enabled: bool, ...}} aus `plugins` in assistant.yml der Bibliothek; leer, wenn nichts eingetragen ist.
    Ein Buch schaltet Plugins in `ghostwriter.yml` ein; bibliotheksweite Plugins (`level: library`) gelten für die
    Standard-Branch-Bibliothek als Ganzes und stehen deshalb im Profil auf dem Standard-Branch."""
    path = Path(library, LIBRARY_PROFILE)
    if not path.is_file():
        return {}
    try:
        data = yaml.safe_load(path.read_text(encoding='utf-8')) or {}
    except yaml.YAMLError:
        return {}
    entries = data.get('plugins') if isinstance(data, dict) else None
    return entries if isinstance(entries, dict) else {}


def library_status(library, core=None):
    """[{name, state, version, errors}] für jedes in assistant.yml eingetragene bibliotheksweite Plugin;
    state: ok | aus | fehlt | fehlerhaft. `aus` = `enabled` nicht true (Eintrag vorbereitet, aber nicht eingeschaltet).
    Fehlerhaft ist, was kein bibliotheksweites Plugin ist: falscher Name, `level: book`, Kernversion zu alt."""
    library = Path(library)
    if not core:
        core = core_version(library) if Path(library, 'ghostwriter-manifest.yml').is_file() else core_version()
    out = []
    for name, entry in sorted(library_entries(library).items()):
        if not NAME_RE.fullmatch(str(name)):      # nie einen Pfad aus dem Profil bauen (#812-b)
            out.append({'name': name, 'state': 'fehlerhaft', 'version': '',
                        'errors': ['ungültiger Plugin-Name (erlaubt: Kleinbuchstaben, Ziffern, Bindestrich)']})
            continue
        if not isinstance(entry, dict) or entry.get('enabled') is not True:
            out.append({'name': name, 'state': 'aus', 'version': '', 'errors': []})
            continue
        folder = library / INSTALL_DIR / name
        if not (folder / 'plugin.yml').is_file():
            out.append({'name': name, 'state': 'fehlt', 'version': '',
                        'errors': [f'{name}: nicht eingespielt (erwartet: {INSTALL_DIR / name})']})
            continue
        errors = check(folder, core)
        data = {}
        try:
            data = load(folder) or {}
        except yaml.YAMLError:
            pass
        level = str(data.get('level') or 'book')
        if level != 'library':
            errors.append(f'{name}: plugin.yml meldet level „{level}“; in assistant.yml sind nur bibliotheksweite Plugins erlaubt (#1579)')
        config = entry.get('config') if isinstance(entry.get('config'), dict) else {}
        errors += target_config_errors(data, config)
        out.append({'name': name, 'state': 'fehlerhaft' if errors else 'ok',
                    'version': str(data.get('version', '')), 'config': config, 'errors': errors})
    return out


def library_enabled(library, core=None):
    """[{name, version}] der eingeschalteten, eingespielten und gültigen bibliotheksweiten Plugins, nach Name sortiert."""
    return [{'name': st['name'], 'version': st['version']} for st in library_status(library, core) if st['state'] == 'ok']


def library_wanted(library):
    """Namen der in assistant.yml eingeschalteten bibliotheksweiten Plugins (`enabled: true`), nach Name sortiert.
    Unabhängig davon, ob das Programm schon eingespielt ist – der Update-Lauf braucht die Liste zum Einspielen (#1579)."""
    return sorted(str(name) for name, entry in library_entries(library).items()
                  if isinstance(entry, dict) and entry.get('enabled') is True and NAME_RE.fullmatch(str(name)))


# ---------- Ziele bibliotheksweiter Plugins (#1329, Q586) ----------
#
# Ein bibliotheksweites Plugin meldet in `plugin.yml` → `targets` seine Ziele an (ein Ziel = eine Datei unter targets/).
# Je Ziel eigene Einstellungen (`assistant.yml` → plugins.<name>.config.targets.<ziel>), eigene Secrets (Teilmenge von
# `secrets`) und ein eigener Stand in `plugins/<name>/status.yml`. Ein Ziel blockiert die anderen nie: jedes läuft für
# sich, ein Fehler wird zum roten Stand dieses Ziels.

TARGET_STATES = ('ok', 'warnung', 'fehler', 'aus')
TARGET_STATES_TEXT = {'ok': 'grün', 'warnung': 'gelb', 'fehler': 'rot', 'aus': 'aus', 'unbekannt': 'noch kein Lauf'}
STATUS_FILE = 'status.yml'
LIBRARY_TIMEOUT = 900


def target_entries(data):
    """{ziel: {title, description, script, secrets, fields}} aus plugin.yml; leer, wenn das Plugin keine Ziele anmeldet."""
    targets = data.get('targets') if isinstance(data, dict) else None
    return targets if isinstance(targets, dict) else {}


def target_config_errors(data, config):
    """Meldungen zu `config.targets.<ziel>` gegen die Ziele der plugin.yml: unbekanntes Ziel oder Wert passt nicht zum Feld-Schema."""
    errors, targets = [], target_entries(data)
    configured = config.get('targets') if isinstance(config, dict) else None
    if not isinstance(configured, dict):
        return errors
    for name, values in sorted(configured.items()):
        if str(name) not in targets:
            known = ', '.join(sorted(targets)) or 'keine'
            errors.append(f'targets.{name}: Ziel meldet die plugin.yml nicht an (bekannt: {known})')
            continue
        fields, settings = targets[str(name)].get('fields'), values
        if not isinstance(fields, dict) or not isinstance(settings, dict):
            continue
        settings = {k: v for k, v in settings.items() if k != 'enabled'}
        for error in sorted(Draft202012Validator(fields).iter_errors(settings), key=lambda e: list(e.absolute_path)):
            where = '.'.join(str(p) for p in error.absolute_path) or '(oben)'
            errors.append(f'targets.{name}.{where}: {error.message}')
    return errors


def target_enabled(values):
    """Ziel eingeschaltet? Ein fehlender Eintrag oder `enabled: false` heißt aus."""
    return isinstance(values, dict) and values.get('enabled') is not False and values.get('enabled') is not None


def library_target_state(library, plugin):
    """{ziel: {state, message, at, dry_run, duration}} aus plugins/<plugin>/status.yml; leer, wenn noch kein Lauf war."""
    path = Path(library) / DATA_DIR / str(plugin) / STATUS_FILE
    try:
        data = yaml.safe_load(path.read_text(encoding='utf-8')) or {}
    except (OSError, yaml.YAMLError):
        return {}
    targets = data.get('targets') if isinstance(data, dict) else None
    return {str(k): v for k, v in targets.items() if isinstance(v, dict)} if isinstance(targets, dict) else {}


def library_targets(library, core=None):
    """[{plugin, name, title, description, fields, secrets, script, enabled, config, state, message, at, dry_run}] für die Ziele
    jedes eingeschalteten, gültigen bibliotheksweiten Plugins. `state` kommt aus dem letzten Lauf; ohne Lauf `aus` (nicht
    eingeschaltet) oder `unbekannt`."""
    library = Path(library)
    out = []
    for st in library_status(library, core):
        if st['state'] != 'ok':
            continue
        data = load(library / INSTALL_DIR / st['name']) or {}
        configured = (st.get('config') or {}).get('targets') if isinstance(st.get('config'), dict) else {}
        configured = configured if isinstance(configured, dict) else {}
        saved = library_target_state(library, st['name'])
        plugin_secrets = list(data.get('secrets') or [])
        for name, definition in sorted(target_entries(data).items()):
            values = configured.get(name) if isinstance(configured.get(name), dict) else {}
            run = saved.get(name) or {}
            secrets = [s for s in (definition.get('secrets') or plugin_secrets) if s in plugin_secrets]
            out.append({'plugin': st['name'], 'name': name,
                        'title': definition.get('title') or name, 'description': definition.get('description') or '',
                        'fields': definition.get('fields') or {}, 'secrets': secrets,
                        'script': str(definition.get('script') or ''),
                        'enabled': target_enabled(values),
                        'config': {k: v for k, v in values.items() if k != 'enabled'},
                        'state': str(run.get('state') or ('unbekannt' if target_enabled(values) else 'aus')),
                        'message': str(run.get('message') or ''), 'at': str(run.get('at') or ''),
                        'dry_run': bool(run.get('dry_run'))})
    return out


def write_library_status(library, plugin, rows):
    """Stand je Ziel in plugins/<plugin>/status.yml fortschreiben; Ziele anderer Läufe bleiben stehen."""
    path = Path(library) / DATA_DIR / str(plugin) / STATUS_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    targets = library_target_state(library, plugin)
    for row in rows:
        targets[row['target']] = {key: row.get(key) for key in ('state', 'message', 'at', 'dry_run', 'duration')}
    path.write_text(yaml.safe_dump({'version': 1, 'targets': targets}, allow_unicode=True, sort_keys=True), encoding='utf-8')
    return path


def _run_library_target(library, plugin, folder, data, name, definition, values, apply, timeout):
    """Ein Ziel ausführen; jeder Ausgang wird zu einem Ergebnis, nie zu einer Ausnahme."""
    started = time.monotonic()
    plugin_secrets = list(data.get('secrets') or [])
    secrets = tuple(s for s in (definition.get('secrets') or plugin_secrets) if s in plugin_secrets)
    manifest = library / 'ghostwriter-manifest.yml'
    payload = {'target': name, 'plugin': plugin, 'library': str(library),
               'config': {k: v for k, v in (values or {}).items() if k != 'enabled'},
               'apply': bool(apply), 'core_version': core_version(library) if manifest.is_file() else core_version()}
    row = {'target': name, 'at': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'dry_run': not apply, 'duration': 0.0}
    try:
        out, error = run_script(folder, str(definition.get('script') or ''), payload, None, plugin,
                               secrets=secrets, timeout=timeout, library=library)
        if error:
            raise ValueError(error)
        result = json.loads(out or '{}')
        if not isinstance(result, dict) or result.get('state') not in TARGET_STATES:
            raise ValueError('Ausgabe ist kein Ergebnis {state, message}')
        row.update(state=result['state'], message=str(result.get('message') or ''), steps=result.get('steps') or [])
    except (ValueError, TypeError) as exc:
        row.update(state='fehler', message=f'Ziel {name} nicht ausgewertet ({exc})', steps=[])
    row['duration'] = round(time.monotonic() - started, 1)
    return row


def library_run(library, plugin, target=None, apply=False, core=None, timeout=LIBRARY_TIMEOUT):
    """Ziele eines bibliotheksweiten Plugins ausführen (Q586): Probelauf (`apply=False`) oder veröffentlichen (`apply=True`).
    Ohne `target` laufen alle eingeschalteten Ziele; jedes Ergebnis steht danach in plugins/<plugin>/status.yml.
    Gibt {'plugin', 'apply', 'targets': [Ergebnis je Ziel]} zurück; ein unbekanntes oder nicht ausführbares Plugin ist ein ValueError."""
    library = Path(library)
    if not NAME_RE.fullmatch(str(plugin)):
        raise ValueError(f'Ungültiger Plugin-Name: {plugin!r}')
    state = next((st for st in library_status(library, core) if st['name'] == plugin), None)
    if state is None:
        raise ValueError(f'Plugin „{plugin}“ steht nicht in assistant.yml der Bibliothek (Bibliothek-Einstellungen).')
    if state['state'] != 'ok':
        raise ValueError(f'Plugin „{plugin}“ lässt sich nicht ausführen: ' + ('; '.join(state['errors']) or state['state']))
    folder = library / INSTALL_DIR / plugin
    data = load(folder) or {}
    targets = target_entries(data)
    configured = (state.get('config') or {}).get('targets') if isinstance(state.get('config'), dict) else {}
    configured = configured if isinstance(configured, dict) else {}
    if target is not None and str(target) not in targets:
        raise ValueError(f'Ziel „{target}“ meldet die plugin.yml nicht an (bekannt: {", ".join(sorted(targets)) or "keine"}).')
    names = [str(target)] if target is not None else sorted(n for n, v in configured.items() if target_enabled(v))
    started = time.monotonic()
    rows = [_run_library_target(library, plugin, folder, data, name, targets[name], configured.get(name) or {}, apply, timeout)
            for name in names]
    if rows:
        write_library_status(library, plugin, rows)
    return {'plugin': plugin, 'apply': bool(apply), 'targets': rows, 'duration': round(time.monotonic() - started, 1)}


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


# ---------- Skripte der Plugins ausführen (Q27/Q28) ----------
#
# Einziger Weg, Plugin-Code im Kern zu starten: eingeschaltete, gültige Plugins (Registry), Skript im Plugin-Ordner und in
# plugin.yml angemeldet, knappe Umgebung ohne Schlüssel (außer den in `secrets` genannten, nur auf Wunsch des Aufrufers), Zeitgrenze.

SCRIPT_TIMEOUT = 30
SCRIPT_MAX_OUTPUT = 1_000_000


def run_script(folder, rel, payload, book=None, plugin=None, secrets=(), timeout=SCRIPT_TIMEOUT, library=None):
    """Führt ein Plugin-Skript aus (`python -E -s`, Arbeitsordner = Plugin-Ordner): JSON auf stdin, Text von stdout. Gibt
    (Text, Fehler) zurück; Fehler ist None bei Erfolg. `secrets`: Namen aus plugin.yml → secrets, die das Skript sehen darf.
    `book` setzt GW_BOOK (Buch), `library` GW_LIBRARY (Bibliothek, bibliotheksweite Ziele #1329)."""
    import subprocess
    folder = Path(folder).resolve()
    script = (folder / rel).resolve()
    try:
        script.relative_to(folder)
    except ValueError:
        return '', f'Skript {rel} liegt nicht im Plugin-Ordner'
    if not script.is_file():
        return '', f'Skript {rel} fehlt'
    env = {'PATH': os.environ.get('PATH', ''), 'LANG': 'C.UTF-8', 'PYTHONIOENCODING': 'utf-8', 'GW_PLUGIN': plugin or folder.name}
    env.update({name: os.environ[name] for name in secrets if name in os.environ})
    if book:
        env['GW_BOOK'] = str(Path(book).resolve())
    if library:
        env['GW_LIBRARY'] = str(Path(library).resolve())
    try:
        run = subprocess.run([sys.executable, '-E', '-s', str(script)], input=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
                             capture_output=True, cwd=folder, env=env, timeout=timeout)
    except subprocess.TimeoutExpired:
        return '', f'Skript {rel} brauchte länger als {timeout} Sekunden'
    if run.returncode:
        return '', f'Skript {rel} endete mit Fehler {run.returncode}: {run.stderr.decode("utf-8", "replace").strip()[:200]}'
    if len(run.stdout) > SCRIPT_MAX_OUTPUT:
        return '', f'Skript {rel} lieferte zu viel Ausgabe'
    try:
        return run.stdout.decode('utf-8'), None
    except UnicodeDecodeError:
        return '', f'Skript {rel} lieferte kein UTF-8'


def run_checks(book, config=None, scope='project'):
    """(Fehler, Hinweise) der zusätzlichen Prüfungen (Art checks, Q28, #813) für den Umfang `scope` (project | edition). Die Befunde werden nur
    **angehängt** (`merge_findings`, Vorsatz „Plugin <name>: “); ein Plugin kann nie einen Kernbefund entfernen. Ein Skript, das scheitert
    oder Ungültiges liefert, ist ein Hinweis, nie ein Fehler. Ohne eingeschaltete Plugins mit Prüfungen passiert nichts."""
    errors, hints = [], []
    for entry in for_kind(book, 'checks'):
        for cname, check_def in sorted((entry['data'].get('checks') or {}).items()) if isinstance(entry['data'].get('checks'), dict) else []:
            if not isinstance(check_def, dict) or scope not in (check_def.get('scopes') or ['project']):
                continue
            out, error = run_script(entry['folder'], check_def['script'], {'check': cname, 'scope': scope, 'book': str(Path(book).resolve())},
                                    book, entry['name'])
            try:
                if error:
                    raise ValueError(error)
                result = json.loads(out or '{}')
                if not isinstance(result, dict):
                    raise ValueError('Ausgabe ist kein Objekt {errors, hints}')
                new_errors, new_hints = result.get('errors') or [], result.get('hints') or []
                errors = merge_findings(errors, entry['name'], new_errors)
                hints = merge_findings(hints, entry['name'], new_hints)
            except (ValueError, TypeError) as exc:
                hints.append(f'Plugin {entry["name"]}: Prüfung „{cname}“ nicht ausgewertet ({exc})')
    return errors, hints


def job_types(book):
    """{'<plugin>/<auftragsart>': {plugin, name, job, folder, secrets}} der Auftragsarten eingeschalteter Plugins (Art jobs)."""
    out = {}
    for entry in for_kind(book, 'jobs'):
        jobs = entry['data'].get('jobs')
        for name, job in jobs.items() if isinstance(jobs, dict) else []:
            if isinstance(job, dict) and isinstance(job.get('script'), str):
                out[f'{entry["name"]}/{name}'] = {'plugin': entry['name'], 'name': name, 'job': job, 'folder': entry['folder'],
                                                  'secrets': entry['secrets']}
    return out


# ---------- Vorgaben je Buchtyp (Q30, #816) ----------

MANIFEST = ROOT / 'ghostwriter-manifest.yml'


def default_rules(manifest=None):
    """(Grundpaket, {plugin: [Stichworte des Buchtyps]}) aus `plugins.defaults` im Manifest; fehlt der Eintrag, gibt es keine Vorgaben."""
    path = Path(manifest or MANIFEST)
    try:
        data = (yaml.safe_load(path.read_text(encoding='utf-8')) or {}).get('plugins', {}).get('defaults') or {}
    except (OSError, yaml.YAMLError, AttributeError):
        return [], {}
    base = [n for n in data.get('base') or [] if isinstance(n, str)]
    types = {n: [str(k).casefold() for k in keys] for n, keys in (data.get('book_types') or {}).items() if isinstance(keys, list)}
    return base, types


def suggest(book_type, manifest=None):
    """[{name, reason, book_type}] Plugins, die für ein neues Buch dieses Typs vorgeschlagen werden: das Grundpaket (reason „base“) und je Buchtyp
    zusätzliche (reason „book_type“; der Typ passt, wenn ein Stichwort im Typ steht). Nur Vorschläge; nichts wird eingeschaltet."""
    base, types = default_rules(manifest)
    kind = ' '.join(str(book_type or '').casefold().split())
    out = [{'name': n, 'reason': 'base', 'book_type': ''} for n in base]
    for name, keys in sorted(types.items()):
        if kind and any(k in kind for k in keys) and not any(o['name'] == name for o in out):
            out.append({'name': name, 'reason': 'book_type', 'book_type': str(book_type).strip()})
    return out


def has_own_data(book, name):
    """Hat das Buch eigene Daten des Plugins (plugins/<name>/ mit mindestens einer Datei)?"""
    folder = Path(book) / DATA_DIR / name
    return folder.is_dir() and any(p.is_file() for p in folder.rglob('*'))


def type_change_hints(book, config, new_type, manifest=None):
    """Vorschläge beim Wechsel des Buchtyps (nie automatisch, nie Daten löschen): {enable: [...], disable: [...]}.
    enable = für den neuen Typ vorgeschlagen, aber nicht eingeschaltet; disable = eingeschaltet, nur wegen des alten Typs vorgeschlagen,
    für den neuen nicht, und ohne eigene Daten im Buch (mit Daten bleibt das Plugin, es wird nicht zum Abschalten vorgeschlagen)."""
    on = set((config.get('plugins') or {}))
    old = {s['name'] for s in suggest((config.get('project') or {}).get('book_type'), manifest)}
    new = {s['name'] for s in suggest(new_type, manifest)}
    return {'enable': sorted(new - on),
            'disable': sorted(n for n in on & (old - new) if not has_own_data(book, n))}


def plugin_rows(book, config, manifest=None):
    """Zeilen für die Einstellungen-Ansicht: [{name, enabled, origin, reason, book_type, own_data}]. Herkunft „book“ (im Buchprofil eingetragen),
    „default“ (nur vorgeschlagen: Vorgabe für das Grundpaket bzw. den Buchtyp) oder „unset“ (aus; eingespielt oder Daten vorhanden)."""
    on = config.get('plugins') or {}
    sug = {s['name']: s for s in suggest((config.get('project') or {}).get('book_type'), manifest)}
    installed = {p.name for p in (Path(book) / INSTALL_DIR).glob('*') if p.is_dir()} if (Path(book) / INSTALL_DIR).is_dir() else set()
    data = {p.name for p in (Path(book) / DATA_DIR).glob('*') if p.is_dir()} if (Path(book) / DATA_DIR).is_dir() else set()
    out = []
    for name in sorted(set(on) | set(sug) | installed | data):
        s = sug.get(name)
        out.append({'name': name, 'enabled': name in on, 'origin': 'book' if name in on else ('default' if s else 'unset'),
                    'reason': s['reason'] if s else '', 'book_type': s['book_type'] if s else '', 'own_data': has_own_data(book, name)})
    return out


# ---------- Umzug von Kernfunktionen in Plugins (Q31, #812/#645 M1) ----------
#
# Weg A mit Rückfall im Kern: Die Daten bleiben an ihrem Platz (`data_roots`), der Kern-Code bleibt als Rückfall. Meldet ein
# eingeschaltetes, eingespieltes und gültiges Plugin eine Funktion an (`replaces`), hat es Vorrang („Plugin vor Kern“);
# fehlt es (offline, kein Tag, fehlerhaft), arbeitet der Kern wie bisher. Eingeschaltet wird nur in Büchern, die die Funktion
# schon nutzen (Dateien im Buch, nie der Text), und nur einmal je Plugin: wer es danach ausschaltet, behält es aus.

STATE_FILE = 'ghostwriter-plugins.yml'
FUNCTION_RE = re.compile(r'^[a-z][a-z0-9_-]*$')


def migration_rules(manifest=None):
    """{Funktion: {plugin, uses: [Dateimuster im Buch]}} aus `plugins.migrate` im Manifest; fehlt der Eintrag, wird nichts umgezogen."""
    path = Path(manifest or MANIFEST)
    try:
        data = (yaml.safe_load(path.read_text(encoding='utf-8')) or {}).get('plugins', {}).get('migrate') or {}
    except (OSError, yaml.YAMLError, AttributeError):
        return {}
    out = {}
    for function, rule in data.items():
        if isinstance(rule, dict) and isinstance(rule.get('plugin'), str) and NAME_RE.fullmatch(rule['plugin']) and isinstance(rule.get('uses'), list):
            out[str(function)] = {'plugin': rule['plugin'], 'uses': [u for u in rule['uses'] if isinstance(u, str) and u and not _forbidden_glob(u)]}
    return out


def _forbidden_glob(pattern):
    return pattern.startswith('/') or '..' in Path(pattern).parts or '\\' in pattern


def uses_function(book, function, manifest=None):
    """Nutzt das Buch die Kernfunktion schon? Nur an Dateien im Buch (mindestens eine Datei passt auf eines der Muster), nie am Text."""
    rule = migration_rules(manifest).get(function)
    if not rule:
        return False
    book = Path(book)
    return any(p.is_file() for pattern in rule['uses'] for p in book.glob(pattern))


def used_plugins(book, manifest=None):
    """{plugin: [Funktionen]}: Plugins, die zu den im Buch genutzten Kernfunktionen gehören (nach Namen sortiert)."""
    out = {}
    for function, rule in sorted(migration_rules(manifest).items()):
        if uses_function(book, function, manifest):
            out.setdefault(rule['plugin'], []).append(function)
    return dict(sorted(out.items()))


def _auto_enabled(book):
    path = Path(book, STATE_FILE)
    try:
        data = (yaml.safe_load(path.read_text(encoding='utf-8')) or {}) if path.is_file() else {}
    except (OSError, yaml.YAMLError):
        return []
    value = data.get('auto_enabled') if isinstance(data, dict) else None
    return [str(n) for n in value] if isinstance(value, list) else []


def _record_auto_enabled(book, names):
    path = Path(book, STATE_FILE)
    data = (yaml.safe_load(path.read_text(encoding='utf-8')) or {}) if path.is_file() else {}
    data.setdefault('format', 1)
    data.setdefault('plugins', {})
    data['auto_enabled'] = sorted(set(data.get('auto_enabled') or []) | set(names))
    path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding='utf-8')


def _add_plugin_entries(text, names):
    """`plugins.<name>: {}` in ghostwriter.yml ergänzen, ohne die Datei umzuformatieren."""
    lines = ''.join(f'  {n}: {{}}\n' for n in names)
    if not text.endswith('\n'):
        text += '\n'
    m = re.search(r'(?m)^plugins:[ \t]*(?:\{\})?[ \t]*(#.*)?$', text)
    if not m:
        return text + '\n# Plugins: aus den genutzten Funktionen des Buchs eingeschaltet (python scripts/plugins.py enable-used)\nplugins:\n' + lines
    end = text.find('\n', m.start()) + 1
    return text[:m.start()] + 'plugins:\n' + lines + text[end:] if '{}' in m.group(0) else text[:end] + lines + text[end:]


def enable_used(book, manifest=None, dry_run=False):
    """Schaltet Plugins ein, deren Funktion das Buch schon nutzt. Nur Einträge in ghostwriter.yml (und der Merker `auto_enabled`
    in ghostwriter-plugins.yml); Daten und Text bleiben unverändert. Einmal je Plugin: was ausgeschaltet wurde, bleibt aus.
    Gibt [{plugin, functions}] der neu eingeschalteten zurück."""
    book = Path(book)
    cfg_path = book / 'ghostwriter.yml'
    if not cfg_path.is_file() or (book / 'library.json').is_file():
        return []
    text = cfg_path.read_text(encoding='utf-8')
    config = yaml.safe_load(text) or {}
    on = config.get('plugins') if isinstance(config.get('plugins'), dict) else {}
    seen = set(_auto_enabled(book))
    todo = {n: f for n, f in used_plugins(book, manifest).items() if n not in on and n not in seen}
    if not todo:
        return []
    if not dry_run:
        cfg_path.write_text(_add_plugin_entries(text, sorted(todo)), encoding='utf-8')
        _record_auto_enabled(book, todo)
    return [{'plugin': n, 'functions': f} for n, f in sorted(todo.items())]


def provider(book, function, core=None):
    """Name des Plugins, das die Kernfunktion übernommen hat (eingeschaltet, eingespielt, gültig und `replaces` nennt sie), sonst
    None: dann arbeitet der Kern wie bisher (Rückfall)."""
    for entry in registry(book, core):
        if function in (entry['data'].get('replaces') or []):
            return entry['name']
    return None


# Kernfunktion → (Kernskill, Kernkürzel), die ein Plugin übernehmen kann (Q32, #645 M2). Colorieren bleibt im Kern (Art 5, Sicherheitskonzept).
HANDOVER = {'figuren': ('ghostwriter-figurenbild', 'FB'), 'anekdoten': ('ghostwriter-anekdoten', 'AN'), 'material': ('ghostwriter-material', 'ME')}


def handovers(book, core=None):
    """[{function, plugin, skill, short, covered}] je Kernfunktion, die ein gültiges Plugin übernommen hat. `covered` = das Plugin bietet einen
    Befehl mit dem Kernkürzel an (sonst ginge der Kurzbefehl verloren). Ohne Plugin leer: Kernskill und Kernbefehl gelten wie bisher."""
    out = []
    for entry in registry(book, core):
        shorts = {c.get('short') for c in entry['data'].get('commands') or [] if isinstance(c, dict)}
        for function in entry['data'].get('replaces') or []:
            if function in HANDOVER:
                skill, short = HANDOVER[function]
                out.append({'function': function, 'plugin': entry['name'], 'skill': skill, 'short': short, 'covered': short in shorts})
    return sorted(out, key=lambda h: (h['function'], h['plugin']))


def handover_hint(book, function, language='de', core=None):
    """Kernhinweis „Plugin aktiv“ (Q76, P10 V2): ein Satz, wenn ein gültiges Plugin die Kernfunktion `function` übernommen hat und das Kernkürzel
    anbietet; er verweist auf dessen Anleitung. Sonst '' (kein Plugin, Plugin aus, nicht eingespielt, ungültig, Kürzel nicht angeboten):
    dann gilt der Kern wie bisher und es erscheint nichts. Der Kernskill bleibt (D8-4 a); der Hinweis ersetzt keine Regel."""
    for h in handovers(book, core):
        if h['function'] == function and h['covered']:
            guide = f'{INSTALL_DIR.as_posix()}/{h["plugin"]}/ANLEITUNG.md'
            if language == 'en':
                return (f'Plugin "{h["plugin"]}" is active for {function} ({h["short"]}): follow its guide {guide} '
                        f'(skill {SKILL_PREFIX}{h["plugin"]}); without the plugin the core instructions apply.')
            return (f'Plugin „{h["plugin"]}“ ist für {function} ({h["short"]}) aktiv: dessen Anleitung {guide} '
                    f'(Skill {SKILL_PREFIX}{h["plugin"]}) befolgen; ohne das Plugin gilt die Kernanleitung.')
    return ''


def handover_problems(book, core=None):
    """Hinweise zur Übergabe: Das Plugin übernimmt eine Funktion, bietet aber den Kernbefehl nicht an, oder zwei Plugins übernehmen dieselbe."""
    notes, seen = [], {}
    for h in handovers(book, core):
        if not h['covered']:
            notes.append(f'Plugin „{h["plugin"]}“ übernimmt {h["function"]}, bietet aber das Kürzel {h["short"]} nicht an; der Kernbefehl bleibt gültig')
        if h['function'] in seen:
            notes.append(f'Funktion {h["function"]} übernehmen die Plugins „{seen[h["function"]]}“ und „{h["plugin"]}“; es gilt „{seen[h["function"]]}“')
        seen.setdefault(h['function'], h['plugin'])
    return notes


def data_roots(book, name, core=None):
    """Die Pfade im Buch, in denen die Daten des Plugins an ihrem Platz bleiben (`data_roots`); [] ohne gültiges Plugin."""
    for entry in registry(book, core):
        if entry['name'] == name:
            return list(entry['data'].get('data_roots') or [])
    return []


# ---------- Exporte und Ansichten (Q29, #815) ----------

EXPORT_MAX_FILES = 50
EXPORT_MAX_BYTES = 5_000_000
VIEW_MAX_ITEMS = 30
SAFE_NAME = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._-]*(/[A-Za-z0-9][A-Za-z0-9._-]*)*$')


def export_types(book):
    """{'<plugin>/<export>': {plugin, name, export, folder, secrets}} der Exporte eingeschalteter Plugins (Art exports)."""
    out = {}
    for entry in for_kind(book, 'exports'):
        exports = entry['data'].get('exports')
        for name, item in exports.items() if isinstance(exports, dict) else []:
            if isinstance(item, dict) and isinstance(item.get('script'), str):
                out[f'{entry["name"]}/{name}'] = {'plugin': entry['name'], 'name': name, 'export': item, 'folder': entry['folder'],
                                                  'secrets': entry['secrets']}
    return out


def run_export(book, ref, fields=None):
    """Export `<plugin>/<name>` ausführen (Art exports): Das Skript liefert JSON {note, files: [{path, content}]}; der Kern schreibt die Dateien
    nur nach `exports/<plugin>/` (relative Namen ohne `..`, nur Text, begrenzte Zahl und Größe), nie ins Manuskript, nie in andere Ordner.
    Gibt {'note': …, 'written': [Pfade relativ zum Buch]} zurück; Fehler als ValueError (dann wurde nichts geschrieben)."""
    book = Path(book)
    entry = export_types(book).get(str(ref))
    if not entry:
        raise ValueError(f'Export „{ref}“ gibt es nicht (Plugin aus, nicht eingespielt oder ohne diesen Export)')
    out, error = run_script(entry['folder'], entry['export']['script'],
                            {'export': entry['name'], 'plugin': entry['plugin'], 'fields': fields or {}, 'book': str(book.resolve())},
                            book, entry['plugin'], secrets=entry['secrets'])
    if error:
        raise ValueError(f'Plugin {entry["plugin"]}: {error}')
    try:
        result = json.loads(out or '{}')
        files = result['files']
        assert isinstance(result, dict) and isinstance(files, list)
    except (ValueError, KeyError, AssertionError, TypeError):
        raise ValueError(f'Plugin {entry["plugin"]}: Ausgabe ist kein JSON-Objekt {{note, files}}') from None
    if len(files) > EXPORT_MAX_FILES:
        raise ValueError(f'Plugin {entry["plugin"]}: zu viele Dateien ({len(files)}, erlaubt {EXPORT_MAX_FILES})')
    target = export_dir(book, entry['plugin'])
    planned, total = [], 0
    for item in files:
        rel, content = (item.get('path'), item.get('content')) if isinstance(item, dict) else (None, None)
        if not isinstance(rel, str) or not SAFE_NAME.match(rel) or '..' in rel.split('/') or not isinstance(content, str):
            raise ValueError(f'Plugin {entry["plugin"]}: ungültiger Dateiname oder Inhalt ({str(rel)[:40]!r}); es wurde nichts geschrieben')
        total += len(content.encode('utf-8'))
        planned.append((target / rel, content))
    if total > EXPORT_MAX_BYTES:
        raise ValueError(f'Plugin {entry["plugin"]}: Ausgabe zu groß ({total} Bytes, erlaubt {EXPORT_MAX_BYTES})')
    written = []
    for path, content in planned:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding='utf-8')
        written.append(str(path.relative_to(book)))
    return {'note': str(result.get('note') or ''), 'written': written}


def section_view(book, section_id, language='de'):
    """Plugin-Ansicht für einen Abschnitt (Art views): die erste Ansicht eingeschalteter Plugins, deren Datei (`data`, `{section}` = Abschnitts-ID)
    unter plugins/<plugin>/ vorhanden ist. Gibt {plugin, view, title, layout, items: [{title, text}]} zurück, sonst None – dann gilt die normale
    Ansicht. Ein Skript, das scheitert oder Ungültiges liefert, ergibt ebenfalls None (Rückfall, nie ein Abbruch der Ansicht)."""
    book = Path(book)
    for entry in for_kind(book, 'views'):
        views = entry['data'].get('views')
        for name, view in sorted(views.items()) if isinstance(views, dict) else []:
            if not isinstance(view, dict) or not isinstance(view.get('script'), str) or not isinstance(view.get('data'), str):
                continue
            rel = view['data'].replace('{section}', str(section_id))
            data_file = (book / 'plugins' / entry['name'] / rel).resolve()
            try:
                data_file.relative_to((book / 'plugins' / entry['name']).resolve())
            except ValueError:
                continue
            if not data_file.is_file():
                continue
            out, error = run_script(entry['folder'], view['script'],
                                    {'view': name, 'plugin': entry['name'], 'section': section_id, 'language': language,
                                     'data': str(data_file), 'book': str(book.resolve())}, book, entry['name'], secrets=entry['secrets'])
            try:
                if error:
                    raise ValueError(error)
                result = json.loads(out or '{}')
                items = result['items']
                if not isinstance(items, list) or not 0 < len(items) <= VIEW_MAX_ITEMS or not all(
                        isinstance(i, dict) and isinstance(i.get('title'), str) and isinstance(i.get('text'), str) for i in items):
                    raise ValueError('items')
            except (ValueError, KeyError, TypeError):
                continue
            title = result.get('title') if isinstance(result.get('title'), str) else _text(view.get('title'), language) or name
            layout = view.get('layout') if view.get('layout') in ('tabs', 'tiles') else 'tabs'
            return {'plugin': entry['name'], 'view': name, 'title': title, 'layout': layout,
                    'items': [{'title': i['title'], 'text': i['text']} for i in items]}
    return None


# ---------- Befehle und Vorlagen der Plugins (#812-a) ----------

def _text(value, language):
    return (value or {}).get(language) or (value or {}).get('de') or ''


def core_shorts():
    """Kürzel der Kernbefehle (CORE_SHORTS); ein Test hält die Liste gegen die Kürzel in START.md."""
    return sorted(CORE_SHORTS)


def commands(book, language='de', core=None):
    """[{plugin, plugin_title, description, command, short}] der Befehle aller eingeschalteten, gültigen Plugins mit
    Art instructions (für Wiedereinstieg und Befehlsübersicht); nach Plugin, dann in der Reihenfolge der plugin.yml."""
    out = []
    for entry in for_kind(book, 'instructions', core):
        data = entry['data']
        for command in data.get('commands') or []:
            out.append({'plugin': entry['name'], 'plugin_title': _text(data.get('title'), language),
                        'description': _text(data.get('description'), language),
                        'command': command.get(language) or command.get('de') or '', 'short': command.get('short') or ''})
    return out


def command_problems(book, core=None):
    """Hinweise zu doppelten Kürzeln und Befehlen: zwischen Plugins und gegenüber den Kernkürzeln. Der Kernbefehl bzw. das
    Plugin, das nach Name zuerst kommt, behält das Kürzel; kein Fehler, nur Hinweis (Plugins lockern keine Kernregeln)."""
    seen, notes = {}, []
    reserved = set(core_shorts())
    given = {h['short']: h['plugin'] for h in handovers(book, core) if h['covered']}   # übernommene Kernkürzel (Q32): kein Hinweis
    for item in commands(book, 'de', core):
        short = item['short']
        if short:
            if given.get(short) == item['plugin']:
                seen.setdefault(short, item['plugin'])
            elif short in reserved:
                notes.append(f'Kürzel {short} des Plugins „{item["plugin"]}“ ({item["command"]}) gehört einem Kernbefehl; es gilt der Kernbefehl')
            elif short in seen and seen[short] != item['plugin']:
                notes.append(f'Kürzel {short} nennen die Plugins „{seen[short]}“ und „{item["plugin"]}“; es gilt „{seen[short]}“')
            seen.setdefault(short, item['plugin'])
    return notes


def templates(book, scope=None, language='de', core=None):
    """[{id, plugin, name, for, title, description, files|file}] der Vorlagen eingeschalteter, gültiger Plugins mit Art
    templates; `scope` = 'book' oder 'section' filtert. Id = <plugin>/<name>."""
    if scope not in (None, 'book', 'section'):
        raise ValueError(f'Unbekannter Vorlagenbereich: {scope!r}')
    out = []
    for entry in for_kind(book, 'templates', core):
        data = entry['data']
        for name in sorted(data.get('templates') or {}):
            tpl = data['templates'][name]
            if scope and tpl.get('for') != scope:
                continue
            item = {'id': f'{entry["name"]}/{name}', 'plugin': entry['name'], 'name': name, 'for': tpl['for'],
                    'title': _text(tpl.get('title'), language), 'description': _text(tpl.get('description'), language)}
            item.update({key: tpl[key] for key in ('files', 'file') if key in tpl})
            out.append(item)
    return out


def _template(book, ref, scope, core=None):
    found = [t for t in templates(book, scope, core=core) if t['id'] == ref]
    if not found:
        raise ValueError(f'Vorlage „{ref}“ gibt es nicht (eingeschaltetes, eingespieltes Plugin mit Art templates und Bereich {scope})')
    entry = [e for e in registry(book, core) if e['name'] == found[0]['plugin']][0]
    return found[0], entry['folder']


def section_template(book, ref, core=None):
    """Text der Abschnittsvorlage <plugin>/<name> (Aufbau wie templates/section.md); für `sections.py add --template`."""
    item, folder = _template(book, ref, 'section', core)
    path = folder / TEMPLATE_DIR / item['file']
    if not _inside(folder, path) or not path.is_file():
        raise ValueError(f'Vorlagendatei „{item["file"]}“ von {ref} liegt nicht im Plugin-Ordner oder fehlt')
    text = path.read_text(encoding='utf-8')
    if any(token not in text for token in SECTION_TOKENS):
        raise ValueError(f'Abschnittsvorlage {ref} braucht {" und ".join(SECTION_TOKENS)}')
    return text


def apply_template(book, ref, dry_run=False, core=None):
    """Buchvorlage <plugin>/<name> anwenden: die Dateien nach plugins/<plugin>/ im Buch kopieren, nie überschreibend und nie
    außerhalb dieses Ordners (also nie ins Manuskript, in Freigaben oder ins Buchprofil). Gibt {'written', 'skipped'} (Pfade
    relativ zum Buch) zurück; `dry_run` zeigt nur, was geschehen würde. Es wird kein Plugin-Code ausgeführt."""
    book = Path(book)
    item, folder = _template(book, ref, 'book', core)
    target = book / DATA_DIR / item['plugin']
    written, skipped = [], []
    for rel in item['files']:
        src, dst = folder / TEMPLATE_DIR / rel, target / rel
        if not src.is_file() or not _inside(folder, src):
            raise ValueError(f'Vorlagendatei „{rel}“ von {ref} liegt nicht im Plugin-Ordner oder fehlt')
        if '..' in Path(rel).parts or any(p.is_symlink() for p in (dst, *dst.parents) if p != book and book in p.parents):
            raise ValueError(f'Ziel von „{rel}“ ist ungültig oder verlinkt')
        (skipped if dst.exists() else written).append(str(dst.relative_to(book)))
        if not dry_run and not dst.exists():
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(src.read_bytes())
    return {'written': written, 'skipped': skipped}


# ---------- Plugin-Daten auf drei Ebenen (#812-b) ----------
#
# Buch: plugins/<name>/ im Buch · Serie: series/<ser-id>/plugins/<name>/ (Standard-Branch) · Bibliothek: plugins/<name>/ auf dem
# Standard-Branch. Rangfolge Buch vor Serie vor Bibliothek, **dateiweise**: liegt dieselbe Datei auf mehreren Ebenen, gilt die
# höhere. Die Serie gilt automatisch für die Bücher der Serie, die Bibliothek nur mit `plugins.<name>.use_library: true`.
# Das Plugin meldet die Ebenen in `data_levels` an. Gelesen wird nur; Verweise (Symlinks, Submodule) und Pfade nach draußen
# werden nie gelesen. Auf Serie und Bibliothek liegt nie Manuskript: Pfade unter chapters/ und matter/ und Freigaben werden ignoriert.

NAME_RE = re.compile(r'^[a-z][a-z0-9-]*$')                   # Plugin-Name wie im Schema
SERIES_ID_RE = re.compile(r'^ser-[a-z0-9][a-z0-9-]*$')       # Serien-ID wie in schemas/series.schema.json
LEVELS = ('book', 'series', 'library')
SHARED_FORBIDDEN = ('chapters', 'matter', 'editions', 'approvals.yml', 'ghostwriter.yml')


def _clean(rel):
    """Relativer Pfad innerhalb der Plugin-Daten (kein .., nicht absolut, kein Rückwärtsstrich); sonst ValueError."""
    rel = str(rel)
    if not rel or rel.startswith('/') or '\\' in rel or '\0' in rel or '..' in Path(rel).parts:
        raise ValueError(f'Ungültiger Datenpfad: {rel!r}')
    return rel


def _forbidden(rel):
    return Path(rel).parts[0] in SHARED_FORBIDDEN


def _plain(root, path):
    """Gewöhnliche Datei unterhalb von root: kein Symlink und kein Weg über einen Verweis nach draußen."""
    try:
        return path.is_file() and not path.is_symlink() and path.resolve().relative_to(Path(root).resolve()) is not None
    except ValueError:
        return False


def _book_layer(book, name):
    root = Path(book) / DATA_DIR / name
    return {'level': 'book', 'where': f'{DATA_DIR}/{name}/',
            'files': lambda: sorted(str(p.relative_to(root)) for p in root.rglob('*') if _plain(root, p)) if root.is_dir() else [],
            'read': lambda rel: (root / rel).read_text(encoding='utf-8') if _plain(root, root / rel) else None}


def _source_layer(level, src, prefix, where):
    return {'level': level, 'where': where,
            'files': lambda: [p[len(prefix):] for p in src.files() if p.startswith(prefix)],
            'read': lambda rel: src.read(prefix + rel)}


def _library_source(book):
    """Lesezugriff auf plugins/ des Standard-Branchs der Bibliothek; None, wenn das Buch selbst auf dem Standard-Branch liegt
    (Einzelbuch oder Standard-Branch: keine höhere Ebene) oder dieser sich nicht lesen lässt. GHOSTWRITER_PLUGINS_DIR = Ordner
    plugins/ der Bibliothek (Actions, die nur den Buch-Branch auschecken)."""
    import library
    import series
    env = os.environ.get('GHOSTWRITER_PLUGINS_DIR')
    if env and Path(env).is_dir():
        return series.Source(book, root=Path(env), dirname=DATA_DIR.name)
    if series._git(book, 'rev-parse', '--git-dir') is None:
        return None
    default, current = library.default_branch(book), series.branch_of(book)
    if default and current == default:
        return None
    for ref in ((f'origin/{default}', default) if default else ('origin/HEAD', 'origin/main', 'main')):
        if ref.removeprefix('origin/') == current:
            continue
        if series._git(book, 'rev-parse', '-q', '--verify', f'{ref}^{{commit}}'):
            return series.Source(book, ref=ref, dirname=DATA_DIR.name)
    return None


def data_layers(book, name, core=None):
    """Die Ebenen der Daten von Plugin `name` für dieses Buch in Rangfolge (Buch, Serie, Bibliothek): [{level, where, files(), read(rel)}].
    Leer, wenn das Plugin nicht eingeschaltet, eingespielt und gültig ist oder die Art data nicht anmeldet."""
    entry = next((e for e in registry(book, core) if e['name'] == name), None)
    if entry is None or 'data' not in entry['kinds']:
        return []
    levels, layers = entry['levels'] or ['book'], []
    if 'book' in levels:
        layers.append(_book_layer(book, name))
    if 'series' in levels:
        import series
        src = series.source(book)
        found = series.of(series.load_all(book, src), series.branch_of(book))[0] if src is not None else None
        if found and SERIES_ID_RE.fullmatch(str(found.get('id', ''))):
            layers.append(_source_layer('series', src, f'series/{found["id"]}/plugins/{name}/', f'series/{found["id"]}/plugins/{name}/'))
    if 'library' in levels and (enabled(book).get(name) or {}).get('use_library') is True:
        src = _library_source(book)
        if src is not None:
            layers.append(_source_layer('library', src, f'plugins/{name}/', f'plugins/{name}/ (Standard-Branch)'))
    return layers


def data_files(book, name, core=None):
    """({relativer Pfad: Ebene}, [(Ebene, Pfad)]) – die wirksame Datei je Pfad (höchste Ebene) und die auf Serie/Bibliothek
    ignorierten unzulässigen Pfade (Manuskript, Freigaben)."""
    out, ignored = {}, []
    for layer in data_layers(book, name, core):
        for rel in layer['files']():
            try:
                _clean(rel)
            except ValueError:
                ignored.append((layer['level'], rel))
                continue
            if layer['level'] != 'book' and _forbidden(rel):
                ignored.append((layer['level'], rel))
                continue
            out.setdefault(rel, layer['level'])
    return out, ignored


def read_data(book, name, rel, core=None):
    """(Text, Ebene) der wirksamen Datei `rel` aus den Plugin-Daten oder None; ValueError bei ungültigem Pfad."""
    rel = _clean(rel)
    for layer in data_layers(book, name, core):
        if layer['level'] != 'book' and _forbidden(rel):
            continue
        text = layer['read'](rel)
        if text is not None:
            return text, layer['level']
    return None


def layer_problems(book, core=None):
    """Hinweise zu Plugin-Daten auf Serie und Bibliothek: unzulässige Pfade (Manuskript, Freigaben; werden ignoriert). Kein Fehler."""
    notes = []
    for name in sorted(enabled(book)):
        entry = next((e for e in registry(book, core) if e['name'] == name), None)
        if entry is None or 'data' not in entry['kinds']:
            continue
        if {'series', 'library'} & set(entry['levels']):
            notes += [f'Plugin „{name}“: {level}-Ebene enthält „{rel}“ (Manuskript und Freigaben gehören nie auf eine geteilte Ebene; wird ignoriert)'
                      for level, rel in data_files(book, name, core)[1]]
    return notes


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
    warnings += command_problems(book)
    warnings += handover_problems(book)
    warnings += layer_problems(book)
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
    p = sub.add_parser('suggest', help='Vorgeschlagene Plugins für einen Buchtyp (Buch anlegen, Buchtyp-Wechsel); schaltet nichts ein')
    p.add_argument('--book-type', default='')
    p.add_argument('--book', help='bei Buchtyp-Wechsel: Buch prüfen (Vorschläge zum Ein- und Ausschalten)')
    p.add_argument('--json', action='store_true')
    p = sub.add_parser('handover', help='Kernfunktionen, die ein Plugin übernommen hat (sonst gilt der Kern)')
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--json', action='store_true')
    p = sub.add_parser('hint', help='Kernhinweis „Plugin aktiv“ für eine Kernfunktion (figuren|anekdoten|material); leer ohne Plugin')
    p.add_argument('function', choices=sorted(HANDOVER))
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--language', choices=('de', 'en'), default='de')
    p = sub.add_parser('enable-used', help='Plugins einschalten, deren Kernfunktion das Buch schon nutzt (einmal je Plugin; ändert nur ghostwriter.yml)')
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--dry-run', action='store_true')
    p = sub.add_parser('export', help='Export <plugin>/<name> ausführen: Ausgabe nach exports/<plugin>/ (Art exports)')
    p.add_argument('ref')
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--fields', help='Eingaben des Exports als JSON-Objekt')
    p = sub.add_parser('wrappers')
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--check', action='store_true')
    p = sub.add_parser('list')
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--json', action='store_true')
    p = sub.add_parser('library', help='Eingeschaltete bibliotheksweite Plugins einer Bibliothek (assistant.yml auf dem Standard-Branch, #1579)')
    p.add_argument('library', nargs='?', default='.')
    p.add_argument('--core-version', help='Kernversion für die Prüfung (Vorgabe: ghostwriter-manifest.yml des Ordners)')
    p.add_argument('--json', action='store_true')
    p = sub.add_parser('library-run', help='Ziele eines bibliotheksweiten Plugins ausführen (Probelauf; --apply veröffentlicht, Q586)')
    p.add_argument('plugin')
    p.add_argument('library', nargs='?', default='.')
    p.add_argument('--target', help='nur dieses Ziel; ohne Angabe alle eingeschalteten Ziele')
    p.add_argument('--apply', action='store_true', help='wirklich veröffentlichen (ohne: Probelauf)')
    p.add_argument('--core-version', help='Kernversion für die Prüfung (Vorgabe: ghostwriter-manifest.yml des Ordners)')
    p.add_argument('--json', action='store_true')
    p = sub.add_parser('commands', help='Befehle und Kürzel der eingeschalteten Plugins')
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--language', choices=('de', 'en'), default='de')
    p.add_argument('--json', action='store_true')
    p = sub.add_parser('templates', help='Vorlagen der eingeschalteten Plugins')
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--for', dest='scope', choices=('book', 'section'))
    p.add_argument('--language', choices=('de', 'en'), default='de')
    p.add_argument('--json', action='store_true')
    p = sub.add_parser('apply-template', help='Buchvorlage <plugin>/<name> nach plugins/<plugin>/ kopieren (nie überschreibend)')
    p.add_argument('ref')
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--dry-run', action='store_true')
    p = sub.add_parser('data', help='Plugin-Daten auf den Ebenen Buch, Serie, Bibliothek')
    p.add_argument('name')
    p.add_argument('book', nargs='?', default='.')
    p.add_argument('--json', action='store_true')
    args = ap.parse_args(argv)

    if args.cmd == 'library':
        states = library_status(args.library, args.core_version)
        targets = library_targets(args.library, args.core_version)
        errors = [e for st in states for e in st['errors']]
        if args.json:
            print(json.dumps({'plugins': states, 'targets': targets, 'errors': errors}, ensure_ascii=False, indent=2))
            return 1 if errors else 0
        if not states:
            print('Keine bibliotheksweiten Plugins eingetragen (assistant.yml → plugins).')
            return 0
        for st in states:
            text = {'ok': 'eingeschaltet', 'aus': 'aus', 'fehlt': 'nicht eingespielt'}.get(st['state'], 'fehlerhaft')
            print(f'{st["name"]}{" " + st["version"] if st["version"] else ""}: {text}')
            for target in [t for t in targets if t['plugin'] == st['name']]:
                print(f'  Ziel {target["name"]}: {TARGET_STATES_TEXT.get(target["state"], target["state"])}'
                      + (f' · {target["title"]}' if isinstance(target['title'], str) else '')
                      + (f' · Secret {", ".join(target["secrets"])}' if target['secrets'] else '')
                      + (f' · {target["message"]}' if target['message'] else ''))
        for e in errors:
            print(f'  {e}', file=sys.stderr)
        return 1 if errors else 0
    if args.cmd == 'library-run':
        try:
            result = library_run(args.library, args.plugin, args.target, args.apply, args.core_version)
        except ValueError as error:
            print(f'✗ {error}', file=sys.stderr)
            return 1
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return 1 if any(t['state'] == 'fehler' for t in result['targets']) else 0
        if not result['targets']:
            print('Kein Ziel eingeschaltet; in den Bibliothek-Einstellungen ein Ziel eintragen (plugins.publish.config.targets).')
            return 0
        for row in result['targets']:
            print(f'{args.plugin} · Ziel {row["target"]}: {TARGET_STATES_TEXT.get(row["state"], row["state"])}'
                  + (' (Probelauf)' if row['dry_run'] else '') + f' · {row["message"]}')
            for step in row.get('steps') or []:
                print(f'  {TARGET_STATES_TEXT.get(step.get("state"), step.get("state"))}: {step.get("name")}: {step.get("message")}')
        print('Stand: plugins/' + args.plugin + '/status.yml')
        return 1 if any(row['state'] == 'fehler' for row in result['targets']) else 0
    if args.cmd == 'handover':
        items = handovers(args.book)
        if args.json:
            print(json.dumps({'handovers': items, 'notes': handover_problems(args.book)}, ensure_ascii=False, indent=2))
            return 0
        for h in items:
            print(f'{h["function"]}: Plugin {h["plugin"]} (Kernskill {h["skill"]}, Kürzel {h["short"]}{"" if h["covered"] else ", nicht angeboten"})')
        if not items:
            print('Keine Kernfunktion übernommen; es gilt der Kern.')
        return 0
    if args.cmd == 'hint':
        text = handover_hint(args.book, args.function, args.language)
        if text:
            print(text)
        return 0
    if args.cmd == 'enable-used':
        done = enable_used(args.book, dry_run=args.dry_run)
        for item in done:
            print(('würde eingeschaltet: ' if args.dry_run else 'eingeschaltet: ') + f'{item["plugin"]} (genutzt: {", ".join(item["functions"])})')
        if not done:
            print('Nichts einzuschalten.')
        return 0
    if args.cmd == 'data':
        layers = data_layers(args.book, args.name)
        files, ignored = data_files(args.book, args.name)
        if args.json:
            print(json.dumps({'layers': [{'level': l['level'], 'where': l['where']} for l in layers], 'files': files,
                              'ignored': [{'level': a, 'path': b} for a, b in ignored]}, ensure_ascii=False, indent=2))
            return 0
        if not layers:
            print(f'Plugin „{args.name}“ ist nicht eingeschaltet, nicht eingespielt oder meldet keine Daten an.')
            return 0
        for layer in layers:
            print(f'{layer["level"]}: {layer["where"]}')
        for rel, level in sorted(files.items()):
            print(f'  {rel}  ({level})')
        for level, rel in ignored:
            print(f'  ignoriert: {rel}  ({level})', file=sys.stderr)
        return 0
    if args.cmd == 'commands':
        items = commands(args.book, args.language)
        if args.json:
            print(json.dumps({'commands': items, 'notes': command_problems(args.book)}, ensure_ascii=False, indent=2))
            return 0
        for item in items:
            print(f'{item["command"]}' + (f' ({item["short"]})' if item['short'] else '') + f' · Plugin {item["plugin"]}' + (f': {item["description"]}' if item['description'] else ''))
        for note in command_problems(args.book):
            print(f'Hinweis: {note}', file=sys.stderr)
        return 0
    if args.cmd == 'templates':
        items = templates(args.book, args.scope, args.language)
        if args.json:
            print(json.dumps({'templates': items}, ensure_ascii=False, indent=2))
            return 0
        for item in items:
            print(f'{item["id"]} ({"Buch" if item["for"] == "book" else "Abschnitt"}) · {item["title"]}' + (f': {item["description"]}' if item['description'] else ''))
        return 0
    if args.cmd == 'apply-template':
        try:
            done = apply_template(args.book, args.ref, dry_run=args.dry_run)
        except ValueError as error:
            print(f'✗ {error}', file=sys.stderr)
            return 1
        for path in done['written']:
            print(('würde angelegt: ' if args.dry_run else 'angelegt: ') + path)
        for path in done['skipped']:
            print('vorhanden, nicht überschrieben: ' + path)
        return 0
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
    if args.cmd == 'suggest':
        items = suggest(args.book_type)
        result = {'suggested': items}
        if args.book:
            cfg = Path(args.book) / 'ghostwriter.yml'
            config = (yaml.safe_load(cfg.read_text(encoding='utf-8')) or {}) if cfg.is_file() else {}
            result['change'] = type_change_hints(args.book, config, args.book_type)
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return 0
        for item in items:
            print(f'{item["name"]} · ' + ('Grundpaket' if item['reason'] == 'base' else f'Vorgabe für Buchtyp {item["book_type"]}'))
        for key, label in (('enable', 'einschalten vorgeschlagen'), ('disable', 'abschalten möglich (ohne eigene Daten)')):
            for name in (result.get('change') or {}).get(key, []):
                print(f'{name} · {label}')
        return 0
    if args.cmd == 'export':
        try:
            done = run_export(args.book, args.ref, json.loads(args.fields) if args.fields else None)
        except ValueError as error:
            print(f'✗ {error}', file=sys.stderr)
            return 1
        for path in done['written']:
            print(f'✓ {path}')
        if done['note']:
            print(done['note'])
        return 0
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
