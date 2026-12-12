---
name: ghostwriter-sprachnotiz
description: Eine gesprochene Notiz als saubere Abschrift ablegen und für das Buch auswerten. Startet bei Befehl Sprachnotiz, Voice note, Kürzel SN und wenn der Autor eine Abschrift oder ein Diktat zum Buch übergibt. Nicht für Sprachaufnahmen ohne Text (die Abschrift kommt vom Gerät oder Dienst des Autors) und nicht für Manuskriptabschnitte.
---

# GhostWriter-Sprachnotiz

Arbeite im ausgewählten Buch nach dessen Repository-Regeln. Der Ablauf steht im
Buchrepo und wird hier nicht wiederholt: `START.md`, Abschnitt „Sprachnotiz (#644)“.
Fehlt die Datei im Buchrepo, gilt die Fassung im Hauptrepo
[GhostWriter](https://github.com/ploeffler/GhostWriter).

## Auslöser

- Befehl `Sprachnotiz` bzw. `Voice note`, Kürzel **SN**.
- Der Autor übergibt eine Abschrift, ein Diktat oder eine Audiodatei mit dem
  Hinweis, dass sie zu einer Notiz zum Buch gehört.

## Prinzip

GhostWriter hört nicht selbst zu und ruft keinen Sprachdienst auf. Die Abschrift
kommt aus der Diktierfunktion des Chats oder des Geräts (System-Diktat, App,
Whisper o. Ä.). Gibt es keine Abschrift, sag das offen und nenne den Weg: auf dem
Gerät diktieren, die Abschrift kopieren oder einen Dienst des Autors nutzen.
Erfinde keinen Dienst und lade keine Aufnahme irgendwo hoch.

## Ablauf

1. **Ziel klären.** Wozu ist die Notiz? Abschnitt, Figur, Ort, Idee, Recherche,
   Anekdote oder offene Frage. Nur fragen, was für das Ablegen fehlt.
2. **Abschrift bereinigen, nicht umschreiben.** Interpunktion, Absätze und
   offensichtliche Hörfehler glätten. Wortwahl, Satzbau und Inhalt bleiben.
   Unklare Stellen als `[unverständlich: …]` markieren, nicht raten.
3. **Namen prüfen.** Figuren gegen `characters/`, Orte gegen `places.yml`,
   Begriffe gegen `glossary.yml`. Abweichungen nennen, nicht still ändern.
4. **Ablegen.** Datei `notizen/sprachnotiz-<JJJJ-MM-TT>-<thema>.md` anlegen:

   ```markdown
   ---
   datum: 2026-12-12
   quelle: Gerät (Diktat)          # Gerät, Chat oder Name des Dienstes
   dauer: ""                       # nur wenn genannt
   ziel: ""                        # Abschnitt, Figur, Ort, Idee, Recherche, Anekdote
   ---

   # Sprachnotiz <Thema>

   <Abschrift, Absätze wie gesprochen gegliedert>

   ## Auswertung

   - Vorschlag: Anekdote für `anekdoten/` (Person, Ort, Zeit, Thema)
   - Vorschlag: Figur `char-…` ergänzen (nur was die Notiz hergibt)
   - Vorschlag: Abschnitt 4.2, Idee oder offene Frage
   ```

   Nichts aus der Auswertung automatisch übernehmen. Der Autor wählt aus.
5. **Commit.** Nur die Abschrift und die Auswertung kommen auf den Arbeits-Branch.
   Eine Anekdote erst nach Bestätigung mit `scripts/anekdoten.py add` anlegen.

## Datenschutz

Die Aufnahme bleibt auf dem Gerät. Ins Repository kommt nur die Abschrift, keine
Audiodatei. Fremde Stimmen nur mit Einwilligung abschreiben; keine Aufnahmen von
Kindern oder Jugendlichen ohne Zustimmung der Erziehungsberechtigten.

## Grenzen

- Keine Änderung am Manuskript und keine Freigabe.
- Keine Zusammenfassung als Ersatz für die Abschrift; die Abschrift bleibt stehen.
- Keine Diagnose, keine Bewertung der sprechenden Person.
