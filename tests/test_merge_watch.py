import unittest

from scripts.merge_watch import evaluate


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

    def test_release_branch_is_never_merged(self):
        ok, reason = evaluate(pr(head={"ref": "release/1.9.7", "sha": "b" * 40}), checks())
        self.assertFalse(ok)
        self.assertIn("Release", reason)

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

    def test_missing_check_blocks(self):
        ok, reason = evaluate(pr(), [{"name": "validate", "status": "completed", "conclusion": "success"}])
        self.assertFalse(ok)
        self.assertIn("library", reason)

    def test_unknown_check_state_is_not_ready(self):
        ok, _ = evaluate(pr(mergeable_state=None), checks())
        self.assertTrue(ok)


if __name__ == "__main__":
    unittest.main()
