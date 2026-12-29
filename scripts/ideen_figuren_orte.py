#!/usr/bin/env python3
"""Ideenwerkzeug, Bereich „Figuren und Orte“ (#1683, Q598): neue Figuren, Orte und Namen als Vorschlag.

Wird von `scripts/ideen.py` eingebunden (Eintrag `figuren_orte`); Aufruf wie bei jedem Bereich:
  python scripts/ideen.py <buch> plan figuren_orte buch
  python scripts/ideen.py <buch> run figuren_orte buch
  python scripts/ideen.py <buch> apply figuren_orte <lauf> <auswahl>

Das Ziel ist das ganze Buch (Wort `buch`). Antwort der KI: `{"ideas": [{title, kind, text}]}` mit `kind`
`figur`, `ort` oder `name`; `title` ist der vorgeschlagene Name, `text` eine Beschreibung in ein bis zwei Sätzen.

Übernahme erst nach der Auswahl (übernehmen, abwandeln mit eigenem Text, verwerfen):
- `figur` → `characters.apply_suggestions` (neue Figur, Rolle Nebenfigur, `short` aus dem Text; eine bekannte Figur
  bekommt nur leere Felder gefüllt), also dieselbe Schreibstelle wie bei „Figuren vorschlagen“.
- `ort` → `analyze.apply_places` (`story/places.yml`; ein bekannter Ort wird nur ergänzt). Koordinaten werden nie
  erfunden: ein neuer Ort hat keine `position`.
- `name` ist ein reiner Namensvorschlag ohne Ziel; er wird nicht gespeichert, die Antwort nennt ihn nur.
Der Kontext nennt die vorhandenen Figuren und Orte, damit nichts doppelt vorgeschlagen wird; Figuren und Orte anderer
Bücher der Bibliothek kommen nie hinein (Grundregel), Serienwissen nur bis zum Band des Buchs.
"""
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ideen  # noqa: E402
import analyze  # noqa: E402
from render_view import character_file, character_items  # noqa: E402

SYSTEM = """Du bist Ideengeber für ein Buch. Du bekommst Buchprofil, Stil, die vorhandenen Figuren und Orte und gegebenenfalls Serienwissen.
Schlage 5 bis 10 neue Figuren, Orte oder Namen vor, die zu Buch und Serie passen. Antworte nur als JSON:
{"ideas": [{"title": "vorgeschlagener Name", "kind": "figur|ort|name", "text": "ein bis zwei Sätze: wer oder was es ist und wozu es dem Buch dient"}]}
Regeln: Es sind Vorschläge, keine Entscheidungen. Nichts vorschlagen, was es schon gibt (siehe Liste), auch nicht unter anderem
Namen. Keine Namen oder Orte aus anderen Büchern, keine realen Personen. Kein Widerspruch zu den vorhandenen Figuren und Vorbänden.
Das Serienwissen ist ein fremdes Sachbuch: nur sinngemäß nutzen, nichts wörtlich übernehmen, nichts aus Bänden nach diesem Buch.
Keine Texte anderer Autoren, kein Pathos, keine Floskeln. Keine Koordinaten angeben."""


def known_places(base):
    path = Path(base) / 'story' / 'places.yml'
    if not path.is_file():
        return []
    try:
        data = yaml.safe_load(path.read_text(encoding='utf-8')) or {}
    except yaml.YAMLError:
        return []
    return [p for p in (data.get('places') or []) if isinstance(p, dict) and p.get('name')]


def known_context(base, config):
    lines = ['## Vorhandene Figuren', '']
    chars = list(character_items(config))
    for c in chars:
        short = ''
        try:
            short = str(character_file(Path(base), c)[0].get('short') or '').strip()
        except (OSError, KeyError, yaml.YAMLError):
            pass
        lines.append(f'- {c["name"]}' + (f': {short}' if short else ''))
    if not chars:
        lines.append('- noch keine')
    lines += ['', '## Vorhandene Orte', '']
    places = known_places(base)
    for p in places:
        lines.append(f'- {p["name"]}' + (f': {str(p.get("short") or "").strip()}' if p.get('short') else ''))
    if not places:
        lines.append('- noch keine')
    return '\n'.join(lines) + '\n'


def context(base, config, target):
    notes = []
    parts = [ideen.profile_context(config), ideen.style_context(base, config), known_context(base, config),
             ideen.series_context(base, config, ' '.join(str(config.get('project', {}).get(k) or '') for k in
                                                          ('title', 'description_short', 'description')), notes),
             '## Regeln gegen KI-typische Muster\n\n' + (analyze.ai_patterns_prompt(config) or '')]
    return '\n'.join(p for p in parts if p).strip() + '\n', notes


def apply(base, config, data, picks):
    """Gewählte Figuren und Orte schreiben; `name`-Ideen und verworfene bleiben ohne Wirkung. → [Dateien]"""
    import characters
    base = Path(base)
    chosen = [p for p in picks if p['action'] in ('uebernehmen', 'abwandeln')]

    def short(p):
        return p['value'] if p['action'] == 'abwandeln' else p['idea']['text']

    figures = [{'name': p['idea']['title'], 'role': 'supporting', 'short': short(p)} for p in chosen
               if p['idea'].get('kind') == 'figur']
    places = [p for p in chosen if p['idea'].get('kind') == 'ort']
    changed = []
    if figures:
        result = characters.apply_suggestions(base, {'items': figures})
        _, cfg = ideen.load(base)
        for name in result['created'] + result['updated']:
            item = next((c for c in character_items(cfg) if c['name'] == name), None)
            if item and item['path'] not in changed:
                changed.append(item['path'])
        if result['created'] and 'ghostwriter.yml' not in changed:
            changed.append('ghostwriter.yml')
    if places:
        items = [{'name': p['idea']['title'], 'short': short(p)} for p in places]
        _, cfg = ideen.load(base)
        changed += analyze.apply_places(base, cfg, {'items': items}, [{'index': i} for i in range(len(items))])
    return changed


ideen.register('figuren_orte', 'Figuren und Orte', SYSTEM, context, apply, output_tokens=1500, target_label='Buch')
