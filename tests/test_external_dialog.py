"""Vorlagen und Doku für den externen KI-Dialog (#794, Q523).

Der manuelle Ablauf kommt aus PR #243 und ist hier an den Stand von main angepasst: Verbindung statt Anbieter,
globale KI-Regeln, Verweise auf Qualitätssicherung und bestehende Freigaben. Die Prüfung hält Vorlagen und
Doku zusammen und verhindert, dass ein alter Begriff oder ein toter Verweis zurückkommt.
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEMPLATES = ROOT / 'templates' / 'external-dialog'
DOC_DE = ROOT / 'docs' / 'EXTERNER-KI-DIALOG.md'
DOC_EN = ROOT / 'docs' / 'EXTERNAL-AI-DIALOG.en.md'
VORLAGEN = ['auftrag.de.txt', 'rueckgabe.de.txt', 'auswertung.de.md',
            'task.en.txt', 'return.en.txt', 'review.en.md']


class ExternerDialogTest(unittest.TestCase):
    def test_vorlagen_vorhanden_und_vollstaendig(self):
        for name in VORLAGEN:
            p = TEMPLATES / name
            self.assertTrue(p.is_file(), f'{name} fehlt')
            text = p.read_text(encoding='utf-8')
            self.assertGreater(len(text.strip()), 400, f'{name} ist zu kurz')
            self.assertNotRegex(text, r'Anbieter|\bprovider\b', f'{name}: alter Begriff')
        auftrag = (TEMPLATES / 'auftrag.de.txt').read_text(encoding='utf-8')
        for abschnitt in ('ZIEL', 'KONTEXT', 'AUSGANGSMATERIAL', 'OFFEN', 'ARBEITSWEISE', 'GRENZEN'):
            self.assertIn(abschnitt, auftrag)
        self.assertIn('GLOBALE REGELN', auftrag)
        task = (TEMPLATES / 'task.en.txt').read_text(encoding='utf-8')
        for abschnitt in ('GOAL', 'CONTEXT AND SOURCE MATERIAL', 'OPEN QUESTIONS', 'WORKING MODE', 'BOUNDARIES'):
            self.assertIn(abschnitt, task)
        self.assertIn('GLOBAL RULES', task)
        for name in ('auswertung.de.md', 'review.en.md'):
            text = (TEMPLATES / name).read_text(encoding='utf-8')
            for nummer in ('1.', '2.', '3.', '4.', '5.'):
                self.assertIn(nummer, text, f'{name}: Empfehlung {nummer} fehlt')
            self.assertIn('Freigabe' if name.startswith('auswertung') else 'approval', text)

    def test_doku_nennt_weg_grenzen_und_begriffe(self):
        de = DOC_DE.read_text(encoding='utf-8')
        en = DOC_EN.read_text(encoding='utf-8')
        self.assertNotRegex(de, r'Anbieter', 'Deutsch: „Verbindung“ statt „Anbieter“')
        self.assertNotRegex(en, r'\bprovider\b', 'Englisch: „connection“ statt „provider“')
        for wort in ('Verbindung', 'Connector', 'Freigabe', 'automatische Speicherung', 'Qualitätssicherung'):
            self.assertIn(wort, de)
        for wort in ('connection', 'connector', 'approval', 'automatic saving', 'quality assurance'):
            self.assertIn(wort, en)
        self.assertIn('[English](EXTERNAL-AI-DIALOG.en.md)', de)
        self.assertIn('[Deutsch](EXTERNER-KI-DIALOG.md)', en)
        for name in VORLAGEN:
            self.assertIn(f'../templates/external-dialog/{name}', de + en, f'{name}: Verweis fehlt')
        for text, name in ((de, DOC_DE.name), (en, DOC_EN.name)):
            self.assertTrue((ROOT / 'assets' / 'logo.svg').is_file())
            self.assertIn('../assets/logo.svg', text, f'{name}: Fußzeile fehlt')
            self.assertNotRegex(text, r'github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}',
                                f'{name}: möglicher Schlüssel')

    def test_verweise_zeigen_auf_vorhandene_dateien(self):
        for doc in (DOC_DE, DOC_EN):
            text = doc.read_text(encoding='utf-8')
            for ziel in re.findall(r'\]\((\.\./[^)#]+|[A-ZÄÖÜ][^)#]*\.md)(?:#[^)]*)?\)', text):
                self.assertTrue((doc.parent / ziel).resolve().is_file(), f'{doc.name}: {ziel} fehlt')


if __name__ == '__main__':
    unittest.main()
