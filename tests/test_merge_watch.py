import unittest

from scripts.merge_watch import (
    AUTO_MERGE_BIS,
    auto_merge_allowed,
    auto_ready,
    evaluate,
    needs_attention,
)


def pr(**changes):
    base = {
        "number": 1,
        "draft": False,
        "labels": [{"name": "merge-bereit"}],
        "base": {"ref": "main"},
        "head": {"ref": "feat/1-x", "sha": "a" * 40},
        "mergeable_state": "clean",
    }
    base.update(changes)
    return base


def checks(validate="success", library="success", extra=None):
    runs = [
        {"name": "validate", "status": "completed", "conclusion": validate},
        {"name": "library", "status": "completed", "conclusion": library},
    ]
    return runs + (extra or [])


class EvaluateTests(unittest.TestCase):
    def test_green_pr_is_ready(self):
        self.assertEqual(evaluate(pr(), checks()), (True, "bereit"))

    def test_draft_is_never_merged(self):
        ok, reason = evaluate(pr(draft=True), checks())
        self.assertFalse(ok)
        self.assertIn("Entwurf", reason)

    def test_missing_label_blocks(self):
        ok, reason = evaluate(pr(labels=[]), checks())
        self.assertFalse(ok)
        self.assertIn("merge-bereit", reason)

    def test_decision_label_blocks(self):
        ok, reason = evaluate(pr(labels=[{"name": "merge-bereit"}, {"name": "braucht-entscheidung"}]), checks())
        self.assertFalse(ok)
        self.assertIn("braucht-entscheidung", reason)

    def test_other_base_blocks(self):
        ok, reason = evaluate(pr(base={"ref": "release/1.9.7"}), checks())
        self.assertFalse(ok)
        self.assertIn("main", reason)

    def test_release_branch_needs_explicit_label(self):
        ok, reason = evaluate(pr(labels=[], head={"ref": "release/1.9.7", "sha": "b" * 40}), checks())
        self.assertFalse(ok)
        self.assertIn("merge-bereit", reason)

    def test_labelled_release_branch_is_merged(self):
        ok, _ = evaluate(pr(head={"ref": "release/1.9.7", "sha": "b" * 40}), checks())
        self.assertTrue(ok)

    def test_unclean_state_blocks(self):
        ok, reason = evaluate(pr(mergeable_state="dirty"), checks())
        self.assertFalse(ok)
        self.assertIn("dirty", reason)

    def test_changes_requested_blocks(self):
        ok, reason = evaluate(pr(), checks(), review_decision="CHANGES_REQUESTED")
        self.assertFalse(ok)
        self.assertIn("Änderungswunsch", reason)

    def test_failing_validate_blocks(self):
        ok, reason = evaluate(pr(), checks(validate="failure"))
        self.assertFalse(ok)
        self.assertIn("validate", reason)

    def test_pending_library_blocks(self):
        runs = [{"name": "validate", "status": "completed", "conclusion": "success"},
                {"name": "library", "status": "in_progress", "conclusion": None}]
        ok, reason = evaluate(pr(), runs)
        self.assertFalse(ok)
        self.assertIn("library", reason)

    def test_missing_library_is_not_applicable(self):
        ok, reason = evaluate(pr(), [{"name": "validate", "status": "completed", "conclusion": "success"}])
        self.assertTrue(ok, reason)

    def test_missing_validate_blocks(self):
        ok, reason = evaluate(pr(), [{"name": "library", "status": "completed", "conclusion": "success"}])
        self.assertFalse(ok)
        self.assertIn("validate", reason)

    def test_unknown_check_state_is_not_ready(self):
        ok, _ = evaluate(pr(mergeable_state=None), checks())
        self.assertTrue(ok)


class AutoReadyTests(unittest.TestCase):
    def test_green_resting_pr_is_labelled_and_merged(self):
        ok, reason = auto_ready(pr(labels=[]), checks(), "APPROVED", 12)
        self.assertTrue(ok, reason)

    def test_young_head_waits(self):
        ok, reason = auto_ready(pr(labels=[]), checks(), "APPROVED", 1)
        self.assertFalse(ok)
        self.assertIn("Minuten", reason)

    def test_release_branch_is_never_auto_merged(self):
        ok, reason = auto_ready(pr(labels=[], head={"ref": "release/1.9.7", "sha": "b" * 40}), checks(), "APPROVED", 99)
        self.assertFalse(ok)
        self.assertIn("Label", reason)

    def test_already_labelled_is_not_relabelled(self):
        ok, reason = auto_ready(pr(), checks(), "APPROVED", 99)
        self.assertFalse(ok)
        self.assertIn("schon gesetzt", reason)

    def test_draft_is_not_auto_labelled(self):
        ok, reason = auto_ready(pr(labels=[], draft=True), checks(), "APPROVED", 99)
        self.assertFalse(ok)
        self.assertIn("Entwurf", reason)

    def test_red_check_blocks_auto(self):
        ok, reason = auto_ready(pr(labels=[]), checks(library="failure"), "APPROVED", 99)
        self.assertFalse(ok)
        self.assertIn("library", reason)

    def test_unknown_head_age_waits(self):
        ok, reason = auto_ready(pr(labels=[]), checks(), "APPROVED", None)
        self.assertFalse(ok)
        self.assertIn("Alter", reason)

    def test_block_label_blocks_auto(self):
        ok, reason = auto_ready(pr(labels=[{"name": "braucht-entscheidung"}]), checks(), "APPROVED", 99)
        self.assertFalse(ok)
        self.assertIn("braucht-entscheidung", reason)


class AttentionTests(unittest.TestCase):
    def test_conflict_needs_attention(self):
        self.assertIn("Konflikt", needs_attention(pr(mergeable_state="dirty"), checks(), "APPROVED"))

    def test_failed_check_needs_attention(self):
        reason = needs_attention(pr(), checks(validate="failure"), "APPROVED")
        self.assertIn("validate", reason)

    def test_pending_check_is_not_an_alert(self):
        runs = [{"name": "validate", "status": "in_progress", "conclusion": None}]
        self.assertIsNone(needs_attention(pr(), runs, "APPROVED"))

    def test_unlabelled_pr_is_quiet(self):
        self.assertIsNone(needs_attention(pr(labels=[]), checks(validate="failure"), "APPROVED"))


class VersionBoundTests(unittest.TestCase):
    def test_default_boundary_reaches_1_9_20(self):
        self.assertEqual(AUTO_MERGE_BIS, "1.9.20")
        self.assertTrue(auto_merge_allowed("1.9.20"))
        self.assertFalse(auto_merge_allowed("1.9.21"))

    def test_auto_ready_reports_default_boundary(self):
        ok, reason = auto_ready(pr(labels=[]), checks(), "APPROVED", 99, 5, "1.9.21")
        self.assertFalse(ok)
        self.assertIn("Auto-Merge endet mit 1.9.20", reason)

    def test_allowed_up_to_given_release(self):
        self.assertTrue(auto_merge_allowed("1.9.7", "1.9.10"))
        self.assertTrue(auto_merge_allowed("1.9.10", "1.9.10"))

    def test_blocked_after_given_release(self):
        self.assertFalse(auto_merge_allowed("1.9.11", "1.9.10"))
        self.assertFalse(auto_merge_allowed("2.0.0", "1.9.10"))

    def test_auto_ready_stops_after_release(self):
        ok, reason = auto_ready(pr(labels=[]), checks(), "APPROVED", 99, 5, "1.9.11", "1.9.10")
        self.assertFalse(ok)
        self.assertIn("Auto-Merge endet", reason)

    def test_auto_ready_runs_before_release(self):
        ok, reason = auto_ready(pr(labels=[]), checks(), "APPROVED", 99, 5, "1.9.9", "1.9.10")
        self.assertTrue(ok, reason)


if __name__ == "__main__":
    unittest.main()
