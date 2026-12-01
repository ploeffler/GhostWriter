#!/usr/bin/env python3
"""Ortsverweise im Text (Q33, #707): `[](ort:pl-…)` verweist aus einem Unterabschnitt auf einen Ort aus story/places.yml.

Schreibweise: ein Verweis mit leerem Linktext und dem Ziel `ort:<id>`, etwa `[](ort:pl-triest)`. Der Verweis steht nie im Buchtext:
Beim Buchbau wird er entfernt oder (Einstellung `structure.place_coordinates: confirmed`) durch die Koordinaten des Orts ersetzt,
aber nur, wenn der Autor die Position bestätigt hat (`position.source: confirmed`). Eine Plugin-Stelle `coordinates` (plugin.yml → hooks)
kann die Schreibweise bestimmen; ohne sie gilt „45° 39′ N, 13° 46′ E“ (Dezimalgrad auf Minuten gerundet).

Prüfung: unbekannter Ort ist ein Fehler, mit Feingliederung (`structure.subsections`) höchstens ein Ort je Unterabschnitt.

Aufruf: python scripts/place_refs.py <projektordner>   Fehler ausgeben (nur lesend)
"""
import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))

REF = re.compile(r'\[\]\(ort:([^)\s]*)\)')
CODE = re.compile(r'(?s)```.*?```|~~~.*?~~~|`[^`\n]*`|<!--.*?-->')
SETTINGS = ('off', 'confirmed')


def _mask(text):
    """Text mit unkenntlich gemachtem Code (gleiche Länge), damit Verweise in Beispielen nicht zählen."""
    return CODE.sub(lambda m: re.sub(r'[^\n]', ' ', m.group(0)), text or '')


def find(text):
    """[(Ort-ID, Beginn, Ende, Zeile)] der Ortsverweise im Text (ohne Code)."""
    masked = _mask(text)
    return [(m.group(1), m.start(), m.end(), masked.count('\n', 0, m.start()) + 1) for m in REF.finditer(masked)]


def load_places(base):
    path = Path(base) / 'story' / 'places.yml'
    if not path.is_file():
        return {}
    data = yaml.safe_load(path.read_text(encoding='utf-8')) or {}
    return {p.get('id'): p for p in data.get('places') or [] if isinstance(p, dict) and p.get('id')}


def setting(config):
    return ((config or {}).get('structure') or {}).get('place_coordinates') or 'off'


def problems(base, config, texts=None):
    """Fehler zu Ortsverweisen. `texts`: [(Fundstelle, Markdown)]; ohne Angabe das Manuskript."""
    base = Path(base)
    if texts is None:
        import sources
        texts = [(name, p.read_text(encoding='utf-8')) for name, p in sources.manuscript_files(base, config) if p.is_file()]
    if not any('](ort:' in t for _, t in texts):
        return []
    import images
    places = load_places(base)
    subs = images.subsections_enabled(config)
    errors = []
    for where, md in texts:
        for pid, _, _, line in find(md):
            if pid not in places:
                errors.append(f'{where}, Zeile {line}: Ort „{pid}“ gibt es nicht in story/places.yml')
        if subs:
            for title, unit in images.subsection_units(md):
                ids = [r[0] for r in find(unit)]
                if len(ids) > 1:
                    name = f'Unterabschnitt „{title}“' if title else 'vor dem ersten Unterabschnitt'
                    errors.append(f'{where}, {name}: {len(ids)} Orte, erlaubt ist einer ({", ".join(ids)})')
    return errors


def default_format(position):
    """„45° 39′ N, 13° 46′ E“ aus Dezimalgrad."""
    def part(value, plus, minus):
        hemi, value = (plus if value >= 0 else minus), abs(value)
        deg = int(value)
        minutes = round((value - deg) * 60)
        if minutes == 60:
            deg, minutes = deg + 1, 0
        return f'{deg}° {minutes:02d}′ {hemi}'
    return f'{part(position["lat"], "N", "S")}, {part(position["lon"], "E", "W")}'


def printable(place):
    """Position, die gedruckt werden darf: nur vom Autor bestätigte."""
    pos = (place or {}).get('position')
    return pos if isinstance(pos, dict) and pos.get('source') == 'confirmed' else None


def expand(text, ctx, findings=None):
    """Ortsverweise im Text für den Buchbau: ohne Einstellung entfernt, mit `confirmed` durch die Koordinaten bestätigter Orte ersetzt.
    `ctx`: blocks.context(...). Gibt den neuen Text zurück; Meldungen (Hook-Fehler) kommen in `findings`."""
    if '](ort:' not in (text or ''):
        return text
    refs = find(text)
    if not refs:
        return text
    base, config = ctx['base'], ctx['config']
    texts = {}
    if setting(config) == 'confirmed':
        places = load_places(base)
        shown = {pid: printable(places.get(pid)) for pid, *_ in refs}
        shown = {k: v for k, v in shown.items() if v}
        texts = {k: default_format(v) for k, v in shown.items()}
        texts.update(_hook_formats(base, shown, ctx.get('lang') or 'de', findings))
    out, pos = [], 0
    for pid, start, end, _ in refs:
        out.append(text[pos:start])
        out.append(texts.get(pid, ''))
        pos = end
    out.append(text[pos:])
    return ''.join(out)


def _hook_formats(base, shown, language, findings):
    """Schreibweise der Koordinaten aus der Plugin-Stelle `coordinates`: {id: Text}. Hook-Fehler sind Meldungen, nie Abbruch."""
    if not shown:
        return {}
    import blocks
    result = {}
    for _, name, folder, script in blocks._hooks(base, 'coordinates'):
        payload = {'hook': 'coordinates', 'language': language,
                   'places': [{'id': k, 'lat': v['lat'], 'lon': v['lon'], 'accuracy': v.get('accuracy'),
                               'accuracy_unit': v.get('accuracy_unit')} for k, v in shown.items()]}
        out, error = blocks.run_script(folder, script, payload, base, name)
        try:
            if error:
                raise ValueError(error)
            data = json.loads(out or '{}')
            if not isinstance(data, dict) or not all(isinstance(k, str) and isinstance(v, str) and '\n' not in v for k, v in data.items()):
                raise ValueError('Ausgabe muss {Ort-ID: Text} mit einzeiligen Texten sein')
        except ValueError as exc:
            if findings is not None:
                findings.append(f'Plugin {name}: Hook coordinates: {exc}; Standard-Schreibweise verwendet')
            continue
        result.update({k: v for k, v in data.items() if k in shown})
        break
    return result


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if len(argv) != 1:
        print(__doc__)
        return 2
    base = Path(argv[0])
    config = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
    errors = problems(base, config)
    for e in errors:
        print(f'✗ {e}')
    if not errors:
        print('✓ Ortsverweise in Ordnung')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
