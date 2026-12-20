#!/usr/bin/env python3
"""Prüft, ob die Doku zum Programm passt (läuft in validate.yml).

Aufruf:
  python scripts/check_docs.py [--ui <ordner von ghostwriter-ui>]

Geprüft wird:
1. Aktionen: Jede Aktion, die eine Vorlage in ghostwriter-ui schickt, steht in
   der Aktionstabelle von templates/ui/BEFUELLUNG.md. Schreibende Aktionen
   (Spalte „API“ mit POST, PATCH, PUT oder DELETE) stehen in der vollständigen
   START.md bzw. in den Anweisungen eines generierten Einstiegs; ihr Endpunkt
   steht in docs/API-CONTRACT.md.
2. Platzhalter: Jeder Platzhalter {{NAME}} einer Vorlage ist in BEFUELLUNG.md
   beschrieben.
3. Datenmodell: Jedes Feld der obersten und zweiten Ebene aus ghostwriter.yml
   und jedes Feld der obersten Ebene aus dem Schema steht in docs/DATA-MODEL.md.
4. Läufe: Jede Lauf-Art aus workflow.yml (runs) steht mit ihrem Pfad in
   docs/DATA-MODEL.md.
5. Links: Relative Links in den Markdown-Dateien zeigen auf vorhandene Dateien.
8. Migration: Ändert sich ein Buch-Schema, muss die Datenversion steigen und eine
   Migration dazukommen (scripts/migrate_project.py, Fingerabdruck in
   schemas/data-version.yml, #59).
7. Hinweis: Jede Doku-Datei endet mit der Fußzeile aus templates/branding.yml
   (Hinweis und kleines Logo unten rechts, Bildpfade gültig);
   keine Vorlage für Buchdateien (templates/*.md außer ui/) enthält ihn.
6. Roadmap: Jede Version aus workflow.yml (product_roadmap.v0_5_steps) steht in
   der Roadmap von docs/WORKFLOW-MODEL.md; mit --milestones (JSON-Liste der
   GitHub-Meilensteine, z. B. aus `gh api …/milestones?state=all`) steht auch
   jeder Meilenstein `vX.Y` in workflow.yml.
10. Versionsangaben (#1068, #1660): Die Roadmap-Kachel in README.md und README.en.md, die
   Hinweisbox in website/index.html und website/index.en.html sowie die daraus erzeugten
   Grafiken assets/readme/ausblick[.en].svg nennen die Version aus ghostwriter-manifest.yml.
   Auf release/* ist eine Abweichung ein Fehler, sonst ein Hinweis.
9. Öffentliche Roadmap (#877): docs/ROADMAP.md und docs/ROADMAP.en.md führen die
   Version aus ghostwriter-manifest.yml unter „Veröffentlicht“ (außer bei einer
   Vorabversion), jeder Schritt aus workflow.yml oberhalb dieser Version steht unter
   „In Entwicklung“ oder „Geplant“, keine Version bis einschließlich der veröffentlichten
   steht dort, und Deutsch und Englisch nennen dieselben Versionen.
11. Upstream-only Workflows (#1380): Jeder Workflow, dessen Jobs alle die Bedingung
   `github.repository == 'ploeffler/GhostWriter'` tragen, steht in ghostwriter-manifest.yml unter
   `upstream_only` und umgekehrt; nur so liefert das Update sie nicht in Buch- und
   Bibliotheksrepos aus. Eine Bedingung an einem einzelnen Step zählt nicht (#1495).

Mit --ui zusätzlich: die UI-Version in templates/ui/ghostwriter-ui.yml ist die VERSION von ghostwriter-ui am eingetragenen Commit (#837).
Ohne --ui entfallen 1 und 2 (Hinweis). Exit-Code 1, wenn etwas fehlt.
"""
import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
DOCS = ['START.md', 'README.md', 'README.en.md', 'templates/ui/BEFUELLUNG.md', 'templates/ui/README.md'] + \
       sorted(str(p.relative_to(ROOT)) for p in (ROOT / 'docs').glob('*.md'))
# Platzhalter, die gw.js selbst setzt bzw. die kein Befüllen brauchen
PLACEHOLDER_SKIP = {'HEAD_SHA'}
# Aktionen ohne Zeile in der Aktionstabelle (reine Steuerung im Chat)
ACTION_SKIP = set()
GENERATED_START_MARKER = '<!-- GhostWriter: generierter Instanz-Einstieg, Format 1 -->'
# Bedingung, die einen Workflow auf das Hauptrepository beschränkt (#1380)
UPSTREAM_ONLY_CONDITION = "github.repository == 'ploeffler/GhostWriter'"
LOCAL_WORKFLOW_PREFIX = './.github/workflows/'


def read(rel):
    return (ROOT / rel).read_text(encoding='utf-8')


def action_table(text):
    """{aktion: api-spalte} aus der Aktionstabelle von BEFUELLUNG.md."""
    out = {}
    for line in text.splitlines():
        m = re.match(r'\|\s*`([a-z_]+(?:\.[a-z_]+)+)`\s*\|(.*)\|\s*$', line)
        if m:
            cells = [c.strip() for c in m.group(2).split('|')]
            out.setdefault(m.group(1), cells[-1] if cells else '')
    return out


def check_ui_version(ui, problems):
    """Die eingetragene UI-Version (templates/ui/ghostwriter-ui.yml) ist die VERSION von ghostwriter-ui am eingetragenen Commit (#837)."""
    from sync_skills import VERSION_RE
    pin = yaml.safe_load(read('templates/ui/ghostwriter-ui.yml')) or {}
    have = str(pin.get('version', ''))
    path = Path(ui) / 'VERSION'
    if not VERSION_RE.fullmatch(have):
        problems.append(f'templates/ui/ghostwriter-ui.yml: Version „{have}“ hat nicht die Form X.Y.Z oder X.Y.Z-dev.N')
    if not path.is_file():
        problems.append('ghostwriter-ui hat am eingetragenen Commit keine Datei VERSION')
        return
    actual = path.read_text(encoding='utf-8').strip()
    if actual != have:
        problems.append(f'templates/ui/ghostwriter-ui.yml nennt Version {have}, ghostwriter-ui trägt am eingetragenen Commit {actual}')


def ui_templates(ui):
    return sorted((Path(ui) / 'templates').glob('*.html'))


def check_actions(ui, problems):
    bef, start, api = read('templates/ui/BEFUELLUNG.md'), read('START.md'), read('docs/API-CONTRACT.md')
    if start.startswith(GENERATED_START_MARKER):
        modules = ROOT / 'docs/start'
        required = modules / 'schreiben-ins-repository.md'
        if not required.is_file():
            problems.append('Anweisung docs/start/schreiben-ins-repository.md fehlt beim generierten Einstieg')
        start += '\n' + '\n'.join(p.read_text(encoding='utf-8') for p in sorted(modules.glob('*.md')))
    table = action_table(bef)
    sent = {}
    for t in ui_templates(ui):
        src = t.read_text(encoding='utf-8')
        names = set(re.findall(r'data-a="([a-z_.]+)"', src))
        names |= set(re.findall(r"gwSend\([^;]*?,\s*'([a-z_]+(?:\.[a-z_]+)+)'", src))
        for n in names:
            sent.setdefault(n, t.name)
    for n, where in sorted(sent.items()):
        if n in ACTION_SKIP:
            continue
        if n not in table:
            problems.append(f'Aktion `{n}` ({where}) fehlt in der Aktionstabelle von templates/ui/BEFUELLUNG.md')
            continue
        col = table[n]
        if not re.search(r'\b(POST|PATCH|PUT|DELETE)\b', col):   # nur schreibende Aktionen
            continue
        if f'`{n}`' not in start:
            problems.append(f'Schreibende Aktion `{n}` fehlt in START.md bzw. den zugehörigen Anweisungen')
        for path in re.findall(r'`(?:[A-Z]+ )?(…/[^`]*|/v1/[^`]*)`', col):
            full = path.replace('…/', '/v1/projects/{owner}/{repo}/')
            if full not in api:
                problems.append(f'Endpunkt `{full}` der Aktion `{n}` fehlt in docs/API-CONTRACT.md')


def check_placeholders(ui, problems):
    bef = read('templates/ui/BEFUELLUNG.md')
    for t in ui_templates(ui):
        src = t.read_text(encoding='utf-8')
        body = re.sub(r'\A<!--.*?-->', '', src, flags=re.S)
        for name in sorted(set(re.findall(r'\{\{([A-Z][A-Z0-9_]*)\}\}', body)) - PLACEHOLDER_SKIP):
            if not re.search(rf'`{name}`', bef):
                problems.append(f'Platzhalter `{name}` ({t.name}) ist in templates/ui/BEFUELLUNG.md nicht beschrieben')


def check_data_model(problems):
    dm = read('docs/DATA-MODEL.md')
    cfg = yaml.safe_load(read('ghostwriter.yml')) or {}
    schema = json.loads(read('schemas/ghostwriter.schema.json'))
    keys = set(schema.get('properties', {}))
    for top, spec in schema.get('properties', {}).items():   # Unterfelder aus dem Schema, auch ohne Buch im Repository
        if top not in ('ai_providers', 'plugins') and isinstance(spec, dict):
            keys |= {f'{top}.{sub}' for sub in spec.get('properties') or {}}
    for top, val in cfg.items():
        keys.add(top)
        if isinstance(val, dict) and top not in ('ai_providers', 'plugins'):   # ai_providers: docs/PROVIDERS.md; plugins: Pluginnamen, keine Felder (#1018)
            keys |= {f'{top}.{sub}' for sub in val}
    for k in sorted(keys):
        top, _, sub = k.partition('.')
        if sub:
            if f'`{k}`' in dm or re.search(rf'`{re.escape(sub)}`', dm):
                continue
            problems.append(f'Feld `{k}` aus ghostwriter.yml fehlt in docs/DATA-MODEL.md')
        elif f'`{top}' not in dm:
            problems.append(f'Feld `{top}` (ghostwriter.yml/Schema) fehlt in docs/DATA-MODEL.md')


def check_runs(problems):
    dm = read('docs/DATA-MODEL.md')
    wf = yaml.safe_load(read('workflow.yml'))
    for name, run in (wf.get('runs') or {}).items():
        path = (run or {}).get('path', '')
        folder = path.split('{chapter_id}/')[-1].split('/{')[0].split('/run-')[0]
        if folder and folder not in dm:
            problems.append(f'Lauf `{name}` (Ablage `{path}`) fehlt in docs/DATA-MODEL.md')


def check_links(problems):
    for rel in DOCS:
        path = ROOT / rel
        if not path.is_file():
            continue
        text = re.sub(r'```.*?```', '', path.read_text(encoding='utf-8'), flags=re.S)
        for target in re.findall(r'\]\(([^)\s]+)\)', text):
            if re.match(r'[a-z]+:', target) or target.startswith('#'):
                continue
            file = target.split('#')[0]
            if file and not (path.parent / file).exists():
                problems.append(f'Link in {rel} zeigt ins Leere: {target}')


def check_roadmap(milestones, problems):
    wf = yaml.safe_load(read('workflow.yml'))
    steps = [s['version'] for s in wf['product_roadmap']['v0_5_steps']['steps']]
    model = read('docs/WORKFLOW-MODEL.md')
    for v in steps:
        if not re.search(rf'\|\s*{re.escape(v)}\s*\|', model):
            problems.append(f'Version {v} aus workflow.yml fehlt in der Roadmap von docs/WORKFLOW-MODEL.md')
    if milestones:
        titles = [m.get('title', '') for m in json.loads(Path(milestones).read_text(encoding='utf-8'))]
        print(f'Meilensteine geprüft: {len(titles)}')
        for t in titles:
            if re.fullmatch(r'v\d+\.\d+', t) and t not in steps:
                problems.append(f'Meilenstein {t} fehlt in workflow.yml (product_roadmap.v0_5_steps)')

ROADMAP_FILES = {'de': 'docs/ROADMAP.md', 'en': 'docs/ROADMAP.en.md'}
ROADMAP_SECTIONS = {'released': ('Veröffentlicht', 'Released'), 'dev': ('In Entwicklung', 'In development'),
                    'planned': ('Geplant', 'Planned')}
VERSION_RE = re.compile(r'(\d+)\.(\d+)(?:\.(\d+))?(-rc\.(\d+))?')


def version_key(text):
    """(Haupt, Neben, Patch, Vorabstufe) einer Version wie 1.7.2, v1.8 oder 1.8.0-rc.1; ein Release-Kandidat liegt vor dem Release."""
    m = VERSION_RE.search(str(text))
    if not m:
        return None
    return (int(m.group(1)), int(m.group(2)), int(m.group(3) or 0), -1 if m.group(4) else 0)


def parse_roadmap(text, lang):
    """{'released': {Version: ...}, 'dev': {...}, 'planned': {...}} aus der Roadmap-Quelle (Abschnitte nach Überschrift,
    Versionen in der ersten Tabellenzelle bzw. in der Überschrift von „In Entwicklung“)."""
    out = {name: set() for name in ROADMAP_SECTIONS}
    idx = 0 if lang == 'de' else 1
    for block in re.split(r'(?m)^## ', text)[1:]:
        heading, _, body = block.partition('\n')
        for name, titles in ROADMAP_SECTIONS.items():
            if heading.startswith(titles[idx]):
                if name == 'dev':
                    key = version_key(heading)
                    if key:
                        out[name].add(key)
                for row in re.findall(r'(?m)^\|\s*\*\*([^|*]+)\*\*', body):
                    key = version_key(row)
                    if key:
                        out[name].add(key)
    return out


def check_roadmap_page(problems):
    """Prüfung 9 (#877): die öffentliche Roadmap bleibt hinter Manifest-Version und workflow.yml nicht zurück."""
    manifest = yaml.safe_load(read('ghostwriter-manifest.yml'))['version']
    current = version_key(manifest)
    steps = [version_key(s['version']) for s in yaml.safe_load(read('workflow.yml'))['product_roadmap']['v0_5_steps']['steps']]
    parsed = {}
    for lang, rel in ROADMAP_FILES.items():
        try:
            parsed[lang] = parse_roadmap(read(rel), lang)
        except OSError:
            problems.append(f'{rel} fehlt (öffentliche Roadmap, #877)')
            return
        road = parsed[lang]
        shown = lambda keys: ', '.join('.'.join(map(str, k[:3])) for k in sorted(keys))
        if current[3] == 0 and not any(k[:3] == current[:3] for k in road['released']):
            problems.append(f'{rel}: Version {manifest} aus ghostwriter-manifest.yml fehlt unter „Veröffentlicht“; Roadmap nachziehen '
                            '(docs/DOKUMENTATION-PFLEGE.md, Programmveröffentlichung, Schritt 2)')
        ahead = road['dev'] | road['planned']
        stale = {k for k in ahead if k <= current}
        if stale:
            problems.append(f'{rel}: bereits veröffentlichte Version(en) {shown(stale)} stehen noch unter „In Entwicklung“ oder „Geplant“ '
                            f'(veröffentlicht ist {manifest})')
        for step in steps:
            if step > current and not any(k[:2] == step[:2] for k in ahead):
                problems.append(f'{rel}: Schritt v{step[0]}.{step[1]} aus workflow.yml fehlt unter „In Entwicklung“ oder „Geplant“')
    if len(parsed) == 2:
        for name in ROADMAP_SECTIONS:
            de, en = parsed['de'][name], parsed['en'][name]
            if de != en:
                diff = ', '.join('.'.join(map(str, k[:3])) for k in sorted(de ^ en))
                problems.append(f'Roadmap Deutsch und Englisch nennen unter „{name}“ nicht dieselben Versionen: {diff}')


VERSION_NOTES = {
    'README.md': r'Veröffentlicht ist Version (\d+(?:\.\d+)*)',
    'README.en.md': r'Version (\d+(?:\.\d+)*) is released',
    'website/index.html': r'Veröffentlicht ist Version (\d+(?:\.\d+)*)',
    'website/index.en.html': r'Version (\d+(?:\.\d+)*) is released',
    # Die erzeugten Roadmap-Kacheln (#1660); ohne sie bleibt im README eine alte Version stehen.
    'assets/readme/ausblick.svg': r'Veröffentlicht ist Version (\d+(?:\.\d+)*)',
    'assets/readme/ausblick.en.svg': r'Version (\d+(?:\.\d+)*) is released',
}


def on_release_branch():
    """Vor dem Release zählt eine veraltete Versionsangabe als Fehler (#1068)."""
    for name in ('GITHUB_HEAD_REF', 'GITHUB_REF_NAME'):
        if os.environ.get(name, '').startswith('release/'):
            return True
    try:
        out = subprocess.run(['git', 'rev-parse', '--abbrev-ref', 'HEAD'], capture_output=True, text=True, check=False)
    except OSError:
        return False
    return out.stdout.strip().startswith('release/')


def check_version_notes(problems, hints, strict):
    """Prüfung 10 (#1068): README-Kachel und Startseite nennen die Manifest-Version."""
    manifest = str(yaml.safe_load(read('ghostwriter-manifest.yml'))['version'])
    for rel, pattern in VERSION_NOTES.items():
        try:
            text = read(rel)
        except OSError:
            problems.append(f'{rel} fehlt (Versionsangabe, #1068)')
            continue
        found = re.findall(pattern, text)
        if not found:
            # Starter aus älteren Programmständen haben die Zeile nie bekommen (#1109):
            # außerhalb des Release-Branchs ist das ein Hinweis, kein Fehler im Buch.
            message = (f'{rel}: Versionsangabe fehlt; erwartet „{manifest}“ – Altlast aus einem älteren Starter, '
                       'das Update zieht sie nach (#1068, #1109)')
            (problems if strict else hints).append(message)
            continue
        for got in found:
            if got == manifest:
                continue
            nachziehen = ('Kachel neu erzeugen: python3 scripts/build_readme_callouts.py (#1660)'
                         if rel.endswith('.svg') else
                         'README und Webseite nachziehen (docs/DOKUMENTATION-PFLEGE.md, Programmveröffentlichung, Schritt 2)')
            message = f'{rel}: Version {got} genannt, ghostwriter-manifest.yml hat {manifest}; {nachziehen}'
            (problems if strict else hints).append(message)


def check_credit(problems):
    path = ROOT / 'templates' / 'branding.yml'
    if not path.is_file():
        return
    credit = (yaml.safe_load(path.read_text(encoding='utf-8')) or {}).get('credit') or {}
    text = credit.get('text', '')
    if not text:
        return
    for rel in DOCS:
        if not (ROOT / rel).is_file():
            continue
        # Der erzeugte Instanz-Einstieg ist keine vollständige Programmdoku.
        # Alle anderen Dokumente und die zentrale START.md bleiben prüfpflichtig.
        if rel == 'START.md' and read(rel).startswith(GENERATED_START_MARKER):
            continue
        tail = read(rel)[-1000:]
        english = rel.endswith('.en.md')
        primary = credit.get('text_en', text) if english else text
        codex = credit.get('codex_text_en', credit.get('codex_text', '')) if english else credit.get('codex_text', '')
        if primary not in tail:
            problems.append(f'Fußzeile „{primary}“ fehlt am Ende von {rel}')
        if codex and (codex not in tail or primary not in tail or
                      not re.search(re.escape(primary) + r'.*?<br\s*/?>\s*' + re.escape(codex), tail, re.S)):
            problems.append(f'Codex-Hinweis fehlt als eigene Zeile unter dem Claude-Hinweis in {rel}')
        images = re.findall(r'(?:src|srcset)="([^"]+)"', tail)
        if not any(i.endswith('logo.svg') for i in images):
            problems.append(f'Logo unten rechts fehlt am Ende von {rel}')
        for i in images:
            if not ((ROOT / rel).parent / i).is_file():
                problems.append(f'Logo-Pfad in {rel} zeigt ins Leere: {i}')
    for p in sorted((ROOT / 'templates').glob('*.md')):
        content = p.read_text(encoding='utf-8')
        notices = [credit.get(key) for key in ('text', 'text_en', 'codex_text', 'codex_text_en')]
        if any(notice and notice in content for notice in notices):
            problems.append(f'Buchvorlage templates/{p.name} enthält den Hinweis; er gehört nie ins Buch')


def is_upstream_repository(manifest):
    """Läuft die Prüfung im Hauptrepository selbst? Nur dort liegen die Upstream-Workflows im Repository (#1380)."""
    upstream = str(((manifest.get('upstream') or {}).get('repo')) or '')
    if not upstream:
        return False
    sys.path.insert(0, str(ROOT / 'scripts'))
    import library
    return library.current_repo(ROOT).casefold() == upstream.casefold()


def is_upstream_only_workflow(text):
    """Nur im Hauptrepository: Jeder Job trägt die Bedingung (#1380). Eine Bedingung an einem einzelnen Step
    lässt den Workflow auch in Buch- und Bibliotheksrepos laufen (z. B. cleanup.yml, Schritt „Namen“, #1495)."""
    try:
        data = yaml.safe_load(text) or {}
    except yaml.YAMLError:
        return False
    jobs = data.get('jobs') if isinstance(data, dict) else None
    if not isinstance(jobs, dict) or not jobs:
        return False
    return all(isinstance(job, dict) and UPSTREAM_ONLY_CONDITION in str(job.get('if') or '')
               for job in jobs.values())


def local_workflow_calls(text):
    """Ziele lokal aufgerufener Workflows (`jobs.<id>.uses: ./.github/workflows/<datei>`)."""
    try:
        data = yaml.safe_load(text) or {}
    except yaml.YAMLError:
        return []
    jobs = data.get('jobs') if isinstance(data, dict) else None
    if not isinstance(jobs, dict):
        return []
    calls = []
    for job in jobs.values():
        if not isinstance(job, dict):
            continue
        uses = str(job.get('uses') or '').strip()
        if uses.startswith(LOCAL_WORKFLOW_PREFIX):
            calls.append(uses[len(LOCAL_WORKFLOW_PREFIX):].split('@')[0])
    return calls


def check_upstream_only(problems):
    """Workflows, die nur im Hauptrepository laufen (#1380): Das Manifest führt sie unter `upstream_only`, damit das
    Update sie nicht in Buch- und Bibliotheksrepos ausliefert und dort vorhandene Kopien entfernt."""
    manifest = yaml.safe_load(read('ghostwriter-manifest.yml')) or {}
    listed = {str(p).strip().rstrip('/') for p in manifest.get('upstream_only') or [] if str(p).strip()}
    found = {f'.github/workflows/{p.name}' for p in (ROOT / '.github' / 'workflows').glob('*.yml')
             if is_upstream_only_workflow(p.read_text(encoding='utf-8'))}
    for path in sorted(found - listed):
        problems.append(f'Workflow {path} läuft nur im Hauptrepository (jeder Job trägt {UPSTREAM_ONLY_CONDITION}), '
                        'fehlt aber in ghostwriter-manifest.yml unter upstream_only')
    if not is_upstream_repository(manifest):
        return   # im Buch fehlen die Upstream-Workflows absichtlich
    for path in sorted(listed - found):
        if not (ROOT / path).is_file():
            problems.append(f'Workflow {path} aus upstream_only fehlt im Repository')
        else:
            problems.append(f'Workflow {path} steht unter upstream_only, aber nicht jeder Job trägt die Bedingung '
                            f'{UPSTREAM_ONLY_CONDITION}')


def check_local_workflow_calls(problems):
    """Ein ausgelieferter Workflow darf keinen Workflow aufrufen, den das Update im Buch entfernt (#1495).
    GitHub prüft `uses: ./.github/workflows/...` schon beim Start, auch wenn der Job später übersprungen würde."""
    manifest = yaml.safe_load(read('ghostwriter-manifest.yml')) or {}
    upstream_only = {str(p).strip().rstrip('/') for p in manifest.get('upstream_only') or [] if str(p).strip()}
    upstream = is_upstream_repository(manifest)
    for path in sorted((ROOT / '.github' / 'workflows').glob('*.yml')):
        rel = f'.github/workflows/{path.name}'
        if rel in upstream_only:
            continue
        for target in local_workflow_calls(path.read_text(encoding='utf-8')):
            target_rel = f'.github/workflows/{target}'
            if target_rel in upstream_only:
                problems.append(f'Workflow {rel} ruft {target_rel} auf, das unter upstream_only steht und im Buch fehlt')
            elif upstream and not (ROOT / target_rel).is_file():
                problems.append(f'Workflow {rel} ruft {target_rel} auf, das im Repository fehlt')


def check_migration(problems):
    sys.path.insert(0, str(ROOT / 'scripts'))
    try:
        import migrate_project
    except ImportError:
        return
    msg = migrate_project.fingerprint_problem()
    if msg:
        problems.append(msg)


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--ui', help='Ordner mit ghostwriter-ui (Vorlagen unter templates/)')
    ap.add_argument('--milestones', help='JSON-Datei mit den GitHub-Meilensteinen (Prüfung 6)')
    args = ap.parse_args(argv[1:])
    problems, hints = [], []
    if args.ui:
        check_actions(args.ui, problems)
        check_placeholders(args.ui, problems)
        check_ui_version(args.ui, problems)
    else:
        print('Hinweis: ohne --ui keine Prüfung der Aktionen und Platzhalter')
    check_data_model(problems)
    check_runs(problems)
    check_links(problems)
    check_roadmap(args.milestones, problems)
    check_roadmap_page(problems)
    check_credit(problems)
    check_upstream_only(problems)
    check_local_workflow_calls(problems)
    check_migration(problems)
    check_version_notes(problems, hints, on_release_branch())
    from sync_skills import check as check_skills
    try:
        check_skills(ROOT)
    except ValueError as error:
        problems.append(str(error))
    from i18n import validate_catalogs
    problems.extend(validate_catalogs())
    from render_view_en import validate_resources
    problems.extend(validate_resources())
    from view_i18n import validate_resources as validate_view_resources
    problems.extend(validate_view_resources())
    if args.ui and (Path(args.ui) / 'i18n').is_dir():
        for name in ('de.json', 'en.json', 'native-keys.json', 'template-keys.json'):
            local = ROOT / 'templates' / 'ui' / 'i18n' / name
            remote = Path(args.ui) / 'i18n' / name
            try:
                matching = json.loads(local.read_text(encoding='utf-8')) == json.loads(remote.read_text(encoding='utf-8'))
            except (OSError, ValueError):
                matching = False
            if not matching:
                problems.append('Geteilte UI-Sprachressourcen fehlen, sind ungültig oder weichen ab: ' + name)
    for h in hints:
        print(f'Hinweis: {h}')
    for p in problems:
        print(f'✗ {p}')
    if not problems:
        print('✓ Doku passt zum Programm')
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
