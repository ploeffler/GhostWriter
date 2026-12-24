# Handprotokolle 2.0.0

Handprüfungen für Peter zum Release 2.0.0. Dieses Dokument erteilt keine Freigabe und meldet **nichts als bestanden**: Jede Zeile bleibt ⏳, bis ein Beleg mit Datum eingetragen ist. Die automatischen Prüfungen stehen mit ihren tatsächlichen Ergebnissen im Release-PR.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

**Grenzen für alle Protokolle:** keine Buchinhalte und keine Secrets in Belegen oder Protokollen; Schlüssel nur im Aufruf, nie im Text, in Screenshots oder in Logs. Nur neutrale Testdaten oder eigene Fixtures; fremde Bibliotheken nur lesend. Ein ausgefülltes Feld braucht Datum und Nachweis (Statuscode, Messwert, Screenshot-Name oder Dateipfad).

## 1. Heartbeat der Sandbox (#1545)

**Ziel:** Belegen, dass ein harmloser Befehl über den Agent-Server `idle_time` zurücksetzt, und die Antwortform für die App festhalten. Der Zustandsabruf allein zählt nicht als Aktivität; die technische Möglichkeit ist in [OpenHands-API: Notizen](openhands-api-notes.md#sandbox-während-der-arbeit-wach-halten-1507) beschrieben, eingebaut ist der Heartbeat noch nicht.

**Voraussetzung:** eine laufende Sitzung mit Anker, `conversation_url` und `session_api_key` aus `GET /api/v1/app-conversations?ids=<Kennung>`.

| Schritt | Aufruf | Notieren |
|---|---|---|
| 1. Zustand lesen | `GET /api/v1/app-conversations?ids=<Kennung>` | `sandbox_status`, `conversation_url` (Schlüssel nur verwenden, nicht notieren) |
| 2. Ausgangswert | `GET /api/v1/sandboxes/<sandbox_id>` | `idle_time`, `runtime_idle_timeout_seconds` |
| 3. Befehl senden | `POST <conversation_url>/bash/execute_bash_command`, Kopfzeile `X-Session-API-Key`, Rumpf `{"command":"true","timeout":60}` | Statuscode und Antwortform (`stdout`, `stderr`, `exit_code`) |
| 4. Erneut ablesen | wie Schritt 2 | `idle_time` nach dem Befehl |
| 5. Festhalten | [OpenHands-API: Notizen](openhands-api-notes.md) ergänzen | Datum, Antwortform, Messwerte, Abweichungen |

**Erwartung:** `idle_time` in Schritt 4 ist kleiner als in Schritt 2, der Zähler wurde also zurückgesetzt. Weicht die Antwortform ab (anderer Pfad, anderer Rumpf, `404`), den tatsächlichen Aufruf notieren; die Notizen gelten dann als korrigiert.

| Belegfeld | Eintrag |
|---|---|
| Datum | ⏳ |
| Konto (nur Kennung) | ⏳ |
| Sandbox-ID (gekürzt) | ⏳ |
| `idle_time` vor / nach (s) | ⏳ |
| Statuscode und Antwortform | ⏳ |
| Ergebnis | ⏳ |

**Grenzen:** kein neuer Sandbox-Start, kein LLM-Lauf, kein Schlüssel außerhalb des Aufrufs. Ein Heartbeat läuft später nur bei sichtbarem Tab und aktivem Anker.

## 2. Offline-Arbeit auf echten Geräten (#1358)

**Ziel:** Die vorhandene Offline-Arbeit auf tatsächlich verfügbaren Geräten prüfen. Chromium-Emulation zählt nicht als Safari oder iOS; nicht verfügbare Geräte werden ausdrücklich „nicht durchgeführt“, nicht geschätzt.

| Gerät | Browser bzw. PWA | Version und Baukennung | Konto | Datum | Beleg | Ergebnis |
|---|---|---|---|---|---|---|
| Desktop Chrome | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |
| Desktop Firefox | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |
| Desktop Safari | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |
| Android, Chrome | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |
| Android, PWA | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |
| iOS, Safari | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |
| iOS, PWA | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |

Je Gerät diese Fälle durchgehen:

| # | Fall | Ergebnis |
|---|---|---|
| 1 | Online öffnen, lokalen Bestand laden | ⏳ |
| 2 | Flugmodus einschalten | ⏳ |
| 3 | Text lokal speichern | ⏳ |
| 4 | PWA schließen und neu starten | ⏳ |
| 5 | Geänderten Text wiederfinden | ⏳ |
| 6 | Lokale Änderung ist klar sichtbar | ⏳ |
| 7 | Wieder online, Abgleich läuft | ⏳ |
| 8 | Unveränderte Datei: kein Konflikt | ⏳ |
| 9 | Anderweitig geänderte Datei: Konflikt ohne Verlust | ⏳ |
| 10 | Unterschiedliche Konten getrennt | ⏳ |
| 11 | Speicherwarnung und Persistenz | ⏳ |
| 12 | Externe Aktionen offline gesperrt, mit Erklärung | ⏳ |

**Beleg:** je Gerät und Fall Datum, Kurzbeobachtung und ein Nachweis (Screenshot-Name oder Notiz). Fehlt ein Gerät, bleibt die Zeile „nicht durchgeführt“ und das Issue offen.

## 3. Messung am Samsung A52s (#1110, #1366)

**Ziel:** Messwerte für die drei Kandidaten der Mini-Stufe. Zwei Einschränkungen aus #1366 gelten dabei: Die Zahl „Token pro Sekunde“ der Messseite ist ohne die Zahl der erzeugten Token ein Artefakt und wird hier nur mit Tokenzahl eingetragen; „0 von 25“ Werkzeugaufrufen ist ohne die Roh-Antwort nicht als Modellqualität deutbar, weil die Probelauf-Aufgaben alle Werkzeugaufrufe sind.

**Voraussetzung:** App-Version und Baukennung notiert, freier Speicher notiert (beim A52s etwa 1,3 GB).

| Kandidat | Gewichte | Start gelungen | Ladezeit | Zeit bis 1. Token | Erzeugte Token | tok/s (nur mit Tokenzahl) | Arbeitsspeicher | Werkzeugaufrufe von 25 | Roh-Antwort gesichert | Ergebnis |
|---|---|---|---|---|---|---|---|---|---|---|
| Qwen3.5 0.8B | 469 MB | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |
| LFM2 700M | 496 MB | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |
| Qwen2.5 0.5B | 483 MB | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ |

| Belegfeld | Eintrag |
|---|---|
| Datum, App-Version und Baukennung | ⏳ |
| Freier Speicher vor dem Start | ⏳ |
| Startbedarf je Kandidat | ⏳ |
| Beobachtung zur Roh-Antwort (Format, abgeschnitten?) | ⏳ |
| Entscheidung von Peter (aufnehmen oder beim Hinweis bleiben) | ⏳ |

**Grenzen:** Ohne Messwerte wird nichts in `apps/web/modelle.json` aufgenommen; Qwen2.5 0.5B bleibt bis zum Nachweis der Puffergröße gesperrt. Die Entscheidung trifft Peter.

## 4. Gesprächsansicht und Serienwissen in den Chat-Clients (#431, #1624)

**Ziel:** Die Abnahme D05 in den tatsächlich genutzten Chat-Clients. Wo ein Client keine nativen Elemente unterstützt, ist die Textausgabe das erwartete Ergebnis und kein Fehler.

| Client | Version | Fall | Ergebnis | Beleg |
|---|---|---|---|---|
| Claude | ⏳ | Gesprächsansicht: Verlauf, Profilbild, nichts vorangehakt | ⏳ | ⏳ |
| Claude | ⏳ | Übernahme ins Profil nur nach ausdrücklicher Erlaubnis | ⏳ | ⏳ |
| ChatGPT | ⏳ | Gesprächsansicht oder Textausgabe mit denselben Angaben | ⏳ | ⏳ |
| ChatGPT | ⏳ | Übernahme ins Profil nur nach ausdrücklicher Erlaubnis | ⏳ | ⏳ |
| Codex | ⏳ | Gesprächsansicht oder Textausgabe mit denselben Angaben | ⏳ | ⏳ |
| Codex | ⏳ | Übernahme ins Profil nur nach ausdrücklicher Erlaubnis | ⏳ | ⏳ |
| Open WebUI | ⏳ | Gesprächsansicht oder Textausgabe mit denselben Angaben | ⏳ | ⏳ |
| Open WebUI | ⏳ | Übernahme ins Profil nur nach ausdrücklicher Erlaubnis | ⏳ | ⏳ |

Serienwissen (#1624) je Client einmal:

| Client | Fall | Ergebnis | Beleg |
|---|---|---|---|
| ⏳ | `series_knowledge` an einer Figur setzen | ⏳ | ⏳ |
| ⏳ | Gespräch mit `--figure`: gesperrte Abschnitte werden nicht geladen und nicht genannt | ⏳ | ⏳ |

## 5. Übersicht

| Protokoll | Issue | Stand |
|---|---|---|
| Heartbeat der Sandbox | #1545 | ⏳ offen |
| Offline-Arbeit auf echten Geräten | #1358 | ⏳ offen |
| Messung am Samsung A52s | #1110, #1366 | ⏳ offen |
| Gesprächsansicht und Serienwissen | #431, #1624 | ⏳ offen |

Erst ein ausgefülltes Belegfeld mit Datum und Nachweis zählt als Abnahme. Offene Zeilen bleiben offen, auch wenn die automatischen Prüfungen grün sind; das Issue bleibt bis zur Abnahme offen.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
