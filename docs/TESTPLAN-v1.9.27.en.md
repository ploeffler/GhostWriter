# Test plan v1.9.27

Test bench for release 1.9.27. This plan grants no merge or publication approval. [Deutsch](TESTPLAN-v1.9.27.md).

The automatic checks are listed with their actual results in the release PR. The tables below are open manual checks, not claimed acceptances. The release runs after green checks without the manual acceptances (Peter's word of 18 Dec 2026); the open checks from [test plan v1.9.26](TESTPLAN-v1.9.26.en.md), [v1.9.25](TESTPLAN-v1.9.25.en.md), [v1.9.24](TESTPLAN-v1.9.24.en.md), [v1.9.23](TESTPLAN-v1.9.23.en.md) and [v1.9.22](TESTPLAN-v1.9.22.en.md) stay there. #1110, #1366, #1584 and #925 have no target version and are not blockers. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## 1. Reading view (#1034)

| Check | Result |
|---|---|
| Chapter with several sections and images: “Read chapter” shows everything in book order as one document, version and commit in the header; on phone and desktop | ⏳ |
| “Read section” shows only that section; a missing section or image is named and the rest stays readable | ⏳ |

## 2. Header (#1800)

| Check | Result |
|---|---|
| Header in the dark default design: the state words are clearly readable | ⏳ |

## 3. Years BC (#1204)

| Check | Result |
|---|---|
| Book with years BC (orange-penguin): `chronology.py check` no longer reports dated entries as “without date”, sorting and axis are right, no year 0 | ⏳ |

## 4. Headings without numbers (#1400)

| Check | Result |
|---|---|
| Book with `typesetting.number_headings: false`: website, table of contents and PDF edition show no numbers; with the default unchanged | ⏳ |

## 5. Repository sync (#1820)

| Check | Result |
|---|---|
| New commit from elsewhere, then ask OpenHands for the current state: the folder is on that commit; message in plain language | ⏳ |
| Conversation directly in OpenHands and Claude Code: the sync runs before the first answer | ⏳ |

## 6. AI providers B1/B2 (#1712, #1713)

| Check | Result |
|---|---|
| Real run with OpenAI and with Google using your own key: answer, cancel, error message without the key | ⏳ |

## 7. Wrap-up

| Check | Result |
|---|---|
| Docs, operating glossary de and en, program version 1.9.27 on the website | ⏳ |

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
