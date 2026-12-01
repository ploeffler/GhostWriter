"""#836 (Q47): Gratiskonto-Schalter im Formular KI-Dienste: `SERVICE_TIER` aus `ai_providers.services.<id>.tier`."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import render_view  # noqa: E402


class ServiceTierTest(unittest.TestCase):
    S = {'id': 'mistral', 'name': 'Mistral', 'url': 'https://mistral.ai'}

    def tier(self, cfg):
        return render_view.service_settings(self.S, 'llm', cfg, set())['SERVICE_TIER']

    def test_free_is_passed_on(self):
        self.assertEqual(self.tier({'tier': 'free'}), 'free')

    def test_paid_or_missing_is_empty(self):
        self.assertEqual(self.tier({'tier': 'paid'}), '')
        self.assertEqual(self.tier({}), '')


if __name__ == '__main__':
    unittest.main()
