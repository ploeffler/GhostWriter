#!/usr/bin/env python3
"""Modell und Decoder der Hörbuch-Engine auf festem Stand holen und prüfen (#1007).

Die Engine lädt ihre Gewichte sonst vom Tag ihres Codes (`v1.4.0`, `v1.1.0`). Ein Tag ist
verschiebbar; für ein veröffentlichbares Hörbuch gehören Commit und Prüfsumme festgelegt.
Dieses Skript holt beide Pakete über den Commit und prüft jede Datei gegen die Prüfsummenliste
des Anbieters (`cpu/export.json`, `web/models.json`).

  python scripts/hoerbuch_modelle.py laden --ziel <ordner>
  python scripts/hoerbuch_modelle.py pruefen --turbo <ordner> --flash <ordner>

`laden` legt `<ziel>/turbo` (Ordner wie das Repository, mit `cpu/`) und `<ziel>/flash`
(mit `config.json` und `web/`) an und prüft beide. Die Engine liest sie über
`STREAM_MODEL_PATH` und `FLASH_MODEL_PATH` und lädt dann nichts nach.

Rückgabe: 0 = geprüft und in Ordnung, 1 = Prüfung fehlgeschlagen, 2 = Aufruf nicht verwendbar.
Ohne `huggingface_hub` bricht `laden` mit einem Hinweis ab; `pruefen` kommt ohne Netz aus.
"""
import argparse
import hashlib
import json
import sys
from pathlib import Path

TURBO = {
    'repo': 'TontaubeAI/TontaubeV1.1-Turbo',
    'revision': '991eeb789f666d2ccb58e3a0f8175fc52f255874',   # v1.4.0
    'patterns': ('cpu/**', 'LICENSE', 'SHA256SUMS', 'README.md', 'COVERED_FILES.md',
                 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_LICENSES/**'),
}
FLASH = {
    'repo': 'TontaubeAI/TontaubeV1.1-Flash',
    'revision': '7f320ee371f27742afff24ad5216e28287ea5b50',   # v1.1.0
    'patterns': ('config.json', 'web/vv.bin', 'web/bwe.bin', 'web/models.json',
                 'LICENSE', 'NOTICE', 'README.md', 'THIRD_PARTY_NOTICES.md'),
}
FLASH_FILES = ('web/vv.bin', 'web/bwe.bin')


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as handle:
        for block in iter(lambda: handle.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


def _read(path, hint):
    try:
        return json.loads(Path(path).read_text(encoding='utf-8'))
    except OSError:
        raise ValueError(f'{hint} fehlt: {path}')
    except ValueError:
        raise ValueError(f'{hint} ist kein gültiges JSON: {path}')


def turbo_liste(ordner):
    """{(Datei unter cpu/, Bytes, sha256)} aus cpu/export.json."""
    data = _read(Path(ordner) / 'cpu' / 'export.json', 'Prüfsummenliste cpu/export.json')
    files = data.get('files') or {}
    if not files:
        raise ValueError('cpu/export.json nennt keine Dateien')
    return {f'cpu/{name}': (entry.get('bytes'), entry.get('sha256')) for name, entry in files.items()}


def flash_liste(ordner):
    """{(Datei unter web/, Bytes, sha256)} aus web/models.json."""
    data = _read(Path(ordner) / 'web' / 'models.json', 'Prüfsummenliste web/models.json')
    rows = data.get('files') or []
    if not rows:
        raise ValueError('web/models.json nennt keine Dateien')
    return {f'web/{row.get("name")}': (row.get('size'), row.get('sha256')) for row in rows}


def _pruefe(ordner, erwartet, pflicht):
    problems = []
    for name in pflicht:
        if name not in erwartet:
            problems.append(f'{name}: fehlt in der Prüfsummenliste')
    for name, (size, digest) in sorted(erwartet.items()):
        path = Path(ordner) / name
        if not path.is_file():
            if name in pflicht:
                problems.append(f'{name}: Datei fehlt in {ordner}')
            continue
        if size is not None and path.stat().st_size != size:
            problems.append(f'{name}: {path.stat().st_size} Bytes statt {size}')
            continue
        if digest and sha256(path) != digest:
            problems.append(f'{name}: Prüfsumme weicht ab')
    return problems


def pruefe_turbo(ordner):
    """Fehlerliste für ein Turbo-Paket; leer = jede vorhandene Datei passt zur Prüfsummenliste."""
    try:
        return _pruefe(ordner, turbo_liste(ordner), ('cpu/cb0.bin',))
    except ValueError as error:
        return [str(error)]


def pruefe_flash(ordner):
    """Fehlerliste für ein Flash-Paket; leer = Decoder und Upsampler passen zur Prüfsummenliste."""
    try:
        erwartet = flash_liste(ordner)
    except ValueError as error:
        return [str(error)]
    problems = _pruefe(ordner, erwartet, FLASH_FILES)
    for name in ('config.json',):
        if not (Path(ordner) / name).is_file():
            problems.append(f'{name}: Datei fehlt in {ordner}')
    return problems


def laden(ziel):
    """Beide Pakete über ihren Commit holen und prüfen; {name: Ordner} oder Fehler."""
    try:
        from huggingface_hub import snapshot_download
    except ImportError:
        raise RuntimeError('huggingface_hub fehlt; `pip install huggingface_hub` oder erst `pruefen` benutzen')

    ziel = Path(ziel)
    ordner = {}
    for name, package in (('turbo', TURBO), ('flash', FLASH)):
        target = ziel / name
        target.mkdir(parents=True, exist_ok=True)
        snapshot_download(repo_id=package['repo'], revision=package['revision'],
                          allow_patterns=list(package['patterns']), local_dir=str(target))
        ordner[name] = target
    problems = [f'turbo: {problem}' for problem in pruefe_turbo(ordner['turbo'])]
    problems += [f'flash: {problem}' for problem in pruefe_flash(ordner['flash'])]
    if problems:
        raise ValueError('Prüfung fehlgeschlagen:\n- ' + '\n- '.join(problems))
    return ordner


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='command', required=True)
    laden_parser = sub.add_parser('laden', help='beide Pakete über den festen Commit holen und prüfen')
    laden_parser.add_argument('--ziel', required=True)
    pruefen_parser = sub.add_parser('pruefen', help='vorhandene Pakete gegen die Prüfsummenlisten prüfen')
    pruefen_parser.add_argument('--turbo', required=True)
    pruefen_parser.add_argument('--flash', required=True)
    args = parser.parse_args(argv)

    if args.command == 'laden':
        try:
            ordner = laden(args.ziel)
        except RuntimeError as error:
            print(f'Fehler: {error}', file=sys.stderr)
            return 2
        except ValueError as error:
            print(f'Fehler: {error}', file=sys.stderr)
            return 1
        for name, path in ordner.items():
            print(f'{name}: {path}')
        print(f'TURBO={ordner["turbo"]}')
        print(f'FLASH={ordner["flash"]}')
        return 0

    problems = [f'turbo: {problem}' for problem in pruefe_turbo(args.turbo)]
    problems += [f'flash: {problem}' for problem in pruefe_flash(args.flash)]
    if problems:
        print('Prüfung fehlgeschlagen:\n- ' + '\n- '.join(problems), file=sys.stderr)
        return 1
    print('Modell und Decoder stimmen mit den Prüfsummenlisten überein.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
