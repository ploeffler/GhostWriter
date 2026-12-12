#!/usr/bin/env python3
"""Gemeinsamer Netzzugriff der Wissensquellen-Adapter (`search_wiki.py`, `search_ris.py`, #709).

`get_json` schickt einen GET mit Parametern und dem Programm-User-Agent und übersetzt Fehler in die Klassen der Recherche:
HTTP 429 → `research.QuotaError` (der Auftrag wartet), alles andere → `research.ResearchError` mit lesbarer Meldung (nie mit Schlüssel,
Adapter dieser Art haben keinen). Die Tests ersetzen `get_json` der Adapter durch Attrappen; ein echter Netzaufruf ist nie Abnahmebedingung.
"""
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TIMEOUT = 30


def user_agent():
    """`GhostWriter/<Version> (<Adresse des Programms>; Recherche-Adapter)` – Version aus dem Manifest, Rückfall `dev`."""
    version = 'dev'
    try:
        match = re.search(r'^version:\s*([0-9][^\s#]*)', (ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'), re.M)
        version = match.group(1) if match else version
    except OSError:
        pass
    return f'GhostWriter/{version} (https://github.com/ploeffler/GhostWriter; Recherche-Adapter)'


def _research():
    import research   # erst bei Gebrauch: `research` lädt die Adapter beim Import
    return research


def blocked_message(label, hosts=()):
    """Meldung bei gesperrtem Netz: Dienst, Hosts und Ort der Einstellung (#958)."""
    host_text = ', '.join(hosts) if hosts else 'die Hosts des Dienstes (siehe docs/DIENSTE-NUTZEN.md)'
    return (f'{label}: Der Netzzugang ist gesperrt. Für {label} sind diese Hosts freizugeben: {host_text}. '
            'Einstellung: Claude → Projekteinstellungen → Cloud-Umgebung → Zahnrad → Allowed domains; '
            'ChatGPT/Codex sinngemäß. „Allow package managers“ angehakt lassen; Unteradressen mit *., '
            'z. B. *.wikipedia.org. GitHub-Actions-Läufe haben offenes Netz und brauchen das nicht.')


def proxy_denied(exc):
    """Proxy- oder Tunnel-Ablehnung erkennen (HTTP 403 beim Tunnel, `connect_rejected`)."""
    if isinstance(exc, urllib.error.HTTPError):
        if exc.code != 403:
            return False
        try:
            body = exc.read().decode('utf-8', 'replace')[:2000].lower()
        except Exception:  # noqa: BLE001 - Körper ist nur ein Hinweis
            body = ''
        text = f'{body} {str(getattr(exc, "reason", ""))}'.lower()
        return any(word in text for word in ('tunnel', 'connect_rejected', 'proxy'))
    reason = str(getattr(exc, 'reason', exc)).lower()
    return 'tunnel' in reason or 'connect_rejected' in reason or ('403' in reason and 'proxy' in reason)


def get_json(url, params, headers=None, service='', hosts=()):
    """GET mit Parametern → JSON-Objekt. `service`: Name für Meldungen (Vorgabe: Host). `hosts`: Hosts für die
    Netzfreigabe (#958), die eine Sperrmeldung nennt."""
    research = _research()
    host = urllib.parse.urlsplit(url).netloc
    label = service or host
    req = urllib.request.Request(f'{url}?{urllib.parse.urlencode(params)}',
                                 headers=dict({'user-agent': user_agent(), 'accept': 'application/json'}, **(headers or {})))
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            data = json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        if e.code == 429:
            raise research.QuotaError(f'{label}: Anfragelimit erreicht (HTTP 429). Der Auftrag wartet und startet später von selbst neu.',
                                      service=label,
                                      retry_after=research.retry_after_seconds(e.headers.get('Retry-After') if e.headers else None)) from None
        if proxy_denied(e):
            raise research.ResearchError(blocked_message(label, hosts)) from None
        raise research.ResearchError(f'{label}: HTTP {e.code}') from None
    except (urllib.error.URLError, TimeoutError) as e:
        if proxy_denied(e):
            raise research.ResearchError(blocked_message(label, hosts)) from None
        raise research.ResearchError(f'{label} nicht erreichbar: {getattr(e, "reason", e)}') from None
    except ValueError:
        raise research.ResearchError(f'{label} hat keine lesbare Antwort geliefert.') from None
    return data if isinstance(data, dict) else {}
