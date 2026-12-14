#!/usr/bin/env python3
"""Varianten eines Abschnitts oder Kapitels ausprobieren und vergleichen (#646).

Eine Variante ist eine alternative Fassung des Manuskripts, keine Freigabe. Sie liegt als
Buchdatei unter `varianten/<ziel-id>.yml` (Schema `schemas/variants.schema.json`), getrennt
von Manuskript, Freigaben und Auflagen. Erst „Übernehmen“ schreibt die Fassung in die
Abschnittsdateien und nimmt die bisherige Abschnitts-/Kapitelfreigabe zurück. Verworfene
Varianten bleiben in der Datei und erscheinen im Wissensstand.

  python3 scripts/variants.py <buch> list [<ziel>] [--json]
  python3 scripts/variants.py <buch> show <variante> [--json]
  python3 scripts/variants.py <buch> compare <ziel> [--json]
  python3 scripts/variants.py <buch> create <ziel> [--label B] [--text "…" | --text-file <datei>]
      [--sections-json <datei|json>] [--from <variante>] [--note "…"]
  python3 scripts/variants.py <buch> update <variante> [--text "…" | --text-file <datei>]
      [--sections-json <datei|json>] [--label B] [--note "…"]
  python3 scripts/variants.py <buch> continue <variante>
  python3 scripts/variants.py <buch> adopt <variante> --confirm [--force] [--by <name>] [--commit <sha>]
  python3 scripts/variants.py <buch> discard <variante> --reason "…" [--confirm]

Ziel: Abschnittsnummer (`1.2`), Abschnitts-ID (`sec-…`), Kapitelnummer (`1`) oder
Kapitel-ID (`ch-…`). Eine Kapitelvariante enthält alle Abschnitte des Kapitels; für sie
wird `--sections-json` als Objekt `{"sec-…": "Text", …}` erwartet. Ohne Text wird der
aktuelle Stand als Ausgangsfassung übernommen.

„Übernehmen“ verlangt `--confirm`, die Schreibfreigabe der betroffenen Abschnitte und
keinen offenen Checkout. Der Text wird nur in `## Manuskript` geschrieben; Status wird
`revision`, `approvals.section` wird `false`, eine bisherige Freigabe wird im
Freigabe-Protokoll zurückgenommen. Die Variante bleibt als `adopted` erhalten, eine
früher übernommene Fassung wird `superseded`.
"""
import argparse
import copy
import datetime
import difflib
import hashlib
import json
import re
import secrets
import sys
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from render_view import FRONTMATTER, load, section_file  # noqa: E402

FOLDER = 'varianten'
STATUS_DE = {'open': 'offen', 'working': 'in Arbeit', 'adopted': 'übernommen',
             'discarded': 'verworfen', 'superseded': 'ersetzt'}
STATUS_EN = {'open': 'open', 'working': 'in progress', 'adopted': 'adopted',
             'discarded': 'discarded', 'superseded': 'superseded'}


class VariantError(ValueError):
    """Fehler mit verständlicher Meldung für den Aufrufer."""


def _validator():
    schema = json.loads((ROOT / 'schemas' / 'variants.schema.json').read_text(encoding='utf-8'))
    return Draft202012Validator(schema, format_checker=FormatChecker())


def _plain(value):
    """YAML liest unquotierte Daten als date/datetime; Varianten kennen nur Text."""
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_plain(v) for v in value]
    if isinstance(value, datetime.datetime):
        return value.isoformat().replace('+00:00', 'Z')
    if isinstance(value, datetime.date):
        return value.isoformat()
    return value


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')


def path(base, target_id):
    return Path(base) / FOLDER / f'{target_id}.yml'


def read_file(file):
    try:
        data = yaml.safe_load(Path(file).read_text(encoding='utf-8'))
    except (OSError, yaml.YAMLError) as exc:
        raise VariantError(f'{file}: nicht lesbar: {exc}') from exc
    return _plain(data)


def load_variants(base, target_id):
    """Variantendatei eines Ziels; fehlt sie, ein leeres Gerüst."""
    p = path(base, target_id)
    if not p.is_file():
        return {'format': 1, 'target': target_id, 'kind': '', 'base': '', 'updated': '', 'variants': []}
    data = read_file(p)
    if not isinstance(data, dict) or not isinstance(data.get('variants'), list):
        raise VariantError(f'{p}: keine gültige Variantendatei')
    return data


def save(base, target_id, data):
    p = path(base, target_id)
    p.parent.mkdir(parents=True, exist_ok=True)
    out = {k: data[k] for k in ('format', 'target', 'kind', 'base', 'updated', 'variants')}
    tmp = p.with_suffix('.yml.tmp')
    tmp.write_text(yaml.safe_dump(out, allow_unicode=True, sort_keys=False, width=1000), encoding='utf-8')
    tmp.replace(p)
    return p


def targets(config):
    """{id: Ziel} für Abschnitte und Kapitel, mit Nummer und Reihenfolge."""
    out = {}
    for ci, ch in enumerate(config['structure']['chapters'], start=1):
        out[ch['id']] = {'kind': 'chapter', 'id': ch['id'], 'number': str(ci), 'title': ch['title'],
                         'chapter': ch, 'sections': ch['sections']}
        for si, sec in enumerate(ch['sections'], start=1):
            out[sec['id']] = {'kind': 'section', 'id': sec['id'], 'number': f'{ci}.{si}', 'title': sec['title'],
                              'chapter': ch, 'section': sec, 'sections': [sec]}
    return out


def locate(config, key):
    key = str(key or '').strip()
    key = re.sub(r'^(Kapitel|Abschnitt)\s+', '', key, flags=re.I)
    all_targets = targets(config)
    if key in all_targets:
        return all_targets[key]
    if re.fullmatch(r'\d+\.\d+', key):
        for item in all_targets.values():
            if item['kind'] == 'section' and item['number'] == key:
                return item
    if key.isdigit():
        for item in all_targets.values():
            if item['kind'] == 'chapter' and item['number'] == key:
                return item
    raise VariantError(f'Ziel „{key}“ nicht gefunden: Abschnitt N.M, Abschnitts-ID, Kapitelnummer oder Kapitel-ID angeben.')


def target_label(target):
    if target['kind'] == 'chapter':
        return f'Kapitel {target["number"]} „{target["title"]}“'
    return f'Abschnitt {target["number"]} „{target["title"]}“'


def section_ids(target):
    return [s['id'] for s in target['sections']]


def current_sections(base, target):
    out = {}
    for sec in target['sections']:
        head, _, _, manuscript = section_file(base, sec)
        if not isinstance(head, dict):
            raise VariantError(f'{sec["path"]}: Abschnittskopf nicht lesbar')
        out[sec['id']] = manuscript.strip()
    return out


def digest(sections):
    text = '\n\0\n'.join(f'{sid}\0{text}' for sid, text in sections.items())
    return 'sha256:' + hashlib.sha256(text.encode('utf-8')).hexdigest()[:16]


def current_digest(base, target):
    return digest(current_sections(base, target))


def find(base, variant_id):
    """(Ziel-ID, Datei, Index, Variante) zu einer Varianten-ID."""
    for p in sorted((Path(base) / FOLDER).glob('*.yml')) if (Path(base) / FOLDER).is_dir() else []:
        data = read_file(p)
        if not isinstance(data, dict):
            continue
        for i, v in enumerate(data.get('variants') or []):
            if v.get('id') == variant_id:
                return data.get('target') or p.stem, data, i, v
    raise VariantError(f'Variante „{variant_id}“ nicht gefunden.')


def _check_sections(target, sections):
    expected = section_ids(target)
    if not isinstance(sections, dict) or set(sections) != set(expected):
        missing = sorted(set(expected) - set(sections or {}))
        extra = sorted(set(sections or {}) - set(expected))
        detail = []
        if missing:
            detail.append('fehlt: ' + ', '.join(missing))
        if extra:
            detail.append('unbekannt: ' + ', '.join(extra))
        raise VariantError('Abschnitte der Variante passen nicht zum Ziel' + (' (' + '; '.join(detail) + ')' if detail else ''))
    for sid, text in sections.items():
        if not isinstance(text, str):
            raise VariantError(f'Abschnitt {sid}: Text fehlt')


def _sections_from_args(target, args):
    if getattr(args, 'sections_json', None):
        raw = Path(args.sections_json).read_text(encoding='utf-8') if Path(args.sections_json).is_file() else args.sections_json
        try:
            sections = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise VariantError(f'--sections-json ist kein gültiges JSON: {exc}') from exc
    else:
        text = getattr(args, 'text', None)
        if text is None and getattr(args, 'text_file', None):
            text = Path(args.text_file).read_text(encoding='utf-8')
        if text is not None and target['kind'] == 'chapter':
            raise VariantError('Für eine Kapitelvariante alle Abschnitte mit --sections-json angeben.')
        sections = {section_ids(target)[0]: text} if text is not None else None
    if sections is None:
        return None
    _check_sections(target, sections)
    return {sid: str(text).strip() for sid, text in sections.items()}


def _next_label(data):
    used = {str(v.get('label', '')) for v in data.get('variants') or []}
    for i in range(26):
        label = chr(ord('A') + i)
        if label not in used:
            return label
    return f'V{len(data.get("variants") or []) + 1}'


def create(base, config, ref, label=None, sections=None, note='', when=None, source=None):
    target = locate(config, ref)
    data = load_variants(base, target["id"])
    if source:
        _, _, _, old = find(base, source)
        sections = copy.deepcopy(old['sections'])
    sections = sections if sections is not None else current_sections(base, target)
    _check_sections(target, sections)
    label = str(label or '').strip() or _next_label(data)
    if any(str(v.get('label')) == label for v in data.get('variants') or []):
        raise VariantError(f'Variante „{label}“ gibt es für dieses Ziel schon.')
    stamp = when or now()
    variant = {'id': 'var-' + secrets.token_hex(4), 'label': label, 'status': 'open',
               'created_at': stamp, 'updated_at': stamp,
               'sections': {sid: str(text).strip() for sid, text in sections.items()}}
    if note:
        variant['note'] = str(note).strip()
    data.update({'format': 1, 'target': target['id'], 'kind': target['kind'],
                 'base': data.get('base') or current_digest(base, target), 'updated': stamp})
    data['variants'].append(variant)
    save(base, target['id'], data)
    return target, variant


def update(base, config, variant_id, sections=None, label=None, note=None, when=None):
    target_id, data, index, old = find(base, variant_id)
    target = locate(config, target_id)
    if old.get('status') == 'adopted':
        raise VariantError('Eine übernommene Fassung wird nicht nachträglich geändert; lege eine neue Variante an.')
    sections = sections if sections is not None else old['sections']
    _check_sections(target, sections)
    if label and any(i != index and str(v.get('label')) == str(label).strip() for i, v in enumerate(data['variants'])):
        raise VariantError(f'Variante „{label}“ gibt es für dieses Ziel schon.')
    stamp = when or now()
    old.update({'sections': {sid: str(text).strip() for sid, text in sections.items()},
                'status': 'working', 'updated_at': stamp})
    if label:
        old['label'] = str(label).strip()
    if note is not None:
        old['note'] = str(note).strip()
    data['updated'] = stamp
    save(base, target_id, data)
    return target, old


def continue_variant(base, config, variant_id, when=None):
    target_id, data, index, variant = find(base, variant_id)
    if variant.get('status') == 'adopted':
        raise VariantError('Diese Fassung ist bereits übernommen.')
    stamp = when or now()
    variant['status'] = 'working'
    variant['updated_at'] = stamp
    variant.pop('discarded_at', None)
    variant.pop('discarded_reason', None)
    data['updated'] = stamp
    save(base, target_id, data)
    return locate(config, target_id), variant


def discard(base, config, variant_id, reason, when=None):
    target_id, data, index, variant = find(base, variant_id)
    if variant.get('status') == 'adopted':
        raise VariantError('Eine übernommene Fassung wird nicht verworfen.')
    reason = str(reason or '').strip()
    if not reason:
        raise VariantError('Zum Verwerfen gehört ein Grund (--reason).')
    stamp = when or now()
    variant.update({'status': 'discarded', 'discarded_at': stamp, 'discarded_reason': reason, 'updated_at': stamp})
    data['updated'] = stamp
    save(base, target_id, data)
    return locate(config, target_id), variant


def _replace_manuscript(text, manuscript):
    m = re.search(r'(?m)^## Manuskript[ \t]*\n', text)
    if not m:
        raise VariantError('Abschnittsdatei hat keinen Abschnitt „## Manuskript“.')
    start = m.end()
    n = re.search(r'(?m)^## ', text[start:])
    end = start + n.start() if n else len(text)
    prefix, suffix = text[:start], text[end:]
    body = str(manuscript).strip()
    return prefix + ('\n' + body if body else '') + ('\n\n' + suffix.lstrip('\n') if suffix.strip() else '\n')


def _set_head(text, status='revision'):
    m = FRONTMATTER.match(text)
    if not m:
        raise VariantError('Abschnittsdatei hat keinen YAML-Kopf.')
    head = m.group(1)
    head = re.sub(r'(?m)^status:.*$', f'status: {status}', head, count=1)
    head = re.sub(r'(?m)^(\s*section:\s*).*$', r'\1false', head, count=1)
    return '---\n' + head + '\n---\n' + text[m.end():]


def _append_revocation(base, kind, entity_id, by, commit, note):
    from assemble import latest_approval
    latest = latest_approval(base, kind, entity_id)
    if not latest or latest.get('action') != 'granted':
        return False
    p = Path(base) / 'approvals.yml'
    data = (yaml.safe_load(p.read_text(encoding='utf-8')) or {}) if p.is_file() else {'entries': []}
    data.setdefault('entries', []).append({'kind': kind, 'id': entity_id, 'action': 'revoked',
                                           'at': now(), 'by': by, 'commit': commit, 'note': note})
    p.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=1000), encoding='utf-8')
    return True


def _chapter_status(base, ch_id, status):
    """Kapitelstatus in ghostwriter.yml ändern, Kommentare erhalten."""
    p = Path(base) / 'ghostwriter.yml'
    text = p.read_text(encoding='utf-8')
    m = re.search(rf'(?m)^( *)- id: {re.escape(ch_id)}[ \t]*\n', text)
    if not m:
        raise VariantError(f'ghostwriter.yml: Kapitel {ch_id} nicht gefunden')
    indent = len(m.group(1))
    end = m.end()
    for line in re.finditer(r'(?m)^.*\n?', text[end:]):
        s = line.group(0)
        if s.strip() and len(s) - len(s.lstrip(' ')) <= indent:
            break
        end += len(s)
    block = text[m.start():end]
    field = ' ' * (indent + 2)
    block2, n = re.subn(rf'(?m)^{field}status:\s*.*$', f'{field}status: {status}', block, count=1)
    if not n:
        block2 = block.rstrip('\n') + f'\n{field}status: {status}\n'
    p.write_text(text[:m.start()] + block2 + text[end:], encoding='utf-8')


def _chapter_readme(base, ch, changed_sections):
    p = Path(base) / ch['path'] / 'README.md'
    if not p.is_file():
        return
    text = p.read_text(encoding='utf-8')
    text = re.sub(r'(?m)^(## Kapitelstatus\n\n)`[^`]+`', r'\1`in_progress`', text)
    for number, status in changed_sections:
        text = re.sub(rf'(?m)^(\| {re.escape(number)} \|.*\| )`[^`]+`( \|)$', rf'\1`{status}`\2', text)
    p.write_text(text, encoding='utf-8')


def adopt(base, config, variant_id, by='chat', commit=None, force=False):
    target_id, data, index, variant = find(base, variant_id)
    target = locate(config, target_id)
    if variant.get('status') == 'discarded':
        raise VariantError('Eine verworfene Fassung wird nicht übernommen; „continue“ öffnet sie wieder.')
    if variant.get('status') == 'adopted':
        raise VariantError('Diese Fassung ist bereits übernommen.')
    _check_sections(target, variant['sections'])
    current = current_sections(base, target)
    if digest(current) != data.get('base') and not force:
        raise VariantError('Der aktuelle Text hat sich seit Anlage der Variante geändert. '
                           'Neu vergleichen oder mit --force übernehmen.')
    import checkout
    for sec in target['sections']:
        head, _, _, _ = section_file(base, sec)
        if not (head.get('approvals') or {}).get('writing') and (config.get('workflow') or {}).get('require_section_writing_approval') is not False:
            raise VariantError(f'Abschnitt {sec["id"]}: Schreibfreigabe fehlt; Variante nicht übernommen.')
        entry = checkout.locked_by_checkout(base, config, sec['id'])
        if entry:
            raise VariantError(f'Abschnitt {sec["id"]}: {checkout.lock_message(entry, section=sec["title"])}')
    commit = str(commit or _git_head(base) or '0000000')
    changed = []
    for sec in target['sections']:
        sid = sec['id']
        p = Path(base) / sec['path']
        text = p.read_text(encoding='utf-8')
        head, _, _, _ = section_file(base, sec)
        if (head.get('approvals') or {}).get('section') or head.get('status') == 'approved':
            _append_revocation(base, 'section', sid, by, commit, 'Variante übernommen; Abschnittsfreigabe zurückgenommen')
        p.write_text(_set_head(_replace_manuscript(text, variant['sections'][sid]), 'revision'), encoding='utf-8')
        changed.append((sec, sid))
    ch = target['chapter']
    chapter_reset = ch.get('status') in ('ready_for_assembly', 'assembly', 'review', 'ready_for_approval', 'approved') or bool(_latest_chapter_approval(base, ch['id']))
    if chapter_reset:
        _append_revocation(base, 'chapter', ch['id'], by, commit, 'Variante übernommen; Kapitelfreigabe zurückgenommen')
        _chapter_status(base, ch['id'], 'in_progress')
        ch['status'] = 'in_progress'
    _chapter_readme(base, ch, [(next(s['number'] for s in targets(config).values() if s['kind'] == 'section' and s['id'] == sid), 'revision')
                              for _, sid in changed])
    for i, v in enumerate(data['variants']):
        if i == index:
            v.update({'status': 'adopted', 'adopted_at': now(), 'updated_at': now()})
        elif v.get('status') == 'adopted':
            v.update({'status': 'superseded', 'updated_at': now()})
    data['updated'] = now()
    save(base, target_id, data)
    return target, variant, [sid for _, sid in changed], chapter_reset


def _latest_chapter_approval(base, ch_id):
    from assemble import latest_approval
    record = latest_approval(base, 'chapter', ch_id)
    return record if record and record.get('action') == 'granted' else None


def _git_head(base):
    import subprocess
    r = subprocess.run(['git', '-C', str(base), 'rev-parse', 'HEAD'], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else ''


def problems(base, config):
    """Fehler in Variantendateien; nur lesend."""
    errors = []
    folder = Path(base) / FOLDER
    if not folder.is_dir() or folder.is_symlink():
        return errors
    known = targets(config)
    for p in sorted(folder.glob('*.yml')):
        try:
            data = read_file(p)
        except VariantError as exc:
            errors.append(str(exc))
            continue
        for error in _validator().iter_errors(data):
            errors.append(f'{p}: {error.message}')
        if not isinstance(data, dict):
            continue
        target = known.get(data.get('target'))
        if not target:
            errors.append(f'{p}: Ziel {data.get("target")} unbekannt')
            continue
        if p.stem != target['id']:
            errors.append(f'{p}: Dateiname passt nicht zum Ziel {target["id"]}')
        if data.get('kind') != target['kind']:
            errors.append(f'{p}: kind passt nicht zum Ziel')
        expected = set(section_ids(target))
        ids, labels, adopted = set(), set(), 0
        for v in data.get('variants') or []:
            if v.get('id') in ids:
                errors.append(f'{p}: Varianten-ID doppelt: {v.get("id")}')
            ids.add(v.get('id'))
            if str(v.get('label')) in labels:
                errors.append(f'{p}: Variantenname doppelt: {v.get("label")}')
            labels.add(str(v.get('label')))
            if v.get('status') == 'adopted':
                adopted += 1
            if set((v.get('sections') or {})) != expected:
                errors.append(f'{p}: Variante {v.get("label")}: Abschnitte passen nicht zum Ziel')
            if v.get('status') == 'discarded' and not v.get('discarded_reason'):
                errors.append(f'{p}: Variante {v.get("label")}: verworfen ohne Grund')
        if adopted > 1:
            errors.append(f'{p}: mehr als eine übernommene Variante')
    return errors


def _variant_rows(data, language='de'):
    rows = []
    for v in data.get('variants') or []:
        rows.append({'id': v.get('id'), 'label': v.get('label'), 'status': v.get('status'),
                     'status_text': (STATUS_EN if language == 'en' else STATUS_DE).get(v.get('status'), v.get('status')),
                     'created_at': v.get('created_at', ''), 'updated_at': v.get('updated_at', ''),
                     'note': v.get('note', ''), 'words': sum(len(str(t).split()) for t in (v.get('sections') or {}).values()),
                     'discarded_at': v.get('discarded_at', ''), 'discarded_reason': v.get('discarded_reason', '')})
    return rows


def list_data(base, config, ref=None):
    if ref:
        target = locate(config, ref)
        data = load_variants(base, target["id"])
        return {'target': target['id'], 'kind': target['kind'], 'label': target_label(target),
                'current_digest': current_digest(base, target), 'base': data.get('base'),
                'variants': _variant_rows(data)}
    out = []
    for p in sorted((Path(base) / FOLDER).glob('*.yml')) if (Path(base) / FOLDER).is_dir() else []:
        data = read_file(p)
        target = locate(config, data.get('target')) if isinstance(data, dict) else None
        if target:
            out.append({'target': target['id'], 'kind': target['kind'], 'label': target_label(target),
                        'variants': _variant_rows(data)})
    return out


def _text(variant, language='de'):
    sections = variant.get('sections') or {}
    lines = []
    for sid, text in sections.items():
        if len(sections) > 1:
            lines += [f'### {sid}', '']
        lines.append(text.strip() or ('(leer)' if language == 'de' else '(empty)'))
        lines.append('')
    return '\n'.join(lines).rstrip()


def show_text(base, config, variant_id, language='de'):
    target_id, data, index, variant = find(base, variant_id)
    target = locate(config, target_id)
    return (f'# {("Variante" if language == "de" else "Variant")} {variant["label"]} · {target_label(target)}\n\n'
            f'- {("Status" if language == "de" else "Status")}: {(STATUS_EN if language == "en" else STATUS_DE).get(variant.get("status"), variant.get("status"))}\n'
            f'- {("Angelegt" if language == "de" else "Created")}: {variant.get("created_at", "")}\n\n' + _text(variant, language) + '\n')


def _diff(a, b, sid, label_a, label_b, language='de'):
    old = (a.get('sections') or {}).get(sid, '').splitlines()
    new = (b.get('sections') or {}).get(sid, '').splitlines()
    diff = list(difflib.unified_diff(old, new, fromfile=f'{label_a}/{sid}', tofile=f'{label_b}/{sid}', lineterm='', n=2))
    if not diff:
        return []
    lines = diff[:80]
    if len(diff) > 80:
        lines.append(('… weitere Zeilen ausgelassen' if language == 'de' else '… further lines omitted'))
    return lines


def compare_text(base, config, ref, language='de'):
    target = locate(config, ref)
    data = load_variants(base, target["id"])
    variants = data.get('variants') or []
    if not variants:
        return (f'# {("Varianten" if language == "de" else "Variants")}: {target_label(target)}\n\n'
                + ('Noch keine Variante. `python3 scripts/variants.py . create ' + target['number'] + ' --text "…"`'
                   if language == 'de' else 'No variants yet.'))
    lines = [f'# {("Varianten" if language == "de" else "Variants")}: {target_label(target)}', '']
    current = current_sections(base, target)
    stale = data.get('base') and digest(current) != data.get('base')
    lines.append(('Der aktuelle Text hat sich seit Anlage geändert.' if stale else 'Der aktuelle Text entspricht der Ausgangsfassung.')
                 if language == 'de' else ('The current text changed since creation.' if stale else 'The current text matches the base.'))
    lines += ['', f'| {"Variante" if language == "de" else "Variant"} | {"Status" if language == "de" else "Status"} | {"Wörter" if language == "de" else "Words"} | {"Angelegt" if language == "de" else "Created"} |',
              '|---|---|---|---|']
    for v in variants:
        rows = _variant_rows({'variants': [v]}, language)[0]
        lines.append(f'| {v.get("label")} | {rows["status_text"]} | {rows["words"]} | {rows["created_at"][:10]} |')
    lines += ['', ('## Aktionen' if language == 'de' else '## Actions'), '']
    for v in variants:
        label = v.get('label')
        if v.get('status') not in ('adopted', 'discarded'):
            if language == 'de':
                lines.append(f'- **{label}:** Übernehmen `python3 scripts/variants.py . adopt {v["id"]} --confirm` · '
                             f'Weiter ausarbeiten `python3 scripts/variants.py . continue {v["id"]}` · '
                             f'Verwerfen `python3 scripts/variants.py . discard {v["id"]} --reason "…" --confirm`')
            else:
                lines.append(f'- **{label}:** Adopt `python3 scripts/variants.py . adopt {v["id"]} --confirm` · '
                             f'Continue `python3 scripts/variants.py . continue {v["id"]}` · '
                             f'Discard `python3 scripts/variants.py . discard {v["id"]} --reason "…" --confirm`')
        elif v.get('status') == 'discarded':
            lines.append(f'- **{label}:** ' + ('verworfen am ' if language == 'de' else 'discarded on ') + str(v.get('discarded_at', ''))[:10]
                         + (f' – {v.get("discarded_reason")}' if v.get('discarded_reason') else ''))
    if len(variants) >= 2:
        lines += ['', ('## Unterschiede' if language == 'de' else '## Differences'), '']
        first = variants[0]
        for other in variants[1:]:
            for sid in section_ids(target):
                d = _diff(first, other, sid, str(first.get('label')), str(other.get('label')), language)
                if d:
                    lines += [f'### {first.get("label")} → {other.get("label")} · {sid}', '', '```diff', *d, '```', '']
    lines += ['', ('## Text der Varianten' if language == 'de' else '## Variant text'), '']
    for v in variants[:2]:
        lines += [f'### {v.get("label")}', '', _text(v, language), '']
    return '\n'.join(lines).rstrip() + '\n'


def text_view(base, config, ref=None, language='de'):
    if ref:
        return compare_text(base, config, ref, language)
    rows = list_data(base, config)
    if not rows:
        return ('# Varianten\n\nNoch keine Varianten. `python3 scripts/variants.py . create <ziel> --text "…"`\n'
                if language == 'de' else '# Variants\n\nNo variants yet.\n')
    lines = ['# Varianten' if language == 'de' else '# Variants', '']
    for row in rows:
        lines.append(f'## {row["label"]}')
        for v in row['variants']:
            lines.append(f'- {v["label"]}: {v["status_text"]} · {v["words"]} ' + ('Wörter' if language == 'de' else 'words'))
        lines.append('')
    return '\n'.join(lines).rstrip() + '\n'


def discarded(base, config):
    """Verworfene Varianten für den Wissensstand."""
    out = []
    for p in sorted((Path(base) / FOLDER).glob('*.yml')) if (Path(base) / FOLDER).is_dir() else []:
        data = read_file(p)
        if not isinstance(data, dict):
            continue
        target = targets(config).get(data.get('target'))
        if not target:
            continue
        for v in data.get('variants') or []:
            if v.get('status') == 'discarded':
                out.append({'target': target_label(target), 'label': v.get('label'),
                            'at': v.get('discarded_at', ''), 'reason': v.get('discarded_reason', '')})
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description='Varianten eines Abschnitts oder Kapitels (#646)')
    ap.add_argument('project')
    sub = ap.add_subparsers(dest='command', required=True)
    p = sub.add_parser('list'); p.add_argument('target', nargs='?'); p.add_argument('--json', action='store_true')
    p = sub.add_parser('show'); p.add_argument('variant'); p.add_argument('--json', action='store_true')
    p = sub.add_parser('compare'); p.add_argument('target'); p.add_argument('--json', action='store_true')
    for name in ('create', 'update'):
        p = sub.add_parser(name)
        p.add_argument('target' if name == 'create' else 'variant')
        p.add_argument('--label'); p.add_argument('--text'); p.add_argument('--text-file')
        p.add_argument('--sections-json'); p.add_argument('--note')
        if name == 'create':
            p.add_argument('--from', dest='from_')
    p = sub.add_parser('continue'); p.add_argument('variant')
    p = sub.add_parser('adopt'); p.add_argument('variant'); p.add_argument('--confirm', action='store_true')
    p.add_argument('--force', action='store_true'); p.add_argument('--by', default='chat'); p.add_argument('--commit')
    p = sub.add_parser('discard'); p.add_argument('variant'); p.add_argument('--reason'); p.add_argument('--confirm', action='store_true')
    args = ap.parse_args(argv)
    base, config = load(args.project)
    try:
        if args.command == 'list':
            data = list_data(base, config, args.target)
            print(json.dumps(data, ensure_ascii=False, indent=2) if args.json else
                  (text_view(base, config, args.target) if args.target else text_view(base, config)))
        elif args.command == 'show':
            target_id, data, index, variant = find(base, args.variant)
            print(json.dumps({'target': target_id, 'variant': variant}, ensure_ascii=False, indent=2) if args.json
                  else show_text(base, config, args.variant))
        elif args.command == 'compare':
            print(json.dumps(list_data(base, config, args.target), ensure_ascii=False, indent=2) if args.json
                  else compare_text(base, config, args.target))
        elif args.command == 'create':
            target = locate(config, args.target)
            sections = _sections_from_args(target, args)
            target, variant = create(base, config, args.target, args.label, sections, args.note or '', source=args.from_)
            print(f'{variant["id"]} {variant["label"]} {target_label(target)}')
        elif args.command == 'update':
            target = locate(config, find(base, args.variant)[0])
            sections = _sections_from_args(target, args)
            target, variant = update(base, config, args.variant, sections, args.label, args.note)
            print(f'{variant["id"]} {variant["label"]} {target_label(target)}')
        elif args.command == 'continue':
            target, variant = continue_variant(base, config, args.variant)
            print(f'{variant["id"]} {variant["label"]} {target_label(target)}\n')
            print(_text(variant))
        elif args.command == 'adopt':
            if not args.confirm:
                raise VariantError('Übernehmen braucht --confirm.')
            target, variant, changed, reset = adopt(base, config, args.variant, args.by, args.commit, args.force)
            print(f'Variante {variant["label"]} übernommen: {target_label(target)}; Abschnitte: {", ".join(changed)}'
                  + ('; Kapitel wieder geöffnet' if reset else ''))
        elif args.command == 'discard':
            if not args.confirm:
                raise VariantError('Verwerfen braucht --confirm.')
            target, variant = discard(base, config, args.variant, args.reason)
            print(f'Variante {variant["label"]} verworfen: {target_label(target)}')
    except VariantError as exc:
        print(f'✗ {exc}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
