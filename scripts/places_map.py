#!/usr/bin/env python3
"""Karte der Schauplätze mit Zeitachse (#648, Stufe 1): wer war wann wo.

Liest nur: Orte mit `position` aus story/places.yml (#707), Stationen aus story/chronology.yml (Einträge mit
`place` und optional `characters`, `chapter`, Datum bzw. Erzähltag), Abschnitte der Orte (`sections`).
Ohne KI und ohne Netz; nichts wird im Buch geändert außer der Ausgabedatei bei `export`.

- Punkte nach Herkunft der Koordinate (`source`: bestätigt, aus der Vorlage, hergeleitet, geschätzt),
  `accuracy` als Unschärfekreis, Gradnetz und Maßstab (keine Kartenkacheln, damit die Datei ohne Netz lesbar bleibt).
- Route je Figur: ihre Stationen in zeitlicher Reihenfolge (gleiche Sortierung wie die Chronologie).
- Orte ohne `position` (auch erfundene Orte) stehen in der Liste „ohne Koordinate“. Ein gewählter Ersatzort für
  einen erfundenen Ort ist eine `position` mit `source: estimate` und einer `note`.

Aufruf:
  python3 scripts/places_map.py <buch> text   [Filter] [--language en]       Textfassung für den Chat
  python3 scripts/places_map.py <buch> export [Filter] [--format html|svg|png] [--out story/karte.html] [--language en]
  python3 scripts/places_map.py <buch> export --format png --image mat-nachwort --caption "Übersichtskarte"
Filter: --character char-… (mehrfach), --chapter ch-…, --from/--to (Datum 1944, 1944-05, 1944-05-12 oder Erzähltag
als ganze Zahl, z. B. -3). `export` schreibt story/karte.html (Karte, Legende, Zeitachse, Orte ohne Koordinate) bzw.
mit --format svg story/karte.svg (nur die Karte) oder --format png story/karte.png (Buchsatz). `--image` legt das PNG
zusätzlich als Entwurfsbild in einen Vor- oder Nachsatz und gibt den Verweis aus; Freigabe und Manuskripttext bleiben
beim Autor. Widget und Text sind Arbeitsmittel; nur das ausdrücklich freigegebene Bild kommt in eine Auflage.
"""
import argparse
import datetime
import html
import io
import json
import math
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import chronology as chron  # noqa: E402
from positions import EARTH_M, to_m  # noqa: E402
from render_view import load  # noqa: E402

SOURCES = ('confirmed', 'text', 'derived', 'estimate')
SOURCE_COLOR = {'confirmed': '#2f6f4e', 'text': '#3d6fa8', 'derived': '#a8782f', 'estimate': '#8a4fa8', None: '#666666'}
ROUTE_COLORS = ('#c0392b', '#1f77b4', '#2ca02c', '#9467bd', '#e67e22', '#17becf', '#8c564b', '#d62728')
EXPORT = {'html': 'story/karte.html', 'svg': 'story/karte.svg', 'png': 'story/karte.png'}

TEXT = {
    'de': {'title': 'Karte der Schauplätze', 'with': 'mit Lage', 'without': 'ohne Koordinate', 'stations': 'Stationen',
           'place_one': 'Ort', 'places': 'Orte', 'station_one': 'Station', 'routes': 'Wer war wann wo',
           'none_char': 'ohne Figur', 'empty': 'Noch kein Ort mit Koordinate (`position` in `story/places.yml`).',
           'no_stations': 'Keine Stationen: Einträge der Chronologie mit `place` fehlen.',
           'legend': 'Herkunft der Koordinate', 'accuracy': 'Genauigkeit', 'filter': 'Filter', 'images': 'Bilder',
           'head': ('Wann', 'Wo', 'Wer', 'Was', 'Kapitel', 'ID'), 'nopos': 'keine Lage', 'all': 'alle',
           'src': {'confirmed': 'bestätigt', 'text': 'aus der Vorlage', 'derived': 'hergeleitet', 'estimate': 'geschätzt',
                   None: 'Herkunft offen'},
           'foot': 'Erzeugt aus story/places.yml und story/chronology.yml; Arbeitsmittel, nie Teil des Buchs. '
                   'Nur bestätigte Koordinaten hat der Autor geprüft.'},
    'en': {'title': 'Map of places', 'with': 'with position', 'without': 'without coordinates', 'stations': 'stations',
           'place_one': 'place', 'places': 'places', 'station_one': 'station', 'routes': 'Who was where when',
           'none_char': 'without character', 'empty': 'No place with coordinates yet (`position` in `story/places.yml`).',
           'no_stations': 'No stations: chronology entries with `place` are missing.',
           'legend': 'Origin of the coordinates', 'accuracy': 'accuracy', 'filter': 'Filter', 'images': 'images',
           'head': ('When', 'Where', 'Who', 'What', 'Chapter', 'ID'), 'nopos': 'no position', 'all': 'all',
           'src': {'confirmed': 'confirmed', 'text': 'from the source text', 'derived': 'derived', 'estimate': 'estimated',
                   None: 'origin unknown'},
           'foot': 'Generated from story/places.yml and story/chronology.yml; working material, never part of the book. '
                   'Only confirmed coordinates have been checked by the author.'},
}


# ---------- Daten ----------

def read_places(base):
    p = Path(base) / 'story' / 'places.yml'
    items = ((yaml.safe_load(p.read_text(encoding='utf-8')) or {}).get('places') or []) if p.is_file() else []
    return [x for x in items if isinstance(x, dict) and x.get('id')]


def resolver(places):
    """Ort zu einer Angabe in der Chronologie: ID (pl-…), sonst Name bzw. andere Bezeichnung (ohne Groß/klein)."""
    by_id = {p['id']: p for p in places}
    by_name = {}
    for p in places:
        for n in [p.get('name')] + list(p.get('aliases') or []):
            if n:
                by_name.setdefault(str(n).strip().lower(), p)
    return lambda ref: by_id.get(ref) or by_name.get(str(ref or '').strip().lower())


def chapter_sections(config, chapter_id):
    for ch in (config.get('structure') or {}).get('chapters') or []:
        if ch.get('id') == chapter_id:
            return {chapter_id} | {s.get('id') for s in ch.get('sections') or []}
    return None


def parse_bound(text, upper=False):
    """--from/--to: Datum (Jahr, Monat, Tag) oder Erzähltag (ganze Zahl) → Tag im Kalender der Chronologie."""
    if text is None or text == '':
        return None
    s = str(text).strip().replace('−', '-')
    if s.lstrip('-').isdigit() and (s.startswith('-') or len(s) < 4):
        return chron.day_interval(int(s))[0]
    iv = chron.interval(s)
    return iv[1] if upper else iv[0]


def select(base, config, characters=None, chapter=None, date_from=None, date_to=None):
    """Gefilterte Daten: (Orte mit Lage, Orte ohne Lage, Stationen). Station = (Eintrag, Ort, Beginn, Ende)."""
    places = read_places(base)
    find = resolver(places)
    data = chron.read(base) or {'entries': []}
    lo, hi = parse_bound(date_from), parse_bound(date_to, upper=True)
    secs = chapter_sections(config, chapter) if chapter else None
    if chapter and secs is None:
        raise SystemExit(f'Kapitel {chapter} gibt es nicht')
    stations = []
    for e in sorted(data.get('entries') or [], key=chron.sort_key):
        place = find(e.get('place'))
        if not place:
            continue
        if characters and not set(characters) & set(e.get('characters') or []):
            continue
        if chapter and e.get('chapter') != chapter:
            continue
        start, end = chron.bounds(e)
        if lo or hi:
            if not start:
                continue
            last = (end or start)[1] if e.get('kind') != 'span' or end else datetime.date.max
            if (hi and start[0] > hi) or (lo and last < lo):
                continue
        stations.append((e, place, start, end))
    used = {p['id'] for _, p, _, _ in stations}
    if characters or lo or hi:
        shown = [p for p in places if p['id'] in used]
    elif chapter:
        shown = [p for p in places if p['id'] in used or secs & set(p.get('sections') or [])]
    else:
        shown = places
    with_pos = [p for p in shown if isinstance(p.get('position'), dict)]
    without = [p for p in shown if not isinstance(p.get('position'), dict)]
    return with_pos, without, stations


def routes(stations, characters=None):
    """Route je Figur: Orte mit Lage in zeitlicher Reihenfolge, gleiche Orte hintereinander nur einmal."""
    out = {}
    for e, place, start, _ in stations:
        if not start or not isinstance(place.get('position'), dict):
            continue
        for c in e.get('characters') or []:
            if characters and c not in characters:
                continue
            seq = out.setdefault(c, [])
            if not seq or seq[-1]['id'] != place['id']:
                seq.append(place)
    return {c: seq for c, seq in out.items() if len(seq) > 1}


# ---------- Anzeige ----------

def coord_text(pos, language='de'):
    """45°40,0′ N, 13°23,0′ E (Grad und Dezimalminuten, wie in Revier- und Reiseführern)."""
    def one(v, pos_c, neg_c):
        a = abs(v)
        deg = int(a)
        mins = round((a - deg) * 60, 1)
        if mins >= 60:
            deg, mins = deg + 1, 0.0
        m = f'{mins:04.1f}'
        return f'{deg}°{m.replace(".", ",") if language != "en" else m}′ {pos_c if v >= 0 else neg_c}'
    return f'{one(pos["lat"], "N", "S")}, {one(pos["lon"], "E", "W" if language == "en" else "W")}'


def accuracy_text(pos, language='de'):
    if pos.get('accuracy') is None:
        return ''
    v = f'{pos["accuracy"]:g}'
    return f'±{v.replace(".", ",") if language != "en" else v} {pos.get("accuracy_unit") or "m"}'


def filter_text(t, names, characters, chapter, date_from, date_to):
    parts = []
    if characters:
        parts.append(', '.join(names.get(c, c) for c in characters))
    if chapter:
        parts.append(chapter)
    if date_from or date_to:
        parts.append(f'{date_from or "…"}–{date_to or "…"}')
    return ' · '.join(parts) if parts else t['all']


def text_view(base, config, characters=None, chapter=None, date_from=None, date_to=None, language='de'):
    t = TEXT['en' if language == 'en' else 'de']
    names = chron.char_names(config)
    with_pos, without, stations = select(base, config, characters, chapter, date_from, date_to)
    title = config['project'].get('title_short') or config['project'].get('title') or ''
    import images
    by_place = images.images_by_place(base, config)

    def image_note(pid):
        items = by_place.get(pid) or []
        return f' · {t["images"]}: ' + ', '.join(f'{cap} (`{iid}`)' if cap else f'`{iid}`' for iid, cap in items) if items else ''

    n = len(with_pos) + len(without)
    lines = [f'### 🗺️ {t["title"]}: {title}', '',
             f'{n} {t["place_one"] if n == 1 else t["places"]} · {len(with_pos)} {t["with"]} · {len(without)} {t["without"]} · '
             f'{len(stations)} {t["station_one"] if len(stations) == 1 else t["stations"]} · {t["filter"]}: '
             + filter_text(t, names, characters, chapter, date_from, date_to), '']
    if with_pos:
        lines.append(f'**{t["places"][0].upper() + t["places"][1:]} {t["with"]}**')
        for p in with_pos:
            pos = p['position']
            extra = ' · '.join(x for x in (t['src'].get(pos.get('source')), accuracy_text(pos, language)) if x)
            lines.append(f'- {p.get("name")} (`{p["id"]}`): {coord_text(pos, language)} · {extra}{image_note(p["id"])}')
        lines.append('')
    else:
        lines += [t['empty'], '']
    if without:
        lines.append(f'**{t["without"][0].upper() + t["without"][1:]}:** '
                     + ', '.join(f'{p.get("name")} (`{p["id"]}`){image_note(p["id"])}' for p in without))
        lines.append('')
    lines.append(f'**{t["routes"]}**')
    if not stations:
        lines.append(t['no_stations'])
    by_char = {}
    for e, place, _, _ in stations:
        for c in (e.get('characters') or ['@none']):
            if characters and c not in characters:
                continue
            by_char.setdefault(c, []).append((e, place))
    for c, items in by_char.items():
        label = t['none_char'] if c == '@none' else names.get(c, c)
        steps = ' → '.join(f'{chron.date_label(e, language)} {place.get("name")}'
                           + ('' if isinstance(place.get('position'), dict) else f' ({t["nopos"]})') for e, place in items)
        lines.append(f'- {label}: {steps}')
    return '\n'.join(lines).rstrip() + '\n'


# ---------- Karte als SVG ----------

def merc(lat):
    lat = max(min(lat, 85.0), -85.0)
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


def nice(value, steps=(1, 2, 5)):
    """Nächstkleinere „runde“ Zahl (1, 2, 5 · 10^n) zu value."""
    if value <= 0:
        return 1
    exp = math.floor(math.log10(value))
    best = 10 ** exp
    for s in steps:
        if s * 10 ** exp <= value:
            best = s * 10 ** exp
    return best


def map_layout(places, width=900):
    """Gemeinsame Projektion für SVG und PNG: X/Y, Ränder, Maßstab, Gradnetzschritt."""
    if not places:
        return None
    lats = [p['position']['lat'] for p in places]
    lons = [p['position']['lon'] for p in places]
    lat0, lat1, lon0, lon1 = min(lats), max(lats), min(lons), max(lons)
    span = max(lat1 - lat0, (lon1 - lon0) * math.cos(math.radians((lat0 + lat1) / 2)), 0.02)
    pad = span * 0.15
    cos_c = max(math.cos(math.radians((lat0 + lat1) / 2)), 0.1)
    lat0, lat1 = max(lat0 - pad, -85.0), min(lat1 + pad, 85.0)
    lon_pad = pad / cos_c
    lon0, lon1 = lon0 - lon_pad, lon1 + lon_pad
    if (lat1 - lat0) < span:   # Mindestgröße bei einem einzelnen Ort
        mid = (lat0 + lat1) / 2
        lat0, lat1 = mid - span / 2, mid + span / 2
    if (lon1 - lon0) < span / cos_c:
        mid = (lon0 + lon1) / 2
        lon0, lon1 = mid - span / cos_c / 2, mid + span / cos_c / 2
    x_span = math.radians(lon1 - lon0)
    y_span = merc(lat1) - merc(lat0)
    margin = 40
    inner = width - 2 * margin
    k = inner / x_span
    height_inner = min(max(y_span * k, 260), 900)
    k = min(k, height_inner / y_span) if y_span else k
    off_x = margin + (inner - x_span * k) / 2
    off_y = margin + (height_inner - y_span * k) / 2
    return {'X': lambda lon: off_x + math.radians(lon - lon0) * k,
            'Y': lambda lat: off_y + (merc(lat1) - merc(lat)) * k,
            'width': width, 'height': int(height_inner + 2 * margin + 20), 'margin': margin,
            'inner': inner, 'k': k, 'lat0': lat0, 'lat1': lat1, 'lon0': lon0, 'lon1': lon1,
            'mid_lat': (lat0 + lat1) / 2}


def svg_map(places, route_map, names, language='de', width=900):
    """Statisches SVG der Orte mit Lage (Web-Mercator, Gradnetz, Maßstab, Unschärfekreise, Routen)."""
    t = TEXT['en' if language == 'en' else 'de']
    esc = lambda x: html.escape(str(x or ''), quote=True)
    layout = map_layout(places, width)
    if not layout:
        return ''
    X, Y, width, height, margin = layout['X'], layout['Y'], layout['width'], layout['height'], layout['margin']
    inner, k, lat0, lat1, lon0, lon1 = layout['inner'], layout['k'], layout['lat0'], layout['lat1'], layout['lon0'], layout['lon1']
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" role="img" '
             f'aria-label="{esc(t["title"])}" font-family="system-ui,sans-serif">',
             f'<rect x="0" y="0" width="{width}" height="{height}" fill="#f7f8fa"/>']
    step = nice(max(lat1 - lat0, lon1 - lon0) / 5)
    def deg_label(v, pos_c, neg_c):
        txt = f'{abs(v):.4f}'.rstrip('0').rstrip('.')
        txt = txt if language == 'en' else txt.replace('.', ',')
        return f'{txt}° {pos_c if v >= 0 else neg_c}'
    g = math.ceil(lat0 / step) * step
    while g <= lat1:
        y = Y(g)
        parts.append(f'<line x1="{margin}" y1="{y:.1f}" x2="{width - margin}" y2="{y:.1f}" stroke="#dde1e6"/>'
                     f'<text x="{margin - 4}" y="{y + 3:.1f}" font-size="10" text-anchor="end" fill="#777">{deg_label(g, "N", "S")}</text>')
        g += step
    g = math.ceil(lon0 / step) * step
    while g <= lon1:
        x = X(g)
        parts.append(f'<line x1="{x:.1f}" y1="{margin}" x2="{x:.1f}" y2="{height - margin - 20}" stroke="#dde1e6"/>'
                     f'<text x="{x:.1f}" y="{margin - 6}" font-size="10" text-anchor="middle" fill="#777">{deg_label(g, "E", "W")}</text>')
        g += step
    # Maßstab: Meter je Pixel in der Kartenmitte
    mid_lat = (lat0 + lat1) / 2
    m_per_px = EARTH_M * math.cos(math.radians(mid_lat)) / k
    bar_m = nice(m_per_px * inner / 5)
    bar_px = bar_m / m_per_px
    bar_label = f'{bar_m / 1000:g} km' if bar_m >= 1000 else f'{bar_m:g} m'
    by = height - margin + 2
    parts.append(f'<line x1="{margin}" y1="{by}" x2="{margin + bar_px:.1f}" y2="{by}" stroke="#333" stroke-width="3"/>'
                 f'<text x="{margin}" y="{by + 14}" font-size="10" fill="#333">{bar_label}</text>')
    # Routen
    for n, (c, seq) in enumerate(route_map.items()):
        color = ROUTE_COLORS[n % len(ROUTE_COLORS)]
        pts = ' '.join(f'{X(p["position"]["lon"]):.1f},{Y(p["position"]["lat"]):.1f}' for p in seq)
        parts.append(f'<polyline points="{pts}" fill="none" stroke="{color}" stroke-width="2" stroke-opacity="0.8" '
                     f'stroke-linejoin="round"><title>{esc(names.get(c, c))}</title></polyline>')
    # Orte
    for p in places:
        pos = p['position']
        x, y = X(pos['lon']), Y(pos['lat'])
        src = pos.get('source')
        color = SOURCE_COLOR.get(src, SOURCE_COLOR[None])
        acc_m = to_m(pos.get('accuracy'), pos.get('accuracy_unit')) if pos.get('accuracy') is not None else 0
        r_acc = acc_m * k / (EARTH_M * max(math.cos(math.radians(pos['lat'])), 0.01))
        tip = f'<title>{esc(p.get("name"))}: {esc(coord_text(pos, language))} · {esc(t["src"].get(src))} {esc(accuracy_text(pos, language))}</title>'
        if r_acc >= 3:
            parts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{min(r_acc, width):.1f}" fill="{color}" fill-opacity="0.12" '
                         f'stroke="{color}" stroke-opacity="0.4"/>')
        if src == 'estimate' or src is None:
            parts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5" fill="#fff" stroke="{color}" stroke-width="2" '
                         f'stroke-dasharray="2 2">{tip}</circle>')
        else:
            parts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5" fill="{color}">{tip}</circle>')
        parts.append(f'<text x="{x + 8:.1f}" y="{y + 4:.1f}" font-size="12" fill="#222">{esc(p.get("name"))}</text>')
    parts.append('</svg>')
    return ''.join(parts)


def _png_font(size):
    from PIL import ImageFont
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def png_map(places, route_map, names, language='de', width=1800):
    """Rasterkarte für den Buchsatz (Pillow): gleiche Projektion wie das SVG, ohne Netz und Kacheln."""
    try:
        from PIL import Image, ImageDraw
    except ImportError as exc:
        raise SystemExit('PNG-Ausgabe braucht Pillow: python -m pip install pillow') from exc
    t = TEXT['en' if language == 'en' else 'de']
    layout = map_layout(places, width)
    if not layout:
        img = Image.new('RGB', (width, 160), '#f7f8fa')
        draw = ImageDraw.Draw(img)
        draw.text((30, 60), t['empty'].replace('`', ''), fill='#333', font=_png_font(24))
        out = io.BytesIO()
        img.save(out, format='PNG')
        return out.getvalue()
    X, Y, height, margin = layout['X'], layout['Y'], layout['height'], layout['margin']
    inner, k, lat0, lat1, lon0, lon1 = layout['inner'], layout['k'], layout['lat0'], layout['lat1'], layout['lon0'], layout['lon1']
    img = Image.new('RGB', (width, height), '#f7f8fa')
    draw = ImageDraw.Draw(img)
    small, normal, title = _png_font(18), _png_font(22), _png_font(26)
    step = nice(max(lat1 - lat0, lon1 - lon0) / 5)
    def deg_label(v, pos_c, neg_c):
        txt = f'{abs(v):.4f}'.rstrip('0').rstrip('.')
        txt = txt if language == 'en' else txt.replace('.', ',')
        return f'{txt}° {pos_c if v >= 0 else neg_c}'
    g = math.ceil(lat0 / step) * step
    while g <= lat1:
        y = Y(g)
        draw.line((margin, y, width - margin, y), fill='#dde1e6', width=1)
        draw.text((margin - 8, y), deg_label(g, 'N', 'S'), fill='#777', font=small, anchor='rm')
        g += step
    g = math.ceil(lon0 / step) * step
    while g <= lon1:
        x = X(g)
        draw.line((x, margin, x, height - margin - 20), fill='#dde1e6', width=1)
        draw.text((x, margin - 8), deg_label(g, 'E', 'W'), fill='#777', font=small, anchor='mb')
        g += step
    for n, (c, seq) in enumerate(route_map.items()):
        color = ROUTE_COLORS[n % len(ROUTE_COLORS)]
        points = [(X(p['position']['lon']), Y(p['position']['lat'])) for p in seq]
        draw.line(points, fill=color, width=max(2, width // 500), joint='curve')
        draw.text((points[0][0] + 10, points[0][1] - 28), names.get(c, c), fill=color, font=small)
    for p in places:
        pos = p['position']
        x, y = X(pos['lon']), Y(pos['lat'])
        src = pos.get('source')
        color = SOURCE_COLOR.get(src, SOURCE_COLOR[None])
        acc_m = to_m(pos.get('accuracy'), pos.get('accuracy_unit')) if pos.get('accuracy') is not None else 0
        r_acc = acc_m * k / (EARTH_M * max(math.cos(math.radians(pos['lat'])), 0.01))
        if r_acc >= 3:
            r = min(r_acc, width)
            draw.ellipse((x - r, y - r, x + r, y + r), outline=color, width=max(1, width // 900))
        r = max(6, width // 150)
        if src == 'estimate' or src is None:
            draw.ellipse((x - r, y - r, x + r, y + r), fill='#ffffff', outline=color, width=max(2, width // 450))
        else:
            draw.ellipse((x - r, y - r, x + r, y + r), fill=color)
        draw.text((x + r + 6, y), str(p.get('name') or ''), fill='#222', font=normal, anchor='lm')
    mid_lat = layout['mid_lat']
    m_per_px = EARTH_M * math.cos(math.radians(mid_lat)) / k
    bar_m = nice(m_per_px * inner / 5)
    bar_px = bar_m / m_per_px
    by = height - margin + 2
    draw.line((margin, by, margin + bar_px, by), fill='#333', width=4)
    draw.text((margin, by + 8), f'{bar_m / 1000:g} km' if bar_m >= 1000 else f'{bar_m:g} m', fill='#333', font=small)
    draw.text((width - margin, 16), t['title'], fill='#333', font=title, anchor='rt')
    out = io.BytesIO()
    img.save(out, format='PNG')
    return out.getvalue()


def export(base, config, fmt='html', characters=None, chapter=None, date_from=None, date_to=None, language='de'):
    en = language == 'en'
    t = TEXT['en' if en else 'de']
    esc = lambda x: html.escape(str(x or ''), quote=True)
    names = chron.char_names(config)
    with_pos, without, stations = select(base, config, characters, chapter, date_from, date_to)
    route_map = routes(stations, characters)
    if fmt == 'png':
        return png_map(with_pos, route_map, names, language)
    svg = svg_map(with_pos, route_map, names, language)
    if fmt == 'svg':
        return (svg or f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 60"><text x="10" y="35" font-size="14">'
                       f'{esc(t["empty"].replace("`", ""))}</text></svg>') + '\n'
    title = config['project'].get('title_short') or config['project'].get('title') or ''
    chapters = {ch['id']: f'{n}: {ch.get("title", "")}' for n, ch in enumerate((config.get('structure') or {}).get('chapters') or [], 1)}
    legend = ''.join(f'<span style="color:{SOURCE_COLOR[s]}">{"◌" if s == "estimate" else "●"} {esc(t["src"][s])}</span>' for s in SOURCES)
    route_legend = ''.join(f'<span style="color:{ROUTE_COLORS[n % len(ROUTE_COLORS)]}">━ {esc(names.get(c, c))}</span>'
                           for n, c in enumerate(route_map))
    rows = ''.join(f'<tr><td>{esc(chron.date_label(e, language))}</td><td>{esc(p.get("name"))}'
                   + ('' if isinstance(p.get('position'), dict) else f' <small>({esc(t["nopos"])})</small>') + '</td>'
                   f'<td>{esc(", ".join(names.get(c, c) for c in e.get("characters") or []))}</td><td>{esc(e.get("what"))}</td>'
                   f'<td>{esc(chapters.get(e.get("chapter"), e.get("chapter")))}</td><td><code>{esc(e["id"])}</code></td></tr>'
                   for e, p, _, _ in stations)
    place_rows = ''.join(f'<tr><td>{esc(p.get("name"))}</td><td>{esc(coord_text(p["position"], language))}</td>'
                         f'<td>{esc(t["src"].get(p["position"].get("source")))}</td><td>{esc(accuracy_text(p["position"], language))}</td>'
                         f'<td>{esc(p["position"].get("note"))}</td><td><code>{esc(p["id"])}</code></td></tr>' for p in with_pos)
    place_head = ('Place', 'Position', 'Origin', 'Accuracy', 'Note', 'ID') if en else ('Ort', 'Lage', 'Herkunft', 'Genauigkeit', 'Notiz', 'ID')
    return (f'<!DOCTYPE html>\n<html lang="{"en" if en else "de"}"><head><meta charset="utf-8">'
            f'<title>{esc(t["title"])} – {esc(title)}</title>'
            '<style>body{font:14px/1.45 system-ui,sans-serif;margin:2em auto;max-width:960px;color:#222}'
            'table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left;vertical-align:top}'
            'svg{width:100%;height:auto}.legend span{margin-right:1em}@media print{body{margin:0}}</style></head><body>'
            f'<h1>{esc(t["title"])}: {esc(title)}</h1>'
            f'<p>{len(with_pos)} {esc(t["places"])} {esc(t["with"])} · {len(without)} {esc(t["without"])} · '
            f'{len(stations)} {esc(t["stations"])} · {esc(t["filter"])}: {esc(filter_text(t, names, characters, chapter, date_from, date_to))}</p>'
            + (svg or f'<p>{esc(t["empty"].replace("`", ""))}</p>')
            + f'<p class="legend">{esc(t["legend"])}: {legend}</p>'
            + (f'<p class="legend">{route_legend}</p>' if route_legend else '')
            + f'<h2>{esc(t["routes"])}</h2>'
            + (f'<table><tr>{"".join(f"<th>{h}</th>" for h in t["head"])}</tr>{rows}</table>' if stations
               else f'<p>{esc(t["no_stations"].replace("`", ""))}</p>')
            + (f'<h2>{esc(t["places"][0].upper() + t["places"][1:])} {esc(t["with"])}</h2><table><tr>'
               + ''.join(f'<th>{h}</th>' for h in place_head) + f'</tr>{place_rows}</table>' if with_pos else '')
            + (f'<h2>{esc(t["without"][0].upper() + t["without"][1:])}</h2><p>'
               + ', '.join(esc(p.get('name')) for p in without) + '</p>' if without else '')
            + f'<p><small>{esc(t["foot"])}</small></p></body></html>\n')


def widget_values(base, config, characters=None, chapter=None, date_from=None, date_to=None, language='de'):
    """Werte für die Vorlage karte (ghostwriter-ui): Karte, Orte, Stationen, Routen, Legende."""
    t = TEXT['en' if language == 'en' else 'de']
    names = chron.char_names(config)
    with_pos, without, stations = select(base, config, characters, chapter, date_from, date_to)
    route_map = routes(stations, characters)
    chapters = {ch['id']: f'{n}: {ch.get("title", "")}'
                for n, ch in enumerate((config.get('structure') or {}).get('chapters') or [], 1)}
    source_text = lambda src: t['src'].get(src, t['src'][None])
    places = [{'id': p['id'], 'name': p.get('name') or p['id'],
               'position': coord_text(p['position'], language), 'source': p['position'].get('source') or '',
               'source_text': source_text(p['position'].get('source')),
               'accuracy': accuracy_text(p['position'], language), 'note': p['position'].get('note') or '',
               'lat': p['position']['lat'], 'lon': p['position']['lon']} for p in with_pos]
    station_rows = [{'id': e['id'], 'when': chron.date_label(e, language), 'where': p.get('name') or p['id'],
                     'who': ', '.join(names.get(c, c) for c in e.get('characters') or []),
                     'what': e.get('what') or '', 'chapter': chapters.get(e.get('chapter'), e.get('chapter') or ''),
                     'has_position': isinstance(p.get('position'), dict)} for e, p, _, _ in stations]
    route_rows = [{'id': c, 'name': names.get(c, c), 'color': ROUTE_COLORS[n % len(ROUTE_COLORS)],
                   'places': ' → '.join(p.get('name') or p['id'] for p in seq)} for n, (c, seq) in enumerate(route_map.items())]
    count = (f'{len(with_pos)} {t["places"]} {t["with"]} · {len(without)} {t["without"]} · '
             f'{len(stations)} {t["stations"]} · {t["filter"]}: '
             + filter_text(t, names, characters, chapter, date_from, date_to))
    values = {'PROJECT_TITLE_SHORT': config['project'].get('title_short') or config['project'].get('title') or '',
              'MAP_TITLE': t['title'], 'MAP_SVG': svg_map(with_pos, route_map, names, language),
              'COUNT_TEXT': count, 'FILTER_TEXT': filter_text(t, names, characters, chapter, date_from, date_to),
              'EMPTY_TEXT': '' if with_pos else t['empty'],
              'MAP_JSON': json.dumps({'places': places, 'without': [{'id': p['id'], 'name': p.get('name') or p['id']} for p in without],
                                      'stations': station_rows, 'routes': route_rows}, ensure_ascii=False)}
    blocks = {'PLACES': [{'P_ID': p['id'], 'P_NAME': p['name'], 'P_POSITION': p['position'],
                          'P_SOURCE': p['source'], 'P_SOURCE_TEXT': p['source_text'], 'P_ACCURACY': p['accuracy'],
                          'P_NOTE': p['note']} for p in places],
              'WITHOUT': [{'W_ID': p['id'], 'W_NAME': p.get('name') or p['id']} for p in without],
              'STATIONS': [{'S_ID': s['id'], 'S_WHEN': s['when'], 'S_WHERE': s['where'], 'S_WHO': s['who'],
                            'S_WHAT': s['what'], 'S_CHAPTER': s['chapter'],
                            'S_HAS_POSITION': '1' if s['has_position'] else ''} for s in station_rows],
              'ROUTES': [{'R_ID': r['id'], 'R_NAME': r['name'], 'R_COLOR': r['color'], 'R_PLACES': r['places']}
                         for r in route_rows],
              'LEGEND': [{'L_SOURCE': s, 'L_TEXT': t['src'][s], 'L_COLOR': SOURCE_COLOR[s],
                          'L_SYMBOL': '◌' if s == 'estimate' else '●'} for s in SOURCES]}
    return values, blocks


def book_image(base, config, png, matter_id, caption='', language='de', place_ids=None):
    """PNG als Entwurfsbild in einen Vor- oder Nachsatz legen (Buchabbildung, #648).

    Schreibt nur Bild und Beschreibung (Status `draft`), keinen Manuskripttext. Der Autor
    gibt das Bild frei und setzt den Verweis selbst; ohne Freigabe druckt es keine Auflage.
    """
    items = [item for area in ('front_matter', 'back_matter')
             for item in ((config.get('structure') or {}).get(area) or [])]
    item = next((x for x in items if x.get('id') == matter_id), None)
    if not item:
        raise SystemExit(f'Vor- oder Nachsatz {matter_id} gibt es nicht')
    try:
        from PIL import Image
    except ImportError as exc:
        raise SystemExit('Buchabbildung braucht Pillow: python -m pip install pillow') from exc
    folder = Path(base) / 'matter' / 'images' / matter_id
    folder.mkdir(parents=True, exist_ok=True)
    used = {p.stem for p in folder.glob('img-*.yml')}
    iid = 'img-karte'
    n = 2
    while iid in used:
        iid, n = f'img-karte-{n}', n + 1
    image_path = folder / f'{iid}.png'
    image_path.write_bytes(png)
    with Image.open(io.BytesIO(png)) as img:
        width_px, height_px = img.size
    t = TEXT['en' if language == 'en' else 'de']
    meta = {'id': iid, 'section_id': matter_id, 'file': image_path.name,
            'caption': caption or t['title'], 'alt': caption or t['title'], 'status': 'draft',
            'ai_generated': False, 'source': 'own',
            'places': place_ids if place_ids is not None else [p['id'] for p in read_places(base)
                                                               if isinstance(p.get('position'), dict)],
            'width_pct': 100, 'width_px': width_px, 'height_px': height_px}
    (folder / f'{iid}.yml').write_text(yaml.safe_dump(meta, allow_unicode=True, sort_keys=False, width=10**6),
                                       encoding='utf-8')
    return f'![{meta["caption"]}](bild:{iid})'


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('project')
    ap.add_argument('cmd', choices=['text', 'export'])
    ap.add_argument('--character', action='append', help='nur diese Figur (ID char-…), mehrfach möglich')
    ap.add_argument('--chapter', help='nur dieses Kapitel (ID ch-…)')
    ap.add_argument('--from', dest='date_from', help='ab Datum (1944, 1944-05, 1944-05-12) bzw. Erzähltag (ganze Zahl)')
    ap.add_argument('--to', dest='date_to', help='bis Datum bzw. Erzähltag')
    ap.add_argument('--format', choices=['html', 'svg', 'png'], default='html',
                    help='bei export: HTML-Seite, nur die Karte als SVG oder PNG für den Buchsatz')
    ap.add_argument('--out', help='bei export: Zieldatei (Standard story/karte.html, .svg bzw. .png)')
    ap.add_argument('--image', metavar='MAT-ID', help='bei export --format png: PNG als Entwurfsbild in diesen Vor-/Nachsatz legen')
    ap.add_argument('--caption', default='', help='Bildunterschrift für --image')
    ap.add_argument('--language', choices=['de', 'en'], default='de')
    a = ap.parse_args(argv[1:])
    if a.image and a.format != 'png':
        raise SystemExit('--image gibt es nur mit --format png')
    base, config = load(a.project)
    filters = dict(characters=a.character, chapter=a.chapter, date_from=a.date_from, date_to=a.date_to, language=a.language)
    if a.cmd == 'text':
        sys.stdout.write(text_view(base, config, **filters))
        return 0
    out = Path(a.out) if a.out else Path(base) / EXPORT[a.format]
    out.parent.mkdir(parents=True, exist_ok=True)
    data = export(base, config, a.format, **filters)
    if isinstance(data, bytes):
        out.write_bytes(data)
    else:
        out.write_text(data, encoding='utf-8')
    print(f'✓ {out}')
    if a.image:
        shown, _, _ = select(base, config, a.character, a.chapter, a.date_from, a.date_to)
        print(book_image(base, config, data, a.image, a.caption, a.language, [p['id'] for p in shown]))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
