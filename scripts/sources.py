#!/usr/bin/env python3
"""Quellenverzeichnis und Belege eines Buchs (#789, Grundlage; nur die Ebene des Buchs).

Aufruf:
  python scripts/sources.py <buch> add --type book --title T [--author "Nachname, Vorname"]... [--year 2020] [--short name]
                                      [--kind web|book|article|norm|decision|decree|archive|interview|file] [--url U]
                                      [--publisher P] [--place O] [--authority A] [--accessed JJJJ-MM-TT|heute]
                                      [--license L] [--attribution A] [--version-date JJJJ-MM-TT] [--eli E] [--ecli E] [--id src-…]
  python scripts/sources.py <buch> list [--json]
  python scripts/sources.py <buch> show <src-…>
  python scripts/sources.py <buch> check                       Schema, Kennungen, Belege, Zitate im Manuskript prüfen (Exit 1 bei Fehlern)
  python scripts/sources.py <buch> beleg-add --src <src-…> --claim T [--locator L] [--certainty confirmed|likely|uncertain]
                                             [--section sec-…]... [--id bel-…]
  python scripts/sources.py <buch> belege [--src <src-…>] [--json]
  python scripts/sources.py <buch> import <datei> [--format bibtex|biblatex|ris|csljson|yaml] [--apply]

Ablage (nur das Buch; Serie und Bibliothek folgen mit dem gemeinsamen Lader):
  sources/sources.yml   Quellen im CSL-Format als YAML (`references:`, pandoc liest es direkt), Schema schemas/sources.schema.json.
                        Kennung `src-<art>-<kurzname>[-<jahr>]`; GhostWriter-Zusätze stehen unter `gw:` (Art, Fassung vom, ELI/ECLI,
                        Lizenz, Namensnennung, Prüfsumme, Herkunft aus einem anderen Buch).
  sources/belege.yml    Belege (`belege:`): Aussage, Quelle, Fundstelle, Sicherheit, betroffene Abschnitte; Schema schemas/belege.schema.json.
                        Optional für die Rechte-Prüfung (#650, 1.9, in 1.8 ungeprüft): `use`, `quoted_chars`, `rights`.
Zitat im Manuskript: `[@src-…, Fundstelle]` (pandoc-Schreibweise). Die Skripte schreiben nur Dateien unter `sources/`; den Commit schreibt
der Assistent. Das Skript erfindet nie Quellen: `add` und `import` legen nur an, was der Aufruf nennt.

Import (`import`): BibTeX/BibLaTeX und RIS laufen über pandoc (≥ 3), CSL-JSON und CSL-YAML werden direkt gelesen. Ohne `--apply` zeigt das Skript
das Ergebnis und die **Verluste** (z. B. RIS-Ort `CY`, unbekannte Typen) und schreibt nichts; mit `--apply` kommen neue Quellen dazu, schon
vorhandene bleiben unverändert.

Reine Funktionen für die Prüfung beim Buchbau und in `validate_project.py` (dort später eingehängt): `problems(base, config)` → (Fehler, Hinweise)
für die Dateien, `manuscript_problems(base, config)` → (Fehler, Hinweise) für Zitate im Manuskript.
"""
import argparse
import datetime
import json
import re
import shutil
import subprocess
import sys
import unicodedata
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parent.parent
SCHEMAS = ROOT / 'schemas'
DIR = 'sources'
SOURCES_FILE = 'sources.yml'
BELEGE_FILE = 'belege.yml'
ID_RE = re.compile(r'^src-[a-z0-9]+(-[a-z0-9]+)*$')
KINDS = ('web', 'book', 'article', 'norm', 'decision', 'decree', 'archive', 'interview', 'file')
CERTAINTY = ('confirmed', 'likely', 'uncertain')
LEGAL_KINDS = ('norm', 'decision', 'decree')   # Lizenz und Namensnennung Pflicht (#789)
# CSL-Typ → Art der Quelle (Vorgabe, wenn keine Art genannt wird)
KIND_OF_TYPE = {'webpage': 'web', 'post': 'web', 'post-weblog': 'web', 'book': 'book', 'chapter': 'book', 'thesis': 'book',
                'article': 'article', 'article-journal': 'article', 'article-magazine': 'article', 'article-newspaper': 'article',
                'paper-conference': 'article', 'report': 'article', 'legislation': 'norm', 'regulation': 'norm', 'bill': 'norm',
                'treaty': 'norm', 'legal_case': 'decision', 'interview': 'interview', 'personal_communication': 'interview',
                'manuscript': 'archive', 'dataset': 'file', 'document': 'file'}
SHORT_MAX = 24
# Zitat im Manuskript: pandoc-Schlüssel (Buchstabe, Ziffer oder _ am Anfang), nicht hinter Wortzeichen (E-Mail-Adressen)
CITE_RE = re.compile(r'(?<![\w@])-?@([A-Za-z0-9_](?:[\w:.#$%&+?<>~/-]*[\w])?)')
CODE_RE = re.compile(r'(?s)```.*?```|~~~.*?~~~|`[^`\n]*`|<!--.*?-->')


def validator(name):
    return Draft202012Validator(json.loads((SCHEMAS / name).read_text(encoding='utf-8')), format_checker=FormatChecker())


# ---------- Lesen und Schreiben ----------

def paths(base):
    folder = Path(base) / DIR
    return folder / SOURCES_FILE, folder / BELEGE_FILE


def _read(path):
    if not path.is_file():
        return None
    return yaml.safe_load(path.read_text(encoding='utf-8'))


def load_sources(base):
    """Liste der Quellen des Buchs (leer, wenn es die Datei nicht gibt)."""
    data = _read(paths(base)[0])
    return list(data.get('references') or []) if isinstance(data, dict) else []


def load_belege(base):
    data = _read(paths(base)[1])
    return list(data.get('belege') or []) if isinstance(data, dict) else []


def _dump(data):
    return yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=10 ** 6)


def save_sources(base, refs):
    path = paths(base)[0]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(_dump({'references': refs}), encoding='utf-8')
    return path


def save_belege(base, belege):
    path = paths(base)[1]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(_dump({'belege': belege}), encoding='utf-8')
    return path


# ---------- Kennungen ----------

def slug(text, limit=SHORT_MAX):
    """Kleinbuchstaben, Ziffern und Bindestriche; Umlaute umschrieben (ä → ae, ß → ss)."""
    text = (text or '').strip().lower()
    for a, b in (('ä', 'ae'), ('ö', 'oe'), ('ü', 'ue'), ('ß', 'ss')):
        text = text.replace(a, b)
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode('ascii')
    return re.sub(r'[^a-z0-9]+', '-', text).strip('-')[:limit].strip('-')


def kind_of(ref):
    return (ref.get('gw') or {}).get('kind') or KIND_OF_TYPE.get(ref.get('type'), 'file')


def year_of(ref):
    parts = ((ref.get('issued') or {}).get('date-parts') or [[None]])[0]
    return str(parts[0]) if parts and parts[0] else ''


def make_id(kind, short, year, taken):
    """src-<art>-<kurzname>[-<jahr>]; bei Doppelung -2, -3 …"""
    core = '-'.join(x for x in (kind, slug(short) or 'quelle', slug(year)) if x)
    base_id, n = f'src-{core}', 1
    candidate = base_id
    while candidate in taken:
        n += 1
        candidate = f'{base_id}-{n}'
    return candidate


def short_of(ref):
    authors = ref.get('author') or []
    first = authors[0] if authors else {}
    return first.get('family') or first.get('literal') or ref.get('title') or ''


def next_beleg_id(belege):
    nums = [int(m.group(1)) for b in belege if (m := re.match(r'^bel-(\d+)$', str(b.get('id', ''))))]
    return f'bel-{(max(nums) if nums else 0) + 1:04d}'


# ---------- Prüfungen (reine Funktionen) ----------

def _schema_errors(v, data, where):
    return [f'{where}: {"/".join(map(str, e.absolute_path)) or "(Wurzel)"}: {e.message}'
            for e in sorted(v.iter_errors(data), key=lambda e: list(e.absolute_path))]


def section_ids(config):
    """Alle Abschnitts- und Teil-IDs (Kapitel, Vor- und Nachspann) der Gliederung."""
    out = set()
    structure = (config or {}).get('structure') or {}
    for ch in structure.get('chapters') or []:
        out |= {s.get('id') for s in ch.get('sections') or []}
    for key in ('front_matter', 'back_matter'):
        out |= {m.get('id') for m in structure.get(key) or []}
    return {x for x in out if x}


def problems(base, config=None):
    """(Fehler, Hinweise) zu sources/sources.yml und sources/belege.yml; ohne Dateien beides leer."""
    base = Path(base)
    errors, hints = [], []
    spath, bpath = paths(base)
    if config is None and (base / 'ghostwriter.yml').is_file():
        config = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
    refs, belege = [], []
    for path, name, schema, key in ((spath, 'sources/sources.yml', 'sources.schema.json', 'references'),
                                    (bpath, 'sources/belege.yml', 'belege.schema.json', 'belege')):
        if not path.is_file():
            continue
        try:
            data = yaml.safe_load(path.read_text(encoding='utf-8'))
        except yaml.YAMLError as exc:
            errors.append(f'{name}: nicht lesbar: {exc}')
            continue
        found = _schema_errors(validator(schema), data, name)
        errors += found
        if not found:
            (refs if key == 'references' else belege).extend(data.get(key) or [])
    ids = {}
    for ref in refs:
        rid = ref.get('id')
        if rid in ids:
            errors.append(f'sources/sources.yml: Kennung {rid} kommt mehrfach vor')
        ids[rid] = ref
        gw = ref.get('gw') or {}
        kind = kind_of(ref)
        lic = str(gw.get('license') or '')
        if kind in LEGAL_KINDS and not (gw.get('license') and gw.get('attribution')):
            errors.append(f'sources/sources.yml: {rid} ({kind}) braucht gw.license und gw.attribution')
        elif re.search(r'(?i)(^|[\s-])BY($|[\s-])', lic) and not gw.get('attribution'):
            errors.append(f'sources/sources.yml: {rid} hat die Lizenz „{lic}“ und braucht gw.attribution (Namensnennung)')
        if kind in LEGAL_KINDS and not gw.get('version_date'):
            hints.append(f'{rid}: Fassung vom (gw.version_date) fehlt; für Normen und Entscheidungen angeben')
    known_sections = section_ids(config) if config else None
    seen = set()
    for b in belege:
        if b.get('id') in seen:
            errors.append(f'sources/belege.yml: Beleg {b.get("id")} kommt mehrfach vor')
        seen.add(b.get('id'))
        if b.get('src') not in ids:
            errors.append(f'sources/belege.yml: Beleg {b.get("id")} verweist auf unbekannte Quelle {b.get("src")}')
        for sec in b.get('sections') or []:
            if known_sections is not None and sec not in known_sections:
                errors.append(f'sources/belege.yml: Beleg {b.get("id")} nennt unbekannten Abschnitt {sec}')
    return errors, hints


def manuscript_files(base, config):
    """(Anzeigename, Pfad) aller Abschnittsdateien der Kapitel und von Vor- und Nachspann."""
    base = Path(base)
    structure = (config or {}).get('structure') or {}
    out = []
    for ch in structure.get('chapters') or []:
        for s in ch.get('sections') or []:
            if s.get('path'):
                out.append((s.get('id') or s['path'], base / s['path']))
    for key in ('front_matter', 'back_matter'):
        for m in structure.get(key) or []:
            if m.get('path'):
                out.append((m.get('id') or m['path'], base / m['path']))
    return out


def citations(text):
    """[(Schlüssel, Zeilennummer)] der Zitate im Text; ohne Code, Kommentare und E-Mail-Adressen."""
    text = CODE_RE.sub(lambda m: re.sub(r'[^\n]', ' ', m.group(0)), text)
    return [(m.group(1), text.count('\n', 0, m.start()) + 1) for m in CITE_RE.finditer(text)]


def manuscript_problems(base, config=None):
    """(Fehler, Hinweise) zu Zitaten im Manuskript: `@src-…` ohne Quelle im Verzeichnis ist ein Fehler, `@wort` ohne `src-` ein Hinweis
    (bleibt beim Buchbau Text, wenn der Schutz greift)."""
    base = Path(base)
    if config is None and (base / 'ghostwriter.yml').is_file():
        config = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
    known = {r.get('id') for r in load_sources(base) if isinstance(r, dict)}
    errors, hints = [], []
    for name, path in manuscript_files(base, config):
        if not path.is_file():
            continue
        for key, line in citations(path.read_text(encoding='utf-8')):
            if key.startswith('src-'):
                if key not in known:
                    errors.append(f'{name}, Zeile {line}: Zitat @{key} hat keine Quelle in sources/sources.yml')
            else:
                hints.append(f'{name}, Zeile {line}: @{key} ist keine Quelle (Kennungen beginnen mit src-); bleibt beim Buchbau Text')
    return errors, hints


# ---------- Anlegen ----------

def _date(value):
    if value in (None, ''):
        return None
    if value == 'heute':
        return datetime.date.today().isoformat()
    datetime.date.fromisoformat(value)   # ValueError bei ungültigem Datum
    return value


def _names(authors):
    out = []
    for a in authors or []:
        family, _, given = a.partition(',')
        out.append({'family': family.strip(), 'given': given.strip()} if given.strip() else {'literal': family.strip()})
    return out


def build_reference(a, taken):
    """Quelle aus den Angaben des Aufrufs; Kennung aus Art, Kurzname, Jahr."""
    ref = {'type': a.type, 'title': a.title}
    names = _names(a.author)
    if names:
        ref['author'] = names
    if a.year:
        ref['issued'] = {'date-parts': [[int(a.year)]]}
    for key, value in (('URL', a.url), ('publisher', a.publisher), ('publisher-place', a.place), ('authority', a.authority)):
        if value:
            ref[key] = value
    accessed = _date(a.accessed)
    if accessed:
        y, m, d = map(int, accessed.split('-'))
        ref['accessed'] = {'date-parts': [[y, m, d]]}
    gw = {'kind': a.kind or KIND_OF_TYPE.get(a.type, 'file')}
    for key, value in (('version_date', _date(a.version_date)), ('eli', a.eli), ('ecli', a.ecli), ('license', a.license),
                       ('attribution', a.attribution)):
        if value:
            gw[key] = value
    ref['gw'] = gw
    ref = {'id': a.id or make_id(gw['kind'], a.short or short_of(ref), a.year or year_of(ref), taken), **ref}
    return ref


# ---------- Import ----------

CSL_OF_RIS = {'BOOK': 'book', 'JOUR': 'article-journal', 'ELEC': 'webpage', 'CHAP': 'chapter', 'THES': 'thesis', 'RPRT': 'report',
              'CONF': 'paper-conference', 'MGZN': 'article-magazine', 'NEWS': 'article-newspaper', 'LEGAL': 'legal_case', 'BILL': 'bill'}
BIB_FIELD = {'address': 'publisher-place', 'location': 'publisher-place', 'publisher': 'publisher', 'url': 'URL', 'urldate': 'accessed',
             'doi': 'DOI', 'isbn': 'ISBN', 'journal': 'container-title', 'journaltitle': 'container-title', 'booktitle': 'container-title'}
BIB_TYPE = {'book': 'book', 'article': 'article-journal', 'online': 'webpage', 'inbook': 'chapter', 'incollection': 'chapter',
            'thesis': 'thesis', 'phdthesis': 'thesis', 'mastersthesis': 'thesis', 'report': 'report', 'techreport': 'report',
            'inproceedings': 'paper-conference', 'misc': 'document', 'legislation': 'legislation', 'jurisdiction': 'legal_case',
            'standard': 'standard', 'patent': 'patent', 'unpublished': 'manuscript', 'manual': 'book', 'collection': 'collection',
            'periodical': 'periodical'}


def _pandoc(fmt, path):
    exe = shutil.which('pandoc')
    if not exe:
        raise SystemExit('Für BibTeX und RIS braucht der Import pandoc (≥ 3).')
    run = subprocess.run([exe, '--from', fmt, '--to', 'csljson', str(path)], capture_output=True, text=True)
    if run.returncode:
        raise SystemExit(f'pandoc konnte die Datei nicht lesen: {run.stderr.strip()[:300]}')
    return json.loads(run.stdout or '[]')


def _ris_records(text):
    records, cur = [], None
    for line in text.splitlines():
        m = re.match(r'^([A-Z][A-Z0-9])  - ?(.*)$', line)
        if not m:
            continue
        tag, value = m.groups()
        if tag == 'TY':
            cur = {'TY': [value.strip()]}
            records.append(cur)
        elif cur is not None and tag != 'ER':
            cur.setdefault(tag, []).append(value.strip())
    return records


def _bib_records(text):
    out = []
    for m in re.finditer(r'(?s)@(\w+)\s*[{(]\s*([^,\s]+)\s*,(.*?)(?=\n@|\Z)', text):
        fields = {f.lower() for f in re.findall(r'(?m)^\s*(\w+)\s*=', m.group(3))}
        out.append({'type': m.group(1).lower(), 'key': m.group(2), 'fields': fields})
    return out


def import_losses(fmt, text, converted):
    """Verluste und Abbildungen der Umwandlung als Texte; leer, wenn nichts auffällt. Ordnung wie in der Quelle."""
    notes = []
    if fmt == 'ris':
        for i, rec in enumerate(_ris_records(text)):
            out = converted[i] if i < len(converted) else {}
            name = (rec.get('TI') or rec.get('T1') or [f'Eintrag {i + 1}'])[0]
            if rec.get('CY') and not out.get('publisher-place'):
                notes.append(f'„{name}“: Ort (CY: {rec["CY"][0]}) ging bei der Umwandlung verloren; von Hand nachtragen (publisher-place)')
            ty = rec['TY'][0]
            if CSL_OF_RIS.get(ty) != out.get('type'):
                notes.append(f'„{name}“: Typ {ty} wurde zu {out.get("type")}; Typ und gw.kind prüfen')
    elif fmt in ('bibtex', 'biblatex'):
        for i, rec in enumerate(_bib_records(text)):
            out = converted[i] if i < len(converted) else {}
            for f in sorted(rec['fields']):
                target = BIB_FIELD.get(f)
                if target and not out.get(target):
                    notes.append(f'{rec["key"]}: Feld {f} ging bei der Umwandlung verloren ({target} fehlt)')
            if BIB_TYPE.get(rec['type']) != out.get('type'):
                notes.append(f'{rec["key"]}: Typ @{rec["type"]} wurde zu {out.get("type")}; Typ und gw.kind prüfen')
    return notes


def csl_types():
    schema = json.loads((SCHEMAS / 'sources.schema.json').read_text(encoding='utf-8'))
    return set(schema['properties']['references']['items']['properties']['type']['enum'])


def fix_types(fmt, text, entries):
    """pandoc liefert bei RIS und BibTeX Typen, die CSL nicht kennt (z. B. misc für ELEC). Sie werden aus dem Typ der Quelldatei
    abgeleitet, sonst auf document gesetzt; gibt die Hinweise dazu zurück."""
    valid, notes = csl_types(), []
    recs = _ris_records(text) if fmt == 'ris' else _bib_records(text) if fmt in ('bibtex', 'biblatex') else []
    for i, e in enumerate(entries):
        if e.get('type') in valid:
            continue
        wanted = None
        if i < len(recs):
            wanted = CSL_OF_RIS.get(recs[i]['TY'][0]) if fmt == 'ris' else BIB_TYPE.get(recs[i]['type'])
        new = wanted if wanted in valid else 'document'
        notes.append(f'„{e.get("title") or e.get("id") or i + 1}“: Typ {e.get("type") or "(leer)"} ist kein CSL-Typ, gesetzt wurde {new}; Typ und gw.kind prüfen')
        e['type'] = new
    return notes


def read_import(path, fmt=None):
    """(Format, Quellen als CSL-Einträge, Verluste) aus einer Datei."""
    path = Path(path)
    suffix = path.suffix.lower()
    fmt = fmt or {'.bib': 'bibtex', '.bibtex': 'bibtex', '.ris': 'ris', '.json': 'csljson', '.yml': 'yaml', '.yaml': 'yaml'}.get(suffix)
    if not fmt:
        raise SystemExit(f'Format von {path.name} unbekannt; --format bibtex|biblatex|ris|csljson|yaml angeben.')
    if fmt in ('bibtex', 'biblatex', 'ris'):
        entries = _pandoc(fmt, path)
        text = path.read_text(encoding='utf-8', errors='replace')
        return fmt, entries, fix_types(fmt, text, entries) + import_losses(fmt, text, entries)
    data = json.loads(path.read_text(encoding='utf-8')) if fmt == 'csljson' else yaml.safe_load(path.read_text(encoding='utf-8'))
    if isinstance(data, dict):
        data = data.get('references')
    if not isinstance(data, list):
        raise SystemExit('Erwartet wird eine Liste von CSL-Einträgen (oder `references:`).')
    return fmt, data, []


def plan_import(entries, existing):
    """(neue Einträge mit Kennung, übersprungene als Texte). Kennung src-<art>-<schlüssel>; Gleiches bleibt unverändert."""
    taken = {r.get('id') for r in existing}
    same = {json.dumps({k: v for k, v in r.items() if k not in ('id', 'gw', 'citation-key')}, sort_keys=True) for r in existing}
    new, skipped = [], []
    for e in entries:
        e = dict(e)
        key = str(e.pop('id', '') or e.get('citation-key') or '')
        if not e.get('title'):
            skipped.append(f'{key or "(ohne Schlüssel)"}: ohne Titel, nicht übernommen')
            continue
        body = json.dumps({k: v for k, v in e.items() if k not in ('gw', 'citation-key')}, sort_keys=True)
        if body in same:
            skipped.append(f'{key}: schon vorhanden, unverändert')
            continue
        e.setdefault('type', 'document')
        kind = (e.get('gw') or {}).get('kind') or KIND_OF_TYPE.get(e['type'], 'file')
        if ID_RE.match(key) and key not in taken:
            rid = key
        else:
            rid = make_id(kind, key or short_of(e), '', taken)
        if key and not ID_RE.match(key):
            e['citation-key'] = key   # ursprünglicher Schlüssel der Datei
        e['gw'] = {'kind': kind, **(e.get('gw') or {})}
        taken.add(rid)
        same.add(body)
        new.append({'id': rid, **e})
    return new, skipped


# ---------- Befehle ----------

def cmd_check(base):
    config = yaml.safe_load((Path(base) / 'ghostwriter.yml').read_text(encoding='utf-8')) if (Path(base) / 'ghostwriter.yml').is_file() else {}
    errors, hints = problems(base, config)
    e2, h2 = manuscript_problems(base, config)
    errors, hints = errors + e2, hints + h2
    for e in errors:
        print(f'✗ {e}')
    for h in hints:
        print(f'⚠ {h}')
    if not errors and not hints:
        print(f'✓ {len(load_sources(base))} Quellen, {len(load_belege(base))} Belege, keine Auffälligkeiten')
    return 1 if errors else 0


def summary_line(ref):
    return f'{ref["id"]} ({ref.get("type")}) {ref.get("title")}' + (f' – {year_of(ref)}' if year_of(ref) else '')


def main(argv=None):
    ap = argparse.ArgumentParser(description='Quellenverzeichnis und Belege eines Buchs (#789).')
    ap.add_argument('base')
    sub = ap.add_subparsers(dest='cmd', required=True)
    add = sub.add_parser('add')
    add.add_argument('--type', required=True)
    add.add_argument('--title', required=True)
    add.add_argument('--author', action='append')
    add.add_argument('--year')
    add.add_argument('--short')
    add.add_argument('--kind', choices=KINDS)
    add.add_argument('--url')
    add.add_argument('--publisher')
    add.add_argument('--place')
    add.add_argument('--authority')
    add.add_argument('--accessed')
    add.add_argument('--license')
    add.add_argument('--attribution')
    add.add_argument('--version-date', dest='version_date')
    add.add_argument('--eli')
    add.add_argument('--ecli')
    add.add_argument('--id')
    ls = sub.add_parser('list')
    ls.add_argument('--json', action='store_true')
    show = sub.add_parser('show')
    show.add_argument('id')
    sub.add_parser('check')
    ba = sub.add_parser('beleg-add')
    ba.add_argument('--src', required=True)
    ba.add_argument('--claim', required=True)
    ba.add_argument('--locator')
    ba.add_argument('--certainty', choices=CERTAINTY)
    ba.add_argument('--section', action='append')
    ba.add_argument('--id')
    bl = sub.add_parser('belege')
    bl.add_argument('--src')
    bl.add_argument('--json', action='store_true')
    imp = sub.add_parser('import')
    imp.add_argument('file')
    imp.add_argument('--format', choices=['bibtex', 'biblatex', 'ris', 'csljson', 'yaml'])
    imp.add_argument('--apply', action='store_true')
    a = ap.parse_args(argv)
    base = Path(a.base)
    try:
        if a.cmd == 'check':
            return cmd_check(base)
        refs = load_sources(base)
        if a.cmd == 'list':
            print(json.dumps(refs, ensure_ascii=False, indent=1) if a.json else '\n'.join(summary_line(r) for r in refs) or 'Keine Quellen.')
            return 0
        if a.cmd == 'show':
            hit = [r for r in refs if r.get('id') == a.id]
            if not hit:
                print(f'Quelle {a.id} nicht gefunden.')
                return 1
            print(_dump(hit[0]).rstrip())
            return 0
        if a.cmd == 'add':
            taken = {r.get('id') for r in refs}
            ref = build_reference(a, taken)
            if ref['id'] in taken:
                print(f'Kennung {ref["id"]} gibt es schon.')
                return 1
            errors = _schema_errors(validator('sources.schema.json'), {'references': [ref]}, 'Quelle')
            if errors:
                print('\n'.join(f'✗ {e}' for e in errors))
                return 1
            save_sources(base, refs + [ref])
            print(f'✓ {summary_line(ref)}')
            kind = ref['gw']['kind']
            if kind in LEGAL_KINDS and not (ref['gw'].get('license') and ref['gw'].get('attribution')):
                print(f'⚠ {kind}: gw.license und gw.attribution nachtragen (Pflicht)')
            return 0
        if a.cmd == 'beleg-add':
            belege = load_belege(base)
            if a.src not in {r.get('id') for r in refs}:
                print(f'Quelle {a.src} nicht gefunden; zuerst anlegen (add).')
                return 1
            beleg = {'id': a.id or next_beleg_id(belege), 'src': a.src, 'claim': a.claim}
            if a.locator:
                beleg['locator'] = a.locator
            beleg['certainty'] = a.certainty or 'uncertain'
            if a.section:
                beleg['sections'] = a.section
            errors = _schema_errors(validator('belege.schema.json'), {'belege': [beleg]}, 'Beleg')
            if errors or beleg['id'] in {b.get('id') for b in belege}:
                print('\n'.join(f'✗ {e}' for e in errors) or f'✗ Beleg {beleg["id"]} gibt es schon.')
                return 1
            save_belege(base, belege + [beleg])
            print(f'✓ {beleg["id"]}: {beleg["claim"]} → {beleg["src"]}')
            return 0
        if a.cmd == 'belege':
            rows = [b for b in load_belege(base) if not a.src or b.get('src') == a.src]
            print(json.dumps(rows, ensure_ascii=False, indent=1) if a.json else
                  '\n'.join(f'{b["id"]} → {b["src"]}' + (f', {b["locator"]}' if b.get('locator') else '') + f': {b.get("claim")}' for b in rows)
                  or 'Keine Belege.')
            return 0
        if a.cmd == 'import':
            fmt, entries, losses = read_import(a.file, a.format)
            new, skipped = plan_import(entries, refs)
            errors = _schema_errors(validator('sources.schema.json'), {'references': new}, 'Import')
            print(f'{len(entries)} Einträge gelesen ({fmt}): {len(new)} neu, {len(skipped)} übersprungen')
            for r in new:
                print(f'  + {summary_line(r)}')
            for s in skipped:
                print(f'  · {s}')
            for n in losses:
                print(f'  ⚠ Verlust: {n}')
            for e in errors:
                print(f'  ✗ {e}')
            if errors:
                return 1
            if not a.apply:
                print('Nichts geschrieben; zum Übernehmen mit --apply wiederholen.')
                return 0
            save_sources(base, refs + new)
            print(f'✓ {len(new)} Quellen in sources/sources.yml übernommen')
            return 0
    except (ValueError, SystemExit) as e:
        if isinstance(e, SystemExit) and not isinstance(e.code, str):
            raise
        print(f'✗ {e}' if isinstance(e, ValueError) else str(e.code))
        return 1
    return 2


if __name__ == '__main__':
    sys.exit(main())
