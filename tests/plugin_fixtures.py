"""Hilfen für Tests mit dem Testplugin „demo“ (tests/fixtures/plugins/demo, A10): Buch mit eingespieltem und eingeschaltetem Plugin.
Nur Hilfsmodul, keine Tests."""
import shutil
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / 'tests/fixtures/plugins/demo'
INSTALL = Path('.ghostwriter/plugins')


def install_demo(book, settings=None, enable=True, install=True):
    """Spielt das Testplugin in `.ghostwriter/plugins/demo/` des Buchs ein (`install`) und schaltet es in `ghostwriter.yml` ein (`enable`,
    `settings` = Einstellungen unter `plugins.demo`). Gibt den Ordner des eingespielten Plugins zurück."""
    book = Path(book)
    target = book / INSTALL / 'demo'
    if install:
        shutil.copytree(DEMO, target)
    if enable:
        path = book / 'ghostwriter.yml'
        cfg = yaml.safe_load(path.read_text(encoding='utf-8')) or {}
        cfg.setdefault('plugins', {})['demo'] = dict(settings or {})
        path.write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding='utf-8')
    return target


def demo_book(dest, **kw):
    """Kopie des Testbuchs tests/fixtures/adhs in `dest` (darf nicht existieren) mit dem Testplugin (Argumente wie `install_demo`)."""
    dest = Path(dest)
    shutil.copytree(ROOT / 'tests/fixtures/adhs', dest)
    (dest / 'AGENTS.md').write_text('# Hinweise\n\nText.\n', encoding='utf-8')
    install_demo(dest, **kw)
    return dest


def snapshot(base):
    """{relativer Pfad: Bytes} aller Dateien (ohne .git)."""
    base = Path(base)
    return {p.relative_to(base).as_posix(): p.read_bytes() for p in sorted(base.rglob('*'))
            if p.is_file() and '.git' not in p.relative_to(base).parts}
