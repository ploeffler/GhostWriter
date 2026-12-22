# OpenHands-API: Notizen für unsere Verwendung

Interne Notizen. Kein Handbuch für fremde Projekte, sondern das, was GhostWriter über die OpenHands-API wissen muss. Stand 22.12.2026.

Bezüge: [#1126](https://github.com/ploeffler/GhostWriter/issues/1126) (Stufe 1 in der App), [#1143](https://github.com/ploeffler/GhostWriter/issues/1143) (Stufe 2), [#1052](https://github.com/ploeffler/GhostWriter/issues/1052) (Chat in der Abschnittsseite), [#1174](https://github.com/ploeffler/GhostWriter/issues/1174) (diese Datei), Q212, Q225, Q251 in [#806](https://github.com/ploeffler/GhostWriter/issues/806).

## Wozu wir die API nutzen

1. **App-KI in der Web-App.** Die Einstellungen haben eine Gruppe „KI“ mit einem Abschnitt „OpenHands (Cloud)“. Die App startet dort eine Sitzung, beobachtet den Start und zeigt Status und Link. Der Chat führt die vorhandene Sitzung weiter (#1143).
2. **Delegation im Programm.** GW-CODEBOSS bleibt als dauerhafte Koordinationssitzung bestehen. Je Auftrag startet er einen Worker als eigene Sitzung mit eigener Sandbox und frischem Kontext; CODEBOSS entfernt **Konversation und Sandbox** des Workers erst, wenn alle Aufträge des Workers beendet, die Übergabe gesichert und kein Anschlussauftrag offen ist ([#1465](https://github.com/ploeffler/GhostWriter/issues/1465), siehe „Aufräumen nach dem Release“). GW-PLAN plant nur und startet nichts.
3. **Nachlesen.** Verlauf und Ereignisse einer Sitzung lesen, wenn ein Auftrag hängt oder ein Bericht fehlt.

## Anmeldung

| Ebene | Header | Wert |
|---|---|---|
| App-Server (Cloud) | `Authorization: Bearer …` | API-Schlüssel des Benutzers |
| Sandbox (Agent-Server) | `X-Session-API-Key: …` | Sitzungsschlüssel aus dem Sitzungsdatensatz |

Basis: `https://app.all-hands.dev`, V1-REST unter `/api/v1/...`.

**Regel bei uns:** Der OpenHands-Schlüssel für den App-Server liegt in der Web-App ausschließlich im Browser (`localStorage`, `gw.ki.openhands`), wird nie angezeigt, nie protokolliert und nie in ein Repository, einen Kommentar oder eine Doku geschrieben. Anbieterschlüssel der Modelle gehören nicht dazu; App-Aufträge nutzen `ai.yml` ohne `secrets`.

## Nachrichtenformat

`content` ist immer eine **Liste von Blöcken**, nie eine Zeichenkette. Eine Zeichenkette ergibt HTTP `422` (das war [#1179](https://github.com/ploeffler/GhostWriter/issues/1179)).

Beim Start über `initial_message` als Objekt:

```json
{"content":[{"type":"text","text":"…"}],"run":true}
```

In eine bestehende Sitzung senden über `POST /api/v1/app-conversations/{conversation_id}/send-message`:

```json
{"role":"user","content":[{"type":"text","text":"…"}],"run":true}
```

- `run: true` startet den Lauf sofort, `run: false` legt die Nachricht nur ab.
- Für Nachrichten, die erst beim nächsten Lauf dran sein sollen: `POST /api/v1/app-conversations/{conversation_id}/pending-messages`.
- Der Start braucht `selected_repository` und `selected_branch`; ohne geöffnetes Buch gibt es keinen Start ([#1178](https://github.com/ploeffler/GhostWriter/issues/1178)).

Antworten und Werkzeugschritte liest man über `GET /api/v1/conversation/{conversation_id}/events/search`.

### Antworten und Fehler beim Senden

| Status | Bedeutung | Verhalten |
|---|---|---|
| `200` | `{"success":true,"sandbox_status":"RUNNING","message":null}` | gesendet |
| `404` | Sitzung oder Sandbox fehlt | Anker verwerfen, neu verbinden |
| `409` | Sandbox nicht laufend oder Agent lehnt ab | `resume` versuchen, sonst melden |
| `410` | Sitzung archiviert | Verlauf lesen, neu anlegen |
| `422` | ungültige Anfrage (z. B. `content` als Zeichenkette) | Fehler beheben, nicht wiederholen |
| `502` | Agent nicht erreichbar | Wiederholen ist sicher |
| `503` | Sandbox im Fehlerzustand | melden, nicht wiederholen |
| `504` | Ausgang unklar | vor dem erneuten Senden die Ereignisse prüfen |

Voraussetzung ist eine Sandbox im Zustand `RUNNING`. Bei `PAUSED` zuerst `POST /api/v1/sandboxes/{sandbox_id}/resume`; bei `STARTING` warten.

## Modell und Anbieter

Modell und Anbieter kommen aus `ai.yml` (`ai.default_provider`, `ai.default_model`); der Start übergibt `llm_model` als `provider/model`. Kein Modell- oder Anbieterwechsel im laufenden Auftrag ohne Freigabe.

## Kontingent

`GET /api/v1/quota/status` nennt den Verbrauch. Das Kontingent liegt bei **20 Läufen am Tag**. Die App zeigt es in der Kopfzeile, bevor gesendet wird.

## Endpunkte, die wir benutzen

| Zweck | Aufruf |
|---|---|
| Schlüssel prüfen | `GET /api/v1/users/me` |
| Sitzung starten | `POST /api/v1/app-conversations` |
| Startstatus abfragen | `GET /api/v1/app-conversations/start-tasks?ids=…` |
| Sitzung lesen | `GET /api/v1/app-conversations?ids=…` |
| Letzte Sitzungen | `GET /api/v1/app-conversations/search?limit=…` |
| Anzahl | `GET /api/v1/app-conversations/count` |
| Nachricht senden | `POST /api/v1/app-conversations/{id}/send-message` |
| Nachricht zurücklegen | `POST /api/v1/app-conversations/{id}/pending-messages` |
| Sitzung löschen | `DELETE /api/v1/app-conversations/{id}` |
| Ereignisse | `GET /api/v1/conversation/{id}/events/search?limit=…` |
| Kontingent | `GET /api/v1/quota/status` |
| Sandbox anlegen | `POST /api/v1/sandboxes` |
| Sandbox anhalten/fortsetzen | `POST /api/v1/sandboxes/{id}/pause` bzw. `/resume` |
| Sandbox löschen | `DELETE /api/v1/sandboxes/{id}` |
| Verlauf als ZIP | `GET /api/v1/app-conversations/{id}/download` |

## Sandbox je Bibliothek

**Löschen einer Sitzung räumt den Arbeitsordner nicht ab (#1509, Konto-Vorprüfung V3, 19.12.2026):** `DELETE /api/v1/app-conversations/{id}` antwortet mit `{"success":true}`, danach liefert `?ids=<id>` `null` – der Datensatz ist weg. Der Ordner der Sitzung bleibt in der Sandbox: bei `sandbox_workspace: "new"` ist das `/workspace/project/<Sitzungs-ID>` samt Dateien, bei `"same"` der geteilte Ordner (dort bleibt ohnehin alles). Nachgemessen: nach dem Löschen lagen Ordner und Datei unverändert da (132 KB). Die Sandbox selbst trägt den Rest, bis sie mit `DELETE /api/v1/sandboxes/{id}` oder über „Neu initialisieren“ abgeräumt wird. Aus dem Browser ist der Ordner nicht zu entfernen: dafür bräuchte es den Sitzungsschlüssel am Agent-Server, und der gehört nicht in den Browser (siehe unten).

**Zwei Sitzungen im selben Ordner schreiben sich ins Gehege (#1581, V3, 19.12.2026, belegt):** Mit `source_conversation_id` + `sandbox_workspace: "same"` arbeiten beide Sitzungen im selben Ordner (`pwd` = `/workspace/project`, derselbe Host). Es gibt keine Sperre: gleichzeitiges Lesen-Ändern-Schreiben derselben Datei verlor die Hälfte der Schreibvorgänge (Endstand 12 statt 24), und zwei gleichzeitige `git add`/`git commit` scheiterten in **beiden** Sitzungen mit `fatal: Unable to create '.git/index.lock'`. Wer `same` nutzt, braucht die Regel „ein Schreiber je Ordner“ und serialisierte Git-Aufrufe.

**Zahl der Sitzungen je Sandbox (#1581, V3, belegt):** 22 Sitzungen auf einer Sandbox wurden ohne Fehler angenommen (je rund 20 s Start). Im Leerlauf kostet eine Sitzung wenige MB (2,1 GB von 16 GB bei 22 Sitzungen, ein `openhands-agent`-Prozess). Eine harte Grenze war bis 22 nicht zu sehen und steht in keiner der beiden OpenAPI-Beschreibungen; die Grenze ist die Platte, weil `new` je Sitzung einen eigenen Checkout anlegt (#1505).

Eine Sandbox trägt mehrere Sitzungen. Der Sitzungsdatensatz führt `sandbox_id`, `parent_conversation_id` und `sub_conversation_ids`; Sitzungen bilden einen Baum auf einer Sandbox. `POST /api/v1/app-conversations` nimmt optional `sandbox_id` und `sandbox_workspace` (`new`/`same`).

**Unsere Regel:**

| Fall | Sandbox |
|---|---|
| App-Sitzungen in der Web-App, nacheinander (Kette, z. B. Q240 → Q241 → Q242) | eine Sandbox je Bibliothek, Sitzungen mit `sandbox_id` darauf |
| App-Sitzungen, parallel (Wellen mit zwei bis fünf Aufträgen) | eine Sandbox je Thread |
| Reine Lese- oder Doku-Aufträge in der App | eine Sandbox je Bibliothek genügt |
| `GW-CODEBOSS` (Koordination) | eine dauerhafte Sitzung/Sandbox; bleibt bestehen |
| Worker je Auftrag (auch Doku-Worker) | eigene Sandbox, nie mit anderen Workern geteilt; Konversation und Sandbox löschen, sobald alle Aufträge beendet, die Übergabe gesichert und kein Anschlussauftrag offen ist |

Die Sandbox ist der teure Teil, die Sitzung darauf billig. Die Bibliotheks- und Kettenwiederverwendung oben gilt nur für App-Sitzungen. Sind alle Aufträge eines Workers beendet, die Übergabe gesichert und kein Anschlussauftrag offen, entfernt CODEBOSS (nicht der Worker selbst) dessen **Konversation und Sandbox** – `DELETE /api/v1/app-conversations/{id}` und `DELETE /api/v1/sandboxes/{id}` –, statt sie nur zu pausieren (Ablauf: „Aufräumen nach dem Release“). Eine pausierte Worker-Sandbox ist nur ein Notfall. Schläft ein Worker ein, startet CODEBOSS ihn neu oder verwirft ihn; kein anderer Worker wartet darauf. Die Zahl laufender Sitzungen im Blick behalten.

**In der App:** Der Anker je `repo#branch` steht unter `gw.ki.openhands.anchor[repo]` mit `{conversation_id, sandbox_id, at}`. Der Chat hängt sich an diese Sitzung (`conversation_id`) und startet **keine** neue. Seit #1509 (Wahl F2 A) nutzen Buchsitzungen wie die Figurengespräche `sandbox_workspace: "same"`; damit gilt die Regel „ein Schreiber je Ordner“ (oben). Eine seit 14 Tagen unbenutzte Sandbox baut die App beim nächsten Start nach Rückfrage neu auf (F2 C). Es gibt kein automatisches Anlegen.

**Koordinationsregel (kein App-Verhalten):** Das Löschen der Worker-Sandboxes macht CODEBOSS von Hand nach der oben genannten Bedingung; es gibt dafür weder eine Löschautomatik noch Heartbeat oder Watchdog.

## Aufräumen nach dem Release: Konversation und Sandbox (#1465)

Nach dem Release bleiben die Rollen-Sitzungen sonst stehen (teils `PAUSED`, teils `MISSING`), und die Liste zeigt nicht mehr, welche Sitzung noch gebraucht wird. GW-CODEBOSS räumt deshalb auf, sobald der Release durch ist:

1. **Voraussetzung ist die gesicherte Übergabe.** Branch und PR genannt, Prüfbericht im PR, Stand und nächster Schritt im Issue – und kein Anschlussauftrag offen. Fehlt eines, wird nicht gelöscht.
2. **Sitzungen über Tags finden, nicht über den Titel.** Die App setzt beim Start Tags über den Agent-Ressourcenpfad (`release=<Version>`, `rolle=<Rolle>`, `auftrag=…`, `buch=…`; #1734, `apps/web/openhands-tags-web.js`). `GET /api/v1/app-conversations/search?limit=…` listet die Sitzungen; die Tags stehen am Agent-Datensatz (`GET {conversation_url}/api/conversations/{id}` mit `X-Session-API-Key`). Betroffen sind GW-CODE, GW-CODE-2, GW-CODE-3, GW-CODE-4, GW-CODE-5, GW-AGENT und GW-MERGE; GW-PLAN nach seiner Übergabe. **GW-CODEBOSS selbst bleibt.**
3. **Löschen, in dieser Reihenfolge:** `DELETE /api/v1/app-conversations/{id}` (Antwort `{"success":true}`, entfernt den Sitzungsdatensatz) und danach `DELETE /api/v1/sandboxes/{sandbox_id}` für die Sandbox des Workers. Beides gehört zusammen: Das Löschen der Konversation allein lässt die Sandbox samt Arbeitsordner stehen (#1509, unten gemessen).
4. **Ergebnis prüfen:** `GET /api/v1/app-conversations?ids=<id>` muss `null` liefern. Bleibt die Kennung stehen oder antwortet der Aufruf mit `404`/`403`, wird das **gemeldet und nicht wiederholt** – kein zweiter Löschversuch, kein stilles Weitergehen.
5. **Danach zeigt die Statusseite nur noch GW-CODEBOSS.** Die Buchsitzungen der Web-App sind davon nicht betroffen; alte Buchgespräche räumt die App selbst nach Frist auf (#1509, „Gespräche aufräumen“).

Grenze: Der Arbeitsordner einer Sitzung liegt in der Sandbox und verschwindet erst mit ihr (#1509). Wer nur die Konversation löscht, spart also nichts an Platte; deshalb gehören beide Aufrufe in denselben Aufräumschritt.

## Prüfen und Anlegen beim Verbinden mit dem Buch

Sobald die App ein Bibliotheks-Repository verbunden hat, prüft sie die Sandbox, ohne auf einen Auftrag zu warten:

1. Anker je `repo#branch` aus dem Speicher lesen.
2. `GET /api/v1/app-conversations?ids=<Anker>` → `sandbox_status`; `paused` → `resume`, `running` → nichts tun, unbekannt (`404`) oder `410` → keine Sandbox.
3. Keine Sandbox → **Modal** (Buch, Branch, Modell, Kosten, „Inhalte gehen an OpenHands Cloud“) mit „Sandbox anlegen“ (`POST /api/v1/sandboxes`, optional `sandbox_spec_id`) und „Später“.
4. Eine vorhandene Sitzung wird zum **Anker übernommen**: ihre `sandbox_id` wird gespeichert, der Chat läuft dort weiter. Keine zweite Sitzung, kein Verlust des Verlaufs.
5. Gehört die Sitzung zu einer verschwundenen Sandbox, bleibt der Verlauf lesbar; die App sagt es und legt mit Zustimmung neu an.

## Sandbox während der Arbeit wach halten (#1507)

Die Plattform pausiert eine Sandbox, wenn `idle_time` den Wert `runtime_idle_timeout_seconds` erreicht (laut Doku etwa 1200 s, also 20 Minuten). Danach kostet der nächste Zugriff über 40 Sekunden: Sandbox fortsetzen, Konversation starten, Checkout.

- **Was als Aktivität zählt:** Arbeit am Agent-Server (Dateioperationen, Agentenschritte, Heartbeat). Ein reiner Zustandsabruf (`GET /api/v1/sandboxes`, `GET /server_info`) setzt den Zähler **nicht** zurück.
- **Vorwärmen (in der App umgesetzt):** `apps/web/vorwaermen-web.js` prüft bei Rückkehr in den Tab und bei der ersten Eingabe nach fünf Minuten Pause den Zustand. `PAUSED` → `POST /api/v1/sandboxes/{id}/resume` im Hintergrund; `MISSING` → nur Hinweis „Neu initialisieren“, nichts anlegen. Höchstens ein Lauf je Minute, nur mit Schlüssel, Bibliothekszustimmung und offenem Buch.
- **Befehl am Agent-Server (belegt, Handprobe 20.12.2026):** `POST {conversation_url}/bash/execute_bash_command` mit Kopfzeile `X-Session-API-Key: <session_api_key>` und Rumpf `{"command": "...", "timeout": 60}`. `conversation_url` endet bereits auf `/api` – ein zusätzliches `/api/bash/...` oder der App-Host selbst liefert `404`. Beide Werte stehen in `GET /api/v1/app-conversations?ids=<Kennung>`; sie sind nur gesetzt, solange die Laufzeit steht. Antwort ist ein `BashOutput` mit `stdout`, `stderr`, `exit_code`. Ein solcher Befehl zählt als Aktivität, ohne LLM-Lauf und ohne neuen Sandbox-Start – damit ist der Heartbeat aus #1545 technisch möglich, aber noch nicht eingebaut.

## Arbeitsordner und Buch-Branch (#1581, Handprobe 20.12.2026)

`selected_branch` wirkt **nur beim ersten Anlegen** eines Arbeitsordners. Eine zweite Sitzung mit `sandbox_workspace: "same"` erbt den vorhandenen Ordner samt Branch; ein abweichendes `selected_branch` wird stillschweigend ignoriert. Gemessen in einer frischen Sandbox mit `ploeffler/gw-test`:

| Sitzung | Vorgabe | Ordner danach |
|---|---|---|
| erste Sitzung | `selected_branch: buch/krimi` | `buch/krimi` @ `18cbac8` |
| zweite Sitzung, `same` | `selected_branch: buch/der-balkon-gegenueber` | weiterhin `buch/krimi` @ `18cbac8` |
| Bibliotheks-Anker ohne Branch | – | Arbeitsbranch `openhands-workspace-…` (vom Standardbranch) |

Folge für den Buch-Anker: der Ordner trägt den Branch, mit dem er zuerst angelegt wurde, nicht den des offenen Buchs. Deshalb steht im Kontextpaket die Anweisung `git fetch origin && git checkout <Branch>`; nach dem ersten Senden steht der Ordner damit nachweislich auf `buch/krimi` @ `18cbac8`. In derselben Sandbox gibt es genau einen Ordner (`/workspace/project/<repo>`), kein zweiter Checkout entsteht.

## Zwei Fallen

1. **Start ist asynchron.** `POST /api/v1/app-conversations` liefert oft eine **Start-Task** mit `id`. Die Sitzungskennung steht in `app_conversation_id`. Fehlt sie, über `start-tasks?ids=…` nachfragen. Wer die Start-Task-Kennung an `/download` gibt, bekommt `404`.
2. **Ereignis-IDs sind UUIDs**, keine fortlaufenden Zahlen. Die Anzahl nie aus der letzten ID schätzen, sondern über `/events/count` oder das ZIP zählen.

## Ereignisse lesen

Ein Ereignis hat `id` (UUID), `timestamp`, `kind`, `source`. Wichtig für die Fehlersuche:

- `ActionEvent` (`source: agent`) – Werkzeugaufruf, mit `tool_call_id`.
- `ObservationEvent` (`source: environment`) – Ergebnis, mit `tool_call_id` und `action_id`.
- `MessageEvent` – Beiträge von Benutzer und Assistent.
- `ConversationStateUpdateEvent` – Zustandswechsel.
- `ConversationErrorEvent` – Abbruch, z. B. ein abgelaufener Modellschlüssel. Nicht als Sende-Fehler anzeigen.

Zusammengehörige Aufrufe erkennt man an `ActionEvent.tool_call_id == ObservationEvent.tool_call_id` und `ObservationEvent.action_id == ActionEvent.id`. Fehlt eine Beobachtung, ist der Lauf dort stehen geblieben.

## Grenzen, die wir uns selbst gesetzt haben

- **Höchstens fünf laufende Sitzungen.** Vor dem Start prüfen, wie viele `execution_status: running` sind.
- **Zustimmung der Bibliothek, Widerspruch je Buch.** Kein Manuskripttext verlässt das Gerät ohne Zustimmung in `ai.yml` (`cloud_consent.granted: true`); ein Buch kann mit `cloud_consent: false` in `ghostwriter.yml` widersprechen. Der Haken steht seit 1.9.21 im geöffneten Buch (Bucheinstellungen › Cloud-Übertragung (Buch)); ohne geöffnetes Buch gibt es keinen Haken, und ohne Schreibrecht bleibt die Gerätezustimmung als Rückfallebene.
- **Kosten sichtbar.** Vor dem Absenden Dauer- und Kostenhinweis; Kosten je Sitzung im Verlauf.
- **Link nur `conversation_ui_url`.** Nie `conversation_url` weitergeben – das ist die Sandbox-API, keine Seite für Menschen.
- **Kein Hintergrundlauf.** Die App bleibt offen; für große Bücher bleibt die Warteschlange der robuste Weg.
- **CORS:** `access-control-allow-origin: *` – der Aufruf aus dem Browser funktioniert ohne eigenen Server.

## Delegation: wie wir Threads starten

Eine Delegation ist eine eigene Sitzung mit frischem Kontext. Deshalb gilt:

1. **Auftrag in sich geschlossen schreiben.** Repository, Branch, Dateien, Grenzen, erwartetes Ergebnis.
2. Starten, Start-Task bis `READY` abwarten.
3. Über `app-conversations?ids=…` beobachten.
4. `conversation_ui_url` merken und weitergeben.

Unsere Startnachricht hat eine feste Form: „Code-Sitzung für ploeffler/GhostWriter. Auftrag: Coding-Queue #806, Qxxx. Lies den Issue samt letzter Übergabe und arbeite danach. Worker erlaubt für …“

## Schlüssel und Secrets

- In der PWA liegt der OpenHands-Schlüssel im Browser wie das Repo-Token (`gw.ki.openhands`).
- App-Aufträge senden **keine** `secrets`; Modell und Anbieter kommen aus `ai.yml` (`llm_model` als `provider/model`). `gw.ki.keys` ist für andere KI-Dienste da und wird von OpenHands nicht gelesen.
- Für andere Plugins steht im Repository **nur der Secret-Name**, z. B. `secrets: [FAL_KEY]`. Nie der Wert.
- Der Sandbox-Schlüssel (`X-Session-API-Key`) gehört nicht in den Browser; der App-Endpunkt nutzt den vorhandenen Bearer-Schlüssel.

## Was wir nicht tun

- Keine Schlüssel in Dateien, Kommentaren, Issues oder Berichten.
- Keine Sitzung ohne Auftrag starten (kostet Geld und Sandbox).
- Kein Modell- oder Anbieterwechsel im laufenden Auftrag ohne Freigabe.
- Kein Merge, kein Tag, keine Veröffentlichung aus einer Sitzung heraus ohne Peters Wort.
- Kein `sender_conversation_id` bei einer Nachricht an eine andere Sitzung – die fremde Sandbox lehnt das mit `422` ab. Den Absender in den Text schreiben („von GW-CODEBOSS“).

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
