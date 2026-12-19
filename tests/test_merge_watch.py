import base64
import io
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

from scripts import merge_watch
from scripts.merge_watch import (
    AUTO_MERGE_BIS,
    auto_merge_allowed,
    auto_ready,
    conflict_reason,
    evaluate,
    merge_one,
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


class FakeApi:
    """Steht für die GitHub-API; nur die vom Wächter genutzten Wege."""

    def __init__(self, pulls, conflicts=()):
        self.pulls = pulls
        self.conflicts = set(conflicts)
        self.calls = []
        self.manifest = base64.b64encode(b"version: 1.9.20\n").decode()

    def __call__(self, path, method="GET", fields=None, accept=None):
        self.calls.append((method, path))
        if path.endswith("/labels/merge-bereit"):
            return {"name": "merge-bereit"}
        if path.endswith("/contents/ghostwriter-manifest.yml"):
            return {"content": self.manifest}
        if path.endswith("/pulls?state=open&per_page=100"):
            return self.pulls
        if path.endswith("/check-runs"):
            return {"check_runs": [{"name": "validate", "status": "completed", "conclusion": "success"}]}
        if path.endswith("/reviews?per_page=100"):
            return []
        if path.endswith("/merge"):
            number = int(path.split("/")[-2])
            if number in self.conflicts:
                raise RuntimeError("gh: Pull Request has merge conflicts (HTTP 405)")
            return {"merged": True}
        if "/pulls/" in path:
            return {"merge_commit_sha": "c" * 40}
        if "/commits/" in path:
            return {"commit": {"committer": {"date": "2026-12-18T10:00:00Z"}}}
        if path.endswith("/comments"):
            return {}
        raise AssertionError(f"unerwarteter Aufruf {method} {path}")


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

    def test_conflict_is_named_instead_of_missing_check(self):
        runs = [{"name": "validate", "status": "completed", "conclusion": "success"}]
        ok, reason = evaluate(pr(mergeable_state=None, mergeable=False), runs)
        self.assertFalse(ok)
        self.assertIn("Konflikt", reason)
        self.assertNotIn("Prüfung", reason)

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

    def test_conflict_with_unknown_state_needs_attention(self):
        reason = needs_attention(pr(mergeable_state=None, mergeable=False), checks(), "APPROVED")
        self.assertIn("Konflikt", reason)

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


class ConflictReasonTests(unittest.TestCase):
    def test_conflict_405_is_skipped(self):
        self.assertIn("Konflikt", conflict_reason("gh: Pull Request has merge conflicts (HTTP 405)"))

    def test_changed_head_409_is_skipped(self):
        reason = conflict_reason("gh: Head branch was modified. Review and try the merge again. (HTTP 409)")
        self.assertIn("409", reason)

    def test_conflict_without_status_is_skipped(self):
        self.assertIn("Konflikt", conflict_reason("gh: Pull Request has merge conflicts"))

    def test_other_error_is_not_a_conflict(self):
        self.assertIsNone(conflict_reason("gh: Not Found (HTTP 404)"))


class MergeOneTests(unittest.TestCase):
    def test_conflict_returns_skip_instead_of_crash(self):
        api = FakeApi([], conflicts=[7])
        with patch("scripts.merge_watch.gh", api):
            done, line = merge_one("o/r", pr(number=7), dry_run=False)
        self.assertFalse(done)
        self.assertIn("Konflikt", line)
        self.assertNotIn(("POST", "repos/o/r/issues/806/comments"), api.calls)

    def test_changed_head_is_skipped(self):
        def api(path, method="GET", fields=None, accept=None):
            raise RuntimeError("gh: Head branch was modified. Review and try the merge again. (HTTP 409)")

        with patch("scripts.merge_watch.gh", api):
            done, line = merge_one("o/r", pr(number=8), dry_run=False)
        self.assertFalse(done)
        self.assertIn("409", line)

    def test_other_errors_still_stop_the_run(self):
        def api(path, method="GET", fields=None, accept=None):
            raise RuntimeError("gh: Not Found (HTTP 404)")

        with patch("scripts.merge_watch.gh", api):
            with self.assertRaises(RuntimeError):
                merge_one("o/r", pr(number=9), dry_run=False)

    def test_dry_run_reports_without_network(self):
        def api(path, method="GET", fields=None, accept=None):
            raise AssertionError("kein Netzwerkzugriff im Trockenlauf")

        with patch("scripts.merge_watch.gh", api):
            done, line = merge_one("o/r", pr(number=10), dry_run=True)
        self.assertTrue(done)
        self.assertIn("Trockenlauf", line)

    def test_green_pr_is_merged(self):
        api = FakeApi([])
        with patch("scripts.merge_watch.gh", api):
            done, line = merge_one("o/r", pr(number=11), dry_run=False)
        self.assertTrue(done)
        self.assertIn("#11 gemergt", line)


class MainLoopTests(unittest.TestCase):
    def test_conflict_pr_does_not_stop_the_run(self):
        conflict = pr(number=21, head={"ref": "fix/21", "sha": "a" * 40})
        green = pr(number=22, head={"ref": "fix/22", "sha": "b" * 40})
        api = FakeApi([conflict, green], conflicts=[21])
        out = io.StringIO()
        with patch("scripts.merge_watch.gh", api), redirect_stdout(out):
            code = merge_watch.main(["--repo", "o/r"])
        text = out.getvalue()
        self.assertEqual(code, 0)
        self.assertIn("übersprungen #21: Konflikt mit main (HTTP 405)", text)
        self.assertIn("#22 gemergt", text)
        self.assertEqual(api.calls.count(("POST", "repos/o/r/issues/806/comments")), 1)


class OtherRepositoryTests(unittest.TestCase):
    """#1593: derselbe Wächter prüft ghostwriter-ui und ghostwriter-plugins mit."""

    def test_version_falls_back_to_the_version_file(self):
        def api(path, method="GET", fields=None, accept=None):
            if path.endswith("ghostwriter-manifest.yml"):
                raise RuntimeError("gh: Not Found (HTTP 404)")
            if path.endswith("/contents/VERSION"):
                return {"content": base64.b64encode(b"1.9.21-dev.1\n").decode()}
            raise AssertionError(path)
        with patch("scripts.merge_watch.gh", api):
            self.assertEqual(merge_watch.current_version("o/ui"), "1.9.21-dev.1")

    def test_version_of_a_repository_without_both_files_is_none(self):
        def api(path, method="GET", fields=None, accept=None):
            raise RuntimeError("gh: Not Found (HTTP 404)")
        with patch("scripts.merge_watch.gh", api):
            self.assertIsNone(merge_watch.current_version("o/ui"))

    def test_own_check_name_is_required(self):
        ok, reason = evaluate(pr(), checks(), required=("test",))
        self.assertFalse(ok)
        self.assertIn("test", reason)

    def test_green_own_check_is_enough(self):
        runs = [{"name": "test", "status": "completed", "conclusion": "success"}]
        ok, reason = evaluate(pr(), runs, required=("test",))
        self.assertTrue(ok, reason)

    def test_development_version_counts_as_its_release(self):
        self.assertTrue(auto_merge_allowed("1.9.21-dev.3", "1.9.21"))

    def test_queue_note_falls_back_to_the_pull_request(self):
        def api(path, method="GET", fields=None, accept=None):
            if path.endswith("issues/806/comments"):
                raise RuntimeError("gh: Not Found (HTTP 404)")
            return {}
        with patch("scripts.merge_watch.gh", api):
            self.assertEqual(merge_watch.queue_note("o/ui", 7, "Zeile"), "repos/o/ui/issues/7/comments")

    def test_main_names_the_required_checks(self):
        out = io.StringIO()
        api = FakeApi([])
        with patch("scripts.merge_watch.gh", api), redirect_stdout(out):
            merge_watch.main(["--repo", "o/ui", "--checks", "test"])
        self.assertIn("Pflichtprüfungen test", out.getvalue())


if __name__ == "__main__":
    unittest.main()
