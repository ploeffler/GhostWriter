#!/usr/bin/env python3
"""KI-Dienste auflösen: Buch vor Bibliothek vor Programm (#1125, Q211).

Rangfolge der Angaben, erste gefundene gilt:

  Anbieter   `ghostwriter.yml` → `ai_providers.default.provider`   (Buch)
             `ai.yml`          → `ai.default_provider`             (Bibliothek)
  Modell     `ghostwriter.yml` → `ai_providers.default.model`      (Buch)
             `ai.yml`          → `ai.default_model`                (Bibliothek)
             `providers.yml`   → `model_defaults.<anbieter>.<aufgabe>.model` (Programm)

Der lokale Server (`ai.local_server`, Bibliothek) und die Anbieterangaben (`ai.providers.<id>`, Bibliothek) werden mit der
Herkunft gemeldet. Schlüssel stehen nie in `ai.yml`: Sie liegen im Browser (`localStorage`, Web-App) oder als GitHub-Secret
(`api_key_secret` in `providers.yml`, Actions). `missing_keys` prüft nur, ob der erwartete Secret-Name in der Umgebung gesetzt ist.

Aufruf:
  python3 scripts/ai_services.py show            # Herkunft, Anbieter, Modell, fehlende Schlüssel
  python3 scripts/ai_services.py show --json     # dieselben Angaben als JSON
"""
import argparse
import json
import os
import sys
from pathlib import Path

import yaml

BOOK_FILE = 'ghostwriter.yml'
LIBRARY_FILE = 'ai.yml'
PROGRAM_FILE = 'providers.yml'
ORIGIN_TEXT = {'book': 'aus Buch', 'library': 'aus Bibliothek', 'program': 'aus Programm', 'none': 'keine Angabe'}


def load(path):
    """YAML-Datei als Wörterbuch; fehlende oder unlesbare Datei → {} (kein Fehler: die Datei ist freiwillig)."""
    try:
        data = yaml.safe_load(Path(path).read_text(encoding='utf-8'))
    except (OSError, yaml.YAMLError):
        return {}
    return data if isinstance(data, dict) else {}


def _text(value):
    return str(value or '').strip()


def _provider_text(value):
    """`chat` ist keine Zugangskennung mehr (#1322a) und wird nicht übernommen."""
    text = _text(value)
    return '' if text == 'chat' else text


def book_choice(config):
    """Anbieter und Modell aus `ghostwriter.yml` (`ai_providers.default`)."""
    default = (config.get('ai_providers') or {}).get('default') or {}
    return {'provider': _provider_text(default.get('provider')), 'model': _text(default.get('model'))}


def library_choice(config):
    """Anbieter, Modell, Zugänge und lokaler Server aus `ai.yml` (`ai.*`)."""
    ai = config.get('ai') or {}
    server = ai.get('local_server') or {}
    providers = ai.get('providers') or {}
    accesses = {str(k): dict(v) for k, v in (ai.get('accesses') or {}).items() if isinstance(v, dict)}
    boss = next((k for k, v in accesses.items() if v.get('boss') is True and v.get('enabled') is not False), '')
    provider = _provider_text(ai.get('default_provider')) or boss
    model = _text(ai.get('default_model')) or (_text((accesses.get(boss) or {}).get('model')) if boss else '')
    key_name = _text((accesses.get(boss) or {}).get('key_name')) if boss else ''
    return {'provider': provider, 'model': model, 'key_name': key_name,
            'local_server': {'url': _text(server.get('url')), 'model': _text(server.get('model'))},
            'providers': {str(k): {kk: vv for kk, vv in (v or {}).items()} for k, v in providers.items() if isinstance(v, dict)},
            'accesses': accesses}


def program_choice(config, provider, task='research'):
    """Vorgabemodell aus `providers.yml` (`model_defaults.<anbieter>.<aufgabe>.model`)."""
    defaults = config.get('model_defaults') or {}
    entry = ((defaults.get(provider) or {}).get(task) or {}) if provider else {}
    return _text(entry.get('model'))


def provider_entries(config):
    """Anbieter aus `providers.yml` (`providers:`-Liste und Sonderwerte `special:`) als Wörterbuch nach `id`."""
    items = list(config.get('providers') or []) + list(config.get('special') or [])
    return {str(p.get('id')): p for p in items if isinstance(p, dict) and p.get('id')}


def resolve(root='.', task='research'):
    """Rangfolge auflösen → Anbieter, Modell, Herkunft, lokaler Server, Anbieterangaben der Bibliothek."""
    root = Path(root)
    book, library, program = load(root / BOOK_FILE), load(root / LIBRARY_FILE), load(root / PROGRAM_FILE)
    b, l = book_choice(book), library_choice(library)
    provider, provider_origin = (b['provider'], 'book') if b['provider'] else (l['provider'], 'library') if l['provider'] else ('', 'none')
    if b['model']:
        model, model_origin = b['model'], 'book'
    elif l['model']:
        model, model_origin = l['model'], 'library'
    else:
        fallback = program_choice(program, provider, task)
        model, model_origin = fallback, 'program' if fallback else 'none'
    known = provider_entries(program)
    accesses = l.get('accesses') or {}
    return {'provider': provider, 'model': model, 'task': task, 'provider_origin': provider_origin, 'model_origin': model_origin,
            'provider_origin_text': ORIGIN_TEXT[provider_origin], 'model_origin_text': ORIGIN_TEXT[model_origin],
            'local_server': l['local_server'], 'library_providers': l['providers'], 'accesses': accesses,
            'key_name': l.get('key_name', ''),
            'provider_known': (provider in known or provider in accesses) if provider else False}


def missing_keys(root='.', provider='', library_providers=None):
    """Fehlende Schlüssel je Anbieter: erwarteter Secret-Name (`api_key_secret`) gegen die Umgebung geprüft.
    → {anbieter: {'secret': NAME, 'set': bool}}; ohne Secret-Namen im Katalog fehlt der Eintrag."""
    known = provider_entries(load(Path(root) / PROGRAM_FILE))
    ids = [i for i in ([provider] if provider else []) + list((library_providers or {})) if i]
    out = {}
    for pid in dict.fromkeys(ids):
        secret = _text((known.get(pid) or {}).get('api_key_secret'))
        if secret:
            out[pid] = {'secret': secret, 'set': bool(os.environ.get(secret))}
    return out


def report(root='.', task='research'):
    """Alles zusammen für Anzeige und Prüfung."""
    data = resolve(root, task)
    data['missing_keys'] = missing_keys(root, data['provider'], data['library_providers'])
    return data


def lines(data):
    """Lesbare Zeilen für `show`."""
    out = [f'Anbieter: {data["provider"] or "–"} ({data["provider_origin_text"]})',
           f'Modell:   {data["model"] or "–"} ({data["model_origin_text"]})']
    if data['provider'] and not data['provider_known']:
        out.append(f'  Achtung: Anbieter „{data["provider"]}“ steht nicht in {PROGRAM_FILE}.')
    srv = data.get('local_server') or {}
    if srv.get('url') or srv.get('model'):
        detail = ' · ' + srv['model'] if srv.get('model') else ''
        out.append('Lokaler Server (aus Bibliothek): ' + (srv.get('url') or '–') + detail)
    for pid, entry in (data.get('missing_keys') or {}).items():
        out.append(f'Schlüssel {pid}: {entry["secret"]} ' + ('gesetzt' if entry['set'] else 'fehlt'))
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description='KI-Dienste auflösen: Buch vor Bibliothek vor Programm (#1125).')
    sub = ap.add_subparsers(dest='cmd', required=True)
    show = sub.add_parser('show', help='Herkunft, Anbieter, Modell und fehlende Schlüssel anzeigen')
    show.add_argument('--root', default='.', help='Wurzel des Buch- oder Bibliotheksrepositorys')
    show.add_argument('--task', default='research', help='Aufgabe für die Vorgabe aus providers.yml (Vorgabe: research)')
    show.add_argument('--json', action='store_true', help='als JSON ausgeben')
    args = ap.parse_args(argv)
    data = report(args.root, args.task)
    print(json.dumps(data, ensure_ascii=False, indent=1) if args.json else '\n'.join(lines(data)))
    return 0 if data['provider'] or data['model'] else 1


if __name__ == '__main__':
    sys.exit(main())
