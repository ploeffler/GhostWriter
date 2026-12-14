# OpenHands API: notes for our use

Internal notes. Not a manual for other projects, but what GhostWriter needs to know about the OpenHands API. As of 14 December 2026.

References: #1126 (stage 1 in the app), #1143 (stage 2), #1052 (chat in the section page), #1173 (sandbox per library), Q212, Q225, Q251 in #806.

## What we use the API for

1. **App AI in the web app.** Settings has an “AI” group with an “OpenHands (Cloud)” section. The app starts a session there, watches the start and shows status and link. The chat itself follows in #1143.
2. **Delegation in the program.** GW-CODEBOSS starts one thread (worker) per task as its own session with a fresh context. GW-PLAN only plans and starts nothing.
3. **Reading back.** Read a session's history and events when a task is stuck or a report is missing.

## Authentication

| Level | Header | Value |
|---|---|---|
| App server (Cloud) | `Authorization: Bearer …` | the user's API key |
| Sandbox (agent server) | `X-Session-API-Key: …` | session key from the conversation record |

Base: `https://app.all-hands.dev`, V1 REST under `/api/v1/...`.

**Our rule:** In the web app the key lives only in the browser (`localStorage`, `gw.ki.openhands`). It is never displayed, never logged and never written into a repository, a comment or documentation.

## Profiles and model choice

The free quota provides two profiles: `Default` and `openhands_deepseek-v4-flash`. Choose one at start via `llm_profile`; no provider key of your own is needed. The profile applies to the started session and is not changed during a running task without approval.

## Quota

`GET /api/v1/quota/status` reports the remaining quota. The free plan allows **20 runs per day**. Check before starting and do not start more when the quota is exhausted; every session consumes credit.

## Endpoints we use

| Purpose | Call |
|---|---|
| Check the key | `GET /api/v1/users/me` |
| Check the quota | `GET /api/v1/quota/status` |
| Start a session | `POST /api/v1/app-conversations` |
| Send a message | `POST /api/v1/app-conversations/{id}/send-message` |
| Queue a message for the next run | `POST /api/v1/conversations/{id}/pending-messages` |
| Poll the start status | `GET /api/v1/app-conversations/start-tasks?ids=…` |
| Read a session | `GET /api/v1/app-conversations?ids=…` |
| Recent sessions | `GET /api/v1/app-conversations/search?limit=…` |
| Count | `GET /api/v1/app-conversations/count` |
| Events | `GET /api/v1/conversation/{id}/events/search?limit=…` |
| Create a sandbox | `POST /api/v1/sandboxes` |
| Pause/resume a sandbox | `POST /api/v1/sandboxes/{id}/pause` or `/resume` |
| Discard a sandbox | `DELETE /api/v1/sandboxes/{id}` |
| Secrets per session or sandbox | `POST /api/v1/app-conversations/{id}/secrets` or `POST /api/v1/sandboxes/{id}/settings/secrets` |
| History as ZIP | `GET /api/v1/app-conversations/{id}/download` |

## Message format

`content` is always a **list of text blocks**, never a string. A string returns HTTP 422.

```json
{
  "initial_message": {
    "content": [{"type": "text", "text": "Task …"}],
    "run": true
  }
}
```

The same applies when continuing a session:

```json
{
  "role": "user",
  "content": [{"type": "text", "text": "Please review section 3.2."}],
  "run": true
}
```

`run: true` starts the run immediately; `run: false` only stores the message.

## Two pitfalls

1. **The start is asynchronous.** `POST /api/v1/app-conversations` often returns a **start task** with an `id`. The session id is in `app_conversation_id`. If it is missing, ask via `start-tasks?ids=…`. Passing the start-task id to `/download` returns 404.
2. **Event ids are UUIDs**, not sequential numbers. Never infer the count from the last id; use `/events/count` or count the ZIP.

## Sandbox per library

A library has **one sandbox**; every task gets its own folder and checkout inside it. That lets two tasks run in parallel without sharing a working tree.

- **Anchor:** For each repository the app remembers the anchor session's `conversation_id`, the `sandbox_id` and the time under `gw.ki.openhands.anchor[repo]`.
- **First session:** Without an anchor, `POST /api/v1/app-conversations` starts the session normally and thereby creates the sandbox.
- **Further tasks:** With an anchor, `source_conversation_id` (the anchor session) and `sandbox_workspace: "new"` are sent. We do not use `"same"`, because then all tasks would share one working tree.
- **Check when a book is opened:** The app reads the anchor, fetches the conversation record and resumes a paused sandbox via `POST /api/v1/sandboxes/{id}/resume`. If the sandbox is missing, it creates **nothing by itself**; creating it is a separate, confirmed step.
- **Creating:** `POST /api/v1/sandboxes` creates the sandbox; the anchor session then starts with `sandbox_id`.
- **Pause and discard:** Both are done by hand in the “Sandbox and connection check” card. Pausing saves resources; discarding deletes sandbox and anchor.
- **Consent:** Book content goes to a third-party cloud. Without consent per book (`owner/repo#branch`) nothing starts, not even a sandbox.

## Chatting once the sandbox is up

Once the start has finished (`sandbox_status` and `execution_status` are set, `session_api_key` is available), the chat goes through the app server:

```text
POST /api/v1/app-conversations/{conversation_id}/send-message
{ "role": "user", "content": [{"type": "text", "text": "…"}], "run": true }
```

Read replies and tool steps via `GET /api/v1/conversation/{conversation_id}/events/search`. Messages that should only be handled on the next run go to `POST /api/v1/conversations/{conversation_id}/pending-messages`.

## Put keys into the repository? No

The idea is understandable: the sandbox has already checked out the book repository, so a key inside it would be there without any transfer. It is still the worst way.

- **Git does not forget.** A key committed once appears in every future copy: every clone, every fork, every open PR and every archive. Removing it requires rewriting history.
- **Book repositories become public.** At the latest with the website or a public library the key is on the internet. A fork copies it along.
- **It is too broad.** A key in the repository applies to everyone who can read it – collaborators, Actions runs, every agent that checks it out. A key per task applies only to that one run.
- **It is hard to revoke.** A key in the browser or in the secret store is deleted in seconds; one in the history costs a day of work.

**What to do instead:**

1. **Pass it per session.** `POST /api/v1/app-conversations` has a `secrets` field. The app takes the key from the browser, passes it for that run and does not keep it.
2. **The sandbox's secret store.** `POST /api/v1/app-conversations/{id}/secrets` or `/api/v1/sandboxes/{id}/settings/secrets` – encrypted, revocable, not in the repository.
3. **The library's provider configuration.** `ai.yml` only states **which** provider and model apply, never the key itself. The value comes from the secret store or the environment.

**Only the name is allowed in the repository**, for example `secrets: [FAL_KEY]` in `plugin.yml` – the statement of which keys a plugin may see. The value stays outside.

The same applies to code sessions in the program: their secrets come from the session environment, never from a file in the repository.

## Reading events

An event has `id` (UUID), `timestamp`, `kind` and `source`. Important for troubleshooting:

- `ActionEvent` (`source: agent`) – a tool call, with `tool_call_id`.
- `ObservationEvent` (`source: environment`) – the result, with `tool_call_id` and `action_id`.
- `MessageEvent` – user and assistant messages.
- `ConversationStateUpdateEvent` – state changes.

Related calls are recognised by `ActionEvent.tool_call_id == ObservationEvent.tool_call_id` and `ObservationEvent.action_id == ActionEvent.id`. If an observation is missing, the run stopped there.

## Delegation: how we start threads

A delegation is its own session with a fresh context. Therefore:

1. **Write the task self-contained.** Repository, branch, files, limits, expected result.
2. Start it, wait for the start task to reach `READY`.
3. Watch it via `app-conversations?ids=…`.
4. Remember and pass on `conversation_ui_url`.

Our start message has a fixed form: “Code session for ploeffler/GhostWriter. Task: coding queue #806, Qxxx. Read the issue and the latest handover, then work from there. Worker allowed for …”

## Limits we have set ourselves

- **At most five running sessions.** Before starting, check how many have `execution_status: running`.
- **Consent per book.** No manuscript text leaves the device without explicit consent for that book.
- **Visible cost.** Show duration and cost before sending; cost per session in the history.
- **Only pass on `conversation_ui_url`.** Never share `conversation_url` – that is the sandbox API, not a page for people.
- **No background run.** The app stays open; for large books the queue remains the robust route.
- **CORS:** `access-control-allow-origin: *` – the call from the browser works without a server of our own.

## What we do not do

- No keys in files, comments, issues or reports.
- No session without a task (it costs money and a sandbox).
- No model or provider change during a running task without approval.
- No merge, tag or publication from a session without Peter's word.

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
