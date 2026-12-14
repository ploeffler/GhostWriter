"""Fähigkeits-Matrix der Chat-Clients als Textansicht (#555, Stufe 1).

Die Matrix steht in `templates/clients.yml`; diese Datei liest sie nur. Sie
liefert Markdown für Chats ohne Widget und führt keine Aktion aus.
"""
from functools import lru_cache
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'templates' / 'clients.yml'
ICON = {'available': '✅', 'unavailable': '❌', 'unchecked': '⏳', 'na': '—'}
LEGEND = {
    'de': {'available': 'verfügbar: im Programm umgesetzt und dokumentiert',
           'unavailable': 'nicht verfügbar',
           'unchecked': 'ungeprüft: keine belastbare Aussage, auch keine Unmöglichkeit',
           'na': 'nicht zutreffend'},
    'en': {'available': 'available: implemented in the program and documented',
           'unavailable': 'not available',
           'unchecked': 'unchecked: no reliable statement, and no claim of impossibility either',
           'na': 'not applicable'},
}


def language(value):
    return 'en' if str(value or '').lower().replace('_', '-').split('-')[0] == 'en' else 'de'


def text(value, lang):
    return str((value or {}).get(lang) or (value or {}).get('de') or '')


@lru_cache(maxsize=1)
def data():
    return yaml.safe_load(SOURCE.read_text(encoding='utf-8'))


def matrix(lang):
    """Zeilen der Funktionsmatrix: [(Fähigkeit, [Zustände in Client-Reihenfolge])]."""
    d = data()
    return [(text(cap.get('name'), lang), [cap['states'].get(client['id'], 'na') for client in d['clients']])
            for cap in d['capabilities']]


def text_view(value='de'):
    """Vollständige Markdown-Textfassung; keine Widget-Daten, keine Aktion."""
    lang = language(value)
    d = data()
    t = lambda key: text(d['texts'][key], lang)
    out = [f"# {t('title')}", "",
           f"**{t('status')}:** {d['status_date']} · **{t('version')}:** {d['program_version']}", "",
           t('intro'), "", f"## {t('legend')}", "",
           '| | |', '|---|---|']
    for state in ('available', 'unavailable', 'unchecked', 'na'):
        out.append(f"| {ICON[state]} | {LEGEND[lang][state]} |")
    out += ["", f"## {t('matrix')}", "",
            '| ' + t('capability') + ' | ' + ' | '.join(text(c['name'], lang) for c in d['clients']) + ' |',
            '|' + '---|' * (len(d['clients']) + 1)]
    for name, states in matrix(lang):
        out.append('| ' + name + ' | ' + ' | '.join(ICON.get(state, '—') for state in states) + ' |')
    notes = [(text(cap.get('name'), lang), text(cap.get('note'), lang)) for cap in d['capabilities'] if cap.get('note')]
    if notes:
        out += ["", f"## {t('notes')}", ""]
        out += [f"- **{name}:** {note}" for name, note in notes]
    out += ["", f"## {t('prerequisites')}", ""]
    out += [f"- **{text(client['name'], lang)}:** {text(client.get('prerequisite'), lang)}" for client in d['clients']]
    out += ["", f"**{t('acceptance')}:** {text(d.get('acceptance'), lang)}", "",
            f"## {t('planning')}", ""]
    out += [f"- {text(item, lang)}" for item in d.get('planning') or []]
    out += ["", f"## {t('sources')}", ""]
    out += [f"- [{source['label']}]({source['url']})" for source in d.get('sources') or []]
    return '\n'.join(out).rstrip() + '\n'
