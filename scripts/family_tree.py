#!/usr/bin/env python3
"""Stammbaum und Beziehungsnetz der Figuren (#645, Stufe 1).

Aufruf:
  python scripts/family_tree.py <projektordner> [--out stammbaum.svg]

Liest nur `characters/char-*.md` (Kopf mit `relations`) und `story/chronology.yml` (Geburt/Tod mit
`status`) und zeichnet daraus ein SVG: Generationen von oben nach unten, Eltern-Kind-Linien,
Ehe-Linien (doppelt) und Geschwister-Linien (gestrichelt). Nichts wird ergänzt oder erfunden.

Beziehungsarten werden über deutsche und englische Wörter erkannt (`Vater`, `Mutter`, `Sohn`,
`Tochter`, `Ehefrau`, `Ehemann`, `Bruder`, `Schwester`, `father`, `mother`, `son`, `daughter`,
`husband`, `wife`, `brother`, `sister`). Eine Beziehungsangabe mit „vermutlich“, „unsicher“ oder
„angeblich“ wird gestrichelt. Figuren mit Geburt oder Tod im Status `uncertain` bzw. `reported`
tragen „(unsicher)“ bzw. „(Angabe)“ am Namen.

Ausgabe nur auf Wunsch (`--out`), sonst auf der Standardausgabe. Noch kein Widget und keine
Abbildung im Buch.
"""
import argparse
import sys
from pathlib import Path
from xml.sax.saxutils import escape

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
from render_view import ROLE_DE, character_file, character_items, load  # noqa: E402

PARENT_WORDS = ('vater', 'mutter', 'eltern', 'elternteil', 'parent', 'father', 'mother')
CHILD_WORDS = ('sohn', 'tochter', 'kind', 'son', 'daughter', 'child')
SPOUSE_WORDS = ('ehefrau', 'ehemann', 'ehepartner', 'gatte', 'gattin', 'gemahl', 'spouse', 'husband',
                'wife', 'verheiratet', 'married')
SIBLING_WORDS = ('bruder', 'schwester', 'geschwister', 'brother', 'sister', 'sibling')
UNCERTAIN_WORDS = ('vermutlich', 'unsicher', 'angeblich', 'unbestaetigt', 'unbestätigt', 'uncertain', 'reported')

BOX_W, BOX_H, GAP_X, GAP_Y, MARGIN = 170, 54, 36, 92, 36


def _kind(rel):
    return str((rel or {}).get('kind') or '').strip().lower()


def _matches(kind, words):
    return any(word in kind for word in words)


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


def _line(x1, y1, x2, y2, **attrs):
    pairs = ' '.join(f'{k.replace("_", "-")}="{escape(str(v))}"' for k, v in attrs.items())
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" {pairs}/>'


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


def build(base):
    """SVG des Stammbaums eines Buchs; ohne Figuren ein Hinweis im Bild."""
    _, config = load(base)
    items = character_items(config)
    heads = {item['id']: character_file(base, item)[0] for item in items}
    ids = [item['id'] for item in items]
    if not ids:
        return ('<svg xmlns="http://www.w3.org/2000/svg" width="460" height="120" viewBox="0 0 460 120" '
                'font-family="Georgia, serif"><rect width="100%" height="100%" fill="#ffffff"/>'
                '<text x="20" y="40" font-size="14" fill="#222">Keine Figuren erfasst.</text>'
                '<text x="20" y="62" font-size="11" fill="#666">Figuren unter characters/ anlegen, dann erneut '
                'aufrufen.</text></svg>\n')
    parents, spouses, siblings, uncertain = edges(heads)
    levels = generations(ids, parents)
    pos = layout(ids, levels)
    title = f'Stammbaum – {config.get("project", {}).get("title") or ""}'.strip(' –')
    return render_svg(ids, heads, pos, parents, spouses, siblings, uncertain, statuses(base), title)


def main(argv=None):
    parser = argparse.ArgumentParser(description='Stammbaum der Figuren als SVG (#645).')
    parser.add_argument('projektordner')
    parser.add_argument('--out', help='Zieldatei (Vorgabe: Standardausgabe)')
    args = parser.parse_args(argv)
    base = Path(args.projektordner).resolve()
    if not (base / 'ghostwriter.yml').is_file():
        raise SystemExit(f'{base} ist kein Projektordner (ghostwriter.yml fehlt).')
    svg = build(base)
    if args.out:
        path = Path(args.out)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(svg, encoding='utf-8')
        print(f'Stammbaum geschrieben: {path}')
    else:
        sys.stdout.write(svg)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
