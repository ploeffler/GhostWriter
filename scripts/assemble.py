#!/usr/bin/env python3
"""Fügt abgeschlossene (technisch: freigegebene, approved) Abschnitte zu Kapiteln und zum Buch zusammen (#14, Begriff #292).

Aufruf:
  python scripts/assemble.py <projektordner> chapter <nummer|kapitel-id> [-o datei.md]
  python scripts/assemble.py <projektordner> book [-o datei.md] [--edition N] [--date JJJJ-MM-TT]
  python scripts/assemble.py <projektordner> check [--edition N]
  python scripts/assemble.py <projektordner> manuscript [<kapitelnummer>] [-o datei.md]
  python scripts/assemble.py <projektordner> reading <kapitel|kapitel.abschnitt> [-o datei.md|ordner]

chapter  Ein Kapitel aus seinen freigegebenen Abschnitten (status approved), in
         der Reihenfolge aus ghostwriter.yml. Nicht freigegebene Abschnitte
         werden ausgelassen und gemeldet.
book     Das Buch für eine Auflage: nur freigegebene Kapitel (Kapitelstatus
         approved), darin nur freigegebene Abschnitte, dazu die Quellen je
         Kapitel. Vorn ein YAML-Block mit den Angaben für den Buchsatz
         (Titel, Autor, Auflage, typesetting aus ghostwriter.yml).
check    Prüft, ob eine Auflage gebaut werden kann: mindestens ein freigegebenes
         Kapitel und keine offenen Marker ([QUELLE PRÜFEN …] usw.) im
         freigegebenen Text. Exit-Code 1 mit Liste der Gründe, sonst 0.
         Nicht freigegebene Teile von Vor- und Nachspann werden als Hinweis
         genannt (ⓘ), verhindern die Auflage aber nicht; sie fehlen darin.
         Das Format der Vorderseite prüft build_cover.front_problems mit
         derselben Regel und Toleranz wie beim Bau (#1964), solange die
         gewählten Formate sie nutzen; diese Prüfung läuft auch ohne den
         persönlichen Inhaltsnachweis, damit ein unpassendes Cover vor der
         Freigabe auffällt und nicht erst beim Bauen.
manuscript  Arbeitsstand für „Manuskript ausgeben“ (#260): alle Kapitel (oder eines)
         wie im Probedruck; Abschnitte ohne Manuskript erscheinen als Block
         „Geplant“ mit Ziel und Kurzbeschreibung in Stichworten, erledigten
         Läufen und offenen Fragen aus Recherche und Brainstorming. Ohne KI,
         nichts wird umformuliert. Das PDF baut scripts/build_edition.py --manuscript.
reading  Lesefassung zur Kapitel- bzw. Abschnittsansicht (#289): der Arbeitsstand
         eines Kapitels (5) oder Abschnitts (5.1) als lesbares Markdown, ohne
         Pandoc-Vermerke, mit Abschnittsnummern in den Überschriften und einer
         Statuszeile. Auch nicht freigegebener Text, ohne KI, nichts umformuliert.
         -o mit einem Ordner schreibt Kapitel-05-<slug>.md bzw. Abschnitt-5.1-<slug>.md.

Was ins Buch kommt: je Kapitel Titel, Untertitel (erste kursive Zeile der
Kapitel-README), der Text unter „## Manuskript“ jeder freigegebenen
Abschnittsdatei mit dem Abschnittstitel als Überschrift, und der Abschnitt
„## Quellen“ der Kapitel-README. Nicht ins Buch kommen „Vorspann“,
„Kurzbeschreibung“, „Ziel“, „Prüfliste“ und alle Arbeitsdateien (Läufe,
Kosten). Die Ausgabe ist Markdown für Pandoc (scripts/build_edition.py).

Vor- und Nachspann (#57, #58, structure.front_matter/back_matter): nur freigegebene
Teile, der Text unter „## Manuskript“ der Datei in matter/. Vorwort und Nachwort
enden mit Verfasser und Ort/Datum, wenn im Kopf angegeben (byline, place_date;
Block `::: signatur`, rechtsbündig). Das Glossar wird zur Beschreibungsliste,
Einträge `- Begriff: Erklärung` alphabetisch nach DIN 5007-1 (ä wie a); ein
doppelter Begriff verhindert die Auflage. Verweise im Text (#107) – `[Begriff]{.glossar}`
bzw. `[Beugungsform]{.glossar term="Begriff"}` – werden zu Links auf den Eintrag
(Klasse glossar); ohne Glossar in der Ausgabe bleibt nur der Text, ein Begriff
ohne Eintrag verhindert die Auflage.

Illustrationen (#54): `![](bild:img-…)` wird zum Bild mit der Bildunterschrift
aus der Beschreibung (images/…/img-….yml), volle Satzbreite. In eine Auflage
kommen nur freigegebene Bilder; ein fehlendes oder nicht freigegebenes Bild in
freigegebenem Text verhindert sie. Der Probedruck zeigt alle mit Vermerk. Widmung als Block
`::: widmung` mit verborgener Überschrift (Klasse dedication, nicht im
Inhaltsverzeichnis); Prolog, Epilog und Danksagung als unnummerierte Kapitel mit
der Art als Klasse und als EPUB-Rolle (epub:type prologue, epilogue,
acknowledgments).
Vorspann vor Kapitel 1, Nachspann nach dem letzten Kapitel.

KI-Angabe (#78, ai_disclosure, scripts/ai_disclosure.py): der bestätigte Wortlaut
am Ende von Vorwort bzw. Nachwort (Block `::: ki-angabe`) oder als eigene,
unnummerierte Seite „Hinweis zur KI-Nutzung“ ganz am Ende; im Impressum setzt
ihn scripts/build_edition.py. Ist eine Angabe gewählt, aber ihr Wortlaut nicht
bestätigt oder ihr Ort nicht vorhanden, verhindert das die Auflage.

Dieses Skript läuft nur in GitHub Actions oder lokal; den zusammengeführten
Text gibt der Assistent nie im Chat aus (START.md, „Kein ganzes Buch im Chat“).
Die Lesefassung (reading) übergibt er als Datei neben der Ansicht, nicht als Chattext.
"""
import argparse
import datetime
import hashlib
import re
import sys
import unicodedata
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ai_disclosure  # noqa: E402
import blocks  # noqa: E402
from render_view import (GLOSSARY_REF, MARKER_TEXT, MATTER, MATTER_SIGNED, TYPESETTING_DEFAULT,  # noqa: E402
                         german_key, glossary_anchor, glossary_entries, glossary_ref_term, load, matter_items,
                         number_headings, section_file)


def readme_parts(base, chapter):
    path = base / chapter['path'] / 'README.md'
    text = path.read_text(encoding='utf-8') if path.is_file() else ''
    sub = re.search(r'(?m)^\*([^*].*)\*$', text)
    sources = re.search(r'(?ms)^## Quellen\n(.*?)(?=^## |\Z)', text)
    own = str(chapter.get('subtitle') or '').strip()   # structure.chapters[].subtitle (#911) geht der README-Zeile vor
    return (own or (sub.group(1).strip() if sub else '')), (sources.group(1).strip() if sources else '')


def shift_headings(text, top):
    """Überschriften im Manuskript so verschieben, dass die oberste Ebene `top` ist
    (unter der Abschnittsüberschrift ##)."""
    levels = [len(m.group(1)) for m in re.finditer(r'(?m)^(#{1,6})\s', text)]
    if not levels:
        return text
    by = top - min(levels)
    def sub(m):
        level = max(1, min(len(m.group(1)) + by, 6))
        return '#' * level + m.group(2)
    return re.sub(r'(?m)^(#{1,6})(\s)', sub, text)


STATUS_DE = {'planned': 'geplant', 'research': 'Recherche', 'brainstorming': 'Ideensammlung',
             'ready_to_write': 'bereit zum Schreiben', 'writing': 'Entwurf', 'revision': 'Überarbeitung',
             'fact_check': 'Faktencheck', 'ready_for_approval': 'bereit zum Abschluss', 'approved': 'abgeschlossen'}


def latest_approval(base, kind, entity_id):
    """Letzter append-only Freigabeeintrag für eine Entität."""
    path = base / 'approvals.yml'
    if not path.is_file():
        return None
    data = yaml.safe_load(path.read_text(encoding='utf-8')) or {}
    for entry in reversed(data.get('entries') or []):
        if entry.get('kind') == kind and entry.get('id') == entity_id:
            return entry
    return None


def mark_markers(text):
    """Probedruck: Marker als Pandoc-Span [ … ]{.gwmarker}, damit sie hervorgehoben werden."""
    return MARKER_TEXT.sub(lambda m: '[' + m.group(0).replace('[', '\\[').replace(']', '\\]') + ']{.gwmarker}', text)


# „Manuskript ausgeben“ (#260): Abschnitte ohne Manuskript als Block „Geplant“ mit dem
# geplanten Inhalt in Stichworten, ohne KI und ohne Umformulierung aus den Buchdateien.
EMPTY_TEXT = {'', 'Noch nicht begonnen.', 'Offen.', 'Werden in separaten Laufdateien dokumentiert.'}
RUN_KINDS = (('research', 'Recherchelauf', 'Rechercheläufe'), ('brainstorming', 'Brainstorminglauf', 'Brainstormingläufe'))


def is_empty_text(text):
    """Leer, Platzhalter der Vorlage („Noch nicht begonnen.“, „Offen.“) oder Vorlagentext in <…>."""
    t = (text or '').strip()
    return t in EMPTY_TEXT or bool(re.fullmatch(r'<[^<>]*>', t))


def keywords(text):
    """Stichpunkte aus einem Feld: vorhandene Aufzählungen übernehmen, Fließtext satzweise
    zerlegen. Wörtlich, nichts wird umformuliert oder ergänzt."""
    if is_empty_text(text):
        return []
    items = re.findall(r'(?m)^\s*(?:[-*+]|\d+[.)])\s+(.+)$', text)
    if items:
        return [i.strip() for i in items if i.strip()]
    flat = re.sub(r'\s+', ' ', text).strip()
    return [x.strip() for x in re.split(r'(?<=[.!?])\s+(?=[A-ZÄÖÜ0-9„"*])', flat) if x.strip()]


def run_part(body, name):
    m = re.search(rf'(?ms)^## {re.escape(name)}\s*\n(.*?)(?=^## |\Z)', body)
    return m.group(1).strip() if m else ''


def section_runs(base, chapter, section):
    """Recherche- und Brainstorming-Läufe eines Abschnitts (workflow.yml → runs):
    [(art, datum, kopf, text)]. Zuordnung über section_id im Kopf, sonst über den Ordnernamen
    (Abschnitts-ID oder Dateiname); Kapitelrecherche (research/kapitel) gehört nicht dazu."""
    stem = Path(section.get('path', '')).stem
    found = []
    for kind, _, _ in RUN_KINDS:
        root = base / chapter['path'] / kind
        if not root.is_dir():
            continue
        for f in sorted(root.glob('*/run-*.md')):
            if f.parent.name == 'kapitel':
                continue
            text = f.read_text(encoding='utf-8')
            m = re.match(r'\A---\n(.*?)\n---\n', text, re.S)
            try:
                head = (yaml.safe_load(m.group(1)) if m else {}) or {}
            except yaml.YAMLError:
                head = {}
            sid = head.get('section_id')
            if sid and not str(sid).startswith('<'):
                if sid != section['id']:
                    continue
            elif f.parent.name not in (section['id'], stem):
                continue
            found.append((kind, str(head.get('date') or head.get('created_at') or '')[:10], head, text[m.end():] if m else text))
    return found


def md_list(items):
    return '\n'.join(f'- {i}' for i in items)


def plan_block(status, goal, summary, runs=()):
    """Markdown-Block ::: geplant für einen Abschnitt ohne Manuskript; summary=None: Teil ohne
    Kurzbeschreibung (Vor- und Nachspann)."""
    status_text = STATUS_DE.get(status, status) if status else ''
    head = '**Geplant**' + (f' · Stand: {status_text}' if status_text and status != 'planned' else '')
    parts = []
    goal_items, summary_items = keywords(goal), keywords(summary)
    if goal_items:
        parts.append('**Ziel**\n\n' + md_list(goal_items))
    if summary_items:
        parts.append('**Inhalt**\n\n' + md_list(summary_items))
    done, open_points = [], []
    for kind, label, plural in RUN_KINDS:
        mine = [r for r in runs if r[0] == kind]
        if mine:
            dates = sorted(d for _, d, _, _ in mine if d)
            done.append(f'{len(mine)} {label if len(mine) == 1 else plural}' + (f' (zuletzt {dates[-1]})' if dates else ''))
    for kind, _, _, body in runs:
        if kind == 'brainstorming':
            done += [f'Ausgewählt: {x}' for x in keywords(run_part(body, 'Ausgewählte Ergebnisse'))]
        open_points += keywords(run_part(body, 'Offene Fragen'))
    seen = set()
    open_points = [x for x in open_points if not (x in seen or seen.add(x))]
    if parts or done or open_points:   # nur wenn schon etwas geplant ist; sonst „noch ohne Beschreibung“
        missing = ([] if goal_items else ['Ziel noch nicht beschrieben']) + \
                  ([] if summary_items or summary is None else ['Kurzbeschreibung noch nicht beschrieben'])
        open_points = missing + open_points
    if done:
        parts.append('**Erledigt**\n\n' + md_list(done))
    if open_points:
        parts.append('**Offen**\n\n' + md_list(open_points))
    if not parts:
        head = '**Geplant** – noch ohne Beschreibung'
    return '::: geplant\n' + '\n\n'.join([head] + parts) + '\n:::'


def section_approved(base, section, head, manuscript):
    """Freigegeben: Status approved, Abschnittsfreigabe gesetzt und der letzte Freigabeeintrag passt zum Text."""
    approval = head.get('approvals') or {}
    digest = hashlib.sha256(manuscript.encode('utf-8')).hexdigest()
    record = latest_approval(base, 'section', section['id'])
    return (head.get('status') == 'approved'
            and approval.get('section') is True
            and record is not None
            and record.get('action') == 'granted'
            and record.get('note') == 'content_sha256=' + digest)


def image_meta(base):
    """{img-id: Beschreibung} eines Buchs (nur gelesen, wenn ein Abschnitt ein Bild enthält)."""
    import images
    from render_view import load
    return {k: v[0] for k, v in images.all_images(Path(base), load(base)[1]).items()}


def place_media(base, text):
    """Medienplatzierung (#54): Hat das (einzige) Bild des Abschnitts eine position, steht es oben bzw. unten im
    Abschnitt statt an seiner Stelle im Text. Links/rechts mit Textumfluss: oben vor dem ersten, unten vor dem letzten
    Absatz, damit Text um das Bild laufen kann; mittig vor dem ersten bzw. nach dem letzten Absatz."""
    import images
    refs = list(images.IMAGE_REF.finditer(text or ''))
    if len(refs) > 1:
        # Feingliederung (#707): je Unterabschnitt ein Medium; oben/unten bezieht sich dann auf den Unterabschnitt
        from render_view import load
        if not images.subsections_enabled(load(base)[1]):
            return text
        parts = re.split(r'(?m)^(#{1,3}[ \t]+.*)$', text)
        return ''.join(p if i % 2 else (_place_unit(base, p) if p.strip() else p) for i, p in enumerate(parts))
    if len(refs) != 1:
        return text
    pos = (image_meta(base).get(refs[0].group(2)) or {}).get('position')
    if not pos:
        return text
    paras = [p for p in re.split(r'\n[ \t]*\n', text.strip()) if p.strip()]
    idx = next((i for i, p in enumerate(paras) if refs[0].group(0) in p), None)
    if idx is None or paras[idx].strip() != refs[0].group(0):
        return text   # Bild steht nicht als eigener Absatz: nichts verschieben
    img = paras.pop(idx)
    vert, horiz = pos.split('-')
    if vert == 'top':
        paras.insert(0, img)
    else:
        paras.insert(len(paras) - 1 if horiz != 'center' and paras else len(paras), img)
    return '\n\n'.join(paras)


def _place_unit(base, chunk):
    """place_media für einen Unterabschnitt (#707): Leerzeilen am Rand bleiben, damit die Überschriften frei stehen."""
    import images
    lead = chunk[:len(chunk) - len(chunk.lstrip())]
    trail = chunk[len(chunk.rstrip()):]
    body = chunk.strip()
    return lead + (place_media(base, body) if len(images.IMAGE_REF.findall(body)) == 1 else body) + trail


def same_title(a, b):
    return ' '.join(str(a or '').casefold().split()) == ' '.join(str(b or '').casefold().split())


def section_heading(chapter, section, number, si, numbered):
    """Überschrift eines Abschnitts als Zeilen. Heißt er wie sein Kapitel, entfällt sie (#381), außer in der
    Lesefassung mit Nummern, wo die Nummer zählt."""
    if numbered:
        return [f'## {number}.{si} {section["title"]}', '']
    if same_title(section['title'], chapter['title']):
        return []
    return [f'## {section["title"]}', '']


def chapter_markdown(base, chapter, number, proof=False, plan=False, numbered=False, config=None):
    """(Markdown, ausgelassene Abschnitte, Marker) eines Kapitels.
    proof=True (Probedruck): auch nicht freigegebene Abschnitte, mit Statusvermerk und hervorgehobenen Markern.
    plan=True („Manuskript ausgeben“, #260, setzt proof voraus): Abschnitte ohne Manuskript als Block „Geplant“.
    numbered=True (Lesefassung, #289): Kapitel- und Abschnittsnummer in den Überschriften; ohne
    `typesetting.number_headings` (#1400) bleiben sie auch dort weg."""
    subtitle, sources = readme_parts(base, chapter)
    numbered = numbered and number_headings(config if config is not None else load(base)[1])
    out = [f'# {number} {chapter["title"]}' if numbered else f'# {chapter["title"]}', '']
    if subtitle:
        out += [f'*{subtitle}*', '']
    skipped, markers = [], []
    for si, s in enumerate(chapter['sections'], start=1):
        head, _, _, manuscript = section_file(base, s)
        approved = section_approved(base, s, head, manuscript)
        if not approved:
            reason = ('Abschluss fehlt oder Manuskript seit Abschluss geändert'
                      if head.get('status') == 'approved' else str(head.get('status')))
            skipped.append(f'{number}.{si} {s["title"]} ({reason})')
            if not proof:
                continue
        text = place_media(base, shift_headings(manuscript.strip(), 3))
        if plan and is_empty_text(manuscript):
            _, goal, summary, _ = section_file(base, s)
            out += section_heading(chapter, s, number, si, numbered) + [plan_block(head.get('status'), goal, summary, section_runs(base, chapter, s)), '']
            continue
        if proof:
            text = mark_markers(text) or '*(noch kein Text)*'
            note = '' if approved else \
                (f'[Stand: Abschluss fehlt oder Manuskript geändert, nicht abgeschlossen]{{.gwstatus}}\n\n'
                 if head.get('status') == 'approved' else
                 f'[Stand: {STATUS_DE.get(head.get("status"), head.get("status"))}, nicht abgeschlossen]{{.gwstatus}}\n\n')
            text = note + text
        out += section_heading(chapter, s, number, si, numbered) + [text, '']
        markers += [(f'{number}.{si}', m.group(0)) for m in MARKER_TEXT.finditer(manuscript)]
    if sources:
        clean = re.sub(r'(?m)^Status aller Einträge:.*\n?', '', sources).strip()
        if clean:
            out += ['## Quellen {.unnumbered .sources}', '', mark_markers(clean) if proof else clean, '']
            markers += [(f'{number} Quellen', m.group(0)) for m in MARKER_TEXT.finditer(clean)]
    return '\n'.join(out).rstrip() + '\n', skipped, markers


# Lesefassung (#289): Markdown für die Seitenansicht des Chats, ohne Pandoc-Vermerke.
def readable(md):
    """Pandoc-Attribute des Probedrucks in lesbares Markdown umsetzen: Statusvermerk als Zitatzeile,
    Marker fett, Glossar- und andere Spans als reiner Text, Klassen an Überschriften und Blöcken weg."""
    md = re.sub(r'\[(Stand: [^\]]*)\]\{\.gwstatus\}', r'> *\1*', md)
    md = re.sub(r'\[((?:\\.|[^\]\\])*)\]\{\.gwmarker\}',
                lambda m: '**' + m.group(1).replace('\\[', '[').replace('\\]', ']') + '**', md)
    md = re.sub(r'(?<!!)\[([^\[\]]+)\]\{\.[^}]*\}', r'\1', md)
    md = re.sub(r'(?m)^(#{1,6} .*?)\s*\{[^{}]*\}\s*$', r'\1', md)
    md = re.sub(r'(?m)^:::.*\n', '', md)
    return re.sub(r'\n{3,}', '\n\n', md)


def file_slug(text):
    """Klein, ASCII, Bindestriche (wie library.slug)."""
    t = (text or '').translate(str.maketrans({'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'Ä': 'ae', 'Ö': 'oe', 'Ü': 'ue', 'ß': 'ss'}))
    t = unicodedata.normalize('NFKD', t).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')


def status_line(base, section, head, manuscript):
    if section_approved(base, section, head, manuscript):
        return 'abgeschlossen'
    if head.get('status') == 'approved':
        return 'Abschluss fehlt oder Manuskript geändert, nicht abgeschlossen'
    return f'{STATUS_DE.get(head.get("status"), head.get("status"))}, nicht abgeschlossen'


def reading_markdown(base, config, key, date='', *, proposal=None):
    """(Dateiname, Markdown) der Lesefassung eines Kapitels („5“) oder Abschnitts („5.1“)."""
    if proposal is not None and '.' not in key:
        raise SystemExit('Schreibvorschläge brauchen einen einzelnen Abschnitt (z. B. 5.1)')
    stand = f' · Stand {date}' if date else ''
    if '.' in key:
        c, _, n = key.partition('.')
        cnum, ch = find_chapter(config, c)
        if not n.isdigit() or not 1 <= int(n) <= len(ch['sections']):
            raise SystemExit(f'Abschnitt {key} nicht gefunden')
        snum = int(n)
        s = ch['sections'][snum - 1]
        head, _, _, manuscript = section_file(base, s)
        shown = manuscript if proposal is None else proposal
        text = '*(noch kein Text)*' if is_empty_text(shown) else shift_headings(shown.strip(), 3)
        preview = (['*Schreibvorschlag zur Durchsicht · lokale Lesefassung · nicht im Manuskript gespeichert*', '']
                   if proposal is not None else [])
        saved = status_line(base, s, head, manuscript)
        state = f'Gespeicherter Abschnitt: {saved}' if proposal is not None else saved
        md = '\n'.join([f'# {cnum}.{snum} {s["title"]}', '',
                         *preview,
                         f'*Kapitel {cnum} „{ch["title"]}“ · {state}{stand}*', '',
                         '## Schreibvorschlag' if proposal is not None else '## Manuskript', '', mark_markers(text), ''])
        return f'Abschnitt-{cnum}.{snum}-{file_slug(s["title"])}.md', readable(md)
    cnum, ch = find_chapter(config, key)
    states = []
    for s in ch['sections']:
        head, _, _, manuscript = section_file(base, s)
        states.append(status_line(base, s, head, manuscript))
    done = sum(1 for x in states if x == 'abgeschlossen')
    body = chapter_markdown(base, ch, cnum, proof=True, plan=True, numbered=True, config=config)[0]
    title, _, rest = body.partition('\n')
    md = '\n'.join([title, '', f'*Lesefassung · {done} von {len(states)} Abschnitten abgeschlossen{stand}*', rest])
    return f'Kapitel-{cnum:02d}-{file_slug(ch["title"])}.md', readable(md)


def series_glossary_extra(base, config, entries):
    """Begriffe der Serie (#116), die im Buch verwiesen werden ([…]{.glossar}), aber nicht im Glossar des Bandes
    stehen: gelten per Verweis und kommen mit der Erklärung der Serie ins Glossar."""
    ser = (config or {}).get('_series')
    if not ser:
        return []
    import series
    terms = series.glossary(base, ser['id'])
    if not terms:
        return []
    have = {t.casefold() for t, _ in entries}
    refs = set()
    paths = ([s['path'] for ch in config['structure']['chapters'] for s in ch['sections']]
             + [i['path'] for _, i in matter_items(config) if i.get('path')])   # Plugin-Teile haben keine Datei (#1825)
    for p in paths:
        if (base / p).is_file():
            refs |= {glossary_ref_term(m).casefold() for m in GLOSSARY_REF.finditer((base / p).read_text(encoding='utf-8'))}
    return [(x['term'], x['text']) for x in terms if x['term'].casefold() in refs and x['term'].casefold() not in have]


def plugin_part_markdown(base, item, config=None):
    """(Markdown, Freigabe, Fehler) eines Teils, den ein Plugin liefert (kind: plugin, #1825): der Hook `back_matter`
    des Plugins bekommt `part`. Plugin-Teile brauchen keine Freigabe; ein Fehler wird zum Hinweis, das Buch bleibt stehen."""
    language = str(((config or {}).get('project') or {}).get('lang') or 'de')
    text, error = blocks.part_markdown(base, item, language)
    if error:
        return '', False, error
    return (text + '\n') if text else '', True, None


def matter_markdown(base, item, proof=False, config=None, plan=False):
    """(Markdown, freigegeben, Marker) eines Teils von Vor- oder Nachspann (#57).
    Nicht freigegeben: leeres Markdown, außer im Probedruck (mit Statusvermerk)."""
    if (item or {}).get('kind') == 'plugin':   # Plugin-Teil (#1825): kein Manuskript, kein Abschluss
        md, approved, error = plugin_part_markdown(base, item, config)
        if error and proof:
            md = f'[Plugin-Teil fehlt: {error}]{{.gwstatus}}\n\n'
        return md, approved, []
    head, _, _, manuscript = section_file(base, item)
    approval = head.get('approvals') or {}
    digest = hashlib.sha256(manuscript.encode('utf-8')).hexdigest()
    record = latest_approval(base, 'matter', item['id'])
    approved = (head.get('status') == 'approved'
                and approval.get('section') is True
                and record is not None
                and record.get('action') == 'granted'
                and record.get('note') == 'content_sha256=' + digest)
    if not approved and not proof:
        return '', False, []
    text = manuscript.strip()
    if text == 'Noch nicht begonnen.':
        text = ''
    markers = [(item['title'], m.group(0)) for m in MARKER_TEXT.finditer(text)]
    kind = item['kind']
    if kind == 'glossary':   # Einträge alphabetisch (DIN 5007-1) als Beschreibungsliste
        intro, entries = glossary_entries(text)
        entries = list(entries) + series_glossary_extra(base, config, entries)
        dl = '\n'.join(f'[{term}]{{#{glossary_anchor(term)}}}\n:   {expl}\n'   # Anker für Verweise (#107)
                       for term, expl in sorted(entries, key=lambda e: german_key(e[0])))
        text = '\n\n'.join(x for x in (shift_headings(intro, 2), dl) if x)
    else:
        text = place_media(base, shift_headings(text, 2))
    if kind in MATTER_SIGNED and (head.get('byline') or head.get('place_date')):
        sign = [x.strip() for x in (head.get('byline'), head.get('place_date')) if x and x.strip()]
        text += '\n\n::: signatur\n' + '\n'.join(f'| {x}' for x in sign) + '\n:::'
    if plan and is_empty_text(text):   # „Manuskript ausgeben“ (#260)
        goal = re.search(r'(?ms)^## Ziel\n\n(.*?)(?=^## |\Z)', (base / item['path']).read_text(encoding='utf-8'))
        text = plan_block(head.get('status'), goal.group(1).strip() if goal else '', None)
        if kind == 'dedication':
            return f'# {item["title"]} {{.unnumbered}}\n\n{text}\n', approved, []
        return f'# {item["title"]} {{.unnumbered .{kind} epub:type={kind}}}\n\n{text}\n', approved, []
    if proof:
        text = mark_markers(text) or '*(noch kein Text)*'
        if not approved:
            status_note = ('Abschluss fehlt oder Manuskript seit Abschluss geändert'
                           if head.get('status') == 'approved'
                           else f'{STATUS_DE.get(head.get("status"), head.get("status"))}, nicht abgeschlossen')
            text = f'[Stand: {status_note}]{{.gwstatus}}\n\n' + text
    if kind == 'dedication':
        md = f'# {item["title"]} {{.unnumbered .unlisted .dedication epub:type=dedication}}\n\n::: widmung\n{text}\n:::\n'
    else:
        md = f'# {item["title"]} {{.unnumbered .{kind} epub:type={kind}}}\n\n{text}\n'
    return md, approved, markers


def matter_parts(base, config, proof=False, plan=False):
    """Vor- und Nachspann in Buchreihenfolge: [(bereich, eintrag, markdown, freigegeben, marker)].
    Ohne proof fehlen nicht freigegebene Teile im Markdown (leer), stehen aber in der Liste."""
    return [(area, item, *matter_markdown(base, item, proof or plan, config, plan)) for area, item in matter_items(config)]


def with_disclosure(md, text):
    """KI-Angabe (#78) ans Ende eines Teils, vor Verfasser und Ort/Datum."""
    block = f'::: ki-angabe\n{text}\n:::\n'
    if '\n::: signatur\n' in md:
        head, _, tail = md.partition('\n::: signatur\n')
        return f'{head.rstrip()}\n\n{block}\n::: signatur\n{tail}'
    return md.rstrip('\n') + '\n\n' + block


def book_body(parts, matter, disclosure=None, bibliography=''):
    """Markdown des Buchs: Vorspann, Kapitel, Nachspann; disclosure = (Ort, Wortlaut) der KI-Angabe
    (#78) für Vorwort, Nachwort oder eigene Seite; das Impressum setzt scripts/build_edition.py.
    bibliography (Q26): erzeugter Nachspann „Literaturverzeichnis“ (scripts/citations.py), leer = keiner."""
    place, text = disclosure or (None, None)
    def md(m):
        return with_disclosure(m[2], text) if place == m[1]['kind'] else m[2]
    front = [md(m) for m in matter if m[0] == 'front' and m[2]]
    back = [md(m) for m in matter if m[0] == 'back' and m[2]]
    if bibliography:   # Literaturverzeichnis (Q26): nach dem Glossar, vor der Danksagung
        at = next((i for i, m in enumerate([m for m in matter if m[0] == 'back' and m[2]]) if m[1]['kind'] == 'acknowledgments'), len(back))
        back.insert(at, bibliography)
    if place == 'page':
        back.append(f'# {ai_disclosure.PAGE_TITLE} {{.unnumbered .ki-angabe-seite}}\n\n{text}\n')
    terms = glossary_terms(matter)
    return link_glossary('\n'.join(front + [p[2] for p in parts] + back), terms)


def matter_notes(matter):
    """Hinweise (keine Hinderungsgründe): nicht freigegebene Teile fehlen in der Auflage."""
    return [f'{item["title"]} ist nicht abgeschlossen und fehlt in der Auflage.'
            for _, item, _, approved, _ in matter if not approved and item.get('kind') != 'plugin']


def find_chapter(config, key):
    chapters = config['structure']['chapters']
    if key.isdigit() and 1 <= int(key) <= len(chapters):
        n = int(key)
        return n, chapters[n - 1]
    for i, ch in enumerate(chapters, start=1):
        if ch['id'] == key:
            return i, ch
    raise SystemExit(f'Kapitel {key} nicht gefunden')


def chapter_selection(config, spec):
    """Kapitelauswahl (#413): „1-4“, „1,3,5“, Kapitel-IDs oder gemischt → sortierte Nummern; leer = None (alle)."""
    spec = str(spec or '').strip()
    if not spec:
        return None
    n = len(config['structure']['chapters'])
    out = set()
    for part in [p.strip() for p in spec.replace(';', ',').split(',') if p.strip()]:
        m = re.fullmatch(r'(\d+)\s*[-–]\s*(\d+)', part)
        if m:
            a, b = int(m.group(1)), int(m.group(2))
            if not 1 <= a <= b <= n:
                raise SystemExit(f'Kapitelauswahl {part}: das Buch hat {n} Kapitel')
            out.update(range(a, b + 1))
        else:
            if part.isdigit() and not 1 <= int(part) <= n:
                raise SystemExit(f'Kapitel {part}: das Buch hat {n} Kapitel')
            out.add(find_chapter(config, part)[0])
    return sorted(out)


def selection_text(numbers, total):
    """„Enthält Kapitel 1–4 von 5.“ bzw. „Kapitel 1, 3 und 5 von 5“."""
    if not numbers or len(numbers) == total:
        return ''
    if numbers == list(range(numbers[0], numbers[-1] + 1)) and len(numbers) > 1:
        which = f'Kapitel {numbers[0]}–{numbers[-1]}'
    else:
        which = 'Kapitel ' + (', '.join(map(str, numbers[:-1])) + ' und ' + str(numbers[-1]) if len(numbers) > 1 else str(numbers[0]))
    return f'Enthält {which} von {total}.'


def book_parts(base, config, proof=False, plan=False, only=None):
    """Freigegebene Kapitel: [(nummer, kapitel, markdown, ausgelassen, marker)].
    proof=True: alle Kapitel und Abschnitte (Probedruck). plan=True: wie proof, Abschnitte ohne
    Manuskript als Block „Geplant“ (#260); only = Kapitelnummer, sonst alle."""
    proof = proof or plan
    parts = []
    for i, ch in enumerate(config['structure']['chapters'], start=1):
        if only is not None and (i not in only if isinstance(only, (list, set, tuple)) else i != only):
            continue
        chapter_approval = latest_approval(base, 'chapter', ch['id'])
        chapter_approved = (ch.get('status') == 'approved'
                            and chapter_approval is not None
                            and chapter_approval.get('action') == 'granted')
        if not chapter_approved and not proof:
            continue
        md, skipped, markers = chapter_markdown(base, ch, i, proof, plan, config=config)
        parts.append((i, ch, md, skipped, markers))
    return parts


def manuscript_overview(base, config, only=None, date='', commit=''):
    """Übersicht vorn im PDF „Manuskript“ (#260): je Kapitel Abschnitte mit Text, geplant,
    freigegeben (Tabelle), Wörter in der Summe. Gibt (Markdown, Zahlen) zurück."""
    rows, total = [], {'sections': 0, 'text': 0, 'planned': 0, 'approved': 0, 'words': 0}
    for i, ch in enumerate(config['structure']['chapters'], start=1):
        if only is not None and i != only:
            continue
        c = {'sections': 0, 'text': 0, 'planned': 0, 'approved': 0, 'words': 0}
        for s in ch['sections']:
            head, _, _, manuscript = section_file(base, s)
            c['sections'] += 1
            if is_empty_text(manuscript):
                c['planned'] += 1
            else:
                c['text'] += 1
                c['words'] += len(re.findall(r'\w+', manuscript))
            if head.get('status') == 'approved':
                c['approved'] += 1
        rows.append(f'| {i} | {ch["title"]} | {c["text"]} | {c["planned"]} | {c["approved"]} |')
        for k in total:
            total[k] += c[k]
    shown = f'{date[8:10]}.{date[5:7]}.{date[:4]}' if len(date) >= 10 else date
    lines = ['# Arbeitsstand {.unnumbered .arbeitsstand}', '',
             f'Manuskript vom {shown}' + (f', Commit {commit[:7]}' if commit else '') + '. Nicht zur Veröffentlichung.', '',
             f'{total["sections"]} Abschnitte: {total["text"]} mit Text, {total["planned"]} geplant, '
             f'{total["approved"]} abgeschlossen; etwa {total["words"]} Wörter.', '',
             '| Nr. | Kapitel | Text | geplant | fertig |', '|----:|' + '-' * 52 + '|------:|--------:|------:|'] + rows   # breit: Pandoc teilt die Satzbreite anteilig
    return '\n'.join(lines) + '\n', total


def metadata(config, edition, date):
    p = config['project']
    ts = dict(TYPESETTING_DEFAULT)
    ts.update(config.get('typesetting') or {})
    title = p.get('title') or p.get('working_title') or 'Ohne Titel'
    meta = {'title': title, 'subtitle': p.get('subtitle') or '', 'author': p.get('author') or '',
            'lang': p.get('language') or 'de', 'date': date, 'edition': edition,
            'edition_text': f'{edition}. Auflage' if edition else '',
            'description': p.get('description_short') or '', 'typesetting': ts}
    return {k: v for k, v in meta.items() if v not in ('', None)}


def problems(parts, config, matter=(), base=None):
    out = []
    pr = config['project']
    if not (pr.get('title_short') or pr.get('title') or pr.get('working_title')):
        out.append('Das Buch hat noch keinen Titel; Name und Tag der Auflage entstehen aus dem (Kurz-)Titel.')
    if not parts:
        n = len(config['structure']['chapters'])
        out.append(f'Kein Kapitel ist abgeschlossen (0 von {n}); eine Auflage enthält nur abgeschlossene Kapitel.')
    for num, ch, _, skipped, markers in parts:
        if skipped:
            out.append(f'Kapitel {num} „{ch["title"]}“ ist abgeschlossen, enthält aber nicht abgeschlossene Abschnitte: '
                       + '; '.join(skipped))
        for where, marker in markers:
            out.append(f'Offener Marker in {where}: {marker}')
    for _, item, md, approved, markers in matter:
        if approved:
            out += [f'Offener Marker in {where}: {marker}' for where, marker in markers]
        if approved and item['kind'] == 'glossary':
            seen = {}
            for term in re.findall(r'(?m)^\[(.+?)\]\{#gl-[^}]*\}\n:   ', md):
                seen.setdefault(term.casefold(), []).append(term)
            out += [f'{item["title"]}: Begriff mehrfach eingetragen: {" / ".join(v)}' for v in seen.values() if len(v) > 1]
    out += ai_disclosure.problems(config, lambda kind: any(m[1]['kind'] == kind and m[3] for m in matter))
    if base is not None:
        out += image_problems(base, config, parts, matter)
    if base is not None:   # Zitate (#789): mit sources.enabled braucht jedes @src-… eine Quelle; sonst gesperrt, mit Fundstelle
        import citations
        texts = [(f'Kapitel {num}', md) for num, _, md, _, _ in parts] + [(item['title'], md) for _, item, md, approved, _ in matter if approved]
        out += citations.problems(base, config, texts)[0]
        import place_refs   # Ortsverweise (Q33): unbekannte Orte sperren die Auflage
        out += place_refs.problems(base, config, texts)
        import blocks   # Plugin-Bausteine (Q27): ungültige Attribute und Pflicht-Bausteine ohne Plugin sperren die Auflage
        out += blocks.problems(base, config, texts, edition=True)[0]
        import plugins   # zusätzliche Prüfungen der Plugins (Q28, #813): vor einer Auflage, nur Befunde anhängen
        out += plugins.run_checks(base, config, 'edition')[0]
        import rechte   # Rechte-Prüfung (#650): standardmäßig Hinweise, mit rights.block: true sperren hohe Befunde
        out += rechte.problems(base, config)[0]
    terms = glossary_terms(matter)
    if terms is not None:   # Verweise aufs Glossar (#107): jeder Begriff muss im freigegebenen Glossar stehen
        texts = [(f'Kapitel {num}', md) for num, _, md, _, _ in parts] + \
                [(item['title'], md) for _, item, md, approved, _ in matter if approved and item['kind'] != 'glossary']
        for where, md in texts:
            for m in GLOSSARY_REF.finditer(md):
                if glossary_ref_term(m).casefold() not in terms:
                    out.append(f'Glossar-Verweis ohne Eintrag in {where}: „{glossary_ref_term(m)}“')
    return out


def resolve_images(base, config, md, proof=False):
    """Bild-Verweise ![…](bild:img-…) auflösen (#54): (Markdown, [Beschreibungen der gesetzten Bilder]).
    Auflage: nur freigegebene Bilder; Probedruck: alle, nicht freigegebene mit Vermerk."""
    import images
    known = images.all_images(base, config)
    used = []
    def sub(m):
        alt, iid = m.group(1), m.group(2)
        hit = known.get(iid)
        if not hit or not hit[1].is_file():
            return f'[Bild {iid} fehlt]{{.gwmarker}}' if proof else ''
        meta, path = hit[0], hit[1]
        if meta.get('status') != 'approved' and not proof:
            return ''
        used.append(meta)
        caption = alt or meta.get('caption', '')
        draft = meta.get('status') != 'approved'
        attrs = f'#{iid}'
        alt_text = ' '.join(str(meta.get('alt') or '').split())
        if draft:   # Vermerk steht in der Bildunterschrift und bleibt so im PDF beim Bild
            alt_text = alt_text or ' '.join(caption.split())
        if alt_text and (draft or alt_text != ' '.join(caption.split())):   # Alternativtext getrennt von der Bildunterschrift (DOCX descr, EPUB alt)
            attrs += ' alt="' + alt_text.replace('\\', '\\\\').replace('"', '\\"') + '"'
        if draft:
            caption = (caption + ' ' if caption else '') + '[Bild: Entwurf, nicht freigegeben]{.gwstatus}'
        pos = meta.get('position') or ''
        if pos:   # Medienplatzierung (#54): links/rechts mit Textumfluss (merkkasten.lua), mittig ohne
            attrs += f' gwpos={pos.split("-")[1]}'
            if meta.get('width_px') and meta.get('height_px'):   # Seitenverhältnis: Platz für das umflossene Bild sichern
                attrs += f' gwratio={meta["height_px"] / meta["width_px"]:.3f}'
        return f'![{caption}]({path.resolve().as_posix()}){{{attrs} width={int(meta.get("width_pct") or 100)}%}}'
    return images.IMAGE_REF.sub(sub, md), used


def image_problems(base, config, parts, matter):
    """Bilder in freigegebenem Text: vorhanden und freigegeben (#54)."""
    import images
    known = images.all_images(base, config)
    out = []
    texts = [(f'Kapitel {num}', md) for num, _, md, _, _ in parts] + \
            [(item['title'], md) for _, item, md, approved, _ in matter if approved]
    for where, md in texts:
        for iid in images.refs_in(md):
            hit = known.get(iid)
            if not hit or not hit[1].is_file():
                out.append(f'Bild {iid} in {where} fehlt')
            elif hit[0].get('status') != 'approved':
                out.append(f'Bild „{hit[0].get("caption") or iid}“ in {where} ist nicht freigegeben')
    placed = []   # höchstens ein Medium je Abschnitt, jedes Bild nur einmal (Medienplatzierung)
    for num, ch, _, _, _ in parts:
        for j, sec in enumerate(ch.get('sections') or [], start=1):
            p = Path(base) / sec['path']
            if p.is_file():
                placed.append((f'Abschnitt {num}.{j}', p.read_text(encoding='utf-8'), True))
    placed += [(item['title'], md, False) for _, item, md, approved, _ in matter if approved]
    return out + images.placement_problems(placed, images.subsections_enabled(config))


def glossary_terms(matter):
    """{begriff.casefold(): begriff} des Glossars, das in die Ausgabe kommt; None ohne Glossar."""
    for _, item, md, _, _ in matter:
        if item['kind'] == 'glossary' and md:
            return {t.casefold(): t for t in re.findall(r'(?m)^\[(.+?)\]\{#gl-[^}]*\}\n:   ', md)}
    return None


def link_glossary(md, terms):
    """Verweise aufs Glossar zu Links machen; ohne Glossar bzw. bei unbekanntem Begriff bleibt nur der Text."""
    def sub(m):
        term = (terms or {}).get(glossary_ref_term(m).casefold())
        return f'[{m.group(1)}](#{glossary_anchor(term)}){{.glossar}}' if term else m.group(1)
    return GLOSSARY_REF.sub(sub, md)


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('project')
    ap.add_argument('what', choices=['chapter', 'book', 'check', 'manuscript', 'reading'])
    ap.add_argument('key', nargs='?')
    ap.add_argument('-o', '--output')
    ap.add_argument('--edition', type=int)
    ap.add_argument('--date', default=datetime.date.today().isoformat())
    ap.add_argument('--draft-file', help='Nur reading N.M: Vorschlag aus Markdown-Datei anzeigen, ohne das Manuskript zu ändern')
    args = ap.parse_args(argv[1:])
    if args.draft_file and (args.what != 'reading' or not args.key or '.' not in args.key):
        ap.error('--draft-file ist nur bei reading mit einem einzelnen Abschnitt erlaubt')
    base, config = load(args.project)
    edition = args.edition if args.edition is not None else (config['project'].get('current_edition') or 0)

    proof_ok = True
    if args.what in ('book', 'check', 'chapter'):
        import approval_authority
        try:
            approval_authority.verify(base, edition, config)
        except approval_authority.AuthorityError:
            proof_ok = False
            if args.what != 'check':   # check prüft das Format der Vorderseite auch ohne Nachweis (#1964)
                print('✗ Freigabe fehlt oder ist ungültig: Persönlicher Inhaltsnachweis oder Übernahme des '
                      'Auflagen-Pakets durch den Eigentümer ist nicht belegt; Probedruck/Lesefassung verwenden.',
                      file=sys.stderr)
                return 1

    if args.what == 'reading':
        if not args.key:
            ap.error('reading braucht eine Kapitelnummer (5) oder Abschnittsnummer (5.1)')
        proposal = Path(args.draft_file).read_text(encoding='utf-8') if args.draft_file else None
        name, md = reading_markdown(base, config, args.key, args.date, proposal=proposal)
        out = Path(args.output) if args.output else None
        if out is not None and out.is_dir():
            out = out / name
        if proposal is not None and out is not None and out.resolve().is_relative_to(Path(base).resolve()):
            ap.error('Schreibvorschläge außerhalb des Buchordners als Lesefassung ablegen')
        if out is None:
            sys.stdout.write(md)
        else:
            out.write_text(md, encoding='utf-8')
            print(out, file=sys.stderr)
        return 0
    if args.what == 'manuscript':
        only = find_chapter(config, args.key)[0] if args.key else None
        parts = book_parts(base, config, plan=True, only=only)
        matter = [] if only else matter_parts(base, config, plan=True)
        md = manuscript_overview(base, config, only, args.date)[0] + '\n' + book_body(parts, matter)
    elif args.what == 'chapter':
        if not args.key:
            ap.error('chapter braucht eine Kapitelnummer oder -ID')
        num, ch = find_chapter(config, args.key)
        md, skipped, markers = chapter_markdown(base, ch, num)
        for s in skipped:
            print(f'ausgelassen (nicht abgeschlossen): {s}', file=sys.stderr)
        if markers:
            print(f'{len(markers)} offene Marker im abgeschlossenen Text', file=sys.stderr)
    else:
        parts = book_parts(base, config)
        matter = matter_parts(base, config)
        if args.what == 'check':
            import build_cover
            found = build_cover.front_problems(base, config)   # #1964: Format der Vorderseite
            if proof_ok:
                found += problems(parts, config, matter, base)
            else:
                found.append('Freigabe fehlt oder ist ungültig: Persönlicher Inhaltsnachweis oder Übernahme des '
                             'Auflagen-Pakets durch den Eigentümer ist nicht belegt; Inhalt und Freigaben ungeprüft. '
                             'Probedruck/Lesefassung verwenden.')
            for line in found:
                print(f'✗ {line}')
            for line in matter_notes(matter):
                print(f'ⓘ {line}')
            import stale
            for line in stale.warning_lines(base, config):   # #510: warnen, nicht blockieren
                print(f'⚠ veraltet markiert: {line}')
            if not found:
                words = sum(len(re.findall(r'\w+', md)) for _, _, md, _, _ in parts) + \
                    sum(len(re.findall(r'\w+', m[2])) for m in matter)
                extra = sum(1 for m in matter if m[3])
                print(f'✓ Auflage {edition} kann gebaut werden: {len(parts)} Kapitel'
                      + (f', {extra} Teil{"e" if extra != 1 else ""} Vor-/Nachspann' if extra else '')
                      + f', etwa {words} Wörter')
            return 1 if found else 0
        meta = metadata(config, edition, args.date)
        disc = ai_disclosure.for_book(config)
        md = '---\n' + yaml.safe_dump(meta, allow_unicode=True, sort_keys=False) + '---\n\n' + \
             resolve_images(base, config, book_body(parts, matter, disc if disc and disc[0] != 'imprint' else None))[0]
    if args.output:
        Path(args.output).write_text(md, encoding='utf-8')
        print(f'{args.output}: {len(md.split())} Wörter', file=sys.stderr)
    else:
        sys.stdout.write(md)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
