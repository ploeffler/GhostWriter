#!/usr/bin/env python3
"""Koordinaten der Orte (#707, #648): Feld `position` in story/places.yml prüfen.

Format (schemas/places.schema.json): `lat`/`lon` in Dezimalgrad (WGS84), `accuracy` mit `accuracy_unit`
(m | km | sm, fehlt = m), `source` (text | derived | estimate | confirmed), `note`, bei `source: derived`
die Herleitung `derived: {from, bearing, distance}` von einem anderen Ort (Entfernung in `accuracy_unit`).

Wertebereiche prüft das Schema. Hier: Herleitung nur bei `source: derived` und umgekehrt, `from` ist ein
vorhandener anderer Ort mit Position (Fehler). Weicht die Koordinate deutlich von der Herleitung ab, ist das
ein Hinweis, kein Fehler. `confirmed` setzt nur der Autor; der Assistent schreibt nie `confirmed`.

Aufruf: python scripts/positions.py <projektordner>   Fehler und Hinweise ausgeben (nur lesend)
"""
import math
import sys
from pathlib import Path

import yaml

EARTH_M = 6371008.8   # mittlerer Erdradius
UNIT_M = {'m': 1.0, 'km': 1000.0, 'sm': 1852.0}


def to_m(value, unit):
    return float(value or 0) * UNIT_M.get(unit or 'm', 1.0)


def destination(lat, lon, bearing, distance_m):
    """Zielpunkt (lat, lon) von (lat, lon) aus in Richtung `bearing` (Grad) nach `distance_m` Metern (Großkreis)."""
    phi, lam, theta, delta = math.radians(lat), math.radians(lon), math.radians(bearing), distance_m / EARTH_M
    phi2 = math.asin(math.sin(phi) * math.cos(delta) + math.cos(phi) * math.sin(delta) * math.cos(theta))
    lam2 = lam + math.atan2(math.sin(theta) * math.sin(delta) * math.cos(phi),
                            math.cos(delta) - math.sin(phi) * math.sin(phi2))
    return math.degrees(phi2), (math.degrees(lam2) + 540) % 360 - 180


def distance(a, b):
    """Entfernung in Metern zwischen zwei Punkten (lat, lon) (Haversine)."""
    phi1, phi2 = math.radians(a[0]), math.radians(b[0])
    dphi, dlam = phi2 - phi1, math.radians(b[1] - a[1])
    h = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    return 2 * EARTH_M * math.asin(min(1.0, math.sqrt(h)))


def tolerance(pos, origin, distance_m):
    """Erlaubte Abweichung in Metern: beide Genauigkeiten plus 10 % der Entfernung, mindestens 100 m."""
    own = to_m(pos.get('accuracy'), pos.get('accuracy_unit'))
    other = to_m(origin.get('accuracy'), origin.get('accuracy_unit'))
    return own + other + max(0.1 * distance_m, 100.0)


def problems(places, where='story/places.yml'):
    """(Fehler, Hinweise) zu den Positionen einer gültigen Ortsliste."""
    errors, hints = [], []
    by_id = {p.get('id'): p for p in places if isinstance(p, dict)}
    for place in places:
        pos = place.get('position') if isinstance(place, dict) else None
        if not isinstance(pos, dict):
            continue
        pid, der = place.get('id'), pos.get('derived')
        if pos.get('source') == 'derived' and not der:
            errors.append(f'{where}: {pid}: position.source ist derived, aber die Herleitung (derived) fehlt')
        if der and pos.get('source') != 'derived':
            errors.append(f'{where}: {pid}: position.derived nur bei source: derived')
        if not der:
            continue
        origin = by_id.get(der.get('from'))
        if der.get('from') == pid:
            errors.append(f'{where}: {pid}: position.derived.from verweist auf den Ort selbst')
            continue
        if origin is None:
            errors.append(f'{where}: {pid}: position.derived.from: Ort {der.get("from")} unbekannt')
            continue
        opos = origin.get('position')
        if not isinstance(opos, dict):
            errors.append(f'{where}: {pid}: position.derived.from: Ort {der.get("from")} hat keine Position')
            continue
        dist_m = to_m(der.get('distance'), pos.get('accuracy_unit'))
        expected = destination(opos['lat'], opos['lon'], der.get('bearing') or 0, dist_m)
        off = distance(expected, (pos['lat'], pos['lon']))
        if off > tolerance(pos, opos, dist_m):
            unit = pos.get('accuracy_unit') or 'm'
            shown = off / UNIT_M[unit]
            hints.append(f'{where}: {pid}: Koordinate weicht {shown:.1f} {unit} von der Herleitung ab '
                         f'({der.get("bearing")}° / {der.get("distance")} {unit} von {der.get("from")} ergibt '
                         f'{expected[0]:.5f}, {expected[1]:.5f}); bitte prüfen')
    return errors, hints


def read_places(base):
    path = Path(base) / 'story' / 'places.yml'
    if not path.is_file():
        return None
    data = yaml.safe_load(path.read_text(encoding='utf-8')) or {}
    return data.get('places') or []


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if not argv:
        print(__doc__)
        return 2
    places = read_places(argv[0])
    if places is None:
        print('Keine story/places.yml.')
        return 0
    errors, hints = problems(places)
    for e in errors:
        print(f'✗ {e}')
    for h in hints:
        print(f'⚠ {h}')
    with_pos = sum(isinstance(p.get('position'), dict) for p in places if isinstance(p, dict))
    if not errors and not hints:
        print(f'✓ {with_pos} von {len(places)} Orten mit Position, keine Auffälligkeiten')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
