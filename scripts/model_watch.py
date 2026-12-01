#!/usr/bin/env python3
"""Modellrecherche ohne KI (#797, Weg A): Preise, Modelle und Abkündigungen aus öffentlichen Katalogen mit providers.yml abgleichen.

Aufruf (läuft in .github/workflows/model-watch.yml am 1. und 15. des Monats und von Hand, nur im Hauptrepository):
  python scripts/model_watch.py [--root .] [--apply] [--report-out bericht.md] [--json-out ergebnis.json] [--today JJJJ-MM-TT]

Kataloge (öffentlich, ohne Schlüssel, nur lesend): OpenRouter /api/v1/models, LiteLLM model_prices_and_context_window.json,
models.dev api.json. Verglichen werden je Eintrag in `providers.yml`:
  prices.<anbieter>.<modell>           Eingabe-/Ausgabepreis je 1 Mio. Tokens
  model_defaults.<anbieter>.<aufgabe>  Abschaltdatum (`retire_at`) und ob das Vorgabemodell in einem Katalog noch vorkommt

Regeln:
  - Eine Abweichung gilt als belegt, wenn mindestens zwei Kataloge denselben neuen Wert nennen (Toleranz 1 %). Nur belegte Preise
    schreibt --apply in providers.yml (Zeile für Zeile, Kommentare bleiben). `checked_at` ändert der Lauf nie: Er hat nicht
    die Anbieterseite gelesen. Das Bestätigen dort übernehmen die Aufgaben „Fehler ordnen“ und „Fehler beheben“ (#660).
  - Alles andere (Wert nur in einem Katalog, Abschaltdaten, fehlendes Modell, widersprüchliche Kataloge) steht nur im Bericht.
  - Dringlich ist: ein Vorgabemodell, das laut Katalog in weniger als 90 Tagen abgeschaltet wird (oder schon ist), oder Kataloge,
    die sich bei einem Wert widersprechen. Dafür legt der Workflow ein Issue an (vorher Suche nach einem offenen).
  - Nie ein Vorgabemodell umstellen, nie mergen, keine Secret-Werte. Ohne Netz bzw. bei einem fehlenden Katalog läuft der Rest weiter.
"""
import argparse
import datetime
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
SOURCES = {
    'openrouter': 'https://openrouter.ai/api/v1/models',
    'litellm': 'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json',
    'models.dev': 'https://models.dev/api.json',
}
TOLERANCE = 0.01
URGENT_DAYS = 90
USER_AGENT = 'GhostWriter-model-watch (+https://github.com/ploeffler/GhostWriter)'


def fetch_json(url, timeout=60):
    req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT, 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode('utf-8'))


def _num(v):
    try:
        n = float(v)
    except (TypeError, ValueError):
        return None
    return n if n > 0 else None


def _date(v):
    m = re.match(r'(\d{4}-\d{2}-\d{2})', str(v or ''))
    return m.group(1) if m else None


def lookup(source, data, provider, model):
    """{'input','output' (USD je 1 Mio. Tokens), 'retire'} eines Modells im Katalog oder None, wenn es dort fehlt."""
    if source == 'openrouter':
        wanted = {model} if provider == 'openrouter' else {f'{provider}/{model}'}
        for m in (data or {}).get('data') or []:
            if m.get('id') in wanted:
                pr = m.get('pricing') or {}
                p_in, p_out = _num(pr.get('prompt')), _num(pr.get('completion'))
                return {'input': p_in * 1e6 if p_in else None, 'output': p_out * 1e6 if p_out else None,
                        'retire': _date(m.get('expiration_date'))}
        return None
    if source == 'litellm':
        for key in (model, f'{provider}/{model}'):
            m = (data or {}).get(key)
            if isinstance(m, dict):
                p_in, p_out = _num(m.get('input_cost_per_token')), _num(m.get('output_cost_per_token'))
                return {'input': p_in * 1e6 if p_in else None, 'output': p_out * 1e6 if p_out else None,
                        'retire': _date(m.get('deprecation_date'))}
        return None
    if source == 'models.dev':
        m = (((data or {}).get(provider) or {}).get('models') or {}).get(model)
        if isinstance(m, dict):
            cost = m.get('cost') or {}
            return {'input': _num(cost.get('input')), 'output': _num(cost.get('output')),
                    'retire': _date(m.get('deprecation_date') or m.get('sunset_date'))}
        return None
    return None


def close(a, b):
    return abs(a - b) <= TOLERANCE * max(abs(a), abs(b))


def agree(values):
    """Wert, den mindestens zwei Kataloge nennen (Toleranz 1 %), sonst None. values = [(quelle, zahl)]."""
    for i, (_, a) in enumerate(values):
        same = [s for s, b in values if close(a, b)]
        if len(same) >= 2:
            return a, same
    return None


def fmt(n):
    return f'{n:.6g}'


def compare(catalog, catalogs, today):
    """Ergebnis: {'prices': [...], 'retire': [...], 'missing': [...], 'urgent': [...], 'sources': {name: ok}}."""
    out = {'prices': [], 'retire': [], 'missing': [], 'urgent': [], 'sources': {k: v is not None for k, v in catalogs.items()}}
    live = {k: v for k, v in catalogs.items() if v is not None}
    for pid, models in (catalog.get('prices') or {}).items():
        for model, e in (models or {}).items():
            if not isinstance(e, dict) or e.get('currency') != 'USD' or 'input_per_mtok' not in e:
                continue   # nur Standardpreise in USD; Medienmodelle (fal) und andere Währungen nicht
            found = {s: lookup(s, d, pid, model) for s, d in live.items()}
            found = {s: v for s, v in found.items() if v}
            if live and not found:
                out['missing'].append({'provider': pid, 'model': model, 'where': 'prices'})
                continue
            for field, key in (('input', 'input_per_mtok'), ('output', 'output_per_mtok')):
                have = _num(e.get(key))
                values = [(s, v[field]) for s, v in found.items() if v.get(field)]
                if have is None or not values or all(close(have, v) for _, v in values):
                    continue
                row = {'provider': pid, 'model': model, 'field': key, 'current': have,
                       'values': {s: v for s, v in values}, 'source': e.get('source') or ''}
                hit = agree(values)
                if hit and not close(have, hit[0]):
                    row['new'], row['agreed_by'] = hit[0], hit[1]
                    out['prices'].append(row)
                else:   # nur ein Katalog weicht ab oder die Kataloge widersprechen sich
                    row['conflict'] = len({round(v, 6) for _, v in values}) > 1 and not hit
                    out['prices'].append(row)
                    if row['conflict'] and not all(close(have, v) for _, v in values):
                        out['urgent'].append(f'Kataloge widersprechen sich bei {pid}/{model} ({key}); in providers.yml: {fmt(have)}')
    for pid, tasks in (catalog.get('model_defaults') or {}).items():
        for task, e in (tasks or {}).items():
            model = (e or {}).get('model')
            if not model:
                continue
            found = {s: lookup(s, d, pid, model) for s, d in live.items()}
            found = {s: v for s, v in found.items() if v}
            if live and not found and pid != 'fal':
                out['missing'].append({'provider': pid, 'model': model, 'where': f'model_defaults.{task}'})
            dates = {s: v['retire'] for s, v in found.items() if v.get('retire')}
            if not dates:
                continue
            earliest = min(dates.values())
            have = str((e or {}).get('retire_at') or '')
            if have != earliest:
                out['retire'].append({'provider': pid, 'task': task, 'model': model, 'current': have, 'catalogs': dates})
            try:
                days = (datetime.date.fromisoformat(earliest) - today).days
            except ValueError:
                continue
            if days < URGENT_DAYS:
                state = f'wird am {earliest} abgeschaltet' if days >= 0 else f'ist seit dem {earliest} abgeschaltet'
                out['urgent'].append(f'Das Vorgabemodell {model} ({pid}, {task}) {state} (Katalog: {", ".join(sorted(dates))})')
    return out


def apply_prices(path, rows):
    """Belegte Preise Zeile für Zeile in providers.yml schreiben; Kommentare und `checked_at` bleiben. Anzahl geänderter Werte."""
    text = Path(path).read_text(encoding='utf-8')
    lines, changed = text.split('\n'), 0
    for row in rows:
        if 'new' not in row:
            continue
        prices_at = next((i for i, l in enumerate(lines) if re.match(r'^prices:\s*(#.*)?$', l)), None)
        if prices_at is None:
            return changed
        provider_at = next((i for i in range(prices_at + 1, len(lines)) if re.match(rf'^  {re.escape(row["provider"])}:\s*(#.*)?$', lines[i])), None)
        if provider_at is None:
            continue
        for i in range(provider_at + 1, len(lines)):
            line = lines[i]
            if re.match(r'^\S', line) or re.match(r'^  [A-Za-z0-9_.-]+:\s*(#.*)?$', line):
                break
            if re.match(rf'^    {re.escape(row["model"])}:', line):
                pattern = rf'({re.escape(row["field"])}:\s*)[0-9.]+'
                new = re.sub(pattern, lambda m: m.group(1) + fmt(row['new']), line, count=1)
                if new != line:
                    lines[i], changed = new, changed + 1
                break
    if changed:
        Path(path).write_text('\n'.join(lines), encoding='utf-8')
    return changed


LINKS = {'anthropic': 'https://platform.claude.com/docs/en/about-claude/pricing',
         'openai': 'https://developers.openai.com/api/docs/pricing',
         'google': 'https://ai.google.dev/gemini-api/docs/pricing',
         'xai': 'https://docs.x.ai/developers/pricing',
         'perplexity': 'https://docs.perplexity.ai/docs/getting-started/pricing',
         'openrouter': 'https://openrouter.ai/models'}


def report(result, applied, today):
    out = [f'## Modellrecherche vom {today.isoformat()}', '',
           'Abgleich von `providers.yml` mit öffentlichen Katalogen, **ohne KI und ohne Blick auf die Anbieterseite**. '
           '`checked_at` ist nicht geändert: Werte vor dem Merge auf der Anbieterseite bestätigen („Fehler beheben“, #660).', '']
    out.append('Kataloge: ' + ', '.join(f'{k} {"✓" if ok else "✗ nicht erreichbar"}' for k, ok in result['sources'].items()))
    if result['urgent']:
        out += ['', '### Dringlich', ''] + [f'- {x}' for x in result['urgent']]
    belegt = [r for r in result['prices'] if 'new' in r]
    offen = [r for r in result['prices'] if 'new' not in r]
    if belegt:
        out += ['', f'### Preise: von mindestens zwei Katalogen belegt ({"geändert" if applied else "Vorschlag"})', '',
                '| Anbieter | Modell | Feld | providers.yml | neu | Kataloge | Anbieterseite |', '|---|---|---|---|---|---|---|']
        for r in belegt:
            out.append(f'| {r["provider"]} | `{r["model"]}` | {r["field"]} | {fmt(r["current"])} | **{fmt(r["new"])}** | '
                       f'{", ".join(r["agreed_by"])} | {r["source"] or LINKS.get(r["provider"], "")} |')
    if offen:
        out += ['', '### Preise: nur ein Katalog oder widersprüchlich (nicht geändert)', '',
                '| Anbieter | Modell | Feld | providers.yml | Katalogwerte | Anbieterseite |', '|---|---|---|---|---|---|']
        for r in offen:
            vals = ', '.join(f'{s}: {fmt(v)}' for s, v in r['values'].items())
            out.append(f'| {r["provider"]} | `{r["model"]}` | {r["field"]} | {fmt(r["current"])} | {vals} | {r["source"] or LINKS.get(r["provider"], "")} |')
    if result['retire']:
        out += ['', '### Abschaltdaten laut Katalog (nicht geändert)', '', '| Anbieter | Aufgabe | Modell | `retire_at` | Katalog |', '|---|---|---|---|---|']
        for r in result['retire']:
            out.append(f'| {r["provider"]} | {r["task"]} | `{r["model"]}` | {r["current"] or "–"} | '
                       + ', '.join(f'{s}: {d}' for s, d in r['catalogs'].items()) + ' |')
    if result['missing']:
        out += ['', '### In keinem Katalog gefunden (nur Hinweis)', ''] + [
            f'- `{r["model"]}` ({r["provider"]}, {r["where"]})' for r in result['missing']]
    if not (result['prices'] or result['retire'] or result['missing'] or result['urgent']):
        out += ['', 'Keine Abweichungen.']
    return '\n'.join(out) + '\n'


def run(root=ROOT, apply=False, today=None, fetch=fetch_json):
    today = today or datetime.date.today()
    catalog = yaml.safe_load((Path(root) / 'providers.yml').read_text(encoding='utf-8')) or {}
    catalogs = {}
    for name, url in SOURCES.items():
        try:
            catalogs[name] = fetch(url)
        except Exception:   # noqa: BLE001 – ein fehlender Katalog stoppt den Lauf nicht
            catalogs[name] = None
    result = compare(catalog, catalogs, today)
    changed = apply_prices(Path(root) / 'providers.yml', result['prices']) if apply else 0
    result['changed'] = changed
    result['deviations'] = bool(result['prices'] or result['retire'] or result['urgent'])
    result['text'] = report(result, bool(apply), today)
    return result


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--root', default=str(ROOT))
    ap.add_argument('--apply', action='store_true', help='belegte Preise in providers.yml schreiben')
    ap.add_argument('--report-out')
    ap.add_argument('--json-out')
    ap.add_argument('--today')
    args = ap.parse_args(argv[1:])
    today = datetime.date.fromisoformat(args.today) if args.today else None
    result = run(args.root, args.apply, today)
    if args.report_out:
        Path(args.report_out).write_text(result['text'], encoding='utf-8')
    if args.json_out:
        Path(args.json_out).write_text(json.dumps({k: v for k, v in result.items() if k != 'text'}, ensure_ascii=False, indent=2), encoding='utf-8')
    print(result['text'])
    gh_out = os.environ.get('GITHUB_OUTPUT')
    if gh_out:
        with open(gh_out, 'a', encoding='utf-8') as f:
            f.write(f'changed={"true" if result["changed"] else "false"}\nurgent={"true" if result["urgent"] else "false"}\n'
                    f'deviations={"true" if result["deviations"] else "false"}\n')
    if summary := os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(summary, 'a', encoding='utf-8') as f:
            f.write(result['text'])
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
