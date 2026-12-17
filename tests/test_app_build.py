"""Claude-Web-App wird aus Teilen gebaut (#662): index.html passt zu den Quellen in apps/shared und apps/claude."""
import importlib.util
import re
import unittest
from pathlib import Path

APPS = Path(__file__).resolve().parent.parent / 'apps'
APP = APPS / 'claude'
spec = importlib.util.spec_from_file_location('app_build', APP / 'build.py')
app_build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(app_build)

WEB = APPS / 'web'
web_spec = importlib.util.spec_from_file_location('web_app_build', WEB / 'build.py')
web_build = importlib.util.module_from_spec(web_spec)
web_spec.loader.exec_module(web_build)


class AppBuild(unittest.TestCase):
    def test_index_html_passt_zu_den_quellen(self):
        self.assertEqual((APP / 'index.html').read_text(encoding='utf-8'), app_build.build(),
                         'python3 apps/claude/build.py ausführen (index.html nie von Hand ändern)')

    def test_alle_teile_eingebunden(self):
        src = (APP / 'index.src.html').read_text(encoding='utf-8')
        used = {(APP / m).resolve() for m in re.findall(r'^@@include (\S+)@@$', src, re.M)}
        files = {p.resolve() for p in (APP.parent / 'shared').iterdir()} | {(APP / 'ports-claude.js').resolve(), (APP / 'boot-claude.js').resolve()}
        self.assertEqual(sorted(map(str, files - used)), [], 'Teil nicht in index.src.html eingebunden')
        self.assertEqual(sorted(map(str, used - files)), [])

    def test_shared_kennt_keinen_konnektor(self):
        for p in sorted((APP.parent / 'shared').glob('*.js')):
            self.assertNotRegex(p.read_text(encoding='utf-8'), r'[^\w.]call\("[a-z_]+"', p.name + ': Konnektor-Aufruf gehört nach apps/claude/ports-claude.js')


class WebBuild(unittest.TestCase):
    def test_index_html_passt_zu_den_quellen(self):
        self.assertEqual((WEB / 'index.html').read_text(encoding='utf-8'), web_build.expected()[WEB / 'index.html'],
                         'python3 apps/web/build.py ausführen (index.html nie von Hand ändern)')

    def test_alle_web_quellen_eingebunden(self):
        src = (WEB / 'index.src.html').read_text(encoding='utf-8')
        includes = re.findall(r'^@@include (\S+)@@$', src, re.M)
        self.assertEqual(sorted({p for p in includes if includes.count(p) > 1}), [], 'Include-Zeile doppelt')
        used = {(WEB / p).resolve() for p in includes}
        shared = {p.resolve() for p in (APPS / 'shared').iterdir()}
        sources = {p.resolve() for p in WEB.glob('*.js') if p.name not in {'sw.js', 'sw.src.js'}}
        sources |= {p.resolve() for p in (WEB / 'ai').glob('*.js')}
        sources.add((WEB / 'web.css').resolve())
        sources.add((WEB / 'buch-breit.css').resolve())
        sources.add((WEB / 'informationsdichte.css').resolve())
        sources.add((WEB / 'design-varianten.css').resolve())
        self.assertEqual(sorted(map(str, sources - used)), [], 'Quelle nicht in index.src.html eingebunden')
        self.assertEqual(sorted(map(str, used - shared - sources)), [], 'Unbekannte Quelle in index.src.html')


if __name__ == '__main__':
    unittest.main()
