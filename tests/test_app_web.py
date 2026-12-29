"""Eigene Web-App (#662, Schritt 3): gebaut aus apps/shared, eigener Anschluss ohne Konnektor."""
import importlib.util
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

APPS = Path(__file__).resolve().parent.parent / 'apps'
WEB = APPS / 'web'
spec = importlib.util.spec_from_file_location('web_build', WEB / 'build.py')
web_build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(web_build)


class WebApp(unittest.TestCase):
    def test_gebaut_und_aktuell(self):
        for path, text in web_build.expected().items():
            self.assertEqual(path.read_text(encoding='utf-8'), text, f'{path.name}: python3 apps/web/build.py ausführen')

    def test_kontingent_nennt_verbraucht_frei_im_tooltip(self):
        # Kopf kurz (#1486): Verbrauch im Text, freier Rest im Tooltip; „17 von 20 …" las sich wie verbraucht (#1295, #1319)
        for name in ('kontingent-web.js', 'index.html'):
            text = (WEB / name).read_text(encoding='utf-8')
            self.assertIn('verbraucht', text, name)
            self.assertIn('Sandbox-Starts heute frei', text, name)

    def test_alle_gemeinsamen_teile_eingebunden(self):
        src = (WEB / 'index.src.html').read_text(encoding='utf-8')
        used = {(WEB / m).resolve() for m in re.findall(r'^@@include (\S+)@@$', src, re.M)}
        shared = {p.resolve() for p in (APPS / 'shared').iterdir()}
        self.assertTrue(shared <= used, 'Die Web-App muss alle Teile aus apps/shared binden')
        self.assertEqual({p.name for p in used - shared}, {'abschnitt-breit-web.js', 'abschnitt.css', 'anekdoten-web.js', 'anthropic-auftraege-web.js', 'anthropic-buch-web.js', 'anthropic-web.js', 'antworten-web.js', 'baustein-web.js', 'bevollmaechtigung-web.js', 'beziehungen-web.js', 'beziehungen.css', 'bibliothek-reiter-web.js', 'auflage-web.js', 'gegenlesen-web.js', 'karte-web.js', 'bilder-web.js', 'boot-web.js', 'buch-anker-web.js', 'buch-anlegen-web.js', 'buch-baustein-web.js', 'buch-baustein.css', 'buch-breit.css', 'buch-chronologie-web.js', 'buch-chronologie.css', 'buch-verlauf-web.js', 'buch.css', 'budget-web.js', 'connectoren-ansicht-web.js', 'connectoren-aufruf-web.js', 'connectoren-katalog-web.js', 'connectoren-web.js', 'design-auswahl-web.js', 'design-varianten.css', 'dialoge.css', 'editor-formulierung-web.js', 'editor-web.js', 'einstellungen-web.js', 'einstellungen.css', 'executor-web.js', 'fehler-web.js', 'figur-breit-web.js', 'figur-breit.css', 'figur-kopf-web.js', 'figur-kopf.css', 'figuren-chat-vorbereitung-web.js', 'figuren-chat-web.js', 'figuren-chips-web.js', 'figuren-chips.css', 'figuren.css', 'figurenbild-web.js', 'formulierung-web.js', 'fortschritt-web.js', 'fortschritt.css', 'gespraeche-aufraeumen-web.js', 'gespraeche-aufraeumen.css', 'git-web.js', 'google-web.js', 'hinweise-web.js', 'ideen-start-web.js', 'import-web.js', 'informationsdichte-web.js', 'informationsdichte.css', 'kapitel-breit-web.js', 'kapitel-tags-web.js', 'nachpruefung-web.js', 'kapitel-texte-web.js', 'kapitel-tags.css', 'kapitel.css', 'ki-dienstlinks-web.js', 'ki-kapitel-web.js', 'ki-uebersicht-web.js', 'ki-web.js', 'ki-zugangszeilen-web.js', 'konflikt-web.js', 'konten-web.js', 'konten.css', 'kontingent-web.js', 'kopf-status-web.js', 'kopfzeile-web.js', 'kopfzeile.css', 'laeufe.css', 'lampen.css', 'lauf-anschluss-web.js', 'lektorat-web.js', 'lesen-web.js', 'lesen.css', 'markieren-web.js', 'material-web.js', 'matter-bearbeiten-web.js', 'matter-glossar-web.js', 'matter-web.js', 'merge3.js', 'merkliste-web.js', 'milkdown-editor-web.js', 'modelle-web.js', 'net-web.js', 'openai-kompatibel-web.js', 'openai-web.js', 'openhands-tags-web.js', 'outbox-web.js', 'pdfstil-web.js', 'ports-web.js', 'probelauf-web.js', 'projekt-einstellungen-web.js', 'provider-core-web.js', 'regal-web.js', 'regal.css', 'repo-abgleich-web.js', 'runs-web.js', 'sandbox-wach-web.js', 'sandbox-wach.css', 'serie-baende-web.js', 'serie-bearbeiten-web.js', 'serie-sammelband-web.js', 'varianten-web.js', 'serie-web.js', 'sitzungsschutz-web.js', 'snap-web.js', 'sofort-web.js', 'spaltengeruest-web.js', 'spaltengeruest.css', 'update-web.js', 'version-web.js', 'voice-web.js', 'vorwaermen-web.js', 'web.css', 'website-einstellungen-web.js', 'wizard-web.js', 'zeitleiste-web.js'})

    def test_kein_claude_anschluss_und_kein_fremder_host(self):
        for name in ('ports-web.js', 'boot-web.js'):
            text = (WEB / name).read_text(encoding='utf-8')
            self.assertNotIn('window.claude', text, name)
            self.assertNotIn('S.mcp.callTool', text, name)
        ports = (WEB / 'ports-web.js').read_text(encoding='utf-8')
        self.assertEqual(sorted(set(re.findall(r'https://[a-z.]+', ports.split('/* Startseite')[0]))), ['https://api.github.com'])

    def test_fehlerberichte_ohne_persoenliches(self):
        # die Meldung geht nur an das Hauptrepository (feste Vorgabe oder upstream aus der Bibliothek), nie an ein Buch-Repository
        text = (WEB / 'fehler-web.js').read_text(encoding='utf-8')
        self.assertIn('https://github.com/${errUpstream()}/issues/new', text)
        self.assertIn('UPSTREAM_DEFAULT = "ploeffler/GhostWriter"', text)
        self.assertNotIn('S.owner', text.split('function errIssueUrl')[1].split('function errReport')[0])
        matrix = json.loads((WEB / 'faehigkeiten.json').read_text(encoding='utf-8'))
        for f in matrix['functions']:
            for k in ('name', 'reason', 'fallback'):
                self.assertTrue(f[k]['de'] and f[k]['en'], f['id'] + ': ' + k + ' DE/EN')
        self.assertIn('faehigkeiten.json', (WEB / 'sw.js').read_text(encoding='utf-8'))
        self.assertIn('GhostWriter Web-App', (WEB / 'index.html').read_text(encoding='utf-8'))
        self.assertNotIn('@@APP_VERSION@@', (WEB / 'index.html').read_text(encoding='utf-8'))

    def test_keine_doppelten_namen_im_gebauten_skript(self):
        # zwei Teile mit demselben Namen auf oberster Ebene zerlegen die ganze App beim Laden (SyntaxError); darum hier prüfen
        for app in ('web', 'claude'):
            html = (APPS / app / 'index.html').read_text(encoding='utf-8')
            body = html[html.index('<script>\n{') + 10:html.index('</script>')]
            seen = {}
            for m in re.finditer(r'^(?:async\s+)?(?:function\s+(\w+)|(?:const|let|var)\s+(\w+))', body, re.M):
                name = m.group(1) or m.group(2)
                seen[name] = seen.get(name, 0) + 1
            self.assertEqual(sorted(k for k, v in seen.items() if v > 1), [], f'{app}: doppelter Name auf oberster Ebene')

    @unittest.skipUnless(shutil.which('node'), 'Node nicht vorhanden')
    def test_gebautes_skript_ist_gueltiges_javascript(self):
        # ein Syntaxfehler in einem Teil zerlegt die ganze App beim Laden; darum das gebaute Skript beider Apps prüfen
        import tempfile
        for app in ('web', 'claude'):
            html = (APPS / app / 'index.html').read_text(encoding='utf-8')
            body = html[html.index('<script>\n') + 9:html.index('</script>', html.index('<script>\n'))]
            with tempfile.TemporaryDirectory() as d:
                f = Path(d) / 'app.js'
                f.write_text(body, encoding='utf-8')
                r = subprocess.run(['node', '--check', str(f)], capture_output=True, text=True, timeout=60)
                self.assertEqual(r.returncode, 0, app + ': ' + r.stderr[:600])

    def test_token_nie_in_der_seite(self):
        html = (WEB / 'index.html').read_text(encoding='utf-8')
        self.assertNotRegex(html, r'github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}')

    def test_pwa_dateien(self):
        manifest = json.loads((WEB / 'manifest.webmanifest').read_text(encoding='utf-8'))
        self.assertEqual((manifest['start_url'], manifest['scope'], manifest['display']), ('./', './', 'standalone'))
        sizes = {i['sizes'] for i in manifest['icons']}
        self.assertTrue({'192x192', '512x512'} <= sizes)
        for icon in manifest['icons']:
            self.assertTrue((WEB / icon['src']).is_file(), icon['src'])
        sw = (WEB / 'sw.js').read_text(encoding='utf-8')
        for f in re.findall(r'"([^"]+\.(?:html|js|css|png|svg|webmanifest))"', sw.split('const SHELL = ')[1].split(';')[0]):
            self.assertTrue((WEB / f).is_file(), f + ' ist in der App-Hülle des Service Workers, fehlt aber')
        html = (WEB / 'index.html').read_text(encoding='utf-8')
        self.assertIn('rel="manifest" href="manifest.webmanifest"', html)
        self.assertNotIn('@@VERSION@@', sw)
        version = json.loads((WEB / 'version.json').read_text(encoding='utf-8'))
        program = re.search(r'^version:\s*(\S+)', (APPS.parent / 'ghostwriter-manifest.yml').read_text(encoding='utf-8'), re.M).group(1)
        self.assertEqual(version['version'], program)  # folgt dem Manifest, nicht einer festen Nummer
        self.assertEqual(len(version['build']), 12)
        self.assertIn(f'APP_BUILD = "{version["build"]}"', html)
        self.assertIn(f'gw-web-{version["build"]}', sw)

    def test_baukennung_und_version_json_gemeinsam(self):
        html = (WEB / 'index.html').read_text(encoding='utf-8')
        sw = (WEB / 'sw.js').read_text(encoding='utf-8')
        version = json.loads((WEB / 'version.json').read_text(encoding='utf-8'))
        self.assertEqual(re.search(r'APP_BUILD = "([0-9a-f]{12})"', html).group(1), version['build'])
        self.assertEqual(re.search(r'gw-web-([0-9a-f]{12})', sw).group(1), version['build'])

    def test_vendor_stimmt_zum_ui_pin(self):
        # #1573, Q390: Ein angehobener Pin ohne neuen Auszug zeigt in der App weiter die alte Vorlage.
        pin = re.search(r'^version:\s*(\S+)', (APPS.parent / 'templates' / 'ui' / 'ghostwriter-ui.yml').read_text(encoding='utf-8'), re.M).group(1)
        claude = (APPS / 'claude' / 'vendor' / 'gw-lite.js').read_text(encoding='utf-8')
        web = (WEB / 'vendor' / 'gw-lite.js').read_text(encoding='utf-8')
        self.assertEqual(claude, web, 'apps/web/vendor/gw-lite.js: python3 apps/web/build.py ausführen')
        self.assertIn(f'var VERSION="{pin}"', claude, 'Auszug passt nicht zum Pin: apps/claude/build_vendor.py ausführen')

    @unittest.skipUnless(shutil.which('node'), 'Node nicht vorhanden')
    def test_node_tests(self):
        # #833: alle *.test.cjs, nicht eine feste Liste: neue Node-Tests laufen in `validate` sofort mit
        # (scheiben-kopf, serie und snap standen in keiner Liste und liefen nie).
        names = sorted(p.name for p in (WEB / 'tests').glob('*.test.cjs'))
        self.assertGreaterEqual(len(names), 21)
        for name in names:
            r = subprocess.run(['node', str(WEB / 'tests' / name)], capture_output=True, text=True, timeout=60)
            self.assertEqual(r.returncode, 0, name + '\n' + r.stdout + r.stderr)


    @unittest.skipUnless(shutil.which('node'), 'Node nicht vorhanden')
    def test_kurz_und_klar_wie_assistant_py(self):   # #698, #1826: Auswahl der Web-App ergibt denselben Skill wie scripts/assistant.py
        import os
        import sys
        import tempfile
        sys.path.insert(0, str(APPS.parent / 'scripts'))
        import assistant
        base = {'repo': 'o/r', 'skill': 'peter-auf-r', 'author': 'Peter', 'git': {'name': 'p', 'email': '1+p@users.noreply.github.com'}}
        variants = {'leer': {}, 'antworten': {'answers': 'einfach'}, 'darstellung': {'display': 'einfach', 'answers': 'erweitert'},
                    'sicherung': {'answers': 'einfach', 'answer_backup': 'hintergrund'}, 'nur-sicherung': {'answer_backup': 'hintergrund'}}
        with tempfile.TemporaryDirectory() as d:
            Path(d, 'library.json').write_text('{}', encoding='utf-8')
            cases = []
            for name, extra in variants.items():
                prof = {**base, **extra}
                own = '- eigene Zeile\n- Antwortmodus: eigen\n'
                off = assistant.with_own(assistant.render(d, prof), own)
                for style in ('kurz-und-klar', 'vorlesbar'):
                    on = assistant.with_own(assistant.render(d, {**prof, 'answer_style': style}), own)
                    self.assertNotEqual(off, on, name + ' ' + style)
                    cases.append({'name': name + ' ' + style, 'style': style, 'off': off, 'on': on})
            f = Path(d, 'cases.json')
            f.write_text(json.dumps(cases, ensure_ascii=False), encoding='utf-8')
            r = subprocess.run(['node', str(WEB / 'tests' / 'antworten.test.cjs')], capture_output=True, text=True, timeout=60,
                               env={**os.environ, 'GW_ANS_CASES': str(f)})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn(f'{len(cases)} Fälle gegen assistant.py', r.stdout)

    def test_ai_studio_regeln_und_anleitung(self):
        # #667: der AI-Studio-Agent bekommt eigene Regeln, eine getrennte Ablage und eine Anleitung de/en
        agents = (WEB / 'AGENTS.md').read_text(encoding='utf-8')
        self.assertIn('apps/web/personal/', agents)
        self.assertIn('Gemini', agents)
        self.assertIn('api.github.com', agents)
        self.assertTrue((WEB / 'personal' / 'README.md').is_file())
        self.assertTrue((WEB / 'personal' / 'personal.css').is_file())
        self.assertTrue((WEB / 'personal' / 'personal.js').is_file())
        src = (WEB / 'index.src.html').read_text(encoding='utf-8')
        self.assertIn('personal/personal.css', src)
        self.assertIn('personal/personal.js', src)
        for name in ('AI-STUDIO.md', 'AI-STUDIO.en.md'):
            text = (APPS.parent / 'docs' / name).read_text(encoding='utf-8')
            self.assertIn('apps/web/index.html', text)
            self.assertIn('apps/web/personal/', text)
            self.assertNotRegex(text, r'AIza[0-9A-Za-z_-]{20,}')
        links = json.loads((APPS.parent / 'docs' / 'site.json').read_text(encoding='utf-8'))['repository_links']
        self.assertIn('docs/AI-STUDIO.md', links)
        self.assertIn('docs/AI-STUDIO.en.md', links)

if __name__ == '__main__':
    unittest.main()
