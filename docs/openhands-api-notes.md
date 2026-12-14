# OpenHands-API: Notizen für unsere Verwendung

Interne Notizen. Kein Handbuch für fremde Projekte, sondern das, was GhostWriter über die OpenHands-API wissen muss. Stand 14.12.2026.

Bezüge: #1126 (Stufe 1 in der App), #1143 (Stufe 2), #1052 (Chat in der Abschnittsseite), #1173 (Sandbox je Bibliothek), Q212, Q225, Q251 in #806.

## Wozu wir die API nutzen

1. **App-KI in der Web-App.** Die Einstellungen haben eine Gruppe „KI“ mit einem Abschnitt „OpenHands (Cloud)“. Die App startet dort eine Sitzung, beobachtet den Start und zeigt Status und Link. Der Chat selbst folgt in #1143.
2. **Delegation im Programm.** GW-CODEBOSS startet je Auftrag einen Thread (Worker) als eigene Sitzung mit frischem Kontext. GW-PLAN plant nur und startet nichts.
3. **Nachlesen.** Verlauf und Ereignisse einer Sitzung lesen, wenn ein Auftrag hängt oder ein Bericht fehlt.

## Anmeldung

| Ebene | Header | Wert |
|---|---|---|
| App-Server (Cloud) | `Authorization: Bearer …` | API-Schlüssel des Benutzers |
| Sandbox (Agent-Server) | `X-Session-API-Key: …` | Sitzungsschlüssel aus dem Sitzungsdatensatz |

Basis: `https://app.all-hands.dev`, V1-REST unter `/api/v1/...`.

**Regel bei uns:** Der Schlüssel liegt in der Web-App ausschließlich im Browser (`localStorage`, `gw.ki.openhands`), wird nie angezeigt, nie protokolliert und nie in ein Repository, einen Kommentar oder eine Doku geschrieben.

## Profile und Modellwahl

Im kostenlosen Kontingent stehen zwei Profile bereit: `Default` und `openhands_deepseek-v4-flash`. Die Wahl geschieht beim Start über `llm_profile`; ein eigener Anbieterschlüssel ist dafür nicht nötig. Das Profil gilt für die gestartete Sitzung und wird im laufenden Auftrag nicht ohne Freigabe gewechselt.

## Kontingent

`GET /api/v1/quota/status` nennt das verbleibende Kontingent. Im kostenlosen Stand sind es **20 Läufe am Tag**. Vor dem Start prüfen und bei erschöpftem Kontingent nicht weiter starten; jede Sitzung verbraucht Guthaben.

## Endpunkte, die wir benutzen

| Zweck | Aufruf |
|---|---|
| Schlüssel prüfen | `GET /api/v1/users/me` |
| Kontingent prüfen | `GET /api/v1/quota/status` |
| Sitzung starten | `POST /api/v1/app-conversations` |
| Nachricht senden | `POST /api/v1/app-conversations/{id}/send-message` |
| Nachricht für den nächsten Lauf ablegen | `POST /api/v1/conversations/{id}/pending-messages` |
| Startstatus abfragen | `GET /api/v1/app-conversations/start-tasks?ids=…` |
| Sitzung lesen | `GET /api/v1/app-conversations?ids=…` |
| Letzte Sitzungen | `GET /api/v1/app-conversations/search?limit=…` |
| Anzahl | `GET /api/v1/app-conversations/count` |
| Ereignisse | `GET /api/v1/conversation/{id}/events/search?limit=…` |
| Sandbox anlegen | `POST /api/v1/sandboxes` |
| Sandbox anhalten/fortsetzen | `POST /api/v1/sandboxes/{id}/pause` bzw. `/resume` |
| Sandbox verwerfen | `DELETE /api/v1/sandboxes/{id}` |
| Schlüssel je Sitzung oder Sandbox | `POST /api/v1/app-conversations/{id}/secrets` bzw. `POST /api/v1/sandboxes/{id}/settings/secrets` |
| Verlauf als ZIP | `GET /api/v1/app-conversations/{id}/download` |

## Nachrichtenformat

`content` ist immer eine **Liste von Textblöcken**, nie eine Zeichenkette. Eine Zeichenkette ergibt HTTP 422.

```json
{
  "initial_message": {
    "content": [{"type": "text", "text": "Auftrag …"}],
    "run": true
  }
}
```

Beim Weiterführen einer Sitzung gilt dasselbe:

```json
{
  "role": "user",
  "content": [{"type": "text", "text": "Bitte Abschnitt 3.2 prüfen."}],
  "run": true
}
```

`run: true` startet den Lauf sofort; `run: false` legt die Nachricht nur ab.

## Zwei Fallen

1. **Start ist asynchron.** `POST /api/v1/app-conversations` liefert oft eine **Start-Task** mit `id`. Die Sitzungskennung steht in `app_conversation_id`. Fehlt sie, über `start-tasks?ids=…` nachfragen. Wer die Start-Task-Kennung an `/download` gibt, bekommt 404.
2. **Ereignis-IDs sind UUIDs**, keine fortlaufenden Zahlen. Die Anzahl nie aus der letzten ID schätzen, sondern über `/events/count` oder das ZIP zählen.

## Sandbox je Bibliothek

Eine Bibliothek hat **eine Sandbox**; jeder Auftrag bekommt darin einen eigenen Ordner und Checkout. So können zwei Aufträge parallel laufen, ohne sich den Arbeitsbaum zu teilen.

- **Anker:** Die App merkt sich je Repository unter `gw.ki.openhands.anchor[repo]` die `conversation_id` der Anker-Sitzung, die `sandbox_id` und den Zeitpunkt.
- **Erste Sitzung:** Ohne Anker startet `POST /api/v1/app-conversations` die Sitzung normal und legt damit die Sandbox an.
- **Weitere Aufträge:** Mit Anker gehen `source_conversation_id` (Anker-Sitzung) und `sandbox_workspace: "new"` mit. `"same"` verwenden wir nicht, weil sich sonst alle Aufträge denselben Arbeitsbaum teilen.
- **Prüfen beim Öffnen eines Buchs:** Die App liest den Anker, holt den Sitzungsdatensatz und setzt eine pausierte Sandbox über `POST /api/v1/sandboxes/{id}/resume` fort. Fehlt die Sandbox, legt sie **nichts von selbst** an; das Anlegen ist ein eigener, bestätigter Schritt.
- **Anlegen:** `POST /api/v1/sandboxes` legt die Sandbox an, danach startet die Anker-Sitzung mit `sandbox_id`.
- **Pausieren und Verwerfen:** Beides geschieht von Hand über die Karte „Sandbox und Verbindungscheck“. Pausieren spart Ressourcen; Verwerfen löscht Sandbox und Anker.
- **Zustimmung:** Buchinhalte gehen an eine Fremd-Cloud. Ohne Zustimmung je Buch (`owner/repo#branch`) startet nichts, auch keine Sandbox.

## Chatten, sobald die Sandbox steht

Sobald der Start durch ist (`sandbox_status` und `execution_status` stehen, `session_api_key` liegt vor), geht der Chat über den App-Server:

```text
POST /api/v1/app-conversations/{conversation_id}/send-message
{ "role": "user", "content": [{"type": "text", "text": "…"}], "run": true }
```

Antworten und Werkzeugschritte liest man über `GET /api/v1/conversation/{conversation_id}/events/search`. Für Nachrichten, die erst beim nächsten Lauf dran sein sollen, gibt es `POST /api/v1/conversations/{conversation_id}/pending-messages`.

## Schlüssel ins Repository legen? Nein

Der Gedanke ist verständlich: Die Sandbox hat das Buch-Repository ohnehin ausgecheckt, ein Schlüssel darin wäre also ohne Übertragung da. Trotzdem ist das der schlechteste Weg.

- **Git vergisst nicht.** Ein einmal committeter Schlüssel steht in jeder künftigen Kopie: in jedem Klon, jedem Fork, jedem offenen PR und in jedem Archiv. Entfernen hilft nur mit Umschreiben der Historie.
- **Buch-Repositorys werden öffentlich.** Spätestens mit der Website oder einer öffentlichen Bibliothek steht der Schlüssel im Netz. Ein Fork kopiert ihn mit.
- **Er ist zu weit gefasst.** Ein Schlüssel im Repo gilt für alle, die das Repo lesen können – Mitarbeiter, Actions-Läufe, jeder Agent, der es auscheckt. Ein Schlüssel je Auftrag gilt nur für diesen einen Lauf.
- **Er lässt sich schlecht zurücknehmen.** Ein Schlüssel im Browser oder im Secret-Speicher ist in Sekunden gelöscht; einer in der Historie kostet einen Tag Arbeit.

**Was stattdessen:**

1. **Je Sitzung mitgeben.** `POST /api/v1/app-conversations` hat das Feld `secrets`. Die App nimmt den Schlüssel aus dem Browser, gibt ihn für diesen Lauf mit und behält ihn nicht.
2. **Secret-Speicher der Sandbox.** `POST /api/v1/app-conversations/{id}/secrets` bzw. `/api/v1/sandboxes/{id}/settings/secrets` – verschlüsselt, widerrufbar, nicht im Repository.
3. **Anbieter-Konfiguration der Bibliothek.** In `ai.yml` steht nur, **welcher** Anbieter und welches Modell gilt, nie der Schlüssel selbst. Der Wert kommt aus dem Secret-Speicher oder aus der Umgebung.

**Im Repository erlaubt ist nur der Name**, etwa `secrets: [FAL_KEY]` in `plugin.yml` – die Angabe, welche Schlüssel ein Plugin sehen darf. Der Wert bleibt draußen.

Nebenbei: Für Code-Sitzungen im Programm gilt dasselbe. Dort kommen die Geheimnisse aus der Umgebung der Sitzung, nie aus einer Datei im Repository.

## Ereignisse lesen

Ein Ereignis hat `id` (UUID), `timestamp`, `kind`, `source`. Wichtig für die Fehlersuche:

- `ActionEvent` (`source: agent`) – Werkzeugaufruf, mit `tool_call_id`.
- `ObservationEvent` (`source: environment`) – Ergebnis, mit `tool_call_id` und `action_id`.
- `MessageEvent` – Beiträge von Benutzer und Assistent.
- `ConversationStateUpdateEvent` – Zustandswechsel.

Zusammengehörige Aufrufe erkennt man an `ActionEvent.tool_call_id == ObservationEvent.tool_call_id` und `ObservationEvent.action_id == ActionEvent.id`. Fehlt eine Beobachtung, ist der Lauf dort stehen geblieben.

## Delegation: wie wir Threads starten

Eine Delegation ist eine eigene Sitzung mit frischem Kontext. Deshalb gilt:

1. **Auftrag in sich geschlossen schreiben.** Repository, Branch, Dateien, Grenzen, erwartetes Ergebnis.
2. Starten, Start-Task bis `READY` abwarten.
3. Über `app-conversations?ids=…` beobachten.
4. `conversation_ui_url` merken und weitergeben.

Unsere Startnachricht hat eine feste Form: „Code-Sitzung für ploeffler/GhostWriter. Auftrag: Coding-Queue #806, Qxxx. Lies den Issue samt letzter Übergabe und arbeite danach. Worker erlaubt für …“

## Grenzen, die wir uns selbst gesetzt haben

- **Höchstens fünf laufende Sitzungen.** Vor dem Start prüfen, wie viele `execution_status: running` sind.
- **Zustimmung je Buch.** Kein Manuskripttext verlässt das Gerät ohne ausdrückliche Bestätigung für dieses Buch.
- **Kosten sichtbar.** Vor dem Absenden Dauer- und Kostenhinweis; Kosten je Sitzung im Verlauf.
- **Link nur `conversation_ui_url`.** Nie `conversation_url` weitergeben – das ist die Sandbox-API, keine Seite für Menschen.
- **Kein Hintergrundlauf.** Die App bleibt offen; für große Bücher bleibt die Warteschlange der robuste Weg.
- **CORS:** `access-control-allow-origin: *` – der Aufruf aus dem Browser funktioniert ohne eigenen Server.

## Was wir nicht tun

- Keine Schlüssel in Dateien, Kommentaren, Issues oder Berichten.
- Keine Sitzung ohne Auftrag starten (kostet Geld und Sandbox).
- Kein Modell- oder Anbieterwechsel im laufenden Auftrag ohne Freigabe.
- Kein Merge, kein Tag, keine Veröffentlichung aus einer Sitzung heraus ohne Peters Wort.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
