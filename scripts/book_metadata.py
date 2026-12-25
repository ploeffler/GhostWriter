#!/usr/bin/env python3
"""Buchmetadaten getrennt erfassen (#1016): Personen und Rollen, Textfassung, Sprachbearbeitung, Umfang und Rechte.

`project.author` in `ghostwriter.yml` bleibt die Anzeige des Buchs. Was dahinter steht, steht hier in
`buchmetadaten.yml` (Schema schemas/buchmetadaten.schema.json), getrennt nach Person und Rolle:

- Originalautor, Übersetzer, Bearbeiter getrennt; vollständiger Name bleibt erhalten, `display` ist nur die kurze
  Anzeige. „Nach“ ist keine Person, sondern die Beziehung einer Bearbeitung zum Original: es gehört nie in den Namen.
- Textgrundlage: Fassung (Originaltext, Bearbeitung, Übersetzung), tatsächlich ausgeführte sprachliche Eingriffe,
  Umfang und die Rechte der **konkreten** Textgrundlage mit Geltungsraum und Nachweis je Textteil.
- Rechte gelten für die belegte Grundlage, nicht pauschal für das ganze Buch: moderne Übersetzungen, eigene
  Bearbeitungen, Erläuterungen und Illustrationen können anders stehen. Der Status ersetzt keinen Quellenbeleg und
  löst keine Freigabe aus. Fehlt eine Angabe, bleibt sie unbekannt bzw. ungeprüft.

Aufruf:
  python scripts/book_metadata.py <buch> show [--json] [--language en]
  python scripts/book_metadata.py <buch> person add --role ROLE --name "Wilhelm Hauff" [--display "W. Hauff"] [--note "…"]
  python scripts/book_metadata.py <buch> person remove --role ROLE --name "Wilhelm Hauff"
  python scripts/book_metadata.py <buch> text set [--version FASSUNG] [--editing EINGRIFF …] [--extent UMFANG]
  python scripts/book_metadata.py <buch> rights set [--status STATUS] [--scope GEBIET …] [--note "…"]
  python scripts/book_metadata.py <buch> evidence add --basis "…" [--source "…"] [--scope "…"]
                                           [--rights-check "…"] [--section sec-… …]
  python scripts/book_metadata.py <buch> evidence remove <Nummer aus show>
  python scripts/book_metadata.py <buch> authors [--full] [--byline] [--json]

`authors` bildet die Autorenliste aus den Originalautoren (`--full` = vollständige Namen, `--byline` = Anzeigezeile
mit „von“; bei einem alten „Nach …“-Vermerk ohne Personenangabe entfällt das „von“). Die Angaben stehen den
Vorlagen der Website über `build_site` zur Verfügung. Der Commit bleibt beim Assistenten (START.md).
"""
import argparse
import json
import sys
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))

FILE = 'buchmetadaten.yml'
SCHEMA = ROOT / 'schemas' / 'buchmetadaten.schema.json'
HEADER = ('# Buchmetadaten (#1016): Personen und Rollen, Textgrundlage und ihre Rechte.\n'
          '# Gepflegt mit scripts/book_metadata.py; die Anzeige des Buchs steht in project.author (ghostwriter.yml).\n')

ROLES = {'original_author': ('Originalautor', 'original author'), 'translator': ('Übersetzer', 'translator'),
         'editor': ('Bearbeiter', 'editor'), 'adapter': ('Bearbeiter der Fassung', 'adapter'),
         'illustrator': ('Illustrator', 'illustrator'), 'other': ('weitere Rolle', 'other role')}
VERSIONS = {'original': ('Originaltext', 'original text'), 'adaptation': ('Bearbeitung', 'adaptation'),
            'translation': ('Übersetzung', 'translation'),
            'adaptation_of_translation': ('Bearbeitung einer Übersetzung', 'adaptation of a translation')}
EDITING = {'unchanged': ('unverändert', 'unchanged'),
           'spelling_modernised': ('Rechtschreibung modernisiert', 'spelling modernised'),
           'simplified': ('sprachlich vereinfacht', 'simplified'),
           'other': ('weitere sprachliche Eingriffe', 'other language editing')}
EXTENT = {'complete': ('vollständig', 'complete'), 'abridged': ('gekürzt', 'abridged'), 'excerpt': ('Auszug', 'excerpt')}
RIGHTS = {'unchecked': ('ungeprüft', 'unchecked'), 'public_domain': ('gemeinfrei', 'public domain'),
          'licensed': ('lizenziert', 'licensed')}

TEXT = {
    'de': {'title': 'Buchmetadaten', 'people': 'Personen und Rollen', 'role': 'Rolle', 'name': 'Name',
           'display': 'Anzeige', 'note': 'Notiz', 'basis_head': 'Textgrundlage', 'version': 'Fassung',
           'editing': 'Sprachbearbeitung', 'extent': 'Umfang', 'rights': 'Rechte der Textgrundlage',
           'evidence': 'Nachweis', 'source': 'Quelle', 'scope': 'Geltungsraum', 'rights_check': 'Rechteprüfung',
           'sections': 'Teile', 'whole_book': 'ganzes Buch', 'none': 'noch keine Angaben',
           'no_people': 'Noch keine Person eingetragen: Originalautor, Übersetzer und Bearbeiter gehören hierher.',
           'no_basis': 'Noch keine Textgrundlage eingetragen (Fassung, Sprachbearbeitung, Umfang, Rechte).',
           'legacy': 'project.author „{p_a}“ ist ein Bearbeitungsvermerk, kein Name: Der Originalautor gehört unter '
                     'Personen und Rollen; der Vermerk bleibt als Anzeige stehen.',
           'legacy_hint': 'Im Autorenfeld steht ein „Nach …“-Vermerk ohne Personenangabe: Er bleibt als Anzeige stehen '
                          'und gilt nicht als gesicherte Bearbeitungs- oder Rechteangabe.',
           'unknown_rights': 'Rechte der Textgrundlage: ungeprüft (keine Angabe)', 'by': 'von',
           'after_works': 'Nach Werken von', 'and': ' und ',
           'not_a_name': 'Ein Personenname enthält „Nach“ als Vermerk; „Nach“ gehört in die Textfassung, nicht in den Namen.'},
    'en': {'title': 'Book metadata', 'people': 'People and roles', 'role': 'Role', 'name': 'Name',
           'display': 'Display', 'note': 'Note', 'basis_head': 'Text basis', 'version': 'Version',
           'editing': 'Language editing', 'extent': 'Extent', 'rights': 'Rights of the text basis',
           'evidence': 'Evidence', 'source': 'Source', 'scope': 'Territory', 'rights_check': 'Rights check',
           'sections': 'Parts', 'whole_book': 'whole book', 'none': 'no entries yet',
           'no_people': 'No person yet: original author, translator and editor belong here.',
           'no_basis': 'No text basis yet (version, language editing, extent, rights).',
           'legacy': 'project.author “{p_a}” is an adaptation note, not a name: the original author belongs under '
                     'people and roles; the note stays as the display.',
           'legacy_hint': 'The author field holds a “Nach …” note without a person: it stays as the display and is not '
                          'a checked adaptation or rights statement.',
           'unknown_rights': 'Rights of the text basis: unchecked (no entry)', 'by': 'by',
           'after_works': 'After works by', 'and': ' and ',
           'not_a_name': 'A person name carries “Nach” as a note; “Nach” belongs in the text version, not in the name.'},
}


def path(base):
    return Path(base) / FILE


def read(base):
    """Buchmetadaten als dict; fehlt die Datei, leer."""
    p = path(base)
    if not p.is_file():
        return {}
    data = yaml.safe_load(p.read_text(encoding='utf-8')) or {}
    return data if isinstance(data, dict) else {}


def write(base, data):
    """Buchmetadaten schreiben; ohne Angaben wird die Datei entfernt."""
    p = path(base)
    if not data.get('contributors') and not data.get('text_basis'):
        if p.is_file():
            p.unlink()
        return None
    p.write_text(HEADER + yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=10**6), encoding='utf-8')
    return p


def schema_problems(data):
    """Schemabefunde eines dict; Personenname mit „Nach“ ist ein Fehler der Trennung."""
    schema = json.loads(SCHEMA.read_text(encoding='utf-8'))
    errors = [f'{"/".join(map(str, e.absolute_path)) or "(Wurzel)"}: {e.message}'
              for e in sorted(Draft202012Validator(schema).iter_errors(data), key=lambda e: list(e.absolute_path))]
    for c in (data.get('contributors') if isinstance(data, dict) else None) or []:
        name = str((c or {}).get('name') or '')
        if name.strip().lower().startswith('nach '):
            errors.append(f'contributors: „{name}“: {TEXT["de"]["not_a_name"]}')
    return errors


def problems(base):
    """Fehler in buchmetadaten.yml: Schema und Trennung von Name und Vermerk."""
    p = path(base)
    if not p.is_file():
        return []
    data = yaml.safe_load(p.read_text(encoding='utf-8'))
    if data is None:
        return ['Datei ist leer; ohne Angaben bitte löschen']
    return schema_problems(data)


def contributors(meta, role=None):
    items = (meta or {}).get('contributors') or []
    return [c for c in items if isinstance(c, dict) and (role is None or c.get('role') == role)]


def authors(meta, display=True):
    """Namen der Originalautoren; `display` nimmt die kurze Anzeige, sonst den vollständigen Namen."""
    return [str(c.get('display') or c.get('name')) if display else str(c.get('name'))
            for c in contributors(meta, 'original_author') if c.get('name')]


def author_line(meta, legacy=''):
    """Autorenliste für die Anzeige: Personenangaben zuerst, sonst der bisherige Wert aus project.author."""
    return ', '.join(authors(meta)) or (legacy or '').strip()


def by_text(author, by_word):
    """Anzeigezeile eines Buchs: „von W. Hauff“, aber kein „von Nach W. Hauff“ bei einem alten Vermerk."""
    author = (author or '').strip()
    if not author:
        return ''
    return author if author.lower().startswith('nach ') else f'{by_word} {author}'


def series_by_text(names, by_word, after_works, conjunction=' und '):
    """Anzeigezeile einer Reihe: „von W. Hauff, A. von Chamisso“, bei „Nach …“-Vermerken „Nach Werken von …“."""
    names = [n.strip() for n in names or [] if (n or '').strip()]
    if not names:
        return ''
    marked = [n for n in names if n.lower().startswith('nach ')]
    if not marked:
        return f'{by_word} {", ".join(names)}'
    plain = [n[5:].strip() if n.lower().startswith('nach ') else n for n in names]
    if len(plain) == 1:
        return plain[0]
    return f'{after_works} {", ".join(plain[:-1])}{conjunction}{plain[-1]}'


def text_basis_line(meta, language='de'):
    """Anzeigezeile zur Textgrundlage (Website, Buchseite); leer, wenn nichts eingetragen ist."""
    t = TEXT['en' if language == 'en' else 'de']
    basis = ((meta or {}).get('text_basis') or {})
    if not basis:
        return ''
    i = 1 if language == 'en' else 0
    parts = []
    if basis.get('version') in VERSIONS:
        parts.append(VERSIONS[basis['version']][i])
    editing = [EDITING[e][i] for e in basis.get('language_editing') or [] if e in EDITING]
    if editing:
        parts.append(', '.join(editing))
    if basis.get('extent') in EXTENT:
        parts.append(EXTENT[basis['extent']][i])
    rights = basis.get('rights') or {}
    status = rights.get('status') if rights.get('status') in RIGHTS else 'unchecked'
    scope = ', '.join(str(s) for s in rights.get('scope') or [])
    line = f'{t["rights"]}: {RIGHTS[status][i]}' + (f' ({scope})' if scope else '')
    parts.append(line)
    first = next((e for e in basis.get('evidence') or [] if (e or {}).get('basis')), None)
    if first:
        parts.append(f'{t["evidence"]}: {first["basis"]}')
    return ' · '.join(parts)


def legacy_note(project):
    """Hinweis zum alten Autorenfeld, wenn dort ein „Nach …“-Vermerk steht (#1016); sonst leer."""
    author = str((project or {}).get('author') or '').strip()
    return author if author.lower().startswith('nach ') else ''


def show(base, config=None, language='de'):
    """Textfassung der Buchmetadaten: Personen und Rollen, Textgrundlage, Nachweise, Hinweise."""
    t = TEXT['en' if language == 'en' else 'de']
    meta = read(base)
    project = ((config or {}).get('project') or {})
    title = project.get('title') or project.get('working_title') or ''
    lines = [f'### 📖 {t["title"]}' + (f': {title}' if title else ''), '', f'**{t["people"]}**']
    people = contributors(meta)
    if people:
        lines += [f'| {t["role"]} | {t["name"]} | {t["display"]} | {t["note"]} |', '|---|---|---|---|']
        i = 1 if language == 'en' else 0
        lines += [f'| {ROLES[c.get("role")][i] if c.get("role") in ROLES else c.get("role")} | {c.get("name")} | '
                  f'{c.get("display") or "–"} | {c.get("note") or "–"} |' for c in people]
    else:
        lines.append(t['no_people'])
    basis = meta.get('text_basis') or {}
    lines += ['', f'**{t["basis_head"]}**']
    i = 1 if language == 'en' else 0
    rows = []
    if basis.get('version') in VERSIONS:
        rows.append(f'- {t["version"]}: {VERSIONS[basis["version"]][i]}')
    editing = [EDITING[e][i] for e in basis.get('language_editing') or [] if e in EDITING]
    if editing:
        rows.append(f'- {t["editing"]}: {", ".join(editing)}')
    if basis.get('extent') in EXTENT:
        rows.append(f'- {t["extent"]}: {EXTENT[basis["extent"]][i]}')
    rights = basis.get('rights') or {}
    if rights.get('status') in RIGHTS:
        scope = ', '.join(str(s) for s in rights.get('scope') or [])
        rows.append(f'- {t["rights"]}: {RIGHTS[rights["status"]][i]}' + (f' ({scope})' if scope else ''))
        if rights.get('note'):
            rows.append(f'  - {t["note"]}: {rights["note"]}')
    else:
        rows.append(f'- {t["unknown_rights"]}')
    lines += rows or [t['no_basis']]
    evidence = basis.get('evidence') or []
    for n, e in enumerate(evidence, 1):
        parts = [f'{t["evidence"]} {n}: {e.get("basis")}']
        for key, label in (('source', 'source'), ('scope', 'scope'), ('rights_check', 'rights_check')):
            if e.get(key):
                parts.append(f'{t[label]}: {e[key]}')
        sections = ', '.join(str(s) for s in e.get('sections') or []) or t['whole_book']
        parts.append(f'{t["sections"]}: {sections}')
        lines.append('- ' + ' · '.join(parts))
    note = legacy_note(project)
    if note:
        lines += ['', 'ⓘ ' + (t['legacy'].format(p_a=note) if not people else t['legacy_hint'])]
    for error in problems(base):
        lines += ['', f'✗ {error}']
    return '\n'.join(lines) + '\n'


def _save(base, data):
    errors = schema_problems(data)
    if errors:
        raise SystemExit('; '.join(errors))
    return write(base, data)


def add_person(base, role, name, display='', note=''):
    if role not in ROLES:
        raise SystemExit('Rolle: ' + ', '.join(ROLES))
    name = (name or '').strip()
    if not name:
        raise SystemExit('Name fehlt')
    if name.lower().startswith('nach '):
        raise SystemExit('„Nach“ ist kein Name, sondern die Beziehung zum Original: unter text set --version eintragen')
    data = read(base)
    items = [c for c in data.get('contributors') or [] if not (c.get('role') == role and c.get('name') == name)]
    person = {'name': name, 'role': role}
    if (display or '').strip():
        person['display'] = display.strip()
    if (note or '').strip():
        person['note'] = note.strip()
    items.append(person)
    data['contributors'] = items
    return _save(base, data)


def remove_person(base, role, name):
    data = read(base)
    items = [c for c in data.get('contributors') or [] if not (c.get('role') == role and c.get('name') == name)]
    if len(items) == len(data.get('contributors') or []):
        raise SystemExit(f'Keine Person {name!r} mit Rolle {role}')
    if items:
        data['contributors'] = items
    else:
        data.pop('contributors', None)
    return _save(base, data)


def set_text(base, version=None, editing=None, extent=None):
    data = read(base)
    basis = dict(data.get('text_basis') or {})
    if version is not None:
        if version not in VERSIONS:
            raise SystemExit('Fassung: ' + ', '.join(VERSIONS))
        basis['version'] = version
    if editing is not None:
        values = [e for e in editing if e]
        if values == ['none']:
            basis.pop('language_editing', None)
        else:
            unknown = [e for e in values if e not in EDITING]
            if unknown:
                raise SystemExit('Sprachbearbeitung: ' + ', '.join(EDITING))
            if values:
                basis['language_editing'] = list(dict.fromkeys(values))
            else:
                basis.pop('language_editing', None)
    if extent is not None:
        if extent not in EXTENT:
            raise SystemExit('Umfang: ' + ', '.join(EXTENT))
        basis['extent'] = extent
    data['text_basis'] = basis
    return _save(base, data)


def set_rights(base, status=None, scope=None, note=None):
    data = read(base)
    basis = dict(data.get('text_basis') or {})
    rights = dict(basis.get('rights') or {})
    if status is not None:
        if status not in RIGHTS:
            raise SystemExit('Status: ' + ', '.join(RIGHTS))
        rights['status'] = status
    if scope is not None:
        values = [s.strip() for s in scope if s and s.strip() and s != 'none']
        if values:
            rights['scope'] = list(dict.fromkeys(values))
        else:
            rights.pop('scope', None)
    if note is not None:
        if note.strip():
            rights['note'] = note.strip()
        else:
            rights.pop('note', None)
    if rights:
        basis['rights'] = rights
    else:
        basis.pop('rights', None)
    data['text_basis'] = basis
    return _save(base, data)


def add_evidence(base, basis, source='', scope='', rights_check='', sections=None):
    basis = (basis or '').strip()
    if not basis:
        raise SystemExit('Nachweis braucht --basis (konkret verwendete Ausgabe)')
    data = read(base)
    item = {'basis': basis}
    for key, value in (('source', source), ('scope', scope), ('rights_check', rights_check)):
        if (value or '').strip():
            item[key] = value.strip()
    if sections:
        item['sections'] = list(dict.fromkeys(sections))
    tb = dict(data.get('text_basis') or {})
    tb['evidence'] = [e for e in tb.get('evidence') or [] if e.get('basis') != basis] + [item]
    data['text_basis'] = tb
    return _save(base, data)


def remove_evidence(base, number):
    data = read(base)
    tb = dict(data.get('text_basis') or {})
    items = list(tb.get('evidence') or [])
    if not 1 <= number <= len(items):
        raise SystemExit(f'Nachweis {number} gibt es nicht ({len(items)} vorhanden)')
    items.pop(number - 1)
    if items:
        tb['evidence'] = items
    else:
        tb.pop('evidence', None)
    if tb:
        data['text_basis'] = tb
    else:
        data.pop('text_basis', None)
    return _save(base, data)


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('project')
    ap.add_argument('cmd', choices=['show', 'person', 'text', 'rights', 'evidence', 'authors'])
    ap.add_argument('action', nargs='?', help='person: add|remove · text: set · rights: set · evidence: add|remove')
    ap.add_argument('value', nargs='?', help='bei evidence remove: Nummer des Nachweises')
    ap.add_argument('--role', help='person: ' + ', '.join(ROLES))
    ap.add_argument('--name', help='person: vollständiger Name')
    ap.add_argument('--display', help='person: kurze Anzeige, z. B. „W. Hauff“')
    ap.add_argument('--note', help='person, rights: Notiz (leer entfernt sie)')
    ap.add_argument('--version', help='text: ' + ', '.join(VERSIONS))
    ap.add_argument('--editing', nargs='*', help='text: ' + ', '.join(EDITING) + '; none entfernt die Angabe')
    ap.add_argument('--extent', help='text: ' + ', '.join(EXTENT))
    ap.add_argument('--status', help='rights: ' + ', '.join(RIGHTS))
    ap.add_argument('--scope', nargs='*', help='rights, evidence: Geltungsraum; none entfernt die Angabe')
    ap.add_argument('--source', help='evidence: Quellverweis')
    ap.add_argument('--rights-check', dest='rights_check', help='evidence: Verweis auf die dokumentierte Rechteprüfung')
    ap.add_argument('--section', action='append', help='evidence: Teil (sec-…/mat-…), mehrfach; ohne = ganzes Buch')
    ap.add_argument('--basis', help='evidence: konkret verwendete Ausgabe')
    ap.add_argument('--full', action='store_true', help='authors: vollständige Namen statt der Anzeige')
    ap.add_argument('--byline', action='store_true', help='authors: Anzeigezeile mit „von“')
    ap.add_argument('--json', action='store_true')
    ap.add_argument('--language', default='de', choices=['de', 'en'])
    a = ap.parse_args(argv)

    base = Path(a.project)
    if a.cmd == 'show':
        if a.json:
            print(json.dumps(read(base), ensure_ascii=False, indent=2))
            return 0
        sys.stdout.write(show(base, _config(base), a.language))
        return 1 if problems(base) else 0
    if a.cmd == 'authors':
        meta = read(base)
        names = authors(meta, display=not a.full)
        if a.json:
            print(json.dumps(names, ensure_ascii=False))
            return 0
        if a.byline:
            project = (_config(base) or {}).get('project') or {}
            print(by_text(author_line(meta, project.get('author') or ''), TEXT['de']['by']))
        else:
            print(', '.join(names))
        return 0
    if a.cmd == 'person':
        if a.action == 'add':
            if not a.role or not a.name:
                raise SystemExit('person add braucht --role und --name')
            path_ = add_person(base, a.role, a.name, a.display or '', a.note or '')
            print(f'✓ {path_.relative_to(base)}: {a.name} ({ROLES[a.role][0]})')
        elif a.action == 'remove':
            if not a.role or not a.name:
                raise SystemExit('person remove braucht --role und --name')
            remove_person(base, a.role, a.name)
            print(f'✓ entfernt: {a.name} ({a.role})')
        else:
            raise SystemExit('person add | person remove')
        return 0
    if a.cmd == 'text':
        if a.action != 'set':
            raise SystemExit('text set')
        if a.version is None and a.editing is None and a.extent is None:
            raise SystemExit('text set braucht --version, --editing oder --extent')
        set_text(base, a.version, a.editing, a.extent)
        print('✓ Textgrundlage gespeichert')
        return 0
    if a.cmd == 'rights':
        if a.action != 'set':
            raise SystemExit('rights set')
        if a.status is None and a.scope is None and a.note is None:
            raise SystemExit('rights set braucht --status, --scope oder --note')
        set_rights(base, a.status, a.scope, a.note)
        print('✓ Rechte der Textgrundlage gespeichert')
        return 0
    if a.cmd == 'evidence':
        if a.action == 'add':
            add_evidence(base, a.basis, a.source or '', ', '.join(a.scope or []),
                         a.rights_check or '', a.section)
            print('✓ Nachweis gespeichert')
            return 0
        if a.action == 'remove':
            if not (a.value or '').isdigit():
                raise SystemExit('evidence remove <Nummer aus show>')
            remove_evidence(base, int(a.value))
            print(f'✓ Nachweis {a.value} entfernt')
            return 0
        raise SystemExit('evidence add | evidence remove <Nummer>')
    raise SystemExit('Unbekannter Befehl')


def _config(base):
    try:
        data = yaml.safe_load((Path(base) / 'ghostwriter.yml').read_text(encoding='utf-8'))
        return data if isinstance(data, dict) else {}
    except (OSError, yaml.YAMLError):
        return {}


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
