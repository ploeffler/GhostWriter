#!/usr/bin/env python3
"""Rechenzeit je Auftrag messen und Wartezeit getrennt ausweisen (#1417).

Liest die Ereignis-Zeitstempel einer Sitzung über die OpenHands-API. Abstände bis
5 Minuten zählen als Rechenzeit, größere als Wartezeit; die Festlegung steht in
jeder Ausgabe, damit Zahlen vergleichbar bleiben.

  OPENHANDS_API_KEY=... python3 scripts/rechenzeit.py --conversation <id>
  python3 scripts/rechenzeit.py --conversation <id> --stufe mittel --write daten/rechenzeit.json

Die Datei `daten/rechenzeit.json` ist erzeugt (#1406) und wird nicht von Hand gepflegt.
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATEN = ROOT / 'daten' / 'rechenzeit.json'
BASIS = 'https://app.all-hands.dev'
GAP_SECONDS = 300
REGEL = 'Abstand über 5 Minuten gilt als Warten'
STUFEN = ('gering', 'mittel', 'hoch')


def zeit(text):
    """ISO-Zeitstempel als Sekunden seit 1970; ohne Zone gilt UTC."""
    if isinstance(text, (int, float)):
        return float(text)
    roh = str(text or '').strip()
    if not roh:
        return None
    if roh.endswith('Z'):
        roh = roh[:-1] + '+00:00'
    try:
        dt = datetime.fromisoformat(roh)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def zeiten(stempel, von=None, bis=None):
    """Rechenzeit und Wanduhr aus Zeitstempeln; das Fenster begrenzt den Auftrag."""
    werte = sorted(t for t in (zeit(s) for s in stempel) if t is not None)
    if von is not None:
        werte = [t for t in werte if t >= von]
    if bis is not None:
        werte = [t for t in werte if t <= bis]
    if not werte:
        return 0.0, 0.0
    rechenzeit = sum(b - a for a, b in zip(werte, werte[1:]) if b - a <= GAP_SECONDS)
    beginn = von if von is not None else werte[0]
    ende = bis if bis is not None else werte[-1]
    return rechenzeit, max(0.0, ende - beginn)


def stempel_aus(ereignisse):
    return [e.get('timestamp') for e in ereignisse or [] if isinstance(e, dict)]


def seiten_lesen(conversation_id, hole=None, basis=BASIS, limit=100):
    """Alle Ereignisse einer Sitzung, Seiten über next_page_id."""
    hole = hole or http_holen
    gesammelt, page = [], None
    for _ in range(200):   # Schutz gegen eine Schleife des Servers
        pfad = '/api/v1/conversation/' + urllib.parse.quote(str(conversation_id)) + '/events/search'
        frage = {'limit': str(limit), 'sort_order': 'TIMESTAMP_ASC'}
        if page:
            frage['page_id'] = page
        antwort = hole(basis + pfad + '?' + urllib.parse.urlencode(frage)) or {}
        gesammelt.extend(antwort.get('items') or [])
        page = antwort.get('next_page_id')
        if not page:
            break
    return gesammelt


def http_holen(url):
    schluessel = os.environ.get('OPENHANDS_API_KEY') or os.environ.get('OPENHANDS_CLOUD_API_KEY')
    if not schluessel:
        raise SystemExit('Kein Schlüssel: OPENHANDS_API_KEY setzen.')
    anfrage = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + schluessel, 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(anfrage, timeout=30) as r:
            return json.loads(r.read().decode('utf-8') or '{}')
    except urllib.error.HTTPError as e:
        raise SystemExit('OpenHands antwortet mit HTTP %s.' % e.code)


def auftrag(conversation_id, stufe='', von=None, bis=None, hole=None, sitzung=''):
    """Ein Auftrag mit Rechenzeit, Wartezeit und Aufwandsstufe."""
    rechenzeit, wanduhr = zeiten(stempel_aus(seiten_lesen(conversation_id, hole=hole)), von=von, bis=bis)
    return {'conversation': str(conversation_id), 'sitzung': sitzung or str(conversation_id),
            'stufe': stufe if stufe in STUFEN else '', 'rechenzeit_s': round(rechenzeit),
            'wanduhr_s': round(wanduhr), 'wartezeit_s': round(max(0.0, wanduhr - rechenzeit))}


def stunden(sekunden):
    return ('%.1f' % (sekunden / 3600.0)).replace('.', ',') + ' h'


def zeile(a):
    teile = ['Rechenzeit ' + stunden(a.get('rechenzeit_s', 0)), 'Wartezeit ' + stunden(a.get('wartezeit_s', 0))]
    if a.get('stufe'):
        teile.append('Stufe ' + a['stufe'])
    return ' · '.join(teile)


def median(werte):
    sortiert = sorted(werte)
    if not sortiert:
        return None
    mitte = len(sortiert) // 2
    return sortiert[mitte] if len(sortiert) % 2 else (sortiert[mitte - 1] + sortiert[mitte]) / 2.0


def stufen_uebersicht(auftraege):
    """Median der Rechenzeit je Stufe; vor drei Aufträgen steht „zu wenig Daten“."""
    aus = {}
    for stufe in STUFEN:
        werte = [a['rechenzeit_s'] for a in auftraege if a.get('stufe') == stufe]
        aus[stufe] = {'anzahl': len(werte), 'median_s': round(median(werte)) if len(werte) >= 3 else None,
                      'median': stunden(median(werte)) if len(werte) >= 3 else 'zu wenig Daten'}
    return aus


def band(auftraege, offen=None):
    """Hochrechnung als Band: Median, bester und schlechtester gemessener Wert, nie ein Datum."""
    werte = [a['rechenzeit_s'] for a in auftraege if a.get('rechenzeit_s')]
    if not werte:
        return 'keine Messung'
    anzahl = offen if offen is not None else len(werte)
    return ('offen: %d Aufträge · Rechenzeit %s bis %s (Median %s)' %
            (anzahl, stunden(min(werte) * anzahl), stunden(max(werte) * anzahl), stunden(median(werte) * anzahl)))


def schreiben(auftraege, pfad=DATEN):
    """Erzeugte Datei mit Stand, Aufträgen und Stufenübersicht."""
    inhalt = {'stand': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'regel': REGEL,
              'auftraege': auftraege, 'stufen': stufen_uebersicht(auftraege)}
    pfad = Path(pfad)
    pfad.parent.mkdir(parents=True, exist_ok=True)
    pfad.write_text(json.dumps(inhalt, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return pfad


def main(argv=None):
    p = argparse.ArgumentParser(description='Rechenzeit je Auftrag messen und Wartezeit getrennt ausweisen (#1417).')
    p.add_argument('--conversation', action='append', default=[], help='Sitzungskennung; mehrfach möglich')
    p.add_argument('--stufe', default='', choices=('',) + STUFEN, help='Aufwandsstufe des Auftrags')
    p.add_argument('--von', default='', help='Beginn des Auftragsfensters (ISO)')
    p.add_argument('--bis', default='', help='Ende des Auftragsfensters (ISO)')
    p.add_argument('--write', nargs='?', const=str(DATEN), default='', help='daten/rechenzeit.json schreiben')
    p.add_argument('--json', action='store_true', help='JSON statt Zeilen')
    a = p.parse_args(argv)
    if not a.conversation:
        p.error('Mindestens eine --conversation angeben.')
    auftraege = [auftrag(c, stufe=a.stufe, von=zeit(a.von), bis=zeit(a.bis)) for c in a.conversation]
    if a.write:
        pfad = schreiben(auftraege, a.write)
        print('geschrieben: %s' % pfad)
    if a.json:
        print(json.dumps({'regel': REGEL, 'auftraege': auftraege, 'stufen': stufen_uebersicht(auftraege)}, ensure_ascii=False, indent=2))
        return 0
    print('Regel: ' + REGEL)
    for auftrag_daten in auftraege:
        print(zeile(auftrag_daten))
    for stufe, wert in stufen_uebersicht(auftraege).items():
        print('%s: %d Aufträge, Median %s' % (stufe, wert['anzahl'], wert['median']))
    return 0


if __name__ == '__main__':
    sys.exit(main())
