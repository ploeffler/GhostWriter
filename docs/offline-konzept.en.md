# Web app offline: concept and limits (stage 1)

**Status:** 14 Dec 2026 · **State:** planning, not built · **Basis:** #61, decisions in #217

This concept describes stage 1 of offline editing: the concept and the limits.
It is no promise and no guide. The build becomes its own issue after 1.9.10;
only there do code, tests and a user guide appear.

## Goal

A book should be editable in the browser without a connection. The web app clones
the user repository into browser storage with real Git, works offline by the same
rules as online, and reconciles on reconnect. The program itself still comes from
the main repository.

## Fixed decisions

- **Path 2:** real Git in the browser (decision 1 Nov 2026, #61).
- **Program:** from the main repository; app files are cached for offline start
  (service worker).
- **User repository:** the book is cloned into browser storage; a shallow clone
  of the book branch is enough.
- **Access:** the GitHub token stays in the user's browser and never enters the
  repository. Logging out deletes the token and, on request, the local copy, but
  only when everything is reconciled.
- **No silent merge:** if the other side changes the same files, the app shows a
  conflict form; only then is the push made.

## Proposed structure (not binding)

- Git in the browser with a JavaScript implementation (e.g. isomorphic-git).
- Persistent storage via OPFS or IndexedDB; the choice is open.
- One commit per action with `GhostWriter-Aktion:` as today.
- Approvals store the confirmed revision (`commit`) and the time.
- Work branch and “apply changes” or `changes.auto_merge` stay unchanged; offline
  only local commits are made.
- On reconnect: `fetch`, then push the work branch.

## Possible offline (planned)

- Reading all views.
- Editing text, goal and short description.
- Changing structure (create, reorder).
- Granting and withdrawing approvals.
- Editing characters (#53).

## Not possible offline

These buttons are greyed out with “needs a connection”:

- AI runs, except with a local model ([DIENSTE-NUTZEN.md](DIENSTE-NUTZEN.md)).
- Proof print and edition (GitHub Actions).
- Update check and library reconciliation with the main repository.

## Display and security

- Permanently visible: “offline · N changes waiting for reconciliation” or
  “reconciled at …”.
- Warn before closing while not reconciled.
- Request persistent storage (`navigator.storage.persist()`), show usage and warn
  when the browser could clear storage.
- Load large files (images, #54) only on demand.

## Limits and risks

- **Browser storage:** the browser can clear local data. Without persistent
  storage and reconciliation, offline work is not reliable.
- **Conflicts:** simultaneous changes to the same file need an understandable
  choice per file or section. Automatic merging is excluded.
- **Large books:** full clones and many images strain storage and load time. The
  shallow clone and on-demand loading limit this.
- **Mobile browsers:** storage limits and background behaviour differ; acceptance
  needs real devices.
- **Token:** a token in the browser is a risk. It is not logged, not synced and
  deleted on logout.
- **GitHub Pages:** renaming the repository changes the Pages address; that is not
  part of this concept (see #1072).
- **No server:** there is no service that collects or merges offline changes.

## Stages

1. **Stage 1 (this concept):** concept, limits, open questions. No build.
2. **Stage 2 (own issue after 1.9.10):** implementation with tests and acceptance
   on desktop and mobile.
3. **Stage 3 (optional):** local folder via the File System Access API for desktop
   browsers that support it.

## Open questions before the build

- OPFS or IndexedDB – which reliably carries large books and Safari?
- Which library and version, and how are updates applied safely?
- How fine is a conflict resolved: file, section or line?
- How is an offline approval evidenced when the confirmed commit is not yet
  pushed?
- Which storage limits apply per browser, and when is the user warned?
- How is the service-worker revision updated without losing running changes?
- Which browsers and devices are required for acceptance?

## References

- #61 – web app offline: user repository with Git in the browser
- #217 – decisions and work orders
- #35 – web app
- #53 – characters
- #54 – images
- #1072 – detect and handle a renamed repository
- [DIENSTE-NUTZEN.md](DIENSTE-NUTZEN.md) – local models
- [DATA-MODEL.md](DATA-MODEL.md) – approvals and `approvals.yml`

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
