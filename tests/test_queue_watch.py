import io
import json
import subprocess
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest.mock import Mock, call, mock_open, patch

from scripts.queue_watch import (
    ROLES,
    block,
    comments_of,
    dedupe,
    delivered,
    event_id,
    gh,
    is_bot,
    is_own_marker,
    main,
    marker,
    plan,
    post,
    recipients,
)


def payload(labels=(), body="", sender="ploeffler", number=100):
    return {
        "action": "labeled",
        "sender": {"login": sender},
        "issue": {
            "number": number,
            "updated_at": "2026-12-15T20:00:00Z",
            "labels": [{"name": name} for name in labels],
            "body": body,
        },
    }


class RoutingTest(unittest.TestCase):
    def test_routing_role_and_client(self):
        result = recipients(["an:GW-CODE", "an:claude"], "ploeffler")
        self.assertEqual(result, [{"role": "GW-CODE", "client": "claude"}])

    def test_planning_role_does_not_fall_back_to_all_roles(self):
        self.assertEqual(recipients(["an:GW-PLAN", "an:gpt"], "ploeffler"),
                         [{"role": "GW-PLAN", "client": "gpt"}])

    def test_routing_role_only(self):
        self.assertEqual(recipients(["an:GW-CODE"], "ploeffler"),
                         [{"role": "GW-CODE", "client": None}])

    def test_routing_client_only(self):
        result = recipients(["an:claude"], "ploeffler")
        self.assertEqual({entry["role"] for entry in result}, set(ROLES))
        self.assertTrue(all(entry["client"] == "claude" for entry in result))

    def test_routing_no_labels(self):
        self.assertEqual(recipients(["bug"], "ploeffler"), [])
        self.assertEqual(recipients([], "ploeffler"), [])

    def test_broadcast_per_role(self):
        result = recipients(["an:alle"], "ploeffler")
        self.assertEqual([entry["role"] for entry in result], list(ROLES))
        self.assertTrue(all(entry["client"] is None for entry in result))

    def test_alle_rejected_for_other_actor(self):
        self.assertEqual(recipients(["an:alle"], "fremde-rolle"), [])
        result = plan(payload(["an:alle"], sender="fremde-rolle"))
        self.assertEqual(result["recipients"], [])
        self.assertTrue(any("an:alle" in line for line in result["skipped"]))


class BlockTest(unittest.TestCase):
    text = (
        "Vorrede, die niemanden interessiert.\n\n"
        "## Auftrag\n\nBitte #1299 umsetzen, Branch fix/1299.\n\n"
        "## Übergabe\n\nQ12 fertig, PR #1339.\n\n"
        "## Prüfbericht\n\nvalidate grün, 240 Tests.\n\n"
        "## Blockiert\n\nNichts.\n"
    )

    def test_block_extraction_four_headings(self):
        self.assertEqual(block(self.text), "Bitte #1299 umsetzen, Branch fix/1299.")
        self.assertEqual(block("## Übergabe\n\nQ12 fertig."), "Q12 fertig.")
        self.assertEqual(block("## Prüfbericht\n\nvalidate grün."), "validate grün.")
        self.assertEqual(block("## Blockiert\n\nWarten auf Freigabe."), "Warten auf Freigabe.")

    def test_block_only_section(self):
        result = block(self.text)
        self.assertNotIn("Vorrede", result)
        self.assertNotIn("Q12 fertig", result)
        self.assertNotIn("##", result)

    def test_block_ends_at_deeper_heading(self):
        self.assertEqual(block("## Auftrag\n\nText\n#### Intern\nAnderer Inhalt"), "Text")

    def test_block_without_heading(self):
        text = "Kurzer Auftrag ohne Überschrift.\n\nZweiter Absatz, nicht mehr relevant."
        self.assertEqual(block(text), "Kurzer Auftrag ohne Überschrift.")

    def test_block_empty(self):
        self.assertEqual(block(""), "")
        self.assertEqual(block(None), "")


class DedupeTest(unittest.TestCase):
    def test_dedupe_marker(self):
        mark = marker("comment-7", "GW-CODE", "claude")
        comments = [{"body": "anderes"}, {"body": f"{mark}\nZustellung"}]
        self.assertTrue(dedupe(comments, mark))
        self.assertFalse(dedupe(comments, marker("comment-7", "GW-CODE", "gpt")))
        self.assertFalse(dedupe([], mark))

    def test_dedupe_role_wide(self):
        comments = [{"body": marker("issue-100-labeled-2026-12-15T20:00:00Z", "GW-CODE", None)}]
        self.assertTrue(delivered(comments, "issue-100-labeled-2026-12-15T20:00:00Z", "GW-CODE"))
        self.assertFalse(delivered(comments, "issue-100-labeled-2026-12-15T20:00:00Z", "GW-AGENT"))

    def test_plan_skips_delivered(self):
        data = payload(["an:GW-CODE"])
        mark = marker(event_id(data), "GW-CODE", None)
        result = plan(data, [{"body": mark}])
        self.assertEqual(result["recipients"], [])
        self.assertTrue(any("schon zugestellt" in line for line in result["skipped"]))


    def test_partial_delivery_resumes_only_missing_client(self):
        data = payload(["an:GW-CODE", "an:claude", "an:gpt"])
        first = {"body": marker(event_id(data), "GW-CODE", "claude")}
        remaining = plan(data, [first])["recipients"]
        self.assertEqual([entry["client"] for entry in remaining], ["gpt"])
        self.assertEqual(plan(data, [first, {"body": remaining[0]["marker"]}])["recipients"], [])
        wildcard = {"body": marker(event_id(data), "GW-CODE")}
        self.assertEqual(plan(data, [wildcard])["recipients"], [])

    def test_marker_on_second_page_prevents_duplicate_write(self):
        data = payload(["an:GW-CODE"])
        second_page = "https://api.github.com/repositories/123/issues/100/comments?page=2"
        first = response([{"body": "anderes"}] * 100, headers=f'Link: <{second_page}>; rel="next"\n')
        second = response([{"body": marker(event_id(data), "GW-CODE")}])
        with patch("scripts.queue_watch.subprocess.run", side_effect=[first, second]) as run:
            existing = comments_of("fixture/repo", 100)
            self.assertEqual(len(existing), 101)
            self.assertEqual(run.call_args.args[0][-1], second_page)
            self.assertEqual(post("fixture/repo", plan(data, existing)), [])
            self.assertEqual(run.call_count, 2)


class BotTest(unittest.TestCase):
    def test_bot_ignored(self):
        for login in ("github-actions[bot]", "renovate-bot", "github-actions", ""):
            self.assertTrue(is_bot(login), login)
        self.assertFalse(is_bot("ploeffler"))

    def test_bot_payload_produces_nothing(self):
        result = plan(payload(["an:GW-CODE"], sender="github-actions[bot]"))
        self.assertEqual(result["recipients"], [])
        self.assertTrue(any("Bot" in line for line in result["skipped"]))

    def test_bot_sender_type_is_ignored_even_without_bot_suffix(self):
        data = payload(["an:GW-CODE"], sender="custom-integration")
        data["sender"]["type"] = "Bot"
        self.assertEqual(plan(data)["recipients"], [])

    def test_own_marker_is_not_trigger(self):
        data = payload(["an:GW-CODE"], body=marker("comment-1", "GW-CODE", "claude"))
        self.assertTrue(is_own_marker(data["issue"]["body"]))
        self.assertEqual(plan(data)["recipients"], [])


class DryRunTest(unittest.TestCase):
    def test_dry_run_no_post(self):
        result = plan(payload(["an:GW-CODE", "an:claude"]), dry_run=True)
        self.assertEqual(len(result["recipients"]), 1)
        posted = post("ploeffler/GhostWriter", result)
        self.assertEqual(posted, ["trocken GW-CODE/claude"])


    def test_dispatch_dry_run_never_calls_github(self):
        for data in ({"inputs": {"dry_run": "true"}}, payload(["an:GW-CODE"])):
            with self.subTest(data=data), patch("scripts.queue_watch.os.path.exists", return_value=True), \
                    patch("scripts.queue_watch.open", mock_open(read_data=json.dumps(data)), create=True), \
                    patch("scripts.queue_watch.gh") as api, redirect_stdout(io.StringIO()):
                self.assertEqual(main(["--event", "fixture.json", "--dry-run"]), 0)
                api.assert_not_called()


def response(body, status=200, headers="", error=""):
    return subprocess.CompletedProcess(
        [], int(status >= 400), f"HTTP/2.0 {status}\n{headers}\n{json.dumps(body)}", error,
    )


class WriteLimitsTest(unittest.TestCase):
    def test_serial_writes_wait_one_second(self):
        result = plan(payload(["an:GW-CODE", "an:claude", "an:gpt"]))
        sequence = Mock()
        with patch("scripts.queue_watch.gh", sequence.request), patch("scripts.queue_watch.time.sleep", sequence.wait):
            post("fixture/repo", result)
        self.assertEqual([entry[0] for entry in sequence.mock_calls], ["request", "wait", "request"])
        sequence.wait.assert_called_once_with(1)

    def test_retry_after_then_success(self):
        limited = response({}, 429, "Retry-After: 7\n", "HTTP 429")
        with patch("scripts.queue_watch.subprocess.run", side_effect=[limited, response({"id": 8})]) as run, \
                patch("scripts.queue_watch.time.sleep") as wait, redirect_stderr(io.StringIO()):
            self.assertEqual(gh("fixture", "POST")[0], {"id": 8})
        self.assertEqual(run.call_count, 2)
        wait.assert_called_once_with(7)

    def test_primary_limit_waits_for_reset(self):
        limited = response({}, 403, "X-RateLimit-Remaining: 0\nX-RateLimit-Reset: 1031\n", "HTTP 403")
        with patch("scripts.queue_watch.subprocess.run", side_effect=[limited, response([])]), \
                patch("scripts.queue_watch.time.time", return_value=1000), \
                patch("scripts.queue_watch.time.sleep") as wait, redirect_stderr(io.StringIO()):
            self.assertEqual(gh("fixture")[0], [])
        wait.assert_called_once_with(31)

    def test_secondary_limit_backs_off_and_stops_after_three_retries(self):
        limited = response({}, 403, error="HTTP 403: secondary rate limit")
        with patch("scripts.queue_watch.subprocess.run", return_value=limited) as run, \
                patch("scripts.queue_watch.time.sleep") as wait, redirect_stderr(io.StringIO()):
            with self.assertRaisesRegex(RuntimeError, "secondary rate limit"):
                gh("fixture", "POST")
        self.assertEqual(run.call_count, 4)
        self.assertEqual(wait.call_args_list, [call(60), call(120), call(240)])

    def test_other_write_error_is_not_retried(self):
        with patch("scripts.queue_watch.subprocess.run", return_value=response({}, 403, error="Forbidden")) as run, \
                patch("scripts.queue_watch.time.sleep") as wait:
            with self.assertRaisesRegex(RuntimeError, "Forbidden"):
                gh("fixture", "POST")
        run.assert_called_once()
        wait.assert_not_called()


if __name__ == "__main__":
    unittest.main()
