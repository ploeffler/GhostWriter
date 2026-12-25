#!/usr/bin/env python3
"""Merge-Wächter (#1205): übernimmt grüne, ausdrücklich freigegebene PRs.

Der Wächter ersetzt keine Freigabe. Er mergt nur PRs, die

- das Label `merge-bereit` tragen und kein Entwurf sind,
- gegen `main` gehen und nicht aus `release/*` kommen,
- am aktuellen Kopf `validate` und `library` grün haben,
- keinen offenen Änderungswunsch und kein `braucht-entscheidung` tragen,
- innerhalb der Dauerfreigabe liegen: auch das Label `merge-bereit` überspringt
  die Versionsgrenze nicht (#1466).

Danach räumt er die `in-arbeit:*`-Labels ab und schreibt eine Zeile ins
Queue-Issue. Je Lauf höchstens ein Merge. Ein PR mit Konflikt (HTTP 405) oder
geändertem Kopf (HTTP 409) wird übersprungen; die übrigen Kandidaten prüft der
Lauf weiter (#1524). Nach einem Merge stößt er `validate` auf `main` an, weil ein
Merge mit `GITHUB_TOKEN` keinen Push-Lauf auslöst (#1519).

Der Wächter ist für alle drei Repositories derselbe (#1593, Q422): `--repo`
wählt das Ziel, `--check` und `--optional-check` die geprüften Checks,
`--queue-issue 0` schaltet den Eintrag ins Queue-Issue ab und
`--validate-workflow` (leer oder 0) den Prüfstart nach dem Merge. Die Grenze der
Dauerfreigabe steht in der Repository-Variable `AUTO_MERGE_BIS`; die Konstante
unten ist nur der Rückfall, wenn die Variable fehlt. Verglichen wird immer die
Programmversion aus `--version-repo` (Standard: Hauptrepository). Ohne eigene
Angaben verhält sich der Wächter im Hauptrepository wie bisher.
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
PROGRAM_REPO = "ploeffler/GhostWriter"
VARIABLE_BIS = "AUTO_MERGE_BIS"
LABEL_READY = "merge-bereit"
LABEL_BLOCK = "braucht-entscheidung"
# Rückfall, wenn die Repository-Variable AUTO_MERGE_BIS fehlt (#1593): Stand der
# Dauerfreigabe „auto-merge bis v2.0.1“ von GW-CODEBOSS an GW-MERGE. Im
# Normalfall setzt GW-CODEBOSS die Variable vor jedem Start; die Konstante wird
# dann nicht mehr gepflegt.
AUTO_MERGE_BIS = "2.0.1"
REQUIRED_CHECKS = ("validate",)
# `library` läuft nur bei Bibliotheksdateien; fehlt sie, ist sie nicht anwendbar.
OPTIONAL_CHECKS = ("library",)
MERGE_METHOD = "merge"
VALIDATE_WORKFLOW = "validate.yml"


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


def run_order(run):
    """Vergleichsschlüssel für Prüfläufe: höchste ID, sonst spätestes `started_at`."""
    ident = run.get("id")
    stamp = str(run.get("started_at") or run.get("completed_at") or "")
    return (ident is not None, ident if ident is not None else 0, stamp)


def newest_by_name(checks):
    """Je Prüfname der neueste Lauf (#1858).

    Die GitHub-API liefert die Läufe nach ID absteigend, der letzte Eintrag ist
    damit der älteste. Ein übersprungener Lauf vom Push auf den Arbeitsbranch
    darf deshalb einen grünen Lauf desselben Namens nicht verdecken.
    """
    newest = {}
    for run in checks or []:
        name = run.get("name") or ""
        current = newest.get(name)
        if current is None or run_order(run) > run_order(current):
            newest[name] = run
    return newest


def blockers(pr, checks, review_decision="APPROVED", required=REQUIRED_CHECKS, optional=OPTIONAL_CHECKS):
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
    newest = newest_by_name(checks)
    for name in required:
        run = newest.get(name)
        if run is None:
            return [f"Prüfung {name} fehlt"]
        if run.get("status") != "completed" or run.get("conclusion") != "success":
            return [f"Prüfung {name} nicht grün"]
    for name in optional:
        run = newest.get(name)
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


def split_names(values, default=()):
    """Check-Namen aus einer Liste oder Komma-Liste; ohne Treffer die Vorgabe."""
    if isinstance(values, str):
        values = [values]
    names = []
    for value in values or ():
        for part in str(value).split(","):
            part = part.strip()
            if part and part not in names:
                names.append(part)
    return tuple(names) or tuple(default)


def resolve_bis(explicit=None, target_variable=None, program_variable=None):
    """(Grenze, Quelle): ausdrückliche Angabe, Variable des Ziels, des Hauptrepositories, Rückfall."""
    for value, source in ((explicit, "Angabe"),
                          (target_variable, "Variable des Repositories"),
                          (program_variable, "Variable des Hauptrepositories"),
                          (AUTO_MERGE_BIS, "Rückfall im Programm")):
        text = str(value).strip() if value is not None else ""
        if text:
            return text, source
    return AUTO_MERGE_BIS, "Rückfall im Programm"


def checks_label(required=REQUIRED_CHECKS, optional=OPTIONAL_CHECKS):
    """„`validate` und `library`“ für Meldungen."""
    names = [f"`{name}`" for name in tuple(required) + tuple(optional)]
    if not names:
        return "Prüfungen"
    if len(names) == 1:
        return names[0]
    return ", ".join(names[:-1]) + " und " + names[-1]


def repo_variable(repo, name=VARIABLE_BIS):
    """Wert einer Repository-Variable; fehlt sie oder ist sie leer, None."""
    try:
        data = gh(f"repos/{repo}/actions/variables/{name}")
    except RuntimeError:
        return None
    value = data.get("value") if isinstance(data, dict) else None
    text = str(value).strip() if value is not None else ""
    return text or None


def evaluate(pr, checks, review_decision="APPROVED", required=REQUIRED_CHECKS, optional=OPTIONAL_CHECKS,
             version=None, bis=None):
    """Merge mit ausdrücklichem Label; die Versionsgrenze gilt auch hier (#1466)."""
    if version is not None and not auto_merge_allowed(version, bis):
        return False, (f"Label {LABEL_READY} überspringt die Dauerfreigabe nicht: "
                       f"sie endet mit {bis or AUTO_MERGE_BIS}")
    labels = {label["name"] for label in pr.get("labels") or []}
    if LABEL_READY not in labels:
        return False, f"Label {LABEL_READY} fehlt"
    reasons = blockers(pr, checks, review_decision, required, optional)
    return (False, reasons[0]) if reasons else (True, "bereit")


def auto_ready(pr, checks, review_decision, commit_age_minutes, min_age=5, version=None, bis=None,
               required=REQUIRED_CHECKS, optional=OPTIONAL_CHECKS):
    """Ohne Label mergebar: grün, kein Entwurf, kein Release-Branch, Kopf ruht."""
    if version is not None and not auto_merge_allowed(version, bis):
        return False, f"Auto-Merge endet mit {bis or AUTO_MERGE_BIS}"
    labels = {label["name"] for label in pr.get("labels") or []}
    if LABEL_READY in labels:
        return False, f"Label {LABEL_READY} schon gesetzt"
    head = (pr.get("head") or {}).get("ref") or ""
    if head.startswith("release/"):
        return False, "Release-Branch nur mit Label"
    reasons = blockers(pr, checks, review_decision, required, optional)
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
    for run in newest_by_name(checks).values():
        if run.get("status") == "completed" and run.get("conclusion") not in ("success", "skipped", "neutral"):
            return f"Prüfung {run.get('name')} {run.get('conclusion')}"
    return None


def dispatch_validate(repo, workflow=VALIDATE_WORKFLOW):
    """Startet die Prüfung auf `main` (#1519)."""
    gh(f"repos/{repo}/actions/workflows/{workflow}/dispatches", "POST", {"ref": "main"})


def merge_one(repo, pr, dry_run, queue_issue=QUEUE_ISSUE, checks_text="`validate` und `library`",
              validate_workflow=VALIDATE_WORKFLOW):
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
    # Ein Fehlschlag beim Start darf den vollzogenen Merge nicht als Fehler melden.
    check = ""
    workflow_name = str(validate_workflow).rsplit(".yml", 1)[0] if validate_workflow else ""
    if validate_workflow:
        try:
            dispatch_validate(repo, validate_workflow)
            check = f" Prüfung `{workflow_name}` auf `main` gestartet."
        except RuntimeError as error:
            check = f" Prüfung `{workflow_name}` auf `main` nicht gestartet: {str(error)[:120]}"
    if queue_issue:
        gh(f"repos/{repo}/issues/{queue_issue}/comments", "POST", {
            "body": f"Merge-Wächter: #{number} als Merge-Commit `{commit}` übernommen "
                    f"(Kopf `{sha[:7]}`, {checks_text} grün).{check}"})
    detail = check.strip()
    return True, f"#{number} gemergt als {commit}" + (f", {detail}" if detail else "")


def alert(repo, number, reason, dry_run):
    text = (f"Merge-Wächter: #{number} ist freigegeben, aber blockiert – {reason}. "
            "Der Wächter fasst den PR nicht an, bis das geklärt ist.")
    if dry_run:
        print(f"[Trockenlauf] {text}")
        return
    gh(f"repos/{repo}/issues/{number}/comments", "POST", {"body": text})


def current_version(repo):
    info = gh(f"repos/{repo}/contents/ghostwriter-manifest.yml")
    raw = base64.b64decode(info.get("content") or "").decode("utf-8", "replace")
    for line in raw.splitlines():
        if line.startswith("version:"):
            return line.split(":", 1)[1].strip().strip('"\'')
    return None


def retry_later(reason):
    """Gründe, die von allein verschwinden: laufende Prüfung, junger Kopf."""
    return reason.startswith("Kopf erst") or reason.startswith("Prüfung ")


def decide(repo, pr, min_age, version=None, bis=None, required=REQUIRED_CHECKS, optional=OPTIONAL_CHECKS):
    """(mergebar, Grund, Label fehlt) für einen PR."""
    if version is not None and not auto_merge_allowed(version, bis):
        return False, f"Dauerfreigabe endet mit {bis or AUTO_MERGE_BIS}", False
    checks = gh(f"repos/{repo}/commits/{pr['head']['sha']}/check-runs").get("check_runs") or []
    decision = latest_review_decision(repo, pr["number"])
    ok, reason = evaluate(pr, checks, decision, required, optional, version, bis)
    if ok:
        return True, reason, False
    if LABEL_READY in {label["name"] for label in pr.get("labels") or []}:
        return False, reason, False
    age = head_age_minutes(repo, pr["head"]["sha"])
    ok, reason = auto_ready(pr, checks, decision, age, min_age, version, bis, required, optional)
    return ok, reason, ok


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--repo", default=PROGRAM_REPO, help="Ziel-Repository (owner/repo, Standard Hauptrepository)")
    parser.add_argument("--version-repo", default=PROGRAM_REPO,
                        help="Repository der Programmversion für die Grenze (Standard Hauptrepository)")
    parser.add_argument("--check", action="append", dest="checks", metavar="NAME",
                        help="geprüfter Check, mehrfach oder mit Komma (Standard validate)")
    parser.add_argument("--optional-check", action="append", dest="optional_checks", metavar="NAME",
                        help="Check, der nur zählt, wenn er läuft (Standard library; --optional-check '' = keiner)")
    parser.add_argument("--queue-issue", type=int, default=QUEUE_ISSUE,
                        help="Issue für den Eintrag nach dem Merge, 0 = keiner (Standard 806)")
    parser.add_argument("--validate-workflow", default=VALIDATE_WORKFLOW,
                        help="Workflow für den Prüfstart nach dem Merge, 0 oder leer = keiner (Standard validate.yml)")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--bis", default=None,
                        help="Auto-Merge nur bis zu dieser Version (Standard: Repository-Variable, sonst Rückfall)")
    parser.add_argument("--min-age", type=float, default=5.0,
                        help="Mindestalter des Kopf-Commits in Minuten (Standard 5)")
    args = parser.parse_args(argv)

    required = REQUIRED_CHECKS if args.checks is None else split_names(args.checks)
    optional = OPTIONAL_CHECKS if args.optional_checks is None else split_names(args.optional_checks)
    validate_workflow = "" if str(args.validate_workflow or "").strip() in ("", "0") else str(args.validate_workflow).strip()
    if str(args.bis or "").strip():
        bis, source = resolve_bis(args.bis)
    else:
        target_variable = repo_variable(args.repo)
        program_variable = target_variable if args.version_repo == args.repo else repo_variable(args.version_repo)
        bis, source = resolve_bis(None, target_variable, program_variable)

    ensure_label(args.repo)
    version = current_version(args.version_repo)
    print(f"Repository {args.repo}, Programmversion {version or 'unbekannt'} aus {args.version_repo}, "
          f"Auto-Merge bis {bis} ({source})")
    print(f"Geprüfte Checks: {checks_label(required, optional)}; Queue-Issue {args.queue_issue or 'keins'}; "
          f"Prüfstart {validate_workflow or 'keiner'}")
    skipped, merged = [], []
    for pr in candidates(args.repo):
        ok, reason, labelled = decide(args.repo, pr, args.min_age, version, bis, required, optional)
        for _ in range(6):
            if ok or not retry_later(reason):
                break
            wait = 90
            print(f"#{pr['number']} wartet {wait} s: {reason}")
            time.sleep(wait)
            pr = gh(f"repos/{args.repo}/pulls/{pr['number']}")
            ok, reason, labelled = decide(args.repo, pr, args.min_age, version, bis, required, optional)
        if not ok:
            skipped.append(f"#{pr['number']}: {reason}")
            checks = gh(f"repos/{args.repo}/commits/{pr['head']['sha']}/check-runs").get("check_runs") or []
            hard = needs_attention(pr, checks, latest_review_decision(args.repo, pr["number"]))
            if hard:
                alert(args.repo, pr["number"], hard, args.dry_run)
            continue
        if labelled and not args.dry_run:
            add_ready_label(args.repo, pr["number"])
        done, line = merge_one(args.repo, pr, args.dry_run, args.queue_issue,
                               checks_label(required, optional), validate_workflow)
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
