# Medien im Abschnitt

Deutsch · [English](MEDIA-LAYOUT.en.md)

**GhostWriter ist für textorientierte Bücher gedacht, nicht für Bildbände oder Fotobücher. Eine Szene entspricht einem Abschnitt; ein Abschnitt enthält höchstens ein Medium, etwa eine Illustration oder eine Grafik.**

## Verbindliche Vorgaben

Die folgenden Vorgaben wurden am 8. November 2026 bestätigt. Sie beschreiben das gewünschte Produktverhalten. Die Begrenzung auf ein Medium, die Platzierung mit Textumfluss und der Breitenregler sind umgesetzt (#54); die praktische Prüfung in allen Formaten und Clients steht aus.

### Ein Medium je Abschnitt

Ein Abschnitt bildet eine Szene ab und kann ohne Medium auskommen oder genau ein Medium enthalten. Soll eine weitere Szene mit einem weiteren Medium ins Buch, wird dafür ein eigener Abschnitt angelegt. Auch das mehrfache Einfügen desselben Bildes zählt als mehrere Platzierungen und erfüllt die Begrenzung nicht.

Gespeicherte Varianten und reine Referenzbilder sind noch keine Platzierungen im Manuskript. Referenzfreigabe, Auswahl für einen Erstellungsauftrag und Freigabe zur Buchausgabe bleiben getrennte Entscheidungen. Siehe [Bilder und visuelle Referenzen](BILDER-UND-REFERENZBILDER.md).

**Ein Medium eigenständig vor oder nach einem Textabschnitt zeigen:** Dafür einen eigenen Abschnitt anlegen, der nur das Bild oder die Grafik enthält. Dieser Medienabschnitt wird in der Gliederung unmittelbar vor oder nach dem betreffenden Textabschnitt eingeordnet. Er zählt als eigener Abschnitt mit höchstens einem Medium; Bild- und Abschnittsfreigaben gelten weiterhin.

### Feingliederung

Sachbücher wie ein Revier- oder Reiseführer brauchen in einem Abschnitt oft mehrere Bilder, etwa Ansteuerungsskizze, Hafenplan und Foto zu einem Ort. Dafür gibt es die Einstellung **Feingliederung** (`structure.subsections: true` in `ghostwriter.yml`, #707). Sie gehört zum Buch, nicht zu einem einzelnen Abschnitt, und wird beim Anlegen gefragt (Schritt „Art und Umfang“; in der Web-App über den Schalter **Feingliederung**). Nachträglich einschalten geht jederzeit mit dem Befehl „Feingliederung an“ (`python3 scripts/sections.py . subsections on`).

- Ein **Unterabschnitt** beginnt mit einer Überschrift der dritten Ebene im Manuskript (`### Ansteuerung`). Je Unterabschnitt gilt höchstens ein Medium. Text und Medium vor der ersten `###`-Überschrift bilden eine eigene Einheit.
- Unterabschnitte sind keine eigenen Dateien. Gliederung, Nummern und Freigaben bleiben je Abschnitt; jedes Bild steht weiterhin nur einmal im Buch.
- Oben und unten beziehen sich dann auf den Unterabschnitt: „oben“ setzt das Bild vor den ersten Absatz des Unterabschnitts, „unten“ vor bzw. nach dessen letzten.
- Im Buchsatz erscheinen die Unterabschnitt-Überschriften in PDF, DOCX und EPUB. Mit der Verzeichnistiefe 3 (`typesetting.toc_depth: 3`) stehen sie auch im Inhaltsverzeichnis.
- **Ausschalten** („Feingliederung aus“, `sections.py . subsections off`) geht nur, solange kein Abschnitt mehr als ein Medium hat. Sonst nennt die Meldung die Abschnitte und nichts ändert sich.
- Ohne die Einstellung bleibt alles wie bisher: ein Medium je Abschnitt, Romane sind nicht betroffen.

```markdown
## Manuskript

### Ansteuerung
… ![](bild:img-triest-ansteuerung)

### Häfen und Marinas
… ![](bild:img-triest-hafenplan)
```

### Position und Textumfluss

Das Medium steht **im Abschnittstext mit Textumfluss**, nicht als eigenständiges Seitenlayout für einen Bildband. Die Platzierung bietet sechs Möglichkeiten:

| Vertikal | Links | Mittig | Rechts |
|---|---|---|---|
| Oben | oben links | oben mittig | oben rechts |
| Unten | unten links | unten mittig | unten rechts |

Die Auswahl beschreibt die Lage innerhalb des Abschnitts. Ein fester Platz am oberen oder unteren Seitenrand wurde nicht beauftragt. Wie der Text bei der gewählten Größe und Position um das Medium läuft, muss in den unterstützten Ausgabeformaten praktisch geprüft werden.

### Größe als Anteil der Seitenbreite

Ein **Schieberegler mit Prozentanzeige** stellt die Breite des Mediums als Anteil der nutzbaren Seitenbreite innerhalb der Ränder ein. Die Höhe folgt proportional; das Seitenverhältnis bleibt erhalten. Bei einer fließenden E-Book-Ausgabe ist die nutzbare Lesebreite die entsprechende Bezugsgröße.

Position und Breite bestimmen gemeinsam den Textumfluss. Fehlende Druckauflösung und unleserliche Grafikbeschriftungen müssen sichtbar gemeldet werden. Die Größenwahl ersetzt weder die Bildfreigabe noch eine ausdrücklich nötige Bestätigung zur Verkleinerung der gespeicherten Bilddatei; Layoutgröße und Originaldatei sind verschiedene Dinge.

## Stand nach dem lokalen Funktionstest

| Teil | Tatsächlicher Stand |
|---|---|
| Illustration und Referenzbild | Aufnahme, Auswahl, Referenzprotokoll und Freigabeschranken vorhanden. |
| Beschriftetes Diagramm | Umgesetzt: Grafikaufträge (`images.py prompt --kind graphic`, Beschriftungen mit `--labels`) lassen gewünschte Schrift zu; nur Illustrationen verlangen „Ohne Schrift“. Fertige Diagramme lassen sich weiterhin separat erstellen und als PNG aufnehmen. |
| Höchstens ein Medium | Umgesetzt: Projektprüfung (`validate_project.py`) und Ausgabe (Probedruck, Auflage) melden mehr als ein Medium im Abschnitt und ein mehrfach eingefügtes Bild als Fehler. Nicht eingefügte Varianten und Referenzbilder zählen nicht. Mit Feingliederung (#707) zählt je Unterabschnitt; die Meldung nennt den Unterabschnitt. |
| Position und Textumfluss | Umgesetzt: sechs Positionen (`position` in der Bildbeschreibung, `images.py layout`, Bildformular). Oben/unten setzt das Bild an Anfang bzw. Ende des Abschnitts; links/rechts mit Textumfluss im PDF (`wrapfig`) und EPUB (`float`), mittig ohne. Im DOCX stehen Bild und Bildunterschrift links bzw. rechts in einer rahmenlosen, schwebenden Tabelle, um die der Text fließt (Word, LibreOffice); mittig zentriert. Vor jedem umflossenen Bild sichert der PDF-Satz Platz für Bild und Bildunterschrift (`needspace`); reicht er nicht, beginnt das Bild auf der nächsten Seite. Die Sprache lädt das PDF selbst über `babel` ohne `bidi=default`, weil Pandocs Vorgabe den Umfluss stört. Im Probedruck prüfen. |
| Breitenregler | Umgesetzt: Schieberegler mit Prozentanzeige im Bildformular (`width_pct`, 10–100 %); die Höhe folgt. Der Auflösungshinweis rechnet mit der gewählten Breite. |
| Medienabschnitt im PDF | Umgesetzt: Bilder gleiten im PDF nicht mehr (`float`, Platzierung `H`), sondern stehen genau an ihrer Stelle. Überschrift und Bild bleiben auf derselben Seite, Text nach dem Bild rutscht nicht davor. Der Entwurfsvermerk im Probedruck steht in der Bildunterschrift und bleibt so beim Bild. |
| Alternativtext | Umgesetzt: Weicht der gespeicherte Alternativtext von der Bildunterschrift ab, erhalten DOCX und EPUB ihn getrennt (Bildbeschreibung bzw. `alt`); die Bildunterschrift bleibt sichtbar. |

Vor Abschluss der Umsetzung sind alle sechs Positionen, Größenänderungen, Seitenwechsel und Textumfluss in PDF, DOCX und EPUB zu prüfen. Nicht unterstützte Einstellungen müssen sichtbar gemeldet werden. Ein erfolgreiches Speichern allein ist kein Nachweis einer richtigen Platzierung.

[Buchablauf](BUCHABLAUF.md) · [Erstellungskreislauf](ERSTELLUNGSKREISLAUF.md) · [Speichern und Abschließen](SPEICHERN.md)

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
