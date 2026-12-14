#!/usr/bin/env python3
"""Schreibziele und Fortschritt aus Git (#656).

Ziele stehen optional in `ghostwriter.yml` unter `writing_goals`:
`words` (Gesamtziel), `deadline` (Zieltermin), `words_per_day`, `words_per_week`
und `label` (z. B. „Rohfassung“). Nichts davon ist Pflicht.

Der Fortschritt kommt aus den Commits auf den Manuskriptdateien: je Committag
werden Wörter und Abschnittsstände aus den Abschnittsdateien gelesen. Daraus
entstehen die kleine Verlaufskurve und das tatsächliche Tempo. Die Anzeige
rechnet den nötigen Rest bis zum Zieltermin erst beim Darstellen aus, damit
`library.json` nicht allein durch den Kalender veraltet.
"""
import datetime
import math
import re
import subprocess
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))

from render_view import manuscript_words  # noqa: E402

GOAL_KEYS = ('words', 'words_per_day', 'words_per_week', 'deadline', 'label')
LIMIT = 200


def goals(config):
    """Der Block `writing_goals` als einfaches Wörterbuch; ohne Block leer."""
    raw = (config or {}).get('writing_goals')
    if not isinstance(raw, dict):
        return {}
    out = {}
    for key in ('words', 'words_per_day', 'words_per_week'):
        if raw.get(key) is not None:
            out[key] = int(raw[key])
    if raw.get('deadline'):
        out['deadline'] = str(raw['deadline'])
    if raw.get('label'):
        out['label'] = str(raw['label']).strip()
    return out


def _section_paths(config):
    out = []
    for chapter in ((config or {}).get('structure') or {}).get('chapters') or []:
        for section in chapter.get('sections') or []:
            path = section.get('path')
            if path and path not in out:
                out.append(path)
    return out


def _git(*args, cwd=ROOT):
    return subprocess.run(['git', *args], cwd=cwd, capture_output=True, text=True).stdout


def _show(ref, path, cwd=ROOT):
    result = subprocess.run(['git', 'show', f'{ref}:{path}'], cwd=cwd, capture_output=True, text=True)
    return result.stdout if result.returncode == 0 else ''


def _split(text):
    """(Status, Manuskript) einer Abschnittsdatei; unlesbare Dateien zählen als offen."""
    match = re.match(r'---\n(.*?)\n---\n', text or '', re.S)
    try:
        head = yaml.safe_load(match.group(1)) if match else None
    except yaml.YAMLError:
        head = None
    status = str(head.get('status') or '') if isinstance(head, dict) else ''
    body = (text or '')[match.end():] if match else (text or '')
    manuscript = ('\n' + body).split('\n## Manuskript\n', 1)[1] if '\n## Manuskript\n' in '\n' + body else ''
    return status, manuscript


def _snapshot(texts):
    words = written = approved = 0
    for text in texts:
        status, manuscript = _split(text)
        count = manuscript_words(manuscript)
        words += count
        written += count > 0
        approved += status == 'approved'
    total = len(texts)
    return {'words': words, 'sections': {'total': total, 'open': total - written,
                                         'written': written, 'approved': approved}}


def _current_texts(base, config, ref=None, cwd=ROOT):
    paths = _section_paths(config)
    if ref:
        return [_show(ref, path, cwd) for path in paths]
    out = []
    for path in paths:
        try:
            out.append((Path(base) / path).read_text(encoding='utf-8'))
        except OSError:
            out.append('')
    return out


def _day(value):
    try:
        return datetime.date.fromisoformat(str(value))
    except ValueError:
        return None


def history(base, config, ref=None, cwd=ROOT, limit=LIMIT):
    """Je Committag ein Stand: {date, words, sections}. Refs werden ohne Worktree gelesen."""
    paths = _section_paths(config)
    if not paths:
        return []
    rev = ref or 'HEAD'
    log = _git('log', rev, '--reverse', '--format=%H%x09%cs', '--', *paths, cwd=cwd)
    last = {}
    for line in log.splitlines():
        if '\t' in line:
            commit, day = line.split('\t', 1)
            last[day] = commit
    points = []
    for day in sorted(last)[-limit:]:
        points.append({'date': day, **_snapshot([_show(last[day], path, cwd) for path in paths])})
    return points


def progress(base, config, ref=None, cwd=ROOT, today=None, limit=LIMIT):
    """Aktueller Stand und Verlauf eines Buchs; `ref` liest einen Branch statt der Arbeitsdateien."""
    current = _snapshot(_current_texts(base, config, ref, cwd))
    points = history(base, config, ref, cwd, limit)
    day = (today or datetime.date.today()).isoformat()
    if not points or points[-1]['words'] != current['words'] or points[-1]['sections'] != current['sections']:
        if points and points[-1]['date'] == day:
            points[-1] = {'date': day, **current}
        else:
            points.append({'date': day, **current})
        points = points[-limit:]
    return {'words': current['words'], 'sections': current['sections'], 'history': points,
            'goals': goals(config)}


def _number(value, language='de'):
    text = f'{int(round(value)):,}'
    return text.replace(',', '.') if language == 'de' else text


def _date_text(value, language='de'):
    day = _day(value)
    return day.strftime('%d.%m.%Y' if language == 'de' else '%Y-%m-%d') if day else ''


def _before(points, cutoff):
    earlier = [point for point in points if point['date'] <= cutoff.isoformat()]
    return earlier[-1] if earlier else (points[0] if points else None)


def summary(progress_data, today=None, language='de'):
    """Anzeigefertige Zahlen: Ziel, Rest, nötiges und tatsächliches Tempo."""
    data = progress_data or {}
    goals_data = data.get('goals') or {}
    words = int(data.get('words') or 0)
    points = sorted(data.get('history') or [], key=lambda point: point.get('date') or '')
    day = today or datetime.date.today()
    target = goals_data.get('words')
    deadline = _day(goals_data.get('deadline'))
    remaining = max(0, target - words) if target else None
    percent = min(100, round(100 * words / target)) if target else None

    week_ago = day - datetime.timedelta(days=7)
    month_ago = day - datetime.timedelta(days=28)
    base_week, base_month = _before(points, week_ago), _before(points, month_ago)
    actual_day = max(0, round((words - base_week['words']) / 7)) if base_week else 0
    actual_week = max(0, round((words - base_month['words']) / 4)) if base_month else 0

    days = (deadline - day).days if deadline else None
    needed_day = needed_week = None
    if remaining is not None and days is not None and days > 0:
        needed_day = math.ceil(remaining / days)
        needed_week = math.ceil(remaining / (days / 7))
    elif remaining is not None and days is not None:
        needed_day = remaining
    elif goals_data.get('words_per_day'):
        needed_day = goals_data['words_per_day']
        needed_week = needed_day * 7
    elif goals_data.get('words_per_week'):
        needed_week = goals_data['words_per_week']
        needed_day = math.ceil(needed_week / 7)

    if target and words >= target:
        state = 'done'
    elif deadline and days is not None and days < 0 and (remaining or 0) > 0:
        state = 'overdue'
    elif needed_day is not None and actual_day >= needed_day:
        state = 'on_track'
    elif needed_week is not None and actual_week >= needed_week:
        state = 'on_track'
    elif needed_day is not None or needed_week is not None:
        state = 'behind'
    elif target or deadline:
        state = 'open'
    else:
        state = 'none'
    states = {'done': 'Ziel erreicht', 'overdue': 'überfällig', 'on_track': 'im Plan',
              'behind': 'hinter dem Plan', 'open': 'Ziel offen', 'none': 'kein Ziel'}
    if language == 'en':
        states = {'done': 'goal reached', 'overdue': 'overdue', 'on_track': 'on track',
                  'behind': 'behind', 'open': 'goal open', 'none': 'no goal'}

    label = goals_data.get('label') or ('Schreibziel' if language == 'de' else 'Writing goal')
    pieces = []
    if target:
        pieces.append(f'{label}: {_number(target, language)} ' + ('Wörter' if language == 'de' else 'words')
                      + (f' bis {_date_text(goals_data.get("deadline"), language)}' if deadline else ''))
        if remaining is not None:
            pieces.append(('noch ' if language == 'de' else 'remaining ') + _number(remaining, language))
    elif deadline:
        pieces.append(f'{label} bis {_date_text(goals_data.get("deadline"), language)}')
    else:
        pieces.append(_number(words, language) + (' Wörter' if language == 'de' else ' words'))
    if needed_day is not None and state != 'overdue':
        pieces.append(('nötig ' if language == 'de' else 'needed ') + _number(needed_day, language)
                      + ('/Tag' if language == 'de' else '/day'))
    pieces.append(('aktuell ' if language == 'de' else 'current ') + _number(actual_day, language)
                  + ('/Tag' if language == 'de' else '/day'))
    if state == 'overdue':
        pieces.append(states[state])

    return {'text': ' · '.join(pieces), 'state': state, 'state_text': states[state], 'label': label,
            'target': target, 'deadline': goals_data.get('deadline') or '', 'remaining': remaining,
            'percent': percent, 'needed_day': needed_day, 'needed_week': needed_week,
            'actual_day': actual_day, 'actual_week': actual_week, 'words': words,
            'sections': data.get('sections') or {}, 'history': points}


def main(argv):
    import argparse
    import json
    parser = argparse.ArgumentParser(description='Schreibziele und Fortschritt aus Git (#656).')
    parser.add_argument('project')
    parser.add_argument('--json', action='store_true')
    parser.add_argument('--ref')
    args = parser.parse_args(argv)
    base = Path(args.project)
    config = yaml.safe_load((base / 'ghostwriter.yml').read_text(encoding='utf-8')) or {}
    data = progress(base, config, ref=args.ref)
    if args.json:
        print(json.dumps(data, ensure_ascii=False, indent=2))
    else:
        print(summary(data)['text'])
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
