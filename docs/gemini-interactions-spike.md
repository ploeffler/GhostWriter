# Gemini Interactions API für die Recherche: Spike-Bericht

**Stand:** 14.12.2026 · **Status:** Bericht, nichts umgestellt · **Grundlage:** #617, #529, #554, #596

## Frage und Ergebnis

Soll die Recherche (`scripts/research.py`, Gemini mit Google Search) von
`generateContent` auf die Interactions API umgestellt werden?

**Vorerst nicht.** `generateContent` ist weiter vollständig unterstützt. Die
Interactions API ist seit Juni 2026 allgemein verfügbar und für neue Projekte
empfohlen, bietet für unsere einzelne Rechercheanfrage aber keinen funktionalen
Gewinn, der den Umbau jetzt rechtfertigt. Ihr konkreter Vorteil sind die direkt
am Text hängenden Quellen und die offen sichtbaren Suchschritte.

**Auslöser für die Umstellung:** Google kündigt `generateContent` ab, oder wir
brauchen servergespeicherten Gesprächsverlauf, Hintergrundausführung oder den
Deep-Research-Agenten. Dann bleibt die Änderung auf `call_google` begrenzt.

## Stand und Stabilität

- Interactions API: seit Juni 2026 Generally Available (GA), laut Google die
  empfohlene Schnittstelle für neue Projekte.
- `generateContent`: von Google als „legacy“ bezeichnet, aber weiter vollständig
  unterstützt; eine Abschaltung ist nicht genannt.
- Unser Recherchemodel `gemini-3.8-flash` steht in der Liste der unterstützten
  Modelle.
- Noch nicht verfügbar: Batch API, automatisches Function Calling (Python) und
  explizites Caching. Wir nutzen keines davon.

## Aufruf und Antwort

Gleicher Host und Schlüssel wie heute, neuer Pfad:

```bash
curl -X POST "https://generativelanguage.googleapis.com/v1beta/interactions" \
  -H "Content-Type: application/json" \
  -H "x-goog-api-key: $GEMINI_API_KEY" \
  -d '{
    "model": "gemini-3.8-flash",
    "input": "…",
    "system_instruction": "…",
    "tools": [{"type": "google_search"}],
    "store": false
  }'
```

Die Antwort ist eine `Interaction` mit `steps`:

- `google_search_call` – die Suchanfrage,
- `google_search_result` – das gefundene Material,
- `model_output` – der Text, je Textstück mit `annotations` (`title`, `uri`,
  `start_index`, `end_index`).

Damit hängen die Quellen direkt am Text und die Suche ist sichtbar. Heute liefert
`generateContent` die Quellen getrennt als `groundingChunks` und
`groundingSupports` mit Zeichenpositionen; `research.py` löst die
`vertexaisearch…`-Weiterleitungen bereits auf.

`store` ist standardmäßig `true`. Bezahlte Projekte speichern 55 Tage, freie
1 Tag. `store: false` vermeidet die Speicherung, schließt aber
`previous_interaction_id` und `background` aus. Für eine einzelne Recherche wäre
`store: false` die passende Wahl.

## Vergleich für unsere Recherche

| | heute `generateContent` | Interactions API |
|---|---|---|
| Endpunkt | `/v1beta/models/{model}:generateContent` | `/v1beta/interactions` |
| Eingabe | `contents` + `systemInstruction` | `input` + `system_instruction` |
| Suche | `tools: [{"google_search": {}}]` | `tools: [{"type": "google_search"}]` |
| Antwort | `candidates[].content.parts[]` | `steps[]`, u. a. `model_output` |
| Quellen | `groundingMetadata.groundingChunks` + `groundingSupports` | `annotations` am Text, dazu `google_search_result` |
| Suchanfragen | `webSearchQueries` | `google_search_call`-Schritte |
| Verbrauch | `usageMetadata.promptTokenCount` / `candidatesTokenCount` | `usage.total_input_tokens` / `total_output_tokens` |
| Verlauf | von uns gesendet | optional serverseitig über `previous_interaction_id` |
| Hintergrund | nein | `background=true` |
| Reifegrad | legacy, voll unterstützt | GA seit Juni 2026, empfohlen |

## Kosten

Die Preisseite nennt keinen eigenen Aufpreis für die Interactions API; es gelten
die Modell- und Suchpreise. Für `gemini-3.8-flash` (gelesen 14.12.2026):

- Eingabe 0,75 USD je 1 Mio. Tokens bis 31.12.2026, danach 1,50 USD.
- Ausgabe 3,75 USD je 1 Mio. Tokens bis 31.12.2026, danach 7,50 USD.
- Grounding mit Google Search: 5.000 kostenlose Suchanfragen je Monat (gemeinsam
  für Gemini 3 und neuer), danach 14 USD je 1.000 Anfragen, Tagesgrenze 1.500
  Anfragen. Im kostenlosen Tarif ist Grounding für 3.8 Flash nicht verfügbar.

Die Preise stehen noch nicht in `providers.yml`; dort fehlen Google-Einträge
bewusst, weil die Preisseite bei der früheren Prüfung nicht erreichbar war. Das
ist ein eigener Auftrag, nicht Teil dieses Spikes.

## Auswirkungen auf den Code

- `scripts/research.py`, `call_google`: Nur diese Funktion wäre betroffen.
  Endpunkt, Anfrageform, Antwortauswertung und Quellenquelle ändern sich;
  `CALLS`, die Warteschlange und die Laufdateien bleiben gleich.
- `providers.yml`: Modell `gemini-3.8-flash` bleibt; der Host
  `generativelanguage.googleapis.com` bleibt. Keine neue Netzfreigabe nötig.
- Warteschlange: unverändert; die Rückgabe (Text, Quellen, Tokens, Suchen,
  Request-ID) behält dieselbe Form.
- Quellen: Die Annotationen nennen nur die tatsächlich zitierten Stellen. Die
  bisherige Fundliste aus `groundingChunks` kann länger sein. Das ist mit einem
  echten Schlüssel zu prüfen, bevor wir umstellen.

## Nicht geprüft

- Kein Aufruf mit echtem Schlüssel (kein `GEMINI_API_KEY` in dieser Umgebung).
  Die Aussagen stammen aus der Dokumentation, nicht aus einem Test.
- Nicht geprüft: Verhalten bei Ratenlimits, Fehlern, langen Antworten und
  mehreren Suchschritten; tatsächliche Quellenzahl und -qualität.
- Nicht geprüft: Kosten und Rechte des Deep-Research-Agenten
  (`deep-research-preview-04-2026`). Er ist ein eigener Agent, kein Ersatz für
  unsere eine Suchanfrage, und bleibt eine spätere Option.

## Quellen

- [Interactions API](https://ai.google.dev/gemini-api/docs/interactions) – GA,
  Verhalten, Speicherung, Grenzen (gelesen 14.12.2026).
- [Migration zu Interactions](https://ai.google.dev/gemini-api/docs/migrate-to-interactions)
  – Anfrage, Antwort, Google Search, Annotationen (gelesen 14.12.2026).
- [Gemini-Preise](https://ai.google.dev/gemini-api/docs/pricing) – 3.8 Flash und
  Grounding (gelesen 14.12.2026).
- [#617](https://github.com/ploeffler/GhostWriter/issues/617),
  [#529](https://github.com/ploeffler/GhostWriter/issues/529),
  [#554](https://github.com/ploeffler/GhostWriter/issues/554),
  [#596](https://github.com/ploeffler/GhostWriter/issues/596).

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
