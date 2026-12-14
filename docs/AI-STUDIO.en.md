# Your own web app in Google AI Studio (#667)

The GhostWriter web app is static: `apps/web/index.html` runs in the browser, needs no server, and talks to GitHub through the REST API with a fine-grained token. Google AI Studio can import a GitHub repository and build a personal web app from it. This guide describes the import, personal changes and syncing updates. Peter checks the import and the Gemini chat against a real repository; the automated tests cover only the templates and rules.

## Prerequisites

- A GitHub account with a copy (fork) of the GhostWriter repository or a library that contains the web app.
- The app stays importable: `apps/web/index.html` is the finished build, with no server and no build step that AI Studio has to understand. `apps/web/index.src.html` and `apps/web/build.py` are the sources; anyone changing the app rebuilds `index.html` with `python3 apps/web/build.py`.
- A fine-grained GitHub token for the book repository with the permissions the app already needs. The token stays in the browser; it does not belong in the repository or in AI Studio files.

## Import from GitHub

1. Open [Google AI Studio](https://aistudio.google.com/) and choose **Build**.
2. Choose **Import from GitHub** and connect the account that owns the repository.
3. Choose the repository and branch. For a personal copy, use your own branch or a fork so changes do not go straight to `main`.
4. Set `apps/web/index.html` as the start file. The app needs no build and no server.
5. Open `apps/web/AGENTS.md` and `AGENTS.md`. The AI Studio agent reads what it may change and what it must not. The main repository rules win.
6. Check the preview. The app connects to GitHub only after the GitHub token is entered and the repository is selected.

## Personal changes

Personal files live under `apps/web/personal/` and are not overwritten by updates from the main repository. The app loads `personal/personal.css` and `personal/personal.js` on start; appearance and a chat adapter can be added there. Appearance, start view, own shortcuts and a Gemini chat adapter belong there. Tokens, keys, book content, data formats, and changes to saving, Git, approvals or permissions do not.

The Gemini chat is an AI Studio runtime feature, not part of the normal GitHub Pages build. The key and quota come from AI Studio or the Google account. Do not put a Gemini key in the repository, browser storage or logs. The app's GitHub token remains separate and goes only to `api.github.com`.

## Updates from the main repository

AI Studio can read the GitHub repository state again. Keep program files unchanged and personal changes separate; then the sync stays low-conflict. Changes to program files are lost on the next update; if one is necessary, it belongs in the main repository as a proposal, not in the personal copy.

## Limits

- The AI Studio version is a personal copy, not an official client and not a replacement for the GitHub Pages build.
- The app still saves through GitHub; AI Studio replaces neither approvals nor permissions nor the data formats.
- The Gemini chat runs only in the AI Studio runtime. The normal web app stays without this provider.
- The acceptance “Peter imports the app, the Gemini chat works, an update arrives without a conflict” is a manual check and still open.

## Files

- `apps/web/AGENTS.md` – rules for the AI Studio agent (de/en).
- `apps/web/personal/README.md` – place for personal files.
- `apps/web/README.md` – structure and operation of the web app.
- `docs/CHAT-APPS.en.md` – chat integrations and their limits.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
