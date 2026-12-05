# Saving, merging and finalizing

[Deutsch](SPEICHERN.md) · English

[User guide](USER-GUIDE.en.md) · [Book lifecycle](BOOK-LIFECYCLE.en.md) · [Creation cycle](CREATION-CYCLE.en.md) · **Saving and merging**

A result in the chat is not yet durably saved to the repository. Two paths are available: book changes update the book's working version; a conversation backup preserves the discussion and its results separately from the manuscript. Both paths distinguish **saved**, **merged** and **content approved**.

![Saving workflow with separate paths for book changes and conversation backups, their states and separate finalizing](bilder/ablaeufe/speichern-en.png)

[Open the scalable SVG diagram](bilder/ablaeufe/speichern-en.svg)

## Save and merge book changes

The assistant checks the current book version and required permissions, collects all related changes for one task and validates them together. Only then are they saved as one commit in the shared change package. Unchanged content does not create another commit.

Changed startup instructions and skills also require a fresh check before writing. The local `workflow_support.py … guard` helper treats changes and deletions to `START.md`, `CLAUDE.md`, `AGENTS.md`, files under `docs/start/` and files under `.claude/skills/`, including personal skills, as context changes. It only checks the supplied Git versions; current remote data and an atomic check when subsequently saving are still required.

The local `standabgleich.py` snapshot also records a fingerprint of `scripts/`, `schemas/`, `integrations/`, `templates/`, `assets/`, `.github/workflows/`, `workflow.yml`, `providers.yml` and `ghostwriter-manifest.yml` in the checked program version. Changes there require a refresh even when the version number and recorded upstream commit remain unchanged. Older snapshots without this fingerprint remain readable but require a fresh snapshot before writing. This does not compare uncommitted local edits or refresh remote references automatically.

When no working branch was selected in a snapshot, the comparison also observes the expected branch name from the manifest. A newly appearing or changed candidate with a different head from the book requires checking its assignment and open pull request before writing. The candidate is not automatically used as the reading version. An already recorded unselected candidate or a branch identical to the book does not trigger this warning; branches for other books remain unrelated.

If the selected working version is fully contained in the book history, the comparison uses the current book version for data-version and index checks even while the working branch still exists. It reports the completed merge and requests a fresh reading from the book branch. Additional unmerged working commits remain selected; a reset or diverged working branch is not treated as a completed merge. This read-only check neither deletes branches nor grants content approval.

With an `origin` remote configured, the local state comparison and handover resolve ordinary branch names only from `origin` tracking references. After `fetch --prune`, a remaining local branch must not conceal a deleted remote branch. Without `origin`, local branches remain usable. To deliberately inspect a local branch or tag, use its full `refs/heads/...` or `refs/tags/...` name. Missing tracking references require fetching and checking the remote fetch configuration; they do not prove deletion on the server by themselves.

The handover helper also fetches with `--prune` when `--fetch` is requested. If a working branch has disappeared, it verifies that the saved working commit is contained in the book history: completed merges require a refresh; missing, unmerged or unverifiable work is a conflict and must not be overwritten.

After confirmed upload, the state is **saved, not yet merged**. You can view and continue working on that version; views read from the open change package. Changes reach the merged book version only after **Apply changes**. You confirm the current version shown to you. If it changes meanwhile, the revised package must be shown again.

The confirmation shows the total number of changes and at most the five most recent entries. For larger packages it states how many earlier entries are omitted. “Show all changes” opens the full list (`render_view.py changes-merge --alle`). Confirmation still covers the entire change package and its current version.

If you deliberately enabled **immediate application** (`changes.auto_merge: true`), ordinary book changes are merged automatically after saving. Content approvals remain separate explicit decisions. An edition always has its own change package and requires explicit merge confirmation.

## Back up and resume conversation work

**Save session** preserves accessible messages, research, brainstorming and alternatives, decisions, drafts, planning and open questions. A summary does not replace the underlying content. Manual saves use one commit per changed coherent topic; automatic answer backups append only the new question, original answer, result and open points in one commit. Each session uses one shared change package.

After every evaluated section answer, upload and verify one small session record containing the new question, original answer, result and open points without another confirmation. Only then show the summary or next question. Open questions do not block saving. Manual session saving and discussion completion still preserve the full accessible conversation. A completed discussion additionally records its conclusion when all discussed points are resolved or deferred; this grants no section approval. The process requires an executing assistant and write access, not independent background monitoring.

After confirmed upload, the session is **backed up, not yet merged**. **Merge session backup** authorises validation, diagnosis, a safe technical repair attempt and revalidation. The package is merged only after successful checks. Auto-merge does not apply to conversation backups. Neither manuscript nor content approvals change.

**Open packages in the web app:** The web app's project overview shows all open change packages on the book state, not only your own: conversation backups, packages from Claude threads and others, each with author, branch and link (readers see only the count). You take over packages from others there only with **Übernehmen** and a second click, and only if they merge cleanly. They never flow into the version the app reads or writes. The chat view counts the same (`render_view.py --open-pulls`) as a hint; the widget template for it is still missing, so until then the hint appears only in the text view.

**Load session** reads saved content to resume work, including from an open change package. Loading neither saves nor merges. Missing messages or attachments remain visible. See [session backup](SESSION-BACKUP.en.md) for commands, storage, privacy and practical limits.

## Distinguish the states

These terms describe storage status; they are not additional section or chapter states. The [user glossary](USER-GLOSSARY.en.md#saving-and-merging) explains them briefly.

| State | Meaning |
|---|---|
| Prepared | In the chat or local staging buffer; not yet durably saved to the repository. |
| Saved / backed up, not yet merged | Upload is confirmed; the change package remains open. |
| Checks running | Requirements, content and current version are being checked; the merge is not confirmed yet. |
| Merged | The package is in its intended target after a confirmed merge. |
| Finalized | A separate explicit decision confirms the exact manuscript version and locks it (formerly “content approved”). |
| Not saved / still pending / blocked | An operation failed or needs clarification; report the actual retained state. |

## Finalizing is a separate decision

**Allow writing** authorises drafting; **finalize section** confirms the exact section text and locks it; **finalize chapter** confirms the assembled chapter. **Reopen** undoes either. Saving, successful technical checks and merging do not grant any of them (technically they are approvals, #292). An eligible content approval can be recorded in an open change package; the diagram does not require merging first.

**Text changed after finalizing (#563):** If a finalized section was changed by a commit without being reopened first, the check reports "Manuskript-Fingerabdruck weicht von der letzten Freigabe ab" (manuscript fingerprint differs from the last approval). The way out: the finalize view (`render_view.py . approval-section N.M`) shows **Finalize the changed text again** instead of "already finalized", with the changed paragraphs compared to the last approval. Confirming logs "revoked" and "granted" with the new fingerprint in one commit; status and writing permission stay. To discard the change instead, reopen the section as usual or restore the old text. **Protection before the commit (#595):** Before saving a manuscript the assistant checks with `python3 scripts/workflow_support.py <book> approved-drift <files>` (also in the answer of `guard` as `approved_changes`) whether a finalized section or part would change; it then warns and offers “Finalize the changed text again” instead of waiting for `validate` to fail. If an update fails because of differing fingerprints, the failure issue “GhostWriter-Update fehlgeschlagen” lists the command per section under **Reparaturweg** (repair path: `render_view.py . approval-section N.M`); after confirming, starting the update again is enough.

## Reviewing notes

In the notes review (#367, [editorial review](EDITORIAL-REVIEW.en.md#reviewing-notes-notes-review-367)) each answer is written to the dialogue file without further confirmation; it is **committed** per completed theme or round, with the command “Zwischenstand speichern” (save interim state) and when the review ends (also “later”): a round is one task, not every card (#609). Until then the answers exist only in the working copy and are lost if the chat breaks off, so the assistant reports the interim states. Only the dialogue file `editorial/durchsicht-<date>.yml` changes, not the manuscript. Applying (`hinweise.py apply`) is an ordinary book change with its own change step; finalized sections or chapters must be reopened explicitly first. Merging works as for other book changes; with “merge immediately” or “merge when green” only after the repository checks pass.

Since 1.8.8, “Umsetzen prüfen” (check implementation) reports “Abschnitt nicht lesbar: später erneut prüfen” (section unreadable: check again later) when a section file is missing or unreadable. That section remains blocked; reload and check again. Readable sections are still checked individually. The message grants neither writing nor finalization permission.

When merging or finalizing, the web app checks the displayed state against the full current commit identifier. If the state changed, it must be reloaded and confirmed again; the earlier confirmation does not apply to the new state. A shortened identifier in the view is no longer sent as the complete GitHub identifier.

## If an operation fails

If affected files have changed meanwhile, compare versions again before writing. Do not bypass conflicts, missing permissions or unclear decisions. Before retrying a merge after a connection error, check whether the first attempt already succeeded.

A success message requires a confirmed result. If upload succeeded but merging failed, the content remains **saved and pending**. If upload is unconfirmed, do not describe the new version as durably backed up. Existing backups remain available; the assistant reports the concrete blocker and the next required step.

## Personal approval authority and content evidence

A name in `approvals.yml` is not proof of identity. Before granting new approvals, `python scripts/approval_authority.py BOOK actor` checks the personally authenticated GitHub account. Repository owners may approve; organisation ownership must be verifiable as an active owner membership through GitHub. Write permission alone does not grant content-approval authority. Missing access blocks approval. Automated GitHub Actions jobs cannot grant new personal approvals, even when a user token has been configured; they may verify existing personal evidence for publication.

Publishable output also requires personal **content evidence** for the exact book state and edition. Proofs, previews and working/reading copies remain available without it. The evidence binds technical approval states, core rules, images, sources, cover data and effective series data too. Changing those inputs requires new evidence. It is checked before building, after building and before publication; API failure or withdrawn authority blocks publication.

1. Explicitly confirm and record approvals as before; use the verified account for `by` in new entries. Existing historical names remain unchanged and are not retrospectively authenticated.
2. Save the intended book state as a commit on its working branch, then in that working copy run `python scripts/approval_authority.py BOOK prepare --edition 1`. Its output contains only repository ID, book branch, edition, purpose and a content hash, without book text.
   Without a local runtime, run the manual GitHub Action **Persönlichen Inhaltsnachweis vorbereiten oder prüfen** (`approval.yml`) on that exact working branch, with `action: prepare`, `edition` and optional `omnibus`. Its artifact `persoenlicher-inhaltsnachweis` contains the same JSON text. The action only reads data; it neither grants approval nor writes book files.
3. After checking the content, the owner or explicitly delegated approver submits **that complete JSON text as a GitHub pull request review**. A submitted `COMMENT` review works, including on one's own changes; a generic “LGTM” does not. Do not submit it automatically on the user's behalf. Pending reviews, bots and dismissed reviews do not qualify. Reviews edited after submission or by another account are also rejected; submit a new review instead of editing one.
4. Verify and attach the submitted review with `python scripts/approval_authority.py BOOK attach --edition 1 --pull-request 12 --review-id 34`. The reviewed commit must be locally available and contain the same book data; fetch the PR source commit first if needed. Only successful verification adds `authority` to `approvals.yml`; the command creates neither a commit nor an upload. Normal saving and merging rules still apply. Without a local runtime, save the review IDs as pending evidence using the existing file tools, then run the same read-only action with `action: check` on that exact saved branch. Only a successful result verifies the evidence; a successful save alone does not.
5. `python scripts/approval_authority.py BOOK check --edition 1` checks current evidence. `python scripts/validate_project.py BOOK --verify-authority` adds personal content verification to the otherwise structural project check. Edition builders and publishable book/chapter assembly require evidence regardless of this optional validator argument.

For an omnibus, add `--omnibus ser-id` to `prepare`, `attach` and `check`. Evidence is bound to that purpose and cannot be reused as a normal book approval. The published volume states are bound through local edition tags; new or changed tags require new evidence. Omnibus checking also requires personal evidence.

**Delegated approvers:** `python scripts/approval_authority.py BOOK delegate --delegate-login NAME` only prepares delegation text. A valid, personally attributed owner review containing that exact text grants authority for that book branch in that repository. It cannot be reused for another book. When attaching a delegate's evidence, also supply `--delegation-pull-request 12 --delegation-review-id 35`. Delegates cannot delegate further. **Cloud sessions (#918):** If GraphQL is not reachable, the script checks the review over REST: `updated_at` must be present and not later than `submitted_at`, otherwise approval stays blocked; for `delegate` the target account is found through the repository's collaborators if needed, and every block names its concrete reason. Dismissing the owner review or changing its text invalidates the delegation. Repository write access, `by`, commit authors and editable lists of names do not replace this evidence. **Web app (Q66, #924):** In the web app the owner delegates another account for several books in one run under “Bevollmächtigungen” (delegations), without commands or hand-written JSON: choose books, check the target account, confirm with a safety prompt. The app creates one shared carrier pull request as a draft (empty commit on its own branch, nothing on the book, do not merge) and submits one `COMMENT` review per book with exactly the text of `delegate`, using the owner's token on an explicit click. The result table checks each delegation like `approval_authority.py` (REST) and shows existing delegations and revocations. **Team entry (#949):** A team entry with `role: editor` and `approve: true` counts as a basis for approval only if the commit that set it came from the owner's account or arrived through a pull request the owner merged in the same repository (REST only, no GraphQL). Removing and re-adding the entry by editors inherits no earlier owner origin; if the history cannot be checked (more than 100 commits, unreadable), approval stays blocked. `actor` and the confirmations name the basis (`basis`: `owner`, `team`, `delegation`); otherwise the script says “team entry not by the owner, does not count”.

**Existing books:** Historical entries are not rewritten automatically. Before the next publishable output, an authorised person must explicitly confirm the current content with new evidence. This confirms today's state, not each old entry's historical identity. Draft work and proofs remain possible without access. Organisation permissions, real reviews and individual client flows still need practical acceptance.

GitHub remains the existing storage and identity provider; no GhostWriter management service is introduced. Verification only reads GitHub's [review endpoints](https://docs.github.com/en/rest/pulls/reviews), additionally checks original-review metadata through the read-only [GitHub GraphQL query](https://docs.github.com/en/graphql/reference/pulls), and, where needed, reads [organisation membership](https://docs.github.com/en/rest/orgs/members). Personal accounts are required; shared credentials cannot distinguish the people using them. Anyone allowed to alter program files or publish directly outside GhostWriter can bypass local checks; this does not claim an additional GitHub access boundary.

### Delegation requests in the web app

A personally signed-in editor with GitHub write access selects books under “Bevollmächtigungen” and sends “Anfrage an den Eigentümer senden” (send request to the owner). The app creates an issue in the same repository with a fixed template and label `ghostwriter:bevollmaechtigung`: confirmed personal account, repository identifier and book branches, never book text. Issues must be enabled and the token additionally needs Issues read and write access. If access is missing, the app explains the obstacle; it does not pretend that authority was granted.

The owner sees “Offene Anfragen” (open requests), checks the account and books, and can choose “Konto und Bücher übernehmen” (use account and books). This only fills the selection. Only “Bevollmächtigen” (authorize) followed by the owner's safety confirmation submits personal reviews. The author identifier, unchanged template and existing book branches are checked again; changing the account or repository stops the operation. Evidence is checked before the result comment and again before closing. Only when every requested book has valid evidence and the request is unchanged does the app comment on the issue with review references and close it. If evidence is withdrawn during commenting, the request remains open; an already written result comment may remain. A subset, failure or changed request leaves it open. A request alone never grants approval authority, changes a manuscript or replaces personal confirmation. Since 1.8.9: review checking no longer depends on how the repository name is capitalized (#983); existing `buch/` branches can be selected even before “Bücherregal aktualisieren” (refresh bookshelf) and the message names missing branches (#1019); “Zum Eigentümer-Konto wechseln” (switch to the owner account) goes to the owner without signing out when that account is stored on the device (#964, see [User guide, several accounts](USER-GUIDE.en.md#several-accounts-on-one-device)).

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
