#!/usr/bin/env python3
"""Ausblick aus docs/ als HTML und lokale Wiki-Vorschau erzeugen; kein Upload."""
from pathlib import Path
import html
import re
import markdown
import yaml

ROOT = Path(__file__).resolve().parents[1]
STYLE = ROOT / 'templates/version-preview.css'
# Alte Adressen des früheren „Ausblick bis 1.0“ bleiben erreichbar und leiten auf die Roadmap weiter (#877).
REDIRECTS = (('ausblick-1-0.html', 'roadmap.html', 'de', 'Diese Seite heißt jetzt Roadmap.', 'Zur Roadmap'),
             ('ausblick-1-0.en.html', 'roadmap.en.html', 'en', 'This page is now called Roadmap.', 'Go to the roadmap'))
BASE = 'https://ploeffler.github.io/GhostWriter/'


def version():
    return yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))['version']


def redirect_page(target, lang, text, label):
    return (f'<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>Roadmap · GhostWriter</title><link rel="canonical" href="{BASE}{target}">'
            f'<meta http-equiv="refresh" content="0; url={target}"></head><body><p>{text} <a href="{target}">{label}</a></p></body></html>')


def main():
    current = version()
    wiki = ROOT / 'wiki'
    wiki.mkdir(parents=True, exist_ok=True)
    for lang, source, target, other in (
        ('de', 'ROADMAP.md', 'roadmap.html', 'roadmap.en.html'),
        ('en', 'ROADMAP.en.md', 'roadmap.en.html', 'roadmap.html'),
    ):
        text = (ROOT / 'docs' / source).read_text(encoding='utf-8')
        # Wiki-Ausgabe wird stets aus derselben Markdown-Quelle erzeugt.
        wiki_text = text.replace('srcset="../assets/', 'srcset="https://raw.githubusercontent.com/ploeffler/GhostWriter/main/assets/').replace('src="../assets/', 'src="https://raw.githubusercontent.com/ploeffler/GhostWriter/main/assets/')
        (wiki / source).write_text(wiki_text, encoding='utf-8')
        body = re.sub(r'\n---\n.*', '', text, flags=re.S)
        title, body = body.split('\n', 1)
        title = title.removeprefix('# ')
        lead, body = body.strip().split('\n\n', 1)
        lead = markdown.markdown(lead)
        content = markdown.markdown(body, extensions=['tables'])
        claude = 'Entwickelt mit Unterstützung von' if lang == 'de' else 'Developed with support from'
        page = f'''<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(title)} · GhostWriter</title><style>{STYLE.read_text()}</style></head><body><div class="wrap"><header class="brand">GhostWriter<span class="badge">Roadmap</span></header><nav class="languages"><a href="{other}">{'English' if lang == 'de' else 'Deutsch'}</a> · <a href="{'index.html' if lang == 'de' else 'index.en.html'}">{'Start' if lang == 'de' else 'Home'}</a></nav><main><section class="hero"><div class="eyebrow">{('Veröffentlicht: Version ' if lang == 'de' else 'Released: version ') + current}</div><h1>{html.escape(title)}</h1>{lead}</section><div class="content"><section class="step">{content}</section></div></main><footer>{claude} Claude (Anthropic)<br>{claude} Codex (OpenAI)</footer></div></body></html>'''
        (ROOT / 'website' / target).write_text(page, encoding='utf-8')
    for old, new, lang, text, label in REDIRECTS:
        (ROOT / 'website' / old).write_text(redirect_page(new, lang, text, label), encoding='utf-8')
    print('HTML und Wiki-Vorschau aus docs/ erzeugt.')


if __name__ == '__main__':
    main()
