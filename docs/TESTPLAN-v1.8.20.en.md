# Test plan v1.8.20

Check list for the prepared release 1.8.20. This plan grants no publication approval. [Deutsch](TESTPLAN-v1.8.20.md).

The automatic checks and their results are in the release pull request. The tables below are open manual checks, not claimed acceptances. Earlier test plans stay unchanged.

Legend: ✅ passed · ❌ failed · ⏳ open · — not applicable

## Technical comparison with the sources

| Change | Checked implementation and regression |
|---|---|
| Feed per series with volume reference (#1119, Q154) | `scripts/site_feeds.py` (`series_slug`, `series_feeds`, volume in `rss`), `scripts/build_site.py`; `tests/test_site_feeds.py` |
| Shared history, 30 events per series (#1119) | `scripts/site_feeds.py` (`events_for`, `state['series']`); `tests/test_site_feeds.py` |
| Links on the home page (#1119) | `scripts/build_site.py` (`series_feed_links`); `tests/test_site_feeds.py` |

## 1. Series feed on a published library (⏳)

1. Publish a library with at least two series and two volumes each.
2. Home page: each series has an RSS link below the shelf; the link opens that series' feed.
3. Change one volume of a series: only that series' feed and the library feed show the new message.
4. Check a message of a series volume: it carries “Volume <number>: …” and the same ID as in the library feed.
5. A series without changes: its feed stays valid and empty.
6. A single volume without a series: appears only in the library feed.

## 2. Limits (⏳)

1. Without `--base-url` neither library nor series feeds appear.
2. More than 30 messages of one series: the feed shows the 30 newest, older history stays in the state.

## 3. Open in the milestone

- Mini tier for weak phones (#1110): still waiting for the trial run.

---<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
