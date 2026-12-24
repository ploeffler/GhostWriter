"""Gesamtabnahme Knopf-Inventar 2.0.0 (#1873, Q564): jede Aktion ist bedient oder begründet gestrichen.

Geprüft wird das Inventar `apps/claude/aktionen.json` gegen die Aktionstabelle der Vorlagen
(`templates/ui/BEFUELLUNG.md`) und gegen die tatsächlich behandelten Aktionen in `apps/web`:

- `web`: `apps/web` behandelt die Aktion über `GW_PORTS.actions` (die Funktion ist da).
- `gestrichen`: bewusst nicht in der Web-App; Begründung de/en, keine geplante Version, keine Behandlung.
- `chat` und `spaeter`: nur mit Begründung; `spaeter` nur mit einer Version nach 2.0.0, damit aus 2.0.0
  nichts liegen bleibt.

Der Test gibt die Reste aus: Aktionen, die weiter nur im Chat gehen oder für eine spätere Version
vorgesehen sind. Ein Rest ist kein Fehler, solange er begründet ist; unbegründete Reste sind einer.
"""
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
ZIEL = (2, 0, 0)
ZUSTAENDE = ('web', 'gestrichen', 'chat', 'spaeter')


def version_tuple(text):
    try:
        return tuple(int(x) for x in str(text).split('.'))
    except ValueError:
        return ()


class AktionenAbnahme(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.table = set(check_docs.action_table(check_docs.read('templates/ui/BEFUELLUNG.md')))
        html = (APP / 'index.html').read_text(encoding='utf-8')
        cls.claude_handled = set(re.findall(r'case "([a-z_]+(?:\.[a-z_]+)+)"', html))
        web = ''.join(p.read_text(encoding='utf-8') for p in sorted(WEB.glob('*-web.js')))
        cls.web_handled = {a for a in cls.table if re.search(r'"' + re.escape(a) + r'"\s*:\s*(?:async\s*)?(?:\(|[A-Za-z_]+\s*=>)', web)}
        cls.inventory = json.loads((APP / 'aktionen.json').read_text(encoding='utf-8'))['actions']

    def test_jede_aktion_ist_erfasst(self):
        """Jede Aktion der Vorlagen ist behandelt oder im Inventar; nichts fällt durch."""
        missing = sorted(self.table - self.claude_handled - set(self.inventory))
        self.assertEqual(missing, [], 'Aktionen ohne Behandlung und ohne Eintrag im Inventar')

    def test_zustaende_sind_bekannt_und_begruendet(self):
        for name, e in self.inventory.items():
            self.assertIn(e.get('state'), ZUSTAENDE, name + ': unbekannter Zustand')
            self.assertTrue(str((e.get('reason') or {}).get('de', '')).strip(), name + ': Begründung de fehlt')
            self.assertTrue(str((e.get('reason') or {}).get('en', '')).strip(), name + ': Begründung en fehlt')

    def test_web_hat_eine_funktion_in_der_web_app(self):
        """Zustand `web` nur, wenn apps/web die Aktion wirklich behandelt."""
        for name, e in self.inventory.items():
            if e.get('state') == 'web':
                self.assertIn(name, self.web_handled, name + ': Zustand web, aber in apps/web nicht behandelt')
                self.assertNotIn(name, self.claude_handled, name + ': in apps/claude behandelt, kein Inventareintrag nötig')

    def test_gestrichen_ist_begruendet_und_nicht_gebaut(self):
        for name, e in self.inventory.items():
            if e.get('state') == 'gestrichen':
                self.assertNotIn(name, self.web_handled, name + ': gestrichen, aber in apps/web behandelt')
                self.assertNotIn(name, self.claude_handled, name + ': gestrichen, aber in apps/claude behandelt')
                self.assertIsNone(e.get('version'), name + ': gestrichen braucht keine geplante Version')

    def test_nichts_aus_2_0_0_bleibt_liegen(self):
        """Was für 2.0.0 vorgesehen war, ist gebaut oder gestrichen; offen bleibt nur Späteres."""
        offen = []
        for name, e in self.inventory.items():
            if e.get('state') != 'spaeter':
                continue
            v = version_tuple(e.get('version'))
            if v and v <= ZIEL:
                offen.append(f'{name} ({e.get("version")})')
        self.assertEqual(sorted(offen), [], 'für 2.0.0 vorgesehen, aber weiter nur „später“')

    def test_restbericht(self):
        """Bericht der Reste: was weiter im Chat geht oder später kommt, mit Begründung."""
        rest = []
        for name, e in sorted(self.inventory.items()):
            if e.get('state') in ('chat', 'spaeter'):
                ziel = e.get('version') if e.get('state') == 'spaeter' else 'Chat'
                rest.append(f'{name}: {e["state"]} ({ziel}) – {e["reason"]["de"]}')
        print(f'Knopf-Inventar: {len(self.inventory)} Einträge, {len(self.web_handled)} in der Web-App bedient, '
              f'{len(rest)} Reste')
        for line in rest:
            print('  ' + line)
        self.assertEqual(len(self.inventory), len(set(self.inventory)), 'doppelte Einträge')


if __name__ == '__main__':
    unittest.main()
