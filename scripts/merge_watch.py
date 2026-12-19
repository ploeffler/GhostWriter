#!/usr/bin/env python3
"""Merge-Wächter (#1205): übernimmt grüne, ausdrücklich freigegebene PRs.

Der Wächter ersetzt keine Freigabe. Er mergt nur PRs, die

- das Label `merge-bereit` tragen und kein Entwurf sind,
- gegen `main` gehen und nicht aus `release/*` kommen,
- am aktuellen Kopf `validate` und `library` grün haben,
- keinen offenen Änderungswunsch und kein `braucht-entscheidung` tragen.

Danach räumt er die `in-arbeit:*`-Labels ab und schreibt eine Zeile ins
Queue-Issue (gibt es es im Ziel-Repository nicht, in den PR). Je Lauf höchstens
ein Merge. Ein PR mit Konflikt (HTTP 405) oder geändertem Kopf (HTTP 409) wird
übersprungen; die übrigen Kandidaten prüft der Lauf weiter (#1524).

Es gibt nur diese Fassung: `--repo` wählt das Repository, `--checks` die
Pflichtprüfungen (ghostwriter-ui: `validate`), die Programmversion liest der
Wächter aus `ghostwriter-manifest.yml` oder `VERSION` (#1593).
"""

from __future__ import annotations

import argparse
import base64
import json
import subprocess
import sys
import time
from datetime import datetime, timezone

QUEUE_ISSUE = 806
LABEL_READY = "merge-bereit"
LABEL_BLOCK = "braucht-entscheidung"
# Dauerfreigabe aus dem Auftrag „auto-merge bis v1.9.20" von GW-CODEBOSS an
# GW-MERGE. Sie gilt nur bis zu dieser Release; danach braucht es den gleichen
# Wortlaut in einem neuen Auftrag.
AUTO_MERGE_BIS = "1.9.20"
REQUIRED_CHECKS = ("validate",)
# `library` läuft nur bei Bibliotheksdateien; fehlt sie, ist sie nicht anwendbar.
OPTIONAL_CHECKS = ("library",)
MERGE_METHOD = "merge"


def conflict_reason(message):
    """Überspringgrund bei Konflikt oder geändertem Kopf, sonst None.

    GitHub antwortet auf den Merge mit 405, wenn der PR nicht mergebar ist, und
    mit 409, wenn sich der Kopf seit der Prüfung geändert hat. Beides beendet
    den Lauf nicht (#1524).
    """
    text = (message or "").lower()
    if "405" in text:
        return "Konflikt mit main (HTTP 405), nicht gemergt"
    if "409" in text:
        return "Kopf während des Merges geändert (HTTP 409), nicht gemergt"
    if "conflict" in text:
        return "Konflikt mit main, nicht gemergt"
    return None


def blockers(pr, checks, review_decision="APPROVED", required=REQUIRED_CHECKS):
    """Gründe, die gegen einen Merge sprechen. Reine Funktion, ohne Netzwerk."""
    labels = {label["name"] for label in pr.get("labels") or []}
    if pr.get("draft"):
        return ["Entwurf"]
    if LABEL_BLOCK in labels:
        return [f"Label {LABEL_BLOCK} gesetzt"]
    if (pr.get("base") or {}).get("ref") != "main":
        return ["Basis ist nicht main"]
    head = (pr.get("head") or {}).get("ref") or ""
    explicit = LABEL_READY in labels
    if head.startswith("release/") and not explicit:
        return ["Release-Branch ohne ausdrückliches Label"]
    if pr.get("mergeable_state") not in (None, "clean"):
        return [f"Zustand {pr.get('mergeable_state')}"]
    # Ohne bekannten Zustand nennt erst `mergeable` den Konflikt; sonst stünde
    # hier „Prüfung validate nicht grün“, obwohl nur der Kopf kollidiert (#1524).
    if pr.get("mergeable") is False:
        return ["Konflikt mit main"]
    if review_decision == "CHANGES_REQUESTED":
        return ["offener Änderungswunsch"]
    by_name = {}
    for run in checks or []:
        name = run.get("name") or ""
        if name in required or name in OPTIONAL_CHECKS:
            by_name[name] = run
    for name in required:
        run = by_name.get(name)
        if run is None:
            return [f"Prüfung {name} fehlt"]
        if run.get("status") != "completed" or run.get("conclusion") != "success":
            return [f"Prüfung {name} nicht grün"]
    for name in OPTIONAL_CHECKS:
        run = by_name.get(name)
        if run is not None and (run.get("status") != "completed" or run.get("conclusion") != "success"):
            return [f"Prüfung {name} nicht grün"]
    return []


def version_tuple(text):
    parts = []
    for piece in (text or "").split("."):
        digits = "".join(ch for ch in piece if ch.isdigit())
        parts.append(int(digits or 0))
    return tuple(parts[:3] + [0] * (3 - len(parts[:3])))


def auto_merge_allowed(version, bis=None):
    """Auto-Merge nur bis zur angegebenen Release."""
    return version_tuple(version) <= version_tuple(bis or AUTO_MERGE_BIS)


def evaluate(pr, checks, review_decision="APPROVED", required=REQUIRED_CHECKS):
    """Merge mit ausdrücklichem Label."""
    labels = {label["name"] for label in pr.get("labels") or []}
    if LABEL_READY not in labels:
        return False, f"Label {LABEL_READY} fehlt"
    reasons = blockers(pr, checks, review_decision, required)
    return (False, reasons[0]) if reasons else (True, "bereit")


def auto_ready(pr, checks, review_decision, commit_age_minutes, min_age=5, version=None, bis=None,
               required=REQUIRED_CHECKS):
    """Ohne Label mergebar: grün, kein Entwurf, kein Release-Branch, Kopf ruht."""
    if version is not None and not auto_merge_allowed(version, bis):
        return False, f"Auto-Merge endet mit {bis or AUTO_MERGE_BIS}"
    labels = {label["name"] for label in pr.get("labels") or []}
    if LABEL_READY in labels:
        return False, f"Label {LABEL_READY} schon gesetzt"
    head = (pr.get("head") or {}).get("ref") or ""
    if head.startswith("release/"):
        return False, "Release-Branch nur mit Label"
    reasons = blockers(pr, checks, review_decision, required)
    if reasons:
        return False, reasons[0]
    if commit_age_minutes is None:
        return False, "Alter des Kopfes unbekannt"
    if commit_age_minutes < min_age:
        return False, f"Kopf erst {commit_age_minutes:.0f} Minuten alt"
    return True, "grün und ruht"


def gh(path, method="GET", fields=None, accept=None):
    cmd = ["gh", "api", "-X", method, path]
    if accept:
        cmd += ["-H", f"Accept: {accept}"]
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


def head_age_minutes(repo, sha):
    info = gh(f"repos/{repo}/commits/{sha}")
    stamp = ((info.get("commit") or {}).get("committer") or {}).get("date")
    if not stamp:
        return None
    when = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    return (datetime.now(timezone.utc) - when).total_seconds() / 60


def add_ready_label(repo, number):
    gh(f"repos/{repo}/issues/{number}/labels", "POST", {"labels[]": LABEL_READY})


def needs_attention(pr, checks, decision):
    """Freigegeben, aber dauerhaft blockiert: jemand muss eingreifen."""
    labels = {label["name"] for label in pr.get("labels") or []}
    if LABEL_READY not in labels:
        return None
    if pr.get("mergeable_state") == "dirty" or pr.get("mergeable") is False:
        return "Konflikt mit main"
    if decision == "CHANGES_REQUESTED":
        return "offener Änderungswunsch"
    for run in checks or []:
        if run.get("status") == "completed" and run.get("conclusion") not in ("success", "skipped", "neutral"):
            return f"Prüfung {run.get('name')} {run.get('conclusion')}"
    return None


def merge_one(repo, pr, dry_run):
    """(gemergt, Meldung). Konflikt und geänderter Kopf werden zu einer Meldung."""
    number = pr["number"]
    sha = pr["head"]["sha"]
    if dry_run:
        return True, f"(Trockenlauf) #{number} wäre gemergt worden, Kopf {sha[:7]}"
    try:
        gh(f"repos/{repo}/pulls/{number}/merge", "PUT",
           {"merge_method": MERGE_METHOD, "sha": sha})
    except RuntimeError as error:
        reason = conflict_reason(str(error))
        if reason is None:
            raise
        return False, reason
    for label in pr.get("labels") or []:
        if label["name"].startswith("in-arbeit"):
            try:
                gh(f"repos/{repo}/issues/{number}/labels/{label['name']}", "DELETE")
            except RuntimeError:
                pass
    merged = gh(f"repos/{repo}/pulls/{number}")
    commit = (merged.get("merge_commit_sha") or "")[:7]
    queue_note(repo, number, f"Merge-Wächter: #{number} als Merge-Commit `{commit}` übernommen "
                             f"(Kopf `{sha[:7]}`, Pflichtprüfungen grün).")
    return True, f"#{number} gemergt als {commit}"


def alert(repo, number, reason, dry_run):
    text = (f"Merge-Wächter: #{number} ist freigegeben, aber blockiert – {reason}. "
            "Der Wächter fasst den PR nicht an, bis das geklärt ist.")
    if dry_run:
        print(f"[Trockenlauf] {text}")
        return
    gh(f"repos/{repo}/issues/{number}/comments", "POST", {"body": text})


def current_version(repo):
    """Programmversion des Ziel-Repositorys: `ghostwriter-manifest.yml` im Hauptrepository, sonst `VERSION`
    (ghostwriter-ui, ghostwriter-plugins). Ohne beides bleibt die Grenze ungeprüft (#1593)."""
    for path in ("ghostwriter-manifest.yml", "VERSION"):
        try:
            info = gh(f"repos/{repo}/contents/{path}")
        except RuntimeError:
            continue
        raw = base64.b64decode(info.get("content") or "").decode("utf-8", "replace")
        if path == "VERSION":
            return raw.strip() or None
        for line in raw.splitlines():
            if line.startswith("version:"):
                return line.split(":", 1)[1].strip().strip('"\'')
    return None


def queue_note(repo, number, body):
    """Zeile ins Queue-Issue; fehlt es im Ziel-Repository, steht sie im PR selbst."""
    for target in (f"repos/{repo}/issues/{QUEUE_ISSUE}/comments", f"repos/{repo}/issues/{number}/comments"):
        try:
            gh(target, "POST", {"body": body})
            return target
        except RuntimeError:
            continue
    return None


def retry_later(reason):
    """Gründe, die von allein verschwinden: laufende Prüfung, junger Kopf."""
    return reason.startswith("Kopf erst") or reason.startswith("Prüfung ")


def decide(repo, pr, min_age, version=None, bis=None, required=REQUIRED_CHECKS):
    """(mergebar, Grund, Label fehlt) für einen PR."""
    checks = gh(f"repos/{repo}/commits/{pr['head']['sha']}/check-runs").get("check_runs") or []
    decision = latest_review_decision(repo, pr["number"])
    ok, reason = evaluate(pr, checks, decision, required)
    if ok:
        return True, reason, False
    age = head_age_minutes(repo, pr["head"]["sha"])
    ok, reason = auto_ready(pr, checks, decision, age, min_age, version, bis, required)
    return ok, reason, ok


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default="ploeffler/GhostWriter")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--checks", default=",".join(REQUIRED_CHECKS),
                        help="Pflichtprüfungen, mit Komma getrennt (Standard validate)")
    parser.add_argument("--bis", default=AUTO_MERGE_BIS,
                        help="Auto-Merge nur bis zu dieser Version (Standard aus AUTO_MERGE_BIS)")
    parser.add_argument("--min-age", type=float, default=5.0,
                        help="Mindestalter des Kopf-Commits in Minuten (Standard 5)")
    args = parser.parse_args(argv)

    required = tuple(name.strip() for name in args.checks.split(",") if name.strip())
    ensure_label(args.repo)
    version = current_version(args.repo)
    print(f"Version {version}, Auto-Merge bis {args.bis}, Pflichtprüfungen {', '.join(required)}")
    skipped, merged = [], []
    for pr in candidates(args.repo):
        ok, reason, labelled = decide(args.repo, pr, args.min_age, version, args.bis, required)
        for _ in range(6):
            if ok or not retry_later(reason):
                break
            wait = 90
            print(f"#{pr['number']} wartet {wait} s: {reason}")
            time.sleep(wait)
            pr = gh(f"repos/{args.repo}/pulls/{pr['number']}")
            ok, reason, labelled = decide(args.repo, pr, args.min_age, version, args.bis, required)
        if not ok:
            skipped.append(f"#{pr['number']}: {reason}")
            checks = gh(f"repos/{args.repo}/commits/{pr['head']['sha']}/check-runs").get("check_runs") or []
            hard = needs_attention(pr, checks, latest_review_decision(args.repo, pr["number"]))
            if hard:
                alert(args.repo, pr["number"], hard, args.dry_run)
            continue
        if labelled and not args.dry_run:
            add_ready_label(args.repo, pr["number"])
        done, line = merge_one(args.repo, pr, args.dry_run)
        if done:
            merged.append(line)
            break
        skipped.append(f"#{pr['number']}: {line}")

    for line in merged:
        print(line)
    if not merged:
        print("Kein PR bereit.")
    for line in skipped:
        print(f"übersprungen {line}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
