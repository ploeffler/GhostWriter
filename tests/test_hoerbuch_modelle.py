"""#1007/A25: Modell und Decoder der Hörbuch-Engine auf festem Commit, geprüft gegen die Prüfsummenlisten."""
import hashlib
import json
import pathlib
import shutil
import sys
import tempfile
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))

import hoerbuch_modelle as modelle  # noqa: E402


def _gleich_lang_kaputt(path):
    """Inhalt verändern, Länge lassen: so prüft der Test die Prüfsumme, nicht die Größe."""
    path.write_bytes(b'\x00' * len(path.read_bytes()))


def write(path, data=b'x'):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}


def turbo_paket(root, tamper=None):
    files = {
        'cb0.bin': write(root / 'cpu' / 'cb0.bin', b'cb0'),
        'adapter/trunk.bin': write(root / 'cpu' / 'adapter' / 'trunk.bin', b'trunk'),
    }
    (root / 'cpu' / 'export.json').write_text(json.dumps({'files': files}), encoding='utf-8')
    if tamper:
        _gleich_lang_kaputt(root / 'cpu' / tamper)
    return root


def flash_paket(root, tamper=None):
    vv = write(root / 'web' / 'vv.bin', b'vv')
    bwe = write(root / 'web' / 'bwe.bin', b'bwe')
    rows = [{'name': 'vv.bin', 'size': vv['bytes'], 'sha256': vv['sha256']},
            {'name': 'bwe.bin', 'size': bwe['bytes'], 'sha256': bwe['sha256']}]
    (root / 'web' / 'models.json').write_text(json.dumps({'files': rows}), encoding='utf-8')
    (root / 'config.json').write_text('{"sample_rate": 24000}', encoding='utf-8')
    if tamper:
        _gleich_lang_kaputt(root / tamper)
    return root


class FestlegungTest(unittest.TestCase):
    def test_commits_statt_tags(self):
        for package in (modelle.TURBO, modelle.FLASH):
            self.assertRegex(package['revision'], r'^[0-9a-f]{40}$')
            self.assertNotRegex(package['revision'], r'^v')
            self.assertEqual(package['repo'], f'TontaubeAI/{package["repo"].split("/")[1]}')

    def test_modelldateien_und_keine_gpu_pakete(self):
        patterns = ' '.join(modelle.TURBO['patterns'])
        self.assertIn('cpu/**', patterns)
        self.assertNotIn('gpu/', patterns)
        self.assertIn('config.json', modelle.FLASH['patterns'])
        self.assertIn('web/vv.bin', modelle.FLASH['patterns'])
        self.assertNotIn('gpu/', ' '.join(modelle.FLASH['patterns']))

    def test_kein_schluessel_und_kein_token(self):
        text = (ROOT / 'scripts' / 'hoerbuch_modelle.py').read_text(encoding='utf-8')
        self.assertNotIn('HF_TOKEN', text)
        self.assertNotIn('token=', text)


class PruefungTest(unittest.TestCase):
    def setUp(self):
        self.root = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root, True)

    def test_turbo_in_ordnung(self):
        self.assertEqual(modelle.pruefe_turbo(turbo_paket(self.root / 'turbo')), [])

    def test_turbo_erkennt_geaenderte_datei(self):
        problems = modelle.pruefe_turbo(turbo_paket(self.root / 'turbo', tamper='adapter/trunk.bin'))
        self.assertTrue(problems)
        self.assertIn('adapter/trunk.bin', problems[0])
        self.assertIn('Prüfsumme', problems[0])

    def test_turbo_erkennt_fehlende_kerndatei(self):
        paket = turbo_paket(self.root / 'turbo')
        (paket / 'cpu' / 'cb0.bin').unlink()
        problems = modelle.pruefe_turbo(paket)
        self.assertTrue(any('cb0.bin' in problem for problem in problems))

    def test_turbo_ohne_liste(self):
        (self.root / 'leer').mkdir()
        problems = modelle.pruefe_turbo(self.root / 'leer')
        self.assertTrue(problems)
        self.assertIn('export.json', problems[0])

    def test_flash_in_ordnung(self):
        self.assertEqual(modelle.pruefe_flash(flash_paket(self.root / 'flash')), [])

    def test_flash_erkennt_geaenderte_datei(self):
        problems = modelle.pruefe_flash(flash_paket(self.root / 'flash', tamper='web/bwe.bin'))
        self.assertTrue(any('web/bwe.bin' in problem for problem in problems))

    def test_flash_erkennt_fehlenden_decoder(self):
        paket = flash_paket(self.root / 'flash')
        (paket / 'web' / 'vv.bin').unlink()
        problems = modelle.pruefe_flash(paket)
        self.assertTrue(any('web/vv.bin' in problem for problem in problems))

    def test_flash_erkennt_fehlende_config(self):
        paket = flash_paket(self.root / 'flash')
        (paket / 'config.json').unlink()
        problems = modelle.pruefe_flash(paket)
        self.assertTrue(any('config.json' in problem for problem in problems))

    def test_groesse_wird_vor_der_pruefsumme_geprueft(self):
        paket = turbo_paket(self.root / 'turbo')
        (paket / 'cpu' / 'cb0.bin').write_bytes(b'laenger als vorher')
        problems = modelle.pruefe_turbo(paket)
        self.assertTrue(any('Bytes statt' in problem for problem in problems))

    def test_befehlszeile_meldet_erfolg_und_fehler(self):
        turbo = turbo_paket(self.root / 'turbo')
        flash = flash_paket(self.root / 'flash')
        self.assertEqual(modelle.main(['pruefen', '--turbo', str(turbo), '--flash', str(flash)]), 0)
        _gleich_lang_kaputt(flash / 'web' / 'vv.bin')
        self.assertEqual(modelle.main(['pruefen', '--turbo', str(turbo), '--flash', str(flash)]), 1)


class LadenTest(unittest.TestCase):
    def setUp(self):
        self.root = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root, True)
        self.calls = []

    def fake_hub(self, tamper=False):
        """nachgebildetes huggingface_hub: legt die Pakete an, ohne Netz."""
        calls, root = self.calls, self.root

        def snapshot_download(repo_id, revision, allow_patterns, local_dir):
            calls.append({'repo_id': repo_id, 'revision': revision,
                          'allow_patterns': allow_patterns, 'local_dir': local_dir})
            target = pathlib.Path(local_dir)
            if 'Turbo' in repo_id:
                turbo_paket(target, tamper='cb0.bin' if tamper else None)
            else:
                flash_paket(target, tamper='web/vv.bin' if tamper else None)
            return str(target)

        module = mock.Mock(snapshot_download=snapshot_download)
        return mock.patch.dict(sys.modules, {'huggingface_hub': module})

    def test_holt_beide_pakete_ueber_den_commit(self):
        with self.fake_hub():
            ordner = modelle.laden(self.root / 'modelle')
        self.assertEqual([call['revision'] for call in self.calls],
                         [modelle.TURBO['revision'], modelle.FLASH['revision']])
        self.assertEqual([call['repo_id'] for call in self.calls],
                         [modelle.TURBO['repo'], modelle.FLASH['repo']])
        self.assertEqual(ordner['turbo'], self.root / 'modelle' / 'turbo')
        self.assertTrue((ordner['flash'] / 'web' / 'vv.bin').is_file())
        self.assertIn('web/vv.bin', self.calls[1]['allow_patterns'])

    def test_prueft_nach_dem_holen(self):
        with self.fake_hub(tamper=True):
            with self.assertRaises(ValueError) as error:
                modelle.laden(self.root / 'modelle')
        self.assertIn('Prüfung fehlgeschlagen', str(error.exception))

    def test_ohne_huggingface_hub_klare_meldung(self):
        with mock.patch.dict(sys.modules, {'huggingface_hub': None}):
            with self.assertRaises(RuntimeError) as error:
                modelle.laden(self.root / 'modelle')
        self.assertIn('huggingface_hub', str(error.exception))

    def test_befehlszeile_bei_fehlendem_hub(self):
        with mock.patch.dict(sys.modules, {'huggingface_hub': None}):
            self.assertEqual(modelle.main(['laden', '--ziel', str(self.root / 'modelle')]), 2)


if __name__ == '__main__':
    unittest.main()
