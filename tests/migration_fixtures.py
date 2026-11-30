"""Testbücher mit Daten der Funktionen, die 1.8 in Plugins verlegt (Figuren, Anekdoten, Material, Colorieren), und die Erkennung ihrer Nutzung (#812, P8).

Vorbereitung für den Umzug in die Plugins „Figuren“ und „Erinnerung“ (ghostwriter-plugins#5, #6): Die Fixtures entstehen mit den
Kern-Skripten selbst (characters, figurenbild, anekdoten, material), sind also echte Daten im Format von 1.7.x. `uses_feature` ist die
**Spezifikation** der Erkennung („Migration schaltet das Plugin in jedem Buch ein, das die Funktion schon nutzt, erkennbar an den
Dateien des Buchs“); die Kernmechanik (Auto-Einschalten) liegt bei GW-CODE und kann die Regeln übernehmen oder an diesen Tests messen.
Nur Hilfsmodul, keine Tests."""
import contextlib
import io
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import anekdoten  # noqa: E402
import characters  # noqa: E402
import figurenbild  # noqa: E402
import material  # noqa: E402

FEATURES = ('figuren', 'anekdoten', 'material', 'colorieren')
PNG = (b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\xff\xff?'
       b'\x00\x05\xfe\x02\xfe\xa7\x9a\x9d\xd1\x00\x00\x00\x00IEND\xaeB\x60\x82')
JPG = b'\xff\xd8\xff\xe0original-bytes'


def feature_book(dest, features=(), work=None):
    """Kopie des Testbuchs tests/fixtures/adhs in `dest` (Ordner darf nicht existieren) mit den Daten der genannten Funktionen.
    `work`: Ordner für temporäre Eingabedateien (Bild, Prompt, Foto); Vorgabe neben `dest`."""
    dest = Path(dest)
    unknown = set(features) - set(FEATURES)
    if unknown:
        raise ValueError(f'Unbekannte Funktion: {", ".join(sorted(unknown))}')
    shutil.copytree(ROOT / 'tests/fixtures/adhs', dest)
    work = Path(work) if work else dest.parent / (dest.name + '-eingabe')
    work.mkdir(parents=True, exist_ok=True)
    wanted = set(features)
    if 'figuren' in wanted:
        characters.add(dest, 'Opi', 'supporting')
        characters.update(dest, 'opi', {'age': '78', 'appearance': 'groß, weißer Bart', 'visual': 'grüner Filzhut'})
        (work / 'bild.png').write_bytes(PNG)
        (work / 'prompt.txt').write_text('Porträt von Opi, grüner Filzhut. Keine Beschriftung.', encoding='utf-8')
        with contextlib.redirect_stdout(io.StringIO()):   # das Skript meldet Commit-Nachrichten
            figurenbild.main([str(dest), 'stil', 'set', '{"medium": "foto", "licht": "weiches Licht"}'])
            figurenbild.main([str(dest), 'variante', 'opi', str(work / 'bild.png'), '--prompt-datei', str(work / 'prompt.txt')])
    if 'anekdoten' in wanted:
        anekdoten.add(dest, titel='Streit mit dem Nachbarn', text='Der Nachbar schüttete 1987 Wasser über den Zaun.\nIch lachte.',
                      personen=['Nachbar:Nachbar'], ort='Linz', zeit='Sommer 1987', themen=['Nachbarschaft'])
    if wanted & {'material', 'colorieren'}:
        (work / 'foto.jpg').write_bytes(JPG)
        folder = material.add(dest, work / 'foto.jpg', 'foto', 'Familie am See', '2026-11-24')
        if 'colorieren' in wanted:
            (folder / 'coloriert.jpg').write_bytes(JPG + b'-farbig')
    return dest


def uses_feature(base, feature):
    """Nutzt das Buch die Funktion schon? Spezifikation der Erkennung (P8): nur an Dateien im Buch, nie am Text.
    figuren: Bildstil images/stil.yml oder Figurenbilder characters/<id>/bilder.yml; anekdoten: mindestens eine Datei unter anekdoten/;
    material: mindestens ein quellen/<ordner>/material.yml; colorieren: mindestens ein quellen/<ordner>/coloriert.jpg."""
    base = Path(base)
    if feature == 'figuren':
        return (base / 'images/stil.yml').is_file() or any(base.glob('characters/*/bilder.yml'))
    if feature == 'anekdoten':
        return any(base.glob('anekdoten/*.yml'))
    if feature == 'material':
        return any(base.glob('quellen/*/material.yml'))
    if feature == 'colorieren':
        return any(base.glob('quellen/*/coloriert.jpg'))
    raise ValueError(f'Unbekannte Funktion: {feature}')


def snapshot(base):
    """{relativer Pfad: Bytes} aller Dateien (ohne .git); zum Vergleich vor und nach einem Update."""
    base = Path(base)
    return {p.relative_to(base).as_posix(): p.read_bytes() for p in sorted(base.rglob('*'))
            if p.is_file() and '.git' not in p.relative_to(base).parts}
