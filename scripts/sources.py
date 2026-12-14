#!/usr/bin/env python3
"""Quellenverzeichnis und Belege eines Buchs, einer Serie und einer Bibliothek (#789).

Aufruf:
  python scripts/sources.py <buch> add --type book --title T [--author "Nachname, Vorname"]... [--year 2020] [--short name]
                                      [--kind web|book|article|norm|decision|decree|archive|interview|file] [--url U]
                                      [--publisher P] [--place O] [--authority A] [--accessed JJJJ-MM-TT|heute]
                                      [--license L] [--attribution A] [--version-date JJJJ-MM-TT] [--eli E] [--ecli E] [--id src-…]
  python scripts/sources.py <buch> list [--json] [--level all|book|series|library]
  python scripts/sources.py <buch> show <src-…>
  python scripts/sources.py <buch> check                       Schema, Kennungen, Belege, Zitate im Manuskript prüfen (Exit 1 bei Fehlern)
  python scripts/sources.py <buch> beleg-add --src <src-…> --claim T [--locator L] [--certainty confirmed|likely|uncertain]
                                             [--section sec-…]... [--id bel-…]
                                             (add, beleg-add, import: --level book|series|library [--series <ser-id>] [--by <login>])
  python scripts/sources.py <buch> belege [--src <src-…>] [--json]
  python scripts/sources.py <buch> import <datei> [--format bibtex|biblatex|ris|csljson|yaml] [--apply]
  python scripts/sources.py <buch> propose --from-run <run-NNN.md|treffer-NNN.yml>   Treffer einer Fundliste als Kandidaten vormerken (#709)
  python scripts/sources.py <buch> eingang [--json]                                  Kandidaten in sources/eingang.yml auflisten
  python scripts/sources.py <buch> accept <cand-…> --confirm [--short name]           einen Kandidaten nach Bestätigung des Benutzers zur Quelle machen
  python scripts/sources.py <buch> reject <cand-…>                                   einen Kandidaten verwerfen

Ebenen (#789, Datenmodell wie die Plugin-Daten, P5): Buch, Serie, Bibliothek. Die **Serie** gilt automatisch für jedes Buch, das Band der Serie
ist (`series/<ser-id>/sources/` auf dem Standard-Branch), die **Bibliothek** (`sources/` auf dem Standard-Branch) nur ausdrücklich mit
`sources.use_library: true` im Buchprofil. Rangfolge Buch vor Serie vor Bibliothek nach Kennung; dieselbe Kennung mit verschiedenem Inhalt auf
zwei Ebenen ist ein Fehler, mit gleichem Inhalt ein Hinweis. Lesen `list|show|belege [--level book|series|library|all]`; Schreiben `--level`
(Vorgabe book): Serie und Bibliothek nur im Standard-Branch der Bibliothek (`--series <ser-id>`), nur Eigentümer und Freigabeberechtigte (#455;
`--by <github-login>`, Pflicht mit Team-Liste). Ein Buch kann keine Kennung anlegen, die auf einer sichtbaren Ebene schon vorkommt.

Treffer als Quelle (#709, K4): `propose --from-run` liest die Treffer eines Recherchelaufs (`treffer-NNN.yml` neben `run-NNN.md`, von der Action
geschrieben) und legt sie als **Kandidaten** mit Status `proposed` in `sources/eingang.yml` ab; Lizenz, Namensnennung, Fassung und Kennungen
(ELI, Wikidata) kommen aus dem Adapter. Ein Kandidat ist **nie** automatisch eine Quelle und wird nie vom Assistenten übernommen: `accept` verlangt
`--confirm` und gilt je Quelle erst nach ausdrücklicher Bestätigung des Benutzers (Normen: Lizenz und Namensnennung Pflicht). Nur Ebene Buch.

Ablage je Ebene:
  sources/sources.yml   Quellen im CSL-Format als YAML (`references:`, pandoc liest es direkt), Schema schemas/sources.schema.json.
                        Kennung `src-<art>-<kurzname>[-<jahr>]`; GhostWriter-Zusätze stehen unter `gw:` (Art, Fassung vom, ELI/ECLI,
                        Lizenz, Namensnennung, Prüfsumme, Herkunft aus einem anderen Buch).
  sources/belege.yml    Belege (`belege:`): Aussage, Quelle, Fundstelle, Sicherheit, betroffene Abschnitte; Schema schemas/belege.schema.json.
                        Optional für die Rechte-Prüfung (#650, ab 1.9.10): `use`, `quoted_chars`, `rights`; der Buchbau wertet sie nicht aus.
Zitat im Manuskript: `[@src-…, Fundstelle]` (pandoc-Schreibweise). Die Skripte schreiben nur Dateien unter `sources/` bzw. `series/<ser-id>/sources/`; den Commit schreibt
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
import os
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


# ---------- Lesen und Schreiben (je Ebene) ----------

LEVELS = ('book', 'series', 'library')              # Rangfolge: Buch vor Serie vor Bibliothek
LEVEL_DE = {'book': 'Buch', 'series': 'Serie', 'library': 'Bibliothek'}
SERIES_DIR = 'series'


class LevelError(ValueError):
    """Falsche oder nicht erlaubte Ebene (Meldung für den Aufrufer)."""


def series_id_ok(sid):
    """Kennung einer Serie nach dem Serien-Schema (`schemas/series.schema.json`, `^ser-[a-z0-9][a-z0-9-]*$`); `fullmatch`: auch kein Zeilenumbruch."""
    pattern = json.loads((SCHEMAS / 'series.schema.json').read_text(encoding='utf-8'))['properties']['id']['pattern']
    return isinstance(sid, str) and re.fullmatch(pattern, sid) is not None


def paths(base, level='book', sid=None):
    """(Quellen-Datei, Belege-Datei) einer Ebene im Dateisystem: Buch und Bibliothek `sources/`, Serie `series/<ser-id>/sources/`.
    Die Kennung der Serie muss dem Serien-Schema entsprechen (kein `..`, kein `/`, kein absoluter Pfad); die Dateien liegen immer im
    vorgesehenen Quellenordner."""
    base = Path(base)
    if level == 'series':
        if not sid:
            raise LevelError('Für die Ebene Serie fehlt die Kennung der Serie (--series <ser-id>).')
        if not series_id_ok(sid):
            raise LevelError(f'Ungültige Kennung der Serie: {sid!r} (erlaubt: ser-… mit Kleinbuchstaben, Ziffern und Bindestrichen).')
        folder = base / SERIES_DIR / sid / DIR
    elif level in ('book', 'library'):
        folder = base / DIR
    else:
        raise LevelError(f'Unbekannte Ebene: {level}')
    for target in (folder / SOURCES_FILE, folder / BELEGE_FILE):
        if os.path.commonpath([os.path.abspath(target), os.path.abspath(base)]) != os.path.abspath(base):
            raise LevelError('Pfad liegt außerhalb des Buchs bzw. der Bibliothek.')
    return folder / SOURCES_FILE, folder / BELEGE_FILE


def _no_links(path, root):
    """Weder `path` noch ein Ordner zwischen `root` (ausgenommen) und `path` ist ein Verweis (Symlink); nicht vorhandene Teile zählen nicht."""
    path, root = Path(path), Path(root)
    for part in (path, *path.parents):
        if part == root:
            return True
        if part.is_symlink():
            return False
    return False                                                              # path liegt nicht unter root


def _plain(path, root):
    """Gewöhnliche Datei unter `root` ohne Verweis auf dem Weg dorthin."""
    return Path(path).is_file() and _no_links(path, root)


def _read(path, root):
    if not _plain(path, root):
        return None
    return yaml.safe_load(path.read_text(encoding='utf-8'))


def load_sources(base, level='book', sid=None):
    """Liste der Quellen einer Ebene im Dateisystem (leer, wenn es die Datei nicht gibt oder ein Verweis im Weg ist)."""
    data = _read(paths(base, level, sid)[0], base)
    return list(data.get('references') or []) if isinstance(data, dict) else []


def load_belege(base, level='book', sid=None):
    data = _read(paths(base, level, sid)[1], base)
    return list(data.get('belege') or []) if isinstance(data, dict) else []


def _dump(data):
    return yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=10 ** 6)


def _write(base, path, text):
    """Schreiben nur, wenn weder die Datei noch ein Ordner auf dem Weg ein Verweis ist: nie eine Datei außerhalb verändern."""
    if not _no_links(path, base):
        raise LevelError(f'{Path(path).relative_to(base).as_posix()}: Ein Verweis (Symlink) im Pfad ist nicht erlaubt; nichts geschrieben.')
    path.parent.mkdir(parents=True, exist_ok=True)
    if not _no_links(path, base):                                              # auch nach dem Anlegen noch kein Verweis auf dem Weg
        raise LevelError(f'{Path(path).relative_to(base).as_posix()}: Ein Verweis (Symlink) im Pfad ist nicht erlaubt; nichts geschrieben.')
    path.write_text(text, encoding='utf-8')
    return path


def save_sources(base, refs, level='book', sid=None):
    return _write(Path(base), paths(base, level, sid)[0], _dump({'references': refs}))


def save_belege(base, belege, level='book', sid=None):
    return _write(Path(base), paths(base, level, sid)[1], _dump({'belege': belege}))


def load_config(base):
    path = Path(base) / 'ghostwriter.yml'
    return (yaml.safe_load(path.read_text(encoding='utf-8')) or {}) if path.is_file() else {}


def is_library_root(base, config=None):
    """Standard-Branch einer Bibliothek: ghostwriter.yml ohne Kapitel (wie `series.require_library`)."""
    base = Path(base)
    if not (base / 'ghostwriter.yml').is_file():
        return False
    import library
    return not library.has_chapters(config if config is not None else load_config(base))


def _label(level, sid, fname, library_root=False):
    if level == 'series':
        return f'{SERIES_DIR}/{sid}/{DIR}/{fname}'
    if level == 'library' and not library_root:
        return f'Bibliothek: {DIR}/{fname}'
    return f'{DIR}/{fname}'


def _build_level(level, sid, fetch, library_root=False):
    """Eine Ebene lesen: `fetch(dateiname)` liefert den Text oder None. Gibt {name, sid, refs, belege, errors, labels} zurück;
    Dateien mit Schema- oder Lesefehlern liefern keine Einträge, der Fehler steht unter `errors`."""
    out = {'name': level, 'sid': sid, 'refs': [], 'belege': [], 'errors': [],
           'labels': {f: _label(level, sid, f, library_root) for f in (SOURCES_FILE, BELEGE_FILE)}}
    for fname, schema, key in ((SOURCES_FILE, 'sources.schema.json', 'references'), (BELEGE_FILE, 'belege.schema.json', 'belege')):
        text = fetch(fname)
        if text is None:
            continue
        label = out['labels'][fname]
        try:
            data = yaml.safe_load(text)
        except yaml.YAMLError as exc:
            out['errors'].append(f'{label}: nicht lesbar: {exc}')
            continue
        found = _schema_errors(validator(schema), data, label)
        out['errors'] += found
        if not found:
            out['refs' if key == 'references' else 'belege'].extend(data.get(key) or [])
    return out


def _file_fetch(base, level, sid=None):
    def fetch(fname):
        path = paths(base, level, sid)[0 if fname == SOURCES_FILE else 1]
        return path.read_text(encoding='utf-8') if _plain(path, base) else None
    return fetch


def _tree_fetch(src, rel_dir):
    """Dateien eines Ordners (`rel_dir`, z. B. `series/ser-x/sources` oder `sources`) auf dem Standard-Branch: Ordner im Dateisystem oder Git-Stand.
    Verweise (Symlinks), Submodule und Ordner werden nie gelesen, auch nicht über einen verlinkten Ordner nach draußen; eigener Zugriff
    neben `series.Source` (dessen `read` vor #812/Q24 Verweisen folgt und danach nur `series/` liest)."""
    def fetch(fname):
        if src is None:
            return None
        rel = f'{rel_dir}/{fname}'
        if src.root is not None:                                                 # Ordner (Standard-Branch ausgecheckt, GHOSTWRITER_SERIES_DIR)
            top = src.root.parent
            path = top / rel
            return path.read_text(encoding='utf-8') if _plain(path, top) else None
        import series
        entry = (series._git(src.base, 'ls-tree', '-z', src.ref, '--', rel) or '').split('\0')[0]
        if not entry or entry.split()[0] in ('120000', '160000', '040000'):       # Symlink, Submodul, Ordner
            return None
        return series._git(src.base, 'show', f'{src.ref}:{rel}')
    return fetch


def series_membership(base):
    """(Zugriff auf series/ und den Standard-Branch, Kennung der Serie des Buchs oder None); nur lesend (`series.py`)."""
    import series
    src = series.source(base)
    if src is None:
        return None, None
    all_series = series.load_all(base, src)
    found, _ = series.of(all_series, series.branch_of(base))
    sid = (found or {}).get('id')
    return src, (sid if series_id_ok(sid) else None)                               # eine ungültige Kennung in series.yml wird nie als Pfad benutzt


def levels(base, config=None, series_id=None):
    """Die eingeschalteten Ebenen eines Buchs in Rangfolge: Buch; Serie, wenn das Buch Band einer Serie ist (automatisch); Bibliothek
    nur mit `sources.use_library: true` im Buchprofil (ausdrücklich). Im Standard-Branch einer Bibliothek: die Bibliothek (dieser
    Ordner) und, mit `series_id`, diese Serie. Serie und Bibliothek werden vom Standard-Branch gelesen (`series.source()`)."""
    base = Path(base)
    if config is None:
        config = load_config(base)
    if is_library_root(base, config):
        out = [_build_level('library', None, _file_fetch(base, 'library'), library_root=True)]
        if series_id:
            if not series_id_ok(series_id):
                raise LevelError(f'Ungültige Kennung der Serie: {series_id!r} (erlaubt: ser-… mit Kleinbuchstaben, Ziffern und Bindestrichen).')
            out.append(_build_level('series', series_id, _file_fetch(base, 'series', series_id)))
        return out
    out = [_build_level('book', None, _file_fetch(base, 'book'))]
    src, sid = series_membership(base)
    if sid:
        out.append(_build_level('series', sid, _tree_fetch(src, f'{SERIES_DIR}/{sid}/{DIR}')))
    if (config.get('sources') or {}).get('use_library') is True:
        out.append(_build_level('library', None, _tree_fetch(src, DIR)))
    return out


def resolve(base, config=None, series_id=None):
    """Zusammengeführte Quellen der eingeschalteten Ebenen: {levels, refs, ids, origin, conflicts}. Rangfolge Buch vor Serie vor
    Bibliothek nach Kennung; eine Kennung auf mehreren Ebenen steht unter `conflicts` (`same`: gleicher Inhalt), die höhere Ebene gilt."""
    lv = sorted(levels(base, config, series_id), key=lambda x: LEVELS.index(x['name']))
    merged, origin, conflicts = {}, {}, []
    for level in lv:
        for ref in level['refs']:
            rid = ref.get('id')
            if rid in merged:
                if origin[rid]['level'] != level['name']:
                    conflicts.append({'id': rid, 'winner': origin[rid]['level'], 'other': level['name'], 'same': merged[rid] == ref})
                continue
            merged[rid] = ref
            origin[rid] = {'level': level['name'], 'series': level['sid'], 'file': level['labels'][SOURCES_FILE]}
    return {'levels': lv, 'refs': list(merged.values()), 'ids': set(merged), 'origin': origin, 'conflicts': conflicts}


def origin_of(resolved, rid):
    """Herkunft einer Quelle: {level, series, file} oder None."""
    return resolved['origin'].get(rid)


def check_shared_write(base, config, level, sid=None, by=None):
    """Darf auf der Ebene geschrieben werden? Serie und Bibliothek nur im Standard-Branch der Bibliothek, nur von Eigentümern und
    Freigabeberechtigten (#455, `team.role()`; ohne Team-Liste wie bisher jeder mit Schreibrecht). LevelError, wenn nicht."""
    if level not in LEVELS:
        raise LevelError(f'Unbekannte Ebene: {level}')
    base = Path(base)
    if level == 'book':
        if is_library_root(base, config):
            raise LevelError('Das ist der Standard-Branch einer Bibliothek, kein Buch: Quellen der Bibliothek mit --level library, '
                             'einer Serie mit --level series --series <ser-id> anlegen.')
        return
    if not is_library_root(base, config):
        raise LevelError(f'Quellen der Ebene {LEVEL_DE[level]} werden im Standard-Branch der Bibliothek geschrieben, nicht in einem Buch.')
    if level == 'series':
        if not sid:
            raise LevelError('Für die Ebene Serie fehlt die Kennung der Serie (--series <ser-id>).')
        if not series_id_ok(sid):
            raise LevelError(f'Ungültige Kennung der Serie: {sid!r} (erlaubt: ser-… mit Kleinbuchstaben, Ziffern und Bindestrichen).')
        if not _plain(base / SERIES_DIR / sid / 'series.yml', base):
            raise LevelError(f'Serie {sid} gibt es nicht.')
    import team
    if team.team(config):
        if not by:
            raise LevelError('Mit Team-Liste muss angegeben werden, wer schreibt (--by <github-login>).')
        info = team.role(base, config, by)
        if not info['approve']:
            raise LevelError(f'{by} ({info["role_text"]}) darf Quellen der Ebene {LEVEL_DE[level]} nicht ändern; '
                             'nur Eigentümer und Freigabeberechtigte (#455).')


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


def problems(base, config=None, series_id=None):
    """(Fehler, Hinweise) zu den Quell- und Belegdateien aller eingeschalteten Ebenen (Buch; Serie; Bibliothek nur mit
    `sources.use_library`); ohne Dateien beides leer. Eine Kennung auf mehreren Ebenen: gleicher Inhalt = Hinweis, verschiedener Inhalt = Fehler."""
    base = Path(base)
    if config is None:
        config = load_config(base)
    errors, hints = [], []
    res = resolve(base, config, series_id)
    known_sections = section_ids(config) if config else None
    belege_seen = {}
    for level in res['levels']:
        errors += level['errors']
        slabel, blabel = level['labels'][SOURCES_FILE], level['labels'][BELEGE_FILE]
        ids = set()
        for ref in level['refs']:
            rid = ref.get('id')
            if rid in ids:
                errors.append(f'{slabel}: Kennung {rid} kommt mehrfach vor')
            ids.add(rid)
            gw = ref.get('gw') or {}
            kind = kind_of(ref)
            lic = str(gw.get('license') or '')
            if kind in LEGAL_KINDS and not (gw.get('license') and gw.get('attribution')):
                errors.append(f'{slabel}: {rid} ({kind}) braucht gw.license und gw.attribution')
            elif re.search(r'(?i)(^|[\s-])BY($|[\s-])', lic) and not gw.get('attribution'):
                errors.append(f'{slabel}: {rid} hat die Lizenz „{lic}“ und braucht gw.attribution (Namensnennung)')
            if kind in LEGAL_KINDS and not gw.get('version_date'):
                hints.append(f'{rid}: Fassung vom (gw.version_date) fehlt; für Normen und Entscheidungen angeben')
        seen = set()
        for b in level['belege']:
            bid = b.get('id')
            if bid in seen:
                errors.append(f'{blabel}: Beleg {bid} kommt mehrfach vor')
            seen.add(bid)
            if bid in belege_seen and belege_seen[bid] != level['name']:
                hints.append(f'Beleg {bid} steht auf {LEVEL_DE[belege_seen[bid]]} und {LEVEL_DE[level["name"]]}; Kennungen der Belege je Ebene verschieden wählen')
            belege_seen.setdefault(bid, level['name'])
            if b.get('src') not in res['ids']:
                errors.append(f'{blabel}: Beleg {bid} verweist auf unbekannte Quelle {b.get("src")}')
            for sec in b.get('sections') or []:
                if level['name'] == 'book' and known_sections is not None and sec not in known_sections:
                    errors.append(f'{blabel}: Beleg {bid} nennt unbekannten Abschnitt {sec}')
    for c in res['conflicts']:
        pair = f'{LEVEL_DE[c["winner"]]} und {LEVEL_DE[c["other"]]}'
        if c['same']:
            hints.append(f'Kennung {c["id"]} steht auf {pair} (gleicher Inhalt); die höhere Ebene gilt')
        else:
            errors.append(f'Kennung {c["id"]} steht auf {pair} mit verschiedenem Inhalt; es gilt {LEVEL_DE[c["winner"]]}, eine der beiden umbenennen')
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
    res = resolve(base, config)
    known = {i for i in res['ids']}
    where = 'sources/sources.yml' if len(res['levels']) == 1 else 'den Quellen der eingeschalteten Ebenen (' + ', '.join(LEVEL_DE[x['name']] for x in res['levels']) + ')'
    errors, hints = [], []
    for name, path in manuscript_files(base, config):
        if not path.is_file():
            continue
        for key, line in citations(path.read_text(encoding='utf-8')):
            if key.startswith('src-'):
                if key not in known:
                    errors.append(f'{name}, Zeile {line}: Zitat @{key} hat keine Quelle in {where}')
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
    config = load_config(base)
    res = resolve(base, config)
    errors, hints = problems(base, config)
    e2, h2 = manuscript_problems(base, config)
    errors, hints = errors + e2, hints + h2
    for e in errors:
        print(f'✗ {e}')
    for h in hints:
        print(f'⚠ {h}')
    if not errors and not hints:
        more = '' if len(res['levels']) == 1 else ' (Ebenen: ' + ', '.join(LEVEL_DE[x['name']] for x in res['levels']) + ')'
        print(f'✓ {len(res["refs"])} Quellen, {sum(len(x["belege"]) for x in res["levels"])} Belege, keine Auffälligkeiten{more}')
    return 1 if errors else 0


# ---------- Treffer als Quelle (#709, K4) ----------

EINGANG_FILE = 'eingang.yml'
CAND_STATUS = ('proposed', 'accepted', 'rejected')
HIT_KEYS = ('title', 'url', 'snippet', 'date', 'kind', 'license', 'attribution', 'version_date', 'ids', 'origin')


def eingang_path(base):
    return Path(base) / DIR / EINGANG_FILE


def load_eingang(base):
    data = _read(eingang_path(base), base)
    return list(data.get('candidates') or []) if isinstance(data, dict) else []


def save_eingang(base, candidates):
    return _write(Path(base), eingang_path(base), _dump({'candidates': candidates}))


def read_hits(base, run):
    """Treffer eines Recherchelaufs: `run` ist `run-NNN.md` oder `treffer-NNN.yml` im Buch. → (Pfad relativ zum Buch, Datum, Treffer).
    ValueError mit verständlicher Meldung, wenn die Datei fehlt, außerhalb des Buchs liegt oder keine maschinenlesbaren Treffer hat."""
    base = Path(base).resolve()
    path = Path(run)
    path = (path if path.is_absolute() else base / path)
    name = path.name
    if re.fullmatch(r'run-\d{3,}\.md', name):
        path = path.with_name(name.replace('run-', 'treffer-')[:-3] + '.yml')
    elif not re.fullmatch(r'treffer-\d{3,}\.yml', name):
        raise ValueError('--from-run erwartet einen Recherchelauf (run-NNN.md oder treffer-NNN.yml).')
    resolved = Path(os.path.abspath(path))
    if os.path.commonpath([str(resolved), str(base)]) != str(base):
        raise ValueError('Der Recherchelauf liegt außerhalb des Buchs.')
    if not _plain(resolved, base):
        raise ValueError(f'{resolved.name}: keine maschinenlesbaren Treffer vorhanden (nur Fundlisten der Action „Recherche“ ab dieser Version '
                         'schreiben sie); Quellen dann mit `add` anlegen.')
    data = yaml.safe_load(resolved.read_text(encoding='utf-8'))
    hits = [h for h in (data.get('hits') or []) if isinstance(h, dict) and h.get('url')] if isinstance(data, dict) else []
    return resolved.relative_to(base).as_posix(), str((data or {}).get('date') or ''), hits


def next_cand_id(candidates):
    nums = [int(m.group(1)) for c in candidates if (m := re.match(r'^cand-(\d+)$', str(c.get('id', ''))))]
    return f'cand-{(max(nums) if nums else 0) + 1:04d}'


def propose_candidates(existing, run_rel, date, hits, taken_urls=()):
    """Neue Kandidaten (Status `proposed`) aus Treffern; Treffer, deren Adresse schon Kandidat oder Quelle ist, entfallen.
    → (neue Kandidaten, übersprungene Titel)."""
    seen = {_url_key(c.get('hit', {}).get('url')) for c in existing} | {_url_key(u) for u in taken_urls}
    out, skipped = [], []
    for hit in hits:
        key = _url_key(hit.get('url'))
        if key in seen:
            skipped.append(str(hit.get('title') or hit.get('url')))
            continue
        seen.add(key)
        clean = {k: hit[k] for k in HIT_KEYS if hit.get(k) not in (None, '', {})}
        out.append({'id': next_cand_id(existing + out), 'status': 'proposed', 'run': run_rel, 'found': date, 'hit': clean})
    return out, skipped


def _url_key(url):
    return str(url or '').strip().rstrip('/').lower().split('#')[0]


def reference_from_hit(hit, accessed=''):
    """Entwurf eines Quelleneintrags (ohne Kennung) aus einem Treffer. Normen aus dem RIS über `search_ris.to_csl`; Lizenz, Namensnennung,
    Fassung und Kennungen stehen unter `gw`."""
    origin, ids = hit.get('origin') or '', hit.get('ids') or {}
    if origin == 'ris':
        import search_ris
        ref = search_ris.to_csl(hit)
    else:
        kind = hit.get('kind') or 'web'
        ref = {'type': {'encyclopedia': 'entry-encyclopedia', 'entity': 'dataset'}.get(kind, 'webpage'), 'title': hit.get('title') or hit.get('url'),
               'URL': hit.get('url')}
        if origin in ('wikipedia', 'wikidata'):
            ref['container-title'] = 'Wikipedia' if origin == 'wikipedia' else 'Wikidata'
            ref['publisher'] = 'Wikimedia Foundation'
        gw = {'kind': {'norm': 'norm', 'decision': 'decision', 'decree': 'decree', 'book': 'book'}.get(kind, 'web')}
        for key, value in (('version_date', hit.get('version_date')), ('license', hit.get('license')), ('attribution', hit.get('attribution'))):
            if value:
                gw[key] = value
        ref['gw'] = gw
    if ids.get('wikidata') and origin != 'ris':
        ref.setdefault('note', f'Wikidata {ids["wikidata"]}' + (f', Revision {ids["revision"]}' if ids.get('revision') else ''))
    day = _date(accessed) if accessed else ''
    if day:
        y, m, d = map(int, day.split('-'))
        ref['accessed'] = {'date-parts': [[y, m, d]]}
    return ref


def accept_candidate(cand, taken, short=''):
    """Quelle aus einem Kandidaten → (Quelleneintrag mit Kennung, Meldungen). ValueError, wenn der Kandidat nicht `proposed` ist oder bei Normen
    Lizenz und Namensnennung fehlen."""
    if cand.get('status') != 'proposed':
        raise ValueError(f'{cand.get("id")}: Status ist {cand.get("status")}, nur „proposed“ lässt sich übernehmen.')
    ref = reference_from_hit(cand.get('hit') or {}, cand.get('found') or '')
    gw = ref.get('gw') or {}
    if gw.get('kind') in LEGAL_KINDS and not (gw.get('license') and gw.get('attribution')):
        raise ValueError(f'{cand["id"]}: {gw["kind"]} braucht Lizenz und Namensnennung; Quelle mit `add` von Hand anlegen.')
    ref = {'id': make_id(gw.get('kind') or 'web', short or short_of(ref), year_of(ref), taken), **ref}
    return ref


def cmd_propose(base, a):
    run_rel, date, hits = read_hits(base, a.from_run)
    config = load_config(base)
    check_shared_write(base, config, 'book')
    existing = load_eingang(base)
    taken = [r.get('URL') for r in resolve(base, config)['refs']]
    new, skipped = propose_candidates(existing, run_rel, date, hits, taken)
    for c in new:
        print(f'+ {c["id"]} {c["hit"].get("title")} ({c["hit"].get("origin", "")})' + (f' – {c["hit"]["license"]}' if c['hit'].get('license') else ''))
    for s in skipped:
        print(f'· schon vorhanden: {s}')
    if not new:
        print('Keine neuen Kandidaten.')
        return 0
    save_eingang(base, existing + new)
    print(f'✓ {len(new)} Kandidaten in {eingang_path(base).relative_to(base).as_posix()} (Status proposed). Übernehmen je Quelle erst nach Bestätigung '
          'des Benutzers: sources.py <buch> accept <cand-…> --confirm')
    return 0


def cmd_eingang(base, a):
    cands = load_eingang(base)
    if a.json:
        print(json.dumps(cands, ensure_ascii=False, indent=1))
        return 0
    for c in cands:
        h = c.get('hit') or {}
        print(f'{c.get("id")} [{c.get("status")}] {h.get("title")} – {h.get("url")}' + (f' – {h["license"]}' if h.get('license') else '')
              + (f' → {c["src"]}' if c.get('src') else ''))
    if not cands:
        print('Keine Kandidaten.')
    return 0


def cmd_decide(base, a):
    config = load_config(base)
    check_shared_write(base, config, 'book')
    cands = load_eingang(base)
    cand = next((c for c in cands if c.get('id') == a.id), None)
    if not cand:
        print(f'Kandidat {a.id} nicht gefunden.')
        return 1
    if a.cmd == 'reject':
        if cand.get('status') != 'proposed':
            print(f'{a.id}: Status ist {cand.get("status")}.')
            return 1
        cand['status'] = 'rejected'
        save_eingang(base, cands)
        print(f'✓ {a.id} verworfen')
        return 0
    if not a.confirm:
        print('✗ Übernahme nur mit --confirm, nachdem der Benutzer diese Quelle ausdrücklich bestätigt hat (nie automatisch, nie je Sammlung).')
        return 1
    res = resolve(base, config)
    own = load_sources(base)
    taken = {r.get('id') for r in res['refs']} | {r.get('id') for r in own}
    ref = accept_candidate(cand, taken, a.short or '')
    errors = _schema_errors(validator('sources.schema.json'), {'references': [ref]}, 'Quelle')
    if errors:
        print('\n'.join(f'✗ {e}' for e in errors))
        return 1
    save_sources(base, own + [ref])
    cand['status'], cand['src'] = 'accepted', ref['id']
    save_eingang(base, cands)
    print(f'✓ {summary_line(ref)} (aus {a.id})')
    return 0


def summary_line(ref, origin=None):
    tag = ''
    if origin and origin['level'] != 'book':
        tag = f' [{LEVEL_DE[origin["level"]]}' + (f': {origin["series"]}' if origin.get('series') else '') + ']'
    return f'{ref["id"]} ({ref.get("type")}) {ref.get("title")}' + (f' – {year_of(ref)}' if year_of(ref) else '') + tag


def main(argv=None):
    ap = argparse.ArgumentParser(description='Quellenverzeichnis und Belege eines Buchs (#789).')
    ap.add_argument('base')
    sub = ap.add_subparsers(dest='cmd', required=True)

    def where(p, write):
        """Ebene wählen: beim Schreiben Buch (Vorgabe), Serie oder Bibliothek; beim Lesen zusätzlich alle (Vorgabe)."""
        p.add_argument('--level', choices=LEVELS if write else ('all',) + LEVELS, default='book' if write else 'all')
        p.add_argument('--series', help='Kennung der Serie (Ebene Serie)')
        if write:
            p.add_argument('--by', help='GitHub-Login (mit Team-Liste Pflicht bei Serie und Bibliothek, #455)')
        return p

    add = where(sub.add_parser('add'), True)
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
    ls = where(sub.add_parser('list'), False)
    ls.add_argument('--json', action='store_true')
    show = where(sub.add_parser('show'), False)
    show.add_argument('id')
    sub.add_parser('check')
    ba = where(sub.add_parser('beleg-add'), True)
    ba.add_argument('--src', required=True)
    ba.add_argument('--claim', required=True)
    ba.add_argument('--locator')
    ba.add_argument('--certainty', choices=CERTAINTY)
    ba.add_argument('--section', action='append')
    ba.add_argument('--id')
    bl = where(sub.add_parser('belege'), False)
    bl.add_argument('--src')
    bl.add_argument('--json', action='store_true')
    imp = where(sub.add_parser('import'), True)
    imp.add_argument('file')
    imp.add_argument('--format', choices=['bibtex', 'biblatex', 'ris', 'csljson', 'yaml'])
    imp.add_argument('--apply', action='store_true')
    prop = sub.add_parser('propose')
    prop.add_argument('--from-run', dest='from_run', required=True)
    eing = sub.add_parser('eingang')
    eing.add_argument('--json', action='store_true')
    acc = sub.add_parser('accept')
    acc.add_argument('id')
    acc.add_argument('--confirm', action='store_true')
    acc.add_argument('--short')
    rej = sub.add_parser('reject')
    rej.add_argument('id')
    a = ap.parse_args(argv)
    base = Path(a.base)
    try:
        if a.cmd == 'check':
            return cmd_check(base)
        if a.cmd == 'propose':
            return cmd_propose(base, a)
        if a.cmd == 'eingang':
            return cmd_eingang(base, a)
        if a.cmd in ('accept', 'reject'):
            return cmd_decide(base, a)
        config = load_config(base)
        level, sid = getattr(a, 'level', 'book'), getattr(a, 'series', None)
        res = resolve(base, config, sid if is_library_root(base, config) else None)
        shown = [x for x in res['levels'] if level in ('all', x['name'])]
        if a.cmd == 'list':
            refs = [(r, origin_of(res, r.get('id'))) for x in shown for r in x['refs']]
            print(json.dumps([r for r, _ in refs], ensure_ascii=False, indent=1) if a.json else
                  '\n'.join(summary_line(r, o) for r, o in refs) or 'Keine Quellen.')
            return 0
        if a.cmd == 'show':
            hit = [(r, x) for x in shown for r in x['refs'] if r.get('id') == a.id]
            if not hit:
                print(f'Quelle {a.id} nicht gefunden.')
                return 1
            ref, lv = hit[0]
            if lv['name'] != 'book':
                print(f'# Ebene: {LEVEL_DE[lv["name"]]} ({lv["labels"][SOURCES_FILE]})')
            print(_dump(ref).rstrip())
            return 0
        if a.cmd == 'belege':
            rows = [b for x in shown for b in x['belege'] if not a.src or b.get('src') == a.src]
            print(json.dumps(rows, ensure_ascii=False, indent=1) if a.json else
                  '\n'.join(f'{b["id"]} → {b["src"]}' + (f', {b["locator"]}' if b.get('locator') else '') + f': {b.get("claim")}' for b in rows)
                  or 'Keine Belege.')
            return 0
        check_shared_write(base, config, level, sid, a.by)           # Serie und Bibliothek: nur Standard-Branch, nur berechtigt (#455)
        own = load_sources(base, level, sid)
        visible = res['refs']                                         # Kennungen aller sichtbaren Ebenen, nicht nur der eigenen
        taken = {r.get('id') for r in visible} | {r.get('id') for r in own}
        if a.cmd == 'add':
            ref = build_reference(a, taken)
            if ref['id'] in taken:
                known = origin_of(res, ref['id'])
                print(f'Kennung {ref["id"]} gibt es schon' + (f' (Ebene {LEVEL_DE[known["level"]]})' if known else '') + '.')
                return 1
            errors = _schema_errors(validator('sources.schema.json'), {'references': [ref]}, 'Quelle')
            if errors:
                print('\n'.join(f'✗ {e}' for e in errors))
                return 1
            save_sources(base, own + [ref], level, sid)
            print(f'✓ {summary_line(ref)}' + ('' if level == 'book' else f' [{LEVEL_DE[level]}' + (f': {sid}' if sid else '') + ']'))
            kind = ref['gw']['kind']
            if kind in LEGAL_KINDS and not (ref['gw'].get('license') and ref['gw'].get('attribution')):
                print(f'⚠ {kind}: gw.license und gw.attribution nachtragen (Pflicht)')
            return 0
        if a.cmd == 'beleg-add':
            belege = load_belege(base, level, sid)
            if a.src not in {r.get('id') for r in visible}:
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
            save_belege(base, belege + [beleg], level, sid)
            print(f'✓ {beleg["id"]}: {beleg["claim"]} → {beleg["src"]}')
            return 0
        if a.cmd == 'import':
            fmt, entries, losses = read_import(a.file, a.format)
            new, skipped = plan_import(entries, visible + [r for r in own if r.get('id') not in {v.get('id') for v in visible}])
            errors = _schema_errors(validator('sources.schema.json'), {'references': new}, 'Import')
            print(f'{len(entries)} Einträge gelesen ({fmt}): {len(new)} neu, {len(skipped)} übersprungen')
            for r in new:
                print(f'  + {summary_line(r)}')
            for s_ in skipped:
                print(f'  · {s_}')
            for n in losses:
                print(f'  ⚠ Verlust: {n}')
            for e in errors:
                print(f'  ✗ {e}')
            if errors:
                return 1
            if not a.apply:
                print('Nichts geschrieben; zum Übernehmen mit --apply wiederholen.')
                return 0
            save_sources(base, own + new, level, sid)
            print(f'✓ {len(new)} Quellen in {paths(base, level, sid)[0].relative_to(base).as_posix()} übernommen')
            return 0
    except (ValueError, SystemExit) as e:
        if isinstance(e, SystemExit) and not isinstance(e.code, str):
            raise
        print(f'✗ {e}' if isinstance(e, ValueError) else str(e.code))
        return 1
    return 2


if __name__ == '__main__':
    sys.exit(main())
