# OpenHands API: notes for our use

Internal notes. Not a manual for other projects, but what GhostWriter needs to know about the OpenHands API. Status 14 December 2026.

References: [#1126](https://github.com/ploeffler/GhostWriter/issues/1126) (stage 1 in the app), [#1143](https://github.com/ploeffler/GhostWriter/issues/1143) (stage 2), [#1052](https://github.com/ploeffler/GhostWriter/issues/1052) (chat on the section page), [#1174](https://github.com/ploeffler/GhostWriter/issues/1174) (this file), Q212, Q225, Q251 in [#806](https://github.com/ploeffler/GhostWriter/issues/806).

## What we use the API for

1. **App AI in the web app.** Settings have an "AI" group with an "OpenHands (Cloud)" section. The app starts a session there, watches the start and shows status and link. The chat continues the existing session (#1143).
2. **Delegation in the programme.** GW-CODEBOSS stays as the permanent coordination session. For each task it starts a worker as its own session with its own sandbox and a fresh context; CODEBOSS deletes the worker sandbox only once all of the worker's tasks are finished, the hand-over is secured and no follow-up task is open. GW-PLAN only plans and starts nothing.
3. **Reading back.** Read the history and events of a session when a task hangs or a report is missing.

## Sign-in

| Level | Header | Value |
|---|---|---|
| App server (Cloud) | `Authorization: Bearer …` | the user's API key |
| Sandbox (agent server) | `X-Session-API-Key: …` | session key from the session record |

Base: `https://app.all-hands.dev`, V1 REST under `/api/v1/...`.

**Our rule:** The OpenHands key for the app server lives only in the browser (`localStorage`, `gw.ki.openhands`). It is never shown, never logged and never written to a repository, a comment or documentation. Provider keys for models are separate; app tasks use `ai.yml` without `secrets`.

## Message format

`content` is always a **list of blocks**, never a string. A string returns HTTP `422` (that was [#1179](https://github.com/ploeffler/GhostWriter/issues/1179)).

On start, `initial_message` is an object:

```json
{"content":[{"type":"text","text":"…"}],"run":true}
```

Send into an existing session with `POST /api/v1/app-conversations/{conversation_id}/send-message`:

```json
{"role":"user","content":[{"type":"text","text":"…"}],"run":true}
```

- `run: true` starts the run immediately; `run: false` only stores the message.
- For messages that should only be picked up on the next run: `POST /api/v1/app-conversations/{conversation_id}/pending-messages`.
- The start needs `selected_repository` and `selected_branch`; without an open book there is no start ([#1178](https://github.com/ploeffler/GhostWriter/issues/1178)).

Read replies and tool steps with `GET /api/v1/conversation/{conversation_id}/events/search`.

### Responses and errors when sending

| Status | Meaning | Behaviour |
|---|---|---|
| `200` | `{"success":true,"sandbox_status":"RUNNING","message":null}` | sent |
| `404` | session or sandbox missing | drop the anchor, reconnect |
| `409` | sandbox not running or agent refuses | try `resume`, otherwise report |
| `410` | session archived | read the history, create anew |
| `422` | invalid request (e.g. `content` as a string) | fix the error, do not retry |
| `502` | agent unreachable | retrying is safe |
| `503` | sandbox in an error state | report, do not retry |
| `504` | outcome unclear | check the events before sending again |

The sandbox must be in state `RUNNING`. If `PAUSED`, first `POST /api/v1/sandboxes/{sandbox_id}/resume`; if `STARTING`, wait.

## Model and provider

Model and provider come from `ai.yml` (`ai.default_provider`, `ai.default_model`); the start sends `llm_model` as `provider/model`. No model or provider change during a running task without approval.

## Quota

`GET /api/v1/quota/status` reports usage. The quota is **20 runs per day**. The app shows it in the header before sending.

## Endpoints we use

| Purpose | Call |
|---|---|
| Check the key | `GET /api/v1/users/me` |
| Start a session | `POST /api/v1/app-conversations` |
| Poll the start status | `GET /api/v1/app-conversations/start-tasks?ids=…` |
| Read a session | `GET /api/v1/app-conversations?ids=…` |
| Recent sessions | `GET /api/v1/app-conversations/search?limit=…` |
| Count | `GET /api/v1/app-conversations/count` |
| Send a message | `POST /api/v1/app-conversations/{id}/send-message` |
| Queue a message | `POST /api/v1/app-conversations/{id}/pending-messages` |
| Delete a session | `DELETE /api/v1/app-conversations/{id}` |
| Events | `GET /api/v1/conversation/{id}/events/search?limit=…` |
| Quota | `GET /api/v1/quota/status` |
| Create a sandbox | `POST /api/v1/sandboxes` |
| Pause/resume a sandbox | `POST /api/v1/sandboxes/{id}/pause` or `/resume` |
| Delete a sandbox | `DELETE /api/v1/sandboxes/{id}` |
| History as ZIP | `GET /api/v1/app-conversations/{id}/download` |

## One sandbox per library

**Deleting a session does not clear its working folder (#1509, account check V3, 19 Dec 2026):** `DELETE /api/v1/app-conversations/{id}` answers `{"success":true}` and `?ids=<id>` returns `null` afterwards – the record is gone. The session's folder stays in the sandbox: with `sandbox_workspace: "new"` that is `/workspace/project/<session id>` including its files, with `"same"` the shared folder (where everything stays anyway). Measured: after the delete the folder and its file were unchanged (132 KB). The sandbox carries the rest until it is removed with `DELETE /api/v1/sandboxes/{id}` or through "reset". The browser cannot remove the folder: that needs the session key at the agent server, and that key does not belong in the browser (see below).

**Two sessions in the same folder get in each other's way (#1581, V3, 19 Dec 2026, proven):** With `source_conversation_id` + `sandbox_workspace: "same"` both sessions work in the same folder (`pwd` = `/workspace/project`, same host). There is no lock: concurrent read-modify-write of the same file lost half of the writes (final value 12 instead of 24), and two concurrent `git add`/`git commit` failed in **both** sessions with `fatal: Unable to create '.git/index.lock'`. Whoever uses `same` needs the rule "one writer per folder" and serialised git calls.

**Number of sessions per sandbox (#1581, V3, proven):** 22 sessions on one sandbox were accepted without error (about 20 s per start). Idle, a session costs a few MB (2.1 GB of 16 GB with 22 sessions, one `openhands-agent` process). No hard limit appeared up to 22, and neither OpenAPI description names one; the limit is the disk, because `new` creates a separate checkout per session (#1505).

One sandbox carries several sessions. The session record holds `sandbox_id`, `parent_conversation_id` and `sub_conversation_ids`; sessions form a tree on a sandbox. `POST /api/v1/app-conversations` accepts an optional `sandbox_id` and `sandbox_workspace` (`new`/`same`).

**Our rule:**

| Case | Sandbox |
|---|---|
| App sessions in the web app, one after another (chain, e.g. Q240 → Q241 → Q242) | one sandbox per library, sessions with `sandbox_id` on it |
| App sessions, in parallel (waves of two to five tasks) | one sandbox per thread |
| Read-only or documentation tasks in the app | one sandbox per library is enough |
| `GW-CODEBOSS` (coordination) | one permanent session/sandbox; it stays |
| Worker per task (documentation workers too) | its own sandbox, never shared with other workers; delete once all tasks are finished, the hand-over is secured and no follow-up task is open |

The sandbox is the expensive part; a session on it is cheap. The library and chain reuse above applies to app sessions only. Once all of a worker's tasks are finished, the hand-over is secured and no follow-up task is open, CODEBOSS (not the worker itself) removes its sandbox with `DELETE /api/v1/sandboxes/{id}` instead of merely pausing it. A paused worker sandbox is an emergency measure only. If a worker falls asleep, CODEBOSS restarts or discards it; no other worker waits for it. Keep an eye on the number of running sessions.

**In the app:** The anchor per `repo#branch` lives under `gw.ki.openhands.anchor[repo]` with `{conversation_id, sandbox_id, at}`. The chat attaches to this session (`conversation_id`) and starts **no** new one. Since #1509 (decision F2 A) book sessions use `sandbox_workspace: "same"` like the character conversations; the rule "one writer per folder" therefore applies (above). A sandbox unused for 14 days is rebuilt on the next start after asking (F2 C). Nothing is created automatically.

**Coordination rule (not app behaviour):** CODEBOSS deletes worker sandboxes by hand under the condition above; there is no automatic deletion, heartbeat or watchdog.

## Check and create when connecting to the book

As soon as the app has connected a library repository, it checks the sandbox without waiting for a task:

1. Read the anchor per `repo#branch` from storage.
2. `GET /api/v1/app-conversations?ids=<anchor>` → `sandbox_status`; `paused` → `resume`, `running` → do nothing, unknown (`404`) or `410` → no sandbox.
3. No sandbox → **modal** (book, branch, model, cost, "Content goes to OpenHands Cloud") with "Create sandbox" (`POST /api/v1/sandboxes`, optional `sandbox_spec_id`) and "Later".
4. An existing session is **adopted as the anchor**: its `sandbox_id` is stored, the chat continues there. No second session, no loss of history.
5. If the session belongs to a vanished sandbox, the history stays readable; the app says so and, with consent, creates a new one.

## Two traps

1. **The start is asynchronous.** `POST /api/v1/app-conversations` often returns a **start task** with `id`. The session id is in `app_conversation_id`. If it is missing, ask via `start-tasks?ids=…`. Passing the start-task id to `/download` returns `404`.
2. **Event IDs are UUIDs**, not sequential numbers. Never estimate the count from the last ID; use `/events/count` or count the ZIP.

## Reading events

An event has `id` (UUID), `timestamp`, `kind`, `source`. Important for debugging:

- `ActionEvent` (`source: agent`) – tool call, with `tool_call_id`.
- `ObservationEvent` (`source: environment`) – result, with `tool_call_id` and `action_id`.
- `MessageEvent` – user and assistant messages.
- `ConversationStateUpdateEvent` – state changes.
- `ConversationErrorEvent` – abort, e.g. an expired model key. Do not show it as a send error.

Related calls are recognised by `ActionEvent.tool_call_id == ObservationEvent.tool_call_id` and `ObservationEvent.action_id == ActionEvent.id`. If an observation is missing, the run stopped there.

## Limits we set ourselves

- **At most five running sessions.** Before starting, check how many are `execution_status: running`.
- **Consent per book.** No manuscript text leaves the device without explicit consent for that book.
- **Visible cost.** Show duration and cost before sending; cost per session in the history.
- **Link only `conversation_ui_url`.** Never pass on `conversation_url` – that is the sandbox API, not a page for people.
- **No background run.** The app stays open; for large books the queue remains the robust path.
- **CORS:** `access-control-allow-origin: *` – the call from the browser works without our own server.

## Delegation: how we start threads

A delegation is its own session with a fresh context. Therefore:

1. **Write the task self-contained.** Repository, branch, files, limits, expected result.
2. Start, wait for the start task to reach `READY`.
3. Watch via `app-conversations?ids=…`.
4. Note `conversation_ui_url` and pass it on.

Our start message has a fixed form: "Code session for ploeffler/GhostWriter. Task: coding queue #806, Qxxx. Read the issue including the latest handover and work from it. Worker allowed for …"

## Keys and secrets

- In the PWA the OpenHands key lives in the browser like the repo token (`gw.ki.openhands`).
- App tasks send **no** `secrets`; model and provider come from `ai.yml` (`llm_model` as `provider/model`). `gw.ki.keys` is for other AI services and is not read by OpenHands.
- For other plugins the repository holds **only the secret name**, e.g. `secrets: [FAL_KEY]`. Never the value.
- The sandbox key (`X-Session-API-Key`) does not belong in the browser; the app endpoint uses the existing bearer key.

## What we do not do

- No keys in files, comments, issues or reports.
- No session without a task (it costs money and a sandbox).
- No model or provider change during a running task without approval.
- No merge, tag or release from a session without Peter's word.
- No `sender_conversation_id` on a message to another session – the foreign sandbox rejects it with `422`. Write the sender into the text ("from GW-CODEBOSS").

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
