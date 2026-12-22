# Test plan v1.9.24

Test bench for release 1.9.24. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.9.24.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. OpenAI, Google, own servers, OpenHands tags and connectors are tested with simulated answers only; real runs are done by Peter with his own key, consent and a daily limit. The release runs after green checks without the manual acceptance (Peter's word of 18.12.2026); the open checks from [test plan v1.9.23](TESTPLAN-v1.9.23.en.md) and [v1.9.22](TESTPLAN-v1.9.22.en.md) stay there. #1110, #1366, #1584 and #925 have no target version and are no blockers. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. Keys and consent

| Check | Result |
|---|---|
| #1740: choose Google and OpenAI in “Who works for me?”, save, reload: the choice stays | ⏳ |
| #1732: enter the Google, Claude and OpenAI key once: overview and run see the same key; delete it, reload: it does not come back | ⏳ |
| #1743: revoke the library's consent, start an analysis: plain message, no call to a paid service; with consent the job runs | ⏳ |

## 2. OpenHands: waking and tags

| Check | Result |
|---|---|
| #1746: start the app, connect Git only, open no book: the paused sandbox and the anchor are woken, the anchor re-reads the repository | ⏳ |
| #1748, #1749: no endless retry on error (earliest after 60 s), the lamp does not stay on “starting” | ⏳ |
| #1751: without a book the health block says “Open a book”, no red “Disturbed” | ⏳ |
| #1752: give and revoke the library's cloud consent without an open book | ⏳ |
| #1734: look at the conversations of the first real run in OpenHands: tags auftrag, buch, rolle, release, verbindung, webapp are set | ⏳ |

## 3. Service links and book block

| Check | Result |
|---|---|
| #1747: in the AI tab every service has working links (home, key, terms, privacy; OpenHands also costs and limits), in the overview, the connection list and “Who works for me?” | ⏳ |
| #1753: web app, book pages (project overview, chapter, section, character): the accordion shows no chat; Claude app unchanged | ⏳ |

## 4. Connectors (with Peter's key)

| Check | Result |
|---|---|
| #1715: “Connectors” tab: without a limit a connector stays off, at most three assignments, token masked, allow list works | ⏳ |
| #1715: “Check” without a model call; Tavily and Apify show “not checkable” (CORS), ElevenLabs too (OAuth required) | ⏳ |
| Real runs with a connector: not part of 1.9.24, the connection to Claude and OpenAI (#1716) follows | — |

## 5. Closing

| Check | Result |
|---|---|
| Phone (<700 px): AI tab and Connectors tab | ⏳ |
| Docs, user glossary de and en, program version 1.9.24 on the website | ⏳ |

---
<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
