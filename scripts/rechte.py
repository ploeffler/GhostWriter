#!/usr/bin/env python3
"""Rechte-Prüfung vor der Auflage (#650).

  python3 scripts/rechte.py <buch> check [--json] [--strict]

Prüft Hinweise auf mögliche Rechtefragen bei echten Personen, Zitaten, Liedtexten, Marken, Fotos und
Abbildungen. Grundlage sind die optionalen Felder in `sources/belege.yml` (`use`, `quoted_chars`,
`rights`), das optionale Register `rechte.yml`, die Metadaten der Referenzbilder und Illustrationen
sowie die Einverständnisangaben verwendeter Anekdoten.

Das ist **keine Rechtsberatung**: Die Prüfung nennt mögliche Probleme und lässt die Entscheidung beim
Autor. Befunde sind standardmäßig Hinweise und sperren die Auflage nicht. Mit `rights.block: true`
sperren Befunde der Stufe „hoch“ die Auflage; `--strict` macht sie für diesen Aufruf zum Fehler.
"""
import argparse
import json
import sys
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))

FILE = 'rechte.yml'
SEVERITIES = ('hoch', 'mittel', 'hinweis')
DEFAULT_QUOTE_CHARS = 300


def _config(base):
    try:
        data = yaml.safe_load((Path(base) / 'ghostwriter.yml').read_text(encoding='utf-8'))
        return data if isinstance(data, dict) else {}
    except (OSError, yaml.YAMLError):
        return {}


def _settings(config):
    r = (config or {}).get('rights') or {}
    try:
        quote_chars = int(r.get('quote_chars') or DEFAULT_QUOTE_CHARS)
    except (TypeError, ValueError):
        quote_chars = DEFAULT_QUOTE_CHARS
    return {'block': r.get('block') is True, 'quote_chars': max(1, quote_chars)}


def _finding(severity, code, text, where=''):
    return {'severity': severity, 'code': code, 'text': text, 'where': where}


def _status_findings(label, status, kind, ref, where):
    """Befunde zu einem Rechte-Status; `status` ist unchecked, ok oder permission_needed."""
    if status == 'permission_needed':
        return [_finding('hoch', 'permission_needed', f'{label}: Genehmigung nötig; vor der Auflage klären.', where)]
    if status == 'unchecked':
        severity = 'hoch' if kind == 'lyrics' else 'mittel'
        return [_finding(severity, 'unchecked', f'{label}: Rechte ungeprüft; Entscheidung beim Autor.', where)]
    if status == 'ok' and not (ref or '').strip():
        return [_finding('hinweis', 'missing_ref', f'{label}: Rechte als geklärt markiert, aber Beleg (ref) fehlt.', where)]
    return []


def _quote_findings(label, kind, quoted_chars, quote_chars, where):
    if kind not in ('quote', 'lyrics'):
        return []
    if not isinstance(quoted_chars, int):
        return [_finding('hinweis', 'missing_chars', f'{label}: Länge des Zitats (quoted_chars) fehlt.', where)]
    if quoted_chars > quote_chars:
        return [_finding('mittel', 'long_quote',
                         f'{label}: {quoted_chars} Zeichen liegen über der Prüfschwelle von {quote_chars}; '
                         'Länge, Quelle und Genehmigung prüfen.', where)]
    return []


def _belege_findings(base, config, settings):
    try:
        import sources
        res = sources.resolve(base, config)
    except Exception:   # noqa: BLE001 – eine kaputte Quellenangabe soll die Rechte-Prüfung nicht verhindern
        return []
    out = []
    for level in res['levels']:
        where = level['labels'][sources.BELEGE_FILE]
        for beleg in level['belege']:
            bid = beleg.get('id') or '(ohne Kennung)'
            rights = beleg.get('rights') if isinstance(beleg.get('rights'), dict) else {}
            status = rights.get('status') or 'unchecked'
            use = beleg.get('use')
            quoted = beleg.get('quoted_chars')
            if not use and not rights and quoted is None:
                continue
            label = f'Beleg {bid} ({beleg.get("src", "ohne Quelle")})'
            out += _status_findings(label, status, use or '', rights.get('ref', ''), where)
            out += _quote_findings(label, use or '', quoted, settings['quote_chars'], where)
            if use == 'image' and status == 'ok' and not (rights.get('ref') or '').strip():
                out.append(_finding('hinweis', 'image_ref', f'{label}: Bildrechte ohne Beleg (ref).', where))
    return out


def _register_findings(base, config, settings):
    path = Path(base) / FILE
    if not path.is_file():
        return []
    try:
        data = yaml.safe_load(path.read_text(encoding='utf-8'))
    except (OSError, yaml.YAMLError) as exc:
        return [_finding('hoch', 'register_unreadable', f'Rechte-Register nicht lesbar: {exc}', FILE)]
    if not isinstance(data, dict):
        return [_finding('hoch', 'register_invalid', 'Rechte-Register muss ein Objekt mit „rechte“ sein.', FILE)]
    schema = json.loads((ROOT / 'schemas' / 'rechte.schema.json').read_text(encoding='utf-8'))
    errors = sorted(Draft202012Validator(schema).iter_errors(data), key=lambda e: list(e.absolute_path))
    if errors:
        return [_finding('hoch', 'register_schema',
                         'Rechte-Register entspricht nicht dem Schema: ' + '; '.join(
                             f'{"/".join(map(str, e.absolute_path)) or "(Wurzel)"}: {e.message}' for e in errors), FILE)]
    out = []
    known_sections = None
    try:
        import sources
        known_sections = sources.section_ids(config)
    except Exception:   # noqa: BLE001 – ohne Gliederung bleibt die Abschnittsprüfung aus
        pass
    for entry in data.get('rechte') or []:
        rid = entry.get('id') or '(ohne Kennung)'
        kind = entry.get('kind') or ''
        status = entry.get('status') or 'unchecked'
        label = f'Rechte-Register {rid} ({kind})'
        out += _status_findings(label, status, kind, entry.get('ref', ''), FILE)
        out += _quote_findings(label, kind, entry.get('quoted_chars'), settings['quote_chars'], FILE)
        if known_sections is not None:
            for sec in entry.get('sections') or []:
                if sec not in known_sections:
                    out.append(_finding('hinweis', 'unknown_section', f'{label}: Abschnitt {sec} gibt es nicht.', FILE))
    return out


def _image_findings(base, config):
    out = []
    try:
        import reference_images
        refs = reference_images.all_references(base)
    except Exception:   # noqa: BLE001 – defekte Bildmetadaten blockieren die Prüfung nicht
        refs = {}
    for rid, (meta, _path, meta_path) in refs.items():
        if meta.get('status') == 'withdrawn':
            continue
        where = str(meta_path.relative_to(base))
        origin = meta.get('origin') or 'unknown'
        license_info = (meta.get('license') or '').strip()
        consent = (meta.get('consent') or '').strip()
        people = any(link.get('kind') == 'person' for link in meta.get('links') or [])
        unclear = origin in ('unknown', 'provided') or (origin == 'licensed' and not license_info)
        if unclear:
            severity = 'hoch' if meta.get('status') == 'approved' else 'mittel'
            out.append(_finding(severity, 'image_rights',
                                f'Referenzbild {rid}: Herkunft oder Lizenz ungeklärt ({origin}); Rechte prüfen.', where))
        if people and not consent:
            severity = 'hoch' if meta.get('status') == 'approved' else 'mittel'
            out.append(_finding(severity, 'person_consent',
                                f'Referenzbild {rid}: Personenzuordnung ohne Einverständnis (consent).', where))
    try:
        import images
        found = images.all_images(base, config)
    except Exception:   # noqa: BLE001
        found = {}
    for iid, (meta, _path, folder, meta_path) in found.items():
        if meta.get('source') != 'copy':
            continue
        where = str(meta_path.relative_to(base))
        if not (meta.get('credit') or '').strip():
            severity = 'hoch' if meta.get('status') == 'approved' else 'mittel'
            out.append(_finding(severity, 'image_credit',
                                f'Bild {iid}: externer Auftrag ohne Bildnachweis (credit); Urheber und Lizenz prüfen.', where))
    return out


def _anecdote_findings(base):
    try:
        import anekdoten
        entries = anekdoten.entries(base)
        book = anekdoten.book_name(base)
    except Exception as exc:   # noqa: BLE001 – eine kaputte Anekdote soll die Prüfung nicht verhindern
        return [_finding('hinweis', 'anecdotes_unreadable', f'Anekdoten nicht prüfbar: {exc}', 'anekdoten/')]
    out = []
    for entry, rel in entries:
        for use in entry.get('verwendungen') or []:
            if use.get('buch') != book:
                continue
            stand = (use.get('einverstaendnis') or {}).get('stand')
            if use.get('fassung') == 'original' and stand not in ('liegt_vor', 'nicht_noetig'):
                out.append(_finding('hoch', 'anecdote_consent',
                                    f'Anekdote {entry.get("id")} in {use.get("abschnitt")}: Original ohne Einverständnisvermerk.',
                                    rel))
            if entry.get('personen') and use.get('fassung') in ('anonymisiert', 'abgewandelt') and not use.get('ersetzungen'):
                out.append(_finding('hinweis', 'anecdote_names',
                                    f'Anekdote {entry.get("id")} in {use.get("abschnitt")}: Personen genannt, aber keine Ersetzungen.',
                                    rel))
    return out


def findings(base, config=None, include_anecdotes=True):
    """Alle Befunde als Liste von Dicts: severity, code, text, where."""
    base = Path(base)
    config = _config(base) if config is None else config
    settings = _settings(config)
    out = _belege_findings(base, config, settings)
    out += _register_findings(base, config, settings)
    out += _image_findings(base, config)
    if include_anecdotes:
        out += _anecdote_findings(base)
    order = {name: i for i, name in enumerate(SEVERITIES)}
    return sorted(out, key=lambda f: (order.get(f['severity'], 99), f['text']))


def _line(finding):
    where = f' ({finding["where"]})' if finding.get('where') else ''
    return f'[{finding["severity"]}] {finding["text"]}{where}'


def problems(base, config=None):
    """(sperrende, hinweisende) Zeilen. Sperrend nur bei `rights.block: true` und Stufe hoch."""
    config = _config(base) if config is None else config
    blocking = []
    warnings = []
    for finding in findings(base, config):
        line = _line(finding)
        if _settings(config)['block'] and finding['severity'] == 'hoch':
            blocking.append(line)
        else:
            warnings.append(line)
    return blocking, warnings


def warning_lines(base, config=None, include_anecdotes=True):
    """Alle Befunde als Zeilen für Auflage, Probedruck und Prüfung; nie sperrend."""
    return [_line(f) for f in findings(base, config, include_anecdotes=include_anecdotes)]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('project')
    ap.add_argument('cmd', choices=['check'])
    ap.add_argument('--json', action='store_true')
    ap.add_argument('--strict', action='store_true')
    args = ap.parse_args(argv)
    base = Path(args.project)
    try:
        rows = findings(base)
        if args.json:
            print(json.dumps(rows, ensure_ascii=False, indent=2))
        else:
            print('\n'.join(_line(f) for f in rows) or '✓ Keine Rechte-Hinweise.')
        high = [f for f in rows if f['severity'] == 'hoch']
        return 1 if args.strict and high else 0
    except Exception as exc:   # noqa: BLE001 – Fehler verständlich melden
        print(f'Rechte-Prüfung nicht möglich: {exc}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
