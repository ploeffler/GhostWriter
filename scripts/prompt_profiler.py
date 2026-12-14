#!/usr/bin/env python3
"""Lesender Prompt-Profiler (#204): Request-Snapshot oder Buch-Core-Plan, Metadaten nach stdout."""
import argparse
import copy
import difflib
import hashlib
import json
import math
import re
import sys
import threading
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def component(content, *, source, kind, scope='request', priority='unknown',
              activation='submitted', layer='adapter', position=0):
    """Text bleibt ausschließlich im temporären Plan; report() gibt ihn nie aus."""
    return dict(content=content, source=source, kind=kind, scope=scope,
                priority=priority, activation=activation, layer=layer, position=position)


def request_plan(payload, adapter):
    """Nur explizit übergebene Payloads; keine Header, Schlüssel oder Plattformabfragen."""
    if adapter not in ('openai-chat', 'anthropic-messages', 'openwebui-pipe'):
        raise ValueError('Unbekannter Adapter')
    parts = []
    if 'system' in payload:
        parts.append(component(payload['system'], source='$.system', kind='system', position=len(parts)))
    for i, message in enumerate(payload.get('messages', [])):
        parts.append(component(message, source=f'$.messages[{i}]', kind=message.get('role', 'unknown'),
                               position=len(parts)))
    if 'tools' in payload:
        parts.append(component(payload['tools'], source='$.tools', kind='tools', position=len(parts)))
    return {'adapter': adapter, 'model': payload.get('model'), 'components': parts}


def report(plan, payload=None):
    """Neue Metadatenstruktur; weder Plan noch Payload werden verändert.
    Ohne Payload beschreibt der Report nur den GhostWriter-Core-Plan, keinen Versand."""
    rows, seen, duplicates = [], {}, []
    for part in plan['components']:
        content = part['content']
        text = content if isinstance(content, str) else canonical(content)
        digest = hashlib.sha256(text.encode('utf-8')).hexdigest()
        row = {k: part[k] for k in ('source', 'kind', 'scope', 'priority', 'activation', 'layer', 'position')}
        row.update(fingerprint=digest, characters=len(text), estimated_tokens=math.ceil(len(text) / 3.5))
        if digest in seen:
            duplicates.append({'kind': 'exact_duplicate', 'sources': [seen[digest], part['source']],
                               'action': 'review_only'})
        else:
            seen[digest] = part['source']
        rows.append(row)
    if payload is None:
        visible = {'characters': sum(r['characters'] for r in rows),
                   'estimated_tokens': sum(r['estimated_tokens'] for r in rows),
                   'fingerprint': hashlib.sha256(canonical([r['fingerprint'] for r in rows]).encode('utf-8')).hexdigest()}
        measurement = {'method': 'characters_divided_by_3.5', 'status': 'estimated', 'tokenizer': None,
                       'includes_serialization': False, 'scope': 'core_plan', 'model_framing': 'unknown',
                       'multimodal_tokens': 'unknown'}
        visibility = {'adapter_payload': 'not_observed', 'ghostwriter_core': 'core_plan',
                      'platform_additions': 'unknown', 'provider_internal': 'unknown'}
        limits = ['Keine semantische Konfliktanalyse', 'Kein tatsächlicher Request; nur GhostWriter-eigene Bestandteile',
                  'Keine Messung wiederholter Requests oder Cache-Effekte']
    else:
        serialized = canonical(payload)
        visible = {'characters': len(serialized), 'estimated_tokens': math.ceil(len(serialized) / 3.5),
                   'fingerprint': hashlib.sha256(serialized.encode('utf-8')).hexdigest()}
        measurement = {'method': 'characters_divided_by_3.5', 'status': 'estimated', 'tokenizer': None,
                       'includes_serialization': True, 'model_framing': 'unknown',
                       'multimodal_tokens': 'unknown'}
        visibility = {'adapter_payload': 'supplied_snapshot', 'ghostwriter_core': 'unattributed',
                      'platform_additions': 'unknown', 'provider_internal': 'unknown'}
        limits = ['Keine semantische Konfliktanalyse', 'Keine Aussage über tatsächlichen Versand',
                  'Keine Messung wiederholter Requests oder Cache-Effekte']
    return {'format_version': 1, 'adapter': plan['adapter'], 'model': plan['model'],
            'measurement': measurement, 'visible_request': visible,
            'components': rows, 'findings': duplicates, 'visibility': visibility,
            'usage': {'prompt_tokens': None, 'completion_tokens': None, 'cache_read_tokens': None,
                      'cache_write_tokens': None, 'cost': None, 'cost_status': 'unavailable'},
            'limits': limits}



def count(value):
    """Nur tatsächlich gelieferte nichtnegative Ganzzahlen gelten als Messwert."""
    return value if type(value) is int and value >= 0 else None


def provider_usage(response, adapter):
    raw = response.get('usage') or {}
    result = {'prompt_tokens': None, 'completion_tokens': None, 'cache_read_tokens': None,
              'cache_write_tokens': None, 'uncached_input_tokens': None,
              'cost': None, 'cost_status': 'unavailable', 'status': 'unavailable'}
    if adapter == 'openai-chat':
        details = raw.get('prompt_tokens_details') or {}
        result.update(prompt_tokens=count(raw.get('prompt_tokens')),
                      completion_tokens=count(raw.get('completion_tokens')),
                      cache_read_tokens=count(details.get('cached_tokens')),
                      cache_write_tokens=count(details.get('cache_write_tokens')))
    elif adapter == 'anthropic-messages':
        values = [count(raw.get(k)) for k in
                  ('input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens')]
        result.update(uncached_input_tokens=values[0], cache_write_tokens=values[1], cache_read_tokens=values[2],
                      completion_tokens=count(raw.get('output_tokens')))
        # Anthropic: input_tokens enthält Cache-Lese-/Schreib-Tokens nicht.
        # Fehlende Felder bleiben unbekannt, statt sie als Null zu addieren.
        if all(v is not None for v in values):
            result['prompt_tokens'] = sum(values)
    if any(result[k] is not None for k in ('prompt_tokens', 'completion_tokens', 'uncached_input_tokens',
                                          'cache_read_tokens', 'cache_write_tokens')):
        result['status'] = 'provider_reported'
    return result


class Capture:
    """Erfasst vor Versand; hält nach Konstruktion keine Request-Volltexte."""
    def __init__(self, payload, adapter, core_plan=None, transport_body=None):
        self.metadata = report(request_plan(payload, adapter), payload)
        self.metadata['call_id'] = uuid.uuid4().hex
        if transport_body is not None:
            self.metadata['transport_body'] = {
                'bytes': len(transport_body),
                'fingerprint': hashlib.sha256(transport_body).hexdigest()}
        if core_plan is not None:
            self.metadata['core_components'] = report(
                {'adapter': adapter, 'model': payload.get('model'), 'components': core_plan}, payload)['components']
            self.metadata['visibility']['ghostwriter_core'] = 'captured_call_arguments'
        self.metadata['visibility']['adapter_payload'] = 'captured_before_transport'
        self.metadata['limits'] = ['Keine semantische Konfliktanalyse',
                                   'Provider-interne Verarbeitung bleibt unbekannt',
                                   'Wiederholte Inhalte belegen keine Cache-Einsparung']

    def finish(self, response=None, *, succeeded=True):
        result = dict(self.metadata)
        result['transport_status'] = 'response_received' if succeeded else 'failed'
        result['usage'] = provider_usage(response or {}, result['adapter'])
        return result


_OUTPUT_LOCK = threading.Lock()


def emit(result):
    """Explizit eingeschaltete Metadaten nach stderr, nie Antwort-/Requesttexte."""
    with _OUTPUT_LOCK:
        print('GHOSTWRITER_PROFILE ' + canonical(result), file=sys.stderr)


def aggregate(reports):
    """Keine Volltexte nötig; fehlende Messwerte werden nicht als Null summiert."""
    reports = list(reports)
    totals = {}
    for field in ('prompt_tokens', 'completion_tokens', 'cache_read_tokens', 'cache_write_tokens'):
        values = [count(r.get('usage', {}).get(field)) for r in reports]
        totals[field] = {'known_sum': sum(v for v in values if v is not None),
                         'known_calls': sum(v is not None for v in values),
                         'unknown_calls': sum(v is None for v in values)}
    seen, repeated = set(), []
    for index, entry in enumerate(reports):
        current = set()
        for row in entry['components']:
            key = (row['fingerprint'], row['kind'])
            if key in seen:
                repeated.append({'call_index': index, 'source': row['source'],
                                 'fingerprint': row['fingerprint'], 'characters': row['characters'],
                                 'transport_status': entry.get('transport_status', 'unknown')})
            current.add(key)
        seen.update(current)
    return {'calls': len(reports), 'usage': totals, 'repeated_components': repeated,
            'cost_status': 'unavailable', 'cache_savings': 'unknown'}


MAX_ANALYSIS_COMPONENTS = 60
MAX_ANALYSIS_CHARS = 12000
OPPOSITE_TERMS = (('immer', 'nie'), ('muss', 'darf nicht'), ('erlaubt', 'verboten'),
                  ('strikt', 'frei'), ('required', 'optional'))
COMMON_WORDS = frozenset({'bitte', 'damit', 'dabei', 'diese', 'dieser', 'dieses', 'einen', 'einer',
                          'eines', 'jede', 'jeder', 'jedes', 'kann', 'muss', 'nach', 'oder', 'sollen',
                          'sowie', 'über', 'werden', 'wird', 'wenn', 'dann', 'auch', 'aber', 'nicht',
                          'immer', 'beim', 'ohne', 'durch', 'alle', 'mehr', 'dass', 'sind'})


def _text_of(part):
    content = part.get('content')
    return content if isinstance(content, str) else canonical(content)


def _normalise(text):
    return re.sub(r'\s+', ' ', re.sub(r'[^\wäöüß ]+', ' ', text.casefold())).strip()


def _near_duplicates(plan):
    """Ähnliche, nicht identische Texte; nur Vorschlag, keine Löschung."""
    parts = plan.get('components') or []
    if len(parts) > MAX_ANALYSIS_COMPONENTS:
        return []
    texts = [_normalise(_text_of(part)) for part in parts]
    found = []
    for i, first in enumerate(texts):
        if len(first) < 40:
            continue
        for j in range(i + 1, len(texts)):
            second = texts[j]
            if (len(second) < 40 or first == second or len(first) > MAX_ANALYSIS_CHARS
                    or len(second) > MAX_ANALYSIS_CHARS):
                continue
            ratio = difflib.SequenceMatcher(None, first, second).ratio()
            if ratio >= 0.92:
                found.append({'kind': 'near_duplicate',
                              'sources': [parts[i]['source'], parts[j]['source']],
                              'similarity': round(ratio, 3), 'method': 'sequence_matcher',
                              'action': 'review_only'})
    return found


def _conflicts(plan):
    """Gegenbegriffe bei gemeinsamem Bezug; nur Prüfhinweis, keine Regelentscheidung."""
    parts = plan.get('components') or []
    if len(parts) > MAX_ANALYSIS_COMPONENTS:
        return []
    texts = [_text_of(part).casefold() for part in parts]
    found = []
    for i, first in enumerate(texts):
        for j in range(i + 1, len(texts)):
            second = texts[j]
            shared = ({w for w in re.findall(r'[a-zäöüß]{5,}', first)} &
                      {w for w in re.findall(r'[a-zäöüß]{5,}', second)}) - COMMON_WORDS
            if not shared:
                continue
            for left, right in OPPOSITE_TERMS:
                if (left in first and right in second) or (right in first and left in second):
                    found.append({'kind': 'possible_conflict',
                                  'sources': [parts[i]['source'], parts[j]['source']],
                                  'terms': [left, right], 'method': 'opposite_terms_shared_context',
                                  'reason': 'Gegenbegriffe bei gemeinsamem Bezug; Geltungsbereich und Priorität prüfen.',
                                  'action': 'review_only'})
                    break
    return found


def token_measure(text, tokenizer=None, model=None):
    """Tokenizer nur, wenn tatsächlich verfügbar; sonst dieselbe offene Schätzung wie bisher."""
    if tokenizer == 'tiktoken':
        try:
            import tiktoken
            try:
                encoding = tiktoken.encoding_for_model(model) if model else tiktoken.get_encoding('cl100k_base')
            except Exception:
                encoding = tiktoken.get_encoding('cl100k_base')
            return len(encoding.encode(text)), 'measured', 'tiktoken:' + encoding.name
        except Exception:
            return math.ceil(len(text) / 3.5), 'estimated', 'tiktoken_unavailable'
    return math.ceil(len(text) / 3.5), 'estimated', None


def enrich_report(result, plan, tokenizer=None, model=None):
    """Ergänzt Ebenen, Tokenstatus, Wiederholungen, Cache-Kandidaten und Prüfhinweise.
    Der eingegebene Report und der Plan bleiben unverändert."""
    out = copy.deepcopy(result)
    rows, parts = out.get('components') or [], plan.get('components') or []
    statuses, names = [], []
    for row, part in zip(rows, parts):
        tokens, status, name = token_measure(_text_of(part), tokenizer, model or plan.get('model'))
        row['tokens'], row['token_status'] = tokens, status
        if name:
            row['tokenizer'] = name
        statuses.append(status)
        names.append(name)
    measured = bool(statuses) and all(status == 'measured' for status in statuses)
    out['measurement'].update({'status': 'measured' if measured else 'estimated',
                               'method': 'tiktoken' if measured else 'characters_divided_by_3.5',
                               'tokenizer': next((name for name in names if name), None)})
    component_tokens = sum(row['tokens'] for row in rows)
    out['visible_request']['component_tokens'] = component_tokens
    out['visible_request']['component_token_status'] = 'measured' if measured else 'estimated'

    layers = {}
    for row in rows:
        layer = layers.setdefault(row['layer'], {'components': 0, 'characters': 0, 'tokens': 0,
                                                 'token_status': 'measured'})
        layer['components'] += 1
        layer['characters'] += row['characters']
        layer['tokens'] += row['tokens']
        if row['token_status'] != 'measured':
            layer['token_status'] = 'estimated'
    out['layers'] = layers

    repeated = []
    for finding in out.get('findings') or []:
        if finding.get('kind') != 'exact_duplicate':
            continue
        selected = [row for row in rows if row['source'] in finding['sources']]
        characters = sum(row['characters'] for row in selected)
        repeated.append({**finding, 'characters': characters,
                         'tokens': sum(row['tokens'] for row in selected),
                         'share_of_visible': (round(characters / out['visible_request']['characters'], 4)
                                              if out['visible_request']['characters'] else None)})
    out['repeated_content'] = repeated

    prefix = []
    for row in rows:
        if row['activation'] == 'always' and row['kind'] in (
                'instructions', 'project', 'project_rules', 'rules', 'style', 'workflow', 'system'):
            prefix.append(row)
        else:
            break
    out['cache'] = {'candidate': 'stable_prefix' if prefix else 'none',
                    'components': [row['source'] for row in prefix],
                    'characters': sum(row['characters'] for row in prefix),
                    'tokens': sum(row['tokens'] for row in prefix),
                    'provider_cache': 'unknown', 'claim': 'not_measured'}

    findings = list(out.get('findings') or []) + _near_duplicates(plan) + _conflicts(plan)
    out['findings'] = findings
    suggestions = []
    for finding in findings:
        suggestion = {'kind': finding['kind'], 'sources': finding['sources'],
                      'action': 'review_only'}
        if finding['kind'] == 'exact_duplicate':
            suggestion['expected_saving_tokens'] = next(
                (row['tokens'] for row in rows if row['source'] == finding['sources'][1]), None)
            suggestion['saving_status'] = 'estimated'
        elif finding['kind'] == 'near_duplicate':
            suggestion['expected_saving_tokens'] = None
            suggestion['saving_status'] = 'unknown'
        else:
            suggestion['risk'] = 'Regel nicht automatisch ändern; Geltungsbereich und Priorität prüfen.'
        suggestions.append(suggestion)
    out['suggestions'] = suggestions
    out['analysis'] = {'near_duplicate_method': 'sequence_matcher',
                       'conflict_method': 'opposite_terms_shared_context',
                       'analyzed_components': len(parts),
                       'limit': MAX_ANALYSIS_COMPONENTS,
                       'character_limit': MAX_ANALYSIS_CHARS}
    out['limits'] = [limit for limit in out.get('limits') or [] if limit != 'Keine semantische Konfliktanalyse']
    out['limits'].append('Semantische Befunde sind Vorschläge, keine Regelentscheidung')
    return out


def _section_path(base, config, section):
    chapters = ((config.get('structure') or {}).get('chapters') or [])
    for chapter_index, chapter in enumerate(chapters, 1):
        for section_index, entry in enumerate(chapter.get('sections') or [], 1):
            keys = {str(entry.get('id') or ''), str(entry.get('number') or ''),
                    f'{chapter_index}.{section_index}'}
            if str(section) not in keys:
                continue
            path = base / str(entry.get('path') or '')
            if not entry.get('path') or not path.is_file():
                raise ValueError(f'Abschnittsdatei für {section} fehlt')
            return path
    raise ValueError(f'Abschnitt {section} nicht gefunden')


def _input_path(base, value):
    path = Path(value)
    return path if path.is_absolute() else base / path


def _source_name(base, path):
    try:
        return path.resolve().relative_to(base.resolve()).as_posix()
    except ValueError:
        return path.name


def book_plan(base, *, task_file=None, section=None, conversation_file=None, model=None, language='de'):
    """Plattformneutraler GhostWriter-Core-Plan aus Buchdateien; nur lesend."""
    base = Path(base)
    config_path = base / 'ghostwriter.yml'
    if not config_path.is_file():
        raise ValueError('ghostwriter.yml fehlt')
    try:
        import yaml
    except ImportError:
        raise ValueError('PyYAML für den Buchmodus fehlt') from None
    try:
        config = yaml.safe_load(config_path.read_text(encoding='utf-8')) or {}
    except yaml.YAMLError:
        raise ValueError('ghostwriter.yml ist kein lesbares YAML') from None
    if not isinstance(config, dict):
        raise ValueError('ghostwriter.yml enthält keine Zuordnung')
    parts = []

    def add(content, source, kind, scope, priority, activation):
        parts.append(component(content, source=source, kind=kind, scope=scope, priority=priority,
                               activation=activation, layer='core', position=len(parts)))

    start = (base / 'START').with_suffix('.md')
    if start.is_file():
        add(start.read_text(encoding='utf-8'), start.name, 'instructions', 'global', 'required', 'always')
    else:
        template = ROOT / 'templates' / 'start' / f'{language}.md'
        if template.is_file():
            add(template.read_text(encoding='utf-8'), f'templates/start/{language}.md',
                'instructions', 'global', 'required', 'always')
    selected = {key: config[key] for key in ('project', 'rules', 'style', 'workflow') if key in config}
    for key in ('project', 'rules', 'style', 'workflow'):
        if key in selected:
            add(yaml.safe_dump({key: selected[key]}, allow_unicode=True, sort_keys=True),
                f'ghostwriter.yml#{key}', key, 'book',
                'default' if key == 'style' else 'required', 'always')
    if section:
        path = _section_path(base, config, section)
        add(path.read_text(encoding='utf-8'), _source_name(base, path), 'context', 'section',
            'context', 'task')
    if task_file:
        path = _input_path(base, task_file)
        if not path.is_file():
            raise ValueError('Aufgabendatei fehlt')
        add(path.read_text(encoding='utf-8'), _source_name(base, path), 'task', 'task',
            'required', 'task')
    if conversation_file:
        path = _input_path(base, conversation_file)
        if not path.is_file():
            raise ValueError('Gesprächsdatei fehlt')
        add(path.read_text(encoding='utf-8'), _source_name(base, path), 'conversation',
            'conversation', 'context', 'always')
    return {'adapter': 'ghostwriter-core', 'model': model, 'components': parts}


def book_report(base, *, task_file=None, section=None, conversation_file=None, model=None,
                language='de', tokenizer=None):
    plan = book_plan(base, task_file=task_file, section=section, conversation_file=conversation_file,
                     model=model, language=language)
    return enrich_report(report(plan, None), plan, tokenizer=tokenizer, model=model)


def openwebui_report(payload, origins=None):
    """Nur Modellfelder an der Pipe-Grenze; Metadaten können Callables enthalten."""
    fields = {'model', 'messages', 'system', 'tools', 'options', 'stream', 'temperature',
              'top_p', 'top_k', 'num_ctx', 'max_tokens', 'seed', 'stop', 'response_format'}
    visible = {key: value for key, value in payload.items() if key in fields}
    result = report(request_plan(visible, 'openwebui-pipe'), visible)
    allowed = {'openwebui.input.messages', 'read_start_md.content', 'pipe.current_context', 'pipe.view_shortened'}
    for row in result['components']:
        match = row['source'].removeprefix('$.messages[').removesuffix(']')
        label = origins[int(match)] if match.isdigit() and origins and int(match) < len(origins) else None
        row['origin'] = label['source'] if isinstance(label, dict) and label.get('source') in allowed else 'unknown'
        if isinstance(label, dict) and row['origin'] != 'unknown' and count(label.get('position')) is not None:
            row['origin_position'] = label['position']
    result['visibility']['ghostwriter_core'] = 'injected_sources_labeled' if origins else 'unattributed'
    result['visibility']['adapter_payload'] = 'pipe_boundary_model_fields'
    result['coverage'] = {'excluded_top_level_fields': len(set(payload) - fields),
                          'complete_provider_request': False}
    result['transport_status'] = 'not_observed'
    result['limits'] = ['Pipe-Grenze vor Open-WebUI-Verarbeitung',
                        'Metadaten und andere nicht erfasste Felder sind ausgeschlossen',
                        'Provider-Request, Usage und Kosten bleiben unbekannt',
                        'Keine semantische Konfliktanalyse']
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--aggregate', action='store_true', help='Metadaten-JSONL aggregieren')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--adapter', choices=['openai-chat', 'anthropic-messages', 'openwebui-pipe'])
    group.add_argument('--book', metavar='PFAD', help='GhostWriter-Buch lesend als Core-Plan profilen')
    parser.add_argument('--task-file', help='Aufgabenanweisung für den Core-Plan')
    parser.add_argument('--section', help='Abschnitts-ID oder Nummer für den Core-Plan')
    parser.add_argument('--conversation-file', help='Gesprächsverlauf für den Core-Plan')
    parser.add_argument('--language', default='de', choices=['de', 'en'], help='Startvorlage ohne START.md')
    parser.add_argument('--tokenizer', choices=['estimate', 'tiktoken'], default='estimate')
    parser.add_argument('--model', help='Modell für Tokenizer und Report')
    args = parser.parse_args()
    try:
        if args.aggregate:
            result = aggregate(json.loads(line.removeprefix('GHOSTWRITER_PROFILE '))
                               for line in sys.stdin if line.strip())
        elif args.book:
            result = book_report(args.book, task_file=args.task_file, section=args.section,
                                 conversation_file=args.conversation_file, model=args.model,
                                 language=args.language, tokenizer=args.tokenizer)
        elif args.adapter:
            payload = json.load(sys.stdin)
            if args.adapter == 'openwebui-pipe':
                result = openwebui_report(payload)
            else:
                plan = request_plan(payload, args.adapter)
                result = enrich_report(report(plan, payload), plan, tokenizer=args.tokenizer,
                                       model=args.model)
        else:
            parser.error('--adapter oder --book fehlt')
    except (ValueError, TypeError, KeyError, AttributeError, OSError):
        parser.exit(2, 'Ungültige Eingabe; Inhalte werden aus Datenschutzgründen nicht ausgegeben.\n')
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
