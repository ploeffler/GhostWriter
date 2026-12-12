#!/usr/bin/env python3
"""Suchwerkzeug-Adapter für das Rechtsinformationssystem des Bundes (RIS, Österreich), OGD-Schnittstelle (#709, Paket K3 / Q44).

Adapter `ris`: Suche im konsolidierten Bundesrecht (`Bundesrecht`, Applikation `BrKons`) über die offene Schnittstelle
`https://data.bka.gv.at/ris/api/v2.6/`, ohne Registrierung und ohne Schlüssel, Kosten 0. Daten unter CC BY 4.0: Namensnennung ist Pflicht;
der Adapter trägt sie in jeden Treffer ein.

Treffer (einheitliches Format aus `search_tools.normalize_hit`):
  kind          `norm` (entspricht `gw.kind` im Quellenverzeichnis)
  title         Kurztitel mit Paragraph (z. B. „ABGB § 1295“), sonst Titel
  version_date  Fassung vom (Tag der Abfrage; das RIS liefert ohne Angabe die aktuell gültige Fassung)
  ids           `ris` (Dokumentnummer, z. B. NOR40012345), `eli` (europäischer Gesetzesbezeichner, wenn geliefert)

`to_csl(hit)` bildet einen Treffer auf einen Quelleneintrag im Quellenverzeichnis ab (CSL-Typ `legislation`, `gw.kind: norm`,
`gw.eli`, `gw.version_date`, `gw.license`, `gw.attribution`); `sources.py propose` (Q45) nutzt sie. Die Übernahme je Quelle bestätigt
immer der Benutzer.

Suchanfragen enthalten nie Manuskripttext (Prüfung in `research.run_search`; hier zusätzlich Längengrenze). Netz nur über
`search_http.get_json`; die Tests ersetzen es durch Attrappen.
"""
import datetime
import re

import search_http
import search_tools

API = 'https://data.bka.gv.at/ris/api/v2.6/Bundesrecht'
LICENSE = 'CC BY 4.0'
ATTRIBUTION = 'Rechtsinformationssystem des Bundes (RIS), Bundeskanzleramt Österreich'
AUTHORITY = 'Republik Österreich'
MAX_QUERY = 300
# Seitengrößen laut Schnittstelle: Ten, Twenty, Fifty, OneHundred
PAGE_SIZES = ((10, 'Ten'), (20, 'Twenty'), (50, 'Fifty'), (100, 'OneHundred'))
DOC_NUMBER_RE = re.compile(r'^[A-Z]{3,}\d+[A-Z0-9_-]*$')
TERMS = {'source': 'https://data.bka.gv.at/ris/ogd/v2.6/Documents/Dokumentation_OGD-RIS_API.pdf', 'checked_at': '2026-12-12'}
# Geprüft am 12.12.2026 mit Netz (#916, Q214): `GET /ris/api/v2.6/Bundesrecht?Applikation=BrKons&Suchworte=…` liefert
# `OgdSearchResult.OgdDocumentResults.OgdDocumentReference` mit Kennung, Kurztitel, Titel, `BrKons`-Angaben, ELI und HTML-Adresse wie hier
# gelesen; die Daten stehen unter CC BY 4.0 (Nutzungsbedingungen, ris.bka.gv.at/UI/Ogd.aspx).


def today():
    return datetime.date.today().isoformat()


HOSTS = ('*.bka.gv.at',)      # data.bka.gv.at; Unteradressen brauchen das Wildcard (#958)


def get_json(url, params, headers=None):
    return search_http.get_json(url, params, headers, service='RIS', hosts=HOSTS)


def _as_list(value):
    """Die Schnittstelle liefert bei genau einem Treffer ein Objekt statt einer Liste."""
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


def _text(value):
    """Felder sind Text oder `{"#text": …}`; HTML-Zeilenumbrüche werden zu Leerzeichen, übrige Tags entfallen (#957)."""
    if isinstance(value, dict):
        value = value.get('#text')
    text = re.sub(r'(?i)<br\s*/?>', ' ', str(value if value is not None else ''))
    text = re.sub(r'</?[A-Za-z][^<>]*>', '', text)
    return ' '.join(text.split())


def _page_size(n):
    return next((name for size, name in PAGE_SIZES if n <= size), PAGE_SIZES[-1][1])


def _content_url(meta, doc_number):
    """Adresse der HTML-Fassung (aus `Dokumentliste`) oder die Dokument-Adresse des RIS."""
    refs = _as_list((((meta.get('Dokumentliste') or {}).get('ContentReference') or {}).get('Urls') or {}).get('ContentUrl'))
    for ref in refs:
        if isinstance(ref, dict) and _text(ref.get('DataType')).lower() == 'html' and _text(ref.get('Url')).startswith('http'):
            return _text(ref['Url'])
    return f'https://www.ris.bka.gv.at/Dokument.wxe?Abfrage=Bundesnormen&Dokumentnummer={doc_number}' if doc_number else ''


def hit_from(doc, version_date):
    """Rohtreffer aus einem `OgdDocumentReference` oder None (ohne Dokumentnummer)."""
    data = (doc or {}).get('Data') or {}
    tech = (data.get('Metadaten') or {}).get('Technisch') or {}
    doc_number = _text(tech.get('ID'))
    if not DOC_NUMBER_RE.match(doc_number):
        return None
    law = ((data.get('Metadaten') or {}).get('Bundesrecht')) or {}
    cons = law.get('BrKons') or {}
    short, title, part = _text(law.get('Kurztitel')), _text(law.get('Titel')), _text(cons.get('ArtikelParagraphAnlage'))
    if re.fullmatch(r'§\s*0+', part):   # RIS nennt die Kundmachung des ganzen Gesetzes „§ 0“; das gehört nicht in den Titel
        part = ''
    heading = ' '.join(x for x in (short or title, part) if x) or doc_number
    details = ', '.join(x for x in (title if short else '', _text(cons.get('Typ')), _text(cons.get('Kundmachungsorgan')),
                                    f'in Kraft seit {_text(cons.get("Inkrafttretensdatum"))}' if _text(cons.get('Inkrafttretensdatum')) else '',
                                    f'außer Kraft seit {_text(cons.get("Ausserkrafttretensdatum"))}'
                                    if _text(cons.get('Ausserkrafttretensdatum')) else '') if x)
    ids = {'ris': doc_number}
    if _text(law.get('Eli')):
        ids['eli'] = _text(law['Eli'])
    return {'title': heading, 'url': _content_url(data, doc_number), 'snippet': details, 'kind': 'norm', 'license': LICENSE,
            'attribution': ATTRIBUTION, 'version_date': version_date, 'ids': ids}


def search_ris(key, query, max_results, options):
    """Konsolidiertes Bundesrecht durchsuchen → Rohtreffer für `search_tools.normalize_hit`."""
    q = ' '.join(str(query or '').split())[:MAX_QUERY]
    if not q:
        raise search_http._research().ResearchError('Leere Suchanfrage.')
    limit = max(1, min(int(max_results or 1), 100))
    data = get_json(API, {'Applikation': 'BrKons', 'Suchworte': q, 'Seitennummer': 1, 'DokumenteProSeite': _page_size(limit)})
    result = data.get('OgdSearchResult') or {}
    if result.get('Error'):
        err = result['Error'] if isinstance(result['Error'], dict) else {}
        raise search_http._research().ResearchError(f'RIS meldet einen Fehler: {_text(err.get("Message")) or _text(err)}'[:300])
    version = today()
    docs = _as_list(((result.get('OgdDocumentResults') or {}).get('OgdDocumentReference')))
    results = [h for h in (hit_from(d, version) for d in docs) if h][:limit]
    return {'results': results, 'searches': 1, 'request_id': None}


def to_csl(hit):
    """Treffer des Adapters `ris` → Quelleneintrag (CSL `legislation`) mit `gw`-Angaben; Kennung vergibt `sources.py`."""
    ids = hit.get('ids') or {}
    ref = {'type': 'legislation', 'title': hit.get('title') or '', 'authority': AUTHORITY, 'URL': hit.get('url') or '',
           'gw': {'kind': 'norm', 'license': hit.get('license') or LICENSE, 'attribution': hit.get('attribution') or ATTRIBUTION}}
    if ids.get('eli'):
        ref['gw']['eli'] = ids['eli']
    if hit.get('version_date'):
        ref['gw']['version_date'] = hit['version_date']
    if ids.get('ris'):
        ref['number'] = ids['ris']
    return ref


def register_all():
    search_tools.register(search_tools.Adapter(
        id='ris', label='RIS (Österreich)', fn=search_ris, hosts=HOSTS, requires_key=False, license=LICENSE,
        attribution=ATTRIBUTION, terms=dict(TERMS)),
        replace=True)


register_all()
