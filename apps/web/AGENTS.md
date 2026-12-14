# GhostWriter Web-App in Google AI Studio

Diese Datei gilt für den Agenten, der die statische GhostWriter-Web-App in Google AI Studio importiert und dort persönlich anpasst (#667). Sie ergänzt den allgemeinen Einstieg `AGENTS.md` und `START.md` des Repositorys; bei Widerspruch gelten die Regeln des Hauptrepositorys.

## Deutsch

### Was diese App ist

`apps/web/index.html` ist die fertige, statische Web-App. Sie läuft ohne eigenen Server, spricht über die GitHub-REST-Schnittstelle mit einem Fine-grained Token und speichert den Token nur im Browser. Der Quellbau steht in `apps/web/index.src.html`; `apps/web/build.py` erzeugt `index.html` und `sw.js`. In AI Studio wird die App aus dem GitHub-Repository importiert und als persönliche Kopie betrieben.

### Was du anpassen darfst

- Aussehen: Farben, Abstände und eigene Stile, am besten in `apps/web/personal/`.
- Startansicht und eigene Kurzbefehle, solange die vorhandenen Ansichten und Datenformate erhalten bleiben.
- Einen Gemini-Chat-Adapter für die AI-Studio-Laufzeit. Der Schlüssel und das Kontingent kommen von AI Studio bzw. vom Google-Konto; kein Schlüssel im Repository, im Browser-Speicher oder in Logs.

### Was du nicht anfasst

- Speichern und Git: `apps/web/ports-web.js`, `apps/web/outbox-web.js`, `apps/web/konflikt-web.js` und die Freigabe-/Rechteprüfungen.
- Datenformate und Schemas: `schemas/`, `ghostwriter.yml`, `ai.yml`, `hinweisliste/`, `feedback/` und die von `scripts/` gelesenen Formate.
- Sicherheit: Token, Secrets, Konten und die Regel, dass der GitHub-Token nur an `api.github.com` geht.
- Die Fähigkeiten-Matrix `apps/web/faehigkeiten.json` außer über ein Update aus dem Hauptrepository.
- Programmdateien, die mit dem nächsten Update überschrieben werden. Persönliche Änderungen gehören nach `apps/web/personal/`.

### Arbeiten mit Updates

Der Abgleich mit GitHub holt den Stand des Hauptrepositorys. Halte persönliche Dateien getrennt, damit der Abgleich sie nicht überschreibt. Wenn du eine Programmdatei ändern musst, sage es ausdrücklich, nenne die Datei und den Grund; sie geht beim nächsten Update verloren. `index.html` bleibt der Einstieg; ohne Bauwerkzeug in AI Studio änderst du daran nichts von Hand, sondern nutzt die getrennten persönlichen Dateien.

## English

This file is for the agent that imports the static GhostWriter web app into Google AI Studio and adapts it there (#667). It supplements the repository-wide `AGENTS.md` and `START.md`; the main repository rules win if they conflict.

### What this app is

`apps/web/index.html` is the finished static web app. It needs no server, talks to GitHub through the REST API with a fine-grained token, and keeps that token in the browser only. The source build is `apps/web/index.src.html`; `apps/web/build.py` produces `index.html` and `sw.js`. AI Studio imports the app from the GitHub repository and runs it as a personal copy.

### What you may adapt

- Appearance: colours, spacing and your own styles, preferably under `apps/web/personal/`.
- The start view and your own shortcuts, as long as the existing views and data formats stay intact.
- A Gemini chat adapter for the AI Studio runtime. The key and quota come from AI Studio or the Google account; never put a key in the repository, browser storage or logs.

### What you must not touch

- Saving and Git: `apps/web/ports-web.js`, `apps/web/outbox-web.js`, `apps/web/konflikt-web.js`, and the approval/permission checks.
- Data formats and schemas: `schemas/`, `ghostwriter.yml`, `ai.yml`, `hinweisliste/`, `feedback/`, and formats read by `scripts/`.
- Security: tokens, secrets, accounts, and the rule that the GitHub token goes only to `api.github.com`.
- The capability matrix `apps/web/faehigkeiten.json`, except through an update from the main repository.
- Program files that the next update overwrites. Personal changes belong under `apps/web/personal/`.

### Working with updates

The GitHub sync pulls the state of the main repository. Keep personal files separate so the sync does not overwrite them. If you must change a program file, say so explicitly, name the file and the reason; the next update will discard it. `index.html` stays the entry point; without a build tool in AI Studio, do not edit it by hand, use the separate personal files instead.

## Grenzen

Die AI-Studio-Fassung ist eine persönliche Kopie, kein offizieller Client. Sie ersetzt weder die GitHub-Page-Fassung noch die Chat-Anbindung des Hauptrepositorys. Ein Import, ein Gemini-Chat und ein Update-Abgleich werden von Peter an einem echten Repository geprüft; die Anleitung steht in `docs/AI-STUDIO.md` und `docs/AI-STUDIO.en.md`.
