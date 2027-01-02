import base64
import io
import pathlib
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

import yaml

from scripts import merge_watch
from scripts.merge_watch import (
    AUTO_MERGE_BIS,
    auto_merge_allowed,
    auto_ready,
    checks_label,
    conflict_reason,
    decide,
    evaluate,
    merge_one,
    needs_attention,
    repo_variable,
    resolve_bis,
    split_names,
)

ROOT = pathlib.Path(__file__).resolve().parent.parent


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


def run(name, conclusion, ident=None, started="2026-12-23T18:10:00Z"):
    entry = {"name": name, "status": "completed", "conclusion": conclusion, "started_at": started}
    if ident is not None:
        entry["id"] = ident
    return entry


class FakeApi:
    """Steht für die GitHub-API; nur die vom Wächter genutzten Wege."""

    def __init__(self, pulls, conflicts=(), fail_dispatch=False, version="1.9.20"):
        self.pulls = pulls
        self.conflicts = set(conflicts)
        self.fail_dispatch = fail_dispatch
        self.calls = []
        self.manifest = base64.b64encode(f"version: {version}\n".encode()).decode()

    def __call__(self, path, method="GET", fields=None, accept=None):
        self.calls.append((method, path))
        if path.endswith("/labels/merge-bereit"):
            return {"name": "merge-bereit"}
        if "/actions/variables/" in path:
            return {"value": "1.9.20"}
        if path.endswith("/contents/ghostwriter-manifest.yml"):
            return {"content": self.manifest}
        if path.endswith("/pulls?state=open&per_page=100"):
            return self.pulls
        if path.endswith("/check-runs"):
            return {"check_runs": [{"name": "validate", "status": "completed", "conclusion": "success"}]}
        if path.endswith("/reviews?per_page=100"):
            return []
        if path.endswith("/actions/workflows/validate.yml/dispatches"):
            if self.fail_dispatch:
                raise RuntimeError("gh: Resource not accessible by integration (HTTP 403)")
            return {}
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


class NewestRunTests(unittest.TestCase):
    """#1858: Je Prüfname zählt der neueste Lauf, nicht der letzte der Liste."""

    def test_newer_success_beside_older_skipped_is_ready(self):
        runs = [run("validate", "success", 158827399650), run("validate", "skipped", 158827154385)]
        for ordered in (runs, list(reversed(runs))):
            ok, reason = evaluate(pr(), ordered)
            self.assertTrue(ok, reason)

    def test_newer_skipped_after_older_success_blocks(self):
        runs = [run("validate", "skipped", 158837164829), run("validate", "success", 158827399650)]
        for ordered in (runs, list(reversed(runs))):
            ok, reason = evaluate(pr(), ordered)
            self.assertFalse(ok)
            self.assertEqual(reason, "Prüfung validate nicht grün")

    def test_newest_run_by_start_time_without_ids(self):
        older = run("validate", "skipped", started="2026-12-23T18:09:00Z")
        newer = run("validate", "success", started="2026-12-23T18:10:00Z")
        ok, reason = evaluate(pr(), [newer, older])
        self.assertTrue(ok, reason)

    def test_stale_failure_does_not_alert(self):
        runs = [run("validate", "success", 2), run("validate", "failure", 1)]
        self.assertIsNone(needs_attention(pr(), runs, "APPROVED"))

    def test_newest_failure_alerts(self):
        runs = [run("validate", "failure", 2), run("validate", "success", 1)]
        self.assertIn("validate", needs_attention(pr(), runs, "APPROVED"))


class DecideTests(unittest.TestCase):
    """#1859: Bei Label merge-bereit nennt der Wächter den echten Grund."""

    def decide(self, runs=None, **changes):
        runs = checks() if runs is None else runs

        def api(path, method="GET", fields=None, accept=None):
            if path.endswith("/check-runs"):
                return {"check_runs": runs}
            if path.endswith("/reviews?per_page=100"):
                return []
            if "/commits/" in path:
                return {"commit": {"committer": {"date": "2026-12-23T18:00:00Z"}}}
            raise AssertionError(f"unerwarteter Aufruf {method} {path}")

        with patch("scripts.merge_watch.gh", api):
            return decide("o/r", pr(**changes), 5)

    def test_labelled_draft_names_the_draft(self):
        self.assertEqual(self.decide(draft=True), (False, "Entwurf", False))

    def test_labelled_block_label_names_the_block(self):
        ok, reason, _ = self.decide(labels=[{"name": "merge-bereit"}, {"name": "braucht-entscheidung"}])
        self.assertFalse(ok)
        self.assertEqual(reason, "Label braucht-entscheidung gesetzt")

    def test_labelled_red_check_names_the_check(self):
        ok, reason, _ = self.decide(checks(validate="failure"))
        self.assertFalse(ok)
        self.assertEqual(reason, "Prüfung validate nicht grün")

    def test_labelled_green_pr_is_merged(self):
        self.assertEqual(self.decide(), (True, "bereit", False))

    def test_unlabelled_green_pr_is_labelled_by_the_watch(self):
        ok, reason, labelled = self.decide(labels=[])
        self.assertTrue(ok, reason)
        self.assertTrue(labelled)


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
    def test_default_boundary_reaches_2_4_0(self):
        self.assertEqual(AUTO_MERGE_BIS, "2.4.0")
        self.assertTrue(auto_merge_allowed("1.9.31"))
        self.assertTrue(auto_merge_allowed("2.1.0"))
        self.assertTrue(auto_merge_allowed("2.2.0"))
        self.assertTrue(auto_merge_allowed("2.3.0"))
        self.assertTrue(auto_merge_allowed("2.4.0"))
        self.assertFalse(auto_merge_allowed("2.4.1"))

    def test_auto_ready_reports_default_boundary(self):
        ok, reason = auto_ready(pr(labels=[]), checks(), "APPROVED", 99, 5, "2.4.1")
        self.assertFalse(ok)
        self.assertIn("Auto-Merge endet mit 2.4.0", reason)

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

    def test_label_path_respects_boundary(self):
        """#1466: `merge-bereit` überspringt die Versionsgrenze nicht."""
        ok, reason = evaluate(pr(), checks(), version="1.9.22", bis="1.9.21")
        self.assertFalse(ok)
        self.assertIn("Dauerfreigabe", reason)
        self.assertIn("1.9.21", reason)

    def test_label_path_merges_at_boundary(self):
        ok, reason = evaluate(pr(), checks(), version="1.9.21", bis="1.9.21")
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

    def test_merge_starts_validate_on_main(self):
        api = FakeApi([])
        with patch("scripts.merge_watch.gh", api):
            done, line = merge_one("o/r", pr(number=12), dry_run=False)
        self.assertTrue(done)
        self.assertIn(("POST", "repos/o/r/actions/workflows/validate.yml/dispatches"), api.calls)
        self.assertIn("validate` auf `main` gestartet", line)

    def test_failed_dispatch_keeps_the_merge_result(self):
        api = FakeApi([], fail_dispatch=True)
        with patch("scripts.merge_watch.gh", api):
            done, line = merge_one("o/r", pr(number=13), dry_run=False)
        self.assertTrue(done)
        self.assertIn("#13 gemergt", line)
        self.assertIn("nicht gestartet", line)
        self.assertEqual(api.calls.count(("POST", "repos/o/r/issues/806/comments")), 1)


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
        self.assertEqual(
            api.calls.count(("POST", "repos/o/r/actions/workflows/validate.yml/dispatches")), 1)


class MainLoopBoundaryTests(unittest.TestCase):
    """#1466: Auch ein gelabelter PR bleibt hinter der Grenze liegen."""

    def test_labelled_pr_beyond_boundary_is_not_merged(self):
        api = FakeApi([pr(number=31, head={"ref": "fix/31", "sha": "c" * 40})], version="1.9.22")
        out = io.StringIO()
        with patch("scripts.merge_watch.gh", api), redirect_stdout(out):
            code = merge_watch.main(["--repo", "o/r", "--bis", "1.9.21"])
        text = out.getvalue()
        self.assertEqual(code, 0)
        self.assertIn("übersprungen #31", text)
        self.assertIn("Dauerfreigabe", text)
        self.assertFalse([path for method, path in api.calls if path.endswith("/merge")])
        self.assertIn("Kein PR bereit.", text)

    def test_labelled_pr_at_boundary_is_merged(self):
        api = FakeApi([pr(number=32, head={"ref": "fix/32", "sha": "d" * 40})], version="1.9.21")
        out = io.StringIO()
        with patch("scripts.merge_watch.gh", api), redirect_stdout(out):
            merge_watch.main(["--repo", "o/r", "--bis", "1.9.21"])
        self.assertIn(("PUT", "repos/o/r/pulls/32/merge"), api.calls)
        self.assertIn("#32 gemergt", out.getvalue())


class WorkflowPermissionTests(unittest.TestCase):
    """#1519: Der Wächter startet `validate` per API und braucht dafür `actions: write`."""

    def setUp(self):
        self.data = yaml.safe_load(
            (ROOT / ".github" / "workflows" / "merge-watch.yml").read_text(encoding="utf-8"))

    def test_token_may_start_workflows(self):
        self.assertEqual(self.data["permissions"].get("actions"), "write")

    def test_merge_still_writes_contents_and_comments(self):
        self.assertEqual(self.data["permissions"].get("contents"), "write")
        self.assertEqual(self.data["permissions"].get("issues"), "write")

    def test_boundary_comes_from_repository_variable(self):
        """#1593: Die Grenze steht in der Repository-Variable, nicht mehr nur im Programm."""
        text = (ROOT / ".github" / "workflows" / "merge-watch.yml").read_text(encoding="utf-8")
        self.assertIn("AUTO_MERGE_BIS: ${{ vars.AUTO_MERGE_BIS }}", text)
        self.assertIn('--bis "$AUTO_MERGE_BIS"', text)


class CheckNameTests(unittest.TestCase):
    """Geprüfte Checks sind einstellbar (#1593, Q422); ohne Angabe bleibt alles wie bisher."""

    def test_default_checks_stay_validate_and_library(self):
        self.assertTrue(evaluate(pr(), checks())[0])
        ok, reason = evaluate(pr(), [{"name": "library", "status": "completed", "conclusion": "success"}])
        self.assertFalse(ok)
        self.assertIn("validate", reason)

    def test_custom_required_check(self):
        ok, reason = evaluate(pr(), [{"name": "test", "status": "completed", "conclusion": "success"}],
                              required=("test",), optional=())
        self.assertTrue(ok, reason)

    def test_custom_check_missing_blocks(self):
        ok, reason = evaluate(pr(), checks(), required=("test",), optional=())
        self.assertFalse(ok)
        self.assertIn("Prüfung test fehlt", reason)

    def test_custom_optional_check_counts_when_running(self):
        runs = [{"name": "test", "status": "completed", "conclusion": "success"},
                {"name": "lint", "status": "completed", "conclusion": "failure"}]
        ok, reason = evaluate(pr(), runs, required=("test",), optional=("lint",))
        self.assertFalse(ok)
        self.assertIn("lint", reason)
        ok, reason = evaluate(pr(), runs[:1], required=("test",), optional=("lint",))
        self.assertTrue(ok, reason)

    def test_auto_ready_uses_custom_checks(self):
        runs = [{"name": "test", "status": "completed", "conclusion": "success"}]
        ok, reason = auto_ready(pr(labels=[]), runs, "APPROVED", 99, 5, "1.9.21", "1.9.21", ("test",), ())
        self.assertTrue(ok, reason)

    def test_split_names_accepts_list_and_comma(self):
        self.assertEqual(split_names(["a,b", " c"]), ("a", "b", "c"))
        self.assertEqual(split_names(["a", "a"]), ("a",))
        self.assertEqual(split_names(""), ())
        self.assertEqual(split_names([], ("validate",)), ("validate",))

    def test_checks_label(self):
        self.assertEqual(checks_label(), "`validate` und `library`")
        self.assertEqual(checks_label(("test",), ()), "`test`")
        self.assertEqual(checks_label(("test", "lint"), ("docs",)), "`test`, `lint` und `docs`")
        self.assertEqual(checks_label((), ()), "Prüfungen")


class BoundaryTests(unittest.TestCase):
    """Grenze aus der Repository-Variable, Konstante nur Rückfall (#1593, Q422)."""

    def test_explicit_value_wins(self):
        self.assertEqual(resolve_bis("1.9.31", "1.9.25", "1.9.22"), ("1.9.31", "Angabe"))

    def test_target_variable_wins_over_program_variable(self):
        self.assertEqual(resolve_bis(None, "1.9.25", "1.9.22"), ("1.9.25", "Variable des Repositories"))

    def test_program_variable_used_when_target_has_none(self):
        self.assertEqual(resolve_bis(None, None, "1.9.22"), ("1.9.22", "Variable des Hauptrepositories"))

    def test_constant_is_only_fallback(self):
        self.assertEqual(resolve_bis(), (AUTO_MERGE_BIS, "Rückfall im Programm"))
        self.assertEqual(resolve_bis(None, "", "  "), (AUTO_MERGE_BIS, "Rückfall im Programm"))

    def test_repo_variable_reads_value(self):
        with patch("scripts.merge_watch.gh", return_value={"value": "1.9.31"}) as gh:
            self.assertEqual(repo_variable("o/r"), "1.9.31")
        gh.assert_called_once_with("repos/o/r/actions/variables/AUTO_MERGE_BIS")

    def test_repo_variable_missing_is_none(self):
        with patch("scripts.merge_watch.gh", side_effect=RuntimeError("gh: Not Found (HTTP 404)")):
            self.assertIsNone(repo_variable("o/r"))

    def test_repo_variable_empty_is_none(self):
        with patch("scripts.merge_watch.gh", return_value={"value": "  "}):
            self.assertIsNone(repo_variable("o/r"))

    def test_repo_variable_other_shape_is_none(self):
        with patch("scripts.merge_watch.gh", return_value=[]):
            self.assertIsNone(repo_variable("o/r"))


class MainWiringTests(unittest.TestCase):
    """Ohne eigene Angaben bleibt das Verhalten im Hauptrepository gleich (#1593)."""

    def run_main(self, argv, variable=None, version="1.9.21"):
        out = io.StringIO()
        with patch("scripts.merge_watch.ensure_label") as label, \
                patch("scripts.merge_watch.repo_variable", return_value=variable) as var, \
                patch("scripts.merge_watch.current_version", return_value=version) as cur, \
                patch("scripts.merge_watch.candidates", return_value=[]):
            with redirect_stdout(out):
                self.assertEqual(merge_watch.main(argv), 0)
        return out.getvalue(), label, var, cur

    def test_default_run_keeps_main_repository(self):
        text, label, var, cur = self.run_main([], variable="1.9.31")
        label.assert_called_once_with("ploeffler/GhostWriter")
        var.assert_called_once_with("ploeffler/GhostWriter")
        cur.assert_called_once_with("ploeffler/GhostWriter")
        self.assertIn("Auto-Merge bis 1.9.31 (Variable des Repositories)", text)
        self.assertIn("Geprüfte Checks: `validate` und `library`", text)
        self.assertIn("Queue-Issue 806", text)
        self.assertIn("Prüfstart validate.yml", text)

    def test_missing_variable_falls_back_to_constant(self):
        text, _, _, _ = self.run_main([], variable=None)
        self.assertIn(f"Auto-Merge bis {AUTO_MERGE_BIS} (Rückfall im Programm)", text)

    def test_empty_bis_from_workflow_falls_back(self):
        text, _, _, _ = self.run_main(["--bis", ""], variable=None)
        self.assertIn("(Rückfall im Programm)", text)

    def test_other_repository_with_own_checks_and_no_queue(self):
        text, label, var, cur = self.run_main(
            ["--repo", "ploeffler/ghostwriter-ui", "--check", "test", "--optional-check", "",
             "--queue-issue", "0", "--validate-workflow", "0"], variable=None, version="1.9.21")
        label.assert_called_once_with("ploeffler/ghostwriter-ui")
        self.assertEqual([call.args[0] for call in var.call_args_list],
                         ["ploeffler/ghostwriter-ui", "ploeffler/GhostWriter"])
        cur.assert_called_once_with("ploeffler/GhostWriter")
        self.assertIn(f"Auto-Merge bis {AUTO_MERGE_BIS} (Rückfall im Programm)", text)
        self.assertIn("Geprüfte Checks: `test`", text)
        self.assertIn("Queue-Issue keins", text)
        self.assertIn("Prüfstart keiner", text)

    def test_explicit_bis_wins_without_variable_call(self):
        text, _, var, _ = self.run_main(["--bis", "1.9.40"], variable="1.9.31")
        self.assertIn("Auto-Merge bis 1.9.40 (Angabe)", text)
        var.assert_not_called()


class QueueAndDispatchTests(unittest.TestCase):
    """Queue-Eintrag und Prüfstart sind abschaltbar (#1593, Q422)."""

    def calls(self, **kwargs):
        calls, sent = [], []

        def fake(path, method="GET", fields=None, accept=None):
            calls.append((method, path))
            if fields:
                sent.append((path, fields))
            return {"merge_commit_sha": "c" * 40} if path.endswith("/pulls/7") else {}

        with patch("scripts.merge_watch.gh", fake):
            done, line = merge_one("o/r", pr(number=7), dry_run=False, **kwargs)
        return done, line, calls, sent

    def test_other_repository_without_queue_and_dispatch(self):
        done, line, calls, _ = self.calls(queue_issue=0, checks_text="`test`", validate_workflow="")
        self.assertTrue(done)
        self.assertEqual(line, "#7 gemergt als ccccccc")
        self.assertNotIn(("POST", "repos/o/r/issues/806/comments"), calls)
        self.assertFalse([path for method, path in calls if "dispatches" in path])

    def test_custom_check_names_appear_in_the_queue_note(self):
        done, line, calls, sent = self.calls(queue_issue=806, checks_text="`test`", validate_workflow="test.yml")
        self.assertTrue(done)
        self.assertIn(("POST", "repos/o/r/actions/workflows/test.yml/dispatches"), calls)
        self.assertIn(("POST", "repos/o/r/issues/806/comments"), calls)
        body = [fields["body"] for path, fields in sent if path.endswith("/issues/806/comments")][0]
        self.assertIn("`test` grün", body)
        self.assertIn("Prüfung `test` auf `main` gestartet", line)


if __name__ == "__main__":
    unittest.main()
