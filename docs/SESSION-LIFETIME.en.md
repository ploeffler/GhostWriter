# Session lifetime (program repository)

This page is the English version of "Lebenszeit einer Sitzung" ([#1412](https://github.com/ploeffler/GhostWriter/issues/1412)). The German master with the full session-start rules and the short commands is [Sitzungsstart und Kurzbefehle](SITZUNGSSTART.md); where both pages differ, the German file is authoritative. Here the states, the transitions with their owners and proof, the special cases and the decision "conversation short, sandbox long" are described so that a reader without German can follow the lifecycle.

A session is a conversation with a beginning, handovers and an end. The picture applies the same way to GW-CODE, GW-CODE-2, GW-AGENT and GW-MERGE; it tells which state the session is in and what to do next.

| State | Meaning | Owner |
|---|---|---|
| `neu` (new) | session created, no assignment yet | author |
| `verbunden` (connected) | role assigned, sandbox ready, labels set | session |
| `arbeitet` (working) | assignment running, queue line and issue are set | session |
| `unterbrochen` (interrupted) | work stopped, state saved (branch, draft PR, conversation backup) | author |
| `übergeben` (handed over) | handover in the issue along the short template, `Weiter:` named | coordinator (removes the line and distributes again) |
| `abgelaufen` (expired) | role belongs to a successor, the session is no longer woken | coordinator (role register) |
| `ersetzt` (replaced) | successor has taken over and checked the state himself | successor |

```
   new ──consent, role, sandbox──▶ connected ──"Q<Nr> umsetzen"──▶ working
                                                                     │
        "stop, gesichert übergeben" ◀────────────────────────────────┤
                    │                                                │
                    ▼                                                │
              interrupted ──short template + "Weiter:"──▶ handed over ◀──┘ (assignment done)
                                                            │
                                  role register swapped     │
                                                            ▼
                                                        expired ──successor checks state──▶ replaced
```

| Transition | Trigger | Owner | Proof |
|---|---|---|---|
| `neu → verbunden` | author starts the session; library consent, sandbox ready | author | sandbox anchor, labels `in-arbeit:code` and the role label on the issue |
| `verbunden → arbeitet` | short command `Q<Nr> umsetzen` | session | branch, open PR with `Refs #N` |
| `arbeitet → unterbrochen` | short command `stop, gesichert übergeben`; nobody else | author | branch pushed, draft PR or PR comment, conversation backup ([Session backup](SESSION-BACKUP.en.md)) |
| `unterbrochen → übergeben` | handover along the short template with `Weiter:` in the assignment issue | session | comment in the issue, three lines to the author |
| `arbeitet → übergeben` | assignment done: PR open, test report in the PR | session | PR link, handover in the issue |
| `übergeben → abgelaufen` | role register swapped ([#1410](https://github.com/ploeffler/GhostWriter/issues/1410)) | author or coordinator | register entry |
| `abgelaufen → ersetzt` | successor reads the handover and checks the state himself | successor | first message of the successor in the issue |

**Who is responsible in which state:** the "Owner" column names the one who brought the state about and can resolve it; the transition table below says who triggers the change and what proves it. Together they answer "who does what now" (#1412).

**Special cases** do not change the state, they change only the next step:

| Situation | What the session does |
|---|---|
| Sandbox `PAUSED` | resume on sending; no new anchor, no new sandbox |
| Sandbox `MISSING` | create nothing automatically; offer "Neu initialisieren" (card "Sandbox und Verbindungscheck" in the settings) |
| message and repository contradict each other | believe the repository; name the contradiction in the handover instead of smoothing it over silently |
| sandbox quota exhausted | no new start; take the assignment when the quota is free again and say so in the handover |

**Example from creation to replacement** (real names): GW-CODE reads `Q366 umsetzen` from [#806](https://github.com/ploeffler/GhostWriter/issues/806), sets `in-arbeit:code` and `in-arbeit:gw-code` on [#1413](https://github.com/ploeffler/GhostWriter/issues/1413) (`neu → verbunden`), works on `feature/1413-neu-initialisieren` and opens [#1530](https://github.com/ploeffler/GhostWriter/pull/1530) (`verbunden → arbeitet → übergeben`). If the session has to be interrupted earlier, `stop, gesichert übergeben` saves the branch and writes the handover with `Weiter:` into the issue (`unterbrochen → übergeben`). GW-CODEBOSS swaps to a successor in the role register (`übergeben → abgelaufen`); the successor reads the handover, checks the PR state and reports in the issue (`abgelaufen → ersetzt`).

**Where the existing pieces live:** short commands in [Sitzungsstart](SITZUNGSSTART.md), short template in [Regeln für Code-Sitzungen](DOKUMENTATION-PFLEGE.md#regeln-für-code-sitzungen), conversation backup in [Session backup](SESSION-BACKUP.en.md), roles and register in [Rollen](DOKUMENTATION-PFLEGE.md#planung-umsetzungsvorlagen-und-allgemeine-skills). None of them is described twice: this picture places them.

## Conversation short, sandbox long

**Decision (2026-12-16, [#1412](https://github.com/ploeffler/GhostWriter/issues/1412)):** drift hangs on the runtime of the **conversation**, not on the age of the **sandbox**. The sandbox is a machine: pause it, resume it, it costs nothing. The conversation carries state - and the longer it runs, the more wrong state it carries along.

- **Conversation as short as the assignment.** A worker per assignment, a planner per planning run, a coordinator per day or whenever the author has had enough. Restarting is the normal case.
- **The sandbox stays.** Reuse instead of recreating ([#1415](https://github.com/ploeffler/GhostWriter/issues/1415)); a restart must not create a new sandbox, which is why "Neu initialisieren" has to be cheap ([#1413](https://github.com/ploeffler/GhostWriter/issues/1413)).
- **Handover goes through the repository**, not through the conversation history ([#1410](https://github.com/ploeffler/GhostWriter/issues/1410)): queue, open labels, open PRs, last handover. That way a new coordinator finds everything on the first day without asking.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
