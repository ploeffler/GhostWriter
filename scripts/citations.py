#!/usr/bin/env python3
"""Zitate und Fußnoten im Buchsatz (#789, Q25): Quellen, Zitierstil und pandoc-Argumente für `--citeproc`.

Nur mit `sources.enabled: true` im Buchprofil. Ohne die Einstellung ändert sich die pandoc-Befehlszeile nicht.

Aufruf (Prüfung, ohne Bau):
  python scripts/citations.py <buch>        Quellen, Stil und Zitate im Manuskript prüfen (Exit 1 bei Fehlern)

Ablauf beim Bau (scripts/build_edition.py, scripts/build_omnibus.py):
  1. `refs_for_book(base, config)` liest die Quellen der eingeschalteten Ebenen (Buch, Serie, Bibliothek; scripts/sources.py).
  2. `pandoc_args(refs, lang, tmp, …, style)` schreibt im Temp-Ordner die Anzeige-Quellen und eine Kopie des Stils mit der Buchsprache
     (`sources.style`: `notes` = Chicago-Notes mit Fußnoten, `numeric` = IEEE mit [1], [2] und nummeriertem Verzeichnis, #1036)
     und gibt die Argumente zurück: `--lua-filter zitat-schutz.lua --citeproc --bibliography … --csl …`.
     Reihenfolge der Filter: Bausteine, Zitat-Schutz, citeproc (ein Baustein, der ein Zitat erzeugt, muss vor citeproc laufen).
  3. `text_without_notes(config, text)` entfernt bei `sources.notes: none` (Q202, #946) die Zitatmarken aus dem Fließtext; die
     zitierten Werke kommen dann über `nocite` ins Literaturverzeichnis.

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
# Numerischer Stil (Q203, #1036): Zitate als [1], [2] und ein nummeriertes Verzeichnis am Buchende. Die Stildatei „vancouver.csl“
# führt der CSL-Bestand seit 2026 nicht mehr; IEEE ist derselbe Zählstil mit eckigen Klammern (Entscheidung im PR zu Q203).
NUMERIC_STYLE = ROOT / 'templates' / 'csl' / 'ieee.csl'
FILTER = ROOT / 'templates' / 'book' / 'zitat-schutz.lua'
CHAPTER_FILTER = ROOT / 'templates' / 'book' / 'kapitel-verzeichnis.lua'
LOCALES = {'de': 'de-DE', 'en': 'en-US'}
# Anzeigeregel: bei diesen Arten stehen URL und Abrufdatum nicht in Fußnote und Verzeichnis (citeproc setzt sonst die Fundstelle
# „Abs. 2“ hinter die URL, gemessen mit dem Stil)
HIDE_URL_KINDS = ('norm', 'decision', 'decree')
HIDE_FIELDS = ('URL', 'accessed')
BIB_TITLES = {'de': 'Literaturverzeichnis', 'en': 'Bibliography'}   # Vorgabetitel des Nachspanns (Q26), je Buchsprache
REFS_RE = re.compile(r'(?m)^:::\s*\{[^}]*#refs\b')
CHAPTER_REFS_RE = re.compile(r'(?m)^(:::\s*\{)([^}\n]*#refs[^}\n]*)(\})')
NOTE_MARK_RE = re.compile(r'\[[^\[\]]*@src-[^\[\]]*\]')   # Zitatmarke im Fließtext, z. B. [@src-norm-stvo-1960, § 20]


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


def styled_copy(dest, lang, style=None):
    """Schreibt eine Kopie des Stils nach `dest`, mit `default-locale` der Buchsprache (ohne bekannte Sprache unverändert).
    `style`: Pfad der Stildatei (Vorgabe: Chicago-Notes, `STYLE`)."""
    text = Path(style or STYLE).read_text(encoding='utf-8')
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


def bibliography_settings(config):
    """Einstellungen des Literaturverzeichnisses (Q26): {enabled, scope, title, group}. Vorgabe: an, nur zitierte Werke
    (`cited`), ein Verzeichnis am Buchende (`book`); `scope: all` führt alle Quellen auf; `title` überschreibt den Vorgabetitel.
    `group: chapter` setzt je Kapitel ein Verzeichnis der dort zitierten Werke (#1113); `scope` gilt dann nicht."""
    s = (((config or {}).get('sources') or {}).get('bibliography')) or {}
    return {'enabled': s.get('enabled', True) is not False, 'scope': 'all' if s.get('scope') == 'all' else 'cited',
            'title': (s.get('title') or '').strip(), 'group': 'chapter' if s.get('group') == 'chapter' else 'book'}


def bibliography_group(config):
    """`book` (Vorgabe) oder `chapter` (#1113)."""
    return bibliography_settings(config)['group']


def bibliography_title(config, lang):
    return bibliography_settings(config)['title'] or BIB_TITLES.get((lang or 'de')[:2].lower(), BIB_TITLES['de'])


def notes_setting(config):
    """Verweise im Fließtext (#946, Q202): `none` entfernt die Zitatmarken, `footnotes` (Vorgabe) setzt wie bisher Fußnoten."""
    return 'none' if (((config or {}).get('sources') or {}).get('notes') == 'none') else 'footnotes'


def style_setting(config):
    """Zitierstil (#1036, Q203): `numeric` zählt die Zitate als [1], [2] mit nummeriertem Verzeichnis; `notes` (Vorgabe) setzt
    Fußnoten und ein Verzeichnis wie bisher."""
    return 'numeric' if (((config or {}).get('sources') or {}).get('style') == 'numeric') else 'notes'


def style_file(style):
    """Stildatei zu einem Stilnamen (`notes` oder `numeric`)."""
    return NUMERIC_STYLE if style == 'numeric' else STYLE


def style_path(config):
    """Stildatei zum Buchprofil (`sources.style`)."""
    return style_file(style_setting(config))


def cited_keys(text):
    """Kennungen der zitierten Quellen im Text, in Reihenfolge des ersten Vorkommens (ohne Code und Kommentare)."""
    import sources
    return list(dict.fromkeys(key for key, _ in sources.citations(text or '') if key.startswith('src-')))


def text_without_notes(config, text):
    """Entfernt bei `sources.notes: none` die Zitatmarken aus dem Fließtext (Q202); sonst unverändert. Im Stil `numeric` bleiben die
    Marken stehen, weil sie zu `[1]`, `[2]` werden (#1036). Code und Kommentare bleiben unangetastet, damit ein Beispiel im Buchtext
    nicht verändert wird."""
    if notes_setting(config) != 'none' or style_setting(config) == 'numeric' or not text:
        return text   # im numerischen Stil bleiben die Marken stehen: sie werden zu [1], [2]
    import sources
    hidden = []

    def hide(m):
        hidden.append(m.group(0))
        return f'\x00{len(hidden) - 1}\x00'

    work = sources.CODE_RE.sub(hide, text)
    work = re.sub(r'(?m)^[ \t]*' + NOTE_MARK_RE.pattern + r'[ \t]*\n', '', work)   # Zeile nur mit Marke entfällt ganz
    work = re.sub(r'(?<=\S)[ \t]*' + NOTE_MARK_RE.pattern, '', work)   # Marke nach Text: davor stehende Leerzeichen mitnehmen
    work = re.sub(NOTE_MARK_RE.pattern + r'[ \t]*', '', work)          # Marke am Zeilenanfang bzw. nach Leerraum
    work = re.sub(r'[ \t]+([.,;:!?])', r'\1', work)
    return re.sub(r'\x00(\d+)\x00', lambda m: hidden[int(m.group(1))], work)


def bibliography_markdown(config, text, lang):
    """Nachspann „Literaturverzeichnis“ (Q26, D6-4 a): erzeugt, ohne eigene Datei und ohne Freigabe; steht nach dem Glossar und vor der
    Danksagung (`assemble.book_body`). Leer, wenn die Quellenfunktion oder das Verzeichnis aus ist, der Text kein Zitat `@src-…` enthält
    (außer bei `scope: all`) oder der Text den Platz selbst mit `::: {#refs}` festlegt."""
    import sources
    s = bibliography_settings(config)
    if not enabled(config) or not s['enabled'] or REFS_RE.search(text or ''):
        return ''
    if s['scope'] != 'all' and not any(k.startswith('src-') for k, _ in sources.citations(text or '')):
        return ''
    return f'# {bibliography_title(config, lang)} {{.unnumbered .bibliography epub:type=bibliography}}\n\n::: {{#refs}}\n:::\n'


def chapter_bibliography(config, text, lang):
    """Hängt bei `sources.bibliography.group: chapter` je Kapitel ein Verzeichnis der dort zitierten Werke an (#1113).
    Ein vorhandenes `::: {#refs}` wird nur markiert, damit der Filter nach citeproc die Einträge des Kapitels behält.
    Ohne Zitat, ohne Quellenfunktion oder bei `enabled: false` bleibt der Text unverändert."""
    if bibliography_group(config) != 'chapter' or not enabled(config) or not bibliography_settings(config)['enabled']:
        return text
    keys = cited_keys(text)
    if not keys:
        return text
    cites = ','.join(keys)

    def mark(m):
        attrs = m.group(2)
        if '.chapter-refs' not in attrs:
            attrs += ' .chapter-refs'
        if 'data-cites=' not in attrs:
            attrs += f' data-cites="{cites}"'
        return f'{m.group(1)}{attrs}{m.group(3)}'

    if CHAPTER_REFS_RE.search(text or ''):
        return CHAPTER_REFS_RE.sub(mark, text)
    title = bibliography_title(config, lang)
    return (text.rstrip() + f'\n\n## {title} {{.unnumbered .unlisted .bibliography epub:type=bibliography}}\n\n'
            f'::: {{#refs .chapter-refs data-cites="{cites}"}}\n:::\n')


def chapter_bibliography_sentinel(config):
    """Leerer Verzeichnisplatz am Buchende, damit citeproc bei `group: chapter` kein zweites Gesamtverzeichnis anlegt.
    Der Filter entfernt ihn; Zitate außerhalb der Kapitel bleiben so ohne eigenen Nachspann."""
    if bibliography_group(config) != 'chapter' or not enabled(config) or not bibliography_settings(config)['enabled']:
        return ''
    return '\n\n::: {#refs .chapter-refs data-cites=""}\n:::\n'


def pandoc_args(refs, lang, tmp, bibliography=None, text=None, notes='footnotes', style='notes'):
    """pandoc-Argumente für Zitate; schreibt `quellen.yml` und `stil.csl` in den Temp-Ordner `tmp`. `bibliography`: Ergebnis von
    `bibliography_settings` (None = Vorgabe: nur zitierte Werke, Platz am Textende, wenn kein `::: {#refs}` steht). `notes: none`
    (#946, Q202): die Marken sind aus `text` entfernt, die zitierten Werke kommen über `nocite` ins Verzeichnis. `style`: `notes`
    (Vorgabe) oder `numeric` (#1036) und damit die Stildatei für `--csl`."""
    tmp = Path(tmp)
    bib = tmp / 'quellen.yml'
    bib.write_text(yaml.safe_dump({'references': display_refs(refs)}, allow_unicode=True, sort_keys=False), encoding='utf-8')
    csl = styled_copy(tmp / 'stil.csl', lang, style_file(style))
    args = ['--lua-filter', str(FILTER), '--citeproc', '--bibliography', str(bib), '--csl', str(csl)]
    grouped = bool(bibliography and bibliography.get('group') == 'chapter')
    if grouped:
        args += ['--lua-filter', str(CHAPTER_FILTER)]   # nach citeproc: je Kapitel nur die dort zitierten Einträge
    meta = {}
    if bibliography and not bibliography.get('enabled', True):
        meta['suppress-bibliography'] = True   # abgeschaltet: Fußnoten bleiben, kein Verzeichnis
    elif grouped:
        pass   # die Verzeichnisplätze und der Filter regeln die Auswahl; kein globales nocite
    elif bibliography and bibliography.get('scope') == 'all':
        meta['nocite'] = '@*'
    elif notes == 'none' and text is not None:   # ohne Marken im Text: die zitierten Werke ausdrücklich ins Verzeichnis
        known = {ref.get('id') for ref in refs}
        keys = [f'@{key}' for key in cited_keys(text) if key in known]
        if keys:
            meta['nocite'] = keys
    if meta:
        mfile = tmp / 'zitate-meta.yml'
        mfile.write_text(yaml.safe_dump(meta, allow_unicode=True), encoding='utf-8')
        args += ['--metadata-file', str(mfile)]
    return args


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
    style = style_path(config)
    if not style.is_file():
        errors.append(f'Zitierstil fehlt: templates/csl/{style.name}')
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
