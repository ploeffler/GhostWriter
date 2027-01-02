#!/usr/bin/env python3
"""Einklinkstellen der Website (#829, Stufe 3 von #826): was Plugins zur öffentlichen Bibliothek beisteuern.

Wird von `scripts/build_site.py` benutzt (kein eigener Aufruf). Fünf feste Stellen, je Stelle ein Skript in `plugin.yml`
(Art `site`, Format in docs/PLUGINS.md, „Einklinkstellen auf der Website“):

  register   eigene Register-Arten mit einer Seite je Eintrag und den Fundstellen im Buch
  tiles      Kacheln auf der Startseite (`where: home`) oder der Buchseite (`where: book`, Vorgabe)
  sidebar    Angaben in der Seitenleiste neben dem Lesetext, je Abschnitt
  downloads  Dateien unter `exports/<plugin>/` neben PDF und EPUB
  pages      eigene Seite mit Menüeintrag

Pfade enthalten das Buch (`seiten/<buch>-<plugin>-<slug>.html`, `register/<buch>/<plugin>/<art>/<eintrag>.html`), damit
zwei Bücher einer Bibliothek mit demselben Plugin eigene Seiten behalten.

Jedes Skript bekommt JSON auf stdin (Stelle, Plugin, Sprache, Buch, Abschnitte, Kapitel, Wurzel des Buchs) und liefert
JSON auf stdout; die Form je Stelle steht in docs/PLUGINS.md. Ein eingeschaltetes, eingespieltes Plugin erscheint ohne
weitere Einstellung auf der Seite.

Regeln:
- Nur eingeschaltete (`ghostwriter.yml` → `plugins.<name>`), eingespielte (`.ghostwriter/plugins/<name>/`) und gültige
  Plugins mit Art `site` steuern bei; die Registry (`scripts/plugins.py`) entscheidet, dieses Modul startet Plugin-Code.
- Was ein Skript liefert, wird geprüft, begrenzt und als Text bzw. als bereinigtes Markdown gesetzt: keine Adressen mit
  fremdem Schema, keine Pfade aus dem Buch heraus, keine Dateiarten außerhalb der Download-Liste.
- Ein Fehler in einer Stelle ist ein Hinweis, nie ein Abbruch: die Seite entsteht ohne diese Stelle, der Grund steht in
  `site-status.json` und auf stderr.
"""
import re
from pathlib import Path

import library
import plugins

STELLEN = ('register', 'tiles', 'sidebar', 'downloads', 'pages')
DOWNLOAD_SUFFIXES = ('.gpx', '.geojson', '.json', '.csv', '.txt')   # nur Textdateien; PDF und EPUB kommen aus den Auflagen
MAX_KINDS, MAX_ENTRIES, MAX_TILES, MAX_SIDEBAR, MAX_ROWS, MAX_PAGES, MAX_DOWNLOADS = 10, 200, 12, 5, 12, 10, 30
MAX_TITLE, MAX_TEXT = 120, 600
SLUG = re.compile(r'^[a-z0-9][a-z0-9-]*$')
HREF = re.compile(r'^(?:[A-Za-z0-9._~-]+/)*[A-Za-z0-9._~-]*(?:#[A-Za-z0-9._~-]*)?$')


def _text(value, limit=MAX_TEXT):
    """Reiner Text aus einem Skript-Wert; None, wenn nichts übrig bleibt (nie HTML, nie ein Objekt)."""
    if isinstance(value, bool) or not isinstance(value, (str, int, float)):
        return ''
    return re.sub(r'\s+', ' ', str(value)).strip()[:limit]


def declarations(book):
    """[{plugin, stelle, script, title, where, folder, secrets}] der eingeschalteten, eingespielten, gültigen Plugins
    (Art `site`), in der Reihenfolge der Stellen und nach Plugin-Namen. Ein Plugin ohne `site` steuert nichts bei."""
    out = []
    for entry in plugins.registry(book):
        if 'site' not in entry['kinds']:
            continue
        site = entry['data'].get('site')
        if not isinstance(site, dict):
            continue
        for stelle in STELLEN:
            item = site.get(stelle)
            if isinstance(item, dict) and isinstance(item.get('script'), str):
                out.append({'plugin': entry['name'], 'stelle': stelle, 'script': item['script'],
                            'title': item.get('title'), 'where': item.get('where') if item.get('where') in ('home', 'book') else 'book',
                            'folder': entry['folder'], 'secrets': entry['secrets']})
    return out


def _payload(model, stelle, plugin, language, sections):
    return {'site': stelle, 'plugin': plugin, 'language': language,
            'book': {'slug': model['slug'], 'title': model['title'], 'mode': model['mode']},
            'root': str(Path(model['base']).resolve()),
            'sections': sections,
            'chapters': [{'number': c['number'], 'title': c['title']} for c in model['chapters']]}


def _run(model, decl, language, sections):
    """(Ergebnis, Fehler) einer Stelle: Plugin-Skript ausführen und JSON lesen."""
    import json
    out, error = plugins.run_script(decl['folder'], decl['script'],
                                    _payload(model, decl['stelle'], decl['plugin'], language, sections),
                                    book=model['base'], plugin=decl['plugin'], secrets=decl['secrets'])
    if error:
        return {}, error
    try:
        result = json.loads(out or '{}')
    except ValueError:
        return {}, 'Ausgabe ist kein JSON'
    if not isinstance(result, dict):
        return {}, 'Ausgabe ist kein JSON-Objekt'
    return result, None


def _title(decl, language, fallback):
    """Überschrift einer Stelle: `title` aus plugin.yml in der Sprache der Seite, sonst der Plugin-Name."""
    value = decl.get('title')
    if isinstance(value, dict):
        return _text(value.get(language) or value.get('de'), MAX_TITLE) or fallback
    return fallback


# ---------------------------------------------------------------- Register

def _register(decl, result, model, sections, notes):
    """[{title, kinds: [{id, title, entries: [{name, kind, short, slug, href, sections}]}]}] einer Stelle.

    Der Pfad enthält das Buch: zwei Bücher derselben Bibliothek mit demselben Plugin überschreiben sich nicht."""
    kinds, seen_kinds, total = [], set(), 0
    for kind in result.get('kinds') if isinstance(result.get('kinds'), list) else []:
        if len(kinds) >= MAX_KINDS:
            notes.append(f'Plugin {decl["plugin"]}: Register: höchstens {MAX_KINDS} Arten je Plugin.')
            break
        if not isinstance(kind, dict):
            continue
        kid = _text(kind.get('id'), 40)
        if not SLUG.match(kid or '') or kid in seen_kinds:
            continue
        seen_kinds.add(kid)
        entries, slugs = [], set()
        for entry in kind.get('entries') if isinstance(kind.get('entries'), list) else []:
            if total >= MAX_ENTRIES:
                notes.append(f'Plugin {decl["plugin"]}: Register: höchstens {MAX_ENTRIES} Einträge je Plugin.')
                break
            name = _text((entry or {}).get('name'), MAX_TITLE) if isinstance(entry, dict) else ''
            if not name:
                continue
            found = [sections[sid] for sid in ((entry.get('sections') if isinstance(entry.get('sections'), list) else []))
                     if isinstance(sid, str) and sid in sections]
            if not found:   # wie im Kern: ein Eintrag ohne Fundstelle erscheint nicht
                continue
            slug = library.slug(name) or 'eintrag'
            counter = 2
            while slug in slugs:
                slug, counter = f'{library.slug(name) or "eintrag"}-{counter}', counter + 1
            slugs.add(slug)
            total += 1
            entries.append({'name': name, 'kind': _text(entry.get('kind'), MAX_TITLE), 'short': _text(entry.get('short')),
                            'slug': slug, 'sections': found,
                            'href': f'register/{model["slug"]}/{decl["plugin"]}/{kid}/{slug}.html'})
        if entries:
            kinds.append({'id': kid, 'title': _text(kind.get('title'), MAX_TITLE) or kid, 'entries': entries})
    return kinds


# ---------------------------------------------------------------- Kacheln, Seitenleiste, Downloads, Seiten

def _tiles(decl, result, notes):
    tiles = []
    for item in result.get('tiles') if isinstance(result.get('tiles'), list) else []:
        if len(tiles) >= MAX_TILES:
            notes.append(f'Plugin {decl["plugin"]}: Kacheln: höchstens {MAX_TILES} Stück.')
            break
        if not isinstance(item, dict):
            continue
        title = _text(item.get('title'), MAX_TITLE)
        if not title:
            continue
        href = _text(item.get('href'), 200)
        tiles.append({'title': title, 'text': _text(item.get('text')),
                      'href': href if href and HREF.match(href) and '..' not in href.split('/') and not href.startswith('/') else ''})
    return tiles


def _sidebar(decl, result, sections, notes):
    """{Abschnitts-ID: [Block]} einer Stelle."""
    out = {}
    for item in result.get('items') if isinstance(result.get('items'), list) else []:
        if not isinstance(item, dict):
            continue
        ids = [sid for sid in (item.get('sections') if isinstance(item.get('sections'), list) else [])
               if isinstance(sid, str) and sid in sections]
        rows = [[_text(pair[0], MAX_TITLE), _text(pair[1])] for pair in (item.get('rows') if isinstance(item.get('rows'), list) else [])
                if isinstance(pair, (list, tuple)) and len(pair) == 2 and _text(pair[0], MAX_TITLE)]
        block = {'title': _text(item.get('title'), MAX_TITLE), 'rows': rows[:MAX_ROWS], 'text': _text(item.get('text'))}
        if not (block['rows'] or block['text']):
            continue
        for sid in ids:
            bucket = out.setdefault(sid, [])
            if len(bucket) < MAX_SIDEBAR:
                bucket.append(dict(block))
            elif len(bucket) == MAX_SIDEBAR:
                notes.append(f'Plugin {decl["plugin"]}: Seitenleiste: höchstens {MAX_SIDEBAR} Blöcke je Abschnitt.')
    return out


def _downloads(decl, result, model, notes):
    folder = (Path(model['base']) / 'exports' / decl['plugin']).resolve()
    out = []
    for item in result.get('files') if isinstance(result.get('files'), list) else []:
        if len(out) >= MAX_DOWNLOADS:
            notes.append(f'Plugin {decl["plugin"]}: Downloads: höchstens {MAX_DOWNLOADS} Dateien.')
            break
        rel = _text((item or {}).get('path'), 200) if isinstance(item, dict) else ''
        if not rel or '..' in rel.split('/') or rel.startswith('/'):
            continue
        source = (folder / rel).resolve()
        try:
            source.relative_to(folder)
        except ValueError:
            continue
        if source.suffix.lower() not in DOWNLOAD_SUFFIXES or not source.is_file():
            continue
        out.append({'plugin': decl['plugin'], 'label': _text(item.get('label'), MAX_TITLE) or source.name,
                    'description': _text(item.get('description')), 'source': str(source),
                    'path': Path(rel).as_posix(), 'name': source.name})
    return out


def _pages(decl, result, model, notes):
    """Eigene Seiten; der Dateiname enthält das Buch, damit zwei Bücher sich nicht überschreiben."""
    pages, seen = [], set()
    for item in result.get('pages') if isinstance(result.get('pages'), list) else []:
        if len(pages) >= MAX_PAGES:
            notes.append(f'Plugin {decl["plugin"]}: eigene Seiten: höchstens {MAX_PAGES} Stück.')
            break
        if not isinstance(item, dict):
            continue
        title = _text(item.get('title'), MAX_TITLE)
        slug = _text(item.get('slug'), 40)
        if not title or not SLUG.match(slug or '') or slug in seen:
            continue
        seen.add(slug)
        pages.append({'plugin': decl['plugin'], 'slug': slug, 'title': title, 'text': str(item.get('text') or ''),
                      'rel': f'seiten/{model["slug"]}-{decl["plugin"]}-{slug}.html'})
    return pages


# ---------------------------------------------------------------- Sammeln

def gather(model, language='de', notes=None):
    """Beiträge aller eingeschalteten Plugins zu einem Buch, je Stelle aufbereitet:

    register  [{plugin, title, kinds: [...]}]
    tiles     {'home': [...], 'book': [...]}, je Kachel {plugin, title, text, href}
    sidebar   {Abschnitts-ID: [{plugin, title, rows, text}]}
    downloads [{plugin, label, description, source, name}]
    pages     [{plugin, slug, title, text, rel}]

    `notes` nimmt die Hinweise auf (ein Fehler einer Stelle bricht den Bau nicht ab)."""
    notes = notes if notes is not None else []
    result = {'register': [], 'tiles': {'home': [], 'book': []}, 'sidebar': {}, 'downloads': [], 'pages': []}
    sections = {s['id']: s for c in model['chapters'] for s in c['sections']}
    for state in plugins.status(model['base']):
        if state['state'] != 'ok':   # eingeschaltet, aber nicht nutzbar: sagen, statt still nichts zu zeigen
            why = 'noch nicht eingespielt' if state['state'] == 'fehlt' else 'plugin.yml ist fehlerhaft'
            notes.append(f'Plugin {state["name"]}: keine Einklinkstellen, {why}.')
    for decl in declarations(model['base']):
        out, error = _run(model, decl, language, list(sections.values()))
        plugin, stelle = decl['plugin'], decl['stelle']
        if error:
            notes.append(f'Plugin {plugin}: Einklinkstelle „{stelle}“ nicht genutzt ({error}).')
            continue
        if stelle == 'register':
            kinds = _register(decl, out, model, sections, notes)
            if kinds:
                result['register'].append({'plugin': plugin, 'title': _title(decl, language, plugin), 'kinds': kinds})
        elif stelle == 'tiles':
            tiles = _tiles(decl, out, notes)
            if tiles:
                title = _title(decl, language, plugin)
                result['tiles'][decl['where']].extend(dict(tile, plugin=plugin, plugin_title=title) for tile in tiles)
        elif stelle == 'sidebar':
            for sid, blocks in _sidebar(decl, out, sections, notes).items():
                result['sidebar'].setdefault(sid, []).extend(
                    dict(block, plugin=plugin, title=block['title'] or _title(decl, language, plugin)) for block in blocks)
        elif stelle == 'downloads':
            result['downloads'].extend(_downloads(decl, out, model, notes))
        elif stelle == 'pages':
            for page in _pages(decl, out, model, notes):
                result['pages'].append(dict(page, plugin_title=_title(decl, language, plugin)))
    return result
