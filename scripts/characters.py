#!/usr/bin/env python3
"""Figuren eines Buchs (#53): anlegen, Abschnitten zuordnen, Kontext für KI-Läufe.

Aufruf:
  python scripts/characters.py <projektordner> list
  python scripts/characters.py <projektordner> add "<Name>" [--role main|supporting|minor] [--short "Ein Satz"]
  python scripts/characters.py <projektordner> assign <abschnitt N.M|sec-…|mat-…> [<figur> …]
  python scripts/characters.py <projektordner> context <abschnitt N.M|sec-…|mat-…>
  python scripts/characters.py <projektordner> update <figur> '<json>'
  python scripts/characters.py <projektordner> profile <figur>
  python scripts/characters.py <projektordner> interview <figur> --bis <stelle> [--max-chars 12000]
  python scripts/characters.py <projektordner> relations <figur>
Figuren aus dem Text vorschlagen:
  python scripts/characters.py <buch> scan [book|<kapitel N>|<abschnitt N.M>|<teil>] [--part K]
  python scripts/characters.py <buch> apply vorschlaege.json [--series-repo <standard>]
scan gibt die bekannten Figuren und die Texte des Bereichs aus (lange Bereiche in
Teilen); daraus schlägt der Assistent Figuren vor (nur aus dem Text, mit
Fundstellen; Aufbau der JSON-Datei in START.md, „Figuren“). apply legt die
ausgewählten an, füllt bei bekannten Figuren nur leere Felder, ergänzt
Beziehungen und ordnet sie den Abschnitten zu; der Text bleibt unverändert.
Serien (#116; <projektordner> = Buch, --series-repo = Ordner mit dem Standard-Branch):
  python scripts/characters.py <buch> detach <figur>       Kopie einer Figur der Serie nur für dieses Buch
  python scripts/characters.py <buch> align <figur>        Kopie entfernen, wieder die Figur der Serie
  python scripts/characters.py <buch> adopt <figur> --series-repo <standard>   Figur des Buchs in die Serie übernehmen
  python scripts/characters.py <standard> series-add <ser-id> "<Name>" [--role …] [--short …]
  python scripts/characters.py <standard> series-update <ser-id> <figur> '<json>'

Figuren der Serie liegen unter series/<ser-id>/characters/ auf dem Standard-Branch
und gelten in jedem Band (render_view.load hängt sie an). Hat ein Band eine Figur
mit derselben ID, ist das seine Kopie: Sie gilt nur dort; weicht sie ab, zeigen
die Ansichten das an.

update übernimmt die Daten des Formulars „Figur bearbeiten“ (character.update):
name, role, short, age, appearance, traits (Liste), voice, visual, relations
(Liste {to, kind}), description, notes. Zusätzlich `provider_names` (Kennung je
Anbieter, #801) und `age_stages` (Altersstufen mit Referenzbild, #801); beide
stehen in ghostwriter.yml, nicht im Figurenkopf. Leere Werte entfernen das Feld.
Ein neuer Name ändert auch ghostwriter.yml; die ID bleibt.

add legt characters/<char-id>.md aus templates/character.md an und trägt die
Figur in ghostwriter.yml ein (Block `characters`); der Rest der Datei bleibt
Zeichen für Zeichen erhalten. Die ID entsteht aus dem Namen (char-<slug>).

assign setzt `characters: [...]` im Kopf eines Abschnitts bzw. eines Teils von
Vor- oder Nachspann (ohne Figuren: Zeile entfernt). Figuren gehen nach Name
oder ID.

context gibt die Beschreibungen der Figuren eines Abschnitts als Markdown aus:
Diesen Block bekommen Brainstorming, Ghostwriting, Überarbeiten und Faktencheck
als Kontext (START.md, „Figuren“), damit Namen, Eigenschaften und Sprechweise
stimmig bleiben. Figuren kommen nie ins Buch.

profile gibt eine Figur mit Beschreibung und den Abschnitten aus, in denen sie
vorkommt: die Grundlage für das Figurengespräch (START.md, „Figuren“, Schritt 8).
Nur lesend.

relations löst die Beziehungen einer Figur auf: eigene Angaben und die
Gegenrichtung aus den Profilen der anderen Figuren (abgeleitet gekennzeichnet).
Gleiche Bedeutung ergibt eine Zeile; bekannte, aber unvereinbare Angaben bekommen
„?“ und lassen den Aufruf mit Code 1 enden. Die Arten und ihre Gegenrichtung
stehen in templates/figuren/beziehungsarten.yml – dieselbe Datei nutzt die
Web-App. Unbekannte Arten bleiben „Beziehung zu …“. Nur lesend.

Den Commit schreibt der Assistent (START.md, „Figuren“).
"""
import argparse
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
from render_view import (ROLE_DE, character_file, character_items, find_character, find_matter,  # noqa: E402
                         load, section_file, tag_slug)


def block(items):
    if not items:   # keine Figuren (mehr): Block entfällt
        return ''
    out = ['characters:']
    for i in items:
        # Alle Felder erhalten (auch provider_names/age_stages, #801); die Reihenfolge kommt aus dem Eintrag.
        lines = yaml.safe_dump(i, allow_unicode=True, sort_keys=False, width=10**6).rstrip('\n').splitlines()
        out.append('- ' + lines[0])
        out += ['  ' + line for line in lines[1:]]
    return '\n'.join(out) + '\n'


def write_list(base, items):
    # Figuren der Serie (#116) gehören nicht ins Buch; Hilfsfelder (`_…`) werden nicht gespeichert
    items = [{k: v for k, v in i.items() if not k.startswith('_')} for i in items if '_series' not in i]
    path = base / 'ghostwriter.yml'
    text = path.read_text(encoding='utf-8')
    m = re.search(r'(?m)^characters:.*\n(?:(?:[ -].*|)\n)*', text)
    if m:
        new = text[:m.start()] + block(items) + text[m.end():]
    else:
        s = re.search(r'(?m)^structure:', text)
        if not s:
            raise SystemExit('ghostwriter.yml: structure nicht gefunden')
        new = text[:s.start()] + block(items) + text[s.start():]
    if (yaml.safe_load(new).get('characters') or []) != items:
        raise SystemExit('ghostwriter.yml ließ sich nicht sicher ändern; bitte von Hand eintragen.')
    path.write_text(new, encoding='utf-8')


def add(base, name, role='main', short=''):
    _, config = load(base)
    items = character_items(config)
    name = name.strip()
    if not name:
        raise SystemExit('Name fehlt.')
    if any(i['name'].casefold() == name.casefold() for i in items):
        raise SystemExit(f'Die Figur „{name}“ gibt es schon.')
    cid, n = 'char-' + (tag_slug(name) or 'figur'), 2
    while any(i['id'] == cid for i in items) or (base / 'characters' / f'{cid}.md').exists():
        cid = f'char-{tag_slug(name) or "figur"}-{n}'
        n += 1
    item = {'id': cid, 'name': name, 'path': f'characters/{cid}.md'}
    tpl = (ROOT / 'templates' / 'character.md').read_text(encoding='utf-8')
    qname = yaml.safe_dump(name, allow_unicode=True, default_style='"', width=10**6).splitlines()[0]
    body = (tpl.replace('<char-ID>', cid).replace('"<NAME>"', qname).replace('# <NAME>', f'# {name}')
            .replace('role: main   # main (Hauptfigur) | supporting (Nebenfigur) | minor (Randfigur)', f'role: {role}')
            .replace('short: ""', 'short: ' + yaml.safe_dump(short or '', allow_unicode=True, default_style='"', width=10**6).splitlines()[0]))
    (base / 'characters').mkdir(exist_ok=True)
    (base / item['path']).write_text(body, encoding='utf-8')
    write_list(base, items + [item])
    return item


def find_target(config, key):
    """Abschnitt (N.M oder sec-…) bzw. Teil (mat-… oder Name) → Eintrag mit path."""
    chapters = config['structure']['chapters']
    if re.fullmatch(r'\d+\.\d+', key):
        c, s = (int(x) for x in key.split('.'))
        return chapters[c - 1]['sections'][s - 1]
    for ch in chapters:
        for s in ch['sections']:
            if s['id'] == key:
                return s
    item = find_matter(config, key)
    if item:
        return item
    raise SystemExit(f'Abschnitt bzw. Teil „{key}“ nicht gefunden')


def assign(base, key, names):
    _, config = load(base)
    target = find_target(config, key)
    ids = []
    for n in names:
        c = find_character(config, n)
        if not c:
            raise SystemExit(f'Figur „{n}“ nicht gefunden')
        if c['id'] not in ids:
            ids.append(c['id'])
    path = base / target['path']
    text = path.read_text(encoding='utf-8')
    m = re.match(r'\A---\n(.*?)\n---\n', text, re.S)
    head = re.sub(r'(?m)^characters:.*\n?', '', m.group(1) + '\n').rstrip('\n')
    if ids:
        line = 'characters: [' + ', '.join(ids) + ']'
        head = re.sub(r'(?m)^approvals:', line + '\napprovals:', head, count=1) if 'approvals:' in head else head + '\n' + line
    path.write_text('---\n' + head + '\n---\n' + text[m.end():], encoding='utf-8')
    return target, ids


def context(base, key):
    """Markdown mit den Figuren eines Abschnitts bzw. Teils (Kontext für KI-Läufe)."""
    _, config = load(base)
    target = find_target(config, key)
    ids = section_file(base, target)[0].get('characters') or []
    if not ids:
        return ''
    by_id = {i['id']: i for i in character_items(config)}
    names = {i['id']: i['name'] for i in character_items(config)}
    out = ['## Figuren in diesem Abschnitt', '']
    for cid in ids:
        item = by_id.get(cid)
        if item:
            out += profile_lines(base, item, names)
    return '\n'.join(out).rstrip() + '\n'


def profile_lines(base, item, names, level='###'):
    """Beschreibung einer Figur als Markdown-Zeilen (für context und profile)."""
    head, desc, _ = character_file(base, item)
    out = [f'{level} {item["name"]} ({ROLE_DE.get(head.get("role"), head.get("role", ""))})', '']
    for key, label in (('short', 'Kurz'), ('age', 'Alter'), ('appearance', 'Aussehen'), ('voice', 'Sprechweise')):
        if head.get(key):
            out.append(f'- {label}: {head[key]}')
    if head.get('traits'):
        out.append('- Eigenschaften: ' + ', '.join(head['traits']))
    sk = head.get('series_knowledge') or {}
    if sk:
        parts = []
        if sk.get('volumes'):
            parts.append('Bände ' + ', '.join(str(v) for v in sk['volumes']))
        if sk.get('blocked'):
            parts.append('gesperrt: ' + ', '.join(sk['blocked']))
        out.append('- Serienwissen: ' + '; '.join(parts))
    for r in head.get('relations') or []:
        out.append(f'- Beziehung: {r["kind"]} von {names.get(r["to"], r["to"])}')
    if desc:
        out += ['', desc]
    out.append('')
    return out


def profile(base, key):
    """Grundlage für das Figurengespräch (#432): Profil einer Figur und wo sie vorkommt.

    Nur lesend. Die Figur kennt damit den ganzen Buchstand; eine Begrenzung auf eine Stelle im Buch
    folgt mit #430.
    """
    _, config = load(base)
    item = find_character(config, key)
    if not item:
        raise SystemExit(f'Figur „{key}“ nicht gefunden')
    names = {i['id']: i['name'] for i in character_items(config)}
    out = ['## Figurengespräch: Grundlage', '']
    if '_series' in item:
        out += ['Figur der Serie: Es gilt ihre Fassung für diesen Band.', '']
    out += profile_lines(base, item, names)
    seen = [f'{k} „{t}“' for k, t, entry in scope_targets(base, config, 'book')
            if item['id'] in (section_file(base, entry)[0].get('characters') or [])]
    out += ['## Kommt vor in', '']
    out += [f'- {s}' for s in seen] or ['- noch keinem Abschnitt zugeordnet']
    return '\n'.join(out).rstrip() + '\n'


def until_index(targets, until):
    """Index (einschließlich) der Stelle in der Buchreihenfolge: `N.M` (Abschnitt), `N` (Ende von Kapitel N), `sec-…` bzw. Teil."""
    until = str(until).strip()
    if re.fullmatch(r'\d+', until):
        last = [i for i, (k, _, _) in enumerate(targets) if k.startswith(f'{until}.')]
        if last:
            return last[-1]
    for i, (k, t, entry) in enumerate(targets):
        if until in (k, t, entry.get('id')):
            return i
    raise SystemExit(f'Stelle „{until}“ nicht gefunden (Abschnitt N.M, Kapitel N, sec-… oder ein Teil)')


def knowledge(base, config, item, until):
    """Wissensstand einer Figur bis zu einer Stelle (#430): (Abschnitte bis dort {id: (Schlüssel, Titel)}, Auftritte, Ereignisse mit
    Belegstand). Gemeinsame Grundlage für `interview` und die Steuerkarte des Figurengesprächs (#431)."""
    targets = scope_targets(base, config, 'book')
    stop = until_index(targets, until)
    sections = {}
    appears = []
    for i, (k, t, entry) in enumerate(targets[:stop + 1]):
        head, _, summary, _ = section_file(base, entry)
        sections[entry.get('id') or head.get('id')] = (k, t)
        if item['id'] in (head.get('characters') or []):
            appears.append((entry.get('id') or head.get('id'), k, t, summary))
    events = []
    timeline = Path(base) / 'story' / 'timeline.yml'
    if timeline.is_file():
        for ev in (yaml.safe_load(timeline.read_text(encoding='utf-8')) or {}).get('events') or []:
            sid = ev.get('section')
            if sid not in sections:
                continue   # nach der gewählten Stelle oder unbekannt: die Figur weiß noch nichts davon
            if 'characters' in ev:
                if item['id'] in (ev.get('characters') or []):
                    events.append((ev, 'belegt'))
            elif any(a[0] == sid for a in appears):
                events.append((ev, 'angenähert'))
    return sections, appears, events


def interview(base, key, until, max_chars=12000):
    """Wissensstand einer Figur bis zu einer Stelle im Buch (#430, Stufe 2 des Figurengesprächs). Nur lesend.

    Ausgegeben werden das Profil, ihre Auftritte (Abschnitte bis zur Stelle) und die Ereignisse aus story/timeline.yml bis dort,
    je Eintrag mit Quelle (Abschnitt, Ereignis-ID). Ereignisse mit Feld `characters` gelten als **belegt** (die Figur weiß davon nur,
    wenn sie aufgeführt ist); Ereignisse ohne das Feld als **angenähert** (die Figur kommt im Abschnitt vor). Ist der Umfang zu groß
    (`max_chars`), erscheinen nur Titel und Ereignisse in Kurzform; das steht im Ergebnis. Nie das ganze Buch.
    """
    _, config = load(base)
    item = find_character(config, key)
    if not item:
        raise SystemExit(f'Figur „{key}“ nicht gefunden')
    names = {i['id']: i['name'] for i in character_items(config)}
    sections, appears, events = knowledge(base, config, item, until)
    place = sections[list(sections)[-1]] if sections else ('', '')
    out = ['## Figurengespräch: Wissensstand bis ' + f'{place[0]} „{place[1]}“', '']
    if '_series' in item:
        out += ['Figur der Serie: Es gilt ihre Fassung für diesen Band.', '']
    out += profile_lines(base, item, names)
    full = list(out)
    short = list(out)
    full += ['## Auftritte bis zu dieser Stelle', '']
    short += ['## Auftritte bis zu dieser Stelle (Kurzform)', '']
    for sid, k, t, summary in appears:
        full.append(f'- {k} „{t}“ (Quelle: {sid})' + (f': {summary}' if summary else ''))
        short.append(f'- {k} „{t}“ (Quelle: {sid})')
    if not appears:
        full.append('- Die Figur ist bis zu dieser Stelle nicht aufgetreten: Sie weiß nichts von der Handlung, nur was ihr Profil nennt.')
        short.append(full[-1])
    heading = ['', '## Was die Figur bis hierher weiß (Ereignisse)', '']
    full += heading
    short += heading[:2] + ['## Was die Figur bis hierher weiß (Ereignisse, Kurzform)', '']
    for ev, how in events:
        label = f'{ev["id"]}, {sections[ev["section"]][0]}, {how}'
        full.append(f'- {ev.get("when") or "ohne Zeitangabe"}: {ev["what"]} (Quelle: {label})')
        short.append(f'- {ev["what"][:90]} (Quelle: {label})')
    if not events:
        full.append('- Keine Ereignisse in story/timeline.yml bis zu dieser Stelle.')
        short.append(full[-1])
    note = ['', 'Hinweis: „belegt“ = Ereignis nennt die Figur (`characters`); „angenähert“ = Ereignis ohne dieses Feld in einem Abschnitt, '
            'in dem die Figur vorkommt. Was nicht hier steht, weiß die Figur nicht; nichts hinzuerfinden, Erfundenes im Gespräch kennzeichnen.']
    text = '\n'.join(full + note).rstrip() + '\n'
    if len(text) > max_chars:
        text = '\n'.join(short + note + ['Hinweis: Wegen des Umfangs in Kurzform (Zusammenfassungen); Einzelheiten bei Bedarf in den genannten Quellen nachlesen.']).rstrip() + '\n'
    return text


HEAD_FIELDS = ['id', 'name', 'role', 'short', 'age', 'appearance', 'traits', 'voice', 'visual', 'portrait',
               'series_knowledge', 'relations']


BEZIEHUNGSARTEN_FILE = ROOT / 'templates/figuren/beziehungsarten.yml'


def relation_norm(kind):
    """Art vergleichbar machen: Kleinschreibung, einfache Leerzeichen, ohne Schlusspunkt."""
    return re.sub(r'\s+', ' ', str(kind or '').strip().rstrip('.').lower())


def relation_table(path=None):
    """Arten aus templates/figuren/beziehungsarten.yml: normalisierte Art → Anzeige, Gegenrichtung, Bedeutung."""
    p = Path(path) if path else BEZIEHUNGSARTEN_FILE
    data = yaml.safe_load(p.read_text(encoding='utf-8')) or {}
    out = {}
    for row in data.get('arten') or []:
        art, gegen, bed = row.get('art'), row.get('gegen'), row.get('bedeutung')
        if not (art and gegen and bed):
            continue
        out[relation_norm(art)] = {'art': str(art), 'gegen': str(gegen), 'bedeutung': str(bed)}
    return out


def relation_chips(char_id, heads, table=None):
    """Beziehungen einer Figur als Chips: eigene Angaben und eingehende (abgeleitete) der anderen.

    heads: {id: {'name': …, 'relations': [{'to': …, 'kind': …}]}} aller Figuren.
    Jeder Chip hat to, name, label, derived, conflict, aria, title. Gleiche Bedeutung ergibt
    eine Zeile; bekannte, aber unvereinbare Angaben bekommen „?“ vorn und hinten; unbekannte
    Arten bleiben „Beziehung zu …“.
    """
    table = relation_table() if table is None else table
    me = heads.get(char_id) or {}
    own = [r for r in me.get('relations') or [] if r.get('to') and r.get('kind')]
    incoming = {}
    for oid, h in heads.items():
        if oid == char_id:
            continue
        for r in h.get('relations') or []:
            if r.get('to') == char_id and r.get('kind'):
                incoming.setdefault(str(oid), []).append(str(r['kind']))
    targets = []
    for r in own:
        if str(r['to']) not in targets:
            targets.append(str(r['to']))
    for oid in incoming:
        if oid not in targets:
            targets.append(oid)
    chips, seen = [], set()
    for to in targets:
        name = str((heads.get(to) or {}).get('name') or to)
        own_kinds = [str(r['kind']) for r in own if str(r['to']) == to]
        inc_kinds = list(incoming.get(to) or [])
        used, seen_own = set(), set()
        for kind in own_kinds:
            row = table.get(relation_norm(kind))
            mkey = (to, row['bedeutung']) if row else (to, 'art:' + relation_norm(kind))
            if mkey in seen_own:
                continue
            seen_own.add(mkey)
            match = None
            for i, k in enumerate(inc_kinds):
                if i in used:
                    continue
                krow = table.get(relation_norm(k))
                conv = table.get(relation_norm(krow['gegen'])) if krow else None
                if row and conv and conv['bedeutung'] == row['bedeutung']:
                    match = i
                    break
            if match is not None:
                used.add(match)
                chips.append(chip(to, name, row['art'], False, False))
                continue
            known_inc = [k for k in inc_kinds if relation_norm(k) in table]
            chips.append(chip(to, name, row['art'] if row else 'Beziehung zu ' + name, False, bool(row and known_inc)))
        seen_in = set()
        for i, k in enumerate(inc_kinds):
            if i in used:
                continue
            row = table.get(relation_norm(k))
            mkey = (to, row['bedeutung']) if row else (to, 'art:' + relation_norm(k))
            if mkey in seen or mkey in seen_in:
                continue
            seen_in.add(mkey)
            known_own = [x for x in own_kinds if relation_norm(x) in table]
            chips.append(chip(to, name, row['gegen'] if row else 'Beziehung zu ' + name, True, bool(row and known_own)))
        seen |= seen_own | seen_in
    return chips


def chip(to, name, label, derived, conflict):
    mark = '?' if conflict else ''
    if conflict:
        title = f'Widersprüchliche Angaben zu {name}: {label}'
    elif derived:
        title = f'Aus dem Profil von {name} abgeleitet'
    else:
        title = f'{label} {name}'
    return {'to': to, 'name': name, 'label': label, 'derived': derived, 'conflict': conflict,
            'aria': f'{mark}{label} {name}{mark}, Figur öffnen', 'title': title}


def series_knowledge_value(value):
    """`series_knowledge` prüfen und ordnen (#1624): Bände als Zahlen, gesperrte Abschnitte und Stichwörter als Text."""
    if value in ('', [], None):
        return None
    if not isinstance(value, dict):
        raise SystemExit('series_knowledge muss ein Objekt mit `volumes` und `blocked` sein.')
    extra = set(value) - {'volumes', 'blocked'}
    if extra:
        raise SystemExit('series_knowledge: unbekannte Felder ' + ', '.join(sorted(extra)) + ' (erlaubt: volumes, blocked).')
    volumes = value.get('volumes') or []
    if isinstance(volumes, str):
        volumes = [v.strip() for v in volumes.split(',') if v.strip()]
    if not isinstance(volumes, list):
        raise SystemExit('series_knowledge.volumes muss eine Liste von Bandnummern sein.')
    nums = []
    for v in volumes:
        try:
            n = int(str(v).strip())
        except ValueError:
            raise SystemExit(f'series_knowledge.volumes: „{v}“ ist keine Bandnummer.')
        if n < 1:
            raise SystemExit('series_knowledge.volumes: Bandnummern beginnen bei 1.')
        nums.append(n)
    blocked = value.get('blocked') or []
    if isinstance(blocked, str):
        blocked = [b.strip() for b in blocked.split(',') if b.strip()]
    if not isinstance(blocked, list) or not all(isinstance(b, str) and b.strip() for b in blocked):
        raise SystemExit('series_knowledge.blocked muss eine Liste von Abschnitts-IDs oder Stichwörtern sein.')
    out = {}
    if nums:
        out['volumes'] = sorted(set(nums))
    if blocked:
        out['blocked'] = [b.strip() for b in blocked]
    return out or None


def apply(head, desc, notes, data):
    """Formularwerte auf Kopf, Beschreibung und Notizen anwenden → (geordneter Kopf, Dateitext)."""
    for k in HEAD_FIELDS[1:]:
        if k in data:
            v = data[k]
            if isinstance(v, str):
                v = v.strip()
            if k == 'traits' and isinstance(v, str):
                v = [t.strip() for t in v.split(',') if t.strip()]
            if k == 'series_knowledge':
                v = series_knowledge_value(v)
            if v in ('', [], None):
                head.pop(k, None)
            else:
                head[k] = v
    if not head.get('name'):
        raise SystemExit('Der Name darf nicht leer sein.')
    desc = data.get('description', desc).strip() if isinstance(data.get('description', desc), str) else desc
    notes = data.get('notes', notes).strip() if isinstance(data.get('notes', notes), str) else notes
    ordered = {k: head[k] for k in HEAD_FIELDS if k in head and head[k] not in ('', [], None)}
    text = ('---\n' + yaml.safe_dump(ordered, allow_unicode=True, sort_keys=False, width=10**6) + '---\n\n'
            + f'# {ordered["name"]}\n\n## Beschreibung\n\n' + (desc + '\n\n' if desc else '') + '## Notizen\n'
            + ('\n' + notes + '\n' if notes else ''))
    return ordered, text


def update(base, key, data):
    _, config = load(base)
    item = find_character(config, key)
    if not item:
        raise SystemExit(f'Figur „{key}“ nicht gefunden')
    if '_series' in item:
        raise SystemExit(f'„{item["name"]}“ gehört zur Serie: dort bearbeiten (series_update, gilt für alle Bände) '
                         'oder für dieses Buch eine Kopie anlegen (detach).')
    ordered, text = apply(*character_file(base, item), data)
    (base / item['path']).write_text(text, encoding='utf-8')
    changed = ordered['name'] != item['name']
    for field in ('provider_names', 'age_stages'):   # #801: Angaben stehen in ghostwriter.yml
        if field not in data:
            continue
        value = data[field]
        if value in (None, {}, []):
            item.pop(field, None)
        else:
            item[field] = value
        changed = True
    if changed:
        write_list(base, [dict(i, name=ordered['name']) if i['id'] == item['id'] else i for i in character_items(config)])
    return dict(item, name=ordered['name'])


# ---------- Serien (#116): Figuren der Serie, Kopie je Band ----------

def series_item(config, key):
    item = find_character(config, key)
    if not item:
        raise SystemExit(f'Figur „{key}“ nicht gefunden')
    return item


def detach(base, key):
    """Kopie einer Figur der Serie nur für dieses Buch anlegen (gleiche ID; die Kopie gilt hier)."""
    _, config = load(base)
    item = series_item(config, key)
    if '_series' not in item:
        raise SystemExit(f'„{item["name"]}“ ist keine Figur der Serie' + (' (schon eine Kopie)' if item.get('_copy_of') else ''))
    own = [i for i in character_items(config) if '_series' not in i]
    new = {'id': item['id'], 'name': item['name'], 'path': f'characters/{item["id"]}.md'}
    (base / 'characters').mkdir(exist_ok=True)
    (base / new['path']).write_text(item['_text'], encoding='utf-8')
    write_list(base, own + [new])
    return new


def align(base, key):
    """Kopie entfernen: Das Buch nutzt wieder die Figur der Serie."""
    _, config = load(base)
    item = series_item(config, key)
    if not item.get('_copy_of'):
        raise SystemExit(f'„{item["name"]}“ ist keine Kopie einer Figur der Serie')
    (base / item['path']).unlink(missing_ok=True)
    write_list(base, [i for i in character_items(config) if '_series' not in i and i['id'] != item['id']])
    return item


def adopt(base, main_dir, key):
    """Figur des Buchs (Kopie oder eigene) in die Serie übernehmen: Datei nach series/<sid>/characters/ auf dem
    Standard-Branch (main_dir), im Buch entfernen. Zwei Commits: Standard-Branch und Buch."""
    _, config = load(base)
    ser = config.get('_series')
    if not ser:
        raise SystemExit('Dieses Buch gehört zu keiner Serie')
    item = series_item(config, key)
    if '_series' in item:
        raise SystemExit(f'„{item["name"]}“ gehört schon zur Serie')
    dest = Path(main_dir) / 'series' / ser['id'] / 'characters' / f'{item["id"]}.md'
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text((base / item['path']).read_text(encoding='utf-8'), encoding='utf-8')
    (base / item['path']).unlink()
    write_list(base, [i for i in character_items(config) if '_series' not in i and i['id'] != item['id']])
    return item, ser


def series_add(main_dir, sid, name, role='main', short=''):
    """Neue Figur der Serie unter series/<sid>/characters/ (Standard-Branch)."""
    import series as series_mod
    s, _ = series_mod.get(main_dir, sid)
    folder = Path(main_dir) / 'series' / s['id'] / 'characters'
    existing = series_mod.characters(main_dir, s['id'])
    if any(c['name'].casefold() == name.strip().casefold() for c in existing):
        raise SystemExit(f'Die Figur „{name}“ gibt es in der Serie schon.')
    cid, n = 'char-' + (tag_slug(name) or 'figur'), 2
    while (folder / f'{cid}.md').exists():
        cid = f'char-{tag_slug(name) or "figur"}-{n}'
        n += 1
    ordered, text = apply({'id': cid, 'name': name.strip(), 'role': role}, '', '', {'short': short})
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f'{cid}.md').write_text(text, encoding='utf-8')
    return {'id': cid, 'name': ordered['name'], 'path': f'series/{s["id"]}/characters/{cid}.md'}


def series_update(main_dir, sid, key, data):
    """Figur der Serie bearbeiten (gilt für alle Bände ohne eigene Kopie)."""
    import series as series_mod
    s, _ = series_mod.get(main_dir, sid)
    k = (key or '').casefold()
    hit = [c for c in series_mod.characters(main_dir, s['id']) if k in (c['id'], c['id'][5:], c['name'].casefold())]
    if not hit:
        raise SystemExit(f'Figur „{key}“ gibt es in der Serie nicht')
    item = hit[0]
    ordered, text = apply(*character_file(Path(main_dir), item), data)
    (Path(main_dir) / item['path']).write_text(text, encoding='utf-8')
    return dict(item, name=ordered['name'])


# ---------- Figuren aus dem Text vorschlagen (#53) ----------

EMPTY_MS = ('', 'Noch nicht begonnen.')


def scope_targets(base, config, scope):
    """[(schlüssel, titel, eintrag)] der Texte eines Bereichs: book, Kapitel N, Abschnitt N.M, Teil (mat-…/Name)."""
    chapters = config['structure']['chapters']
    out = []
    def chapter(ci):
        return [(f'{ci}.{si}', s['title'], s) for si, s in enumerate(chapters[ci - 1]['sections'], start=1)]
    if scope in (None, '', 'book', 'buch'):
        from render_view import matter_items
        fronts = [(i['title'], i['title'], i) for a, i in matter_items(config) if a == 'front']
        backs = [(i['title'], i['title'], i) for a, i in matter_items(config) if a == 'back']
        out = fronts + [x for ci in range(1, len(chapters) + 1) for x in chapter(ci)] + backs
    elif re.fullmatch(r'\d+', scope):
        out = chapter(int(scope))
    elif re.fullmatch(r'\d+\.\d+', scope):
        c, s = (int(x) for x in scope.split('.'))
        out = [(scope, chapters[c - 1]['sections'][s - 1]['title'], chapters[c - 1]['sections'][s - 1])]
    else:
        item = find_matter(config, scope)
        if not item:
            raise SystemExit(f'Bereich „{scope}“ nicht gefunden (book, Kapitel N, Abschnitt N.M oder ein Teil)')
        out = [(item['title'], item['title'], item)]
    return out


def scan(base, scope=None, part=None, size=40000):
    """Text für den Vorschlag: bekannte Figuren und die Manuskripte des Bereichs (Markdown), in Teilen zu höchstens
    `size` Zeichen. Gibt (text, teil, teile) zurück; der Assistent liest Teil für Teil und schlägt danach vor."""
    _, config = load(base)
    known = []
    for i in character_items(config):
        src = 'Serie' if '_series' in i else ('Kopie der Serie' if i.get('_copy_of') else 'Buch')
        known.append(f'- {i["name"]} (`{i["id"]}`, {src})')
    chunks, cur = [], []
    for key, title, item in scope_targets(base, config, scope):
        ms = section_file(base, item)[3].strip()
        if ms in EMPTY_MS:
            continue
        block = f'### {key} {title}\n\n{ms}\n' if key != title else f'### {title}\n\n{ms}\n'
        if cur and sum(len(x) for x in cur) + len(block) > size:
            chunks.append(cur)
            cur = []
        cur.append(block)
    if cur:
        chunks.append(cur)
    n = max(1, len(chunks))
    k = min(max(1, int(part or 1)), n)
    head = ['## Figuren aus dem Text vorschlagen', '',
            f'Bereich: {scope or "ganzes Buch"} · Teil {k} von {n}', '',
            'Nur aus dem Text: Namen, Rolle, ein Satz, Alter, Aussehen, Eigenschaften, Sprechweise, Beziehungen, '
            'Abschnitte – je Angabe mit Fundstelle. Was der Text nicht sagt, bleibt leer. Gleiche Person unter '
            'mehreren Namen zusammenführen (aliases).', '', '**Bekannte Figuren**', ''] + (known or ['*keine*']) + ['']
    body = '\n'.join(chunks[k - 1]) if chunks else '*Kein Text in diesem Bereich.*\n'
    return '\n'.join(head) + '\n' + body, k, n


SUGGEST_FIELDS = ('role', 'short', 'age', 'appearance', 'traits', 'voice')


def match_existing(config, item):
    """Bekannte Figur zum Vorschlag (Name oder einer der aliases) oder None."""
    names = [item.get('name', '')] + list(item.get('aliases') or [])
    for n in names:
        c = find_character(config, n)
        if c:
            return c
    return None


def apply_suggestions(base, data, main_dir=None):
    """Übernimmt ausgewählte Vorschläge: neue Figuren anlegen (im Buch bzw. mit target series in der Serie),
    bei bekannten Figuren nur leere Felder füllen (Figuren der Serie bleiben unverändert), Beziehungen
    eintragen und die Figuren ihren Abschnitten zuordnen (bestehende Zuordnungen bleiben). Text bleibt unverändert.
    → {created: [...], updated: [...], assigned: {abschnitt: [ids]}, series_created: [...]}"""
    _, config = load(base)
    result = {'created': [], 'updated': [], 'assigned': {}, 'series_created': []}
    picked = [i for i in data.get('items') or [] if i.get('selected', True) and (i.get('name') or '').strip()]
    ids = {}
    for it in picked:
        _, config = load(base)
        hit = find_character(config, it['merge_into']) if it.get('merge_into') else match_existing(config, it)
        if hit:
            ids[it['name']] = hit['id']
            if '_series' in hit:
                continue
            head, desc, notes = character_file(base, hit)
            fill = {k: it[k] for k in SUGGEST_FIELDS if it.get(k) and not head.get(k)}
            if fill:
                update(base, hit['id'], fill)
                result['updated'].append(hit['name'])
            continue
        role = it.get('role') if it.get('role') in ROLE_DE else 'supporting'
        if it.get('target') == 'series':
            ser = config.get('_series')
            if not ser or not main_dir:
                raise SystemExit('Figuren der Serie anlegen braucht ein Buch einer Serie und --series-repo')
            new = series_add(main_dir, ser['id'], it['name'], role, it.get('short', ''))
            fields = {k: it[k] for k in SUGGEST_FIELDS[2:] if it.get(k)}
            if fields:
                series_update(main_dir, ser['id'], new['id'], fields)
            result['series_created'].append(new['name'])
            ids[it['name']] = new['id']
            continue
        new = add(base, it['name'], role, it.get('short', ''))
        fields = {k: it[k] for k in SUGGEST_FIELDS[2:] if it.get(k)}
        if fields:
            update(base, new['id'], fields)
        result['created'].append(new['name'])
        ids[it['name']] = new['id']
    # Beziehungen (nur bei Figuren des Buchs, nur neue Einträge)
    _, config = load(base)
    for it in picked:
        rels = [r for r in it.get('relations') or [] if r.get('to') and r.get('kind')]
        cid = ids.get(it['name'])
        item = next((c for c in character_items(config) if c['id'] == cid and '_series' not in c), None)
        if not rels or not item:
            continue
        head = character_file(base, item)[0]
        have = {(r['to'], r['kind']) for r in head.get('relations') or []}
        new_rels = list(head.get('relations') or [])
        for r in rels:
            other = find_character(config, ids.get(r['to'], r['to']))
            if other and other['id'] != cid and (other['id'], r['kind']) not in have:
                new_rels.append({'to': other['id'], 'kind': r['kind']})
        if len(new_rels) != len(head.get('relations') or []):
            update(base, cid, {'relations': new_rels})
    # Zuordnung zu Abschnitten bzw. Teilen: ergänzen, nichts entfernen
    by_key = {}
    for it in picked:
        for key in it.get('sections') or []:
            by_key.setdefault(str(key), []).append(ids[it['name']])
    for key, new_ids in by_key.items():
        _, config = load(base)
        target = find_target(config, key)
        have = section_file(base, target)[0].get('characters') or []
        merged = have + [i for i in new_ids if i not in have]
        if merged != have:
            names = {c['id']: c['name'] for c in character_items(config)}
            assign(base, key, [names.get(i, i) for i in merged])
            result['assigned'][key] = merged
    return result


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('project')
    ap.add_argument('cmd', choices=['list', 'add', 'assign', 'context', 'update', 'detach', 'align', 'adopt',
                                    'series-add', 'series-update', 'scan', 'apply', 'profile', 'interview',
                                    'relations'])
    ap.add_argument('--part', type=int, help='bei scan: Teil (bei langen Bereichen)')
    ap.add_argument('--run', help='bei apply: Lauf der Analyse im Hintergrund (run-NNN), danach als erledigt vermerkt')
    ap.add_argument('--series-repo', help='bei adopt, series-add, series-update: Ordner mit dem Standard-Branch (series/)')
    ap.add_argument('args', nargs='*')
    ap.add_argument('--role', default='main', choices=list(ROLE_DE))
    ap.add_argument('--short', default='')
    ap.add_argument('--bis', help='bei interview: Stelle im Buch (Abschnitt N.M, Kapitel N, sec-… oder Teil)')
    ap.add_argument('--max-chars', type=int, default=12000, help='bei interview: Umfang, darüber Kurzform')
    a = ap.parse_args(argv[1:])
    base = Path(a.project)
    if a.cmd == 'list':
        _, config = load(base)
        for i in character_items(config):
            head = character_file(base, i)[0]
            print(f'{i["id"]:<24} {i["name"]} ({ROLE_DE.get(head.get("role"), "")})')
        return 0
    if a.cmd == 'add':
        if len(a.args) != 1:
            ap.error('add braucht genau einen Namen')
        item = add(base, a.args[0], a.role, a.short)
        print(f'✓ Figur „{item["name"]}“ angelegt: {item["path"]}')
        print(f'Commit-Nachricht: Figur „{item["name"]}“ angelegt')
        return 0
    if a.cmd == 'scan':
        text, k, n = scan(base, a.args[0] if a.args else None, a.part)
        sys.stdout.write(text)
        if k < n:
            print(f'\n---\nWeiter mit: python scripts/characters.py {a.project} scan {a.args[0] if a.args else "book"} --part {k + 1}')
        return 0
    if a.cmd == 'relations':
        if len(a.args) != 1:
            ap.error('relations braucht genau eine Figur (Name oder ID)')
        _, config = load(base)
        it = find_character(config, a.args[0])
        if not it:
            raise SystemExit(f'Figur „{a.args[0]}“ nicht gefunden')
        heads = {}
        for i in character_items(config):
            heads[i['id']] = {'name': i['name'], 'relations': character_file(base, i)[0].get('relations') or []}
        chips = relation_chips(it['id'], heads)
        if not chips:
            print(f'„{it["name"]}“ hat keine Beziehungen.')
            return 0
        for c in chips:
            mark = '?' if c['conflict'] else ''
            extra = ' (abgeleitet)' if c['derived'] else ''
            print(f'{mark}{c["label"]} · {c["name"]}{mark}{extra}')
        bad = [c for c in chips if c['conflict']]
        if bad:
            print(f'\n{len(bad)} widersprüchliche Angabe(n) – im Profil der Figuren prüfen.', file=sys.stderr)
            return 1
        return 0
    if a.cmd == 'profile':
        if len(a.args) != 1:
            ap.error('profile braucht genau eine Figur (Name oder ID)')
        sys.stdout.write(profile(base, a.args[0]))
        return 0
    if a.cmd == 'interview':
        if len(a.args) != 1 or not a.bis:
            ap.error('interview braucht eine Figur und --bis <Stelle>')
        sys.stdout.write(interview(base, a.args[0], a.bis, a.max_chars))
        return 0
    if a.cmd == 'apply':
        import json
        if len(a.args) != 1:
            ap.error('apply braucht die Datei mit den Vorschlägen (JSON)')
        r = apply_suggestions(base, json.loads(Path(a.args[0]).read_text(encoding='utf-8')), a.series_repo)
        if a.run:   # Hintergrundlauf (#123): Hinweis in der Übersicht entfällt
            import analyze
            analyze.mark_applied(base, a.run)
        n = len(r['created']) + len(r['series_created'])
        print(f'✓ {n} Figuren angelegt, {len(r["updated"])} ergänzt, {len(r["assigned"])} Abschnitte zugeordnet')
        print(f'Commit-Nachricht: Figuren aus dem Text übernommen ({n} neu, {len(r["updated"])} ergänzt)')
        if r['series_created']:
            print(f'Commit-Nachricht (Standard-Branch): {len(r["series_created"])} Figuren in der Serie angelegt')
        return 0
    if a.cmd in ('detach', 'align', 'adopt'):
        if len(a.args) != 1:
            ap.error(f'{a.cmd} braucht eine Figur')
        if a.cmd == 'detach':
            item = detach(base, a.args[0])
            print(f'✓ Kopie von „{item["name"]}“ für dieses Buch angelegt\nCommit-Nachricht: Figur „{item["name"]}“: Kopie für dieses Buch')
        elif a.cmd == 'align':
            item = align(base, a.args[0])
            print(f'✓ „{item["name"]}“ wieder wie in der Serie\nCommit-Nachricht: Figur „{item["name"]}“ an die Serie angeglichen')
        else:
            if not a.series_repo:
                ap.error('adopt braucht --series-repo (Standard-Branch)')
            item, ser = adopt(base, a.series_repo, a.args[0])
            print(f'✓ „{item["name"]}“ in die Serie „{ser["title"]}“ übernommen\n'
                  f'Commit-Nachricht (Standard-Branch): Figur „{item["name"]}“ in die Serie übernommen\n'
                  f'Commit-Nachricht (Buch): Figur „{item["name"]}“ gehört jetzt zur Serie')
        return 0
    if a.cmd in ('series-add', 'series-update'):
        import json
        if len(a.args) != (2 if a.cmd == 'series-add' else 3):
            ap.error('series-add braucht Serie und Name; series-update Serie, Figur und JSON')
        repo = a.series_repo or a.project
        if a.cmd == 'series-add':
            item = series_add(repo, a.args[0], a.args[1], a.role, a.short)
            print(f'✓ Figur „{item["name"]}“ in der Serie angelegt: {item["path"]}\nCommit-Nachricht: Figur „{item["name"]}“ in der Serie angelegt')
        else:
            item = series_update(repo, a.args[0], a.args[1], json.loads(a.args[2]))
            print(f'✓ Figur „{item["name"]}“ der Serie gespeichert\nCommit-Nachricht: Figur „{item["name"]}“ der Serie gespeichert')
        return 0
    if not a.args:
        ap.error(f'{a.cmd} braucht einen Abschnitt')
    if a.cmd == 'update':
        import json
        if len(a.args) != 2:
            ap.error('update braucht Figur und JSON')
        item = update(base, a.args[0], json.loads(a.args[1]))
        print(f'✓ Figur „{item["name"]}“ gespeichert')
        print(f'Commit-Nachricht: Figur „{item["name"]}“ gespeichert')
        return 0
    if a.cmd == 'assign':
        target, ids = assign(base, a.args[0], a.args[1:])
        print(f'✓ Figuren in „{target["title"]}“: {", ".join(ids) or "keine"}')
        print(f'Commit-Nachricht: Figuren in „{target["title"]}“ zugeordnet')
        return 0
    sys.stdout.write(context(base, a.args[0]) or 'Diesem Abschnitt sind keine Figuren zugeordnet.\n')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
