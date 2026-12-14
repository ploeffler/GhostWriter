# Eigene Web-App in Google AI Studio (#667)

Die GhostWriter-Web-App ist statisch: `apps/web/index.html` läuft im Browser, ohne eigenen Server, und spricht über die GitHub-REST-Schnittstelle mit einem Fine-grained Token. Google AI Studio kann ein GitHub-Repository importieren und daraus eine persönliche Web-App bauen. Diese Anleitung beschreibt den Import, die persönlichen Anpassungen und den Abgleich mit Updates. Der Import und der Gemini-Chat werden von Peter an einem echten Repository geprüft; die automatisierten Tests decken nur die Vorlagen und Regeln ab.

## Voraussetzungen

- Ein GitHub-Konto mit einer Kopie (Fork) des GhostWriter-Repositorys oder einer Bibliothek, die die Web-App enthält.
- Die App bleibt importierbar: `apps/web/index.html` ist der fertige Bau, es gibt keinen Server und keinen Bauschritt, den AI Studio nachvollziehen muss. `apps/web/index.src.html` und `apps/web/build.py` sind die Quellen; wer die App ändert, baut `index.html` mit `python3 apps/web/build.py` neu.
- Ein Fine-grained GitHub-Token für das Buch-Repository mit den Rechten, die die App ohnehin braucht. Der Token bleibt im Browser; er gehört nicht in das Repository und nicht in AI Studio-Dateien.

## Import aus GitHub

1. Öffne [Google AI Studio](https://aistudio.google.com/) und dort **Build**.
2. Wähle **Import from GitHub** und verbinde das Konto, dem das Repository gehört.
3. Wähle Repository und Branch. Für eine persönliche Kopie ist ein eigener Branch oder ein Fork sinnvoll, damit Änderungen nicht direkt auf `main` landen.
4. Trage als Startdatei `apps/web/index.html` ein. Die App braucht keinen Build und keinen Server.
5. Öffne `apps/web/AGENTS.md` und `AGENTS.md`. Der AI-Studio-Agent liest daraus, was er anpassen darf und was nicht. Die Regeln des Hauptrepositorys gehen vor.
6. Prüfe die Vorschau. Die App verbindet sich erst nach Eingabe des GitHub-Tokens und der Auswahl des Repositorys mit GitHub.

## Persönliche Anpassungen

Persönliche Dateien liegen unter `apps/web/personal/` und werden von Updates aus dem Hauptrepository nicht überschrieben. Die App lädt `personal/personal.css` und `personal/personal.js` beim Start; dort können Aussehen und ein Chat-Adapter ergänzt werden. Dorthin gehören Aussehen, Startansicht, eigene Kurzbefehle und ein Gemini-Chat-Adapter. Nicht dorthin gehören Token, Schlüssel, Buchinhalte, Datenformate und Änderungen an Speichern, Git, Freigaben oder Rechten.

Der Gemini-Chat ist eine Funktion der AI-Studio-Laufzeit, nicht der normalen GitHub-Page-Fassung. Schlüssel und Kontingent kommen von AI Studio bzw. vom Google-Konto. Trage keinen Gemini-Schlüssel in das Repository, in den Browser-Speicher oder in Logs ein. Der GitHub-Token der App bleibt davon getrennt und geht nur an `api.github.com`.

## Updates aus dem Hauptrepository

AI Studio kann den Stand des GitHub-Repositorys erneut einlesen. Halte die Programmdateien unverändert und persönliche Anpassungen getrennt, dann bleibt der Abgleich konfliktarm. Änderungen an Programmdateien gehen beim nächsten Update verloren; wenn eine nötig ist, gehört sie als Vorschlag ins Hauptrepository, nicht in die persönliche Kopie.

## Grenzen

- Die AI-Studio-Fassung ist eine persönliche Kopie, kein offizieller Client und kein Ersatz für die GitHub-Page-Fassung.
- Die App speichert weiterhin über GitHub; AI Studio ersetzt weder Freigaben noch Rechte oder die Datenformate.
- Der Gemini-Chat läuft nur in der AI-Studio-Laufzeit. Die normale Web-App bleibt ohne diesen Anbieter.
- Die Abnahme „Peter importiert die App, der Gemini-Chat läuft, ein Update kommt ohne Konflikt an“ ist eine Handprüfung und noch offen.

## Dateien

- `apps/web/AGENTS.md` – Regeln für den AI-Studio-Agenten (de/en).
- `apps/web/personal/README.md` – Ablage für persönliche Dateien.
- `apps/web/README.md` – Aufbau und Betrieb der Web-App.
- `docs/CHAT-APPS.md` – Chat-Anbindungen und ihre Grenzen.

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
