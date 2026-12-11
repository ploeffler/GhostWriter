"""RSS-Feed und öffentlicher Änderungsverlauf der Bibliothekswebsite (#1028, Q153).

Der Feed meldet Änderungen, nicht Bücher: Ein Eintrag entsteht, wenn sich der sichtbare Inhalt eines
Buchs gegenüber dem zuletzt veröffentlichten Stand geändert hat. Ein reiner Wiederaufbau erzeugt
keine Meldung; nur der veröffentlichte Stand zählt, nicht ein fehlgeschlagener Deploy.

Kennungen und Datum sind stabil: Die Kennung hängt am Inhalt (Buch-Slug und Prüfsumme des sichtbaren
Texts), das Datum steht im Zustand. Kehrt ein Buch zu einem früheren Inhalt zurück (A→B→A), entsteht
keine neue Meldung; der vorhandene Eintrag bleibt.

Der Zustand liegt in der veröffentlichten Seite (`feed-state.json`) und wird beim nächsten Bau von dort
gelesen (`--feed-state` für einen lokalen Lauf, sonst `--feed-state-url`). Er hält höchstens 30
Ereignisse insgesamt und je Serie bis zu 30 passende Ereignisse, damit wenig aktive Serien nicht aus
der Historie fallen. Öffentlich werden nur Titel, Serie und Anzahl der Abschnitte; kein Buchtext.
"""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape

MAX = 30
VERSION = 1
LANG = {'de': 'de-de', 'en': 'en-gb'}
TEXT = {
    'de': {'feed_title': '{name} – Änderungen', 'feed_desc': 'Was sich in den Büchern der Bibliothek geändert hat.',
           'one': 'Im Band „{title}“ wurde ein Abschnitt aktualisiert.', 'many': 'Im Band „{title}“ wurden {n} Abschnitte aktualisiert.',
           'first': 'Der Band „{title}“ ist neu in der Bibliothek.', 'history': 'Änderungen',
           'empty': 'Noch keine Änderungen veröffentlicht.', 'back': 'Zurück zur Bibliothek',
           'series': 'Reihe {name}', 'feed_link': 'Änderungen als RSS',
           'series_feed': 'Änderungen der Reihe {name} als RSS', 'volume': 'Band {n}: '},
    'en': {'feed_title': '{name} – Changes', 'feed_desc': 'What changed in the library’s books.',
           'one': 'One section was updated in “{title}”.', 'many': '{n} sections were updated in “{title}”.',
           'first': '“{title}” is new in the library.', 'history': 'Changes',
           'empty': 'No changes published yet.', 'back': 'Back to the library',
           'series': 'Series {name}', 'feed_link': 'Changes as RSS',
           'series_feed': 'Changes in the {name} series as RSS', 'volume': 'Volume {n}: '},
}


def digest(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()[:16]


def snapshot(models):
    """Sichtbarer Stand je Buch: Titel, Serie, Anzahl Abschnitte und Prüfsumme des Texts."""
    out = {}
    for b in models:
        parts = []
        for ch in b.get('chapters') or []:
            for sec in ch.get('sections') or []:
                parts.append(f"{sec.get('number')}|{sec.get('title')}|{digest(sec.get('text') or '')}")
        if not parts:
            continue
        out[b['slug']] = {'title': b.get('title') or b['slug'], 'series': b.get('series') or '',
                          'volume': b.get('volume') or 0, 'sections': len(parts),
                          'digest': digest('\n'.join(parts))}
    return out


def load_state(data):
    """Zustand aus Text, dict oder None; kaputter Zustand zählt als „nicht vorhanden“."""
    if isinstance(data, str):
        try:
            data = json.loads(data)
        except ValueError:
            return {'version': VERSION, 'books': {}, 'events': []}
    if not isinstance(data, dict) or data.get('version') != VERSION:
        return {'version': VERSION, 'books': {}, 'events': []}
    books = data.get('books') if isinstance(data.get('books'), dict) else {}
    raw_events = data.get('events') if isinstance(data.get('events'), list) else []
    events = [e for e in raw_events if isinstance(e, dict) and e.get('id') and e.get('date')]
    return {'version': VERSION, 'books': {k: v for k, v in books.items() if isinstance(v, dict)}, 'events': events[:MAX]}


def event_id(slug, book_digest):
    return f'{slug}:{book_digest[:12]}'


def events_for(models, state, now=None):
    """Neue Ereignisse und neuer Zustand; ein unveränderter Band erzeugt nichts."""
    now = now or datetime.now(timezone.utc)
    snap, prev = snapshot(models), state.get('books') or {}
    books, events, fresh = dict(prev), [], []
    for slug, cur in sorted(snap.items()):
        old = prev.get(slug) or {}
        if old.get('digest') == cur['digest']:
            books[slug] = {'digest': cur['digest'], 'date': old.get('date') or now.isoformat(timespec='seconds'),
                           'title': cur['title'], 'series': cur['series']}
            continue
        eid = event_id(slug, cur['digest'])
        books[slug] = {'digest': cur['digest'], 'date': now.isoformat(timespec='seconds'),
                       'title': cur['title'], 'series': cur['series']}
        if any(e.get('id') == eid for e in state.get('events') or []):
            continue   # A→B→A: dieselbe Kennung wie früher, keine neue Meldung
        fresh.append({'id': eid, 'guid': eid, 'slug': slug, 'title': cur['title'], 'series': cur['series'],
                      'volume': cur.get('volume') or 0, 'sections': cur['sections'], 'first': not old,
                      'date': books[slug]['date']})
    pool = fresh + list(state.get('events') or [])
    seen, unique = set(), []
    for e in sorted(pool, key=lambda x: x['date'], reverse=True):
        if e['id'] not in seen:
            seen.add(e['id'])
            unique.append(e)
    series = {}
    for e in unique:
        if e.get('series'):
            series.setdefault(e['series'], [])
            if len(series[e['series']]) < MAX:
                series[e['series']].append(e)
    return unique[:MAX], {'version': VERSION, 'books': books, 'events': unique[:MAX], 'series': series}


def title_of(event, lang='de'):
    t = TEXT.get(lang, TEXT['de'])
    if event.get('first'):
        return t['first'].format(title=event['title'])
    if event.get('sections') == 1:
        return t['one'].format(title=event['title'])
    return t['many'].format(title=event['title'], n=event.get('sections') or 0)


def _date(iso):
    try:
        dt = datetime.fromisoformat(iso.replace('Z', '+00:00'))
    except ValueError:
        dt = datetime.now(timezone.utc)
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def rss(name, base_url, lang, events, now=None, series_name=''):
    """RSS 2.0 mit absoluten Links, RFC-822-Datum und stabilen Kennungen."""
    now = now or datetime.now(timezone.utc)
    t = TEXT.get(lang, TEXT['de'])
    base = base_url.rstrip('/') + '/'
    out = ['<?xml version="1.0" encoding="utf-8"?>', '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
           '<channel>', f'<title>{escape(t["feed_title"].format(name=name))}</title>',
           f'<link>{escape(base)}</link>', f'<description>{escape(t["feed_desc"])}</description>',
           f'<language>{LANG.get(lang, "de-de")}</language>',
           f'<lastBuildDate>{format_datetime(now)}</lastBuildDate>',
           f'<atom:link href="{escape(base)}rss.xml" rel="self" type="application/rss+xml"/>']
    for e in events[:MAX]:
        link = f'{base}buch/{e["slug"]}/'
        headline = title_of(e, lang)
        if series_name and e.get('volume'):
            headline = t['volume'].format(n=e['volume']) + headline
        out += ['<item>', f'<title>{escape(headline)}</title>', f'<link>{escape(link)}</link>',
                f'<guid isPermaLink="false">{escape(e["guid"])}</guid>', f'<pubDate>{format_datetime(_date(e["date"]))}</pubDate>',
                f'<description>{escape(headline)}</description>',
                *( [f'<category>{escape(e["series"])}</category>'] if e.get('series') else [] ), '</item>']
    out += ['</channel>', '</rss>', '']
    return '\n'.join(out)


def history_html(name, base_url, lang, events):
    """Öffentlicher Änderungsverlauf als Seite (dieselben Ereignisse wie der Feed)."""
    t = TEXT.get(lang, TEXT['de'])
    rows = [f'<li><time datetime="{escape(e["date"])}">{escape(e["date"][:10])}</time> '
            f'<a href="buch/{escape(e["slug"])}/">{escape(title_of(e, lang))}</a></li>' for e in events[:MAX]]
    body = f'<h1>{escape(t["history"])}</h1>' + (f'<ul>{"".join(rows)}</ul>' if rows else f'<p>{escape(t["empty"])}</p>')
    body += f'<p><a href="index.html">{escape(t["back"])}</a> · <a href="rss.xml">RSS</a></p>'
    return body


def series_slug(sid):
    return 'reihe-' + (re.sub(r'[^a-z0-9]+', '-', str(sid).lower()).strip('-') or 'reihe')


def series_feeds(name, base_url, lang, events, series):
    """Je Serie ein eigener Feed mit Bandbezug; die Historie kommt aus demselben Zustand (#1028, Stufe 2)."""
    base = base_url.rstrip('/') + '/'
    out = []
    for sid, title in sorted((series or {}).items()):
        own = [e for e in (events or {}).get(sid) or [] if e.get('series') == sid][:MAX]
        rel = f'reihe/{series_slug(sid)}/rss.xml'
        out.append((rel, rss(title, f'{base}reihe/{series_slug(sid)}/', lang, own, series_name=title), title))
    return out


def read_state_file(path):
    p = Path(path)
    return p.read_text(encoding='utf-8') if p.is_file() else None


def absolute_base(value, cname=''):
    """Basis-URL aus Pages-Angaben; ohne brauchbare Angabe leer (dann kein Feed)."""
    if cname:
        return 'https://' + cname.strip().strip('/')
    if not value:
        return ''
    m = re.match(r'https?://[^\s]+', str(value).strip())
    return m.group(0).rstrip('/') if m else ''
