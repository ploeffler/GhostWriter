#!/usr/bin/env python3
"""Deklarativer PDF-Stilvertrag und lesender Herkunftsbericht (Q146).

Kein Renderer, Netzwerk oder Plugin-Code. Stile werden erst in Q147 vollständig
auf das PDF angewandt. `resolve(book, config, format)` liefert ausschließlich
validierte Werte, Herkunft und den unveränderlichen Quellpin.
"""
import argparse
import copy
import json
import re
import sys
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
SCHEMA = ROOT / 'schemas/pdf-style.schema.json'
FORMATS = ('pdf', 'pdf_print')
PLACEHOLDERS = {'book', 'chapter', 'section', 'page'}


def schema():
    return json.loads(SCHEMA.read_text(encoding='utf-8'))


def validate(value, definition=None):
    doc = schema()
    if definition:
        doc = {'$schema': doc['$schema'], '$defs': doc['$defs'], '$ref': '#/$defs/' + definition}
    errors = sorted(Draft202012Validator(doc).iter_errors(value), key=lambda e: str(list(e.absolute_path)))
    if errors:
        e = errors[0]
        raise ValueError('PDF-Stil: ' + '.'.join(map(str, e.absolute_path)) + ': ' + e.message)
    def walk(v, path=()):
        if isinstance(v, dict):
            for k, item in v.items():
                walk(item, (*path, k))
        elif isinstance(v, list):
            for item in v:
                walk(item, path)
        elif isinstance(v, str) and path and path[-1] in ('text', 'page_format', 'code_format'):
            allowed = {'page'} if path[-1] == 'page_format' else {'chapter_id'} if path[-1] == 'code_format' else PLACEHOLDERS
            tokens = re.findall(r'\{([^{}]*)\}', v)
            remainder = re.sub(r'\{[^{}]*\}', '', v)
            if set(tokens) - allowed or '{' in remainder or '}' in remainder:
                raise ValueError('PDF-Stil: unbekannter Platzhalter in ' + '.'.join(path))
    walk(value)
    return value


def safe_file(folder, relative):
    """Nur existierende gewöhnliche Dateien im Plugin; keine Symlinks im Pfad."""
    folder = Path(folder)
    if not isinstance(relative, str) or not relative or '\\' in relative or '\0' in relative:
        raise ValueError('PDF-Stil: ungültiger Ressourcenpfad')
    rel = Path(relative)
    if rel.is_absolute() or '..' in rel.parts:
        raise ValueError('PDF-Stil: Ressourcenpfad verlässt Plugin')
    target = folder / rel
    if any(p.is_symlink() for p in (folder, target, *target.parents)):
        raise ValueError('PDF-Stil: Symlink als Ressource unzulässig')
    try:
        target.resolve().relative_to(folder.resolve())
    except ValueError:
        raise ValueError('PDF-Stil: Ressourcenpfad verlässt Plugin') from None
    if not target.is_file():
        raise ValueError('PDF-Stil: Ressource fehlt: ' + relative)
    return target


def load_style(folder, relative):
    path = safe_file(folder, relative)
    try:
        value = yaml.safe_load(path.read_text(encoding='utf-8'))
    except (yaml.YAMLError, UnicodeError) as error:
        raise ValueError('PDF-Stil: ungültige Stildatei') from error
    validate(value)
    def resources(v):
        if not isinstance(v, dict):
            return
        for k, item in v.items():
            if k == 'image':
                safe_file(folder, item)
            else:
                resources(item)
    resources(value)
    return value


def _merge(target, update, sources, source, prefix=''):
    for key, value in update.items():
        path = prefix + key
        if isinstance(value, dict):
            if not isinstance(target.get(key), dict):
                target[key] = {}
                for old in list(sources):
                    if old == path or old.startswith(path + '.'):
                        del sources[old]
            _merge(target[key], value, sources, source, path + '.')
        else:
            target[key] = copy.deepcopy(value)
            for old in list(sources):
                if old.startswith(path + '.'):
                    del sources[old]
            sources[path] = source


def native_typesetting(ts, output='pdf'):
    """PDF-Kern-Fußzeilenwerte, ohne Stilrenderer; Formate überschreiben nur einzelne Werte."""
    if output not in FORMATS:
        raise ValueError('PDF-Stil: unbekanntes Ausgabeformat')
    result = copy.deepcopy(ts)
    footer = copy.deepcopy(ts.get('footer') or {})
    validate(footer, 'footer')
    extra = ((ts.get('pdf_formats') or {}).get(output) or {}).get('footer') or {}
    validate(extra, 'footer')
    footer.update(extra)
    if footer:
        result['footer'] = footer
    return result


def resolve(book, config=None, output='pdf'):
    """Plugin → Bibliothek → Serie → Buch → explizite Kernwerte → Buchformat.

    Herkunft pro Blattwert. Unausgewählte Bücher bleiben ohne Stil; eingetragene
    Stil-/Ressourcenfehler sind Fehler, nie ein stiller Wechsel zum Standard.
    """
    import plugins
    import plugin_sync
    book = Path(book)
    if output not in FORMATS:
        raise ValueError('PDF-Stil: unbekanntes Ausgabeformat')
    config = config if config is not None else yaml.safe_load((book / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
    ts = config.get('typesetting') or {}
    layers, selection, selected_source = [], None, None
    # Gemeinsame Stildaten verwenden die bereits geschützte Plugin-Datenauflösung.
    for layer in reversed(plugins.data_layers(book, 'pdf-gestaltung')):
        text = layer['read']('style.yml')
        if text is None:
            continue
        try:
            data = yaml.safe_load(text)
        except yaml.YAMLError as error:
            raise ValueError('PDF-Stil: ungültige style.yml auf Ebene ' + layer['level']) from error
        if not isinstance(data, dict) or set(data) - {'style', 'values', 'formats'}:
            raise ValueError('PDF-Stil: unbekannte Schlüssel in style.yml')
        if 'style' in data:
            validate(data['style'], 'pin')
            selection = data['style']
            selected_source = layer['level']
        validate({'format': 1, 'values': data.get('values', {}), 'formats': data.get('formats', {})})
        layers.append((layer['level'], data))
    # Fehlerhafte Buchpfade dürfen nicht als fehlende Auswahl verschwinden.
    override_path = book / 'plugins/pdf-gestaltung/style.yml'
    if any(p.is_symlink() for p in (override_path, *override_path.parents)):
        raise ValueError('PDF-Stil: verlinkte Buch-Stildaten unzulässig')
    if override_path.exists() and not any(level == 'book' for level, _ in layers):
        raise ValueError('PDF-Stil: Buch-Stildaten vorhanden, aber Plugin fehlt oder unterstützt die Ebene nicht')
    if 'styles' in ts:
        validate(ts['styles'], 'pin')
        selection = ts['styles']
        selected_source = 'typesetting.styles'
    values, sources = {}, {}
    result = {'selected': selection, 'selected_source': selected_source, 'format': output, 'values': values, 'sources': sources, 'notes': []}
    if selection:
        entry = next((e for e in plugins.registry(book) if e['name'] == selection['plugin'] and 'data' in e['kinds']), None)
        if not entry or entry['version'] != selection['version']:
            raise ValueError('PDF-Stil: gewähltes Plugin fehlt, ist ungültig oder hat eine andere Version')
        state = yaml.safe_load(safe_file(book, plugin_sync.STATE).read_text(encoding='utf-8')) or {}
        installed = (state.get('plugins') or {}).get(entry['name']) or {}
        if installed.get('commit') != selection['commit'] or installed.get('version') != selection['version']:
            raise ValueError('PDF-Stil: Quellpin stimmt nicht mit installiertem Plugin überein')
        # Erst alle Pfade prüfen, dann den Fingerabdruck lesen (tree_digest folgt Symlinks).
        for path in entry['folder'].rglob('*'):
            if path.is_symlink():
                raise ValueError('PDF-Stil: verlinkte Plugin-Datei unzulässig')
        if not installed.get('sha256') or plugin_sync.tree_digest(entry['folder']) != installed['sha256']:
            raise ValueError('PDF-Stil: installierte Plugin-Dateien stimmen nicht mit Quellpin überein')
        relative = (entry['data'].get('pdf_styles') or {}).get(selection['style'])
        if not relative:
            raise ValueError('PDF-Stil: Stil fehlt im Plugin-Katalog')
        style = load_style(entry['folder'], relative)
        _merge(values, style['values'], sources, 'plugin')
        _merge(values, (style.get('formats') or {}).get(output, {}), sources, 'plugin.' + output)
        result['notes'].append('Stilvertrag geprüft; vollständige PDF-Stildarstellung folgt mit Q147.')
    for level, data in layers:
        _merge(values, data.get('values', {}), sources, level)
        _merge(values, (data.get('formats') or {}).get(output, {}), sources, level + '.' + output)
    allowed = schema()['$defs']['values']['properties']
    explicit = {k: v for k, v in ts.items() if k in allowed}
    validate(explicit, 'values')
    _merge(values, explicit, sources, 'typesetting')
    extra = ((ts.get('pdf_formats') or {}).get(output) or {})
    validate(extra, 'values')
    _merge(values, extra, sources, 'typesetting.' + output)
    if output == 'pdf_print':
        # Hintergrundwerte gelten ohne ausdrückliche Druckvariante nur am Bildschirm.
        if 'background' in values and not any(k.startswith('background') and '.pdf_print' in source for k, source in sources.items()):
            _merge(values, {'background': False}, sources, 'print-default')
        if 'background' in values.get('colors', {}) and '.pdf_print' not in sources.get('colors.background', ''):
            del values['colors']['background']
            sources.pop('colors.background', None)
    image = (values.get('background') or {}).get('image') if isinstance(values.get('background'), dict) else None
    if image:
        if not selection:
            raise ValueError('PDF-Stil: Bildressource braucht einen ausgewählten Plugin-Pin')
        safe_file(entry['folder'], image)
    if values.get('page_numbers', 'header') == 'header' and values.get('footer'):
        result['notes'].append('Fußzeileneinstellungen haben bei Seitenzahlen im Kopf keine Wirkung.')
    return result


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('book', nargs='?', default='.')
    ap.add_argument('--format', choices=FORMATS, default='pdf')
    args = ap.parse_args()
    try:
        print(json.dumps(resolve(args.book, output=args.format), ensure_ascii=False, indent=2, sort_keys=True))
    except (ValueError, OSError) as error:
        ap.exit(1, str(error) + '\n')


if __name__ == '__main__':
    main()
