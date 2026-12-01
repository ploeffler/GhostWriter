#!/usr/bin/env python3
"""Verknüpfte Bücher und Serien als Wissen (#709, Paket K5 / Q46).

Grundregel (Peter, 26.11.2026): Recherchewissen aus anderen Büchern der Bibliothek darf ausdrücklich verknüpft werden, immer mit Herkunft;
Text aus anderen Büchern nur als gekennzeichnetes Zitat mit Quelle (`START.md`, Abschnitt 3, #307).

Aufruf:
  python scripts/books_knowledge.py <buch> link --book buch/<name> --section sec-… [--title T] [--short name]
                                                 Abschnitt eines anderen Buchs als Wissensquelle verknüpfen (Eintrag im Quellenverzeichnis)
  python scripts/books_knowledge.py <buch> list [--json]                  verknüpfte Abschnitte mit Herkunft und Stand
  python scripts/books_knowledge.py <buch> show <src-…>                   Text des verknüpften Abschnitts (nur Wissen, nicht übernehmen)
  python scripts/books_knowledge.py <buch> check                          Hinweise „mögliche Textübernahme“ (Exit 0, nie eine Sperre)

Eine Verknüpfung ist ein Eintrag im Quellenverzeichnis des Buchs mit `gw.origin: {book: buch/x, ref: <Abschnitt>}` (`gw.kind: file`). Gelesen wird
nur lesend aus dem Branch des anderen Buchs (`git show`, lokal, kein Netz) und nur **abgeschlossene** Abschnitte (`status: approved`); ein nicht
abgeschlossener oder fehlender Abschnitt liefert kein Wissen und wird gemeldet.

Prüfung (Hinweis, keine Sperre; Entscheidung D7-4): Stehen im Manuskript des Buchs mindestens `THRESHOLD` (12) aufeinanderfolgende gleichlautende
Wörter wie in einem verknüpften Abschnitt, meldet `validate_project` „mögliche Textübernahme“ mit Fundstelle. Steht im selben Absatz ein Zitat
`@src-…` der verknüpften Quelle, gilt die Stelle als gekennzeichnetes Zitat und wird nicht gemeldet.
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import yaml

import series
import sources

THRESHOLD = 12          # gleichlautende Wörter in Folge ab denen „mögliche Textübernahme“ gemeldet wird
BRANCH_RE = re.compile(r'^buch/[A-Za-z0-9][A-Za-z0-9._-]*$')
SECTION_RE = re.compile(r'^sec-[A-Za-z0-9._-]+$')
NOTE = 'nur als Wissen; wörtliche Übernahme nur als gekennzeichnetes Zitat mit Quelle'


def _git(base, *args):
    r = subprocess.run(['git', *args], cwd=base, capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else None


def read_branch_file(base, branch, rel):
    """Datei eines anderen Buchs (Branch `buch/…`) lesend über Git oder None (Branch oder Datei fehlt, Verweis, Pfad außerhalb)."""
    rel = str(rel or '')
    if not BRANCH_RE.match(branch or '') or not rel or rel.startswith('/') or '..' in Path(rel).parts:
        return None
    for ref in (f'origin/{branch}', branch):
        entry = (_git(base, 'ls-tree', '-z', ref, '--', rel) or '').split('\0')[0]
        if not entry:
            continue
        if entry.split()[0] in ('120000', '160000', '040000'):   # Verweis, Submodul, Ordner: nie lesen
            return None
        text = _git(base, 'show', f'{ref}:{rel}')
        if text is not None:
            return text
    return None


def head_of(text):
    m = re.match(r'\A---\n(.*?)\n---\n', text or '', re.S)
    try:
        return (yaml.safe_load(m.group(1)) or {}) if m else {}
    except yaml.YAMLError:
        return {}


def book_sections(base, branch, approved_only=True):
    """Abschnitte eines anderen Buchs: [{id, title, path, status, text}]; mit `approved_only` nur abgeschlossene mit Text. None, wenn das Buch
    nicht lesbar ist (Branch fehlt, keine ghostwriter.yml)."""
    cfg_text = read_branch_file(base, branch, 'ghostwriter.yml')
    if cfg_text is None:
        return None
    try:
        cfg = yaml.safe_load(cfg_text) or {}
    except yaml.YAMLError:
        return None
    structure = cfg.get('structure') or {}
    metas = [s for ch in structure.get('chapters') or [] for s in ch.get('sections') or []]
    out = []
    for sec in metas:
        raw = read_branch_file(base, branch, sec.get('path'))
        if raw is None:
            continue
        status = str(head_of(raw).get('status') or '')
        text = series.manuscript_of(raw)
        if approved_only and (status != 'approved' or not text):
            continue
        out.append({'id': sec.get('id') or sec.get('path'), 'title': sec.get('title') or '', 'path': sec.get('path'), 'status': status, 'text': text})
    return out


def links(base, config=None):
    """Verknüpfungen: [(Quelle, {'book', 'ref'})] aller sichtbaren Ebenen mit `gw.origin`."""
    res = sources.resolve(base, config)
    out = []
    for ref in res['refs']:
        origin = (ref.get('gw') or {}).get('origin')
        if isinstance(origin, dict) and origin.get('book'):
            out.append((ref, origin))
    return out


def knowledge(base, config=None):
    """Wissen aus verknüpften Büchern: [{src, book, ref, title, status, text, problem}]. `text` nur bei abgeschlossenem Abschnitt, sonst `problem`."""
    out, cache = [], {}
    for ref, origin in links(base, config):
        book, sec_id = origin['book'], origin.get('ref') or ''
        if book not in cache:
            cache[book] = book_sections(base, book, approved_only=False)
        sections = cache[book]
        row = {'src': ref['id'], 'book': book, 'ref': sec_id, 'title': ref.get('title') or '', 'status': '', 'text': '', 'problem': ''}
        if sections is None:
            row['problem'] = f'Buch {book} ist nicht lesbar (Branch nicht vorhanden oder nicht geholt)'
        else:
            sec = next((s for s in sections if s['id'] == sec_id), None) if sec_id else None
            if sec is None:
                row['problem'] = f'Abschnitt {sec_id or "(ohne Angabe)"} gibt es in {book} nicht'
            else:
                row['status'] = sec['status']
                if sec['status'] != 'approved' or not sec['text']:
                    row['problem'] = f'Abschnitt {sec_id} in {book} ist nicht abgeschlossen (Status {sec["status"] or "leer"}); sein Text zählt nicht als Wissen'
                else:
                    row['text'] = sec['text']
        out.append(row)
    return out


def _words(text):
    return re.findall(r'\w+', str(text or '').casefold())


def find_overlaps(own_text, other_text, threshold=THRESHOLD):
    """[(Zeile im eigenen Text, erste gemeinsame Wortfolge)] – je zusammenhängender Übereinstimmung von mindestens `threshold` Wörtern ein Eintrag.
    Zeilen zählen ab 1 im eigenen Text."""
    other = _words(other_text)
    if len(other) < threshold:
        return []
    grams = {tuple(other[i:i + threshold]) for i in range(len(other) - threshold + 1)}
    out = []
    tokens = []   # (Wort, Zeilennummer)
    for n, line in enumerate(str(own_text or '').split('\n'), start=1):
        tokens += [(w, n) for w in _words(line)]
    words = [w for w, _ in tokens]
    i = 0
    while i <= len(words) - threshold:
        if tuple(words[i:i + threshold]) in grams:
            j = i + threshold
            while j < len(words) and tuple(words[j - threshold + 1:j + 1]) in grams:
                j += 1
            out.append((tokens[i][1], ' '.join(words[i:i + threshold])))
            i = j
        else:
            i += 1
    return out


def _paragraph_at(text, line):
    """Absatz (durch Leerzeilen getrennt), der die Zeile `line` enthält."""
    lines = str(text or '').split('\n')
    a = line - 1
    while a > 0 and lines[a - 1].strip():
        a -= 1
    b = line - 1
    while b < len(lines) - 1 and lines[b + 1].strip():
        b += 1
    return '\n'.join(lines[a:b + 1])


def problems(base, config=None):
    """(Fehler, Hinweise): Fehler gibt es nicht (Hinweis statt Sperre); Hinweise zu nicht lesbaren oder nicht abgeschlossenen verknüpften Abschnitten
    und zu möglicher Textübernahme."""
    base = Path(base)
    if config is None and (base / 'ghostwriter.yml').is_file():
        config = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
    rows = knowledge(base, config)
    if not rows:
        return [], []
    hints = [f'{r["src"]}: {r["problem"]}' for r in rows if r['problem']]
    usable = [r for r in rows if r['text']]
    if not usable:
        return [], hints
    for name, path in sources.manuscript_files(base, config):
        if not path.is_file():
            continue
        text = series.manuscript_of(path.read_text(encoding='utf-8'))
        for r in usable:
            for line, phrase in find_overlaps(text, r['text']):
                cited = {k for k, _ in sources.citations(_paragraph_at(text, line))}
                if r['src'] in cited:
                    continue   # gekennzeichnetes Zitat mit Quelle
                hints.append(f'{name}: mögliche Textübernahme aus {r["book"]}, Abschnitt {r["ref"]} ({THRESHOLD} gleichlautende Wörter ab „{phrase[:60]} …“, '
                             f'Absatz mit Zeile {line} im Manuskript); als Zitat mit @{r["src"]} kennzeichnen oder in eigenen Worten schreiben')
    return [], hints


def link(base, book, section, title='', short=''):
    """Abschnitt eines anderen Buchs als Wissensquelle eintragen → Quelleneintrag. ValueError mit Meldung, wenn Buch oder Abschnitt nicht passt."""
    if not BRANCH_RE.match(book or ''):
        raise ValueError('--book erwartet einen Buch-Branch wie buch/name.')
    if not SECTION_RE.match(section or ''):
        raise ValueError('--section erwartet eine Abschnittskennung wie sec-01-01-start.')
    sections = book_sections(base, book, approved_only=False)
    if sections is None:
        raise ValueError(f'Buch {book} ist nicht lesbar (Branch nicht vorhanden oder nicht geholt).')
    sec = next((s for s in sections if s['id'] == section), None)
    if sec is None:
        raise ValueError(f'Abschnitt {section} gibt es in {book} nicht.')
    if sec['status'] != 'approved':
        raise ValueError(f'Abschnitt {section} in {book} ist nicht abgeschlossen (Status {sec["status"] or "leer"}); nur abgeschlossene Abschnitte lassen sich verknüpfen.')
    config = sources.load_config(base)
    sources.check_shared_write(base, config, 'book')
    res = sources.resolve(base, config)
    own = sources.load_sources(base)
    taken = {r.get('id') for r in res['refs']} | {r.get('id') for r in own}
    for _ref, origin in links(base, config):
        if origin.get('book') == book and origin.get('ref') == section:
            raise ValueError(f'{book}, {section} ist schon verknüpft.')
    name = title or f'{book}: {sec["title"] or section}'
    ref = {'type': 'document', 'title': name, 'gw': {'kind': 'file', 'origin': {'book': book, 'ref': section}}}
    ref = {'id': sources.make_id('file', short or sec['title'] or section, '', taken), **ref}
    errors = sources._schema_errors(sources.validator('sources.schema.json'), {'references': [ref]}, 'Quelle')
    if errors:
        raise ValueError('; '.join(errors))
    sources.save_sources(base, own + [ref])
    return ref


def main(argv=None):
    ap = argparse.ArgumentParser(description='Verknüpfte Bücher und Serien als Wissen (#709).')
    ap.add_argument('base')
    sub = ap.add_subparsers(dest='cmd', required=True)
    lk = sub.add_parser('link')
    lk.add_argument('--book', required=True)
    lk.add_argument('--section', required=True)
    lk.add_argument('--title')
    lk.add_argument('--short')
    ls = sub.add_parser('list')
    ls.add_argument('--json', action='store_true')
    sh = sub.add_parser('show')
    sh.add_argument('id')
    sub.add_parser('check')
    a = ap.parse_args(argv)
    base = Path(a.base)
    try:
        if a.cmd == 'link':
            ref = link(base, a.book, a.section, a.title or '', a.short or '')
            print(f'✓ {ref["id"]} ← {a.book}, {a.section} (nur Wissen: {NOTE})')
            return 0
        config = sources.load_config(base)
        rows = knowledge(base, config)
        if a.cmd == 'list':
            if a.json:
                print(json.dumps([{k: v for k, v in r.items() if k != 'text'} for r in rows], ensure_ascii=False, indent=1))
            else:
                for r in rows:
                    print(f'{r["src"]} ← {r["book"]}, {r["ref"]} [{r["status"] or "?"}]' + (f' – {r["problem"]}' if r['problem'] else ''))
                if not rows:
                    print('Keine verknüpften Bücher.')
            return 0
        if a.cmd == 'show':
            row = next((r for r in rows if r['src'] == a.id), None)
            if not row:
                print(f'Quelle {a.id} ist keine Verknüpfung zu einem anderen Buch.')
                return 1
            if row['problem']:
                print(f'✗ {row["problem"]}')
                return 1
            print(f'# Wissen aus {row["book"]}, Abschnitt {row["ref"]} – {NOTE}\n\n{row["text"]}')
            return 0
        errors, hints = problems(base, config)
        for h in hints:
            print(f'⚠ {h}')
        print('Keine Hinweise.' if not hints else f'{len(hints)} Hinweise (keine Sperre).')
        return 0
    except ValueError as e:
        print(f'✗ {e}')
        return 1


if __name__ == '__main__':
    sys.exit(main())
