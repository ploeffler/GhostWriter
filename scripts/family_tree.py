#!/usr/bin/env python3
"""Stammbaum und Beziehungsnetz der Figuren (#645, #1500).

Aufruf:
  python scripts/family_tree.py <projektordner> [--view tree|network] [--format svg|png] [--out datei]
  python scripts/family_tree.py <projektordner> --view network --chapter ch-… --from 1944 --to 1945 --text
  python scripts/family_tree.py <projektordner> --view network --format png --image mat-nachwort --caption "Beziehungen"

Liest nur `characters/char-*.md` (Kopf mit `relations`) und `story/chronology.yml` (Geburt/Tod mit `status`,
Kapitel und Datum für Filter) und zeichnet daraus ein SVG oder PNG. Der **Stammbaum** zeigt Generationen mit
Eltern-Kind-, Ehe- und Geschwisterlinien; das **Beziehungsnetz** zeigt beliebige Beziehungen als Kreis und lässt
sich nach Kapitel und Zeitraum eingrenzen. Nichts wird ergänzt oder erfunden.

Unsichere Angaben sind sichtbar: eine Beziehungsangabe mit „vermutlich“, „unsicher“ oder „angeblich“ wird
gestrichelt, Figuren mit Geburt oder Tod im Status `uncertain` bzw. `reported` tragen „(unsicher)“ bzw.
„(Angabe)“ am Namen. Beziehungsarten kommen aus `templates/figuren/beziehungsarten.yml` (dieselbe Datei nutzt
die Web-App); unbekannte Arten bleiben als Text stehen.

Ausgabe nur auf Wunsch (`--out`), sonst auf der Standardausgabe. `--image` legt ein PNG als Entwurfsbild in
einen Vor- oder Nachsatz (Buchabbildung, #645) und gibt den Verweis aus; Freigabe und Manuskripttext bleiben
beim Autor. `--text` liefert dieselben Angaben als Tabelle für Chats ohne Widget.
"""
import argparse
import io
import math
import sys
from pathlib import Path
from xml.sax.saxutils import escape

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
from render_view import ROLE_DE, character_file, character_items, load  # noqa: E402
import chronology  # noqa: E402

PARENT_WORDS = ('vater', 'mutter', 'eltern', 'elternteil', 'parent', 'father', 'mother')
CHILD_WORDS = ('sohn', 'tochter', 'kind', 'son', 'daughter', 'child')
SPOUSE_WORDS = ('ehefrau', 'ehemann', 'ehepartner', 'gatte', 'gattin', 'gemahl', 'spouse', 'husband',
                'wife', 'verheiratet', 'married')
SIBLING_WORDS = ('bruder', 'schwester', 'geschwister', 'brother', 'sister', 'sibling')
UNCERTAIN_WORDS = ('vermutlich', 'unsicher', 'angeblich', 'unbestaetigt', 'unbestätigt', 'uncertain', 'reported')

BOX_W, BOX_H, GAP_X, GAP_Y, MARGIN = 170, 54, 36, 92, 36
NET_BOX_W, NET_BOX_H = 150, 46
BEZ_FILE = ROOT / 'templates' / 'figuren' / 'beziehungsarten.yml'
SYMMETRIC = {'ehe', 'geschwister', 'freundschaft', 'arbeit', 'gegnerschaft', 'nachbarschaft', 'sonstig'}
GROUP_CATEGORY = {'kind': 'elternteil'}   # „Kind von“ und „Vater von“ sind dieselbe Linie im Netz
CATEGORY_LABEL = {
    'elternteil': 'Eltern-Kind', 'kind': 'Kind', 'ehe': 'Ehe/Partnerschaft', 'geschwister': 'Geschwister',
    'freundschaft': 'Freundschaft', 'arbeit': 'Arbeit', 'dienst': 'Dienst', 'lehre': 'Lehre',
    'mentorat': 'Mentorat', 'gegnerschaft': 'Gegnerschaft', 'nachbarschaft': 'Nachbarschaft',
    'sonstig': 'Sonstige Beziehung',
}
CATEGORY_COLOR = {
    'elternteil': '#555555', 'kind': '#555555', 'ehe': '#8a5a2b', 'geschwister': '#777777',
    'freundschaft': '#2f7d32', 'arbeit': '#1d76db', 'dienst': '#6f42c1', 'lehre': '#0f766e',
    'mentorat': '#b45309', 'gegnerschaft': '#b91c1c', 'nachbarschaft': '#6b7280', 'sonstig': '#999999',
}


def _norm(text):
    return ' '.join(str(text or '').strip().rstrip('.').split()).lower()


def _kind(rel):
    return str((rel or {}).get('kind') or '').strip().lower()


def _matches(kind, words):
    return any(word in kind for word in words)


def _without_uncertain(text):
    """„vermutlich Freund von“ → „freund von“, damit die Beziehungsart trotz Unsicherheitswort erkannt wird."""
    low = _norm(text)
    for word in UNCERTAIN_WORDS:
        low = low.replace(word, ' ')
    return ' '.join(low.split())


def relation_table():
    """Beziehungsarten aus templates/figuren/beziehungsarten.yml: {art (klein): {art, gegen, bedeutung}}."""
    try:
        data = yaml.safe_load(BEZ_FILE.read_text(encoding='utf-8')) or {}
    except (OSError, yaml.YAMLError):
        return {}
    out = {}
    for row in data.get('arten') or []:
        if isinstance(row, dict) and row.get('art') and row.get('bedeutung'):
            out[_norm(row['art'])] = {'art': str(row['art']), 'gegen': str(row.get('gegen') or ''),
                                      'bedeutung': str(row['bedeutung'])}
    return out


def relation_category(kind, table=None):
    """(Bedeutung, Beschriftung, gerichtet) einer Beziehungsangabe; unbekannte Arten bleiben Text."""
    table = relation_table() if table is None else table
    row = table.get(_norm(kind)) or table.get(_without_uncertain(kind))
    if row:
        return row['bedeutung'], row['art'], row['bedeutung'] not in SYMMETRIC
    low = _without_uncertain(kind)
    if _matches(low, PARENT_WORDS):
        return 'elternteil', kind, True
    if _matches(low, CHILD_WORDS):
        return 'kind', kind, True
    if _matches(low, SPOUSE_WORDS):
        return 'ehe', kind, False
    if _matches(low, SIBLING_WORDS):
        return 'geschwister', kind, False
    return 'sonstig', kind, False


def edges(heads):
    """(Eltern-Kind, Ehe, Geschwister, unsichere) aus den Beziehungen. Eine Beziehung gilt nur, wenn
    beide Figuren im Buch vorkommen; die eigene ID wird ignoriert."""
    parents, spouses, siblings, uncertain = [], [], [], set()
    for cid, head in heads.items():
        for rel in (head or {}).get('relations') or []:
            to = str(rel.get('to') or '')
            if to == cid or to not in heads:
                continue
            kind = _kind(rel)
            unsure = _matches(kind, UNCERTAIN_WORDS)
            if _matches(kind, PARENT_WORDS):
                parents.append((cid, to))          # „A ist Vater von B“: A → B
            elif _matches(kind, CHILD_WORDS):
                parents.append((to, cid))          # „A ist Sohn von B“: B → A
            elif _matches(kind, SPOUSE_WORDS):
                spouses.append((cid, to))
            elif _matches(kind, SIBLING_WORDS):
                siblings.append((cid, to))
            else:
                continue
            if unsure:
                uncertain.add((cid, to))
    return parents, spouses, siblings, uncertain


def relations(heads, table=None):
    """Alle belegten Beziehungen als Liste {from, to, kind, label, category, directed, unsure}."""
    table = relation_table() if table is None else table
    out, seen = [], set()
    for cid, head in heads.items():
        for rel in (head or {}).get('relations') or []:
            to = str(rel.get('to') or '')
            kind = str(rel.get('kind') or '').strip()
            if not to or to == cid or to not in heads or not kind or (cid, to, kind) in seen:
                continue
            seen.add((cid, to, kind))
            category, label, directed = relation_category(kind, table)
            out.append({'from': cid, 'to': to, 'kind': kind, 'label': label, 'category': category,
                        'directed': directed, 'unsure': _matches(_kind({'kind': kind}), UNCERTAIN_WORDS)})
    return out


def graph_edges(rels):
    """Beziehungen für die Zeichnung: gleiche Paare und Bedeutungen werden eine Linie, Beschriftungen sammeln sich."""
    merged = {}
    for r in rels:
        category = GROUP_CATEGORY.get(r['category'], r['category'])
        key = tuple(sorted((r['from'], r['to']))) + (category,)
        e = merged.setdefault(key, {'a': key[0], 'b': key[1], 'labels': [], 'category': category,
                                    'unsure': False, 'double': False, 'dash': False})
        if r['label'] not in e['labels']:
            e['labels'].append(r['label'])
        e['unsure'] = e['unsure'] or r['unsure']
    return sorted(merged.values(), key=lambda e: (e['category'], e['a'], e['b']))


def tree_edges(heads):
    """Kanten des Stammbaums in derselben Form wie graph_edges (für SVG und PNG)."""
    parents, spouses, siblings, uncertain = edges(heads)
    out = []
    for a, b in parents:
        out.append({'a': a, 'b': b, 'category': 'elternteil', 'labels': ['Eltern-Kind'],
                    'unsure': (a, b) in uncertain or (b, a) in uncertain, 'double': False, 'dash': False})
    for a, b in spouses:
        out.append({'a': a, 'b': b, 'category': 'ehe', 'labels': ['Ehe'],
                    'unsure': False, 'double': True, 'dash': False})
    for a, b in siblings:
        out.append({'a': a, 'b': b, 'category': 'geschwister', 'labels': ['Geschwister'],
                    'unsure': (a, b) in uncertain or (b, a) in uncertain, 'double': False, 'dash': True})
    return out


def generations(ids, parents):
    """Längster Eltern-Kind-Weg als Generation (Eltern 0, Kinder 1, …); Zyklen werden nach der Zahl
    der Figuren abgebrochen."""
    level = {cid: 0 for cid in ids}
    for _ in range(len(ids)):
        changed = False
        for parent, child in parents:
            if level.get(child, 0) < level.get(parent, 0) + 1:
                level[child] = level[parent] + 1
                changed = True
        if not changed:
            break
    return level


def layout(ids, levels):
    """Positionen je Figur: Zeile = Generation, Spalte nach Name."""
    rows = {}
    for cid in ids:
        rows.setdefault(levels.get(cid, 0), []).append(cid)
    pos = {}
    for row, members in rows.items():
        for col, cid in enumerate(sorted(members, key=lambda c: c.casefold())):
            pos[cid] = (MARGIN + col * (BOX_W + GAP_X), MARGIN + 24 + row * (BOX_H + GAP_Y), BOX_W, BOX_H)
    return pos


def network_layout(ids):
    """Kreispositionen für das Beziehungsnetz; deterministisch nach Name sortiert."""
    ids = sorted(ids, key=lambda c: c.casefold())
    n = len(ids)
    radius = 0 if n <= 1 else max(130, 60 + n * 22)
    cx, cy = MARGIN + radius + NET_BOX_W / 2, MARGIN + 30 + radius + NET_BOX_H / 2
    pos = {}
    for i, cid in enumerate(ids):
        angle = -math.pi / 2 + (2 * math.pi * i / n if n else 0)
        pos[cid] = (cx + radius * math.cos(angle) - NET_BOX_W / 2,
                    cy + radius * math.sin(angle) - NET_BOX_H / 2, NET_BOX_W, NET_BOX_H)
    return pos


def statuses(base):
    """Figuren mit unsicherer oder berichteter Geburt/Tod aus `story/chronology.yml`."""
    path = base / 'story' / 'chronology.yml'
    if not path.is_file():
        return {}
    try:
        data = yaml.safe_load(path.read_text(encoding='utf-8')) or {}
    except (OSError, yaml.YAMLError):
        return {}
    out = {}
    for entry in data.get('entries') or []:
        if (entry or {}).get('kind') not in ('birth', 'death'):
            continue
        status = entry.get('status')
        if status not in ('uncertain', 'reported'):
            continue
        for cid in entry.get('characters') or []:
            if out.get(cid) != 'uncertain':
                out[cid] = status
    return out


def filter_ids(base, ids, chapter=None, date_from=None, date_to=None):
    """Figuren, die in der Chronologie zum Kapitel bzw. Zeitraum vorkommen. Ohne Filter alle."""
    if not chapter and date_from in (None, '') and date_to in (None, ''):
        return list(ids)
    data = chronology.read(base) or {}
    lo = chronology.interval(str(date_from))[0] if date_from not in (None, '') else None
    hi = chronology.interval(str(date_to))[1] if date_to not in (None, '') else None
    keep = set()
    for entry in data.get('entries') or []:
        entry = entry or {}
        if chapter and str(entry.get('chapter') or '') != str(chapter):
            continue
        start, end = chronology.bounds(entry)
        start_lo = start[0] if start else None
        end_hi = end[1] if end else None
        if (lo is not None or hi is not None) and start_lo is None:
            continue
        if lo is not None and end_hi is not None and end_hi < lo:
            continue
        if hi is not None and start_lo is not None and start_lo > hi:
            continue
        for cid in entry.get('characters') or []:
            if cid in ids:
                keep.add(cid)
    return [cid for cid in ids if cid in keep]


def _line(x1, y1, x2, y2, **attrs):
    pairs = ' '.join(f'{k.replace("_", "-")}="{escape(str(v))}"' for k, v in attrs.items())
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" {pairs}/>'


def _empty_svg(message, hint='Figuren unter characters/ anlegen, dann erneut aufrufen.'):
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="460" height="120" viewBox="0 0 460 120" '
            'font-family="Georgia, serif"><rect width="100%" height="100%" fill="#ffffff"/>'
            f'<text x="20" y="40" font-size="14" fill="#222">{escape(message)}</text>'
            f'<text x="20" y="62" font-size="11" fill="#666">{escape(hint)}</text></svg>\n')


def render_svg(ids, heads, pos, parents, spouses, siblings, uncertain, status, title=''):
    width = max((x + w for x, _, w, _ in pos.values()), default=0) + MARGIN
    height = max((y + h for _, y, _, h in pos.values()), default=0) + 110
    width, height = max(width, 420), max(height, 220)
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" '
           'font-family="Georgia, serif">',
           '<rect width="100%" height="100%" fill="#ffffff"/>',
           f'<text x="{MARGIN}" y="26" font-size="17" fill="#222">{escape(title or "Stammbaum")}</text>',
           f'<text x="{MARGIN}" y="44" font-size="11" fill="#666">Nur belegte Angaben aus characters/ und relations – '
           'nichts ergänzt.</text>']
    for parent, child in parents:
        if parent not in pos or child not in pos:
            continue
        px, py, pw, ph = pos[parent]
        cx, cy, cw, _ = pos[child]
        x1, y1 = px + pw / 2, py + ph
        x2, y2 = cx + cw / 2, cy
        mid = (y1 + y2) / 2
        extra = {'stroke_dasharray': '5 4'} if (parent, child) in uncertain or (child, parent) in uncertain else {}
        out.append(_line(x1, y1, x1, mid, stroke='#555', stroke_width=1.4, **extra))
        out.append(_line(x1, mid, x2, mid, stroke='#555', stroke_width=1.4, **extra))
        out.append(_line(x2, mid, x2, y2, stroke='#555', stroke_width=1.4, **extra))
    for a, b in spouses:
        if a not in pos or b not in pos:
            continue
        ax, ay, aw, ah = pos[a]
        bx, by, bw, _ = pos[b]
        y = ay + ah / 2 if abs(ay - by) < 1 else min(ay, by) + ah / 2
        x1, x2 = ax + aw, bx
        if x2 < x1:
            x1, x2 = bx + bw, ax
        out.append(_line(x1, y, x2, y, stroke='#8a5a2b', stroke_width=1.6))
        out.append(_line(x1, y + 3, x2, y + 3, stroke='#8a5a2b', stroke_width=1.2))
    for a, b in siblings:
        if a not in pos or b not in pos:
            continue
        ax, ay, aw, ah = pos[a]
        bx, by, bw, _ = pos[b]
        y = ay + ah + 10 if abs(ay - by) < 1 else min(ay, by) + ah + 10
        x1, x2 = ax + aw / 2, bx + bw / 2
        out.append(_line(x1, y, x2, y, stroke='#777', stroke_width=1.1, stroke_dasharray='3 4'))
    for cid in ids:
        x, y, w, h = pos[cid]
        head = heads.get(cid) or {}
        name = str(head.get('name') or cid)
        note = {'uncertain': ' (unsicher)', 'reported': ' (Angabe)'}.get(status.get(cid), '')
        dashed = ' stroke-dasharray="5 4"' if status.get(cid) == 'uncertain' else ''
        out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="7" fill="#f7f7f4" stroke="#333" '
                   f'stroke-width="1.2"{dashed}/>')
        out.append(f'<text x="{x + w / 2}" y="{y + 23}" text-anchor="middle" font-size="13" fill="#111">'
                   f'{escape(name + note)}</text>')
        role = ROLE_DE.get(head.get('role'), head.get('role') or '')
        if role:
            out.append(f'<text x="{x + w / 2}" y="{y + 40}" text-anchor="middle" font-size="10" fill="#666">'
                       f'{escape(str(role))}</text>')
    out.append(f'<text x="{MARGIN}" y="{height - 22}" font-size="10" fill="#666">'
               'Doppelte Linie: Ehe · gestrichelt: unsichere Angabe oder Geschwister · '
               '(unsicher)/(Angabe): Geburt oder Tod so belegt.</text>')
    out.append('</svg>')
    return '\n'.join(out) + '\n'


def render_network_svg(ids, heads, pos, net_edges, status, title=''):
    """Beziehungsnetz als SVG: Figuren im Kreis, Beziehungsarten als farbige Linien mit Beschriftung."""
    width = max((x + w for x, _, w, _ in pos.values()), default=0) + MARGIN
    height = max((y + h for _, y, _, h in pos.values()), default=0) + 130
    width, height = max(width, 420), max(height, 260)
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" '
           'font-family="Georgia, serif" role="img">',
           f'<title>{escape(title or "Beziehungsnetz")}</title>',
           '<rect width="100%" height="100%" fill="#ffffff"/>',
           f'<text x="{MARGIN}" y="26" font-size="17" fill="#222">{escape(title or "Beziehungsnetz")}</text>',
           f'<text x="{MARGIN}" y="44" font-size="11" fill="#666">Nur belegte Angaben aus characters/ und relations – '
           'nichts ergänzt. Gestrichelt: unsichere Angabe.</text>']
    centers = {cid: (x + w / 2, y + h / 2) for cid, (x, y, w, h) in pos.items()}
    many = len(net_edges) > 24
    for e in net_edges:
        a, b = e['a'], e['b']
        if a not in centers or b not in centers:
            continue
        x1, y1 = centers[a]
        x2, y2 = centers[b]
        color = CATEGORY_COLOR.get(e['category'], '#777777')
        dash = ' stroke-dasharray="5 4"' if e['unsure'] else ''
        label = ' · '.join(e['labels'])
        out.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{color}" '
                   f'stroke-width="1.6"{dash}><title>{escape(label)}</title></line>')
        if not many:
            out.append(f'<text x="{(x1 + x2) / 2:.1f}" y="{(y1 + y2) / 2:.1f}" text-anchor="middle" '
                       f'font-size="9" fill="{color}" paint-order="stroke" stroke="#ffffff" stroke-width="3">'
                       f'{escape(label)}</text>')
    for cid in ids:
        x, y, w, h = pos[cid]
        head = heads.get(cid) or {}
        name = str(head.get('name') or cid)
        note = {'uncertain': ' (unsicher)', 'reported': ' (Angabe)'}.get(status.get(cid), '')
        dashed = ' stroke-dasharray="5 4"' if status.get(cid) == 'uncertain' else ''
        out.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w}" height="{h}" rx="8" fill="#f7f7f4" '
                   f'stroke="#333" stroke-width="1.2"{dashed}/>')
        out.append(f'<text x="{x + w / 2:.1f}" y="{y + 20:.1f}" text-anchor="middle" font-size="12" fill="#111">'
                   f'{escape(name + note)}</text>')
        role = ROLE_DE.get(head.get('role'), head.get('role') or '')
        if role:
            out.append(f'<text x="{x + w / 2:.1f}" y="{y + 35:.1f}" text-anchor="middle" font-size="9" fill="#666">'
                       f'{escape(str(role))}</text>')
    cats = sorted({e['category'] for e in net_edges})
    legend = ' · '.join(CATEGORY_LABEL.get(c, c) for c in cats)
    out.append(f'<text x="{MARGIN}" y="{height - 34}" font-size="10" fill="#666">'
               f'{escape(legend) if legend else "Keine Beziehungen im gewählten Ausschnitt."}</text>')
    out.append(f'<text x="{MARGIN}" y="{height - 20}" font-size="10" fill="#666">'
               'Gestrichelt: unsichere Angabe · (unsicher)/(Angabe): Geburt oder Tod so belegt.</text>')
    out.append('</svg>')
    return '\n'.join(out) + '\n'


def build(base):
    """SVG des Stammbaums eines Buchs; ohne Figuren ein Hinweis im Bild."""
    _, config = load(base)
    items = character_items(config)
    heads = {item['id']: character_file(base, item)[0] for item in items}
    ids = [item['id'] for item in items]
    if not ids:
        return _empty_svg('Keine Figuren erfasst.')
    parents, spouses, siblings, uncertain = edges(heads)
    levels = generations(ids, parents)
    pos = layout(ids, levels)
    title = f'Stammbaum – {config.get("project", {}).get("title") or ""}'.strip(' –')
    return render_svg(ids, heads, pos, parents, spouses, siblings, uncertain, statuses(base), title)


def build_network(base, chapter=None, date_from=None, date_to=None):
    """SVG des Beziehungsnetzes, wahlweise nur für ein Kapitel bzw. einen Zeitraum."""
    _, config = load(base)
    items = character_items(config)
    heads = {item['id']: character_file(base, item)[0] for item in items}
    ids = filter_ids(base, list(heads), chapter, date_from, date_to)
    if not ids:
        return _empty_svg('Keine Figuren im gewählten Ausschnitt.',
                          'Kapitel bzw. Zeitraum prüfen oder Filter entfernen.')
    rels = [r for r in relations(heads) if r['from'] in ids and r['to'] in ids]
    pos = network_layout(ids)
    title = f'Beziehungsnetz – {config.get("project", {}).get("title") or ""}'.strip(' –')
    return render_network_svg(ids, heads, pos, graph_edges(rels), statuses(base), title)


def _font(size):
    try:
        from PIL import ImageFont
    except ImportError:
        return None
    for name in ('DejaVuSans.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
                 '/usr/share/fonts/dejavu/DejaVuSans.ttf'):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size)
    except TypeError:
        return ImageFont.load_default()


def _dashed(draw, x1, y1, x2, y2, fill, width=2, dash=8, gap=6):
    length = math.hypot(x2 - x1, y2 - y1)
    if not length:
        return
    ux, uy = (x2 - x1) / length, (y2 - y1) / length
    at = 0.0
    while at < length:
        end = min(at + dash, length)
        draw.line([(x1 + ux * at, y1 + uy * at), (x1 + ux * end, y1 + uy * end)], fill=fill, width=width)
        at = end + gap


def render_png(pos, net_edges, status, heads, title, subtitle, width, height, scale=2):
    """PNG für den Buchsatz (Pillow): gleiche Positionen wie das SVG, ohne Netz und ohne Schriftdatei-Zwang."""
    try:
        from PIL import Image, ImageDraw
    except ImportError as exc:
        raise SystemExit('PNG-Ausgabe braucht Pillow: python -m pip install pillow') from exc
    img = Image.new('RGB', (int(width * scale), int(height * scale)), 'white')
    draw = ImageDraw.Draw(img)
    f_title, f_text, f_small = _font(17 * scale), _font(12 * scale), _font(9 * scale)
    draw.text((MARGIN * scale, 18 * scale), title, fill='#222222', font=f_title)
    draw.text((MARGIN * scale, 42 * scale), subtitle, fill='#666666', font=f_small)
    centers = {cid: ((x + w / 2) * scale, (y + h / 2) * scale) for cid, (x, y, w, h) in pos.items()}
    for e in net_edges:
        a, b = e['a'], e['b']
        if a not in centers or b not in centers:
            continue
        color = CATEGORY_COLOR.get(e['category'], '#777777')
        x1, y1 = centers[a]
        x2, y2 = centers[b]
        if e.get('double'):
            draw.line([(x1, y1 - 3), (x2, y2 - 3)], fill=color, width=2)
            draw.line([(x1, y1 + 3), (x2, y2 + 3)], fill=color, width=2)
        elif e.get('dash') or e.get('unsure'):
            _dashed(draw, x1, y1, x2, y2, color, width=2)
        else:
            draw.line([(x1, y1), (x2, y2)], fill=color, width=2)
    many = len(net_edges) > 24
    for e in net_edges:
        if many or e['a'] not in centers or e['b'] not in centers:
            continue
        x1, y1 = centers[e['a']]
        x2, y2 = centers[e['b']]
        label = ' · '.join(e['labels'])
        tw = draw.textlength(label, font=f_small)
        draw.text(((x1 + x2) / 2 - tw / 2, (y1 + y2) / 2 - 10 * scale), label,
                  fill=CATEGORY_COLOR.get(e['category'], '#777777'), font=f_small)
    for cid in pos:
        x, y, w, h = pos[cid]
        head = heads.get(cid) or {}
        name = str(head.get('name') or cid)
        note = {'uncertain': ' (unsicher)', 'reported': ' (Angabe)'}.get(status.get(cid), '')
        draw.rounded_rectangle([x * scale, y * scale, (x + w) * scale, (y + h) * scale], radius=8 * scale,
                               fill='#f7f7f4', outline='#333333', width=max(1, scale))
        tw = draw.textlength(name + note, font=f_text)
        draw.text((x * scale + (w * scale - tw) / 2, y * scale + 8 * scale), name + note,
                  fill='#111111', font=f_text)
        role = ROLE_DE.get(head.get('role'), head.get('role') or '')
        if role:
            tw = draw.textlength(str(role), font=f_small)
            draw.text((x * scale + (w * scale - tw) / 2, y * scale + 28 * scale), str(role),
                      fill='#666666', font=f_small)
    cats = sorted({e['category'] for e in net_edges})
    legend = ' · '.join(CATEGORY_LABEL.get(c, c) for c in cats)
    draw.text((MARGIN * scale, (height - 34) * scale), legend or 'Keine Beziehungen im gewählten Ausschnitt.',
              fill='#666666', font=f_small)
    draw.text((MARGIN * scale, (height - 20) * scale),
              'Gestrichelt: unsichere Angabe · (unsicher)/(Angabe): Geburt oder Tod so belegt.',
              fill='#666666', font=f_small)
    buf = io.BytesIO()
    img.save(buf, format='PNG', optimize=True)
    return buf.getvalue()


def build_png(base, view='tree', chapter=None, date_from=None, date_to=None):
    """(PNG-Bytes, Breite, Höhe, Figuren-IDs) für Stammbaum oder Beziehungsnetz."""
    _, config = load(base)
    items = character_items(config)
    heads = {item['id']: character_file(base, item)[0] for item in items}
    all_ids = [item['id'] for item in items]
    if view == 'tree':
        ids = all_ids
        if not ids:
            raise SystemExit('Keine Figuren erfasst.')
        parents, _, _, _ = edges(heads)
        pos = layout(ids, generations(ids, parents))
        net_edges = tree_edges(heads)
        title = f'Stammbaum – {config.get("project", {}).get("title") or ""}'.strip(' –')
        subtitle = 'Nur belegte Angaben aus characters/ und relations – nichts ergänzt.'
    else:
        ids = filter_ids(base, all_ids, chapter, date_from, date_to)
        if not ids:
            raise SystemExit('Keine Figuren im gewählten Ausschnitt.')
        rels = [r for r in relations(heads) if r['from'] in ids and r['to'] in ids]
        pos = network_layout(ids)
        net_edges = graph_edges(rels)
        title = f'Beziehungsnetz – {config.get("project", {}).get("title") or ""}'.strip(' –')
        subtitle = 'Nur belegte Angaben aus characters/ und relations – nichts ergänzt.'
    width = max((x + w for x, _, w, _ in pos.values()), default=0) + MARGIN
    height = max((y + h for _, y, _, h in pos.values()), default=0) + 130
    width, height = max(width, 420), max(height, 260)
    return render_png(pos, net_edges, statuses(base), heads, title, subtitle, width, height), width, height, ids


def book_image(base, config, png, matter_id, caption='', view='tree', character_ids=None):
    """PNG als Entwurfsbild in einen Vor- oder Nachsatz legen (Buchabbildung, #645).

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
    slug = 'stammbaum' if view == 'tree' else 'beziehungsnetz'
    iid, n = f'img-{slug}', 2
    while iid in used:
        iid, n = f'img-{slug}-{n}', n + 1
    image_path = folder / f'{iid}.png'
    image_path.write_bytes(png)
    with Image.open(io.BytesIO(png)) as img:
        width_px, height_px = img.size
    title = 'Stammbaum' if view == 'tree' else 'Beziehungsnetz'
    meta = {'id': iid, 'section_id': matter_id, 'file': image_path.name,
            'caption': caption or title, 'alt': caption or title, 'status': 'draft',
            'ai_generated': False, 'source': 'own',
            'characters': character_ids or [], 'width_pct': 100,
            'width_px': width_px, 'height_px': height_px}
    (folder / f'{iid}.yml').write_text(yaml.safe_dump(meta, allow_unicode=True, sort_keys=False, width=10 ** 6),
                                       encoding='utf-8')
    return f'![{meta["caption"]}](bild:{iid})'


def _filter_text(chapter=None, date_from=None, date_to=None):
    parts = []
    if chapter:
        parts.append(f'Kapitel {chapter}')
    if date_from not in (None, ''):
        parts.append(f'ab {date_from}')
    if date_to not in (None, ''):
        parts.append(f'bis {date_to}')
    return 'Filter: ' + ', '.join(parts) if parts else 'Alle Figuren des Buchs'


def text_view(base, view='tree', chapter=None, date_from=None, date_to=None):
    """Textfassung für Chats ohne Widget: Beziehungen als Tabelle, nichts ergänzt."""
    _, config = load(base)
    items = character_items(config)
    heads = {item['id']: character_file(base, item)[0] for item in items}
    ids = filter_ids(base, list(heads), chapter, date_from, date_to)
    names = {cid: str((heads.get(cid) or {}).get('name') or cid) for cid in ids}
    status = statuses(base)
    title = config.get('project', {}).get('title') or ''
    heading = 'Stammbaum' if view == 'tree' else 'Beziehungsnetz'
    lines = [f'### {heading}' + (f' – {title}' if title else ''), '', _filter_text(chapter, date_from, date_to), '']
    if not ids:
        lines += ['Keine Figuren im gewählten Ausschnitt.', '']
        return '\n'.join(lines)
    if view == 'tree':
        parents, spouses, siblings, uncertain = edges({cid: heads[cid] for cid in ids})
        if parents:
            lines += ['**Eltern-Kind**', '']
            for a, b in parents:
                note = ' (unsicher)' if (a, b) in uncertain or (b, a) in uncertain else ''
                lines.append(f'- {names.get(a, a)} → {names.get(b, b)}{note}')
            lines.append('')
        if spouses:
            lines += ['**Ehe**', '']
            lines += [f'- {names.get(a, a)} — {names.get(b, b)}' for a, b in spouses] + ['']
        if siblings:
            lines += ['**Geschwister**', '']
            for a, b in siblings:
                note = ' (unsicher)' if (a, b) in uncertain or (b, a) in uncertain else ''
                lines.append(f'- {names.get(a, a)} — {names.get(b, b)}{note}')
            lines.append('')
    else:
        rels = [r for r in relations(heads) if r['from'] in ids and r['to'] in ids]
        if rels:
            lines += ['| Figur | Beziehung | Figur | Hinweis |', '|---|---|---|---|']
            for r in rels:
                arrow = '→' if r['directed'] else '—'
                note = 'unsicher' if r['unsure'] else ''
                lines.append(f'| {names.get(r["from"], r["from"])} | {r["label"]} | '
                             f'{names.get(r["to"], r["to"])} {arrow} | {note} |')
            lines.append('')
        else:
            lines += ['Keine Beziehungen im gewählten Ausschnitt.', '']
    if view == 'tree':
        parents, spouses, siblings, _ = edges({cid: heads[cid] for cid in ids})
        linked = {x for pair in parents + spouses + siblings for x in pair}
    else:
        linked = {x for r in relations(heads) for x in (r['from'], r['to']) if x in ids}
    lonely = [names[cid] for cid in ids if cid not in linked]
    if lonely:
        lines += ['**Ohne Beziehung:** ' + ', '.join(lonely), '']
    marked = [f'{names[cid]} ({"unsicher" if status[cid] == "uncertain" else "Angabe"})'
              for cid in ids if cid in status]
    if marked:
        lines += ['**Geburt oder Tod unsicher/berichtet:** ' + ', '.join(marked), '']
    lines += ['Nur belegte Angaben aus `characters/` und `relations` – nichts ergänzt. '
              'Unsichere Beziehungen sind als „unsicher“ gekennzeichnet.', '']
    return '\n'.join(lines)


def widget_values(base, config, view='network', chapter=None, date_from=None, date_to=None):
    """Werte für eine Widget-Vorlage (ghostwriter-ui): (values, blocks).

    Die Vorlage selbst liegt in ghostwriter-ui; bis dahin nutzen Chat und Plugin die Textfassung.
    """
    items = character_items(config)
    heads = {item['id']: character_file(base, item)[0] for item in items}
    ids = filter_ids(base, list(heads), chapter, date_from, date_to) if view == 'network' else list(heads)
    if view == 'tree':
        parents, spouses, siblings, uncertain = edges(heads)
        pos = layout(ids, generations(ids, parents))
        svg = render_svg(ids, heads, pos, parents, spouses, siblings, uncertain, statuses(base),
                         f'Stammbaum – {config.get("project", {}).get("title") or ""}'.strip(' –'))
        net_edges = tree_edges(heads)
    else:
        rels = [r for r in relations(heads) if r['from'] in ids and r['to'] in ids]
        pos = network_layout(ids)
        net_edges = graph_edges(rels)
        svg = render_network_svg(ids, heads, pos, net_edges, statuses(base),
                                 f'Beziehungsnetz – {config.get("project", {}).get("title") or ""}'.strip(' –'))
    names = {cid: str((heads.get(cid) or {}).get('name') or cid) for cid in ids}
    status = statuses(base)
    values = {'PROJECT_TITLE_SHORT': config['project'].get('title_short') or config['project'].get('title') or '',
              'GRAPH_TITLE': 'Stammbaum' if view == 'tree' else 'Beziehungsnetz',
              'GRAPH_SVG': svg, 'COUNT_TEXT': f'{len(ids)} Figuren · {len(net_edges)} Beziehungen',
              'FILTER_TEXT': _filter_text(chapter, date_from, date_to),
              'EMPTY_TEXT': '' if ids else 'Keine Figuren im gewählten Ausschnitt.'}
    blocks = {'NODES': [{'N_ID': cid, 'N_NAME': names[cid],
                         'N_STATUS': {'uncertain': 'unsicher', 'reported': 'Angabe'}.get(status.get(cid), '')}
                        for cid in ids],
              'EDGES': [{'E_A': names.get(e['a'], e['a']), 'E_B': names.get(e['b'], e['b']),
                         'E_LABEL': ' · '.join(e['labels']),
                         'E_CATEGORY': CATEGORY_LABEL.get(e['category'], e['category']),
                         'E_UNSURE': '1' if e['unsure'] else ''} for e in net_edges]}
    return values, blocks


def main(argv=None):
    parser = argparse.ArgumentParser(description='Stammbaum und Beziehungsnetz der Figuren (#645, #1500).')
    parser.add_argument('projektordner')
    parser.add_argument('--view', choices=['tree', 'network'], default='tree',
                        help='tree = Stammbaum (Vorgabe), network = Beziehungsnetz')
    parser.add_argument('--format', choices=['svg', 'png'], default='svg')
    parser.add_argument('--out', help='Zieldatei (Vorgabe: Standardausgabe)')
    parser.add_argument('--chapter', help='nur Figuren mit Chronologie-Eintrag in diesem Kapitel (ch-…)')
    parser.add_argument('--from', dest='date_from', help='ab Jahr oder Datum (1944, 1944-05, 1944-05-12)')
    parser.add_argument('--to', dest='date_to', help='bis Jahr oder Datum')
    parser.add_argument('--text', action='store_true', help='Textfassung statt Grafik')
    parser.add_argument('--image', metavar='MAT-ID',
                        help='bei --format png: PNG als Entwurfsbild in diesen Vor-/Nachsatz legen')
    parser.add_argument('--caption', default='', help='Bildunterschrift für --image')
    args = parser.parse_args(argv)
    base = Path(args.projektordner).resolve()
    if not (base / 'ghostwriter.yml').is_file():
        raise SystemExit(f'{base} ist kein Projektordner (ghostwriter.yml fehlt).')
    if args.image and args.format != 'png':
        raise SystemExit('--image gibt es nur mit --format png')
    if args.text:
        sys.stdout.write(text_view(base, args.view, args.chapter, args.date_from, args.date_to))
        return 0
    if args.format == 'svg':
        svg = build(base) if args.view == 'tree' else build_network(base, args.chapter, args.date_from, args.date_to)
        if args.out:
            path = Path(args.out)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(svg, encoding='utf-8')
            print(f'Grafik geschrieben: {path}')
        else:
            sys.stdout.write(svg)
        return 0
    png, _, _, ids = build_png(base, args.view, args.chapter, args.date_from, args.date_to)
    path = Path(args.out) if args.out else base / 'story' / (
        'stammbaum.png' if args.view == 'tree' else 'beziehungsnetz.png')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)
    print(f'Grafik geschrieben: {path}')
    if args.image:
        _, config = load(base)
        print(book_image(base, config, png, args.image, args.caption, args.view, ids))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
