#!/usr/bin/env python3
"""Bibliothek: mehrere Bücher in einem Repository, je Buch ein Branch (#36).

Aufruf (im Repository, braucht alle Branches: git fetch origin '+refs/heads/*:refs/remotes/origin/*'):
  python scripts/library.py list [--json]       Bücher der Bibliothek
  python scripts/library.py name "<Kurztitel>"  Branch-Name, Tag-Slug und ob er schon vergeben ist
  python scripts/library.py check               Kurztitel bzw. Tag-Slugs eindeutig? (Exit 1 bei Doppelten)
  python scripts/library.py build [--out library.json] [--pulls pulls.json]
                                                Übersicht der Bibliothek schreiben (#37); mit
                                                --pulls Status der Sitzungs-PRs (#237)
  python scripts/library.py sessions [--pulls pulls.json]  offene Sitzungssicherungen (#237)
  python scripts/library.py check-program      Hauptrepository: keine Buchinhalte (#48); Fehler bei
                                                Kapiteln/Auflagen auf dem Standard-Branch, bei
                                                Buch-Branches und bei Auflagen-Tags
  python scripts/library.py is <branch> [--dir .]  Ist dieser Branch ein Buch? (Exit 0 ja, 1 nein; liest
                                                ghostwriter.yml aus --dir, z. B. in einer Action)
  python scripts/library.py site show|set …     Website-Einstellungen (Block public) ansehen und setzen,
                                                ohne die Datei von Hand zu ändern (#1768): --site an|aus,
                                                --site-repo owner/name, --site-title "<Titel>", --shelf-sort,
                                                --theme, --search, --feedback, --standalone an|aus (#1792,
                                                nur für ein Buch in einer Reihe); --write schreibt.
                                                Kommentare der Datei bleiben, Schlüssel nur als Name.
  python scripts/library.py new "<Arbeitstitel>" [--short K] [--author A] [--create]
                                                Neues Buch (#38): prüft den Namen und zeigt den
                                                Branch; mit --create Branch buch/<slug> vom
                                                aktuellen Stand anlegen, ein Commit

library.json (Action „Bücherregal aktualisieren“, auf dem Standard-Branch): je Buch
Titel, Kurztitel, Branch, Status, Auflage, freigegebene Kapitel und Abschnitte,
KI-API-Kosten, offene Änderungen im Arbeits-Branch, letzter Commit, Datenversion,
„sofort übernehmen“, letzte Auflage (Tag), alle Auflagen (Tags und Auflagen-Branches
<buch-branch>-auflage-N, #235; diese Branches sind keine eigenen Einträge); dazu Programmstand und, mit
SECRETS_PRESENT, welche Secrets hinterlegt sind (nur Namen, nie Werte; #71). Kein
Manuskripttext und kein Zeitstempel des Laufs, damit sich die Datei nur ändert,
wenn sich ein Buch ändert.

Benennung (ghostwriter-manifest.yml → library):
  Buch-Branch     buch/<slug>                 slug aus dem Kurztitel, wie der Tag-Slug der Auflagen
  Arbeits-Branch  ghostwriter/<buch-branch>   z. B. ghostwriter/buch/das-haus-am-hafen

Erkennungsregel, einheitlich für Bücherregal, Update-Action und Wiedereinstieg:
  0. Der Standard-Branch ist ein Buch, wenn er Kapitel hat (Einzelbuch), sonst nicht
     (Bibliothek: nur Programm und Starter; im Hauptrepository main).
  1. Branches aus update.skip_branches sind nie Bücher (Arbeits-, Versions-, Bot-Branches).
  2. Jeder buch/*-Branch ist ein Buch, auch ohne Kapitel (neu angelegt, Wizard läuft).
  3. Jeder andere Branch mit Kapiteln (structure.chapters) ist ein Buch (Altbestand,
     Einzelbuch auf dem Standard-Branch, test/test-book).
Bibliotheksmodus: Der Standard-Branch hat keine Kapitel (nur Programm und Starter).
Einzelbuch: Der Standard-Branch ist selbst das Buch (bisheriger Weg, bleibt gültig).
"""
import argparse
import fnmatch
import json
import os
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = 'ghostwriter-manifest.yml'
DEFAULTS = {'book_prefix': 'buch/', 'work_prefix': 'ghostwriter/', 'archive_prefix': 'archiv/'}


def slug(text):
    """Wie der Tag-Slug der Auflagen (render_view.tag_slug): klein, ASCII, Bindestriche."""
    t = (text or '').translate(str.maketrans({'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'Ä': 'ae', 'Ö': 'oe', 'Ü': 'ue', 'ß': 'ss'}))
    t = unicodedata.normalize('NFKD', t).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')


def tag_suffix(project):
    """Sprachkürzel als Suffix des Tag-Slugs einer Übersetzung (#845, Q55): `-en` bei `project.translation_of`,
    sonst leer. Bestehende Bücher ohne `translation_of` behalten ihren Slug."""
    project = project or {}
    if not project.get('translation_of'):
        return ''
    lang = slug(str(project.get('language') or '').split('-')[0])
    return f'-{lang}' if lang else ''


def effective_project(config):
    """`project` mit abgeleiteten Angaben einer Sprachfassung (#904, Q58): fehlt `project.translation_of`, gilt `translation.source_branch`;
    ohne `project.translation_of` gilt als Sprache die des Blocks `translation` (die Fassung wurde vom Original abgezweigt und trägt
    sonst dessen Sprache). Ist `project.translation_of` gesetzt, haben `project.translation_of` und `project.language` Vorrang."""
    config = config or {}
    p = dict(config.get('project') or {})
    t = config.get('translation') if isinstance(config.get('translation'), dict) else {}
    if not p.get('translation_of') and t.get('source_branch'):
        p['translation_of'] = t['source_branch']
        if t.get('language'):
            p['language'] = t['language']
    elif not p.get('language') and t.get('language'):
        p['language'] = t['language']
    return p


def settings(manifest):
    s = dict(DEFAULTS)
    s.update((manifest or {}).get('library') or {})
    s['skip'] = ((manifest or {}).get('update') or {}).get('skip_branches') or []
    return s


def book_branch(title_short, manifest=None):
    return settings(manifest)['book_prefix'] + slug(title_short)


def work_branch(branch, manifest=None):
    return settings(manifest)['work_prefix'] + branch


def archive_branch(branch, manifest=None):
    """Archivname eines Branchs (#761): `buch/x` → `archiv/buch/x`, `ghostwriter/buch/x` → `archiv/ghostwriter/buch/x`."""
    return settings(manifest)['archive_prefix'] + branch


def unarchive_branch(name, manifest=None):
    """Ursprünglicher Name eines Archiv-Branchs; None, wenn der Branch nicht im Archiv liegt."""
    prefix = settings(manifest)['archive_prefix']
    return name[len(prefix):] if name.startswith(prefix) and len(name) > len(prefix) else None


def short_title(config):
    p = (config or {}).get('project') or {}
    return p.get('title_short') or p.get('title') or p.get('working_title') or ''


def has_chapters(config):
    return bool(((config or {}).get('structure') or {}).get('chapters'))


def default_branch(cwd=ROOT):
    """Standard-Branch: GHOSTWRITER_DEFAULT_BRANCH (Actions), sonst origin/HEAD, sonst None."""
    import os
    env = os.environ.get('GHOSTWRITER_DEFAULT_BRANCH')
    if env:
        return env
    head = git('symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD', cwd=cwd).strip()
    return head.split('/', 1)[1] if '/' in head else None


def is_book(name, config, manifest=None, default=None):
    """Erkennungsregel (siehe oben). config = ghostwriter.yml des Branchs (dict, None = fehlt).
    default = Standard-Branch: Er ist ein Buch, wenn er Kapitel hat (Einzelbuch), auch wenn er in skip_branches steht."""
    s = settings(manifest)
    if default and name == default:
        return has_chapters(config)
    if any(fnmatch.fnmatch(name, pat) for pat in s['skip']):
        return False
    if name.startswith(s['archive_prefix']):
        return False   # archiviertes Buch: eigener Abschnitt im Regal (#761)
    if name.startswith(s['book_prefix']):
        return config is not None
    return has_chapters(config)


def describe(name, config, manifest=None):
    p = effective_project(config)
    short = short_title(config)
    return {'branch': name, 'title': p.get('title') or p.get('working_title') or '', 'title_short': short,
            'slug': slug(short) + tag_suffix(p), 'language': p.get('language') or '',
            **({'translation_of': p['translation_of']} if p.get('translation_of') else {}), 'status': 'ready' if has_chapters(config) else 'setup',
            'current_edition': p.get('current_edition', 0) or 0,
            'work_branch': work_branch(name, manifest)}


def translation_hints(book_list):
    """{branch: [Hinweis]} für Übersetzungen (#845): Original fehlt, oder der Titel der Fassung ist noch der des Originals.
    Hinweise, keine Fehler."""
    by_branch = {b['branch']: b for b in book_list}
    out = {}
    for b in book_list:
        origin = b.get('translation_of')
        if not origin:
            continue
        orig = by_branch.get(origin)
        if orig is None:
            out[b['branch']] = [f'Original-Zweig {origin} nicht gefunden']
        elif b['title'] and b['title'] == orig['title']:
            out[b['branch']] = ['Titel der Fassung noch nicht übersetzt']
    return out


def books(branch_configs, manifest=None, default=None):
    """branch_configs: {branch: config|None} -> Liste der Bücher (sortiert nach Branch)."""
    return [describe(n, c, manifest) for n, c in sorted(branch_configs.items()) if is_book(n, c, manifest, default)]


def archived_books(branch_configs, manifest=None, default=None):
    """Archivierte Bücher (#761) aus `archiv/…`: Regal-Eintrag mit dem ursprünglichen Branch und dem Archiv-Branch."""
    out = []
    for name, config in sorted(branch_configs.items()):
        original = unarchive_branch(name, manifest)
        if not original or not is_book(original, config, manifest, default):
            continue
        entry = describe(original, config, manifest)
        entry['archived_branch'] = name
        out.append(entry)
    return out


EDITION_SUFFIX = re.compile(r'-auflage-(\d+)')


def edition_branches(book_list):
    """{branch: (haupt-branch, N)} für Auflagenstände auf eigenen Branches (#235).

    Ein Branch ist Auflage N eines Buchs, wenn er genau <buch-branch>-auflage-N heißt und
    <buch-branch> selbst ein Buch ist. Die Zuordnung hängt am Branch (Buchidentität), nicht
    am Titel; gleichnamige Bücher bleiben so getrennt. Freigabe- und Korrekturbranches
    heißen anders und werden keine Auflagen."""
    names = {b['branch'] for b in book_list}
    out = {}
    for name in names:
        for main_branch in names:
            m = EDITION_SUFFIX.fullmatch(name[len(main_branch):]) if name.startswith(main_branch) else None
            if m and main_branch != name:
                out[name] = (main_branch, int(m.group(1)))
    return out


def split_editions(book_list):
    """(Bücher ohne Auflagen-Branches, {haupt-branch: [{number, branch}]})."""
    eds = edition_branches(book_list)
    grouped = {}
    for name, (main_branch, number) in eds.items():
        grouped.setdefault(main_branch, []).append({'number': number, 'branch': name})
    return [b for b in book_list if b['branch'] not in eds], grouped


def duplicates(book_list):
    """{slug: [branches]} für Kurztitel, die mehr als ein Buch hat (Auflagen-Tags wären nicht eindeutig).
    Auflagen-Branches eines Buchs tragen dessen Kurztitel und zählen nicht doppelt (#235)."""
    seen = {}
    for b in split_editions(book_list)[0]:
        if b['slug']:
            seen.setdefault(b['slug'], []).append(b['branch'])
    return {k: v for k, v in seen.items() if len(v) > 1}


SITE_REPO = re.compile(r'^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?/[A-Za-z0-9._-]{1,100}$')


def own_repo(path='.'):
    """owner/name des Remotes origin; leer, wenn nicht erkennbar (kein Remote, keine GitHub-Adresse)."""
    try:
        url = subprocess.run(['git', '-C', str(path), 'remote', 'get-url', 'origin'],
                             capture_output=True, text=True).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ''
    m = re.search(r'github\.com[:/]+([^/]+)/(.+?)(?:\.git)?$', url)
    return f'{m.group(1)}/{m.group(2)}' if m else ''


def current_branch(cwd=ROOT):
    """Aktueller Branch im Ordner (leer, wenn nicht erkennbar, z. B. außerhalb eines Git-Repositorys)."""
    return git('rev-parse', '--abbrev-ref', 'HEAD', cwd=cwd).strip()


def book_series(repo=ROOT):
    """(Serie, Bandnummer) des Buchs im Ordner `repo`; (None, None), wenn es in keiner Reihe steht (#1792).

    Die Reihen liegen auf dem Standard-Branch (`series/`); `series.load_all` liest sie auch von einem Buch-Branch aus.
    """
    import series
    try:
        return series.of(series.load_all(repo), current_branch(repo))
    except (OSError, subprocess.SubprocessError):
        return None, None


def effective_site_title(cfg, own=''):
    """Wirksamer Seitentitel (#1790): public.site_title, sonst der Name des Repositorys, sonst der Titel der Bibliothek.
    Rückgabe: (Titel, Herkunft als Text)."""
    pub = (cfg or {}).get('public')
    wanted = pub.get('site_title') if isinstance(pub, dict) else None
    if isinstance(wanted, str) and wanted.strip():
        return wanted.strip(), 'public.site_title'
    name = (own or '').split('/')[-1]
    if name:
        return name, 'Name des Repositorys'
    return ((cfg or {}).get('project') or {}).get('title') or 'GhostWriter', 'Titel der Bibliothek'


def site_repo_problems(cfg, own=''):
    """`public.site_repo` (#925): Meldungen zu Name und Gebrauch; fehlt die Angabe, ist alles in Ordnung."""
    pub = (cfg or {}).get('public')
    value = pub.get('site_repo') if isinstance(pub, dict) else None
    if value is None:
        return [], []
    if isinstance(value, str) and value.strip() != value:
        return [f'public.site_repo „{value}“ hat Leerzeichen am Rand; die Form ist owner/name ohne Leerzeichen (#1782)'], []
    if not isinstance(value, str) or not SITE_REPO.match(value) or value.endswith('.git') \
            or value.split('/', 1)[1] in ('.', '..'):
        return [f'public.site_repo „{value}“ ist kein Repo-Name der Form owner/name '
                '(Buchstaben, Ziffern, - im Besitzer; Buchstaben, Ziffern, . _ - im Namen)'], []
    warnings = []
    if pub.get('site') is not True:
        warnings.append(f'public.site_repo {value} gilt nur mit public.site: true')
    if own and value.lower() == own.lower():
        warnings.append(f'public.site_repo {value} zeigt auf die Bibliothek selbst: dann erscheint die Seite '
                        'aus der Bibliothek statt aus einem eigenen Seiten-Repo')
    return [], warnings


SITE_KEYS = ('SITE_DEPLOY_KEY', 'SITE_TOKEN')


def public_field_schema(field):
    """Regel eines Feldes aus dem Block public (schemas/ghostwriter.schema.json); {} ohne lesbares Schema."""
    try:
        schema = json.loads((ROOT / 'schemas' / 'ghostwriter.schema.json').read_text(encoding='utf-8'))
        return schema['properties']['public']['properties'].get(field) or {}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def site_keys(previous=None):
    """{Secret-Name: True|False|None} für die Schlüssel des Seiten-Repos; None = Stand unbekannt (ohne SECRETS_PRESENT)."""
    import secret_check
    present = secret_check.presence()
    if present is None:
        return {n: (previous or {}).get(n) for n in SITE_KEYS}
    return {n: present.get(n) is True for n in SITE_KEYS}


def site_state(cfg, own='', previous=None, repo=None):
    """Zustand der Website in der Bibliothek (#1768): Werte, Vorhandensein der Schlüssel, Befunde.

    Schlüsselwerte werden nie gelesen; `key` nennt nur den Namen des gefundenen Secrets.
    `repo` (Ordner des Buchs) ergänzt die Reihe und `public.standalone` für die Darstellung als Einzelbuch (#1792).
    """
    pub = (cfg or {}).get('public')
    pub = pub if isinstance(pub, dict) else {}
    errors, warnings = site_repo_problems(cfg, own=own)
    known = site_keys(previous)
    title, title_origin = effective_site_title(cfg, own)
    ser, volume = book_series(repo) if repo else (None, None)
    standalone = pub.get('standalone') is True
    if standalone and ser is None:
        warnings.append('public.standalone ist gesetzt, dieser Branch gehört aber zu keiner Reihe: er erscheint ohnehin '
                        'als Einzelbuch im Regal; der Wert wirkt, sobald das Buch Band einer Reihe ist')
    return {'site': pub.get('site') is True, 'site_repo': str(pub.get('site_repo') or ''),
            'theme': str(pub.get('theme') or public_field_schema('theme').get('default') or 'neutral'),
            'site_title': str(pub.get('site_title') or ''),
            'site_title_effective': title, 'site_title_origin': title_origin,
            'shelf_sort': str(pub.get('shelf_sort') or (public_field_schema('shelf_sort').get('enum') or ['reihe'])[0]),
            'standalone': standalone,
            'series': {'id': ser.get('id', ''), 'title': ser.get('title', ''), 'volume': volume} if ser else None,
            'search': pub.get('search') is True,
            'feedback': str(pub.get('feedback') or 'off'),
            'key': next((n for n in SITE_KEYS if known.get(n)), ''),
            'keys': {n: known.get(n) for n in SITE_KEYS},
            'errors': errors, 'warnings': warnings}


def site_values(values):
    """Werte prüfen und für den Block public übersetzen; ValueError nennt den erlaubten Wert."""
    out = {}
    for field, value in (values or {}).items():
        if field == 'site_repo':
            pattern = public_field_schema('site_repo').get('pattern') or SITE_REPO.pattern
            if value and (not re.match(pattern, value) or value.endswith('.git')):
                raise ValueError(f'Seiten-Repo „{value}“ ist kein Name der Form owner/name')
        elif field in ('theme', 'feedback', 'shelf_sort'):
            allowed = public_field_schema(field).get('enum') or ()
            if value not in allowed:
                raise ValueError(f'{field} „{value}“ ist nicht erlaubt: {", ".join(allowed)}')
        elif field == 'site_title' and not (value or '').strip():
            raise ValueError('site_title darf nicht leer sein; ohne Angabe gilt der Name des Repositorys')
        elif field == 'standalone' and not isinstance(value, bool):
            raise ValueError(f'standalone „{value}“ ist kein Wahrheitswert: an oder aus')
        out[field] = value
    return out


def name_check(title_short, book_list, manifest=None):
    """Branch-Name und Tag-Slug für ein neues Buch; taken = Liste der Gründe, warum er vergeben ist."""
    s = slug(title_short)
    branch = book_branch(title_short, manifest)
    taken = []
    if not s:
        taken.append('Kurztitel ergibt keinen Namen (nur Sonderzeichen)')
    for b in book_list:
        if b['branch'] == branch:
            taken.append(f'Branch {branch} gibt es schon')
        elif s and b['slug'] == s:
            taken.append(f'Kurztitel wie bei {b["branch"]} (Auflagen-Tags wären nicht eindeutig)')
    return {'branch': branch, 'slug': s, 'work_branch': work_branch(branch, manifest), 'taken': taken}


# ---------- Git ----------

def git(*args, cwd=ROOT):
    return subprocess.run(['git', *args], cwd=cwd, capture_output=True, text=True).stdout


def branch_configs(namespace='refs/remotes/origin', cwd=ROOT):
    """{branch: ghostwriter.yml als dict oder None} für alle Branches unter namespace."""
    out = {}
    for ref in git('for-each-ref', '--format=%(refname)', namespace, cwd=cwd).split():
        name = ref[len(namespace) + 1:]
        if name == 'HEAD':
            continue
        text = subprocess.run(['git', 'show', f'{ref}:ghostwriter.yml'], cwd=cwd, capture_output=True, text=True)
        try:
            out[name] = (yaml.safe_load(text.stdout) or {}) if text.returncode == 0 else None
        except yaml.YAMLError:
            out[name] = None
    return out


def book_stats(ref, cwd=ROOT):
    """Kennzahlen eines Buch-Branchs aus einem temporären Worktree (wie die Übersichtsdatei)."""
    import shutil
    import tempfile
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import build_index
    from render_view import load
    tmp = tempfile.mkdtemp(prefix='gw-lib-')
    try:
        subprocess.run(['git', 'worktree', 'add', '-q', '--detach', tmp, ref], cwd=cwd, check=True, capture_output=True)
        base, config = load(tmp)
        import migrate_project
        import schreibziele
        dv = migrate_project.get_version(base)
        extra = {'data_version': dv, 'migration_pending': dv < migrate_project.DATA_VERSION,
                 'auto_merge': (config.get('changes') or {}).get('auto_merge') is True,
                 'secret_names': sorted(build_index.secret_names(config))}
        if not has_chapters(config):
            return {'chapters_total': 0, 'chapters_approved': 0, 'sections_total': 0, 'sections_approved': 0,
                    'cost': build_index.cost(0, False), **extra}
        idx = build_index.build(base, config)
        extra['progress'] = idx.get('progress') or schreibziele.progress(tmp, config, ref=ref, cwd=cwd)
        chs = idx['chapters']
        tconf = config.get('translation')
        if isinstance(tconf, dict) and effective_project(config).get('translation_of'):
            idx['project']['cost'] = cost_since(base, config, tconf.get('created_at'), build_index)   # #904: nichts vom Original erben
        return {'chapters_total': len(chs), 'chapters_approved': sum(c['status'] == 'approved' for c in chs),
                'sections_total': sum(c['sections_total'] for c in chs),
                'sections_approved': sum(c['sections_approved'] for c in chs), 'cost': idx['project']['cost'], **extra}
    finally:
        subprocess.run(['git', 'worktree', 'remove', '--force', tmp], cwd=cwd, capture_output=True)
        shutil.rmtree(tmp, ignore_errors=True)


def _when(text):
    """ISO-Zeitpunkt → datetime mit Zeitzone (UTC, wenn keine angegeben), sonst None."""
    import datetime
    try:
        d = datetime.datetime.fromisoformat(str(text).replace('Z', '+00:00'))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=datetime.timezone.utc)


def cost_since(base, config, since, build_index):
    """Kosten einer Sprachfassung (#904): nur Einträge, die ab `translation.created_at` entstanden sind (Kopien aus dem Original
    zählen nicht). Ohne lesbaren Zeitpunkt oder ohne Datum am Eintrag: unbekannt (`–`), nie die kopierten Beträge."""
    import render_view as rv
    start = _when(since)
    entries = []
    for ch in config['structure']['chapters']:
        entries += rv.chapter_costs(base, ch)
        for s in ch['sections']:
            entries += rv.section_costs(base, ch, s)
    entries += rv.cost_entries(base, base / 'costs' / 'project.yml')
    kept = [e for e in entries if start and (_when(e.get('occurred_at')) or start - start.resolution) >= start]
    amount, estimated = rv.total(kept)
    return build_index.cost(amount, estimated)


def _manuscript_body(text):
    """Normalisierter Text unter „## Manuskript“ einer Abschnittsdatei (ohne Kopf), sonst der Textkörper nach dem Kopf."""
    text = re.sub(r'\A---\n.*?\n---\n', '', text or '', count=1, flags=re.S)
    if '\n## Manuskript\n' in '\n' + text:
        text = ('\n' + text).split('\n## Manuskript\n', 1)[1]
    return re.sub(r'\s+', ' ', text).strip()


def _section_status(text):
    """`status` aus dem Kopf einer Abschnittsdatei (leer, wenn nicht lesbar)."""
    m = re.match(r'---\n(.*?)\n---\n', text or '', re.S)
    try:
        head = yaml.safe_load(m.group(1)) if m else None
    except yaml.YAMLError:
        return ''
    return str(head.get('status') or '') if isinstance(head, dict) else ''


def translated_sections(config, ref, origin_ref, cwd=ROOT):
    """(übersetzt, gesamt) für eine Übersetzung (#845, Q56): Abschnitte, deren Manuskript sich von der gleichnamigen Datei im
    Original unterscheidet (nur Dateivergleich, keine KI). Unveränderte und leere Abschnitte zählen nicht; ein Abschnitt, den
    das Original nicht hat, zählt, wenn er Text hat. None, wenn das Original fehlt."""
    if not git('rev-parse', '-q', '--verify', origin_ref, cwd=cwd).strip():
        return None
    done = total = approved = chapters_approved = 0
    for ch in ((config or {}).get('structure') or {}).get('chapters') or []:
        ch_total = ch_ok = 0
        for s in ch.get('sections') or []:
            path = s.get('path')
            if not path:
                continue
            total += 1
            ch_total += 1
            mine = subprocess.run(['git', 'show', f'{ref}:{path}'], cwd=cwd, capture_output=True, text=True)
            theirs = subprocess.run(['git', 'show', f'{origin_ref}:{path}'], cwd=cwd, capture_output=True, text=True)
            body = _manuscript_body(mine.stdout) if mine.returncode == 0 else ''
            if body and (theirs.returncode != 0 or body != _manuscript_body(theirs.stdout)):
                done += 1
                if _section_status(mine.stdout) == 'approved':   # #904: nur übersetzte Abschnitte zählen als freigegeben
                    approved += 1
                    ch_ok += 1
        chapters_approved += bool(ch_total) and ch_ok == ch_total
    return done, total, approved, chapters_approved


AUTOMATIC_PENDING_ACTIONS = {'index.build', 'update'}


def pending_commits(book_ref, work_ref, cwd=ROOT):
    """Benutzeränderungen im Arbeits-Branch; automatisch erzeugte Index-/Update-Commits zählen nicht."""
    if not git('rev-parse', '-q', '--verify', work_ref, cwd=cwd).strip():
        return 0
    shas = git('rev-list', f'{book_ref}..{work_ref}', cwd=cwd).split()
    count = 0
    for sha in shas:
        message = git('show', '-s', '--format=%B', sha, cwd=cwd)
        actions = [line.split(':', 1)[1].strip()
                   for line in message.splitlines() if line.startswith('GhostWriter-Aktion:')]
        if not any(action in AUTOMATIC_PENDING_ACTIONS for action in actions):
            count += 1
    return count


CHAT_PREFIX = 'ghostwriter/chat/'


def pull_states(pulls):
    """{head-branch: {state, url}} aus der REST-Liste `GET /pulls?state=all` (#237)."""
    out = {}
    for pr in pulls or []:
        head = ((pr.get('head') or {}).get('ref')) or ''
        if not head.startswith(CHAT_PREFIX):
            continue
        state = 'merged' if pr.get('merged_at') else str(pr.get('state') or '')
        # Ein offener PR hat Vorrang vor älteren geschlossenen derselben Sitzung.
        if head not in out or state == 'open':
            out[head] = {'state': state, 'url': pr.get('html_url') or ''}
    return out


CLAUDE_PREFIX = 'claude/'
PULL_GROUPS = ('changes', 'chat', 'claude', 'other')


def pull_group(head, work_branch):
    """Gruppe eines Änderungspakets nach Kopf-Branch (#985): changes (Arbeits-Branch des Buchs),
    chat (`ghostwriter/chat/`), claude (Claude-Threads, `claude/`), other (alles übrige)."""
    head = str(head or '')
    if work_branch and head == work_branch:
        return 'changes'
    if head.startswith(CHAT_PREFIX):
        return 'chat'
    if head.startswith(CLAUDE_PREFIX):
        return 'claude'
    return 'other'


def open_pull_groups(pulls, book_branch, work_branch):
    """Alle offenen Änderungspakete mit Ziel = Buch-Branch nach Gruppen (#985, Eigentümer sieht alle).

    `pulls`: REST-Liste (`head.ref`/`base.ref`) oder Zeilen mit flachem `head`/`base`; Doppelte (gleiche Nummer)
    zählen einmal. Liefert {'total', 'changes', 'chat', 'claude', 'other', 'items': [{number, head, group,
    author, url}]}; None ohne Pull-Daten."""
    if pulls is None:
        return None
    out = {g: 0 for g in PULL_GROUPS}
    items, seen = [], set()
    for pr in pulls:
        if not isinstance(pr, dict):
            continue
        head, base = pr.get('head'), pr.get('base')
        head = head.get('ref') if isinstance(head, dict) else head
        base = base.get('ref') if isinstance(base, dict) else base
        number = pr.get('number', pr.get('pull_request'))
        state = pr.get('state')
        if (state and state != 'open') or pr.get('merged_at') or base != book_branch or not head:
            continue
        if number is not None:
            if number in seen:
                continue
            seen.add(number)
        group = pull_group(head, work_branch)
        out[group] += 1
        items.append({'number': number, 'head': head, 'group': group,
                      'author': (pr.get('user') or {}).get('login') or '', 'url': pr.get('html_url') or pr.get('url') or ''})
    out['total'] = len(items)
    out['items'] = items
    return out


def session_backups(namespace='refs/remotes/origin', cwd=ROOT, pulls=None):
    """Offene Sitzungssicherungen (#237): nur Metadaten aus conversations/<id>/session.json.

    Übernommen (Sicherungsstand im Zielbranch enthalten oder PR gemergt) und verworfen
    (PR ohne Merge geschlossen) fallen heraus, auch wenn der Branch noch existiert.
    status: open (PR offen) | pr_pending (gesichert, Änderungspaket fehlt) | unknown (ohne
    PR-Daten). Neueste Sicherung zuerst; ohne Zeitpunkt am Ende."""
    states = None if pulls is None else pull_states(pulls)
    out = []
    for ref in git('for-each-ref', '--format=%(refname)', f'{namespace}/{CHAT_PREFIX}', cwd=cwd).split():
        branch = ref[len(namespace) + 1:]
        session = branch[len(CHAT_PREFIX):]
        raw = subprocess.run(['git', 'show', f'{ref}:conversations/{session}/session.json'], cwd=cwd,
                             capture_output=True, text=True)
        try:
            info = json.loads(raw.stdout) if raw.returncode == 0 else None
        except ValueError:
            info = None
        if not isinstance(info, dict) or info.get('session') != session:
            continue
        base = str(info.get('base') or '')
        base_ref = f'{namespace}/{base}'
        if base and git('rev-parse', '-q', '--verify', base_ref, cwd=cwd).strip() and subprocess.run(
                ['git', 'merge-base', '--is-ancestor', ref, base_ref], cwd=cwd, capture_output=True).returncode == 0:
            continue  # bereits übernommen
        pr = (states or {}).get(branch)
        if pr and pr['state'] in ('merged', 'closed'):
            continue  # übernommen oder bewusst verworfen
        status = 'unknown' if states is None else ('open' if pr else 'pr_pending')
        context = info.get('context') or {}
        last = info.get('last_saved') or {}
        out.append({'session': session, 'branch': branch, 'base': base,
                    'project': str(context.get('project') or ''), 'book_branch': str(context.get('book_branch') or ''),
                    'saved_at': last.get('at') or '', 'origin': last.get('origin') or {},
                    'status': status, 'pr': (pr or {}).get('url', '')})
    return sorted(out, key=lambda x: (x['saved_at'] != '', x['saved_at']), reverse=True)


def build_library(namespace='refs/remotes/origin', cwd=ROOT, manifest=None, pulls=None):
    manifest = manifest or load_manifest()
    configs = branch_configs(namespace, cwd)
    out = []
    found, edition_refs = split_editions(books(configs, manifest, default_branch(cwd)))
    for b in found:
        ref = f'{namespace}/{b["branch"]}'
        p = (configs[b['branch']] or {}).get('project') or {}
        entry = dict(b, author=p.get('author') or '')
        entry.update(book_stats(ref, cwd))
        if b.get('translation_of'):   # Q56 (#845): „x von N übersetzt“ aus dem Textvergleich mit dem Original
            tr = translated_sections(configs[b['branch']], ref, f'{namespace}/{b["translation_of"]}', cwd)
            if tr is not None:
                # #904: Eine Sprachfassung erbt keine Freigaben des Originals; es zählen nur übersetzte und freigegebene Abschnitte
                entry['sections_translated'] = tr[0]
                entry['sections_approved'], entry['chapters_approved'] = tr[2], tr[3]
        tconf = (configs[b['branch']] or {}).get('translation')
        if isinstance(tconf, dict) and b.get('translation_of'):   # #904: eigene Auflagenzählung und Kosten der Fassung
            if tconf.get('source_edition') is not None:
                entry['based_on_edition'] = tconf['source_edition']
            # Kosten: book_stats zählt bei einer Fassung nur Einträge ab `translation.created_at`
        work = f'{namespace}/{b["work_branch"]}'
        entry['pending'] = pending_commits(ref, work, cwd)
        groups = open_pull_groups(pulls, b['branch'], b['work_branch'])   # #985: alle offenen Pakete, nicht nur der Arbeits-Branch
        if groups and groups['total']:
            entry['open_pulls'] = {g: groups[g] for g in ('total',) + PULL_GROUPS}
        entry['updated_at'] = git('log', '-1', '--format=%cI', ref, cwd=cwd).strip()
        entry['last_commit'] = git('log', '-1', '--format=%s', ref, cwd=cwd).strip()
        entry['editions'] = merge_editions(editions(entry['slug'], cwd), edition_refs.get(b['branch'], []), namespace, cwd)
        entry['last_edition'] = last_edition(entry['slug'], cwd)
        out.append(entry)
    hints = translation_hints(out)   # #845: Übersetzungen (Original fehlt, Titel noch nicht übersetzt)
    for b in out:
        if b['branch'] in hints:
            b['hints'] = hints[b['branch']]
    names = sorted({'GHOSTWRITER_UPDATE_TOKEN'} | {n for b in out for n in b.pop('secret_names', [])})
    try:   # Hintergrund-Warteschlange je Buch (#484): nur aus Auftrags- und Laufdateien
        import jobs
        status = jobs.remote_status(cwd, namespace + '/')
    except Exception:   # noqa: BLE001 – ohne Warteschlange keine Zahlen
        status = {}
    for b in out:
        if b['branch'] in status:
            b['jobs'] = {k: v for k, v in status[b['branch']].items() if k in ('done', 'failed', 'waiting', 'waiting_budget')}
    try:   # ausgecheckte Bereiche je Buch (#572): nur aus checkouts.yml des Buch-Branchs
        import checkout
        for b in out:
            found = checkout.ref_checkouts(cwd, f'{namespace}/{b["branch"]}')
            if found:
                b['checkouts'] = found
    except Exception:   # noqa: BLE001 – ohne lesbare Checkouts keine Anzeige
        pass
    data = {'format': 1, 'repo': current_repo(cwd), 'program': program_info(cwd, manifest), 'secret_names': names,
            'books': out, 'sessions': session_backups(namespace, cwd, pulls)}
    archived = archived_books(configs, manifest, default_branch(cwd))   # #761: eigener Abschnitt im Regal
    if archived:
        data['archived'] = archived
    ser = series_entries(cwd, out)
    if ser:
        data['series'] = ser
    try:   # Dynamische Sammelbände (#1579): nur wenn das Plugin sammelband eingeschaltet ist
        import build_collection as gw_collections
        cols = gw_collections.shelf_entries(cwd)
        if cols:
            data['collections'] = cols
    except Exception:   # noqa: BLE001 – ein kaputter Sammelband verhindert das Regal nicht
        pass
    return data


def series_entries(cwd, book_list):
    """Serien vom Standard-Branch (#116) für library.json; trägt bei den Büchern series und volume ein."""
    import series
    all_s = series.load_all(cwd)
    by_branch = {b['branch']: b for b in book_list}
    out = []
    for s in all_s.values():
        vols = series.volumes(s)
        for n, br in enumerate(vols, start=1):
            if br in by_branch:
                by_branch[br]['series'], by_branch[br]['volume'] = s['id'], n
        out.append({k: s.get(k, '') for k in ('id', 'title', 'subtitle', 'kind', 'description')} | {'volumes': vols})
    return out


def editions(slug, cwd=ROOT):
    """Alle Auflagen eines Buchs aus den Tags <slug>-auflage-N, numerisch sortiert: [{tag, number, date}]."""
    if not slug:
        return []
    found = []
    for tag in git('tag', '--list', f'{slug}-auflage-*', cwd=cwd).split():
        m = re.fullmatch(re.escape(slug) + r'-auflage-(\d+)', tag)
        if m:
            found.append({'tag': tag, 'number': int(m.group(1)),
                          'date': git('log', '-1', '--format=%cI', tag, cwd=cwd).strip()})
    return sorted(found, key=lambda e: e['number'])


def merge_editions(tags, branches, namespace='refs/remotes/origin', cwd=ROOT):
    """Tags und Auflagen-Branches je Nummer zusammenführen: [{number, tag, date, branch}] (#235)."""
    by_number = {e['number']: dict(e, branch='') for e in tags}
    for e in branches:
        entry = by_number.setdefault(e['number'], {'number': e['number'], 'tag': '', 'date': ''})
        entry['branch'] = e['branch']
        if not entry['date']:
            entry['date'] = git('log', '-1', '--format=%cI', f'{namespace}/{e["branch"]}', cwd=cwd).strip()
    return [by_number[n] for n in sorted(by_number)]


def last_edition(slug, cwd=ROOT):
    """Neueste Auflage eines Buchs aus den Tags <slug>-auflage-N: {tag, number, date} oder None."""
    found = editions(slug, cwd)
    return found[-1] if found else None


def current_repo(cwd=ROOT):
    """owner/name dieses Repositorys: GITHUB_REPOSITORY (Actions), sonst origin; '' wenn nicht erkennbar."""
    env = os.environ.get('GITHUB_REPOSITORY', '').strip()
    if re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', env):
        return env
    url = git('remote', 'get-url', 'origin', cwd=cwd).strip()
    m = re.search(r'github\.com[:/]([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+?)(?:\.git)?/?$', url)
    return m.group(1) if m else ''


def program_info(cwd=ROOT, manifest=None):
    """Installierte Programmversion, fester UI-Commit und letzter Update-Lauf (Standard-Branch)."""
    manifest = manifest or load_manifest()
    ui_path = Path(cwd, 'templates', 'ui', 'ghostwriter-ui.yml')
    ui = yaml.safe_load(ui_path.read_text(encoding='utf-8')) if ui_path.is_file() else {}
    sk_path = Path(cwd, 'ghostwriter-skills.yml')
    sk = yaml.safe_load(sk_path.read_text(encoding='utf-8')) if sk_path.is_file() else {}
    st_path = Path(cwd, '.ghostwriter', 'update.yml')
    st = yaml.safe_load(st_path.read_text(encoding='utf-8')) if st_path.is_file() else {}
    up = manifest.get('upstream') or {}
    return {'version': str(manifest.get('version', '')), 'upstream': f'{up.get("repo", "")}:{up.get("ref", "main")}',
            'ui_version': str((ui or {}).get('version', '')), 'ui_commit': (ui or {}).get('commit', ''),
            'skills_version': str((sk or {}).get('version', '')),
            'last_update': (st or {}).get('updated_at', ''), 'skipped_workflows': (st or {}).get('skipped_workflows') or []}


def secrets_presence(names, previous=None):
    """{name: True|False|None} aus SECRETS_PRESENT (scripts/secret_check.py); ohne SECRETS_PRESENT der bisherige Stand."""
    import secret_check
    return secret_check.state(names, previous)


# ---------- Neues Buch (#38) ----------

def set_project_fields(text, fields):
    """Felder im Block project: von ghostwriter.yml setzen, ohne Kommentare und Format zu ändern."""
    return set_block_fields(text, 'project', fields)


def set_structure_fields(text, fields):
    """Felder im Block structure setzen; fehlende Felder hinter den vorhandenen einfügen (#707)."""
    return set_block_fields_new(text, 'structure', fields)


def set_public_fields(text, fields):
    """Felder im Block public setzen; fehlt der Block, ihn anlegen (#1768)."""
    return set_block_fields_new(text, 'public', fields)


def set_block_fields_new(text, top, fields):
    """Felder im Block `top` setzen; fehlt der Block, ihn mit diesen Feldern anlegen."""
    lines = text.splitlines(keepends=True)
    start = next((i for i, line in enumerate(lines) if re.match(rf'^{re.escape(top)}:\s*(#.*)?$', line)), None)
    if start is None:
        if not fields:
            return text
        body = ''.join(f'  {key}: {json.dumps(value, ensure_ascii=False)}\n' for key, value in fields.items())
        return text.rstrip('\n') + f'\n{top}:\n' + body
    end = start + 1
    while end < len(lines) and (not lines[end].strip() or re.match(r'^\s', lines[end]) or re.match(r'^-\s', lines[end])):
        end += 1
    for key, value in fields.items():
        found = next((i for i in range(start + 1, end) if re.match(rf'^  {re.escape(key)}:(\s|$)', lines[i])), None)
        if found is not None:
            comment = re.search(r'(\s*#.*)?(\n?)$', lines[found]).group(1) or ''
            lines[found] = f'  {key}: {json.dumps(value, ensure_ascii=False)}{comment}\n'
        else:
            pos = end
            while pos > start + 1 and not lines[pos - 1].strip():
                pos -= 1
            lines.insert(pos, f'  {key}: {json.dumps(value, ensure_ascii=False)}\n')
            end += 1
    return ''.join(lines)


def set_block_fields(text, top, fields):
    """Felder im Block `top` setzen, ohne Kommentare und Format der übrigen Zeilen zu ändern."""
    lines = text.splitlines(keepends=True)
    inside = False
    for i, line in enumerate(lines):
        if re.match(rf'^{re.escape(top)}:\s*(#.*)?$', line):
            inside = True
            continue
        if inside and re.match(r'^\S', line):
            break
        m = re.match(r'^(  )([a-z_]+):(\s*)("[^"]*"|\S*)(\s*#.*)?(\n?)$', line) if inside else None
        if m and m.group(2) in fields:
            lines[i] = f'{m.group(1)}{m.group(2)}:{m.group(3) or " "}{json.dumps(fields[m.group(2)], ensure_ascii=False)}{m.group(5) or ""}{m.group(6)}'
    return ''.join(lines)


def new_book(title, short='', author='', found=(), manifest=None):
    """Prüfung und Werte für ein neues Buch: {branch, slug, work_branch, taken, fields}."""
    short = (short or title).strip()
    r = name_check(short, list(found), manifest)
    if not (title or '').strip():
        r['taken'].insert(0, 'Arbeitstitel fehlt')
    r['fields'] = {'working_title': title.strip(), 'title_short': short, 'author': (author or '').strip()}
    return r


BOT_IDENTITY = ['-c', 'user.name=GhostWriter', '-c', 'user.email=ghostwriter@users.noreply.github.com']


def commit_identity(cwd='.'):
    """Git-Benutzer für Commits aus dem Chat oder lokal (#442).

    In GitHub Actions der feste Benutzer „GhostWriter“. Sonst der Git-Benutzer aus assistant.yml
    (CLAUDE.md, Punkt 4), dann die vorhandene git config; nur wenn beides fehlt, „GhostWriter“.
    Ergebnis: Argumente vor dem git-Befehl (leer = git config gilt).
    """
    import os
    if os.environ.get('GITHUB_ACTIONS') == 'true':
        return BOT_IDENTITY
    profile_file = Path(cwd, 'assistant.yml')
    try:
        git = ((yaml.safe_load(profile_file.read_text(encoding='utf-8')) or {}).get('git') or {}) if profile_file.is_file() else {}
    except yaml.YAMLError:
        git = {}
    if isinstance(git, dict) and str(git.get('name') or '').strip() and str(git.get('email') or '').strip():
        return ['-c', f'user.name={str(git["name"]).strip()}', '-c', f'user.email={str(git["email"]).strip()}']
    configured = subprocess.run(['git', 'config', 'user.name'], cwd=cwd, capture_output=True, text=True).stdout.strip()
    return [] if configured else BOT_IDENTITY


def create_book(title, short='', author='', cwd=ROOT, namespace='refs/remotes/origin', manifest=None, base='HEAD', series_id='', subsections=False):
    """Lokal: Branch buch/<slug> von base anlegen, ghostwriter.yml setzen, ein Commit. Gibt das Ergebnis von new_book zurück.
    Mit series_id (#116) zusätzlich ein Commit auf base (Standard-Branch): das Buch als nächster Band der Serie.
    Mit subsections=True wird die Feingliederung (#707) beim Anlegen eingeschaltet."""
    import datetime
    manifest = manifest or load_manifest()
    found = books(branch_configs(namespace, cwd), manifest, default_branch(cwd))
    found += [b for b in books(branch_configs('refs/heads', cwd), manifest, default_branch(cwd)) if b['branch'] not in {x['branch'] for x in found}]
    r = new_book(title, short, author, found, manifest)
    if series_id:
        import series
        try:
            series.get(cwd, series_id)
        except SystemExit as e:
            r['taken'].append(str(e))
    if r['taken']:
        return r
    run = lambda *a: subprocess.run(['git', *a], cwd=cwd, check=True, capture_output=True, text=True)
    who = commit_identity(cwd)   # vor dem Wechsel: assistant.yml liegt auf dem Standard-Branch (#442)
    start = run('rev-parse', '--abbrev-ref', base).stdout.strip()
    run('switch', '-q', '-c', r['branch'], base)
    cfg = Path(cwd, 'ghostwriter.yml')
    text = set_project_fields(cfg.read_text(encoding='utf-8'), r['fields'])
    if subsections:
        text = set_structure_fields(text, {'subsections': True})
    cfg.write_text(text, encoding='utf-8')
    paths = ['ghostwriter.yml']
    state = Path(cwd, '.ghostwriter', 'update.yml')
    if not state.is_file():   # Programmstand des Standard-Branchs festhalten (wie nach einem Update)
        up = manifest.get('upstream') or {}
        state.parent.mkdir(exist_ok=True)
        state.write_text(yaml.safe_dump({
            'upstream': f'{up.get("repo", "")}:{up.get("ref", "main")}', 'version': str(manifest.get('version', '')),
            'commit': run('rev-parse', base).stdout.strip(),
            'updated_at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
            'skipped_workflows': []}, sort_keys=False), encoding='utf-8')
        paths.append('.ghostwriter/update.yml')
    run('add', *paths)
    run('rm', '-r', '-q', '--ignore-unmatch', 'series')   # Serien bleiben auf dem Standard-Branch (#116)
    run('rm', '-r', '-q', '--ignore-unmatch', 'sources')   # geteilte Quellen der Bibliothek bleiben auf dem Standard-Branch; das Buch beginnt mit den eigenen (#789)
    run('rm', '-r', '-q', '--ignore-unmatch', 'plugins')   # Plugin-Daten der Bibliothek bleiben auf dem Standard-Branch; das Buch beginnt mit der eigenen Ebene (#812-b)
    run('rm', '-q', '--ignore-unmatch', 'assistant.yml')   # das Profil gehört auf den Standard-Branch (#706): sonst scheitert assistant.check() nach der Strukturanlage
    run(*who, 'commit', '-q',
        '-m', f'Neues Buch angelegt: {r["fields"]["working_title"]}', '-m', 'GhostWriter-Aktion: library.book.create')
    if series_id:
        import series
        run('switch', '-q', start)
        s, n = series.add(cwd, series_id, r['branch'])
        run('add', str(series.series_file('.', s['id'])))
        run(*who, 'commit', '-q',
            '-m', f'Band {n} zur Serie „{s["title"]}“ hinzugefügt', '-m', 'GhostWriter-Aktion: library.book.create')
        r['series'], r['volume'] = s['id'], n
        run('switch', '-q', r['branch'])
    return r


def general_skills(cwd=ROOT):
    """Namen der allgemeinen Skills: einzige Quelle sind die Schlüssel unter `skills:` in ghostwriter-skills.yml (#584)."""
    lock = Path(cwd, 'ghostwriter-skills.yml')
    if not lock.is_file():
        lock = ROOT / 'ghostwriter-skills.yml'   # Prüfung eines fremden Ordners: die Liste dieses Programms gilt
    data = yaml.safe_load(lock.read_text(encoding='utf-8')) if lock.is_file() else None
    skills = (data or {}).get('skills') if isinstance(data, dict) else None
    return set(skills) if isinstance(skills, dict) else set()


def program_problems(cwd=ROOT, namespace='refs/remotes/origin', manifest=None):
    """Hauptrepository ohne Buchinhalte (#48): (fehler, warnungen).
    Buch-Branches und Auflagen-Tags sind seit dem Umzug des Testbuchs Fehler; warnungen bleibt für spätere Hinweise."""
    manifest = manifest or load_manifest()
    errors, warnings = [], []
    cfg_path = Path(cwd, 'ghostwriter.yml')
    cfg = yaml.safe_load(cfg_path.read_text(encoding='utf-8')) if cfg_path.is_file() else {}
    if has_chapters(cfg):
        errors.append('ghostwriter.yml im Programm-Repository hat Kapitel; Bücher gehören in ein eigenes Repository')
    for d in ('chapters', 'matter', 'cover', 'characters', 'research', 'costs', 'series', 'sources'):
        files = [p for p in Path(cwd, d).rglob('*') if p.is_file() and p.name != '.gitkeep'] if Path(cwd, d).is_dir() else []
        if files:
            errors.append(f'{d}/ enthält Buchdateien ({len(files)})')
    if Path(cwd, 'ghostwriter-plugins.yml').is_file():
        errors.append('ghostwriter-plugins.yml im Programm-Repository; eingespielte Plugins gehören in das Buch-Repository (ghostwriter-plugins#2)')
    if Path(cwd, 'assistant.yml').is_file():
        errors.append('assistant.yml im Programm-Repository; das Assistenten-Profil gehört in das Buch-Repository (#136)')
    skills = Path(cwd, '.claude', 'skills')
    general = general_skills(cwd)
    for d in sorted(skills.iterdir()) if skills.is_dir() else []:
        if d.is_dir() and d.name not in general:
            errors.append(f'.claude/skills/{d.name}/ im Programm-Repository; persönliche Skills gehören in das Buch-Repository (#136)')
    for d in ('plugins', '.ghostwriter/plugins'):   # Plugin-Daten bzw. eingespielte Plugins gehören ins Buch (ghostwriter-plugins#2)
        files = [p for p in Path(cwd, d).rglob('*') if p.is_file() and p.name != '.gitkeep'] if Path(cwd, d).is_dir() else []
        if files:
            errors.append(f'{d}/ im Programm-Repository ({len(files)} Dateien); Plugins liegen in ploeffler/ghostwriter-plugins, ihre Daten im Buch')
    eds = [p for p in Path(cwd, 'editions').glob('*.md')] if Path(cwd, 'editions').is_dir() else []
    if eds:
        errors.append(f'editions/ enthält Auflagen ({len(eds)})')
    default = default_branch(cwd)
    for b in books(branch_configs(namespace, cwd), manifest, default):
        errors.append(f'Buch-Branch {b["branch"]} im Programm-Repository (#48: in ein eigenes privates Repository umziehen)')
    for tag in git('tag', '--list', '*-auflage-*', cwd=cwd).split():
        errors.append(f'Auflagen-Tag {tag} im Programm-Repository (#48)')
    return errors, warnings


def load_manifest():
    return yaml.safe_load((ROOT / MANIFEST).read_text(encoding='utf-8'))


def site_command(ap, a):
    """`site show|set` (#1768): Website der Bibliothek ansehen und einstellen, ohne die Datei von Hand zu ändern.

    Schlüssel werden nur als vorhanden oder fehlend genannt, nie ausgegeben. Je Buch setzt `--standalone`
    `public.standalone` (#1792): nur für ein Buch, das Band einer Reihe ist.
    """
    cfg_file = Path(a.repo, 'ghostwriter.yml')
    text = cfg_file.read_text(encoding='utf-8') if cfg_file.is_file() else ''
    cfg = (yaml.safe_load(text) or {}) if text.strip() else {}
    action = a.title or 'show'
    if action == 'show':
        data = site_state(cfg, own=own_repo(a.repo), repo=a.repo)
        if a.json:
            print(json.dumps(data, ensure_ascii=False, indent=2))
        else:
            if data['key']:
                key_line = f'{data["key"]} vorhanden'
            elif any(data['keys'].values()):
                key_line = 'vorhanden: ' + ', '.join(n for n, v in data['keys'].items() if v)
            elif all(v is None for v in data['keys'].values()):
                key_line = 'Stand unbekannt (SECRETS_PRESENT fehlt)'
            else:
                key_line = 'kein Schlüssel gefunden: Secret SITE_DEPLOY_KEY (Deploy-Key) oder SITE_TOKEN anlegen'
            print(f'Website: {"an" if data["site"] else "aus"}')
            print(f'Seiten-Repo: {data["site_repo"] or "–"}')
            print(f'Seitentitel: {data["site_title_effective"]} ({data["site_title_origin"]}) · Regal: {data["shelf_sort"]}')
            print(f'Darstellung: {site_display_text(data)}')
            print(f'Thema: {data["theme"]} · Suche: {"an" if data["search"] else "aus"} · Rückmeldung: {data["feedback"]}')
            print(f'Schlüssel: {key_line}')
            for w in data['warnings']:
                print(f'⚠ {w}')
            for e in data['errors']:
                print(f'✗ {e}')
        return 1 if data['errors'] else 0
    if action != 'set':
        ap.error('site show | site set')
    values = {}
    if a.site:
        values['site'] = a.site == 'an'
    if a.site_repo is not None:
        values['site_repo'] = a.site_repo.strip()
    if a.theme:
        values['theme'] = a.theme
    if a.site_title is not None:
        values['site_title'] = a.site_title.strip()
    if a.shelf_sort:
        values['shelf_sort'] = a.shelf_sort
    if a.search:
        values['search'] = a.search == 'an'
    if a.feedback:
        values['feedback'] = 'issue-form' if a.feedback == 'an' else 'off'
    if a.standalone:
        values['standalone'] = a.standalone == 'an'
    if not values:
        ap.error('site set braucht mindestens eine Angabe: --site, --site-repo, --site-title, --shelf-sort, '
                 '--theme, --search, --feedback, --standalone')
    try:
        checked = site_values(values)
    except ValueError as error:
        print(f'✗ {error}')
        return 1
    if checked.get('standalone') is True:
        ser, volume = book_series(a.repo)
        if ser is None:
            print('ⓘ public.standalone gilt nur für ein Buch in einer Reihe: Dieser Branch gehört zu keiner Reihe und '
                  'erscheint schon als Einzelbuch im Regal; die Bände einer Reihe stehen in series/<ser-id>/series.yml '
                  'auf dem Standard-Branch. Nichts geändert.')
            return 1
        print(f'ⓘ {ser.get("title", ser.get("id", ""))}, Band {volume}: Das Buch bleibt in der Reihe und erscheint auf '
              'der Website als Einzelbuch.')
    new = set_public_fields(text, checked)
    problems, _ = site_repo_problems(yaml.safe_load(new) or {}, own=own_repo(a.repo))
    if problems:
        print('✗ ' + '; '.join(problems))
        return 1
    if not a.write:
        sys.stdout.write(new)
        return 0
    cfg_file.write_text(new, encoding='utf-8')
    print('✓ gespeichert: ' + ', '.join(f'{k}: {json.dumps(v, ensure_ascii=False)}' for k, v in checked.items()))
    print('Commit: Website-Einstellungen der Bibliothek gespeichert')
    return 0


def site_display_text(data):
    """Darstellung im Regal (#1792) in Worten: Einzelbuch, Band einer Reihe oder keine Reihe."""
    ser = data.get('series') or {}
    if data.get('standalone'):
        if ser:
            return f'Einzelbuch im Regal (public.standalone); in der Bibliothek weiter Band {ser.get("volume")} der Reihe „{ser.get("title")}“'
        return 'Einzelbuch im Regal (public.standalone); keine Reihe'
    if ser:
        return f'Band {ser.get("volume")} der Reihe „{ser.get("title")}“ (in der Reihenkachel)'
    return 'Einzelbuch im Regal; keine Reihe'


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('cmd', choices=['list', 'name', 'check', 'build', 'new', 'is', 'check-program', 'sessions', 'site'])
    ap.add_argument('title', nargs='?')
    ap.add_argument('--json', action='store_true')
    ap.add_argument('--namespace', default='refs/remotes/origin', help='Git-Namespace der Branches (Tests: refs/heads)')
    ap.add_argument('--repo', default=str(ROOT), help='Repository-Ordner (Standard: dieses)')
    ap.add_argument('--out', help='bei build: Zieldatei (sonst Ausgabe)')
    ap.add_argument('--pulls', help='bei build und sessions: JSON von GET /repos/{o}/{r}/pulls?state=all (Status der Sitzungs-PRs, #237)')
    ap.add_argument('--short', default='', help='bei new: Kurztitel (sonst der Arbeitstitel)')
    ap.add_argument('--author', default='', help='bei new: Autor')
    ap.add_argument('--dir', default='.', help='bei is: Ordner mit ghostwriter.yml')
    ap.add_argument('--create', action='store_true', help='bei new: Branch lokal anlegen und committen')
    ap.add_argument('--series', default='', help='bei new --create: als nächster Band in diese Serie (ser-…, #116)')
    ap.add_argument('--subsections', action='store_true', help='bei new --create: Feingliederung einschalten (Unterabschnitte, ein Medium je Unterabschnitt, #707)')
    ap.add_argument('--site', choices=['an', 'aus'], help='bei site set: Website veröffentlichen')
    ap.add_argument('--site-repo', help='bei site set: Seiten-Repo owner/name (leer = Angabe entfernen)')
    ap.add_argument('--theme', help='bei site set: Thema der Website (Werte aus dem Schema)')
    ap.add_argument('--site-title', help='bei site set: Seitentitel der Website (leer = Name des Repositorys)')
    ap.add_argument('--shelf-sort', help='bei site set: Reihenfolge des Regals (Werte aus dem Schema)')
    ap.add_argument('--search', choices=['an', 'aus'], help='bei site set: Suche auf der Website')
    ap.add_argument('--feedback', choices=['an', 'aus'], help='bei site set: Rückmeldung als Issue-Formular')
    ap.add_argument('--standalone', choices=['an', 'aus'],
                    help='bei site set: Buch auf der Website als Einzelbuch zeigen statt in der Reihenkachel (#1792); nur für ein Buch in einer Reihe')
    ap.add_argument('--write', action='store_true', help='bei site set: ghostwriter.yml schreiben')
    a = ap.parse_args(argv[1:])
    manifest = load_manifest()
    if a.cmd == 'check-program':
        import os
        errors, warnings = program_problems(a.repo, a.namespace, manifest)
        gha = os.environ.get('GITHUB_ACTIONS') == 'true'
        for w in warnings:
            print(f'::warning::{w}' if gha else f'⚠ {w}')
        for e in errors:
            print(f'::error::{e}' if gha else f'✗ {e}')
        if not errors:
            print('✓ keine Buchinhalte auf dem Standard-Branch' + (f' ({len(warnings)} Hinweise)' if warnings else ''))
        return 1 if errors else 0
    if a.cmd == 'is':
        cfg_path = Path(a.dir, 'ghostwriter.yml')
        cfg = (yaml.safe_load(cfg_path.read_text(encoding='utf-8')) or {}) if cfg_path.is_file() else None
        yes = is_book(a.title or '', cfg, manifest, default_branch(a.repo))
        print(f'{a.title}: {"Buch" if yes else "kein Buch"}')
        return 0 if yes else 1
    if a.cmd == 'site':
        return site_command(ap, a)
    pulls = json.loads(Path(a.pulls).read_text(encoding='utf-8')) if a.pulls else None
    if a.cmd == 'sessions':
        print(json.dumps(session_backups(a.namespace, a.repo, pulls), ensure_ascii=False, indent=2))
        return 0
    if a.cmd == 'build':
        data = build_library(a.namespace, a.repo, manifest, pulls)
        old = Path(a.out).read_text(encoding='utf-8') if a.out and Path(a.out).is_file() else None
        try:
            prev = (json.loads(old) or {}).get('secrets') if old else None
        except ValueError:
            prev = None
        sec = secrets_presence(data['secret_names'], prev)
        if sec is not None:
            data['secrets'] = sec
        text = json.dumps(data, ensure_ascii=False, indent=2) + '\n'
        if a.out:
            if old != text:
                Path(a.out).write_text(text, encoding='utf-8')
            print(f'{a.out}: {"geschrieben" if old != text else "unverändert"}')
        else:
            sys.stdout.write(text)
        return 0
    if a.cmd == 'new':
        if a.create:
            r = create_book(a.title or '', a.short, a.author, a.repo, a.namespace, manifest, series_id=a.series, subsections=a.subsections)
        else:
            r = new_book(a.title or '', a.short, a.author, books(branch_configs(a.namespace, a.repo), manifest, default_branch(a.repo)), manifest)
        if a.json:
            print(json.dumps(r, ensure_ascii=False))
        else:
            print(f'{r["branch"]} (Arbeits-Branch {r["work_branch"]})' + ''.join(f'\n✗ {t}' for t in r['taken'])
                  + ('' if r['taken'] or not a.create else f'\n✓ angelegt'))
        return 1 if r['taken'] else 0
    found = books(branch_configs(a.namespace, a.repo), manifest, default_branch(a.repo))
    if a.cmd == 'list':
        if a.json:
            print(json.dumps(found, ensure_ascii=False, indent=2))
        else:
            eds = edition_branches(found)
            for b in found:
                if b['branch'] in eds:
                    continue
                print(f'{b["branch"]:40} {"im Aufbau" if b["status"] == "setup" else "eingerichtet":12} {b["title_short"]}')
                for name, (_, number) in sorted(((n, v) for n, v in eds.items() if v[0] == b['branch']), key=lambda x: x[1][1]):
                    print(f'  {name:38} Auflage {number}')
            if not found:
                print('keine Bücher gefunden')
        return 0
    if a.cmd == 'name':
        if not a.title:
            ap.error('Kurztitel fehlt')
        r = name_check(a.title, found, manifest)
        if a.json:
            print(json.dumps(r, ensure_ascii=False))
        else:
            print(f'{r["branch"]} (Tag-Slug {r["slug"]})' + ''.join(f'\n✗ {t}' for t in r['taken']))
        return 1 if r['taken'] else 0
    dup = duplicates(found)
    for s, br in dup.items():
        print(f'✗ Kurztitel „{s}“ mehrfach: {", ".join(br)} – Auflagen-Tags wären nicht eindeutig')
    cfg_file = Path(a.repo, 'ghostwriter.yml')
    cfg = (yaml.safe_load(cfg_file.read_text(encoding='utf-8')) or {}) if cfg_file.is_file() else {}
    site_errors, site_warnings = site_repo_problems(cfg, own=own_repo(a.repo))
    for w in site_warnings:
        print(f'⚠ {w}')
    for e in site_errors:
        print(f'✗ {e}')
    if not dup:
        print(f'✓ {len(found)} Bücher, Kurztitel eindeutig')
    import series   # Serien: nur vorhandene Bücher, jedes in höchstens einer Serie (#116)
    ser = series.problems(a.repo, books={b['branch'] for b in found}) if Path(a.repo, 'series').is_dir() else []
    for e in ser:
        print(f'✗ {e}')
    return 1 if dup or ser or site_errors else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
