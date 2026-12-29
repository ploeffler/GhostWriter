#!/usr/bin/env python3
"""Register der Website (#828, Stufe 2 von #826): eine Seite je Eintrag über alle Bücher einer Bibliothek.

Wird von `scripts/build_site.py` benutzt (kein eigener Aufruf). Drei Arten von Einträgen:
  characters  Figuren aus `characters/char-*.md` (Kopf: id, name, optional aliases)
  places      Orte aus `story/places.yml` (name, aliases, kind, short, sections)
  terms       Begriffe aus dem freigegebenen Glossar des Buchs (matter/glossar.md)

Einstellungen (alles standardmäßig aus; das erste Einschalten braucht die ausdrückliche Freigabe des Autors):
  Buch, Block `public:` in ghostwriter.yml: `characters`, `places`, `terms` (je true/false)
  Eintrag: `public: false` in der Figurdatei bzw. beim Ort verbirgt ihn überall (Register, Verweise, Seitenleiste)

Regeln:
- Ein Eintrag erscheint nur mit mindestens einer Fundstelle in einem auf der Website gezeigten Abschnitt; nie wird
  ein Eintrag allein aus Daten eines nicht gezeigten Abschnitts sichtbar.
- Einträge mit gleichem Namen (Groß/klein egal) in mehreren Büchern sind ein Eintrag; jedes Buch steuert nur seine
  eigenen Fundstellen bei, ein verborgener Eintrag oder ein ausgeschaltetes Register fehlt nur für dieses Buch.
- Gelesen werden nur `characters/*.md`, `story/places.yml` und das Glossar; Bilder, Notizen, Chronologie bleiben draußen,
  und die Seite zeigt nur Name, Art, Kurzsatz bzw. Erklärung des Glossars und die Fundstellen.
"""
import re
from pathlib import Path

import yaml

KINDS = ('characters', 'places', 'terms')
SUFFIX = r'(?:s|es)?'   # einfache Genitivform: „Opis“, „Hafens“


def front(text):
    m = re.match(r'\A---\n(.*?)\n---\n', text or '', re.S)
    if not m:
        return {}
    try:
        data = yaml.safe_load(m.group(1)) or {}
    except yaml.YAMLError:
        return {}
    return data if isinstance(data, dict) else {}


def strings(value):
    return [str(x).strip() for x in (value if isinstance(value, list) else []) if str(x).strip()]


def read_characters(base):
    out = []
    folder = Path(base) / 'characters'
    for p in sorted(folder.glob('*.md')) if folder.is_dir() else []:
        head = front(p.read_text(encoding='utf-8', errors='replace'))
        name = str(head.get('name') or '').strip()
        if name and head.get('public') is not False:
            out.append({'name': name, 'aliases': strings(head.get('aliases')), 'kind': '', 'short': '', 'sections': []})
    return out


def read_places(base):
    path = Path(base) / 'story' / 'places.yml'
    if not path.is_file():
        return []
    try:
        data = yaml.safe_load(path.read_text(encoding='utf-8')) or {}
    except yaml.YAMLError:
        return []
    out = []
    for item in data.get('places') or [] if isinstance(data, dict) else []:
        if not isinstance(item, dict) or item.get('public') is False or not str(item.get('name') or '').strip():
            continue
        out.append({'name': str(item['name']).strip(), 'aliases': strings(item.get('aliases')),
                    'kind': str(item.get('kind') or '').strip(), 'short': str(item.get('short') or '').strip(),
                    'sections': strings(item.get('sections')), 'position': item.get('position')})
    return out


def read_terms(base, config):
    """Begriffe des freigegebenen Glossars; ohne freigegebenes Glossar keine."""
    import assemble
    from render_view import glossary_entries
    out = []
    for _, item in assemble.matter_items(config):
        if item.get('kind') != 'glossary':
            continue
        try:
            md, approved, _ = assemble.matter_markdown(base, item)
        except (OSError, yaml.YAMLError, AttributeError, KeyError):
            continue
        if not approved:
            continue
        _, entries = glossary_entries(_manuscript(base, item))
        out += [{'name': t, 'aliases': [], 'kind': '', 'short': plain_line(x), 'sections': []} for t, x in entries]
    return out


def _manuscript(base, item):
    import assemble
    return assemble.section_file(base, item)[3]


def plain_line(text):
    return re.sub(r'\s+', ' ', re.sub(r'[*_`]|\[([^\]]*)\]\([^)]*\)', r'\1', text or '')).strip()


def read_book(model):
    """Einträge eines Buchs je Art, nur für eingeschaltete Schalter (`public.characters|places|terms`)."""
    base, pub = model.get('base'), model.get('public') or {}
    if base is None:
        return {}
    out = {}
    if pub.get('characters') is True:
        out['characters'] = read_characters(base)
    if pub.get('places') is True:
        out['places'] = read_places(base)
    if pub.get('terms') is True:
        out['terms'] = read_terms(base, model['config'])
    return out


def pattern(names):
    """Regex für alle Namen; längere zuerst, Wortgrenzen, einfache Genitivform."""
    parts = [re.escape(n) for n in sorted({n for n in names if n}, key=lambda n: (-len(n), n.casefold()))]
    if not parts:
        return None
    return re.compile(r'(?<![\w])(?:' + '|'.join(parts) + r')' + SUFFIX + r'(?![\w])', re.I)


def slug_of(text):
    from render_view import tag_slug
    return tag_slug(text) or 'eintrag'


def collect(models):
    """Register über alle Bücher: {Art: [Eintrag]} und je Abschnitt `mentions`; ändert die Abschnitte in `models`
    (Verweise im Text, Liste „In diesem Abschnitt“). Leer, wenn nichts eingeschaltet oder nichts gefunden ist."""
    merged = {k: {} for k in KINDS}   # Art -> Schlüssel -> Eintrag
    for model in models:
        data = read_book(model)
        sections = [s for c in model.get('chapters') or [] for s in c['sections']]
        if not any(data.values()) or not sections:
            continue
        lookup = {}   # casefold(Bezeichnung) -> (Art, Schlüssel)
        for kind in KINDS:
            for item in data.get(kind) or []:
                key = item['name'].casefold()
                for label in [item['name']] + item['aliases']:
                    lookup.setdefault(label.casefold(), (kind, key, item))
        rx = pattern([label for label in lookup])
        # Treffer je Abschnitt: (Art, Schlüssel) -> Eintrag; explizit genannte Abschnitte von Orten kommen dazu
        for s in sections:
            hits = {}
            if rx:
                for m in rx.finditer(s['text']):
                    label = m.group(0).casefold()
                    found = lookup.get(label) or lookup.get(re.sub(r'(?:es|s)$', '', label))
                    if found:
                        hits[(found[0], found[1])] = found[2]
            for item in data.get('places') or []:
                if s.get('id') and s['id'] in item['sections']:
                    hits[('places', item['name'].casefold())] = item
            s['_hits'] = hits
            for (kind, key), item in hits.items():
                entry = merged[kind].setdefault(key, {'name': item['name'], 'kind': kind, 'books': {}, 'slug': '', 'aliases': []})
                entry['aliases'] += [a for a in item['aliases'] if a not in entry['aliases']]
                book = entry['books'].setdefault(model['slug'], {'model': model, 'short': '', 'kind': '', 'sections': [], 'position': None})
                book['position'] = book['position'] or item.get('position')
                book['short'] = book['short'] or item['short']
                book['kind'] = book['kind'] or item['kind']
                book['sections'].append(s)
    register = {}
    used = set()
    for kind in KINDS:
        entries = sorted(merged[kind].values(), key=lambda e: e['name'].casefold())
        for e in entries:
            base = slug_of(e['name'])
            slug, n = base, 2
            while (kind, slug) in used:
                slug, n = f'{base}-{n}', n + 1
            used.add((kind, slug))
            e['slug'] = slug
            e['href'] = f'register/{kind}/{slug}.html'
        if entries:
            register[kind] = entries
    index = {(e['kind'], e['name'].casefold()): e for es in register.values() for e in es}
    for model in models:
        for c in model.get('chapters') or []:
            for s in c['sections']:
                hits = s.pop('_hits', {})
                s['mentions'] = sorted((index[k] for k in hits if k in index), key=lambda e: (KINDS.index(e['kind']), e['name'].casefold()))
    return register


def link_section(markup, entries, prefix):
    """Erstes Vorkommen jedes Eintrags im Text eines Abschnitts als Verweis auf seine Register-Seite."""
    if not entries:
        return markup
    from bs4 import BeautifulSoup, NavigableString
    labels = {}
    for e in entries:
        for label in [e['name']] + e.get('aliases', []):
            labels.setdefault(label.casefold(), e)
    rx = pattern(list(labels))
    if not rx:
        return markup
    soup = BeautifulSoup(markup, 'html.parser')
    done = set()
    for node in list(soup.find_all(string=True)):
        if node.find_parent(['a', 'h2', 'h3', 'h4', 'h5', 'h6', 'code', 'pre']):
            continue
        text, pos, parts = str(node), 0, []
        for m in rx.finditer(text):
            label = m.group(0).casefold()
            entry = labels.get(label) or labels.get(re.sub(r'(?:es|s)$', '', label))
            if not entry or entry['href'] in done:
                continue
            done.add(entry['href'])
            parts.append(text[pos:m.start()])
            a = soup.new_tag('a', href=prefix + entry['href'])
            a['class'] = 'reg'
            a.string = m.group(0)
            parts.append(a)
            pos = m.end()
        if not parts:
            continue
        parts.append(text[pos:])
        for piece in parts:
            node.insert_before(NavigableString(piece) if isinstance(piece, str) else piece)
        node.extract()
    return str(soup)
