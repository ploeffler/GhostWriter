#!/usr/bin/env python3
"""Adapter-Schnittstelle für Wissensquellen und Suchwerkzeuge (#709, #836, Paket K1 / A16).

Ein Suchwerkzeug ist ein **Adapter**: eine Funktion, die zu einer kurzen Suchanfrage Treffer liefert, plus ein paar
Angaben über das Werkzeug (Schlüssel, Gratis, Kontingent, Lizenz). `research.py` fragt alle in
`ai_providers.research.search_tools` eingestellten und hier registrierten Werkzeuge der Reihe nach und schreibt eine
einheitliche Fundliste. Dieses Modul kennt weder Buch noch Netz noch Schlüssel; es ist der Vertrag, das Register und
die Vereinheitlichung.

Vertrag eines Adapters (`Adapter`):
  id            Kennung (Kleinbuchstaben, Ziffern, `_`, `-`); steht in `search_tools` und als `origin` im Treffer
  label         Anzeigename
  fn            `fn(key, query, max_results, options) -> {'results': [Treffer, ...], 'searches': int, 'request_id': str|None}`
                `key` ist leer, wenn der Adapter ohne Schlüssel läuft; `options` sind die `search_options` des Werkzeugs.
                Ein erreichtes Kontingent meldet `fn` als Ausnahme der Warteklasse (`research.QuotaError`), jeden anderen
                Fehler als gewöhnliche Ausnahme mit lesbarer Meldung (nie mit Schlüssel).
  requires_key  True: ohne Schlüssel läuft der Adapter nur, wenn `keyless` unterstützt und ausdrücklich eingeschaltet ist.
                False: braucht nie einen Schlüssel (z. B. offene Wissensquellen), kostet immer 0.
  secret        Name des Secrets (`…_API_KEY`), leer bei `requires_key=False`
  keyless       True: der Anbieter erlaubt die Suche ohne Schlüssel (nur nach ausdrücklichem Einschalten)
  monthly_codes HTTP-Codes, die ein Monatskontingent bedeuten (Warten bis zum nächsten Monat)
  license       Lizenz der Treffer, wenn für alle gleich (z. B. `CC BY-SA 4.0`), sonst leer; je Treffer überschreibbar
  attribution   Namensnennung, wenn für alle gleich; je Treffer überschreibbar
  terms         `{'source': URL der Bedingungen, 'checked_at': 'JJJJ-MM-TT'}`: wo und wann die Bedingungen geprüft wurden
  restricted    True: der Adapter liefert Text aus **anderen Büchern** o. Ä. Die Fundliste sagt dann ausdrücklich: nur als
                Wissen, wörtliche Übernahme nur als gekennzeichnetes Zitat mit Quelle (Grundregel #307)

Einheitlicher Treffer (`normalize_hit`):
  {title, url, snippet, date, kind, license, attribution, version_date, ids, origin}
  `url` nur http/https; `snippet` gekürzt; `kind` z. B. `web`, `encyclopedia`, `book`; `version_date` Stand der Fassung
  (z. B. Artikelversion); `ids` Kennungen in Fremdsystemen (`{'wikidata': 'Q42'}`); `origin` = Adapter-Kennung.
"""
import dataclasses
import re
import urllib.parse
from typing import Callable

MAX_TITLE = 200
MAX_SNIPPET = 600
MAX_FIELD = 200
MAX_IDS = 8
ID_RE = re.compile(r'^[a-z0-9][a-z0-9_-]*$')
SECRET_RE = re.compile(r'^[A-Z][A-Z0-9_]*_API_KEY$')

OK, WAITING, FAILED = 'ok', 'waiting', 'failed'

RESTRICTED_NOTE = 'nur als Wissen; wörtliche Übernahme nur als gekennzeichnetes Zitat mit Quelle'


HOST_RE = re.compile(r'^(\*\.)?[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$')


class AdapterError(Exception):
    """Ungültige Registrierung eines Adapters."""


@dataclasses.dataclass(frozen=True)
class Adapter:
    id: str
    label: str
    fn: Callable
    hosts: tuple = ()          # Hosts für die Netzfreigabe (#958), z. B. ('*.wikipedia.org',)
    requires_key: bool = True
    secret: str = ''
    keyless: bool = False
    monthly_codes: tuple = ()
    license: str = ''
    attribution: str = ''
    terms: dict = dataclasses.field(default_factory=dict)
    restricted: bool = False


_REGISTRY = {}


def register(adapter, replace=False):
    """Trägt einen Adapter ein. Doppelte Kennungen sind ein Fehler, außer `replace=True` (Tests)."""
    if not isinstance(adapter, Adapter):
        raise AdapterError('register erwartet einen Adapter.')
    if not ID_RE.match(adapter.id or ''):
        raise AdapterError(f'Ungültige Adapter-Kennung {adapter.id!r}: Kleinbuchstaben, Ziffern, _ und -.')
    if not callable(adapter.fn):
        raise AdapterError(f'Adapter {adapter.id}: fn muss aufrufbar sein.')
    if not adapter.hosts:
        raise AdapterError(f'Adapter {adapter.id}: hosts muss die Hosts nennen, die der Dienst braucht (#958).')
    for host in adapter.hosts:
        if not HOST_RE.match(str(host)):
            raise AdapterError(f'Adapter {adapter.id}: ungültiger Host {host!r} (z. B. *.wikipedia.org).')
    if adapter.requires_key and not SECRET_RE.match(adapter.secret or ''):
        raise AdapterError(f'Adapter {adapter.id}: secret muss ein Name wie TAVILY_API_KEY sein (endet auf _API_KEY).')
    if not adapter.requires_key and (adapter.secret or adapter.keyless):
        raise AdapterError(f'Adapter {adapter.id}: ohne Schlüssel (requires_key=False) kein secret und kein keyless.')
    if adapter.id in _REGISTRY and not replace:
        raise AdapterError(f'Adapter {adapter.id} ist schon eingetragen.')
    _REGISTRY[adapter.id] = adapter
    return adapter


def unregister(adapter_id):
    _REGISTRY.pop(adapter_id, None)


def get(adapter_id):
    return _REGISTRY.get(adapter_id)


def ids():
    return list(_REGISTRY)


def _clean(text, limit):
    text = re.sub(r'\s+', ' ', str(text if text is not None else '')).strip()
    return text[:limit].rstrip() + (' …' if len(text) > limit else '')


def clean_url(value):
    """Adresse eines Treffers oder '' (nur http/https mit Host)."""
    url = str(value or '').strip()
    try:
        parts = urllib.parse.urlsplit(url)
    except ValueError:
        return ''
    return url if parts.scheme in ('http', 'https') and parts.netloc else ''


def url_key(url):
    """Schlüssel zum Erkennen derselben Seite: Host kleingeschrieben, ohne Fragment, ohne Schrägstrich am Ende."""
    parts = urllib.parse.urlsplit(url)
    return f'{parts.scheme}://{parts.netloc.lower()}{parts.path.rstrip("/")}' + (f'?{parts.query}' if parts.query else '')


def normalize_hit(raw, adapter):
    """Einheitlicher Treffer aus der Rohangabe eines Adapters oder None (keine gültige Adresse)."""
    if not isinstance(raw, dict):
        return None
    url = clean_url(raw.get('url'))
    if not url:
        return None
    raw_ids = raw.get('ids') if isinstance(raw.get('ids'), dict) else {}
    hit_ids = {_clean(k, 40): _clean(v, 80) for k, v in list(raw_ids.items())[:MAX_IDS] if _clean(k, 40) and _clean(v, 80)}
    return {'title': _clean(raw.get('title'), MAX_TITLE) or url, 'url': url,
            'snippet': _clean(raw.get('snippet'), MAX_SNIPPET), 'date': _clean(raw.get('date'), 60),
            'kind': _clean(raw.get('kind'), 40) or 'web',
            'license': _clean(raw.get('license') or adapter.license, MAX_FIELD),
            'attribution': _clean(raw.get('attribution') or adapter.attribution, MAX_FIELD),
            'version_date': _clean(raw.get('version_date'), 60), 'ids': hit_ids, 'origin': adapter.id}


def run_adapter(adapter, key, query, max_results, options, waiting=()):
    """Eine Suche über einen Adapter → {'status', 'hits', 'searches', 'request_id', 'message', 'retry_after', 'monthly'}.
    Ausnahmen der Warteklasse `waiting` (Kontingent) ergeben `waiting`, jede andere Ausnahme `failed`; nichts wird nach außen
    geworfen, damit ein Adapter die übrigen nicht aufhält."""
    out = {'status': OK, 'hits': [], 'searches': 0, 'request_id': None, 'message': '', 'retry_after': None, 'monthly': False, 'exc': None}
    try:
        res = adapter.fn(key, query, max_results, options or {})
    except waiting as exc:
        out.update(status=WAITING, message=_clean(exc, 300), retry_after=getattr(exc, 'retry_after', None),
                   monthly=bool(getattr(exc, 'monthly', False)), exc=exc)
        return out
    except Exception as exc:   # noqa: BLE001 – ein fehlerhafter Adapter darf die anderen nicht aufhalten
        out.update(status=FAILED, message=_clean(exc, 300) or type(exc).__name__, exc=exc)
        return out
    res = res if isinstance(res, dict) else {}
    seen, hits = set(), []
    for raw in res.get('results') or []:
        hit = normalize_hit(raw, adapter)
        if hit and url_key(hit['url']) not in seen:
            seen.add(url_key(hit['url']))
            hits.append(hit)
    out.update(hits=hits[:max_results], searches=int(res.get('searches') or 0), request_id=res.get('request_id'))
    return out


def search_all(entries, query, max_results, waiting=()):
    """Fragt die Adapter der Reihe nach. `entries`: Liste von `{'adapter', 'key', 'options'}`.
    → {'hits': [...], 'runs': {adapter_id: Ergebnis von run_adapter}, 'searches': Summe}. Dubletten über die Adresse entfernt
    (der erste Adapter gewinnt)."""
    runs, hits, seen, searches = {}, [], set(), 0
    for entry in entries:
        adapter = entry['adapter']
        run = run_adapter(adapter, entry.get('key') or '', query, max_results, entry.get('options'), waiting)
        runs[adapter.id] = run
        searches += run['searches']
        for hit in run['hits']:
            if url_key(hit['url']) not in seen:
                seen.add(url_key(hit['url']))
                hits.append(hit)
    return {'hits': hits, 'runs': runs, 'searches': searches}


def statuses(runs):
    """`{adapter_id: 'ok'|'waiting'|'failed'}` für den Kopf der Lauf-Datei."""
    return {aid: run['status'] for aid, run in runs.items()}


def copied_phrase(query, text, words=8):
    """Erste Wortfolge von mindestens `words` aufeinanderfolgenden Wörtern, die Suchanfrage und Text gemeinsam haben, sonst ''.
    Schützt davor, dass Manuskript in eine Suchanfrage gerät (Grundregel: nie Manuskripttext ins Netz)."""
    def tokens(value):
        return re.findall(r'\w+', str(value or '').casefold())
    q, t = tokens(query), tokens(text)
    if len(q) < words or len(t) < words:
        return ''
    grams = {tuple(t[i:i + words]) for i in range(len(t) - words + 1)}
    for i in range(len(q) - words + 1):
        if tuple(q[i:i + words]) in grams:
            return ' '.join(q[i:i + words])
    return ''
