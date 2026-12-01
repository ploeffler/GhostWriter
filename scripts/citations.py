#!/usr/bin/env python3
"""Zitate und Fußnoten im Buchsatz (#789, Q25): Quellen, Zitierstil und pandoc-Argumente für `--citeproc`.

Nur mit `sources.enabled: true` im Buchprofil. Ohne die Einstellung ändert sich die pandoc-Befehlszeile nicht.

Aufruf (Prüfung, ohne Bau):
  python scripts/citations.py <buch>        Quellen, Stil und Zitate im Manuskript prüfen (Exit 1 bei Fehlern)

Ablauf beim Bau (scripts/build_edition.py, scripts/build_omnibus.py):
  1. `refs_for_book(base, config)` liest die Quellen der eingeschalteten Ebenen (Buch, Serie, Bibliothek; scripts/sources.py).
  2. `pandoc_args(refs, lang, tmp)` schreibt im Temp-Ordner die Anzeige-Quellen und eine Kopie des Stils mit der Buchsprache
     und gibt die Argumente zurück: `--lua-filter zitat-schutz.lua --citeproc --bibliography … --csl …`.
     Reihenfolge der Filter: Bausteine, Zitat-Schutz, citeproc (ein Baustein, der ein Zitat erzeugt, muss vor citeproc laufen).

Entscheidungen (Peter, 01.12.2026): offizielle Chicago-Notes-Stildatei unverändert (templates/csl/, CC BY-SA 3.0); Normen in der
Anzeige-Kopie ohne URL und Abrufdatum (je Eintrag mit `gw.show_url: true` anders); Stilkopie mit `default-locale` der Buchsprache.
Die Anzeige-Kopie ist nur ein Satzdetail: die Dateien unter sources/ bleiben unverändert.
"""
import copy
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
STYLE = ROOT / 'templates' / 'csl' / 'chicago-notes-bibliography.csl'
FILTER = ROOT / 'templates' / 'book' / 'zitat-schutz.lua'
LOCALES = {'de': 'de-DE', 'en': 'en-US'}
# Anzeigeregel: bei diesen Arten stehen URL und Abrufdatum nicht in Fußnote und Verzeichnis (citeproc setzt sonst die Fundstelle
# „Abs. 2“ hinter die URL, gemessen mit dem Stil)
HIDE_URL_KINDS = ('norm', 'decision', 'decree')
HIDE_FIELDS = ('URL', 'accessed')


def enabled(config):
    return ((config or {}).get('sources') or {}).get('enabled') is True


def locale_of(lang):
    """CSL-Sprachkennung zur Buchsprache (`de` → `de-DE`, `en` → `en-US`, `de-AT` bleibt); None, wenn unbekannt."""
    lang = (lang or '').strip()
    if re.fullmatch(r'[a-z]{2}-[A-Za-z]{2,8}', lang):
        return lang
    return LOCALES.get(lang.lower())


def display_refs(refs):
    """Anzeige-Kopie der Quellen für citeproc: ohne die GhostWriter-Zusätze (`gw`); Normen, Entscheidungen und Verordnungen ohne
    URL und Abrufdatum, außer `gw.show_url: true`."""
    import sources
    out = []
    for ref in refs:
        ref = copy.deepcopy(ref)
        gw = ref.pop('gw', None) or {}
        if sources.kind_of({'gw': gw, 'type': ref.get('type')}) in HIDE_URL_KINDS and gw.get('show_url') is not True:
            for field in HIDE_FIELDS:
                ref.pop(field, None)
        out.append(ref)
    return out


def styled_copy(dest, lang):
    """Schreibt eine Kopie des Stils nach `dest`, mit `default-locale` der Buchsprache (ohne bekannte Sprache unverändert)."""
    text = STYLE.read_text(encoding='utf-8')
    locale = locale_of(lang)
    if locale:
        def tag(m):
            start = m.group(0)
            if re.search(r'\sdefault-locale="[^"]*"', start):
                return re.sub(r'(\sdefault-locale=")[^"]*(")', lambda x: x.group(1) + locale + x.group(2), start)
            return start[:-1] + f' default-locale="{locale}">'
        text = re.sub(r'<style\b[^>]*>', tag, text, count=1)
    Path(dest).write_text(text, encoding='utf-8')
    return Path(dest)


def pandoc_args(refs, lang, tmp):
    """pandoc-Argumente für Zitate; schreibt `quellen.yml` und `stil.csl` in den Temp-Ordner `tmp`."""
    tmp = Path(tmp)
    bib = tmp / 'quellen.yml'
    bib.write_text(yaml.safe_dump({'references': display_refs(refs)}, allow_unicode=True, sort_keys=False), encoding='utf-8')
    style = styled_copy(tmp / 'stil.csl', lang)
    return ['--lua-filter', str(FILTER), '--citeproc', '--bibliography', str(bib), '--csl', str(style)]


def refs_for_book(base, config):
    """Quellen der eingeschalteten Ebenen eines Buchs (Rangfolge Buch, Serie, Bibliothek); None, wenn die Quellenfunktion aus ist."""
    if not enabled(config):
        return None
    import sources
    return sources.resolve(base, config)['refs']


def merge_refs(groups):
    """Quellen mehrerer Bände zusammenführen (Sammelband): (Quellen, Fehler). Dieselbe Kennung mit anderem Inhalt ist ein Fehler."""
    merged, errors = {}, []
    for label, refs in groups:
        for ref in refs:
            rid = ref.get('id')
            if rid in merged and merged[rid][1] != ref:
                errors.append(f'Quelle {rid} hat in {merged[rid][0]} und {label} verschiedenen Inhalt '
                              '(gemeinsame Quelle auf die Serienebene legen)')
            merged.setdefault(rid, (label, ref))
    return [ref for _, ref in merged.values()], errors


def problems(base, config, texts=()):
    """(Fehler, Hinweise) für den Satz mit Zitaten: Stildatei, Sprache, Quellen auf mehreren Ebenen und – für `texts`, [(Fundstelle,
    Markdown)] des Auflage-Inhalts – Zitate ohne Quelle. Zitate im Manuskript prüft `sources.manuscript_problems`. Nur mit
    `sources.enabled`; sonst ([], [])."""
    if not enabled(config):
        return [], []
    import sources
    errors, hints = [], []
    if not STYLE.is_file():
        errors.append(f'Zitierstil fehlt: templates/csl/{STYLE.name}')
    if not ((config.get('project') or {}).get('language')):
        hints.append('project.language ist nicht gesetzt: Zitate erscheinen in der Sprache des Stils (Vorgabe Deutsch beim Buchbau)')
    try:
        res = sources.resolve(base, config)
    except sources.LevelError as error:
        return errors + [str(error)], hints
    errors += [f'Quelle {c["id"]} hat auf den Ebenen {c["winner"]} und {c["other"]} verschiedenen Inhalt'
               for c in res['conflicts'] if not c['same']]
    for where, md in texts:
        for key, line in sources.citations(md):
            if key.startswith('src-'):
                if key not in res['ids']:
                    errors.append(f'Zitat @{key} in {where}, Zeile {line} hat keine Quelle im Quellenverzeichnis')
            else:
                hints.append(f'@{key} in {where}, Zeile {line} ist keine Quelle (Kennungen beginnen mit src-); bleibt im Buch Text')
    return errors, hints


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if len(argv) != 1:
        print(__doc__)
        return 2
    base = Path(argv[0])
    config = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
    if not enabled(config):
        print('Quellenfunktion ist aus (sources.enabled fehlt); es ändert sich nichts am Buchbau.')
        return 0
    import sources
    errors, hints = problems(base, config)
    e, h = sources.manuscript_problems(base, config)
    errors, hints = errors + e, hints + h
    for h in hints:
        print(f'ⓘ {h}')
    for e in errors:
        print(f'✗ {e}')
    if not errors:
        print('✓ Zitate und Quellen für den Buchbau in Ordnung')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
