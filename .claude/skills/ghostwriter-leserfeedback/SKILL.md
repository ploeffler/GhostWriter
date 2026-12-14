---
name: ghostwriter-leserfeedback
description: Leser-Feedback aus dem gedruckten Buch aufnehmen (Foto, Screenshot oder Abschrift), die Kapitelkennung GWF1 prüfen und auflösen, die Stelle im Kapitel finden und nach Bestätigung des Owners ein Feedback-Issue im Buch-Repo anlegen; auch Duplikate, Ablage und Rückmeldung. Befehle Feedback erfassen, Leserfeedback, Feedback prüfen, Feedback-Kennungen; Kürzel FE. Nicht für Programmfehler im Hauptrepo, Gegenlesen oder allgemeines Material.
---

# GhostWriter-Leserfeedback

Arbeite im ausgewählten Buch nach dessen Repository-Regeln. Die Abläufe stehen
im Buchrepo und werden hier nicht wiederholt: `START.md`, `docs/LESER-FEEDBACK.md`,
`scripts/feedback.py`, `templates/leser-feedback.md` (englisch
`templates/leser-feedback.en.md`) und `templates/ui/BEFUELLUNG.md`. Fehlt eine
Datei im Buchrepo, gilt die Fassung im Hauptrepo
[GhostWriter](https://github.com/ploeffler/GhostWriter). Fachbegriffe:
Bediensprache-Glossar (`docs/BEDIENGLOSSAR.md`, englisch `docs/USER-GLOSSARY.en.md`).

## Befehle

| Deutsch | English | Kürzel | Ablauf |
| --- | --- | --- | --- |
| `Feedback erfassen` | `Capture reader feedback` | **FE** | Bild oder Abschrift aufnehmen, Kennung prüfen, Stelle finden, Issue vorschlagen |
| `Feedback prüfen GWF1-…` | `Check feedback code GWF1-…` | – | `feedback.py check`, bei Verlesen den ersten Vorschlag nennen |
| `Feedback-Kennungen` | `Feedback codes` | – | `feedback.py print` für die Auflage; fehlende mit `ids sync` anlegen |

## Ablauf

1. **Art bestimmen:** Foto der Seite, Screenshot oder Abschrift des Lesers.
   Handschrift selbst lesen; Unleserliches als eine kurze Frage stellen, nie raten.
2. **Ablegen:** im Buch-Repo `quellen/feedback/<JJJJ-MM-TT>-<kennung>/`, das
   Original unverändert als `original.<endung>` (nie überschreiben). Bilder mit
   Personen nur im privaten Buch-Repo. Keine Bilder an externe Dienste geben.
3. **Kennung lesen und prüfen:** die gedruckte Kurzkennung `GWF1-…` lesen und
   `python3 scripts/feedback.py . check <kennung>` ausführen. Bei einem
   Korrekturvorschlag den ersten Vorschlag nennen, aber nie stillschweigend
   ändern. Danach `resolve`; unbekannt → nachfragen oder `offen` vermerken.
4. **Stelle finden:** das Kapitel der richtigen Auflage im Manuskript suchen und
   Abschnitt/Absatz bestimmen. Trefferqualität `sicher` oder `unsicher`; bei
   Unsicherheit zwei oder drei Kandidaten zeigen. Keine Buchzitate ins Issue.
5. **Beschreiben:** `feedback.yml` im Ordner anlegen (Kennung, Auflage, Kapitel,
   Absatz, Art `Fehler`/`Wunsch`/`Frage`/`Lob`, Zusammenfassung in eigenen Worten,
   Pseudonym, Kanal, `offen`). Nur Sichtbares und Erzähltes; keine Personen auf
   Fotos erkennen oder beschreiben. Lob nur zählen, kein Issue. Einen
   Antwortvorschlag an den Leser in zwei bis drei Sätzen formulieren; der Owner
   versendet selbst.
6. **Abgleichen:** Duplikate über Kapitel-ID und Absatz in `feedback/` und in den
   Issues des Buch-Repos suchen. Treffer als Kommentar „weitere Meldung“ am
   bestehenden Issue vermerken, kein zweites Issue.
7. **Issue vorschlagen:** nach `templates/leser-feedback.md` (bzw. `.en.md`)
   ausfüllen, mit dem Hinweis „von einem KI-Agenten im Auftrag des Owners“.
   Labels `feedback`, `buch:<kürzel>`, die Art und `rückmeldung-offen`. Das Issue
   **erst nach Bestätigung des Owners** (Auswahl-Klick) im Buch-Repo anlegen.
8. **Verzeichnis:** eine Zeile in `feedback/README.md` ergänzen (Kennung, Stelle,
   Art, Issue-Link, Rückmeldung offen/erledigt).
9. **Speichern:** `python3 scripts/validate_project.py .`; ein Commit auf dem
   Arbeits-Branch `ghostwriter/buch/<kürzel>`; PR „GhostWriter: offene Änderungen“
   mit „Keine Codeänderungen“. Nichts übernehmen ohne Bestätigung des Owners.

## Abschluss im Chat

Kurz: abgelegt, Kennung und Stelle (mit Trefferqualität), Art, Duplikat ja/nein,
Issue-Link bzw. was auf Bestätigung wartet, Antwortvorschlag.

## Grenzen

- Original nie verändern; keine Fotos, Namen, Telefonnummern oder Buchzitate in
  Issues; keine Bilder an externe Dienste; keine Personen erkennen.
- Kein automatisches Anlegen ohne Bestätigung, kein Versand an Leser, nichts
  veröffentlichen. Programmfehler gehören ins Hauptrepo, nicht ins Buch-Issue.
- Kein Bot, Webhook oder Server; das Format `GWF1-…` ist die Schnittstelle für
  eigene Bots des Owners. Kein Druck und keine Fußzeile (Teil B, #1074).
