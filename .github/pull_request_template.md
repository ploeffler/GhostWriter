<!-- Was ändert sich und warum? -->

**Checkliste**
- [ ] Bestehende Doku geprüft; `python scripts/check_docs.py` (mit passender UI-Kopie zusätzlich `--ui ../ghostwriter-ui`) grün
- [ ] Ändert sich die Datenstruktur des Buchs? Dann Migration in `scripts/migrate_project.py` mit Test (#59)
- [ ] Tests ergänzt bzw. angepasst; die gezielten Tests (`python scripts/select_tests.py --files <liste>`) grün; die volle Suite läuft auf GitHub nur im Release-PR und beim Handstart
- [ ] Neue Fassung von ghostwriter-ui? Fester Commit in `templates/ui/ghostwriter-ui.yml`

**Doku für das nächste Release**
- Nötige Änderungen an Anleitungen, Sprachpaaren, Beispielen oder Begriffen kurz vormerken (oder „keine“). In normalen Entwicklungsaufträgen keine Doku erstellen oder aktualisieren.
- [ ] Bestehende Doku und lokaler Website-Aufbau geprüft

**Nur beim Programmrelease**
- [ ] Vorgemerkte Dokuänderungen gesammelt; Deutsch/Englisch, Beispiele, Grafiken und Navigation aktualisiert; Planungen markiert
- [ ] Fachliche Übereinstimmung mit Implementierung, Freigaben und Grenzen geprüft; offene Lücken genannt
- [ ] `python scripts/build_docs_site.py` und `python scripts/package_docs_site.py` erfolgreich; Dateiauswahl geprüft
- [ ] Version aus Manifest, Quellencommit und öffentlicher Dokumentationsstand nach [Release-Ablauf](../docs/DOKUMENTATION-PFLEGE.md) festgehalten

Upload und grüne Checks erteilen keine Merge- oder Veröffentlichungsfreigabe.
