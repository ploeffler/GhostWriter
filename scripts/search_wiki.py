#!/usr/bin/env python3
"""Suchwerkzeug-Adapter für MediaWiki/Wikipedia und Wikidata (#709, Paket K2 / Q43).

Zwei Adapter über den Vertrag aus `search_tools.py`; beide laufen ohne Schlüssel und kosten nichts:

  wikipedia   Volltextsuche in der Wikipedia der Buchsprache (`action=query`, `generator=search`): Titel, Auszug (Einleitung als
              Klartext), Adresse, Revisions-ID und Datum der Fassung (`version_date`), Wikidata-Kennung des Artikels.
              Lizenz CC BY-SA 4.0, Namensnennung „Wikipedia-Autoren, Artikel …“ (je Treffer mit Sprache und Artikelname).
  wikidata    Suche nach Entitäten (`action=wbsearchentities`): Bezeichnung, Beschreibung, Q-Nummer. Lizenz CC0 1.0.

Die Sprache kommt aus `options['lang']` (Vorgabe: Buchsprache, setzt `research.py`), sonst `de`. Für die Wikipedia-Suche wird nur die
Suchanfrage selbst gesendet, nie Manuskripttext (Prüfung in `research.run_search`, hier zusätzlich die Länge der Anfrage).

Wikimedia verlangt einen aussagekräftigen User-Agent mit Programmname, Version und Kontakt (Adresse des Programms, kein
Geheimnis); ohne ihn werden Anfragen gedrosselt. HTTP 429 wird als `research.QuotaError` gemeldet (der Auftrag wartet).

Hinweis zur Lizenz (keine Rechtsberatung): Wörtliche Übernahme aus der Wikipedia verlangt Namensnennung und Weitergabe unter
gleichen Bedingungen; ob eine Stelle als Zitat gilt, entscheidet der Autor. Die Fundliste trägt Lizenz und Namensnennung je Treffer.

Netz nur über `get_json`; die Tests ersetzen es durch Attrappen (kein echter Aufruf).
"""
import re
import urllib.parse

import search_http
import search_tools

MAX_QUERY = 300         # Zeichen der Suchanfrage an Wikimedia
EXTRACT_CHARS = 600     # Auszug je Treffer (Einleitung, Klartext)
LANG_RE = re.compile(r'^[a-z]{2,3}(-[a-z0-9]+)?$')
WIKIDATA_ID_RE = re.compile(r'^[QPL]\d+$')
WIKIDATA_API = 'https://www.wikidata.org/w/api.php'
TERMS = {'source': 'https://foundation.wikimedia.org/wiki/Policy:User-Agent_policy', 'checked_at': '2026-12-12'}
# Geprüft am 12.12.2026 mit Netz (#916, Q214): `action=query` mit `generator=search` und `action=wbsearchentities` liefern die hier
# gelesenen Felder (Titel, Auszug, Revisions-ID und -Datum, `wikibase_item`, Bezeichnung und Beschreibung) unverändert; die Anfragen ohne
# User-Agent-Kontakt werden nicht gedrosselt, ein aussagekräftiger User-Agent bleibt Pflicht (Policy:User-Agent_policy, API:Etiquette).


user_agent = search_http.user_agent


HOSTS = ('*.wikipedia.org',)      # Wikipedia in der Buchsprache; Unteradressen brauchen das Wildcard (#958)
WIKIDATA_HOSTS = ('www.wikidata.org',)


def get_json(url, params, headers=None):
    """GET mit Parametern → JSON (gemeinsamer Zugriff `search_http`). Ein Fehler im Antwortrumpf der MediaWiki-Schnittstelle
    (`{"error": …}`, auch bei HTTP 200) wird zum `ResearchError`."""
    hosts = WIKIDATA_HOSTS if 'wikidata.org' in url else HOSTS
    data = search_http.get_json(url, params, headers, service='Wikimedia', hosts=hosts)
    if data.get('error'):
        err = data['error'] if isinstance(data['error'], dict) else {}
        raise search_http._research().ResearchError(f'Wikimedia meldet einen Fehler: {err.get("code") or ""} {err.get("info") or ""}'.strip())
    return data


def language(options):
    lang = str((options or {}).get('lang') or 'de').strip().lower()
    return lang if LANG_RE.match(lang) else 'de'


def _query(query):
    q = ' '.join(str(query or '').split())[:MAX_QUERY]
    if not q:
        raise search_http._research().ResearchError('Leere Suchanfrage.')
    return q


def _date(timestamp):
    """`2026-11-01T12:00:00Z` → `2026-11-01`."""
    return str(timestamp or '')[:10]


def search_wikipedia(key, query, max_results, options):
    """Wikipedia der Sprache `options['lang']` durchsuchen → Rohtreffer für `search_tools.normalize_hit`."""
    lang = language(options)
    host = f'{lang}.wikipedia.org'
    limit = max(1, min(int(max_results or 1), 20))
    data = get_json(f'https://{host}/w/api.php', {
        'action': 'query', 'format': 'json', 'formatversion': '2', 'generator': 'search', 'gsrsearch': _query(query),
        'gsrlimit': limit, 'gsrnamespace': '0', 'prop': 'extracts|info|pageprops|revisions', 'exintro': '1', 'explaintext': '1',
        'exlimit': 'max', 'exchars': EXTRACT_CHARS, 'inprop': 'url', 'ppprop': 'wikibase_item', 'rvprop': 'ids|timestamp'})
    pages = sorted(((data.get('query') or {}).get('pages') or []), key=lambda p: p.get('index') or 0)
    results = []
    for page in pages[:limit]:
        title = str(page.get('title') or '')
        if not title:
            continue
        rev = (page.get('revisions') or [{}])[0]
        ids = {}
        if (page.get('pageprops') or {}).get('wikibase_item'):
            ids['wikidata'] = page['pageprops']['wikibase_item']
        if rev.get('revid'):
            ids['revision'] = str(rev['revid'])
        results.append({
            'title': title, 'url': page.get('fullurl') or f'https://{host}/wiki/{urllib.parse.quote(title.replace(" ", "_"))}',
            'snippet': page.get('extract') or '', 'kind': 'encyclopedia', 'license': 'CC BY-SA 4.0',
            'attribution': f'Wikipedia-Autoren, Artikel „{title}“ ({host})', 'version_date': _date(rev.get('timestamp')), 'ids': ids})
    return {'results': results, 'searches': 1, 'request_id': None}


def search_wikidata(key, query, max_results, options):
    """Entitäten in Wikidata suchen (Bezeichnung in der Sprache `options['lang']`) → Rohtreffer."""
    lang = language(options)
    limit = max(1, min(int(max_results or 1), 20))
    data = get_json(WIKIDATA_API, {'action': 'wbsearchentities', 'format': 'json', 'type': 'item', 'search': _query(query),
                                   'language': lang, 'uselang': lang, 'limit': limit})
    results = []
    for item in (data.get('search') or [])[:limit]:
        qid = str(item.get('id') or '')
        if not WIKIDATA_ID_RE.match(qid):
            continue
        label = str(item.get('label') or qid)
        results.append({'title': f'{label} ({qid})', 'url': f'https://www.wikidata.org/wiki/{qid}',
                        'snippet': item.get('description') or '', 'kind': 'entity', 'ids': {'wikidata': qid}})
    return {'results': results, 'searches': 1, 'request_id': None}


def register_all():
    search_tools.register(search_tools.Adapter(
        id='wikipedia', label='Wikipedia', fn=search_wikipedia, hosts=HOSTS, requires_key=False, license='CC BY-SA 4.0',
        attribution='Wikipedia-Autoren', terms=dict(TERMS)), replace=True)
    search_tools.register(search_tools.Adapter(
        id='wikidata', label='Wikidata', fn=search_wikidata, hosts=WIKIDATA_HOSTS, requires_key=False, license='CC0 1.0',
        terms=dict(TERMS)), replace=True)


register_all()
