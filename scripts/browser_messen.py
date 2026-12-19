#!/usr/bin/env python3
"""Browsermessungen im echten Chromium (#1623).

Führt alle `apps/web/tests/*-browser.cjs` aus. Diese Dateien messen Abstände, Breiten und
Kontraste an der gebauten App; ohne Browser sagen sie nichts aus und liefen bis #1623 in
keiner Prüfung.

  python3 scripts/browser_messen.py                 # überspringt ohne Browser (Rückgabe 0)
  GW_TEST_REQUIRE_BROWSER=1 python3 scripts/browser_messen.py   # ohne Browser Rückgabe 1

`GW_TEST_PLAYWRIGHT` zeigt auf ein installiertes `playwright-core` (sonst `node_modules/`),
`GW_TEST_BROWSER` auf den Browser (sonst `google-chrome`, `chromium` oder `chromium-browser`).
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TESTS = ROOT / 'apps' / 'web' / 'tests'

# Diese Messung braucht die Seite als Argument (Datei-URL statt der gebauten App).
SEITEN = {'breit-browser.cjs': 'abschnitt-breit-flow.html'}
# editor-browser.cjs wird von tests.test_editor_prototype.py mit einer Prüfseite gestartet, nicht allein.
NICHT_ALLEIN = {'editor-browser.cjs'}
ZEITLIMIT = 180


def playwright():
    pfad = os.environ.get('GW_TEST_PLAYWRIGHT') or str(ROOT / 'node_modules' / 'playwright-core')
    return pfad if Path(pfad).exists() else None


def browser():
    aus_env = os.environ.get('GW_TEST_BROWSER')
    if aus_env:
        return aus_env if Path(aus_env).exists() else None
    for name in ('google-chrome', 'chromium', 'chromium-browser'):
        treffer = shutil.which(name)
        if treffer:
            return treffer
    return None


def dateien():
    return sorted(p for p in TESTS.glob('*-browser.cjs') if p.name not in NICHT_ALLEIN)


def fehlt(grund):
    if os.environ.get('GW_TEST_REQUIRE_BROWSER') == '1':
        print(f'FEHLT: {grund}', file=sys.stderr)
        return 1
    print(f'übersprungen: {grund}')
    return 0


def befehl(datei):
    cmd = ['node', str(datei)]
    if datei.name in SEITEN:
        cmd.append('file://' + str(TESTS / SEITEN[datei.name]))
    return cmd


def start(datei, umgebung):
    return subprocess.run(befehl(datei), cwd=ROOT, capture_output=True, text=True, env=umgebung, timeout=ZEITLIMIT)


def main():
    pw, br = playwright(), browser()
    if not pw:
        return fehlt('playwright-core nicht gefunden (GW_TEST_PLAYWRIGHT setzen)')
    if not br:
        return fehlt('kein Browser gefunden (GW_TEST_BROWSER setzen)')
    umgebung = dict(os.environ, GW_TEST_PLAYWRIGHT=pw, GW_TEST_BROWSER=br)
    gemessen, gescheitert = 0, []
    for datei in dateien():
        try:
            r = start(datei, umgebung)
        except subprocess.TimeoutExpired:
            gescheitert.append(f'{datei.name}: Zeitlimit {ZEITLIMIT} s')
            print(f'FAIL {datei.name}: Zeitlimit {ZEITLIMIT} s')
            continue
        zeilen = [z for z in (r.stdout + r.stderr).splitlines() if z.strip()]
        if r.returncode == 0 and any(z.startswith('PASS') for z in zeilen):
            gemessen += 1
            print(f'PASS {datei.name}: {zeilen[-1][:160]}')
        else:
            gescheitert.append(f'{datei.name}: {(zeilen[-1] if zeilen else "keine Ausgabe")[:160]}')
            print(f'FAIL {datei.name}: ' + ' / '.join(zeilen[-2:])[:300])
    print(f'{gemessen} von {len(dateien())} Browsermessungen bestanden')
    if gescheitert:
        print('Nicht bestanden: ' + '; '.join(gescheitert), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
