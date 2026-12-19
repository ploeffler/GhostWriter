# Test plan v1.9.21

Test status for release 1.9.21. This plan grants no approval to merge or publish. [Deutsch](TESTPLAN-v1.9.21.md).

The automatic checks and their actual results are in the release PR. The tables below are open manual checks, not claimed acceptances. Peter checks on the desktop at 1920 and 1400 px first, then on a phone. Anything that needs Peter's account and key (Anthropic key, sandbox starts) is “not checked live” until confirmed on the account. The release runs after green checks without the manual acceptance (Peter's word of 18 Dec 2026); the open checks from [test plan v1.9.20](TESTPLAN-v1.9.20.en.md) stay there. Earlier test plans remain unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. View: header, book title, outline, editor

| Check | Result |
|---|---|
| #1572: account, delegations and “Für später merken” sit on the right of the header, in the order given in the issue (1920 and 1400 px) | ⏳ |
| #1573: book title in the book view clearly larger, no wrap issues with long titles | ⏳ |
| #1577: the left column in book, chapter and section is headed “Outline”, the heading stays while scrolling | ⏳ |
| #1585: the Milkdown editor shows the formatting bar right after opening | ⏳ |

## 2. Settings in seven tabs

| Check | Result |
|---|---|
| #1582: tabs Konto, KI, Modelle und Zugänge, Darstellung, App und Gerät, Erweitert, Fehlermeldungen; status dot per tab; scrolls sideways on a phone; the last open tab is remembered | ⏳ |
| #1582: “Who works for me?” and “Ausnahmen (n)” write `ai.yml` after the confirmation question; technical terms only in the “erweitert” display | ⏳ |
| #1583: enter `owner/repo` under Konto, “Zur Liste hinzufügen” checks readability, ten entries at most | ⏳ |
| #1238: OpenHands consent tick in the book settings, only a hint with a link in the AI tab | ⏳ |
| #1251: health block shows ready, limited or failing; check, resume; “Neu aufbauen” only on error (account, may use one start) | ⏳ |
| #963: the error reports tab opens a prepared issue link without book content | ⏳ |
| #925: a public test repository shows the warning card about readable book text under Konto; a private one shows none | ⏳ |

## 3. AI: Claude (Anthropic) as a second executor

| Check | Result |
|---|---|
| #1584: enter the key in “Modelle und Zugänge”, “Test connection” reports the result, the key stays in this browser only (account) | ⏳ |
| #1584: chat, research and analysis of a section through Claude; a section that is too long is refused in plain words (after #1659) | ⏳ |
| #1584: chapter revision arrives as a change package and is written only after confirmation; the character conversation stays in character | ⏳ |
| #1584: book-wide run in parts, cancel and cost hint; truncated parts are not written | ⏳ |

## 4. Book anchor, block, notes

| Check | Result |
|---|---|
| #1581: open a book, the first message builds the anchor; switching books discards it, no second checkout in the sandbox (account) | ⏳ |
| #1580: block “Gesprächssicherung und Buch-Gespräch” on every book page, one line when collapsed | ⏳ |
| #1575: session backup notice with accordion, “Verwerfen” and “Im Chat besprechen” | ⏳ |
| #1576: review of notes counts distinct findings, “Combine reviews” puts the order on the clipboard | ⏳ |
| #1578: AI icon next to “Beschreibung” suggests description and blurb, written only after confirmation | ⏳ |

## 5. Model in the browser

| Check | Result |
|---|---|
| #1366: formulation aid in the editor: one paragraph, text comparison, “Übernehmen” only on click, “Verwerfen” keeps the paragraph | ⏳ |
| #1110: Qwen3.5 0.8B selectable as mini tier, measure on a weak phone (A52s) | ⏳ |

## 6. Phone and wrap-up

| Check | Result |
|---|---|
| Phone (<700 px): full pass through all views, tab bar of the settings | ⏳ |
| Docs, user glossary de and en, program version 1.9.21 on the website | ⏳ |


---
<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
