# Testplugin für die Schnittstellentests des Kerns

`demo/` ist ein vollständiges Plugin mit **einem Haken je Art** (`instructions`, `templates`, `data`, `checks`, `jobs`, `exports`, `blocks`,
`views`), zwei Bausteinen (Block und Fließtext), zwei Satz-Hooks, Einstellungs-Schema und Befehlen. Es liegt hier, weil die Tests des Kerns nicht
vom Plugin-Repository abhängen dürfen (#812, Plan P3). Die Dateien sind Platzhalter; jede Skriptdatei legt beim Ausführen die Datei an, die
`GW_DEMO_PLUGIN_RAN` nennt. Die Tests prüfen, dass sie nie ausgeführt werden (im Kern läuft kein Plugin-Code).

Verwendung in Tests: `tests/plugin_fixtures.py` (`install_demo(buch, settings=...)`, `demo_book(ordner)`).
Neue Andockstellen hängen ihre Haken **hier** an (Datei in `plugin.yml` ergänzen, Platzhalterdatei anlegen) und prüfen sie über `plugins.registry`.
