#!/usr/bin/env python3
"""Karte der Website (#828, Q601): Orte mit bestätigten Koordinaten über alle Bücher einer Bibliothek.

Wird von `scripts/build_site.py` benutzt (kein eigener Aufruf). Grundlage ist das Register (`site_register.py`):
Auf die Karte kommt nur ein Ort, der auch im Register sichtbar ist (`public.places` des Buchs, kein `public: false`,
mindestens eine Fundstelle in einem gezeigten Abschnitt), und nur mit `position.source: confirmed` (vom Autor
bestätigt). Ohne Punkt gibt es weder Seite noch Menüpunkt.

Die Karte ist ein SVG in Web-Mercator-Einheiten (0 bis 1) mit einer Farbe je Buch; ein Klick auf einen Punkt führt zur
ersten Fundstelle des Orts im Buch. Der Seitenbau lädt nichts aus dem Netz. Die Kacheln von OpenStreetMap
(`tile.openstreetmap.org`) holt erst der Browser des Lesers nach ausdrücklichem Klick auf „Hintergrundkarte laden“;
vorher geht keine Anfrage an einen fremden Server. Der Nachweis „© OpenStreetMap contributors · ODbL 1.0“ steht
immer unter der Karte, ebenso die `public.notices` der Bücher mit Punkten.
"""
import html
import json
import math

LICENSE = '© OpenStreetMap contributors · ODbL 1.0'
TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
COLORS = ('#c0392b', '#1f77b4', '#2e8b57', '#8e44ad', '#e67e22', '#00838f', '#8c564b', '#555555')
MAX_TILES = 12


def mercator(lat, lon):
    """(x, y) in Web-Mercator-Einheiten 0..1 (links oben = Nordwest)."""
    lat = max(-85.0511, min(85.0511, lat))
    rad = math.radians(lat)
    return (lon + 180.0) / 360.0, (1 - math.log(math.tan(rad) + 1 / math.cos(rad)) / math.pi) / 2


def confirmed(position):
    if not isinstance(position, dict) or position.get('source') != 'confirmed':
        return None
    lat, lon = position.get('lat'), position.get('lon')
    if isinstance(lat, bool) or isinstance(lon, bool) or not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
        return None
    return (float(lat), float(lon)) if -90 <= lat <= 90 and -180 <= lon <= 180 else None


def points(register):
    """Punkte der Karte aus dem Register: [{name, lat, lon, book, color, href}], Bücher in der Reihenfolge ihres Auftretens."""
    colors, out = {}, []
    for entry in (register or {}).get('places') or []:
        for slug, info in entry['books'].items():
            pos = confirmed(info.get('position'))
            if not pos or not info['sections']:
                continue
            model = info['model']
            colors.setdefault(slug, COLORS[len(colors) % len(COLORS)])
            first = info['sections'][0]
            out.append({'name': entry['name'], 'lat': pos[0], 'lon': pos[1], 'book': slug, 'title': model['title'],
                        'color': colors[slug], 'href': f'buch/{slug}/{first["file"]}', 'model': model})
    return out


def layout(pts):
    """viewBox (x, y, Breite, Höhe) in Mercator-Einheiten mit Rand; ein einzelner Punkt bekommt eine feste Spanne."""
    xy = [mercator(p['lat'], p['lon']) for p in pts]
    xs, ys = [a for a, _ in xy], [b for _, b in xy]
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    span = max(w, h, 0.002)
    pad = span * 0.15
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    w, h = max(w, span * 0.6) + 2 * pad, max(h, span * 0.6) + 2 * pad
    return cx - w / 2, cy - h / 2, w, h


def tiles(box):
    """Kacheln [z, x, y], die die viewBox decken: höchste Stufe mit höchstens MAX_TILES Kacheln."""
    x, y, w, h = box
    for z in range(16, -1, -1):
        n = 2 ** z
        x0, x1 = max(0, math.floor(x * n)), min(n - 1, math.floor((x + w) * n))
        y0, y1 = max(0, math.floor(y * n)), min(n - 1, math.floor((y + h) * n))
        if (x1 - x0 + 1) * (y1 - y0 + 1) <= MAX_TILES:
            return [[z, tx, ty] for ty in range(y0, y1 + 1) for tx in range(x0, x1 + 1)]
    return [[0, 0, 0]]


def svg(pts, t):
    box = layout(pts)
    x, y, w, h = box
    r = max(w, h) * 0.014
    esc = html.escape
    items = []
    for p in pts:
        px, py = mercator(p['lat'], p['lon'])
        items.append(f'<a href="{esc(p["href"])}"><title>{esc(p["name"])} · {esc(p["title"])}</title>'
                     f'<circle cx="{px:.6f}" cy="{py:.6f}" r="{r:.6f}" fill="{p["color"]}" stroke="#fff" stroke-width="{r / 4:.6f}"/>'
                     f'<text x="{px + r * 1.5:.6f}" y="{py + r / 2:.6f}" font-size="{r * 1.6:.6f}" fill="#222" '
                     f'paint-order="stroke" stroke="#fff" stroke-width="{r / 3:.6f}">{esc(p["name"])}</text></a>')
    data = esc(json.dumps({'tiles': tiles(box), 'url': TILE_URL}, separators=(',', ':')))
    return (f'<svg id="gw-map" class="map" role="img" aria-label="{esc(t["map"])}" viewBox="{x:.6f} {y:.6f} {w:.6f} {h:.6f}" '
            f'data-tiles="{data}" xmlns="http://www.w3.org/2000/svg"><rect x="{x:.6f}" y="{y:.6f}" width="{w:.6f}" height="{h:.6f}" fill="#eef1f4"/>'
            f'<g id="gw-tiles"></g>{"".join(items)}</svg>')


LOADER = ('<script>(function(){var b=document.getElementById("gw-load"),s=document.getElementById("gw-map");if(!b||!s)return;'
          'b.addEventListener("click",function(){var d=JSON.parse(s.getAttribute("data-tiles")),g=document.getElementById("gw-tiles"),'
          'ns="http://www.w3.org/2000/svg";d.tiles.forEach(function(t){var n=Math.pow(2,t[0]),i=document.createElementNS(ns,"image");'
          'i.setAttribute("href",d.url.replace("{z}",t[0]).replace("{x}",t[1]).replace("{y}",t[2]));'
          'i.setAttribute("x",t[1]/n);i.setAttribute("y",t[2]/n);i.setAttribute("width",1/n);i.setAttribute("height",1/n);'
          'g.appendChild(i);});b.disabled=true;});})();</script>')


def page_body(pts, t):
    """Inhalt der Seite karte.html: Karte, Schalter, Legende, Hinweise, Liste, Nachweis."""
    esc = html.escape
    books = {}
    for p in pts:
        books.setdefault(p['book'], p)
    legend = '<ul class="legend plain">' + ''.join(
        f'<li><span class="swatch" style="background:{p["color"]}"></span> '
        f'<a href="buch/{esc(slug)}/index.html">{esc(p["title"])}</a></li>' for slug, p in books.items()) + '</ul>'
    notices = []
    for p in books.values():
        for n in p['model'].get('notices') or []:
            if n not in notices:
                notices.append(n)
    note = (f'<aside class="notice" aria-label="{esc(t["notices"])}">' + ''.join(f'<p>{esc(n)}</p>' for n in notices) + '</aside>') if notices else ''
    rows = ''.join(f'<li><a href="{esc(p["href"])}">{esc(p["name"])}</a> <span class="muted">{esc(p["title"])}</span></li>'
                   for p in sorted(pts, key=lambda p: (p['name'].casefold(), p['title'].casefold())))
    return (f'<h1>{esc(t["map"])}</h1>{note}{svg(pts, t)}'
            f'<p class="mapctl"><button type="button" id="gw-load">{esc(t["map_load"])}</button> '
            f'<span class="muted">{esc(t["map_privacy"])}</span></p>'
            f'<p class="muted">{esc(LICENSE)}</p>{legend}<h2>{esc(t["places"])}</h2><ul class="plain">{rows}</ul>{LOADER}')
