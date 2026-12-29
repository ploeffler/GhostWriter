#!/usr/bin/env python3
"""Ideenwerkzeug (#1683): Vorschläge für Wendungen, Konflikte und Szenen, nur als Vorschlag.

Ein Werkzeug, mehrere Bereiche. Ein Bereich ist ein Eintrag in `AREAS` (siehe `register`): er sagt, was das Ziel ist
(Abschnitt, Buch …), wie der Kontext entsteht, was die KI liefern soll und wie eine gewählte Idee übernommen wird.
Das Gerüst (Kostenvoranschlag, Lauf, Auswahl, Ablage) ist für alle Bereiche gleich; ein neuer Bereich kommt dazu,
ohne dieses Gerüst zu ändern.

Bereiche heute:
  handlung    Was-wäre-wenn: Wendungen für das ganze Buch mit Folgen, geprüft gegen Zeitleiste und Widersprüche
              (#1683, Q599, `scripts/ideen_handlung.py`); Übernahme als Vormerkung in `story/handlung-ideen.yml`
  abschnitt   5 bis 10 Vorschläge für Wendungen, Konflikte und Szenen eines Abschnitts (#1683, Q597);
              Übernahme als Brainstorming-Lauf des Abschnitts (`<kapitel>/brainstorming/<abschnitt>/run-NNN.md`)

  figuren_orte  neue Figuren, Orte und Namen für das ganze Buch (#1683, Q598, `scripts/ideen_figuren_orte.py`);
              Übernahme über `characters.py` bzw. `story/places.yml`, Orte nie mit erfundener Koordinate

Aufruf:
  python scripts/ideen.py <buch> areas
  python scripts/ideen.py <buch> plan <bereich> <ziel> [--json]       Kosten vorher und was gesendet würde; es wird nichts gesendet
  python scripts/ideen.py <buch> run <bereich> <ziel> [--json]        Vorschläge erzeugen (legt nur analysis/ideen/ an)
  python scripts/ideen.py <buch> latest <bereich> [--json]            jüngster offener Lauf
  python scripts/ideen.py <buch> apply <bereich> <lauf> <auswahl>     Auswahl (JSON-Datei oder -Text) übernehmen

Auswahl: [{"index": 0, "action": "uebernehmen"}, {"index": 2, "action": "abwandeln", "value": "…"},
          {"index": 3, "action": "verwerfen"}]. Nicht genannte Ideen bleiben unberührt (weder übernommen noch verworfen).

Regeln: Nichts wird ohne Auswahl gespeichert. Kontext sind Buchprofil, Figuren, Stilprofil und Standardstimme, bei Serien
das „Was bisher geschah“ der Vorbände und Serienwissen **nur bis zum Band des Buchs** (Spoilerschutz, #1627); Serienwissen
ist ein fremdes Sachbuch und wird sinngemäß genutzt, nie wörtlich übernommen. Kosten stehen vor dem Lauf fest und werden
nach dem Lauf in costs/project.yml verbucht.
"""
import argparse
import datetime
import json
import re
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import analyze  # noqa: E402
from render_view import load, section_file  # noqa: E402

AREAS = {}
MAX_IDEAS = 10
ACTIONS = ('uebernehmen', 'abwandeln', 'verwerfen')
KNOWLEDGE_HITS = 3
KNOWLEDGE_CHARS = 700
MANUSCRIPT_TAIL = 1200


def register(name, label, system, context, apply, output_tokens=1500, target_label='Abschnitt', verify=None):
    """Bereich eintragen. context(base, config, target) → (Markdown, Hinweise); apply(base, config, data, picks) → [Dateien],
    wobei picks [{index, idea, action, value}] die geprüfte Auswahl ist (übernehmen, abwandeln, verwerfen).
    verify(answer, base, config) → (ideen, verworfen) prüft die KI-Antwort; ohne Angabe gilt verify_ideas (Titel und Text)."""
    AREAS[name] = {'name': name, 'label': label, 'system': system, 'context': context, 'apply': apply,
                   'output_tokens': output_tokens, 'target_label': target_label,
                   'verify': verify or (lambda answer, base, config: verify_ideas(answer))}


def area_of(name):
    if name not in AREAS:
        raise SystemExit(f'unbekannter Bereich {name} (möglich: {", ".join(AREAS)})')
    return AREAS[name]


# ---------- Kontext ----------

def style_context(base, config):
    """Stilprofil des Buchs (style), sonst die Standardstimme (voice); Vorrang wie in START.md."""
    fields = ('perspective', 'tense', 'address', 'register', 'tone', 'features')
    de = analyze.STYLE_DE
    style = {k: config['style'][k] for k in fields if (config.get('style') or {}).get(k)}
    source = 'Stilprofil des Buchs'
    if not style:
        try:
            import assistant
            voice = (assistant.load(base) or {}).get('voice') or {}
        except Exception:   # noqa: BLE001
            voice = {}
        style = {k: voice[k] for k in fields if voice.get(k)}
        source = 'Standardstimme'
        text = str(voice.get('text') or '').strip()
        if text:
            style['_text'] = text
    if not style:
        return ''
    lines = [f'## Stil ({source})', '']
    for k in fields:
        if style.get(k):
            v = style[k]
            lines.append(f'- {de[k]}: {v if isinstance(v, str) else ", ".join(v)}')
    if style.get('_text'):
        lines.append(f'- Beschreibung: {style["_text"]}')
    return '\n'.join(lines) + '\n'


def profile_context(config):
    p = config.get('project') or {}
    rows = [('Titel', p.get('title')), ('Untertitel', p.get('subtitle')), ('Buchart', p.get('book_type')),
            ('Zielgruppe', p.get('target_audience')), ('Kurzbeschreibung', p.get('description_short') or p.get('description'))]
    rows = [f'- {k}: {v}' for k, v in rows if v]
    return '## Buchprofil\n\n' + '\n'.join(rows) + '\n' if rows else ''


def series_context(base, config, query, notes):
    """„Was bisher geschah“ und Serienwissen bis zum Band dieses Buchs (Spoilerschutz). Fehlendes ist kein Fehler."""
    try:
        import series
        import series_knowledge as sk
        src = series.source(base)
        if src is None:
            return ''
        all_series = series.load_all(base, src)
        s, volume = series.of(all_series, series.branch_of(base))
    except Exception:   # noqa: BLE001
        return ''
    if not s:
        return ''
    out = []
    try:
        out.append(series.continuity_context(base))
    except Exception:   # noqa: BLE001
        pass
    try:
        _, sections, _ = sk.load(base, s['id'])
        shown = sk.scope(sections, volume)[0]
        terms = [t for t in dict.fromkeys(re.findall(r'[\wäöüÄÖÜß]{5,}', query.casefold()))]
        scored = sorted(((sum((x['title'] + ' ' + x['text']).casefold().count(t) for t in terms), x) for x in shown),
                        key=lambda r: -r[0])
        hits = [x for n, x in scored if n > 0][:KNOWLEDGE_HITS]
        later = len(sections) - len(shown)
        if hits:
            out += ['## Serienwissen (fremdes Sachbuch: nur sinngemäß nutzen, nichts wörtlich übernehmen)', '']
            for x in hits:
                out.append(f'- {x["title"]} ({x["path"]}): {sk.snippet(x["text"], terms)[:KNOWLEDGE_CHARS]}')
            out.append('')
        if later:
            notes.append(f'Spoilerschutz: {later} Abschnitte späterer Bände nicht geladen (Serienwissen bis Band {volume}).')
    except Exception:   # noqa: BLE001
        pass
    return '\n'.join(x for x in out if x)


# ---------- Bereich Abschnitt ----------

SECTION_SYSTEM = """Du bist Ideengeber für ein Buch. Du bekommst Buchprofil, Stil, Figuren und Ziel sowie Kurzbeschreibung eines Abschnitts.
Schlage 5 bis 10 Ideen für Wendungen, Konflikte und Szenen dieses Abschnitts vor. Antworte nur als JSON:
{"ideas": [{"title": "kurzer Titel", "kind": "wendung|konflikt|szene", "text": "ein bis drei Sätze: was geschieht und warum es trägt"}]}
Regeln: Es sind Vorschläge, keine Entscheidungen; nichts als Tatsache aus dem Buch ausgeben. Passend zu Ziel, Figuren und Stil,
ohne Widerspruch zu den genannten Figuren und Vorbänden. Das Serienwissen ist ein fremdes Sachbuch: nur sinngemäß nutzen,
nichts wörtlich übernehmen, nichts aus Bänden nach diesem Buch. Keine Texte anderer Autoren, kein Pathos, keine Floskeln."""


def section_target(base, config, key):
    """(Kapitel, Abschnitt) zu `N.M` oder `sec-…`."""
    for ci, ch in enumerate(config['structure']['chapters'], start=1):
        for si, sec in enumerate(ch['sections'], start=1):
            if key in (sec['id'], f'{ci}.{si}'):
                return ch, sec
    raise SystemExit(f'Abschnitt „{key}“ nicht gefunden (N.M oder sec-…)')


def section_context(base, config, key):
    ch, sec = section_target(base, config, key)
    head, goal, summary, manuscript = section_file(base, sec)
    notes = []
    parts = [profile_context(config), style_context(base, config)]
    lines = [f'## Abschnitt {sec.get("title") or sec["id"]}', '', f'- Ziel: {goal or "noch nicht beschrieben"}',
             f'- Kurzbeschreibung: {summary or "noch nicht beschrieben"}']
    parts.append('\n'.join(lines) + '\n')
    if manuscript and manuscript != 'Noch nicht begonnen.':
        parts.append(f'## Bisheriger Text (Ende, höchstens {MANUSCRIPT_TAIL} Zeichen)\n\n' + ' '.join(manuscript[-MANUSCRIPT_TAIL:].split()) + '\n')
    try:
        import characters
        parts.append(characters.context(base, sec['id']))
    except (SystemExit, Exception):   # noqa: BLE001
        pass
    parts.append(series_context(base, config, f'{goal} {summary}', notes))
    parts.append('## Regeln gegen KI-typische Muster\n\n' + (analyze.ai_patterns_prompt(config) or ''))
    return '\n'.join(p for p in parts if p).strip() + '\n', notes


def next_run_file(folder):
    n = max([int(m.group(1)) for f in folder.glob('run-*.md') if (m := re.fullmatch(r'run-(\d+)\.md', f.name))] or [0]) + 1
    return n, folder / f'run-{n:03d}.md'


def section_apply(base, config, data, picks):
    """Gewählte Ideen als Brainstorming-Lauf des Abschnitts ablegen."""
    ch, sec = section_target(base, config, data['target'])
    _, goal, summary, _ = section_file(base, sec)
    folder = Path(base) / ch['path'] / 'brainstorming' / sec['id']
    folder.mkdir(parents=True, exist_ok=True)
    n, path = next_run_file(folder)
    head = {'id': f'run-{n:03d}', 'type': 'brainstorming', 'section_id': sec['id'], 'status': 'completed',
            'date': str(data.get('created_at') or '')[:10] or datetime.date.today().isoformat(),
            'provider': data.get('provider') or '', 'model': data.get('model') or '', 'tool': f'ideen/{data["run"]}'}
    chosen = [p for p in picks if p['action'] in ('uebernehmen', 'abwandeln')]
    dropped = [p for p in picks if p['action'] == 'verwerfen']

    def line(p):
        i = p['idea']
        return f'- **{i["title"]}** ({i.get("kind") or "Idee"}): {p["value"] if p["action"] == "abwandeln" else i["text"]}'

    body = ['# Brainstorminglauf ' + f'{n:03d}', '', '## Ausgangsfrage', '',
            f'Ideen für Wendungen, Konflikte und Szenen. Ziel: {goal or "offen"}. Kurzbeschreibung: {summary or "offen"}.', '',
            '## Ideen und Perspektiven', ''] + [f'- **{i["title"]}**: {i["text"]}' for i in data['ideas']] + [
            '', '## Mögliche Argumentationslinien', '', '## Beispiele und Analogien', '', '## Offene Fragen', '',
            '## Ausgewählte Ergebnisse', ''] + ([line(p) for p in chosen] or ['*keine*']) + ['', '## Verworfene Ansätze', ''] + (
            [f'- {p["idea"]["title"]}' for p in dropped] or ['*keine*'])
    path.write_text('---\n' + yaml.safe_dump(head, allow_unicode=True, sort_keys=False) + '---\n\n' + '\n'.join(body) + '\n',
                    encoding='utf-8')
    return [str(path.relative_to(base))]


register('abschnitt', 'Abschnitt', SECTION_SYSTEM, section_context, section_apply)


# ---------- Gerüst: Kosten, Lauf, Auswahl ----------

def folder_of(base, area):
    return Path(base) / 'analysis' / 'ideen' / area


def context_parts(context):
    """Überschriften des tatsächlich gebauten Kontexts: genau das geht an den KI-Dienst."""
    return [line[3:].strip() for line in context.splitlines() if line.startswith('## ')]


def sends_text(parts):
    return ('An den KI-Dienst gehen (aus dem gebauten Kontext): ' + '; '.join(parts) + '. Kein ganzes Buch.') if parts else 'Es geht kein Kontext an den KI-Dienst.'


def plan(base, area, target):
    """Kostenvoranschlag vor dem Lauf; sendet nichts."""
    spec = area_of(area)
    _, config = load(base)
    s = analyze.settings(config)
    context, notes = spec['context'](Path(base), config, target)
    tin = int((len(context) + len(spec['system'])) / analyze.CHARS_PER_TOKEN)
    tout = spec['output_tokens']
    parts = context_parts(context)
    cost = None
    if s.get('price_input_per_mtok') is not None and s.get('price_output_per_mtok') is not None:
        cost = round(tin / 1e6 * float(s['price_input_per_mtok']) + tout / 1e6 * float(s['price_output_per_mtok']), 2)
    return {'area': area, 'label': spec['label'], 'target': target, 'chars': len(context), 'input_tokens': tin,
            'output_tokens': tout, 'cost_estimate': cost, 'notes': notes, 'parts': parts, 'sends': sends_text(parts)}


def verify_ideas(answer):
    """Nur Ideen mit Titel und Text; höchstens MAX_IDEAS. → (ideen, verworfen)"""
    ideas, dropped = [], 0
    for i in (answer or {}).get('ideas') or []:
        title = str((i or {}).get('title') or '').strip() if isinstance(i, dict) else ''
        text = str(i.get('text') or '').strip() if isinstance(i, dict) else ''
        if title and text and len(ideas) < MAX_IDEAS:
            ideas.append({'title': title, 'kind': str(i.get('kind') or '').strip(), 'text': text})
        else:
            dropped += 1
    return ideas, dropped


def run(base, area, target, now=None):
    base = Path(base)
    spec = area_of(area)
    _, config = load(base)
    s = analyze.settings(config)
    now = now or datetime.datetime.now().astimezone().isoformat(timespec='seconds')
    context, notes = spec['context'](base, config, target)
    provider, key = analyze.pick_provider(s)
    model = s.get('model') or analyze.PROVIDERS[provider]['model']
    text, tin, tout = analyze.call_llm(provider, key, model, spec['system'], context, 'ideen')
    ideas, dropped = spec['verify'](analyze.parse_json(text), base, config)
    if not ideas:
        raise SystemExit('Die KI hat keine brauchbaren Ideen geliefert; nichts gespeichert.')
    folder = folder_of(base, area)
    folder.mkdir(parents=True, exist_ok=True)
    nums = [int(m.group(1)) for f in folder.glob('run-*.json') if (m := re.fullmatch(r'run-(\d+)\.json', f.name))]
    run_id = f'run-{max(nums or [0]) + 1:03d}'
    data = {'area': area, 'target': target, 'run': run_id, 'created_at': now, 'provider': provider, 'model': model,
            'ideas': ideas, 'dropped': dropped, 'notes': notes, 'input_tokens': tin, 'output_tokens': tout}
    (folder / f'{run_id}.json').write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    entry = analyze.cost_entry(s, provider, model, run_id, tin, tout, now, 1, f'Ideenwerkzeug {spec["label"]}', f'ideen-{area}')
    entry['activity_type'] = 'brainstorming'
    entry['note'] = f'Ideenwerkzeug, Bereich {spec["label"]} (Vorschläge)'
    cpath = base / 'costs' / 'project.yml'
    cpath.parent.mkdir(exist_ok=True)
    costs = (yaml.safe_load(cpath.read_text(encoding='utf-8')) or {}) if cpath.is_file() else {'scope': 'project'}
    costs['entries'] = (costs.get('entries') or []) + [entry]
    cpath.write_text(yaml.safe_dump(costs, allow_unicode=True, sort_keys=False, width=10**6), encoding='utf-8')
    return data


def applied_file(base, area):
    return folder_of(base, area) / 'applied.yml'


def latest(base, area):
    area_of(area)
    done = set(((yaml.safe_load(applied_file(base, area).read_text(encoding='utf-8')) or {}).get('runs') or {})
               if applied_file(base, area).is_file() else ())
    runs = sorted(p for p in folder_of(base, area).glob('run-[0-9][0-9][0-9].json') if p.stem not in done)
    return json.loads(runs[-1].read_text(encoding='utf-8')) if runs else None


def apply(base, area, run_id, choices):
    """Auswahl übernehmen. Übernommen wird nur, was ausdrücklich gewählt ist. → [geänderte Dateien]"""
    base = Path(base)
    spec = area_of(area)
    data = json.loads((folder_of(base, area) / f'{run_id}.json').read_text(encoding='utf-8'))
    picks = []
    for c in choices:
        action = str(c.get('action') or '')
        if action not in ACTIONS:
            raise SystemExit(f'action muss eine von {", ".join(ACTIONS)} sein')
        idx = int(c['index'])
        if not 0 <= idx < len(data['ideas']):
            raise SystemExit(f'Idee {idx} gibt es nicht')
        value = str(c.get('value') or '').strip()
        if action == 'abwandeln' and not value:
            raise SystemExit('abwandeln braucht den geänderten Text (value)')
        picks.append({'index': idx, 'idea': data['ideas'][idx], 'action': action, 'value': value})
    _, config = load(base)
    changed = spec['apply'](base, config, data, picks) if picks else []
    af = applied_file(base, area)
    af.parent.mkdir(parents=True, exist_ok=True)
    done = (yaml.safe_load(af.read_text(encoding='utf-8')) or {}) if af.is_file() else {}
    done.setdefault('runs', {})[run_id] = {'applied_at': datetime.datetime.now().astimezone().isoformat(timespec='seconds'),
                                           'taken': sum(1 for p in picks if p['action'] != 'verwerfen'),
                                           'discarded': sum(1 for p in picks if p['action'] == 'verwerfen')}
    af.write_text(yaml.safe_dump(done, allow_unicode=True, sort_keys=False), encoding='utf-8')
    return changed


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('project')
    ap.add_argument('cmd', choices=['areas', 'plan', 'run', 'latest', 'apply'])
    ap.add_argument('args', nargs='*')
    ap.add_argument('--json', action='store_true')
    a = ap.parse_intermixed_args(argv[1:])
    base = Path(a.project)
    if a.cmd == 'areas':
        for k, v in AREAS.items():
            print(f'{k}: {v["label"]} (Ziel: {v["target_label"]})')
        return 0
    if not a.args:
        ap.error('Bereich fehlt')
    area = a.args[0]
    if a.cmd == 'latest':
        head = latest(base, area)
        print(json.dumps(head, ensure_ascii=False) if a.json else (f'{head["run"]}: {len(head["ideas"])} Ideen' if head else 'keiner offen'))
        return 0
    if a.cmd == 'apply':
        if len(a.args) < 3:
            ap.error('apply braucht Bereich, Lauf und Auswahl')
        raw = a.args[2]
        choices = json.loads(Path(raw).read_text(encoding='utf-8') if Path(raw).is_file() else raw)
        changed = apply(base, area, a.args[1], choices.get('choices', []) if isinstance(choices, dict) else choices)
        print(f'✓ {len(changed)} Dateien geändert, {a.args[1]} als erledigt vermerkt')
        for c in changed:
            print(f'  {c}')
        return 0
    if len(a.args) < 2:
        ap.error('Ziel fehlt')
    if a.cmd == 'plan':
        p = plan(base, area, a.args[1])
        if a.json:
            print(json.dumps(p, ensure_ascii=False, indent=1))
        else:
            cost = f'{p["cost_estimate"]:.2f} €'.replace('.', ',') if p['cost_estimate'] is not None else 'ohne Preisangabe nicht schätzbar'
            print(f'Ideen ({p["label"]}, {p["target"]}): etwa {p["input_tokens"]} Tokens Eingabe, {p["output_tokens"]} Ausgabe, Kosten {cost}.')
            print(p['sends'])
            for n in p['notes']:
                print(n)
        return 0
    data = run(base, area, a.args[1])
    print(json.dumps(data, ensure_ascii=False, indent=1) if a.json else
          f'✓ {data["run"]}: {len(data["ideas"])} Ideen als Vorschlag, nichts übernommen')
    for n in data['notes']:
        print(n)
    return 0


# Weitere Bereiche liegen in eigenen Dateien und tragen sich beim Import ein (Q598, Q599).
sys.modules.setdefault('ideen', sys.modules[__name__])   # auch beim Start als Skript gilt dieses Modul
import ideen_figuren_orte  # noqa: E402,F401
import ideen_handlung  # noqa: E402,F401

if __name__ == '__main__':
    sys.exit(main(sys.argv))
