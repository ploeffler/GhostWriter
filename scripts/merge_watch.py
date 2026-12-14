#!/usr/bin/env python3
"""Merge-Wächter (#1205): übernimmt grüne, ausdrücklich freigegebene PRs.

Der Wächter ersetzt keine Freigabe. Er mergt nur PRs, die

- das Label `merge-bereit` tragen und kein Entwurf sind,
- gegen `main` gehen und nicht aus `release/*` kommen,
- am aktuellen Kopf `validate` und `library` grün haben,
- keinen offenen Änderungswunsch und kein `braucht-entscheidung` tragen.

Danach räumt er die `in-arbeit:*`-Labels ab und schreibt eine Zeile ins
Queue-Issue. Je Lauf höchstens ein Merge.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys

QUEUE_ISSUE = 806
LABEL_READY = "merge-bereit"
LABEL_BLOCK = "braucht-entscheidung"
REQUIRED_CHECKS = ("validate", "library")
MERGE_METHOD = "merge"


def evaluate(pr, checks, review_decision="APPROVED"):
    """Entscheidet über einen PR. Reine Funktion, ohne Netzwerk."""
    labels = {label["name"] for label in pr.get("labels") or []}
    if pr.get("draft"):
        return False, "Entwurf"
    if LABEL_READY not in labels:
        return False, f"Label {LABEL_READY} fehlt"
    if LABEL_BLOCK in labels:
        return False, f"Label {LABEL_BLOCK} gesetzt"
    if (pr.get("base") or {}).get("ref") != "main":
        return False, "Basis ist nicht main"
    head = (pr.get("head") or {}).get("ref") or ""
    if head.startswith("release/"):
        return False, "Release-Branch"
    if pr.get("mergeable_state") not in (None, "clean"):
        return False, f"Zustand {pr.get('mergeable_state')}"
    if review_decision == "CHANGES_REQUESTED":
        return False, "offener Änderungswunsch"
    by_name = {}
    for run in checks or []:
        name = run.get("name") or ""
        if name in REQUIRED_CHECKS:
            by_name[name] = run
    for name in REQUIRED_CHECKS:
        run = by_name.get(name)
        if run is None:
            return False, f"Prüfung {name} fehlt"
        if run.get("status") != "completed" or run.get("conclusion") != "success":
            return False, f"Prüfung {name} nicht grün"
    return True, "bereit"


def gh(path, method="GET", fields=None):
    cmd = ["gh", "api", "-X", method, path]
    for key, value in (fields or {}).items():
        cmd += ["-f", f"{key}={value}"]
    out = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[:300])
    return json.loads(out.stdout) if out.stdout.strip() else {}


def latest_review_decision(repo, number):
    reviews = gh(f"repos/{repo}/pulls/{number}/reviews?per_page=100")
    latest = {}
    for review in reviews:
        user = (review.get("user") or {}).get("login")
        if user and review.get("state") in ("APPROVED", "CHANGES_REQUESTED", "DISMISSED"):
            latest[user] = review["state"]
    if "CHANGES_REQUESTED" in latest.values():
        return "CHANGES_REQUESTED"
    return "APPROVED"


def ensure_label(repo):
    try:
        gh(f"repos/{repo}/labels/{LABEL_READY}")
    except RuntimeError:
        gh(f"repos/{repo}/labels", "POST",
           {"name": LABEL_READY, "color": "0e8a16",
            "description": "Grün geprüft und freigegeben; der Merge-Wächter übernimmt den PR"})


def candidates(repo):
    return [pr for pr in gh(f"repos/{repo}/pulls?state=open&per_page=100") if not pr.get("draft")]


def merge_one(repo, pr, dry_run):
    number = pr["number"]
    sha = pr["head"]["sha"]
    if dry_run:
        return f"(Trockenlauf) #{number} wäre gemergt worden, Kopf {sha[:7]}"
    gh(f"repos/{repo}/pulls/{number}/merge", "PUT",
       {"merge_method": MERGE_METHOD, "sha": sha})
    for label in pr.get("labels") or []:
        if label["name"].startswith("in-arbeit"):
            try:
                gh(f"repos/{repo}/issues/{number}/labels/{label['name']}", "DELETE")
            except RuntimeError:
                pass
    merged = gh(f"repos/{repo}/pulls/{number}")
    commit = (merged.get("merge_commit_sha") or "")[:7]
    gh(f"repos/{repo}/issues/{QUEUE_ISSUE}/comments", "POST", {
        "body": f"Merge-Wächter: #{number} als Merge-Commit `{commit}` übernommen "
                f"(Kopf `{sha[:7]}`, `validate` und `library` grün)."})
    return f"#{number} gemergt als {commit}"


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default="ploeffler/GhostWriter")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)

    ensure_label(args.repo)
    skipped, merged = [], []
    for pr in candidates(args.repo):
        checks = gh(f"repos/{args.repo}/commits/{pr['head']['sha']}/check-runs").get("check_runs") or []
        ok, reason = evaluate(pr, checks, latest_review_decision(args.repo, pr["number"]))
        if not ok:
            skipped.append(f"#{pr['number']}: {reason}")
            continue
        merged.append(merge_one(args.repo, pr, args.dry_run))
        break

    for line in merged:
        print(line)
    if not merged:
        print("Kein PR bereit.")
    for line in skipped:
        print(f"übersprungen {line}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
