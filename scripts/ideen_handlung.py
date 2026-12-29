#!/usr/bin/env python3
"""Ideenwerkzeug, Bereich „Handlung“ (#1683, Q599): Was-wäre-wenn-Wendungen für das ganze Buch mit ihren Folgen.

Wird von `scripts/ideen.py` eingebunden (Eintrag `handlung`); Aufruf wie bei jedem Bereich:
  python scripts/ideen.py <buch> plan handlung buch
  python scripts/ideen.py <buch> run handlung buch
  python scripts/ideen.py <buch> apply handlung <lauf> <auswahl>

Ziel ist das ganze Buch (Wort `buch`). Antwort der KI: `{"ideas": [{title, kind, text, consequences: [...],
conflicts: [{event, reason}]}]}`; `title` die Wendung, `text` das Was-wäre-wenn, `consequences` die Folgen für Handlung
und Figuren, `conflicts` Stellen der Zeitleiste (`ev-NNN`), mit denen die Wendung kollidieren würde.

Prüfung ohne KI (verify): Ob eine Wendung mit der Zeitleiste kollidiert, sagt allein die KI; geprüft wird nur, dass die
genannte Ereignis-ID in `story/timeline.yml` steht (Zeit und Beschreibung kommen dann aus der Zeitleiste). Unbekannte IDs
entfallen und werden gezählt. Die KI sieht höchstens die ersten 80 Ereignisse; bei mehr steht das im Kostenvoranschlag und
an jeder Wendung. Ohne Zeitleiste steht „ungeprüft“.

Spoilerschutz (#1627): Serienwissen und „Was bisher geschah“ nur bis zum Band des Buchs (`ideen.series_context`).

Übernahme erst nach der Auswahl: Gewählte Wendungen werden in `story/handlung-ideen.yml` vorgemerkt (Status
`vorgemerkt`, mit Folgen und geprüften Konflikten). Das ändert weder Manuskript noch Gliederung noch Zeitleiste; es
ist eine Merkliste für die Planung, keine Buchtatsache.
"""
import datetime
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ideen  # noqa: E402
import analyze  # noqa: E402
from render_view import character_items, chapter_readme  # noqa: E402

MAX_EVENTS = 80
MAX_NOTES = 20
MAX_LIST = 6

SYSTEM = """Du bist Ideengeber für den Handlungsverlauf eines Buchs. Du bekommst Buchprofil, Stil, Kapitel, Figuren, die Zeitleiste
(Ereignisse mit ID) und bekannte Widersprüche und Zeitsprünge.
Schlage 3 bis 6 Was-wäre-wenn-Wendungen für das ganze Buch vor. Antworte nur als JSON:
{"ideas": [{"title": "kurze Wendung", "kind": "wendung", "text": "Was wäre, wenn … (ein bis zwei Sätze)",
 "consequences": ["Folge für Handlung oder Figuren, ein Satz"], "conflicts": [{"event": "ev-003", "reason": "warum die Wendung dazu im Widerspruch stünde"}]}]}
Regeln: Es sind Vorschläge, keine Entscheidungen. Prüfe jede Wendung gegen die Zeitleiste: Nenne in "conflicts" nur Ereignis-IDs,
die in der Liste stehen; gibt es keinen Konflikt, bleibt die Liste leer. Nichts erfinden, was der Zeitleiste oder den Figuren
widerspricht, ohne es unter "conflicts" zu nennen. Das Serienwissen ist ein fremdes Sachbuch: nur sinngemäß nutzen, nichts
wörtlich übernehmen, nichts aus Bänden nach diesem Buch (kein Spoiler). Keine Texte anderer Autoren, kein Pathos, keine Floskeln."""


def read_yaml(path):
    try:
        return (yaml.safe_load(Path(path).read_text(encoding='utf-8')) or {}) if Path(path).is_file() else {}
    except yaml.YAMLError:
        return {}


def read_list_strict(path):
    """Vorhandene Merkliste lesen; ist die Datei beschädigt, abbrechen statt zu überschreiben."""
    if not Path(path).is_file():
        return {}
    try:
        data = yaml.safe_load(Path(path).read_text(encoding='utf-8')) or {}
    except yaml.YAMLError as e:
        raise SystemExit(f'{path}: nicht lesbar ({e.__class__.__name__}); nichts geschrieben. Datei prüfen oder umbenennen.')
    if not isinstance(data, dict) or not isinstance(data.get('ideas', []), list):
        raise SystemExit(f'{path}: unerwarteter Aufbau (erwartet `ideas:` als Liste); nichts geschrieben.')
    return data


def timeline(base):
    data = read_yaml(Path(base) / 'story' / 'timeline.yml')
    return [e for e in data.get('events') or [] if isinstance(e, dict) and e.get('id')], data.get('notes') or []


def chapters_context(base, config):
    lines = ['## Kapitel', '']
    for ci, ch in enumerate(config['structure']['chapters'], start=1):
        _, summary, goal = chapter_readme(Path(base), ch)
        lines.append(f'- Kapitel {ci}: {ch.get("title") or ch["id"]}' + (f': {summary or goal}' if (summary or goal) else ''))
    return '\n'.join(lines) + '\n'


def figures_context(base, config):
    names = [c['name'] for c in character_items(config)]
    return '## Figuren\n\n' + ('\n'.join(f'- {n}' for n in names) if names else '- noch keine') + '\n'


def timeline_context(base):
    events, notes = timeline(base)
    lines = ['## Zeitleiste', '']
    if not events:
        return '\n'.join(lines + ['- noch keine Zeitleiste (Analyse „Zeitleiste“ fehlt): Wendungen bleiben ungeprüft']) + '\n'
    lines += [f'- {e["id"]} ({e.get("when") or "ohne Zeitangabe"}): {e.get("what") or ""}' for e in events[:MAX_EVENTS]]
    if len(events) > MAX_EVENTS:
        lines.append(f'- … {len(events) - MAX_EVENTS} weitere Ereignisse nicht aufgeführt (die KI sieht nur die ersten {MAX_EVENTS} von {len(events)})')
    if notes:
        lines += ['', '## Bekannte Widersprüche und Zeitsprünge', '']
        lines += [f'- {n.get("kind") or "hinweis"}: {n.get("text") or ""}' for n in notes[:MAX_NOTES]]
    return '\n'.join(lines) + '\n'


def context(base, config, target):
    base = Path(base)
    notes = []
    if target not in ('buch', 'book'):
        raise SystemExit('Bereich handlung: Ziel ist das ganze Buch (Wort `buch`)')
    query = ' '.join(str((config.get('project') or {}).get(k) or '') for k in ('title', 'description_short', 'description'))
    parts = [ideen.profile_context(config), ideen.style_context(base, config), chapters_context(base, config),
             figures_context(base, config), timeline_context(base), ideen.series_context(base, config, query, notes),
             '## Regeln gegen KI-typische Muster\n\n' + (analyze.ai_patterns_prompt(config) or '')]
    events = timeline(base)[0]
    if not events:
        notes.append('Keine Zeitleiste: die Wendungen können nicht gegen sie abgeglichen werden.')
    elif len(events) > MAX_EVENTS:
        notes.append(f'Zeitleiste gekürzt: nur die ersten {MAX_EVENTS} von {len(events)} Ereignissen gehen an die KI; '
                     'Konflikte mit den übrigen erkennt sie nicht.')
    return '\n'.join(p for p in parts if p).strip() + '\n', notes


def clean_list(value):
    return [' '.join(str(x).split()) for x in (value if isinstance(value, list) else []) if str(x).strip()][:MAX_LIST]


def verify(answer, base, config):
    """Ideen mit Titel und Text; Folgen bereinigt; Konflikte nur mit Ereignis-ID aus der Zeitleiste. → (ideen, verworfen)"""
    events, _ = timeline(base)
    by_id = {e['id']: e for e in events}
    ideas, dropped = [], 0
    for i in (answer or {}).get('ideas') or []:
        if not isinstance(i, dict):
            dropped += 1
            continue
        title, text = (' '.join(str(i.get(k) or '').split()) for k in ('title', 'text'))
        if not title or not text or len(ideas) >= ideen.MAX_IDEAS:
            dropped += 1
            continue
        conflicts = []
        for c in i.get('conflicts') or []:
            ev = by_id.get(str(c.get('event') if isinstance(c, dict) else c).strip())
            if ev:
                conflicts.append({'event': ev['id'], 'when': ev.get('when') or '', 'what': ev.get('what') or '',
                                  'reason': ' '.join(str(c.get('reason') or '').split()) if isinstance(c, dict) else ''})
            else:
                dropped += 1   # Ereignis nicht in der Zeitleiste: nicht als Befund ausgeben
        ideas.append({'title': title, 'kind': 'wendung', 'text': text, 'consequences': clean_list(i.get('consequences')),
                      'conflicts': conflicts,
                      'checked': (f'von der KI mit der Zeitleiste abgeglichen, Ereignis-IDs geprüft'
                                  + (f' (nur die ersten {MAX_EVENTS} von {len(events)} Ereignissen sichtbar)' if len(events) > MAX_EVENTS else ''))
                      if events else 'ungeprüft (keine Zeitleiste)'})
    return ideas, dropped


def apply(base, config, data, picks):
    """Gewählte Wendungen in story/handlung-ideen.yml vormerken; Manuskript, Gliederung und Zeitleiste bleiben unberührt."""
    chosen = [p for p in picks if p['action'] in ('uebernehmen', 'abwandeln')]
    if not chosen:
        return []
    path = Path(base) / 'story' / 'handlung-ideen.yml'
    have = read_list_strict(path)
    items = have.get('ideas') or []
    now = datetime.datetime.now().astimezone().isoformat(timespec='seconds')
    for p in chosen:
        i = p['idea']
        n = max([int(x['id'][5:]) for x in items if str(x.get('id', '')).startswith('wend-') and str(x['id'][5:]).isdigit()] + [0]) + 1
        items.append({'id': f'wend-{n:03d}', 'title': i['title'], 'text': p['value'] if p['action'] == 'abwandeln' else i['text'],
                      'consequences': i.get('consequences') or [], 'conflicts': i.get('conflicts') or [],
                      'checked': i.get('checked'), 'status': 'vorgemerkt', 'source': f'ideen/handlung/{data["run"]}', 'noted_at': now})
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump({'ideas': items}, allow_unicode=True, sort_keys=False, width=100), encoding='utf-8')
    return [str(path.relative_to(base))]


ideen.register('handlung', 'Handlung (Was-wäre-wenn)', SYSTEM, context, apply, output_tokens=2000, target_label='Buch', verify=verify)
