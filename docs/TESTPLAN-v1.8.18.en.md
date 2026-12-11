# Test plan v1.8.18

Test bed for the prepared release 1.8.18. This plan grants no release approval. [Deutsch](TESTPLAN-v1.8.18.md).

The automated checks and their results are in the release PR. The tables below are open manual re-checks, not claimed acceptances. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## Comparison with the sources

| Change | Checked implementation and regression |
|---|---|
| Feed reports changes, not books (#1117, Q153) | `scripts/site_feeds.py` (`snapshot`, `events_for`), `scripts/build_site.py` (`build_feed`); `tests/test_site_feeds.py` |
| At most 30 messages, bundling, A→B→A (#1117) | `scripts/site_feeds.py` (`MAX`, `event_id`, `load_state`); `tests/test_site_feeds.py` |
| Absolute links, autodiscovery, change history (#1117) | `scripts/site_feeds.py` (`rss`, `history_html`), `templates/site/base.html` (`$feed`); `tests/test_site_feeds.py` |
| State only from the published site (#1117) | `scripts/build_site.py` (`--feed-state`, `--feed-state-url`), `.github/workflows/site.yml`; `tests/test_site_feeds.py` |

## 1. Feed on a published library (⏳)

1. Publish a site with `public.site: true`; `rss.xml`, `aenderungen.html` and `feed-state.json` are then part of the site.
2. Change one section and publish: exactly one new message in the feed and in the history.
3. Change nothing and publish again: no new message, identical dates.
4. Set a section to `public: false`: it leaves the next state without its own message about the hidden text.
5. Revert a change (A→B→A): no third message.
6. Feed reader: entries appear with date and a link to the book page.

## 2. Offline and without an address (⏳)

1. `python3 scripts/build_site.py . -o _site --base-url https://… --feed-state previous.json` writes feed and history without network.
2. Without `--base-url` no feed and no autodiscovery entry appear.
3. An unreachable `--feed-state-url`: the build finishes and counts as a first run.

## 3. Open in the milestone

- Series feeds with volume reference (stage 2, #1028): 1.8.19.

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
