import unittest

from scripts.queue_watch import (
    ROLES,
    block,
    dedupe,
    delivered,
    event_id,
    is_bot,
    is_own_marker,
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


class BotTest(unittest.TestCase):
    def test_bot_ignored(self):
        for login in ("github-actions[bot]", "renovate-bot", "github-actions", ""):
            self.assertTrue(is_bot(login), login)
        self.assertFalse(is_bot("ploeffler"))

    def test_bot_payload_produces_nothing(self):
        result = plan(payload(["an:GW-CODE"], sender="github-actions[bot]"))
        self.assertEqual(result["recipients"], [])
        self.assertTrue(any("Bot" in line for line in result["skipped"]))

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


if __name__ == "__main__":
    unittest.main()
