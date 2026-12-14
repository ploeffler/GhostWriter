# Web-App offline: Entwurf und Grenzen (Stufe 1)

**Stand:** 14.12.2026 · **Status:** Planung, nicht gebaut · **Grundlage:** #61, Entscheidungen in #217

Dieser Entwurf beschreibt Stufe 1 der Offline-Bearbeitung: das Konzept und die
Grenzen. Er ist keine Zusage und keine Anleitung. Der Bau wird ein eigenes Issue
nach 1.9.10; erst dort entstehen Code, Tests und eine Bedienungsanleitung.

## Ziel

Ein Buch soll im Browser auch ohne Verbindung bearbeitbar sein. Die Web-App klont
das Benutzerrepo mit echtem Git in den Browserspeicher, arbeitet offline mit
denselben Regeln wie online und gleicht beim Online-Gehen ab. Das Programm selbst
kommt weiter aus dem Hauptrepository.

## Feste Entscheidungen

- **Weg 2:** echtes Git im Browser (Entscheidung 01.11.2026, #61).
- **Programm:** aus dem Hauptrepository; die App-Dateien werden für den
  Offline-Start zwischengespeichert (Service Worker).
- **Benutzerrepo:** das Buch wird in den Browserspeicher geklont; ein flacher Klon
  nur des Buch-Branchs genügt.
- **Zugang:** Das GitHub-Token bleibt im Browser des Benutzers und kommt nie ins
  Repository. Abmelden löscht Token und auf Wunsch die lokale Kopie, aber nur
  wenn alles abgeglichen ist.
- **Kein stilles Zusammenführen:** Ändert die Gegenseite dieselben Dateien, zeigt
  die App ein Konfliktformular; erst danach wird gepusht.

## Vorgeschlagener Aufbau (nicht bindend)

- Git im Browser mit einer JavaScript-Implementierung (z. B. isomorphic-git).
- Dauerhafter Speicher über OPFS oder IndexedDB; die Wahl ist offen.
- Ein Commit je Aktion mit `GhostWriter-Aktion:` wie heute.
- Freigaben speichern den bestätigten Stand (`commit`) und den Zeitpunkt.
- Arbeits-Branch und „Änderungen übernehmen“ bzw. `changes.auto_merge` gelten
  unverändert; offline wird nur lokal committet.
- Beim Online-Gehen: `fetch`, dann Push des Arbeits-Branchs.

## Offline möglich (geplant)

- Lesen aller Ansichten.
- Text, Ziel und Kurzbeschreibung bearbeiten.
- Struktur ändern (anlegen, umordnen).
- Freigaben erteilen und zurücknehmen.
- Figuren bearbeiten (#53).

## Offline nicht möglich

Diese Knöpfe sind ausgegraut mit dem Hinweis „braucht eine Verbindung“:

- KI-Läufe, außer mit einem lokalen Modell ([DIENSTE-NUTZEN.md](DIENSTE-NUTZEN.md)).
- Probedruck und Auflage (GitHub Actions).
- Update-Prüfung und Bibliotheks-Abgleich mit dem Hauptrepository.

## Anzeige und Sicherheit

- Dauerhaft sichtbar: „offline · N Änderungen warten auf Abgleich“ oder
  „abgeglichen um …“.
- Vor dem Schließen warnen, solange nicht abgeglichen ist.
- Dauerhaften Speicher anfordern (`navigator.storage.persist()`), Belegung
  anzeigen und warnen, wenn der Browser Speicher räumen könnte.
- Große Dateien (Bilder, #54) nur bei Bedarf laden.

## Grenzen und Risiken

- **Browserspeicher:** Der Browser kann lokale Daten räumen. Ohne dauerhaften
  Speicher und Abgleich ist Offline-Arbeit nicht verlässlich.
- **Konflikte:** Gleichzeitige Änderungen an derselben Datei brauchen eine
  verständliche Auswahl je Datei bzw. Abschnitt. Ein automatisches Zusammenführen
  ist ausgeschlossen.
- **Große Bücher:** Vollständige Klone und viele Bilder belasten Speicher und
  Ladezeit. Der flache Klon und das Nachladen großer Dateien begrenzen das.
- **Mobile Browser:** Speichergrenzen und Hintergrundverhalten unterscheiden sich;
  die Abnahme braucht echte Geräte.
- **Token:** Ein Token im Browser ist ein Risiko. Es wird nicht geloggt, nicht
  synchronisiert und beim Abmelden gelöscht.
- **GitHub Pages:** Eine Umbenennung des Repositories ändert die Pages-Adresse;
  das ist nicht Teil dieses Entwurfs (siehe #1072).
- **Kein Server:** Es gibt keinen Dienst, der offline Änderungen sammelt oder
  zusammenführt.

## Stufen

1. **Stufe 1 (dieser Entwurf):** Konzept, Grenzen, offene Fragen. Kein Bau.
2. **Stufe 2 (eigenes Issue nach 1.9.10):** Umsetzung mit Tests und Abnahme auf
   Desktop und Handy.
3. **Stufe 3 (optional):** lokaler Ordner über die File System Access API für
   Desktop-Browser, die das unterstützen.

## Offene Fragen vor dem Bau

- OPFS oder IndexedDB – was trägt große Bücher und Safari zuverlässig?
- Welche Bibliothek und Version, und wie werden Updates sicher nachgezogen?
- Wie fein wird ein Konflikt aufgelöst: Datei, Abschnitt oder Zeile?
- Wie wird eine Offline-Freigabe belegt, wenn der bestätigte Commit noch nicht
  gepusht ist?
- Welche Speichergrenzen gelten je Browser, und wann wird gewarnt?
- Wie wird die Service-Worker-Fassung aktualisiert, ohne laufende Änderungen zu
  verlieren?
- Welche Browser und Geräte sind Pflicht für die Abnahme?

## Verweise

- #61 – Web-App offline: Benutzerrepo mit Git im Browser
- #217 – Entscheidungen und Arbeitsaufträge
- #35 – Web-App
- #53 – Figuren
- #54 – Bilder
- #1072 – Umbenennung eines Repositories erkennen und abfangen
- [DIENSTE-NUTZEN.md](DIENSTE-NUTZEN.md) – lokale Modelle
- [DATA-MODEL.md](DATA-MODEL.md) – Freigaben und `approvals.yml`

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
