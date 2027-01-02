---
id: run-001
type: research
section_id: <SECTION-ID>
status: completed
date: YYYY-MM-DD
provider: <ANBIETER-ID aus providers.yml oder chat>
model: <MODELL>
ki_text: describe
request: request-001
cost: <Betrag oder weglassen>
---

# KI-Auftrag an einer Textstelle (Beschreiben)

> KI-Auftrag „Beschreiben“ an einer markierten Textstelle. Der Vorschlag wird nicht von selbst übernommen.

<<<ALT
<markierter Text, unverändert>
ALT>>>
<<<NEU
<Variante 1>
NEU>>>
<<<NEU
<Variante 2>
NEU>>>
<<<BEFUND
<kurze Begründung, verwendete Sinneseindrücke bzw. Richtung, Unsicherheiten>
BEFUND>>>

## Hinweise zur Vorlage

- `ki_text` nennt die Art: `describe` (Beschreiben), `expand` (Ausbauen), `rewrite` (Umformulieren) oder `check` (Prüfen).
  Gewöhnliche Recherchen lassen das Feld weg und folgen `templates/research-run.md`.
- Ein bis drei `<<<NEU`-Blöcke, höchstens drei. Die App zeigt jede Fassung einzeln und übernimmt nur die, die der Autor
  anklickt; ohne Block gilt der Lauf als Befund ohne Vorschlag.
- `request` verbindet den Lauf mit dem Auftrag `request-NNN.yml`; `cost` trägt den erfassten Betrag, wenn einer anfällt.
- Nur die markierte Stelle ändern, nie die Umgebung; keine erfundenen Figurenfakten, Orte, Namen oder Quellen.
