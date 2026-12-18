# Test plan v1.9.20

Test status for the prepared release 1.9.20. This plan grants no approval to merge or publish. [Deutsch](TESTPLAN-v1.9.20.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. Peter checks on the desktop first at 1920 and 1400 px, then on a phone. Anything that needs Peter's account and key (sandbox starts, keep-alive, cleanup) counts as “not checked live” until confirmed on the account. Publishing with open manual acceptances was explicitly allowed by Peter (18 Dec 2026). Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. H0 · Layout and character talk

| Check | Result |
|---|---|
| Shelf, section and settings look as before (1400 and 1920 px); #1426: with the setting at 15 px, content sits about 15 px from the edge in book, chapter, section, characters and settings | ⏳ |
| #1502: lead the character page “Gisela”, then open the section page: the “Assistent” chat shows none of it and does not answer in role | ⏳ |
| Account (not solvable by the coders): #1502 diagnosis in OpenHands: which conversation holds the Gisela turns | ⏳ |

## 2. H1 · Header, chapter, character header

| Check | Result |
|---|---|
| Header (1920 and 1400 px): two-line version, quota “2/20 used · reset …”, everything on one line; **#1492: path (breadcrumb) sits on its own row directly below the header, full width, fully readable** | ⏳ |
| Narrow header (<700 px): path single-line and horizontally scrollable; chapter and character header on a phone | ⏳ |
| Chapter view has side columns (with “hide side columns”); tags explain themselves (tooltip and legend) | ⏳ |
| Character header: larger photo, “appears in” as chips, chat header without photo and name; “Figuren” tab with thumbnails | ⏳ |
| #1487: wording of the lamp tooltip; does the first AI action work without further steps | ⏳ |

## 3. H2 · Character page, tabs, chips, connection

| Check | Result |
|---|---|
| Character page: places left, the character's chronology right, relationship chips (with “?” on contradiction) | ⏳ |
| Book view: chronology tab as list, sidebar icon in the corner; section page: no empty space, chips with search for characters and places, save and reload | ⏳ |
| Lamps blink orange while connecting, stronger green; waiting animation in character talk | ⏳ |
| Account, uses one of 20 starts, only on Peter's word: #1413 “Neu initialisieren” from “sandbox missing”; #1415 sign-in on a second device creates no second sandbox | ⏳ |

## 4. H3 · Sandbox lifecycle, process, hints

| Check | Result |
|---|---|
| Settings display of the retention period for old conversations (#1509); thinking-mode hint line (#1391); progress page (#1395, Peter only) | ⏳ |
| Account, V2: #1507 keep-alive for 20 minutes or more during active work, then return after a pause (pre-warming) | ⏳ |
| Account: #1509 “Jetzt aufräumen” on a test conversation; #1506 leaving the detail page without a message deletes the conversation | ⏳ |
| Phone (<700 px): full pass through all views | ⏳ |

## 5. Character talk: findings (#1508)

| Check | Result |
|---|---|
| Run a character talk: after the role reply the finding form appears (type, editable text, target); nothing is written without a click | ⏳ |
| End form: two independent ticks “save conversation” and “apply insights”, nothing pre-ticked; only “Ausführen” writes | ⏳ |
| Ending without saving deletes nothing at once (retention period #1509) | ⏳ |

## 6. R · Docs, website, version

| Check | Result |
|---|---|
| Docs and website read (#1373, #1391), operating glossary de and en, program version 1.9.20 on the website | ⏳ |
| Publishing only on explicit approval: release branch, pins ui, skills, plugins, tag and release (tag and release v1.9.20 are missing in the main repository; the v1.9.20 tags in ui and skills exist) | ⏳ |


---
<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
