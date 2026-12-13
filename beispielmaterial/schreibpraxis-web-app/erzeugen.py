"""Beispielstrecke „Mit der Web-App schreiben“ zweisprachig erzeugen; --publish kopiert nur die Webdateien."""
from pathlib import Path
from html import escape
import argparse
import shutil

ROOT = Path(__file__).resolve().parent
PREVIOUS = ROOT.parent / 'schreiben-mit-ghostwriter'

DE = {
    'title': 'Mit der Web-App schreiben',
    'lead': 'Ein Abschnitt entsteht direkt in der App: Buch öffnen, Text bearbeiten, Bemerkungen sammeln, für später merken und Änderungen übernehmen.',
    'notice': 'Simuliertes Beispiel · Die gezeigten Texte, Klicks und Dialoge sind erfunden. Sie bilden einen möglichen Ablauf ab, keine wörtliche Sitzung.',
    'stations': [
        ('01', 'Bücherregal', 'Das Buch öffnen',
         'Im Bücherregal liegt das Buchprojekt. Ein Klick öffnet die Projektübersicht, ein weiterer das Kapitel und den Abschnitt. Die App liest den Stand aus dem Repository; nichts wird dabei verändert.',
         'Bücherregal → „Mein Buch“ → Kapitel 2 → Abschnitt 2.1'),
        ('02', 'Abschnittsseite', 'Den Text bearbeiten',
         'Die Abschnittsseite zeigt Ziel, Kurzbeschreibung und Manuskript. Änderungen bleiben zunächst auf diesem Gerät und werden als Änderungspaket gespeichert. Der Buchstand ändert sich erst beim Übernehmen.',
         'Manuskript: „Der Morgen begann mit einem leisen Klicken.“ → „Der Morgen begann mit einem Klicken, das niemand hören wollte.“'),
        ('03', 'Bemerkungen', 'Offene Stellen markieren',
         'Bemerkungen halten fest, was noch fehlt: eine Quelle prüfen, eine Szene ergänzen, eine Formulierung schärfen. Sie stehen neben dem Text und sind keine Freigabe.',
         'Bemerkung: „Szene mit dem Briefkasten fehlt noch – bitte prüfen, ob das zeitlich passt.“'),
        ('04', 'Merkliste', 'Für später merken',
         'Die Merkliste sammelt Abschnitte und Notizen für die nächste Sitzung. Sie ändert keinen Buchtext und kann jederzeit geleert werden.',
         'Merkliste: „Abschnitt 2.1 – Übergang zum Kapitel prüfen“'),
        ('05', 'Übernehmen', 'Änderungen ins Buch holen',
         'Die Projektübersicht zeigt das offene Änderungspaket. Erst nach dem Prüfen und Übernehmen gehören die Änderungen zum Buch. Ein laufender Auftrag oder eine Bemerkung allein ändert nichts.',
         'Änderungspaket #12: „Abschnitt 2.1 überarbeitet“ → Übernehmen'),
    ],
    'result_title': 'Der Ablauf auf einen Blick',
    'result': 'Bücherregal → Abschnitt öffnen → Text bearbeiten → Bemerkung oder Merkliste → Änderungspaket prüfen → übernehmen. Der Chat mit GhostWriter ist für diesen Weg nicht nötig.',
    'ai_note': 'KI-Funktionen der Web-App werden hier nicht gezeigt, solange sie nicht veröffentlicht sind. Diese Strecke beschreibt nur das Schreiben von Hand.',
    'footer': 'Abstrahiertes Beispiel aus der Arbeit mit der Web-App. Keine wörtliche Sitzung. Stand: 13. Dezember 2026.',
    'series': 'Schreibpraxis',
    'track': 'Mit der Web-App schreiben',
    'home': 'GhostWriter-Startseite',
    'overview': 'Zur Schreibpraxis-Übersicht',
}

EN = {
    'title': 'Writing with the web app',
    'lead': 'A section takes shape in the app: open the book, edit the text, collect notes, save it for later and apply the changes.',
    'notice': 'Simulated example · The texts, clicks and dialogue shown here are fictional. They describe one possible sequence, not a verbatim session.',
    'stations': [
        ('01', 'Bookshelf', 'Open the book',
         'The book project sits on the bookshelf. One click opens the project overview, another opens the chapter and the section. The app reads the current state from the repository; nothing is changed by looking.',
         'Bookshelf → “My book” → Chapter 2 → Section 2.1'),
        ('02', 'Section page', 'Edit the text',
         'The section page shows the goal, short description and manuscript. Changes stay on this device first and are saved as a change set. The book only changes when the change set is applied.',
         'Manuscript: “The morning began with a quiet click.” → “The morning began with a click nobody wanted to hear.”'),
        ('03', 'Notes', 'Mark open questions',
         'Notes record what is still missing: check a source, add a scene, sharpen a phrase. They sit next to the text and are not an approval.',
         'Note: “The scene with the letterbox is still missing – please check whether the timing works.”'),
        ('04', 'Reading list', 'Save for later',
         'The reading list collects sections and notes for the next session. It does not change any book text and can be cleared at any time.',
         'Reading list: “Section 2.1 – check the transition to the chapter”'),
        ('05', 'Apply', 'Bring changes into the book',
         'The project overview shows the open change set. Only after reviewing and applying it do the changes become part of the book. A running job or a note alone changes nothing.',
         'Change set #12: “Section 2.1 revised” → Apply'),
    ],
    'result_title': 'The sequence at a glance',
    'result': 'Bookshelf → open section → edit text → note or reading list → review change set → apply. The chat with GhostWriter is not needed for this path.',
    'ai_note': 'AI features of the web app are not shown here until they are released. This walkthrough covers writing by hand only.',
    'footer': 'Abstracted example from working with the web app. Not a verbatim session. As of 13 December 2026.',
    'series': 'Writing practice',
    'track': 'Writing with the web app',
    'home': 'GhostWriter home',
    'overview': 'Writing practice overview',
}

STYLE = '''
:root{--ink:#183438;--muted:#526a6d;--orange:#f07f2e;--accent:#b9551d;--line:#cedbd5;--paper:#fbfaf6}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:18px/1.7 system-ui,sans-serif}a{color:var(--accent);text-underline-offset:4px}a:focus-visible{outline:3px solid var(--accent);outline-offset:5px}header,main,footer{max-width:1040px;margin:auto;padding:24px 40px}header{display:flex;align-items:center;justify-content:space-between;gap:20px;border-bottom:3px solid var(--orange)}.brand{display:flex;align-items:center;gap:12px;text-decoration:none;color:var(--ink);font-weight:750}.brand img{width:48px;height:48px}.brand small{display:block;font-size:12px;font-weight:500;color:var(--muted)}h1{font:normal clamp(38px,5vw,60px)/1.15 Georgia,serif;margin:40px 0 18px}.lead{font-size:21px;color:var(--muted);max-width:760px;margin-bottom:28px}.notice{margin:28px 0;padding:16px 20px;background:#fff0df;border-left:4px solid var(--orange);font-size:14px;line-height:1.65}.station{border-top:1px solid var(--line);padding:30px 0}.station h2{font:normal 29px/1.25 Georgia,serif;margin:0 0 8px}.eyebrow{font-size:12px;text-transform:uppercase;letter-spacing:.12em;color:var(--accent);font-weight:750}.station p{margin:0 0 16px}.mock{border:1px solid var(--line);border-radius:10px;background:#fffefa;padding:16px 18px;font-size:15px;color:var(--muted)}.result{margin:34px 0;padding:24px 28px;background:#e8eee7;border-left:4px solid var(--orange);border-radius:0 8px 8px 0}.result h2{font-size:16px;color:var(--accent);margin:0 0 8px}.ai-note{font-size:14px;color:var(--muted);border-top:1px solid var(--line);padding-top:18px;margin-top:28px}.pager{display:flex;justify-content:space-between;gap:20px;margin:34px 0;font-size:16px}.pager a{font-weight:650}footer{font-size:12px;color:var(--muted);border-top:1px solid var(--line);margin-top:40px}footer p{margin:6px 0}@media(max-width:700px){header,main,footer{padding:20px}.brand img{width:40px;height:40px}h1{margin-top:26px}.lead{font-size:19px}}@media print{header,.pager{display:none}.station{break-inside:avoid}}
'''

def page(lang, text, other):
    en = lang == 'en'
    suffix = '.en' if en else ''
    stations = ''.join(
        f'<section class="station"><div class="eyebrow">{escape(label)}</div><h2>{escape(heading)}</h2><p>{escape(body)}</p><div class="mock">{escape(mock)}</div></section>'
        for _, label, heading, body, mock in text['stations'])
    return f'''<!doctype html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{escape(text['title'])} · {escape(text['series'])}</title><link rel="stylesheet" href="stil.css"><link rel="alternate" hreflang="{'de' if en else 'en'}" href="{other}"></head>
<body><header><a class="brand" href="../../website/index{suffix}.html"><img src="logo.svg" alt="" width="48" height="48"><span>GhostWriter<small>{escape(text['series'])}</small></span></a><span><a href="{other}" lang="{'de' if en else 'en'}">{'Deutsch' if en else 'English'}</a></span></header>
<main><div class="eyebrow">{escape(text['track'])}</div><h1>{escape(text['title'])}</h1><p class="lead">{escape(text['lead'])}</p><div class="notice">{escape(text['notice'])}</div>{stations}<aside class="result"><h2>{escape(text['result_title'])}</h2><p>{escape(text['result'])}</p></aside><p class="ai-note">{escape(text['ai_note'])}</p><div class="pager"><a href="../../website/schreibpraxis{suffix}.html">← {escape(text['overview'])}</a><a href="../../website/index{suffix}.html">{escape(text['home'])} →</a></div></main>
<footer><p>{escape(text['footer'])}</p><p>Entwickelt mit Unterstützung von Claude (Anthropic)<br>Entwickelt mit Unterstützung von Codex (OpenAI)</p></footer></body></html>'''

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--publish', action='store_true', help='Beide Sprachen unter website/schreibpraxis-web-app/ bereitstellen; kein Upload')
args = parser.parse_args()
shutil.copyfile(PREVIOUS / 'logo.svg', ROOT / 'logo.svg')
(ROOT / 'stil.css').write_text(STYLE, encoding='utf-8')
(ROOT / 'index.html').write_text(page('de', DE, 'index.en.html'), encoding='utf-8')
(ROOT / 'index.en.html').write_text(page('en', EN, 'index.html'), encoding='utf-8')
if args.publish:
    dest = ROOT.parents[1] / 'website' / 'schreibpraxis-web-app'
    dest.mkdir(parents=True, exist_ok=True)
    for name in ('index.html', 'index.en.html'):
        text = (ROOT / name).read_text(encoding='utf-8').replace('../../website/', '../')
        (dest / name).write_text(text, encoding='utf-8')
    shutil.copyfile(ROOT / 'stil.css', dest / 'stil.css')
    shutil.copyfile(ROOT / 'logo.svg', dest / 'logo.svg')
print('Beispielstrecke „Mit der Web-App schreiben“ Deutsch/Englisch erzeugt; kein Upload.')
