#!/usr/bin/env python3
"""Schnittplan (#802): aus einem freigegebenen Plan je Einstellung einen fal-Medienauftrag machen.

Aufruf:
  python scripts/cutplan.py <buch> show [--json]
  python scripts/cutplan.py <buch> validate
  python scripts/cutplan.py <buch> produce [--shots shot-001,2] [--confirm] [--force]
                                        [--model fal-ai/…] [--output media/trailer]
  python scripts/cutplan.py <buch> status [--json]

Der Plan liegt als `story/schnittplan.yml` beim Buch (Schema `schemas/cutplan.schema.json`).
Je Einstellung: Nummer, Dauer, Bildbeschreibung, Figuren (mit Altersstufe), Ort, Kamera,
Modell, Seed und Ton/Musik. Figuren werden über `provider_names`/`age_stages` aus #801
aufgelöst; fehlt eine Angabe, bricht der Lauf mit Klartext ab.

`produce` zeigt zuerst Anzahl, Modelle und geschätzte Kosten und reiht **nichts** ein.
Erst `--confirm` bestätigt den ganzen Lauf; dann entsteht je Einstellung ein `media`-Auftrag
in `jobs/` (Warteschlange `media.yml`, #701). Jeder Auftrag wird genau einmal gesendet;
die `request_id` wird sofort gesichert. `status` zeigt je Einstellung wartet/läuft/fertig
und die Ergebnisdateien; `produce --shots … --force` erzeugt eine Einstellung gezielt neu.
"""
import argparse
import json
import sys
from decimal import Decimal
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))

import fal_media  # noqa: E402
import figure_refs  # noqa: E402
import jobs  # noqa: E402
import limits  # noqa: E402
import pricing  # noqa: E402
import render_view  # noqa: E402
import research  # noqa: E402

PATH = 'story/schnittplan.yml'
SCHEMA = ROOT / 'schemas' / 'cutplan.schema.json'


class CutplanError(Exception):
    pass


def path(base):
    return Path(base) / PATH


def _read(base):
    p = path(base)
    if not p.is_file():
        raise CutplanError(f'{PATH} fehlt. Bitte den Schnittplan anlegen (Schema schemas/cutplan.schema.json).')
    try:
        data = yaml.safe_load(p.read_text(encoding='utf-8'))
    except yaml.YAMLError as e:
        raise CutplanError(f'{PATH}: kein lesbares YAML: {e}') from None
    if not isinstance(data, dict):
        raise CutplanError(f'{PATH}: erwartet ein Objekt mit id und shots.')
    import jsonschema
    schema = json.loads(SCHEMA.read_text(encoding='utf-8'))
    errors = sorted(jsonschema.Draft202012Validator(schema).iter_errors(data),
                    key=lambda e: [str(x) for x in e.absolute_path])
    if errors:
        raise CutplanError(f'{PATH}: ' + '; '.join(
            f'{"/".join(map(str, e.absolute_path)) or "(Wurzel)"}: {e.message}' for e in errors))
    return data


def _config(base):
    _, config = render_view.load(base)
    return config


def _character(config, entry):
    key = entry if isinstance(entry, str) else str((entry or {}).get('id') or '')
    item = render_view.find_character(config, key)
    if not item:
        raise CutplanError(f'Figur {key!r} nicht gefunden (ID oder Name aus ghostwriter.yml).')
    stage = entry.get('stage') if isinstance(entry, dict) else None
    if stage:
        try:
            figure_refs.stage(item, stage)
        except figure_refs.FigureRefError as e:
            raise CutplanError(str(e)) from None
    return item, stage


def _model(plan, shot, override=None):
    return str(override or shot.get('model') or plan.get('model') or '').strip()


def _params(plan, shot):
    params = dict(plan.get('params') or {})
    params.update(shot.get('params') or {})
    if shot.get('duration') is not None:
        params['duration'] = shot['duration']
    return params


def _output(plan, shot, override=None):
    root = Path(str(override or plan.get('output') or f'media/{plan["id"]}'))
    out = root / shot['id']
    if out.is_absolute() or '..' in out.parts:
        raise CutplanError(f'Ausgabe {out} muss ein Ordner im Buch sein.')
    return out.as_posix()


def _prompt(shot, characters, stages):
    text = str(shot['description']).strip()
    extra = [f'{label}: {shot[key]}' for key, label in (('place', 'Ort'), ('camera', 'Kamera'), ('audio', 'Ton/Musik'))
             if shot.get(key)]
    if extra:
        text += '\n' + '\n'.join(extra)
    if not characters:
        return text
    try:
        return fal_media.figure_prompt(text, characters, 'fal', stages)
    except fal_media.FalError as e:
        raise CutplanError(str(e)) from None


def _price(plan, shot, model, params):
    for value, source in ((shot.get('price_usd'), 'Angabe in der Einstellung'),
                          (plan.get('price_usd'), 'Angabe im Plan')):
        if value is not None:
            return Decimal(str(value)), source
    found = pricing.media_price('fal', model, params) if model else None
    return (found['amount'], found['source']) if found else (None, None)


def build(base, plan, shot, config=None, model=None, output=None):
    """Eine Einstellung → Medienfelder plus Preis; löst Figuren und Altersstufen auf (#801)."""
    config = config or _config(base)
    characters, stages = [], {}
    for entry in shot.get('characters') or []:
        item, stage = _character(config, entry)
        characters.append(item)
        if stage:
            stages[item['id']] = stage
    chosen_model = _model(plan, shot, model)
    params = _params(plan, shot)
    price, source = _price(plan, shot, chosen_model, params)
    return {
        'shot': shot,
        'fields': {
            'model': chosen_model,
            'prompt': _prompt(shot, characters, stages),
            'params': params or None,
            'seed': shot.get('seed'),
            'output': _output(plan, shot, output),
            'confirm': True,
            'price_usd': str(price) if price is not None else None,
            'cutplan': PATH,
            'shot': shot['id'],
            'chapter': plan.get('chapter'),
            'section': plan.get('section'),
            'sections': plan.get('sections'),
        },
        'price': price,
        'price_source': source,
    }


def _selected(plan, spec=None):
    shots = plan['shots']
    if not spec:
        return [s for s in shots if s.get('enabled', True)]
    wanted = [x.strip() for x in str(spec).split(',') if x.strip()]
    chosen, seen = [], set()
    for shot in shots:
        keys = {shot['id'], str(shot.get('number') or '')}
        if keys & set(wanted) and shot['id'] not in seen:
            chosen.append(shot)
            seen.add(shot['id'])
    missing = [w for w in wanted if not any(w in {s['id'], str(s.get('number') or '')} for s in chosen)]
    if missing:
        raise CutplanError(f'Einstellung nicht gefunden: {", ".join(missing)}')
    return chosen


def _job_for(all_jobs, shot_id):
    for job in all_jobs:
        media = job['data'].get('media') or {}
        if job['type'] == 'media' and media.get('cutplan') == PATH and media.get('shot') == shot_id:
            return job
    return None


def _meta(base, outdir):
    p = Path(base) / outdir / 'media.yml'
    if not p.is_file():
        return {}
    try:
        data = yaml.safe_load(p.read_text(encoding='utf-8'))
    except (OSError, yaml.YAMLError):
        return {}
    return data if isinstance(data, dict) else {}


def _budget(base, config):
    row = next((r for r in limits.evaluate(Path(base), config) if r['key'] == 'ai_budget'), None)
    return f'KI-Budget: {row["text"]}' if row else ''


def produce(base, shots=None, confirm=False, force=False, model=None, output=None, as_json=False):
    plan = _read(base)
    config = _config(base)
    selected = _selected(plan, shots)
    existing = jobs.jobs(base, config)
    built = []
    for shot in selected:
        item = build(base, plan, shot, config, model, output)
        job = _job_for(existing, shot['id'])
        done = _meta(base, item['fields']['output'])
        item['skip'] = None
        if not force:
            if job:
                item['skip'] = f'läuft bereits als {job["path"].name}'
            elif done:
                item['skip'] = 'Ergebnis liegt schon vor'
        built.append(item)
    todo = [b for b in built if not b['skip']]
    known = sum((b['price'] for b in todo if b['price'] is not None), Decimal('0'))
    unknown = sum(1 for b in todo if b['price'] is None)
    if as_json:
        print(json.dumps([{'shot': b['shot']['id'], 'output': b['fields']['output'], 'model': b['fields']['model'],
                           'price_usd': str(b['price']) if b['price'] is not None else None,
                           'price_source': b['price_source'], 'skip': b['skip'], 'prompt': b['fields']['prompt']}
                          for b in built], ensure_ascii=False, indent=1))
    else:
        print(f'Schnittplan {plan["id"]}: {len(selected)} Einstellung(en)')
        for b in built:
            shot, price = b['shot'], b['price']
            line = (f'  {shot["id"]}  {shot.get("number", "")}  {b["fields"]["output"]}  '
                    f'{b["fields"]["model"] or "Modellvorgabe"}  '
                    + (f'{price} USD' if price is not None else 'Preis unbekannt'))
            if b['skip']:
                line += f'  [{b["skip"]}]'
            print(line)
        print(f'Geschätzt: {known} USD' + (f', {unknown} ohne Preis' if unknown else ''))
        budget = _budget(base, config)
        if budget:
            print(budget)
    if not confirm:
        print('Nichts eingereiht: mit --confirm bestätigen (eine Bestätigung für den ganzen Lauf).')
        return 0
    for b in todo:
        try:
            jobs.enqueue(base, 'media', fields=b['fields'], confirm_low_budget=True, requested_by='cutplan')
        except (research.ResearchError, ValueError) as e:
            raise CutplanError(str(e)) from None
    print(f'{len(todo)} Auftrag/Aufträge eingereiht; die Warteschlange sendet jeden genau einmal.')
    return 0


def status(base, as_json=False):
    plan = _read(base)
    config = _config(base)
    all_jobs = jobs.jobs(base, config)
    rows = []
    for shot in plan['shots']:
        outdir = _output(plan, shot)
        meta = _meta(base, outdir)
        job = _job_for(all_jobs, shot['id'])
        media = (job['data'].get('media') or {}) if job else {}
        submitted = (job['data'].get('submitted') or {}) if job else {}
        if meta:
            state = 'fertig'
        elif job:
            state = {'failed': 'fehlgeschlagen', 'waiting_budget': 'wartet auf Bestätigung (Budget)'}.get(job['state'])
            state = state or ('läuft' if submitted.get('request_id') else 'wartet')
        else:
            state = 'offen'
        rows.append({'id': shot['id'], 'number': shot.get('number'), 'state': state, 'output': outdir,
                     'model': meta.get('model') or media.get('model'), 'seed': meta.get('seed', media.get('seed')),
                     'request_id': meta.get('request_id') or submitted.get('request_id'),
                     'files': meta.get('files') or [], 'error': (job['data'].get('error') if job else None)})
    if as_json:
        print(json.dumps(rows, ensure_ascii=False, indent=1))
        return 0
    print(f'Schnittplan {plan["id"]}:')
    for r in rows:
        extra = f'  {r["model"] or "Modellvorgabe"}'
        if r['seed'] is not None:
            extra += f'  Seed {r["seed"]}'
        if r['request_id']:
            extra += f'  {r["request_id"]}'
        print(f'  {r["id"]}  {r["state"]}  {r["output"]}{extra}')
        for f in r['files']:
            print(f'      {f}')
        if r['error']:
            print(f'      Fehler: {r["error"]}')
    return 0


def semantic_errors(base, config, data):
    p = path(base)
    errors = []
    ids = [s['id'] for s in data['shots']]
    errors += [f'{p}: Einstellung doppelt: {i}' for i in sorted({i for i in ids if ids.count(i) > 1})]
    for shot in data['shots']:
        for entry in shot.get('characters') or []:
            try:
                _character(config, entry)
            except CutplanError as e:
                errors.append(f'{p}: {shot["id"]}: {e}')
        try:
            _output(data, shot)
        except CutplanError as e:
            errors.append(f'{p}: {shot["id"]}: {e}')
    return errors


def problems(base, config=None):
    try:
        data = _read(base)
    except CutplanError as e:
        return [str(e)]
    return semantic_errors(base, config or _config(base), data)


def load_plan(base):
    data = _read(base)
    errors = semantic_errors(base, _config(base), data)
    if errors:
        raise CutplanError('; '.join(errors))
    return data


def main(argv=None):
    parser = argparse.ArgumentParser(description='Schnittplan in fal-Medienaufträge umsetzen (#802).')
    parser.add_argument('base', nargs='?', default='.')
    sub = parser.add_subparsers(dest='cmd', required=True)
    show = sub.add_parser('show')
    show.add_argument('--json', action='store_true')
    sub.add_parser('validate')
    prod = sub.add_parser('produce')
    prod.add_argument('--shots', help='nur diese Einstellungen (IDs oder Nummern, mit Komma)')
    prod.add_argument('--confirm', action='store_true', help='den ganzen Lauf ausdrücklich bestätigen')
    prod.add_argument('--force', action='store_true', help='auch bei laufendem Auftrag oder vorhandenem Ergebnis')
    prod.add_argument('--model', help='Modell für alle Einstellungen')
    prod.add_argument('--output', help='Zielordner für alle Einstellungen')
    prod.add_argument('--json', action='store_true')
    st = sub.add_parser('status')
    st.add_argument('--json', action='store_true')
    args = parser.parse_args(argv)
    try:
        if args.cmd == 'show':
            plan = load_plan(args.base)
            if args.json:
                print(json.dumps(plan, ensure_ascii=False, indent=1))
            else:
                print(yaml.safe_dump(plan, allow_unicode=True, sort_keys=False), end='')
            return 0
        if args.cmd == 'validate':
            plan = load_plan(args.base)
            print(f'Schnittplan {plan["id"]}: {len(plan["shots"])} Einstellung(en), in Ordnung.')
            return 0
        if args.cmd == 'produce':
            return produce(args.base, args.shots, args.confirm, args.force, args.model, args.output, args.json)
        return status(args.base, args.json)
    except CutplanError as e:
        print(f'Fehler: {e}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
