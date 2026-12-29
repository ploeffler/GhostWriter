"""#1007/Q125: Der Hörbuch-Workflow startet nur von Hand, hält Laufzeit und Modell fest, legt Audio als
Veröffentlichungsanhang ab und committet nur Lesetext und Metadaten."""
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORKFLOW = ROOT / '.github' / 'workflows' / 'hoerbuch.yml'
ENGINE_SHA = '32e683d6b06ed81b0fcbb225eb2f19659da8476b'
AUSWAHL = 'Kapitel und Abschnitte bestimmen'
WAEHRER = 'Buch, Branch und Plugin prüfen'
SYNTHESE = 'Lesetext prüfen und Abschnitte vertonen'


def workflow():
    return yaml.safe_load(WORKFLOW.read_text(encoding='utf-8'))


def trigger():
    data = workflow()
    return data.get('on', data.get(True))


def job():
    return workflow()['jobs']['hoerbuch']


def step(name):
    return next(s for s in job()['steps'] if s.get('name') == name)


class StartTest(unittest.TestCase):
    def test_nur_handstart(self):
        self.assertEqual(set(trigger()), {'workflow_dispatch'})

    def test_eingaben_sind_kapitel_und_abschnitte(self):
        inputs = trigger()['workflow_dispatch']['inputs']
        self.assertEqual(set(inputs), {'chapter', 'sections'})
        self.assertTrue(inputs['chapter']['required'])
        self.assertFalse(inputs['sections'].get('required', False))
        self.assertEqual(inputs['sections'].get('default'), '')

    def test_kein_lauf_bei_push_oder_zeitplan(self):
        text = WORKFLOW.read_text(encoding='utf-8')
        self.assertNotIn('schedule:', text)
        self.assertNotIn('  push:', text)


class GrenzenTest(unittest.TestCase):
    def test_laufzeitgrenze_fest_und_unter_sechs_stunden(self):
        self.assertEqual(job()['timeout-minutes'], 350)
        deadline = int(workflow()['env']['DEADLINE_SECONDS'])
        self.assertEqual(deadline, 18000)
        self.assertLess(deadline, job()['timeout-minutes'] * 60)

    def test_modell_und_stimme_fest(self):
        env = workflow()['env']
        self.assertEqual(env['MODEL_NAME'], 'TontaubeV1.1-Turbo')
        self.assertEqual(env['VOICE'], 'Juri')
        self.assertEqual(env['ENGINE_MODEL'], 'turbo')
        self.assertEqual(env['ENGINE_REPO'], 'craitech/tontaube')

    def test_engine_auf_geprueftem_stand(self):
        env = workflow()['env']
        self.assertEqual(env['ENGINE_REF'], ENGINE_SHA)
        self.assertRegex(env['ENGINE_REF'], r'^[0-9a-f]{40}$')
        engine = step('Engine holen (fester Stand)')
        self.assertEqual(engine['with']['repository'], '${{ env.ENGINE_REPO }}')
        self.assertEqual(engine['with']['ref'], '${{ env.ENGINE_REF }}')
        self.assertIs(engine['with']['persist-credentials'], False)

    def test_laeuft_auf_cpu_ohne_anbieterschluessel(self):
        self.assertEqual(job()['runs-on'], 'ubuntu-24.04')
        text = WORKFLOW.read_text(encoding='utf-8')
        self.assertNotIn('secrets.', text)
        self.assertNotIn('FAL_KEY', text)
        serve = step('Server starten')
        self.assertEqual(serve['env']['LITE_DEVICE'], 'cpu')
        self.assertIn('--device cpu', serve['run'])

    def test_modell_und_decoder_auf_festem_commit(self):
        """A25: Commit statt Tag, lokale Pakete, Prüfung gegen die Prüfsummenlisten des Anbieters."""
        sys.path.insert(0, str(ROOT / 'scripts'))
        import hoerbuch_modelle

        for revision in (hoerbuch_modelle.TURBO['revision'], hoerbuch_modelle.FLASH['revision']):
            self.assertRegex(revision, r'^[0-9a-f]{40}$')
        holen = step('Modell und Decoder auf festem Stand holen und prüfen')['run']
        self.assertIn('scripts/hoerbuch_modelle.py laden', holen)
        serve = step('Server starten')['env']
        self.assertEqual(serve['STREAM_MODEL_PATH'], '${{ runner.temp }}/modelle/turbo')
        self.assertEqual(serve['FLASH_MODEL_PATH'], '${{ runner.temp }}/modelle/flash')
        text = WORKFLOW.read_text(encoding='utf-8')
        self.assertIn('huggingface_hub', text)
        self.assertNotIn('HF_TOKEN', text)

    def test_feste_angaben_gehen_an_das_plugin(self):
        run = step(SYNTHESE)['run']
        for flag in ('--model "$MODEL_NAME"', '--voice "$VOICE"', '--engine-ref "$ENGINE_REF"',
                     '--deadline-seconds "$DEADLINE_SECONDS"', '--tag "$TAG"'):
            self.assertIn(flag, run)


class AblageTest(unittest.TestCase):
    def test_rechte_fuer_commit_und_veroeffentlichung(self):
        permissions = workflow()['permissions']
        self.assertEqual(permissions['contents'], 'write')
        self.assertEqual(permissions['pull-requests'], 'write')

    def test_audio_nur_als_anhang_der_veroeffentlichung(self):
        run = step('Veröffentlichung anlegen und Audiodateien anhängen')['run']
        self.assertIn('-name \'abschnitt-*.wav\'', run)
        self.assertIn('gh release create "$TAG"', run)
        self.assertIn('gh release upload "$TAG"', run)
        self.assertIn('--clobber', run)
        self.assertNotIn('git add', run)

    def test_kapiteldateien_nur_bei_vollstaendigem_kapitel(self):
        run = step('Veröffentlichung anlegen und Audiodateien anhängen')['run']
        self.assertIn('[ "$VOLLSTAENDIG" = "true" ]', run)
        self.assertIn('kapitel.wav', run)
        self.assertIn('kapitel.mp3', run)

    def test_commit_nur_lesetext_und_metadaten(self):
        run = step('Lesetext und Metadaten committen')['run']
        self.assertIn('target="exports/hoerbuch/$FOLDER"', run)
        for name in ('hoerbuch.yml', 'lesetext.txt', 'messwerte.json', 'abschnitte.json'):
            self.assertIn(name, run)
        self.assertIn('git add -- "$target"', run)
        self.assertNotIn('chapters/', run)
        self.assertNotIn('.wav', run)

    def test_wiederaufnahme_holt_vorhandene_abschnitte(self):
        run = step('Vorhandene Abschnitte aus der Veröffentlichung holen')['run']
        self.assertIn('gh release download "$TAG"', run)
        self.assertIn("--pattern 'abschnitt-*.wav'", run)


class SchnittstelleTest(unittest.TestCase):
    def test_plugin_pfad_und_aufruf(self):
        self.assertEqual(workflow()['env']['PLUGIN_ENTRY'],
                         '.ghostwriter/plugins/hoerbuch/scripts/hoerbuch.py')
        run = step(SYNTHESE)['run']
        self.assertIn('python "$PLUGIN_ENTRY" "${args[@]}"', run)
        self.assertIn('args=(run --chapter "$CHAPTER"', run)
        self.assertIn('--section "$file"', run)
        self.assertIn('--output "$RESULT"', run)

    def test_fehlendes_plugin_wird_klar_gemeldet(self):
        run = step(WAEHRER)['run']
        self.assertIn('plugins.py list --json', run)
        self.assertIn('Das Plugin hoerbuch ist nicht eingeschaltet', run)
        self.assertIn('-f "$PLUGIN_ENTRY"', run)

    def test_keine_buchinhalte_im_workflow(self):
        text = WORKFLOW.read_text(encoding='utf-8')
        self.assertNotIn('tests/fixtures', text)


class ManifestTest(unittest.TestCase):
    def setUp(self):
        self.manifest = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))

    def test_workflow_wird_in_buecher_ausgeliefert(self):
        self.assertIn('.github/workflows/', self.manifest['managed'])
        self.assertNotIn('.github/workflows/hoerbuch.yml', self.manifest.get('upstream_only') or [])

    def test_ergebnisordner_gehoert_dem_buch(self):
        self.assertIn('exports/', self.manifest.get('book') or [])


class AuswahlTest(unittest.TestCase):
    """Führt den Schritt aus dem Workflow selbst aus: Kapitel und Abschnitte werden aus den Eingaben erkannt."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.book = pathlib.Path(tmp.name)
        shutil.copytree(ROOT / 'tests' / 'fixtures' / 'adhs' / 'chapters', self.book / 'chapters')
        self.script = step(AUSWAHL)['run']

    def run_step(self, chapter, sections=''):
        output = self.book / 'ausgabe.txt'
        env = {**os.environ, 'GITHUB_OUTPUT': str(output), 'CHAPTER_INPUT': chapter, 'SECTIONS_INPUT': sections}
        result = subprocess.run(['bash', '-e', '-o', 'pipefail', '-c', self.script],
                                cwd=self.book, env=env, capture_output=True, text=True)
        values = {}
        if output.is_file():
            values = dict(line.split('=', 1) for line in output.read_text(encoding='utf-8').splitlines() if '=' in line)
        return result, values

    def test_kapitelnummer_erkennt_alle_abschnitte(self):
        result, values = self.run_step('1')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(values['folder'], '01-endlich-eine-erklaerung')
        self.assertEqual(values['chapter'], 'chapters/01-endlich-eine-erklaerung')
        self.assertEqual(values['count'], '9')
        self.assertEqual(values['vollstaendig'], 'true')
        self.assertEqual(values['tag'], 'hoerbuch-01-endlich-eine-erklaerung')
        self.assertTrue(values['title'].startswith('Kapitel 1'))
        self.assertEqual(len(values['sections'].split(',')), 9)

    def test_ordnername_ist_ebenfalls_eine_eingabe(self):
        result, values = self.run_step('01-endlich-eine-erklaerung')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(values['folder'], '01-endlich-eine-erklaerung')

    def test_nummern_waehlen_einzelne_abschnitte(self):
        result, values = self.run_step('1', '1.2, 1.4')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(values['count'], '2')
        self.assertEqual(values['vollstaendig'], 'false')
        self.assertEqual([pathlib.Path(p).name[:2] for p in values['sections'].split(',')], ['02', '04'])

    def test_stabile_id_waehlt_einen_abschnitt(self):
        result, values = self.run_step('1', 'sec-01-03-was-hinter-den-etiketten-steckt')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(values['count'], '1')

    def test_unbekanntes_kapitel_bricht_mit_liste_ab(self):
        result, values = self.run_step('99')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(values, {})
        self.assertIn("Kapitel '99'", result.stdout + result.stderr)
        self.assertIn('01-endlich-eine-erklaerung', result.stdout + result.stderr)

    def test_unbekannter_abschnitt_bricht_ab(self):
        result, _ = self.run_step('1', '9.9')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Abschnitt '9.9'", result.stdout + result.stderr)

    def test_fehlendes_kapitel_bricht_ab(self):
        result, _ = self.run_step('')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Eingabe chapter fehlt', result.stdout + result.stderr)


class BuchWaechterTest(unittest.TestCase):
    def test_hauptrepository_wird_abgewiesen(self):
        manifest = yaml.safe_load((ROOT / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'))
        env = {**os.environ, 'GITHUB_REPOSITORY': manifest['upstream']['repo'], 'GITHUB_REF_NAME': 'main',
               'RUNNER_TEMP': tempfile.gettempdir(), 'GITHUB_OUTPUT': os.devnull}
        result = subprocess.run(['bash', '-e', '-o', 'pipefail', '-c', step(WAEHRER)['run']],
                                cwd=ROOT, env=env, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('gehört in ein Buch-Repository', result.stdout + result.stderr)


if __name__ == '__main__':
    unittest.main()
