#!/usr/bin/env python3
"""Baut die Website einer GhostWriter-Bibliothek (#827, Stufe 1 von #826): Regal, Buch, Lesen, Suche.

Aufruf:
  python scripts/build_site.py [<repo-ordner>] -o _site [--repo owner/name] [--description TEXT]
         [--private] [--issues] [--license-name NAME] [--namespace refs/remotes/origin]
         [--readme-out README.md]

Was gebaut wird (immer, in jedem Repository; veröffentlicht wird nur durch .github/workflows/site.yml):
  index.html                       Bibliothek: Kopf (Name und Beschreibung des Repositorys), Regal mit Filter nach
                                   Buchart, Reihen, Neu; Leeres entfällt
  buch/<slug>/index.html           Buch: Umschlag, Kurzbeschreibung, Inhalt, Auflagen, Hinweise, Lizenz
  buch/<slug>/<k>-<a>.html         Lesen: ein abgeschlossener Abschnitt mit Inhaltsverzeichnis des Kapitels, Blättern
  suche.html + search-index.json   Suche über alle Bücher im Browser (nur mit public.search), Index beim Bauen
  auswahl.html + pdf/              Auswahl als PDF (#829, scripts/site_pdf.py): ein PDF je Kapitel im Satz der Auflagen,
                                   die Auswahlseite und das mitgelieferte pdf-lib zum Zusammenfügen im Browser; nur mit
                                   public.select_pdf, und nur wo pandoc und xelatex vorhanden sind
  site-status.json                 publish ja/nein mit Grund, `site_repo` und dem wirksamen Seitentitel `site_title`
                                   (#1790); bei GITHUB_OUTPUT auch `publish=true|false`, `reason` und `site_repo`

Quellen: Einzelbuch (Standard-Branch hat Kapitel) = der Ordner selbst; sonst Bibliothek = alle Bücher aus den Branches
(scripts/library.py, Erkennungsregel). Eingelesen wird nur eine feste Erlaubt-Liste (ghostwriter.yml, approvals.yml,
chapters/, matter/, cover/); `conversations/`, `quellen/`, `checkouts/`, `costs/`, `analysis/`, `editorial/`, `hinweisliste/`, `research/`,
`assistant.yml` und `approvals.yml` kommen nie in die Seite.

Einklinkstellen der Plugins (#829): Ein eingeschaltetes, eingespieltes Plugin erscheint ohne weitere Einstellung an
seinen Stellen (Register, Kachel, Seitenleiste, Download, eigene Seite mit Menüeintrag); die Erklärung steht in seiner
plugin.yml, die Schnittstelle in docs/PLUGINS.md, gesammelt und geprüft wird sie in scripts/site_plugins.py.

Einstellungen (alles standardmäßig aus, Block `public:` in ghostwriter.yml, Schema schemas/ghostwriter.schema.json):
  Bibliothek: site (veröffentlichen), site_repo (owner/name des öffentlichen Seiten-Repos, #925),
              search (Suche), feedback (issue-form | off),
              site_title (Seitentitel, #1766), shelf_sort (Reihenfolge des Regals, #1766)
  Buch:       show (Pflicht, sonst erscheint das Buch nicht), content (approved | edition | excerpt | listing),
              downloads [pdf, epub, …], notices [Text], license (Text),
              standalone (true = als Einzelbuch zeigen, obwohl das Buch zu einer Reihe gehört, #1792),
              select_pdf (Auswahl als PDF, Vorgabe aus, #829)
  Auf der Seite stehen nur abgeschlossene Abschnitte (Status approved mit passendem Abschlusseintrag).

Veröffentlicht wird nur, wenn das Repository öffentlich ist (nicht --private) oder public.site_repo gesetzt ist, public.site
gilt und mindestens ein Buch angezeigt wird. Mit site_repo schiebt site.yml nur das fertige _site nach gh-pages
(scripts/site_publish.py). Sonst entsteht die Seite als Vorschau und die Meldung nennt den Grund.
Vor dem Abschluss prüft der Lauf die Ausgabe auf unerlaubte Pfade und Schlüsselmuster; ein Fund bricht ab (Exit 2).

Vorlagen: templates/site/ (base.html, series-tile.html, style.css, site.js, logo.svg); eigene Dateien gleichen Namens in site/templates/
haben Vorrang, site/logo.* ersetzt das Logo.
Aussehen (#934): public.theme (neutral | klassisch | revier | modern | nacht, Vorgabe neutral) wählt templates/site/themes/<name>.css;
Reihenfolge der Stile: style.css (Grundgerüst) → Thema → site/theme.css (eigene Anpassung). --theme <name> überschreibt für einen lokalen Bau.
"""
import argparse
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from collections import Counter
from pathlib import Path
from string import Template

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import assemble  # noqa: E402
from render_view import number_headings  # noqa: E402
import book_metadata  # noqa: E402
import library  # noqa: E402
import site_map  # noqa: E402
import site_plugins  # noqa: E402
import site_register  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / 'templates' / 'site'
THEMES = ('neutral', 'klassisch', 'revier', 'modern', 'nacht')   # #934: Dateien templates/site/themes/<name>.css, Schema-enum public.theme
DEFAULT_THEME = 'neutral'
SORTS = ('reihe', 'titel', 'neu')   # #1766: Reihenfolge des Regals, Schema-enum public.shelf_sort
DEFAULT_SORT = 'reihe'
EXPORT = ('ghostwriter.yml', 'approvals.yml', 'buchmetadaten.yml', 'chapters', 'matter', 'cover', 'characters', 'story',
          'plugins', 'exports', '.ghostwriter/plugins')   # Plugin-Daten, Ausgaben und -Programm lesen, nie veröffentlichen (#829)
# Nie in der Seite, auch nicht durch einen Fehler in der Erlaubt-Liste.
DENY = ('conversations', 'quellen', 'checkouts', 'costs', 'analysis', 'editorial', 'hinweisliste', 'research', 'assistant.yml',
        'approvals.yml', '.ghostwriter', '.git', '.github')
# Downloads der Plugins (#829) kommen aus derselben Liste, damit Prüfung und Stelle nicht auseinanderlaufen
OUTPUT_SUFFIXES = {'.html', '.css', '.js', '.json', '.xml', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.md', '.txt'} \
    | set(site_plugins.DOWNLOAD_SUFFIXES)
PLACEHOLDER = re.compile(r'\$\{[A-Za-z_][A-Za-z0-9_]*\}')   # nicht ersetzter Platzhalter einer Vorlage (#1791)
SECRET_PATTERNS = {
    'GitHub-Token': r'\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|github_pat_[A-Za-z0-9_]{20,}',
    'API-Schlüssel (sk-)': r'\bsk-(?:ant-|proj-)?[A-Za-z0-9_\-]{20,}',
    'AWS-Schlüssel': r'\bAKIA[0-9A-Z]{16}\b',
    'Google-Schlüssel': r'\bAIza[0-9A-Za-z_\-]{30,}',
    'Slack-Token': r'\bxox[baprs]-[A-Za-z0-9-]{10,}',
    'privater Schlüssel': r'-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----',
    'Zuweisung eines Schlüssels': r'(?i)\b(?:api[_-]?key|secret|token|password)\s*[:=]\s*["\']?[A-Za-z0-9_\-]{20,}',
}
TEXT = {
    'de': {'library': 'Bibliothek', 'shelf': 'Regal', 'all': 'Alle', 'series': 'Reihen', 'new': 'Neu', 'book': 'Buch',
           'by': 'von', 'toc': 'Inhalt', 'read': 'Lesen', 'editions': 'Auflagen', 'edition': 'Auflage',
           'downloads': 'Herunterladen', 'prev': 'Zurück', 'next': 'Weiter', 'home': 'Start', 'search': 'Suche',
           'search_hint': 'Suchbegriff eingeben. Gesucht wird im Text der abgeschlossenen Abschnitte.',
           'none': 'Keine Treffer.', 'results': 'Treffer', 'report': 'Fehler melden', 'license': 'Lizenz',
           'all_rights': 'Alle Rechte vorbehalten', 'skip': 'Zum Inhalt', 'noscript': 'Die Suche benötigt JavaScript.',
           'no_text': 'Noch kein Abschnitt dieses Buchs ist abgeschlossen.', 'no_books': 'Noch keine Bücher freigegeben.', 'listing': 'Der Text wird hier nicht gezeigt.',
           'volume': 'Band', 'chapter': 'Kapitel', 'built': 'Gebaut mit GhostWriter', 'notices': 'Hinweise',
           'excerpt': 'Leseprobe', 'draft': 'Entwurf', 'draft_book': 'Dieses Buch ist ein Entwurf: Nicht abgeschlossene Abschnitte sind als „Entwurf“ gekennzeichnet.', 'cover': 'Umschlag von', 'type_none': 'Weitere',
           'series_badge': 'Reihe', 'volumes': 'Bände', 'volumes_one': 'Band', 'show_volumes': 'Bände zeigen',
           'start_vol1': 'Mit Band 1 beginnen', 'new_in_series': 'Neu in der Reihe', 'series_vols': 'Bände der Reihe',
           'after_works': 'Nach Werken von', 'and_word': ' und ',
           'register': 'Register', 'characters': 'Personen', 'places': 'Orte', 'terms': 'Begriffe',
           'occurrences': 'Fundstellen', 'in_section': 'In diesem Abschnitt', 'register_hint': 'Einträge aus allen Büchern, mit Fundstellen im Text.',
           'map': 'Karte', 'map_load': 'Hintergrundkarte von OpenStreetMap laden',
           'select_pdf': 'Auswahl als PDF',
           'map_privacy': 'Erst nach dem Klick fragt Ihr Browser Kacheln bei tile.openstreetmap.org ab; dabei sieht OpenStreetMap Ihre Adresse.'},
    'en': {'library': 'Library', 'shelf': 'Shelf', 'all': 'All', 'series': 'Series', 'new': 'New', 'book': 'Book',
           'by': 'by', 'toc': 'Contents', 'read': 'Read', 'editions': 'Editions', 'edition': 'Edition',
           'downloads': 'Downloads', 'prev': 'Previous', 'next': 'Next', 'home': 'Home', 'search': 'Search',
           'search_hint': 'Enter a search term. Searches the text of completed sections.',
           'none': 'No results.', 'results': 'Results', 'report': 'Report an error', 'license': 'License',
           'all_rights': 'All rights reserved', 'skip': 'Skip to content', 'noscript': 'Search requires JavaScript.',
           'no_text': 'No section of this book is completed yet.', 'no_books': 'No books released yet.', 'listing': 'The text is not shown here.',
           'volume': 'Volume', 'chapter': 'Chapter', 'built': 'Built with GhostWriter', 'notices': 'Notices',
           'excerpt': 'Excerpt', 'draft': 'Draft', 'draft_book': 'This book is a draft: sections that are not finished are marked “Draft”.', 'cover': 'Cover of', 'type_none': 'Other',
           'series_badge': 'Series', 'volumes': 'volumes', 'volumes_one': 'volume', 'show_volumes': 'Show volumes',
           'start_vol1': 'Start with volume 1', 'new_in_series': 'New in the series', 'series_vols': 'Volumes of the series',
           'after_works': 'After works by', 'and_word': ' and ',
           'register': 'Index', 'characters': 'People', 'places': 'Places', 'terms': 'Terms',
           'occurrences': 'Occurrences', 'in_section': 'In this section', 'register_hint': 'Entries from all books, with places in the text.',
           'map': 'Map', 'map_load': 'Load OpenStreetMap background',
           'select_pdf': 'Selection as PDF',
           'map_privacy': 'Only after the click does your browser request tiles from tile.openstreetmap.org; OpenStreetMap then sees your address.'},
}
ALLOWED_TAGS = {'p', 'br', 'hr', 'em', 'strong', 'i', 'b', 'u', 'sub', 'sup', 'blockquote', 'ul', 'ol', 'li', 'dl', 'dt', 'dd',
                'h2', 'h3', 'h4', 'h5', 'h6', 'a', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'div', 'span'}
CONTENT_MODES = ('approved', 'draft', 'edition', 'excerpt', 'listing')


def esc(text):
    return html.escape(str(text or ''), quote=True)


def slugify(text):
    return library.slug(text) or 'buch'


# ---------------------------------------------------------------- Quellen

def public_block(config):
    block = (config or {}).get('public') or {}
    return block if isinstance(block, dict) else {}


def export_ref(ref, dest, cwd):
    """Erlaubt-Liste eines Git-Stands (Branch oder Tag) in einen Ordner schreiben; nichts anderes verlässt das Repository."""
    listing = subprocess.run(['git', 'ls-tree', '-r', '--name-only', ref], cwd=cwd, capture_output=True, text=True).stdout.split()
    paths = [p for p in EXPORT if any(name == p or name.startswith(p + '/') for name in listing)]
    if not paths:
        return False
    archive = subprocess.run(['git', 'archive', '--format=tar', ref, *paths], cwd=cwd, capture_output=True)
    if archive.returncode != 0:
        return False
    subprocess.run(['tar', '-x', '-C', str(dest)], input=archive.stdout, check=True)
    prune_register_sources(dest)
    return True


def prune_register_sources(dest):
    """Vom Register (#828) wird nur `characters/*.md` und `story/places.yml` gelesen; alles andere darin bleibt draußen."""
    dest = Path(dest)
    chars = dest / 'characters'
    if chars.is_dir():
        for p in chars.iterdir():
            if not (p.is_file() and p.suffix == '.md'):
                shutil.rmtree(p) if p.is_dir() else p.unlink()
    story = dest / 'story'
    if story.is_dir():
        for p in story.iterdir():
            if p.name != 'places.yml':
                shutil.rmtree(p) if p.is_dir() else p.unlink()


def export_dir(src, dest):
    for name in EXPORT:
        p = Path(src) / name
        if p.is_dir():
            shutil.copytree(p, Path(dest) / name, symlinks=False)
        elif p.is_file():
            shutil.copy2(p, Path(dest) / name)
    prune_register_sources(dest)


def discover(root, namespace, work):
    """[(Branch, Arbeitsordner, ref|None)] aller Bücher plus die Bibliotheks-Konfiguration."""
    root = Path(root)
    cfg_path = root / 'ghostwriter.yml'
    config = yaml.safe_load(cfg_path.read_text(encoding='utf-8')) if cfg_path.is_file() else {}
    config = config or {}
    if library.has_chapters(config):
        dest = Path(work) / 'single'
        dest.mkdir(parents=True)
        export_dir(root, dest)
        return config, [{'branch': '', 'dir': dest, 'ref': None, 'slug': slugify(library.short_title(config))}]
    found = library.books(library.branch_configs(namespace, root), library.load_manifest(), library.default_branch(root))
    found, _ = library.split_editions(found)
    out = []
    for n, b in enumerate(found):
        dest = Path(work) / 'b' / f'{n}-{b["slug"]}'
        dest.mkdir(parents=True)
        if export_ref(f'{namespace}/{b["branch"]}', dest, root):
            out.append({'branch': b['branch'], 'dir': dest, 'ref': f'{namespace}/{b["branch"]}', 'slug': b['slug']})
    return config, out


# ---------------------------------------------------------------- Text

FENCE = re.compile(r'(?m)^:{3,}.*$\n?')
SPAN = re.compile(r'\[([^\]]*)\]\{[^}]*\}')
IMG = re.compile(r'!\[[^\]]*\]\((?:bild|ort|img):[^)]*\)')
REF = re.compile(r'\[\]\((?:ort|bild|img):[^)]*\)')
CITE = re.compile(r'\s?\[@[^\]]+\]')


def clean_markdown(text):
    """Pandoc-Besonderheiten entfernen, die Markdown im Browser nicht kennt."""
    text = IMG.sub('', text)
    text = REF.sub('', text)
    text = CITE.sub('', text)
    text = SPAN.sub(r'\1', text)
    return FENCE.sub('', text)


def sanitize(markup):
    """Nur erlaubte Elemente und Attribute; Skripte, Formulare, eingebettete Seiten und Ereignisattribute entfallen."""
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(markup, 'html.parser')
    for tag in soup.find_all(['script', 'style', 'iframe', 'object', 'embed', 'form', 'link', 'meta', 'svg', 'img']):
        tag.decompose()
    for tag in soup.find_all(True):
        if tag.name not in ALLOWED_TAGS:
            tag.unwrap()
            continue
        for attr in list(tag.attrs):
            if tag.name == 'a' and attr == 'href':
                href = str(tag.attrs[attr]).strip()
                if not re.match(r'(?i)^(https?://|mailto:|#|/|\.)', href):
                    del tag.attrs[attr]
            elif attr == 'id' and tag.name in ('h2', 'h3', 'h4', 'h5', 'h6', 'li', 'sup'):
                continue
            elif attr == 'class' and tag.name in ('footnote', 'div'):
                continue
            else:
                del tag.attrs[attr]
    return str(soup)


def render_markdown(text):
    import markdown
    return sanitize(markdown.markdown(clean_markdown(text), extensions=['extra', 'sane_lists']))


def plain(markup):
    from bs4 import BeautifulSoup
    return re.sub(r'\s+', ' ', BeautifulSoup(markup, 'html.parser').get_text(' ')).strip()


# ---------------------------------------------------------------- Modell

def cover_file(base):
    cover = Path(base) / 'cover'
    if not cover.is_dir():
        return None
    for pattern in ('front.*', 'vorderseite.*', 'cover.*', '*'):
        for f in sorted(cover.glob(pattern)):
            if f.is_file() and f.suffix.lower() in ('.png', '.jpg', '.jpeg', '.webp'):
                return f
    return None


def book_model(entry, lib_config, meta, mode_override=None):
    """Ein Buch als Datenmodell oder None, wenn es nicht angezeigt werden soll."""
    base, config = assemble.load(entry['dir'])
    pub = public_block(config)
    if pub.get('show') is not True:
        return None
    mode = mode_override or pub.get('content') or 'approved'
    if mode not in CONTENT_MODES:
        mode = 'approved'
    project = config.get('project') or {}
    slug = entry['slug']
    info = meta.get(entry['branch'] or '', {})
    last = info.get('last_edition') or None
    if mode == 'edition':
        # Stand der letzten Auflage lesen statt des Branch-Kopfs; ohne Auflage gibt es keinen Text.
        if entry['ref'] and last:
            alt = Path(entry['dir']).parent / (Path(entry['dir']).name + '-auflage')
            alt.mkdir(parents=True, exist_ok=True)
            if export_ref(last['tag'], alt, entry['cwd']):
                base, config = assemble.load(alt)
            else:
                mode = 'listing'
        elif entry['ref']:
            mode = 'listing'
    book_meta = book_metadata.read(base)
    model = {
        'slug': slug, 'title': project.get('title') or project.get('working_title') or slug,
        'cover_title': project.get('title_short') or project.get('title') or project.get('working_title') or slug,
        'subtitle': project.get('subtitle') or '',
        'author': book_metadata.author_line(book_meta, project.get('author') or ''), 'book_meta': book_meta,
        'language': project.get('language') or 'de', 'short': project.get('description_short') or '',
        'description': project.get('description') or '', 'type': (project.get('book_type') or '').strip(),
        'mode': mode, 'public': pub, 'notices': [str(n) for n in pub.get('notices') or []],
        'downloads': [str(d) for d in pub.get('downloads') or []], 'license': str(pub.get('license') or ''),
        'series': info.get('series') or '', 'volume': info.get('volume') or 0,
        'updated': info.get('updated_at') or (last or {}).get('date') or '',
        'editions': [e for e in info.get('editions') or [] if e.get('tag')],
        'cover': cover_file(base), 'chapters': [], 'numbered': number_headings(config),
        'base': base, 'config': config,   # für das Register (#828), nur während des Baus gültig
    }
    if pub.get('standalone') is True:
        # #1792: nur die Darstellung auf der Website nimmt den Band aus der Reihe; Regal, Pfadleiste,
        # Reihen-Feeds und Bandzahl behandeln ihn wie ein Buch ohne Reihe. Die Reihe bleibt für die übrigen Bände.
        model['series'], model['volume'] = '', 0
    if mode == 'listing':
        return model
    structure = (config.get('structure') or {}).get('chapters') or []
    for ci, chapter in enumerate(structure, start=1):
        subtitle, _ = assemble.readme_parts(base, chapter)
        sections = []
        for si, section in enumerate(chapter.get('sections') or [], start=1):
            explicit = section.get('public') if isinstance(section.get('public'), bool) else chapter.get('public')
            if explicit is False:   # Sichtbarkeit je Kapitel/Abschnitt (#1005): ausdrücklich verborgen, auch wenn abgeschlossen
                continue
            try:
                head, _, _, manuscript = assemble.section_file(base, section)
            except (OSError, yaml.YAMLError, AttributeError):
                continue
            if not manuscript.strip():
                continue
            approved = assemble.section_approved(base, section, head, manuscript)
            # draft (#1005): Text zeigen, Freigaben bleiben unberührt; ebenso ein ausdrückliches public: true
            # (nur dort, wo der Text vom Branch kommt, nicht bei Auflage und Leseprobe)
            if not approved and mode != 'draft' and not (explicit is True and mode == 'approved'):
                continue
            body = assemble.shift_headings(manuscript.strip(), 3)
            text = clean_markdown(body)   # dieselbe Quelle für Leseseite und PDF je Kapitel (#829)
            markup = render_markdown(text)
            sections.append({'id': section.get('id') or '', 'number': f'{ci}.{si}', 'file': f'{ci}-{si}.html', 'title': head.get('title') or section['title'],
                             'html': markup, 'text': plain(markup), 'md': text, 'draft': not approved})
        if sections:
            model['chapters'].append({'number': ci, 'title': chapter['title'], 'subtitle': subtitle, 'sections': sections})
        if mode == 'excerpt' and model['chapters']:
            break
    return model


# ---------------------------------------------------------------- Seiten

class Site:
    def __init__(self, root, out, args, lib_config, books):
        self.root, self.out, self.args = Path(root), Path(out), args
        self.config, self.books = lib_config, books
        self.pub = public_block(lib_config)
        langs = {b['language'] for b in books} or {'de'}
        self.lang = langs.pop() if len(langs) == 1 and next(iter(langs)) in TEXT else 'de'
        self.t = TEXT[self.lang]
        self.name = self.site_title()
        self.description = args.description or ''
        self.search = self.pub.get('search') is True
        repo = self.pub.get('site_repo')
        self.site_repo = repo if isinstance(repo, str) else ''
        self.sort, sort_notes = self.pick_sort()
        self.theme, self.notes = self.pick_theme()
        self.notes += sort_notes
        # Links zu Auflagen und „Fehler melden“ zeigen ins Bibliotheks-Repo; bei privater Bibliothek mit
        # Seiten-Repo kann sie kein Gast öffnen (#925).
        self.link_repo = '' if (args.private and self.site_repo) else args.repo
        self.issues = bool(args.issues) and self.pub.get('feedback', 'off') == 'issue-form' and bool(self.link_repo)
        self.index = []
        self.feed = ''   # Titel der Autodiscovery-Zeile, sobald ein Feed gebaut wird (#1028); der Link entsteht je Seite (#1791)
        self.feed_label = 'Änderungen'
        self.series_feed_links = []
        self.map_points = []   # Punkte der Karte (#828, Q601), von build() gesetzt
        self.register = {}   # {Art: [Eintrag]} des Registers (#828), von build() gesetzt
        self.plugin_menu = []   # [(Titel, Pfad)] der eigenen Seiten aus Plugins (#829), von build() gesetzt
        self.plugin_register = []   # [(Buch, Beitrag)] der Register-Arten aus Plugins (#829)
        self.plugins_used = []   # Namen der Plugins, die etwas beigesteuert haben (#829)
        self.select_pdf = []   # Bücher der Auswahl als PDF (#829, Q613), von build() gesetzt
        self.base_url = ''   # öffentliche Adresse der Seite (#1028, #829), von build() gesetzt

    def site_title(self):
        """Seitentitel (#1766): public.site_title, sonst der Name des Repositorys bzw. der Titel der Bibliothek."""
        wanted = self.pub.get('site_title')
        if isinstance(wanted, str) and wanted.strip():
            return wanted.strip()
        return self.args.repo.split('/')[-1] if self.args.repo else ((self.config.get('project') or {}).get('title') or 'GhostWriter')

    def pick_sort(self):
        """Reihenfolge des Regals und Meldungen (#1766); ein unbekannter Wert fällt auf reihe zurück."""
        wanted = self.pub.get('shelf_sort') or DEFAULT_SORT
        if not isinstance(wanted, str) or wanted not in SORTS:
            return DEFAULT_SORT, [f'Regal-Sortierung „{wanted}“ ist unbekannt (möglich: {", ".join(SORTS)}); es gilt „{DEFAULT_SORT}“.']
        return wanted, []

    def shelf_order(self, books):
        """Bücher in der Reihenfolge des Regals: Reihe/Band/Titel (Vorgabe), Titel, zuletzt geänderte zuerst (#1766)."""
        if self.sort == 'neu':
            return sorted(books, key=lambda b: b['updated'] or '', reverse=True)
        if self.sort == 'titel':
            return sorted(books, key=lambda b: b['title'].lower())
        return sorted(books, key=lambda b: (b['series'], b['volume'], b['title'].lower()))

    def series_order(self, groups):
        """Reihenkacheln in der Reihenfolge des Regals (#1766): nach Reihentitel oder die zuletzt geänderte zuerst."""
        if self.sort == 'neu':
            return sorted(groups, key=lambda kv: max((b['updated'] or '' for b in kv[1]), default=''), reverse=True)
        return sorted(groups, key=lambda kv: self.series_title(kv[0]).lower())

    def volume_order(self, items):
        """Bände einer Reihe: nach Bandnummer (Vorgabe, auch bei „neu“) oder nach Titel (#1766)."""
        if self.sort == 'titel':
            return sorted(items, key=lambda b: b['title'].lower())
        return sorted(items, key=lambda b: (b['volume'] or 10 ** 6, b['title'].lower()))

    def pick_theme(self):
        """Name des Themas und Meldungen; ein unbekannter Name fällt auf neutral zurück (#934)."""
        wanted = getattr(self.args, 'theme', None) or self.pub.get('theme') or DEFAULT_THEME
        notes = []
        if not isinstance(wanted, str) or wanted not in THEMES:
            notes.append(f'Thema „{wanted}“ ist unbekannt (möglich: {", ".join(THEMES)}); es gilt „{DEFAULT_THEME}“.')
            wanted = DEFAULT_THEME
        if (self.root / 'site' / 'templates' / 'style.css').is_file():
            notes.append('site/templates/style.css ersetzt das Grundgerüst; das Thema und site/theme.css werden trotzdem geladen.')
        return wanted, notes

    def collect_plugins(self):
        """Einklinkstellen aller eingeschalteten Plugins einsammeln (#829); ein Fehler einer Stelle wird zum Hinweis."""
        used = set()
        for b in self.books:
            collected = site_plugins.gather(b, self.lang, self.notes)
            for tile in collected['tiles']['home'] + collected['tiles']['book']:
                tile['book_title'] = b['title']
            b['site_plugins'] = collected
            self.plugin_register += [(b, contrib) for contrib in collected['register']]
            used |= {page['plugin'] for page in collected['pages']} | {tile['plugin'] for tile in collected['tiles']['home'] + collected['tiles']['book']}
            used |= {item['plugin'] for item in collected['downloads']} | {contrib['plugin'] for contrib in collected['register']}
            used |= {block['plugin'] for blocks in collected['sidebar'].values() for block in blocks}
        self.plugin_menu = self.menu_entries()
        self.plugins_used = sorted(used)

    def menu_entries(self):
        """[(Titel, Pfad)] der eigenen Seiten für das Menü; heißen zwei gleich, kommt der Buchtitel dazu (#829)."""
        raw = [(page['title'], page['rel'], b['title']) for b in self.books for page in b['site_plugins']['pages']]
        counts = Counter(title for title, _, _ in raw)
        return [(f'{title} ({book})' if counts[title] > 1 else title, rel) for title, rel, book in raw]

    def plugin_pages(self):
        """Eigene Seiten der Plugins (#829), jede mit Menüeintrag; der Text gilt als Markdown und wird bereinigt."""
        for b in self.books:
            for page in b['site_plugins']['pages']:
                body = (f'<nav class="crumbs"><a href="../index.html">{esc(self.name)}</a> / '
                        f'<a href="../buch/{esc(b["slug"])}/index.html">{esc(b["title"])}</a></nav>'
                        f'<article class="plugin-page"><h1>{esc(page["title"])}</h1>{render_markdown(page["text"])}'
                        f'<p class="muted">Plugin {esc(page["plugin"])}</p></article>')
                self.page(page['rel'], f'{page["title"]} – {b["title"]}', body, depth=1, book=b)

    def template(self, name):
        own = self.root / 'site' / 'templates' / name
        return (own if own.is_file() else TEMPLATES / name).read_text(encoding='utf-8')

    def page(self, rel, title, body, depth=0, description='', book=None):
        base = '../' * depth
        nav = [f'<a href="{base}index.html">{esc(self.t["home"])}</a>']
        if self.register or self.plugin_register:
            nav.append(f'<a href="{base}register/index.html">{esc(self.t["register"])}</a>')
        if self.map_points:
            nav.append(f'<a href="{base}karte.html">{esc(self.t["map"])}</a>')
        nav += [f'<a href="{base}{esc(rel)}">{esc(title)}</a>' for title, rel in self.plugin_menu]
        if self.select_pdf:   # Auswahl als PDF (#829, Q613): Link nur, wenn die Seite gebaut wird
            nav.append(f'<a href="{base}auswahl.html">{esc(self.t["select_pdf"])}</a>')
        if self.search:
            nav.append(f'<a href="{base}suche.html">{esc(self.t["search"])}</a>')
        license_text = self.license_text(book)
        theme = '<link rel="stylesheet" href="%sthema.css">' % base
        if (self.out / 'theme.css').is_file():
            theme += '\n<link rel="stylesheet" href="%stheme.css">' % base
        # Der Feed-Link braucht das Präfix der jeweiligen Seite; Template.substitute ersetzt nicht rekursiv,
        # deshalb entsteht die Zeile hier statt vorab mit Platzhalter (#1791).
        feed = (f'<link rel="alternate" type="application/rss+xml" title="{esc(self.feed)}" href="{base}rss.xml">'
                if self.feed else '')
        markup = Template(self.template('base.html')).safe_substitute(
            lang=self.lang, title=esc(f'{title} – {self.name}' if title != self.name else self.name),
            site_name=esc(self.name), base=base, nav=' '.join(nav), body=body, theme=theme,
            logo=self.logo_name, skip=esc(self.t['skip']), built=esc(self.t['built']), feed=feed,
            footer=esc(license_text), description=esc(description or self.description))
        target = self.out / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(markup, encoding='utf-8')

    def license_text(self, book=None):
        if book and book['license']:
            return f'{self.t["license"]}: {book["license"]}'
        if self.args.license_name:
            return f'{self.t["license"]}: {self.args.license_name}'
        lic = self.root / 'LICENSE'
        if lic.is_file():
            first = next((ln.strip() for ln in lic.read_text(encoding='utf-8', errors='replace').splitlines() if ln.strip()), '')
            if first:
                return f'{self.t["license"]}: {first[:80]}'
        return self.t['all_rights']

    def assets(self):
        self.out.mkdir(parents=True, exist_ok=True)
        for name in ('style.css', 'site.js'):
            (self.out / name).write_text(self.template(name), encoding='utf-8')
        (self.out / 'thema.css').write_text((TEMPLATES / 'themes' / f'{self.theme}.css').read_text(encoding='utf-8'), encoding='utf-8')
        theme = self.root / 'site' / 'theme.css'
        if theme.is_file():
            shutil.copy2(theme, self.out / 'theme.css')
        own = sorted((self.root / 'site').glob('logo.*')) if (self.root / 'site').is_dir() else []
        own = [p for p in own if p.suffix.lower() in ('.svg', '.png', '.jpg', '.jpeg', '.webp')]
        if own:
            self.logo_name = 'logo' + own[0].suffix.lower()
            shutil.copy2(own[0], self.out / self.logo_name)
        else:
            self.logo_name = 'logo.svg'
            (self.out / 'logo.svg').write_text(self.template('logo.svg'), encoding='utf-8')

    def home(self):
        t = self.t
        shown = self.shelf_order(self.books)
        body = [f'<header class="hero"><h1>{esc(self.name)}</h1>']
        if self.description:
            body.append(f'<p class="lead">{esc(self.description)}</p>')
        body.append('</header>')
        if not shown:
            body.append(f'<section><h2>{esc(t["shelf"])}</h2><p class="muted">{esc(t["no_books"])}</p></section>')
        else:
            types = sorted({b['type'] for b in shown if b['type']})
            body.append(f'<section><h2>{esc(t["shelf"])}</h2>')
            if len(types) > 1:
                body.append('<p class="filter" data-filter hidden>' +
                            f'<button type="button" data-type="" aria-pressed="true">{esc(t["all"])}</button>' +
                            ''.join(f'<button type="button" data-type="{esc(x)}" aria-pressed="false">{esc(x)}</button>' for x in types) +
                            '</p>')
            groups = {}
            for b in shown:
                if b['series']:
                    groups.setdefault(b['series'], []).append(b)
            singles = [b for b in shown if not b['series']]
            if groups:
                cards = self.series_order(groups.items())
                body.append('<ul class="shelf-series">' + ''.join(self.series_tile(sid, items) for sid, items in cards) + '</ul>')
            if singles:
                body.append('<ul class="shelf">' + ''.join(self.tile(b) for b in singles) + '</ul>')
            body.append('</section>')
            newest = sorted((b for b in shown if b['updated']), key=lambda b: b['updated'], reverse=True)[:5]
            if len(shown) > 1 and newest:
                body.append(f'<section><h2>{esc(t["new"])}</h2><ul class="plain">' + ''.join(self.new_item(b) for b in newest) + '</ul></section>')
        body.append(self.tile_sections('home', shown))
        if self.feed:   # Feed und Änderungsverlauf (#1028): Link nur, wenn beides gebaut wurde
            body.append(f'<p class="feed"><a href="rss.xml">RSS</a> · <a href="aenderungen.html">{esc(self.feed_label)}</a></p>')
            if self.series_feed_links:
                links = ' · '.join(f'<a href="{esc(rel)}">RSS</a> {esc(title)}'
                                   for title, rel in self.series_feed_links)
                body.append(f'<p class="feed series-feeds">{links}</p>')
        self.page('index.html', self.name, '\n'.join(body))

    def tile_sections(self, where, books, prefix=''):
        """Kacheln der Einklinkstelle „Kachel“ (#829) als eigener Abschnitt je Plugin; ohne Kacheln nichts."""
        groups = {}
        for b in books:
            for tile in ((b.get('site_plugins') or {}).get('tiles') or {}).get(where) or []:
                groups.setdefault(tile['plugin_title'], []).append(tile)
        many = len(books) > 1
        out = []
        for title, tiles in groups.items():
            out.append(f'<section class="plugin"><h2>{esc(title)}</h2>' + self.tile_list(tiles, prefix, many) + '</section>')
        return ''.join(out)

    def tile_list(self, tiles, prefix='', with_source=False):
        """Kacheln als Liste: nur Text, ein Ziel nur als relativer Pfad; das Plugin bestimmt den Inhalt, nicht die Seite."""
        out = ['<ul class="plugin-tiles">']
        for tile in tiles:
            inside = f'<strong>{esc(tile["title"])}</strong>'
            if tile['text']:
                inside += f'<span>{esc(tile["text"])}</span>'
            if with_source and tile.get('book_title'):
                inside += f'<span class="muted">{esc(tile["book_title"])}</span>'
            out.append(f'<li><a href="{prefix}{esc(tile["href"])}">{inside}</a></li>' if tile['href'] else f'<li>{inside}</li>')
        out.append('</ul>')
        return ''.join(out)

    def plugin_sidebar(self, b, s):
        """Blöcke der Einklinkstelle „Seitenleiste“ für diesen Abschnitt (#829): Überschrift, Angaben, Text."""
        blocks = ((b.get('site_plugins') or {}).get('sidebar') or {}).get(s.get('id')) or []
        out = []
        for block in blocks:
            part = [f'<p><strong>{esc(block["title"])}</strong></p>']
            if block['rows']:
                part.append('<dl class="facts">' + ''.join(f'<dt>{esc(k)}</dt><dd>{esc(v)}</dd>' for k, v in block['rows']) + '</dl>')
            if block['text']:
                part.append(f'<p>{esc(block["text"])}</p>')
            out.append('<section class="plugin-facts">' + ''.join(part) + '</section>')
        return ''.join(out)

    def plugin_downloads(self, b, out_dir):
        """Dateien der Einklinkstelle „Download“ neben PDF und EPUB (#829): nur angegebene Dateien, nur aus exports/<plugin>/."""
        files = (b.get('site_plugins') or {}).get('downloads') or []
        links = []
        for item in files:
            target = out_dir / 'downloads' / item['plugin'] / item['path']
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(item['source'], target)
            title = f' title="{esc(item["description"])}"' if item['description'] else ''
            links.append(f'<a href="downloads/{esc(item["plugin"])}/{esc(item["path"])}"{title}>{esc(item["label"])}</a>')
        return links

    def series_info(self, sid):
        return next((x for x in (self.meta_series or []) if x.get('id') == sid), {})

    def series_title(self, sid):
        """Titel der Reihe aus library.json; ohne Eintrag ein lesbarer Ersatz statt der rohen ID."""
        title = (self.series_info(sid).get('title') or '').strip()
        if title:
            return title
        plain_id = re.sub(r'^(?:ser|series|reihe)[-_]', '', str(sid), flags=re.I)
        plain_id = re.sub(r'[-_]+', ' ', plain_id).strip() or str(sid)
        return plain_id[:1].upper() + plain_id[1:]

    @staticmethod
    def series_anchor(sid):
        return 'reihe-' + (re.sub(r'[^a-z0-9]+', '-', str(sid).lower()).strip('-') or 'reihe')

    def crumbs(self, b, with_book=False):
        """Pfadleiste (#1064): Bibliothek / Serie / Buch. Die Serie verlinkt ihren Anker auf der Startseite,
        eine eigene Serienseite gibt es nicht; Bücher ohne Serie behalten die bisherige Leiste."""
        parts = [f'<a href="../../index.html">{esc(self.name)}</a>']
        if b['series']:
            parts.append(f'<a href="../../index.html#{self.series_anchor(b["series"])}">{esc(self.series_title(b["series"]))}</a>')
        if with_book:
            parts.append(f'<a href="index.html">{esc(b["title"])}</a>')
        return '<nav class="crumbs">' + ' / '.join(parts) + '</nav>'

    def cover_mark(self, b, prefix='buch/'):
        """Umschlag des Buchs oder, ohne Umschlag, eine lesbare Titelkarte."""
        if b['cover']:
            return (f'<img src="{prefix}{esc(b["slug"])}/cover{b["cover"].suffix.lower()}" '
                    f'alt="{esc(self.t["cover"])} {esc(b["title"])}" loading="lazy">')
        title = b.get('cover_title') or b['title']
        return f'<span class="initial" aria-hidden="true">{esc(title)}</span>'

    def series_tile(self, sid, items):
        t = self.t
        items = self.volume_order(items)
        n = len(items)
        info = self.series_info(sid)
        anchor = self.series_anchor(sid)
        title = self.series_title(sid)
        authors = []
        for b in items:
            if b['author'] and b['author'] not in authors:
                authors.append(b['author'])
        by = ', '.join(authors)
        count = f'{n} {t["volumes_one"] if n == 1 else t["volumes"]}'
        types = '|'.join(sorted({b['type'] for b in items if b['type']}))
        strip = ''.join(f'<span class="vol">{self.cover_mark(b)}</span>' for b in items[:4])
        if n > 4:
            strip += f'<span class="more">+{n - 4}</span>'
        subtitle = (info.get('subtitle') or '').strip()   # Serienuntertitel (#1015): eigener Wert für die Vorlage
        by_text = book_metadata.series_by_text(authors, t['by'], t['after_works'], t['and_word']) if by else ''
        sub_line = f'<span class="muted subtitle">{esc(subtitle)}</span>' if subtitle else ''
        # Vorgabe: Untertitel statt der aus den Bänden zusammengesetzten Autorenliste, sonst die Autorenliste wie bisher
        byline = sub_line or (f'<span class="muted">{esc(by_text)}</span>' if by else '')
        card_extra = subtitle or by_text
        description = f'\n<p>{esc(info["description"])}</p>' if info.get('description') else ''
        has_covers = any(b['cover'] for b in items)
        volume_class = 'volumes' if has_covers else 'volumes volumes-text'
        volumes = ''.join(
            f'<li><a href="buch/{esc(b["slug"])}/index.html">' + (self.cover_mark(b) if has_covers else '')
            + (f'<span class="muted">{esc(t["volume"])} {b["volume"]}</span>' if b['volume'] else '')
            + f'<strong>{esc(b["title"])}</strong></a></li>' for b in items)
        return Template(self.template('series-tile.html')).safe_substitute(
            types=esc(types), anchor=anchor, strip=strip, badge=esc(t['series_badge']), count=esc(count), title=esc(title),
            subtitle=esc(subtitle), subtitle_line=sub_line, authors=esc(by), by_line=(f'<span class="muted">{esc(by_text)}</span>' if by else ''),
            byline=byline, card_by=(f' · {esc(card_extra)}' if card_extra else ''), description=description,
            show_volumes=esc(t['show_volumes']), start_href=f'buch/{esc(items[0]["slug"])}/index.html',
            start_label=esc(t['start_vol1']), volume_class=volume_class, vols_label=esc(t['series_vols']), volumes=volumes)

    def new_item(self, b):
        link = f'<a href="buch/{esc(b["slug"])}/index.html">{esc(b["title"])}</a>'
        date = f' <span class="muted">{esc(b["updated"][:10])}</span>'
        if not b['series']:
            return f'<li>{link}{date}</li>'
        t = self.t
        vol = f'{esc(t["volume"])} {b["volume"]} – ' if b['volume'] else ''
        ref = f'<a href="#{self.series_anchor(b["series"])}">{esc(self.series_title(b["series"]))}</a>'
        return (f'<li><span class="muted">{esc(t["new_in_series"])}</span> {ref}: '
                f'<a href="buch/{esc(b["slug"])}/index.html">{vol}{esc(b["title"])}</a>{date}</li>')

    def tile(self, b):
        cover = f'<img src="buch/{esc(b["slug"])}/cover{b["cover"].suffix.lower()}" alt="{esc(self.t["cover"])} {esc(b["title"])}" loading="lazy">' if b['cover'] else ''
        return (f'<li data-type="{esc(b["type"])}"><a href="buch/{esc(b["slug"])}/index.html">{cover}'
                f'<strong>{esc(b["title"])}</strong>'
                + (f'<span>{esc(b["subtitle"])}</span>' if b['subtitle'] else '')
                + (f'<span class="muted">{esc(book_metadata.by_text(b["author"], self.t["by"]))}</span>' if b['author'] else '')
                + '</a></li>')

    def book(self, b):
        t, rel = self.t, f'buch/{b["slug"]}'
        out_dir = self.out / rel
        out_dir.mkdir(parents=True, exist_ok=True)
        if b['cover']:
            shutil.copy2(b['cover'], out_dir / f'cover{b["cover"].suffix.lower()}')
        body = [self.crumbs(b), '<article class="book">']
        if b['cover']:
            body.append(f'<img class="cover" src="cover{b["cover"].suffix.lower()}" alt="{esc(t["cover"])} {esc(b["title"])}">')
        body.append(f'<h1>{esc(b["title"])}</h1>')
        if b['subtitle']:
            body.append(f'<p class="lead">{esc(b["subtitle"])}</p>')
        if b['author']:
            body.append(f'<p class="muted">{esc(book_metadata.by_text(b["author"], t["by"]))}</p>')
        basis_line = book_metadata.text_basis_line(b.get('book_meta') or {}, self.lang)
        if basis_line:
            body.append(f'<p class="muted">{esc(basis_line)}</p>')
        if b['series']:
            body.append(f'<p class="muted">{esc(t["series_badge"])}: <a href="../../index.html#{self.series_anchor(b["series"])}">{esc(self.series_title(b["series"]))}</a>' + (f', {esc(t["volume"])} {b["volume"]}' if b['volume'] else '') + '</p>')
        if b['short'] or b['description']:
            body.append('<div class="description">' + render_markdown(b['description'] or b['short']) + '</div>')
        if b['notices']:
            body.append(f'<aside class="notice" aria-label="{esc(t["notices"])}">' + ''.join(f'<p>{esc(n)}</p>' for n in b['notices']) + '</aside>')
        if b['mode'] == 'listing':
            body.append(f'<p class="muted">{esc(t["listing"])}</p>')
        elif not b['chapters']:
            body.append(f'<p class="muted">{esc(t["no_text"])}</p>')
        else:
            body.append(f'<h2>{esc(t["toc"])}</h2>' + (f'<p class="muted">{esc(t["excerpt"])}</p>' if b['mode'] == 'excerpt' else '')
                        + (f'<p class="notice">{esc(t["draft_book"])}</p>' if b['mode'] == 'draft' else ''))
            body.append('<ol class="toc">' + ''.join(
                f'<li><strong>{esc(c["title"])}</strong>' + (f'<br><span class="muted">{esc(c["subtitle"])}</span>' if c['subtitle'] else '') +
                '<ul>' + ''.join(f'<li><a href="{esc(s["file"])}">{esc(self.num(b, s))}{esc(s["title"])}</a>' + (f' <span class="muted">({esc(t["draft"])})</span>' if s.get('draft') else '') + '</li>' for s in c['sections']) +
                '</ul></li>' for c in b['chapters']) + '</ol>')
        if b['editions']:
            body.append(f'<h2>{esc(t["editions"])}</h2><ul class="plain">' + ''.join(
                f'<li>{esc(t["edition"])} {esc(e.get("number", ""))}'
                + (f' <span class="muted">{esc(str(e.get("date", ""))[:10])}</span>' if e.get('date') else '')
                + (f' – <a href="https://github.com/{esc(self.link_repo)}/releases/tag/{esc(e["tag"])}">{esc(e["tag"])}</a>' if self.link_repo else '')
                + '</li>' for e in b['editions']) + '</ul>')
        links = []
        if b['downloads'] and self.link_repo and b['editions']:
            tag = b['editions'][-1]['tag']
            links += [f'<a href="https://github.com/{esc(self.link_repo)}/releases/tag/{esc(tag)}">{esc(d.upper())}</a>' for d in b['downloads']]
        plugin_links = self.plugin_downloads(b, out_dir)   # #829: Dateien der Plugins neben PDF und EPUB
        if links or plugin_links:
            body.append(f'<p class="downloads">{esc(t["downloads"])}: ' + ', '.join(links + plugin_links) + '</p>')
        body.append(self.tile_sections('book', [b], '../../'))
        body.append('</article>')
        self.page(f'{rel}/index.html', b['title'], '\n'.join(body), depth=2, description=b['short'], book=b)
        for c in b['chapters']:
            self.chapter(b, c, rel)

    def num(self, b, s):
        """Nummer vor dem Abschnittstitel (#1400); ohne `typesetting.number_headings` leer, ID und Dateiname behalten sie."""
        return f'{s["number"]} ' if b.get('numbered', True) else ''

    def chapter(self, b, c, rel):
        t = self.t
        flat = [(ch, s) for ch in b['chapters'] for s in ch['sections']]
        for idx, (ch, s) in enumerate(flat):
            if ch is not c:
                continue
            nav = []
            if idx:
                nav.append(f'<a rel="prev" href="{esc(flat[idx - 1][1]["file"])}">← {esc(t["prev"])}: {esc(flat[idx - 1][1]["title"])}</a>')
            if idx + 1 < len(flat):
                nav.append(f'<a rel="next" href="{esc(flat[idx + 1][1]["file"])}">{esc(t["next"])}: {esc(flat[idx + 1][1]["title"])} →</a>')
            mentions = s.get('mentions') or []
            here = ''
            if mentions and self.register:
                here = (f'<p><strong>{esc(t["in_section"])}</strong></p><ul class="side mentions">' + ''.join(
                    f'<li><a href="../../{esc(e["href"])}">{esc(e["name"])}</a></li>' for e in mentions) + '</ul>')
            toc = ''.join(f'<li{" aria-current=\"page\"" if x is s else ""}><a href="{esc(x["file"])}">{esc(self.num(b, x))}{esc(x["title"])}</a></li>' for x in c['sections'])
            here += self.plugin_sidebar(b, s)   # #829: Angaben der Plugins neben dem Lesetext
            report = ''
            if self.issues and self.link_repo:
                title = f'{b["title"]}, {self.num(b, s)}{s["title"]}'
                report = (f'<p class="report"><a href="https://github.com/{esc(self.link_repo)}/issues/new?title='
                          f'{esc(title.replace(" ", "+"))}">{esc(t["report"])}</a></p>')
            draft = f'<p class="notice draft">{esc(t["draft"])}</p>' if s.get('draft') else ''
            chapter_label = f'{esc(t["chapter"])} {c["number"]}: ' if b.get('numbered', True) else ''
            body = (f'{self.crumbs(b, True)}'
                    f'<div class="reading"><aside><p><strong>{chapter_label}{esc(c["title"])}</strong></p><ol class="side">{toc}</ol>{here}</aside>'
                    f'<article><h1>{esc(self.num(b, s))}{esc(s["title"])}</h1>{draft}{s["html"]}{report}</article></div>'
                    f'<nav class="pager">{" ".join(nav)}</nav>')
            self.page(f'{rel}/{s["file"]}', f'{s["title"]} – {b["title"]}', body, depth=2, book=b)
            self.index.append({'u': f'{rel}/{s["file"]}', 't': f'{self.num(b, s)}{s["title"]}', 'b': b['title'],
                               'c': c['title'], 'x': s['text']})

    def apply_register(self):
        """Verweise im Lesetext (#828): erstes Vorkommen jedes Eintrags eines Abschnitts verlinkt auf seine Seite."""
        for b in self.books:
            for c in b['chapters']:
                for s in c['sections']:
                    s['html'] = site_register.link_section(s['html'], s.get('mentions') or [], '../../')

    def register_pages(self):
        """Register-Übersicht und eine Seite je Eintrag (#828)."""
        t = self.t
        body = [f'<h1>{esc(t["register"])}</h1><p class="muted">{esc(t["register_hint"])}</p>']
        for kind, entries in self.register.items():
            body.append(f'<section><h2>{esc(t[kind])}</h2><ul class="plain register">' + ''.join(
                f'<li><a href="{esc(kind)}/{esc(e["slug"])}.html">{esc(e["name"])}</a></li>' for e in entries) + '</ul></section>')
        body.append(self.register_plugin_overview())
        text = '\n'.join(body)
        self.page('register/index.html', t['register'], text, depth=1)
        self.register_plugin_pages()
        for kind, entries in self.register.items():
            for e in entries:
                out = [f'<nav class="crumbs"><a href="../../index.html">{esc(self.name)}</a> / <a href="../index.html">{esc(t["register"])}</a> / {esc(t[kind])}</nav>',
                       f'<article class="entry"><h1>{esc(e["name"])}</h1>']
                for slug, info in e['books'].items():
                    b = info['model']
                    out.append(f'<section><h2><a href="../../buch/{esc(b["slug"])}/index.html">{esc(b["title"])}</a></h2>')
                    if info['kind']:
                        out.append(f'<p class="muted">{esc(info["kind"])}</p>')
                    if info['short']:
                        out.append(f'<p>{esc(info["short"])}</p>')
                    out.append(f'<h3>{esc(t["occurrences"])}</h3><ul class="plain">' + ''.join(
                        f'<li><a href="../../buch/{esc(b["slug"])}/{esc(s["file"])}">{esc(self.num(b, s))}{esc(s["title"])}</a></li>'
                        for s in info['sections']) + '</ul></section>')
                out.append('</article>')
                self.page(e['href'], f'{e["name"]} – {t["register"]}', '\n'.join(out), depth=2)

    def register_plugin_overview(self):
        """Register-Arten der Plugins (#829) in der Übersicht; leere Liste, wenn kein Plugin eine beisteuert."""
        out = []
        for model, contrib in self.plugin_register:
            part = [f'<section class="plugin"><h2>{esc(contrib["title"])}</h2>']
            for kind in contrib['kinds']:
                part.append(f'<h3>{esc(kind["title"])}</h3><ul class="plain register">' + ''.join(
                    f'<li><a href="{esc(e["href"].split("register/", 1)[-1])}">{esc(e["name"])}</a></li>'
                    for e in kind['entries']) + '</ul>')
            part.append(f'<p class="muted">Plugin {esc(contrib["plugin"])} · '
                        f'<a href="../buch/{esc(model["slug"])}/index.html">{esc(model["title"])}</a></p></section>')
            out.append(''.join(part))
        return ''.join(out)

    def register_plugin_pages(self):
        """Eine Seite je Eintrag der Register-Arten aus Plugins (#829), mit den Fundstellen im Buch."""
        t = self.t
        for model, contrib in self.plugin_register:
            for kind in contrib['kinds']:
                for entry in kind['entries']:
                    out = [f'<nav class="crumbs"><a href="../../../../index.html">{esc(self.name)}</a> / '
                           f'<a href="../../../index.html">{esc(t["register"])}</a> / {esc(kind["title"])}</nav>',
                           f'<article class="entry"><h1>{esc(entry["name"])}</h1>']
                    if entry['kind']:
                        out.append(f'<p class="muted">{esc(entry["kind"])}</p>')
                    if entry['short']:
                        out.append(f'<p>{esc(entry["short"])}</p>')
                    out.append(f'<h3><a href="../../../../buch/{esc(model["slug"])}/index.html">{esc(model["title"])}</a></h3>'
                               f'<h4>{esc(t["occurrences"])}</h4><ul class="plain">' + ''.join(
                                   f'<li><a href="../../../../buch/{esc(model["slug"])}/{esc(s["file"])}">{esc(s["number"])} {esc(s["title"])}</a></li>'
                                   for s in entry['sections']) + '</ul>')
                    out.append(f'<p class="muted">Plugin {esc(contrib["plugin"])}</p></article>')
                    self.page(entry['href'], f'{entry["name"]} – {t["register"]}', '\n'.join(out), depth=4)

    def search_page(self):
        t = self.t
        body = (f'<h1>{esc(t["search"])}</h1><form role="search" id="gw-search"><label for="q">{esc(t["search"])}</label>'
                f'<input id="q" type="search" autocomplete="off"></form><p class="muted" id="hint">{esc(t["search_hint"])}</p>'
                f'<noscript><p>{esc(t["noscript"])}</p></noscript><ul id="results" class="plain" aria-live="polite"></ul>'
                f'<script>window.GW_SEARCH={json.dumps({"none": t["none"], "results": t["results"]}, ensure_ascii=False)};</script>')
        self.page('suche.html', t['search'], body)
        (self.out / 'search-index.json').write_text(json.dumps(self.index, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

    meta_series = ()


def readme_text(site):
    """README.md aus dem Regal (generated, #825): Name, Beschreibung, Bücher mit Kurzbeschreibung."""
    lines = [f'# {site.name}', '']
    if site.description:
        lines += [site.description, '']
    lines += [f'## {site.t["shelf"]}', '']
    for b in site.shelf_order(site.books):
        line = f'- **{b["title"]}**' + (f' – {b["subtitle"]}' if b['subtitle'] else '') + (f' ({book_metadata.by_text(b["author"], site.t["by"])})' if b['author'] else '')
        lines.append(line + (f': {b["short"]}' if b['short'] else ''))
    return '\n'.join(lines).rstrip() + '\n'


# ---------------------------------------------------------------- Prüfung

def build_feed(site, models, args):
    """RSS-Feed und Änderungsverlauf (#1028, Q153): nur mit Basis-URL, sonst ohne absolute Links nichts."""
    import site_feeds
    base = site_feeds.absolute_base(getattr(args, 'base_url', ''), getattr(args, 'pages_cname', '') or '')
    if not base:
        print('ⓘ Ohne --base-url (oder Pages-Adresse) wird kein RSS-Feed gebaut.', file=sys.stderr)
        return
    raw = site_feeds.read_state_file(args.feed_state) if getattr(args, 'feed_state', '') else None
    if raw is None and getattr(args, 'feed_state_url', ''):
        try:
            with urllib.request.urlopen(args.feed_state_url, timeout=20) as fh:
                raw = fh.read().decode('utf-8')
        except (OSError, ValueError) as error:
            print(f'ⓘ Vorheriger Feed-Zustand nicht lesbar ({error}); es gilt der Erstlauf.', file=sys.stderr)
    events, state = site_feeds.events_for(models, site_feeds.load_state(raw))
    site.out.mkdir(parents=True, exist_ok=True)
    (site.out / 'rss.xml').write_text(site_feeds.rss(site.name, base, site.lang, events), encoding='utf-8')
    (site.out / 'feed-state.json').write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding='utf-8')
    titles = {}
    for b in models:
        if b.get('series'):
            titles.setdefault(b['series'], site.series_title(b['series']))
    for rel, xml, title in site_feeds.series_feeds(site.name, base, site.lang, state.get('series') or {}, titles):
        target = site.out / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(xml, encoding='utf-8')
        site.series_feed_links.append((title, rel))
    text = site_feeds.TEXT.get(site.lang, site_feeds.TEXT['de'])
    site.feed_label = text['history']
    site.feed = text['feed_link']   # Link im Seitenkopf entsteht je Seite aus dem Titel (#1791)
    site.page('aenderungen.html', text['history'], site_feeds.history_html(site.name, base, site.lang, events))
    print(f'✓ Feed: {len(events)} Meldungen, höchstens {site_feeds.MAX}', file=sys.stderr)


def scan_output(out, pdf_files=()):
    """Unerlaubte Pfade, Dateiarten, Schlüsselmuster und übrig gebliebene Platzhalter in der fertigen Seite;
    nie die Werte nennen. `pdf_files` sind die selbst erzeugten PDFs der Auswahl (#829): nur sie dürfen .pdf sein."""
    pdf_files = {str(p).replace('\\', '/') for p in pdf_files}
    problems = []
    for p in sorted(Path(out).rglob('*')):
        if p.is_symlink():
            problems.append(f'{p.relative_to(out)}: symbolischer Link')
            continue
        if not p.is_file():
            continue
        rel = p.relative_to(out)
        if any(part in DENY for part in rel.parts):
            problems.append(f'{rel}: Pfad steht auf der Sperrliste')
        suffix = p.suffix.lower()
        if suffix == '.pdf' and str(rel).replace('\\', '/') in pdf_files:
            continue   # erzeugte Kapitel-PDFs der Auswahl: Binärdatei, nur hier erlaubt (#829)
        if suffix not in OUTPUT_SUFFIXES:
            problems.append(f'{rel}: Dateiart nicht erlaubt')
            continue
        if p.suffix.lower() in ('.png', '.jpg', '.jpeg', '.webp'):
            continue
        text = p.read_text(encoding='utf-8', errors='replace')
        for name, pattern in SECRET_PATTERNS.items():
            if re.search(pattern, text):
                problems.append(f'{rel}: Schlüsselmuster ({name})')
        if p.suffix.lower() == '.html' and PLACEHOLDER.search(text):
            # Ein stehen gebliebener Platzhalter heißt: eine Vorlage wurde nicht ersetzt (#1791).
            problems.append(f'{rel}: Platzhalter der Vorlage nicht ersetzt')
    return problems


def status(site, private, shown):
    if private and not site.site_repo:
        return False, 'nicht veröffentlicht: Repo ist privat'
    if site.pub.get('site') is not True:
        return False, 'nicht veröffentlicht: public.site ist nicht eingeschaltet'
    if site.site_repo:
        # #925, Q434: Die Bibliothek bleibt privat; veröffentlicht wird nur das Seiten-Repo.
        return True, f'veröffentlichbar (Seiten-Repo {site.site_repo})'
    if not shown:
        # #915: leeres Regal veröffentlichen, damit keine alte Seite stehen bleibt
        return True, 'leere Bibliothek veröffentlicht: kein Buch mit public.show: true'
    return True, 'veröffentlichbar'


def build(args):
    root = Path(args.root).resolve()
    out = Path(args.output).resolve()
    if out.exists():
        shutil.rmtree(out)
    with tempfile.TemporaryDirectory() as work:
        config, entries = discover(root, args.namespace, work)
        meta, series = {}, []
        lib_json = root / 'library.json'
        if lib_json.is_file():
            try:
                data = json.loads(lib_json.read_text(encoding='utf-8'))
                meta = {b['branch']: b for b in data.get('books') or []}
                series = data.get('series') or []
            except (ValueError, KeyError):
                pass
        models, branch_of = [], {}
        for e in entries:
            e['cwd'] = root
            m = book_model(e, config, meta)
            if m:
                models.append(m)
                branch_of.setdefault(m['slug'], []).append(e['branch'] or '(Standard-Branch)')
        slugs = [m['slug'] for m in models]
        if len(slugs) != len(set(slugs)):
            dup = '; '.join(f'{slug}: {", ".join(b)}' for slug, b in sorted(branch_of.items()) if len(b) > 1)
            print(f'✗ Zwei Bücher haben denselben Kurztitel-Slug ({dup}); die Seite wird nicht gebaut.', file=sys.stderr)
            return 1
        site = Site(root, out, args, config, models)
        site.meta_series = series
        site.collect_plugins()   # #829: Einklinkstellen der eingeschalteten Plugins
        site.assets()
        site.register = site_register.collect(models)
        site.apply_register()
        site.map_points = site_map.points(site.register)
        build_feed(site, models, args)
        # Auswahl als PDF (#829): Buchliste steht vor dem Seitenbau fest, damit der Menüpunkt auf jeder Seite erscheint.
        import site_pdf
        site.select_pdf = [b['slug'] for b in site_pdf.offered(models)] if site_pdf.tools_ready() else []
        for note in site.notes:
            print(f'ⓘ {note}', file=sys.stderr)
        site.home()
        for m in models:
            site.book(m)
        site.plugin_pages()
        if site.register or site.plugin_register:
            site.register_pages()
        if site.map_points:
            site.page('karte.html', site.t['map'], site_map.page_body(site.map_points, site.t))
        if site.search:
            site.search_page()
        pdf_files = site_pdf.build(site, args)   # Kapitel-PDFs, Verzeichnis und Auswahlseite (#829)
        if args.readme_out:
            Path(args.readme_out).write_text(readme_text(site), encoding='utf-8')
    problems = scan_output(out, pdf_files)
    if problems:
        for line in problems:
            print(f'✗ {line}', file=sys.stderr)
        print('✗ Die Seite wird nicht veröffentlicht: Die Prüfung vor dem Hochladen hat etwas gefunden.', file=sys.stderr)
        return 2
    publish, reason = status(site, args.private, models)
    (out / 'site-status.json').write_text(json.dumps(
        {'publish': publish, 'reason': reason, 'site_repo': site.site_repo, 'site_title': site.name,
         'books': [m['slug'] for m in models], 'search': site.search, 'theme': site.theme, 'sort': site.sort,
         'plugins': site.plugins_used, 'select_pdf': site.select_pdf, 'notes': site.notes},
        ensure_ascii=False, indent=2), encoding='utf-8')
    gh_out = os.environ.get('GITHUB_OUTPUT')
    if gh_out:
        with open(gh_out, 'a', encoding='utf-8') as fh:
            fh.write(f'publish={"true" if publish else "false"}\nreason={reason}\nsite_repo={site.site_repo}\n')
    print(f'{"✓" if publish else "ⓘ"} {reason}: {len(models)} Buch/Bücher, {len(site.index)} Abschnitte im Index → {out}')
    return 0


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('root', nargs='?', default=str(ROOT))
    ap.add_argument('-o', '--output', default='_site')
    ap.add_argument('--repo', default=os.environ.get('GITHUB_REPOSITORY', ''), help='owner/name (Name im Kopf, Links zu Auflagen und Fehlermeldungen)')
    ap.add_argument('--description', default=os.environ.get('GW_REPO_DESCRIPTION', ''), help='Beschreibung des Repositorys')
    ap.add_argument('--private', action='store_true', default=os.environ.get('GW_REPO_PRIVATE', '').lower() == 'true')
    ap.add_argument('--issues', action='store_true', default=os.environ.get('GW_REPO_ISSUES', '').lower() == 'true',
                    help='Issues sind eingeschaltet („Fehler melden“)')
    ap.add_argument('--license-name', default=os.environ.get('GW_LICENSE_NAME', ''))
    ap.add_argument('--namespace', default='refs/remotes/origin', help='Git-Namensraum der Buch-Branches')
    ap.add_argument('--base-url', default=os.environ.get('GW_BASE_URL', ''), help='öffentliche Adresse der Seite für absolute Links im Feed (#1028)')
    ap.add_argument('--pages-cname', default=os.environ.get('GW_PAGES_CNAME', ''), help='eigene Domain aus den Pages-Einstellungen')
    ap.add_argument('--feed-state', default=os.environ.get('GW_FEED_STATE', ''), help='vorheriger Feed-Zustand als Datei (lokaler Lauf)')
    ap.add_argument('--feed-state-url', default=os.environ.get('GW_FEED_STATE_URL', ''), help='vorheriger Feed-Zustand als URL der veröffentlichten Seite')
    ap.add_argument('--select-pdf-state', default=os.environ.get('GW_SELECT_PDF_STATE', ''), help='vorheriger Zustand der Auswahl als PDF als Datei (lokaler Lauf, #829)')
    ap.add_argument('--select-pdf-state-url', default=os.environ.get('GW_SELECT_PDF_STATE_URL', ''), help='vorheriger Zustand der Auswahl als PDF als URL der veröffentlichten Seite (#829)')
    ap.add_argument('--theme', help='Thema für diesen Bau (überschreibt public.theme): ' + ', '.join(THEMES))
    ap.add_argument('--readme-out', help='README.md aus dem Regal hierher schreiben')
    return build(ap.parse_args(argv[1:]))


if __name__ == '__main__':
    sys.exit(main(sys.argv))
