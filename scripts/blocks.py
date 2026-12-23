#!/usr/bin/env python3
"""Bausteine im Text und Satz-Hooks der Plugins (Art 6b, #791, Q27).

Ein Plugin mit der Art `blocks` liefert Bausteine (wie Shortcodes) und Hooks an festen Stellen des Buchbaus
(`plugin.yml` → `blocks`, `hooks`; Schema schemas/plugin.schema.json, Anleitung docs/PLUGINS.md). Dazu liefert es
Teile des Nachspanns (#1825): `structure.back_matter` trägt einen Eintrag mit `kind: plugin`, `plugin` und `part`;
dargestellt wird er über den Hook `back_matter` des Plugins. Mehrere Teile je Plugin sind erlaubt.

Schreibweise im Manuskript (pandoc-Attribute, wie die übrigen Verweise):

  ::: {.baustein name="guide/steckbrief" ort="pl-triest"}     Block: eigener Platz, Inhalt bis zur schließenden ::: erlaubt
  :::

  Liegeplatz an der [Mole]{.baustein name="guide/koordinate" ort="pl-molo"}.      im Fließtext; der Inhalt in [ ] ist erlaubt

`name` = `<plugin>/<baustein>`; die übrigen Attribute prüft der Kern gegen das JSON-Schema `attributes` des Bausteins.

Darstellung beim Buchbau (`expand`, aufgerufen von scripts/build_edition.py vor pandoc, also vor `--citeproc`):
  PDF → `render.latex`, EPUB → `render.html`, DOCX → `render.docx`, jeweils mit Rückfall auf `render.text`.
  `latex` und `html` liefern die Darstellung in dieser Sprache (kommt als Rohblock in den Satz), `docx` und `text` liefern
  Markdown. Das Skript bekommt JSON auf stdin (`name`, `kind`, `attributes`, `content`, `output`, `language`) und schreibt
  die Darstellung nach stdout. Es läuft im Plugin-Ordner, mit knapper Umgebung (ohne Schlüssel), mit Zeitgrenze, nur aus
  eingespielten und eingeschalteten Plugins; es darf nichts im Buch ändern und kein Netz brauchen (Darstellung nur aus den Daten
  des Buchs).

Ohne Plugin (aus, nicht eingespielt, Baustein fehlt): lesbarer Platzhalter im Buch, Hinweis mit Fundstelle in `validate_project.py`;
eine Auflage sperrt nur, wenn der Baustein `required_for_edition: true` hat. Ungültige Attribute sind ein Fehler.

Hooks (feste Stellen, Priorität: kleiner = früher, bei Gleichstand nach Pluginname):
  front_matter        Markdown, das vor den Inhalt kommt (nur hinzufügen)
  back_matter         Markdown, das hinter den Inhalt kommt (nur hinzufügen)
  before_typesetting  bekommt das ganze Markdown (JSON-Feld `markdown`) und gibt es zurück; verliert das Ergebnis eine
                      Pflichtangabe (KI-Angabe, Verfasser/Ort/Datum), wird es abgewiesen und der Text bleibt unverändert.
Ein Hook kann Kernregeln nie aufheben: Freigaben, Prüfungen und Pflichtangaben bleiben beim Kern.

Aufruf:  python scripts/blocks.py <buch>      Bausteine im Manuskript prüfen (Exit 1 bei Fehlern)
"""
import json
import re
import sys
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import plugins  # noqa: E402

HOOKS = ('before_typesetting', 'front_matter', 'back_matter', 'coordinates')
OUTPUTS = {'pdf': 'latex', 'pdf_print': 'latex', '_pdf': 'latex', '_print': 'latex', 'epub': 'html', 'docx': 'docx'}
NAME_RE = re.compile(r'^([a-z][a-z0-9-]*)/([a-z][a-z0-9-]*)$')
CODE_RE = re.compile(r'(?s)```.*?```|~~~.*?~~~|`[^`\n]*`|<!--.*?-->')
OPEN_RE = re.compile(r'^(:{3,})\s*\{([^}]*)\}\s*$')
FENCE_OPEN_RE = re.compile(r'^:{3,}\s*\S')
FENCE_CLOSE_RE = re.compile(r'^:{3,}\s*$')
INLINE_RE = re.compile(r'\[([^\]\n]*)\]\{([^}\n]*)\}')
ATTR_RE = re.compile(r'([A-Za-z_][\w-]*)=(?:"([^"]*)"|\'([^\']*)\'|(\S+))')
TIMEOUT = plugins.SCRIPT_TIMEOUT
# Pflichtangaben, die ein Hook nicht entfernen darf (before_typesetting): KI-Angabe im Text, Verfasser/Ort/Datum
PROTECTED = (re.compile(r'(?ms)^:::\s*ki-angabe\s*$.*?^:::\s*$'), re.compile(r'(?ms)^:::\s*signatur\s*$.*?^:::\s*$'),
             re.compile(r'(?m)^# .*\{[^}]*\.ki-angabe-seite[^}]*\}.*$'))


class Use:
    def __init__(self, kind, name, attrs, content, start, end, line):
        self.kind, self.name, self.attrs, self.content = kind, name, attrs, content
        self.start, self.end, self.line = start, end, line


# ---------- Bausteine im Text finden ----------

def _attrs(text):
    out = {}
    for m in ATTR_RE.finditer(text):
        out[m.group(1)] = next(g for g in m.groups()[1:] if g is not None)
    return out


def _is_baustein(attr_text):
    return bool(re.search(r'(?:^|\s)\.baustein(?:\s|$)', attr_text))


def _masked(text):
    return CODE_RE.sub(lambda m: re.sub(r'[^\n]', ' ', m.group(0)), text)


def find_uses(text):
    """[Use] der Bausteine im Markdown, in Textreihenfolge; Code und Kommentare zählen nicht."""
    masked = _masked(text)
    uses, covered = [], []
    lines = masked.split('\n')
    offsets, pos = [], 0
    for ln in lines:
        offsets.append(pos)
        pos += len(ln) + 1
    i = 0
    while i < len(lines):
        m = OPEN_RE.match(lines[i])
        if m and _is_baustein(m.group(2)):
            depth, j = 1, i + 1
            while j < len(lines) and depth:
                if FENCE_CLOSE_RE.match(lines[j]):
                    depth -= 1
                elif FENCE_OPEN_RE.match(lines[j]):
                    depth += 1
                j += 1
            end_line = j - 1 if depth == 0 else len(lines) - 1
            inner_end = end_line if depth == 0 else len(lines)
            content = '\n'.join(text.split('\n')[i + 1:inner_end]).strip('\n')
            end = offsets[end_line] + len(lines[end_line]) if end_line < len(lines) else len(text)
            attrs = _attrs(m.group(2))
            uses.append(Use('block', attrs.pop('name', ''), attrs, content, offsets[i], min(end, len(text)), i + 1))
            covered.append((offsets[i], min(end, len(text))))
            i = j
            continue
        i += 1
    for m in INLINE_RE.finditer(masked):
        if not _is_baustein(m.group(2)) or any(a <= m.start() < b for a, b in covered):
            continue
        attrs = _attrs(m.group(2))
        uses.append(Use('inline', attrs.pop('name', ''), attrs, text[m.start() + 1:m.start() + 1 + len(m.group(1))],
                        m.start(), m.end(), text.count('\n', 0, m.start()) + 1))
    return sorted(uses, key=lambda u: u.start)


# ---------- Definitionen ----------

def definitions(book):
    """{'<plugin>/<baustein>': {plugin, name, block, active, folder}}: Bausteine der eingespielten Plugins. `active`: Plugin
    eingeschaltet und gültig (Registry); die Definition eines ausgeschalteten Plugins bleibt lesbar, damit `required_for_edition`
    auch dann gilt."""
    book = Path(book)
    active = {e['name'] for e in plugins.registry(book) if 'blocks' in e['kinds']}
    out = {}
    root = book / plugins.INSTALL_DIR
    for folder in sorted(root.iterdir()) if root.is_dir() else []:
        if not (folder / 'plugin.yml').is_file() or not plugins.NAME_RE.fullmatch(folder.name):
            continue
        try:
            data = plugins.load(folder) or {}
        except yaml.YAMLError:
            continue
        for bname, block in (data.get('blocks') or {}).items() if isinstance(data.get('blocks'), dict) else []:
            if isinstance(block, dict):
                out[f'{folder.name}/{bname}'] = {'plugin': folder.name, 'name': bname, 'block': block,
                                                 'active': folder.name in active, 'folder': folder}
    return out


def _title(defn, language):
    title = (defn['block'].get('title') or {}) if defn else {}
    return title.get(language) or title.get('de') or (defn['name'] if defn else '')


def _attr_errors(defn, attrs):
    schema = defn['block'].get('attributes')
    if not isinstance(schema, dict):
        return []
    return [('.'.join(str(p) for p in e.absolute_path) + ': ' if e.absolute_path else '') + e.message
            for e in sorted(Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(attrs), key=lambda e: list(e.absolute_path))]


def _judge(defs, use):
    """(defn, Fehlertext, Hinweistext, Pflicht): was mit einem Baustein im Text los ist."""
    if not NAME_RE.match(use.name or ''):
        return None, f'Baustein ohne gültigen Namen (erwartet name="<plugin>/<baustein>"): „{use.name}“', None, False
    defn = defs.get(use.name)
    if defn is None:
        return None, None, f'Baustein „{use.name}“ ist unbekannt (Plugin nicht eingespielt oder Baustein fehlt)', False
    required = defn['block'].get('required_for_edition') is True
    if not defn['active']:
        return defn, None, f'Baustein „{use.name}“: Plugin „{defn["plugin"]}“ ist ausgeschaltet', required
    if defn['block'].get('kind') != use.kind:
        want = 'als Block (::: {.baustein …})' if defn['block'].get('kind') == 'block' else 'im Fließtext ([…]{.baustein …})'
        return defn, f'Baustein „{use.name}“ gehört {want}', None, required
    bad = _attr_errors(defn, use.attrs)
    if bad:
        return defn, f'Baustein „{use.name}“: ungültige Attribute ({"; ".join(bad)})', None, required
    return defn, None, None, required


# ---------- Prüfung ----------

def problems(base, config=None, texts=None, edition=False):
    """(Fehler, Hinweise) zu den Bausteinen im Manuskript und den Plugin-Teilen im Nachspann. `texts`: [(Fundstelle, Markdown)];
    ohne Angabe das Manuskript (scripts/sources.py → manuscript_files). Fehler: ungültiger Name oder Attribute, falsche Form; mit
    `edition=True` außerdem ein fehlender Baustein mit `required_for_edition`. Hinweise: unbekannter Baustein, Plugin aus, unbekannter Hook."""
    base = Path(base)
    if config is None and (base / 'ghostwriter.yml').is_file():
        config = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
    errors, hints = part_problems(base, config or {})
    if texts is None:
        import sources
        texts = []
        for name, path in sources.manuscript_files(base, config):
            if path.is_file():
                texts.append((name, path.read_text(encoding='utf-8')))
    if not any('.baustein' in t for _, t in texts):
        return errors, hints + _hook_hints(base)
    defs = definitions(base)
    for where, md in texts:
        if '.baustein' not in md:
            continue
        for use in find_uses(md):
            defn, err, hint, required = _judge(defs, use)
            if err:
                errors.append(f'{where}, Zeile {use.line}: {err}')
            elif hint:
                (errors if edition and required else hints).append(f'{where}, Zeile {use.line}: {hint}'
                                                                   + (' (Pflicht für die Auflage)' if required else ''))
    return errors, hints + _hook_hints(base)


# ---------- Plugin-Teile im Nachspann (#1825) ----------

def plugin_parts(config):
    """Teile im Nachspann, die ein Plugin liefert: structure.back_matter mit kind: plugin, in Buchreihenfolge."""
    items = ((config or {}).get('structure') or {}).get('back_matter') or []
    return [i for i in items if isinstance(i, dict) and i.get('kind') == 'plugin']


def part_script(base, name):
    """((Ordner, Skript), None) des back_matter-Hooks eines eingeschalteten Plugins oder (None, Grund). Ein Plugin-Teil wird
    über diesen Hook dargestellt (docs/PLUGINS.md, „Satz-Hooks“); das Plugin bekommt `part` und entscheidet, was es zeigt."""
    for entry in plugins.registry(base):
        if entry['name'] != (name or ''):
            continue
        if 'blocks' not in entry['kinds']:
            return None, f'Plugin „{name}“ hat die Art blocks nicht'
        hook = (entry['data'].get('hooks') or {}).get('back_matter') if isinstance(entry['data'].get('hooks'), dict) else None
        if not (isinstance(hook, dict) and isinstance(hook.get('script'), str)):
            return None, f'Plugin „{name}“ meldet keinen Hook back_matter an'
        return (entry['folder'], hook['script']), None
    return None, f'Plugin „{name}“ ist nicht eingeschaltet oder nicht eingespielt'


def declared_plugins(config):
    """Namen der Plugins, die Teile im Nachspann liefern (structure.back_matter)."""
    return {str(i.get('plugin')) for i in plugin_parts(config) if i.get('plugin')}


def part_markdown(base, item, language='de'):
    """(Markdown, Fehler) eines Plugin-Teils im Nachspann (#1825): der Hook `back_matter` des Plugins bekommt `part`
    und entscheidet, was er zeigt. Immer Markdown (`output: text`), damit der Teil an seiner Stelle im Buch steht,
    unabhängig vom Ausgabeformat; die Formatierung übernimmt der Satz."""
    found, why = part_script(base, item.get('plugin'))
    if why:
        return '', why
    folder, script = found
    payload = {'hook': 'back_matter', 'output': 'text', 'language': language,
               'part': item.get('part'), 'part_entry': dict(item)}
    out, error = run_script(folder, script, payload, base, item.get('plugin'))
    return out.strip('\n'), error


def part_problems(base, config):
    """(Fehler, Hinweise) zu Plugin-Teilen im Nachspann (#1825): eindeutige ID, eingeschaltetes Plugin, angemeldeter Hook
    back_matter. Mehrere Teile desselben Plugins sind erlaubt (z. B. mehrere Verzeichnisse)."""
    errors, seen = [], set()
    for item in plugin_parts(config):
        mid = item.get('id') or '(ohne ID)'
        if mid in seen:
            errors.append(f'Plugin-Teil {mid} steht mehrfach im Nachspann')
        seen.add(mid)
        _, why = part_script(base, item.get('plugin'))
        if why:
            errors.append(f'Plugin-Teil {mid}: {why}')
    return errors, []


def _hook_hints(base):
    out = []
    for entry in plugins.registry(base):
        for hook in (entry['data'].get('hooks') or {}) if isinstance(entry['data'].get('hooks'), dict) else []:
            if hook not in HOOKS:
                out.append(f'Plugin {entry["name"]}: Hook „{hook}“ ist dem Kern unbekannt (möglich: {", ".join(HOOKS)}); er wird nicht aufgerufen')
    return out


# ---------- Skripte ausführen ----------

def run_script(entry_folder, rel, payload, book=None, plugin=None):
    """Führt ein Plugin-Skript aus (siehe plugins.run_script; ohne Schlüssel). Gibt (Text, Fehler) zurück."""
    return plugins.run_script(entry_folder, rel, payload, book, plugin, timeout=TIMEOUT)


def _fence(text, kind):
    ticks = '`' * max(3, max([len(m) for m in re.findall(r'`+', text)] or [0]) + 1)
    return f'{ticks}{{={kind}}}\n{text.strip(chr(10))}\n{ticks}'


def _inline_raw(text, kind):
    text = ' '.join(text.split())
    ticks = '`' * (max([len(m) for m in re.findall(r'`+', text)] or [0]) + 1)
    pad = ' ' if text.startswith('`') or text.endswith('`') else ''
    return f'{ticks}{pad}{text}{pad}{ticks}{{={kind}}}'


def _placeholder(use, defn, language):
    label = _title(defn, language) or use.name or 'Baustein'
    note = f'[Baustein „{label}“ nicht verfügbar]{{.gwstatus}}'
    if use.kind == 'inline':
        return use.content or note
    return note + (f'\n\n{use.content}' if use.content.strip() else '')


def _render(defn, use, output, ctx, findings):
    block, folder = defn['block'], defn['folder']
    render = block.get('render') or {}
    payload = {'name': use.name, 'kind': use.kind, 'attributes': use.attrs, 'content': use.content, 'output': output,
               'language': ctx.get('lang') or 'de'}
    tried = []
    for fmt in dict.fromkeys([output, 'text']):
        rel = render.get(fmt)
        if not rel:
            continue
        text, error = run_script(folder, rel, payload, ctx.get('base'), defn['plugin'])
        if error is None:
            if fmt in ('latex', 'html'):
                return _fence(text, fmt) if use.kind == 'block' else _inline_raw(text, fmt)
            return text.strip('\n') if use.kind == 'block' else ' '.join(text.split())
        tried.append(error)
    findings.append(f'Baustein „{use.name}“ (Zeile {use.line}): keine Darstellung ({"; ".join(tried) or "kein Skript"}); Platzhalter gesetzt')
    return None


# ---------- Beim Buchbau ----------

def context(base, config, lang):
    return {'base': Path(base), 'config': config, 'lang': lang}


def expand(text, fmt, ctx):
    """Bausteine in `text` für das Format `fmt` (pdf, pdf_print, epub, docx …) darstellen und Hooks anwenden: (Markdown, Meldungen).
    Ohne Bausteine im Text und ohne Hooks bleibt der Text unverändert."""
    findings = []
    if not ctx:
        return text, findings
    output = OUTPUTS.get(fmt, 'text')
    base = ctx['base']
    if '](ort:' in text:   # Ortsverweise (Q33): nie im Buchtext; mit Einstellung durch bestätigte Koordinaten ersetzt
        import place_refs
        text = place_refs.expand(text, ctx, findings)
    if '.baustein' in text:
        defs = definitions(base)
        out, pos = [], 0
        for use in find_uses(text):
            defn, err, hint, _ = _judge(defs, use)
            out.append(text[pos:use.start])
            pos = use.end
            rendered = None
            if err or hint:
                findings.append(f'Baustein „{use.name}“ (Zeile {use.line}): {err or hint}; Platzhalter gesetzt')
            else:
                rendered = _render(defn, use, output, ctx, findings)
            out.append(rendered if rendered is not None else _placeholder(use, defn, ctx.get('lang') or 'de'))
        out.append(text[pos:])
        text = ''.join(out)
    return apply_hooks(text, fmt, ctx, findings)


def _hooks(base, point):
    """[(Priorität, Plugin, Ordner, Skript)] der eingeschalteten Plugins für die Stelle, nach Priorität."""
    found = []
    for entry in plugins.registry(base):
        if 'blocks' not in entry['kinds']:
            continue
        hook = (entry['data'].get('hooks') or {}).get(point) if isinstance(entry['data'].get('hooks'), dict) else None
        if isinstance(hook, dict) and isinstance(hook.get('script'), str):
            found.append((int(hook.get('priority', 500)), entry['name'], entry['folder'], hook['script']))
    return sorted(found, key=lambda h: (h[0], h[1]))


def apply_hooks(text, fmt, ctx, findings):
    base, language = ctx['base'], ctx.get('lang') or 'de'
    output = OUTPUTS.get(fmt, 'text')
    declared = declared_plugins(ctx.get('config'))   # ihre Teile stehen schon an ihrer Stelle im Nachspann (#1825)
    for point in ('front_matter', 'back_matter'):
        added = []
        for _, name, folder, script in _hooks(base, point):
            if point == 'back_matter' and name in declared:
                continue
            out, error = run_script(folder, script, {'hook': point, 'output': output, 'language': language}, base, name)
            if error:
                findings.append(f'Plugin {name}: Hook {point}: {error}; übersprungen')
            elif out.strip():
                added.append(out.strip('\n'))
        if added:
            block = '\n\n'.join(added)
            text = f'{block}\n\n{text}' if point == 'front_matter' else f'{text.rstrip(chr(10))}\n\n{block}\n'
    for _, name, folder, script in _hooks(base, 'before_typesetting'):
        out, error = run_script(folder, script, {'hook': 'before_typesetting', 'output': output, 'language': language, 'markdown': text}, base, name)
        if error:
            findings.append(f'Plugin {name}: Hook before_typesetting: {error}; übersprungen')
            continue
        lost = [m.group(0).splitlines()[0] for rx in PROTECTED for m in rx.finditer(text) if m.group(0) not in out]
        if lost:
            findings.append(f'Plugin {name}: Hook before_typesetting wollte eine Pflichtangabe entfernen ({lost[0][:40]}…); abgewiesen, Text unverändert')
            continue
        text = out
    return text, findings


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if len(argv) != 1:
        print(__doc__)
        return 2
    errors, hints = problems(argv[0])
    for h in hints:
        print(f'ⓘ {h}')
    for e in errors:
        print(f'✗ {e}')
    if not errors:
        print('✓ Bausteine im Manuskript in Ordnung')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
