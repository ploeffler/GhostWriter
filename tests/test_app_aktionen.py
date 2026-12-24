"""Knopf-Inventar der Claude-Web-App (#662, #597): kein Knopf ohne Behandlung oder Eintrag."""
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import check_docs  # noqa: E402

APP = ROOT / 'apps' / 'claude'
WEB = ROOT / 'apps' / 'web'


class AppAktionen(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.table = set(check_docs.action_table(check_docs.read('templates/ui/BEFUELLUNG.md')))
        html = (APP / 'index.html').read_text(encoding='utf-8')
        cls.handled = set(re.findall(r'case "([a-z_]+(?:\.[a-z_]+)+)"', html))
        # Aktionen, die die eigene Web-App über GW_PORTS.actions behandelt (#951): "<aktion>": () => … bzw. data => …
        web = ''.join(p.read_text(encoding='utf-8') for p in sorted(WEB.glob('*-web.js')))
        cls.web_handled = {a for a in cls.table if re.search(r'"' + re.escape(a) + r'"\s*:\s*(?:async\s*)?(?:\(|[A-Za-z_]+\s*=>)', web)}
        cls.inventory = json.loads((APP / 'aktionen.json').read_text(encoding='utf-8'))['actions']

    def test_jede_aktion_hat_behandlung_oder_eintrag(self):
        missing = sorted(self.table - self.handled - set(self.inventory))
        self.assertEqual(missing, [], 'Aktionen ohne Behandlung in apps/claude/index.html und ohne Eintrag in aktionen.json')

    def test_eintrag_nur_fuer_unbehandelte_bekannte_aktionen(self):
        self.assertEqual(sorted(set(self.inventory) & self.handled), [], 'Aktion ist behandelt, Eintrag streichen')
        self.assertEqual(sorted(set(self.inventory) - self.table), [], 'Eintrag für unbekannte Aktion')

    def test_web_zustand_stimmt_mit_der_web_app_ueberein(self):
        """Zustand `web` genau dann, wenn apps/web die Aktion über GW_PORTS.actions behandelt (#951)."""
        web_state = {k for k, v in self.inventory.items() if v['state'] == 'web'}
        self.assertEqual(sorted(web_state - self.web_handled), [], 'Zustand web, aber in apps/web nicht behandelt')
        self.assertEqual(sorted((self.web_handled & set(self.inventory)) - web_state), [], 'in apps/web behandelt: Zustand auf web setzen')

    def test_eingebettete_liste_entspricht_aktionen_json(self):
        html = (APP / 'index.html').read_text(encoding='utf-8')
        m = re.search(r'/\*GW-NA\*/(.*?)/\*GW-NA-END\*/', html, re.S)
        self.assertTrue(m, 'Marke /*GW-NA*/ in index.html fehlt')
        embedded = json.loads(m.group(1))
        expected = {k: v['reason']['de'] for k, v in self.inventory.items()}
        self.assertEqual(embedded, expected, 'index.html neu aus aktionen.json erzeugen (Liste zwischen /*GW-NA*/ und /*GW-NA-END*/)')

    def test_eingebettete_chat_liste_entspricht_aktionen_json(self):
        """Zustand `chat` blendet die Web-App aus (#951): Liste aus aktionen.json, Schalter „Chat-Funktionen anzeigen“."""
        src = (ROOT / 'apps' / 'shared' / 's06-darstellung.js').read_text(encoding='utf-8')
        m = re.search(r'/\*GW-NA-CHAT\*/(.*?)/\*GW-NA-CHAT-END\*/', src, re.S)
        self.assertTrue(m, 'Marke /*GW-NA-CHAT*/ in apps/shared/s06-darstellung.js fehlt')
        embedded = json.loads(m.group(1))
        expected = sorted(k for k, v in self.inventory.items() if v['state'] == 'chat')
        self.assertEqual(sorted(embedded), expected, 's06-darstellung.js neu aus aktionen.json erzeugen (Liste zwischen /*GW-NA-CHAT*/ und /*GW-NA-CHAT-END*/)')
        self.assertEqual(len(set(embedded)), len(embedded), 'Aktion doppelt in der Chat-Liste')

    def test_chat_aktionen_haben_einen_grund(self):
        """Was der Schalter zeigt, braucht den Grund aus dem Inventar (Tooltip „Das geht im Chat.“)."""
        src = (ROOT / 'apps' / 'shared' / 's06-darstellung.js').read_text(encoding='utf-8')
        chat = json.loads(re.search(r'/\*GW-NA-CHAT\*/(.*?)/\*GW-NA-CHAT-END\*/', src, re.S).group(1))
        na = json.loads(re.search(r'/\*GW-NA\*/(.*?)/\*GW-NA-END\*/', src, re.S).group(1))
        self.assertEqual(sorted(set(chat) - set(na)), [], 'Aktion ohne Grund im Knopf-Inventar')

    def test_eintraege_vollstaendig(self):
        for name, e in self.inventory.items():
            self.assertIn(e['state'], ('chat', 'spaeter', 'web', 'gestrichen'), name)
            if e['state'] == 'spaeter':
                self.assertRegex(str(e['version']), r'^\d+\.\d+\.\d+$', name + ': geplante Version fehlt')
            if e['state'] == 'gestrichen':
                self.assertIsNone(e['version'], name + ': gestrichen braucht keine geplante Version')
            self.assertTrue(e['reason']['de'] and e['reason']['en'], name)


if __name__ == '__main__':
    unittest.main()
